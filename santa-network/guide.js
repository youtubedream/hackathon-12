"use strict";
// What Santa would say about the map as it stands. Nothing here is counted or
// remembered: each piece of advice looks at the network and names the next
// missing part, so doing two things at once or undoing one just works.
const Guide = (() => {
  const net = typeof module !== "undefined" ? require("./engine.js") : Network;
  const { hw, other, dist, pathLength } = net;
  const linked = (g, a, b) => g.neighbors(a).some((e) => other(e, a.id) === b.id);
  const loose = (g, kind) => g.s.nodes.find((n) => n.kind === kind && !g.parent(n));
  const router = (g) => g.s.nodes.find((n) => n.kind === "router" && g.parent(n)) || g.s.nodes.find((n) => n.kind === "router");
  // Free ground near a point, for the ring that shows where a part could go.
  function site(g, kind, near, region = 0) {
    const mover = { id: 0, kind, region };
    let best = null;
    for (let r = 0; r <= 300 && !best; r += 30)
      for (let i = 0; i < (r ? 12 : 1); i++) {
        const angle = Math.PI / 2 + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 6;
        const x = Math.round((near.x + r * Math.cos(angle)) / 10) * 10,
          y = Math.round((near.y + r * Math.sin(angle)) / 10) * 10;
        if (!g.placeError(kind, x, y, mover)) {
          best = { x, y };
          break;
        }
      }
    return best;
  }
  function along(path, share) {
    let left = pathLength(path) * share;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]],
        d = dist(a, b);
      if (d >= left && d) return { x: a.x + ((b.x - a.x) * left) / d, y: a.y + ((b.y - a.y) * left) / d };
      left -= d;
    }
    return path[0];
  }
  // The line nearest to Santa that has room for a firewall. Every letter from
  // that house passes there, whichever line of the route it is.
  function gate(g, home) {
    const route = (home && g.route(home)?.route) || [];
    for (const id of [...route].reverse()) {
      const line = g.links.get(id),
        path = line && g.path(line);
      for (const share of path ? [0.5, 0.4, 0.6, 0.3, 0.7] : []) {
        const p = along(path, share);
        if (g.spliceTarget("firewall", p) === line && !g.spliceError("firewall", line, p.x, p.y))
          return { spot: p, last: id === route.at(-1) };
      }
    }
    return null;
  }
  // Where the one line of a base station goes, and the first that needs it.
  const upstream = (g, n) =>
    g.s.nodes
      .filter((v) => v.region === n.region && v.kind === (n.region ? "isp" : "router") && !g.wireError(n, v))
      .sort((a, b) => dist(a, n) - dist(b, n))[0];
  // The spot that reaches the most waiting houses, near the middle of the
  // town so that the next ones are in reach as well.
  function cell(g, area) {
    const waiting = g.homes().filter((h) => h.region === area.index && !g.parent(h));
    let best = null;
    for (const h of [null, ...waiting])
      for (const share of h ? [0.35, 0.6, 0.8] : [0]) {
        const near = h ? { x: area.x + (h.x - area.x) * share, y: area.y + (h.y - area.y) * share } : area,
          spot = site(g, "radio", near, area.index);
        if (!spot) continue;
        const reached = g.radioCandidates({ id: 0, kind: "radio", level: 0, region: area.index, ...spot }).length;
        if (!best || reached > best.reached) best = { spot, reached };
      }
    return best?.spot || null;
  }
  function offline(g, home = null) {
    const n = g.radios.find((v) => !g.uplink(v) && (!home || (v.region === home.region && !hw.pairError(v, home)))),
      hub = n && upstream(g, n);
    return hub ? { say: "基地局から、" + (n.region ? "ISP" : "ルーター") + " へ線を1本。", wire: [n, hub] } : null;
  }
  const device = (kind) => ({ tool: '[data-tool="router"]', also: `[data-device="${kind}"]`, kind });

  function opening(g) {
    const { s } = g,
      core = router(g),
      homes = g.homes(),
      home = homes.find((h) => !g.parent(h));
    if (homes.length === 1) return home && { key: "first", say: "家からルーターへ、線を引こう。", wire: [home, core] };
    if (homes.length === 2) return home && { key: "second", say: "もう1軒！　同じようにつなごう。", wire: [home, core] };
    const helper = s.nodes.find((n) => n.kind === "santa" && (n.nextJob || n.job) === "game");
    if (!helper)
      return {
        key: "helper",
        say: "青い家はゲーム機がほしい。<br>ゲーム機のサンタを置こう。",
        tool: '[data-tool="santa"]',
        also: '[data-build="game"]',
        kind: "santa",
        spot: site(g, "santa", { x: core.x - 60, y: core.y + 135 }),
      };
    if (!g.parent(helper)) return { key: "helper-line", say: "サンタもルーターへ。", wire: [helper, core] };
    return home && { key: "third", say: "青い家をつなげば、完成！", wire: [home, core] };
  }

  // Advice in the campaign, when a subject first matters. Null means done.
  const topics = {
    santa(g) {
      const { s } = g,
        helper = s.nodes.find((n) => n.kind === "santa" && (n.nextJob || n.job) === "game");
      if (!helper) return { say: "ゲーム機のサンタを置こう。", tool: '[data-tool="santa"]', also: '[data-build="game"]', kind: "santa" };
      return g.parent(helper) ? null : { say: "サンタをルーターへ。", wire: [helper, router(g)] };
    },
    switch(g) {
      const { s } = g,
        core = router(g),
        idle = loose(g, "switch");
      if (idle) return { say: "スイッチをルーターへ。", wire: [idle, core] };
      if (s.nodes.some((n) => n.kind === "switch")) return null;
      return { say: "ルーターの口があと1つ。スイッチで増やそう。", ...device("switch"), spot: site(g, "switch", { x: core.x + 130, y: core.y }) };
    },
    capacity(g) {
      if (g.s.links.some((e) => e.level > 0)) return null;
      const waiting = (e) => g.s.orders.filter((o) => o.phase === "ready" && o.route[o.step] === e.id).length;
      const line = g.s.links.map((e) => [waiting(e), e]).sort((a, b) => b[0] - a[0])[0];
      if (!line?.[0]) return { wait: true };
      return { say: "この線が混んでいる。押して「強化」。", look: line[1], press: '[data-act="upgrade"]' };
    },
    dns(g) {
      const idle = loose(g, "dns"),
        core = router(g);
      if (idle) return { say: "DNS をルーターへ。", wire: [idle, core] };
      if (g.s.nodes.some((n) => n.kind === "dns")) return null;
      return { say: "名前で頼む家が来た。DNS を置くと、住所をすぐ調べられる。", ...device("dns"), spot: site(g, "dns", { x: core.x - 60, y: core.y + 150 }) };
    },
    tls(g) {
      const h = g.homes().find((n) => g.needsTLS(n));
      return h ? { say: "鍵の家は、暗号でないと手紙を出さない。「研究」で TLS を。", tool: '[data-tool="security"]', look: h } : null;
    },
    olt(g) {
      const idle = loose(g, "olt"),
        built = g.s.nodes.some((n) => n.kind === "olt");
      if (built && !idle) return null;
      const far = g.homes().filter((h) => h.region && g.parent(h)?.kind === "isp")
        .sort((a, b) => dist(b, g.parent(b)) - dist(a, g.parent(a)))[0];
      if (!far) return { wait: true };
      const isp = idle ? g.s.nodes.find((n) => n.kind === "isp" && n.region === idle.region) : g.parent(far);
      if (idle) return isp ? { say: "OLT を ISP へ。そのあと、家を OLT へ引き直そう。", wire: [idle, isp] } : null;
      return { say: "遠い家は光回線で速くなる。ISP の近くに OLT を。", ...device("olt"), look: far, spot: site(g, "olt", { x: isp.x, y: isp.y + 140 }, isp.region) };
    },
    radio(g) {
      if (g.radios.length) return offline(g);
      const area = g.areas().at(-1),
        isp = g.s.nodes.find((n) => n.kind === "isp" && n.region === area.index),
        here = g.homes().filter((h) => h.region === area.index);
      // Worth it while houses are still coming, or waiting for a line.
      if (!area.index || !isp || (here.length >= g.perTown && here.filter((h) => !g.parent(h)).length < 2)) return { wait: true };
      return {
        say: "基地局を置くと、近くの家は線なしでつながる。",
        ...device("radio"),
        spot: cell(g, area),
      };
    },
    research(g) {
      return g.s.security + g.s.routing ? null : { say: "「研究」が使えるようになった。", tool: '[data-tool="security"]' };
    },
    firewall(g) {
      if (g.s.nodes.some((n) => n.kind === "firewall")) return null;
      const place = gate(g, g.nodes.get(g.s.warningHome || g.s.attack?.home));
      return {
        say: "悪い子が来る！<br>" + (place && !place.last ? "紫の家からの線に" : "サンタの手前の線に") + " FW を置こう。",
        ...device("firewall"),
        spot: place?.spot || null,
      };
    },
    ix(g) {
      const hub = g.s.nodes.find((n) => n.kind === "ix"),
        isps = g.areas().map((a) => g.s.nodes.find((n) => n.kind === "isp" && n.region === a.index)).filter(Boolean);
      if (hub) {
        const next = isps.find((n) => !linked(g, n, hub));
        return next ? { say: "各町の ISP を IX へ。", wire: [next, hub] } : null;
      }
      return isps.length > 2 ? { say: "IX に ISP を集めると、長い線を減らせる。", ...device("ix") } : { wait: true };
    },
    outside(g) {
      const t = g.s.outside;
      return t?.phase === "offer" && !t.seen ? { say: "町の外に家ができた。線を引いてみよう。", look: g.nodes.get(t.home) } : null;
    },
  };
  // A subject that cannot be acted on yet, for lack of money, waits quietly.
  function topic(g, id) {
    // Everything below is plugged into a router, and that one may be gone.
    if (["santa", "switch", "dns"].includes(id) && !router(g)) return { wait: true };
    const a = Object.hasOwn(topics, id) ? topics[id](g) : null;
    if (!a || a.wait) return a || null;
    const cost = a.kind ? g.price(a.kind) : 0;
    return cost && !g.canPay(cost + net.COST.link) ? { wait: true } : { key: id, ...a };
  }
  function stuck(g, skip) {
    const h = g.homes().find((n) => !g.parent(n) && (g.pending(n)?.age || 0) > 7 && n.id !== skip);
    if (!h) return null;
    const station = !g.radioReserved(h) && offline(g, h);
    if (station) return { key: "station" + h.id, ...station };
    const hub = g.s.nodes.find((n) => n.region === h.region && n.kind === (h.region ? "isp" : "router") && !g.wireError(h, n));
    return { key: "home" + h.id, say: hub ? "この家がまだつながっていないよ。" : hw.accessHint(h) + "　でつなごう。", ...(hub ? { wire: [h, hub] } : { look: h }) };
  }
  return { opening, topic, topics, stuck, site };
})();
if (typeof module !== "undefined") module.exports = Guide;
