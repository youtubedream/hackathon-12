"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, PACE, ALLOWANCE, TECH, ROUTING, BUSINESS, DT, region, dist, hw } = require("../engine.js");
const { inspect } = require("../diagnostics.js");
const { expand } = require("./autoplay.cjs");

// Use the same footprint, point balance and port checks as a normal drag.
// A preferred position close to the common AS boundary keeps the two
// alternative backbones comparable even if a new home occupies that site.
function purchase(g, kind, area, near) {
  const positions = [];
  const center = region(area);
  for (let x = center.x - 450; x <= center.x + 450; x += 40)
    for (let y = center.y - 330; y <= center.y + 330; y += 40) positions.push({ x, y });
  const spot = positions
    .sort((a, b) => dist(a, near) - dist(b, near))
    .find((p) => !g.placeError(kind, p.x, p.y));
  assert.ok(spot, "no affordable site for " + kind);
  const n = g.add(kind, spot.x, spot.y);
  assert.ok(n && n.region === area && n.spent > 0);
  return n;
}

function budget(g) {
  const s = g.s;
  const hardware = [...s.nodes, ...s.links].reduce((total, n) => total + n.spent, 0);
  const studies = [...TECH.slice(0, s.security), ...ROUTING.slice(0, s.routing), ...BUSINESS.slice(0, s.business)];
  assert.equal(s.points + hardware + studies.reduce((total, study) => total + study[2], 0), s.earned + ALLOWANCE);
}

test("a paid campaign grows from a single router to fibre, a transit provider, an exchange and a data center", () => {
  let g = fresh();
  assert.ok(g.wire(g.homes()[0], g.s.nodes[1]));
  let dawn = 0;
  for (let second = 0; second < 1200; second++) {
    dawn ||= g.s.cleared && g.homes().length;
    if (dawn && g.s.routing >= 2 && g.s.security >= 2 && g.s.points >= 1750) break;
    if (second % 3 === 0) expand(g, dawn ? 1800 : 0);
    for (let i = 0; i < 1 / DT; i++) g.tick();
    g.s.events.length = 0;
  }
  assert.ok(dawn >= PACE, "three full towns before sunrise");
  assert.ok(!g.s.ended && g.s.points >= 1750);
  budget(g);

  const home = g.homes().find((h) => h.region === 2);
  const bought = new Set();
  const build = (kind, area, near) => {
    assert.ok(hw.allowed(g.s, kind), kind + " is not offered yet");
    bought.add(kind);
    return purchase(g, kind, area, near);
  };
  const connect = (...path) => {
    for (const [i, v] of path.slice(1).entries())
      assert.ok(g.connect(path[i], v), g.connectError(path[i], v));
  };
  // A second, independent way from the third town to servers in the second.
  const olt = build("olt", 2, home);
  g.discover("splitter");
  const splitter = build("splitter", 2, home);
  const isp = build("isp", 2, olt);
  const transit = build("transit", 2, isp);
  // The contract's site in the second town belongs to the other company.
  const peer = g.nodes.get(g.s.outside.local);
  while (g.neighbors(peer).length > hw.portLimit(peer) - 5) assert.ok(g.upgrade(peer));
  const router = build("router", 1, peer);
  const wall = build("firewall", 1, router);
  const sw = build("switch", 1, wall);
  const dns = build("dns", 1, peer);
  const pc = g.expandDC(sw, home.job);
  assert.ok(pc);
  connect(splitter, olt, isp, transit, peer, router, wall, sw);
  connect(peer, dns);
  assert.ok(g.wire(home, splitter));
  home.policy[home.job] = pc.id;
  const throughProvider = inspect(g, home);
  assert.deepEqual(throughProvider.areas, [isp.asIndex, -transit.id, peer.asIndex]);
  assert.equal(throughProvider.rows.at(-1).n, pc);

  // A new peer affects the next route. Do not teleport the current parcel.
  for (let i = 0; i < 40 / DT && !(g.pending(home)?.phase === "travel" && g.pending(home).dst === pc.id && !g.pending(home).gift); i++) g.tick();
  const active = g.pending(home);
  assert.ok(active.route.length);
  const before = active.route.slice();
  const proposal = g.market.peering("tt");
  assert.ok(g.market.partner("tt", proposal.key), proposal.reasons.join());
  const ix = g.nodes.get(g.s.market.peers.tt);
  assert.ok(ix && !hw.allowed(g.s, "ix"));
  bought.add("ix");
  if (proposal.pop !== isp) connect(isp, ix);
  connect(ix, peer);
  assert.deepEqual(active.route, before);
  assert.deepEqual(inspect(g, home).areas, [isp.asIndex, peer.asIndex]);
  // The base station waits for the sixth house and stands on its own line.
  g.discover("radio");
  const tower = build("radio", 1, peer);
  connect(tower, peer);
  assert.ok(g.uplink(tower));
  const offered = Object.keys(hw.devices).filter((kind) => !hw.devices[kind].retired);
  assert.deepEqual([...bought].sort(), offered.sort(), "every part has a use");
  budget(g);
  g = restore(JSON.parse(JSON.stringify(g.s)));
  assert.ok(g);
  const deliveries = [];
  for (let i = 0; i < 120 / DT && deliveries.length < 2; i++) {
    g.tick();
    for (const e of g.s.events) {
      if (e.id !== home.id) continue;
      assert.ok(!["loss", "late"].includes(e.type), "late or lost order");
      if (e.type === "delivered") {
        const path = g.stops(g.nodes.get(home.id), e.route.slice().reverse());
        assert.equal(path.at(-1).id, pc.id);
        deliveries.push({
          sent: e.hops.filter((v) => !v.gift).map((v) => v.dest),
          reply: path.map((n) => n.kind),
        });
      }
    }
    g.s.events.length = 0;
  }
  assert.equal(deliveries.length, 2);
  assert.ok(deliveries[0].sent.includes("transit") && deliveries[1].sent.includes("ix"));
  assert.ok(
    deliveries.every((trip) => trip.reply.includes("ix")),
    "first reply chooses the new peering",
  );
  assert.ok(!g.s.ended);
  budget(g);
});

