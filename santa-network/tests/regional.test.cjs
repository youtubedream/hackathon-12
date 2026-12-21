"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, empty, fresh, restore, ROUTING, DT, asName, region } = require("../engine.js");

function mesh() {
  const g = new Game(empty(true));
  const a = g.add("router", 270, 260);
  const b = g.add("router", 480, 260);
  const c = g.add("router", 480, 410);
  const d = g.add("router", 680, 330);
  const h = g.add("home", 100, 320, "toy");
  const t = g.add("santa", 890, 320, "toy");
  const access = g.connect(h, a);
  const ab = g.connect(a, b),
    bd = g.connect(b, d);
  const ac = g.connect(a, c),
    cd = g.connect(c, d);
  const lan = g.connect(d, t);
  g.s.nextHome = 1e6;
  return { g, h, a, b, c, d, t, ab, bd, ac, cd, access, lan };
}
const advance = (g, seconds) => {
  for (let i = 0; i < seconds / DT; i++) g.tick();
};
test("districts open in a continuous spiral and never move a LAN", () => {
  const g = fresh(true);
  const anchors = new Set();
  for (let i = 0; i < 60; i++) {
    const a = i === 0 ? region(0) : g.openRegion();
    assert.equal(i, a.index);
    assert.ok(!anchors.has(a.x + "/" + a.y));
    anchors.add(a.x + "/" + a.y);
    assert.equal(g.regionAt(a).index, i);
    if (i) {
      const b = region(i - 1);
      assert.equal(Math.abs(a.x - b.x) / 1080 + Math.abs(a.y - b.y) / 800, 1);
    }
  }
  assert.equal(asName(0), "AS64496");
  assert.equal(asName(16), "AS65536");
  assert.equal(asName(32), "AS64512");
  for (const n of g.s.nodes) assert.equal(n.region, g.regionAt(n).index);
});
test("the ninth home requires a local gateway, then a direct interconnect works without transit", () => {
  const g = fresh(true);
  for (let i = 0; i < 7; i++) g.spawn();
  assert.equal(g.s.regions, 1);
  g.spawn();
  const h = g.homes().at(-1),
    router = g.nodes.get(2);
  assert.equal(h.region, 1);
  assert.match(g.connectError(h, router), /同じ地域/);
  const remote = g.add("router", 1500, 495);
  assert.equal(g.connect(g.nodes.get(1), remote), null);
  const peer = g.connect(remote, router);
  assert.ok(g.peering(peer));
  assert.ok(g.connect(h, remote));
  const server = g.add("santa", 740, 545, h.job, true);
  assert.ok(g.connect(server, router));
  const path = g.route(h);
  assert.deepEqual(g.asPath(h, path.route), [1, 0]);
  assert.ok(restore(structuredClone(g.s)));
});
test("BGP-4 permits transit, prefers fewer AS hops and rejects an AS loop", () => {
  const g = new Game(empty(true));
  const a = g.add("router", 960, 420);
  const h = g.add("home", 800, 420, "game");
  g.connect(h, a);
  g.openRegion();
  const b = g.add("router", 1270, 495);
  const ab = g.connect(a, b);
  g.openRegion();
  const c = g.add("router", 1470, 980);
  const t = g.add("santa", 1600, 1100, "game");
  g.connect(c, t);
  g.connect(b, c);
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 1, 2]);
  const ac = g.connect(a, c);
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 2]);
  const separate = g.add("router", 930, 675);
  const local = g.add("santa", 680, 680, "game");
  g.connect(separate, local);
  g.connect(b, separate);
  a.policy.game = local.id;
  assert.equal(g.route(h), null, "route [0,1,0] must be rejected");
  a.policy.game = 0;
  assert.ok(g.remove(ac));
  assert.ok(g.route(h).route.includes(ab.id));
  advance(g, 30);
  assert.ok(g.s.delivered >= 1);
});
test("OSPF costs choose the less congested of two local routes", () => {
  const { g, h, ab, ac } = mesh();
  assert.ok(g.route(h).route.includes(ab.id));
  g.s.orders.push({ phase: "travel", edge: ab.id });
  assert.ok(g.route(h).route.includes(ab.id));
  g.buyRouting();
  assert.ok(g.route(h).route.includes(ac.id));
});
test("DiffServ gives waiting time priority to urgent letters only on routers", () => {
  const { g, a, t } = mesh();
  const normal = { entered: 1, age: 4 },
    urgent = { entered: 2, age: 20 };
  assert.equal(g.precedes(urgent, normal, a), false);
  for (let i = 0; i < 3; i++) g.buyRouting();
  assert.ok(g.precedes(urgent, normal, a));
  assert.equal(g.precedes(urgent, normal, t), false);
});
test("reroute retains one paid request and one delivery on outbound and return traffic", () => {
  for (const gift of [false, true]) {
    const { g, h, ab, ac } = mesh();
    for (let i = 0; i < 4; i++) g.buyRouting();
    for (let i = 0; i < 400; i++) {
      const o = g.pending(h);
      if (o?.gift === gift && o?.edge === ab.id) break;
      g.tick();
    }
    assert.equal(g.pending(h).edge, ab.id);
    assert.ok(g.remove(ab));
    assert.ok(g.pending(h).route.includes(ac.id));
    assert.equal(g.pending(h).gift, gift);
    assert.equal(g.s.recovered, 1);
    while (!g.s.delivered && g.s.time < 30) g.tick();
    assert.equal(g.s.delivered, 1);
    assert.equal(g.s.requests, 1);
    assert.equal(g.s.lost, 0);
  }
});
test("fast reroute cannot save traffic if the LAN itself has disappeared", () => {
  const { g, lan } = mesh();
  for (let i = 0; i < 4; i++) g.buyRouting();
  g.tick();
  g.remove(lan);
  assert.equal(g.s.lost, 1);
  assert.equal(g.s.recovered, 0);
});
test("routing and security are independent, historical, priced and bounded", () => {
  const g = fresh();
  assert.equal(g.buyRouting(), false);
  let year = 0;
  for (const [, y, cost] of ROUTING) {
    assert.ok(year < y);
    year = y;
    g.s.points = cost;
    assert.ok(g.buyRouting());
    assert.equal(g.s.points, 0);
    assert.equal(g.s.security, 0);
  }
  assert.equal(g.buyRouting(), false);
  assert.ok(restore(structuredClone(g.s)));
  for (const edit of [
    (s) => (s.nodes[0].region = 1),
    (s) => (s.regions = -2),
    (s) => (s.routing = ROUTING.length + 1),
  ]) {
    const s = structuredClone(g.s);
    edit(s);
    assert.equal(restore(s), null);
  }
});
test("a home can change gateway with zero budget without duplicating orders or losing cable upgrades", () => {
  const g = fresh(true);
  const [santa, r, h] = g.s.nodes;
  const old = g.wire(h, r);
  const next = g.add("router", 910, 610);
  assert.ok(g.wire(r, next));
  g.upgrade(old);
  g.s.sandbox = false;
  g.tick();
  const before = g.pending(h).age;
  assert.ok(g.wire(h, next));
  assert.equal(g.parent(h), next);
  assert.ok(!g.neighbors(r).includes(old));
  assert.equal(g.neighbors(h)[0].level, 1);
  assert.equal(g.s.points, 0);
  assert.equal(g.s.requests, 1);
  assert.equal(g.s.lost, 0);
  assert.equal(g.pending(h).age, before);
  assert.equal(g.route(h).dst, santa.id);
  assert.ok(restore(structuredClone(g.s)));
  advance(g, 10);
  assert.equal(g.s.delivered, 1);
  assert.equal(g.s.points, 10);
});
test("a failed change of gateway leaves all connections, money and live orders unchanged", () => {
  const g = fresh(true);
  const [t, r, h] = g.s.nodes;
  g.wire(h, r);
  const local = g.add("router", 940, 570);
  for (let i = 0; i < 6; i++) g.connect(local, g.add("home", 970, 110 + i * 55, "game", true));
  g.openRegion();
  const far = g.add("router", 1460, 650);
  g.tick();
  const original = JSON.stringify(g.s);
  for (const p of [far, local, t, h, r, null]) {
    assert.ok(g.wireError(h, p));
    assert.equal(g.wire(h, p), null);
    assert.equal(JSON.stringify(g.s), original);
  }
});
test("saved routes must be contiguous and the current location must match the active hop", () => {
  const g = fresh();
  g.wire(g.homes()[0], g.nodes.get(2));
  g.tick();
  assert.ok(restore(structuredClone(g.s)));
  for (const edit of [
    (s) => s.orders[0].route.reverse(),
    (s) => (s.orders[0].at = 1),
    (s) => s.orders[0].route.pop(),
    (s) => s.orders[0].route.push(s.links[0].id),
    (s) => (s.nodes[0].policy.game = "3"),
    (s) => (s.rep = 0),
  ]) {
    const data = structuredClone(g.s);
    edit(data);
    assert.equal(restore(data), null);
  }
});
