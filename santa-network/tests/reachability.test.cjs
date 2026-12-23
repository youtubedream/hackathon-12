"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../world.js");
const E = require("../earth.js");

// Geometry only. The paid, timed campaign lives in voyage.test.cjs.
// Seed 325 folds settlements into neighbouring towns. Seed 928 has
// a landing on a narrow spit with a bay between its port and its PoP.
const seeds = process.env.SANTA_SWEEP === "1"
  ? Array.from({ length: 1000 }, (_, i) => i + 1)
  : [325, 928];

for (const seed of seeds) {
  test("#68 all towns have round trips before and after a reload, seed " + seed, () => {
    const net = W.create(seed, { total: 10, linked: 10, money: 0, isp: true });
    net.free = true;
    net.neighbours(0, 10, 10, { direct: 10, via: 0, credit: 0 });
    const first = net.goal();
    assert.ok(net.advance(first.way, first.town.id), "first connection, seed " + seed);
    for (let i = 0; i < 4 * net.towns.length && net.goal(); i++) {
      const { way, town } = net.goal();
      if (way.next && net.advance(way, town.id, true)) continue;
      // Skip construction time only. Do not grant any station, inland
      // connection, subscriber port, contract or advertisement here.
      for (const line of net.s.lines) {
        if (line.kind !== "sea" || line.phase === "up") continue;
        line.phase = "up";
        line.laid = line.km;
        line.seen = true;
        for (const ship of net.s.ships) if (ship.job?.line === line.id) ship.job = null;
        net.touch();
      }
      for (let j = 0; j < 4; j++) net.tick();
    }
    for (const t of Object.keys(net.s.pops)) net.fillPop(Number(t));
    for (let i = 0; i < 40; i++) net.tick();
    const coverage = net.coverage();
    assert.equal(coverage.on, E.HOUSEHOLDS, "households, seed " + seed);
    assert.equal(coverage.open, net.towns.length, "towns, seed " + seed);
    assert.ok(coverage.full, "round trips, seed " + seed);
    const restored = W.restore(JSON.stringify(net.s));
    assert.ok(restored, "save, seed " + seed);
    assert.deepEqual(restored.coverage(), coverage, "reload, seed " + seed);
  });
}
