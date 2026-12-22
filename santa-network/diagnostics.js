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
  function blocked(g, h, path) {
    const parent = g.parent(h);
    if (!parent)
      return issue(
        "unwired",
        "家が未接続です",
        "家から同じ地域のルーターか中継点へ線を引きましょう。サンタにも直結できます。",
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
    if (parent.kind === "onu" && g.neighbors(parent).length === 1)
      return issue(
        "optic",
        "ONU の局側が未接続です",
        "ONU を同じ地域の OLT へ、OLT を ISP またはルーターへつなぎます。",
        parent,
      );
    if (parent.kind === "firewall" && g.neighbors(parent).length === 1)
      return issue(
        "firewallExit",
        "FW の出口が未接続です",
        "FW の空きポートから、サンタか上流の機器へ線を引きましょう。",
        parent,
      );
    const specialty = net.name(h.job) + "サンタ";
    const servers = g.s.nodes.filter((n) => n.kind === "santa" && n.job === h.job && !n.nextJob);
    if (!servers.length)
      return issue(
        "specialty",
        specialty + "がいません",
        "「サンタ」で専門を選んで設置するか、別のサンタの専門を変えましょう。",
      );
    if (parent.kind === "santa")
      return issue("direct", "直結先の専門が違います", specialty + "のいる網につなぎ替えましょう。", parent);
    if (!servers.some((n) => g.parent(n) && g.parent(n).kind !== "home"))
      return issue(
        "lan",
        specialty + "の LAN が未接続",
        "サンタからルーターか DC スイッチへ線を引きましょう。",
        servers[0],
      );
    const auto = g.route(h, 0, { automatic: true });
    if (auto) {
      const pin = g
        .stops(h, auto.route)
        .find((n) => hw.gateway(n) && n.policy[h.job] && n.policy[h.job] !== auto.dst);
      return issue(
        "pin",
        "指定した転送先に届きません",
        "希望品の転送先を「自動」に戻すと、別のサンタへ届きます。",
        pin,
      );
    }
    if (g.s.routing < 2 && g.route(h, 0, { transit: true }))
      return issue(
        "bgp",
        "中継 AS を通るには BGP-4 が必要",
        "研究するか、目的の地域と直接つなぎましょう。",
        null,
        "routing-1",
      );
    return issue(
      "gap",
      specialty + "への経路がありません",
      "線の交差だけでは乗り換えられません。中継点や地域の出口がつながっているか確認しましょう。",
      parent,
    );
  }
  function bottleneck(g, h, path) {
    const order = g.pending(h);
    let target,
      delay = 0;
    const check = (part, seconds) => {
      if (seconds > delay) {
        delay = seconds;
        target = part;
      }
    };
    for (const e of path.route.map((id) => g.links.get(id))) {
      const active = g.passengers(e).filter((p) => p !== order);
      if (g.slowdown(e) > 1)
        return issue(
          "attack",
          "悪い子の大量通信で回線 " + e.id + " が混雑",
          "防御を研究すると混雑を抑えられます。別経路も試しましょう。",
          e,
          g.s.attack?.risk === 0 ? "security-0" : "security-4",
        );
      if (active.length >= capacity(e))
        check(e, Math.min(...active.map((p) => p.duration * (1 - p.progress))));
    }
    for (const n of g.stops(h, path.route).slice(1)) {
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
        "手紙が届くと、同じ道を逆にたどってプレゼントが戻ります。",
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
    const result = { problem, rows: [], seconds: 0, areas: [] };
    if (!path) return result;
    result.problem ||= bottleneck(g, h, path);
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
    const stops = g.stops(h, path.route);
    for (const [i, id] of path.route.entries()) {
      const e = g.links.get(id),
        n = stops[i + 1];
      const transit = g.travelTime(e) * g.slowdown(e);
      const work = service(n);
      result.seconds += transit * 2 + work * (n.kind === "santa" ? 1 : 2);
      result.rows.push({ e, n, transit, work, busy: g.passengers(e).length, queued: g.queue(n).length });
    }
    return result;
  }
  return { inspect, blocked, label };
})();
if (typeof module !== "undefined") module.exports = Diagnostics;
