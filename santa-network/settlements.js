"use strict";
// Regional access networks. A plot is a fixed piece of land, while a region
// is a LAN in the save. Previewing land never starts clocks, creates orders,
// draws from gameplay randomness or changes the owner of a plot.
const Settlements = (() => {
  const Landform = typeof module !== "undefined" ? require("./land.js") : Land;
  const firms = [
    { id: "tt", name: "TT&T", as: 64592, color: "#875895", x: -1, y: -2, width: 3, height: 4 },
    { id: "sk", name: "Snowlink", as: 64593, color: "#b56b31", x: 2, y: -1, width: 2, height: 2 },
  ];
  const fresh = () => ({ tiers: {}, peers: {}, bought: {}, built: [], returns: 0, earned: 0 });
  const valid = (s) => {
    const v = s.market;
    if (v === undefined) return true;
    const int = (n) => Number.isSafeInteger(n) && n >= 0;
    const object = (x) => x && typeof x === "object" && !Array.isArray(x);
    const tiles = new Set(s.plots);
    return object(v) && int(v.returns) && int(v.earned) &&
      Array.isArray(v.built) && new Set(v.built).size === v.built.length && v.built.every((id) => tiles.has(id)) &&
      object(v.tiers) && Object.entries(v.tiers).every(([id, n]) => String(+id) === id && tiles.has(+id) && int(n) && n <= 4) &&
      [v.peers, v.bought].every((o) => object(o) && Object.entries(o).every(([id, n]) =>
        firms.some((f) => f.id === id) && int(n) && (o === v.bought ? n <= 6 : n < s.nextId)));
  };
  const low = (hills, p) => hills.every((h) => Landform.rise(h, p) < 27);
  // A main street, a side road and small groups along the river. The first
  // house, exchange building and optical terminal are real construction sites.
  function survey(g, N, tile) {
    const area = N.region(tile), hills = g.landAt(tile).hills;
    const roll = Landform.dice((g.s.seed ?? 1) * 3481 + tile * 7907 + 17);
    const dry = (p, gap) => low(hills, p) && !g.country.wet(p, gap);
    const inner = (p) => Math.abs(p.x - area.x) < 458 && Math.abs(p.y - area.y) < 314;
    const lots = [];
    for (let row = -2; row <= 2; row++) for (let col = -3; col <= 3; col++) {
      const p = { x: area.x + 135 * col + Math.round(roll() * 44 - 22), y: area.y + 128 * row + Math.round(roll() * 40 - 20) };
      const bank = g.country.shore(p);
      if (bank >= 55 && low(hills, p)) lots.push({ ...p, score: roll() + Math.abs(bank - 92) / 330 + Math.hypot(col, row) * 0.18 });
    }
    lots.sort((a, b) => a.score - b.score);
    if (lots.length < 4) {
      for (let dy = -300; dy <= 300; dy += 70) for (let dx = -440; dx <= 440; dx += 70) {
        const p = { x: area.x + dx, y: area.y + dy };
        if (dry(p, 36) && lots.every((q) => N.dist(p, q) > 108)) lots.push(p);
      }
    }
    const first = lots[0];
    const near = lots.slice(1).sort((p, q) => N.dist(p, first) - N.dist(q, first));
    const office = near[0], terminal = near.find((p) => N.dist(p, office) > 100 && N.dist(p, first) > 110);
    const lane = Math.atan2(office.y - first.y, office.x - first.x);
    const homes = [first];
    for (let i = 0; i < 100; i++) {
      const row = (i % 4) - 1.5;
      const u = Math.ceil(i / 8) * (i % 8 < 4 ? 26 : -26) + 5 * roll();
      const v = row * 34 + 10 * Math.sin(u / 80);
      const p = { x: Math.round(first.x + u * Math.cos(lane) - v * Math.sin(lane)),
        y: Math.round(first.y + u * Math.sin(lane) + v * Math.cos(lane)) };
      if (inner(p) && dry(p, 16) && homes.every((q) => N.dist(p, q) > 21) &&
          [office, terminal].every((q) => N.dist(p, q) > 28)) homes.push(p);
    }
    // Neighbours also exist when they do not yet request presents.
    return { tile, area, first, office, terminal, lots, homes, lane, hills,
      size: tile < 4 ? 16 : 16 * 2 ** (1 + Math.floor(roll() * 3)),
      family: 2.15 + roll() * 0.8, demand: 0.07 + roll() * 0.13 };
  }

  // Allocate each household once, including when there is less domestic
  // capacity left than the combined customer bases. Quotes use this exact
  // order as well, so they show the net change in both reach and revenue.
  function settlement(firms, direct, remaining, join = null) {
    let via = 0, credit = 0;
    for (const f of firms) {
      const visitors = f.live || f.id === join ? Math.min(remaining, f.customers) : 0;
      const share = Math.min(1, direct / Math.max(1, f.customers));
      const fee = visitors ? Math.floor(6 * share) + 1 : 0;
      if (!join) Object.assign(f, { visitors, credit: fee, seller: direct >= f.customers });
      remaining -= visitors;
      via += visitors;
      credit += fee;
    }
    return { via, credit };
  }

  class Market {
    constructor(game, N) {
      this.g = game;
      this.N = N;
      this.places = new Map();
    }
    get s() { return this.g.s; }
    get data() { return this.s.market; }
    survey(tile) {
      if (!this.places.has(tile)) this.places.set(tile, survey(this.g, this.N, tile));
      return this.places.get(tile);
    }
    // Walk a connected perimeter. Ordinary growth is still available, in
    // spiral order, even for a player who never visits the regional planner.
    frontier() {
      const owned = new Set(this.s.plots), edge = new Set();
      for (const tile of owned) for (const v of this.N.adjacent(tile)) if (!owned.has(v)) edge.add(v);
      return [...edge].sort((a, b) => a - b);
    }
    get phase() {
      return this.s.started && !this.s.guide ? Math.min(6, Math.floor(Math.max(0, this.s.time - this.s.dusk) / 165)) : 0;
    }
    companies() {
      if (this.firmsAt === this.phase + ":" + this.g.revision) return this.firms;
      this.firmsAt = this.phase + ":" + this.g.revision;
      this.firms = firms.map((company, i) => {
        const freeze = this.data.bought[company.id], tier = freeze ?? this.phase;
        const tiles = [];
        const direction = i ? 1 : -1;
        for (let j = 0; j < company.width * company.height + tier; j++) {
          const x = company.x + Math.floor(j / company.height) * direction;
          const y = company.y + (j % company.height);
          tiles.push(this.N.tileAt(x, y));
        }
        return { ...company, tiles, tier, acquired: freeze !== undefined };
      });
      return this.firms;
    }
    company(tile) {
      return this.companies().find((company) => company.tiles.includes(tile));
    }
    // Only a PoP on the working side of a server router is a regional uplink.
    // Do not traverse a disconnected backup or rely on the drawn proximity.
    online() {
      const revision = this.g.revision + "/" + this.s.routing;
      if (this.lastRevision === revision) return this.onlineNodes;
      const g = this.g, lit = new Set(), seen = new Set();
      // In reverse, we must encounter the server router *before* entering
      // an AS. A switch on its own cannot provide a route to another LAN.
      const paths = new Map();
      const queue = this.s.nodes.filter((n) => n.kind === "santa" && !n.nextJob).map((n) => [n, false, null]);
      for (const [n, routed, parent] of queue) {
        const key = n.id * 2 + Number(routed);
        if (seen.has(key)) continue;
        seen.add(key);
        const hop = { id: n.id, parent };
        if (routed) {
          lit.add(n.id);
          if (n.kind === "isp") paths.set(n.id, hop);
        }
        // A local exchange is an endpoint, not a free transit route.
        if (this.N.hw.exchange(n)) continue;
        for (const e of g.neighbors(n)) {
          const v = g.nodes.get(this.N.other(e, n.id));
          if (e.standby || !this.N.hw.device(v) || v.kind === "dns") continue;
          if (v.kind === "isp" && !routed) continue;
          if (this.N.hw.exchange(v) && !this.s.sandbox && this.s.routing < 2) continue;
          queue.push([v, routed || v.kind === "router" || v.kind === "border", hop]);
        }
      }
      this.paths = paths;
      this.lastRevision = revision;
      return (this.onlineNodes = lit);
    }
    sites() {
      const online = this.online();
      return this.s.nodes.filter((n) => n.kind === "isp" && n.asIndex === this.N.OWN_AS && online.has(n.id));
    }
    border(company, tile) {
      return company.tiles.includes(tile) || this.N.adjacent(tile).some((t) => company.tiles.includes(t));
    }
    // The physical exchange is shared. Membership of the exchange never
    // grants routes to an ISP for which a bilateral agreement is missing.
    attachment(ix) {
      if (ix?.kind !== "ix") return null;
      const live = this.online();
      for (const line of this.g.neighbors(ix)) {
        const pop = this.g.nodes.get(this.N.other(line, ix.id));
        if (!line.standby && pop.asIndex === this.N.OWN_AS && live.has(pop.id)) return { pop, line };
      }
      return null;
    }
    // Other operators own the far end. They use their existing surveyed
    // offices rather than adding player-owned nodes in unowned territory.
    nearest(company, from) {
      let best = null;
      for (const tile of company.tiles) {
        const office = this.survey(tile).office, distance = this.N.dist(from, office);
        if (!best || distance < best.distance) best = { tile, office, distance };
      }
      return best;
    }
    circuit(company) {
      const ix = this.g.nodes.get(this.data.peers[company.id]);
      if (company.acquired || ix?.kind !== "ix") return null;
      const far = this.nearest(company, ix);
      const port = this.attachment(ix);
      const online = port && (this.s.routing >= 2 || this.s.sandbox);
      // Exactly the same cable and exchange must work in both directions.
      const request = [];
      if (online) {
        request.push(company.id, ix.id);
        for (let hop = this.paths.get(port.pop.id); hop; hop = hop.parent) request.push(hop.id);
      }
      return { ...far, ix, ...port, request, reply: request.slice().reverse() };
    }
    // Choose the nearest legal pad on the PoP's side of the boundary.
    // Use normal placement clearances without unlocking manual IX builds.
    pad(pop, office) {
      const g = this.g;
      const direction = Math.atan2(office.y - pop.y, office.x - pop.x);
      for (let r = 144; r <= 1200; r += 60) {
        const steps = Math.ceil(r / 10);
        for (let i = 0; i < steps; i++) {
          const angle = direction + Math.PI * 2 * Math.ceil(i / 2) * (i % 2 ? 1 : -1) / steps;
          const x = Math.round(pop.x + r * Math.cos(angle)), y = Math.round(pop.y + r * Math.sin(angle));
          const spot = { id: this.s.nextId, kind: "ix", x, y, region: pop.region, level: 0 };
          if (!g.placeError("ix", x, y, spot)) return spot;
        }
      }
      return null;
    }
    // A real house represents its growing neighbourhood only when its
    // working access path is fibre or radio. A cut immediately removes it.
    service(index, homes) {
      const g = this.g;
      const connected = homes.filter((h) => g.served(h) && !g.needsTLS(h));
      const access = connected.find((h) => {
        const parent = g.parent(h);
        return parent && ["olt", "splitter", "radio"].includes(parent.kind);
      });
      const pop = this.s.nodes.find((n) => n.region === index && n.kind === "isp" &&
        n.asIndex === this.N.OWN_AS && this.online().has(n.id));
      return { connected: connected.length, access, pop };
    }
    census() {
      const g = this.g, s = this.s, m = this.data;
      const key = [g.revision, this.phase, s.security, s.business, s.routing].join("/");
      if (this.countKey === key) return this.counted;
      const towns = new Map(), groups = s.plots.map(() => []);
      for (const h of g.homes()) groups[h.region].push(h);
      const firms = this.companies().map((company) => {
        const circuit = this.circuit(company);
        const live = !!circuit?.reply.length;
        return { ...company, ix: circuit?.ix, circuit, live, customers: 0 };
      });
      const all = new Set([...s.plots, ...firms.flatMap((v) => v.tiles)]);
      let direct = 0, personal = 0, footprint = 0;
      const sites = this.sites();
      for (const tile of all) {
        const firm = firms.find((v) => v.tiles.includes(tile));
        const i = s.plots.indexOf(tile);
        const access = i < 0 ? { connected: 0 } : this.service(i, groups[i]);
        const tier = m.tiers[tile] || 0, capacity = tier ? 4 ** (tier + 1) : 0;
        const local = Math.max(access.connected, access.access && access.pop ? capacity : 0);
        const outside = firm && !firm.acquired ? firm.tier >= 3 && this.survey(tile).size >= 64 ? 64 : 16 : 0;
        // Migrating customers keep a single identity. Selling, peering and
        // taking a competing route can never count the same household twice.
        const other = Math.max(0, outside - local);
        if (firm) firm.customers += other;
        direct += local;
        personal += access.connected;
        if (sites.some((v) => v.region === i) && local > 0) footprint++;
        towns.set(tile, { ...access, tile, index: i, homes: groups[i] || [], tier, local, other, firm });
      }
      const missing = g.homes().length - personal;
      // The domestic market covers 4,096 of the planet's 262,144 homes.
      // The remainder are built into the world simulation, never added again.
      const limit = Math.max(0, 4096 - missing);
      direct = Math.min(limit, direct);
      const { via, credit } = settlement(firms, direct, limit - direct);
      for (const firm of firms) firm.price = 1400 + 120 * firm.tiles.length + 5 * firm.customers;
      this.countKey = key;
      return (this.counted = { towns, firms, direct, via, credit, total: direct + via, missing, personal, footprint, sites });
    }
    // A copy by value goes into the world, never a reference to a house or
    // the local graph. Local deliveries are already counted by neighbours().
    report() {
      const { direct, via, personal, credit } = this.census();
      return { direct, via, personal, credit };
    }
    view(tile) {
      const terrain = this.survey(tile);
      const record = this.census().towns.get(tile) || { tile, index: -1, homes: [], tier: 0, local: 0, other: 0 };
      const { local, other, tier } = record;
      const households = Math.max(terrain.size + (tier ? 4 ** tier : 0), tier ? 4 ** (tier + 1) : 0, local + other);
      return { ...terrain, ...record, roofs: terrain.homes, country: this.g.country, households,
        population: Math.ceil(households * terrain.family), unserved: households - local - other,
        demand: Math.ceil(households * terrain.demand), sizeName: households >= 256 ? "都市" : households >= 64 ? "町" : "村" };
    }
    cost(price, reasons) {
      const short = this.s.sandbox ? 0 : Math.max(0, price - this.g.spendable());
      return { price, short, reasons, ok: !reasons.length && !short };
    }
    expansion(tile) {
      const s = this.s, g = this.g, reasons = [];
      if (!Number.isSafeInteger(tile) || !this.frontier().includes(tile)) return this.cost(0, ["進出先は自社の町に隣接するマスです"]);
      if (s.ended || s.opening || s.guide || g.teachingISP()) reasons.push("最初の町で配線を覚え、町外への配送を完了");
      if (s.regions < 4) reasons.push("4つの町を開く（現在 " + s.regions + "）");
      if (!s.business) reasons.push("「ISPになる」を研究");
      if (!this.sites().length) reasons.push("自社のPoPをサンタの網につなぐ");
      const village = this.survey(tile);
      const price = 150 + 30 * Math.min(12, s.regions - Math.min(4, s.regions)) + 10 * Math.ceil(village.size / 32);
      const position = village.lots.find((p) => s.nodes.every((n) => this.N.dist(n, p) >= 115) &&
        s.links.every((e) => e.medium === "radio" || this.N.pathDistance(p, g.path(e)) >= 48));
      if (!position) reasons.push("区画を横切る回線を移動");
      return { ...this.cost(price, reasons), position };
    }
    expand(tile) {
      const plan = this.expansion(tile);
      if (!plan.ok) return null;
      const g = this.g, area = g.openRegion(tile);
      if (!area) return null;
      const h = g.insertNode("home", plan.position.x, plan.position.y, tile % 3 === 0 ? "game" : "toy", 0);
      h.named = true;
      this.data.built.push(tile);
      g.pay(plan.price);
      g.s.nextHome = Math.max(g.s.nextHome, g.s.time + g.settlementGap());
      g.event("home", { id: h.id, region: area.index });
      return h;
    }
    rollout(tile) {
      const v = this.census().towns.get(tile), reasons = [];
      if (!v || v.index < 0 || v.tier === 4 || this.s.ended) return this.cost(0, ["この区画では増設できません"]);
      const next = 4 ** (v.tier + 2);
      if (!this.s.business) reasons.push("「ISPになる」を研究");
      if (!v.pop) reasons.push("町のPoPを幹線に接続");
      if (!v.access) reasons.push("家をOLTか基地局経由で開通");
      const need = [0, 3, 5, 9][v.tier];
      if (this.s.regions < need) reasons.push(need + " 町に進出");
      if (v.tier > 0 && v.access && this.g.parent(v.access).level < v.tier) reasons.push("家につながる設備を Lv. " + (v.tier + 1) + " に強化");
      if (v.tier > 1 && v.pop && v.pop.level < v.tier - 1) reasons.push("PoPを Lv. " + v.tier + " に強化");
      const { direct, missing } = this.census();
      if (direct >= 4096 - missing) reasons.push(missing ? "未接続の家を先に開通" : "国内の全世帯が開通済み");
      const added = Math.max(0, Math.min(next - v.local, 4096 - missing - direct));
      return { next, added, ...this.cost([95, 320, 880, 2150][v.tier], reasons) };
    }
    commission(tile) {
      const plan = this.rollout(tile);
      if (!plan.ok) return false;
      this.g.pay(plan.price);
      this.data.tiers[tile] = (this.data.tiers[tile] || 0) + 1;
      this.g.revision++;
      return true;
    }
    peering(id) {
      const g = this.g, s = this.s, c = this.census(), reasons = [];
      const f = c.firms.find((v) => v.id === id);
      if (!f || f.acquired || s.ended || s.opening || s.guide || g.teachingISP())
        return this.cost(0, ["今はこの会社と相互接続できません"]);
      if (f.live) return this.cost(0, ["接続済みです"]);
      if (!s.business) reasons.push("「ISPになる」を研究");
      if (!s.sandbox && s.routing < 2) reasons.push("「BGP-4」を研究");

      const existing = Object.values(this.data.peers);
      // Reuse a member's working exchange and cable first, then look for
      // an exchange from a pre-contract save on the operator's boundary.
      const near = (n) => this.border(f, s.plots[n.region]);
      const hubs = s.nodes.filter((n) => n.kind === "ix" && (existing.includes(n.id) || near(n)));
      const ix = f.ix || hubs.find((n) => existing.includes(n.id) && this.attachment(n)) ||
        hubs.find((n) => this.attachment(n)) || hubs[0];
      const port = this.attachment(ix);
      // Losing the route upstream of a PoP doesn't remove the paid cable
      // between that PoP and the exchange or consume a second IX socket.
      const offline = ix && !port && g.neighbors(ix).map((e) => g.nodes.get(this.N.other(e, ix.id)))
        .find((n) => n.asIndex === this.N.OWN_AS);
      if (ix && !f.ix && g.usedPorts(ix) + (port || offline ? 1 : 2) > this.N.portLimit(ix))
        reasons.push("IX " + ix.id + " を強化して接続口を増やす");
      let pop = port?.pop, spot;
      const sites = c.sites.filter(near);
      if (!port) {
        if (offline) {
          pop = offline;
          reasons.push("PoP " + pop.id + " から IX " + ix.id + " とサンタへの回線を復旧");
        } else if (!sites.length) {
          pop = s.nodes.find((v) => v.asIndex === this.N.OWN_AS && near(v));
          reasons.push(pop ? "PoP " + pop.id + " をサンタの網につなぐ" :
            f.name + " の営業地域に接する町で自社の PoP をサンタの網につなぐ");
        } else {
          const candidates = sites.map((site) => ({ site, ...this.nearest(f, site) })).sort((a, b) => a.distance - b.distance);
          for (const { site, office } of candidates) {
            if (g.portError(site, ix || { kind: "ix", region: site.region })) continue;
            pop = site;
            if (ix || (spot = this.pad(site, office))) break;
          }
          if (!pop) {
            pop = candidates[0].site;
            reasons.push("PoP " + pop.id + " を強化するか接続口を1つ空ける");
          } else if (!ix && !spot) reasons.push("PoP " + pop.id + " と同じ町に IX の設置場所を空ける");
          else if (ix && g.connectError(pop, ix, true)) reasons.push(g.connectError(pop, ix, true));
        }
      }
      const start = !s.sandbox && !ix ? this.N.COST.ix : 0;
      const line = !s.sandbox && !port && !offline ? g.linkPrice(pop || { kind: "isp" }, ix || { kind: "ix" }) : 0;
      const after = settlement(c.firms, c.direct, 4096 - c.missing - c.direct, id);
      const added = after.via - c.via, credit = after.credit - c.credit;
      const key = [id, f.tier, pop?.id, ix?.id, port?.line.id, spot?.x, spot?.y, added, credit, start, line].join("/");
      return { ...this.cost(start + line, reasons), f, pop, ix, spot, shared: !!port, offline: !!offline, repair: this.data.peers[id] !== undefined,
        added, credit, start, line, key };
    }
    partner(id, expected) {
      const q = this.peering(id);
      if (!q.ok || (expected !== undefined && q.key !== expected)) return false;
      const g = this.g;
      const ix = q.ix || g.insertNode("ix", q.spot.x, q.spot.y, null, 0);
      if (!q.shared) {
        // All failing checks precede the payment. Initial links bypass
        // AUTO wiring and retain exactly the quoted value for refunds.
        const wire = g.connect(q.pop, ix, undefined, true);
        if (!wire) {
          if (!q.ix) {
            this.s.nodes.pop();
            this.s.nextId--;
            g.reindex();
          }
          return false;
        }
        if (!q.ix) ix.spent = q.start;
        wire.spent = q.line;
      }
      g.pay(q.price);
      if (q.repair) {
        const old = this.data.peers[id];
        for (const name of Object.keys(this.data.peers)) if (this.data.peers[name] === old) this.data.peers[name] = ix.id;
      }
      this.data.peers[id] = ix.id;
      g.revision++;
      return true;
    }
    takeover(id) {
      const g = this.g, s = this.s, { towns, firms, direct, footprint, sites } = this.census();
      const f = firms.find((v) => v.id === id), reasons = [];
      if (!f || f.acquired || s.ended || s.guide || g.teachingISP()) return this.cost(0, ["この会社は買収できません"]);
      if (s.regions < 9) reasons.push("9町に進出（現在 " + s.regions + "）");
      if (footprint < 5) reasons.push("自社PoPで5町を開通（現在 " + footprint + "）");
      if (direct < 64) reasons.push("自社で64世帯に配送（現在 " + direct + "）");
      if (!s.business) reasons.push("「ISPになる」を研究");
      const active = new Set(s.plots), waiting = new Set(f.tiles), order = [];
      // Every acquired town has to touch the expanding footprint. A
      // disconnected island cannot be silently created by a purchase.
      while (waiting.size) {
        const tile = [...waiting].find((t) => active.has(t) || this.N.adjacent(t).some((v) => active.has(v)));
        if (tile === undefined) {
          reasons.push("営業地域の境界まで自社網を延ばす");
          break;
        }
        waiting.delete(tile);
        active.add(tile);
        order.push(tile);
      }
      const sources = sites.filter((pop) => !g.portError(pop, { kind: "isp", region: s.regions }));
      if (!sources.length) reasons.push("幹線用に自社PoPを1口空ける");
      const plan = [];
      if (!reasons.length) for (const tile of order) {
        const area = this.survey(tile), found = towns.get(tile);
        const candidates = [area.first, area.office, area.terminal, ...area.lots];
        const places = [];
        for (const p of candidates) {
          if (places.some((v) => this.N.dist(v, p) < 100) ||
              s.nodes.some((v) => this.N.dist(v, p) < 110) ||
              s.links.some((e) => e.medium !== "radio" && this.N.pathDistance(p, g.path(e)) < 48)) continue;
          places.push(p);
          if (places.length === 3) break;
        }
        if (places.length !== 3) {
          if (found.local && !found.other) continue;
          reasons.push("買収先の局舎に重なる設備を移動");
          break;
        }
        plan.push({ tile, places, count: found.other + found.local });
      }
      return { ...this.cost(f.price, reasons), f, plan, sources };
    }
    acquire(id) {
      const { ok, f, price, sources, plan } = this.takeover(id);
      if (!ok) return false;
      const g = this.g;
      // Received assets have no resale value. All of them can be selected,
      // rewired, moved or upgraded like equipment built by the player.
      g.pay(price);
      const added = [];
      for (const { tile, places: [h, p, o], count } of plan) {
        if (!this.s.plots.includes(tile)) g.openRegion(tile);
        const pop = g.insertNode("isp", p.x, p.y, null, 0);
        const olt = g.insertNode("olt", o.x, o.y, null, 0);
        const job = this.s.nodes.find((n) => n.kind === "santa" && !n.nextJob)?.job || "toy";
        const home = g.insertNode("home", h.x, h.y, job, 0);
        home.ready = this.s.time + 3 + 4 * added.length;
        const nearest = (added.length ? added : sources)
          .filter((v) => !g.portError(v, pop))
          .sort((a, b) => this.N.dist(a, pop) - this.N.dist(b, pop))[0];
        // The first PoP has a reserved port. Each extra PoP contributes
        // seven more, so a purchase cannot run out partway through.
        g.connect(nearest, pop, undefined, true);
        g.connect(pop, olt, undefined, true);
        g.connect(olt, home, undefined, true);
        added.push(pop);
        this.data.tiers[tile] = Math.max(this.data.tiers[tile] || 0, count > 16 ? 2 : 1);
      }
      delete this.data.peers[id];
      this.data.bought[id] = f.tier;
      g.revision++;
      g.refreshDefense();
      g.refreshRadio();
      return true;
    }
    // A successful local delivery earns a small access fee for fibre and
    // wireless customers. Before dawn it also carries any exchange settlement.
    // After dawn World accounts for the same traffic at its actual rate.
    reward(id) {
      const g = this.g, m = this.data;
      if (this.s.cleared || !this.s.business || !(Object.keys(m.peers).length || Object.keys(m.tiers).length)) return 0;
      const { towns, credit } = this.census();
      const area = towns.get(this.s.plots[g.nodes.get(id).region]);
      const extra = area.access?.id === id && area.local > area.connected ? area.tier * 3 : 0;
      const transit = this.s.delivered % 5 ? 0 : credit;
      m.returns += transit;
      m.earned += extra + transit;
      return extra + transit;
    }
  }
  return { fresh, valid, Market };
})();
if (typeof module !== "undefined") module.exports = Settlements;
