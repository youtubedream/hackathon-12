"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { inspect } = require("../diagnostics.js");
const { DT, restore } = require("../engine.js");
const { topics, create } = require("../practice.js");

const solve = {
  relay: ({ game, home, target }) => game.wire(home, target),
  capacity: ({ game, target }) => game.upgrade(target),
  dc: ({ game, target }) => game.expandDC(target, "game"),
  isp: ({ game, home, target }) => {
    const router = game.s.nodes.find((n) => n.kind === "router");
    const peer = game.s.nodes.find((n) => n.kind === "isp" && n.region === 0);
    assert.ok(game.wire(home, target));
    return game.wire(peer, router);
  },
  peering: ({ game, target }) =>
    game.wire(
      target,
      game.s.nodes.find((n) => n.kind === "isp" && n.region === 1),
    ),
  firewall: ({ game, target }) => game.setFilter(target, "block"),
  tls: ({ game }) => game.buyTech(),
  radio: ({ game, target }) =>
    game.wire(
      target,
      game.s.nodes.find((n) => n.kind === "router"),
    ),
};

function play(lesson, seconds) {
  const { game, achieved, repeat } = lesson;
  for (let i = 0; i < seconds / DT; i++) {
    game.tick();
    const complete = game.s.events.find(achieved);
    game.s.events.length = 0;
    if (complete) return complete;
    repeat();
  }
}

test("lesson links accept only known topics and never share mutable maps", () => {
  for (const name of ["", "constructor", "__proto__", "toString", "missing", null])
    assert.equal(create(name), null);
  assert.deepEqual(Object.keys(topics), Object.keys(solve));
  const first = create("relay");
  const another = create("relay");
  assert.ok(solve.relay(first));
  assert.equal(another.game.parent(another.home), undefined);
  assert.deepEqual(another.game.s, create("relay").game.s);
});

test("each guided problem is visible through the ordinary delivery test", () => {
  for (const [id, code] of [
    ["relay", "unwired"],
    ["capacity", "link"],
    ["dc", "specialty"],
    ["isp", "unwired"],
    ["firewall", "attack"],
    ["tls", "tls"],
  ]) {
    const { game, home, target } = create(id);
    const { problem } = inspect(game, home);
    assert.equal(problem.code, code, id);
    if (id === "capacity") assert.equal(problem.target, target);
  }
});

test("the DC and FW lessons require the skill in the prompt, even when another strategy works", () => {
  const dc = create("dc");
  dc.game.changeJob(
    dc.game.s.nodes.find((n) => n.kind === "santa"),
    "game",
  );
  assert.equal(play(dc, 15), undefined);
  assert.ok(dc.game.s.delivered > 0);
  const fw = create("firewall");
  fw.game.buyTech();
  assert.equal(play(fw, 15), undefined);
  assert.ok(fw.game.s.delivered > 0);
});

for (const [id, fix] of Object.entries(solve)) {
  test("practice " + id + " requires an intervention and a real return trip", () => {
    const lesson = create(id);
    const { game: g, home, target } = lesson;
    assert.ok(g.s.sandbox && !g.s.opening && g.s.started);
    const original = g.homes().length;
    assert.equal(play(lesson, 31), undefined, "doing nothing must not complete a lesson");
    if (id === "firewall") {
      assert.ok(g.s.incidents >= 3, "the bad kid should return if not blocked");
      assert.ok(g.setFilter(target, "limit"));
      assert.equal(g.s.attack.status, "limited");
      assert.equal(play(lesson, 16), undefined);
    }
    if (id === "peering") assert.equal(g.asPath(home, g.route(home).route).length, 3);
    assert.ok(fix(lesson));
    if (id === "peering") assert.deepEqual(g.asPath(home, g.route(home).route), [0, 1]);
    assert.ok(!lesson.achieved({ type: "home", id: home.id }));
    const delivery = play(lesson, 75);
    assert.ok(delivery, "the demonstrated action must suffice on the live game map");
    assert.equal(delivery.type, "delivered");
    assert.ok(g.s.delivered > 0 && g.s.requests >= g.s.delivered);
    assert.ok(g.s.log.some((entry) => entry.type === "delivered" && entry.home === delivery.id));
    assert.equal(g.homes().length, original);
    assert.equal(g.s.rep, 100);
    assert.ok(restore(structuredClone(g.s)), "the resulting topology must be a valid game state");
  });
}
