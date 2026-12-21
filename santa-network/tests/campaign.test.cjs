"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  fresh,
  restore,
  TECH,
  ROUTING,
  REWARD,
  DT,
  portLimit,
  capacity,
  dist,
  upgradeCost,
} = require("../engine.js");

// Use only normal purchases and wires. No test money, instant builds,
// pre-filled orders or scripted rewards. Construct near underserved houses,
// then spend spare points on the least developed backbone.
function buildNear(g, kind, near, job = null) {
  const places = [],
    a = g.areas()[near.region];
  for (let x = a.x - 450; x < a.x + 470; x += 60) {
    for (let y = a.y - 310; y < a.y + 320; y += 55) places.push({ x, y });
  }
  const site = places
    .sort((a, b) => dist(a, near) - dist(b, near))
    .find((p) => !g.placeError(kind, p.x, p.y));
  if (site) return g.add(kind, site.x, site.y, job);
}
function expand(g) {
  const s = g.s;
  for (const h of g.homes().filter((h) => !g.parent(h))) {
    const routers = s.nodes.filter((n) => n.kind === "router").sort((a, b) => dist(a, h) - dist(b, h));
    let r = routers.find((n) => n.region === h.region);
    if (!r) {
      if (s.points < 55) continue;
      r = buildNear(g, "router", h);
      const peer = routers.find((n) => r && !g.connectError(r, n));
      assert.ok(peer && g.connect(r, peer));
    }

    // Keep funding for the first Santa of a newly requested specialty.
    const reserve = s.nodes.some((n) => n.kind === "santa" && n.job === h.job) ? 0 : 65;
    const closeToFull = () => g.neighbors(r).length >= portLimit(r) - 1;
    if ((closeToFull() || dist(r, h) > 330) && s.points >= 55 + reserve) {
      if (r.level < 3 && closeToFull()) g.upgrade(r);
      if ((dist(r, h) > 330 || closeToFull()) && s.points >= 55 + reserve) {
        const alt = buildNear(g, "router", h);
        const anchor = routers.find((n) => alt && !g.connectError(alt, n));
        if (alt && anchor) {
          g.connect(alt, anchor);
          r = alt;
        } else if (alt) g.remove(alt);
      }
    }
    if (!g.connect(h, r)) continue;
    const want = Math.ceil(g.homes().filter((n) => n.region === r.region && n.job === h.job).length / 5);
    const supply = s.nodes.filter(
      (n) => n.kind === "santa" && n.region === r.region && n.job === h.job,
    ).length;
    if (supply < want && s.points >= 65 && g.neighbors(r).length < portLimit(r)) {
      const santa = buildNear(g, "santa", r, h.job);
      if (santa) assert.ok(g.connect(santa, r));
    }
  }
  const options = [
    ...s.links.filter((e) => g.nodes.get(e.a).kind !== "home" && g.nodes.get(e.b).kind !== "home"),
    ...s.nodes.filter((n) => n.kind !== "home"),
  ]
    .filter((n) => n.level < 3)
    .sort((a, b) => a.level - b.level);
  if (ROUTING[s.routing] && s.points >= ROUTING[s.routing][2] + 130) g.buyRouting();
  const technology = TECH[s.security];
  if (technology && s.points >= technology[2] + (s.security === 0 && s.delivered < 10 ? 80 : 40))
    g.buyTech();
  if (options.length && s.points >= upgradeCost(options[0]) + 75) g.upgrade(options[0]);
}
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
    `${g.homes().length} homes in ${s.regions} ASes, ${s.delivered} delivered, ${s.rep} reputation, ${s.security} protections`,
  );
});
