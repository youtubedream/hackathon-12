"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  fresh,
  restore,
  capacity,
  service,
  portLimit,
  DT,
  REWARD,
  asName,
  devices,
  hw,
} = require("../engine.js");
const { inspect } = require("../diagnostics.js");

function till(g, condition, limit = 55) {
  for (let i = 0; i < limit / DT && !condition(); i++) g.tick();
  assert.ok(condition(), "Timed out at " + g.s.time);
}
const copy = (g) => restore(JSON.parse(JSON.stringify(g.s)));
function opening(sandbox = true) {
  const g = fresh(sandbox);
  const [t, r, h] = g.s.nodes;
  const e = g.wire(h, r);
  g.s.nextHome = 1e6;
  return { g, t, r, h, e };
}
function add(g, kind, x, y, job = null) {
  const n = g.add(kind, x, y, job, true);
  assert.ok(n, kind);
  return n;
}
function chain(g, ...path) {
  return path.slice(1).map((v, i) => {
    const e = g.connect(path[i], v);
    assert.ok(e, g.connectError(path[i], v));
    return e;
  });
}

test("the first household needs a gateway in both directions and both modes", () => {
  for (const sandbox of [true, false])
    for (const reverse of [true, false]) {
      const g = fresh(sandbox);
      const [t, r, h] = g.s.nodes;
      const initial = JSON.stringify(g.s);
      assert.equal(g.address(t), "10.0.2.2");
      assert.equal(g.address(h), "10.0.3.128");
      assert.equal(hw.sameLan(h, t), false);
      assert.equal(portLimit(t), 1);
      assert.match(g.wireError(h, t), /別 LAN.*ルーター/);
      assert.equal(reverse ? g.wire(t, h) : g.wire(h, t), null);
      assert.equal(JSON.stringify(g.s), initial);
      const link = reverse ? g.wire(r, h) : g.wire(h, r);
      assert.equal(link.spent, 0);
      assert.deepEqual(g.route(h), { dst: t.id, route: [link.id, g.neighbors(t)[0].id] });
      assert.deepEqual(g.reply(h, t), g.route(h).route.slice().reverse());
      till(g, () => g.pending(h)?.gift);
      const pending = JSON.stringify(g.s);
      assert.equal(g.wire(h, t), null);
      assert.equal(JSON.stringify(g.s), pending);
      assert.ok(copy(g));
      till(g, () => g.s.delivered === 3);
      assert.equal(g.s.points, sandbox ? 0 : 3 * REWARD);
      assert.deepEqual(
        g.s.traffic.find((e) => e.type === "delivered").hops.map((hop) => hop.dest),
        ["router", "santa", "router", "home"],
      );
      const h2 = g.homes()[1];
      assert.equal(g.wire(h2, t), null);
      assert.ok(g.wire(h2, r));
      assert.ok(g.changeJob(t, "game"));
      till(g, () => t.job === "game");
      assert.equal(g.route(h), null);
      const other = add(g, "santa", 470, 110, "toy");
      chain(g, r, other);
      assert.equal(g.route(h).dst, other.id);
      assert.ok(copy(g));
    }
});
test("ports, individual orders and threats introduce separate tools without charging for locked builds", () => {
  const { g, r } = opening(false);
  g.s.points = 2500;
  g.s.delivered = 6;
  assert.equal(g.stage(), 3);
  assert.equal(g.add("relay", 110, 140), null);
  assert.equal(g.s.points, 2500);
  assert.deepEqual(
    Object.keys(devices).filter((k) => hw.allowed(g.s, k)),
    ["router"],
  );
  for (let i = 0; i < 2; i++) {
    assert.ok(g.spawn());
    chain(g, g.homes().at(-1), r);
  }
  assert.ok(!g.unlocked("specialization"));
  g.spawn();
  assert.ok(g.unlocked("specialization") && !g.unlocked("research"));
  chain(g, g.homes().at(-1), r);
  assert.ok(hw.allowed(g.s, "relay") && !hw.allowed(g.s, "switch"));
  const server = add(g, "santa", 190, 390, "game");
  chain(g, server, r);
  assert.ok(hw.allowed(g.s, "switch") && !hw.allowed(g.s, "dns"));
  g.spawn();
  assert.ok(hw.allowed(g.s, "dns") && !g.unlocked("research"));
  g.spawn();
  g.spawn();
  assert.ok(g.unlocked("research"));
  assert.ok(!hw.allowed(g.s, "firewall"));
  g.s.nextRisk = 12;
  g.threats();
  assert.ok(hw.allowed(g.s, "firewall"));
  g.openRegion();
  assert.equal(g.stage(), 4);
  for (const kind of ["isp", "ix", "transit", "border"]) assert.ok(!hw.allowed(g.s, kind));
  assert.ok(copy(g));
});

