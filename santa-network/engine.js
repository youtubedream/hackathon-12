// The simulation is independent of rendering and runs in fixed 50 ms steps.
const Network = (() => {
  "use strict";
  const TECH = [
    ["ファイアウォール", 1994, 45, "不正アクセス", "brick-wall"],
    ["TLS", 1999, 100, "手紙の盗み見", "lock-keyhole"],
    ["SHA-256", 2002, 165, "荷物の破損の見落とし", "fingerprint"],
    ["DNSSEC", 2005, 250, "偽の宛先情報", "globe"],
    ["DDoS対策", 2006, 375, "大量通信による混雑", "shield-check"],
  ];
  // Names and years identify the documents behind each game mechanic.
  // The model forwards service requests, never real IP packets.
  const ROUTING = [
    ["OSPF", 1989, 35, "ISP内の混雑を考慮し、複数のサンタがいるときは空いている経路を優先します。", "route"],
    [
      "BGP-4",
      1994,
      85,
      "ISP間で複数の経路があるとき、直接ピアリングとIXの所要時間を比べて選びます。",
      "network",
    ],
    [
      "DiffServ",
      1998,
      155,
      "手紙を出して20秒以上経った注文をISPの待ち列で優先します。",
      "list-ordered",
    ],
    ["高速迂回", 2008, 265, "回線の撤去時に、同じサンタへ別の経路があればロスを防ぎます。", "split"],
  ];
  const HOMES_PER_AREA = 8,
    AREA_W = 1080,
    AREA_H = 800;
  // Stable square spiral: newly opened districts never move an existing LAN.
  function region(index) {
    const ring = Math.ceil((Math.sqrt(index + 1) - 1) / 2);
    const leg = ring * 2,
      offset = index - (leg - 1) ** 2;
    const [dx, dy] = !ring
      ? [0, 0]
      : offset < leg
        ? [ring, 1 - ring + offset]
        : offset < leg * 2
          ? [ring - 1 - (offset - leg), ring]
          : offset < leg * 3
            ? [-ring, ring - 1 - (offset - leg * 2)]
            : [1 - ring + (offset - leg * 3), -ring];
    return { index, x: 600 + dx * AREA_W, y: 400 + dy * AREA_H };
  }
  // Reserve the two documentation ranges, then use private ASN space.
  const asName = (index) =>
    "AS" +
    (index < 16
      ? 64496 + index
      : index < 32
        ? 65536 + index - 16
        : index < 1055
          ? 64512 + index - 32
          : 4200000000 + index - 1055);
  const providerName = (site) => (site.market === "business" ? "法人ISP " : "個人ISP ") + site.id;
  // Simulated WAN uses one private /24 per site, separate from endpoint LANs.
  const octets = (site) => "172." + (16 + (site.subnet >> 8)) + "." + (site.subnet & 255);
  const prefix = (site) => octets(site) + ".0/24";
  function freeNumber(used, first, last) {
    for (let i = first; i <= last; i++) if (!used.has(i)) return i;
    return null;
  }
  const COST = { isp: 0, ix: 0, santa: 60, link: 5 };
  const REWARD = 10;
  const LATE = 35,
    TIMEOUT = 62,
    RATE_WINDOW = 30;
  const UNLOCK = { build: 3, specialization: 6 };
  const X = 1200,
    Y = 800,
    DT = 0.05;
  // Events at an exact second finish the preceding sample. This prevents
  // the last point from jumping to zero at every whole-second boundary.
  const sampleSecond = (t) => Math.max(0, Math.ceil(t - 1e-7) - 1);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const other = (e, id) => (e.a === id ? e.b : e.a);
  const portLimit = (n) => (n.kind === "ix" ? 8 + 4 * n.level : n.kind === "isp" ? 6 + 3 * n.level + (n.carrierPorts || 0) : 1);
  const isEndpoint = (n) => n.kind === "home" || n.kind === "santa";
  function topologyError(a, b) {
    if (a.kind === "ix" || b.kind === "ix")
      return a.kind === "isp" || b.kind === "isp" ? "" : "IXにはISPだけを接続できます";
    if ((a.backbone || b.backbone) && (isEndpoint(a) || isEndpoint(b))) return "上位網には直接契約できません";
    if (isEndpoint(a) && isEndpoint(b)) return "家とサンタはISPに接続します";
    const client = isEndpoint(a) ? a : b, site = client === a ? b : a;
    if (site.market && client.kind === "home" && site.market !== "residential") return "家は個人ISPにつなぎます";
    if (site.market && client.kind === "santa" && site.market !== "business") return "サンタは法人ISPにつなぎます";
    return "";
  }
  const capacity = (e) => [1, 2, 4, 8][e.level];
  const service = (n) => (n.kind === "santa" ? 1.5 : 0.22) / 1.65 ** n.level;
  const queueLimit = (n) => (n.kind === "santa" ? 4 : 5) + n.level * 2;
  const upgradeCost = (n) => ({ santa: 35, isp: 25, ix: 30, link: 15 })[n.kind] * (n.level + 1);
  const name = (x) => (x === "toy" ? "おもちゃ" : "ゲーム機");
  // Octilinear tracks. Move the diagonal along the straight run to separate ports.
  function bends(a, b, fraction) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.min(Math.abs(dx), Math.abs(dy));
    const mx = d * Math.sign(dx),
      my = d * Math.sign(dy);
    const p = { x: a.x + (dx - mx) * fraction, y: a.y + (dy - my) * fraction };
    const q = { x: p.x + mx, y: p.y + my };
    return [a, p, q, b]
      .filter((v, i, arr) => !i || dist(arr[i - 1], v) > 0.01)
      .map(({ x, y }) => ({ x, y }));
  }
  function segmentDistance(p, a, b) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
  }
  function pathDistance(p, path) {
    let distance = Infinity;
    for (let i = 1; i < path.length; i++)
      distance = Math.min(distance, segmentDistance(p, path[i - 1], path[i]));
    return distance;
  }
  const pathLength = (path) => path.slice(1).reduce((sum, p, i) => sum + dist(path[i], p), 0);
  const straight = (u, v) => Math.abs(u.x * v.y - u.y * v.x) < 0.0001;
  const vec = (p, q) => ({ x: q.x - p.x, y: q.y - p.y });
  const dot = (u, v) => u.x * v.x + u.y * v.y;
  // Remove zero-length and collinear segments. A connector can turn 45 or
  // 90 degrees, but it must never fold back on itself at a corner.
  function cleanPath(points) {
    const path = [];
    for (const { x, y } of points) {
      const p = { x, y };
      if (path.length && dist(path.at(-1), p) < 0.01) continue;
      if (path.length >= 2) {
        const a = vec(path.at(-2), path.at(-1)),
          b = vec(path.at(-1), p);
        if (dot(a, b) < -0.001) return null;
        if (straight(a, b)) path.pop();
      }
      path.push(p);
    }
    return path;
  }
  const directions = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];
  // A clear diagonal is preferable to a long detour. Parallel sections on top
  // of each other are worse than a crossing, which the white casing separates.
  function overlapCost(p, q, line) {
    const { a, b, v } = line,
      u = vec(p, q);
    if (!straight(u, v)) return 0;
    const len = Math.hypot(u.x, u.y),
      delta = vec(p, a);
    const gap = Math.abs(delta.x * u.y - delta.y * u.x) / len;
    if (gap > 19) return 0;
    const x = dot(u, delta) / len,
      y = dot(u, vec(p, b)) / len;
    const overlap = Math.min(len, Math.max(x, y)) - Math.max(0, Math.min(x, y));
    return Math.max(0, overlap - 28) * (19 - gap) * 0.38;
  }
  function planWire(a, b, sites, lines) {
    // All candidate detours extend at most 165 units past an end. Even
    // with clearance for the largest station, distant sites cannot matter.
    const left = Math.min(a.x, b.x) - 230,
      right = Math.max(a.x, b.x) + 230;
    const top = Math.min(a.y, b.y) - 230,
      bottom = Math.max(a.y, b.y) + 230;
    const obstacles = sites.filter(
      (n) => n !== a && n !== b && n.x >= left && n.x <= right && n.y >= top && n.y <= bottom,
    );
    const segments = [];
    for (const path of lines)
      for (let i = 1; i < path.length; i++) {
        const p = path[i - 1],
          q = path[i];
        if (
          Math.max(p.x, q.x) < left ||
          Math.min(p.x, q.x) > right ||
          Math.max(p.y, q.y) < top ||
          Math.min(p.y, q.y) > bottom
        )
          continue;
        segments.push({ a: p, b: q, v: vec(p, q) });
      }
    let best = null,
      minimum = Infinity,
      bestPenalty = Infinity;
    const examine = (points) => {
      const path = cleanPath(points);
      if (!path) return;
      let cost = pathLength(path) + (path.length - 2) * 14;
      for (let i = 1; i < path.length - 1; i++) {
        if (Math.abs(dot(vec(path[i - 1], path[i]), vec(path[i], path[i + 1]))) < 0.001) cost += 19;
      }
      if (cost >= minimum) return;
      const base = cost;
      for (const n of obstacles) {
        const margin = n.kind === "santa" ? 65 : !isEndpoint(n) ? 52 : 43;
        cost += Math.max(0, margin - pathDistance(n, path)) * 33;
        if (cost >= minimum) return;
      }
      for (let i = 1; i < path.length; i++) {
        for (const line of segments) {
          cost += overlapCost(path[i - 1], path[i], line);
          if (cost >= minimum) return;
        }
      }
      if (cost < minimum) {
        best = path;
        minimum = cost;
        bestPenalty = cost - base;
      }
    };
    // Resolve ties the same way for taps and for a drag in either direction.
    const [start, end] = a.id < b.id ? [a, b] : [b, a];
    for (const f of [0, 1, 0.5, 0.25, 0.75]) examine(bends(start, end, f));
    if (bestPenalty > 8) {
      // When a straight run would obscure a house, try offsets at both ends.
      for (const [from, to] of [
        [start, end],
        [end, start],
      ]) {
        for (const [dx, dy] of directions) {
          if (dx * (to.x - from.x) + dy * (to.y - from.y) < -0.01) continue;
          for (const d of [54, 83, 120, 165]) {
            const via = { x: from.x + dx * d, y: from.y + dy * d };
            if (dist(via, to) < 24) continue;
            for (const f of [0, 1, 0.5]) {
              const route = [from, ...bends(via, to, f)];
              examine(from === start ? route : route.reverse());
            }
          }
        }
      }
    }
    return a === start ? best : best.reverse();
  }
  // n is the current number of homes. Keep the first three milestones predictable
  // even when the player invests early. Then gradually lengthen the intervals.
  function goal(n, level = 0) {
    if (n <= 3) return [0, 3, 6, 10][n];
    const k = n - 3;
    // As more families can send letters simultaneously, grow the interval
    // quadratically as well. Faster delivery still brings forward each milestone.
    const extra = (k * (9 + k)) / 2 + Math.max(0, k - 9) ** 2;
    return 10 + Math.ceil((extra * 5) / (5 + level));
  }
  function empty(sandbox = false) {
    return {
      version: 3,
      regions: 1,
      routing: 0,
      recovered: 0,
      sandbox,
      points: 0,
      delivered: 0,
      rep: 100,
      security: 0,
      time: 0,
      nextId: 1,
      rings: 0,
      nodes: [],
      links: [],
      orders: [],
      lost: 0,
      late: 0,
      incidents: 0,
      blocked: 0,
      events: [],
      ended: false,
      started: false,
      opening: false,
      requests: 0,
      recent: [],
      history: [],
      historyFrom: 0,
      lastPenalty: null,
      lastDelivery: null,
      nextHome: 0,
      nextRisk: 100,
      risk: 0,
      announced: false,
      consoleIntroduced: false,
      slowUntil: 0,
    };
  }
  class Game {
    constructor(state) {
      this.s = state || empty();
      this.s.rings ??= 0;
      this.s.recent ??= [];
      // Older v3 saves can continue. Do not fabricate samples for time
      // before recording started in that game.
      this.s.history ??= [];
      this.s.historyFrom ??= sampleSecond(this.s.time);
      this.reindex();
    }
    areas() {
      if (this.districts?.length !== this.s.regions)
        this.districts = Array.from({ length: this.s.regions }, (_, i) => region(i));
      return this.districts;
    }
    regionAt(p) {
      return this.areas().find((a) => Math.abs(p.x - a.x) < AREA_W / 2 && Math.abs(p.y - a.y) < AREA_H / 2);
    }
    openRegion() {
      const area = region(this.s.regions++);
      this.s.rings = Math.max(
        this.s.rings,
        Math.ceil(Math.max(Math.abs(area.x - 600), Math.abs(area.y - 400)) / 144),
      );
      this.revision++;
      return area;
    }
    members(ix) {
      return [...new Set(this.neighbors(ix).map((e) => this.nodes.get(other(e, ix.id)).asn))];
    }
    peering(e) {
      const a = this.nodes.get(e.a), b = this.nodes.get(e.b);
      return a.kind === "ix" || b.kind === "ix" || (a.kind === "isp" && b.kind === "isp" && a.asn !== b.asn);
    }
    asPath(home, route) {
      const path = [];
      let at = home.id;
      for (const id of route) {
        const e = this.links.get(id);
        if (!e || (e.a !== at && e.b !== at)) return [];
        at = other(e, at);
        const node = this.nodes.get(at);
        if (node.kind !== "isp") continue;
        const area = node.asn;
        if (path.at(-1) !== area) path.push(area);
      }
      return path;
    }
    reindex() {
      this.nodes = new Map(this.s.nodes.map((n) => [n.id, n]));
      this.links = new Map(this.s.links.map((e) => [e.id, e]));
      this.adj = new Map(this.s.nodes.map((n) => [n.id, []]));
      for (const e of this.s.links) {
        this.adj.get(e.a).push(e);
        this.adj.get(e.b).push(e);
      }
      this.revision = (this.revision || 0) + 1;
    }
    event(type, data = {}) {
      this.s.events.push({ type, ...data });
    }
    // Sparse one-second samples: time, toy requests and deliveries, then
    // game-console requests and deliveries. A retry is not a new letter.
    record(home, delivered) {
      const { history, time } = this.s;
      const second = sampleSecond(time);
      if (history.at(-1)?.[0] !== second) history.push([second, 0, 0, 0, 0]);
      const channel = this.nodes.get(home).job === "toy" ? 1 : 3;
      history.at(-1)[channel + Number(delivered)]++;
    }
    activity(windowSeconds = 60, job = "all") {
      const end = sampleSecond(this.s.time);
      const span = [60, 600, 3600].includes(windowSeconds) ? windowSeconds : 60;
      const start = Math.max(this.s.historyFrom, end - span + 1);
      const seconds = end - start + 1;
      const count = Math.min(60, seconds);
      const boundary = (i) => Math.ceil((i * seconds) / count);
      const bins = Array.from({ length: count }, (_, i) => ({
        from: start + boundary(i),
        seconds: boundary(i + 1) - boundary(i),
        sent: 0,
        delivered: 0,
      }));
      let sent = 0,
        delivered = 0;
      for (const [second, m1, d1, m2, d2] of this.s.history) {
        if (second < start || second > end) continue;
        const bin = bins[Math.floor(((second - start) * count) / seconds)];
        const letters = job === "toy" ? m1 : job === "game" ? m2 : m1 + m2;
        const gifts = job === "toy" ? d1 : job === "game" ? d2 : d1 + d2;
        bin.sent += letters;
        bin.delivered += gifts;
        sent += letters;
        delivered += gifts;
      }
      return { sent, delivered, bins, seconds };
    }
    waitingHomes(job = "all") {
      const pending = new Map(this.s.orders.map((o) => [o.home, o]));
      const list = [];
      for (const h of this.homes()) {
        if (job !== "all" && h.job !== job) continue;
        const o = pending.get(h.id);
        const connected = !!this.parent(h);
        if (!o && connected) continue;
        const unreachable = connected && o.phase === "waiting" && !this.route(h);
        const state = !connected
          ? "unwired"
          : unreachable
            ? "unreachable"
            : o.late
              ? "late"
              : o.phase === "working" && o.at === o.dst
                ? "working"
                : o.phase === "queued" || o.phase === "ready"
                  ? "queue"
                  : o.phase === "waiting"
                    ? "waiting"
                    : o.gift
                      ? "delivering"
                      : "request";
        list.push({ home: h, age: o?.age || 0, state, urgent: !connected || unreachable || !!o?.late });
      }
      return list.sort(
        (a, b) => Number(b.urgent) - Number(a.urgent) || b.age - a.age || a.home.id - b.home.id,
      );
    }
    rate() {
      const span = Math.min(RATE_WINDOW, Math.max(1, this.s.time));
      return (this.s.recent.length * REWARD) / span;
    }
    unlocked(feature) {
      return !this.s.opening && (this.s.sandbox || this.s.delivered >= UNLOCK[feature]);
    }
    canPay(cost) {
      return this.s.sandbox || this.s.points >= cost;
    }
    pay(cost) {
      if (!this.s.sandbox) this.s.points -= cost;
    }
    start() {
      this.s.started = true;
      this.s.opening = false;
    }
    neighbors(n) {
      return this.adj.get(n.id);
    }
    parent(n) {
      const edge = this.neighbors(n)[0];
      return edge && this.nodes.get(other(edge, n.id));
    }
    // Each premises has its own LAN. Its gateway survives ISP changes.
    router(n) {
      if (!isEndpoint(n)) return null;
      const subnet = n.id % 65536;
      const prefix = "10." + Math.floor(subnet / 256) + "." + (subnet % 256);
      return { gateway: prefix + ".1", host: prefix + ".2", isp: this.parent(n) };
    }
    ipv4(n) {
      const site = this.parent(n);
      return site ? octets(site) + "." + this.neighbors(n)[0].host : "未契約";
    }
    freeHost(site) {
      return freeNumber(new Set(this.neighbors(site).map((line) => line.host)), 2, 254);
    }
    address(n) {
      return this.router(n)?.host ?? "未接続";
    }
    placeError(kind, x, y, managed = false, moving = null) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return "地図の内側に置いてください";
      if (!managed && !this.canPay(COST[kind] || 0)) return "ポイントが足りません";
      const area = this.regionAt({ x, y });
      if (!area || Math.abs(x - area.x) > AREA_W / 2 - 32 || Math.abs(y - area.y) > AREA_H / 2 - 50)
        return "地域の内側に置いてください";
      if (
        this.s.nodes.some((n) => n !== moving && dist(n, { x, y }) < (kind === "santa" || n.kind === "santa" ? 121 : 103))
      )
        return "ほかの設備から少し離してください";
      if (this.s.links.some((e) => e.a !== moving?.id && e.b !== moving?.id && pathDistance({ x, y }, this.path(e)) < (kind === "santa" ? 49 : 39)))
        return "回線から少し離してください";
      return "";
    }
    add(kind, x, y, job, initial = false) {
      if (
        !["home", "isp", "ix", "santa"].includes(kind) ||
        (isEndpoint({ kind }) && !["toy", "game"].includes(job))
      )
        return null;
      if (!initial && this.placeError(kind, x, y)) return null;
      const spent = initial ? 0 : COST[kind] || 0;
      this.pay(spent);
      const n = {
        kind,
        x,
        y,
        id: this.s.nextId++,
        region: this.regionAt({ x, y })?.index ?? 0,
        level: 0,
        job,
        spent,
        policy: { toy: 0, game: 0 },
        ready: 0,
      };
      if (kind === "isp") {
        n.market = job === "business" ? "business" : "residential";
        n.job = null;
        n.asn = freeNumber(new Set(this.s.nodes.map((site) => site.asn)), 0, 65535);
        n.subnet = freeNumber(new Set(this.s.nodes.map((site) => site.subnet)), 0, 4095);
        if (n.subnet === null) {
          this.pay(-spent);
          this.s.nextId--;
          return null;
        }
      }
      this.s.nodes.push(n);
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
      this.revision++;
      return n;
    }
    path(e) {
      return e.path || bends(this.nodes.get(e.a), this.nodes.get(e.b), e.bend);
    }
    plan(a, b) {
      const client = isEndpoint(a) ? a : b;
      const old = isEndpoint(client) ? this.neighbors(client)[0] : null;
      return planWire(
        a,
        b,
        this.s.nodes,
        this.s.links.filter((e) => e !== old).map((e) => this.path(e)),
      );
    }
    wireError(a, b) {
      if (a?.kind === "isp" && b && isEndpoint(b)) return this.wireError(b, a);
      if (!a || !isEndpoint(a) || b?.kind !== "isp" || this.nodes.get(a.id) !== a || !this.parent(a))
        return this.connectError(a, b);
      if (this.nodes.get(b.id) !== b) return "ISPを選択してください";
      const error = topologyError(a, b);
      if (error) return error;
      if (this.parent(a) === b) return "すでに接続されています";
      if (this.neighbors(b).length >= portLimit(b)) return "ISPのポートが満杯です";
      return "";
    }
    // The access cable is moved as one transaction: never strand a house
    // because the intended new port was taken, and keep its paid upgrades.
    wire(a, b) {
      if (this.wireError(a, b)) return null;
      if (a.kind === "isp" && isEndpoint(b)) [a, b] = [b, a];
      if (!isEndpoint(a) || !this.parent(a)) return this.connect(a, b);
      const old = this.neighbors(a)[0];
      const path = this.plan(a, b);
      old.a = a.id;
      old.b = b.id;
      old.host = this.freeHost(b);
      old.path = path;
      old.len = pathLength(path);
      this.reindex();
      for (const order of this.s.orders) {
        if (order.home !== a.id && order.dst !== a.id) continue;
        // A planned move restarts the same request without charging a loss.
        // The original age is retained. Fast reroute also retains finished work.
        if (this.s.routing < 4 || !this.reroute(order)) this.retry(order, false);
        order.retryAt = 0;
      }
      return old;
    }
    moveError(n, x, y) {
      if (!n || this.nodes.get(n.id) !== n || !["isp", "ix"].includes(n.kind))
        return "移動できるのはISPとIXです";
      return this.placeError(n.kind, x, y, true, n);
    }
    move(n, x, y) {
      if (this.moveError(n, x, y)) return false;
      Object.assign(n, { x, y, region: this.regionAt({ x, y }).index });
      const attached = this.neighbors(n);
      const paths = this.s.links.filter((e) => !attached.includes(e)).map((e) => this.path(e));
      for (const e of attached) {
        e.path = planWire(this.nodes.get(e.a), this.nodes.get(e.b), this.s.nodes, paths);
        e.len = pathLength(e.path);
        paths.push(e.path);
      }
      this.revision++;
      return true;
    }
    linkPrice(a, b) {
      if (a.starter && b.starter) return 0;
      const endpoint = isEndpoint(a) ? a : b;
      return endpoint.starter && isEndpoint(endpoint) ? 0 : COST.link;
    }
    connectError(a, b, initial = false) {
      if (!a || !b || a === b || this.nodes.get(a.id) !== a || this.nodes.get(b.id) !== b)
        return "別の接続先を選んでください";
      const error = topologyError(a, b);
      if (error) return error;
      if (this.neighbors(a).some((e) => other(e, a.id) === b.id)) return "すでに接続されています";
      for (const n of [a, b])
        if (this.neighbors(n).length >= portLimit(n)) {
          return !isEndpoint(n)
            ? "ポートが満杯です。設備を強化してください"
            : "この家は接続済みです。先に回線を撤去してください";
        }
      if (!initial && !this.canPay(this.linkPrice(a, b))) return "ポイントが足りません";
      return "";
    }
    connect(a, b, bend, initial = false) {
      if (this.connectError(a, b, initial)) return null;
      const spent = initial ? 0 : this.linkPrice(a, b);
      this.pay(spent);
      const path = typeof bend === "number" ? bends(a, b, bend) : this.plan(a, b);
      const e = {
        kind: "link",
        id: this.s.nextId++,
        a: a.id,
        b: b.id,
        level: 0,
        spent,
        path,
        len: pathLength(path),
      };
      if (a.kind === "ix" || b.kind === "ix") e.rs = true;
      if (isEndpoint(a) || isEndpoint(b)) e.host = this.freeHost(isEndpoint(a) ? b : a);
      this.links.set(e.id, e);
      this.s.links.push(e);
      this.neighbors(a).push(e);
      this.neighbors(b).push(e);
      this.revision++;
      if (!initial) {
        if (!this.s.opening || a.kind === "home" || b.kind === "home") this.start();
        for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      }
      return e;
    }
    upgrade(n) {
      if (
        !n ||
        (this.nodes.get(n.id) || this.links.get(n.id)) !== n ||
        n.kind === "home" ||
        n.level >= 3 ||
        !this.canPay(upgradeCost(n))
      )
        return false;
      const price = upgradeCost(n);
      n.spent += price;
      this.pay(price);
      n.level++;
      this.revision++;
      return true;
    }
    changeJob(n, job) {
      if (n?.kind !== "santa" || this.nodes.get(n.id) !== n || !["toy", "game"].includes(job)) return false;
      n.nextJob = null;
      if (job !== n.job && this.s.orders.some((o) => o.dst === n.id && !o.gift)) {
        // Drain accepted requests before switching. New letters use other servers.
        n.nextJob = job;
        this.revision++;
        return true;
      }
      n.job = job;
      this.clearPolicies();
      this.revision++;
      return true;
    }
    clearPolicies() {
      for (const n of this.s.nodes)
        if (n.kind === "home") {
          for (const key of ["toy", "game"])
            if (this.nodes.get(n.policy[key])?.job !== key) n.policy[key] = 0;
        }
    }
    refund(n) {
      return n.kind === "home"
        ? 0
        : n.spent + (n.kind === "link" ? 0 : this.neighbors(n).reduce((s, e) => s + e.spent, 0));
    }
    canRemove(n) {
      return (
        !!n &&
        !n.starter &&
        !n.managed &&
        n.kind !== "home" &&
        !this.s.opening &&
        !this.s.ended &&
        (n.kind === "link" ? this.links : this.nodes).get(n.id) === n
      );
    }
    // The hold preview must predict the same losses even when rerouting
    // can save some of the affected requests. Don't copy the hour of stats.
    removalPreview(n) {
      if (!this.canRemove(n)) return null;
      const s = this.s;
      const lines = (n.kind === "link" ? [n] : this.neighbors(n)).map((e) => e.id);
      const affected = s.orders.filter(
        (o) => o.phase !== "waiting" && o.route.some((id) => lines.includes(id)),
      ).length;
      let lost = affected;
      if (s.routing >= 4 && affected) {
        const copy = new Game(JSON.parse(JSON.stringify({ ...s, events: [], history: [], recent: [] })));
        copy.remove(copy.nodes.get(n.id) || copy.links.get(n.id));
        lost = copy.s.lost - s.lost;
      }
      return { lines, refund: s.sandbox ? 0 : this.refund(n), lost, diverted: affected - lost };
    }
    remove(n) {
      if (!this.canRemove(n)) return false;
      const edges = new Set(n.kind === "link" ? [n] : this.neighbors(n));
      this.pay(-this.refund(n));
      this.s.links = this.s.links.filter((e) => !edges.has(e));
      this.s.nodes = this.s.nodes.filter((v) => v !== n);
      this.reindex();
      this.clearPolicies();
      // A broken route invalidates the whole round trip, even if on a different hop.
      for (const o of this.s.orders)
        if (o.route.some((id) => !this.links.has(id))) {
          if (this.s.routing < 4 || !this.reroute(o)) this.retry(o, o.phase !== "waiting", "removed");
        }
      return true;
    }
    reroute(o) {
      if (!o.dst || !this.nodes.has(o.dst)) return false;
      const home = this.nodes.get(o.home), server = this.nodes.get(o.dst);
      const path = o.gift ? this.pathTo(server, home) : this.pathTo(home, server);
      if (!path) return false;
      // Keep completed work and, when possible, the hop already in progress.
      let at = o.gift ? o.dst : o.home;
      const stops = [at];
      for (const id of path) {
        at = other(this.links.get(id), at);
        stops.push(at);
      }
      const step = stops.indexOf(o.at);
      o.route = path;
      o.step = Math.max(0, step);
      if (step < 0 || (o.phase === "travel" && path[step] !== o.edge)) {
        o.at = stops[o.step];
        o.edge = null;
        o.phase = "ready";
      }
      this.s.recovered++;
      this.event("recovered", { id: o.home });
      return true;
    }
    buyRouting() {
      const tech = ROUTING[this.s.routing];
      if (!tech || !this.canPay(tech[2])) return false;
      this.pay(tech[2]);
      this.s.routing++;
      for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      this.revision++;
      return true;
    }
    buyTech() {
      const tech = TECH[this.s.security];
      if (!tech || !this.canPay(tech[2])) return false;
      this.pay(tech[2]);
      this.s.security++;
      this.revision++;
      return true;
    }
    homes() {
      return this.s.nodes.filter((n) => n.kind === "home");
    }
    pending(n) {
      return this.s.orders.find((o) => o.home === n.id);
    }
    passengers(e) {
      return this.s.orders.filter((o) => o.edge === e.id);
    }
    queue(n) {
      return this.s.orders.filter((o) => o.at === n.id && o.phase !== "travel");
    }
    travelTime(e) {
      return Math.max(0.38, e.len / (305 * (1 + e.level * 0.34)));
    }
    // Build one forwarding table per advertised site prefix. The IX fabric
    // supplies two physical hops, but a route-server session adds no AS.
    advertisements(site) {
      const sessions = [];
      for (const line of this.neighbors(site)) {
        const next = this.nodes.get(other(line, site.id));
        if (next.kind === "isp") {
          const role = next.asn === site.asn ? "internal" :
            !line.customer ? "peer" : line.customer === site.id ? "customer" : "provider";
          sessions.push({ next, role, via: [line.id] });
        } else if (next.kind === "ix" && line.rs) {
          for (const port of this.neighbors(next)) {
            if (!port.rs || port === line) continue;
            const member = this.nodes.get(other(port, next.id));
            if (member.asn !== site.asn)
              sessions.push({ next: member, role: "peer", via: [port.id, line.id] });
          }
        }
      }
      return sessions;
    }
    // Propagate from the origin outwards. Local/customer routes are processed
    // before peers, then provider routes. Only the selected route is exported.
    forwarding(origin) {
      // Only internal links have load-sensitive weights. Without them the
      // control plane remains stable until a topology or policy change.
      if (this.tableRevision !== this.revision) {
        this.tableRevision = this.revision;
        this.tables = new Map();
        this.dynamic = this.s.routing && this.s.links.some((e) => {
          const a = this.nodes.get(e.a), b = this.nodes.get(e.b);
          return a.kind === "isp" && b.kind === "isp" && a.asn === b.asn;
        });
      }
      if (this.dynamic && this.tableTime !== this.s.time) {
        this.tableTime = this.s.time;
        this.tables.clear();
      }
      const network = prefix(origin);
      if (this.tables.has(network)) return this.tables.get(network);
      const table = new Map();
      const open = [{ site: origin, rank: 0, path: [origin.asn], lines: [], cost: 0 }];
      const preference = { customer: 1, peer: 2, provider: 3 };
      const compare = (a, b) => a.rank - b.rank || a.path.length - b.path.length ||
        (this.s.routing < 2 && a.rank === preference.peer ? a.lines.length - b.lines.length : 0) ||
        a.cost - b.cost || a.site.id - b.site.id;
      while (open.length) {
        open.sort((a, b) => compare(b, a));
        const current = open.pop();
        if (table.has(current.site.id)) continue;
        table.set(current.site.id, current);
        for (const { next, role, via } of this.advertisements(current.site)) {
          if (table.has(next.id)) continue;
          const internal = role === "internal";
          // An AS may only export peer/provider-learned routes to customers.
          if (!internal && (current.path.includes(next.asn) ||
              (current.rank > 1 && role !== "provider"))) continue;
          const rank = internal ? current.rank : preference[role];
          // An IX adds switching time but no autonomous system to AS_PATH.
          const fabric = via.length === 2 && this.nodes.get(other(this.links.get(via[0]), next.id));
          let cost = current.cost + (fabric ? service(fabric) : 0);
          for (const id of via) {
            const line = this.links.get(id);
            const load = internal && this.s.routing ? this.passengers(line).length : 0;
            cost += this.travelTime(line) * (1 + 0.9 * load / capacity(line));
          }
          if (internal && this.s.routing)
            cost += service(next) * this.queue(next).length;
          open.push({ site: next, rank, cost, lines: [...via, ...current.lines],
            path: internal ? current.path : [next.asn, ...current.path] });
        }
      }
      this.tables.set(network, table);
      return table;
    }
    // The application resolves a service to an endpoint. Routers only
    // look up the destination prefix, independent of the requested gift.
    pathTo(source, destination) {
      const from = this.parent(source), to = this.parent(destination);
      if (!from || !to) return null;
      const selected = this.forwarding(to).get(from.id);
      if (!selected) return null;
      return [this.neighbors(source)[0].id, ...selected.lines, this.neighbors(destination)[0].id];
    }
    route(home, accepted = 0) {
      const ingress = this.parent(home);
      if (!ingress) return null;
      const pinned = accepted || home.policy[home.job];
      let best = null, minimum = Infinity;
      for (const server of this.s.nodes) {
        if (server.kind !== "santa" || (pinned && server.id !== pinned) ||
            (!accepted && (server.nextJob || server.job !== home.job))) continue;
        const route = this.pathTo(home, server);
        if (!route) continue;
        let cost = service(server);
        for (const id of route) {
          const line = this.links.get(id);
          cost += this.travelTime(line);
          if (this.s.routing && !this.peering(line)) {
            const site = this.nodes.get(line.a).kind === "isp" ? this.nodes.get(line.a) : this.nodes.get(line.b);
            cost += service(site) * this.queue(site).length;
          }
        }
        if (cost >= minimum) continue;
        for (const order of this.s.orders) {
          if ((order.at === server.id && order.phase !== "travel") ||
              (order.dst === server.id && !order.gift && order.at !== server.id)) cost += service(server);
        }
        if (cost < minimum) {
          minimum = cost;
          best = { dst: server.id, route };
        }
      }
      return best;
    }
    precedes(a, b, n) {
      if (n.kind === "isp" && this.s.routing >= 3 && a.age >= 20 !== b.age >= 20) return a.age >= 20;
      return a.entered < b.entered || (a.entered === b.entered && a.home < b.home);
    }
    request(home) {
      if (this.pending(home)) return this.pending(home);
      const o = {
        sent: false,
        home: home.id,
        age: 0,
        late: false,
        route: [],
        gift: false,
        at: home.id,
        step: 0,
        phase: "waiting",
        retryAt: 0,
      };
      this.s.orders.push(o);
      return o;
    }
    penalize(amount, cause, home, reason) {
      const s = this.s;
      if (!s.sandbox && s.started && !s.ended) {
        s.rep = Math.max(0, s.rep - amount);
        s.lastPenalty = { cause, amount };
        if (home) Object.assign(s.lastPenalty, { home, reason });
        if (s.rep === 0) s.ended = true;
      }
    }
    retry(o, lost, reason) {
      if (lost) {
        this.s.lost++;
        this.penalize(3, "パケットロス", o.home, reason);
        this.event("loss", { id: o.home });
      }
      Object.assign(o, {
        phase: "waiting",
        edge: null,
        step: 0,
        at: o.home,
        dst: null,
        route: [],
        gift: false,
        retryAt: this.s.time + 1.25,
      });
    }
    arrive(o) {
      const e = this.links.get(o.edge);
      o.at = other(e, o.at);
      o.edge = null;
      o.step++;
      if (o.at === o.home) {
        this.s.delivered++;
        this.s.lastDelivery = this.s.time;
        this.s.recent.push(this.s.time);
        this.record(o.home, true);
        if (!this.s.sandbox) this.s.points += REWARD;
        this.nodes.get(o.home).ready = this.s.time + Math.max(0.85, 1.65 - this.s.security * 0.14);
        this.event("delivered", { id: o.home });
        o.phase = "done";
        return;
      }
      const n = this.nodes.get(o.at);
      if (this.queue(n).length >= queueLimit(n)) return this.retry(o, true, "full");
      o.phase = "queued";
      o.entered = this.s.time;
    }
    advance(o) {
      const s = this.s;
      o.age += DT;
      if (o.age >= LATE && !o.late && s.started) {
        o.late = true;
        s.late++;
        this.penalize(4, "配達の遅延", o.home, "late");
        this.event("late", { id: o.home });
      }
      if (o.age >= TIMEOUT && s.started) {
        this.retry(o, true, "timeout");
        o.age = 0;
        o.late = false;
        return;
      }
      if (o.phase === "waiting") {
        if (s.time < o.retryAt) return;
        const r = this.route(this.nodes.get(o.home));
        if (!r) {
          o.retryAt = s.time + 0.5;
          return;
        }
        Object.assign(o, r, { phase: "ready" });
      }
      if (o.phase === "travel") {
        o.progress += DT / o.duration;
        if (o.progress >= 1) this.arrive(o);
        return;
      }
      const n = this.nodes.get(o.at);
      if (o.phase === "queued") {
        const others = this.queue(n).filter((p) => p !== o);
        if (others.some((p) => p.phase === "working" || (p.phase === "queued" && this.precedes(p, o, n))))
          return;
        o.phase = "working";
        o.progress = 0;
        o.duration = service(n);
      }
      if (o.phase === "working") {
        o.progress += DT / o.duration;
        if (o.progress < 1) return;
        if (n.kind === "santa") {
          const reply = this.pathTo(n, this.nodes.get(o.home));
          if (!reply) return this.retry(o, true, "removed");
          o.gift = true;
          o.route = reply;
          o.step = 0;
        }
        o.phase = "ready";
      }
      if (o.phase === "ready") {
        const e = this.links.get(o.route[o.step]);
        if (this.passengers(e).length >= capacity(e)) return;
        if (!o.sent) {
          o.sent = true;
          s.requests++;
          this.record(o.home, false);
        }
        o.edge = e.id;
        o.phase = "travel";
        o.progress = 0;
        o.duration = this.travelTime(e) * (s.time < s.slowUntil ? 2 : 1);
      }
    }
    targetCount() {
      let total = 1;
      while (this.s.delivered >= goal(total, this.s.security)) total++;
      return total;
    }
    growth() {
      const n = this.homes().length,
        previous = goal(n - 1, this.s.security),
        next = goal(n, this.s.security);
      return {
        n,
        previous,
        next,
        remaining: Math.max(0, next - this.s.delivered),
        done: Math.max(0, Math.min(this.s.delivered - previous, next - previous)),
        total: next - previous,
      };
    }
    spawn() {
      const count = this.homes().length;
      const areaIndex = Math.floor(count / HOMES_PER_AREA);
      let area = this.areas()[areaIndex] || this.openRegion();
      const job = count < 3 ? "toy" : count === 3 ? "game" : (count * 7 + 1) % 11 < 5 ? "game" : "toy";
      // Pick a site with space for its wish balloon. The first home in a
      // district is deliberately close to a neighbouring network.
      const candidates = [
        [745, 590],
        [377, 534],
        [910, 215],
        [566, 165],
        [289, 210],
        [969, 512],
        [543, 666],
        [150, 384],
        [991, 358],
        [871, 700],
        [141, 583],
        [359, 708],
        [175, 147],
        [705, 123],
        [1065, 656],
        [450, 116],
        [1039, 94],
        [228, 698],
        [140, 686],
        [670, 716],
        [130, 275],
        [1020, 222],
        [842, 467],
      ];
      if (area.index > 0) {
        const old = region(area.index - 1);
        const dx = Math.sign(old.x - area.x),
          dy = Math.sign(old.y - area.y);
        candidates.unshift([600 + dx * 298 + dy * 109, 400 + dy * 176 + dx * 68]);
        // Mirror and stagger developments without randomizing the saved map.
        const shift = (area.index * 5) % 11;
        candidates.push(...candidates.splice(1, shift));
        for (let i = 1; i < candidates.length; i++) {
          let [x, y] = candidates[i];
          if (area.index % 2) x = 1200 - x;
          if (area.index % 4 < 2) y = 800 - y;
          x += ((area.index * 37 + i * 17) % 57) - 28;
          y += ((area.index * 53 + i * 29) % 45) - 22;
          candidates[i] = [Math.max(125, Math.min(1075, x)), Math.max(108, Math.min(702, y))];
        }
      }
      const vacant = (x, y) =>
        !this.placeError("home", x, y) && this.s.nodes.every((n) => dist({ x, y }, n) > 120);
      const locate = (a) => {
        for (const [x0, y0] of candidates) {
          const x = x0 + a.x - 600,
            y = y0 + a.y - 400;
          if (vacant(x, y)) return [x, y];
        }
        for (let dy = -300; dy <= 320; dy += 50)
          for (let dx = -455; dx <= 455; dx += 55)
            if (vacant(a.x + dx, a.y + dy)) return [a.x + dx, a.y + dy];
      };
      let site = locate(area);
      if (!site) {
        area = this.areas().at(-1);
        site = locate(area);
        if (!site) {
          area = this.openRegion();
          site = locate(area);
        }
      }
      if (!site) return false;
      const n = this.add("home", ...site, job);
      if (!n) return false;
      this.event("home", { id: n.id, region: area.index });
      return true;
    }
    threats() {
      const s = this.s;
      if (s.sandbox || !s.started) return;
      const tech = TECH[s.risk];
      if (!s.announced && s.time >= s.nextRisk - 15) {
        s.announced = true;
        if (s.security <= s.risk) this.event("warning", { text: tech[3] + "の予兆", id: s.risk });
      }
      if (s.time < s.nextRisk) return;
      if (s.security > s.risk) {
        s.blocked++;
        this.event("protected", { text: tech[0] + "で防御しました" });
      } else {
        s.incidents++;
        this.penalize(8 + s.risk * 2, tech[3]);
        if (s.risk === 4) s.slowUntil = s.time + 12;
        this.event("incident", { text: tech[3] + "　評判 −" + (8 + s.risk * 2) });
      }
      s.announced = false;
      s.nextRisk = s.time + 65;
      s.risk = (s.risk + 1) % TECH.length;
    }
    tick() {
      const s = this.s;
      if (s.ended || s.opening) return;
      s.time += DT;
      const oldest = sampleSecond(s.time) - 3599;
      while (s.history.length && s.history[0][0] < oldest) s.history.shift();
      while (s.recent.length && s.recent[0] <= s.time - RATE_WINDOW) s.recent.shift();
      for (const n of this.homes()) if (n.ready <= s.time && !this.pending(n)) this.request(n);
      for (const o of s.orders) {
        this.advance(o);
        if (s.ended) break;
      }
      s.orders = s.orders.filter((o) => o.phase !== "done");
      for (const n of s.nodes)
        if (n.nextJob && !s.orders.some((o) => o.dst === n.id && !o.gift)) {
          this.changeJob(n, n.nextJob);
          this.event("changed", { id: n.id });
        }
      if (s.ended) return;
      if (s.started && s.time >= s.nextHome && s.delivered >= goal(this.homes().length, s.security)) {
        this.spawn();
        s.nextHome = s.time + 6;
      }
      this.threats();
    }
  }
  // Reject incomplete or stale saves before passing their identifiers and
  // coordinates to the renderer. Keep the two modes independent.
  function restore(state) {
    if (
      state?.version !== 3 ||
      !Array.isArray(state.nodes) ||
      !Array.isArray(state.links) ||
      !Array.isArray(state.orders)
    )
      return null;
    if (
      ![state.sandbox, state.started, state.ended, state.opening, state.announced].every(
        (b) => typeof b === "boolean",
      )
    )
      return null;
    if (!Number.isFinite(state.time) || state.time < 0 || state.ended !== (state.rep === 0)) return null;
    if (
      ![
        state.nextId,
        state.delivered,
        state.rep,
        state.points,
        state.security,
        state.risk,
        state.requests,
        state.rings,
        state.regions,
        state.routing,
        state.recovered,
        state.blocked,
        state.late,
        state.lost,
        state.incidents,
      ].every((x) => Number.isSafeInteger(x) && x >= 0)
    )
      return null;
    if (
      !state.regions ||
      state.regions > state.nodes.length ||
      state.routing > ROUTING.length ||
      state.rep > 100 ||
      state.security > TECH.length ||
      state.risk >= TECH.length
    )
      return null;
    if (![state.nextHome, state.nextRisk, state.slowUntil].every(Number.isFinite)) return null;
    if (!Array.isArray(state.recent) || state.recent.some((t) => !Number.isFinite(t) || t > state.time))
      return null;
    const lastSecond = sampleSecond(state.time);
    if (state.history !== undefined || state.historyFrom !== undefined) {
      if (
        !Number.isSafeInteger(state.historyFrom) ||
        state.historyFrom < 0 ||
        state.historyFrom > lastSecond ||
        !Array.isArray(state.history) ||
        state.history.length > 3600
      )
        return null;
      let previous = Math.max(state.historyFrom - 1, lastSecond - 3600);
      for (const sample of state.history) {
        if (
          !Array.isArray(sample) ||
          sample.length !== 5 ||
          !sample.every((x) => Number.isSafeInteger(x) && x >= 0) ||
          sample[0] <= previous ||
          sample[0] > lastSecond
        )
          return null;
        previous = sample[0];
      }
    }
    const ids = new Set(),
      homes = new Set(),
      validPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
    for (const item of [...state.nodes, ...state.links]) {
      if (
        !item ||
        !Number.isSafeInteger(item.id) ||
        item.id <= 0 ||
        item.id >= state.nextId ||
        ids.has(item.id)
      )
        return null;
      if (
        !Number.isSafeInteger(item.level) ||
        item.level < 0 ||
        item.level > 3 ||
        !Number.isSafeInteger(item.spent) ||
        item.spent < 0
      )
        return null;
      ids.add(item.id);
    }
    for (const n of state.nodes) {
      // Older v3 maps stored ISP sites as standalone routers.
      if (n.kind === "router") n.kind = "isp";
      if (
        !validPoint(n) ||
        !["santa", "isp", "ix", "home"].includes(n.kind) ||
        !n.policy ||
        !Number.isFinite(n.ready)
      )
        return null;
      if (![n.policy.toy, n.policy.game].every((id) => Number.isSafeInteger(id) && id >= 0)) return null;
      if (isEndpoint(n) && !["toy", "game"].includes(n.job)) return null;
      if (n.nextJob && !["toy", "game"].includes(n.nextJob)) return null;
      if (!Number.isSafeInteger(n.region) || n.region < 0 || n.region >= state.regions) return null;
      if (n.kind === "isp") {
        if (n.market !== undefined && !["business", "residential"].includes(n.market)) return null;
        n.asn ??= n.region;
        if (!Number.isSafeInteger(n.asn) || n.asn < 0 || n.asn > 65535) return null;
      }
      const a = region(n.region);
      if (Math.abs(a.x - n.x) >= AREA_W / 2 || Math.abs(a.y - n.y) >= AREA_H / 2) return null;
      if (n.kind === "home") homes.add(n.id);
    }
    if (
      !homes.size ||
      !["santa", "isp", "home"].every((k) => state.nodes.some((n) => n.kind === k && n.starter))
    )
      return null;
    // A v3 save may predate the WAN address allocation.
    const subnets = new Set();
    for (const site of state.nodes.filter((n) => n.kind === "isp")) {
      site.subnet ??= freeNumber(subnets, 0, 4095);
      if (!Number.isInteger(site.subnet) || site.subnet < 0 || site.subnet > 4095 ||
          subnets.has(site.subnet)) return null;
      subnets.add(site.subnet);
    }
    const hosts = new Map();
    const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
    const pairs = new Set();
    for (const e of state.links) {
      const pair = [e.a, e.b].sort((x, y) => x - y).join("/");
      if (pairs.has(pair)) return null;
      pairs.add(pair);
      const a = nodeMap.get(e.a),
        b = nodeMap.get(e.b);
      if (!a || !b || a === b || e.kind !== "link" || topologyError(a, b)) return null;
      if (
        !Array.isArray(e.path) ||
        e.path.length < 2 ||
        !e.path.every(validPoint) ||
        !Number.isFinite(e.len) ||
        e.len <= 0
      )
        return null;
      if (
        dist(e.path[0], a) > 0.01 ||
        dist(e.path.at(-1), b) > 0.01 ||
        Math.abs(e.len - pathLength(e.path)) > 0.01
      )
        return null;
      if (a.kind === "ix" || b.kind === "ix") {
        e.rs ??= true; // Existing IX contracts included route exchange.
        if (typeof e.rs !== "boolean") return null;
      } else if (e.rs !== undefined) return null;
      if (e.managed && (a.kind !== "isp" || b.kind !== "isp")) return null;
      if (e.customer !== undefined && (a.kind !== "isp" || b.kind !== "isp" ||
          ![e.a, e.b].includes(e.customer))) return null;
      if (isEndpoint(a) || isEndpoint(b)) {
        const site = isEndpoint(a) ? b : a;
        if (!hosts.has(site.id)) hosts.set(site.id, new Set());
        const taken = hosts.get(site.id);
        e.host ??= freeNumber(taken, 2, 254);
        if (!Number.isInteger(e.host) || e.host < 2 || e.host > 254 || taken.has(e.host)) return null;
        taken.add(e.host);
      } else if (e.host !== undefined) return null;
      if (e.ip !== undefined && !Number.isSafeInteger(e.ip)) return null;
    }
    // v3 saves made before the specialist hint did not have this flag.
    state.consoleIntroduced = state.consoleIntroduced === true;
    for (const n of state.nodes) {
      if (n.kind !== "isp") continue;
      const ports = state.links.filter((e) => e.managed && (e.a === n.id || e.b === n.id)).length;
      if (ports !== (n.carrierPorts ?? 0)) return null;
    }
    const game = new Game(state);
    if (state.nodes.some((n) => game.neighbors(n).length > portLimit(n))) return null;
    for (const home of game.homes()) {
      const site = game.parent(home);
      if (site?.policy[home.job] && !home.policy[home.job]) home.policy[home.job] = site.policy[home.job];
    }
    for (const site of state.nodes.filter((n) => n.kind === "isp")) {
      site.policy = { toy: 0, game: 0 };
    }
    const pendingHomes = new Set();
    for (const order of state.orders) {
      if (!order || !homes.has(order.home) || pendingHomes.has(order.home) || !nodeMap.has(order.at))
        return null;
      pendingHomes.add(order.home);
      if (
        !["waiting", "ready", "queued", "working", "travel"].includes(order.phase) ||
        !Number.isFinite(order.age)
      )
        return null;
      if (!Array.isArray(order.route) || order.route.some((id) => !game.links.has(id))) return null;
      if (order.phase === "waiting") {
        if (order.at !== order.home || order.route.length || order.edge || order.gift) return null;
      } else {
        if (nodeMap.get(order.dst)?.kind !== "santa") return null;
        if (!Number.isInteger(order.step) || order.step < 0 || order.step > order.route.length) return null;
        if (order.step === order.route.length && (order.gift || order.dst !== order.at)) return null;
        // Reject an interrupted write even if every individual ID is valid.
        let at = order.gift ? order.dst : order.home;
        const visited = new Set([at]);
        for (const [step, id] of order.route.entries()) {
          if (step === order.step && at !== order.at) return null;
          const e = game.links.get(id);
          if (at !== e.a && at !== e.b) return null;
          at = other(e, at);
          if (visited.has(at)) return null;
          visited.add(at);
        }
        if (at !== (order.gift ? order.home : order.dst)) return null;
        if (!order.gift && nodeMap.get(order.home).job !== nodeMap.get(order.dst).job) return null;
      }
      if (
        order.phase === "travel" &&
        (!game.links.has(order.edge) || order.route[order.step] !== order.edge)
      )
        return null;
      if (
        ["travel", "working"].includes(order.phase) &&
        !(Number.isFinite(order.progress) && Number.isFinite(order.duration) && order.duration > 0)
      )
        return null;
    }
    if (
      state.lastPenalty &&
      (!Number.isSafeInteger(state.lastPenalty.amount) ||
        (state.lastPenalty.home !== undefined && game.nodes.get(state.lastPenalty.home)?.kind !== "home") ||
        (state.lastPenalty.reason !== undefined &&
          !["removed", "full", "late", "timeout"].includes(state.lastPenalty.reason)) ||
        !["パケットロス", "配達の遅延", ...TECH.map((t) => t[3])].includes(state.lastPenalty.cause))
    )
      return null;
    if (state.nodes.some((n) => n.kind === "isp" && !n.market)) {
      if (state.nodes.some((n) => n.kind === "isp" && n.market)) return null;
      // Old contracts used shared access providers and automatic upstream links.
      const removed = state.nodes.filter((n) => n.backbone);
      const obsolete = state.links.filter((e) => removed.some((n) => e.a === n.id || e.b === n.id));
      for (const item of [...removed, ...obsolete]) game.pay(-item.spent);
      state.nodes = state.nodes.filter((n) => !removed.includes(n));
      state.links = state.links.filter((e) => !obsolete.includes(e));
      game.reindex();
      for (const item of [...state.nodes, ...state.links]) {
        delete item.managed;
        delete item.customer;
        if (item.rs !== undefined) item.rs = true;
      }
      const sites = state.nodes.filter((n) => n.kind === "isp");
      for (const site of sites) site.asn = site.subnet;
      for (const site of sites) {
        delete site.carrierPorts;
        const clients = game.neighbors(site).map((e) => game.nodes.get(other(e, site.id)));
        const servers = clients.filter((n) => n.kind === "santa");
        site.market = !site.starter && servers.length && !clients.some((n) => n.kind === "home")
          ? "business" : "residential";
        if (site.market === "business" || (!servers.length && !site.starter)) continue;
        let business;
        const area = region(site.region);
        // Prefer nearby free space, then scan the whole district on dense maps.
        for (let radius = 45; !business && radius < Math.max(AREA_W, AREA_H); radius += 45) {
          for (let dx = -radius; !business && dx <= radius; dx += 45) {
            for (let dy = -radius; !business && dy <= radius; dy += 45) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
              const x = site.x + dx, y = site.y + dy;
              if (game.regionAt({ x, y })?.index === area.index && !game.placeError("isp", x, y, true))
                business = game.add("isp", x, y, "business", true);
            }
          }
        }
        if (!business) return null;
        business.starter = !!site.starter;
        business.level = site.level;
        for (const server of servers) if (!game.wire(server, business)) return null;
        if (!game.connect(site, business, undefined, true)) return null;
      }
      for (const order of state.orders) game.retry(order, false);
    }
    if (!state.nodes.some((n) => n.starter && n.market === "residential") ||
        !state.nodes.some((n) => n.starter && n.market === "business")) return null;
    state.events = [];
    return game;
  }
  function fresh(sandbox = false) {
    const g = new Game(empty(sandbox));

    const santa = g.add("santa", 390, 350, "toy", true);
    const isp = g.add("isp", 680, 425, "residential", true);
    const home = g.add("home", 810, 350, "toy", true);
    const business = g.add("isp", 520, 425, "business", true);
    for (const n of [santa, isp, home, business]) n.starter = true;
    g.connect(santa, business, 0.52, true);
    g.connect(business, isp, 0.5, true);
    g.s.opening = true;
    return g;
  }
  return {
    Game,
    fresh,
    restore,
    empty,
    TECH,
    ROUTING,
    asName,
    providerName,
    prefix,
    region,
    AREA_W,
    AREA_H,
    HOMES_PER_AREA,
    COST,
    goal,
    REWARD,
    LATE,
    TIMEOUT,
    RATE_WINDOW,
    UNLOCK,
    X,
    Y,
    DT,
    dist,
    other,
    service,
    capacity,
    portLimit,
    queueLimit,
    upgradeCost,
    name,
    bends,
    pathDistance,
    pathLength,
    planWire,
  };
})();
if (typeof module !== "undefined") module.exports = Network;
