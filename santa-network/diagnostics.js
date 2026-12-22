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
  // Follow only the reachable subscriber network, stopping at its ISP.
  // Equipment elsewhere on the map cannot satisfy a missing local hop.
  function missingAccess(g, h) {
    const queue = [h],
      seen = new Set([h.id]);
    const reached = new Map();
    for (const n of queue) {
      reached.set(n.kind, n);
      if (n.kind === "isp") continue;
      for (const e of g.neighbors(n)) {
        const v = g.nodes.get(net.other(e, n.id));
        if (seen.has(v.id) || !hw.local(v) || v.region !== h.region) continue;
        if (v.kind === "isp" && hw.optical(h) && n.kind !== "olt") continue;
        seen.add(v.id);
        queue.push(v);
      }
    }
    const router = reached.get("router");
    if (!router && !h.region && h.lan !== 0 && !reached.has("isp") && !reached.has("onu"))
      return issue(
        "router",
        "別 LAN へはルーターが必要です",
        "家か中継点を地域内のルーターにつなぎます。" + hw.accessHint(h),
        g.parent(h),
      );
    const onu = reached.get("onu");
    if (hw.optical(h) && !onu)
      return issue("onu", "この地域は光アクセスです", hw.accessHint(h) + " の順につなぎます。", router || h);
    if (onu && !reached.has("olt"))
      return issue(
        "optic",
        "ONU の局側が未接続です",
        "ONU を同じ地域の OLT へ、OLT を ISP へつなぎます。",
        onu,
      );
    if (h.region && !reached.has("isp"))
      return issue(
        "isp",
        "加入先の ISP が必要です",
        hw.accessHint(h) + " の順につなぎます。",
        reached.get("olt") || router || h,
      );
    return null;
  }
  function invalidExchange(g, home) {
    if (!g.s.nodes.some((n) => n.kind === "ix")) return null;
    // Diagnose only a path to this household's requested server. An unrelated
    // pair of local ISP connections on another IX is not the cause.
    const candidate = g.route(home, 0, { probeLocalIX: true });
    if (!candidate) return null;
    const nodes = g.stops(home, candidate.route);
    for (let i = 1; i < nodes.length - 1; i++) {
      const a = nodes[i - 1],
        ix = nodes[i],
        b = nodes[i + 1];
      if (ix.kind !== "ix" || a.region !== b.region) continue;
      return issue(
        "sameAsIx",
        "ISP " + a.id + " → IX " + ix.id + " → ISP " + b.id + " は通れません",
        "両方の ISP が同じ " +
          net.asName(a.region) +
          " にあります。IX は異なる AS の交換点です。" +
          "ISP " +
          a.id +
          " と ISP " +
          b.id +
          " を直接つなぐか、別の地域の ISP につなぎます。",
        ix,
      );
    }
    return null;
  }
  function blocked(g, h, path) {
    const parent = g.parent(h);
    if (!parent)
      return issue(
        "unwired",
        "家が未接続です",
        hw.accessHint(h) +
          (h.region
            ? " の順につなぎます。家庭用ルーターの設置は不要です。"
            : "。近くの家は中継点でまとめられます。"),
      );
    if (g.needsTLS(h))
      return issue(
        "tls",
        "この家は HTTPS を希望",
        "研究で TLS を導入すると、保留中の手紙が自動で送られます。",
        null,
        "security-1",
      );
    if (path) return null;
    if (parent.kind === "firewall" && g.neighbors(parent).length === 1)
      return issue(
        "firewallExit",
        "FW の出口が未接続です",
        "FW の空きポートから、サンタか上流の機器へ線を引きましょう。",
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
        "「サンタ」で専門を選んで設置するか、別のサンタの専門を変えましょう。",
      );
    if (h.policy[h.job] && g.route(h, 0, { automatic: true }))
      return issue(
        "pin",
        "指定したサーバーに届きません",
        "家の接続先を「自動」に戻すと、利用できるサンタを選び直します。",
        h,
      );
    if (parent.kind === "santa")
      return issue("direct", "直結先の専門が違います", specialty + "のいる網につなぎ替えましょう。", parent);
    if (!servers.some((n) => g.parent(n) && g.parent(n).kind !== "home"))
      return issue(
        "lan",
        specialty + "の LAN が未接続",
        "サンタの横にルーターを取り付けるか、ルーターや DC スイッチへ線を引きます。",
        servers[0],
      );
    if (g.s.routing < 2 && g.route(h, 0, { transit: true }))
      return issue(
        "bgp",
        "中継 AS を通るには BGP-4 が必要",
        "研究するか、両地域の ISP を直接つなぎましょう。",
        null,
        "routing-1",
      );
    const invalid = invalidExchange(g, h);
    if (invalid) return invalid;
    if (h.region || parent.kind === "isp" || servers.every((n) => n.region !== h.region))
      return issue(
        "uplink",
        "ISP からサンタへ届きません",
        "地域間は ISP 同士を接続します。サンタ側は ISP → DC 境界 R またはルーター → サンタの順につなぎます。",
        parent,
      );
    return issue(
      "gap",
      specialty + "への経路がありません",
      "線の交差だけでは乗り換えられません。中継点や地域の出口がつながっているか確認しましょう。",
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
        if (g.slowdown(e) > 1)
          return issue(
            "attack",
            "悪い子の大量通信で回線 " + e.id + " が混雑",
            g.s.attack?.risk === 0
              ? "攻撃元からサンタへの経路に FW を置き、遮断を選びます。"
              : "経路上の FW で制限するか、DDoS 対策を導入します。",
            e,
            g.s.attack?.risk === 0 ? null : "security-4",
          );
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
        "サンタが製作を終えた時点で、家へ戻る経路を選び直します。",
      );
    const name = label(target) + " " + target.id;
    if (target.kind === "link")
      return issue(
        "link",
        name + " が満員です",
        "回線を強化して同時に通れる数を増やすか、別の経路に分散しましょう。",
        target,
      );
    if (target.kind === "santa")
      return issue(
        "server",
        name + " で製作待ち",
        "サンタを強化するか、同じ専門の PC を増設しましょう。",
        target,
      );
    const exit =
      hw.gateway(target) &&
      g.neighbors(target).some((e) => g.peering(e) || ["peer", "transit"].includes(e.medium));
    return issue(
      exit ? "exit" : "queue",
      name + (exit ? " に地域間の通信が集中" : " で転送待ち"),
      exit
        ? "地域の出口をもう1つ作るか、出口の機器を強化しましょう。"
        : "機器を強化するか、中継点を増やして手紙を分散しましょう。",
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
        "家への復路がありません",
        "サンタから家までの経路を確認します。",
        server,
      );
      return result;
    }
    result.problem ||= bottleneck(g, h, path, reply);
    result.areas = g.asPath(h, path.route);
    result.lookup = g.lookup(h, path.route);
    if (result.lookup?.full && result.problem.code === "ready") {
      const dns = g.nodes.get(result.lookup.full);
      result.problem = issue(
        "resolver",
        "DNS " + dns.id + " が満杯です",
        "今回は外部 DNS を使います。設置した DNS を強化すると、同時に調べられる宛先が増えます。",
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
        const transit = g.travelTime(e, net.wireBytes(frames)) * g.slowdown(e);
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
