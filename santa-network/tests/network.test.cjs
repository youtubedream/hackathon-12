"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  fresh,
  restore,
  DT,
  packets,
  wireBytes,
  bandwidth,
  queueLimit,
  service,
  hw,
} = require("../engine.js");
const { inspect } = require("../diagnostics.js");

function until(g, condition, limit = 35) {
  for (let i = 0; i < limit / DT && !condition(); i++) g.tick();
  assert.ok(condition(), "timeout at " + g.s.time);
}
function snapshot(g) {
  return JSON.parse(JSON.stringify(g.s));
}
function connect(g, ...hops) {
  for (let i = 1; i < hops.length; i++)
    assert.ok(g.connect(hops[i - 1], hops[i]), g.connectError(hops[i - 1], hops[i]));
}

test("LAN membership survives growth and neither drag direction nor a relay bridges subnets", () => {
  const g = fresh(true);
  const [server, router, first] = g.s.nodes;
  const direct = g.wire(first, server);
  for (let i = 1; i < 17; i++) g.spawn();
  const fourth = g.homes()[3];
  assert.equal(g.stage(), 5);
  assert.deepEqual(
    g
      .homes()
      .slice(0, 4)
      .map((n) => n.lan),
    [0, 0, 0, 1],
  );
  assert.equal(g.route(first).route[0], direct.id);
  assert.equal(fourth.region, first.region);
  const second = g.add("santa", 240, 145, fourth.job, true);
  assert.equal(hw.sameLan(second, fourth), false);
  assert.match(g.wireError(second, fourth), /別 LAN/);
  assert.equal(g.wire(fourth, second), null);
  const relay = g.add("relay", 830, 515, null, true);
  connect(g, fourth, relay, second);
  assert.equal(g.route(fourth), null);
  assert.equal(inspect(g, fourth).problem.code, "router");
  g.remove(g.neighbors(second)[0]);
  connect(g, relay, router, second);
  assert.equal(g.route(fourth).dst, second.id);
  const before = snapshot(g);
  assert.equal(g.wire(fourth, second), null);
  assert.deepEqual(snapshot(g), before);
  assert.ok(restore(snapshot(g)));
  before.nodes.find((n) => n.id === fourth.id).lan = server.lan;
  assert.equal(restore(before), null, "an edited LAN number must not authorize a shortcut");
});

test("a direct client can clear a stale server selection without changing its cable", () => {
  const g = fresh(true);
  const [server, , home] = g.s.nodes;
  const other = g.add("santa", 240, 145, home.job, true);
  g.wire(home, server);
  home.policy[home.job] = other.id;
  assert.equal(inspect(g, home).problem.code, "pin");
  home.policy[home.job] = 0;
  assert.equal(g.route(home).dst, server.id);
});

test("a subscriber cannot avoid its ISP by installing a local server or adding a second router", () => {
  const g = fresh(true);
  g.openRegion();
  const h = g.add("home", 1430, 435, "toy", true);
  const local = g.add("santa", 1810, 240, "toy", true);
  const r = g.add("router", 1530, 300, null, true);
  const dc = g.add("router", 1600, 520, null, true);
  const isp = g.add("isp", 1670, 145, null, true);
  assert.equal(g.connect(h, local), null);
  const subscription = g.connect(h, isp);
  assert.ok(subscription);
  assert.equal(g.route(h), null, "an ISP needs a gateway on the server side");
  assert.ok(g.remove(subscription));
  assert.equal(g.connect(r, g.nodes.get(2)), null);
  assert.equal(g.connect(r, g.add("ix", 1600, 200, null, true)), null);
  connect(g, h, r, dc, local);
  assert.equal(g.route(h), null);
  assert.equal(inspect(g, h).problem.code, "isp");
  connect(g, r, isp, dc);
  assert.deepEqual(g.stops(h, g.route(h).route), [h, r, isp, dc, local]);
  g.remove(isp);
  assert.equal(g.route(h), null);
});

