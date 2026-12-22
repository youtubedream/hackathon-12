// The network after dawn: towns instead of houses, countries instead of towns.
// Orders of one town, one kind and one moment travel as one parcel, but every
// parcel is a whole number of orders and is moved, never copied. The screen
// only reads from here, so zooming cannot change what is delivered.
const World = (() => {
  "use strict";
  const E = typeof module !== "undefined" ? require("./earth.js") : Earth;
  const VERSION = 1,
    DT = 0.25,
    REWARD = 6,
    // Hours on the clock for one second of play. Christmas Eve runs slower.
    PACE = 0.5,
    EVE_PACE = 0.15,
    RATE = 0.125,
    PER_HOME = 8,
    PATIENCE = 60,
    MAKING = 2,
    STEEP = 0.24,
    // One percent of the world. A region below that can wait for a ship.
    SMALL = 2600,
    // Suggestions quote a standard two-pair cable. The player can
    // reserve four pairs for extra headroom in the route editor.
    SEA_PAIRS = 2,
    LAY_KMH = 125,
    TEST_HOURS = 6,
    LIGHT = 200, // kilometres in glass per millisecond
    GOAL = 0.99;
  // Kind of present, its share of all orders, the size of its drawing in Gbit.
  // Special wishes can only be read and made by the Santas at home.
  const GOODS = [
    { id: "toy", name: "おもちゃ", share: 0.45, size: 0.1 },
    { id: "game", name: "ゲーム機", share: 0.3, size: 0.3 },
    { id: "special", name: "特注品", share: 0.25, size: 0.2 },
  ];
  const good = Object.fromEntries(GOODS.map((g) => [g.id, g]));
  const LAND = [10, 100, 400, 1600, 6400, 25600],
    LAND_PRICE = [2, 10, 50, 220, 900, 3500],
    SEA = [100, 400, 1600, 6400, 25600],
    SEA_PRICE = [22, 60, 210, 750, 2600],
    PORT = [100, 400, 1600, 6400, 25600],
    ORBIT = {
      leo: { name: "低軌道", tiers: [10, 40], pool: 160, setup: 9000, fee: 40, delay: 22, note: "約 45 ms。衛星が次々に切り替わります。" },
      geo: { name: "静止軌道", tiers: [5, 20], pool: 60, setup: 4000, fee: 15, delay: 270, note: "約 540 ms。衛星の位置が低いと山に遮られることがあります。" },
    };
  const SPLIT = [8, 32];
  const DC_SLOTS = 8;
  const DEALS = {
    transit: { name: "トランジット", setup: 24000, fee: [900, 3200, 11000, 40000, 140000], note: "上流の通信会社が、接続先の国までまとめて運びます。" },
    ix: { name: "IX ピアリング", setup: 30000, fee: [120, 400, 1300, 4500, 15000], note: "IX の接続口を共有し、合意した相手とだけ直接通信します。" },
    direct: { name: "直接ピアリング", setup: 45000, fee: [60, 200, 700, 2400, 8000], note: "専用の接続口と回線を使い、1社だけとつなぎます。" },
  };
  const TECH = {
    bulk: { name: "まとめて進出", price: 4000, text: "近くの町へ、拠点と線をまとめて引きます。" },
    auto: { name: "おまかせ増設", price: 30000, text: "足りなくなった口・枠・線を、残高の範囲で自動で増やします。" },
    bgp: { name: "BGP の自動設定", price: 40000, text: "契約すると、接続と経路の広告まで自動で行います。" },
    xgs: { name: "10G-PON", price: 60000, text: "PON 1口の帯域が 1 → 10 Gbit/s になります。" },
    ship: { name: "2隻目の船", price: 120000, text: "敷設と修理を同時に進められます。" },
  };
  // What a carrier already reaches, and who meets whom at which exchange.
  const CONE = ["n1", "n3", "n5"],
    MEET = { 0: ["n1"], 2: ["n2", "n3"], 4: ["n4", "n5"], 6: ["n6"] },
    FRIENDS = [["n2", "n3", 2], ["n4", "n5", 4], ["n6", "n7", 6]];
  const asn = (id) => (id === "own" ? "AS64496" : id === "k" ? "AS64510" : "AS" + (64500 + Number(id.slice(1))));

  // ---- pure rules, shared with the tests
  // Everybody waiting for a full line gets the same part of what they asked
  // for, and what one cannot use goes to the others.
  function share(flows, capacity) {
    const rate = flows.map(() => 0),
      left = new Map(capacity),
      open = new Set(flows.keys());
    for (const i of open) if (!(flows[i].need > 0)) open.delete(i);
    while (open.size) {
      const demand = new Map();
      for (const i of open) for (const [r, k] of flows[i].use) demand.set(r, (demand.get(r) || 0) + flows[i].need * k);
      let level = 1,
        tight = null;
      for (const [r, d] of demand) {
        const v = Math.max(0, left.get(r) ?? 0) / d;
        if (v < level - 1e-12) (level = v), (tight = r);
      }
      for (const i of open) {
        if (tight !== null && !flows[i].use.some(([r]) => r === tight)) continue;
        rate[i] = flows[i].need * level;
        for (const [r, k] of flows[i].use) left.set(r, (left.get(r) ?? 0) - rate[i] * k);
        open.delete(i);
      }
    }
    return rate;
  }
  // Path vector routing between networks. A route learned from a customer is
  // told to everybody, any other only to customers, and never back in a loop.
  const RANK = { customer: 3, peer: 2, provider: 1 };
  function better(a, b) {
    return b.len - a.len || b.pref - a.pref || RANK[b.type] - RANK[a.type] || a.path.length - b.path.length || a.edge.id - b.edge.id;
  }
  function bgp(origin, edges, tell) {
    const names = [...new Set(edges.flatMap((e) => [e.a, e.b]))],
      best = new Map([[origin, { path: [origin], len: 32, type: "customer", pref: 0, edge: { id: 0 } }]]),
      heard = new Map(names.map((n) => [n, []]));
    for (let round = 0; round <= names.length + 1; round++) {
      let changed = false;
      for (const me of names) {
        if (me === origin) continue;
        const list = [];
        for (const edge of edges) {
          if (edge.a !== me && edge.b !== me) continue;
          const peer = edge.a === me ? edge.b : edge.a,
            r = best.get(peer);
          if (!r || r.path.includes(me)) continue;
          // "rel" is seen from a: b is its customer, or its equal.
          const type = edge.rel === "peer" ? "peer" : edge.a === me ? "customer" : "provider";
          if (peer !== origin && r.type !== "customer" && type !== "provider") continue;
          const len = tell(edge, peer, origin);
          if (!len) continue;
          list.push({ path: [me, ...r.path], len: peer === origin ? len : r.len, type, pref: me === "own" ? edge.pref || 0 : 0, edge });
        }
        list.sort(better);
        heard.set(me, list);
        const old = best.get(me),
          key = (r) => r && r.edge.id + ":" + r.path.join();
        if (key(old) !== key(list[0])) {
          changed = true;
          if (list[0]) best.set(me, list[0]);
          else best.delete(me);
        }
      }
      if (!changed) break;
    }
    return { best, heard };
  }
  // The most specific range that contains the address wins.
  const bits = (ip) => ip.split(".").reduce((n, v) => n * 256 + Number(v), 0);
  function match(routes, ip) {
    const at = bits(ip);
    return routes.filter((r) => Math.floor(bits(r.net) / 2 ** (32 - r.len)) === Math.floor(at / 2 ** (32 - r.len))).sort(better)[0] || null;
  }
  function shortest(from, adjacency) {
    const seen = new Map([[from, { cost: 0, ms: 0, km: 0, via: null, prev: null }]]),
      done = new Set();
    for (;;) {
      let at = null;
      for (const [n, v] of seen) if (!done.has(n) && (at === null || v.cost < seen.get(at).cost || (v.cost === seen.get(at).cost && v.ms < seen.get(at).ms))) at = n;
      if (at === null) return seen;
      done.add(at);
      const here = seen.get(at);
      for (const { to, line, cost, ms, km } of adjacency.get(at) || []) {
        const next = { cost: here.cost + cost, ms: here.ms + ms, km: here.km + km, via: line, prev: at },
          old = seen.get(to);
        if (!done.has(to) && (!old || next.cost < old.cost || (next.cost === old.cost && next.ms < old.ms - 1e-9))) seen.set(to, next);
      }
    }
  }
  // Split a whole number over weights without losing or inventing one.
  function portion(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    let seen = 0,
      given = 0;
    return weights.map((w) => {
      seen += w;
      const upto = sum ? Math.floor((total * seen) / sum + 1e-9) : 0,
        n = upto - given;
      given = upto;
      return n;
    });
  }
  const count = (list) => list.reduce((sum, b) => sum + b[1], 0);
  // A parcel is [when it was ordered, how many, 1 for Christmas Eve].
  function put(list, born, n, tag) {
    if (!n) return;
    const last = list.at(-1);
    if (last && last[2] === tag && Math.abs(last[0] - born) < 0.001) last[1] += n;
    else list.push([born, n, tag]);
  }
  function take(list, n) {
    const out = [];
    while (n > 0 && list.length) {
      const b = list[0],
        k = Math.min(n, b[1]);
      out.push([b[0], k, b[2]]);
      n -= k;
      b[1] -= k;
      if (!b[1]) list.shift();
    }
    return out;
  }
  const hourOf = (clock, zone) => (((clock + zone) % 24) + 24) % 24;
  // Families write between 18:00 and 23:00, most of them at 21:00.
  function written(hour) {
    const h = Math.min(5, Math.max(0, hour - 18));
    return h <= 3 ? (h * h) / 15 : 1 - (5 - h) ** 2 / 10;
  }
  const round = (n) => {
    const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1);
    return Math.ceil(n / k) * k;
  };

  // ---- a new world
  const newPop = (level = 0) => ({ pon: level, split: 0, bng: level, ports: 6, edge: false, gate: false });
  const newRack = (id, job, gen = 0) => ({ id, job, gen, q: 0, acc: 0, up: true, seen: true, wake: 0 });
  const newDC = (racks) => ({ racks, grid: 0, cool: 0, ups: 30, gen: 20, fuel: 240, out: 0, battery: 30, start: 0, tank: 240, policy: "least", next: 0 });
  function fresh(seed = 1, options = {}) {
    const s = {
      v: VERSION, earth: E.VERSION, seed, t: 0, clock: 22, money: options.money ?? 3500, delivered: 0, lost: 0, spent: 0,
      nextId: 10, rolls: 0, pops: { 0: newPop(1) }, lines: [], stations: [], units: [], deals: [], ships: [], dcs: {}, caches: {},
      act: {}, acc: {}, hold: {}, work: {}, tech: {}, seen: {}, log: [], recent: [], rate: {}, best: 0, load: {}, faults: [], mood: {},
      versions: { toy: 1, game: 1 }, edition: 150, near: { total: options.total ?? 12, linked: options.linked ?? 12 }, nearSeen: 0,
      event: null, isp: options.isp ?? true, trials: [], cleared: null, practice: false, bytes: {}, first: {},
    };
    s.dcs[0] = newDC([newRack(1, "toy"), newRack(2, "game"), newRack(3, "special")]);
    return s;
  }

  class Net {
    constructor(state) {
      this.s = state;
      this.earth = E.create(state.seed);
      this.towns = this.earth.towns;
      this.assignDistricts();
      this.revision = 1;
      this.dirty = true;
      this.quiet = false;
      this.nation = this.earth.countries.map((c, i) => (i ? this.backbone(i) : null));
      this.reindex();
    }
    reindex() {
      this.lines = new Map(this.s.lines.map((l) => [l.id, l]));
      this.stations = new Map(this.s.stations.map((c) => [c.id, c]));
      this.units = new Map(this.s.units.map((u) => [u.id, u]));
      this.touch();
    }
    touch() {
      this.revision++;
      this.dirty = true;
    }
    // Every foreign country has a company that already serves its towns.
    backbone(country) {
      const list = this.earth.countries[country].towns,
        lines = [];
      const joined = [list[0]],
        rest = new Set(list.slice(1));
      while (rest.size) {
        let best = null;
        for (const a of joined)
          for (const b of rest) {
            const km = E.km(this.towns[a], this.towns[b]);
            if (!best || km < best.km) best = { a, b, km };
          }
        lines.push(best);
        joined.push(best.b);
        rest.delete(best.b);
      }
      return lines;
    }
    // Kilometres inside a foreign network between two of its towns.
    inland(country, a, b) {
      if (a === b) return 0;
      const adj = new Map();
      for (const l of this.nation[country]) for (const [u, v] of [[l.a, l.b], [l.b, l.a]]) adj.set(u, [...(adj.get(u) || []), { to: v, cost: l.km, ms: l.km / LIGHT, km: l.km }]);
      return shortest(a, adj).get(b)?.km ?? E.km(this.towns[a], this.towns[b]);
    }
    say(kind, text, at = null) {
      if (this.quiet) return;
      this.s.log.push({ t: this.s.t, clock: this.s.clock, kind, text, at });
      if (this.s.log.length > 160) this.s.log.shift();
    }
    roll() {
      return E.hash(++this.s.rolls, 31, 17, this.s.seed);
    }
    get event() {
      return this.s.event;
    }
    get pace() {
      return this.s.event && !this.s.event.done ? EVE_PACE : PACE;
    }
    place(node) {
      const id = Number(node.slice(1));
      return node[0] === "p" ? this.towns[id] : node[0] === "c" ? this.stations.get(id) : this.units.get(id);
    }
    nameOf(node) {
      const id = Number(node.slice(1));
      if (node[0] === "p") return this.towns[id].name;
      if (node[0] === "c") return (this.towns[this.stations.get(id)?.town]?.name || "") + "の陸揚局";
      return "海中分岐";
    }
    // ---- money
    can(cost) {
      return !!this.free || this.s.money >= cost;
    }
    pay(cost) {
      if (!this.can(cost)) return false;
      if (!this.free) this.s.money -= cost;
      this.s.spent += cost;
      return true;
    }

    // ---- towns and what stands in a point of presence
    pop(t) {
      return this.s.pops[t] || null;
    }
    // Domestic households occupy the same 4,096 slots at both scales.
    // Reserve homes that the player wires by hand first. Regional fibre,
    // radio and peering cover further slots. A national PoP can reach the
    // same homes, but two routes to a family do not create a second family.
    assignDistricts() {
      const { near, regional } = this.s;
      let linked = near.linked, missing = near.total - linked;
      let group = Math.max(0, (regional?.direct ?? linked) - linked);
      let via = regional?.via ?? 0;
      this.districts = new Map();
      for (const id of this.earth.countries[0].towns) {
        const n = this.towns[id].households;
        const personal = Math.min(linked, n), gap = Math.min(missing, n - personal);
        const added = Math.min(group, n - personal - gap), shared = Math.min(via, n - personal - gap - added);
        linked -= personal;
        missing -= gap;
        group -= added;
        via -= shared;
        this.districts.set(id, { personal, gap, direct: personal + added, via: shared, on: personal + added + shared });
      }
    }
    district(t) {
      return this.districts.get(+t);
    }
    ownerOf(t) {
      return this.pop(t) ? "own" : this.towns[t].country && !this.towns[t].village ? "n" + this.towns[t].country : null;
    }
    seats(t) {
      const p = this.pop(t);
      return p ? { pon: 8 ** p.pon * SPLIT[p.split], bng: 8 ** (p.bng + 1) } : null;
    }
    popPrice(t) {
      const n = this.towns[t].households;
      return round(300 + n * 5 + (this.towns[t].village ? 1500 : 0));
    }
    // A new place starts small, unless building in series has been learned.
    popError(t) {
      if (this.pop(t)) return "すでにPoPがあります。";
      // Until the company exists, towns are reached through somebody else's.
      if (!this.s.isp) return "「ISPになる」を研究すると、自社の PoP を置けます";
      return "";
    }
    openPop(t, free = false) {
      if (this.popError(t)) return false;
      const full = this.s.tech.bulk;
      const cost = this.popPrice(t) + (full ? this.growPrice(t) : 0);
      if (!free && !this.pay(cost)) return false;
      this.s.pops[t] = newPop(full ? this.wanted(t) : 0);
      this.s.first.pop ??= this.s.t;
      this.touch();
      this.say("拠点", this.towns[t].name + " に PoP を開設　" + asn("own"), "p" + t);
      return true;
    }
    wanted(t) {
      let level = 0;
      while (8 ** (level + 1) < this.towns[t].households) level++;
      return level;
    }
    modulePrice(t, part) {
      const p = this.pop(t),
        n = Math.max(64, this.towns[t].households);
      if (part === "split") return p.split ? 0 : round(Math.min(n, 32 * 8 ** p.pon) * 0.7 + 40);
      const unit = { pon: 2, bng: 1.4 }[part],
        have = p[part];
      return round((Math.min(n, 8 ** (have + 2)) - Math.min(n * 0.6, 8 ** (have + 1))) * unit + 30);
    }
    growPrice(t) {
      const n = this.towns[t].households;
      return n <= 8 ? 0 : round(n * 3.8);
    }
    upgradePop(t, part) {
      const p = this.pop(t);
      if (!p) return false;
      if (part === "ports") {
        if (!this.pay(800 * (p.ports - 4))) return false;
        p.ports += 4;
      } else if (part === "edge" || part === "gate") {
        if (p[part] || !this.pay(part === "edge" ? 3000 : 5000)) return false;
        p[part] = true;
        this.say("設備", this.towns[t].name + (part === "edge" ? " に AS 境界ルーターを設置" : " に衛星の地上局を設置"), "p" + t);
      } else if (part === "split") {
        if (p.split || !this.pay(this.modulePrice(t, part))) return false;
        p.split = 1;
      } else {
        if (!["pon", "bng"].includes(part) || 8 ** (p[part] + 1) >= E.HOUSEHOLDS || !this.pay(this.modulePrice(t, part))) return false;
        p[part]++;
      }
      this.touch();
      return true;
    }
    // Everything the whole town needs, in one go.
    fillPrice(t) {
      const p = this.pop(t);
      let sum = 0;
      const copy = { ...p };
      this.s.pops[t] = copy;
      for (const part of ["pon", "bng"])
        while (this.seats(t)[part] < this.towns[t].households) {
          sum += this.modulePrice(t, part);
          copy[part]++;
        }
      this.s.pops[t] = p;
      return sum;
    }
    fillPop(t) {
      const cost = this.fillPrice(t);
      if (!cost || !this.pay(cost)) return false;
      const p = this.pop(t);
      for (const part of ["pon", "bng"]) while (this.seats(t)[part] < this.towns[t].households) p[part]++;
      this.touch();
      return true;
    }
    portsUsed(t) {
      return this.s.lines.filter((l) => l.a === "p" + t || l.b === "p" + t).length + this.s.deals.filter((d) => d.at === t).length;
    }

    // ---- lines on land, at sea and through the sky
    lineCapacity(l) {
      return l.kind === "sea" ? SEA[l.tier] : l.kind === "sat" ? ORBIT[l.orbit].tiers[l.tier] : LAND[l.tier];
    }
    topTier(l) {
      return l.kind === "sea" ? (l.pairs > 2 ? 4 : 3) : l.kind === "sat" ? 1 : LAND.length - 1;
    }
    landWork(points) {
      const line = this.earth.sample(points, 0.12);
      let plain = 0, hill = 0, crossings = 0;
      for (let i = 1; i < line.length; i++) {
        const d = E.km(line[i - 1], line[i]);
        plain += d;
        hill += d * (this.earth.wild(this.earth.at(line[i])) - 1);
      }
      const cut = (a, b, c, d) => {
        const u = (p, q, r) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon);
        return u(a, b, c) * u(a, b, d) < 0 && u(c, d, a) * u(c, d, b) < 0;
      };
      const x1 = Math.min(...line.map((p) => p.lon)) - 1, x2 = Math.max(...line.map((p) => p.lon)) + 1;
      const coarse = this.earth.sample(points, 0.6);
      for (const r of this.earth.rivers) {
        if (r.every((p) => p.lon < x1 || p.lon > x2)) continue;
        for (let i = 1; i < r.length; i++) for (let j = 1; j < coarse.length; j++) if (cut(r[i - 1], r[i], coarse[j - 1], coarse[j])) crossings++;
      }
      return { km: plain, hill, rivers: crossings };
    }
    planLand(a, b, via = null, tier = 0, spot = null) {
      const p = this.place(a), q = spot || this.place(b);
      const plan = { kind: "land", a, b, tier, via: via || [], error: "" };
      const line = via ? [p, ...via, q] : this.earth.landRoute(p, q);
      if (!line) return { ...plan, pts: [p, q], km: E.km(p, q), price: 0, ms: 0, error: "海をまたぐ陸の線は引けません。両岸に陸揚局が必要です" };
      plan.pts = line.map(({ lon, lat }) => ({ lon, lat }));
      plan.via = plan.pts.slice(1, -1);
      if (!this.earth.dry(line) && a[0] === "p" && b[0] === "p") plan.error = "海をまたぐ陸の線は引けません。両岸に陸揚局が必要です";
      Object.assign(plan, this.landWork(line));
      const rate = LAND_PRICE[tier];
      plan.parts = { base: round(plan.km * rate + 40), hill: Math.round(plan.hill * rate), river: plan.rivers * 60 * (tier + 1) };
      plan.price = round(plan.parts.base + plan.parts.hill + plan.parts.river);
      plan.ms = plan.km / LIGHT;
      return plan;
    }
    planSea(a, b, via = null, tier = 0, pairs = SEA_PAIRS, avoid = false) {
      const p = this.place(a), q = this.place(b);
      const line = via ? [p, ...via, q] : this.earth.seaRoute(p, q, avoid);
      const plan = { kind: "sea", a, b, tier, pairs, via: via || [], error: "" };
      if (!line) return { ...plan, pts: [p, q], km: E.km(p, q), price: 0, ms: 0, error: "海の道が見つかりません" };
      plan.pts = line.map(({ lon, lat }) => ({ lon, lat }));
      plan.via = plan.pts.slice(1, -1);
      const dry = this.earth.aground(line);
      if (dry) plan.error = "途中で陸を横切っています。通過点を海へ動かすか、そこに陸揚局を建てましょう";
      plan.km = E.length(line);
      plan.repeaters = plan.km > 300 ? Math.floor(plan.km / 80) : 0;
      plan.risk = this.exposure(plan.pts);
      const feed = plan.repeaters ? this.feedNeeded(plan) : 0;
      plan.parts = { cable: round(plan.km * SEA_PRICE[tier] * (pairs > 2 ? 1.35 : 1)), repeater: plan.repeaters * 150, feed };
      plan.price = round(plan.parts.cable + plan.parts.repeater + plan.parts.feed);
      plan.upkeep = Math.round(plan.km / 200);
      plan.ms = plan.km / LIGHT;
      plan.hours = plan.km / LAY_KMH + TEST_HOURS;
      return plan;
    }
    // How much of a cable lies where anchors fall and the ground shakes.
    exposure(points) {
      const line = this.earth.sample(points, 0.7);
      let lane = 0, fish = 0, quake = 0, steep = 0;
      for (let i = 1; i < line.length; i++) {
        const d = E.km(line[i - 1], line[i]);
        if (this.earth.lane(line[i])) lane += d;
        if (this.earth.fishing(line[i])) fish += d;
        if (this.earth.quake(line[i])) quake += d;
        if (this.earth.slope(line[i]) > STEEP) steep += d;
      }
      return { lane, fish, quake, steep };
    }
    // Every piece of cable that hangs together in the sea shares its power.
    system(line) {
      const nodes = new Set([line.a, line.b]), lines = new Set([line]);
      const queue = [...nodes].filter((n) => n[0] === "b");
      while (queue.length) {
        const n = queue.pop();
        for (const l of this.s.lines) {
          if (l.kind !== "sea" || lines.has(l) || (l.a !== n && l.b !== n)) continue;
          lines.add(l);
          const m = l.a === n ? l.b : l.a;
          if (m[0] === "b" && !nodes.has(m)) queue.push(m);
          nodes.add(m);
        }
      }
      return { nodes: [...nodes], lines: [...lines] };
    }
    feedNeeded(plan) {
      const { nodes, lines } = this.system(plan);
      const have = nodes.filter((n) => n[0] === "c").reduce((sum, n) => sum + this.stations.get(Number(n.slice(1))).feed, 0);
      const need = Math.ceil(lines.reduce((sum, l) => sum + (l.repeaters ? l.km : 0), 0) / 5000);
      return Math.max(0, need - have) * 6000;
    }
    fed(l) {
      if (!l.repeaters) return true;
      const { nodes, lines } = this.system(l);
      const power = nodes.filter((n) => n[0] === "c").map((n) => this.stations.get(Number(n.slice(1)))).filter((c) => c && c.up && c.power).reduce((sum, c) => sum + c.feed * 5000, 0);
      return power >= lines.reduce((sum, v) => sum + (v.repeaters ? v.km : 0), 0) * 0.999;
    }
    alive(l) {
      if (l.off || l.cut) return false;
      if (l.kind === "sea" && (l.phase !== "up" || !this.fed(l))) return false;
      for (const n of [l.a, l.b]) if (n[0] === "c" && !this.stations.get(Number(n.slice(1)))?.up) return false;
      if (l.kind === "sat" && !this.pop(Number(l.b.slice(1)))?.gate) return false;
      return true;
    }
    pairError(a, b) {
      if (a === b) return "";
      const [x, y] = [a[0], b[0]].sort().join("");
      const twin = this.s.lines.find((l) => l.kind === "land" && ((l.a === a && l.b === b) || (l.a === b && l.b === a)));
      if (twin) return "すでに線があります。押すと強化できます。";
      for (const n of [a, b]) if (n[0] === "p" && !this.pop(Number(n.slice(1)))) return "先に拠点を建てよう。";
      if (x === "c" && y === "p") {
        const c = this.stations.get(Number((a[0] === "c" ? a : b).slice(1)));
        if (this.towns[Number((a[0] === "p" ? a : b).slice(1))].mass !== this.earth.mass(this.earth.beach(c, 1.5) || c) && !this.earth.landRoute(this.place(a), this.place(b))) return "陸揚局から陸路でつながる拠点を選ぼう。";
      }
      for (const n of [a, b]) if (n[0] === "p") {
        const t = Number(n.slice(1));
        if (this.portsUsed(t) >= this.pop(t).ports) return this.towns[t].name + "の接続口に空きがありません。拠点で増設しましょう";
      }
      return "";
    }
    plan(a, b, options = {}) {
      const sea = (n) => n[0] === "c" || n[0] === "b";
      const error = a === b ? "同じ場所です" : sea(a) && sea(b) ? "" : this.pairError(a, b);
      const plan = sea(a) && sea(b) ? this.planSea(a, b, options.via, options.tier, options.pairs, options.avoid) : this.planLand(a, b, options.via, options.tier ?? (a[0] + b[0] === "pp" ? 0 : 1));
      if (error) plan.error = error;
      return plan;
    }
    buildLine(plan, free = false) {
      if (plan.error || (!free && !this.pay(plan.price))) return null;
      const line = { id: this.s.nextId++, kind: plan.kind, a: plan.a, b: plan.b, pts: plan.pts, km: plan.km, tier: plan.tier, cost: free ? 0 : plan.price, weight: null, off: false, cut: null, seen: true };
      if (plan.kind === "sea") {
        Object.assign(line, { pairs: plan.pairs, repeaters: plan.repeaters, phase: "wait", laid: 0, test: 0, seen: false });
        const end = [plan.a, plan.b].find((n) => n[0] === "c"),
          c = end && this.stations.get(Number(end.slice(1)));
        if (c && plan.parts.feed) c.feed += plan.parts.feed / 6000;
        this.say("海底", this.nameOf(plan.a) + " — " + this.nameOf(plan.b) + "　全長 " + Math.round(plan.km) + " km の回線工事を発注", plan.a);
      } else this.say("回線", this.nameOf(plan.a) + " — " + this.nameOf(plan.b) + "　" + Math.round(plan.km) + " km 開通", plan.a);
      this.s.lines.push(line);
      this.reindex();
      return line;
    }
    tierPrice(l) {
      if (l.tier >= this.topTier(l)) return 0;
      if (l.kind === "sat") return ORBIT[l.orbit].setup;
      const table = l.kind === "sea" ? SEA_PRICE : LAND_PRICE;
      const work = l.kind === "sea" ? l.km * 0.55 : l.km * 1.1 + 40;
      return round((table[l.tier + 1] - table[l.tier]) * work);
    }
    upgradeLine(id) {
      const l = this.lines.get(id),
        cost = l && this.tierPrice(l);
      if (!cost || !this.pay(cost)) return false;
      l.tier++;
      l.cost += cost;
      this.touch();
      return true;
    }
    removeLine(id) {
      const l = this.lines.get(id);
      if (!l) return false;
      this.s.lines = this.s.lines.filter((v) => v !== l);
      for (const ship of this.s.ships) if (ship.job?.line === id) ship.job = null;
      this.s.money += Math.floor(l.cost * 0.4);
      delete this.s.load["l" + id];
      // A branching unit with fewer than two arms is only scrap.
      for (const u of [...this.s.units]) {
        const arms = this.s.lines.filter((v) => v.a === "b" + u.id || v.b === "b" + u.id);
        if (!arms.length) this.s.units = this.s.units.filter((v) => v !== u);
      }
      this.reindex();
      return true;
    }
    autoWeight(l) {
      // The usual rule: a reference bandwidth divided by the bandwidth. Links
      // through the sky stand by until nothing else is left.
      return l.kind === "sat" ? 20000 : Math.max(1, Math.round(25600 / this.lineCapacity(l)));
    }
    weight(l) {
      return l.weight ?? this.autoWeight(l);
    }
    setWeight(id, value) {
      const l = this.lines.get(id);
      l.weight = value === null ? null : Math.max(1, Math.min(65535, Math.round(value)));
      this.touch();
    }

    // ---- where cables come ashore
    planStation(p) {
      const beach = this.earth.beach(p, 0.9);
      if (!beach) return { ...p, error: this.earth.at(p) > 0 ? "海岸に建ててください。ここは内陸です。" : "海の上には建てられません。海岸を選ぼう。" };
      const near = this.towns.map((t) => ({ t, d: E.km(t, beach) })).sort((a, b) => a.d - b.d)[0];
      const twin = this.s.stations.filter((c) => E.km(c, beach) < 60).length;
      const slope = this.earth.slope(beach), quake = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => this.earth.quake({ lon: beach.lon + Math.cos(k * 0.785) * 1.5, lat: beach.lat + Math.sin(k * 0.785) * 1.5 }));
      const lane = this.earth.lane(beach);
      const same = this.s.stations.filter((c) => E.km(c, beach) < 330).map((c) => c.id);
      return { ...beach, town: near.t.id, km: near.d, slope, quake, lane, same, price: round(9000 + slope * 60000 + (lane ? 1500 : 0)), error: twin ? "既存の局に近すぎます。離れた海岸を選ぶと、同じ災害で両方が止まるリスクを減らせます。" : near.d > 700 ? "近くに町がありません" : "" };
    }
    buildStation(plan, free = false) {
      if (plan.error || (!free && !this.pay(plan.price))) return null;
      const c = { id: this.s.nextId++, lon: plan.lon, lat: plan.lat, town: plan.town, up: true, power: true, feed: 0, back: 0, cost: free ? 0 : plan.price };
      this.s.stations.push(c);
      this.reindex();
      this.say("陸揚局", this.towns[c.town].name + "の海岸に陸揚局を開設", "c" + c.id);
      if (!this.s.ships.length) this.s.ships.push({ id: 1, lon: c.lon, lat: c.lat, job: null });
      return c;
    }
    removeStation(id) {
      if (this.s.lines.some((l) => l.a === "c" + id || l.b === "c" + id)) return false;
      const c = this.stations.get(id);
      this.s.stations = this.s.stations.filter((v) => v !== c);
      this.s.money += Math.floor(c.cost * 0.4);
      this.reindex();
      return true;
    }
    // Cut a finished cable open and put a branching unit in.
    branch(lineId, p) {
      const l = this.lines.get(lineId);
      if (!l || l.kind !== "sea" || l.phase !== "up" || l.cut) return null;
      const line = this.earth.sample(l.pts, 0.4);
      let at = 1, near = Infinity;
      for (let i = 1; i < line.length - 1; i++) {
        const d = E.km(line[i], p);
        if (d < near) (near = d), (at = i);
      }
      const u = { id: this.s.nextId++, lon: line[at].lon, lat: line[at].lat };
      const thin = (part) => part.filter((_, i) => !i || i === part.length - 1 || i % 6 === 0).map(({ lon, lat }) => ({ lon, lat }));
      const make = (part, a, b, k) => {
        const pts = thin(part), km = E.length(part);
        return { ...l, id: this.s.nextId++, a, b, pts, km, repeaters: l.repeaters ? Math.max(1, Math.floor(km / 80)) : 0, cost: Math.round(l.cost * k) };
      };
      const k = E.length(line.slice(0, at + 1)) / Math.max(1, l.km);
      this.s.units.push(u);
      this.s.lines = this.s.lines.filter((v) => v !== l);
      this.s.lines.push(make(line.slice(0, at + 1), l.a, "b" + u.id, k), make(line.slice(at), "b" + u.id, l.b, 1 - k));
      this.reindex();
      return u;
    }

    // ---- satellites
    planSat(t, orbit) {
      const spec = ORBIT[orbit], place = this.towns[t];
      const gates = Object.keys(this.s.pops).map(Number).filter((id) => this.pop(id).gate && id !== t);
      gates.sort((a, b) => E.km(this.towns[a], place) - E.km(this.towns[b], place));
      const lift = this.elevation(t);
      const error = !this.pop(t) ? "先に拠点を建てよう。" : this.s.lines.some((l) => l.kind === "sat" && l.a === "p" + t && l.orbit === orbit) ? "もう契約しています"
        : orbit === "geo" && lift.sky < lift.hill ? "山にかくれて静止衛星が見えません（仰角 " + Math.round(lift.sky) + "°）"
          : !gates.length ? "地上局が必要です。拠点の画面で建てよう。" : this.portsUsed(t) >= this.pop(t).ports ? "接続口に空きがありません" : "";
      return { kind: "sat", orbit, a: "p" + t, b: gates.length ? "p" + gates[0] : null, gate: gates[0] ?? null, price: spec.setup, fee: spec.fee, ms: spec.delay, tier: 0, error, ...lift };
    }
    elevation(t) {
      const p = this.towns[t], lat = Math.abs(p.lat) * (Math.PI / 180);
      const sky = Math.atan2(Math.cos(lat) - 0.151, Math.sin(lat)) * (180 / Math.PI);
      let hill = 5;
      if (p.valley) hill = 58;
      return { sky, hill };
    }
    buildSat(plan) {
      if (plan.error || !this.pay(plan.price)) return null;
      const p = this.place(plan.a), q = this.place(plan.b);
      const l = { id: this.s.nextId++, kind: "sat", orbit: plan.orbit, a: plan.a, b: plan.b, pts: [{ lon: p.lon, lat: p.lat }, { lon: q.lon, lat: q.lat }], km: E.km(p, q), tier: 0, cost: plan.price, weight: null, off: false, cut: null, seen: true };
      this.s.lines.push(l);
      this.reindex();
      this.say("衛星", this.nameOf(plan.a) + " — " + ORBIT[plan.orbit].name + "衛星 — " + this.nameOf(plan.b), plan.a);
      return l;
    }
    lineDelay(l) {
      return (l.kind === "sat" ? ORBIT[l.orbit].delay : l.km / LIGHT) + 0.2;
    }

    // ---- agreements with other networks
    offers(t) {
      const p = this.pop(t);
      if (!p) return [];
      const c = this.towns[t].country, out = [];
      const hub = this.earth.exchanges.indexOf(t);
      const signed = (kind, as) => this.s.deals.some((d) => d.at === t && d.kind === kind && d.as === as);
      if (hub >= 0) {
        const at = this.earth.towns[t].country;
        out.push({ kind: "transit", as: "k", at: t, reach: CONE, signed: signed("transit", "k") });
        for (const as of MEET[at] || []) out.push({ kind: "ix", as, at: t, reach: [as], signed: signed("ix", as) });
      }
      if (c && !this.towns[t].village) out.push({ kind: "direct", as: "n" + c, at: t, reach: ["n" + c], signed: signed("direct", "n" + c) });
      return out;
    }
    asName(id) {
      return id === "own" ? "Stanter net" : id === "k" ? "大陸間キャリア" : this.earth.countries[Number(id.slice(1))].name + "の ISP";
    }
    dealPrice(kind, tier = 0) {
      return round(DEALS[kind].setup * 3.6 ** tier);
    }
    sign(kind, as, at) {
      const p = this.pop(at);
      const offer = this.offers(at).find((o) => o.kind === kind && o.as === as && !o.signed);
      if (!p?.edge || !offer || this.portsUsed(at) >= p.ports || !this.pay(this.dealPrice(kind))) return null;
      const easy = !!this.s.tech.bgp;
      const d = { id: this.s.nextId++, kind, as, at, tier: 0, off: false, session: easy, out: easy ? 1 : 0, in: easy, pref: 0, paid: this.dealPrice(kind) };
      this.s.deals.push(d);
      this.touch();
      this.say("契約", this.asName(as) + " と " + DEALS[kind].name + "　" + this.towns[at].name, "p" + at);
      return d;
    }
    deal(id) {
      return this.s.deals.find((d) => d.id === id);
    }
    setDeal(id, change) {
      const d = this.deal(id);
      if (!d) return;
      Object.assign(d, change);
      if (!d.session) {
        d.out = 0;
        d.in = false;
      }
      const words = "session" in change ? (d.session ? "BGP 接続が成立" : "BGP 接続を切断") : "out" in change ? (d.out ? "こちらの宛先を広告" : "こちらの広告を撤回") : "in" in change ? (d.in ? "相手の宛先を受信" : "相手の広告が撤回") : "off" in change ? (d.off ? "回線が停止" : "回線が復旧") : "";
      if (words) this.say("BGP", asn("own") + " ⇄ " + asn(d.as) + "　" + words, "p" + d.at);
      this.touch();
    }
    dealUp(d) {
      return !d.off && !!this.pop(d.at)?.edge;
    }
    dealFee(d) {
      return Math.round(DEALS[d.kind].fee[d.tier] * Math.max(0.1, this.s.load["d" + d.id] || 0));
    }
    upgradeDeal(id) {
      const d = this.deal(id);
      if (!d || d.tier >= PORT.length - 1 || !this.pay(this.dealPrice(d.kind, d.tier + 1))) return false;
      d.tier++;
      this.touch();
      return true;
    }
    endDeal(id) {
      const d = this.deal(id);
      if (!d) return false;
      this.s.deals = this.s.deals.filter((v) => v !== d);
      delete this.s.load["d" + id];
      this.say("契約", this.asName(d.as) + " との " + DEALS[d.kind].name + "を解約", "p" + d.at);
      this.touch();
      return true;
    }
    edges() {
      const list = [];
      for (const [i, as] of CONE.entries()) list.push({ id: 1e6 + i, a: "k", b: as, rel: "customer", home: this.earth.countries[Number(as.slice(1))].port });
      for (const [i, [a, b, at]] of FRIENDS.entries()) list.push({ id: 1e6 + 10 + i, a, b, rel: "peer", home: this.earth.countries[at].capital });
      for (const d of this.s.deals) if (this.dealUp(d) && d.session) list.push({ id: d.id, a: d.kind === "transit" ? "k" : "own", b: d.kind === "transit" ? "own" : d.as, rel: d.kind === "transit" ? "customer" : "peer", deal: d, home: d.at, pref: d.pref });
      return list;
    }

    // ---- roads for every order: out to a data centre and home again
    graph() {
      const adj = new Map();
      const join = (a, b, l) => adj.set(a, [...(adj.get(a) || []), { to: b, line: l.id, cost: this.weight(l), ms: this.lineDelay(l), km: l.km }]);
      for (const l of this.s.lines) if (l.seen && !l.off && (l.kind !== "sea" || l.phase === "up")) (join(l.a, l.b, l), join(l.b, l.a, l));
      return adj;
    }
    tree(t) {
      if (this.dirty) this.compute();
      if (!this.trees.has(t)) this.trees.set(t, shortest("p" + t, this.adjacency));
      return this.trees.get(t);
    }
    // From the root of the tree outwards to one place.
    walk(tree, node) {
      if (!tree.has(node)) return null;
      const lines = [], nodes = [node];
      const end = tree.get(node);
      for (let n = node; tree.get(n).prev; n = tree.get(n).prev) {
        const v = tree.get(n);
        lines.unshift([v.via, this.lines.get(v.via).a === v.prev ? "+" : "-"]);
        nodes.unshift(v.prev);
      }
      return { lines, nodes, km: end.km, ms: end.ms };
    }
    compute() {
      this.dirty = false;
      this.adjacency = this.graph();
      this.trees = new Map();
      this.routes = new Map();
      this.edgeList = this.edges();
      const homes = Object.keys(this.s.dcs).map(Number).filter((d) => this.pop(d));
      this.inbound = new Map(homes.map((d) => [d, bgp("own", this.edgeList, (e, from) => (from !== "own" ? 1 : e.deal.out === 1 ? 15 : e.deal.out === 2 && this.towns[e.deal.at].country === this.towns[d].country ? 24 : 0))]));
      this.outbound = new Map();
      for (let c = 1; c < 8; c++) this.outbound.set("n" + c, bgp("n" + c, this.edgeList, (e, from) => (e.deal && from !== "own" && e.a + e.b !== "" && (e.a === "own" || e.b === "own") ? (e.deal.in ? 16 : 0) : 16)));
      for (const t of this.towns) for (const d of homes) this.routes.set(t.id + ":" + d, this.route(t.id, d));
    }
    // Same class of route: the traffic leaves through the nearest door.
    nearestDoor(list, from) {
      if (!list?.length) return null;
      const top = list[0];
      const same = list.filter((r) => r.len === top.len && r.pref === top.pref && r.type === top.type && r.path.length === top.path.length);
      return same.sort((a, b) => E.km(this.towns[from], this.towns[a.edge.home]) - E.km(this.towns[from], this.towns[b.edge.home]) || a.edge.id - b.edge.id)[0];
    }
    route(t, d) {
      const own = this.ownerOf(t),
        tree = this.tree(d);
      // The access network is already wired on the regional map. Its
      // gateway is the original town. It cannot transit traffic on behalf
      // of an unconnected national PoP or provide seats it does not own.
      const district = this.district(t);
      if (Number(t) !== 0 && district?.on && !tree.has("p" + t)) {
        const entry = this.route(0, d);
        if (!entry.ok) return entry;
        const km = E.km(this.towns[t], this.towns[0]);
        const extend = (path) => ({ ...path, km: path.km + km, ms: path.ms + km / LIGHT + 0.6 });
        return { ok: true, regional: true, fwd: extend(entry.fwd), back: extend(entry.back) };
      }
      if (!own) return { ok: false, why: "pop" };
      if (own === "own") {
        const back = this.walk(tree, "p" + t);
        if (!back) return { ok: false, why: "line" };
        const fwd = { lines: [...back.lines].reverse().map(([id, s]) => [id, s === "+" ? "-" : "+"]), nodes: [...back.nodes].reverse(), km: back.km, ms: back.ms };
        return { ok: true, fwd: { ...fwd, as: ["own"], deals: [] }, back: { ...back, as: ["own"], deals: [] } };
      }
      const country = Number(own.slice(1));
      const there = this.inbound.get(d),
        leave = this.nearestDoor(there.heard.get(own), t);
      let fwd = null, gone = null;
      if (leave) {
        let door = leave.edge, km = this.inland(country, t, door.home);
        if (!door.deal) {
          const next = this.nearestDoor(there.heard.get("k")?.filter((r) => r.edge.deal), door.home);
          km += next ? E.km(this.towns[door.home], this.towns[next.edge.home]) : 0;
          door = next?.edge;
        }
        const inside = door && this.walk(tree, "p" + door.home);
        if (inside) fwd = { lines: [...inside.lines].reverse().map(([id, s]) => [id, s === "+" ? "-" : "+"]), nodes: ["f" + t, ...[...inside.nodes].reverse()], km: km + inside.km, ms: km / LIGHT + inside.ms + 0.4, as: leave.path, deals: [door.deal.id] };
        else gone = "line";
      } else gone = "out";
      const list = (this.outbound.get(own).heard.get("own") || []).filter((r) => tree.has("p" + r.edge.home));
      let back = null, lost = null;
      if (list.length) {
        const top = list[0];
        const r = list.filter((v) => v.len === top.len && v.pref === top.pref && v.type === top.type && v.path.length === top.path.length).sort((a, b) => tree.get("p" + a.edge.home).cost - tree.get("p" + b.edge.home).cost || a.edge.id - b.edge.id)[0];
        const inside = this.walk(tree, "p" + r.edge.home);
        const hop = r.path.includes("k") ? this.earth.countries[country].port : r.edge.home;
        const km = this.inland(country, hop, t) + E.km(this.towns[r.edge.home], this.towns[hop]);
        back = { lines: inside.lines, nodes: [...inside.nodes, "f" + t], km: km + inside.km, ms: km / LIGHT + inside.ms + 0.4, as: r.path, deals: [r.edge.deal.id] };
      } else lost = "in";
      return { ok: !!fwd && !!back, fwd, back, why: gone || lost };
    }
    // Lines that carry one order's drawing from where it lies to the child.
    use(route, t, size, extra = null) {
      const map = new Map();
      const add = (id, k = size) => map.set(id, (map.get(id) || 0) + k);
      for (const path of extra ? [extra, route.back] : [route.back]) {
        for (const [id, side] of path.lines) {
          add("l" + id + side);
          const l = this.lines.get(id);
          if (l.kind === "sat") add(l.orbit);
        }
        for (const id of path.deals || []) add("d" + id);
      }
      if (route.regional) add("r" + t);
      else if (this.pop(t)) add("a" + t);
      return [...map];
    }
    flowing(path) {
      return path.lines.every(([id]) => this.alive(this.lines.get(id))) && (path.deals || []).every((id) => this.dealUp(this.deal(id)));
    }

    // ---- who is really connected
    // Regional households can share an existing world route. Count each
    // household once, even when it is also reachable through an IX.
    reachable(t) {
      if (this.dirty) this.compute();
      for (const d of Object.keys(this.s.dcs)) {
        const r = this.routes.get(t + ":" + d);
        if (r?.ok && this.flowing(r.fwd) && this.flowing(r.back)) return true;
      }
      return false;
    }
    connected(t) {
      const n = this.towns[t].households, seats = this.seats(t);
      if (!this.reachable(t)) return 0;
      const district = this.district(t);
      if (!district) return seats ? Math.min(n, seats.pon, seats.bng) : n;
      if (!seats || !this.tree(0).has("p" + t)) return district.on;
      return Math.max(district.on, Math.min(n, seats.pon, seats.bng) - district.gap);
    }
    serves(t) {
      if (this.dirty) this.compute();
      return GOODS.every((g) => this.centres(t, g.id).length > 0);
    }
    coverage() {
      let on = 0, open = 0;
      for (const t of this.towns) {
        const n = this.connected(t.id);
        on += n;
        if (n === t.households && this.serves(t.id)) open++;
      }
      return { on, all: E.HOUSEHOLDS, rate: on / E.HOUSEHOLDS, open, towns: this.towns.length, full: on === E.HOUSEHOLDS && open === this.towns.length };
    }

    // ---- data centres
    centres(t, job) {
      const out = [];
      for (const [id, dc] of Object.entries(this.s.dcs)) {
        if (job === "special" && id !== "0") continue;
        if (!dc.racks.some((r) => r.job === job && r.seen)) continue;
        const r = this.routes.get(t + ":" + id);
        if (r?.ok) out.push(Number(id));
      }
      return out;
    }
    power(d) {
      const dc = this.s.dcs[d];
      const need = (r) => 4 * 2 ** r.gen,
        grid = 16 * 2 ** dc.grid, cool = 16 * 2 ** dc.cool;
      let used = 0;
      const running = new Set();
      for (const r of dc.racks) if (used + need(r) <= Math.min(grid, cool)) (used += need(r)), running.add(r.id);
      const total = dc.racks.reduce((a, r) => a + need(r), 0);
      const dark = dc.out > 0 && dc.battery <= 0 && !(dc.start >= dc.gen && dc.tank > 0);
      return { grid, cool, used, total, running, dark, limit: total <= Math.min(grid, cool) ? "" : grid < cool ? "grid" : cool < grid ? "cool" : "both" };
    }
    // What the power and the cooling still need before this many kilowatts more.
    feedFor(d, more = 0) {
      const dc = this.s.dcs[d], total = this.power(d).total + more, parts = [];
      for (const [part, base] of [["grid", 1500], ["cool", 1200]])
        for (let n = dc[part]; 16 * 2 ** n < total; n++) parts.push({ part, price: round(base * 3.2 ** n) });
      return { parts, price: parts.reduce((a, p) => a + p.price, 0) };
    }
    rackRate(r) {
      return (8 * 8 ** r.gen) / MAKING;
    }
    openDC(t) {
      if (!this.pop(t) || this.s.dcs[t] || !this.pay(this.dcPrice(t))) return false;
      const dc = newDC([newRack(this.s.nextId++, "toy", 1), newRack(this.s.nextId++, "game", 1)]);
      this.s.dcs[t] = dc;
      this.touch();
      this.say("DC", this.towns[t].name + " にデータセンターを開設", "p" + t);
      return true;
    }
    dcPrice() {
      return 24000 * Object.keys(this.s.dcs).length;
    }
    rackPrice(gen) {
      return round(700 * 7 ** gen);
    }
    addRack(d, job) {
      const dc = this.s.dcs[d];
      if (!dc || dc.racks.length >= DC_SLOTS || (job === "special" && Number(d))) return false;
      const gen = Math.max(0, ...dc.racks.filter((r) => r.job === job).map((r) => r.gen));
      if (!this.pay(this.rackPrice(gen))) return false;
      dc.racks.push(newRack(this.s.nextId++, job, gen));
      this.touch();
      return true;
    }
    upgradeRack(d, id) {
      const r = this.s.dcs[d]?.racks.find((v) => v.id === id);
      if (!r || r.gen >= 5 || !this.pay(this.rackPrice(r.gen + 1))) return false;
      r.gen++;
      this.touch();
      return true;
    }
    removeRack(d, id) {
      const dc = this.s.dcs[d], r = dc?.racks.find((v) => v.id === id);
      if (!r || dc.racks.filter((v) => v.job === r.job).length < 2) return false;
      dc.racks = dc.racks.filter((v) => v !== r);
      this.settle(d, r.job, r.q);
      this.touch();
      return true;
    }
    promote(d, id) {
      const list = this.s.dcs[d].racks, i = list.findIndex((r) => r.id === id);
      if (i > 0) list.splice(i - 1, 0, list.splice(i, 1)[0]);
    }
    partPrice(d, part) {
      const dc = this.s.dcs[d];
      return part === "grid" ? round(1500 * 3.2 ** dc.grid) : part === "cool" ? round(1200 * 3.2 ** dc.cool) : part === "ups" ? round((3000 * dc.ups) / 30) : 6000;
    }
    upgradeDC(d, part) {
      const dc = this.s.dcs[d];
      if (!dc || (part === "gen" && dc.gen <= 10) || !this.pay(this.partPrice(d, part))) return false;
      if (part === "ups") {
        dc.ups += 30;
        dc.battery += 30;
      } else if (part === "gen") dc.gen -= 10;
      else dc[part]++;
      this.touch();
      return true;
    }
    // Hand orders that lost their server to the ones that are left.
    settle(d, job, n) {
      const racks = this.s.dcs[d].racks.filter((r) => r.job === job && r.seen);
      if (racks.length && n) portion(n, racks.map(() => 1)).forEach((k, i) => (racks[i].q += k));
      else if (n) racks.length || this.recall(d, job);
    }
    // No server left in this place: the letters go back to be sent elsewhere.
    recall(d, job) {
      for (const [key, w] of Object.entries(this.s.work)) {
        const [t, j, at] = key.split(":");
        if (Number(at) !== Number(d) || j !== job) continue;
        const list = (this.s.hold[t + ":" + j] ||= []);
        for (const b of w.make) list.push(b);
        list.sort((a, b) => a[0] - b[0]);
        w.make = [];
      }
      for (const r of this.s.dcs[d].racks) if (r.job === job) r.q = 0;
    }

    // ---- drawings kept near the children
    openCache(t) {
      if (!this.pop(t) || this.s.caches[t] || !this.pay(this.cachePrice())) return false;
      this.s.caches[t] = { ttl: 48, items: {}, hit: 0, miss: 0 };
      this.touch();
      this.say("CDN", this.towns[t].name + " にキャッシュサーバーを設置", "p" + t);
      return true;
    }
    cachePrice() {
      return 18000 * (1 + Object.keys(this.s.caches).length);
    }
    fresh(t, job) {
      const item = this.s.caches[t]?.items[job];
      return !!item && item.left <= 0 && item.ver === this.s.versions[job] && item.until > this.s.clock;
    }
    // Send the whole catalogue ahead of time, over the same lines as the rest.
    warm(t, job) {
      const c = this.s.caches[t];
      if (!c || job === "special") return false;
      const item = c.items[job];
      if (item?.left > 0) return false;
      if (item && item.ver === this.s.versions[job]) {
        item.until = this.s.clock + c.ttl;
        return true;
      }
      c.items[job] = { ver: this.s.versions[job], left: job === "toy" ? 1200 : 2400, until: 0 };
      return true;
    }
    source(d, job) {
      if (d === 0 || job === "special") return { from: d, path: null };
      if (this.fresh(d, job)) return { from: d, path: null };
      const tree = this.tree(d);
      let best = null;
      for (const c of [0, ...Object.keys(this.s.caches).map(Number)]) {
        if (c === d || (c && !this.fresh(c, job))) continue;
        const v = tree.get("p" + c);
        if (v && (!best || v.ms < best.ms)) best = { from: c, ms: v.ms };
      }
      if (!best) return null;
      const way = this.walk(tree, "p" + best.from);
      return { from: best.from, path: { lines: [...way.lines].reverse().map(([id, s]) => [id, s === "+" ? "-" : "+"]), nodes: [...way.nodes].reverse(), ms: way.ms, km: way.km, deals: [] } };
    }

    // ---- ships and faults
    // What has to be true before something can be learned, and what happened
    // lately that it would have helped with.
    gates() {
      const s = this.s, mine = Object.keys(s.pops).map(Number);
      const both = s.deals.filter((d) => d.session && d.out && d.in).length,
        cables = s.lines.filter((l) => l.kind === "sea"),
        laid = cables.filter((l) => l.phase === "up").length,
        wait = cables.filter((l) => l.phase === "wait" || l.cut?.call).length;
      const crowded = mine.filter((t) => {
        const p = this.seats(t);
        return Math.min(p.pon, p.bng) < this.towns[t].households;
      });
      const hot = mine.map((t) => [t, s.load["a" + t] || 0]).sort((a, b) => b[1] - a[1])[0] || [0, 0];
      const rest = this.towns.filter((t) => t.country === 0 && !t.village && !s.pops[t.id]).length;
      const need = {
        bulk: [["PoP を 4 か所", mine.length, 4]],
        auto: [["PoP を 8 か所", mine.length, 8]],
        bgp: [["手で BGP を 1 本開通", both, 1]],
        xgs: [["PON の混雑 60%", Math.round(hot[1] * 100), 60]],
        ship: [["海底ケーブルを 1 本開通", laid, 1]],
      };
      const why = {
        bulk: rest ? `国内に未接続の町が ${rest}。接続口を1か所ずつ増やしています` : "",
        auto: crowded.length ? `${this.towns[crowded[0]].name}など ${crowded.length} つの町で、接続口や加入者枠が不足しています` : "",
        bgp: both ? "接続先が増えるたびに、接続・経路広告・受信を手動で設定しています" : "",
        xgs: hot[1] > 0.3 ? `${this.towns[hot[0]].name}の PON 使用率は ${Math.round(hot[1] * 100)}% です` : "",
        ship: wait ? `船が足りず、${wait} 件の工事が順番待ちです` : "",
      };
      return Object.keys(TECH).map((id) => {
        const list = need[id].map(([text, now, goal]) => ({ text, now: Math.min(now, goal), goal, ok: now >= goal }));
        if (id === "xgs" && s.seen.hot) list[0].ok = true;
        return { id, ...TECH[id], done: !!s.tech[id], need: list, open: list.every((n) => n.ok), why: why[id] };
      });
    }
    buyTech(id) {
      if (this.s.tech[id] || !TECH[id]) return false;
      if (!this.free && !this.gates().find((g) => g.id === id).open) return false;
      if (!this.pay(TECH[id].price)) return false;
      this.s.tech[id] = true;
      if (id === "ship") {
        const c = this.s.stations[0] || E.HOME;
        this.s.ships.push({ id: 2, lon: c.lon, lat: c.lat, job: null });
      }
      if (id === "bgp") for (const d of this.s.deals) Object.assign(d, { session: true, out: d.out || 1, in: true });
      this.touch();
      return true;
    }
    pointOn(line, km) {
      const pts = this.earth.sample(line.pts, 0.5);
      let run = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = E.km(pts[i - 1], pts[i]);
        if (run + d >= km) {
          const k = d ? (km - run) / d : 0;
          return { lon: E.wrap(pts[i - 1].lon + E.wrap(pts[i].lon - pts[i - 1].lon) * k), lat: pts[i - 1].lat + (pts[i].lat - pts[i - 1].lat) * k };
        }
        run += d;
      }
      return { lon: pts.at(-1).lon, lat: pts.at(-1).lat };
    }
    breakLine(id, km, why) {
      const l = this.lines.get(id);
      if (!l || l.cut || l.kind !== "sea" || l.phase !== "up") return false;
      const p = this.pointOn(l, km ?? l.km * (0.25 + this.roll() * 0.5));
      l.cut = { ...p, why, found: false };
      this.say("障害", this.nameOf(l.a) + " — " + this.nameOf(l.b) + "　" + why + "で断線", l.a);
      return true;
    }
    fault(kind, target = null) {
      const sea = this.s.lines.filter((l) => l.kind === "sea" && l.phase === "up" && !l.cut);
      if (kind === "anchor") {
        const list = sea.map((l) => ({ l, k: (l.risk ??= this.exposure(l.pts)).lane + l.risk.fish + 60 })), sum = list.reduce((a, v) => a + v.k, 0);
        let r = this.roll() * sum;
        const l = target ? this.lines.get(target) : list.find((v) => (r -= v.k) <= 0)?.l;
        return !!l && this.breakLine(l.id, null, "船の錨");
      }
      if (kind === "quake") {
        const list = sea.filter((l) => (l.risk ??= this.exposure(l.pts)).quake > 0);
        const l = target ? this.lines.get(target) : (list.length ? list : sea)[Math.floor(this.roll() * (list.length || sea.length))];
        if (!l) return false;
        const pts = this.earth.sample(l.pts, 0.5), shaky = pts.filter((p) => this.earth.quake(p));
        const p = shaky.length ? shaky[Math.floor(this.roll() * shaky.length)] : pts[Math.floor(pts.length / 2)];
        this.say("災害", "海底地震　半径 300 km", l.a);
        let hit = 0;
        for (const v of sea) {
          let run = 0;
          const w = this.earth.sample(v.pts, 0.5);
          for (let i = 1; i < w.length; i++) {
            run += E.km(w[i - 1], w[i]);
            if (E.km(w[i], p) < 300) {
              hit += this.breakLine(v.id, run, "地震") ? 1 : 0;
              break;
            }
          }
        }
        return hit > 0;
      }
      if (kind === "station") {
        const list = this.s.stations.filter((c) => c.up && this.s.lines.some((l) => l.kind === "sea" && (l.a === "c" + c.id || l.b === "c" + c.id)));
        const c = target ? this.stations.get(target) : list[Math.floor(this.roll() * list.length)];
        if (!c) return false;
        c.up = false;
        c.back = this.s.clock + 10;
        this.say("障害", this.nameOf("c" + c.id) + "が止まりました。陸の作業班が直しています。", "c" + c.id);
        return true;
      }
      if (kind === "blackout") {
        const list = Object.keys(this.s.dcs).map(Number), d = target ?? list[Math.floor(this.roll() * list.length)], dc = this.s.dcs[d];
        if (!dc || dc.out) return false;
        dc.out = this.s.t + 60;
        dc.start = 0;
        dc.battery = dc.ups;
        this.say("停電", this.towns[d].name + "の DC が UPS に切り替わりました（" + dc.ups + " 秒）", "p" + d);
        return true;
      }
      if (kind === "server") {
        const d = target ?? 0, r = this.s.dcs[d]?.racks.find((v) => v.up);
        if (!r) return false;
        r.up = false;
        r.wake = this.s.t + 30;
        this.say("障害", this.towns[d].name + "の " + good[r.job].name + "ラックが停止", "p" + d);
        return true;
      }
      return false;
    }
    repair(lineId, shipId = null) {
      const l = this.lines.get(lineId);
      if (!l?.cut || this.s.ships.some((v) => v.job?.line === lineId)) return false;
      const ship = shipId ? this.s.ships.find((v) => v.id === shipId && !v.job) : this.s.ships.filter((v) => !v.job).sort((a, b) => E.km(a, l.cut) - E.km(b, l.cut))[0];
      const price = this.repairPrice(l);
      if (l.cut.call || !this.pay(price)) return false;
      l.cut.call = true;
      // Every ship is out: the first one that comes back takes it.
      if (!ship) return true;
      ship.job = { kind: "repair", line: lineId, phase: "move", left: 0 };
      this.say("修理", "船 " + ship.id + " が " + this.nameOf(l.a) + " — " + this.nameOf(l.b) + " へ出港", l.a);
      return true;
    }
    repairPrice(l) {
      return round(2000 + l.km * 0.8);
    }
    // How long until a break is mended, in hours on the clock.
    repairHours(l, ship) {
      const depth = Math.min(0, this.earth.at(l.cut));
      return { move: E.km(ship, l.cut) / 900, find: 1, splice: 2 - depth / 2500, test: 1 };
    }
    sail(ship, to, hours, speed) {
      const d = E.km(ship, to), step = hours * speed;
      if (d <= step) {
        ship.lon = to.lon;
        ship.lat = to.lat;
        return true;
      }
      const way = E.arc(ship, to, Math.max(0.05, step / E.KM));
      ship.lon = way[1].lon;
      ship.lat = way[1].lat;
      return false;
    }
    shipping(hours) {
      for (const ship of this.s.ships) {
        if (!ship.job) {
          const open = (v) => !this.s.ships.some((o) => o.job?.line === v.id);
          const broken = this.s.lines.find((v) => v.cut?.call && open(v)),
            l = broken || this.s.lines.find((v) => v.kind === "sea" && v.phase === "wait" && open(v));
          if (!l) continue;
          ship.job = { kind: broken ? "repair" : "lay", line: l.id, phase: "move", left: 0 };
        }
        const job = ship.job, l = this.lines.get(job.line);
        if (!l) {
          ship.job = null;
          continue;
        }
        if (job.kind === "lay") {
          if (job.phase === "move") {
            if (this.sail(ship, l.pts[0], hours, 700)) {
              job.phase = "lay";
              l.phase = "lay";
            }
          } else if (job.phase === "lay") {
            l.laid = Math.min(l.km, l.laid + hours * LAY_KMH);
            Object.assign(ship, this.pointOn(l, l.laid));
            if (l.laid >= l.km) {
              job.phase = l.phase = "test";
              job.left = TEST_HOURS;
            }
          } else if ((job.left -= hours) <= 0) {
            l.phase = "up";
            ship.job = null;
            this.say("開通", this.nameOf(l.a) + " — " + this.nameOf(l.b) + "　光信号を確認（片道 " + (l.km / LIGHT).toFixed(0) + " ms）", l.a);
            this.touch();
          }
        } else {
          const plan = this.repairHours(l, ship);
          if (job.phase === "move") {
            if (this.sail(ship, l.cut, hours, 900)) (job.phase = "find"), (job.left = plan.find);
          } else if ((job.left -= hours) <= 0) {
            if (job.phase === "find") (l.cut.found = true), (job.phase = "splice"), (job.left = plan.splice);
            else if (job.phase === "splice") (job.phase = "test"), (job.left = plan.test);
            else {
              l.cut = null;
              ship.job = null;
              this.say("修理", this.nameOf(l.a) + " — " + this.nameOf(l.b) + "　試験に合格し、通信を再開しました", l.a);
            }
          }
        }
      }
      for (const c of this.s.stations)
        if (!c.up && this.s.clock >= c.back) {
          c.up = true;
          this.say("復旧", this.nameOf("c" + c.id) + "が再開しました。", "c" + c.id);
        }
    }
    // Routers notice a dead line after a moment, then work out a new way.
    converge() {
      for (const l of this.s.lines) {
        const up = this.alive(l);
        if (up === l.seen) {
          l.wait = 0;
          continue;
        }
        l.wait = (l.wait || 0) + DT;
        if (l.wait < (up ? 1 : 2)) continue;
        l.wait = 0;
        l.seen = up;
        this.say("OSPF", this.nameOf(l.a) + " — " + this.nameOf(l.b) + (up ? "　復旧しました。経路を計算し直します。" : "　応答がありません。利用可能な回線で経路を計算し直します"), l.a);
        this.touch();
      }
    }
    electricity(d) {
      const dc = this.s.dcs[d];
      if (dc.out) {
        dc.battery = Math.max(0, dc.battery - (dc.start >= dc.gen && dc.tank > 0 ? 0 : DT));
        dc.start += DT;
        if (dc.start >= dc.gen) {
          if (dc.start - dc.gen < DT) this.say("停電", this.towns[d].name + "の DC。発電機が起動", "p" + d);
          dc.tank = Math.max(0, dc.tank - DT);
        }
        if (this.s.t >= dc.out) {
          dc.out = 0;
          dc.start = 0;
          this.say("復電", this.towns[d].name + "の DC", "p" + d);
        }
      } else dc.battery = Math.min(dc.ups, dc.battery + DT / 2);
      const power = this.power(d);
      for (const r of dc.racks) {
        if (!r.up && r.wake && this.s.t >= r.wake) (r.up = true), (r.wake = 0);
        const on = r.up && !power.dark && power.running.has(r.id);
        // Checked every few seconds. It must answer twice to come back.
        if (on === r.seen) {
          r.miss = 0;
          continue;
        }
        r.miss = (r.miss || 0) + DT;
        if (r.miss < (on ? 5 : 3)) continue;
        r.miss = 0;
        r.seen = on;
        if (!on) {
          const n = r.q;
          r.q = 0;
          r.acc = 0;
          this.settle(d, r.job, n);
          this.say("LB", this.towns[d].name + "の" + good[r.job].name + "ラックを振り分けから外しました。", "p" + d);
        }
        this.touch();
      }
      return power;
    }

    // ---- one quarter of a second
    tick() {
      const s = this.s;
      s.t += DT;
      const hours = DT * this.pace;
      s.clock += hours;
      this.shipping(hours);
      this.converge();
      this.accidents();
      const powers = {};
      for (const d of Object.keys(s.dcs)) powers[d] = this.electricity(d);
      if (this.dirty) this.compute();
      this.catalogue();
      this.order();
      this.dispatch();
      this.produce(powers);
      this.transport();
      this.arrive();
      this.expire();
      if (Number.isInteger(s.t)) this.second();
      return this;
    }
    accidents() {
      const s = this.s, e = s.event;
      if (e && !e.done) {
        for (const v of e.trouble) if (!v.done && s.t - e.start >= v.at) (v.done = true), this.fault(v.kind, v.target ?? null);
        return;
      }
      const cables = s.lines.filter((l) => l.kind === "sea" && l.phase === "up");
      if (cables.length < 2 || s.practice) return;
      s.nextFault ??= s.t + 90;
      if (s.t < s.nextFault) return;
      s.nextFault = s.t + 130 + this.roll() * 110;
      this.fault(["anchor", "anchor", "quake", "station", "blackout"][Math.floor(this.roll() * 5)]);
    }
    catalogue() {
      const s = this.s;
      if (s.clock >= s.edition && !(s.event && !s.event.done)) {
        s.edition = s.clock + 90 + this.roll() * 60;
        const job = this.roll() < 0.5 ? "toy" : "game";
        s.versions[job]++;
        if (Object.keys(s.caches).length) this.say("更新", good[job].name + "の設計図が v" + s.versions[job] + " に更新されました。古いコピーは使えません");
      }
      for (const [t, c] of Object.entries(s.caches))
        for (const [job, item] of Object.entries(c.items)) {
          if (item.left > 0) continue;
          // A copy that ran out is checked, and only fetched again if it changed.
          if (item.ver !== s.versions[job] || item.until <= s.clock) this.warm(Number(t), job);
        }
    }
    order() {
      const s = this.s, e = s.event && !s.event.done ? s.event : null;
      for (const t of this.towns) {
        const id = t.id;
        const act = s.act[id] || 0;
        const hour = hourOf(s.clock, t.zone);
        if (act) {
          const wave = (1 + 0.6 * Math.cos(((hour - 21) / 12) * Math.PI)) * (e ? 0.2 : 1);
          for (const g of GOODS) {
            const key = id + ":" + g.id, v = (s.acc[key] || 0) + act * RATE * g.share * wave * DT, k = Math.floor(v);
            s.acc[key] = v - k;
            put((s.hold[key] ||= []), s.t, k, 0);
          }
        }
        if (!e) continue;
        const since = s.clock - e.open[id];
        if (since < 0) continue;
        const part = written(18 + since);
        for (const g of GOODS) {
          const key = id + ":" + g.id, plan = e.plan[key], due = Math.floor(plan * part + 1e-9) - (e.sent[key] || 0);
          if (due > 0) {
            e.sent[key] = (e.sent[key] || 0) + due;
            put((s.hold[key] ||= []), s.t, due, 1);
          }
        }
      }
    }
    // The nearest place that can really make it, counting the queue there.
    choose(t, job) {
      const list = this.centres(t, job);
      let best = null;
      for (const d of list) {
        const r = this.routes.get(t + ":" + d);
        if (!this.flowing(r.fwd)) continue;
        const from = this.source(d, job);
        if (!from) continue;
        const w = this.s.work[t + ":" + job + ":" + d];
        const wait = (this.waits?.get(d + ":" + job) || 0) + (w ? count(w.send) / Math.max(1, w.speed || 1) : 0);
        const score = r.fwd.ms + r.back.ms + (from.path ? from.path.ms * 2 : 0) + wait * 400 + (this.s.route?.[t + job] === d ? 0 : 25);
        if (!best || score < best.score) best = { d, score };
      }
      if (best) (this.s.route ||= {})[t + job] = best.d;
      return best?.d ?? null;
    }
    dispatch() {
      const s = this.s;
      for (const [key, list] of Object.entries(s.hold)) {
        if (!list.length) continue;
        const [t, job] = key.split(":"), d = this.choose(Number(t), job);
        if (d === null) continue;
        const w = (s.work[key + ":" + d] ||= { make: [], send: [], fly: [], acc: 0, speed: 0 });
        const n = count(list);
        for (const b of list) put(w.make, b[0], b[1], b[2]);
        w.make.sort((a, b) => a[0] - b[0]);
        s.hold[key] = [];
        this.balance(d, job, n);
      }
    }
    balance(d, job, n) {
      const dc = this.s.dcs[d], racks = dc.racks.filter((r) => r.job === job && r.seen);
      if (dc.policy === "turn") portion(n, racks.map(() => 1)).forEach((k, i) => (racks[(i + dc.next) % racks.length].q += k)), (dc.next = (dc.next + n) % racks.length);
      else {
        // Fill up to the same waiting time everywhere.
        const total = racks.reduce((a, r) => a + r.q, 0) + n, speed = racks.reduce((a, r) => a + this.rackRate(r), 0);
        const room = racks.map((r) => Math.max(0, (total * this.rackRate(r)) / speed - r.q) + 1e-6);
        portion(n, room).forEach((k, i) => (racks[i].q += k));
      }
    }
    produce(powers) {
      const s = this.s;
      this.waits = new Map();
      for (const [d, dc] of Object.entries(s.dcs)) {
        for (const g of GOODS) {
          let made = 0, waiting = 0, speed = 0;
          for (const r of dc.racks) {
            if (r.job !== g.id) continue;
            if (r.seen) speed += this.rackRate(r);
            waiting += r.q;
            if (!r.up || powers[d].dark || !powers[d].running.has(r.id)) continue;
            if (!r.q) {
              r.acc = 0;
              continue;
            }
            r.acc += this.rackRate(r) * DT;
            const k = Math.min(r.q, Math.floor(r.acc + 1e-9));
            r.acc = r.q === k ? 0 : r.acc - k;
            r.q -= k;
            made += k;
          }
          this.waits.set(d + ":" + g.id, speed ? waiting / speed : 99);
          if (!made) continue;
          const list = Object.entries(s.work).filter(([key, w]) => w.make.length && key.endsWith(":" + g.id + ":" + d));
          portion(made, list.map(([, w]) => count(w.make))).forEach((k, i) => {
            const [key, w] = list[i];
            for (const b of take(w.make, k)) put(w.send, b[0], b[1], b[2]);
            const c = s.caches[d];
            if (c && g.id !== "special") this.fresh(d, g.id) ? (c.hit += k) : (c.miss += k);
            void key;
          });
        }
      }
    }
    transport() {
      const s = this.s, flows = [], owners = [];
      for (const [key, w] of Object.entries(s.work)) {
        if (!w.send.length) {
          w.speed = (w.speed || 0) * 0.9;
          continue;
        }
        const [t, job, d] = key.split(":"), r = this.routes.get(t + ":" + d);
        if (!r?.ok) continue;
        const from = this.source(Number(d), job);
        if (!from || !this.flowing(r.back) || (from.path && !this.flowing(from.path))) continue;
        flows.push({ need: count(w.send), use: this.use(r, Number(t), good[job].size, from.path) });
        owners.push({ w, r, extra: from.path });
      }
      for (const [t, c] of Object.entries(s.caches))
        for (const [job, item] of Object.entries(c.items)) {
          if (!(item.left > 0)) continue;
          const way = this.walk(this.tree(0), "p" + t);
          if (!way || !this.flowing({ ...way, deals: [] })) continue;
          flows.push({ need: item.left, use: way.lines.map(([id, side]) => ["l" + id + side, 1]) });
          owners.push({ item, c, job, t });
        }
      const caps = new Map();
      for (const f of flows)
        for (const [id] of f.use)
          if (!caps.has(id)) caps.set(id, this.capacity(id) * DT);
      const rates = share(flows, caps), used = new Map();
      flows.forEach((f, i) => {
        const o = owners[i];
        let n = rates[i];
        if (o.item) {
          o.item.left = Math.max(0, o.item.left - n);
          s.bytes.warm = (s.bytes.warm || 0) + n;
          if (o.item.left < 1e-6) {
            o.item.left = 0;
            o.item.until = s.clock + o.c.ttl;
            o.item.ver = s.versions[o.job];
            this.say("CDN", this.towns[o.t].name + " に " + good[o.job].name + "の設計図 v" + o.item.ver + " を配布しました", "p" + o.t);
          }
        } else {
          const w = o.w, v = n + w.acc;
          n = Math.min(f.need, Math.floor(v + 1e-9));
          w.acc = n === f.need ? 0 : Math.min(1, v - n);
          w.speed = (w.speed || 0) * 0.8 + (n / DT) * 0.2;
          const at = s.t + (o.r.fwd.ms + o.r.back.ms + (o.extra?.ms || 0)) / 1000;
          for (const b of take(w.send, n)) {
            const last = w.fly.at(-1);
            if (last && Math.abs(last[3] - at) < 0.001 && last[0] === b[0] && last[2] === b[2]) last[1] += b[1];
            else w.fly.push([b[0], b[1], b[2], at]);
          }
        }
        for (const [id, k] of f.use) used.set(id, (used.get(id) || 0) + n * k);
      });
      for (const id of new Set([...used.keys(), ...Object.keys(s.load)])) {
        const cap = caps.get(id) || this.capacity(id) * DT, now = cap > 0 ? Math.min(1, (used.get(id) || 0) / cap) : 0;
        const v = (s.load[id] || 0) * 0.85 + now * 0.15;
        if (v < 0.0005) delete s.load[id];
        else s.load[id] = v;
        if (id[0] === "l" && this.lines.get(parseInt(id.slice(1)))?.kind === "sea") s.bytes.sea = (s.bytes.sea || 0) + (used.get(id) || 0);
      }
      if (s.event && !s.event.done)
        for (const [id, v] of Object.entries(s.load)) if (v > (s.event.top?.v || 0)) s.event.top = { id, v };
    }
    // Gigabits per second a resource can carry.
    capacity(id) {
      if (id === "leo" || id === "geo") return ORBIT[id].pool;
      const n = parseInt(id.slice(1));
      if (id[0] === "l") {
        const l = this.lines.get(n);
        if (!l || !this.alive(l)) return 0;
        // A low satellite sets and hands over to the next one.
        return this.lineCapacity(l) * (l.kind === "sat" && l.orbit === "leo" && this.s.t % 12 < 1 ? 0.4 : 1);
      }
      if (id[0] === "d") {
        const d = this.deal(n);
        return d && this.dealUp(d) ? PORT[d.tier] : 0;
      }
      if (id[0] === "r") {
        // Each commissioned access group brings its last mile with it.
        return (this.district(n)?.on || 0) * (this.s.tech.xgs ? 1.25 : 0.125);
      }
      if (id[0] === "a") {
        const p = this.pop(n);
        return p ? 8 ** p.pon * (this.s.tech.xgs ? 10 : 1) : 0;
      }
      return 0;
    }
    arrive() {
      const s = this.s, e = s.event && !s.event.done ? s.event : null;
      let sum = 0;
      for (const [key, w] of Object.entries(s.work)) {
        if (!w.fly.length || w.fly[0][3] > s.t) continue;
        let n = 0;
        while (w.fly.length && w.fly[0][3] <= s.t) {
          const b = w.fly.shift();
          n += b[1];
          if (b[2] && e) {
            const t = Number(key.split(":")[0]);
            if (s.clock <= e.open[t] + 6) {
              e.ok += b[1];
              e.town[t] = (e.town[t] || 0) + b[1];
            } else this.miss(e, t, b[1], "late");
          }
        }
        const t = key.split(":")[0];
        sum += n;
        if (s.regional?.credit && this.district(t)?.via) {
          const paid = (s.exchangeCount || 0) + n;
          const bonus = Math.floor(paid / 5) * s.regional.credit;
          s.exchangeCount = paid % 5;
          s.exchangeEarned = (s.exchangeEarned || 0) + bonus;
          s.money += bonus;
        }
        s.tally ||= {};
        s.tally[t] = (s.tally[t] || 0) + n;
        const m = (s.mood[t] ||= [0, 0]);
        m[0] += n;
      }
      if (!sum) return;
      s.delivered += sum;
      s.money += sum * REWARD;
      s.beat = (s.beat || 0) + sum;
    }
    miss(e, t, n, why) {
      e.missed += n;
      e.why[why] = (e.why[why] || 0) + n;
      e.lost[t] = (e.lost[t] || 0) + n;
    }
    expire() {
      const s = this.s, e = s.event && !s.event.done ? s.event : null;
      const old = (list, t, why) => {
        if (!list.length) return 0;
        let gone = 0;
        for (let i = 0; i < list.length; ) {
          const b = list[i];
          const over = b[2] ? !e || s.clock > e.open[t] + 6 : s.t - b[0] > PATIENCE;
          if (!over) {
            if (!b[2]) i = b[2] ? i + 1 : list.length;
            else i++;
            continue;
          }
          gone += b[1];
          if (b[2] && e) this.miss(e, t, b[1], why);
          list.splice(i, 1);
        }
        return gone;
      };
      const note = (t, n) => {
        if (!n) return;
        s.lost += n;
        (s.mood[t] ||= [0, 0])[1] += n;
      };
      for (const [key, list] of Object.entries(s.hold)) {
        const t = Number(key.split(":")[0]);
        note(t, old(list, t, "route"));
      }
      for (const [key, w] of Object.entries(s.work)) {
        const [t, job, d] = key.split(":");
        const made = old(w.make, Number(t), "make");
        if (made) {
          // Take them out of the servers' queues as well.
          const racks = s.dcs[d].racks.filter((r) => r.job === job && r.q);
          portion(made, racks.map((r) => r.q)).forEach((k, i) => (racks[i].q -= k));
        }
        note(Number(t), made + old(w.send, Number(t), "line"));
      }
    }
    pending(t = null) {
      let route = 0, make = 0, line = 0, fly = 0;
      for (const [key, list] of Object.entries(this.s.hold)) if (t === null || key.startsWith(t + ":")) route += count(list);
      for (const [key, w] of Object.entries(this.s.work)) if (t === null || key.startsWith(t + ":")) (make += count(w.make)), (line += count(w.send)), (fly += count(w.fly));
      return { route, make, line, fly, all: route + make + line + fly };
    }
    second() {
      const s = this.s;
      if (!s.seen.hot && Object.entries(s.load).some(([id, v]) => id[0] === "a" && v > 0.6)) s.seen.hot = true;
      s.recent.push(s.beat || 0);
      s.beat = 0;
      if (s.recent.length > 30) s.recent.shift();
      s.best = Math.max(s.best, this.pps());
      if (s.event && !s.event.done) s.event.peak = Math.max(s.event.peak, this.pps());
      for (const t of this.towns) {
        const id = t.id;
        s.rate[id] = (s.rate[id] || 0) * 0.8 + (s.tally?.[id] || 0) * 0.2;
        if (s.rate[id] < 0.001) delete s.rate[id];
        const cap = Math.max(0, this.connected(id) - (this.district(id)?.personal || 0)), now = s.act[id] || 0;
        const m = (s.mood[id] ||= [0, 0]);
        m[0] *= 0.8;
        m[1] *= 0.8;
        const wait = this.pending(id);
        const happy = m[1] <= (m[0] + m[1]) * 0.05 && wait.all <= Math.max(12, now * RATE * 8);
        if (!cap) s.act[id] = 0;
        else if (now > cap) s.act[id] = cap;
        else if (!now) {
          s.act[id] = Math.min(cap, 8);
          if (!s.first["t" + id]) {
            s.first["t" + id] = s.t;
            this.say("開通", t.name + "　最初の 8 世帯が注文を始めた", (this.pop(id) ? "p" : "f") + id);
          }
        } else if (happy && now < cap) s.act[id] = Math.min(cap, Math.ceil(now * 1.24));
        // Families that wait in vain stop asking for a while.
        else if (m[1] > m[0] * 0.25) s.act[id] = Math.max(Math.min(8, cap), Math.floor(now * 0.97));
      }
      s.tally = {};
      let fee = 0;
      // Billed by what is used, with a small part to pay in any case.
      for (const d of s.deals) if (!d.off) fee += this.dealFee(d);
      for (const l of s.lines) fee += l.kind === "sat" ? ORBIT[l.orbit].fee * (l.tier + 1) : l.kind === "sea" && l.phase === "up" ? Math.round(l.km / 200) : 0;
      s.fee = fee;
      s.money = Math.max(0, s.money - fee);
      if (s.tech.auto && s.t % 2 === 0) this.automatic();
      if (s.event && !s.event.done && s.clock >= s.event.end) this.dawn();
      if (s.t % 7 === 0) this.sampleLine();
    }
    sampleLine() {
      const list = this.towns.filter((t) => (this.s.rate[t.id] || 0) > 0.5);
      if (!list.length) return;
      const t = list[Math.floor(this.roll() * list.length)], d = this.s.route?.[t.id + "toy"];
      const r = d === undefined ? null : this.routes.get(t.id + ":" + d);
      if (r?.ok) this.say("例", t.name + " → " + this.towns[d].name + "　200 OK　" + Math.round(r.fwd.ms + r.back.ms) + " ms", (this.pop(t.id) ? "p" : "f") + t.id);
    }
    automatic() {
      const s = this.s, spare = (cost) => cost > 0 && (this.free || s.money > cost * 1.3);
      // The workshop first: a queue there holds up the whole world.
      for (const [d, dc] of Object.entries(s.dcs)) {
        if (this.power(d).limit) {
          const need = this.feedFor(d);
          if (spare(need.price)) need.parts.forEach((v) => this.upgradeDC(d, v.part));
          return;
        }
        const late = dc.racks.filter((r) => (this.waits?.get(d + ":" + r.job) || 0) > 2).sort((a, b) => this.waits.get(d + ":" + b.job) - this.waits.get(d + ":" + a.job) || a.gen - b.gen);
        for (const r of late) {
          const grow = r.gen < 5, need = this.feedFor(d, grow ? 4 * 2 ** r.gen : 128), cost = this.rackPrice(grow ? r.gen + 1 : 5) + need.price;
          if (!grow && dc.racks.length >= DC_SLOTS) continue;
          if (spare(cost)) return need.parts.forEach((v) => this.upgradeDC(d, v.part)), void (grow ? this.upgradeRack(d, r.id) : this.addRack(d, r.job));
          if (this.waits.get(d + ":" + r.job) > 20) return;
        }
      }
      for (const id of Object.keys(s.pops).map(Number)) {
        const seats = this.seats(id), n = this.towns[id].households;
        const part = ["pon", "bng"].sort((a, b) => seats[a] - seats[b])[0];
        if (seats[part] < n && this.reachable(id)) {
          if (spare(this.modulePrice(id, part))) this.upgradePop(id, part);
          return;
        }
        if ((s.load["a" + id] || 0) > 0.9 && spare(this.modulePrice(id, "pon"))) return void this.upgradePop(id, "pon");
      }
      for (const [id, v] of Object.entries(s.load).sort((a, b) => b[1] - a[1])) {
        if (v < 0.86) break;
        const n = parseInt(id.slice(1)), l = id[0] === "l" && this.lines.get(n), d = id[0] === "d" && this.deal(n);
        if (l && spare(this.tierPrice(l))) return void this.upgradeLine(n);
        if (d && d.tier < 4 && spare(this.dealPrice(d.kind, d.tier + 1))) return void this.upgradeDeal(n);
      }
    }
    pps() {
      const r = this.s.recent;
      return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
    }
    // Houses of the first town report what they received by themselves.
    neighbours(delivered, linked, total, regional = this.s.regional) {
      const s = this.s, n = Math.max(0, delivered - s.nearSeen);
      s.nearSeen = delivered;
      if (n && this.counting) (s.delivered += n), (s.beat = (s.beat || 0) + n);
      this.counting = true;
      const change = s.near.linked !== linked || s.near.total !== total ||
        ["direct", "via", "credit"].some((key) => s.regional?.[key] !== regional?.[key]);
      if (!change) return;
      s.near = { linked, total };
      if (regional) s.regional = { direct: regional.direct, via: regional.via, credit: regional.credit };
      else delete s.regional;
      this.assignDistricts();
      this.touch();
    }

    // ---- Christmas Eve
    get start() {
      return Math.min(...this.towns.map((t) => 18 - t.zone));
    }
    begin(options = {}) {
      const s = this.s;
      const day = Math.ceil((s.clock - this.start) / 24);
      const open = {}, plan = {};
      let total = 0;
      for (const t of this.towns) {
        open[t.id] = day * 24 + 18 - t.zone;
        const n = t.households * PER_HOME;
        let left = n;
        GOODS.forEach((g, i) => {
          const k = i === GOODS.length - 1 ? left : Math.floor(n * g.share);
          plan[t.id + ":" + g.id] = k;
          left -= k;
        });
        total += n;
      }
      const first = Math.min(...Object.values(open));
      // Everything still waiting from ordinary days is cleared first.
      s.clock = first - 0.3;
      const trouble = options.trouble ?? this.trouble();
      s.event = { start: s.t, open, plan, sent: {}, total, ok: 0, missed: 0, why: {}, town: {}, lost: {}, end: Math.max(...Object.values(open)) + 6, done: false, trouble, before: { sea: s.bytes.sea || 0, warm: s.bytes.warm || 0 }, peak: 0, top: null };
      s.recent = [];
      s.nextFault = null;
      this.say("本番", "12月24日、最初の町で 18:00 を迎えます");
      this.touch();
      return s.event;
    }
    trouble() {
      const cables = this.s.lines.filter((l) => l.kind === "sea" && l.phase === "up").length;
      if (!cables) return [];
      return [
        { at: 45 + Math.round(this.roll() * 20), kind: "anchor" },
        { at: 105 + Math.round(this.roll() * 25), kind: this.roll() < 0.5 ? "station" : "blackout" },
      ];
    }
    dawn() {
      const s = this.s, e = s.event;
      // Whatever is still on its way after the last deadline came too late.
      for (const [key, list] of Object.entries(s.hold)) for (const b of [...list]) if (b[2]) (this.miss(e, Number(key.split(":")[0]), b[1], "route"), list.splice(list.indexOf(b), 1));
      for (const [key, w] of Object.entries(s.work))
        for (const [part, why] of [["make", "make"], ["send", "line"], ["fly", "late"]])
          for (const b of [...w[part]]) if (b[2]) {
            this.miss(e, Number(key.split(":")[0]), b[1], why);
            w[part].splice(w[part].indexOf(b), 1);
            if (part === "make") {
              const [, job, d] = key.split(":"), racks = s.dcs[d].racks.filter((r) => r.job === job && r.q);
              portion(b[1], racks.map((r) => r.q)).forEach((k, i) => (racks[i].q -= k));
            }
          }
      e.done = true;
      e.cover = this.coverage();
      e.peak = Math.max(e.peak, this.pps());
      e.bytes = { sea: (s.bytes.sea || 0) - e.before.sea, warm: s.bytes.warm || 0 };
      // Everybody was within reach when it began; a cable broken that night is
      // paid for in presents, not twice.
      e.clear = passed(e.ok, e.total);
      if (e.clear && !s.practice) s.cleared ??= { t: s.t, rate: e.ok / e.total, peak: s.best };
      this.say("本番", "25日の朝。期限内に届いたのは" + ((e.ok / e.total) * 100).toFixed(2) + "%です。");
      this.touch();
    }
    // The same land, the same letters, the same hour, and nothing to lose.
    rehearse(options = {}) {
      const copy = JSON.parse(JSON.stringify(this.s));
      copy.practice = true;
      copy.log = [];
      const net = new Net(copy);
      if (options.warm) {
        for (const t of Object.keys(copy.caches)) for (const job of ["toy", "game"]) copy.caches[t].items[job] = { ver: copy.versions[job], left: 0, until: 1e9 };
      } else if (options.warm === false) for (const c of Object.values(copy.caches)) c.items = {};
      if (options.event !== false) net.begin(options);
      return net;
    }

    // ---- asking why
    diagnose(t) {
      if (this.dirty) this.compute();
      const place = this.towns[t], p = this.pop(t), seats = this.seats(t), n = place.households;
      const out = { t, ok: false, code: "", text: "", fix: null, route: null, dc: null };
      const say = (code, text, fix = null) => Object.assign(out, { code, text, fix });
      const district = this.district(t);
      if (!this.ownerOf(t) && !district?.on) return say("pop", "この町には、まだ拠点がありません", { act: "pop", node: "f" + t });
      let route = null, dc = null;
      for (const d of Object.keys(this.s.dcs)) {
        const r = this.routes.get(t + ":" + d);
        if (r?.ok && (!route?.ok || r.fwd.ms < route.fwd.ms)) (route = r), (dc = Number(d));
        else if (!route) (route = r), (dc = Number(d));
      }
      Object.assign(out, { route, dc });
      if (!route.ok) {
        if (p) {
          const mine = this.s.lines.filter((l) => l.a === "p" + t || l.b === "p" + t);
          const isle = this.s.stations.filter((c) => this.s.lines.some((l) => l.kind === "sea" && (l.a === "c" + c.id || l.b === "c" + c.id)) && !this.s.lines.some((l) => l.kind === "land" && (l.a === "c" + c.id || l.b === "c" + c.id)))[0];
          if (!mine.length && isle?.town !== t) return say("line", "拠点はありますが、ほかの拠点への線がありません", { node: "p" + t });
          if (isle) return say("haul", this.nameOf("c" + isle.id) + "から町へ入る陸の線がありません", { node: "c" + isle.id });
          const gap = this.gap("p" + t);
          if (gap) return say(...gap);
          return say("line", "サンタのいる拠点まで、線がつながっていません", { node: "p" + t });
        }
        const own = this.ownerOf(t), deals = this.s.deals.filter((d) => (d.as === own || (d.kind === "transit" && CONE.includes(own))) && true);
        if (!deals.length) return say("deal", this.asName(own) + "と、まだ契約がありません", { country: place.country });
        const d = deals.find((v) => !v.off) || deals[0], node = { node: "p" + d.at, deal: d.id };
        if (d.off || !this.dealUp(d)) return say("port", "相手との回線が止まっています", node);
        if (!d.session) return say("session", "回線は開通していますが、BGP は未接続です", node);
        if (route.why === "line" || (route.fwd && !route.back && d.in)) {
          const gap = this.gap("p" + d.at);
          return gap ? say(...gap) : say("line", this.towns[d.at].name + "からサンタの拠点まで、線がつながっていません", node);
        }
        if (!d.out && !d.in) return say("none", "BGP は接続済みですが、双方ともまだ経路を広告していません", node);
        if (!d.out) return say("out", "手紙が届きません。相手にサンタへの経路を広告しましょう", node);
        if (!d.in) return say("in", "手紙は届きますが、プレゼントを返す経路がありません。相手からの経路広告が必要です", node);
        return say("bgp", "利用できる経路がありません", node);
      }
      const stuck = [...route.fwd.lines, ...route.back.lines].map(([id]) => this.lines.get(id)).find((l) => !this.alive(l));
      if (stuck) return say("switching", "回線が切れたため、別の経路を探しています", { line: stuck.id });
      if (route.regional && district.on < n)
        return say("regional", "地域網で" + district.on + "世帯に開通。残りは地域網の増設か、この町のPoPで開通できます");
      if (seats && !route.regional && (district?.on ?? 0) < n) {
        const part = ["pon", "bng"].sort((a, b) => seats[a] - seats[b])[0];
        if (seats[part] < n) {
          const text = { pon: `光スプリッタに空き口がありません（${seats.pon} 世帯まで）`, bng: `BNG の加入者枠が満員です（${seats.bng} 契約まで）` }[part];
          return say(part, text, { node: "p" + t, part });
        }
      }
      if (district?.gap) return say("house", `つながっていない家が${district.gap}軒あります`, { town: true });
      const need = GOODS.find((g) => !this.centres(t, g.id).length);
      if (need) {
        const at = Object.keys(this.s.dcs).map(Number).find((d) => this.power(d).limit) ?? dc;
        return say("santa", this.power(at).limit ? `${this.towns[at].name}のデータセンターで電力か冷却能力が不足しています` : need.name + "を作れるサンタまでつながっていません", { node: "p" + at, dc: at });
      }
      out.ok = true;
      const tight = this.narrow(t);
      if (tight) return say(tight.code, tight.text, tight.fix);
      return say("ok", "往復できています");
    }
    // The fullest thing on the way of this town.
    narrow(t) {
      const wait = this.pending(t), act = Math.max(4, (this.s.act[t] || 0) * RATE);
      if (wait.make > act * 3) {
        const job = GOODS.map((g) => ({ g, n: Object.entries(this.s.work).filter(([k]) => k.startsWith(t + ":" + g.id + ":")).reduce((a, [, w]) => a + count(w.make), 0) })).sort((a, b) => b.n - a.n)[0].g;
        const d = this.s.route?.[t + job.id] ?? 0;
        return { code: "make", text: `${this.towns[d].name}で${job.name}を作るサンタが足りません`, fix: { node: "p" + d, dc: d, job: job.id } };
      }
      if (wait.line <= act * 3) return null;
      const ids = new Set();
      for (const g of GOODS) {
        const d = this.s.route?.[t + g.id], r = d === undefined ? null : this.routes.get(t + ":" + d);
        if (r?.ok) for (const [id] of this.use(r, t, 1, this.source(d, g.id)?.path)) ids.add(id);
      }
      const id = [...ids].sort((a, b) => (this.s.load[b] || 0) - (this.s.load[a] || 0))[0];
      if (!id) return null;
      const n = parseInt(id.slice(1));
      if (id[0] === "l") return { code: "full", text: "回線が混雑しています：" + this.nameOf(this.lines.get(n).a) + " — " + this.nameOf(this.lines.get(n).b), fix: { line: n } };
      if (id[0] === "d") return { code: "full", text: "契約した帯域の上限に達しました：" + this.asName(this.deal(n).as), fix: { node: "p" + this.deal(n).at, deal: n } };
      if (id[0] === "a") return { code: "full", text: "PON の共有帯域がいっぱいです", fix: { node: "p" + n, part: "pon" } };
      return { code: "full", text: "衛星の共有帯域がいっぱいです", fix: { node: "p" + t } };
    }
    // The one thing to do about a diagnosis: what, for how much, and how.
    // Of two cures the better one, unless only the smaller can be paid now.
    // The section at fault on the way from the workshops to a place, if the
    // drawing itself is complete.
    gap(node) {
      const near = new Map([["p0", null]]), queue = ["p0"], join = new Map();
      for (const l of this.s.lines) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) join.set(a, [...(join.get(a) || []), { to: b, l }]);
      // Whole sections first: a fault is only named if there is no way round.
      const cost = new Map([["p0", 0]]);
      while (queue.length) {
        const n = queue.shift();
        for (const { to, l } of join.get(n) || []) {
          const c = cost.get(n) + (this.alive(l) ? 0 : 1);
          if (cost.has(to) && cost.get(to) <= c) continue;
          cost.set(to, c);
          near.set(to, { from: n, l });
          this.alive(l) ? queue.unshift(to) : queue.push(to);
        }
      }
      for (let n = node; near.get(n); n = near.get(n).from) {
        const l = near.get(n).l;
        if (this.alive(l)) continue;
        if (l.off) return ["off", this.spotName("l" + l.id) + "を停止しています", { line: l.id }];
        if (l.kind === "sat") return ["gate", "衛星の地上局が必要です", { line: l.id }];
        if (l.cut) return ["cut", "海底ケーブルが切れ、代わりの経路もありません", { line: l.id }];
        if (l.kind === "sea" && l.phase !== "up") return ["work", "海底ケーブルは工事中です", { line: l.id }];
        return ["power", l.kind !== "sea" || this.fed(l) ? "陸揚局が止まっています" : "海底の中継器に十分な電力が届いていません（給電装置）", { line: l.id }];
      }
      return near.has(node) ? ["calc", "新しい道を計算しています", { node }] : null;
    }
    remedy(d) {
      const { code, fix, t } = d, does = (text, price, go) => ({ text, price, go: () => this.can(price) && go() });
      const feed = (at) => {
        const need = this.feedFor(at);
        return does(need.parts.length > 1 ? "受電設備と冷却設備を増強" : need.parts[0]?.part === "cool" ? "冷却設備を増強" : "受電設備を増強", need.price, () => (need.parts.forEach((v) => this.upgradeDC(at, v.part)), true));
      };
      const best = (list) => list.find((v) => this.can(v.price)) || list.at(-1) || null;
      if (["pon", "bng"].includes(code)) {
        const n = Math.min(8 * this.seats(t)[code], this.towns[t].households), one = { pon: "光スプリッタを", bng: "加入者枠を" }[code];
        const all = does(`町の${this.towns[t].households.toLocaleString("ja-JP")}世帯分を増設`, this.fillPrice(t), () => this.fillPop(t));
        return best(n < this.towns[t].households ? [all, does(one + "8倍に", this.modulePrice(t, code), () => this.upgradePop(t, code))] : [all]);
      }
      if (code === "make") {
        const at = fix.dc, dc = this.s.dcs[at];
        if (this.power(at).limit) return feed(at);
        const kin = dc.racks.filter((r) => r.job === fix.job).sort((a, b) => a.gen - b.gen), name = good[fix.job].name;
        const build = (text, gen, kw, go) => {
          const need = this.feedFor(at, kw);
          return does(text + (need.parts.length ? "（電気・冷却こみ）" : ""), this.rackPrice(gen) + need.price, () => (need.parts.forEach((v) => this.upgradeDC(at, v.part)), go()));
        };
        if (kin[0].gen < 5) return build(name + "のサンタを8倍に", kin[0].gen + 1, 4 * 2 ** kin[0].gen, () => this.upgradeRack(at, kin[0].id));
        return dc.racks.length < DC_SLOTS ? build(name + "のサンタを増やす", 5, 128, () => this.addRack(at, fix.job)) : null;
      }
      if (code === "santa") return this.power(fix.dc).limit ? feed(fix.dc) : null;
      if (fix?.line !== undefined) {
        const l = this.lines.get(fix.line);
        if (l?.cut) return l.cut.call ? null : does("修理船を出す", this.repairPrice(l), () => this.repair(l.id));
        const price = l && code === "full" ? this.tierPrice(l) : 0;
        return price ? does("回線を増強する", price, () => this.upgradeLine(l.id)) : null;
      }
      if (fix?.deal) {
        const deal = this.deal(fix.deal), set = (text, v) => does(text, 0, () => (this.setDeal(deal.id, v), true));
        if (code === "full") return deal.tier < PORT.length - 1 ? does("契約帯域を増やす", this.dealPrice(deal.kind, deal.tier + 1), () => this.upgradeDeal(deal.id)) : null;
        if (code === "port") return deal.off ? set("回線を再開する", { off: false }) : null;
        if (code === "session") return set("BGP で接続する", { session: true });
        if (code === "none" || code === "out") return set("こちらの宛先を広告する", { out: 1 });
        if (code === "in") return set("相手の広告を受け取る", { in: true });
        return null;
      }
      if (code === "haul") {
        const c = this.stations.get(Number(fix.node.slice(1))), p = this.pop(c.town);
        if (!p) return null;
        const plan = this.planLand("p" + c.town, fix.node, null, 1), more = this.portsUsed(c.town) >= p.ports ? 800 * (p.ports - 4) : 0;
        return plan.error ? null : does(this.towns[c.town].name + "と陸上回線で結ぶ", plan.price + more, () => (!more || this.upgradePop(c.town, "ports")) && !!this.buildLine(this.planLand("p" + c.town, fix.node, null, 1)));
      }
      if (fix?.part === "pon") return this.pop(t) ? does("PON の口を8倍に", this.modulePrice(t, "pon"), () => this.upgradePop(t, "pon")) : null;
      return null;
    }
    // The towns that would be cut off without this agreement.
    losing(d) {
      const before = this.towns.filter((t) => this.reachable(t.id)), off = d.off;
      d.off = true;
      this.dirty = true;
      const lost = before.filter((t) => !this.reachable(t.id)).map((t) => t.id);
      d.off = off;
      this.dirty = true;
      return lost;
    }
    // Towns that had presents before and stand without a way now.
    behind() {
      const lost = this.towns.filter((t) => this.s.first["t" + t.id] && !this.reachable(t.id));
      return { lost: lost.map((t) => t.id), homes: lost.reduce((a, t) => a + t.households, 0) };
    }
    // What the busiest second of Christmas Eve asks of every line, agreement
    // and rack, if everybody is served from where they are served today.
    outlook() {
      if (this.dirty) this.compute();
      const day = Math.ceil((this.s.clock - this.start) / 24), step = 0.5, now = new Map(), top = new Map();
      const ways = [];
      for (const t of this.towns)
        for (const g of GOODS) {
          const list = this.centres(t.id, g.id);
          if (!list.length) continue;
          const kept = this.s.route?.[t.id + g.id];
          const d = list.includes(kept) ? kept : list.sort((a, b) => this.routes.get(t.id + ":" + a).fwd.ms - this.routes.get(t.id + ":" + b).fwd.ms)[0];
          ways.push({ t, g, d, use: this.use(this.routes.get(t.id + ":" + d), t.id, g.size, this.source(d, g.id)?.path) });
        }
      const zones = this.towns.map((t) => t.zone), first = Math.min(...zones.map((z) => day * 24 + 18 - z));
      for (let h = first; h < first + 34; h += step) {
        now.clear();
        for (const { t, g, d, use } of ways) {
          const since = h - (day * 24 + 18 - t.zone);
          const letters = since > -step ? written(18 + since + step) - written(18 + Math.max(0, since)) : 0;
          const n = t.households * (((PER_HOME * g.share * letters) / step) * EVE_PACE + RATE * g.share * 0.32);
          for (const [id, k] of use) now.set(id, (now.get(id) || 0) + n * k);
          now.set(d + ":" + g.id, (now.get(d + ":" + g.id) || 0) + n);
        }
        for (const [id, v] of now) if (v > (top.get(id) || 0)) top.set(id, v);
      }
      return top;
    }
    // Everything that would break on the night, and what each cure costs.
    prepare(road = true) {
      const key = this.revision + ":" + Math.floor(this.s.t / 2);
      if (road && this.gear?.key === key) return this.gear.out;
      const top = this.outlook(), s = this.s, spare = 1.12, out = [];
      // `price` is the whole way there, `first` the next step on it.
      const add = (id, text, now, need, prices, go) => out.push({ id, text, have: now, need, ratio: need / Math.max(1e-6, now), late: 0, price: prices.reduce((a, b) => a + b, 0), first: prices[0] || 0, stuck: !prices.length, go: () => this.can(prices[0]) && go() });
      for (const [d, dc] of Object.entries(s.dcs)) {
        const at = Number(d), racks = dc.racks.map((r) => ({ ...r })), room = { grid: dc.grid, cool: dc.cool };
        for (const g of GOODS) {
          const mine = () => racks.filter((r) => r.job === g.id).sort((x, y) => x.gen - y.gen), speed = (list) => list.reduce((sum, r) => sum + this.rackRate(r), 0);
          const now = speed(mine()), want = (top.get(d + ":" + g.id) || 0) * spare, prices = [];
          let act = null;
          if (!mine().length) continue;
          while (speed(mine()) < want && prices.length < 40) {
            const r = mine()[0], grow = r.gen < 5;
            if (!grow && racks.length >= DC_SLOTS) break;
            let cost = this.rackPrice(grow ? r.gen + 1 : 5);
            grow ? r.gen++ : racks.push({ id: 0, job: g.id, gen: 5 });
            const kw = racks.reduce((sum, v) => sum + 4 * 2 ** v.gen, 0), parts = [];
            for (const [part, base] of [["grid", 1500], ["cool", 1200]]) for (; 16 * 2 ** room[part] < kw; room[part]++) (cost += round(base * 3.2 ** room[part])), parts.push(part);
            prices.push(cost);
            act ||= () => parts.every((part) => this.upgradeDC(at, part)) && (grow ? this.upgradeRack(at, r.id) : !!this.addRack(at, g.id));
          }
          if (prices.length) add(d + ":" + g.id, `${this.towns[at].name}の${g.name}サンタ`, now, want, prices, act), (out.at(-1).late = this.waits?.get(d + ":" + g.id) || 0);
        }
        if (dc.gen > dc.ups) add("ups" + d, `${this.towns[at].name}のUPS（停電から発電機まで）`, dc.ups, dc.gen, [this.partPrice(d, "ups")], () => this.upgradeDC(at, "ups"));
      }
      for (const [id, v] of top) {
        const n = parseInt(id.slice(1)), cap = this.capacity(id), want = v * spare, prices = [];
        if (!/^[lda]\d/.test(id) || want <= cap) continue;
        if (id[0] === "l") {
          const l = this.lines.get(n), tier = l.tier, twin = "l" + n + (id.endsWith("+") ? "-" : "+");
          if ((top.get(twin) || 0) > v || out.some((o) => o.id === twin)) continue;
          for (; l.tier < this.topTier(l) && this.lineCapacity(l) < want; l.tier++) prices.push(this.tierPrice(l));
          l.tier = tier;
          add(id, this.spotName(id), cap, want, prices, () => this.upgradeLine(n));
        } else if (id[0] === "d") {
          const d = this.deal(n);
          for (let k = d.tier; k < PORT.length - 1 && PORT[k] < want; k++) prices.push(this.dealPrice(d.kind, k + 1));
          add(id, this.spotName(id), cap, want, prices, () => this.upgradeDeal(n));
        } else {
          const p = this.pop(n), pon = p.pon;
          for (; 8 ** p.pon * (s.tech.xgs ? 10 : 1) < want && p.pon < 9; p.pon++) prices.push(this.modulePrice(n, "pon"));
          p.pon = pon;
          add(id, this.spotName(id), cap, want, prices, () => this.upgradePop(n, "pon"));
        }
      }
      // What holds everybody up today comes first, then the weakest.
      out.sort((x, y) => Number(y.late > 5) - Number(x.late > 5) || y.late - x.late || y.ratio - x.ratio);
      if (road) this.gear = { key: this.revision + ":" + Math.floor(s.t / 2), out };
      return out;
    }
    // Spend what is there, in that order. A queue that grows today is worth
    // waiting for, anything else is not.
    equip() {
      let n = 0;
      for (let i = 0; i < 200; i++) {
        const list = this.prepare().filter((v) => !v.stuck), v = list.find((x) => this.can(x.first)), head = list[0];
        if (!v || (head.late > 5 && v !== head && v.late <= 5) || !v.go()) break;
        n++;
      }
      return n;
    }
    // One cable or one station without which somebody gets nothing.
    weak() {
      if (this.frail?.key === this.revision) return this.frail.list;
      // Judged by the finished drawing: a cable at sea or under repair counts.
      const held = this.s.lines.map((l) => [l, l.phase, l.cut, l.seen]), down = this.s.stations.filter((c) => !c.up);
      for (const [l] of held) (l.phase = "up"), (l.cut = null);
      for (const c of down) c.up = true;
      const look = () => {
        for (const [l] of held) l.seen = this.alive(l);
        this.dirty = true;
      };
      look();
      const before = this.towns.filter((t) => this.reachable(t.id)).map((t) => t.id), list = [];
      const test = (node, off, on) => {
        off();
        look();
        const lost = before.filter((t) => !this.reachable(t));
        on();
        if (lost.length) list.push({ node, lost, homes: lost.reduce((a, t) => a + this.towns[t].households, 0) });
      };
      for (const l of this.s.lines) if (l.kind === "sea" && this.alive(l) && !l.off) test({ line: l.id }, () => (l.off = true), () => (l.off = false));
      for (const c of this.s.stations) if (c.up && this.s.lines.some((l) => l.kind === "sea" && [l.a, l.b].includes("c" + c.id))) test({ station: c.id }, () => (c.up = false), () => (c.up = true));
      for (const [l, phase, cut, seen] of held) (l.phase = phase), (l.cut = cut), (l.seen = seen);
      for (const c of down) c.up = false;
      this.dirty = true;
      this.compute();
      list.sort((a, b) => b.homes - a.homes);
      this.frail = { key: this.revision, list };
      return list;
    }
    // Steps to a second way for whoever hangs on a single cable.
    detour() {
      const s = this.s, mark = this.revision + ":" + Math.floor(s.t / 2);
      if (this.round?.key === mark) return this.round.out;
      const out = this.around();
      this.round = { key: mark, out };
      return out;
    }
    around() {
      const s = this.s, extra = Object.keys(s.survey || {}).filter((k) => k[0] === "x"), going = extra.find((k) => !this.landed(s.survey[k]));
      const mine = Object.keys(s.pops).map(Number).filter((t) => this.reachable(t));
      if (going) return { key: going, ...this.passage(going, s.survey[going], mine) };
      const key = "x" + Object.keys(s.survey || {}).length;
      // An island on a satellite that carries others needs a real cable first.
      const list = this.prepare(false).filter((v) => v.stuck && v.id[0] === "l" && this.lines.get(parseInt(v.id.slice(1))).kind === "sat")
        .map((v) => Number(this.lines.get(parseInt(v.id.slice(1))).a.slice(1))).filter((t) => this.towns[t].village && !extra.some((k) => !this.landed(s.survey[k], true) && (s.survey[k].a.t === t || s.survey[k].b.t === t)))
        .map((t) => ({ node: {}, lost: [t], homes: this.towns[t].households, thin: true })).concat(this.weak()).sort((a, b) => b.homes - a.homes);
      // Big regions first, then what is already at sea, small islands last.
      const last = extra.find((k) => !this.landed(s.survey[k], true));
      for (const w of list) {
        const own = w.lost.filter((t) => s.pops[t]);
        if (last && w.homes <= SMALL) break;
        if (!own.length) continue;
        const c = this.crossing(key, own, new Set(w.lost), this.stations.get(w.node.station) || null);
        if (c) return { key, weak: w, ...this.passage(key, c, mine) };
      }
      // Everything is ordered: only the ships have to finish.
      return last ? { key: last, ...this.passage(last, s.survey[last], mine) } : null;
    }
    landed(c, up = false) {
      const A = this.stationNear(c.a), B = this.stationNear(c.b), l = A && B && this.joined("c" + A.id, "c" + B.id);
      const haul = (n) => this.s.lines.some((v) => v.kind === "land" && [v.a, v.b].includes("c" + n.id));
      return !!l && (!up || l.phase === "up") && haul(A) && haul(B);
    }
    // A line, an agreement or a shared port, in words.
    spotName(id) {
      const n = parseInt(id.slice(1));
      if (id === "leo" || id === "geo") return ORBIT[id].name + "衛星の共有帯域";
      if (id[0] === "l") {
        const l = this.lines.get(n);
        return l ? this.nameOf(l.a) + " — " + this.nameOf(l.b) : "撤去した線";
      }
      if (id[0] === "d") return this.deal(n) ? this.asName(this.deal(n).as) + "との契約" : "解約した契約";
      return this.towns[n].name + (id[0] === "r" ? "の地域網" : "の PON");
    }
    // What tonight will ask of every country, against its narrowest line.
    forecast() {
      if (this.dirty) this.compute();
      const groups = new Map();
      for (const t of this.towns) {
        const key = t.village ? "v" + t.id : "c" + t.country;
        const g = groups.get(key) || { key, name: t.village ? t.name : this.earth.countries[t.country].name, zone: t.zone, towns: [], households: 0 };
        g.towns.push(t.id);
        g.households += t.households;
        groups.set(key, g);
      }
      const top = this.outlook(), ratio = new Map([...top].map(([id, v]) => [id, id[0] >= "a" ? v / Math.max(1e-6, this.capacity(id)) : 0]));
      return [...groups.values()].map((g) => {
        const peak = (g.households * PER_HOME * 2 * EVE_PACE) / 5;
        let worst = 0, where = null, cut = 0;
        for (const t of g.towns) {
          const d = this.s.route?.[t + "toy"] ?? 0, r = this.routes.get(t + ":" + d);
          if (!r?.ok) cut += this.towns[t].households;
          else for (const [id] of this.use(r, t, 1)) if ((ratio.get(id) || 0) > worst) (worst = ratio.get(id)), (where = id);
        }
        const room = cut === g.households ? 0 : worst > 0 ? peak / worst : Infinity;
        const local = hourOf(this.s.clock, g.zone);
        return { ...g, peak, room, where, local, until: (21 - local + 24) % 24, short: Math.max(0, peak - room) };
      }).sort((a, b) => a.until - b.until);
    }
    // Two cables are not two ways when they share a beach.
    independent(a, b) {
      const reach = (blocked) => {
        const seen = new Set([a]), queue = [a];
        while (queue.length) for (const { to } of this.adjacency.get(queue.shift()) || []) if (!seen.has(to) && !blocked.has(to)) seen.add(to), queue.push(to);
        return seen.has(b);
      };
      if (this.dirty) this.compute();
      const lines = this.s.lines.filter((l) => l.kind === "sea" && l.phase === "up").length;
      const single = this.s.stations.filter((c) => !reach(new Set(["c" + c.id]))).map((c) => c.id);
      return { lines, single };
    }
    shares(l) {
      if (l.kind !== "sea") return [];
      const mine = this.earth.sample(l.pts, 0.8).filter((p) => this.earth.quake(p));
      return this.s.lines.filter((v) => v !== l && v.kind === "sea").map((v) => {
        const ends = [v.a, v.b].filter((n) => n[0] === "c" && (n === l.a || n === l.b));
        if (ends.length) return { id: v.id, why: "同じ陸揚局" };
        const q = this.earth.sample(v.pts, 0.8);
        return mine.some((p) => q.some((u) => E.km(p, u) < 300)) ? { id: v.id, why: "同じ地震域" } : null;
      }).filter(Boolean);
    }
    // The cheapest way to add several towns at once: each joins its nearest.
    planSeries(ids, base = null) {
      const inside = Object.keys(this.s.pops).map(Number), out = [];
      const rest = new Set(ids.filter((t) => !this.pop(t)));
      let price = 0;
      while (rest.size) {
        let best = null;
        for (const b of rest)
          for (const a of base === null ? inside : [base]) {
            if (this.towns[a].land !== this.towns[b].land) continue;
            const km = E.km(this.towns[a], this.towns[b]);
            if (!best || km < best.km) best = { a, b, km };
          }
        if (!best) break;
        rest.delete(best.b);
        inside.push(best.b);
        const line = this.planLand("p" + best.a, "p" + best.b, null, this.towns[best.b].households > 400 ? 1 : 0);
        // Learned to build in series, a place is ready for everybody at once.
        const pop = this.popPrice(best.b) + (this.s.tech.bulk ? this.growPrice(best.b) : 0);
        const cost = pop + line.price;
        price += cost;
        out.push({ t: best.b, from: best.a, line, pop, price: cost });
      }
      return { list: out, price, left: [...rest] };
    }
    // ---- what to do next, one step at a time
    // Towns nobody serves yet, those next to our own places first.
    frontier(most = 6) {
      if (this.dirty) this.compute();
      const key = this.revision + ":" + most;
      if (this.front?.key === key) return this.front.list;
      const mine = Object.keys(this.s.pops).map(Number);
      const list = this.towns.filter((t) => !this.reachable(t.id) ||
        (this.district(t.id)?.on && !this.tree(0).has("p" + t.id) && this.connected(t.id) < t.households)).map((t) => {
        const from = mine.map((a) => ({ a, km: E.km(this.towns[a], t) })).sort((x, y) => x.km - y.km)[0];
        return { t: t.id, from: from.a, km: from.km, land: mine.some((a) => this.towns[a].land === t.land), peak: (t.households * PER_HOME * 2 * EVE_PACE) / 5 };
      });
      list.sort((a, b) => Number(b.land) - Number(a.land) || a.km - b.km);
      this.front = { key, list: list.slice(0, most) };
      return this.front.list;
    }
    // The cheapest place to go ashore between what is ours and some towns.
    // Whether a town hangs on a satellite: too thin to carry a country.
    thin(t) {
      const way = this.walk(this.tree(0), "p" + t);
      return !way || way.lines.some(([id]) => this.lines.get(id).kind === "sat");
    }
    crossing(key, targets, spare = null, avoid = null) {
      this.s.survey ||= {};
      const kept = this.s.survey[key];
      const inland = (p) => p && this.towns[p.t] && this.earth.landRoute(this.towns[p.t], this.stationNear(p) || p);
      if (kept && inland(kept.a) && inland(kept.b)) return kept;
      let best = null;
      // A second cable lands where no other one does, if there is a beach left.
      const taken = (p) => (spare && this.stationNear(p) ? 2500 : 0);
      const mine = Object.keys(this.s.pops).map(Number).filter((t) => this.reachable(t) && !spare?.has(t)), held = new Set(mine.map((t) => this.towns[t].land)), sky = new Map(mine.map((t) => [t, this.thin(t) ? 20000 : 0]));
      // A town on our side of the water that has no place of ours yet will do
      // as well, if it lies much closer.
      for (const { id: t, land } of this.towns) {
        if (!held.has(land) || targets.includes(t)) continue;
        const extra = sky.has(t) ? sky.get(t) : 700 + Math.min(...mine.filter((m) => this.towns[m].land === land).map((m) => sky.get(m) + E.km(this.towns[m], this.towns[t]) * 0.5));
        for (const a of this.earth.landings(this.towns[t]))
          for (const id of targets)
            for (const b of this.earth.landings(this.towns[id])) {
              if (spare && this.useless(a, b, avoid)) continue;
              const d = E.km(a, b) + a.d * 60 + b.d * 60 + extra + taken(a) + taken(b);
              if (best && d >= best.d) continue;
              const pair = { a: { lon: a.lon, lat: a.lat, t }, b: { lon: b.lon, lat: b.lat, t: id }, d };
              // A station just across a strait can be closer than the next
              // usable beach. Only quote a crossing that can reach both PoPs.
              if (inland(pair.a) && inland(pair.b)) best = pair;
            }
      }
      return best;
    }
    // A second cable must not land at the weak spot, nor repeat an old one.
    useless(a, b, avoid) {
      const A = this.stationNear(a), B = this.stationNear(b);
      return (avoid && (A === avoid || B === avoid)) || !!(A && B && this.joined("c" + A.id, "c" + B.id));
    }
    stationNear(p) {
      return this.s.stations.find((c) => E.km(c, p) < 90) || null;
    }
    // Steps that bring our own network to one of these towns.
    ways(key, targets) {
      const held = targets.find((t) => this.pop(t) && this.tree(0).has("p" + t) && this.reachable(t));
      if (held !== undefined) return { at: held, steps: [] };
      const mine = Object.keys(this.s.pops).map(Number).filter((t) => this.tree(0).has("p" + t) && this.reachable(t));
      const near = targets.flatMap((t) => mine.filter((m) => this.towns[m].land === this.towns[t].land).map((m) => ({ t, km: E.km(this.towns[m], this.towns[t]) }))).sort((a, b) => a.km - b.km)[0];
      if (near) {
        if (this.pop(near.t)) return { at: near.t, steps: [this.joinStep(near.t, mine)] };
        const plan = this.planSeries([near.t]);
        return { at: near.t, steps: [{ id: "pop", text: this.towns[near.t].name + "に PoP を建てて線でつなぐ", price: plan.price, done: false, error: plan.list[0]?.line.error || "", plan, go: () => this.buildSeries(plan) > 0 }] };
      }
      const c = this.crossing(key, targets);
      if (!c) return { at: targets[0], steps: [], error: "海岸が見つかりません" };
      return this.passage(key, c, mine);
    }
    // From one beach to the other: two stations, the lines inland, the cable.
    passage(key, c, mine) {
      const keep = () => ((this.s.survey ||= {})[key] = c);
      const A = this.stationNear(c.a), B = this.stationNear(c.b), steps = [];
      if (!this.pop(c.a.t)) {
        const plan = this.planSeries([c.a.t]);
        steps.push({ id: "popA", text: this.towns[c.a.t].name + "に PoP を建てて線でつなぐ", price: plan.price, done: false, error: plan.list[0]?.line.error || "", plan, look: c.a, go: () => (keep(), this.buildSeries(plan) > 0) });
      } else if (!this.reachable(c.a.t)) steps.push(this.joinStep(c.a.t, mine));
      const shore = (id, side, there) => {
        const plan = there ? null : this.planStation(side);
        steps.push({ id, text: this.towns[side.t].name + "の海岸に陸揚局を建てる", price: plan?.price || 0, done: !!there, error: plan?.error || "", look: side, go: () => (keep(), !!this.buildStation(plan)) });
      };
      const haul = (id, side, there) => {
        const l = there && this.s.lines.find((v) => v.kind === "land" && [v.a, v.b].includes("c" + there.id));
        const p = this.pop(side.t), full = p && this.portsUsed(side.t) >= p.ports ? 800 * (p.ports - 4) : 0;
        const plan = l ? null : this.planLand("p" + side.t, there ? "c" + there.id : "c0", null, 1, there ? null : side);
        steps.push({ id, text: `陸揚局と${this.towns[side.t].name}の PoP を陸上回線で結ぶ`, price: (plan?.price || 0) + full, done: !!l, error: there && p ? plan?.error || "" : "wait", look: side, go: () => !!there && !!p && !plan?.error && (!full || this.upgradePop(side.t, "ports")) && !!this.buildLine(this.plan("p" + side.t, "c" + there.id)) });
      };
      shore("stationA", c.a, A);
      haul("haulA", c.a, A);
      shore("stationB", c.b, B);
      const cable = A && B && this.joined("c" + A.id, "c" + B.id);
      // Once both stations exist, quote the final route, including any
      // feed equipment that is already installed on this cable system.
      const sea = cable ? null : A && B ? this.planSea("c" + A.id, "c" + B.id) : this.sketch(c);
      steps.push({ id: "cable", text: "海底ケーブルを敷く　" + Math.round(cable ? cable.km : sea.km) + " km・" + (cable?.pairs ?? SEA_PAIRS) + " ペア", price: sea?.price || 0, done: !!cable, busy: !!cable && cable.phase !== "up", line: cable?.id, error: A && B ? sea?.error || "" : "wait", draft: true, look: c.b, go: (options = {}) => !!this.buildLine(this.plan("c" + A.id, "c" + B.id, options)) });
      const p = this.pop(c.b.t);
      steps.push({ id: "popB", text: this.towns[c.b.t].name + "に PoP を建てる", price: p ? 0 : this.popPrice(c.b.t) + (this.s.tech.bulk ? this.growPrice(c.b.t) : 0), done: !!p, error: "", look: c.b, go: () => (keep(), this.openPop(c.b.t)) });
      haul("haulB", c.b, B);
      return { at: c.b.t, steps, cross: c };
    }
    // The estimate of a cable before its stations stand.
    sketch(c) {
      const key = [c.a.lon, c.a.lat, c.b.lon, c.b.lat].join();
      if (this.sketched?.key === key) return this.sketched.plan;
      const line = this.earth.seaRoute(c.a, c.b);
      const km = line ? E.length(line) : E.km(c.a, c.b), repeaters = km > 300 ? Math.floor(km / 80) : 0;
      const plan = { km, pts: line || [c.a, c.b], price: round(round(km * SEA_PRICE[0] * (SEA_PAIRS > 2 ? 1.35 : 1)) + repeaters * 150 + (repeaters ? Math.ceil(km / 5000) * 6000 : 0)), error: line ? "" : "海底ケーブルを敷ける経路が見つかりません" };
      this.sketched = { key, plan };
      return plan;
    }
    // A cable between two stations, also one that runs over a branching unit.
    joined(a, b) {
      const seen = new Map([[a, null]]), queue = [a];
      while (queue.length) {
        const n = queue.shift();
        for (const l of this.s.lines) {
          if (l.kind !== "sea" || (l.a !== n && l.b !== n)) continue;
          const m = l.a === n ? l.b : l.a;
          if (m === b) return l;
          if (m[0] === "b" && !seen.has(m)) seen.set(m, l), queue.push(m);
        }
      }
      return null;
    }
    joinStep(t, mine) {
      const from = mine.filter((m) => m !== t && this.towns[m].land === this.towns[t].land).sort((a, b) => E.km(this.towns[a], this.towns[t]) - E.km(this.towns[b], this.towns[t]))[0];
      const twin = this.s.lines.find((l) => l.kind === "land" && [l.a, l.b].includes("p" + t) && [l.a, l.b].includes("p" + from));
      if (twin) return { id: "line", text: this.towns[t].name + "への線", price: 0, done: true, error: "", line: twin.id, go: () => false };
      // Cut off by a fault: nothing on this land is alive to join to.
      if (from === undefined) return { id: "line", text: this.towns[t].name + "への道が復旧するのを待つ", price: 0, done: false, error: "wait", look: this.towns[t], go: () => false };
      const plan = this.plan("p" + from, "p" + t);
      return { id: "line", text: this.towns[from].name + "と線でつなぐ", price: plan.price, done: false, error: plan.error, plan: { list: [{ t, from, line: plan }] }, look: this.towns[t], go: () => !!this.buildLine(plan) };
    }
    // How the towns of a country, or one island, can be reached: a list of
    // choices, each a list of steps. The first is the cheapest.
    choices(t) {
      if (this.dirty) this.compute();
      const place = this.towns[t], out = [];
      const finish = (v) => {
        v.steps = v.steps.filter(Boolean);
        v.price = v.steps.reduce((sum, s) => sum + (s.done ? 0 : s.price), 0);
        v.next = v.steps.find((s) => !s.done && s.error !== "wait") || null;
        v.done = v.steps.length > 0 && v.steps.every((s) => s.done && !s.busy);
        if (!v.error) out.push(v);
      };
      if (!place.country || place.village) {
        const { steps, at, error } = this.ways(place.village ? "v" + t : "c0", [t]);
        finish({ error, kind: steps.some((v) => v.id === "cable") ? "sea" : "land", at, steps, name: steps.some((v) => v.id === "cable") ? "海底ケーブル" : "陸の線", note: "" });
        if (place.village) for (const orbit of ["leo", "geo"]) finish(this.skyward(t, orbit));
        const some = out.some((v) => v.done);
        return some ? out : out.sort((a, b) => !!a.hidden - !!b.hidden || a.price - b.price);
      }
      const as = "n" + place.country;
      for (const hub of this.earth.exchanges) {
        const country = this.towns[hub].country;
        if (CONE.includes(as)) finish(this.agree("transit", "k", hub));
        if ((MEET[country] || []).includes(as)) finish(this.agree("ix", as, hub));
      }
      const { at } = this.ways("c" + place.country, this.earth.countries[place.country].towns);
      finish(this.agree("direct", as, at));
      const weight = (v) => (v.done ? -1 : 0) || v.price + 0.001 * this.dealFeeOf(v.kind);
      return out.sort((a, b) => weight(a) - weight(b));
    }
    dealFeeOf(kind) {
      return DEALS[kind].fee[0];
    }
    agree(kind, as, at) {
      const abroad = this.towns[at].country;
      const way = this.pop(at) && this.reachable(at) ? { steps: [] } : this.ways("c" + abroad, kind === "direct" ? this.earth.countries[abroad].towns : [at]);
      if (kind === "direct" && way.at !== undefined) at = way.at;
      const p = this.pop(at), d = this.s.deals.find((v) => v.kind === kind && v.as === as && v.at === at);
      const full = p && !d && this.portsUsed(at) >= p.ports ? 800 * (p.ports - 4) : 0;
      const wait = p ? "" : "wait", link = d ? "" : "wait";
      const steps = [
        ...way.steps,
        { id: "edge", text: this.towns[at].name + "に AS 境界ルーターを置く", price: p?.edge ? 0 : 3000, done: !!p?.edge, error: wait, go: () => this.upgradePop(at, "edge") },
        { id: "sign", text: this.asName(as) + "と契約（" + DEALS[kind].name + "）", price: d ? 0 : this.dealPrice(kind) + full, done: !!d, error: p?.edge ? "" : "wait", go: () => (!full || this.upgradePop(at, "ports")) && !!this.sign(kind, as, at) },
        { id: "session", text: "BGP で接続する", price: 0, done: !!d?.session, error: link, go: () => (this.setDeal(d.id, { session: true }), true) },
        { id: "out", text: "こちらの宛先を広告する（手紙の行き先）", price: 0, done: !!d?.out, error: d?.session ? "" : "wait", go: () => (this.setDeal(d.id, { out: 1 }), true) },
        { id: "in", text: "相手の広告を受け取る（プレゼントの帰り道）", price: 0, done: !!d?.in, error: d?.session ? "" : "wait", go: () => (this.setDeal(d.id, { in: true }), true) },
      ];
      return { kind, as, at, deal: d?.id, steps, name: DEALS[kind].name, note: DEALS[kind].note, fee: DEALS[kind].fee[0], cross: way.cross, error: way.error };
    }
    skyward(t, orbit) {
      const p = this.pop(t), spec = ORBIT[orbit], hub = this.earth.exchanges[0];
      const gate = Object.keys(this.s.pops).map(Number).find((id) => this.pop(id).gate && id !== t);
      const base = gate ?? (this.pop(hub) ? hub : 0);
      const have = this.s.lines.some((l) => l.kind === "sat" && l.orbit === orbit && l.a === "p" + t);
      const plan = this.planSat(t, orbit), hidden = orbit === "geo" && plan.sky < plan.hill;
      const g = this.pop(base), full = gate !== undefined && !have && this.portsUsed(plan.gate) >= this.pop(plan.gate).ports ? 800 * (this.pop(plan.gate).ports - 4) : 0;
      const blind = "山に隠れて静止衛星が見えません";
      return {
        kind: "sat", orbit, at: t, name: spec.name + "衛星", note: spec.note, fee: spec.fee, hidden,
        steps: [
          { id: "gate", text: this.towns[base].name + "に衛星の地上局を建てる", price: g.gate ? 0 : 5000, done: !!g.gate, error: hidden ? blind : "", go: () => this.upgradePop(base, "gate") },
          { id: "popB", text: this.towns[t].name + "に PoP を建てる", price: p ? 0 : this.popPrice(t) + (this.s.tech.bulk ? this.growPrice(t) : 0), done: !!p, error: hidden ? blind : "", go: () => this.openPop(t) },
          { id: "sat", text: spec.name + "衛星を契約", price: have ? 0 : spec.setup + full, done: have, error: hidden ? blind : p && gate !== undefined ? "" : "wait", go: () => (!full || this.upgradePop(plan.gate, "ports")) && !!this.buildSat(this.planSat(t, orbit)) },
        ],
      };
    }
    // An imminent landfall may be a much shorter starting point. Recheck
    // before committing to a new pair of stations, without cancelling any
    // existing survey or blocking manual construction on the other ship.
    nextLandfall() {
      return this.s.lines.find((l) => l.kind === "sea" && !l.off && !l.cut &&
        (l.phase === "test" || (l.phase === "lay" && (l.km - l.laid) / LAY_KMH + TEST_HOURS <= 48)));
    }
    // Where to go next: the most people for the money, home first.
    goal() {
      const pending = this.nextLandfall(), key = this.revision + ":" + (pending?.id ?? "");
      if (this.aim?.key === key) return this.aim.next;
      const open = new Map();
      for (const f of this.frontier(60)) {
        const t = this.towns[f.t], own = t.village || !t.country, group = own ? "t" + t.id : "c" + t.country;
        if (!open.has(group)) open.set(group, own ? t : this.towns[this.earth.countries[t.country].capital]);
      }
      let best = null;
      const land = [...open.values()].filter((t) => !t.country && !t.village);
      for (const town of land.length ? land.slice(0, 3) : open.values()) {
        const way = this.choices(town.id)[0];
        if (!way) continue;
        const score = (way.next ? way.price : 1e9) / Math.sqrt(this.people(town));
        if (!best || score < best.score) best = { town, way, score };
      }
      if (pending && best?.way.next && best.way.steps.some((v) => v.id === "cable" && !v.done) &&
          !best.way.steps.some((v) => v.id === "stationA" && v.done)) {
        best = { ...best, waitingFor: pending.id, way: { ...best.way, next: null } };
      }
      this.aim = { key, next: best };
      return best;
    }
    // A country is won as a whole, a village by itself.
    people(town) {
      return town.village || !town.country ? town.households : this.earth.countries[town.country].towns.reduce((a, t) => a + this.towns[t].households, 0);
    }
    advance(pick, t, all = false) {
      let n = 0;
      for (let guard = 0; guard < 16; guard++) {
        const v = this.choices(t).find((o) => o.kind === pick.kind && o.orbit === pick.orbit && o.at === pick.at);
        const step = v?.next;
        if (!step || step.error || !this.can(step.price) || !step.go()) break;
        n++;
        if (!all) break;
      }
      return n;
    }
    buildSeries(plan) {
      let n = 0;
      for (const v of plan.list) {
        if (!this.can(v.price)) break;
        if (this.portsUsed(v.from) >= this.pop(v.from).ports) this.pop(v.from).ports += 4;
        if (!this.openPop(v.t)) break;
        this.buildLine(v.line);
        n++;
      }
      return n;
    }
  }
  const passed = (ok, total) => total > 0 && ok >= total * GOAL - 1e-9 && ok / total >= GOAL;

  // Refuse anything that is not a world this version can continue.
  function restore(state) {
    try {
      const s = typeof state === "string" ? JSON.parse(state) : state;
      if (!s || s.v !== VERSION || s.earth !== E.VERSION || !Number.isSafeInteger(s.seed) || s.seed < 0) return null;
      const finite = (n) => typeof n === "number" && Number.isFinite(n);
      if (![s.t, s.clock, s.money, s.delivered, s.lost, s.nextId].every(finite) || s.money < 0 || s.delivered < 0) return null;
      const natural = (n) => Number.isSafeInteger(n) && n >= 0;
      if (!natural(s.near?.total) || !natural(s.near.linked) || s.near.linked > s.near.total) return null;
      if (s.regional !== undefined) {
        const r = s.regional;
        if (!r || ![r.direct, r.via, r.credit, s.exchangeCount ?? 0, s.exchangeEarned ?? 0].every(natural) ||
            r.direct + r.via > 4096 || r.credit > 14 || (s.exchangeCount ?? 0) > 4) return null;
      }
      const net = new Net(s), ids = new Set();
      const node = (n) => typeof n === "string" && (n[0] === "p" ? !!s.pops[n.slice(1)] && !!net.towns[n.slice(1)] : n[0] === "c" ? net.stations.has(Number(n.slice(1))) : n[0] === "b" && net.units.has(Number(n.slice(1))));
      const parcels = (list) => Array.isArray(list) && list.every((b) => Array.isArray(b) && finite(b[0]) && Number.isSafeInteger(b[1]) && b[1] > 0);
      for (const v of [...s.lines, ...s.stations, ...s.units, ...s.deals]) {
        if (!Number.isSafeInteger(v.id) || v.id >= s.nextId || ids.has(v.id)) return null;
        ids.add(v.id);
      }
      if (!s.pops[0] || !s.dcs[0] || !Object.keys(s.pops).every((t) => net.towns[t])) return null;
      for (const p of Object.values(s.pops)) if (![p.pon, p.bng, p.split, p.ports].every((v) => Number.isSafeInteger(v) && v >= 0 && v < 200) || !SPLIT[p.split]) return null;
      for (const l of s.lines) if (!node(l.a) || !node(l.b) || !finite(l.km) || l.km < 0 || !(net.lineCapacity(l) > 0) || !Array.isArray(l.pts) || l.pts.length < 2 || !l.pts.every((p) => finite(p.lon) && finite(p.lat))) return null;
      for (const d of s.deals) if (!DEALS[d.kind] || !s.pops[d.at] || !PORT[d.tier]) return null;
      for (const [t, dc] of Object.entries(s.dcs)) {
        if (!s.pops[t] || !dc.racks.length || dc.racks.length > DC_SLOTS) return null;
        for (const r of dc.racks) if (!good[r.job] || !Number.isSafeInteger(r.q) || r.q < 0 || !(r.gen >= 0 && r.gen <= 5)) return null;
        // Servers and parcels tell the same story, or somebody edited it.
        for (const g of GOODS) {
          const q = dc.racks.filter((r) => r.job === g.id).reduce((a, r) => a + r.q, 0);
          const n = Object.entries(s.work).filter(([k]) => k.endsWith(":" + g.id + ":" + t)).reduce((a, [, w]) => a + count(w.make), 0);
          if (q !== n) return null;
        }
      }
      if (!Object.values(s.hold).every(parcels) || !Object.values(s.work).every((w) => parcels(w.make) && parcels(w.send) && parcels(w.fly))) return null;
      for (const ship of s.ships) if (ship.job && !net.lines.has(ship.job.line)) return null;
      // Old PoPs used to buy address blocks. Their PON/BNG investments
      // survive the migration, but a later save should carry no IP quota.
      for (const p of Object.values(s.pops)) delete p.pool;
      return net;
    } catch {
      return null;
    }
  }
  return {
    VERSION, DT, REWARD, RATE, PER_HOME, PACE, EVE_PACE, GOODS, LAND, SEA, SEA_PAIRS, PORT, ORBIT, SPLIT, DEALS, TECH, CONE, MEET, GOAL, DC_SLOTS, LIGHT, STEEP, SMALL,
    Net, fresh, restore, share, bgp, match, shortest, portion, written, hourOf, passed, asn, good, count,
    create: (seed, options) => new Net(fresh(seed, options)),
  };
})();
if (typeof module !== "undefined") module.exports = World;
