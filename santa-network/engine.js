// The simulation is independent of rendering and runs in fixed 50 ms steps.
const Network = (() => {
  "use strict";
  const hw = typeof module !== "undefined" ? require("./equipment.js") : Equipment;
  const { devices, portLimit } = hw;
  const local = typeof module !== "undefined" ? require("./settlements.js") : Settlements;
  const land = typeof module !== "undefined" ? require("./land.js") : Land;
  const { dice, rise } = land;
  const TECH = [
    ["ファイアウォール", 1994, 80, "大量の手紙（DoS）", "brick-wall"],
    ["TLS", 1999, 140, "手紙の盗み見", "lock-keyhole"],
    ["SHA-256", 2002, 240, "荷物のすり替え", "fingerprint"],
    ["DNSSEC", 2005, 360, "偽の宛先情報", "globe"],
    ["DDoS対策", 2006, 550, "大量通信による混雑", "shield-check"],
  ];
  const HAZARDS = ["大量の手紙（DoS）", "手紙の盗み見", "荷物のすり替え", "偽の DNS 応答", "大量通信（DDoS）"];
  // Names and years identify the documents behind each game mechanic.
  // The model forwards service requests, never real IP packets.
  const ROUTING = [
    ["OSPF", 1989, 75, "道が2本以上あるときは、混んでいる回線やルーターを避けて通り道を選びます。", "route"],
    [
      "BGP-4",
      1994,
      160,
      "通信会社どうしで「ここを通れば届く」と情報を教え合います。IXやトランジット、ほかの会社の PoP を使った配達ができるようになります。",
      "network",
    ],
    ["DiffServ", 1998, 250, "出してから20秒以上たった手紙を、ルーターの待ち列で優先的に通します。", "list-ordered"],
    ["高速迂回", 2008, 400, "線を外したとき、同じサンタへ別の道があれば、荷物をなくさずに回り道して届けます。", "split"],
  ];
  // How the work itself is done. Neither is a protocol, so neither has a year.
  // The columns are those of TECH and ROUTING.
  const WORKS = [
    ["AUTO配線", 0, 240, "設備を置くと、近くの接続先まで自動で線を引きます。", "auto"],
    [
      "上書き建設",
      0,
      380,
      "家の上にも設備を建てられます。家は取り壊され、家族は同じ町の別の場所に引っ越します。",
      "rebuild",
    ],
  ];
  // From a customer of a provider to a provider. The contract lends two sites
  // of another company. This one allows sites of one's own, in any town.
  const BUSINESS = [
    [
      "ISPになる",
      0,
      220,
      "自分でインターネット接続サービスを提供し、各地域に自社の接続拠点（PoP）を設置できるようになります。",
      "route",
    ],
  ];
  // Every site a player builds belongs to this one company, and both sites
  // of the contract belong to the company that owns the first number.
  const OWN_AS = 100,
    CONTRACT_AS = 0;
  // What automatic wiring plugs each part into, the best match first.
  const PLUGS = {
    splitter: ["olt"],
    radio: ["router", "isp", "olt", "splitter", "switch"],
    santa: ["router", "switch"],
    switch: ["router", "isp"],
    dns: ["router", "isp", "switch"],
    olt: ["isp"],
    router: ["santa", "isp", "switch"],
    isp: ["router", "isp"],
    transit: ["isp"],
  };
  // A young town is small enough that every house is a decision. Saves from
  // before this limit keep their eight houses per district.
  const BRIDGE = (width) => (width > 30 ? 4 : 2),
    // Metres of climb per unit of map that count as steep, and how many
    // steep units cost one point more.
    STEEP = 0.7,
    DIG = 30,
    // Antennas stand on a mast, and under the roof of a house.
    MAST = 26,
    ROOF = 6;
  const HOMES_PER_AREA = 4,
    CROWDED = 8,
    LEGACY_HOMES = 8,
    // At twelve homes, repeat orders stop slowing down. Further arrivals
    // have a separate delivery target and minimum interval (see growth).
    PACE = 12,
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
  // Saves index equipment by the order of opening. Geography is indexed
  // separately, so a player can go west before east without moving a LAN.
  function tileAt(x, y) {
    const r = Math.max(Math.abs(x), Math.abs(y));
    if (!r) return 0;
    const start = (2 * r - 1) ** 2;
    if (y === -r) return start + 7 * r + x - 1;
    if (x === r) return start + r + y - 1;
    if (y === r) return start + 3 * r - x - 1;
    return start + 5 * r - y - 1;
  }
  function adjacent(tile) {
    const c = region(tile), x = (c.x - 600) / AREA_W, y = (c.y - 400) / AREA_H;
    return [tileAt(x - 1, y), tileAt(x, y - 1), tileAt(x + 1, y), tileAt(x, y + 1)];
  }
  function validPlots(s) {
    if (s.plots === undefined) return s.regions <= s.nodes.length;
    if (!Array.isArray(s.plots) || s.plots.length !== s.regions || s.plots[0] !== 0) return false;
    const seen = new Set();
    for (const id of s.plots) {
      if (!Number.isSafeInteger(id) || id < 0 || id > (2 * s.regions + 1) ** 2 || seen.has(id)) return false;
      if (id && !adjacent(id).some((other) => seen.has(other))) return false;
      seen.add(id);
    }
    return true;
  }
  // The first town is flat and is where wiring is learned. Towns outside have
  // a ridge. The seed alone decides where, so opening the towns in another
  // order changes nothing.
  function ridges(seed, index, attempt = 0) {
    if (seed === undefined || !index) return [];
    const a = region(index),
      roll = dice(seed * 7919 + index + attempt * 104729),
      level = index % 2 === 0;
    return [
      {
        x: Math.round(a.x + (level ? -40 + roll() * 130 : 105 + roll() * 90)),
        y: Math.round(a.y + (level ? -20 + roll() * 70 : -60 + roll() * 120)),
        turn: (level ? 0 : Math.PI / 2) + (roll() - 0.5) * 0.7,
        long: 175 + Math.round(roll() * 55),
        wide: 44 + Math.round(roll() * 14),
        height: 100 + Math.round(roll() * 7) * 10,
      },
    ];
  }
  // Santa, his router and the first house stand in the same places in every
  // world. The water goes round them, and round the mountains.
  const STARTERS = [
    { x: 400, y: 315 },
    { x: 600, y: 427 },
    { x: 800, y: 350 },
  ];
  const plot = (index) => ({ ...region(index), w: AREA_W, h: AREA_H });
  // The river goes round the ridges of the first towns. Further out the river
  // was there first, and a ridge stands where it leaves room, if anywhere.
  function ridgeOf(seed, index, country) {
    if (index < PACE / HOMES_PER_AREA) return ridges(seed, index);
    for (let attempt = 0; attempt < 8; attempt++) {
      const [h] = ridges(seed, index, attempt),
        c = Math.cos(h.turn),
        d = Math.sin(h.turn);
      const free = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5].every((u) =>
        [-1.7, 0, 1.7].every((v) => !country.wet({ x: h.x + u * h.long * c - v * h.wide * d, y: h.y + u * h.long * d + v * h.wide * c }, 24)),
      );
      if (free) return [h];
    }
    return [];
  }
  function countryOf(seed, turn) {
    const near = Array.from({ length: PACE / HOMES_PER_AREA }, (_, i) => i);
    return land.create(seed ?? 1, turn, {
      keep: STARTERS,
      ridges: near.flatMap((i) => ridges(seed, i)),
      towns: near.map(plot),
      grid: { x: 600 - AREA_W / 2, y: 400 - AREA_H / 2, w: AREA_W, h: AREA_H },
    });
  }
  const crossing = (a, b, p, q) => {
    const side = (o, m, n) => (m.x - o.x) * (n.y - o.y) - (m.y - o.y) * (n.x - o.x);
    return side(a, b, p) > 0 !== side(a, b, q) > 0 && side(p, q, a) > 0 !== side(p, q, b) > 0;
  };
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
    link: 10,
  };
  const REWARD = 10;
  // Carrying more costs less apiece, so a larger town pays less for each
  // present. All of it together still grows with every house.
  const tariff = (homes) => Math.max(4, Math.round(REWARD * Math.sqrt(12 / Math.max(12, homes))));
  // The player first builds a working network by hand, three houses and two
  // Santas. It becomes the town in which the night begins.
  const FIRST_HOMES = 3,
    ALLOWANCE = 100;
  // One campaign is Christmas Eve, 18:00 to 06:00. A gift is chosen on the way.
  const NIGHT = 480,
    GIFT_TIMES = [160, 320],
    HOME_GAP = 24;
  // Everybody is online at the same time around midnight and before dawn.
  const RUSH = [
    [210, 260],
    [390, 455],
  ];
  const FIRST_RISK = 126,
    RISK_GAP = 78,
    LOSS_INTERVAL = 3;
  // Presents delivered by dawn, less what the reputation lost.
  const RANKS = [440, 310, 200];
  const FLOOD_TIME = 14,
    FLOOD_GAP = 0.3;
  const LATE = 35,
    // A letter this old means that something is overloaded: nobody moves in
    // until it is cleared, well before the first family complains.
    SLOW = 22,
    TIMEOUT = 62,
    RATE_WINDOW = 30;
  const ISP_FEE = 100;
  // A queue counts as a jam once a real letter has waited this long in it,
  // and is over when nobody has waited for a while.
  const JAM = 3,
    JAM_CALM = 3,
    LOOK = 0.5;
  const OPS = 160;
  // Compensation for a family that has to move out of the way.
  const MOVING_FEE = 40;
  const X = 1200,
    Y = 800,
    DT = 0.05;
  // Events at an exact second finish the preceding sample. This prevents
  // the last point from jumping to zero at every whole-second boundary.
  const sampleSecond = (t) => Math.max(0, Math.ceil(t - 1e-7) - 1);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const point = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const other = (e, id) => (e.a === id ? e.b : e.a);
  const capacity = (e) =>
    e.medium === "radio"
      ? 1
      : [1, 2, 4, 8][e.level] * ({ fiber: 4, trunk: 2, transit: 4, peer: 2 }[e.medium] || 1);
  // A message travels as an ordered burst of IP packets. Header and
  // payload sizes are bytes. Bandwidth is in bits per simulated second.
  // Everybody in a cell takes turns on the same air, in both directions. A
  // house near its edge needs a sturdier coding, which takes twice as long.
  const radioRate = (site) => 128000 * 2 ** site.level;
  const bandwidth = (e) =>
    e.medium === "radio" ? radioRate(e) / (e.len > hw.radioRange(e) * 0.7 ? 2 : 1) : 256000 * capacity(e);
  function packets(job, gift) {
    let bytes = gift ? (job === "game" ? 5600 : 2800) : 384;
    const frames = [];
    for (; bytes > 0; bytes -= 1400) frames.push(Math.min(bytes, 1400) + 40);
    return frames;
  }
  const wireBytes = (frames) => frames.reduce((sum, bytes) => sum + bytes, 0);
  const service = (n) => {
    const base = n.kind === "santa" ? 1.1 : (devices[n.kind]?.seconds ?? 0);
    const inspection = n.kind === "firewall" ? { monitor: 0.5, limit: 1, block: 1.6 }[n.filterMode] : 1;
    return (base * inspection * (n.kind === "firewall" && n.optimized ? 0.5 : 1)) / 1.65 ** n.level;
  };
  const queueLimit = (n) => (n.kind === "santa" ? 4 : 5) + n.level * 2;
  // A Santa and its router may sit closer than two Santas, which leaves a
  // straight diagonal between them. Other pairs keep room for their labels.
  const clearance = (a, b) => {
    const santas = Number(a === "santa") + Number(b === "santa");
    return !santas ? 103 : santas === 1 && (a === "router" || b === "router") ? 110 : 121;
  };
  const upgradeCost = (n) =>
    (({ santa: 75, router: 55, link: 35 })[n.kind] ?? Math.ceil(COST[n.kind] / 10) * 5) * (n.level + 1);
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
  function empty(sandbox = false) {
    return {
      version: 3,
      networkModel: 3,
      perTown: HOMES_PER_AREA,
      earned: 0,
      responseTime: 0,
      junk: [],
      junkId: 1,
      filtered: 0,
      served: 0,
      gains: [],
      gifts: 0,
      gift: null,
      doubleUntil: 0,
      shield: 0,
      cleared: false,
      spares: { router: 0, santa: 0 },
      // Until the first network works the night has not begun: no attacks, no
      // losses of reputation. "dusk" is the moment it does.
      guide: false,
      dusk: 0,
      clockOffset: 0,
      grown: 0,
      regions: 1,
      discovered: {},
      outside: null,
      routing: 0,
      works: 0,
      business: 0,
      autoWire: true,
      // Families that made room for equipment. Old records still name them.
      gone: [],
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
      nextRisk: FIRST_RISK,
      risk: 0,
      consoleIntroduced: false,
      attack: null,
      // After a flood the letters it held up are still on their way.
      wake: null,
      raids: 0,
      // The raid during which the player chose a speed of their own.
      brisk: 0,
      leaks: 0,
      jams: [],
      faults: [],
      ops: [],
      log: [],
      queries: 0,
      cacheHits: 0,
    };
  }
  function assignEndpoint(n, nodes) {
    n.lan = hw.lanFor(n);
    const used = new Set(nodes.filter((v) => v !== n && v.lan === n.lan).map((v) => v.host));
    n.host = n.kind === "home" ? 128 : 2;
    while (used.has(n.host)) n.host++;
  }
  // Older towns gave every site a company of its own, and keep them: the
  // routes in such a save depend on it. New sites join the player's company.
  function legacyISP(n, providers) {
    n.asIndex = providers.has(n.region) ? -n.id : n.region;
  }
  function provider(n) {
    return n.kind === "isp" || n.kind === "transit" ? hw.area(n) : null;
  }
  class Game {
    constructor(state) {
      this.s = state || empty();
      this.s.market ??= local.fresh();
      this.s.plots ??= Array.from({ length: this.s.regions }, (_, i) => i);
      // Old saves retain all purchases and the equipment already available.
      if (!this.s.discovered) {
        this.s.discovered = {};
        if (this.s.delivered >= 6)
          for (const k of [...Object.keys(devices), "specialization", "research"]) this.s.discovered[k] = true;
      }
      // Fields added after the first v3 saves. Older rewards were all equal.
      this.s.earned ??= this.s.delivered * REWARD;
      this.s.gains ??= this.s.recent?.map(() => REWARD) ?? [];
      this.s.junk ??= [];
      this.s.junkId ??= 1;
      this.s.spares ??= { router: 0, santa: 0 };
      for (const k of ["responseTime", "filtered", "served", "gifts", "doubleUntil", "shield", "dusk"])
        this.s[k] ??= 0;
      this.s.guide ??= false;
      // A saved five-minute night keeps its position on the new clock. Do
      // not change simulation time: attacks and in-flight letters
      // are timestamped against that clock.
      if (this.s.clockOffset === undefined) {
        const elapsed = Math.min(300, Math.max(0, this.s.time - this.s.dusk));
        this.s.clockOffset = this.night ? (elapsed * (NIGHT - 300)) / 300 : 0;
      }
      this.s.works ??= 0;
      // Whoever could already build sites keeps that right.
      this.s.business ??= this.s.discovered.isp ? 1 : 0;
      // Version 3 also sold a second business upgrade. Retire only that
      // entitlement, preserving the player's balance and ISP status.
      if (this.s.business === 2 || this.s.sandbox) this.s.business = BUSINESS.length;
      this.s.wake ??= null;
      for (const k of ["brisk", "leaks"]) this.s[k] ??= 0;
      this.s.raids ??= (this.s.incidents || 0) + (this.s.blocked || 0);
      for (const k of ["jams", "faults", "ops"]) this.s[k] ??= [];
      this.s.autoWire ??= true;
      this.s.gone ??= [];
      this.s.grown ??= this.s.delivered;
      if (this.s.delivered >= 3 && !this.s.guide) this.s.discovered.build = true;
      this.s.gift ??= null;
      this.s.cleared ??= false;
      this.s.rings ??= 0;
      this.s.recent ??= [];
      // Older v3 saves can continue. Do not fabricate samples for time
      // before recording started in that game.
      this.s.history ??= [];
      this.s.attack ??= null;
      this.s.log ??= [];
      this.s.queries ??= 0;
      this.s.cacheHits ??= 0;
      this.s.historyFrom ??= sampleSecond(this.s.time);
      this.s.ground ??= this.dryGround();
      this.reindex();
      if (!this.s.sandbox && this.homes().length >= 6) this.s.discovered.radio = true;
    }
    get market() {
      return (this.development ??= new local.Market(this, Network));
    }
    areas() {
      if (this.districts?.length !== this.s.regions)
        this.districts = this.s.plots.map((tile, index) => ({ ...region(tile), index }));
      return this.districts;
    }
    // ---- the ground
    get country() {
      return (this.scenery ??= countryOf(this.s.seed, this.s.ground));
    }
    // Every seed has many courses for its river. A town from before the river
    // moved takes the first one that leaves all of its houses dry.
    dryGround() {
      const { nodes, seed } = this.s;
      if (nodes.length <= STARTERS.length) return 0;
      let best = 0,
        least = Infinity;
      for (let turn = 0; turn < 40 && least; turn++) {
        const country = countryOf(seed, turn),
          drowned = nodes.filter((n) => country.wet(n, 24)).length;
        if (drowned < least) (least = drowned), (best = turn);
      }
      return best;
    }
    land(index) {
      return this.landAt(this.s.plots[index] ?? index);
    }
    landAt(index) {
      this.lands ??= [];
      return (this.lands[index] ??= {
        hills: this.s.seed === undefined ? [] : ridgeOf(this.s.seed, index, this.country),
        rivers: this.s.seed === undefined ? [] : this.country.within(plot(index)),
      });
    }
    // Water that a house or a station would stand in.
    inWater(p, kind) {
      return this.s.seed !== undefined && this.country.wet(p, kind === "home" || kind === "santa" ? 30 : 22);
    }
    ground(p) {
      if (this.s.seed === undefined) return 0;
      let m = 0;
      for (const a of this.areas()) {
        if (Math.abs(a.x - p.x) > AREA_W || Math.abs(a.y - p.y) > AREA_H) continue;
        for (const h of this.land(a.index).hills) m += rise(h, p);
      }
      return m;
    }
    // A ridge between the mast and the roof stops the signal, however near
    // the two are. From the top of the ridge both sides are in view.
    obstruction(site, home, first = false) {
      if (this.s.seed === undefined || site.region !== home.region || !this.land(site.region).hills.length) return null;
      const from = this.ground(site) + MAST,
        to = this.ground(home) + ROOF,
        n = Math.ceil(dist(site, home) / 12);
      let peak = null;
      for (let i = 1; i < n; i++) {
        const p = point(site, home, i / n),
          ground = this.ground(p),
          beam = from + ((to - from) * i) / n;
        if (ground > beam && (!peak || ground - beam > peak.gap)) {
          peak = { ...p, ground, beam, gap: ground - beam };
          if (first) break;
        }
      }
      return peak;
    }
    shaded(site, home) {
      return !!this.obstruction(site, home, true);
    }
    // What the ground adds to a cable that really runs along this path.
    groundwork(path, marks = null) {
      const out = { bridges: 0, steep: 0, price: 0 };
      if (this.s.seed === undefined || !path) return out;
      const xs = path.map((p) => p.x),
        ys = path.map((p) => p.y);
      const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const rivers = this.areas()
        .filter((a) => a.x + AREA_W > x1 && a.x - AREA_W < x2 && a.y + AREA_H > y1 && a.y - AREA_H < y2)
        .flatMap((a) => this.land(a.index).rivers);
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i],
          d = dist(a, b);
        for (const { width, lake, path: water } of rivers)
          for (let j = 1; j < water.length; j++)
            // A cable goes into a lake and out again, which is one crossing.
            if (crossing(a, b, water[j - 1], water[j])) {
              out.bridges += lake ? 0.5 : 1;
              out.price += BRIDGE(width);
              if (marks) {
                const p = water[j - 1], q = water[j];
                const side = (v) => (q.x - p.x) * (v.y - p.y) - (q.y - p.y) * (v.x - p.x);
                marks.push({ kind: "bridge", ...point(a, b, side(a) / (side(a) - side(b))) });
              }
            }
        const n = Math.ceil(d / 15);
        let last = this.ground(a);
        for (let k = 1; k <= n; k++) {
          const next = this.ground(point(a, b, k / n));
          if ((Math.abs(next - last) * n) / d > STEEP) {
            out.steep += d / n;
            if (marks) marks.push({ kind: "steep", a: point(a, b, (k - 1) / n), b: point(a, b, k / n) });
          }
          last = next;
        }
      }
      out.bridges = Math.ceil(out.bridges);
      out.steep = Math.round(out.steep);
      out.price += Math.ceil(out.steep / DIG);
      return out;
    }
    regionAt(p) {
      return this.areas().find((a) => Math.abs(p.x - a.x) < AREA_W / 2 && Math.abs(p.y - a.y) < AREA_H / 2);
    }
    nextPlot() {
      const held = new Set(this.s.plots);
      let tile = 0;
      while (held.has(tile)) tile++;
      return tile;
    }
    openRegion(tile = this.nextPlot()) {
      if (!Number.isSafeInteger(tile) || tile < 1 || this.s.plots.includes(tile) ||
          !adjacent(tile).some((v) => this.s.plots.includes(v))) return null;
      const area = { ...region(tile), index: this.s.regions++ };
      this.s.plots.push(tile);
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
      const path = [];
      let at = home.id;
      for (const id of route) {
        const e = this.links.get(id);
        if (!e || (e.a !== at && e.b !== at)) return [];
        at = other(e, at);
        const area = provider(this.nodes.get(at));
        if (area !== null && path.at(-1) !== area) path.push(area);
      }
      return path;
    }
    reindex() {
      this.radios = this.s.nodes.filter((n) => n.kind === "radio");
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
      // Materialize only completed hops. Rewiring, removal or a later retry
      // cannot change what a player read in an earlier event.
      if (o.trace?.length) entry.hops = o.trace.slice();
      if (o.resolution) entry.resolution = { ...o.resolution };
      if (o.secure !== undefined) entry.secure = o.secure;
      if (o.flight) entry.active = { ...o.flight, received: o.received };
      if (o.dst && this.nodes.has(o.dst)) {
        entry.clientIP = this.address(this.nodes.get(o.home));
        entry.serverIP = this.address(this.nodes.get(o.dst));
      }
      if (type === "sent" || type === "resent") {
        const frames = packets(this.nodes.get(o.home).job, o.gift);
        entry.frames = frames.length;
        entry.bytes = wireBytes(frames);
      }
      traffic.push(entry);
      if (traffic.length > 500) traffic.shift();
      this.event(type, {
        ...entry,
        id: o.home,
        ...(type === "delivered" ? { route: o.route, gain: o.gain, age: o.age } : {}),
      });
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
    // What happened to the network itself and what was done about it: plain
    // facts with the part they are about. The log and the panels write them out.
    op(type, data = {}) {
      const { ops, time } = this.s;
      ops.push({ no: (ops.at(-1)?.no ?? 0) + 1, time, type, ...data });
      if (ops.length > OPS) ops.shift();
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
        order.lookup = { id, hit, started: this.s.time, until: this.s.time + seconds };
        return false;
      }
      const { id, hit, until } = order.lookup;
      if (this.s.time < until) return false;
      // Only completed lookups belong to the request, and old saves
      // without a start time cannot supply a measured duration.
      if (order.lookup.started !== undefined) {
        const ms = Math.round((this.s.time - order.lookup.started) * 1000);
        order.resolution = { id, hit, ms };
      }
      this.s.queries++;
      if (hit) this.s.cacheHits++;
      else if (id) this.nodes.get(id).cache[home.job] = this.s.time + 30;
      if (!hit) this.harm(3, home.id);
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
    // Presents per second of game time over the last half minute. Buying
    // something never lowers it, and pausing does not either.
    pps() {
      return this.s.recent.length / Math.min(RATE_WINDOW, Math.max(1, this.s.time));
    }
    rate() {
      const span = Math.min(RATE_WINDOW, Math.max(1, this.s.time));
      return this.s.gains.reduce((sum, v) => sum + v, 0) / span;
    }
    // The first Santa and router can be taken down as well. Their
    // replacements are free, so the map can never be left without them.
    price(kind) {
      return this.s.spares[kind] > 0 ? 0 : COST[kind] || 0;
    }
    get perTown() {
      return this.s.perTown ?? LEGACY_HOMES;
    }
    get night() {
      return !this.s.sandbox && !this.s.guide && this.s.perTown !== undefined;
    }
    // The night is over and the town looks after itself. What it earns goes
    // on into the network of the whole planet.
    get calm() {
      return this.s.cleared && this.night;
    }
    // Seconds since 18:00.
    get clock() {
      return this.s.guide ? 0 : this.s.time - this.s.dusk + this.s.clockOffset;
    }
    averageResponse() {
      return this.s.delivered ? this.s.responseTime / this.s.delivered : 0;
    }
    unlocked(feature) {
      return (
        !this.s.opening &&
        (this.s.sandbox ||
          this.s.discovered[feature] === true ||
          (feature === "build" && this.s.spares.router + this.s.spares.santa > 0) ||
          (feature === "specialization" && this.s.spares.santa > 0))
      );
    }
    // A tip is a topic for the advisor, shown one at a time.
    discover(kind, tip) {
      if (this.s.sandbox || this.s.discovered[kind]) return;
      this.s.discovered[kind] = true;
      if (tip) this.event("tip", { topic: tip });
    }
    checkPorts(n) {
      // Two houses on one OLT are enough to see why ports run out.
      if (n.kind === "olt" && this.neighbors(n).filter((e) => e.medium === "fiber").length > 1) this.discover("splitter");
      if (n.kind !== "router" || this.s.sandbox || this.s.guide) return;
      if (portLimit(n) - this.neighbors(n).length <= 1) this.discover("switch", "switch");
    }
    spendable() {
      return Math.max(0, this.s.points - this.keptFor(this.ispWires()));
    }
    // Moving the line of a wired house is free, so nothing is kept for that.
    keptFor(wires) {
      return wires.filter(([a]) => a.kind !== "home" || !this.parent(a)).length * COST.link;
    }
    canPay(cost, forISP = false) {
      return this.s.sandbox || (forISP ? this.s.points : this.spendable()) >= cost;
    }
    // Whether a line between two parts makes a suggested one unnecessary: it
    // is that line, or the last piece of a way round by other equipment.
    completes([x, y], a, b) {
      if ((a === x && b === y) || (a === y && b === x)) return true;
      if (x.kind === "home" || a.kind === "home" || b.kind === "home") return false;
      const at = (n, goal) => this.reaches(n, (v) => v === goal);
      return (at(a, x) && at(b, y)) || (at(b, x) && at(a, y));
    }
    // What may be spent on this one line. A suggested line may use everything,
    // and so may one that brings the first family abroad to a Santa.
    budgetFor(a, b) {
      const wires = this.ispWires();
      if (!wires.length || wires.some((w) => this.completes(w, a, b))) return this.s.points;
      const [home, peer] = a.kind === "home" ? [a, b] : [b, a];
      if (home.id !== this.s.outside.home) return this.spendable();
      if (this.reaches(peer, (n) => n.kind === "santa" && n.job === home.job)) return this.s.points;
      return Math.max(0, this.s.points - this.keptFor(wires.filter(([v]) => v !== home)));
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
    address(n) {
      return n.lan === undefined ? "—" : hw.subnet(n) + n.host;
    }
    // Addresses follow the town, so only the last number can be chosen.
    addressError(n, host) {
      if (n?.host === undefined || this.nodes.get(n.id) !== n) return "ここの IP は変えられません";
      if (!Number.isInteger(host)) return "数字を入れてください";
      if (host < 2 || host > 254) return "2 〜 254 の数字を入力してください";
      const owner = this.s.nodes.find((v) => v !== n && v.lan === n.lan && v.host === host);
      return owner ? (owner.kind === "home" ? "家 " : "サンタ ") + owner.id + " が使っています" : "";
    }
    setAddress(n, host) {
      if (this.addressError(n, host) || this.s.ended) return false;
      this.readdress(n, () => {
        n.host = host;
        n.fixed = true;
      });
      return true;
    }
    autoAddress(n) {
      if (n?.host === undefined || this.nodes.get(n.id) !== n || this.s.ended) return false;
      this.readdress(n, () => {
        delete n.fixed;
        assignEndpoint(n, this.s.nodes);
      });
      return true;
    }
    readdress(n, change) {
      const before = n.host;
      change();
      if (n.host === before) return;
      // A name now leads elsewhere: resolvers have to ask again.
      if (n.kind === "santa") for (const v of this.s.nodes) if (v.kind === "dns") v.cache[n.job] = 0;
      this.op("act", { code: "address", part: n.id, a: before, b: n.host });
      this.revision++;
    }
    placeError(kind, x, y, moving = null) {
      if (!moving && hw.device({ kind }) && kind !== "router" && !hw.allowed(this.s, kind)) return this.lockError(kind);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return "地図の内側に置いてください";
      if (!moving && !this.canPay(this.price(kind))) return "お金が足りません";
      const area = this.regionAt({ x, y });
      if (!area || Math.abs(x - area.x) > AREA_W / 2 - 32 || Math.abs(y - area.y) > AREA_H / 2 - 50)
        return "町の内側に置いてください";
      if (moving && area.index !== moving.region) return "移動できるのは同じ町の中だけです";
      if (this.inWater({ x, y }, kind)) return "水の上には置けません";
      if (this.s.nodes.some((n) => n !== moving && dist(n, { x, y }) < clearance(kind, n.kind)))
        return "ほかの設備から少し離してください";
      if (
        this.s.links.some(
          (e) =>
            e.medium !== "radio" &&
            e.a !== moving?.id &&
            e.b !== moving?.id &&
            pathDistance({ x, y }, this.path(e)) < (kind === "santa" ? 49 : 39),
        )
      )
        return "回線から少し離してください";
      return "";
    }
    lockError(kind) {
      if (kind === "ix") return "他社と相互接続すると、IX が自動で開通します";
      return kind === "isp" ? "「ISPになる」を研究すると、自社の PoP を置けます" : "この設備はまだ使えません";
    }
    add(kind, x, y, job, initial = false) {
      if (!hw.device({ kind }) && (!["home", "santa"].includes(kind) || !["toy", "game"].includes(job)))
        return null;
      if (!initial && this.placeError(kind, x, y)) return null;
      const spare = !initial && this.s.spares[kind] > 0;
      const n = this.insertNode(kind, x, y, job, initial ? 0 : this.price(kind));
      if (spare) {
        this.s.spares[kind]--;
        n.starter = true;
      }
      if (kind === "home" && this.radios.length) this.joinRadio(n);
      return n;
    }
    // A firewall is a box in the middle of a cable, and so is a splitter in
    // a fibre. Dropping one on a line cuts that line in two and keeps its
    // upgrades on both halves.
    spliceTarget(kind, p, reach = 34) {
      if (kind !== "firewall" && kind !== "splitter") return null;
      let best = null,
        nearest = reach;
      for (const e of this.s.links) {
        if (e.medium === "radio") continue;
        const ends = [this.nodes.get(e.a), this.nodes.get(e.b)];
        if (ends.some((n) => hw.pairError({ kind, region: n.region }, n)) || ends[0].region !== ends[1].region)
          continue;
        const d = pathDistance(p, this.path(e));
        if (d < nearest) {
          best = e;
          nearest = d;
        }
      }
      return best;
    }
    spliceError(kind, e, x, y) {
      const cost = this.price(kind) + COST.link;
      if (!hw.allowed(this.s, kind)) return this.lockError(kind);
      if (!this.canPay(cost)) return "お金が足りません";
      const ends = [e.a, e.b].map((id) => this.nodes.get(id));
      if (this.s.nodes.some((n) => dist(n, { x, y }) < (ends.includes(n) ? 80 : 95)))
        return "設備から少し離れた線の上に置いてください";
      if (this.inWater({ x, y }, kind)) return "水の上には置けません";
      return this.regionAt({ x, y })?.index === ends[0].region ? "" : "町の内側に置いてください";
    }
    splice(kind, e, x, y) {
      if (this.links.get(e?.id) !== e || this.spliceError(kind, e, x, y)) return null;
      const a = this.nodes.get(e.a),
        b = this.nodes.get(e.b);
      const n = this.insertNode(kind, x, y, null, this.price(kind));
      const { level, spent } = e;
      this.s.links = this.s.links.filter((v) => v !== e);
      this.reindex();
      const first = this.connect(a, n, undefined, true),
        second = this.connect(n, b, undefined, true);
      this.pay(COST.link);
      Object.assign(first, { level, spent });
      Object.assign(second, { level, spent: COST.link });
      this.revision++;
      if (kind === "firewall") this.op("act", { code: "wall", part: n.id });
      this.dropStrayJunk();
      for (const o of this.s.orders)
        if (o.route.includes(e.id) && !this.reroute(o)) this.retry(o, false);
      this.refreshDefense();
      return n;
    }
    // A part put on top of another takes its place and its cables. What the
    // new part cannot hold, by kind or by the number of its ports, comes off.
    // "mover" is a part that already stands somewhere and brings its own.
    coverTarget(p, reach = 36) {
      let best = null;
      for (const n of this.s.nodes) {
        const d = dist(n, p);
        // Where houses may go, their garden counts as well.
        const near = n.kind === "home" && this.s.works >= 2 ? reach * 1.7 : reach;
        if (d < near && (!best || d < dist(best, p))) best = n;
      }
      return best;
    }
    evictError(n) {
      const t = this.s.outside;
      if (this.s.works < 2) return "家の上には建てられません。研究の「上書き建設」で建てられるようになります";
      if (this.s.guide || this.s.opening || this.s.ended) return "いまは家を動かせません";
      if (this.teachingISP()) return "町の外へ届くまで、家は動かせません";
      if (t?.trial?.id === n.id && t.trial.delivered === undefined) return "この家に初めて届くまで、待ってあげましょう";
      return this.homes().length > 1 ? "" : "最後の家は動かせません";
    }
    coverPlan(n, kind, job = null, mover = null, paying = true) {
      const plan = { keep: [], cut: [], price: 0, error: "", evict: n.kind === "home" };
      const fail = (error) => ({ ...plan, error });
      if (plan.evict) {
        const error = this.evictError(n);
        if (error) return fail(error);
      } else if (n.kind === kind && (n.job ?? null) === (kind === "santa" ? job : null)) return fail("同じ設備です");
      else if (!this.canRemove(n))
        return fail(this.teachingISP() ? "町の外へ届くまで、この設備は替えられません" : "この設備は、いま置き換えられません");
      if (mover ? !this.canMove(mover) : hw.device({ kind }) && !hw.allowed(this.s, kind))
        return fail(mover ? "この設備はまだ使えません" : this.lockError(kind));
      if (mover && mover.region !== n.region) return fail("移動できるのは同じ町の中だけです");
      // The spot already holds a station, so only the one hard rule counts:
      // a Santa and a router never stand closer than their own distance.
      const rival = { santa: "router", router: "santa" }[kind];
      const near = this.s.nodes.some(
        (v) => v !== n && v !== mover && v.kind === rival && dist(v, n) < clearance(kind, rival),
      );
      if (near) return fail("ほかの設備に近すぎます");
      const own = mover ? this.neighbors(mover) : [];
      const known = new Set(own.map((e) => other(e, mover.id)));
      const shape = mover ? { ...mover, x: n.x, y: n.y } : { kind, level: 0, region: n.region, x: n.x, y: n.y };
      let room = portLimit(shape) - own.filter((e) => other(e, mover.id) !== n.id).length;
      // The way towards Santa first, then the best line, then the oldest.
      const peer = (e) => this.nodes.get(other(e, n.id));
      const lines = this.neighbors(n).filter((e) => e.medium !== "radio").sort(
        (a, b) =>
          Number(peer(a).kind === "home") - Number(peer(b).kind === "home") || b.level - a.level || a.id - b.id,
      );
      for (const e of lines) {
        const v = peer(e);
        // A cable never turns into air. That house signs up by itself.
        const wire = hw.medium(shape, v) !== "radio" && (kind !== "radio" || !plan.keep.length);
        const fits = v !== mover && !known.has(v.id) && room > 0 && wire && !hw.pairError(shape, v);
        if (fits) room--;
        (fits ? plan.keep : plan.cut).push(e);
      }
      const spare = this.s.spares[kind] + Number(!!n.starter && n.kind === kind) > 0;
      const back = n.spent + plan.cut.reduce((sum, e) => sum + e.spent, 0);
      plan.price = (mover || spare ? 0 : COST[kind]) + (plan.evict ? MOVING_FEE : 0) - back;
      if (paying && !this.canPay(plan.price)) return fail("お金が足りません");
      return plan;
    }
    cover(n, kind, job = null, mover = null) {
      if (this.nodes.get(n?.id) !== n) return null;
      const { keep, cut, error, evict } = this.coverPlan(n, kind, job, mover);
      if (error) return null;
      const air = this.neighbors(n).filter((e) => e.medium === "radio");
      const touched = new Set([...keep, ...cut, ...air, ...(mover ? this.neighbors(mover) : [])].map((e) => e.id));
      this.pay((evict ? MOVING_FEE : 0) - n.spent - cut.reduce((sum, e) => sum + e.spent, 0));
      if (evict) this.evict(n);
      this.s.links = this.s.links.filter((e) => !cut.includes(e) && !air.includes(e));
      this.s.nodes = this.s.nodes.filter((v) => v !== n);
      if (n.starter && !evict) this.s.spares[n.kind]++;
      this.nodes.delete(n.id);
      let next = mover;
      if (mover) Object.assign(mover, { x: n.x, y: n.y });
      else {
        const spare = this.s.spares[kind] > 0;
        next = this.insertNode(kind, n.x, n.y, job, this.price(kind));
        if (spare) {
          this.s.spares[kind]--;
          next.starter = true;
        }
      }
      for (const e of keep) {
        if (e.a === n.id) e.a = next.id;
        else e.b = next.id;
        e.medium = hw.medium(this.nodes.get(e.a), this.nodes.get(e.b));
        delete e.txA;
        delete e.txB;
      }
      this.reindex();
      if (mover) this.replan(mover);
      this.refreshRadio();
      this.dropStrayJunk();
      this.clearPolicies();
      if (this.s.attack?.edge && !this.links.has(this.s.attack.edge)) this.s.attack.edge = 0;
      for (const o of this.s.orders) {
        if (o.lookup?.id && !this.nodes.has(o.lookup.id)) delete o.lookup;
        // Letters on the way start again. A planned change is not a loss.
        if ((o.dst === n.id || o.route.some((id) => touched.has(id))) && !this.reroute(o)) this.retry(o, false);
      }
      this.checkPorts(next);
      this.refreshDefense();
      return next;
    }
    // The family leaves with its letters. What it did stays in the records.
    evict(n) {
      const s = this.s;
      s.gone.push(n.id);
      s.orders = s.orders.filter((o) => o.home !== n.id);
      s.junk = s.junk.filter((o) => o.home !== n.id);
      if (s.lastPenalty?.home === n.id) {
        delete s.lastPenalty.home;
        delete s.lastPenalty.reason;
      }
      const a = s.attack;
      if (a) {
        if (a.sources) a.sources = a.sources.filter((id) => id !== n.id);
        if (a.home === n.id) {
          if (a.sources?.length) a.home = a.sources[0];
          else s.attack = null;
        }
      }
      // The next family needs as many deliveries as there are houses now.
      this.event("evicted", { id: n.id });
    }
    // Relocating keeps the cables, their upgrades and every letter on them.
    move(n, x, y) {
      if (!this.canMove(n) || this.placeError(n.kind, x, y, n)) return false;
      n.x = x;
      n.y = y;
      this.replan(n);
      this.revision++;
      if (n.kind === "radio") this.refreshRadio();
      return true;
    }
    replan(n) {
      for (const e of [...this.neighbors(n)]) {
        const a = this.nodes.get(e.a),
          b = this.nodes.get(e.b);
        if (e.medium === "radio") {
          e.path = [a, b].map(({ x, y }) => ({ x, y }));
          e.len = dist(a, b);
          continue;
        }
        e.path = planWire(
          a,
          b,
          this.s.nodes,
          this.s.links.filter((v) => v !== e && v.medium !== "radio").map((v) => this.path(v)),
        );
        e.len = pathLength(e.path);
      }
    }
    canMove(n) {
      return (
        !!n &&
        n.kind !== "home" &&
        n.kind !== "link" &&
        !this.s.opening &&
        !this.s.ended &&
        this.nodes.get(n.id) === n
      );
    }
    insertNode(kind, x, y, job, spent) {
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
      if (!hw.device(n)) assignEndpoint(n, this.s.nodes);
      if (kind === "isp") n.asIndex = OWN_AS;
      if (kind === "firewall") Object.assign(n, { filterMode: "block", optimized: this.s.security > 0 });
      if (kind === "dns") n.cache = { toy: 0, game: 0 };
      this.s.nodes.push(n);
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
      if (kind === "radio") this.radios.push(n);

      this.revision++;
      return n;
    }
    // Only the last hop is wireless. A station serves whoever is in reach and
    // has no line yet, as soon as its own line leads somewhere.
    radioSite(e) {
      const a = this.nodes.get(e.a);
      return a.kind === "radio" ? a : this.nodes.get(e.b);
    }
    radioLoad(site) {
      return this.neighbors(site).filter((e) => e.medium === "radio").length;
    }
    // Letters that stand in front of a line until it is free.
    waitingFor(e) {
      return this.everything().filter((o) => o.phase === "ready" && o.route[o.step] === e.id);
    }
    uplink(site) {
      return this.neighbors(site).find((e) => e.medium !== "radio");
    }
    // The first two houses outside are there to be wired by hand.
    radioReserved(home) {
      const t = this.s.outside;
      return (
        (t?.home === home.id && t.phase !== "done") ||
        (t?.trial?.id === home.id && t.trial.delivered === undefined)
      );
    }
    // Works for a station that is only being planned as well.
    radioCandidates(site) {
      return this.homes()
        .filter(
          (h) =>
            h.region === site.region &&
            !this.parent(h) &&
            !this.radioReserved(h) &&
            !hw.pairError(site, h) &&
            !this.shaded(site, h),
        )
        .sort((a, b) => dist(site, a) - dist(site, b) || a.id - b.id);
    }
    // Near enough, but behind a ridge.
    radioShade(site) {
      return this.homes().filter(
        (h) => h.region === site.region && !this.parent(h) && !this.radioReserved(h) && !hw.pairError(site, h) && this.shaded(site, h),
      );
    }
    // Report a ridge only for a house that could otherwise use this mast.
    radioSurvey(site, omit = null) {
      const free = hw.radioSlots(site) - (site.id && this.nodes.has(site.id) ? this.radioLoad(site) : 0);
      const homes = this.radioCandidates(site).filter((h) => h !== omit);
      const shade = this.radioShade(site).filter((h) => h !== omit);
      return { homes: homes.slice(0, Math.max(0, free)), shade, full: Math.max(0, homes.length - free) };
    }
    joinRadio(home) {
      if (this.s.opening || this.parent(home) || this.radioReserved(home)) return null;
      const site = this.radios
        .filter(
          (n) =>
            n.region === home.region &&
            this.uplink(n) &&
            !hw.pairError(n, home) &&
            !this.shaded(n, home) &&
            this.radioLoad(n) < hw.radioSlots(n),
        )
        .sort((a, b) => dist(a, home) - dist(b, home) || a.id - b.id)[0];
      if (!site) return null;
      const link = this.connect(home, site, undefined, true);
      const order = link && this.pending(home);
      if (order?.phase === "waiting") order.retryAt = 0;
      return link;
    }
    // Sign off whoever is out of reach or without a line behind the station,
    // then let everybody without a line look for a station again.
    refreshRadio() {
      const lost = new Set();
      for (const site of this.radios)
        for (const e of this.neighbors(site)) {
          if (e.medium !== "radio") continue;
          const home = this.nodes.get(other(e, site.id));
          if (!this.uplink(site) || hw.pairError(site, home) || this.shaded(site, home)) lost.add(e);
        }
      if (lost.size) {
        this.s.links = this.s.links.filter((e) => !lost.has(e));
        this.reindex();
        for (const o of this.s.orders)
          if (o.route.some((id) => !this.links.has(id)) && !this.reroute(o)) this.retry(o, false);
        this.dropStrayJunk();
      }
      if (this.radios.length) for (const h of this.homes()) if (!this.parent(h)) this.joinRadio(h);
    }
    // Where a part would plug itself in. Only what leads to a Santa counts as
    // a good answer, then the kind that part belongs to, then the distance.
    autoPeers(shape) {
      if (this.s.works < 1 || !this.s.autoWire || shape.kind === "home") return [];
      const own = this.nodes.get(shape.id) ? this.neighbors(shape) : [];
      if (own.some((e) => e.medium !== "radio" && this.nodes.get(other(e, shape.id)).kind !== "home")) return [];
      const kinds = PLUGS[shape.kind];
      if (!kinds) return [];
      const all = this.s.nodes
        .filter(
          (v) =>
            v.id !== shape.id &&
            kinds.includes(v.kind) &&
            !hw.pairError(shape, v) &&
            !this.portError(v, shape) &&
            !own.some((e) => other(e, shape.id) === v.id),
        )
        .map((v) => [v, Number(!this.reaches(v)), kinds.indexOf(v.kind), dist(v, shape)])
        .sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[0].id - b[0].id)
        .map(([v]) => v);
      // An exchange is where every town meets. All others need one line.
      return hw.exchange(shape)
        ? all.filter((v, i) => all.findIndex((u) => u.region === v.region) === i)
        : all.slice(0, 1);
    }
    // Is there any Santa behind this part?
    reaches(n, goal = (v) => v.kind === "santa") {
      const seen = new Set([n.id]),
        stack = [n];
      while (stack.length) {
        const at = stack.pop();
        if (goal(at)) return true;
        for (const e of this.neighbors(at)) {
          const v = this.nodes.get(other(e, at.id));
          if (v.kind === "home" || v.kind === "dns" || seen.has(v.id)) continue;
          seen.add(v.id);
          stack.push(v);
        }
      }
      return false;
    }
    // What it costs to put a part here, with the lines it brings along.
    autoPlan(shape) {
      const peers = this.autoPeers(shape),
        prices = peers.map((v) => this.linkPrice(shape, v));
      return { peers, prices, price: prices.reduce((sum, v) => sum + v, 0) };
    }
    // The first line may push the next onto another path. What was offered
    // is what is paid.
    autoConnect(n, { peers, prices } = this.autoPlan(n)) {
      return peers.map((v, i) => this.connect(n, v, undefined, false, prices[i])).filter(Boolean);
    }
    // The building shelf and the district map share the same research gates.
    buildOptions() {
      if (this.s.opening || this.s.ended) return [];
      const kinds = Object.keys(devices).filter((k) => hw.allowed(this.s, k));
      if (this.unlocked("specialization")) kinds.push("santa:toy", "santa:game");
      return kinds;
    }
    // Try a whole batch in order. Earlier towns can use a spare, fill a PoP's
    // last port or change the least expensive route to a later town.
    bulkPlan(kind, towns, dx, dy, job = null) {
      const sim = new Game(JSON.parse(JSON.stringify({
        ...this.s, points: 1e12, events: [], history: [], recent: [], gains: [], traffic: [], junk: [], log: [], ops: [],
      })));
      sim.scenery = this.country;
      sim.lands = this.lands;
      const key = kind === "santa" ? kind + ":" + job : kind;
      const allowed = this.buildOptions().includes(key);
      const auto = this.s.works >= 1 && this.s.autoWire;
      const sites = [];
      let body = 0, wire = 0, needed = 0;
      for (const region of new Set(towns)) {
        const area = this.areas()[region];
        if (!Number.isInteger(region) || !area || !Number.isFinite(dx) || !Number.isFinite(dy)) continue;
        const x = area.x + dx, y = area.y + dy;
        const site = {
          kind, job, region, x, y, under: null, edge: 0, kept: 0, cut: 0,
          body: sim.price(kind), wire: 0, peers: [], prices: [], paths: [], homes: [], shade: [],
        };
        sites.push(site);
        if (!allowed) {
          site.error = this.lockError(kind);
          continue;
        }
        const shape = { id: sim.s.nextId, kind, level: 0, region, x, y };
        site.error = sim.placeError(kind, x, y, shape);
        const under = site.error && sim.coverTarget(shape);
        const edge = auto && !under && sim.spliceTarget(kind, shape);
        if (under?.kind === "home" && under.region === region) {
          const swap = sim.coverPlan(under, kind, job, null, false);
          Object.assign(site, {
            x: under.x, y: under.y, under: this.nodes.get(under.id), body: swap.price,
            kept: swap.keep.length, cut: swap.cut.length, error: swap.error,
          });
          Object.assign(shape, { x: under.x, y: under.y });
        } else if (under) site.error = "ほかの設備があります";
        else if (edge && sim.regionAt(shape)?.index === region) {
          site.error = sim.spliceError(kind, edge, x, y);
          site.edge = edge.id;
          site.wire = COST.link;
        }
        if (site.error) continue;
        if (kind === "radio") {
          const live = (h) => this.nodes.get(h.id);
          site.homes = sim.radioCandidates(shape).filter((h) => h !== under).slice(0, hw.radioSlots(shape)).map(live);
          site.shade = sim.radioShade(shape).filter((h) => h !== under).map(live);
        }
        const n = sim.installSite(site);
        if (!n) {
          site.error = "ここには設置できません";
          continue;
        }
        if (auto && !site.edge && !sim.neighbors(n).length) sim.autoConnect(n);
        const lines = sim.neighbors(n).filter((e) => e.medium !== "radio");
        for (const e of lines) {
          const id = other(e, n.id);
          site.peers.push(this.nodes.get(id) || sim.nodes.get(id));
          site.paths.push(sim.path(e));
          if (!site.edge && !site.kept) {
            site.prices.push(e.spent);
            site.wire += e.spent;
          }
        }
        site.price = site.body + site.wire;
        body += site.body;
        wire += site.wire;
        needed = Math.max(needed, body + wire);
      }
      const ready = sites.filter((v) => !v.error);
      return {
        kind, job, dx, dy, auto, sites, ready, body, wire, price: body + wire,
        evicted: ready.filter((v) => v.under).length, needed, short: !this.canPay(needed),
      };
    }
    installSite(site) {
      const { kind, job, x, y, under, edge } = site;
      if (under) return this.cover(this.nodes.get(under.id), kind, job);
      if (edge) return this.splice(kind, this.links.get(edge), x, y);
      return this.add(kind, x, y, job);
    }
    buildBulk(plan) {
      if (plan.short || !plan.ready.length) return [];
      // The map can keep running while the player reads the quote. Never
      // accept a different charge, skipped town or demolition on a stale click.
      const fresh = this.bulkPlan(plan.kind, plan.sites.map((v) => v.region), plan.dx, plan.dy, plan.job);
      const signature = (p) => JSON.stringify([p.auto, p.ready.map((v) => [
        v.region, v.x, v.y, v.under?.id, v.edge, v.kept, v.cut, v.body, v.wire, v.peers.map((n) => n.id),
      ])]);
      if (fresh.short || signature(fresh) !== signature(plan)) return [];
      return fresh.ready.map((site) => {
        const n = this.installSite(site);
        if (!site.edge && !site.kept && site.peers.length)
          this.autoConnect(n, { peers: site.peers.map((v) => this.nodes.get(v.id)), prices: site.prices });
        return n;
      });
    }
    path(e) {
      return e.path || bends(this.nodes.get(e.a), this.nodes.get(e.b), e.bend);
    }
    plan(a, b) {
      if (hw.medium(a, b) === "radio") return [a, b].map(({ x, y }) => ({ x, y }));
      const old = a.kind === "home" ? this.neighbors(a)[0] : null;
      return planWire(
        a,
        b,
        this.s.nodes,
        this.s.links.filter((e) => e !== old && e.medium !== "radio").map((e) => this.path(e)),
      );
    }
    usedPorts(n) {
      const partners = n.kind === "ix" ? Object.values(this.s.market.peers).filter((id) => id === n.id).length : 0;
      return this.neighbors(n).length + partners;
    }
    portError(n, peer) {
      if (n.kind === "ix" && this.usedPorts(n) >= portLimit(n)) return "IX の接続口がいっぱいです";
      const neighbors = this.neighbors(n).map((e) => this.nodes.get(other(e, n.id)));
      if (
        neighbors.length === portLimit(n) - 1 &&
        // The only socket of a house is for the family to use as it likes.
        n.kind !== "home" &&
        this.ispWires().some((w) => w.includes(n) && !this.completes(w, n, peer))
      )
        return "町の外への線のために、1口あけてあります";
      return hw.socketError(n, peer, neighbors);
    }
    wireError(a, b) {
      if (a?.kind !== "home" || this.nodes.get(a.id) !== a || !this.parent(a)) return this.connectError(a, b);
      if (!b || this.nodes.get(b.id) !== b || a === b) return "別の接続先を選んでください";
      if (this.parent(a) === b) return "すでに接続されています";
      if (b.kind === "radio") return "有線でつながっている家は、線を外すと基地局に接続します";
      const error = hw.pairError(a, b) || this.portError(b, a);
      if (error) return error;
      return this.parent(a).kind === "radio" && !this.canPay(this.linkPrice(a, b)) ? "お金が足りません" : "";
    }
    // The access cable is moved as one transaction: never strand a house
    // because the intended new port was taken, and keep its paid upgrades.
    wire(a, b) {
      if (this.wireError(a, b)) return null;
      if (a.kind !== "home" || !this.parent(a)) return this.connect(a, b);
      const old = this.neighbors(a)[0];
      const path = this.plan(a, b);
      // Leaving the air means buying a first cable, and frees a place.
      const air = old.medium === "radio";
      if (air) {
        old.level = 0;
        old.spent = this.linkPrice(a, b);
        this.pay(old.spent);
      }
      old.a = a.id;
      old.b = b.id;
      old.path = path;
      old.len = pathLength(path);
      old.medium = hw.medium(a, b);
      delete old.txA;
      delete old.txB;
      this.reindex();
      if (air) this.refreshRadio();
      this.dropStrayJunk();
      this.checkPorts(b);
      this.recordTrial(a, b, "connected");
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
      return this.quote(a, b).price;
    }
    // One estimate for the preview and the bill: the price by kind and
    // distance, and what the ground on the way adds to it.
    quote(a, b) {
      const base = this.flatPrice(a, b),
        plain = { base, bridges: 0, steep: 0, extra: 0, price: base };
      if (this.s.seed === undefined || !base || !a || !b || hw.exchange(a) || hw.exchange(b)) return plain;
      if (this.ispWires().some(([x, y]) => (a === x && b === y) || (a === y && b === x))) return plain;
      if (this.quoted?.revision !== this.revision) this.quoted = { revision: this.revision, list: new Map() };
      const end = (n) => [n.id, n.x, n.y].join(","),
        key = end(a) + "/" + end(b);
      let offer = this.quoted.list.get(key);
      if (!offer) {
        const { bridges, steep, price: extra } = this.groundwork(this.plan(a, b));
        offer = { base, bridges, steep, extra, price: base + extra };
        if (this.quoted.list.size > 400) this.quoted.list.clear();
        this.quoted.list.set(key, offer);
      }
      return offer;
    }
    flatPrice(a, b) {
      if (a && b && hw.medium(a, b) === "radio") return 0;
      const endpoint = [a, b].find((n) => n?.kind === "home") || [a, b].find((n) => n?.kind === "santa");
      if (endpoint?.starter) return 0;
      // Long haul lines are laid by distance. Meeting at an exchange is
      // cheaper than a separate trench between every pair of towns.
      if (a?.kind === "isp" && b?.kind === "isp" && a.region !== b.region)
        return Math.max(20, Math.round(dist(a, b) / 100) * 5);
      if (hw.exchange(a) || hw.exchange(b)) return 10;
      return COST.link;
    }
    // A line that belongs to a contract or a prepared map costs nothing.
    connectError(a, b, free = false, price = undefined) {
      if (!a || !b || a === b || this.nodes.get(a.id) !== a || this.nodes.get(b.id) !== b)
        return "別の接続先を選んでください";
      if (this.neighbors(a).some((e) => other(e, a.id) === b.id)) return "すでに接続されています";
      const error = hw.pairError(a, b) || this.portError(a, b) || this.portError(b, a);
      if (error) return error;
      if (hw.medium(a, b) === "radio") {
        const [site, home] = a.kind === "radio" ? [a, b] : [b, a];
        if (this.s.opening || this.radioReserved(home)) return "この家は、まず線でつなぎましょう";
        if (!this.uplink(site)) return "先に " + hw.radioGuide(site) + " をつなげてください";
        if (this.shaded(site, home)) return "山の影で電波が届きません。高いところに基地局を置くか、線でつなぎましょう";
      }
      if (!free && !this.s.sandbox && this.budgetFor(a, b) < (price ?? this.linkPrice(a, b))) return "お金が足りません";
      return "";
    }
    connect(a, b, bend, initial = false, price = undefined) {
      if (this.connectError(a, b, initial, price)) return null;
      const spent = initial ? 0 : (price ?? this.linkPrice(a, b));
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
      if (e.medium === "radio") e.level = this.radioSite(e).level;
      this.links.set(e.id, e);
      this.s.links.push(e);
      this.neighbors(a).push(e);
      this.neighbors(b).push(e);
      this.revision++;
      if (!initial) {
        this.recordTrial(a, b, "connected");
        this.checkPorts(a);
        this.checkPorts(b);
        this.refreshDefense();
        if (!this.s.opening || a.kind === "home" || b.kind === "home") this.start();
        for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      }
      if (e.medium !== "radio" && [a, b].some((n) => n.kind === "radio")) this.refreshRadio();
      return e;
    }
    // Offer exactly the affordable nearby households. No existing cable is moved.
    batchPlan(n) {
      const plan = { homes: [], prices: [], price: 0 };
      if (!n || this.nodes.get(n.id) !== n || !hw.access(n) || this.s.ended || this.s.opening) return plan;
      const free = portLimit(n) - this.neighbors(n).length;
      const candidates = this.homes()
        .filter((h) => n.region === h.region && !this.parent(h) && !hw.pairError(h, n))
        .sort((a, b) => dist(n, a) - dist(n, b) || a.id - b.id);
      for (const h of candidates) {
        if (plan.homes.length >= free) break;
        const price = this.linkPrice(n, h);
        if (!this.canPay(plan.price + price)) continue;
        plan.homes.push(h);
        plan.prices.push(price);
        plan.price += price;
      }
      return plan;
    }
    batchConnect(n) {
      const { homes, prices } = this.batchPlan(n);
      return homes.map((h, i) => this.connect(h, n, undefined, false, prices[i]));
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
        !this.canPay(this.price("santa") + COST.link)
      )
        return null;
      for (const radius of [150, 210, 275, 340, 410]) {
        for (let i = 0; i < 16; i++) {
          const angle = (i * Math.PI) / 8;
          const x = Math.round((n.x + radius * Math.cos(angle)) / 10) * 10;
          const y = Math.round((n.y + radius * Math.sin(angle)) / 10) * 10;
          if (this.regionAt({ x, y })?.index !== n.region || this.placeError("santa", x, y)) continue;
          const line = this.linkPrice(n, { id: this.s.nextId, kind: "santa", job, region: n.region, x, y });
          if (!this.canPay(this.price("santa") + line)) continue;
          const server = this.add("santa", x, y, job);
          this.connect(n, server, undefined, false, line);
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
        n.kind === "splitter" ||
        n.medium === "radio" ||
        n.level >= 3 ||
        !this.canPay(upgradeCost(n))
      )
        return false;
      const price = upgradeCost(n);
      n.spent += price;
      this.pay(price);
      n.level++;
      this.op("act", { code: "upgrade", part: n.id, a: n.level - 1, b: n.level, cost: this.s.sandbox ? 0 : price });
      this.revision++;
      if (n.kind === "radio") {
        for (const e of this.neighbors(n)) if (e.medium === "radio") e.level = n.level;
        this.refreshRadio();
      }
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
      const t = this.s.outside;
      if (this.teachingISP() && [t.local, t.base, t.trunk, t.router].includes(n?.id)) return false;
      if (this.s.guide && n?.starter) return false;
      return (
        !!n &&
        n.kind !== "home" &&
        n.medium !== "radio" &&
        !this.s.opening &&
        !this.s.ended &&
        (n.kind === "link" ? this.links : this.nodes).get(n.id) === n
      );
    }
    // A station without its line cannot serve anybody.
    removedEdges(n) {
      const edges = new Set(n.kind === "link" ? [n] : this.neighbors(n));
      for (const e of edges)
        if (e.medium !== "radio")
          for (const id of [e.a, e.b]) {
            const site = this.nodes.get(id);
            if (site.kind === "radio") for (const line of this.neighbors(site)) edges.add(line);
          }
      return edges;
    }
    // The hold preview must predict the same losses even when rerouting
    // can save some of the affected requests. Don't copy the hour of stats.
    removalPreview(n) {
      if (!this.canRemove(n)) return null;
      const s = this.s;
      const lines = [...this.removedEdges(n)].map((e) => e.id);
      const affected = s.orders.filter(
        (o) => o.phase !== "waiting" && o.route.some((id) => lines.includes(id)),
      ).length;
      let lost = affected;
      if (s.routing >= 4 && affected) {
        const copy = new Game(
          JSON.parse(
            JSON.stringify({ ...s, events: [], history: [], recent: [], gains: [], traffic: [], junk: [] }),
          ),
        );
        copy.remove(copy.nodes.get(n.id) || copy.links.get(n.id));
        lost = copy.s.lost - s.lost;
      }
      return { lines, refund: s.sandbox ? 0 : this.refund(n), lost, diverted: affected - lost };
    }
    remove(n) {
      if (!this.canRemove(n)) return false;
      const edges = this.removedEdges(n);
      this.pay(-this.refund(n));
      this.s.links = this.s.links.filter((e) => !edges.has(e));
      this.s.nodes = this.s.nodes.filter((v) => v !== n);
      if (n.starter && n.kind !== "link") this.s.spares[n.kind]++;
      this.reindex();
      this.dropStrayJunk();
      this.clearPolicies();
      if (this.s.attack?.edge && !this.links.has(this.s.attack.edge)) this.s.attack.edge = 0;
      this.refreshDefense();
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
      this.refreshRadio();
      return true;
    }
    reroute(o) {
      if (!o.dst || !this.nodes.has(o.dst)) return false;
      const home = this.nodes.get(o.home);
      const path = o.gift ? this.reply(home, this.nodes.get(o.dst)) : this.route(home, o.dst)?.route;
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
      if (
        step < 0 ||
        (o.phase === "travel" && (path[step] !== o.edge || (o.flight && stops[step + 1] !== o.flight.to)))
      ) {
        o.at = stops[o.step];
        if (step < 0) {
          delete o.entered;
          delete o.workAt;
          delete o.readySince;
        }
        this.clearFlight(o);
        o.edge = null;
        o.phase = "ready";
      }
      this.s.recovered++;
      this.report("recovered", o.home, { dst: o.dst });
      this.event("recovered", { id: o.home });
      return true;
    }
    // A click buys the missing part of a branch in order. Quote the full
    // amount up front so a short balance cannot leave a partial purchase.
    researchPlan(branch, index) {
      const paths = { security: TECH, routing: ROUTING, works: WORKS, business: BUSINESS };
      const steps = Object.hasOwn(paths, branch) && paths[branch];
      if (!steps || !Number.isInteger(index) || !steps[index]) return null;
      const missing = steps.slice(this.s[branch], index + 1);
      const price = this.s.sandbox ? 0 : missing.reduce((sum, step) => sum + step[2], 0);
      const short = Math.max(0, price - this.spendable());
      return { missing, price, short, ok: !!missing.length && !short && !this.s.ended };
    }
    research(branch, index) {
      const plan = this.researchPlan(branch, index);
      if (!plan?.ok) return false;
      const buy = { security: this.buyTech, routing: this.buyRouting, works: this.buyWorks, business: this.buyBusiness }[branch];
      for (let i = 0; i < plan.missing.length; i++) buy.call(this);
      return true;
    }
    buyRouting() {
      const tech = ROUTING[this.s.routing];
      if (!tech || !this.canPay(tech[2])) return false;
      this.pay(tech[2]);
      this.s.routing++;
      this.op("act", { code: "routing", a: this.s.routing - 1 });
      if (this.s.routing === 2) {
        this.discover("ix", "ix");
        this.discover("transit");
      }
      for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      this.revision++;
      return true;
    }
    buyTech() {
      const tech = TECH[this.s.security];
      if (!tech || !this.canPay(tech[2])) return false;
      this.pay(tech[2]);
      this.s.security++;
      this.op("act", { code: "security", a: this.s.security - 1 });
      if (this.s.security === 1) {
        this.discover("firewall");
        for (const n of this.s.nodes) if (n.kind === "firewall") n.optimized = true;
      }
      for (const o of this.s.orders) if (o.phase === "waiting") o.retryAt = 0;
      this.refreshDefense();
      this.revision++;
      return true;
    }
    buyWorks() {
      const work = WORKS[this.s.works];
      if (!work || !this.canPay(work[2])) return false;
      this.pay(work[2]);
      this.s.works++;
      this.revision++;
      return true;
    }
    buyBusiness() {
      const step = BUSINESS[this.s.business];
      if (!step || !this.canPay(step[2])) return false;
      this.pay(step[2]);
      this.s.business++;
      this.op("act", { code: "business", a: this.s.business - 1 });
      this.revision++;
      return true;
    }
    // To try out exchanges, a sandbox can hand a site to another company.
    setProvider(n, own) {
      if (!this.s.sandbox || n?.kind !== "isp" || this.nodes.get(n.id) !== n) return false;
      n.asIndex = own ? OWN_AS : -n.id;
      for (const o of this.s.orders) if (o.route.length && !this.reroute(o)) this.retry(o, false);
      this.revision++;
      return true;
    }
    homes() {
      return this.s.nodes.filter((n) => n.kind === "home");
    }
    pending(n) {
      return this.s.orders.find((o) => o.home === n.id);
    }
    // Junk letters are ordinary traffic. They take up slots on a line and
    // places in a queue, which is all that a denial of service needs.
    everything() {
      return this.s.junk.length ? [...this.s.orders, ...this.s.junk] : this.s.orders;
    }
    passengers(e, from) {
      return this.everything().filter((o) => o.edge === e.id && (from === undefined || o.at === from));
    }
    queue(n) {
      return this.everything().filter((o) => o.at === n.id && o.phase !== "travel");
    }
    flooded(e) {
      return this.s.junk.some((o) => o.edge === e.id);
    }
    propagation(e) {
      // No cable to follow, but the receiver takes a moment of its own.
      if (e.medium === "radio") return 0.18 + e.len / 1200;
      const speed = { fiber: 4, trunk: 1.6, peer: 1.8, transit: 1.4 }[e.medium] || 1;
      return Math.max(0.27, e.len / 430) / (speed * (1 + e.level * 0.34));
    }
    // A single home icon includes a dedicated router. Its forwarding
    // latency is part of the first/last access hop, never a second cable.
    homeForwarding(e) {
      const a = this.nodes.get(e.a),
        b = this.nodes.get(e.b);
      return a?.kind === "home" || b?.kind === "home" ? 0.1 : 0;
    }
    travelTime(e, bytes = 424) {
      return this.homeForwarding(e) + this.propagation(e) + (8 * bytes) / bandwidth(e);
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
      // Sites of one company in several towns count as one area only when a
      // line of its own joins them.
      const companies = new Map();
      for (const n of this.s.nodes)
        if (n.kind === "isp") companies.set(n.asIndex, [...(companies.get(n.asIndex) || []), n]);
      for (const [index, sites] of companies) {
        if (sites.length < 2 || !this.contiguous) continue;
        const inside = new Set([sites[0].id]),
          stack = [sites[0]];
        while (stack.length) {
          const n = stack.pop();
          for (const e of this.neighbors(n)) {
            const v = this.nodes.get(other(e, n.id));
            if (inside.has(v.id) || !hw.local(v) || (v.kind === "isp" && v.asIndex !== index)) continue;
            inside.add(v.id);
            stack.push(v);
          }
        }
        if (sites.some((n) => !inside.has(n.id))) this.contiguous = false;
      }
      return this.contiguous;
    }
    // The application chooses eligible service addresses. Routers only
    // see destinations, link costs and network boundaries, never the gift.
    route(home, accepted = 0, options = {}) {
      if (!this.parent(home)) return null;
      const pin = accepted || (!options.automatic && home.policy[home.job]);
      const servers = pin ? [this.nodes.get(pin)] : this.s.nodes;
      const pending = new Map();
      if (!accepted) {
        for (const o of this.s.orders) {
          if (o.dst && !o.gift) pending.set(o.dst, (pending.get(o.dst) || 0) + 1);
        }
      }
      const directory = new Map();
      for (const n of servers) {
        if (n?.kind !== "santa" || (!accepted && (n.nextJob || n.job !== home.job))) continue;
        const processing = accepted ? 0 : service(n) * (1 + (pending.get(n.id) || 0));
        directory.set(this.address(n), processing);
      }
      if (!directory.size) return null;
      return this.findPath(home, directory, options);
    }
    // Re-evaluate at response time towards this exact client, even if the
    // server is draining. Search the transposed graph, charging reverse
    // direction queues and reply bytes, and build the path in send order.
    reply(home, server) {
      if (!server || !this.parent(home)) return null;
      const bytes = wireBytes(packets(home.job, true));
      return (
        this.findPath(home, new Map([[this.address(server), 0]]), { inbound: true, bytes })?.route || null
      );
    }
    findPath(
      home,
      directory,
      { inbound = false, bytes = 424, transit: allowTransit = false, probeLocalIX = false, avoid = 0 } = {},
    ) {
      const ingress = this.parent(home);
      const first = this.neighbors(home)[0].id;
      if (first === avoid) return null;
      const dynamic = this.s.routing >= 1,
        transit = this.s.routing >= 2 || allowTransit;
      const singleLabel = transit && this.contiguousAreas();
      const seed = {
        id: ingress.id,
        cost: 0,
        idle: 0,
        areas: ingress.kind === "isp" ? [ingress.asIndex] : [],
        path: [first],
        access: hw.accessStep(home, 0, home, ingress),
      };
      if (seed.access < 0) return null;
      const labels = new Map([[ingress.id, [seed]]]),
        open = [seed];
      let best = null;
      const compare = (a, b) => a.idle - b.idle || (transit ? a.areas.length - b.areas.length : 0) || a.cost - b.cost;
      while (open.length) {
        open.sort((a, b) => compare(b, a));
        const cur = open.pop();
        if (best && compare(cur, best) >= 0) break;
        if (cur.stale) continue;
        const router = this.nodes.get(cur.id);
        for (const e of this.adj.get(cur.id)) {
          const v = this.nodes.get(other(e, cur.id));
          if (v.kind === "home" || v.kind === "dns" || e.id === avoid || cur.path.includes(e.id)) continue;
          const application = v.kind === "santa" ? directory.get(this.address(v)) : undefined;
          if (v.kind === "santa" && application === undefined) continue;
          const access = hw.accessStep(home, cur.access, router, v);
          if (access < 0) continue;
          const nextArea = provider(v);
          if (hw.exchange(v) && !transit) continue;
          if (router.kind === "ix" && nextArea === cur.areas.at(-1) && !probeLocalIX) continue;
          const crossing = nextArea !== null && cur.areas.at(-1) !== nextArea;
          if (crossing && ((!transit && cur.areas.length > 1) || cur.areas.includes(nextArea))) continue;
          const areas = crossing ? [...cur.areas, nextArea] : cur.areas;
          const load = dynamic ? this.passengers(e, inbound ? v.id : cur.id).length : 0;
          const linkCost =
            this.travelTime(e, bytes) * (1 + (0.9 * load) / capacity(e));
          const work = application ?? service(v) * (1 + (dynamic ? this.queue(v).length : 0));
          const next = {
            id: v.id,
            cost: cur.cost + linkCost + work,
            idle: cur.idle + Number(e.standby === true),
            areas,
            access,
            path: inbound ? [e.id, ...cur.path] : [...cur.path, e.id],
          };
          if (v.kind === "santa") {
            if (!best || compare(next, best) < 0) best = next;
            continue;
          }
          const previous = labels.get(v.id) || [];
          // Paths that have or have not crossed an access boundary are
          // not interchangeable, even at the same node in one AS.
          const dominates = (a, b) =>
            a.access === b.access &&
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
        trace: [],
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
      if (!s.sandbox && !s.guide && s.started && !s.ended && !this.calm) {
        s.rep = Math.max(0, s.rep - amount);
        s.lastPenalty = { cause, amount };
        if (home) Object.assign(s.lastPenalty, { home, reason });
        if (s.rep === 0) s.ended = true;
      }
    }
    retry(o, lost, reason) {
      if (lost) {
        this.s.lost++;
        // The attacker is to blame for a queue packed with junk.
        this.penalize(reason === "full" && this.s.junk.length ? 1 : 3, "パケットロス", o.home, reason);
        this.report("loss", o.home, { reason, at: o.at });
        this.orderEvent("loss", o, reason);
      }
      delete o.lookup;
      this.clearFlight(o);
      o.trace = [];
      delete o.readySince;
      delete o.workAt;
      delete o.entered;
      delete o.retransmit;
      // A saturated receive queue drops this burst. Retry the already
      // produced response from its sender, without ordering a second gift.
      if (reason === "full" && o.gift && this.nodes.has(o.dst)) {
        const path = this.reply(this.nodes.get(o.home), this.nodes.get(o.dst));
        if (path) {
          Object.assign(o, {
            at: o.dst,
            route: path,
            step: 0,
            edge: null,
            phase: "ready",
            retransmit: true,
            retryAt: this.s.time + 1.25,
          });
          return;
        }
      }
      delete o.resolution;
      delete o.secure;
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
    clearFlight(o) {
      delete o.flight;
      delete o.frameTimes;
      delete o.received;
    }
    launch(o, e) {
      const now = this.s.time;
      const from = this.nodes.get(o.at),
        to = this.nodes.get(other(e, o.at));
      const frames = packets(this.nodes.get(o.home).job, o.gift);
      // Independent serializers on each direction of a full-duplex line.
      // The next burst can start while the previous one is propagating.
      const lane = from.id === e.a ? "txA" : "txB";
      const start = Math.max(now, e[lane] || 0);
      let bytes = 0;
      o.frameTimes = frames.map((size) => {
        bytes += size;
        return start - now + this.travelTime(e, bytes);
      });
      const until = start + (8 * bytes) / bandwidth(e);
      if (e.medium === "radio") this.radioSite(e).airUntil = until;
      else e[lane] = until;
      o.duration = o.frameTimes.at(-1);
      o.received = 0;
      o.flight = {
        edge: e.id,
        from: from.id,
        src: from.kind,
        to: to.id,
        dest: to.kind,
        gift: o.gift,
        frames: frames.length,
        bytes,
        started: o.readySince ?? now,
        kbps: bandwidth(e) / 1000,
        wait: Math.round(1000 * (start - (o.readySince ?? now))),
        queued: o.workAt === undefined ? 0 : Math.max(0, Math.round(1000 * (o.workAt - o.entered))),
        processing: o.workAt === undefined ? 0 : Math.round(1000 * (o.readySince - o.workAt)),
      };
      const homeDelay = this.homeForwarding(e);
      if (e.medium === "radio") o.flight.radio = true;
      if (homeDelay) o.flight.homeMs = Math.round(1000 * homeDelay);
      const fromAS = provider(from),
        toAS = provider(to);
      if (fromAS !== null) o.flight.fromAS = fromAS;
      if (toAS !== null) o.flight.toAS = toAS;
      delete o.readySince;
      delete o.workAt;
      delete o.entered;
      o.edge = e.id;
      o.phase = "travel";
      o.progress = 0;
      // Somebody who listens on this line reads what is not protected.
      if (this.s.attack?.edge === e.id) {
        if (!o.secure) this.harm(1, o.home);
        if (o.gift) this.harm(2, o.home);
      }
    }
    arrive(o) {
      const e = this.links.get(o.edge);
      if (o.flight) {
        const { started, ...hop } = o.flight;
        o.trace.push({ ...hop, ms: Math.round(1000 * (this.s.time - started)) - hop.wait });
      }
      this.clearFlight(o);
      o.at = other(e, o.at);
      o.edge = null;
      o.step++;
      if (o.at === o.home) {
        this.s.delivered++;
        this.townDelivery(o.home);
        this.s.lastDelivery = this.s.time;
        const gain = tariff(this.homes().length) * (this.s.time < this.s.doubleUntil ? 2 : 1) + this.market.reward(o.home);
        this.s.responseTime += o.age;
        this.s.recent.push(this.s.time);
        this.s.gains.push(gain);
        this.record(o.home, true);
        this.report("delivered", o.home, { dst: o.dst, seconds: o.age, hops: o.route.length });
        this.s.earned += gain;
        if (!this.s.sandbox) this.s.points += gain;
        o.gain = gain;
        this.nodes.get(o.home).ready = this.s.time + this.pause();
        this.orderEvent("delivered", o);
        o.phase = "done";
        return;
      }
      const n = this.nodes.get(o.at);
      // Light passes through a splitter without stopping.
      if (n.kind === "splitter") {
        o.phase = "ready";
        o.readySince = this.s.time;
        return;
      }
      if (this.queue(n).length >= queueLimit(n)) return this.retry(o, true, "full");
      o.phase = "queued";
      o.entered = this.s.time;
    }
    advance(o) {
      const s = this.s;
      // Before the first uplink opens there is no service to time out, and
      // nobody complains about a house whose line is still being explained.
      const early = s.guide
        ? o.phase === "waiting"
        : !o.sent && ((this.teachingISP() && o.home === s.outside.home) || this.unserved(this.nodes.get(o.home)));
      if (!early && !this.patient(o)) o.age += DT;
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
        Object.assign(o, r, { phase: "ready", secure: s.security >= 2 });

      }
      if (o.phase === "travel") {
        o.progress += DT / o.duration;
        if (o.frameTimes) {
          // A hop finishes only after the last packet of the burst.
          while (
            o.received < o.frameTimes.length &&
            o.frameTimes[o.received] <= o.progress * o.duration + 1e-9
          )
            o.received++;
          if (o.received === o.frameTimes.length) this.arrive(o);
        } else if (o.progress >= 1) this.arrive(o); // legacy in-flight save
        return;
      }
      const n = this.nodes.get(o.at);
      if (o.phase === "queued") {
        const others = this.queue(n).filter((p) => p !== o);
        if (others.some((p) => p.phase === "working" || (p.phase === "queued" && this.precedes(p, o, n))))
          return;
        o.phase = "working";
        o.workAt = s.time - DT;
        o.progress = 0;
        o.duration = service(n);
      }
      if (o.phase === "working") {
        o.progress += DT / o.duration;
        if (o.progress < 1) return;
        if (n.kind === "santa") {
          const reply = this.reply(this.nodes.get(o.home), n);
          if (!reply) return this.retry(o, true, "removed");
          o.gift = true;
          o.route = reply;
          o.step = 0;
        }
        o.phase = "ready";
      }
      if (o.phase === "ready") {
        if (s.time < o.retryAt) return;
        const e = this.links.get(o.route[o.step]);
        o.readySince ??= s.time;
        // One channel for both directions and every house of the cell.
        if (e.medium === "radio" && this.radioSite(e).airUntil > s.time) return;
        if (this.passengers(e, o.at).length >= capacity(e)) {
          if (!s.sandbox && !s.discovered.capacity && e.lastQueue !== o.requestId) {
            if (e.lastQueue) this.discover("capacity", "capacity");
            e.lastQueue = o.requestId;
          }
          return;
        }
        if ((!o.gift && o.step === 0) || o.retransmit) this.orderEvent(o.sent ? "resent" : "sent", o);
        delete o.retransmit;
        if (!o.sent) {
          o.sent = true;
          s.requests++;
          this.record(o.home, false);
        }
        this.launch(o, e);
      }
    }
    // At first, leave time for the new connection and its first reply.
    // The interval shortens as the country grows. The independent delivery
    // target below still has to be met even by very slow networks.
    settlementGap() {
      const count = this.homes().length;
      if (this.s.sandbox) return count <= PACE ? 7 : 1;
      return count <= PACE ? HOME_GAP : Math.max(6, Math.ceil(HOME_GAP * PACE / (count * 2)));
    }
    growth() {
      const n = this.homes().length,
        total = Math.min(n, this.s.sandbox ? PACE : PACE * 2),
        done = Math.min(total, this.s.delivered - this.s.grown);
      return { n, done, total, remaining: total - done };
    }
    // Towns fill up as the country grows: four houses each until there are
    // three towns, then one more with every new town.
    townSize() {
      const { regions } = this.s;
      return Math.max(this.perTown, regions > 3 ? Math.min(CROWDED, regions + 1) : 0);
    }
    vacancies() {
      const living = new Map(),
        size = this.townSize();
      for (const h of this.homes()) living.set(h.region, (living.get(h.region) || 0) + 1);
      return this.areas()
        .map((area) => ({ area, living: living.get(area.index) || 0 }))
        .filter((v) => v.living < size);
    }
    // Do not pile new homes on top of unfinished wiring. The sandbox
    // keeps its original town-at-a-time pace for experimenting.
    unsettled() {
      const homes = this.homes();
      return ((homes.length >= (this.s.sandbox ? PACE : this.perTown) || homes.length % this.perTown === 0) && homes.find((h) => !this.served(h))) || null;
    }
    // Why nobody comes although there were presents enough. People move to
    // where the post is on time, so a network that is full stops the growth
    // until it is faster.
    held() {
      const home = this.unsettled();
      if (home) return "line";
      return this.homes().length >= PACE && this.s.orders.some((o) => o.sent && o.age >= SLOW) ? "late" : "";
    }
    // The station or cable where most letters and presents wait their turn.
    bottleneck() {
      const worst = this.s.jams.slice().sort((a, b) => b.wait * b.count - a.wait * a.count)[0];
      if (worst) return this.nodes.get(worst.part) || this.links.get(worst.part) || null;
      const lines = new Map();
      for (const o of this.s.orders) {
        const n = o.phase === "ready" ? this.links.get(o.route[o.step]) : o.phase === "queued" ? this.nodes.get(o.at) : null;
        if (n) lines.set(n, (lines.get(n) || 0) + 1 + o.age / 100);
      }
      return [...lines].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    }
    // Where real letters queue, seen twice a second. A moment of being full
    // is normal, and made up letters alone do not count: a jam begins when a
    // letter has waited a few seconds and ends after a while without waiting.
    look() {
      const s = this.s,
        queues = new Map();
      for (const o of s.orders) {
        let part,
          from = 0,
          since;
        if (o.phase === "ready" && o.readySince !== undefined && s.time >= o.retryAt) {
          const e = this.links.get(o.route[o.step]);
          if (!e) continue;
          if (e.medium === "radio") part = this.radioSite(e).id;
          else (part = e.id), (from = o.at);
          since = o.readySince;
        } else if (o.phase === "queued" && o.entered !== undefined) (part = o.at), (since = o.entered);
        else continue;
        const key = part + ":" + from,
          q = queues.get(key) || { part, from, count: 0, wait: 0 };
        q.count++;
        q.wait = Math.max(q.wait, s.time - since);
        queues.set(key, q);
      }
      s.jams = s.jams.filter((jam) => {
        const key = jam.part + ":" + jam.from,
          q = queues.get(key);
        queues.delete(key);
        if (!this.nodes.has(jam.part) && !this.links.has(jam.part)) return false;
        jam.count = q?.count || 0;
        jam.wait = q?.wait || 0;
        jam.peak = Math.max(jam.peak, jam.count);
        jam.calm = jam.wait >= 1 ? 0 : jam.calm + LOOK;
        if (this.junkAt(jam)) jam.flood = true;
        if (jam.calm < JAM_CALM) return true;
        this.op("clear", { part: jam.part, from: jam.from, a: jam.peak, b: Math.round(s.time - jam.since) });
        return false;
      });
      for (const q of queues.values()) {
        if (q.wait < JAM) continue;
        const jam = { ...q, since: s.time, peak: q.count, calm: 0, flood: this.junkAt(q) };
        s.jams.push(jam);
        this.op("jam", { part: q.part, from: q.from, a: q.count, b: Number(jam.flood) });
      }
    }
    junkAt({ part, from }) {
      return this.s.junk.some((o) =>
        this.links.has(part) ? o.at === from && (o.edge === part || o.route[o.step] === part) : o.at === part && o.phase !== "travel",
      );
    }
    // Whose letters take this line, and whether they all could go another way.
    usersOf(part) {
      return this.homes().filter((h) => {
        const path = this.pathOf(h);
        if (!path) return false;
        return part.kind === "link" ? path.route.includes(part.id) : this.stops(h, path.route).includes(part);
      });
    }
    detour(e) {
      if (e?.kind !== "link" || e.medium === "radio" || this.links.get(e.id) !== e) return false;
      const homes = this.usersOf(e);
      return homes.length > 0 && homes.slice(0, 6).every((h) => this.route(h, 0, { avoid: e.id }));
    }
    // A line on standby is used only when there is no other way. Letters that
    // wait in front of it leave at once by the other one.
    setStandby(e, on) {
      if (e?.kind !== "link" || e.medium === "radio" || this.links.get(e.id) !== e || this.s.ended) return false;
      if (on && (e.standby || !this.detour(e))) return false;
      if (!on && !e.standby) return false;
      if (on) e.standby = true;
      else delete e.standby;
      this.revision++;
      for (const o of this.s.orders) {
        if (on ? o.phase === "travel" || !o.route.slice(o.step).includes(e.id) : true) continue;
        const home = this.nodes.get(o.home),
          path = o.gift ? this.reply(home, this.nodes.get(o.dst)) : this.route(home, o.dst)?.route;
        if (!path) continue;
        const step = this.stops(o.gift ? this.nodes.get(o.dst) : home, path).findIndex((n) => n.id === o.at);
        if (step >= 0) Object.assign(o, { route: path, step });
      }
      this.refreshDefense();
      this.op("act", { code: on ? "standby" : "resume", part: e.id });
      return true;
    }
    // The nearest part of its town that a house can be plugged into.
    hookPlan(home) {
      if (home?.kind !== "home" || this.parent(home)) return null;
      const near = this.s.nodes
        .filter((n) => n.region === home.region && hw.access(n) && !this.wireError(home, n) && this.reaches(n))
        .sort((a, b) => dist(a, home) - dist(b, home))[0];
      return near ? { to: near, price: this.linkPrice(home, near) } : null;
    }
    teachingISP() {
      return !!this.s.outside && this.s.outside.phase !== "done";
    }
    // Before the player is a provider, nobody can offer a line in a town
    // without a site. Its families wait without complaining.
    unserved(home) {
      return (
        home.region > 1 &&
        !this.s.sandbox &&
        !this.s.business &&
        !this.s.nodes.some((n) => n.kind === "isp" && n.region === home.region)
      );
    }
    // In a grown country a family that just moved in waits for its line as
    // long as it takes, so there is time to mend what is overloaded first.
    patient(o) {
      return !o.sent && o.age > 10 && !this.parent(this.nodes.get(o.home)) && this.homes().length > PACE;
    }
    // Whether a house can be served at all. Several screens ask this about
    // every house many times a second, and it only changes with the network.
    served(home) {
      return !!this.pathOf(home);
    }
    // The way its letters take now, worked out once for everybody who asks.
    pathOf(home) {
      const { revision } = this,
        { time } = this.s;
      if (this.known?.revision !== revision || time < this.known.time || time > this.known.time + 2)
        this.known = { revision, time, homes: new Map() };
      const { homes } = this.known;
      if (!homes.has(home.id)) homes.set(home.id, this.route(home));
      return homes.get(home.id);
    }
    // Pending connections double as the map hints and the budget reservation.
    // They are one way to a Santa, not the only one: a family that is served
    // by a router of its own town needs neither the lines nor what is kept.
    ispWires() {
      const t = this.s.outside;
      if (t?.phase !== "wiring") return [];
      const [home, local, base, router] = [t.home, t.local, t.base, t.router].map((id) => this.nodes.get(id));
      if (this.route(home)) return [];
      const parent = this.parent(home);
      return [
        [home, local, !!parent && this.reaches(parent, (n) => n === local)],
        // By way of a switch or a firewall is as good as a direct line.
        [base, router, this.reaches(base, (n) => n === router)],
      ]
        .filter(([, , done]) => !done)
        .map(([a, b]) => [a, b]);
    }
    serviceRouter(home) {
      // A player may have moved all servers away from the original gateway.
      // Prefer a LAN already delivering the same kind of gift.
      const own = this.s.nodes.filter((n) => n.kind === "router" && !n.region);
      const starter = own.find((n) => n.starter) || own[0];
      for (const job of [home.job, home.job === "toy" ? "game" : "toy"]) {
        for (const h of this.homes()) {
          if (h.region || h.job !== job) continue;
          const path = this.route(h);
          if (!path) continue;
          const stops = this.stops(h, path.route);
          const router = stops.findLast((n) => n.kind === "router") || this.parent(stops.at(-1));
          if (router?.kind === "router" && !router.region) {
            home.job = job;
            return router;
          }
        }
      }
      return starter;
    }
    signISP() {
      const t = this.s.outside;
      if (t?.phase !== "offer" || this.s.ended || !this.canPay(ISP_FEE + COST.link * 2)) return false;
      const home = this.nodes.get(t.home);
      const router = this.nodes.get(t.router);
      // Look along both sides of the border before charging anything.
      const border = region(0).x + AREA_W / 2;
      const site = (side) => {
        for (let offset = 125; offset < AREA_W - 50; offset += 42)
          for (let i = 0; i <= 22; i++) {
            const x = border + side * offset;
            const y = 400 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 31;
            if (!this.placeError("home", x, y) && dist({ x, y }, home) > 148) return { x, y };
          }
      };
      const a = site(-1),
        b = site(1);
      if (!a || !b) return false;
      const base = this.insertNode("isp", a.x, a.y, null, ISP_FEE / 2);
      const local = this.insertNode("isp", b.x, b.y, null, ISP_FEE / 2);
      base.asIndex = local.asIndex = CONTRACT_AS;
      const trunk = this.connect(base, local, undefined, true);
      if (this.neighbors(router).length === portLimit(router)) router.wanPort = true;
      Object.assign(t, { phase: "wiring", base: base.id, local: local.id, trunk: trunk.id });
      this.discover("isp");
      return true;
    }
    townDelivery(id) {
      const s = this.s,
        t = s.outside;
      if (!t) return;
      if (id === t.home && this.teachingISP()) {
        // A Santa of its own can serve the new town without any contract.
        if (t.phase === "offer") {
          this.discover("isp");
          Object.assign(t, { local: 0, base: 0, trunk: 0 });
        }
        t.phase = "done";
        t.delivered = s.time - t.start;
        s.nextHome = s.time + 18;
        s.nextRisk = Math.max(s.nextRisk, s.time + 44);
        this.event("outsideDone", { id });
      } else if (id === t.trial?.id && t.trial.delivered === undefined) {
        t.trial.delivered = s.time - t.trial.start;
        this.event("tip", { topic: "radio" });
        this.discover("research", "research");
      }
    }
    trialHint() {
      const trial = this.s.outside?.trial;
      if (trial && trial.delivered === undefined) trial.hint ??= this.s.time - trial.start;
    }
    recordTrial(a, b, result) {
      const trial = this.s.outside?.trial;
      if (!trial || trial.delivered !== undefined || ![a?.id, b?.id].includes(trial.id)) return;
      const dest = a?.id === trial.id ? b : a;
      const attempt = {
        at: this.s.time - trial.start,
        dest: dest?.id || 0,
        kind: dest?.kind || "empty",
        result,
      };
      if (trial.attempts.length < 20) trial.attempts.push(attempt);
      if (result === "connected") trial.connected ??= attempt.at;
    }
    spawn() {
      if (this.teachingISP()) return false;
      const count = this.homes().length,
        per = this.perTown;
      // A town that lost a house to equipment is filled up again first. Later
      // the emptiest town is the next.
      const free = this.vacancies();
      if (count >= PACE) free.sort((a, b) => a.living - b.living || b.area.index - a.area.index);
      let area = free[0]?.area || this.openRegion();
      const job = count % 3 === 2 ? "game" : "toy";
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
        const old = this.areas()[area.index - 1];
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
        this.ground({ x, y }) < 34 &&
        !this.placeError("home", x, y) && this.s.nodes.every((n) => dist({ x, y }, n) > 120);
      const locate = (a) => {
        // A surveyed village becomes the very same address on opening.
        // The first cross-town exercise has its own border-facing layout.
        if (this.s.seed !== undefined && a.index > 1 && !this.homes().some((h) => h.region === a.index)) {
          const { first } = this.market.survey(this.s.plots[a.index]);
          if (vacant(first.x, first.y)) return [first.x, first.y];
        }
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
      // Older families keep their contract. One idea per arrival: names
      // from the seventh house, HTTPS from the eighth.
      if (count >= 6) n.named = true;
      if (count >= 7 && (count + 1) % 4 === 0) n.https = true;
      const s = this.s;
      if (!s.sandbox) {
        if (n.job === "game") {
          this.discover("build");
          this.discover("specialization", s.guide ? "" : "santa");
        }
        if (n.named) this.discover("dns", "dns");
        if (count >= 5) this.discover("radio");
        if (n.https) {
          this.discover("research");
          this.discover("tls", "tls");
        }
        if (area.index === 2) {
          if (!s.business) {
            this.discover("isp");
            this.discover("research");
          }
          this.discover("pop", "pop");
          this.discover("olt", "olt");
        }
        if (count === per && area.index === 1 && !s.discovered.isp) {
          const router = this.serviceRouter(n);
          if (router) {
            s.outside = { phase: "offer", home: n.id, router: router.id, start: s.time };
          } else {
            this.discover("isp");
            this.discover("research");
          }
        } else if (count === per + 1 && s.outside && !s.outside.trial)
          s.outside.trial = { id: n.id, start: s.time, attempts: [] };
      }
      s.grown = s.delivered;
      if (this.radios.length) this.joinRadio(n);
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
    // A flood comes in by the line of the house it starts from. A listener
    // picks a line close to Santa and stays there, wherever the letters go.
    defense(risk, homeId, spot = 0) {
      const home = this.nodes.get(homeId);
      const path = home && this.route(home);
      const flood = risk === 0 || risk === 4;
      const edge = (flood ? path?.route[0] : this.links.has(spot) ? spot : path?.route.at(-1)) || 0;
      if ((risk === 0 && this.s.security === TECH.length) || (risk !== 0 && this.s.security > risk)) return { status: "blocked", edge, by: 0 };
      if (flood && !path) return { status: "blocked", edge, by: 0 };
      if (flood) {
        const filters = this.stops(home, path.route).filter((n) => n.kind === "firewall");
        const block = filters.find((n) => n.filterMode === "block");
        const limit = filters.find((n) => n.filterMode === "limit");
        if (block) return { status: "blocked", edge, by: block.id };
        if (limit) return { status: "limited", edge, by: limit.id };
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
      this.op("act", { code: "filter", part: n.id });
      this.revision++;
      this.refreshDefense();
      return true;
    }
    // A distributed attack is still getting through if even one source
    // is unfiltered. Point the map and the next repair at that route.
    attackGuard(a) {
      if (!a.sources) return { home: a.home, ...this.defense(a.risk, a.home, a.edge) };
      let best = null;
      for (const home of a.sources) {
        const guard = { home, ...this.defense(a.risk, home) };
        if (guard.status === "hit") return guard;
        if (!best || (guard.status === "limited" && best.status === "blocked")) best = guard;
      }
      return best || { home: a.home, status: "blocked", edge: 0, by: 0 };
    }
    refreshDefense() {
      const s = this.s,
        a = s.attack;
      if (!a || a.until <= s.time) return;
      const { status, by, edge, home } = this.attackGuard(a);
      a.home = home;
      a.edge = edge;
      if (a.sources) a.by = by;
      if (status === a.status) return;
      const better = status === "blocked" || (status === "limited" && a.status === "hit");
      a.status = status;
      if (status === "blocked") delete a.nextPenalty;
      else if (a.sources) {
        a.open = true;
        if (!a.harm) this.harm(a.risk, home);
        else a.nextPenalty ??= s.time + LOSS_INTERVAL;
      }
      if (!better) return;
      this.report("mitigated", a.home, { risk: a.risk, by, amount: 0 });
      if (!a.sources && !a.done) this.repelled(a, by);
      this.event("protected", {
        id: a.home,
        text: status === "blocked" ? "悪い子の手紙を止めました" : "悪い子の手紙を減らしました",
      });
    }
    // Compromised houses send real letters down the real route. A firewall
    // discards them where it stands, so its place on the map matters: every
    // line in front of it still fills up. Unplugging the house also works.
    flooders(risk, home) {
      if (risk === 0) return [home];
      const homes = this.homes().filter((h) => this.route(h));
      const at = Math.max(
        0,
        homes.findIndex((h) => h.id === home),
      );
      return Array.from({ length: Math.min(3, homes.length) }, (_, i) => homes[(at + i) % homes.length].id);
    }
    flood() {
      const s = this.s,
        a = s.attack;
      if (!a?.sources || s.time >= a.until || s.time < a.next) return;
      a.next = s.time + FLOOD_GAP;
      for (const id of a.sources) {
        const home = this.nodes.get(id),
          path = home && this.route(home);
        if (!path || s.junk.length >= 48) continue;
        s.junk.push({
          junk: true,
          id: s.junkId++,
          home: id,
          dst: path.dst,
          route: path.route,
          at: id,
          step: 0,
          edge: null,
          gift: false,
          phase: "ready",
          since: s.time,
        });
      }
    }
    dropStrayJunk() {
      this.s.junk = this.s.junk.filter((o) => {
        let at = o.at;
        for (const id of o.route.slice(o.step)) {
          const e = this.links.get(id);
          if (!e || (e.a !== at && e.b !== at)) return false;
          at = other(e, at);
        }
        return at === o.dst && this.nodes.has(o.dst);
      });
    }
    junkEvent(type, o, by) {
      const s = this.s,
        a = s.attack;
      if (type === "filtered") s.filtered++;
      else s.served++;
      if (a) a[type] = (a[type] || 0) + 1;
      // Wireshark would list them all. Keep the first and every sixth, so
      // that a flood never pushes the real letters out of the log.
      const n = type === "filtered" ? s.filtered : s.served;
      this.event("junk", { id: by, result: type });
      if (n % 6 !== 1) return;
      const row = {
        no: (s.traffic.at(-1)?.no ?? 0) + 1,
        time: s.time,
        type,
        requestId: s.nextRequestId++,
        home: o.home,
        dst: o.dst,
        gift: false,
        by,
      };
      s.traffic.push(row);
      if (s.traffic.length > 500) s.traffic.shift();
    }
    advanceJunk(o) {
      const s = this.s,
        node = this.nodes.get(o.at);
      if (o.phase === "travel") {
        o.progress += DT / o.duration;
        if (o.progress < 1) return;
        o.at = other(this.links.get(o.edge), o.at);
        o.edge = null;
        o.step++;
        const n = this.nodes.get(o.at);
        // The DDoS defense discards the flood at the first carrier hop.
        const upstream = s.security >= TECH.length && hw.gateway(n);
        const wall =
          n.kind === "firewall" && (n.filterMode === "block" || (n.filterMode === "limit" && o.id % 3 !== 0));
        if (upstream || wall) {
          o.phase = "done";
          return this.junkEvent("filtered", o, n.id);
        }
        if (n.kind === "splitter") {
          o.phase = "ready";
          return;
        }
        if (this.queue(n).length > queueLimit(n)) {
          o.phase = "done";
          return;
        }
        o.phase = "queued";
        o.entered = s.time;
        return;
      }
      if (o.phase === "queued") {
        const others = this.queue(node).filter((p) => p !== o);
        if (
          others.some((p) => p.phase === "working" || (p.phase === "queued" && this.precedes(p, o, node)))
        )
          return;
        o.phase = "working";
        o.progress = 0;
        // Refusing a malformed request still costs the server some time.
        o.duration = service(node) * (node.kind === "santa" ? 0.4 : 1);
      }
      if (o.phase === "working") {
        o.progress += DT / o.duration;
        if (o.progress < 1) return;
        if (node.kind === "santa") {
          o.phase = "done";
          return this.junkEvent("rejected", o, node.id);
        }
        o.phase = "ready";
      }
      const e = this.links.get(o.route[o.step]);
      const site = e.medium === "radio" && this.radioSite(e);
      if (site?.airUntil > s.time || this.passengers(e, o.at).length >= capacity(e)) {
        if (s.time - o.since > 20) o.phase = "done";
        return;
      }
      if (site) site.airUntil = s.time + (8 * 424) / bandwidth(e);
      o.edge = e.id;
      o.phase = "travel";
      o.progress = 0;
      o.duration = this.travelTime(e);
    }
    // Count one incident. A flood starts hurting as soon as a route lets
    // it through. Spying and tampering require an actual exposed letter.
    harm(risk, home) {
      const s = this.s,
        a = s.attack;
      if (!a || a.done || a.risk !== risk || a.status === "blocked" || s.time >= a.until) return;
      a.done = a.harm = true;
      s.incidents++;
      if (risk === 1) s.leaks++;
      const amount = this.raidLoss(a, home, a.sources ? 2 : 6 + risk * 2);
      this.report(a.status, home, { risk, amount, by: a.by || 0 });
    }
    raidLoss(a, home, points) {
      const { risk } = a,
        before = this.s.rep;
      this.penalize(Math.min(before, points), TECH[risk][3], home, "attack");
      const amount = before - this.s.rep;
      a.loss = (a.loss || 0) + amount;
      a.nextPenalty = this.s.time + LOSS_INTERVAL;
      this.op("harm", { risk, home, part: a.edge || 0, a: amount });
      this.event("incident", { id: home, risk, amount });
      return amount;
    }
    // The raid came to nothing, thanks to a defense or to enough room.
    repelled(a, by = 0) {
      a.done = true;
      this.s.blocked++;
      this.op("held", { risk: a.risk, home: a.home, part: by });
    }
    settle() {
      const { wake } = this.s;
      if (!wake) return;
      this.s.wake = null;
      if (!wake.done) this.repelled(wake, wake.by);
      else this.op("recover", { risk: wake.risk, home: wake.home, a: Math.round(this.s.time - wake.since) });
      if (wake.open) this.event("calm", { id: wake.home, risk: wake.risk, harm: !!wake.harm });
    }
    threats() {
      const s = this.s;
      if (s.attack && s.time + 1e-8 >= s.attack.until) {
        const a = s.attack,
          { sources, filtered = 0, rejected = 0, home, risk } = a;
        s.attack = null;
        if (sources) {
          this.op("over", { risk, home, a: filtered, b: rejected });
          this.settle();
          s.wake = { risk, home, since: s.time, done: !!a.done, harm: !!a.harm, open: a.open !== false, by: a.by || 0 };
        } else if (!a.done) {
          this.repelled(a);
          this.report("blocked", home, { risk, amount: 0, by: 0, held: true });
          this.event("protected", { id: home, text: "悪い子は何も取れずに帰りました" });
        }
        if (sources && filtered + rejected > 0) {
          const held = filtered >= rejected * 2;
          const bonus = held && !s.sandbox ? 30 : 0;
          s.points += bonus;
          s.earned += bonus;
          this.event("floodOver", { id: home, risk, filtered, rejected, bonus });
        }
      }
      // The flood has stopped, but the letters it held up still have to go.
      if (s.wake && !s.junk.length && !s.jams.some((jam) => jam.flood)) this.settle();
      if (s.sandbox || s.guide || !s.started || this.teachingISP() || this.calm) return;
      const a = s.attack;
      if (a) {
        if (a.harm && a.status !== "blocked" && s.time + 1e-8 >= a.nextPenalty) {
          // Routing can change while letters are moving. Check the current
          // route at the instant of collection, never the real-time frame.
          this.refreshDefense();
          if (a.status !== "blocked") this.raidLoss(a, a.home, 1);
        }
        return;
      }
      if (s.time + 1e-8 < s.nextRisk) return;
      this.discover("firewall", "firewall");
      if (s.risk === 1) this.discover("research", "research");
      this.badKid(s.risk, this.riskTarget());
      s.nextRisk = s.time + RISK_GAP;
      s.risk = (s.risk + 1) % TECH.length;
    }
    // Nothing is exposed on the map or clock before the first attack.
    alarm() {
      const s = this.s,
        a = s.attack;
      if (a && !this.calm && s.time < a.until && (a.open || a.status !== "blocked"))
        return {
          phase: "now",
          id: s.raids,
          risk: a.risk,
          home: a.home,
          edge: a.edge,
          until: a.until,
          flood: !!a.sources,
          count: a.sources?.length || 1,
          held: a.status === "blocked",
          loss: a.loss || 0,
        };
      if (s.wake?.open) return { phase: "after", id: s.raids, risk: s.wake.risk, home: s.wake.home, edge: 0, until: 0, flood: true, count: 1 };
      return null;
    }
    badKid(risk, home) {
      const s = this.s,
        tech = TECH[risk];
      const flood = risk === 0 || risk === 4;
      const a = { risk, home, until: s.time + FLOOD_TIME };
      if (flood) Object.assign(a, { sources: this.flooders(risk, home), next: s.time });
      const guard = this.attackGuard(a);
      const { edge, status, by } = guard;
      home = guard.home;
      this.settle();
      if (s.attack && !s.attack.done) this.repelled(s.attack);
      s.raids++;
      if (s.shield && status !== "blocked") {
        s.shield--;
        s.attack = null;
        this.repelled({ risk, home });
        this.report("blocked", home, { risk, amount: 0, by: 0 });
        this.event("protected", { id: home, text: "トナカイの見回りが悪い子を追い返しました" });
        return;
      }
      s.attack = Object.assign(a, guard, { open: status !== "blocked" });
      if (status === "blocked") {
        this.report(status, home, { risk, amount: 0, by });
        if (flood) this.op("attack", { risk, home, part: by || edge });
        else this.repelled(s.attack, by);
        this.event("protected", { id: home, text: (by ? "FW " + by : tech[0]) + " で防御しました" });
        return;
      }
      this.op("attack", { risk, home, part: edge });
      this.event("attack", { id: home, risk });
      if (flood) this.harm(risk, home);
    }
    // Three choices on the way through the night. All of them act at once,
    // so the player immediately sees what the choice did to the network.
    giftChoices() {
      const full = this.s.rep > 90;
      return [
        ["budget", "lines", full ? "double" : "rep"],
        ["santas", "shield", full ? "budget" : "rep"],
        ["lines", "double", full ? "shield" : "rep"],
      ][this.s.gifts % 3];
    }
    takeGift(id) {
      const s = this.s;
      if (!s.gift?.includes(id)) return false;
      if (id === "budget") {
        s.points += 100;
        s.earned += 100;
      } else if (id === "rep") s.rep = Math.min(100, s.rep + 25);
      else if (id === "double") s.doubleUntil = s.time + 45;
      else if (id === "shield") s.shield++;
      else
        for (const n of id === "lines" ? s.links.filter((e) => e.medium !== "radio") : s.nodes.filter((v) => v.kind === "santa"))
          n.level = Math.min(3, n.level + 1);
      s.gift = null;
      s.gifts++;
      this.revision++;
      return true;
    }
    rush() {
      return this.night && RUSH.some(([from, to]) => this.clock >= from && this.clock < to);
    }
    // Time a child plays before the next letter. A larger town writes less
    // per house, up to twelve houses. After that every house adds its share
    // to the PPS. In the rush, and on a protected network, they write more.
    pause() {
      const calm = 1.65 - this.s.security * 0.14;
      if (this.s.guide || this.s.sandbox) return calm;
      const wait = calm + 0.75 * (Math.min(this.homes().length, PACE) - 1);
      return this.rush() ? wait * 0.25 : wait;
    }
    hour() {
      const minutes = Math.floor((Math.min(this.clock, NIGHT) / NIGHT) * 720);
      const at = (18 * 60 + minutes) % 1440;
      return Math.floor(at / 60) + ":" + String(Math.floor((at % 60) / 10) * 10).padStart(2, "0");
    }
    rank() {
      const score = (this.s.delivered * this.s.rep) / 100;
      return score >= RANKS[0] ? "S" : score >= RANKS[1] ? "A" : score >= RANKS[2] ? "B" : "C";
    }
    // The opening. The next house is there the moment the last one is served,
    // and the finished network is what the night begins with.
    prologue() {
      const s = this.s,
        homes = this.homes();
      if (homes.some((h) => !this.route(h))) return;
      if (homes.length < FIRST_HOMES) {
        this.spawn();
        return;
      }
      this.nightfall();
      this.checkPorts(s.nodes.find((n) => n.kind === "router"));
      this.event("night");
    }
    nightfall() {
      const s = this.s;
      if (!s.guide) return;
      s.guide = false;
      s.dusk = s.time;
      s.nextHome = s.time + HOME_GAP;
      s.nextRisk = s.time + FIRST_RISK;
    }
    evening() {
      const s = this.s;
      if (!this.night || !s.started) return;
      // Let the first parcel from another town arrive in peace.
      const busy = this.teachingISP() || s.time < (s.outside?.start || 0) + (s.outside?.delivered || 0) + 6;
      if (!s.gift && s.gifts < GIFT_TIMES.length && this.clock >= GIFT_TIMES[s.gifts] && !busy) {
        s.gift = this.giftChoices();
        this.event("gift");
      }
      if (!s.cleared && this.clock >= NIGHT) {
        s.cleared = true;
        this.event("dawn");
      }
    }
    tick() {
      const s = this.s;
      if (s.ended || s.opening) return;
      s.time += DT;
      const oldest = sampleSecond(s.time) - 3599;
      while (s.history.length && s.history[0][0] < oldest) s.history.shift();
      while (s.recent.length && s.recent[0] <= s.time - RATE_WINDOW) {
        s.recent.shift();
        s.gains.shift();
      }
      for (const n of this.homes()) if (n.ready <= s.time && !this.pending(n)) this.request(n);
      for (const o of s.orders) {
        this.advance(o);
        if (s.ended) break;
      }
      s.orders = s.orders.filter((o) => o.phase !== "done");
      if (s.junk.length) {
        for (const o of s.junk) this.advanceJunk(o);
        s.junk = s.junk.filter((o) => o.phase !== "done");
      }
      this.flood();
      for (const n of s.nodes)
        if (n.nextJob && !s.orders.some((o) => o.dst === n.id && !o.gift)) {
          this.changeJob(n, n.nextJob);
          this.event("changed", { id: n.id });
        }
      if (s.ended) return;
      if (Math.floor((s.time + 1e-6) / LOOK) !== Math.floor((s.time - DT + 1e-6) / LOOK)) {
        this.look();
        this.observer?.(this);
      }
      if (s.guide) return this.prologue();
      if (
        s.started &&
        !this.teachingISP() &&
        !this.away &&
        s.time >= s.nextHome &&
        ((s.outside?.phase === "done" && !s.outside.trial) || !this.growth().remaining) &&
        !this.held()
      ) {
        this.spawn();
        // Space out decisions in the first towns. Later, better throughput
        // and automation can shorten that window without a burst of arrivals.
        s.nextHome = s.time + this.settlementGap();
      }
      this.threats();
      this.evening();
    }
  }
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  const endpointKind = (kind) => kind === "home" || kind === "santa" || hw.device({ kind });
  function validHop(hop) {
    return (
      hop &&
      [
        hop.edge,
        hop.from,
        hop.to,
        hop.frames,
        hop.bytes,
        hop.wait,
        hop.kbps,
        hop.queued,
        hop.processing,
      ].every(count) &&
      (hop.homeMs === undefined || count(hop.homeMs)) &&
      (hop.radio === undefined ||
        (hop.radio === true && [hop.src, hop.dest].includes("home") && [hop.src, hop.dest].includes("radio"))) &&
      [hop.fromAS, hop.toAS].every((index) => index === undefined || Number.isSafeInteger(index)) &&
      hop.frames >= 1 &&
      hop.frames <= 4 &&
      endpointKind(hop.src) &&
      endpointKind(hop.dest) &&
      typeof hop.gift === "boolean"
    );
  }
  function validRequestInfo(record) {
    const dns = record.resolution;
    return (
      (record.secure === undefined || typeof record.secure === "boolean") &&
      (dns === undefined || (dns && count(dns.id) && typeof dns.hit === "boolean" && count(dns.ms)))
    );
  }
  function validTrace(trace) {
    return Array.isArray(trace) && trace.every((hop) => validHop(hop) && count(hop.ms));
  }
  function validRecords(game, homes) {
    const s = game.s,
      known = new Set([...homes, ...s.gone]);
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
        !known.has(row.home) ||
        (row.dst !== null && !count(row.dst)) ||
        typeof row.gift !== "boolean" ||
        !validRequestInfo(row) ||
        (row.hops !== undefined && !validTrace(row.hops)) ||
        (row.active !== undefined && (!validHop(row.active) || !count(row.active.received))) ||
        [row.clientIP, row.serverIP].some((ip) => ip !== undefined && typeof ip !== "string") ||
        !["sent", "resent", "late", "loss", "delivered", "rejected", "filtered"].includes(row.type) ||
        (row.by !== undefined && !count(row.by)) ||
        (row.type === "loss" && !["timeout", "full", "removed"].includes(row.reason))
      )
        return false;
    }
    if (
      !count(s.queries) ||
      !count(s.cacheHits) ||
      s.cacheHits > s.queries ||
      (s.warningHome !== undefined && s.warningHome !== 0 && !homes.has(s.warningHome)) ||
      (s.warningEdge !== undefined && !count(s.warningEdge))
    )
      return false;
    const a = s.attack;
    if (
      a &&
      (!riskIndex(a.risk) ||
        !result.includes(a.status) ||
        (a.home !== 0 && !homes.has(a.home)) ||
        (a.edge !== 0 && !game.links.has(a.edge)) ||
        !Number.isFinite(a.until) ||
        (a.loss !== undefined && !count(a.loss)) ||
        (a.nextPenalty !== undefined && (!Number.isFinite(a.nextPenalty) || a.nextPenalty < 0)) ||
        (a.sources !== undefined &&
          (!Array.isArray(a.sources) || !a.sources.every((id) => homes.has(id)) || !Number.isFinite(a.next))))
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
        (entry.home !== 0 && !known.has(entry.home))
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
  // Junk carries no reward, so an unreadable flood is simply discarded.
  function restoreFlood(game) {
    const s = game.s,
      ids = new Set();
    s.junk = s.junk.filter((o) => {
      const e = o && game.links.get(o.route?.[o.step]);
      const ok =
        o?.junk === true &&
        count(o.id) &&
        o.id < s.junkId &&
        !ids.has(o.id) &&
        game.nodes.get(o.home)?.kind === "home" &&
        game.nodes.get(o.dst)?.kind === "santa" &&
        game.nodes.has(o.at) &&
        Array.isArray(o.route) &&
        count(o.step) &&
        o.step <= o.route.length &&
        Number.isFinite(o.since) &&
        ["ready", "queued", "working", "travel"].includes(o.phase) &&
        (o.phase !== "travel" || (!!e && o.edge === e.id && (e.a === o.at || e.b === o.at))) &&
        (!["travel", "working"].includes(o.phase) ||
          (Number.isFinite(o.progress) && Number.isFinite(o.duration) && o.duration > 0));
      if (ok) ids.add(o.id);
      return ok;
    });
    game.dropStrayJunk();
  }
  const GIFTS = ["budget", "lines", "santas", "rep", "double", "shield"];
  function validNight(s) {
    const spares = s.spares;
    return (
      (s.perTown === undefined || s.perTown === HOMES_PER_AREA) &&
      [s.earned, s.grown, s.filtered, s.served, s.gifts, s.shield, spares?.router, spares?.santa].every(
        count,
      ) &&
      count(s.junkId) &&
      Array.isArray(s.junk) &&
      [s.responseTime, s.doubleUntil, s.dusk].every((v) => Number.isFinite(v) && v >= 0) &&
      s.dusk <= s.time &&
      Number.isFinite(s.clockOffset) && s.clockOffset >= 0 && s.clockOffset <= NIGHT - 300 &&
      s.grown <= s.delivered &&
      typeof s.guide === "boolean" &&
      typeof s.autoWire === "boolean" &&
      count(s.works) &&
      s.works <= WORKS.length &&
      count(s.business) &&
      s.business <= BUSINESS.length &&
      (s.seed === undefined || (Number.isSafeInteger(s.seed) && s.seed > 0)) &&
      count(s.ground) &&
      s.ground < 1000 &&
      Array.isArray(s.gone) &&
      s.gone.every((id) => count(id) && id > 0 && id < s.nextId) &&
      typeof s.cleared === "boolean" &&
      Array.isArray(s.gains) &&
      s.gains.length === s.recent.length &&
      s.gains.every(count) &&
      (s.gift === null || (Array.isArray(s.gift) && s.gift.length > 0 && s.gift.every((g) => GIFTS.includes(g))))
    );
  }
  const OP_TYPES = ["lease", "dry", "act", "jam", "clear", "alert", "attack", "harm", "held", "over", "recover", "fault", "fixed"];
  function validWatch(game) {
    const s = game.s,
      word = (v) => typeof v === "string" && /^[A-Za-z0-9-]{1,24}$/.test(v);
    if (![s.raids, s.brisk, s.leaks].every(count)) return false;
    if ([s.reserve, s.blocks].some((v) => v !== undefined && !count(v))) return false;
    if (
      s.wake !== null &&
      (!s.wake || !count(s.wake.risk) || s.wake.risk >= TECH.length || !count(s.wake.home) || !Number.isFinite(s.wake.since))
    )
      return false;
    if (![s.jams, s.faults, s.ops].every(Array.isArray) || s.ops.length > OPS) return false;
    let last = null;
    for (const row of s.ops) {
      if (
        !row ||
        !count(row.no) ||
        (last && row.no !== last.no + 1) ||
        !Number.isFinite(row.time) ||
        row.time < (last?.time ?? 0) ||
        row.time > s.time ||
        !OP_TYPES.includes(row.type) ||
        (row.code !== undefined && !word(row.code)) ||
        ["part", "from", "home", "homes", "a", "b", "cost", "risk"].some((k) => row[k] !== undefined && !count(row[k])) ||
        (row.risk !== undefined && row.risk >= TECH.length)
      )
        return false;
      last = row;
    }
    // What is jammed or broken now can be found again, so a doubtful entry
    // is dropped instead of the whole game.
    const there = (id) => game.nodes.has(id) || game.links.has(id);
    s.jams = s.jams.filter(
      (j) => j && there(j.part) && [j.from, j.count, j.peak].every(count) && [j.since, j.wait, j.calm].every(Number.isFinite),
    );
    s.faults = s.faults.filter(
      (f) => f && word(f.code) && count(f.part) && Number.isFinite(f.since) && Array.isArray(f.homes) && f.homes.every(count),
    );
    return true;
  }
  function validOutside(game) {
    const per = game.perTown;
    const { outside: t, time, sandbox } = game.s;
    if (t == null) return true;
    const elapsed = (n, start = 0) => Number.isFinite(n) && n >= 0 && n <= time - start;
    const homes = game.homes(),
      gone = new Set(game.s.gone);
    // Houses are listed in the order they came, until one makes room.
    const at = (i, id) => (gone.size ? gone.has(id) || homes.some((h) => h.id === id) : homes[i]?.id === id);
    if (
      sandbox ||
      !["offer", "wiring", "done"].includes(t.phase) ||
      !elapsed(t.start) ||
      !at(per, t.home) ||
      (!gone.has(t.home) && game.nodes.get(t.home)?.region !== 1) ||
      !count(t.router) ||
      (t.seen !== undefined && typeof t.seen !== "boolean")
    )
      return false;
    if (t.phase !== "done") {
      const router = game.nodes.get(t.router);
      if (router?.kind !== "router" || router.region !== 0 || t.trial || homes.length !== per + 1)
        return false;
      if (t.phase === "offer") return true;
      const local = game.nodes.get(t.local),
        base = game.nodes.get(t.base),
        trunk = game.links.get(t.trunk);
      return (
        local?.kind === "isp" &&
        local.region === 1 &&
        base?.kind === "isp" &&
        base.region === 0 &&
        !!trunk &&
        trunk.a === base.id &&
        trunk.b === local.id
      );
    }
    // After the lesson the player can dismantle either provider or change routes.
    if (![t.local, t.base, t.trunk].every((id) => id === undefined || count(id)) || !elapsed(t.delivered, t.start)) return false;
    const trial = t.trial;
    if (!trial) return homes.length === per + 1 || (gone.size > 0 && homes.length <= per + 1);
    return (
      at(per + 1, trial.id) &&
      elapsed(trial.start) &&
      [trial.hint, trial.connected, trial.delivered].every(
        (v) => v === undefined || elapsed(v, trial.start),
      ) &&
      Array.isArray(trial.attempts) &&
      trial.attempts.length <= 20 &&
      trial.attempts.every(
        (a) =>
          a &&
          elapsed(a.at, trial.start) &&
          count(a.dest) &&
          (a.kind === "empty" || endpointKind(a.kind)) &&
          ["connected", "rejected", "released"].includes(a.result),
      )
    );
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
      ![state.sandbox, state.started, state.ended, state.opening, state.announced ?? false].every(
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
      !validPlots(state) || !local.valid(state) ||
      state.routing > ROUTING.length ||
      state.rep > 100 ||
      state.security > TECH.length ||
      state.risk >= TECH.length
    )
      return null;
    if (![state.nextHome, state.nextRisk].every(Number.isFinite)) return null;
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
    const legacy = state.networkModel === undefined;
    const oldProviders = legacy || state.networkModel === 1;
    const oldLan = oldProviders || state.networkModel === 2;
    if (!oldLan && state.networkModel !== 3) return null;
    const movedHomes = new Set(),
      direct = new Map();
    const providers = new Set();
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
    const addresses = new Set();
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
      if (
        n.airUntil !== undefined &&
        (n.kind !== "radio" || !Number.isFinite(n.airUntil) || n.airUntil < 0 || n.airUntil > state.time + 2)
      )
        return null;
      if (n.wanPort !== undefined && (n.kind !== "router" || n.wanPort !== true)) return null;
      if (n.kind === "firewall") n.optimized = state.security > 0;
      if (n.kind === "firewall" && !["monitor", "limit", "block"].includes(n.filterMode)) return null;
      if (n.pool !== undefined && (n.kind !== "isp" || !count(n.pool) || n.pool > 253)) return null;
      if (n.lease !== undefined && (n.kind !== "home" || !count(n.lease))) return null;
      if (n.fixed !== undefined && (n.fixed !== true || hw.device(n))) return null;
      if (n.kind === "dns" && (!n.cache || ![n.cache.toy, n.cache.game].every(Number.isFinite))) return null;
      if (!Number.isSafeInteger(n.region) || n.region < 0 || n.region >= state.regions) return null;
      if (n.kind === "isp") {
        if (oldProviders) legacyISP(n, providers);
        const shared = n.asIndex === OWN_AS || (n.asIndex === CONTRACT_AS && n.region < 2);
        if (!shared && ((n.asIndex !== n.region && n.asIndex !== -n.id) || providers.has(n.asIndex))) return null;
        providers.add(n.asIndex);
      }
      const a = region(state.plots?.[n.region] ?? n.region);
      if (Math.abs(a.x - n.x) >= AREA_W / 2 || Math.abs(a.y - n.y) >= AREA_H / 2) return null;
      if (!hw.device(n)) {
        // Readdress only the first three clients from the old shared LAN.
        // Hosts already assigned on the subscriber subnet keep their IPs.
        if (oldLan && n.kind === "home" && n.region === 0 && homes.size < 3 && n.lan === 0)
          movedHomes.add(n.id);
        if (legacy || movedHomes.has(n.id)) assignEndpoint(n, state.nodes);
        if (n.lan !== hw.lanFor(n) || !count(n.host) || n.host < 2 || n.host > 254) return null;
        const address = hw.subnet(n) + n.host;
        if (addresses.has(address)) return null;
        addresses.add(address);
      }
      if (n.kind === "home") homes.add(n.id);
    }
    if (!homes.size) return null;
    const mountedRouters = new Set();
    const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
    const pairs = new Set(),
      obsolete = new Set();
    for (const e of state.links) {
      const pair = [e.a, e.b].sort((x, y) => x - y).join("/");
      if (pairs.has(pair)) return null;
      pairs.add(pair);
      const a = nodeMap.get(e.a),
        b = nodeMap.get(e.b);
      if (!a || !b || a === b || e.kind !== "link") return null;
      if (e.mounted !== undefined) {
        const [router, santa] = a.kind === "router" ? [a, b] : [b, a];
        if (
          e.mounted !== true ||
          router.kind !== "router" ||
          santa.kind !== "santa" ||
          mountedRouters.has(router.id) ||
          (a.x !== b.x && a.y !== b.y) ||
          Math.abs(dist(a, b) - 80) > 0.001 ||
          Math.abs(e.len - 80) > 0.001
        )
          return null;
        mountedRouters.add(router.id);
      }
      if (hw.pairError(a, b)) {
        const [home, server] = a.kind === "home" ? [a, b] : [b, a];
        if (movedHomes.has(home.id) && server.kind === "santa" && server.region === home.region)
          direct.set(e.id, home);
        else if (legacy) obsolete.add(e.id);
        else return null;
      }
      if (e.standby !== undefined && (e.standby !== true || e.medium === "radio")) return null;
      for (const until of [e.txA, e.txB])
        if (until !== undefined && (!Number.isFinite(until) || until < 0 || until > state.time + 2))
          return null;
      if (state.perTown === undefined) e.medium = hw.medium(a, b);
      if (e.medium !== hw.medium(a, b)) return null;
      if (
        e.medium === "radio" &&
        (e.level !== (a.kind === "radio" ? a : b).level ||
          e.spent !== 0 ||
          e.txA !== undefined ||
          e.txB !== undefined ||
          e.path?.length !== 2)
      )
        return null;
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
    // Preserve v3 campaigns. Refund only obsolete cables, then retry
    // interrupted orders without inventing a loss, reward or new request.
    state.networkModel = 3;
    if (legacy) {
      state.links = state.links.filter((e) => {
        if (!obsolete.has(e.id)) return true;
        if (!state.sandbox) state.points += e.spent;
        return false;
      });
      if (state.attack && obsolete.has(state.attack.edge)) state.attack.edge = 0;
      for (const n of state.nodes) if (hw.gateway(n)) n.policy = { toy: 0, game: 0 };
    }
    if (
      state.discovered !== undefined &&
      (!state.discovered ||
        typeof state.discovered !== "object" ||
        Array.isArray(state.discovered) ||
        Object.values(state.discovered).some((v) => v !== true))
    )
      return null;
    const game = new Game(state);
    if (!validNight(state)) return null;
    if (!validWatch(game)) return null;
    // The old finite DHCP reserve is retired. Keep host choices, assets,
    // balance and the other operational events, including in-flight orders.
    delete state.reserve;
    delete state.blocks;
    for (const n of state.nodes) {
      delete n.lease;
      delete n.pool;
    }
    state.faults = state.faults.filter((f) => f.code !== "address");
    const ops = state.ops.filter((row) =>
      row.type !== "alert" && !(row.code === "business" && row.a === 1) && row.type !== "lease" && row.type !== "dry" && row.code !== "addresses" &&
      !(row.code === "address" && row.type !== "act"));
    if (ops.length !== state.ops.length) {
      const last = state.ops.at(-1).no;
      state.ops = ops.map((row, i) => ({ ...row, no: last - ops.length + i + 1 }));
    }
    if (!validOutside(game)) return null;
    if (legacy) game.migratedLinks = obsolete.size;
    for (const n of state.nodes) {
      if (n.kind === "radio" && game.radioLoad(n) && !game.uplink(n)) return null;
      if (n.kind === "home" && game.parent(n)?.kind === "radio" && game.radioReserved(n)) return null;
      if (n.kind === "home" && state.gone.includes(n.id)) return null;
      const peers = [];
      for (const edge of game.neighbors(n)) {
        // Validate the historic route before repatching the old client port.
        if (n.kind === "santa" && direct.has(edge.id)) continue;
        const peer = game.nodes.get(other(edge, n.id));
        if (hw.socketError(n, peer, peers)) return null;
        peers.push(peer);
      }
    }
    if (!validRecords(game, homes)) return null;
    // Old forecasts have no effect. Do not charge again on reload, or
    // collect missed intervals for an attack from an earlier version.
    if (state.brisk > state.raids) state.brisk = 0;
    delete state.announced;
    delete state.warningHome;
    delete state.warningEdge;
    if (state.attack?.harm && state.attack.status !== "blocked")
      state.attack.nextPenalty ??= state.time + LOSS_INTERVAL;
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
          (order.lookup.started !== undefined &&
            (!Number.isFinite(order.lookup.started) ||
              order.lookup.started < 0 ||
              order.lookup.started > state.time ||
              order.lookup.started > until)) ||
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
      if (!Array.isArray(order.route)) return null;
      if (legacy) order.trace = [];
      if (!validRequestInfo(order) || !validTrace(order.trace)) return null;
      if (
        [order.readySince, order.workAt, order.entered].some(
          (value) => value !== undefined && (!Number.isFinite(value) || value > state.time),
        )
      )
        return null;
      if (order.workAt !== undefined && !Number.isFinite(order.entered)) return null;
      if (
        order.retransmit !== undefined &&
        (order.retransmit !== true || !order.gift || order.phase !== "ready")
      )
        return null;
      if (legacy && order.route.some((id) => obsolete.has(id))) game.retry(order, false);
      if (order.flight || order.frameTimes || order.received !== undefined) {
        const f = order.flight;
        if (
          order.phase !== "travel" ||
          !validHop(f) ||
          f.edge !== order.edge ||
          f.from !== order.at ||
          f.to !== (game.links.has(order.edge) ? other(game.links.get(order.edge), order.at) : null) ||
          f.gift !== order.gift ||
          !Number.isFinite(f.started) ||
          f.started > state.time ||
          !count(order.received) ||
          order.received >= f.frames ||
          !Array.isArray(order.frameTimes) ||
          order.frameTimes.length !== f.frames ||
          order.frameTimes.at(-1) !== order.duration ||
          !order.frameTimes.every((t, i, times) => Number.isFinite(t) && t > (times[i - 1] || 0))
        )
          return null;
      }
      if (order.route.some((id) => !game.links.has(id))) return null;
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
        const home = nodeMap.get(order.home);
        const forward = order.gift ? order.route.slice().reverse() : order.route;
        const nodes = game.stops(home, forward);
        let access = 0;
        for (let i = 1; i < nodes.length; i++) {
          if (nodes[i - 1].kind === "ix" && nodes[i - 2]?.asIndex === nodes[i].asIndex) {
            access = -1;
            break;
          }
          access = hw.accessStep(home, access, nodes[i - 1], nodes[i]);
          if (access < 0) break;
        }
        const areas = game.asPath(home, forward);
        if (access < 0 || areas.length !== new Set(areas).size || (state.routing < 2 && areas.length > 2)) {
          if (!oldProviders && !(access < 0 && movedHomes.has(home.id))) return null;
          game.retry(order, false);
          continue;
        }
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
          !["removed", "full", "late", "timeout", "attack"].includes(state.lastPenalty.reason)) ||
        typeof state.lastPenalty.cause !== "string" ||
        /[<>&]/.test(state.lastPenalty.cause))
    )
      return null;
    state.events = [];
    // Convert legacy joints to ordinary LAN cables. Preserve link IDs and
    // queues, including traffic already in flight on any incident cable.
    for (const id of mountedRouters) {
      const router = game.nodes.get(id);
      const links = game.neighbors(router);
      const lan = links.find((e) => e.mounted);
      delete lan.mounted;
      const santa = game.nodes.get(other(lan, id));
      const sites = router.starter ? [{ x: 600, y: 427 }] : [];
      for (const radius of [165, 215, 280, 350, 440]) {
        const angle = Math.atan2(router.y - santa.y, router.x - santa.x);
        for (let i = 0; i < 16; i++) {
          const a = angle + (i * Math.PI) / 8;
          sites.push({
            x: Math.round(santa.x + radius * Math.cos(a)),
            y: Math.round(santa.y + radius * Math.sin(a)),
          });
        }
      }
      const site = sites.find(
        (p) => game.regionAt(p)?.index === router.region && !game.placeError("router", p.x, p.y, router),
      );
      if (!site) continue;
      Object.assign(router, site);
      for (const e of links) {
        e.path = game.plan(router, game.nodes.get(other(e, id)));
        if (e.a !== id) e.path.reverse();
        e.len = pathLength(e.path);
      }
    }
    // A direct starter cable used to occupy an extra Santa port. Preserve the
    // paid cable and its upgrades when the gateway has room. A full gateway
    // must never discard the rest of a valid save or charge a new cable.
    for (const [id, home] of direct) {
      const cable = game.links.get(id);
      const server = game.nodes.get(other(cable, home.id));
      const uplink = game.neighbors(server).find((e) => !direct.has(e.id));
      const lan = uplink && game.nodes.get(other(uplink, server.id));
      const starter = state.nodes.find((n) => n.kind === "router" && n.starter && n.region === home.region);
      const router = lan?.kind === "router" ? lan : starter;
      if (router && !game.wireError(home, router)) {
        game.wire(home, router);
        if (!uplink && server.starter) game.connect(server, router, undefined, true);
        game.rewiredHomes = (game.rewiredHomes || 0) + 1;
      } else {
        state.links = state.links.filter((e) => e !== cable);
        if (!state.sandbox) state.points += cable.spent;
        if (state.attack?.edge === id) state.attack.edge = 0;
        game.migratedLinks = (game.migratedLinks || 0) + 1;
        game.reindex();
      }
    }
    if (legacy || direct.size) game.refreshDefense();
    restoreFlood(game);
    return game;
  }
  // The seed decides the hills around the town and the planet it stands on.
  // Without one the ground is flat, as in every town from before.
  function fresh(sandbox = false, seed = undefined) {
    const state = empty(sandbox);
    if (seed !== undefined) state.seed = seed;
    const g = new Game(state);

    const santa = g.add("santa", 400, 315, "toy", true);
    const router = g.add("router", 600, 427, null, true);
    const home = g.add("home", 800, 350, "toy", true);
    for (const n of [santa, router, home]) n.starter = true;
    g.connect(santa, router, 0.52, true);
    g.s.opening = true;
    if (!sandbox) Object.assign(g.s, { guide: true, points: ALLOWANCE });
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
    WORKS,
    BUSINESS,
    OWN_AS,
    PLUGS,
    MOVING_FEE,
    asName,
    region,
    adjacent,
    tileAt,
    AREA_W,
    AREA_H,
    HOMES_PER_AREA,
    PACE,
    HOME_GAP,
    FIRST_HOMES,
    ALLOWANCE,
    NIGHT,
    GIFT_TIMES,
    FIRST_RISK,
    RISK_GAP,
    RANKS,
    RUSH,
    COST,
    REWARD,
    tariff,
    ISP_FEE,
    LATE,
    TIMEOUT,
    LOSS_INTERVAL,
    FLOOD_TIME,
    RATE_WINDOW,
    X,
    Y,
    DT,
    dist,
    other,
    service,
    capacity,
    bandwidth,
    radioRate,
    packets,
    wireBytes,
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
