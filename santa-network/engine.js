// The simulation is independent of rendering and runs in fixed 50 ms steps.
const Network = (() => {
  "use strict";
  const TECH = [
    ["ファイアウォール", 1994, 45, "不正アクセス", "brick-wall"],
    ["TLS", 1999, 65, "手紙の盗み見", "lock-keyhole"],
    ["SHA-256", 2002, 85, "荷物の破損の見落とし", "fingerprint"],
    ["DNSSEC", 2005, 110, "偽の宛先情報", "globe"],
    ["DDoS対策", 2006, 140, "大量通信による混雑", "shield-check"],
  ];
  const COST = { router: 40, santa: 60, link: 5 };
  const X = 1200,
    Y = 580,
    DT = 0.05;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const other = (e, id) => (e.a === id ? e.b : e.a);
  const portLimit = (n) => (n.kind === "router" ? 6 + 3 * n.level : 1);
  const capacity = (e) => [1, 2, 4, 8][e.level];
  const service = (n) => (n.kind === "santa" ? 3.4 : 0.53) / 1.65 ** n.level;
  const queueLimit = (n) => (n.kind === "santa" ? 4 : 5) + n.level * 2;
  const upgradeCost = (n) => ({ santa: 35, router: 25, link: 15 })[n.kind] * (n.level + 1);
  const name = (x) => (x === "toy" ? "おもちゃ" : "ゲーム機");
  const stepLength = (a, b) =>
    Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) +
    (Math.SQRT2 - 1) * Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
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
  const pathDistance = (p, path) =>
    Math.min(...path.slice(1).map((v, i) => segmentDistance(p, path[i], v)));
  function empty(sandbox = false) {
    return {
      version: 1,
      sandbox,
      points: 120,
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
      started: sandbox,
      awaiting: false,
      nextHome: 0,
      nextRisk: 60,
      risk: 0,
      announced: false,
      slowUntil: 0,
    };
  }
  class Game {
    constructor(state) {
      this.s = state || empty();
      this.s.rings ??= 0;
      this.reindex();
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
    canPay(cost) {
      return this.s.sandbox || this.s.points >= cost;
    }
    pay(cost) {
      if (!this.s.sandbox) this.s.points -= cost;
    }
    start() {
      this.s.started = true;
      this.s.awaiting = false;
    }
    neighbors(n) {
      return this.adj.get(n.id);
    }
    parent(n) {
      const edge = this.neighbors(n)[0];
      return edge && this.nodes.get(other(edge, n.id));
    }
    address(n) {
      const r = this.parent(n);
      if (!r) return "未接続";
      return (
        "10." +
        Math.floor(r.id / 256) +
        "." +
        (r.id % 256) +
        "." +
        (this.neighbors(n)[0].ip ?? this.neighbors(r).indexOf(this.neighbors(n)[0]) + 2)
      );
    }
    placeError(kind, x, y) {
      if (!this.canPay(COST[kind] || 0)) return "ポイントが足りません";
      const margin = this.s.rings * 144;
      if (x < 30 - margin || y < 72 - margin || x > X - 30 + margin || y > Y - 28 + margin)
        return "地図の内側に置いてください";
      if (this.s.nodes.some((n) => dist(n, { x, y }) < (kind === "santa" || n.kind === "santa" ? 107 : 97)))
        return "ほかの設備から少し離してください";
      if (this.s.links.some((e) => pathDistance({ x, y }, this.path(e)) < 35))
        return "回線から少し離してください";
      return "";
    }
    add(kind, x, y, job, initial = false) {
      if (!initial && this.placeError(kind, x, y)) return null;
      const spent = initial ? 0 : COST[kind] || 0;
      this.pay(spent);
      const n = {
        kind,
        x,
        y,
        id: this.s.nextId++,
        level: 0,
        job,
        spent,
        policy: { toy: 0, game: 0 },
        ready: 0,
      };
      this.s.nodes.push(n);
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
      this.revision++;
      return n;
    }
    path(e) {
      return bends(this.nodes.get(e.a), this.nodes.get(e.b), e.bend);
    }
    chooseBend(a, b) {
      let best = Infinity,
        bend = 0;
      const existing = this.s.links.map((e) => this.path(e));
      for (const f of [0, 1, 0.5, 0.25, 0.75]) {
        const path = bends(a, b, f);
        let score = path.length * 3;
        for (const n of this.s.nodes)
          if (n !== a && n !== b) {
            score += Math.max(0, 45 - pathDistance(n, path)) * 6;
          }
        for (let i = 1; i < path.length; i++) {
          const p = path[i - 1],
            q = path[i],
            steps = Math.ceil(dist(p, q) / 15);
          for (let j = 1; j < steps; j++) {
            const pt = { x: p.x + ((q.x - p.x) * j) / steps, y: p.y + ((q.y - p.y) * j) / steps };
            for (const line of existing) score += Math.max(0, 13 - pathDistance(pt, line));
          }
        }
        if (score < best) {
          best = score;
          bend = f;
        }
      }
      return bend;
    }
    connectError(a, b) {
      if (!a || !b || a === b) return "別の接続先を選んでください";
      if (a.kind !== "router" && b.kind !== "router") return "家はルーターに接続します";
      if (this.neighbors(a).some((e) => other(e, a.id) === b.id)) return "すでに接続されています";
      for (const n of [a, b])
        if (this.neighbors(n).length >= portLimit(n)) {
          return n.kind === "router"
            ? "ポートが満杯です。ルーターを強化してください"
            : "この家は接続済みです。先に回線を撤去してください";
        }
      if (!this.canPay(COST.link)) return "ポイントが足りません";
      return "";
    }
    connect(a, b, bend, initial = false) {
      if (this.connectError(a, b)) return null;
      const spent = initial ? 0 : COST.link;
      this.pay(spent);
      const e = {
        kind: "link",
        id: this.s.nextId++,
        a: a.id,
        b: b.id,
        level: 0,
        spent,
        bend: bend ?? this.chooseBend(a, b),
        len: stepLength(a, b),
      };
      this.links.set(e.id, e);
      this.s.links.push(e);
      if (a.kind === "santa" || b.kind === "santa") {
        const r = a.kind === "router" ? a : b;
        const taken = this.neighbors(r).map((link) => link.ip);
        e.ip = 2;
        while (taken.includes(e.ip)) e.ip++;
      }
      this.neighbors(a).push(e);
      this.neighbors(b).push(e);
      this.revision++;
      if (!initial) {
        this.start();
        for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      }
      return e;
    }
    upgrade(n) {
      if (!n || n.kind === "home" || n.level >= 3 || !this.canPay(upgradeCost(n))) return false;
      const price = upgradeCost(n);
      n.spent += price;
      this.pay(price);
      n.level++;
      this.revision++;
      return true;
    }
    changeJob(n, job) {
      if (n.kind !== "santa" || !["toy", "game"].includes(job)) return false;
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
        if (n.kind === "router") {
          for (const key of ["toy", "game"])
            if (this.nodes.get(n.policy[key])?.job !== key) n.policy[key] = 0;
        }
    }
    refund(n) {
      return n.kind === "home"
        ? 0
        : n.spent + (n.kind === "link" ? 0 : this.neighbors(n).reduce((s, e) => s + e.spent, 0));
    }
    remove(n) {
      if (!n || n.kind === "home" || !(n.kind === "link" ? this.links : this.nodes).has(n.id)) return false;
      this.start();
      const edges = new Set(n.kind === "link" ? [n] : this.neighbors(n));
      this.pay(-this.refund(n));
      this.s.links = this.s.links.filter((e) => !edges.has(e));
      this.s.nodes = this.s.nodes.filter((v) => v !== n);
      this.reindex();
      this.clearPolicies();
      // A broken route invalidates the whole round trip, even if on a different hop.
      for (const o of this.s.orders)
        if (o.route.some((id) => !this.links.has(id))) {
          this.retry(o, o.phase !== "waiting");
        }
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
      return e.len / (92 * (1 + e.level * 0.34));
    }
    // Dijkstra over routers only. The ingress router can pin either class to a server.
    route(home) {
      const ingress = this.parent(home);
      if (!ingress) return null;
      const pinned = ingress.policy[home.job];
      const costs = new Map([[ingress.id, 0]]),
        seen = new Set(),
        paths = new Map([[ingress.id, [this.neighbors(home)[0].id]]]);
      let best = Infinity,
        result = null;
      while (true) {
        let u,
          low = Infinity;
        for (const [id, cost] of costs)
          if (!seen.has(id) && cost < low) {
            low = cost;
            u = id;
          }
        if (u === undefined || low >= best) break;
        seen.add(u);
        for (const e of this.adj.get(u)) {
          const v = this.nodes.get(other(e, u));
          if (seen.has(v.id) || v.kind === "home") continue;
          const load = this.passengers(e).length;
          const cost =
            low +
            this.travelTime(e) * (1 + (0.65 * load) / capacity(e)) +
            service(v) * (1 + this.queue(v).length);
          if (v.kind === "santa") {
            if (v.nextJob || v.job !== home.job || (pinned && pinned !== v.id)) continue;
            const reserved = this.s.orders.filter((o) => o.dst === v.id && !o.gift && o.at !== v.id).length;
            const total = cost + reserved * service(v);
            if (total < best) {
              best = total;
              result = { dst: v.id, route: [...paths.get(u), e.id] };
            }
          } else if (cost < (costs.get(v.id) ?? Infinity)) {
            costs.set(v.id, cost);
            paths.set(v.id, [...paths.get(u), e.id]);
          }
        }
      }
      return result;
    }
    request(home) {
      const o = {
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
    penalize(amount) {
      const s = this.s;
      if (!s.sandbox && s.started) {
        s.rep = Math.max(0, s.rep - amount);
        if (s.rep === 0) s.ended = true;
      }
    }
    retry(o, lost) {
      if (lost) {
        this.s.lost++;
        this.penalize(3);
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
        if (!this.s.sandbox) this.s.points += 5;
        this.nodes.get(o.home).ready = this.s.time + Math.max(2.4, 5.4 - this.s.security * 0.6);
        this.event("delivered", { id: o.home });
        o.phase = "done";
        return;
      }
      const n = this.nodes.get(o.at);
      if (this.queue(n).length >= queueLimit(n)) return this.retry(o, true);
      o.phase = "queued";
      o.entered = this.s.time;
    }
    advance(o) {
      const s = this.s;
      o.age += DT;
      if (o.age >= 35 && !o.late && s.started) {
        o.late = true;
        s.late++;
        this.penalize(4);
        this.event("late", { id: o.home });
      }
      if (o.age >= 62 && s.started) {
        this.retry(o, true);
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
        if (
          others.some(
            (p) =>
              p.phase === "working" ||
              (p.phase === "queued" &&
                (p.entered < o.entered || (p.entered === o.entered && p.home < o.home))),
          )
        )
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
        o.edge = e.id;
        o.phase = "travel";
        o.progress = 0;
        o.duration = this.travelTime(e) * (s.time < s.slowUntil ? 2 : 1);
      }
    }
    targetCount() {
      const d = this.s.delivered;
      const growth = Math.min(30, d) / 6 + Math.max(0, d - 30) / 15;
      return 7 + Math.floor(growth * (1 + 0.2 * this.s.security));
    }
    spawn() {
      const count = this.homes().length;
      const sites = [
        [236, 108],
        [973, 502],
        [565, 497],
        [959, 97],
        [68, 305],
        [1116, 296],
        [416, 298],
        [660, 89],
        [854, 371],
        [282, 517],
        [66, 511],
        [509, 195],
        [1004, 332],
        [682, 427],
        [288, 380],
        [832, 159],
      ];
      const isFree = ([x, y]) =>
        !this.placeError("home", x, y) && this.s.nodes.every((n) => dist({ x, y }, n) > 102);
      let site = sites.find(isFree);
      if (!site)
        for (let x = 74; x <= 1130 && !site; x += 90)
          for (let y = 100; y <= 514; y += 104) {
            if (isFree([x, y])) {
              site = [x, y];
              break;
            }
          }
      // When the original district fills, continue along successive outer rings.
      // Prefer sites close to the current network, with room for both icon and bubble.
      if (!site) {
        for (let ring = 1; ring <= this.s.rings + 1; ring++) {
          const pad = 144 * ring,
            sites = [],
            routers = this.s.nodes.filter((n) => n.kind === "router");
          for (let x = 90 - pad; x <= X + pad - 90; x += 136) {
            sites.push([x, 105 - pad], [x, Y + pad - 76]);
          }
          for (let y = 241 - pad; y < Y + pad - 160; y += 136) {
            sites.push([90 - pad, y], [X + pad - 90, y]);
          }
          const score = ([x, y]) => Math.min(...routers.map((r) => dist(r, { x, y })));
          const old = this.s.rings;
          this.s.rings = Math.max(old, ring);
          site = sites.filter(isFree).sort((a, b) => score(a) - score(b))[0];
          if (site) break;
          this.s.rings = old;
        }
      }
      if (!site) return false;
      const n = this.add("home", ...site, (count * 7) % 11 < 5 ? "game" : "toy");
      this.event("home", { id: n.id });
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
        this.penalize(8 + s.risk * 2);
        if (s.risk === 4) s.slowUntil = s.time + 12;
        this.event("incident", { text: tech[3] + "　評判 −" + (8 + s.risk * 2) });
      }
      s.announced = false;
      s.nextRisk = s.time + 50;
      s.risk = (s.risk + 1) % TECH.length;
    }
    tick() {
      const s = this.s;
      if (s.ended || s.awaiting) return;
      s.time += DT;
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
      if (!s.started && s.delivered >= 6) {
        s.awaiting = true;
        for (const o of s.orders) o.age = 0;
        return;
      }
      if (s.started && this.homes().length < this.targetCount() && s.time >= s.nextHome) {
        this.spawn();
        s.nextHome = s.time + 11;
      }
      this.threats();
    }
  }
  function fresh(sandbox = false) {
    const g = new Game(empty(sandbox));

    const r1 = g.add("router", 296, 247, null, true),
      r2 = g.add("router", 590, 320, null, true),
      r3 = g.add("router", 908, 247, null, true);
    const red = g.add("santa", 445, 111, "toy", true),
      blue = g.add("santa", 775, 461, "game", true);
    const homes = [
      [96, 139, "toy"],
      [128, 436, "toy"],
      [385, 469, "toy"],
      [770, 111, "game"],
      [1095, 141, "game"],
      [1080, 431, "game"],
      [596, 131, "toy"],
    ].map((a) => g.add("home", ...a, true));
    const join = (a, b, f) => g.connect(a, b, f, true);
    join(r1, r2, 0.48);
    join(r2, r3, 0.52);
    join(r1, red, 0);
    join(r3, blue, 1);
    join(r1, homes[0], 1);
    join(r1, homes[1], 0);
    join(r2, homes[2], 0);
    join(r2, homes[3], 0);
    join(r3, homes[4], 0);
    join(r3, homes[5], 1);
    // Start mid-flight, using real orders. The remaining hops use the regular scheduler.
    for (const [i, gift, hop, progress] of [
      [0, false, 0, 0.39],
      [1, true, 1, 0.57],
      [2, false, 1, 0.48],
      [3, true, 1, 0.56],
      [4, false, 0, 0.5],
      [5, true, 1, 0.52],
    ]) {
      const h = homes[i],
        o = g.request(h);
      Object.assign(o, g.route(h));
      if (gift) o.route.reverse();
      let at = gift ? o.dst : h.id;
      for (let j = 0; j < hop; j++) at = other(g.links.get(o.route[j]), at);
      const e = g.links.get(o.route[hop]);
      Object.assign(o, {
        gift,
        step: hop,
        phase: "travel",
        at,
        edge: e.id,
        progress,
        duration: g.travelTime(e),
      });
    }
    return g;
  }
  return {
    Game,
    fresh,
    empty,
    TECH,
    COST,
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
  };
})();
if (typeof module !== "undefined") module.exports = Network;
