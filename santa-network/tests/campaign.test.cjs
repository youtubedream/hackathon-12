"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, TECH, ROUTING, REWARD, DT, portLimit, capacity } = require("../engine.js");

const { expand } = require("./autoplay.cjs");

function audit(g) {
  const s = g.s;
  const investment = [...s.nodes, ...s.links].reduce((total, n) => total + n.spent, 0);
  const research = [...TECH.slice(0, s.security), ...ROUTING.slice(0, s.routing)].reduce(
    (total, t) => total + t[2],
    0,
  );
  assert.equal(s.points + investment + research, s.delivered * REWARD);
  assert.ok(s.points >= 0);
  assert.equal(s.orders.length, new Set(s.orders.map((o) => o.home)).size);
  for (const n of s.nodes) {
    assert.ok(g.neighbors(n).length <= portLimit(n));
    assert.equal(g.regionAt(n)?.index, n.region);
  }
  for (const e of s.links) assert.ok(g.passengers(e).length <= capacity(e));
  for (const o of s.orders) {
    if (o.phase === "waiting") continue;
    assert.equal(g.nodes.get(o.dst).job, g.nodes.get(o.home).job);
    const asPath = g.asPath(g.nodes.get(o.home), o.gift ? o.route.slice().reverse() : o.route);
    assert.equal(asPath.length, new Set(asPath).size);
    for (const id of o.route) {
      const link = g.links.get(id);
      if (link.rs !== undefined) assert.ok(link.rs, "an IX path requires active exchange");
    }
    let id = o.gift ? o.dst : o.home;
    for (const hop of o.route) {
      const e = g.links.get(hop);
      assert.ok(e.a === id || e.b === id);
      id = e.a === id ? e.b : e.a;
    }
    assert.equal(id, o.gift ? o.home : o.dst);
  }
}
const minutes = process.env.SANTA_STRESS === "1" ? 60 : 10;
test(`${minutes} minutes in normal mode preserve the budget, correct specialist, routes and every saved order`, (t) => {
  let g = fresh();
  assert.ok(
    g.connect(
      g.homes()[0],
      g.s.nodes.find((n) => n.kind === "isp"),
    ),
  );
  for (let second = 0; second < minutes * 60; second++) {
    if (second % 3 === 0) expand(g);
    for (let step = 0; step < 1 / DT; step++) g.tick();
    g.s.events.length = 0;
    if (second % 10 === 0) audit(g);
    if (second % 60 === 59) {
      const data = JSON.parse(JSON.stringify(g.s));
      g = restore(data);
      assert.ok(g, "saving and restarting must preserve the active map");
      audit(g);
    }
  }
  const s = g.s;
  assert.equal(s.ended, false);
  assert.equal(s.security, 5);
  assert.equal(s.routing, 4);
  assert.ok(s.regions >= 5);
  assert.ok(s.blocked >= 5);
  assert.ok(g.homes().length >= 35);
  assert.ok(s.rings >= 1);
  assert.ok(s.delivered > 1000);
  if (minutes === 60) {
    assert.ok(g.homes().length > 350);
    assert.ok(s.regions > 40);
    assert.ok(s.delivered > 100000);
  }
  t.diagnostic(
    `${g.homes().length} homes in ${s.regions} regions, ${s.delivered} delivered, ${s.rep} reputation, ${s.security} protections`,
  );
});
