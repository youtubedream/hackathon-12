"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh } = require("../engine.js");
const { bundle } = require("../build.cjs");
const topology = import("../lab-topology.mjs");
const client = import("../lab.mjs");

test("the web build enables labs and the portable game leaves them disabled", () => {
  assert.match(bundle(true), /<body class="opening" data-lab>/);
  assert.doesNotMatch(bundle(), /<body [^>]*data-lab/);
});

test("the delivery map exports only current routes and keeps disconnected houses", async () => {
  const { mapTopology } = await topology;
  const graph = mapTopology([
    { id: "outbound", source: "factory", target: "hub" },
    { id: "green", source: "hub", target: "green" },
  ]);
  assert.deepEqual(graph.routers, { hub: { ipv4Forwarding: true } });
  assert.equal(graph.apis.factory.listenPort, 8080);
  assert.equal(graph.children.red.target, "factory");
  assert.equal(graph.children.green.target, "factory");
  assert.deepEqual(Object.keys(graph.links), ["link-outbound", "link-green"]);
  assert.deepEqual(graph.links["link-green"], {
    a: { node: "hub", name: "eth1", address: "10.80.0.5" },
    b: { node: "green", name: "eth1", address: "10.80.0.6" },
    prefixLength: 30,
  });
});

test("the network exports wiring and specialist destinations without mutating the save", async () => {
  const { networkTopology } = await topology;
  const game = fresh(true);
  const home = game.homes()[0];
  assert.ok(game.connect(home, game.nodes.get(2)));
  const before = structuredClone(game.s);
  const graph = networkTopology(game);
  assert.deepEqual(game.s, before);
  assert.deepEqual(graph.children["home-3"], { target: "santa-1", wish: "おもちゃ" });
  assert.equal(Object.keys(graph.links).length, 2);
  for (const kind of ["radio", "switch", "isp", "olt", "splitter", "ix", "transit", "dns", "firewall"]) {
    const node = game.add(kind, 100, 100, null, true);
    assert.equal(networkTopology(game).equipment[kind + "-" + node.id], kind);
  }
});

test("unsupported host connections and oversized labs are never silently truncated", async () => {
  const { networkTopology } = await topology;
  const game = fresh();
  game.s.links.push({ id: 5, a: 3, b: 1 });
  assert.throws(() => networkTopology(game), /各1本/);
  assert.throws(() => networkTopology({ s: { nodes: Array(65), links: [] } }), /64台/);
  assert.throws(() => networkTopology({ s: { nodes: [], links: Array(129) } }), /128本/);
});

test("same-origin session, create, versioned update, delete and logout match the Hono API", async (t) => {
  const { labApi } = await client;
  const graph = (await topology).networkTopology(fresh());
  const lab = { name: "player-test", resourceVersion: "42", topology: graph, controllerStatus: null };
  const replies = [
    Response.json({ player: "test" }),
    Response.json({ error: "lab not found" }, { status: 404 }),
    Response.json(lab, { status: 201 }),
    Response.json(lab),
    Response.json({ name: lab.name, deleting: true }, { status: 202 }),
    new Response(null, { status: 204 }),
  ];
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.cache, "no-store");
    if (init.body) assert.equal(init.headers["Content-Type"], "application/json");
    requests.push([init.method, url, init.body && JSON.parse(init.body)]);
    return replies.shift();
  });
  assert.deepEqual(await labApi.me(), { player: "test" });
  const missing = await labApi.read();
  assert.equal(missing, null);
  const first = await labApi.save(graph, missing);
  await labApi.save(graph, first);
  await labApi.remove();
  await labApi.logout();
  assert.deepEqual(requests, [
    ["GET", "/api/auth/me", undefined],
    ["GET", "/api/lab", undefined],
    ["POST", "/api/lab", { topology: graph }],
    ["PUT", "/api/lab/topology", { topology: graph, resourceVersion: "42" }],
    ["DELETE", "/api/lab", undefined],
    ["POST", "/api/auth/logout", undefined],
  ]);
});

test("a stale write is not retried, and a missing proxy is not an empty lab", async (t) => {
  const { labApi } = await client;
  const replies = [
    Response.json({ error: "stale resourceVersion" }, { status: 409 }),
    Response.json({ error: "unauthorized" }, { status: 401 }),
    new Response("<html></html>", { headers: { "Content-Type": "text/html" } }),
    Response.json({ error: "route missing" }, { status: 404 }),
    Response.json({ status: "ok" }),
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => replies.shift());
  await assert.rejects(labApi.save({}, { resourceVersion: "1" }), { status: 409 });
  assert.equal(fetch.mock.callCount(), 1);
  await assert.rejects(labApi.me(), { status: 401 });
  await assert.rejects(labApi.read(), /転送設定/);
  await assert.rejects(labApi.read(), { status: 404 });
  await assert.rejects(labApi.read(), /応答/);
});

test("setup errors identify the missing backend configuration", async (t) => {
  const { labApi } = await client;
  t.mock.method(globalThis, "fetch", async (url) => Response.json({
    error: url === "/api/auth/me" ? "login not configured" : "lab API not configured",
  }, { status: 503 }));
  await assert.rejects(labApi.me(), /AUTH_ORIGIN/);
  await assert.rejects(labApi.read(), /LAB_NAMESPACE/);
});
