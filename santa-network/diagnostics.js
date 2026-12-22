"use strict";
// Read-only prediction. No synthetic order, time advance, research, cache
// write or reward. Each row uses the same capacities and times as a real trip.
const Diagnostics = (() => {
  const net = typeof module !== "undefined" ? require("./engine.js") : Network;
  const { capacity, service, hw, devices } = net;
  const label = (n) =>
    n.kind === "santa"
      ? "サンタ"
      : n.kind === "link"
        ? "回線"
        : n.kind === "home"
          ? "家"
          : devices[n.kind].label;
  const issue = (code, summary, action, target, tech) => ({ code, summary, action, target, tech });
  // Follow only the reachable subscriber network, stopping at its PoP.
  // Equipment elsewhere on the map cannot satisfy a missing local hop.
  function missingAccess(g, h) {
    const reached = new Map(),
      seen = new Set([h.id]),
      queue = [h];
    for (const n of queue) {
      reached.set(n.kind, n);
      if (n.kind === "isp") continue;
      for (const e of g.neighbors(n)) {
        const v = g.nodes.get(net.other(e, n.id));
        if (seen.has(v.id) || !hw.local(v) || v.region !== h.region) continue;
        seen.add(v.id);
        queue.push(v);
      }
    }
    const router = reached.get("router") || reached.get("border");
    if (!router && !h.region && !reached.has("isp") && !reached.has("olt"))
      return issue(
        "router",
        "サンタの手前にルーターを置こう。",
        "家とサンタは違うネットワークです。家からサンタ側のルーターへつなごう。",
        g.parent(h),
      );
    if (reached.has("splitter") && !reached.has("olt"))
      return issue(
        "splitter",
        "スプリッタが OLT につながっていません",
        "スプリッタは光を分けるだけの部品です。局側の1口を OLT につなぎます。",
        reached.get("splitter"),
      );
    if ((h.region || reached.has("olt")) && !reached.has("isp"))
      return issue(
        "isp",
        "この町の PoP につながっていません",
        reached.has("olt") ? "OLT を同じ町の PoP につなごう。" : "家から同じ町の PoP へ線を引こう。",
        reached.get("olt") || h,
      );
    return null;
  }
  // Report the cut between the two endpoints, not an unrelated IX
  // somewhere else on the map. An unconnected end is actionable on tap.
  function exchangeIssue(g, h, servers) {
    function component(start, localOnly) {
      const seen = new Set(start);
      for (const node of seen) {
        for (const edge of g.neighbors(node)) {
          const next = g.nodes.get(net.other(edge, node.id));
          if (!hw.device(next) || next.kind === "dns") continue;
          if (localOnly && (node.kind === "isp" || hw.exchange(next))) continue;
          seen.add(next);
        }
      }
      return [...seen];
    }
    const accessible = component([h], false);
    const sender = accessible.filter((n) => n.kind === "isp");
    if (!sender.length) return null;
    const ends = component(servers, true);
    const dest = ends.filter((n) => n.kind === "isp" && !accessible.includes(n));
    const id = (n) => "PoP " + n.id;
    if (dest.length) {
      const provider = dest[0];
      const openIX = (list) =>
        list
          .flatMap((n) => g.neighbors(n).map((e) => g.nodes.get(net.other(e, n.id))))
          .find((n) => n.kind === "ix" && g.neighbors(n).length === 1);
      const ix = openIX(sender) || openIX(dest);
      if (ix) {
        const missing = accessible.includes(ix) ? provider : sender[0];
        return issue(
          "ix",
          "IX " + ix.id + " の接続が片側だけです",
          "IX " + ix.id + " と " + id(missing) + "（" + net.asName(missing.asIndex) + "）をつなごう。",
          ix,
        );
      }
      return issue(
        "peering",
        id(sender[0]) + " と " + id(provider) + " がつながっていません",
        sender[0].asIndex === provider.asIndex
          ? "同じ会社の PoP どうしを線でつなごう。"
          : "PoP どうしを線でつなぐか、両方を同じ IX につなごう。",
        sender[0],
      );
    }
    const edge = ends.find((n) => n.kind === "router" || n.kind === "border");
    if (edge && !ends.some((n) => n.kind === "isp"))
      return issue(
        "site",
        "サンタ側のルーターが PoP につながっていません",
        label(edge) + " " + edge.id + " から同じ町の PoP へ線を引こう。",
        edge,
      );
    const ix = accessible.find((n) => n.kind === "ix" && g.neighbors(n).length === 1);
    if (ix)
      return issue(
        "ix",
        "IX " + ix.id + " の接続が片側だけです",
        "もう一方にサンタ側の PoP をつなごう。",
        ix,
      );
    return null;
  }
  function invalidExchange(g, home) {
    if (!g.s.nodes.some((n) => n.kind === "ix")) return null;
    // Diagnose only a path to this household's requested server. An unrelated
    // pair of local PoP connections on another IX is not the cause.
    const candidate = g.route(home, 0, { probeLocalIX: true });
    if (!candidate) return null;
    const nodes = g.stops(home, candidate.route);
    for (let i = 1; i < nodes.length - 1; i++) {
      const a = nodes[i - 1],
        ix = nodes[i],
        b = nodes[i + 1];
      if (ix.kind !== "ix" || a.asIndex !== b.asIndex) continue;
      return issue(
        "sameAsIx",
        "PoP " + a.id + " → IX " + ix.id + " → PoP " + b.id + " のルートは通れません。",
        "両方の PoP が同じ会社（" +
          net.asName(a.asIndex) +
          "）です。IX はちがう会社どうしの交換点です。" +
          "PoP " +
          a.id +
          " と PoP " +
          b.id +
          " を直接つなぎます。",
        ix,
      );
    }
    return null;
  }
  function blocked(g, h, path) {
    const parent = g.parent(h);
    if (!parent && g.radios.length && !g.radioReserved(h)) {
      const sites = g.radios.filter((n) => n.region === h.region),
        near = sites.filter((n) => !hw.pairError(h, n) && !g.shaded(n, h)),
        idle = near.find((n) => !g.uplink(n));
      if (idle)
        return issue(
          "backhaul",
          "基地局から先の線がありません",
          hw.radioGuide(idle) + " に1本つなぐと、圏内の家が空き枠の分だけ自動でつながります。",
          idle,
        );
      if (near.length)
        return issue(
          "radioFull",
          "基地局がいっぱいです。",
          "基地局の性能を上げるか、数を増やそう。この家だけ線でつなぐこともできます。",
          near[0],
        );
      if (near.length < sites.length && sites.some((n) => !hw.pairError(h, n)))
        return issue(
          "shade",
          "山のかげで電波が届きません",
          "山が電波をさえぎっています。高い所に基地局を置くか、" + hw.accessHint(h) + " の順に線でつなごう。",
          h,
        );
      if (sites.length)
        return issue("range", "電波が届きません", "近くに基地局を置くか、" + hw.accessHint(h) + " の順に線でつなごう。", h);
    }
    if (!parent && g.unserved(h))
      return issue(
        "provider",
        "この町には、まだ PoP がありません",
        "「研究」で ISP になると、この町に自社の PoP（接続拠点）を置けます。",
        null,
        "business-0",
      );
    if (!parent)
      return issue("unwired", "まだつながっていません", hw.accessHint(h) + " の順につなごう。");
    if (g.needsTLS(h))
      return issue(
        "tls",
        "この家は HTTPS でしか送りません",
        "「研究」で TLS を導入すると、待っていた手紙が送られます。",
        null,
        "security-1",
      );
    if (path && !g.hasAddress(h))
      return issue(
        "address",
        "IP の空きがありません",
        "PoP で「IP を増強」を選ぶと、配布枠が増えて待っていた家がつながります。",
        g.gatewayOf(h),
      );
    if (path) return null;
    if (parent.kind === "firewall" && g.neighbors(parent).length === 1)
      return issue(
        "firewallExit",
        "FW の出口がつながっていません。",
        "FW のもう片方の口をルーターにつなごう。",
        parent,
      );
    const missing = missingAccess(g, h);
    if (missing) return missing;
    const specialty = net.name(h.job) + "サンタ";
    const servers = g.s.nodes.filter((n) => n.kind === "santa" && n.job === h.job && !n.nextJob);
    if (!servers.length)
      return issue(
        "specialty",
        specialty + "がいません",
        "下の「サンタ」から担当を選んで置くか、別のサンタの担当を変えよう。",
      );
    if (h.policy[h.job] && g.route(h, 0, { automatic: true }))
      return issue(
        "pin",
        "指定したサーバーに届きません",
        "家の接続先を「自動」に戻すと、利用できるサンタが選ばれます。",
        h,
      );
    if (!servers.some((n) => g.parent(n)))
      return issue(
        "lan",
        specialty + "がつながっていません。",
        "サンタからルーターかスイッチへ線を引こう。",
        servers[0],
      );
    if (g.s.routing < 2 && g.route(h, 0, { transit: true }))
      return issue(
        "bgp",
        "ほかの会社を通り抜けるには BGP-4 が必要です",
        "「研究」で BGP-4 を導入するか、2つの町の PoP を直接つなごう。",
        null,
        "routing-1",
      );
    const invalid = invalidExchange(g, h);
    if (invalid) return invalid;
    const peering = exchangeIssue(
      g,
      h,
      h.policy[h.job] ? servers.filter((v) => v.id === h.policy[h.job]) : servers,
    );
    if (peering) return peering;
    if (h.region || parent.kind === "isp" || servers.every((n) => n.region !== h.region))
      return issue(
        "uplink",
        "PoP からサンタへ届きません",
        "町と町は PoP どうしでつなごう。サンタ側は PoP → ルーター → サンタ の順です。",
        parent,
      );
    return issue(
      "gap",
      specialty + "への経路がありません。",
      "線が交差していても、そこでは通信できません。ルーターとサンタがつながっているか確認しよう。",
      parent,
    );
  }
  function bottleneck(g, h, path, reply) {
    const order = g.pending(h);
    let target,
      delay = 0;
    const check = (part, seconds) => {
      if (seconds > delay) {
        delay = seconds;
        target = part;
      }
    };
    const legs = [
      [h, path.route],
      [g.nodes.get(path.dst), reply],
    ];
    const stops = new Set();
    for (const [source, route] of legs) {
      let from = source.id;
      for (const id of route) {
        const e = g.links.get(id);
        const active = g.passengers(e, from).filter((p) => p !== order);
        from = net.other(e, from);
        if (from !== h.id) stops.add(g.nodes.get(from));
        if (g.flooded(e))
          return issue(
            "attack",
            "にせの手紙が回線 " + e.id + " をふさいでいます",
            g.nodes.has(g.s.attack?.home) && g.parent(g.nodes.get(g.s.attack.home))?.kind === "radio"
              ? "無線でつながった家から届いています。基地局とサンタの間に FW を置こう。"
              : "悪い子の家とサンタの間に FW を置くか、その家の線を外そう。",
            e,
            g.s.attack?.risk === 4 && g.s.security < net.TECH.length ? "security-4" : null,
          );
        if (e.medium === "radio") {
          const site = g.radioSite(e);
          const others = g.neighbors(site).flatMap((l) => (l.medium === "radio" ? g.waitingFor(l) : [])).filter((p) => p !== order);
          check(site, Math.max(0, (site.airUntil || 0) - g.s.time) + others.length * g.travelTime(e));
          continue;
        }
        if (active.length >= capacity(e))
          check(e, Math.min(...active.map((p) => p.duration * (1 - p.progress))));
      }
    }
    for (const n of stops) {
      const queue = g.queue(n).filter((p) => p !== order && p.phase !== "ready");
      check(
        n,
        queue.reduce(
          (sum, p) => sum + (p.phase === "working" ? p.duration * (1 - p.progress) : service(n)),
          0,
        ),
      );
    }
    if (!target || delay < 0.1)
      return issue(
        "ready",
        "往復できる経路があります",
        "プレゼントが完成した時点で、サンタが家までの経路を選び直します。",
      );
    const name = label(target) + " " + target.id;
    if (target.kind === "radio" && !g.queue(target).some((p) => p !== order && p.phase !== "ready"))
      return issue(
        "airtime",
        "基地局 " + target.id + " の電波が混んでいます",
        "基地局の電波は各家庭が順番に使います。基地局を強化・増設するか、一部の家を有線に切り替えよう。",
        target,
      );
    if (target.kind === "link")
      return issue(
        "link",
        name + " がいっぱいです。",
        "回線を増強すると、一度に運べる量が増えます。",
        target,
      );
    if (target.kind === "santa")
      return issue(
        "server",
        name + " で製作待ちです。",
        "サンタの性能を上げるか、同じ担当のサンタを増やそう。",
        target,
      );
    const exit =
      target.kind === "isp" &&
      g.neighbors(target).some((e) => {
        const peer = g.nodes.get(net.other(e, target.id));
        return peer.kind === "isp" || hw.exchange(peer);
      });
    return issue(
      exit ? "exit" : "queue",
      name + (exit ? " に町どうしの通信が集中しています。" : " で転送待ちです。"),
      exit
        ? "混んでいる PoP の性能を上げるか、別の道を作ろう。"
        : "機器の性能を上げると、1通にかかる時間が短くなります。",
      target,
    );
  }
  function inspect(g, h) {
    const path = g.route(h);
    const problem = blocked(g, h, path);
    const result = { problem, rows: [], back: [], seconds: 0, areas: [] };
    if (!path) return result;
    const server = g.nodes.get(path.dst);
    const reply = g.reply(h, server);
    if (!reply) {
      result.problem = issue(
        "return",
        "家までの帰りの経路がありません。",
        "サンタから家までの道を確認しよう。",
        server,
      );
      return result;
    }
    result.problem ||= bottleneck(g, h, path, reply);
    result.areas = g.asPath(h, path.route);
    result.returnAreas = g.asPath(server, reply);
    result.lookup = g.lookup(h, path.route);
    if (result.lookup?.full && result.problem.code === "ready") {
      const dns = g.nodes.get(result.lookup.full);
      result.problem = issue(
        "resolver",
        "DNS " + dns.id + " がいっぱいです。",
        "今は遠くの DNS を使っています。性能を上げると、同時に調べられる数が増えます。",
        dns,
      );
    }
    result.seconds = result.lookup?.seconds || 0;
    for (const [start, route, rows, gift] of [
      [h, path.route, result.rows, false],
      [server, reply, result.back, true],
    ]) {
      const stops = g.stops(start, route);
      const frames = net.packets(h.job, gift);
      for (const [i, id] of route.entries()) {
        const e = g.links.get(id),
          n = stops[i + 1];
        const transit = g.travelTime(e, net.wireBytes(frames));
        const work = service(n);
        result.seconds += transit + work;
        rows.push({
          e,
          n,
          transit,
          work,
          busy: g.passengers(e, stops[i].id).length,
          queued: g.queue(n).length,
        });
      }
    }
    return result;
  }
  return { inspect, blocked, label };
})();
if (typeof module !== "undefined") module.exports = Diagnostics;
