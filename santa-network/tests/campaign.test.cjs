"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, TECH, ROUTING, BLOCK_PRICE, BUSINESS, tariff, ALLOWANCE, DT, portLimit, capacity } = require("../engine.js");

const { expand } = require("./autoplay.cjs");

function audit(g) {
  const s = g.s;
  const investment = [...s.nodes, ...s.links].reduce((total, n) => total + n.spent, 0);
  const research = [...TECH.slice(0, s.security), ...ROUTING.slice(0, s.routing), ...BUSINESS.slice(0, s.business)].reduce(
    (total, t) => total + t[2],
    0,
  );
  assert.equal(s.points + investment + research + s.blocks * BLOCK_PRICE, s.earned + ALLOWANCE, "every point is either earned, spent or refunded");
  assert.ok(s.earned >= s.delivered * tariff(g.homes().length));
  assert.ok(s.points >= 0);
  assert.equal(s.orders.length, new Set(s.orders.map((o) => o.home)).size);
  for (const n of s.nodes) {
    assert.ok(g.neighbors(n).length <= portLimit(n));
    assert.equal(g.regionAt(n)?.index, n.region);
  }
  for (const e of s.links)
    for (const from of [e.a, e.b]) assert.ok(g.passengers(e, from).length <= capacity(e));
  for (const o of s.orders) {
    if (o.phase === "waiting") continue;
    assert.equal(g.nodes.get(o.dst).job, g.nodes.get(o.home).job);
    const asPath = g.asPath(g.nodes.get(o.home), o.gift ? o.route.slice().reverse() : o.route);
    assert.equal(asPath.length, new Set(asPath).size);
    assert.ok(s.routing >= 2 || asPath.length <= 2);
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
      g.s.nodes.find((n) => n.kind === "router"),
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
  assert.equal(s.cleared, true, "the night is over after ten minutes");
  assert.ok(g.homes().length > 12 * (minutes / 10), "the towns went on growing");
  assert.ok(s.regions > 3);
  assert.equal(s.gifts, 2, "two presents for the player on the way");
  assert.ok(s.security >= 3 && s.routing >= 2);
  assert.ok(s.blocked >= 1);
  assert.ok(s.rep >= 60);
  assert.ok(s.delivered > 300 * (minutes / 10));
  t.diagnostic(
    `${g.homes().length} homes in ${s.regions} ASes, ${s.delivered} delivered, ${s.rep} reputation, ${s.security} protections`,
  );
});
