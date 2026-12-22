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
    const route = ((home && g.route(home)?.route) || []).slice().reverse();
    // With several Santas each letter may take another way at the end. Close
    // to Santa is best, but first of all where every one of them comes by.
    const narrow = route.filter((id) => !g.route(home, 0, { avoid: id }));
    for (const id of [...narrow, ...route]) {
      const line = g.links.get(id),
        path = line && g.path(line);
      for (const share of path ? [0.5, 0.4, 0.6, 0.3, 0.7] : []) {
        const p = along(path, share);
        if (g.spliceTarget("firewall", p) === line && !g.spliceError("firewall", line, p.x, p.y))
          return { spot: p, line, last: id === route[0], first: id === route.at(-1) };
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
    return hub ? { say: "基地局から " + (n.region ? "PoP" : "ルーター") + " へ線を1本引こう。", wire: [n, hub] } : null;
  }
  const device = (kind) => ({ tool: '[data-tool="router"]', also: `[data-device="${kind}"]`, kind });

  function opening(g) {
    const { s } = g,
      core = router(g),
      homes = g.homes(),
      home = homes.find((h) => !g.parent(h));
    if (homes.length === 1) return home && { key: "first", say: "子供の家からルーターまでドラッグして回線を引こう。", wire: [home, core] };
    if (homes.length === 2) return home && { key: "second", say: "もう1軒！　同じようにつなごう。", wire: [home, core] };
    const helper = s.nodes.find((n) => n.kind === "santa" && (n.nextJob || n.job) === "game");
    if (!helper)
      return {
        key: "helper",
        say: "青い家はゲーム機を希望。<br>ゲーム機を作るサンタを置こう。",
        tool: '[data-tool="santa"]',
        also: '[data-build="game"]',
        kind: "santa",
        spot: site(g, "santa", { x: core.x - 60, y: core.y + 135 }),
      };
    if (!g.parent(helper)) return { key: "helper-line", say: "サンタもルーターにつなごう。", wire: [helper, core] };
    return home && { key: "third", say: "青い家をつなげば、完成！", wire: [home, core] };
  }

  // What a new town needs: a site, a line to the others, and its first house.
  function annex(g, area) {
    const here = (n) => n.region === area.index,
      homes = g.homes().filter(here),
      home = homes.find((h) => !g.parent(h)) || homes[0];
    if (!hw.allowed(g.s, "isp"))
      return { say: "この町にはまだ PoP がない。<br>「研究」で ISP になろう。", tool: '[data-tool="security"]', look: home };
    const pops = g.s.nodes.filter((n) => n.kind === "isp"),
      own = pops.find(here);
    if (!own) return { say: "この町に自社の PoP を置こう。", ...device("isp"), spot: site(g, "isp", { x: area.x + (home ? (home.x - area.x) * 0.35 : 0), y: area.y - 170 }, area.index) };
    if (home && g.route(home)) return null;
    // The third town goes to the site next to Santa, later ones to the nearest.
    const hub = pops
      .filter((n) => !here(n) && g.reaches(n, (v) => v.kind === "santa"))
      .sort((a, b) => (area.index === 2 ? a.region - b.region : 0) || dist(a, own) - dist(b, own))
      .find((n) => !g.wireError(own, n));
    if (!pops.some((n) => n !== own && linked(g, n, own)))
      return hub ? { say: area.index === 2 ? "サンタの町の PoP へ線を1本引こう。" : "近くの町の PoP へ線を1本引こう。", wire: [own, hub] } : { wait: true };
    return home && !g.parent(home) && !g.wireError(home, own) ? { say: "家を PoP につなごう。", wire: [home, own] } : null;
  }

  // Advice in the campaign, when a subject first matters. Null means done.
  const topics = {
    santa(g) {
      const { s } = g,
        helper = s.nodes.find((n) => n.kind === "santa" && (n.nextJob || n.job) === "game");
      if (!helper) return { say: "ゲーム機のサンタを置こう。", tool: '[data-tool="santa"]', also: '[data-build="game"]', kind: "santa" };
      return g.parent(helper) ? null : { say: "サンタをルーターにつなごう。", wire: [helper, router(g)] };
    },
    switch(g) {
      const { s } = g,
        core = router(g),
        idle = loose(g, "switch");
      if (idle) return { say: "スイッチをルーターにつなごう。", wire: [idle, core] };
      if (s.nodes.some((n) => n.kind === "switch")) return null;
      return { say: "ルーターの空きはあと1口。スイッチで増やそう。", ...device("switch"), spot: site(g, "switch", { x: core.x + 130, y: core.y }) };
    },
    capacity(g) {
      if (g.s.links.some((e) => e.level > 0)) return null;
      const waiting = (e) => g.s.orders.filter((o) => o.phase === "ready" && o.route[o.step] === e.id).length;
      const line = g.s.links.map((e) => [waiting(e), e]).sort((a, b) => b[0] - a[0])[0];
      if (!line?.[0]) return { wait: true };
      return { say: "この回線が混んでいるよ。選んで「強化」しよう。", look: line[1], press: '[data-act="upgrade"]' };
    },
    dns(g) {
      const idle = loose(g, "dns"),
        core = router(g);
      if (idle) return { say: "DNS をルーターにつなごう。", wire: [idle, core] };
      if (g.s.nodes.some((n) => n.kind === "dns")) return null;
      return { say: "サンタの名前で手紙を出す家が増えたよ。DNS で宛先を素早く調べよう。", ...device("dns"), spot: site(g, "dns", { x: core.x - 60, y: core.y + 150 }) };
    },
    tls(g) {
      const h = g.homes().find((n) => g.needsTLS(n));
      return h ? { say: "鍵のマークの家は暗号化が必要だよ。「研究」で TLS を導入しよう。", tool: '[data-tool="security"]', look: h } : null;
    },
    olt(g) {
      const olts = g.s.nodes.filter((n) => n.kind === "olt");
      const adjacent = (n) => g.neighbors(n).map((e) => g.nodes.get(other(e, n.id)));
      const uplink = (n) => adjacent(n).find((v) => v.kind === "isp");
      const customers = (n) => adjacent(n).flatMap((v) => v.kind === "splitter" ? adjacent(v) : [v]).filter((v) => v.kind === "home");
      // A PoP uplink alone has no subscribers. Follow the actual fibre
      // downstream, including a splitter added before the first lesson.
      const ready = olts.filter(uplink);
      if (ready.some((n) => customers(n).length)) return null;
      const homes = g.homes().filter((h) => g.parent(h)?.kind === "isp" && !g.radioReserved(h))
        .sort((a, b) => dist(b, g.parent(b)) - dist(a, g.parent(a)) || a.id - b.id);
      for (const home of homes) {
        const olt = ready.find((v) => v.region === home.region && uplink(v) === g.parent(home) && !g.wireError(home, v));
        if (olt) return { key: "olt-home", say: "この家から OLT へドラッグして、光回線につなぎ替えよう。", wire: [home, olt] };
      }
      for (const olt of olts.filter((n) => !uplink(n))) {
        const isp = g.s.nodes.find((v) => v.kind === "isp" && v.region === olt.region && !g.wireError(olt, v));
        if (isp) return { key: "olt-pop", say: "OLT と同じ町の PoP をつなごう。", wire: [olt, isp] };
      }
      const far = homes.find((h) => h.region && !olts.some((v) => v.region === h.region));
      if (!far) return { wait: true };
      const isp = g.parent(far);
      return { say: "遠い家まで光回線を引こう。まずは PoP の近くに OLT を置こう。", ...device("olt"), look: far, spot: site(g, "olt", { x: isp.x, y: isp.y + 140 }, isp.region) };
    },
    radio(g) {
      if (g.radios.length) return offline(g);
      const area = g.areas().at(-1),
        isp = g.s.nodes.find((n) => n.kind === "isp" && n.region === area.index),
        here = g.homes().filter((h) => h.region === area.index);
      // Worth it while houses are still coming, or waiting for a line.
      if (!area.index || !isp || (here.length >= g.townSize() && here.filter((h) => !g.parent(h)).length < 2)) return { wait: true };
      return {
        say: "基地局から見通せる家は無線でつなげます。山の位置に注意しましょう。",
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
        say: "悪い子が来る！<br>" + (!place || place.last ? "サンタの手前の線に" : place.first ? "紫の家からの線に" : "サンタへの通り道に") + " FW を置こう。",
        ...device("firewall"),
        spot: place?.spot || null,
      };
    },
    // The third town belongs to nobody yet. Become a provider, put a site
    // there, and join it to the site next to Santa.
    pop: (g) => (g.areas()[2] ? annex(g, g.areas()[2]) : { wait: true }),
    ix(g) {
      const hub = g.s.nodes.find((n) => n.kind === "ix"),
        pops = g.s.nodes.filter((n) => n.kind === "isp"),
        // One site of each company is enough at an exchange.
        firms = pops.filter((n, i) => pops.findIndex((v) => v.asIndex === n.asIndex) === i);
      if (firms.length < 2) return { wait: true };
      if (hub) {
        const met = new Set(g.neighbors(hub).map((e) => g.nodes.get(other(e, hub.id)).asIndex)),
          next = firms.find((n) => !met.has(n.asIndex));
        return next ? { say: "別の会社の PoP も IX につなごう。", wire: [next, hub] } : null;
      }
      return pops.length > 2 ? { say: "IX を使えば、会社どうしが1か所で直接つながります。", ...device("ix") } : { wait: true };
    },
    expansion(g) {
      if (g.s.regions < 4 || g.s.market?.built?.length) return null;
      if (!g.s.business) return { say: "「通信事業」で「ISPになる」を研究すると、隣の村にも自社の回線を延ばせます。", tool: '[data-tool="security"]' };
      if (!g.market.sites().length) return { say: "自社の PoP をサンタ側につなぐと、隣の村へ進出できます。", ...device("isp") };
      return { say: "地図を引いて隣の村を選ぼう。今の町が満員になる前でも進出できます。", tool: "#areaMap" };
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
  // A first family served inside its own town leaves the PoPs without a line
  // to the Santas. The next one that relies on them needs it.
  function backbone(g) {
    for (const h of g.homes()) {
      const parent = g.parent(h);
      if (!h.region || !parent || (g.pending(h)?.age || 0) <= 7 || g.route(h)) continue;
      const right = (v) => v.kind === "santa" && v.job === h.job;
      for (const pop of g.s.nodes) {
        if (pop.kind !== "isp" || !g.reaches(parent, (v) => v === pop) || g.reaches(pop, right)) continue;
        const router = g.s.nodes.find((n) => n.kind === "router" && n.region === pop.region && g.reaches(n, right) && !g.wireError(pop, n));
        if (router) return { key: "pop" + pop.id, say: "この PoP からサンタのいる町へ、もう1本線を引こう。", wire: [pop, router] };
      }
    }
    return null;
  }
  function stuck(g, skip) {
    const h = g.homes().find((n) => !g.parent(n) && (g.pending(n)?.age || 0) > 7 && n.id !== skip);
    if (!h) return backbone(g);
    const station = !g.radioReserved(h) && offline(g, h);
    if (station) return { key: "station" + h.id, ...station };
    const town = h.region > 1 && annex(g, g.areas()[h.region]);
    if (town && !town.wait && !(town.kind && !g.canPay(g.price(town.kind) + net.COST.link))) return { key: "town" + h.region, ...town };
    // A place that already leads to the right Santa comes first.
    const leads = (n) => Number(g.reaches(n, (v) => v.kind === "santa" && v.job === h.job)),
      own = h.region ? "isp" : "router";
    const hub = g.s.nodes
      .filter((n) => n.region === h.region && ["isp", "router"].includes(n.kind) && (n.kind === own || leads(n)) && !g.wireError(h, n))
      .sort((a, b) => leads(b) - leads(a) || Number(b.kind === own) - Number(a.kind === own) || a.id - b.id)[0];
    return { key: "home" + h.id, say: hub ? "この家がまだつながっていないよ。" : hw.accessHint(h) + "　でつなごう。", ...(hub ? { wire: [h, hub] } : { look: h }) };
  }
  return { opening, topic, topics, stuck, site, gate };
})();
if (typeof module !== "undefined") module.exports = Guide;
