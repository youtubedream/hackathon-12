"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, DT, COST, other, dist, pathDistance } = require("../engine.js");
const { night } = require("./autoplay.cjs");

const tick = (g, seconds) => {
  for (let i = 0; i < seconds / DT; i++) g.tick();
};
const reload = (g) => restore(JSON.parse(JSON.stringify(g.s)));
const balance = (g) =>
  g.s.points + [...g.s.nodes, ...g.s.links].reduce((total, n) => total + n.spent, 0);

function town(points = 500) {
  const g = night(fresh());
  const [santa, router, home] = g.s.nodes;
  assert.ok(g.wire(home, router));
  Object.assign(g.s, { points, earned: points, delivered: 3, nextHome: 1e6, nextRisk: 1e6 });
  return { g, santa, router, home };
}

test("a Santa and a router keep 110 units apart, whichever is built first", () => {
  for (const [first, second] of [
    ["santa", "router"],
    ["router", "santa"],
  ])
    for (const gap of [109, 110]) {
      const g = fresh(true);
      g.start();
      const job = (kind) => (kind === "santa" ? "toy" : null);
      assert.ok(g.add(first, 300, 620, job(first)));
      const built = g.add(second, 300 + gap, 620, job(second));
      assert.equal(!!built, gap === 110, first + " then " + second + " at " + gap);
    }
});

test("moving a device is free and keeps its lines, their upgrades and the letters on them", () => {
  const { g, router, home, santa } = town();
  const line = g.neighbors(home)[0];
  assert.ok(g.upgrade(line));
  for (let i = 0; i < 400 && !g.pending(home)?.edge; i++) g.tick();
  const { requestId } = g.pending(home),
    points = g.s.points,
    ids = g.s.links.map((e) => e.id);
  assert.ok(g.move(router, 640, 560));
  assert.deepEqual([router.x, router.y], [640, 560]);
  assert.equal(g.s.points, points);
  assert.deepEqual(g.s.links.map((e) => e.id), ids);
  assert.equal(line.level, 1);
  assert.equal(g.pending(home).requestId, requestId);
  for (const e of g.neighbors(router)) {
    const peer = g.nodes.get(other(e, router.id));
    assert.ok(pathDistance(router, g.path(e)) < 1 && pathDistance(peer, g.path(e)) < 1);
  }
  const copy = reload(g);
  assert.ok(copy);
  tick(copy, 12);
  assert.ok(copy.s.delivered > 3 && !copy.s.lost);
  assert.ok(g.move(santa, 420, 200), "the first Santa can be moved as well");
});

test("a move that does not fit changes nothing", () => {
  const { g, router, santa, home } = town();
  const before = JSON.stringify(g.s);
  for (const [x, y] of [
    [santa.x + 60, santa.y],
    [1600, 400],
    [NaN, 0],
  ])
    assert.equal(g.move(router, x, y), false);
  assert.equal(g.move(home, 700, 600), false, "houses stay where people live");
  assert.equal(g.move({ ...router }, 640, 560), false);
  assert.equal(JSON.stringify(g.s), before);
});

test("the first Santa, router and lines can be removed, and one replacement each is free", () => {
  const { g, santa, router, home } = town(0);
  g.s.earned = 0;
  assert.ok(g.remove(santa));
  assert.ok(g.remove(router));
  assert.equal(g.s.links.length, 0);
  assert.equal(g.s.points, 0);
  assert.equal(g.price("santa") + g.price("router"), 0);
  assert.ok(reload(g));
  const next = g.add("router", 610, 520),
    server = g.add("santa", 300, 260, "game");
  assert.ok(next && server);
  assert.ok(g.changeJob(server, "toy"));
  assert.equal(g.price("santa"), COST.santa);
  assert.ok(g.linkPrice(server, next) >= 0);
  g.s.points = 10;
  assert.ok(g.wire(home, next) && g.wire(server, next));
  tick(g, 12);
  assert.ok(g.s.delivered > 3);
});

test("a firewall dropped on a line is built into that line", () => {
  const { g, santa, router, home } = town();
  g.discover("firewall");
  const line = g.neighbors(santa)[0];
  assert.ok(g.upgrade(line));
  const total = balance(g),
    points = g.s.points;
  // The middle of the longest straight part.
  const path = g.path(line);
  const [p, q] = path
    .slice(1)
    .map((v, i) => [path[i], v])
    .sort((v, w) => dist(...w) - dist(...v))[0];
  const at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  assert.ok(dist(at, santa) > 80 && dist(at, router) > 80);
  assert.equal(g.spliceTarget("router", at), null);
  assert.equal(g.spliceTarget("firewall", { x: at.x, y: at.y + 200 }), null);
  assert.equal(g.spliceTarget("firewall", { x: at.x, y: at.y + 6 }), line);
  const wall = g.splice("firewall", line, at.x, at.y);
  assert.ok(wall);
  assert.equal(points - g.s.points, COST.firewall + COST.link);
  assert.equal(balance(g), total, "both halves are ordinary, refundable lines");
  assert.deepEqual(g.neighbors(wall).map((e) => e.level), [1, 1]);
  assert.deepEqual(g.stops(home, g.route(home).route), [home, router, wall, santa]);
  assert.ok(reload(g));
  tick(g, 12);
  assert.ok(g.s.delivered > 3 && !g.s.lost);
  g.s.points = 0;
  assert.equal(g.splice("firewall", g.neighbors(home)[0], 700, 390), null);
});