function wide(middle = "ix") {
  const { g, r, h, t } = opening();
  g.remove(g.neighbors(t)[0]);
  const onu = add(g, "onu", 580, 165),
    olt = add(g, "olt", 790, 135);
  const a = add(g, "isp", 960, 345),
    via = add(g, middle, 1040, 550);
  g.openRegion();
  const b = add(g, "isp", 1280, 360),
    border = add(g, "border", 1490, 290);
  const wall = add(g, "firewall", 1700, 290),
    sw = add(g, "switch", 1870, 480);
  const santa = add(g, "santa", 2100, 380, "toy");
  const hops = chain(g, r, onu, olt, a, via, b, border, wall, sw, santa);
  return { g, r, h, t, onu, olt, a, via, b, border, wall, sw, santa, hops };
}
test("real hops in the full access / ISP / IX / DC topology carry an order both ways", () => {
  const { g, h, hops, santa, r, onu, olt, a, via, wall } = wide();
  const route = g.route(h);
  assert.deepEqual(route.route, [g.neighbors(h)[0].id, ...hops.map((e) => e.id)]);
  assert.equal(route.dst, santa.id);
  assert.deepEqual(g.asPath(h, route.route), [0, 1]);
  assert.ok(capacity(hops[1]) === 4 && capacity(hops[3]) === 2);
  assert.ok(g.travelTime(hops[1]) < g.travelTime({ ...hops[1], medium: undefined }));
  assert.ok(g.connectError(onu, a));
  assert.ok(g.connectError(olt, wall));
  assert.ok(g.connectError(via, wall));
  assert.ok(g.connectError(r, wall));
  const snapshot = JSON.stringify(g.s);
  const testRoute = inspect(g, h);
  assert.equal(testRoute.rows.length, hops.length + 1);
  assert.equal(testRoute.problem.code, "ready");
  assert.equal(JSON.stringify(g.s), snapshot, "testing never buys or sends");
  const seen = new Set();
  till(g, () => {
    const o = g.pending(h);
    if (o?.edge) seen.add([o.gift, o.edge].join("/"));
    if (o && !copy(g)) assert.fail("save at " + g.s.time);
    return !!g.s.delivered;
  });
  assert.equal(seen.size, 2 * route.route.length);
  assert.ok(Math.abs(testRoute.seconds - g.s.time) < 2);
  assert.equal(g.s.requests, 1);
  assert.equal(g.s.log[0].type, "delivered");
});
test("a separate transit provider needs BGP-4; IX peering has no transit hop", () => {
  const { g, a, b, h, via, hops } = wide("transit");
  assert.equal(g.route(h), null);
  assert.equal(inspect(g, h).problem.code, "bgp");
  assert.ok(g.buyRouting());
  assert.equal(g.route(h), null);
  assert.ok(g.buyRouting());
  const transit = g.asPath(h, g.route(h).route);
  assert.deepEqual(transit, [0, -via.id, 1]);
  assert.equal(new Set(transit.map(asName)).size, 3);
  assert.equal(capacity(hops[3]), 4);
  g.tick();
  assert.ok(copy(g));
  const ix = add(g, "ix", 1230, 670);
  chain(g, a, ix, b);
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 1]);
  assert.ok(!g.route(h).route.includes(hops[3].id));
  assert.ok(g.remove(via));
  assert.ok(copy(g));
});
test("distinct ISPs on one map tile can peer at an IX without BGP research", () => {
  const { g, r, t, h } = opening();
  g.remove(g.neighbors(t)[0]);
  const ix = add(g, "ix", 990, 360);
  const gateway = add(g, "isp", 980, 670);
  const local = add(g, "isp", 740, 440);
  const border = add(g, "border", 720, 610);
  chain(g, r, local, ix, gateway, border, t);
  assert.notEqual(local.asIndex, gateway.asIndex);
  assert.deepEqual(g.asPath(h, g.route(h).route), [local.asIndex, gateway.asIndex]);
  assert.deepEqual(inspect(g, h).returnAreas, [gateway.asIndex, local.asIndex]);
  g.buyRouting();
  g.buyRouting();
  assert.ok(g.route(h));
});
test("a relay preserves the client application’s selected server", () => {
  const { g, r, h, t } = opening();
  const relay = add(g, "relay", 830, 550);
  g.wire(h, relay);
  chain(g, relay, r);
  const wrong = add(g, "santa", 420, 610, "toy");
  h.policy.toy = wrong.id;
  assert.equal(g.route(h), null);
  assert.equal(inspect(g, h).problem.code, "pin");
  h.policy.toy = 0;
  assert.equal(g.route(h).dst, t.id);
});
test("batch wiring respects locality, price and free ports, and never steals an existing home", () => {
  const { g, h, r, e } = opening(false);
  g.s.points = 11;
  const nearby = add(g, "home", 690, 570, "toy");
  for (let i = 0; i < 5; i++) add(g, "home", 140 + 125 * i, 720, "game");
  g.openRegion();
  const far = add(g, "home", 1290, 250, "toy");
  assert.equal(g.batchPlan(r).price, 10);
  assert.equal(g.batchConnect(r).length, 2);
  assert.equal(g.parent(nearby), r);
  assert.equal(g.s.points, 1);
  assert.equal(g.batchConnect(r).length, 0);
  g.s.points += 50;
  assert.equal(g.batchConnect(r).length, 2);
  assert.equal(g.neighbors(r).length, portLimit(r));
  assert.ok(g.upgrade(r));
  assert.equal(g.batchConnect(r).length, 2);
  assert.equal(g.neighbors(h)[0], e);
  assert.equal(g.parent(far), undefined);
  assert.ok(copy(g));
});
test("adding a PC at a data center is an ordinary refundable server and LAN purchase", () => {
  const { g, r } = opening(false);
  g.s.delivered = 10;
  g.s.points = 134;
  g.discover("switch");
  const sw = g.add("switch", 740, 630);
  chain(g, sw, r);
  assert.equal(g.s.points, 64);
  const before = JSON.stringify(g.s);
  assert.equal(g.expandDC(sw, "game"), null);
  assert.equal(JSON.stringify(g.s), before);
  g.s.points++;
  const pc = g.expandDC(sw, "game");
  assert.equal(g.s.points, 0);
  assert.equal(pc.kind, "santa");
  assert.equal(g.parent(pc), sw);
  assert.equal(g.refund(pc), 65);
  assert.ok(copy(g));
  assert.ok(g.remove(pc));
  assert.equal(g.s.points, 65);
  assert.equal(g.remove(pc), false);
});
test("DNS resolution is separate from TLS, works with an external resolver and caches locally", () => {
  const { g, h, r } = opening();
  h.named = true;
  h.https = true;
  const dns = add(g, "dns", 310, 680);
  chain(g, dns, r);
  assert.ok(!g.route(h).route.includes(g.neighbors(dns)[0].id));
  g.tick();
  assert.equal(g.s.requests, 0);
  assert.equal(inspect(g, h).problem.code, "tls");
  assert.equal(g.waitingHomes()[0].state, "tls");
  g.buyTech();
  g.buyTech();
  g.tick();
  assert.equal(g.pending(h).lookup.id, dns.id);
  assert.equal(g.waitingHomes()[0].state, "dns");
  assert.ok(copy(g));
  till(g, () => g.s.delivered === 1);
  const cached = g.lookup(h, g.route(h).route);
  assert.ok(cached.hit);
  till(g, () => g.s.requests === 2);
  assert.equal(g.s.queries, 2);
  assert.equal(g.s.cacheHits, 1);
  g.remove(dns);
  const upstream = g.lookup(h, g.route(h).route);
  assert.ok(!upstream.hit && upstream.seconds > cached.seconds);
  till(g, () => g.s.queries === 3);
  assert.ok(copy(g));
});
test("a busy resolver spills over to an external lookup and can be upgraded", () => {
  const { g, h, r } = opening();
  const dns = add(g, "dns", 290, 620);
  g.upgrade(r);
  chain(g, dns, r);
  for (let i = 1; i < 6; i++) chain(g, add(g, "home", 180 + i * 125, 680, "toy"), r);
  for (const child of g.homes()) child.named = true;
  g.tick();
  assert.equal(g.dnsLoad(dns), 5);
  assert.equal(g.s.orders.filter((o) => o.lookup.id === 0).length, 1);
  assert.equal(inspect(g, h).problem.code, "resolver");
  assert.ok(g.upgrade(dns));
  assert.equal(inspect(g, h).lookup.id, dns.id);
  assert.ok(copy(g));
  till(g, () => g.s.queries === 6);
  assert.equal(g.s.lost, 0);
});
test("an unrelated removal cannot restart a lookup or flag it as a broken route", () => {
  const { g, r, h } = opening();
  const dns = add(g, "dns", 290, 620);
  const unused = add(g, "relay", 310, 120);
  chain(g, r, dns);
  h.named = true;
  h.https = true;
  g.tick();
  assert.ok(g.pending(h).retryAt > 0);
  g.buyTech();
  g.buyTech();
  g.tick();
  const original = g.pending(h).lookup;
  assert.equal(original.id, dns.id);
  assert.ok(g.remove(unused));
  assert.equal(g.pending(h).lookup, original);
  assert.equal(g.pending(h).retryAt, 0);
  till(g, () => g.s.delivered > 0);
  assert.equal(g.s.queries, 1);
});
test("a single-ended optical line and a single-ended firewall point to the missing port", () => {
  const { g, h, r } = opening();
  for (const [kind, code] of [
    ["onu", "optic"],
    ["firewall", "firewallExit"],
  ]) {
    const node = add(g, kind, 210, 600);
    assert.ok(g.wire(h, node));
    const finding = inspect(g, h).problem;
    assert.equal(finding.code, code);
    assert.equal(finding.target.id, node.id);
    if (g.parent(h) !== r) assert.ok(g.wire(h, r));
    assert.ok(g.remove(node));
  }
});
test("the eighth home requests HTTPS while the earlier homes can still earn the research cost", () => {
  const { g, h } = opening(false);
  for (let i = 0; i < 7; i++) g.spawn();
  assert.deepEqual(
    g.homes().map((n) => !!n.https),
    [false, false, false, false, false, false, false, true],
  );
  assert.ok(!g.needsTLS(h));
  assert.equal(g.homes().filter((n) => n.named).length, 4);
  assert.ok(copy(g));
});
function danger(mode) {
  const { g, r, t, h } = opening(false);
  g.s.points = 1000;
  g.remove(g.neighbors(t)[0]);
  const fw = add(g, "firewall", 355, 610);
  chain(g, r, fw, t);
  g.setFilter(fw, mode);
  g.s.time = g.s.nextRisk - 15;
  g.threats();
  assert.equal(g.s.warningHome, h.id);
  assert.ok(copy(g));
  g.s.time = g.s.nextRisk;
  g.threats();
  return { g, fw, h, r, t };
}
test("the bad kid targets a real server line; filtering changes the cost and slowdown", () => {
  for (const [mode, amount, slow, status] of [
    ["monitor", 8, 3, "hit"],
    ["limit", 4, 1.35, "limited"],
    ["block", 0, 1, "blocked"],
  ]) {
    const { g, h, t, fw } = danger(mode);
    const shared = g.neighbors(t)[0];
    assert.equal(g.s.rep, 100 - amount);
    assert.equal(g.s.attack.status, status);
    assert.equal(g.s.log[0].type, status);
    assert.equal(g.s.attack.home, h.id);
    assert.equal(g.slowdown(shared), slow);
    assert.equal(g.slowdown(g.neighbors(h)[0]), 1);
    assert.ok(copy(g));
    till(g, () => g.pending(h)?.edge === shared.id);
    assert.equal(g.pending(h).duration, g.travelTime(shared) * slow);
    if (slow > 1) {
      assert.equal(inspect(g, h).problem.code, "attack");
      assert.ok(g.setFilter(fw, "block"));
      assert.equal(g.slowdown(shared), 1);
      assert.equal(g.s.rep, 100 - amount, "stopping damage does not refund past damage");
    }
    till(g, () => g.s.delivered === 1);
    assert.equal(g.s.requests, 1, "bad traffic is never a customer order");
    assert.ok(copy(g));
  }
  assert.ok(service(danger("monitor").fw) < service(danger("limit").fw));
  assert.ok(service(danger("limit").fw) < service(danger("block").fw));
});
test("a firewall outside the route does not protect a different network; TLS and DNSSEC stay independent", () => {
  const { g, h, r, t } = opening(false);
  g.s.points = 5;
  const extra = add(g, "firewall", 300, 620);
  chain(g, extra, r);
  const attack = (risk) => {
    g.s.risk = risk;
    g.s.time = g.s.nextRisk;
    g.threats();
    return g.s.attack;
  };
  assert.equal(attack(0).status, "hit");
  const shared = g.neighbors(t)[0];
  g.s.points = 1000;
  assert.ok(g.buyTech());
  assert.equal(g.slowdown(shared), 3, "research cannot filter a path that bypasses the FW");
  assert.equal(attack(1).status, "hit");
  g.buyTech();
  assert.equal(attack(1).status, "blocked");
  h.named = true;
  const before = g.lookup(h, g.route(h).route).seconds;
  assert.equal(attack(3).status, "hit");
  assert.equal(g.lookup(h, g.route(h).route).seconds, before + 2);
  g.buyTech();
  g.buyTech();
  assert.equal(g.lookup(h, g.route(h).route).seconds, before);
  assert.equal(attack(4).status, "hit");
  assert.equal(g.slowdown(shared), 2);
  assert.equal(g.slowdown(g.neighbors(h)[0]), 2);
  g.buyTech();
  assert.equal(g.slowdown(shared), 1);
  assert.equal(attack(4).status, "blocked");
  assert.ok(copy(g));
});
test("removing DNS mid-lookup retries the lookup, without a loss or double counting", () => {
  const { g, h, r } = opening();
  const dns = add(g, "dns", 950, 420);
  chain(g, r, dns);
  h.named = true;
  g.tick();
  assert.equal(g.pending(h).lookup.id, dns.id);
  g.remove(dns);
  assert.equal(g.pending(h).lookup, undefined);
  assert.ok(copy(g));
  g.tick();
  assert.equal(g.pending(h).lookup.id, 0);
  till(g, () => g.s.delivered);
  assert.equal(g.s.lost, 0);
  assert.equal(g.s.requests, 1);
});
test("old v3 saves without any new properties can still complete an in-flight gift", () => {
  const { g, h } = opening(false);
  till(g, () => g.pending(h)?.gift);
  const old = structuredClone(g.s);
  for (const k of ["attack", "warningHome", "queries", "cacheHits", "log"]) delete old[k];
  for (const e of old.links) delete e.medium;
  const loaded = restore(old);
  assert.ok(loaded);
  till(loaded, () => loaded.s.delivered);
  assert.equal(loaded.s.points, 10);
  assert.equal(loaded.s.log.length, 1);
});
test("malformed metadata is rejected; the operation journal is bounded", () => {
  const { g, h, fw } = danger("monitor");
  for (let i = 0; i < 120; i++) g.report("delivered", h.id, { seconds: 4, hops: 3, dst: 1 });
  assert.equal(g.s.log.length, 60);
  assert.equal(g.s.log[0].type, "hit");
  assert.ok(copy(g));
  for (const edit of [
    (s) => (s.log[0].type = "<html>"),
    (s) => (s.log[0].by = {}),
    (s) => (s.log[1].seconds = null),
    (s) => (s.nodes.find((n) => n.id === fw.id).filterMode = "bogus"),
    (s) => (s.attack.factor = -1),
    (s) => (s.attack.home = 999),
    (s) => (s.warningHome = 999),
    (s) => (s.cacheHits = 100),
    (s) => (s.links[0].medium = "fiber"),
    (s) => (s.nodes[2].named = "yes"),
  ]) {
    const data = structuredClone(g.s);
    edit(data);
    assert.equal(restore(data), null);
  }
});

