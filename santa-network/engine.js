// The simulation is independent of rendering and runs in fixed 50 ms steps.
const Network = (() => {
  "use strict";
  const hw = typeof module !== "undefined" ? require("./equipment.js") : Equipment;
  const { devices, portLimit } = hw;
  const TECH = [
    ["ファイアウォール", 1994, 45, "大量の手紙（DoS）", "brick-wall"],
    ["TLS", 1999, 100, "手紙の盗み見", "lock-keyhole"],
    ["SHA-256", 2002, 165, "荷物の破損の見落とし", "fingerprint"],
    ["DNSSEC", 2005, 250, "偽の宛先情報", "globe"],
    ["DDoS対策", 2006, 375, "大量通信による混雑", "shield-check"],
  ];
  const HAZARDS = ["大量の手紙（DoS）", "HTTP の盗み見", "荷物の破損", "偽の DNS 応答", "大量通信（DDoS）"];
  // Names and years identify the documents behind each game mechanic.
  // The model forwards service requests, never real IP packets.
  const ROUTING = [
    ["OSPF", 1989, 35, "地域内で混雑した回線やルーターを避けて経路を選びます。", "route"],
    [
      "BGP-4",
      1994,
      85,
      "別の地域を経由できるようになります。通過する地域が少ない経路を優先します。",
      "network",
    ],
    ["DiffServ", 1998, 155, "手紙を出して20秒以上経った注文をルーターの待ち列で優先します。", "list-ordered"],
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
    index < 0
      ? "AS" + (4294967295 + index)
      : "AS" +
        (index < 16
          ? 64496 + index
          : index < 32
            ? 65536 + index - 16
            : index < 1055
              ? 64512 + index - 32
              : 4200000000 + index - 1055);
  const COST = {
    ...Object.fromEntries(Object.entries(devices).map(([kind, spec]) => [kind, spec.cost])),
    santa: 60,
    link: 5,
  };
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
  const capacity = (e) =>
    [1, 2, 4, 8][e.level] * ({ fiber: 4, trunk: 2, transit: 4, peer: 2 }[e.medium] || 1);
  const service = (n) => {
    const base = n.kind === "santa" ? 1.5 : (devices[n.kind]?.seconds ?? 0);
    const inspection = n.kind === "firewall" ? { monitor: 0.5, limit: 1, block: 1.6 }[n.filterMode] : 1;
    return (base * inspection) / 1.65 ** n.level;
  };
  const queueLimit = (n) => (n.kind === "santa" ? 4 : 5) + n.level * 2;
  const upgradeCost = (n) =>
    (({ santa: 35, router: 25, link: 15 })[n.kind] ?? Math.ceil(COST[n.kind] / 10) * 5) * (n.level + 1);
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
    return [a, p, q, b].filter((v, i, arr) => !i || dist(arr[i - 1], v) > 0.01).map(({ x, y }) => ({ x, y }));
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
        const margin = n.kind === "santa" ? 65 : n.kind === "home" ? 43 : 52;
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
      nextRequestId: 1,
      traffic: [],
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
      warningHome: 0,
      attack: null,
      log: [],
      queries: 0,
      cacheHits: 0,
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
      this.s.warningHome ??= 0;
      this.s.attack ??= null;
      this.s.log ??= [];
      this.s.queries ??= 0;
      this.s.cacheHits ??= 0;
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
    peering(e) {
      return this.nodes.get(e.a).region !== this.nodes.get(e.b).region;
    }
    asPath(home, route) {
      const path = [home.region];
      let at = home.id;
      for (const id of route) {
        const e = this.links.get(id);
        if (!e || (e.a !== at && e.b !== at)) return [];
        at = other(e, at);
        const area = hw.area(this.nodes.get(at));
        if (area !== null && path.at(-1) !== area) path.push(area);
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
    // Snapshot both endpoints before retry() clears the route or a server
    // disappears. The delivery journal has its own incident retention policy.
    orderEvent(type, o, reason) {
      const { traffic, time } = this.s;
      const entry = {
        no: (traffic.at(-1)?.no ?? 0) + 1,
        time,
        type,
        requestId: o.requestId,
        home: o.home,
        dst: o.dst ?? null,
        gift: o.gift,
        reason,
      };
      traffic.push(entry);
      if (traffic.length > 500) traffic.shift();
      this.event(type, { ...entry, id: o.home, route: type === "delivered" ? o.route : undefined });
    }
    // Store facts, never rendered text. A busy town retains incident records
    // even if many deliveries finish in the same second.
    report(type, home, details = {}) {
      const { log, time } = this.s;
      log.push({ time, type, home, ...details });
      if (log.length > 60) {
        const first = log.findIndex((entry) => entry.type === "delivered");
        log.splice(type === "delivered" && first < 16 ? first : 0, 1);
      }
    }
    needsTLS(home) {
      return home.https === true && this.s.security < 2;
    }
    stops(home, route) {
      const nodes = [home];
      for (const id of route) {
        const e = this.links.get(id);
        nodes.push(this.nodes.get(other(e, nodes.at(-1).id)));
      }
      return nodes;
    }
    // Local DNS is a stub off the service route. It can cache names, but is
    // never a forwarding hop, a TLS terminator or a substitute for DNSSEC.
    dnsLoad(resolver) {
      return this.s.orders.filter((o) => o.lookup?.id === resolver.id).length;
    }
    lookup(home, route) {
      if (!home.named) return null;
      let local, full;
      for (const n of this.stops(home, route)) {
        if (!hw.local(n)) continue;
        for (const e of this.neighbors(n)) {
          const v = this.nodes.get(other(e, n.id));
          if (v.kind !== "dns") continue;
          if (this.dnsLoad(v) >= queueLimit(v)) {
            full = v.id;
            continue;
          }
          const hit = v.cache[home.job] > this.s.time;
          const seconds = service(v) + (hit ? 0 : 0.45);
          if (!local || seconds < local.seconds) local = { id: v.id, hit, seconds };
        }
      }
      // Fall back to public resolution when all local slots are taken.
      const result = local || { id: 0, hit: false, seconds: 0.9, full };
      const attack = this.s.attack;
      if (
        attack?.risk === 3 &&
        attack.status === "hit" &&
        attack.until > this.s.time &&
        this.s.security < 4 &&
        !result.hit
      )
        result.seconds += 2;
      return result;
    }
    resolve(home, order, route) {
      if (!home.named) return true;
      if (!order.lookup) {
        const { id, hit, seconds } = this.lookup(home, route);
        order.lookup = { id, hit, until: this.s.time + seconds };
        return false;
      }
      const { id, hit, until } = order.lookup;
      if (this.s.time < until) return false;
      this.s.queries++;
      if (hit) this.s.cacheHits++;
      else if (id) this.nodes.get(id).cache[home.job] = this.s.time + 30;
      delete order.lookup;
      return true;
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
        const needsTLS = connected && this.needsTLS(h);
        const state = !connected
          ? "unwired"
          : needsTLS
            ? "tls"
            : o.lookup
              ? "dns"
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
        list.push({
          home: h,
          age: o?.age || 0,
          state,
          urgent: !connected || needsTLS || unreachable || !!o?.late,
        });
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
      // A direct line must never replace the Santa's ordinary LAN address.
      const links = this.neighbors(n);
      const edge =
        n.kind === "santa"
          ? links.find((e) => this.nodes.get(other(e, n.id)).kind !== "home") || links[0]
          : links[0];
      return edge && this.nodes.get(other(edge, n.id));
    }
    address(n) {
      const r = this.parent(n);
      if (!r) return "未接続";
      if (r.kind === "home") return "直結";
      const link = this.neighbors(n).find((e) => other(e, n.id) === r.id);
      return (
        "10." +
        (Math.floor(r.id / 256) % 256) +
        "." +
        (r.id % 256) +
        "." +
        (link.ip ?? this.neighbors(r).indexOf(link) + 2)
      );
    }
    stage() {
      return hw.stage(this.s);
    }
    placeError(kind, x, y) {
      if (hw.device({ kind }) && kind !== "router" && !hw.allowed(this.s, kind))
        return "ステージ " + devices[kind].unlock + " で解放されます";
      if (!Number.isFinite(x) || !Number.isFinite(y)) return "地図の内側に置いてください";
      if (!this.canPay(COST[kind] || 0)) return "ポイントが足りません";
      const area = this.regionAt({ x, y });
      if (!area || Math.abs(x - area.x) > AREA_W / 2 - 32 || Math.abs(y - area.y) > AREA_H / 2 - 50)
        return "地域の内側に置いてください";
      if (this.s.nodes.some((n) => dist(n, { x, y }) < (kind === "santa" || n.kind === "santa" ? 121 : 103)))
        return "ほかの設備から少し離してください";
      if (this.s.links.some((e) => pathDistance({ x, y }, this.path(e)) < (kind === "santa" ? 49 : 39)))
        return "回線から少し離してください";
      return "";
    }
    add(kind, x, y, job, initial = false) {
      if (!hw.device({ kind }) && (!["home", "santa"].includes(kind) || !["toy", "game"].includes(job)))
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
        job: hw.device({ kind }) ? null : job,
        spent,
        policy: { toy: 0, game: 0 },
        ready: 0,
      };
      if (kind === "firewall") n.filterMode = "block";
      if (kind === "dns") n.cache = { toy: 0, game: 0 };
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
      const old = a.kind === "home" ? this.neighbors(a)[0] : null;
      return planWire(
        a,
        b,
        this.s.nodes,
        this.s.links.filter((e) => e !== old).map((e) => this.path(e)),
      );
    }
    portError(n, peer) {
      const neighbors = this.neighbors(n).map((e) => this.nodes.get(other(e, n.id)));
      return hw.socketError(n, peer, neighbors);
    }
    wireError(a, b) {
      if (a?.kind !== "home" || this.nodes.get(a.id) !== a || !this.parent(a)) return this.connectError(a, b);
      if (!b || this.nodes.get(b.id) !== b || a === b) return "別の接続先を選んでください";
      if (this.parent(a) === b) return "すでに接続されています";
      return hw.pairError(a, b) || this.portError(b, a);
    }
    // The access cable is moved as one transaction: never strand a house
    // because the intended new port was taken, and keep its paid upgrades.
    wire(a, b) {
      if (this.wireError(a, b)) return null;
      if (a.kind !== "home" || !this.parent(a)) return this.connect(a, b);
      const old = this.neighbors(a)[0];
      const path = this.plan(a, b);
      old.a = a.id;
      old.b = b.id;
      old.path = path;
      old.len = pathLength(path);
      old.medium = hw.medium(a, b);
      this.reindex();
      const order = this.pending(a);
      if (order) {
        // A planned move restarts the same request without charging a loss.
        // The original age is retained. Fast reroute also retains finished work.
        if (this.s.routing < 4 || !this.reroute(order)) this.retry(order, false);
        order.retryAt = 0;
      }
      this.refreshDefense();
      return old;
    }
    // The first LAN and access cable are starter equipment. They can be
    // reattached for free but cannot be farmed for refunds.
    linkPrice(a, b) {
      const endpoint = [a, b].find((n) => n?.kind === "home") || [a, b].find((n) => n?.kind === "santa");
      return endpoint?.starter ? 0 : COST.link;
    }
    connectError(a, b) {
      if (!a || !b || a === b || this.nodes.get(a.id) !== a || this.nodes.get(b.id) !== b)
        return "別の接続先を選んでください";
      if (this.neighbors(a).some((e) => other(e, a.id) === b.id)) return "すでに接続されています";
      const error = hw.pairError(a, b) || this.portError(a, b) || this.portError(b, a);
      if (error) return error;
      if (!this.canPay(this.linkPrice(a, b))) return "ポイントが足りません";
      return "";
    }
    connect(a, b, bend, initial = false) {
      if (this.connectError(a, b)) return null;
      const spent = initial ? 0 : this.linkPrice(a, b);
      this.pay(spent);
      const path = typeof bend === "number" ? bends(a, b, bend) : this.plan(a, b);
      const e = {
        kind: "link",
        medium: hw.medium(a, b),
        id: this.s.nextId++,
        a: a.id,
        b: b.id,
        level: 0,
        spent,
        path,
        len: pathLength(path),
      };
      this.links.set(e.id, e);
      this.s.links.push(e);
      if ((a.kind === "santa" || b.kind === "santa") && a.kind !== "home" && b.kind !== "home") {
        const r = a.kind === "santa" ? b : a;
        const taken = this.neighbors(r).map((link) => link.ip);
        e.ip = 2;
        while (taken.includes(e.ip)) e.ip++;
      }
      this.neighbors(a).push(e);
      this.neighbors(b).push(e);
      this.revision++;
      if (!initial) {
        this.refreshDefense();
        if (!this.s.opening || a.kind === "home" || b.kind === "home") this.start();
        for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      }
      return e;
    }
    // Offer exactly the affordable nearby households. No existing cable is moved.
    batchPlan(n) {
      const plan = { homes: [], price: 0 };
      if (!n || this.nodes.get(n.id) !== n || !hw.access(n) || this.s.ended || this.s.opening) return plan;
      const free = portLimit(n) - this.neighbors(n).length;
      const candidates = this.homes()
        .filter((h) => n.region === h.region && !this.parent(h))
        .sort((a, b) => dist(n, a) - dist(n, b) || a.id - b.id);
      for (const h of candidates) {
        if (plan.homes.length >= free) break;
        const price = this.linkPrice(n, h);
        if (!this.canPay(plan.price + price)) continue;
        plan.homes.push(h);
        plan.price += price;
      }
      return plan;
    }
    batchConnect(n) {
      return this.batchPlan(n).homes.map((h) => this.connect(h, n));
    }
    // A DC slot purchases a real specialist and cable, with the ordinary
    // costs, placement checks, queues, refunds and specialist switching.
    expandDC(n, job) {
      if (
        n?.kind !== "switch" ||
        this.nodes.get(n.id) !== n ||
        this.s.ended ||
        this.s.opening ||
        !["toy", "game"].includes(job) ||
        this.neighbors(n).length >= portLimit(n) ||
        !this.canPay(COST.santa + COST.link)
      )
        return null;
      for (const radius of [150, 210, 275, 340, 410]) {
        for (let i = 0; i < 16; i++) {
          const angle = (i * Math.PI) / 8;
          const x = Math.round((n.x + radius * Math.cos(angle)) / 10) * 10;
          const y = Math.round((n.y + radius * Math.sin(angle)) / 10) * 10;
          if (this.regionAt({ x, y })?.index !== n.region || this.placeError("santa", x, y)) continue;
          const server = this.add("santa", x, y, job);
          this.connect(n, server);
          return server;
        }
      }
      return null;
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
        if (hw.gateway(n)) {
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
        const copy = new Game(
          JSON.parse(JSON.stringify({ ...s, events: [], history: [], recent: [], traffic: [] })),
        );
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
      if (this.s.attack?.edge && !this.links.has(this.s.attack.edge)) this.s.attack.edge = 0;
      for (const o of this.s.orders) {
        if (!o.lookup?.id) continue;
        const dns = this.nodes.get(o.lookup.id);
        if (!dns || !this.parent(dns)) delete o.lookup;
      }
      // A broken route invalidates the whole round trip, even if on a different hop.
      for (const o of this.s.orders)
        if (o.route.some((id) => !this.links.has(id))) {
          if (this.s.routing < 4 || !this.reroute(o)) this.retry(o, o.phase !== "waiting", "removed");
        }
      return true;
    }
    reroute(o) {
      if (!o.dst || !this.nodes.has(o.dst)) return false;
      const replacement = this.route(this.nodes.get(o.home), o.dst);
      if (!replacement) return false;
      const path = o.gift ? replacement.route.slice().reverse() : replacement.route;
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
      this.report("recovered", o.home, { dst: o.dst });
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
      for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      this.refreshDefense();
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
    slowdown(e) {
      if (this.s.time < this.s.slowUntil) return 2;
      const attack = this.s.attack;
      if (attack && attack.edge === e.id && attack.until > this.s.time) return attack.factor;
      return 1;
    }
    travelTime(e) {
      const speed = { fiber: 4, trunk: 1.6, peer: 1.8, transit: 1.4 }[e.medium] || 1;
      return Math.max(0.38, e.len / (305 * (1 + e.level * 0.34))) / speed;
    }
    // Topology changes much less often than queue occupancy. Share the
    // local connectivity test between every request until the next edit.
    // With connected regions, a path that leaves an AS and comes back
    // cannot be optimal: an internal replacement uses fewer AS hops.
    // A deliberately split AS needs the more general label search below.
    contiguousAreas() {
      if (this.areaRevision === this.revision) return this.contiguous;
      this.areaRevision = this.revision;
      this.contiguous = true;
      const visited = new Set(),
        seen = new Set();
      for (const start of this.s.nodes) {
        if (!hw.local(start) || visited.has(start.id) || !this.neighbors(start).length) continue;
        if (seen.has(start.region)) {
          this.contiguous = false;
          break;
        }
        seen.add(start.region);
        const stack = [start];
        visited.add(start.id);
        while (stack.length) {
          const n = stack.pop();
          for (const e of this.neighbors(n)) {
            const v = this.nodes.get(other(e, n.id));
            if (hw.local(v) && v.region === n.region && !visited.has(v.id)) {
              visited.add(v.id);
              stack.push(v);
            }
          }
        }
      }
      return this.contiguous;
    }
    // Keep separate path labels when two routes have visited different ASes.
    // A shorter path that revisits an AS is not necessarily a valid substitute.
    route(home, accepted = 0, options = {}) {
      const ingress = this.parent(home);
      if (!ingress) return null;
      const first = this.neighbors(home)[0].id;
      if (ingress.kind === "santa") {
        const matches = accepted ? accepted === ingress.id : !ingress.nextJob && home.job === ingress.job;
        return matches ? { dst: ingress.id, route: [first] } : null;
      }
      const dynamic = this.s.routing >= 1,
        transit = this.s.routing >= 2 || options.transit;
      const singleLabel = transit && this.contiguousAreas();
      const seed = { id: ingress.id, cost: 0, areas: [ingress.region], path: [first], pin: accepted };
      const labels = new Map([[ingress.id, [seed]]]),
        open = [seed];
      let best = null;
      const compare = (a, b) => (transit ? a.areas.length - b.areas.length : 0) || a.cost - b.cost;
      while (open.length) {
        open.sort((a, b) => compare(b, a));
        const cur = open.pop();
        if (best && compare(cur, best) >= 0) break;
        if (cur.stale) continue;
        const router = this.nodes.get(cur.id);
        const pinned = cur.pin || (hw.gateway(router) && !options.automatic ? router.policy[home.job] : 0);
        for (const e of this.adj.get(cur.id)) {
          const v = this.nodes.get(other(e, cur.id));
          if (v.kind === "home" || v.kind === "dns" || cur.path.includes(e.id)) continue;
          // IX switches frames between different ASes, without adding an AS.
          // A transit provider adds one regardless of the symbol's map position.
          const nextArea = hw.area(v);
          if (v.kind === "transit" && !transit) continue;
          if (router.kind === "ix" && nextArea === cur.areas.at(-1)) continue;
          const crossing = nextArea !== null && cur.areas.at(-1) !== nextArea;
          if (crossing && ((!transit && cur.areas.length > 1) || cur.areas.includes(nextArea))) continue;
          const areas = crossing ? [...cur.areas, nextArea] : cur.areas;
          if (
            v.kind === "santa" &&
            ((!accepted && (v.nextJob || v.job !== home.job)) || (pinned && pinned !== v.id))
          )
            continue;
          const load = dynamic ? this.passengers(e).length : 0;
          const busy = dynamic || v.kind === "santa" ? this.queue(v).length : 0;
          const cost =
            cur.cost +
            this.travelTime(e) * (dynamic ? this.slowdown(e) : 1) * (1 + (0.9 * load) / capacity(e)) +
            service(v) * (1 + busy);
          const next = { id: v.id, cost, areas, pin: pinned, path: [...cur.path, e.id] };
          if (v.kind === "santa") {
            const reserved = this.s.orders.filter((o) => o.dst === v.id && !o.gift && o.at !== v.id).length;
            next.cost += reserved * service(v);
            if (!best || compare(next, best) < 0) best = next;
            continue;
          }
          const previous = labels.get(v.id) || [];
          const dominates = (a, b) =>
            a.pin === b.pin &&
            compare(a, b) <= 0 &&
            (singleLabel || a.areas.every((as) => b.areas.includes(as)));
          if (previous.some((a) => dominates(a, next))) continue;
          if (
            previous.length &&
            cur.path.some((id) => {
              const link = this.links.get(id);
              return link.a === v.id || link.b === v.id;
            })
          )
            continue;
          for (const old of previous) if (dominates(next, old)) old.stale = true;
          labels.set(v.id, [...previous.filter((a) => !a.stale), next]);
          open.push(next);
        }
      }
      return best ? { dst: best.id, route: best.path } : null;
    }
    precedes(a, b, n) {
      if (hw.gateway(n) && this.s.routing >= 3 && a.age >= 20 !== b.age >= 20) return a.age >= 20;
      return a.entered < b.entered || (a.entered === b.entered && a.home < b.home);
    }
    request(home) {
      if (this.pending(home)) return this.pending(home);
      const o = {
        requestId: this.s.nextRequestId++,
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
        this.report("loss", o.home, { reason, at: o.at });
        this.orderEvent("loss", o, reason);
      }
      delete o.lookup;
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
        this.report("delivered", o.home, { dst: o.dst, seconds: o.age, hops: o.route.length });
        if (!this.s.sandbox) this.s.points += REWARD;
        this.nodes.get(o.home).ready = this.s.time + Math.max(0.85, 1.65 - this.s.security * 0.14);
        this.orderEvent("delivered", o);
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
        this.report("late", o.home, { at: o.at, edge: o.edge || 0 });
        this.orderEvent("late", o);
      }
      if (o.age >= TIMEOUT && s.started) {
        this.retry(o, true, "timeout");
        o.age = 0;
        o.late = false;
        return;
      }
      if (o.phase === "waiting") {
        if (s.time < o.retryAt) return;
        if (o.lookup && s.time < o.lookup.until) return;
        const home = this.nodes.get(o.home);
        const r = this.needsTLS(home) ? null : this.route(home);
        if (!r) {
          delete o.lookup;
          o.retryAt = s.time + 0.5;
          return;
        }
        o.retryAt = 0;
        if (!this.resolve(home, o, r.route)) return;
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
          o.gift = true;
          o.route.reverse();
          o.step = 0;
        }
        o.phase = "ready";
      }
      if (o.phase === "ready") {
        const e = this.links.get(o.route[o.step]);
        if (this.passengers(e).length >= capacity(e)) return;
        if (!o.gift && o.step === 0) this.orderEvent(o.sent ? "resent" : "sent", o);
        if (!o.sent) {
          o.sent = true;
          s.requests++;
          this.record(o.home, false);
        }
        o.edge = e.id;
        o.phase = "travel";
        o.progress = 0;
        o.duration = this.travelTime(e) * this.slowdown(e);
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
      // Older families keep their contract. New clients gradually ask for
      // service by name, and every fourth one from the eighth also needs TLS.
      if (count >= 4) n.named = true;
      if (count >= 7 && (count + 1) % 4 === 0) n.https = true;
      this.event("home", { id: n.id, region: area.index });
      return true;
    }
    riskTarget() {
      const homes = this.homes();
      const start = (this.s.incidents + this.s.blocked) % (homes.length || 1);
      for (let i = 0; i < homes.length; i++) {
        const home = homes[(i + start) % homes.length];
        if (this.route(home)) return home.id;
      }
      return homes[start]?.id || 0;
    }
    defense(risk, homeId) {
      const home = this.nodes.get(homeId);
      const path = home && this.route(home);
      const edge = path?.route.at(-1) || 0;
      if (this.s.security > risk) return { status: "blocked", edge, by: 0 };
      if ((risk === 0 || risk === 4) && path) {
        const filters = this.stops(home, path.route).filter((n) => n.kind === "firewall");
        const block = filters.find((n) => n.filterMode === "block");
        const limit = filters.find((n) => n.filterMode === "limit");
        if (risk === 0 && block) return { status: "blocked", edge, by: block.id };
        if (limit || block) return { status: "limited", edge, by: (limit || block).id };
      }
      return { status: "hit", edge, by: 0 };
    }
    setFilter(n, mode) {
      if (
        n?.kind !== "firewall" ||
        this.nodes.get(n.id) !== n ||
        !["monitor", "limit", "block"].includes(mode) ||
        this.s.ended
      )
        return false;
      n.filterMode = mode;
      this.revision++;
      this.refreshDefense();
      return true;
    }
    refreshDefense() {
      const s = this.s,
        a = s.attack;
      if (s.security === TECH.length) s.slowUntil = 0;
      if (!a || a.until <= s.time || a.status === "blocked" || ![0, 3, 4].includes(a.risk)) return;
      const { status, by } = this.defense(a.risk, a.home);
      if (status === "hit" || status === a.status) return;
      a.status = status;
      a.factor = status === "blocked" ? 1 : 1.35;
      if (a.risk === 4) s.slowUntil = 0;
      this.report("mitigated", a.home, { risk: a.risk, by, amount: 0 });
      this.event("protected", {
        text: status === "blocked" ? "悪い子の通信を遮断しました" : "大量通信を制限しました",
      });
    }
    threats() {
      const s = this.s;
      if (s.attack && s.time >= s.attack.until) s.attack = null;
      if (s.sandbox || !s.started) return;
      if (!s.announced && s.time >= s.nextRisk - 15) {
        s.announced = true;
        s.warningHome = this.riskTarget();
        if (s.security <= s.risk) this.event("warning", { id: s.warningHome, risk: s.risk });
      }
      if (s.time < s.nextRisk) return;
      this.badKid(s.risk, s.warningHome || this.riskTarget());
      s.warningHome = 0;
      s.announced = false;
      s.nextRisk = s.time + 65;
      s.risk = (s.risk + 1) % TECH.length;
    }
    badKid(risk, home) {
      const s = this.s,
        tech = TECH[risk];
      const { status, edge, by } = this.defense(risk, home);
      const amount = status === "blocked" ? 0 : status === "limited" ? 4 : 8 + risk * 2;
      const factor = status === "limited" ? 1.35 : risk === 0 && amount ? 3 : 1;
      s.attack = { risk, home, status, edge, factor, until: s.time + 12 };
      this.report(status, home, { risk, amount: s.sandbox ? 0 : amount, by });
      if (!amount) {
        s.blocked++;
        this.event("protected", { id: home, text: (by ? "FW " + by : tech[0]) + " で防御しました" });
      } else {
        s.incidents++;
        this.penalize(amount, tech[3]);
        if (risk === 4 && status === "hit") s.slowUntil = s.time + 12;
        const result = status === "limited" ? "受信制限で被害を軽減" : HAZARDS[risk];
        this.event("incident", {
          id: home,
          text: "悪い子の" + result + (s.sandbox ? "" : "　評判 −" + amount),
        });
      }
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
  function validRecords(game, homes) {
    const s = game.s;
    const count = (n) => Number.isSafeInteger(n) && n >= 0;
    const riskIndex = (r) => count(r) && r < TECH.length;
    const result = ["hit", "blocked", "limited"];
    if (!count(s.nextRequestId) || !s.nextRequestId || !Array.isArray(s.traffic) || s.traffic.length > 500)
      return false;
    for (const [i, row] of s.traffic.entries()) {
      const prev = s.traffic[i - 1];
      if (
        !row ||
        !count(row.no) ||
        !row.no ||
        (prev && row.no !== prev.no + 1) ||
        !Number.isFinite(row.time) ||
        row.time < (prev?.time ?? 0) ||
        row.time > s.time ||
        !count(row.requestId) ||
        !row.requestId ||
        row.requestId >= s.nextRequestId ||
        !homes.has(row.home) ||
        (row.dst !== null && !count(row.dst)) ||
        typeof row.gift !== "boolean" ||
        !["sent", "resent", "late", "loss", "delivered"].includes(row.type) ||
        (row.type === "loss" && !["timeout", "full", "removed"].includes(row.reason))
      )
        return false;
    }
    if (
      !count(s.queries) ||
      !count(s.cacheHits) ||
      s.cacheHits > s.queries ||
      (s.warningHome !== 0 && !homes.has(s.warningHome))
    )
      return false;
    const a = s.attack;
    if (
      a &&
      (!riskIndex(a.risk) ||
        !result.includes(a.status) ||
        (a.home !== 0 && !homes.has(a.home)) ||
        (a.edge !== 0 && !game.links.has(a.edge)) ||
        ![1, 1.35, 3].includes(a.factor) ||
        !Number.isFinite(a.until))
    )
      return false;
    if (!Array.isArray(s.log) || s.log.length > 60) return false;
    let previous = 0;
    for (const entry of s.log) {
      if (
        !entry ||
        !Number.isFinite(entry.time) ||
        entry.time < previous ||
        entry.time > s.time ||
        (entry.home !== 0 && !homes.has(entry.home))
      )
        return false;
      previous = entry.time;
      if (result.includes(entry.type) || entry.type === "mitigated") {
        if (!riskIndex(entry.risk) || !count(entry.amount) || !count(entry.by)) return false;
      } else if (entry.type === "delivered") {
        if (!count(entry.dst) || !count(entry.hops) || !Number.isFinite(entry.seconds)) return false;
      } else if (entry.type === "loss") {
        if (!["timeout", "full", "removed"].includes(entry.reason) || !count(entry.at)) return false;
      } else if (entry.type === "late") {
        if (!count(entry.at) || !count(entry.edge)) return false;
      } else if (entry.type !== "recovered" || !count(entry.dst)) return false;
    }
    return true;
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
      if (
        !validPoint(n) ||
        !(["santa", "home"].includes(n.kind) || hw.device(n)) ||
        !n.policy ||
        !Number.isFinite(n.ready)
      )
        return null;
      if (![n.policy.toy, n.policy.game].every((id) => Number.isSafeInteger(id) && id >= 0)) return null;
      if (!hw.device(n) && !["toy", "game"].includes(n.job)) return null;
      if (hw.device(n) && n.job != null) return null;
      if (n.nextJob && (n.kind !== "santa" || !["toy", "game"].includes(n.nextJob))) return null;
      if (
        [n.https, n.named].some(
          (flag) => flag !== undefined && (n.kind !== "home" || typeof flag !== "boolean"),
        )
      )
        return null;
      if (n.kind === "firewall" && !["monitor", "limit", "block"].includes(n.filterMode)) return null;
      if (n.kind === "dns" && (!n.cache || ![n.cache.toy, n.cache.game].every(Number.isFinite))) return null;
      if (!Number.isSafeInteger(n.region) || n.region < 0 || n.region >= state.regions) return null;
      const a = region(n.region);
      if (Math.abs(a.x - n.x) >= AREA_W / 2 || Math.abs(a.y - n.y) >= AREA_H / 2) return null;
      if (n.kind === "home") homes.add(n.id);
    }
    if (
      !homes.size ||
      !["santa", "router", "home"].every((k) => state.nodes.some((n) => n.kind === k && n.starter))
    )
      return null;
    const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
    const pairs = new Set();
    for (const e of state.links) {
      const pair = [e.a, e.b].sort((x, y) => x - y).join("/");
      if (pairs.has(pair)) return null;
      pairs.add(pair);
      const a = nodeMap.get(e.a),
        b = nodeMap.get(e.b);
      if (!a || !b || a === b || e.kind !== "link" || hw.pairError(a, b)) return null;
      if (e.medium !== hw.medium(a, b)) return null;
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
      if (e.ip !== undefined && !Number.isSafeInteger(e.ip)) return null;
    }
    // v3 saves made before the specialist hint did not have this flag.
    state.consoleIntroduced = state.consoleIntroduced === true;
    // Older saves have in-flight letters but no per-request journal.
    if (state.traffic === undefined && state.nextRequestId === undefined) {
      state.traffic = [];
      state.nextRequestId = state.requests + 1;
      for (const order of state.orders) {
        if (!order || typeof order !== "object") return null;
        order.requestId = state.nextRequestId++;
      }
    }
    const game = new Game(state);
    for (const n of state.nodes) {
      const peers = [];
      for (const edge of game.neighbors(n)) {
        const peer = game.nodes.get(other(edge, n.id));
        if (hw.socketError(n, peer, peers)) return null;
        peers.push(peer);
      }
    }
    if (!validRecords(game, homes)) return null;
    const pendingHomes = new Set();
    const pendingIds = new Set();
    for (const order of state.orders) {
      if (!order || !homes.has(order.home) || pendingHomes.has(order.home) || !nodeMap.has(order.at))
        return null;
      pendingHomes.add(order.home);
      const id = order.requestId;
      if (!Number.isSafeInteger(id) || id <= 0 || id >= state.nextRequestId || pendingIds.has(id))
        return null;
      pendingIds.add(id);
      if (order.lookup) {
        const { id, hit, until } = order.lookup;
        if (
          order.phase !== "waiting" ||
          !nodeMap.get(order.home).named ||
          (id !== 0 && nodeMap.get(id)?.kind !== "dns") ||
          typeof hit !== "boolean" ||
          !Number.isFinite(until)
        )
          return null;
      }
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
          if (
            at !== order.home &&
            at !== order.dst &&
            (!hw.device(nodeMap.get(at)) || nodeMap.get(at).kind === "dns")
          )
            return null;
        }
        const areas = game.asPath(
          nodeMap.get(order.home),
          order.gift ? order.route.slice().reverse() : order.route,
        );
        if (areas.length !== new Set(areas).size || (state.routing < 2 && areas.length > 2)) return null;
        if (at !== (order.gift ? order.home : order.dst)) return null;
        if (!order.gift && nodeMap.get(order.home).job !== nodeMap.get(order.dst).job) return null;
      }
      if (order.phase === "travel" && (!game.links.has(order.edge) || order.route[order.step] !== order.edge))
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
        !["パケットロス", "配達の遅延", "不正アクセス", ...TECH.map((t) => t[3])].includes(
          state.lastPenalty.cause,
        ))
    )
      return null;
    state.events = [];
    return game;
  }
  function fresh(sandbox = false) {
    const g = new Game(empty(sandbox));

    const santa = g.add("santa", 400, 315, "toy", true);
    const router = g.add("router", 600, 427, null, true);
    const home = g.add("home", 800, 350, "toy", true);
    for (const n of [santa, router, home]) n.starter = true;
    g.connect(santa, router, 0.52, true);
    g.s.opening = true;
    return g;
  }
  return {
    Game,
    hw,
    devices,
    fresh,
    restore,
    empty,
    TECH,
    HAZARDS,
    ROUTING,
    asName,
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
