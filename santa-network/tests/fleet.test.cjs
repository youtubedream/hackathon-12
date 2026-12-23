"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, COST, hw, other } = require("../engine.js");

function district(works = 1) {
  const g = fresh(true);
  g.connect(g.homes()[0], g.s.nodes[1]);
  g.openRegion();
  g.openRegion();
  g.s.sandbox = false;
  Object.assign(g.s, { points: 1e5, works, business: 1 });
  for (const k of [...Object.keys(hw.devices), "build", "specialization"]) g.s.discovered[k] = true;
  return g;
}

test("the district palette obeys the single town gates including both Santa jobs", () => {
  const g = district(0);
  g.s.discovered = { build: true };
  g.s.business = 0;
  assert.deepEqual(g.buildOptions(), ["router"]);
  for (const [kind, job] of [["radio"], ["isp"], ["santa", "game"], ["home", "toy"], ["onu"], ["constructor"]]) {
    const plan = g.bulkPlan(kind, [1, 2], 0, 0, job);
    assert.equal(plan.ready.length, 0);
    assert.deepEqual(g.buildBulk(plan), []);
  }
  assert.equal(g.bulkPlan("router", [1, 2], 0, 0).ready.length, 2);
  const kinds = district().buildOptions();
  assert.deepEqual(kinds.slice().sort(), ["router", "switch", "radio", "firewall", "dns", "isp", "olt", "splitter", "transit", "santa:toy", "santa:game"].sort());
  for (const key of kinds) {
    const [kind, job] = key.split(":");
    const g = district();
    g.s.autoWire = false;
    const plan = g.bulkPlan(kind, [1, 2, 2], 20, 30, job);
    assert.equal(plan.price, 2 * COST[kind], key);
    const before = g.s.points, lines = g.s.links.length;
    const built = g.buildBulk(plan);
    assert.equal(built.length, 2);
    assert.ok(built.every((n) => n.kind === kind && n.job === (job || null)));
    assert.equal(before - g.s.points, plan.price);
    assert.equal(g.s.links.length, lines);
    const copy = restore(structuredClone(g.s));
    assert.equal(copy.s.autoWire, false);
  }
});

test("AUTO preview can be cancelled, revised or committed without changing existing wires", () => {
  const g = district();
  g.s.spares.router = 1;
  const routers = g.bulkPlan("router", [1, 2], 0, 0);
  assert.equal(routers.body, COST.router);
  assert.equal(routers.wire, 0);
  const built = g.buildBulk(routers);
  assert.equal(built.filter((n) => n.starter).length, 1);
  const quote = () => g.bulkPlan("santa", [1, 2], 200, 0, "game");
  const old = structuredClone(g.s), on = quote();
  assert.deepEqual(g.s, old);
  assert.equal(on.wire, 2 * COST.link);
  assert.equal(on.body, 2 * COST.santa);
  g.s.autoWire = false;
  assert.deepEqual(g.buildBulk(on), [], "stale AUTO settings cannot build");
  assert.equal(quote().wire, 0);
  assert.ok(quote().sites.every((v) => !v.paths.length));
  assert.deepEqual(g.s.links, old.links);
  g.s.autoWire = true;
  const amount = g.s.points;
  const servers = g.buildBulk(quote());
  assert.equal(amount - g.s.points, on.price);
  for (const [i, n] of servers.entries()) {
    assert.deepEqual(g.path(g.neighbors(n)[0]), on.ready[i].paths[0]);
    assert.equal(other(g.neighbors(n)[0], n.id), built[i].id);
  }
});

test("two transit providers cannot sell the same last port in a batch", () => {
  const g = district();
  const a = g.areas()[1];
  const pop = g.add("isp", a.x - 330, a.y, null, true);
  for (let i = 0; i < hw.portLimit(pop) - 1; i++) {
    const home = g.add("home", pop.x + 100, pop.y - 300 + 75 * i, "toy", true);
    assert.ok(g.connect(home, pop, undefined, true));
  }
  const p = g.bulkPlan("transit", [1, 2], 250, 0);
  assert.deepEqual(p.sites.map((v) => v.peers.length), [1, 0]);
  g.s.points = p.price - 1;
  assert.deepEqual(g.buildBulk(p), []);
  g.s.points = p.price;
  assert.equal(g.buildBulk(p).length, 2);
  assert.equal(g.s.points, 0);
  assert.equal(g.neighbors(pop).length, hw.portLimit(pop));
});
