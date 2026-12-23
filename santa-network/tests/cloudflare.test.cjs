"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const preview = import("../cloudflare/previews.mjs");
const uploader = import("../cloudflare/register.mjs");
const origin = "https://demo.example";
const ctx = {
  waitUntil(promise) {
    void promise;
  },
};
function fakeKV(entries = {}) {
  const reads = [];
  return {
    reads,
    PR_PREVIEWS: {
      async get(k, type) {
        reads.push(k);
        assert.equal(type, "stream");
        return Object.hasOwn(entries, k) ? new Response(entries[k]).body : null;
      },
    },
  };
}
function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ETag: '"origin"',
      "Cache-Control": "public",
      "X-Frame-Options": "DENY",
    },
  });
}
test("a PR number can only select a positive, bounded numeric preview key", async () => {
  const { previewKey } = await preview;
  assert.equal(previewKey("17"), "pr:17");
  for (const bad of [
    undefined,
    null,
    "",
    0,
    "0",
    "-1",
    "0017",
    "1/2",
    "main",
    "#17",
    "17\n",
    "17.0",
    "2e3",
    "1000000000",
    "https://demo.example/",
  ])
    assert.equal(previewKey(bad), null);
});
test("ordinary URLs, uploads and ambiguous PR parameters reach the original handler intact", async () => {
  const { withPreviews } = await preview;
  const env = fakeKV();
  const site = withPreviews({
    fetch(request) {
      return new Response(request.method + " " + request.url);
    },
  });
  for (const [path, method] of [
    ["/", "GET"],
    ["/?mode=play", "GET"],
    ["/?pr=0", "GET"],
    ["/?pr=17&pr=17", "GET"],
    ["/login", "POST"],
    ["/upload?pr=17", "POST"],
    ["/file?pr=17", "GET"],
    ["/?pr=17", "PUT"],
  ]) {
    const request = new Request(origin + path, { method });
    const response = await site.fetch(request, env, ctx);
    assert.equal(await response.text(), method + " " + origin + path);
  }
  assert.deepEqual(env.reads, []);
});
test("the preview store is never consulted before authorization, including for HEAD, redirects and errors", async () => {
  const { withPreviews } = await preview;
  for (const method of ["GET", "HEAD"]) {
    for (const status of [401, 403, 302, 500, 200]) {
      const env = fakeKV({ "pr:17": "hidden" });
      const site = withPreviews({
        fetch(request) {
          assert.equal(request.url, origin + "/");
          assert.equal(request.headers.has("Range"), false);
          assert.equal(request.headers.has("If-None-Match"), false);
          return new Response("restricted", { status, headers: { "Content-Type": "text/plain" } });
        },
      });
      const request = new Request(origin + "/?pr=17", {
        method,
        headers: { Range: "bytes=0-2", "If-None-Match": "*" },
      });
      const response = await site.fetch(request, env, ctx);
      assert.equal(response.status, status);
      assert.equal(await response.text(), method === "HEAD" ? "" : "restricted");
      assert.deepEqual(env.reads, []);
    }
  }
});
test("the login form keeps the chosen PR on first visit and after a rejected login", async (t) => {
  const { withPreviews } = await preview;
  // Exercise the handler's selector and attribute callback without a Worker runtime.
  const old = globalThis.HTMLRewriter;
  t.after(() => {
    if (old) globalThis.HTMLRewriter = old;
    else delete globalThis.HTMLRewriter;
  });
  globalThis.HTMLRewriter = class {
    on(selector, handler) {
      assert.equal(selector, 'form[action="/login"]');
      this.handler = handler;
      return this;
    }
    transform(response) {
      this.handler.element({
        setAttribute(name, value) {
          assert.equal(name, "action");
          assert.equal(value, "/login?pr=91");
        },
      });
      response.headers.set("rewritten", "yes");
      return response;
    }
  };
  const env = fakeKV();
  const site = withPreviews({
    fetch() {
      return html('<form action="/login"></form>', 401);
    },
  });
  for (const [path, method] of [
    ["/?pr=91", "GET"],
    ["/login?pr=91", "POST"],
  ]) {
    const response = await site.fetch(new Request(origin + path, { method }), env, ctx);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("rewritten"), "yes");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  }
  assert.deepEqual(env.reads, []);
});
test("sign-in forwards the original body and cookie, only retargeting a successful redirect to the site root", async () => {
  const { withPreviews } = await preview;
  const env = fakeKV();
  for (const to of ["/", origin + "/", "/elsewhere", "/login?retry=1", "https://other.example/"]) {
    const site = withPreviews({
      async fetch(req) {
        assert.equal(req.url, origin + "/login");
        assert.equal(req.method, "POST");
        assert.equal(await req.text(), "example form data");
        return new Response(null, {
          status: 303,
          headers: { location: to, "set-cookie": "test=accepted; HttpOnly" },
        });
      },
    });
    const response = await site.fetch(
      new Request(origin + "/login?pr=19", { method: "POST", body: "example form data" }),
      env,
      ctx,
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), to === "/" || to === origin + "/" ? "/?pr=19" : to);
    assert.equal(response.headers.get("set-cookie"), "test=accepted; HttpOnly");
  }
  assert.deepEqual(env.reads, []);
});
test("a successful site visit selects only the registered PR, with private headers and no stale validators", async () => {
  const { withPreviews } = await preview;
  const env = fakeKV({ "pr:17": "配達", "pr:31": "Other" });
  const site = withPreviews({
    fetch(req) {
      assert.equal(req.method, "GET");
      assert.equal(req.url, origin + "/");
      assert.equal(req.headers.get("cookie"), "example=valid");
      return html("ordinary page");
    },
  });
  for (const [id, method, status, body] of [
    [17, "GET", 200, "配達"],
    [31, "GET", 200, "Other"],
    [17, "HEAD", 200, ""],
    [61, "GET", 404, "PR #61 のプレビューは未登録です。"],
    [61, "HEAD", 404, ""],
  ]) {
    const response = await site.fetch(
      new Request(origin + "/?pr=" + id, { method, headers: { cookie: "example=valid" } }),
      env,
      ctx,
    );
    assert.equal(response.status, status);
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("etag"), null);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.match(response.headers.get("content-security-policy"), /connect-src 'none'/);
    assert.equal(await response.text(), body);
  }
  assert.deepEqual(env.reads, ["pr:17", "pr:31", "pr:17", "pr:61", "pr:61"]);
});
test("the registration command writes exactly one PR and compares the stored bytes", async () => {
  const { register } = await uploader;
  const data = Buffer.from("<!doctype html><html lang=ja>配達</html>");
  const env = {
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    PR_PREVIEWS_NAMESPACE_ID: "b".repeat(32),
    CLOUDFLARE_API_TOKEN: "for-tests",
  };
  const methods = [];
  const result = await register("31", data, env, async (url, options) => {
    assert.equal(
      url,
      "https://api.cloudflare.com/client/v4/accounts/" +
        env.CLOUDFLARE_ACCOUNT_ID +
        "/storage/kv/namespaces/" +
        env.PR_PREVIEWS_NAMESPACE_ID +
        "/values/pr%3A31",
    );
    assert.equal(options.redirect, "error");
    methods.push(options.method || "GET");
    if (options.method === "PUT") {
      assert.deepEqual(options.body, data);
      return Response.json({ success: true });
    }
    return new Response(data);
  });
  assert.deepEqual(methods, ["PUT", "GET"]);
  assert.equal(result.sha256, createHash("sha256").update(data).digest("hex"));
  assert.equal(result.key, "pr:31");
  assert.equal(result.url, "https://hackathon-12.rumiporu.workers.dev/?pr=31");
  await assert.rejects(
    register("31", data, env, async (_, o) =>
      o.method === "PUT" ? Response.json({ success: true }) : new Response("stale"),
    ),
    /保存後/,
  );
  await assert.rejects(register("31", Buffer.from("not HTML"), env), /UTF-8/);
  await assert.rejects(register("31", data, {}), /CLOUDFLARE/);
});
