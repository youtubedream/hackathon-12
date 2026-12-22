"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, DT, FIRST_HOMES, PACE, devices, hw } = require("../engine.js");
const Guide = require("../guide.js");
const { expand, night } = require("./autoplay.cjs");

const tick = (g, seconds) => {
  for (let i = 0; i < seconds / DT; i++) g.tick();
};
const reload = (g) => restore(JSON.parse(JSON.stringify(g.s)));
// Do only what the advice says, through the same calls as a real drag.
function follow(g, advice) {
  assert.ok(advice.say, "advice always says something");
  if (advice.wire) {
    const [a, b] = advice.wire;
    assert.equal(g.wireError(a, b), "", advice.say);
    assert.ok(g.wire(a, b));
  } else if (advice.kind) {
    const job = advice.kind === "santa" ? "game" : null,
      { x, y } = advice.spot;
    const edge = g.spliceTarget(advice.kind, advice.spot);
    if (edge) {
      assert.equal(g.spliceError(advice.kind, edge, x, y), "", advice.say);
      assert.ok(g.splice(advice.kind, edge, x, y));
    } else {
      assert.equal(g.placeError(advice.kind, x, y), "", advice.say);
      assert.ok(g.add(advice.kind, x, y, job), advice.say);
    }
  } else return false;
  return true;
}

test("the opening is five touches, and its town is the one the night begins in", () => {
  const g = fresh(),
    keys = [];
  while (g.s.guide && keys.length < 12) {
    const advice = Guide.opening(g);
    if (advice) {
      keys.push(advice.key);
      assert.ok(follow(g, advice));
      assert.ok(reload(g), "every step can be saved");
      assert.ok(advice.say.replace(/<br>/g, "").length <= 30, "one short sentence: " + advice.say);
    }
    g.tick();
  }
  assert.deepEqual(keys, ["first", "second", "helper", "helper-line", "third"]);
  assert.ok(g.s.time < 1, "nothing in the opening has to be waited for");
  assert.equal(g.homes().length, FIRST_HOMES);
  assert.ok(g.homes().every((h) => g.route(h)));
  const parts = g.s.nodes.map((n) => n.id);
  tick(g, 30);
  assert.deepEqual(g.s.nodes.slice(0, parts.length).map((n) => n.id), parts);
  assert.ok(g.s.delivered > FIRST_HOMES && !g.s.lost);
});

test("the opening follows the player: any order works, and undoing a step brings it back", () => {
  const g = fresh();
  const [, router, first] = g.s.nodes;
  g.wire(router, first);
  g.tick();
  g.wire(g.homes()[1], router);
  g.tick();
  // The blue house first, the helper afterwards.
  assert.equal(Guide.opening(g).key, "helper");
  const blue = g.homes()[2];
  const line = g.wire(blue, router);
  assert.ok(line);
  follow(g, Guide.opening(g));
  assert.equal(Guide.opening(g).key, "helper-line");
  assert.ok(g.remove(line));
  follow(g, Guide.opening(g));
  assert.equal(Guide.opening(g).key, "third");
  follow(g, Guide.opening(g));
  g.tick();
  assert.equal(g.s.guide, false);
});

test("advice about a subject ends as soon as the map shows it is done", () => {
  const g = night(fresh());
  g.start();
  g.s.points = 3000;
  const [, router] = g.s.nodes;
  g.wire(g.homes()[0], router);
  g.spawn();
  g.spawn();
  for (const h of g.homes()) if (!g.parent(h)) g.wire(h, router);
  for (let i = 0; i < 4; i++) {
    const advice = Guide.topic(g, "santa");
    if (!advice) break;
    if (advice.wire) follow(g, advice);
    else assert.ok(g.add("santa", 540, 560, "game"));
  }
  assert.equal(Guide.topic(g, "santa"), null);
  g.discover("switch");
  for (let i = 0; i < 4 && Guide.topic(g, "switch"); i++) follow(g, Guide.topic(g, "switch"));
  assert.equal(Guide.topic(g, "switch"), null);
  assert.ok(g.s.nodes.some((n) => n.kind === "switch" && g.parent(n)));
  assert.ok(reload(g));
});