test("a fiber customer needs an actual ONU–OLT path, even with a copper shortcut", () => {
  const g = fresh(true);
  g.openRegion();
  const area = g.openRegion();
  const add = (kind, dx) =>
    g.add(kind, area.x + dx, area.y, kind === "home" || kind === "santa" ? "toy" : null, true);
  const h = add("home", -440),
    r = add("router", -320),
    onu = add("onu", -160),
    olt = add("olt", 0);
  const isp = add("isp", 160),
    border = add("border", 300),
    santa = add("santa", 430);
  connect(g, h, r, isp, border, santa);
  assert.equal(g.route(h), null);
  assert.equal(inspect(g, h).problem.code, "onu");
  connect(g, r, onu);
  assert.equal(inspect(g, h).problem.code, "optic");
  connect(g, onu, olt);
  assert.equal(inspect(g, h).problem.code, "isp");
  connect(g, olt, isp);
  const path = g.route(h);
  assert.deepEqual(g.stops(h, path.route), [h, r, onu, olt, isp, border, santa]);
  const saved = snapshot(g);
  assert.ok(restore(saved));
  const link = g.neighbors(onu).find((e) => e.medium === "fiber");
  g.remove(link);
  assert.equal(g.route(h), null);
});

test("the application selects an IP, while reply routing sees only its own lane congestion", () => {
  const g = fresh(true);
  const [server, a, h] = g.s.nodes;
  g.wire(h, a);
  g.remove(g.neighbors(server)[0]);
  const b = g.add("router", 500, 180, null, true);
  const c = g.add("router", 500, 700, null, true);
  const d = g.add("router", 370, 430, null, true);
  connect(g, a, b, d, server);
  connect(g, a, c, d);
  a.policy.toy = 98765;
  assert.equal(g.route(h).dst, server.id, "gateway cannot choose a gift");
  g.buyRouting();
  const selected = g.route(h);
  const [chosen, alternate] = selected.route.includes(g.neighbors(b)[0].id) ? [b, c] : [c, b];
  const edge = g.neighbors(chosen)[0];
  assert.ok(g.reply(h, server).includes(edge.id));
  g.s.orders.push({ phase: "travel", at: chosen.id, edge: edge.id });
  assert.deepEqual(g.route(h), selected);
  assert.ok(!g.reply(h, server).includes(edge.id));
  assert.ok(inspect(g, h).back.some((row) => row.n.id === alternate.id));
});

test("a log snapshot records measured hops, packet serialization and processing across restore", () => {
  const g = fresh();
  const [server, r, h] = g.s.nodes;
  g.wire(h, r);
  const line = g.neighbors(server)[0];
  assert.deepEqual(packets("game", true), [1440, 1440, 1440, 1440]);
  assert.equal(bandwidth(line), 256000);
  assert.ok(g.travelTime(line, wireBytes(packets("game", true))) > g.travelTime(line));
  until(g, () => g.pending(h)?.received === 1 && g.pending(h).gift);
  const saved = snapshot(g);
  const copy = restore(structuredClone(saved));
  assert.ok(copy);
  saved.orders[0].frameTimes.reverse();
  assert.equal(restore(saved), null);
  until(copy, () => copy.s.delivered === 1);
  const [sent, delivery] = copy.s.traffic;
  assert.equal(sent.hops, undefined);
  assert.deepEqual(
    delivery.hops.map((hop) => hop.dest),
    ["router", "santa", "router", "home"],
  );
  assert.deepEqual(
    delivery.hops.map((hop) => hop.frames),
    [1, 1, 2, 2],
  );
  const duration = delivery.hops.reduce(
    (sum, hop) => sum + hop.ms + hop.wait + hop.queued + hop.processing,
    0,
  );
  assert.equal(duration, Math.round((delivery.time - sent.time) * 1000));
  const original = structuredClone(delivery);
  copy.remove(copy.links.get(line.id));
  assert.deepEqual(copy.s.traffic[1], original);
  assert.ok(restore(snapshot(copy)));
});

