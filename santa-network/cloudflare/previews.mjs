// The site owns the password form, credential checks and session cookies.
// Do not turn the query into a URL, a branch name or an arbitrary KV key.
export function previewKey(number) {
  return typeof number === "string" && /^[1-9][0-9]{0,8}$/.test(number) ? "pr:" + number : null;
}

function privateHeaders(upstream) {
  const headers = new Headers(upstream.headers);
  for (const field of [
    "Content-Length",
    "Content-Encoding",
    "Content-Range",
    "Accept-Ranges",
    "Content-MD5",
    "ETag",
    "Last-Modified",
    "Digest",
    "Content-Digest",
    "Repr-Digest",
    "Link",
  ])
    headers.delete(field);
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return headers;
}

function loginForm(response, number) {
  if (response.status !== 401 || !isHTML(response) || !response.body) return response;
  const clean = new Response(response.body, { status: response.status, headers: privateHeaders(response) });
  return new HTMLRewriter()
    .on('form[action="/login"]', {
      element(form) {
        form.setAttribute("action", "/login?pr=" + number);
      },
    })
    .transform(clean);
}

function isHTML(response) {
  return /^text\/html(?:\s*;|$)/i.test(response.headers.get("Content-Type") || "");
}

function returnToPreview(response, url, number) {
  const target = response.headers.get("Location");
  if (![301, 302, 303].includes(response.status) || !target) return loginForm(response, number);
  let site;
  try {
    site = new URL(target, url);
  } catch {
    return response;
  }
  if (site.origin !== url.origin || site.pathname !== "/" || site.search || site.hash) return response;
  const next = new Response(response.body, response);
  next.headers.set("Location", "/?pr=" + number);
  next.headers.set("Cache-Control", "private, no-store");
  return next;
}

export function withPreviews(site) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const numbers = url.searchParams.getAll("pr");
      const number = numbers[0];
      const key = numbers.length === 1 && previewKey(number);
      const login = url.pathname === "/login" && request.method === "POST";
      const root = url.pathname === "/" && ["GET", "HEAD"].includes(request.method);
      if (!key || (!root && !login)) return site.fetch(request, env, ctx);

      // A query is not an access grant. Always ask the normal site before reading KV.
      url.search = "";
      if (login) {
        const response = await site.fetch(new Request(url, request), env, ctx);
        return returnToPreview(response, url, number);
      }
      const headers = new Headers(request.headers);
      for (const field of [
        "Range",
        "If-Range",
        "If-None-Match",
        "If-Modified-Since",
        "If-Match",
        "If-Unmodified-Since",
      ])
        headers.delete(field);
      const upstream = await site.fetch(new Request(url, { method: "GET", headers }), env, ctx);
      const head = request.method === "HEAD";
      if (upstream.status !== 200 || !isHTML(upstream)) {
        if (!head) return loginForm(upstream, number);
        if (upstream.body) ctx.waitUntil(upstream.body.cancel().catch(() => {}));
        return new Response(null, upstream);
      }
      if (upstream.body) ctx.waitUntil(upstream.body.cancel().catch(() => {}));
      const resultHeaders = privateHeaders(upstream);
      resultHeaders.set("X-Content-Type-Options", "nosniff");
      resultHeaders.set("Referrer-Policy", "no-referrer");
      resultHeaders.set("Content-Type", "text/html; charset=utf-8");
      resultHeaders.append(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src data: blob:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      );
      const content = await env.PR_PREVIEWS.get(key, "stream");
      if (!content) {
        resultHeaders.set("Content-Type", "text/plain; charset=utf-8");
        return new Response(head ? null : "PR #" + number + " のプレビューは未登録です。", {
          status: 404,
          headers: resultHeaders,
        });
      }
      if (head) ctx.waitUntil(content.cancel().catch(() => {}));
      return new Response(head ? null : content, { headers: resultHeaders });
    },
  };
}