test("no advice ever points at something that is not on the map or not on offer", () => {
  const g = fresh();
  g.wire(g.homes()[0], g.s.nodes[1]);
  const seen = new Set();
  for (let second = 0; second < 260; second++) {
    if (second % 4 === 0) expand(g);
    tick(g, 1);
    g.s.events.length = 0;
    for (const id of Object.keys(Guide.topics)) {
      const advice = Guide.topic(g, id);
      if (!advice || advice.wait) continue;
      if (advice.kind && advice.kind !== "santa" && !hw.allowed(g.s, advice.kind)) continue;
      seen.add(id);
      assert.ok(typeof advice.say === "string" && advice.say.length < 60, id);
      if (advice.kind) assert.ok(advice.kind === "santa" || devices[advice.kind], id);
      for (const n of [...(advice.wire || []), advice.look].filter(Boolean))
        assert.ok(g.nodes.get(n.id) === n || g.links.get(n.id) === n, id);
      if (advice.spot && advice.kind)
        assert.ok(
          g.spliceTarget(advice.kind, advice.spot) || !g.placeError(advice.kind, advice.spot.x, advice.spot.y),
          id,
        );
    }
  }
  assert.ok(g.homes().length > PACE);
  assert.ok(seen.size >= 2, [...seen].join());
  assert.equal(Guide.topic(g, "no such thing"), null);
  assert.equal(Guide.topic(g, "constructor"), null);
});

test("the firewall is always pointed at a line with room for it, however close Santa stands", () => {
  for (const [dx, dy] of [[0, 112], [-112, 0], [80, 80], [0, 210]]) {
    const g = night(fresh(true));
    g.start();
    g.s.sandbox = false;
    g.s.points = 500;
    const [santa, router, home] = g.s.nodes;
    assert.ok(g.wire(home, router));
    assert.ok(g.move(santa, router.x + dx, router.y + dy), "Santa may stand there " + [dx, dy]);
    g.discover("firewall");
    g.s.warningHome = home.id;
    const advice = Guide.topic(g, "firewall");
    assert.ok(advice.spot, "a place is shown for " + [dx, dy]);
    assert.equal(advice.say.includes("サンタの手前"), dy === 210, advice.say);
    assert.ok(follow(g, advice));
    const line = g.route(home);
    assert.ok(line && g.stops(home, line.route).some((n) => n.kind === "firewall"), "and it guards that house");
    assert.equal(Guide.topic(g, "firewall"), null);
  }
});

test("the base station is suggested where houses are coming, and first gets its one line", () => {
  const g = night(fresh());
  assert.ok(g.wire(g.homes()[0], g.s.nodes[1]));
  g.start();
  g.s.points = 2000;
  while (g.homes().length < 6) {
    assert.ok(g.spawn());
    const t = g.s.outside;
    if (t) g.s.outside = { ...t, phase: "done", local: 0, base: 0, trunk: 0, delivered: 0 };
  }
  assert.ok(Guide.topic(g, "radio").wait, "without an ISP there is nothing to plug it into");
  const area = g.areas()[1];
  const isp = g.add("isp", area.x - 260, area.y, null, true);
  assert.ok(isp);
  assert.ok(follow(g, Guide.topic(g, "radio")));
  const site = g.radios[0];
  assert.equal(site.region, 1);
  const next = Guide.topic(g, "radio");
  assert.deepEqual(next.wire, [site, isp]);
  // The same advice answers a house that has waited for too long.
  const home = g.homes().find((h) => g.radioCandidates(site).includes(h) || !g.parent(h));
  assert.ok(home);
  assert.ok(follow(g, next));
  assert.equal(Guide.topic(g, "radio"), null);
  assert.equal(g.radioCandidates(site).length, 0, "nobody in reach is left out");
  assert.ok(g.radioLoad(site) > 0, "houses joined by themselves");
  assert.ok(reload(g));
  // An attack from a house on the air is met at the line of the station.
  const caller = g.homes().find((h) => g.parent(h) === site);
  g.discover("firewall");
  g.s.warningHome = caller.id;
  const guard = Guide.topic(g, "firewall");
  if (g.route(caller)) {
    assert.ok(follow(g, guard));
    assert.ok(g.stops(caller, g.route(caller).route).some((n) => n.kind === "firewall"));
  }
});