test("DNS and protocol snapshots keep the measured lookup across saves, cache hits and TLS upgrades", () => {
  const g = fresh(true);
  const [, router, h] = g.s.nodes;
  h.named = true;
  const resolver = g.add("dns", 440, 125, null, true);
  connect(g, h, router, resolver);
  g.tick();
  const first = g.pending(h).lookup.started;
  const copy = restore(snapshot(g));
  until(copy, () => copy.s.requests === 1);
  const sent = copy.s.traffic[0];
  assert.deepEqual(sent.resolution, {
    id: resolver.id,
    hit: false,
    ms: Math.round(1000 * (sent.time - first)),
  });
  copy.buyTech();
  copy.buyTech();
  until(copy, () => copy.s.delivered === 2);
  const [, delivered, next] = copy.s.traffic;
  assert.equal(delivered.secure, false);
  assert.deepEqual(delivered.resolution, sent.resolution);
  assert.equal(next.secure, true);
  assert.equal(next.resolution.hit, true);
  assert.ok(next.resolution.ms < sent.resolution.ms);
  copy.remove(copy.nodes.get(resolver.id));
  assert.ok(restore(snapshot(copy)));
  const invalid = snapshot(copy);
  invalid.traffic[0].resolution.ms = -5;
  assert.equal(restore(invalid), null);
});

test("on response buffer overflow only the completed response is retransmitted and scored once", () => {
  const g = fresh();
  const [server, r, h] = g.s.nodes;
  g.wire(h, r);
  until(g, () => g.pending(h)?.gift);
  const order = g.pending(h);
  const queue = g.queue.bind(g);
  g.queue = (n) => (n === r ? Array(queueLimit(n)).fill({ phase: "queued" }) : queue(n));
  until(g, () => g.s.lost === 1);
  g.queue = queue;
  assert.equal(order.at, server.id);
  assert.ok(order.retransmit);
  const loaded = restore(snapshot(g));
  assert.ok(loaded);
  until(loaded, () => loaded.s.delivered === 1);
  assert.deepEqual(
    loaded.s.traffic.map((row) => row.type),
    ["sent", "loss", "resent", "delivered"],
  );
  assert.ok(loaded.s.traffic.slice(1).every((row) => row.gift && row.requestId === order.requestId));
  assert.equal(loaded.s.points, 10);
  assert.equal(loaded.s.requests, 1);
});

test("DoS follows the wired path after deployment, removal, and a live bypass", () => {
  const g = fresh(true);
  const [s, r, h] = g.s.nodes;
  const fw = g.add("firewall", 170, 210, null, true);
  g.wire(h, s);
  g.remove(g.neighbors(r)[0]);
  connect(g, r, fw, s);
  const initial = service(fw);
  g.buyTech();
  assert.ok(service(fw) < initial);
  g.badKid(0, h.id);
  assert.equal(g.s.attack.status, "hit");
  assert.ok(g.wire(h, r));
  assert.equal(g.s.attack.status, "blocked");
  g.setFilter(fw, "limit");
  assert.equal(g.s.attack.status, "limited");
  assert.ok(g.wire(h, s));
  assert.equal(g.s.attack.status, "hit");
  assert.equal(g.slowdown(g.neighbors(h)[0]), 3);
});

