"use strict";
// Real-packet mode ("実機で確かめる"). The game itself never sends a packet. This module
// asks the NetworkLab backend (same origin, Google login) to rebuild one path of the
// player's network, a home up to Santa, from real Linux network namespaces, sends one
// real letter through it, and brings the captured packets back into the traffic log.
//
// Nothing here is saved with the game. The rows live only in this page.
const RealLab = (() => {
  const API = "/api/lab";
  // Game device kinds that exist in the lab. Everything else cannot be rebuilt.
  const KINDS = new Set([
    "router", "switch", "isp", "olt", "ix", "dns", "firewall", "radio", "splitter", "transit",
  ]);
  const NAMES = {
    home: "家", santa: "サンタ", router: "ルーター", switch: "スイッチ", isp: "PoP", olt: "OLT",
    ix: "IX", dns: "DNS", firewall: "FW", radio: "基地局", splitter: "スプリッタ", transit: "トランジット",
  };
  const MAX_ROWS = 300;
  const label = (n) => (NAMES[n.kind] || n.kind) + " " + n.id;
  const labId = (n) => n.kind + n.id;

  // ---- The game's wiring as lab operations --------------------------------------------

  // Shortest chain of wires from a home to a Santa. Other homes are never a stop on the
  // way, and only devices the lab knows can be part of it.
  function route(nodes, links, homeId) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const next = new Map(nodes.map((n) => [n.id, []]));
    for (const l of links) {
      next.get(l.a)?.push([l.b, l.id]);
      next.get(l.b)?.push([l.a, l.id]);
    }
    const from = new Map([[homeId, null]]);
    const queue = [homeId];
    while (queue.length) {
      const id = queue.shift();
      const here = byId.get(id);
      if (here.kind === "santa") {
        const path = [];
        const wires = [];
        for (let at = id; at !== null; ) {
          path.unshift(byId.get(at));
          const back = from.get(at);
          if (back) wires.unshift(back.link);
          at = back ? back.id : null;
        }
        return { path, wires };
      }
      for (const [other, link] of next.get(id) || []) {
        const o = byId.get(other);
        if (!o || from.has(other)) continue;
        if (o.kind !== "santa" && !KINDS.has(o.kind)) continue;
        from.set(other, { id, link });
        queue.push(other);
      }
    }
    return null;
  }

  // The lab operations that rebuild that chain, or why it cannot be done.
  function plan(nodes, links, homeId, wish) {
    const home = nodes.find((n) => n.id === homeId && n.kind === "home");
    if (!home) return { ok: false, reason: "実機で試す家を選んでください。" };
    const found = route(nodes, links, homeId);
    if (!found) {
      return { ok: false, reason: "この家からサンタまで、回線がまだつながっていません。" };
    }
    const { path, wires } = found;
    const santa = path.at(-1);
    if (path.length > 60) return { ok: false, reason: "経路が長すぎて、実機では再現できません。" };
    const steps = [
      { kind: "node", body: { type: "api", id: labId(santa), listenPort: 8080 } },
      ...path.slice(1, -1).map((n) => ({ kind: "node", body: { type: n.kind, id: labId(n) } })),
      {
        kind: "node",
        body: { type: "child", id: labId(home), target: labId(santa), wish: wish || home.job || "toy" },
      },
      ...wires.map((id, i) => ({
        kind: "link",
        body: { id: "link" + id, a: labId(path[i]), b: labId(path[i + 1]) },
      })),
    ];
    return { ok: true, home, santa, path, steps, child: labId(home) };
  }

  // ---- Running it ---------------------------------------------------------------------

  function failure(step, res) {
    const detail = res.body?.error ? "（" + res.body.error + "）" : "";
    if (res.status === 401) return "ログインが必要です。";
    if (res.status === 409) return "前の実習を片付けている途中です。少し待って、もう一度試してください。";
    if (res.status === 413 || res.status === 400) return "実機への指示が正しくありませんでした" + detail + "。";
    if (res.status === 422) return "この配線は実機で再現できませんでした" + detail + "。";
    if (res.status === 503) return "実機の環境が、準備中か混み合っています。少し待って、もう一度試してください。";
    return step + "に失敗しました（" + res.status + "）。";
  }

  // `api(method, path, body)` resolves to {status, body}. Both it and `sleep` are passed
  // in, so the whole sequence can be tested without a network.
  async function execute({ api, sleep, plan: p, progress = () => {}, polls = 40 }) {
    progress("いまの実習を確かめています");
    let res = await api("GET", "");
    if (res.status === 401) return { ok: false, error: failure("確認", res) };
    if (res.status === 200) {
      progress("前の実習を片付けています");
      res = await api("DELETE", "");
      if (res.status !== 202) return { ok: false, error: failure("片付け", res) };
      let gone = false;
      for (let i = 0; i < 30 && !gone; i++) {
        await sleep(1000);
        gone = (await api("GET", "")).status === 404;
      }
      if (!gone) return { ok: false, error: "前の実習の片付けが終わりませんでした。しばらくしてから試してください。" };
    } else if (res.status !== 404) {
      return { ok: false, error: failure("確認", res) };
    }

    progress("実習を作っています");
    res = await api("POST", "", { topology: {} });
    if (res.status !== 201) return { ok: false, error: failure("作成", res) };

    for (const [i, step] of p.steps.entries()) {
      progress("設備と回線をつないでいます（" + (i + 1) + " / " + p.steps.length + "）");
      res = await api("POST", step.kind === "node" ? "/nodes" : "/links", step.body);
      if (res.status !== 200) return { ok: false, error: failure("配線", res) };
    }

    progress("手紙を送っています");
    let last = null;
    for (let i = 0; i < polls; i++) {
      await sleep(1000);
      res = await api("GET", "/report");
      if (res.status !== 200) return { ok: false, error: failure("結果の取得", res) };
      last = res.body;
      const delivery = last.deliveries?.find((d) => d.child === p.child);
      if (delivery?.state === "delivered") return { ok: true, delivery, status: last.controllerStatus };
    }
    const message = last?.controllerStatus?.message;
    return {
      ok: false,
      error: "手紙が届きませんでした。途中の回線や設備がつながっているか確かめてください。" +
        (message ? "（" + message + "）" : ""),
    };
  }

  // ---- Packets as traffic log rows ----------------------------------------------------

  // "POST /letters", "200 OK", "SYN", "SYN/ACK" ...
  function packetLabel(p) {
    if (p.http) return p.http.startsWith("HTTP/") ? p.http.replace(/^HTTP\/[\d.]+ /, "") : p.http.replace(/ HTTP\/[\d.]+$/, "");
    const names = { S: "SYN", SA: "SYN/ACK", A: "ACK", PA: "PSH/ACK", F: "FIN", FA: "FIN/ACK", R: "RST", RA: "RST/ACK" };
    return names[p.flags] || p.flags || "TCP";
  }

  // The first packet of the letter on its way out and the same packet once it arrived.
  function summary(delivery) {
    const sent = delivery.packets.filter((p) => p.src === delivery.childAddress && p.dst === delivery.apiAddress);
    const out = sent.find((p) => p.capture === "to-child");
    const arrived = sent.find((p) => p.capture === "to-api");
    return {
      hops: delivery.hops,
      packets: delivery.packets.length,
      ttlSent: out?.ttl,
      ttlArrived: arrived?.ttl,
      checksums: delivery.packets.every((p) => p.checksumOk),
    };
  }

  // Rows get a fractional number between the game's own entries, so that they sort
  // among them and never collide with a number the game hands out later.
  let lastBase = -1;
  let seq = 0;
  function rowsFrom(delivery, { run, time, base, home, santa }) {
    if (base !== lastBase) {
      lastBase = base;
      seq = 0;
    }
    return delivery.packets.map((packet) => ({
      no: base + ++seq / 10000,
      time,
      type: "packet",
      requestId: "実機" + run,
      home,
      dst: santa,
      gift: false,
      packet,
      delivery: { child: delivery.child, hops: delivery.hops },
    }));
  }

  let rows = [];
  let merged = { key: "", out: [] };
  // The game's entries and ours, in one list ordered by number.
  function merge(sim) {
    if (!rows.length) return sim;
    const key = [sim.length, sim.at(-1)?.no, rows.length, rows.at(-1).no].join(":");
    if (merged.key === key) return merged.out;
    const out = [];
    let i = 0;
    let j = 0;
    while (i < sim.length || j < rows.length) {
      out.push(j >= rows.length || (i < sim.length && sim[i].no < rows[j].no) ? sim[i++] : rows[j++]);
    }
    merged = { key, out };
    return out;
  }

  // ---- State and screens (browser only) -----------------------------------------------

  const state = { available: false, player: null, busy: "", error: "", result: null, runs: 0 };
  let host = { notice: () => {}, refresh: () => {} };

  const changed = () => host.refresh();

  async function init() {
    try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      // A static host without the backend answers with a page or nothing at all.
      if (!(res.headers.get("content-type") || "").includes("application/json")) return;
      state.available = true;
      if (res.ok) state.player = (await res.json()).player;
    } catch {
      return;
    }
    changed();
  }

  async function call(method, path, body) {
    const res = await fetch(API + path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {}
    return { status: res.status, body: data };
  }

  // The home to try: the selected one, otherwise the first home that is wired up.
  function pick(nodes, links, selected) {
    const homes = nodes.filter((n) => n.kind === "home");
    const chosen = homes.find((n) => n.id === selected);
    if (chosen) return plan(nodes, links, chosen.id);
    let first = null;
    for (const h of homes) {
      const p = plan(nodes, links, h.id);
      if (p.ok) return p;
      first ??= p;
    }
    return first || { ok: false, reason: "家がまだありません。" };
  }

  async function run({ nodes, links, selected, time, base }) {
    if (state.busy) return;
    const p = pick(nodes, links, selected);
    state.error = "";
    state.result = null;
    if (!p.ok) {
      state.error = p.reason;
      return changed();
    }
    state.busy = "始めています";
    changed();
    let outcome;
    try {
      outcome = await execute({
        api: call,
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        plan: p,
        progress: (text) => {
          state.busy = text;
          changed();
        },
      });
    } catch {
      outcome = { ok: false, error: "実機につながりませんでした。ネットワークを確かめてください。" };
    }
    state.busy = "";
    if (!outcome.ok) {
      state.error = outcome.error;
      host.notice(outcome.error, true);
      return changed();
    }
    const run = ++state.runs;
    rows.push(...rowsFrom(outcome.delivery, { run, time: time(), base: base(), home: p.home.id, santa: p.santa.id }));
    if (rows.length > MAX_ROWS) rows = rows.slice(-MAX_ROWS);
    state.result = { ...summary(outcome.delivery), run, route: p.path.map(label).join(" → ") };
    host.notice("実機で手紙が届きました。通信ログに " + outcome.delivery.packets.length + " 件のパケットを追加しました。");
    changed();
  }

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // `h` brings the game's own title() and button() helpers, so the screen looks like the rest.
  function render(h, { nodes, links, selected }) {
    const p = pick(nodes, links, selected);
    const route = p.ok
      ? `<p><b>対象の回線</b>　${esc(p.path.map(label).join(" → "))}</p>`
      : `<p class="problem">${esc(p.reason)}</p>`;
    let account;
    if (state.player) account = `<p>ログイン中です。</p>`;
    else account = `<p>実機を使うには、学園の Google アカウントでログインします。</p>
      <p><a class="secondary" href="/api/auth/google">Google でログイン</a></p>`;
    const result = state.result
      ? `<p class="done"><b>届きました。</b>　TTL ${state.result.ttlSent ?? "?"} → ${state.result.ttlArrived ?? "?"}
         （ルーターを ${state.result.hops} 回通過）　パケット ${state.result.packets} 件　チェックサム${state.result.checksums ? "すべて正常" : "に誤りあり"}</p>
         ${h.button("lab-log", "通信ログを開く")}`
      : "";
    const error = state.error ? `<p class="problem" role="alert">${esc(state.error)}</p>` : "";
    const busy = state.busy ? `<p role="status">${esc(state.busy)}…</p>` : "";
    return (
      h.title("route", "実機で確かめる") +
      `<p>いまの配線を、本物の Linux 上に作り直して、手紙を1通送ります。流れたパケットは、通信ログに「実機」の行で表示されます。TTL がルーターを通るたびに減るところも確かめられます。</p>` +
      account + (state.player ? route : "") + busy + error + result +
      (state.player ? h.button("lab-run", state.busy ? "実行中…" : "実機で送る", "secondary", !!state.busy || !p.ok) : "") +
      h.button("close", "閉じる")
    );
  }

  const api = {
    packetLabel,
    plan,
    route,
    execute,
    rowsFrom,
    summary,
    merge,
    // Hooks for the page.
    get available() {
      return state.available;
    },
    get busy() {
      return !!state.busy;
    },
    bind(next) {
      host = { ...host, ...next };
    },
    init,
    run,
    render,
    clear() {
      rows = [];
      merged = { key: "", out: [] };
      state.result = null;
      state.error = "";
    },
    // Test helpers.
    _rows: () => rows,
    _put: (list) => {
      rows = list;
    },
  };
  return api;
})();
if (typeof module !== "undefined") module.exports = RealLab;