test("taking the first router away leaves Santa without advice, not in an error", () => {
  const g = night(fresh());
  g.start();
  g.s.points = 1000;
  for (const kind of ["santa", "switch", "dns", "radio", "firewall"]) g.discover(kind);
  assert.ok(g.remove(g.s.nodes[1]));
  for (const id of Object.keys(Guide.topics)) Guide.topic(g, id);
  assert.ok(Guide.topic(g, "switch").wait);
  assert.ok(g.add("router", 500, 400));
  assert.ok(Guide.topic(g, "switch").say);
});

test("the suggested station reaches the house that waits at the edge of its town", () => {
  const g = night(fresh(true));
  g.start();
  g.s.sandbox = false;
  g.s.points = 1000;
  const area = g.openRegion();
  const isp = g.add("isp", area.x - 300, area.y, null, true);
  assert.ok(isp);
  for (const [dx, dy] of [[440, 60], [-440, -260], [430, -280]]) {
    const home = g.add("home", area.x + dx, area.y + dy, "toy", true);
    assert.ok(home);
    g.discover("radio");
    const advice = Guide.topic(g, "radio");
    assert.ok(follow(g, advice));
    assert.ok(follow(g, Guide.topic(g, "radio")));
    assert.equal(g.parent(home), g.radios[0], "reached from the ring " + [dx, dy]);
    assert.ok(g.remove(g.radios[0]));
    g.s.nodes = g.s.nodes.filter((n) => n !== home);
    g.s.orders = g.s.orders.filter((o) => o.home !== home.id);
    g.reindex();
  }
});

test("#65 the OLT lesson continues through manual and automatic uplinks until a home actually uses the fibre", () => {
  for (const automatic of [false, true]) {
    const g = fresh(true);
    g.start();
    g.openRegion();
    const r = g.s.nodes[1], root = g.add("isp", 1020, 510, null, true),
      pop = g.add("isp", 1390, 510, null, true), olt = g.add("olt", 1460, 350, null, true);
    const near = g.add("home", 1540, 600, "toy", true),
      far = g.add("home", 2020, 650, "toy", true);
    for (const [a, b] of [[r, root], [root, pop], [near, pop], [far, pop]]) assert.ok(g.wire(a,b));
    assert.deepEqual(Guide.topic(g,"olt").wire, [olt,pop]);
    if (automatic) {
      g.s.works = 1; g.s.autoWire = true;
      assert.equal(g.autoConnect(olt).length, 1);
    } else assert.ok(g.wire(olt,pop));
    const advice = Guide.topic(g,"olt");
    assert.deepEqual(advice.wire, [far,olt]);
    assert.equal(advice.key,"olt-home");
    assert.equal(g.parent(far),pop);
    assert.ok(g.wire(...advice.wire));
    const path = g.route(far);
    assert.ok(path && path.route.length >= 3);
    const [access, upstream] = path.route.slice(0, 2).map((id) => g.links.get(id));
    assert.equal(access.medium, "fiber");
    assert.deepEqual(new Set([access.a, access.b]), new Set([far.id, olt.id]));
    assert.deepEqual(new Set([upstream.a, upstream.b]), new Set([olt.id, pop.id]));
    assert.equal(Guide.topic(g,"olt"), null);
    assert.equal(Guide.topic(reload(g),"olt"), null);
  }
});