test("wiring that is refused says why and costs nothing", () => {
  const { g, santa, home, router } = town(4);
  const second = g.add("home", 860, 620, "toy", true);
  const before = JSON.stringify(g.s);
  assert.equal(g.wire(second, router), null);
  assert.match(g.wireError(second, router), /ポイント/);
  assert.match(g.wireError(second, santa), /ルーターが必要/);
  assert.match(g.wireError(second, home), /家どうし/);
  assert.equal(JSON.stringify(g.s), before);
});

test("a part put on top of another takes its place, its lines and their upgrades", () => {
  const { g, santa, router, home } = town();
  const other = g.add("home", 745, 590, "toy", true);
  assert.ok(g.wire(other, router));
  g.discover("build");
  g.discover("switch");
  assert.ok(g.upgrade(g.neighbors(home)[0]));
  tick(g, 1);
  const before = g.s.links.map((e) => [e.id, e.level]),
    wealth = balance(g);
  assert.equal(g.coverTarget({ x: router.x + 20, y: router.y - 20 }), router);
  assert.equal(g.coverTarget({ x: router.x + 60, y: router.y }), null);
  const plan = g.coverPlan(router, "switch");
  assert.deepEqual([plan.error, plan.keep.length, plan.cut.length], ["", 3, 0]);
  const next = g.cover(router, "switch");
  assert.deepEqual([next.kind, next.x, next.y], ["switch", router.x, router.y]);
  assert.ok(!g.nodes.has(router.id));
  assert.deepEqual(g.s.links.map((e) => [e.id, e.level]), before);
  assert.equal(balance(g), wealth, "the old part is refunded, the new one is paid for");
  assert.ok(reload(g));
  const back = g.cover(next, "router");
  assert.ok(back && g.route(home) && g.route(other));
  tick(g, 12);
  assert.ok(g.s.delivered > 3 && g.route(home).dst === santa.id);
});

test("covering cuts exactly the lines the new part cannot take", () => {
  const { g, santa, router, home } = town();
  const other = g.add("home", 745, 590, "toy", true);
  assert.ok(g.wire(other, router));
  g.discover("firewall");
  const { keep, cut, error } = g.coverPlan(router, "firewall");
  assert.equal(error, "");
  assert.equal(keep.length, 2, "a firewall has two ports");
  assert.ok(keep.includes(g.neighbors(santa)[0]), "the way to Santa stays first");
  assert.equal(cut.length, 1);
  const wall = g.cover(router, "firewall");
  assert.equal(g.neighbors(wall).length, 2);
  assert.equal(g.s.links.length, 2);
  assert.ok(reload(g));
  // Nothing covers a house, or a part with its own kind, or a stranger.
  for (const [n, kind, job] of [
    [home, "switch"],
    [wall, "firewall"],
    [santa, "santa", "toy"],
    [{ ...wall }, "router"],
  ]) {
    const state = JSON.stringify(g.s);
    assert.equal(g.cover(n, kind, job ?? null), null);
    assert.equal(JSON.stringify(g.s), state);
  }
  const swapped = g.cover(santa, "santa", "game");
  assert.equal(swapped.job, "game");
  assert.equal(g.neighbors(swapped).length, 1);
});

test("a part being moved can also be put on top of another", () => {
  const { g, router, home } = town();
  g.discover("switch");
  const sw = g.add("switch", 640, 200),
    extra = g.add("home", 860, 200, "toy", true);
  assert.ok(sw && g.wire(extra, sw));
  const own = g.neighbors(sw)[0].id;
  const plan = g.coverPlan(router, "switch", null, sw);
  assert.deepEqual([plan.error, plan.price <= 0], ["", true]);
  assert.equal(g.cover(router, "switch", null, sw), sw);
  assert.deepEqual([sw.x, sw.y], [router.x, router.y]);
  assert.ok(g.neighbors(sw).some((e) => e.id === own) && g.neighbors(sw).length === 3);
  assert.ok(g.neighbors(home).length === 1);
  assert.ok(reload(g));
});

test("a part can be covered wherever it was allowed to stand, except for a Santa beside a router", () => {
  const { g, router } = town();
  g.discover("switch");
  const beside = g.add("santa", router.x, router.y + 112, "game");
  assert.ok(beside && g.wire(beside, router));
  assert.notEqual(g.placeError("switch", router.x, router.y, router), "", "a new switch would need more room");
  assert.equal(g.coverPlan(router, "switch").error, "");
  assert.ok(g.cover(router, "switch") && reload(g));
  const far = night(fresh(true));
  far.start();
  const base = far.add("router", 300, 620),
    part = far.add("switch", 405, 620);
  assert.ok(base && part);
  assert.notEqual(far.coverPlan(part, "santa", "toy").error, "");
  assert.equal(far.coverPlan(part, "firewall").error, "");
});
