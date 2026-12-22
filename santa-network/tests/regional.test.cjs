"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, empty, fresh, restore, ROUTING, DT, asName, region } = require("../engine.js");

function mesh() {
  const g = new Game(empty(true));
  const a = g.add("isp", 270, 260);
  const b = g.add("isp", 480, 260);
  const c = g.add("isp", 480, 410);
  const d = g.add("isp", 680, 330, "business");
  b.asn = c.asn = d.asn = a.asn;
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
test("the ninth home can use a remote ISP, then a direct interconnect works without transit", () => {
  const g = fresh(true);
  for (let i = 0; i < 7; i++) g.spawn();
  assert.equal(g.s.regions, 1);
  g.spawn();
  const h = g.homes().at(-1),
    isp = g.nodes.get(2);
  assert.equal(h.region, 1);
  assert.equal(g.connectError(h, isp), "");
  const business = g.nodes.get(4);
  const remote = g.add("isp", 1500, 495);
  assert.equal(g.connect(g.nodes.get(1), remote), null);
  const peer = g.connect(remote, business);
  assert.ok(g.peering(peer));
  assert.ok(g.connect(h, remote));
  const server = g.add("santa", 740, 545, h.job, true);
  assert.ok(g.connect(server, business));
  const path = g.route(h);
  assert.deepEqual(g.asPath(h, path.route), [remote.asn, business.asn]);
  assert.ok(restore(structuredClone(g.s)));
});
test("peers do not provide transit, customer routes propagate and AS loops are rejected", () => {
  const g = new Game(empty(true));
  const a = g.add("isp", 960, 420);
  const h = g.add("home", 800, 420, "game");
  g.connect(h, a);
  g.openRegion();
  const b = g.add("isp", 1270, 495);
  const ab = g.connect(a, b);
  g.openRegion();
  const c = g.add("isp", 1470, 980, "business");
  const t = g.add("santa", 1600, 1100, "game");
  g.connect(c, t);
  const bc = g.connect(b, c);
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  assert.equal(g.route(h), null, "research cannot turn a peer into a transit provider");
  ab.customer = a.id;
  bc.customer = c.id;
  g.revision++;
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 1, 2]);
  const ac = g.connect(a, c);
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 2]);
  const separate = g.add("isp", 930, 675, "business");
  separate.asn = a.asn;
  const local = g.add("santa", 680, 680, "game");
  g.connect(separate, local);
  g.connect(b, separate);
  h.policy.game = local.id;
  assert.equal(g.route(h), null, "route [0,1,0] must be rejected");
  h.policy.game = 0;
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
test("DiffServ gives waiting time priority to urgent letters only on isps", () => {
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
  const next = g.add("isp", 910, 610);
  assert.ok(g.wire(g.parent(santa), next));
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
  const local = g.add("isp", 940, 570);
  for (let i = 0; i < 6; i++) g.connect(local, g.add("home", 970, 110 + i * 55, "game", true));
  g.openRegion();
  const far = g.add("isp", 1460, 650, "business");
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

test("a redundant backbone only explores each connected AS once before reaching the specialist", () => {
  const g = new Game(empty(true));
  const vertex = (i) => {
    const a = i ? g.openRegion() : region(0);
    return g.add("isp", a.x, a.y, null, true);
  };
  let join = vertex(0);
  const h = g.add("home", 380, 400, "toy", true);
  g.connect(h, join, 0.5);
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
      g.connect(u, v, 0.5).customer = v.id;
    join = end;
  }
  const t = g.add("santa", join.x + 150, join.y, "toy", true);
  join.market = "business";
  g.connect(join, t, 0.5);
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
  const before = g.forwarding(join);
  const isolated = g.add("isp", 870, 400, null, true);
  const wire = g.connect(isolated, join, 0.5);
  assert.notEqual(g.forwarding(join), before);
  assert.ok(g.forwarding(join).has(isolated.id));
  g.remove(wire);
  assert.ok(!g.forwarding(join).has(isolated.id));
});

test("extended AS numbers avoid reserved and repeated identifiers; LAN octets remain valid", () => {
  const ids = new Set(Array.from({ length: 2200 }, (_, i) => asName(i)));
  assert.equal(ids.size, 2200);
  assert.ok(!ids.has("AS65535"));
  assert.equal(asName(1054), "AS65534");
  assert.equal(asName(1055), "AS4200000000");
  const g = new Game(empty(true));
  g.s.nextId = 123456;
  const r = g.add("isp", 500, 360, "business"),
    s = g.add("santa", 240, 360, "game");
  g.connect(s, r);
  const parts = g.address(s).split(".").map(Number);
  assert.equal(parts[0], 10);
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
  const g = fresh();
  assert.equal(g.removalPreview(g.s.links[0]), null);
  const e = g.connect(g.nodes.get(3), g.nodes.get(2));
  assert.ok(e);
  for (const n of [...g.s.nodes, { ...e }, undefined]) assert.equal(g.removalPreview(n), null);
  assert.equal(g.removalPreview(e).refund, 0);
});
test("a final loss remembers its house and cause across a save, with compatibility for old results", () => {
  const g = fresh();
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

test("an IX switches between participating ISPs without adding its own district to AS_PATH", () => {
  const g = fresh(true);
  const [santa, local, home] = g.s.nodes;
  g.connect(home, local);
  g.openRegion();
  g.openRegion();
  const remote = g.add("isp", 1400, 420);
  const child = g.add("home", 1540, 420, "toy");
  const ix = g.add("ix", 1440, 1020);
  const third = g.add("isp", 1650, 1020);
  assert.equal(g.connect(ix, child), null);
  assert.equal(g.connect(santa, ix), null);
  assert.equal(g.connect(ix, g.add("ix", 1730, 1210)), null);
  const access = g.connect(child, remote);
  const uplink = g.connect(remote, ix);
  assert.equal(g.route(child), null);
  const downlink = g.connect(ix, g.parent(santa));
  g.connect(ix, third);
  assert.deepEqual(g.members(ix), [remote.asn, g.parent(santa).asn, third.asn]);
  assert.ok(uplink.rs && downlink.rs);
  const { route } = g.route(child);
  assert.deepEqual(route, [access.id, uplink.id, downlink.id, g.neighbors(santa)[0].id]);
  assert.deepEqual(g.asPath(child, route), [remote.asn, g.parent(santa).asn]);
  const order = g.request(child);
  for (let i = 0; i < 600 && order.at !== ix.id; i++) g.tick();
  assert.equal(order.at, ix.id);
  const resumed = restore(structuredClone(g.s));
  assert.ok(resumed);
  for (let i = 0; i < 600 && resumed.pending(child); i++) resumed.tick();
  assert.ok(!resumed.pending(child));
  assert.equal(resumed.s.lost, 0);
  assert.ok(g.remove(ix));
  assert.equal(g.route(child), null);
  assert.equal(g.pending(child).phase, "waiting");
  assert.ok(g.route(home));
});

test("v3 sites migrate to ISPs and endpoint routers keep their LAN on reconnection", () => {
  const state = fresh(true).s;
  state.nodes.pop();
  state.links.pop();
  state.links[0].b = 2;
  state.links[0].path.at(-1).x = state.nodes[1].x;
  state.links[0].len = state.links[0].path.slice(1).reduce((total, p, i) =>
    total + require("../engine.js").dist(p, state.links[0].path[i]), 0);
  delete state.nodes[1].market;
  state.nodes[1].kind = "router";
  const g = restore(structuredClone(state));
  const [santa, isp, home] = g.s.nodes;
  assert.equal(isp.kind, "isp");
  assert.equal(g.router(isp), null);
  assert.equal(g.router(santa).isp.market, "business");
  assert.equal(g.router(home).isp, undefined);
  g.connect(home, isp);
  const before = g.router(home);
  const next = g.add("isp", 910, 610);
  assert.ok(g.wire(home, next));
  assert.deepEqual(g.router(home), { ...before, isp: next });
  assert.notEqual(g.address(home), g.address(santa));
});

test("access markets are enforced in either direction, including changes of provider", () => {
  const g = fresh(true);
  const [t, a, h, b] = g.s.nodes;
  assert.ok(g.wire(h, a));
  const original = structuredClone(g.s);
  for (const [u, v] of [[h,b], [b,h], [t,a], [a,t]]) {
    assert.equal(g.wire(u,v), null);
    assert.equal(g.connect(u,v), null);
  }
  assert.deepEqual(g.s, original);
  const next = g.add("isp", 880, 600, "business");
  assert.ok(g.wire(next,t));
  assert.equal(g.route(h), null);
  g.wire(a, next);
  assert.equal(g.route(h).dst, t.id);
  const saved = structuredClone(g.s);
  saved.nodes.at(-1).market = "residential";
  assert.equal(restore(saved), null);
});

test("direct peering takes priority, shared IX remains when direct peering is removed", () => {
  const g = fresh();
  const [t, a, h, b] = g.s.nodes;
  const direct = g.s.links[1];
  g.wire(a, h);
  const ix = g.add("ix", 580, 630);
  assert.equal(g.wire(a, ix), null);
  g.s.points = 10;
  const first = g.wire(a, ix), second = g.wire(ix, b);
  assert.equal(g.s.points, 0);
  assert.ok(g.route(h).route.includes(direct.id));
  g.remove(direct);
  assert.deepEqual(g.pathTo(h,t).slice(1,-1), [first.id, second.id]);
  assert.deepEqual(g.pathTo(t,h).slice(1,-1), [second.id, first.id]);
  g.remove(second);
  assert.equal(g.route(h), null);
  assert.ok(g.wire(a,b));
  assert.ok(g.route(h));
});

test("moving a provider or IX keeps live links, IPv4 and upgrades across saves", () => {
  const g = fresh(true);
  const [t, a, h, b] = g.s.nodes;
  const line = g.wire(h,a);
  g.upgrade(line);
  const ip = g.ipv4(h);
  const ix = g.add("ix", 670, 600);
  g.wire(ix, a);
  g.wire(ix, b);
  g.remove(g.s.links[1]);
  advance(g, 1);
  const original = structuredClone(g.s);
  assert.equal(g.move(a,t.x,t.y), false);
  assert.equal(g.move(h,200,600), false);
  assert.deepEqual(g.s, original);
  assert.ok(g.move(a,810,510));
  assert.ok(g.move(ix,490,660));
  assert.equal(g.ipv4(h),ip);
  assert.equal(line.level,1);
  const saved = restore(structuredClone(g.s));
  assert.ok(saved);
  advance(saved, 15);
  assert.ok(saved.s.delivered);
});

test("IPv4 assignments migrate, survive unrelated edits and follow an access-line change", () => {
  const { prefix } = require("../engine.js");
  const g = fresh(true);
  const [server, isp, home] = g.s.nodes;
  g.connect(home, isp);
  const state = structuredClone(g.s);
  for (const n of state.nodes) delete n.subnet;
  for (const e of state.links) delete e.host;
  const migrated = restore(state);
  assert.ok(migrated);
  const [t, a, h] = migrated.s.nodes;
  assert.equal(prefix(a), "172.16.0.0/24");
  assert.equal(migrated.ipv4(t), "172.16.1.2");
  assert.equal(migrated.ipv4(h), "172.16.0.2");
  const lan = migrated.address(h);
  const other = migrated.add("isp", 920, 560);
  assert.ok(migrated.wire(h, other));
  assert.equal(migrated.address(h), lan);
  assert.equal(migrated.ipv4(h), "172.16.2.2");
  assert.equal(migrated.ipv4(t), g.ipv4(server));
  const saved = structuredClone(migrated.s);
  assert.ok(restore(structuredClone(saved)));
  saved.nodes.at(-1).subnet = a.subnet;
  assert.equal(restore(saved), null);
  const conflict = structuredClone(g.s);
  conflict.links[1].host = conflict.links[0].host;
  assert.equal(restore(conflict), null);
});
