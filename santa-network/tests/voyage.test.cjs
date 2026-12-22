"use strict";
// One whole game over the world, from the first town to the morning of the
// 25th, following nothing but the advice the screen gives.
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../world.js");
const { voyage } = require("./worldplay.cjs");

for (const seed of process.env.SANTA_STRESS === "1" ? [1, 7, 9, 13, 42, 300, 555, 777] : [7])
  test("the advice leads through the whole world, seed " + seed, () => {
    const { net, marks } = voyage(seed), e = net.s.event;
    assert.ok(marks.cover && marks.cover < 1200, "every town is reached: " + JSON.stringify(marks));
    assert.ok(e?.done, "the night has come and gone");
    assert.equal(e.total, net.towns.reduce((a, t) => a + t.households, 0) * W.PER_HOME);
    assert.equal(Object.values(e.sent).reduce((a, b) => a + b, 0), e.total, "every letter was written once");
    assert.equal(e.ok + e.missed, e.total, "and every one is accounted for");
    assert.equal(e.clear, true, `on time ${((e.ok / e.total) * 100).toFixed(2)}% ${JSON.stringify(e.why)}`);
    assert.ok(net.s.money >= 0);
    // After the night the world goes on, also from a save.
    const next = W.restore(JSON.stringify(net.s));
    assert.ok(next && next.s.cleared);
    assert.ok(JSON.stringify(net.s).length < 400000, "a grown world still fits a browser's store");
  });