test("legacy direct lines across subnets are refunded once with the same pending request", () => {
  const g = fresh();
  const [s, r] = g.s.nodes;
  g.wire(g.homes()[0], r);
  for (let i = 0; i < 3; i++) g.spawn();
  const h = g.homes()[3];
  g.s.points = 85;
  h.job = s.job;
  h.lan = s.lan; // construct a pre-LAN v3 snapshot
  g.wire(h, s);
  g.upgrade(g.neighbors(h)[0]);
  g.tick();
  const id = g.pending(h).requestId;
  const old = snapshot(g);
  assert.equal(restore(structuredClone(old)), null);
  delete old.networkModel;
  for (const n of old.nodes) {
    delete n.lan;
    delete n.host;
  }
  for (const o of old.orders) {
    delete o.trace;
    delete o.frameTimes;
    delete o.received;
    delete o.flight;
  }
  const loaded = restore(old);
  assert.ok(loaded);
  assert.equal(loaded.s.points, 85);
  assert.equal(loaded.migratedLinks, 1);
  assert.equal(loaded.pending(h).requestId, id);
  assert.equal(loaded.pending(h).phase, "waiting");
  assert.equal(loaded.s.lost, 0);
  assert.equal(restore(snapshot(loaded)).s.points, 85);
});

test("built-in home routers join one ISP, cross a same-region IX, and share a server gateway", () => {
  const g = fresh(true);
  const [toy, site, home] = g.s.nodes;
  const add = (kind, x, y, job = null) => g.add(kind, x, y, job, true);
  const blue = add("home", 930, 165, "game");
  const games = add("santa", 400, 650, "game");
  const a = add("isp", 850, 360);
  const ix = add("ix", 760, 600);
  const b = add("isp", 600, 625);
  g.start();
  assert.deepEqual(new Set(g.batchPlan(a).homes), new Set([home, blue]));
  assert.equal(g.batchConnect(a).length, 2);
  assert.equal(g.parent(home), a);
  assert.equal(g.parent(blue), a);
  connect(g, a, ix);
  connect(g, b, site, games);
  const missing = inspect(g, home).problem;
  assert.equal(missing.code, "ix");
  assert.equal(missing.target, ix);
  assert.ok(missing.action.includes("ISP " + b.id));
  connect(g, ix, b);
  assert.notEqual(a.asIndex, b.asIndex);
  assert.equal(g.s.routing, 0);
  for (const [h, server] of [
    [home, toy],
    [blue, games],
  ]) {
    assert.deepEqual(g.stops(h, g.route(h).route), [h, a, ix, b, site, server]);
    assert.deepEqual(g.stops(server, g.reply(h, server)), [server, site, b, ix, a, h]);
    assert.deepEqual(inspect(g, h).areas, [a.asIndex, b.asIndex]);
  }
  until(g, () => g.s.traffic.filter((e) => e.type === "delivered").length >= 2);
  const log = g.s.traffic.find((e) => e.type === "delivered");
  assert.equal(log.hops[0].homeMs, 100);
  assert.equal(log.hops.at(-1).homeMs, 100);
  assert.equal(log.hops[0].toAS, a.asIndex);
  const saved = snapshot(g);
  assert.ok(restore(structuredClone(saved)));
  const tampered = structuredClone(saved);
  tampered.nodes.find((n) => n.id === b.id).asIndex = a.asIndex;
  assert.equal(restore(tampered), null);
  const v1 = structuredClone(saved);
  v1.networkModel = 1;
  for (const n of v1.nodes) delete n.asIndex;
  const migrated = restore(v1);
  assert.ok(migrated);
  assert.equal(migrated.nodes.get(b.id).asIndex, b.asIndex);
  assert.ok(g.remove(a));
  const restored = restore(snapshot(g));
  assert.equal(restored.nodes.get(b.id).asIndex, b.asIndex);
});

test("a home can terminate an optical line without buying a router and cannot bypass the OLT", () => {
  const g = fresh(true);
  g.openRegion();
  const area = g.openRegion();
  const add = (kind, x) =>
    g.add(kind, area.x + x, area.y, ["santa", "home"].includes(kind) ? "toy" : null, true);
  const h = add("home", -440),
    onu = add("onu", -300),
    olt = add("olt", -140),
    isp = add("isp", 50);
  const router = add("router", 200),
    server = add("santa", 400);
  assert.match(g.wireError(h, isp), /ONU/);
  assert.match(g.wireError(isp, h), /ONU/);
  assert.deepEqual(g.batchPlan(isp).homes, []);
  connect(g, onu, h);
  assert.equal(inspect(g, h).problem.code, "optic");
  connect(g, onu, olt);
  assert.equal(inspect(g, h).problem.code, "isp");
  connect(g, olt, isp, router, server);
  assert.deepEqual(g.stops(h, g.route(h).route), [h, onu, olt, isp, router, server]);
  const previous = g.parent(h);
  assert.equal(g.wire(h, isp), null);
  assert.equal(g.parent(h), previous);
  assert.ok(restore(snapshot(g)));
});

