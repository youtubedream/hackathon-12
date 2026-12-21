"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, DT } = require("../engine.js");

test("delivery history counts a retried letter once, and only credits a round trip", () => {
  const g = fresh(),
    h = g.homes()[0],
    r = g.nodes.get(2);
  const first = g.connect(h, r);
  g.tick();
  assert.equal(g.activity().sent, 1);
  assert.equal(g.activity().delivered, 0);
  assert.ok(g.remove(first));
  assert.ok(g.connect(h, r));
  for (let i = 0; i < 10 / DT && !g.s.delivered; i++) g.tick();
  const totals = g.activity(60);
  assert.equal(totals.sent, 1);
  assert.equal(totals.delivered, 1);
  assert.deepEqual(g.activity(60, "toy"), totals);
  assert.equal(g.activity(60, "game").sent, 0);
  assert.equal(g.s.lost, 1);
  const back = restore(structuredClone(g.s));
  assert.deepEqual(back.activity(), totals);
});

test("each specialty, time window and partially filled bucket adds up to the original events", () => {
  const g = fresh();
  const toy = g.homes()[0],
    consoleHome = g.add("home", 130, 140, "game");
  for (let sec = 0; sec <= 3724; sec++) {
    g.s.time = sec + 0.5;
    if (sec % 3 === 0) g.record(toy.id, false);
    if (sec % 4 === 0) g.record(consoleHome.id, false);
    if (sec % 5 === 0) g.record(toy.id, true);
    if (sec % 9 === 0) g.record(consoleHome.id, true);
    for (const period of [60, 600, 3600]) {
      if (sec % 37 && sec !== 3724) continue;
      const start = Math.max(0, sec - period + 1);
      const multiples = (n) => Math.floor(sec / n) - Math.floor((start - 1) / n);
      const mixed = g.activity(period);
      assert.equal(mixed.sent, multiples(3) + multiples(4));
      assert.equal(mixed.delivered, multiples(5) + multiples(9));
      assert.equal(g.activity(period, "toy").delivered, multiples(5));
      assert.equal(g.activity(period, "game").sent, multiples(4));
      assert.ok(mixed.bins.length <= 60);
      assert.equal(
        mixed.bins.reduce((n, b) => n + b.seconds, 0),
        Math.min(sec + 1, period),
      );
      for (const bin of mixed.bins) {
        const count = (n) => Math.floor((bin.from + bin.seconds - 1) / n) - Math.floor((bin.from - 1) / n);
        assert.equal(bin.sent, count(3) + count(4));
        assert.equal(bin.delivered, count(5) + count(9));
      }
    }
  }
});

test("a running clock drops old traffic history and restores v3 saves with no samples", () => {
  const g = fresh();
  g.connect(g.homes()[0], g.nodes.get(2));
  g.s.time = 3620;
  g.s.history = [
    [1, 1, 0, 0, 0],
    [20, 0, 1, 0, 0],
    [21, 1, 0, 0, 0],
  ];
  g.tick();
  assert.equal(g.s.history[0][0], 21);
  assert.ok(restore(structuredClone(g.s)));
  const previous = structuredClone(g.s);
  delete previous.history;
  delete previous.historyFrom;
  const loaded = restore(previous);
  assert.equal(loaded.activity(3600).seconds, 1);
  assert.equal(loaded.activity().sent, 0);
  for (const history of [
    ["oops"],
    [[21, 1, -1, 0, 0]],
    [[4000, 1, 2, 3, 0]],
    [
      [22, 1, 0, 0, 0],
      [21, 0, 0, 1, 0],
    ],
  ]) {
    assert.equal(restore({ ...g.s, history }), null);
  }
});

test("waiting list puts unserved families before healthy traffic and filters by specialty", () => {
  const g = fresh(true),
    r = g.nodes.get(2),
    h = g.homes()[0];
  const missing = g.add("home", 125, 140, "game");
  const unplugged = g.add("home", 134, 501, "toy");
  g.connect(h, r);
  g.connect(missing, r);
  g.tick();
  g.pending(h).age = 14;
  g.pending(missing).age = 2;
  g.pending(unplugged).age = 8;
  assert.deepEqual(
    g.waitingHomes().map((n) => n.state),
    ["unwired", "unreachable", "request"],
  );
  assert.deepEqual(
    g.waitingHomes("game").map((n) => n.home.id),
    [missing.id],
  );
  g.pending(h).late = true;
  assert.equal(g.waitingHomes()[0].state, "late");
});

test("an event at the end of a whole second fills that bucket instead of starting an empty one", () => {
  const g = fresh(),
    h = g.homes()[0];
  g.s.time = 1.25;
  g.record(h.id, false);
  g.s.time = 2;
  g.record(h.id, true);
  assert.deepEqual(g.activity().bins.at(-1), { from: 1, seconds: 1, sent: 1, delivered: 1 });
  g.s.time = 2.05;
  assert.equal(g.activity().bins.at(-1).from, 2);
});