test("the delivery test identifies just the unusable IX on this home's route", () => {
  const { g, r, t, h } = opening();
  const isp = add(g, "isp", 880, 195);
  const other = add(g, "isp", 645, 180);
  const exchange = add(g, "ix", 765, 90);
  const unused = add(g, "ix", 990, 540);
  chain(g, isp, unused, add(g, "isp", 910, 680));
  assert.ok(g.wire(h, isp));
  assert.notEqual(inspect(g, h).problem.code, "sameAsIx", "the other IX leads nowhere");
  chain(g, isp, exchange, other, r);
  // Two access points of one AS cannot peer. Distinct providers on this
  // same tile get different numbers by default and work without a bypass.
  const originalAS = other.asIndex;
  other.asIndex = isp.asIndex;
  const before = structuredClone(g.s);
  const test = inspect(g, h);
  assert.equal(test.problem.code, "sameAsIx");
  assert.equal(test.problem.target, exchange);
  assert.deepEqual(test.rows, []);
  assert.deepEqual(g.s, before, "a diagnosis cannot send a real letter");
  assert.equal(g.route(h), null);
  assert.equal(g.reply(h, t), null);
  assert.ok(test.problem.summary.includes("ISP " + isp.id + " → IX " + exchange.id + " → ISP " + other.id));
  assert.match(test.problem.action, /AS64496.*直接/);
  assert.ok(g.wire(isp, other), "a direct intra-AS connection resolves the issue");
  assert.deepEqual(g.stops(h, g.route(h).route), [h, isp, other, r, t]);
  assert.notEqual(inspect(g, h).problem.code, "sameAsIx");
  other.asIndex = originalAS;
  assert.ok(copy(g));
});