test("all four faces preview a separate router and cable without charging on failure", () => {
  for (const [dx, dy] of [
    [80, 0],
    [0, 80],
    [-80, 0],
    [0, -80],
  ]) {
    const g = fresh();
    const [server, , home] = g.s.nodes;
    g.wire(home, server);
    const santa = g.add("santa", 650, 650, "game", true);
    const point = { x: santa.x + dx, y: santa.y + dy };
    g.s.points = 44;
    let original = snapshot(g);
    assert.match(g.mountPlan(point).error, /45 pt/);
    assert.equal(g.attachRouter(santa, g.mountPlan(point).face), null);
    assert.deepEqual(snapshot(g), original);
    g.s.points = 45;
    original = snapshot(g);
    const plan = g.mountPlan(point);
    assert.equal(plan.error, "");
    assert.deepEqual(snapshot(g), original, "preview must be read-only");
    const router = g.attachRouter(santa, g.mountPlan(point).face);
    assert.equal(g.s.points, 0);
    assert.equal(router.kind, "router");
    assert.equal(g.parent(santa), router);
    assert.equal(g.mountLink(router).id, g.mountLink(santa).id);
    assert.equal(g.mountLink(router).spent, 5);
    assert.equal(g.mountLink(router).len, 80);
    assert.ok(restore(snapshot(g)));
    const forged = snapshot(g);
    forged.links.find((e) => !e.mounted).mounted = true;
    assert.equal(restore(forged), null);
    assert.equal(g.attachRouter(santa, g.mountPlan(point).face), null);
    assert.ok(g.remove(router));
    assert.equal(g.s.points, 45);
    assert.equal(g.mountLink(santa), null);
    assert.ok(g.nodes.has(santa.id));
  }
});

test("reattaching an existing gateway keeps its external wires, upgrades and live requests", () => {
  const g = fresh(true);
  const [santa, router, h] = g.s.nodes;
  g.wire(h, router);
  const external = g.neighbors(h)[0];
  const internal = g.neighbors(santa)[0];
  g.upgrade(external);
  g.tick();
  const request = g.pending(h).requestId;
  const total = g.s.nodes.length;
  assert.equal(g.attachRouter(santa, "top", router), router);
  assert.equal(g.s.nodes.length, total);
  assert.equal(g.mountLink(router), internal);
  assert.equal(g.neighbors(h)[0], external);
  assert.equal(external.level, 1);
  assert.equal(g.s.lost, 0);
  const loaded = restore(snapshot(g));
  assert.ok(loaded);
  until(loaded, () => loaded.s.delivered === 1);
  assert.equal(loaded.s.traffic.at(-1).requestId, request);
  assert.equal(loaded.s.requests, 1);
  assert.ok(loaded.remove(loaded.links.get(internal.id)));
  assert.equal(loaded.mountLink(loaded.nodes.get(router.id)), null);
  assert.equal(loaded.nodes.get(santa.id).kind, "santa");
  assert.equal(loaded.nodes.get(router.id).kind, "router");
});

