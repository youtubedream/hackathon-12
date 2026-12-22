"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, empty, fresh, restore, ROUTING, DT, OWN_AS, asName, region } = require("../engine.js");
const { night } = require("./autoplay.cjs");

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
test("the fifth home connects directly to the local ISP and reaches the server router", () => {
  const g = fresh(true);
  for (let i = 0; i < 3; i++) g.spawn();
  assert.equal(g.s.regions, 1);
  g.spawn();
  const h = g.homes().at(-1),
    router = g.nodes.get(2);
  assert.equal(h.region, 1);
  assert.match(g.connectError(h, router), /町をまたぐ線は PoP どうし/);
  const remote = g.add("router", 1500, 495);
  assert.equal(g.connect(g.nodes.get(1), remote), null);
  assert.match(g.connectError(remote, router), /PoP/);
  const ispA = g.add("isp", 1460, 170, null, true);
  const ispB = g.add("isp", 945, 170, null, true);
  assert.ok(g.connect(h, ispA));
  assert.ok(g.connect(ispB, router));
  const peer = g.connect(ispA, ispB);
  assert.ok(g.peering(peer));
  assert.equal(g.parent(h), ispA);
  const server = g.add("santa", 740, 545, h.job, true);
  assert.ok(g.connect(server, router));
  const path = g.route(h);
  assert.deepEqual(g.asPath(h, path.route), [OWN_AS], "both sites belong to one company");
  assert.ok(restore(structuredClone(g.s)));
});
test("BGP-4 permits transit, prefers fewer AS hops and rejects an AS loop", () => {
  const g = new Game(empty(true));
  const a = g.add("isp", 960, 420);
  const access = g.add("router", 700, 420);
  const h = g.add("home", 520, 420, "game");
  g.connect(h, access);
  g.connect(access, a);
  g.openRegion();
  const b = g.add("isp", 1270, 495);
  const ab = g.connect(a, b);
  g.openRegion();
  const c = g.add("isp", 1470, 980);
  // Three companies.
  for (const n of [a, b, c]) n.asIndex = n.region;
  const t = g.add("santa", 1600, 1100, "game");
  const exit = g.add("border", 1760, 1000, null, true);
  g.connect(c, exit);
  g.connect(exit, t);
  g.connect(b, c);
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 1, 2]);
  const ac = g.connect(a, c);
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 2]);
  const separate = g.add("isp", 930, 675);
  g.setProvider(separate, false);
  const local = g.add("santa", 680, 680, "game");
  const otherExit = g.add("border", 800, 690, null, true);
  g.connect(separate, otherExit);
  g.connect(otherExit, local);
  g.connect(b, separate);
  h.policy.game = local.id;
  const acrossTown = g.route(h);
  assert.deepEqual(g.asPath(h, acrossTown.route), [a.asIndex, b.asIndex, separate.asIndex]);
  assert.notEqual(a.asIndex, separate.asIndex, "two ISPs in the same region are distinct ASes");
  const asIndex = separate.asIndex;
  separate.asIndex = a.asIndex;
  assert.equal(g.route(h), null, "a repeated AS in the path must be rejected");
  separate.asIndex = asIndex;
  h.policy.game = 0;
  assert.ok(g.remove(ac));
  assert.ok(g.route(h).route.includes(ab.id));
  advance(g, 30);
  assert.ok(g.s.delivered >= 1);
});
test("OSPF costs choose the less congested of two local routes", () => {
  const { g, h, ab, ac } = mesh();
  assert.ok(g.route(h).route.includes(ab.id));
  g.s.orders.push({ phase: "travel", edge: ab.id, at: ab.a });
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
  const g = night(fresh());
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
  const same = g.homes()[1];
  g.remove(g.neighbors(same)[0]);
  assert.equal(g.connect(t, same), null);
  assert.ok(g.connect(r, same));
  assert.ok(g.connect(local, g.add("home", 220, 180, "toy", true)));
  g.tick();
  const original = JSON.stringify(g.s);
  for (const p of [far, local, t, { ...t }, h, r, null]) {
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

test("a redundant backbone only explores each connected AS once before reaching the specialist", () => {
  const g = new Game(empty(true));
  const vertex = (i) => {
    const a = i ? g.openRegion() : region(0);
    const n = g.add("isp", a.x, a.y, null, true);
    n.asIndex = n.region;
    return n;
  };
  let join = vertex(0);
  const h = g.add("home", 380, 400, "toy", true);
  const access = g.add("router", 490, 400, null, true);
  g.connect(h, access, 0.5);
  g.connect(access, join, 0.5);
  // Each stage has two paths. Enumerating the combinations grows as 2^stages.
  const stages = 12;
  for (let i = 0; i < stages; i++) {
    const a = vertex(1),
      b = vertex(1),
      end = vertex(1);
    for (const [u, v] of [
      [join, a],
      [join, b],
      [a, end],
      [b, end],
    ])
      assert.ok(g.connect(u, v, 0.5));
    join = end;
  }
  const t = g.add("santa", join.x + 150, join.y, "toy", true);
  const exit = g.add("border", join.x + 80, join.y, null, true);
  g.connect(join, exit, 0.5);
  g.connect(exit, t, 0.5);
  g.buyRouting();
  g.buyRouting();
  let probes = 0;
  const cost = g.travelTime.bind(g);
  g.travelTime = (edge) => {
    assert.ok(++probes < 200, "revisited redundant paths");
    return cost(edge);
  };
  const route = g.route(h);
  assert.equal(route.dst, t.id);
  assert.equal(g.asPath(h, route.route).length, stages * 2 + 1);
  assert.ok(g.contiguousAreas());
  const isolated = g.add("isp", 870, 400, null, true);
  const wire = g.connect(isolated, join, 0.5);
  assert.ok(wire);
  assert.equal(g.contiguousAreas(), false, "local split invalidates fast path");
  g.remove(wire);
  assert.equal(g.contiguousAreas(), true, "topology cache invalidated after removal");
});

test("extended AS numbers avoid reserved and repeated identifiers; LAN octets remain valid", () => {
  const ids = new Set(Array.from({ length: 2200 }, (_, i) => asName(i)));
  assert.equal(ids.size, 2200);
  assert.ok(!ids.has("AS65535"));
  assert.equal(asName(1054), "AS65534");
  assert.equal(asName(1055), "AS4200000000");
  const g = new Game(empty(true));
  g.s.nextId = 123456;
  const r = g.add("router", 500, 360),
    s = g.add("santa", 240, 360, "game");
  g.connect(s, r);
  const parts = g.address(s).split(".").map(Number);
  assert.equal(parts[0], 198);
  assert.ok([18, 19].includes(parts[1]), "documentation addresses never belong to a real server");
  assert.ok(parts.every((part) => Number.isInteger(part) && part >= 0 && part < 256));
});

test("a demolition preview predicts attached lines and reroutes without changing live requests", () => {
  for (const level of [0, 4]) {
    const { g, h, b, ab, bd, lan } = mesh();
    g.s.sandbox = false;
    g.s.points = 1000;
    for (let i = 0; i < level; i++) g.buyRouting();
    g.tick();
    const before = JSON.stringify(g.s);
    assert.ok(g.pending(h).route.includes(ab.id));
    const info = g.removalPreview(b);
    assert.deepEqual(info.lines, [ab.id, bd.id]);
    assert.equal(info.lost, level === 0 ? 1 : 0);
    assert.equal(info.diverted, level === 4 ? 1 : 0);
    assert.deepEqual(g.removalPreview(lan), { lines: [lan.id], lost: 1, diverted: 0, refund: lan.spent });
    assert.equal(JSON.stringify(g.s), before);
    const points = g.s.points;
    assert.ok(g.remove(b));
    assert.equal(g.s.points - points, info.refund);
    assert.equal(g.s.lost, info.lost);
    assert.equal(g.s.recovered, info.diverted);
    assert.equal(g.removalPreview(b), null);
    assert.equal(g.remove(b), false);
  }
});
test("protected nodes and detached copies cannot arm a removal", () => {
  const g = night(fresh());
  assert.equal(g.removalPreview(g.s.links[0]), null);
  const e = g.connect(g.nodes.get(3), g.nodes.get(2));
  assert.ok(e);
  const home = g.nodes.get(3);
  for (const n of [home, { ...e }, { ...g.nodes.get(2) }, undefined]) assert.equal(g.removalPreview(n), null);
  assert.equal(g.removalPreview(e).refund, 0);
  assert.equal(g.removalPreview(g.nodes.get(1)).refund, 0, "the first Santa may go and refunds nothing");
});
test("a final loss remembers its house and cause across a save, with compatibility for old results", () => {
  const g = night(fresh());
  const h = g.homes()[0];
  const e = g.connect(h, g.nodes.get(2));
  g.tick();
  g.s.rep = 3;
  g.remove(e);
  assert.equal(g.s.ended, true);
  assert.deepEqual(g.s.lastPenalty, { amount: 3, cause: "パケットロス", home: h.id, reason: "removed" });
  g.penalize(12, "不正アクセス");
  assert.equal(g.s.lastPenalty.home, h.id);
  const data = JSON.parse(JSON.stringify(g.s));
  assert.ok(restore(structuredClone(data)));
  data.lastPenalty.home = 2;
  assert.equal(restore(structuredClone(data)), null);
  delete data.lastPenalty.home;
  delete data.lastPenalty.reason;
  assert.ok(restore(data));
});

test("moving the first router next door before that town has a house never breaks the save", () => {
  for (const spare of [false, true]) {
    const g = fresh();
    const [, router] = g.s.nodes;
    g.wire(g.homes()[0], router);
    g.nightfall();
    g.start();
    g.s.points = 1000;
    while (g.homes().length < g.perTown) assert.ok(g.spawn());
    assert.ok(g.remove(router));
    // Nothing leads out of the first town now, or only another router does.
    if (spare) {
      assert.ok(g.add("router", 600, 427));
      const second = g.add("router", 850, 600);
      assert.ok(second);
      assert.ok(g.remove(g.s.nodes.find((n) => n.kind === "router" && n.starter)));
    }
    assert.ok(g.spawn());
    assert.equal(!!g.s.outside, spare, "the lesson needs a router at home");
    if (!spare) assert.ok(g.s.discovered.isp, "without it, the provider is simply on offer");
    else assert.equal(g.nodes.get(g.s.outside.router).region, 0);
    assert.ok(restore(JSON.parse(JSON.stringify(g.s))));
  }
});
