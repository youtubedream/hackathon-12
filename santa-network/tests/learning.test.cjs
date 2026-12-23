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
  COST,
  TECH,
  upgradeCost,
  asName,
  devices,
  hw,
} = require("../engine.js");
const { inspect } = require("../diagnostics.js");
const { night } = require("./autoplay.cjs");

function till(g, condition, limit = 55) {
  for (let i = 0; i < limit / DT && !condition(); i++) g.tick();
  assert.ok(condition(), "Timed out at " + g.s.time);
}
const copy = (g) => restore(JSON.parse(JSON.stringify(g.s)));
function opening(sandbox = true) {
  const g = sandbox ? fresh(true) : night(fresh());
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
      const g = sandbox ? fresh(true) : night(fresh());
      const [t, r, h] = g.s.nodes;
      const initial = JSON.stringify(g.s);
      assert.equal(g.address(t), "198.18.2.2");
      assert.equal(g.address(h), "100.64.2.128", "the shared range between a provider and its customers");
      assert.equal(hw.sameLan(h, t), false);
      assert.equal(portLimit(t), 1);
      assert.match(g.wireError(h, t), /別々のネットワーク.*ルーター/);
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
test("each part is offered when the problem it solves first appears, and a locked one cannot be bought", () => {
  const { g, r } = opening(false);
  const offered = () => Object.keys(devices).filter((k) => hw.allowed(g.s, k));
  g.s.points = 2500;
  assert.deepEqual(offered(), []);
  assert.equal(g.add("switch", 110, 140), null);
  assert.equal(g.s.points, 2500);
  assert.ok(g.spawn());
  chain(g, g.homes().at(-1), r);
  assert.ok(!g.unlocked("specialization"));
  assert.deepEqual(offered(), []);
  g.spawn();
  assert.ok(g.unlocked("specialization"), "the third house wants a console");
  assert.deepEqual(offered(), ["router"]);
  chain(g, g.homes().at(-1), r);
  g.spawn();
  chain(g, g.homes().at(-1), r);
  assert.deepEqual(offered(), ["router", "switch"], "one free port left on the router");
  g.s.nextRisk = g.s.time + 12;
  g.threats();
  assert.ok(!hw.allowed(g.s, "firewall"), "no advance warning through the shelf");
  g.s.time = g.s.nextRisk;
  g.threats();
  assert.ok(hw.allowed(g.s, "firewall"));
  assert.ok(!g.unlocked("research"));
  g.spawn();
  assert.equal(g.s.outside.phase, "offer");
  assert.ok(!hw.allowed(g.s, "isp"));
  assert.ok(g.signISP());
  for (const pair of g.ispWires()) assert.ok(g.wire(...pair));
  g.s.outside.phase = "done";
  g.spawn();
  g.spawn();
  assert.ok(hw.allowed(g.s, "dns"), "the seventh house asks for an address by name");
  for (const [kind, spec] of Object.entries(devices))
    if (spec.retired) assert.ok(!hw.allowed(g.s, kind), kind + " only loads from older saves");
});

function wide(middle = "ix") {
  const { g, r, h, t } = opening();
  g.remove(g.neighbors(h)[0]);
  const olt = add(g, "olt", 960, 190);
  const a = add(g, "isp", 1090, 345),
    via = add(g, middle, 1050, 610);
  g.openRegion();
  const b = add(g, "isp", 1280, 360),
    gateway = add(g, "router", 1490, 290);
  // Two companies, numbered as in towns from before.
  a.asIndex = 0;
  b.asIndex = 1;
  const wall = add(g, "firewall", 1700, 290),
    sw = add(g, "switch", 1870, 480);
  const santa = add(g, "santa", 2100, 380, "toy");
  t.job = "game";
  const hops = chain(g, h, olt, a, via, b, gateway, wall, sw, santa);
  return { g, r, h, t, olt, a, via, b, gateway, wall, sw, santa, hops };
}
test("a full path over fibre, two providers, an exchange and a data center carries an order both ways", () => {
  const { g, h, hops, santa, r, olt, a, via, wall } = wide();
  assert.equal(g.route(h), null);
  assert.equal(inspect(g, h).problem.code, "bgp", "providers meet at an exchange with BGP");
  g.buyRouting();
  g.buyRouting();
  const route = g.route(h);
  assert.deepEqual(route.route, hops.map((e) => e.id));
  assert.equal(route.dst, santa.id);
  assert.deepEqual(g.asPath(h, route.route), [0, 1]);
  assert.equal(hops[0].medium, "fiber");
  assert.ok(capacity(hops[0]) === 4 && capacity(hops[2]) === 2);
  assert.ok(g.travelTime(hops[0]) < g.travelTime({ ...hops[0], medium: undefined }));
  assert.ok(g.connectError(olt, wall));
  assert.ok(g.connectError(via, wall));
  assert.ok(g.connectError(r, wall));
  const snapshot = JSON.stringify(g.s);
  const testRoute = inspect(g, h);
  assert.equal(testRoute.rows.length, hops.length);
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
  assert.ok(a.asIndex !== undefined);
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
  assert.equal(capacity(hops[2]), 4);
  g.tick();
  assert.ok(copy(g));
  const ix = add(g, "ix", 1230, 670);
  chain(g, a, ix, b);
  assert.deepEqual(g.asPath(h, g.route(h).route), [0, 1]);
  assert.ok(!g.route(h).route.includes(hops[2].id));
  assert.ok(g.remove(via));
  assert.ok(copy(g));
});
test("the sites of two companies in one town have their own AS numbers and can meet at an IX once BGP is known", () => {
  const { g, r, t, h } = opening();
  g.remove(g.neighbors(h)[0]);
  const ix = add(g, "ix", 990, 560);
  const gateway = add(g, "isp", 800, 670);
  const local = add(g, "isp", 1000, 320);
  assert.equal(local.asIndex, gateway.asIndex, "one's own sites are one company");
  assert.ok(g.setProvider(gateway, false));
  chain(g, h, local, ix, gateway, r);
  assert.notEqual(local.asIndex, gateway.asIndex);
  assert.equal(g.route(h), null);
  g.buyRouting();
  g.buyRouting();
  assert.deepEqual(g.stops(h, g.route(h).route), [h, local, ix, gateway, r, t]);
  assert.deepEqual(g.asPath(h, g.route(h).route), [local.asIndex, gateway.asIndex]);
  assert.deepEqual(inspect(g, h).returnAreas, [gateway.asIndex, local.asIndex]);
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
  g.s.points = COST.link * 2 + 1;
  const nearby = add(g, "home", 690, 570, "toy");
  for (let i = 0; i < 5; i++) add(g, "home", 140 + 125 * i, 720, "game");
  g.openRegion();
  const far = add(g, "home", 1290, 250, "toy");
  assert.equal(g.batchPlan(r).price, COST.link * 2);
  assert.equal(g.batchConnect(r).length, 2);
  assert.equal(g.parent(nearby), r);
  assert.equal(g.s.points, 1);
  assert.equal(g.batchConnect(r).length, 0);
  g.s.points += 4 * COST.link + upgradeCost(r);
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
  const server = COST.santa + COST.link;
  g.s.points = devices.switch.cost + COST.link + server - 1;
  g.discover("switch");
  const sw = g.add("switch", 740, 630);
  chain(g, sw, r);
  assert.equal(g.s.points, server - 1);
  const before = JSON.stringify(g.s);
  assert.equal(g.expandDC(sw, "game"), null);
  assert.equal(JSON.stringify(g.s), before);
  g.s.points++;
  const pc = g.expandDC(sw, "game");
  assert.equal(g.s.points, 0);
  assert.equal(pc.kind, "santa");
  assert.equal(g.parent(pc), sw);
  assert.equal(g.refund(pc), server);
  assert.ok(copy(g));
  assert.ok(g.remove(pc));
  assert.equal(g.s.points, server);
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
test("an optical terminal without a provider and a single-ended firewall point to the missing port", () => {
  const { g, h, r } = opening();
  for (const [kind, code] of [
    ["olt", "isp"],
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
test("names from the seventh home, HTTPS from the eighth, while earlier homes earn the research cost", () => {
  const { g, h } = opening(false);
  for (let i = 0; i < 7; i++) {
    g.spawn();
    if (g.s.outside) g.s.outside.phase = "done";
  }
  assert.deepEqual(
    g.homes().map((n) => !!n.https),
    [false, false, false, false, false, false, false, true],
  );
  assert.ok(!g.needsTLS(h));
  assert.equal(g.homes().filter((n) => n.named).length, 2);
});
function danger(mode) {
  const { g, r, t, h } = opening(false);
  g.s.points = 1000;
  g.remove(g.neighbors(t)[0]);
  const fw = add(g, "firewall", 355, 610);
  chain(g, r, fw, t);
  g.setFilter(fw, mode);
  g.s.time = g.s.nextRisk - 10;
  g.threats();
  assert.equal(g.alarm(), null);
  assert.ok(!g.s.events.some((e) => e.type === "warning"));
  assert.ok(copy(g));
  g.s.time = g.s.nextRisk;
  g.threats();
  return { g, fw, h, r, t };
}
test("a flood of junk travels over the real lines, and only a wall on the way throws it out", () => {
  const seen = {};
  for (const [mode, status] of [
    ["monitor", "hit"],
    ["limit", "limited"],
    ["block", "blocked"],
  ]) {
    const { g, h, t, fw } = danger(mode);
    assert.equal(g.s.rep, mode === "block" ? 100 : 98, "only a flood that gets through has an initial cost");
    assert.equal(g.s.attack.status, status);
    assert.equal(g.s.log[0].type, status);
    assert.deepEqual(g.s.attack.sources, [h.id]);
    till(g, () => g.s.junk.some((o) => o.phase === "travel"));
    assert.ok(copy(g), "a flood can be saved half way");
    const edge = g.s.junk.find((o) => o.phase === "travel").edge;
    assert.ok(g.route(h).route.includes(edge));
    till(g, () => !g.s.attack && !g.s.junk.length, 80);
    seen[mode] = { filtered: g.s.filtered, served: g.s.served, points: g.s.points };
    assert.ok(g.s.traffic.some((e) => ["filtered", "rejected"].includes(e.type)));
    assert.equal(g.s.traffic.filter((e) => e.type === "sent").length, g.s.requests);
    if (mode === "block") {
      assert.ok(g.s.traffic.some((e) => e.type === "filtered" && e.by === fw.id));
      assert.equal(g.s.served, 0, "nothing gets past to the Santa");
    } else assert.ok(g.s.traffic.some((e) => e.type === "rejected" && e.by === t.id));
    till(g, () => g.s.delivered > 0);
    assert.ok(copy(g));
  }
  assert.equal(seen.monitor.filtered, 0);
  assert.ok(seen.limit.filtered > 0 && seen.limit.served > 0);
  assert.ok(seen.block.filtered > seen.limit.filtered);
  assert.ok(service(danger("monitor").fw) < service(danger("limit").fw));
  assert.ok(service(danger("limit").fw) < service(danger("block").fw));
});
test("unplugging the house that sends the junk also stops it", () => {
  const { g, h } = danger("monitor");
  till(g, () => g.s.junk.length >= 2);
  const line = g.neighbors(h)[0];
  assert.ok(g.remove(line));
  assert.ok(!g.s.junk.some((o) => o.at === h.id));
  assert.ok(copy(g));
  const sent = g.s.junkId;
  for (let i = 0; i < 3 / DT; i++) g.tick();
  assert.equal(g.s.junkId, sent, "no way in, no junk");
});
test("a firewall outside the route protects nothing; TLS, DNSSEC and the DDoS defense stay independent", () => {
  const { g, h, r } = opening(false);
  g.s.points = COST.link;
  const extra = add(g, "firewall", 300, 620);
  chain(g, extra, r);
  const attack = (risk) => {
    g.s.risk = risk;
    g.s.time = g.s.nextRisk;
    g.s.attack = null;
    g.s.junk = [];
    g.threats();
    return g.s.attack;
  };
  assert.equal(attack(0).status, "hit");
  g.s.points = TECH.reduce((sum, t) => sum + t[2], 0);
  assert.ok(g.buyTech());
  assert.equal(attack(0).status, "hit", "research alone cannot filter a path that bypasses the FW");
  const rep = g.s.rep;
  assert.equal(attack(1).status, "hit");
  assert.equal(g.s.rep, rep, "listening alone does no harm");
  till(g, () => g.s.attack?.harm);
  assert.equal(g.s.rep, rep - 8, "a letter that is read costs reputation at once");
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
  g.buyTech();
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
  assert.equal(loaded.s.points, REWARD);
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
    (s) => (s.attack.sources = [999]),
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
  g.buyRouting();
  g.buyRouting();
  const isp = add(g, "isp", 880, 195);
  const other = add(g, "isp", 645, 180);
  g.setProvider(other, false);
  const exchange = add(g, "ix", 765, 90);
  const unused = add(g, "ix", 990, 540);
  chain(g, isp, unused, add(g, "isp", 910, 680));
  assert.ok(g.wire(h, isp));
  assert.notEqual(inspect(g, h).problem.code, "sameAsIx", "the other IX leads nowhere");
  chain(g, isp, exchange, other, r);
  // Two sites of one company cannot peer at an exchange.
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
  assert.ok(test.problem.summary.includes("PoP " + isp.id + " → IX " + exchange.id + " → PoP " + other.id));
  assert.match(test.problem.action, /AS64580.*直接/);
  assert.ok(g.wire(isp, other), "a direct intra-AS connection resolves the issue");
  assert.deepEqual(g.stops(h, g.route(h).route), [h, isp, other, r, t]);
  assert.notEqual(inspect(g, h).problem.code, "sameAsIx");
  other.asIndex = originalAS;
  assert.ok(copy(g));
});

test("clicking any research buys all missing prerequisites exactly once or nothing", () => {
  const { g } = opening(false);
  const s = g.s;
  s.points = 219;
  assert.deepEqual([g.researchPlan("security", 1).price, g.researchPlan("security", 1).short], [220, 1]);
  const before = structuredClone(s);
  assert.equal(g.research("security", 1), false);
  assert.deepEqual(s, before);
  s.points++;
  assert.ok(g.research("security", 1));
  assert.deepEqual([s.points, s.security, s.routing], [0, 2, 0]);
  assert.ok(g.buildOptions().includes("firewall"));
  assert.ok(!g.research("security", 1));
  assert.ok(!g.research("security", 0));
  assert.equal(g.researchPlan("security", 2).price, 240);
  assert.ok(!g.research("business", 1));
  assert.ok(!g.research("__proto__", 0));
  assert.ok(!g.research("security", -1));
  s.points = 235;
  assert.ok(g.research("routing", 1));
  assert.deepEqual([s.routing, s.points], [2, 0]);
  s.points = 620;
  assert.ok(g.research("works", 1));
  assert.deepEqual([s.works, s.points], [2, 0]);
  assert.ok(copy(g));
});