test("collision, occupied LAN and full ports reject attachment without moving a block", () => {
  const g = fresh(true);
  const [santa, router, h] = g.s.nodes;
  g.wire(h, router);
  const point = { x: santa.x, y: santa.y - 80 };
  assert.match(g.mountPlan(point).error, /LAN/);
  g.add("dns", point.x, point.y, null, true);
  assert.match(g.mountPlan(point, router).error, /設備/);
  const t = g.add("santa", 850, 620, "toy", true);
  const side = { x: t.x - 80, y: t.y };
  assert.ok(g.remove(g.mountLink(router)));
  for (let i = 0; i < 5; i++) connect(g, router, g.add("relay", 200, 120 + i * 130, null, true));
  const before = snapshot(g);
  assert.match(g.mountPlan(side, router).error, /満杯/);
  assert.equal(g.attachRouter(t, "left", router), null);
  assert.deepEqual(snapshot(g), before);
});

test("two built-in home gateways share an ISP and reach two specialists behind one mounted router", () => {
  const g = fresh(true);
  const [toy, router, first] = g.s.nodes;
  g.start();
  g.s.nextHome = 1e6;
  const consoleServer = g.add("santa", 410, 620, "game", true);
  const upstream = g.add("isp", 850, 315, null, true);
  const exchange = g.add("ix", 1060, 315, null, true);
  g.openRegion();
  const isp = g.add("isp", 1460, 315, null, true);
  const red = g.add("home", 1770, 235, "toy", true);
  const blue = g.add("home", 1770, 520, "game", true);
  assert.equal(g.mountLink(toy), g.neighbors(router)[0]);
  assert.equal(g.batchConnect(isp).length, 2);
  assert.equal(g.parent(first), undefined, "one ISP does not enroll another region's households");
  assert.equal(g.wire(isp, toy), null);
  assert.equal(g.wire(upstream, toy), null);
  connect(g, isp, exchange, upstream, router, consoleServer);
  for (const [home, server] of [
    [red, toy],
    [blue, consoleServer],
  ]) {
    const path = g.route(home);
    assert.deepEqual(g.stops(home, path.route), [home, isp, exchange, upstream, router, server]);
    assert.deepEqual(g.asPath(home, path.route), [1, 0]);
    assert.deepEqual(g.reply(home, server), path.route.slice().reverse());
    assert.deepEqual(
      inspect(g, home).rows.map(({ n }) => n.id),
      [isp, exchange, upstream, router, server].map((n) => n.id),
    );
  }
  until(g, () =>
    [red, blue].every((h) => g.s.traffic.some((e) => e.type === "delivered" && e.home === h.id)),
  );
  const saved = restore(snapshot(g));
  assert.ok(saved);
  for (const home of [red, blue]) {
    const entry = saved.s.traffic.find((e) => e.home === home.id && e.type === "delivered");
    assert.deepEqual(
      entry.hops.map((hop) => hop.dest),
      ["isp", "ix", "isp", "router", "santa", "router", "isp", "ix", "isp", "home"],
    );
  }
});

test("an optical home can plug into the ONU directly, and ISP batch wiring cannot skip fiber", () => {
  const g = fresh(true);
  g.start();
  g.openRegion();
  const area = g.openRegion();
  const add = (kind, dx) =>
    g.add(kind, area.x + dx, area.y, ["home", "santa"].includes(kind) ? "toy" : null, true);
  const home = add("home", -430),
    onu = add("onu", -250),
    olt = add("olt", -95);
  const isp = add("isp", 60),
    gateway = add("router", 210),
    server = add("santa", 400);
  assert.match(g.wireError(home, isp), /ONU → OLT/);
  assert.match(g.wireError(isp, home), /ONU → OLT/);
  assert.deepEqual(g.batchConnect(isp), []);
  connect(g, home, onu, olt, isp, gateway, server);
  assert.deepEqual(g.stops(home, g.route(home).route), [home, onu, olt, isp, gateway, server]);
  assert.ok(restore(snapshot(g)));
});

