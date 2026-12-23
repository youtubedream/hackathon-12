"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, DT, LATE, TIMEOUT } = require("../engine.js");
const { night } = require("./autoplay.cjs");

function until(g, done, limit = 15) {
  for (let i = 0; i < limit / DT && !done(); i++) g.tick();
  assert.ok(done(), "timed out at " + g.s.time);
}

test("one letter and its reply share an ID, independent of frames and animation events", () => {
  const g = night(fresh());
  g.s.nextHome = 1e6;
  const [santa, router, home] = g.s.nodes;
  assert.deepEqual(g.s.traffic, []);
  g.wire(home, router);
  until(g, () => g.s.delivered === 2);
  assert.deepEqual(
    g.s.traffic.map((e) => [e.no, e.type, e.requestId, e.home, e.dst, e.gift]),
    [
      [1, "sent", 1, home.id, santa.id, false],
      [2, "delivered", 1, home.id, santa.id, true],
      [3, "sent", 2, home.id, santa.id, false],
      [4, "delivered", 2, home.id, santa.id, true],
    ],
  );
  assert.equal(g.s.traffic[0].time, DT);
  assert.equal(g.s.traffic.at(-1).time, g.s.time);
  assert.deepEqual(
    g.s.events.map((e) => e.no),
    [1, 2, 3, 4],
  );
  g.s.events.length = 0;
  assert.equal(g.s.traffic.length, 4);
  assert.equal(g.s.log.length, 2);
});

test("a lost gift keeps the original server and a retry can reach another one", () => {
  const g = fresh(true);
  const [santa, router, home] = g.s.nodes;
  const wire = g.wire(home, router);
  until(g, () => g.pending(home)?.gift);
  const order = g.pending(home);
  order.age = LATE;
  g.tick();
  g.tick();
  const time = g.s.time;
  g.remove(wire);
  assert.equal(order.dst, null);
  const other = g.add("santa", 900, 600, "toy");
  assert.ok(g.wire(other, router));
  home.policy.toy = other.id;
  assert.ok(g.wire(home, router));
  until(g, () => g.s.delivered);
  const entries = g.s.traffic;
  assert.deepEqual(
    entries.map((e) => e.type),
    ["sent", "late", "loss", "resent", "delivered"],
  );
  assert.deepEqual(
    entries.map((e) => e.dst),
    [santa.id, santa.id, santa.id, other.id, other.id],
  );
  assert.deepEqual(
    entries.map((e) => e.gift),
    [false, true, true, false, true],
  );
  assert.ok(entries.every((e) => e.requestId === order.requestId && !e.status));
  assert.equal(entries[2].reason, "removed");
  assert.equal(entries[2].time, time);
  assert.equal(g.s.requests, 1);
});

test("a home without a route gets a late and timeout event but no invented send or server", () => {
  const g = fresh(true);
  g.start();
  until(g, () => g.s.lost, TIMEOUT + 1);
  assert.deepEqual(
    g.s.traffic.map((e) => e.type),
    ["late", "loss"],
  );
  assert.ok(g.s.traffic.every((e) => e.dst === null && e.requestId === 1));
  assert.equal(g.s.traffic[1].reason, "timeout");
});

test("the last 500 events survive save/restore in order and a fresh game starts empty", () => {
  const g = fresh(true);
  g.wire(g.homes()[0], g.s.nodes[1]);
  g.s.nextHome = 1e6;
  until(g, () => g.s.delivered === 251, 2400);
  const saved = JSON.parse(JSON.stringify(g.s));
  const restored = restore(saved);
  assert.ok(restored);
  assert.equal(restored.s.traffic.length, 500);
  assert.equal(restored.s.traffic[0].no, 3);
  assert.equal(restored.s.traffic.at(-1).no, 502);
  until(restored, () => restored.s.requests === 252);
  assert.equal(restored.s.traffic.at(-1).no, 503);
  assert.equal(restored.s.traffic.at(-1).requestId, 252);
  assert.deepEqual(fresh(true).s.traffic, []);
  saved.traffic[0].type = "unknown";
  assert.equal(restore(saved), null);
});

test("old saves resume an in-flight letter without fabricating past sends", () => {
  const g = fresh();
  g.wire(g.homes()[0], g.s.nodes[1]);
  g.tick();
  const old = structuredClone(g.s);
  delete old.traffic;
  delete old.nextRequestId;
  delete old.orders[0].requestId;
  const loaded = restore(old);
  assert.ok(loaded);
  const id = loaded.s.orders[0].requestId;
  until(loaded, () => loaded.s.requests === 2);
  assert.deepEqual(
    loaded.s.traffic.map((e) => e.type),
    ["delivered", "sent"],
  );
  assert.equal(loaded.s.traffic[0].requestId, id);
  assert.notEqual(loaded.s.traffic[1].requestId, id);
});