test("a five minute save keeps the same local time and budget on the longer night", () => {
  const n = require("../engine.js");
  const g = fresh(false, 7);
  g.connect(g.homes()[0], g.s.nodes[1]);
  g.nightfall();
  const old = JSON.parse(JSON.stringify(g.s));
  old.time = old.dusk + 150;
  delete old.clockOffset;
  const converted = restore(old);
  assert.ok(converted);
  assert.equal(converted.hour(), "0:00");
  assert.equal(converted.clock, n.NIGHT / 2);
  assert.equal(converted.s.time, old.time);
  assert.equal(converted.s.points, g.s.points);
  const again = restore(JSON.parse(JSON.stringify(converted.s)));
  assert.equal(again.clock, converted.clock, "the conversion is only applied once");
  assert.equal(restore({ ...old, clockOffset: 500 }), null);
});

test("normal expansion needs deliveries as well as time, while sandbox construction stays fast", () => {
  const { COST, HOME_GAP } = require("../engine.js");
  assert.equal(COST.radio + COST.link, 250);
  assert.ok(COST.radio > COST.router + COST.switch + 8 * COST.link, "radio buys convenience");
  assert.ok(COST.santa + COST.link * 3 <= ALLOWANCE, "the first three families need no loan");
  for (const sandbox of [false, true]) {
    // Grow a fixture without the contract tutorial, then compare both
    // economic modes over exactly the same households.
    const g = fresh(true, 7);
    g.start();
    for (const n of [4, 8, 12, 15, 24, 35]) {
      g.s.sandbox = true;
      while (g.homes().length < n) assert.ok(g.spawn());
      g.s.sandbox = sandbox;
      assert.equal(g.growth().total, Math.min(n, sandbox ? 12 : 24));
      assert.equal(g.settlementGap(), sandbox ? (n <= PACE ? 7 : 1)
        : n <= PACE ? HOME_GAP : Math.max(6, Math.ceil(144 / n)));
    }
  }
});

test("a player who checks the map every five seconds has time to plan between districts", () => {
  for (const seed of [7, 21, 52]) {
    const g = fresh(false, seed);
    g.wire(g.homes()[0], g.s.nodes[1]);
    const at = new Map();
    for (let seconds = 0; seconds < 360 && !g.s.ended; seconds++) {
      if (!(seconds % 5)) expand(g);
      for (let i = 0; i < 1 / DT; i++) g.tick();
      g.s.events.length = 0;
      const homes = g.homes().length;
      if (!at.has(homes)) at.set(homes, seconds);
      if (homes >= PACE) break;
    }
    assert.ok(at.get(5) >= 48 && at.get(5) < 100, "time to wire the first town");
    assert.ok(at.get(12) >= 214 && at.get(12) < 350, "steady growth into the third town, seed " + seed);
    assert.ok(!g.s.ended && g.s.rep > 30);
  }
});