test("a mount costs one router and cable, fails atomically and refunds only the removed pieces", () => {
  const g = fresh();
  g.start();
  const santa = g.add("santa", 800, 600, "game", true);
  g.s.points = 44;
  const before = snapshot(g);
  assert.equal(g.routerMount(santa, "left").price, 45);
  assert.equal(g.attachRouter(santa, "left"), null);
  assert.equal(g.attachRouter({ ...santa }, "left"), null);
  assert.equal(g.attachRouter(santa, "constructor"), null);
  assert.deepEqual(snapshot(g), before);
  g.s.points = 100;
  const router = g.attachRouter(santa, "left");
  assert.equal(g.s.points, 55);
  assert.equal(g.parent(santa), router);
  const link = g.mountLink(router);
  assert.equal(g.mountLink(santa), link);
  assert.equal(link.len, 80);
  assert.equal(link.spent, 5);
  const after = snapshot(g);
  assert.equal(g.attachRouter(santa, "right"), null, "the LAN port is already in use");
  assert.equal(g.attachRouter(santa, "left", router), null, "a repeated drop cannot charge a second time");
  assert.deepEqual(snapshot(g), after);
  const saved = restore(snapshot(g));
  assert.equal(saved.mountLink(saved.nodes.get(router.id)).id, link.id);
  assert.ok(g.remove(router));
  assert.equal(g.s.points, 100);
  assert.equal(g.nodes.get(santa.id), santa);
  assert.equal(g.parent(santa), undefined);
  assert.equal(g.remove(link), false);
  assert.equal(g.s.points, 100);
  const distant = saved.add("router", 260, 600, null, true);
  const other = saved.add("santa", 500, 600, "toy", true);
  assert.ok(saved.connect(distant, other));
  const broken = snapshot(saved);
  broken.links.at(-1).mounted = true;
  assert.equal(restore(broken), null, "a long cable cannot claim to be a physical mount");
});

test("moving a wired router keeps the running order, port assignments and upgrades", () => {
  const g = fresh();
  const [server, router, home] = g.s.nodes;
  const access = g.wire(home, router);
  const lan = g.neighbors(server)[0];
  g.s.points = 100;
  assert.ok(g.upgrade(lan));
  assert.ok(g.upgrade(access));
  const balance = g.s.points;
  until(g, () => g.pending(home)?.phase === "travel");
  const id = g.pending(home).requestId;
  const original = structuredClone(g.pending(home));
  assert.equal(g.routerMount(server, "left", router).price, 0);
  assert.equal(g.attachRouter(server, "left", router), router);
  assert.deepEqual(g.pending(home), original);
  assert.equal(g.mountLink(server), lan);
  assert.equal(g.s.points, balance);
  assert.equal(access.level, 1);
  assert.equal(lan.level, 1);
  assert.equal(g.s.links.length, 2);
  assert.deepEqual(g.path(access).at(-1), { x: router.x, y: router.y });
  const copy = restore(snapshot(g));
  assert.ok(copy);
  until(copy, () => copy.s.delivered === 1);
  assert.equal(copy.s.traffic.at(-1).requestId, id);
  assert.equal(copy.s.lost, 0);
});

test("a mounted router must fit inside the region with a free face, LAN port and cable clearance", () => {
  const g = fresh(true);
  const [santa, router] = g.s.nodes;
  const edge = g.add("santa", 1100, 140, "game", true);
  g.openRegion();
  const other = g.add("router", 1480, 200, null, true);
  assert.match(g.routerMount(edge, "right").error, /地域/);
  assert.match(g.routerMount(edge, "left", other).error, /同じ地域/);
  const obstruction = g.add("relay", 320, 310, null, true);
  assert.match(g.routerMount(santa, "left", router).error, /設備/);
  g.start();
  g.remove(obstruction);
  connect(g, g.add("relay", 320, 110, null, true), g.add("relay", 320, 530, null, true));
  const before = snapshot(g);
  assert.match(g.routerMount(santa, "left", router).error, /回線/);
  assert.equal(g.attachRouter(santa, "left", router), null);
  assert.deepEqual(snapshot(g), before);
});
