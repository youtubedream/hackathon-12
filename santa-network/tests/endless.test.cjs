"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Network = require("../engine.js");
const Land = require("../land.js");
const { night, expand } = require("./autoplay.cjs");
const { fresh, restore, DT, PACE } = Network;

const run = (g, seconds) => {
  for (let i = 0; i < seconds / DT; i++) g.tick();
};
const settle = (g, count) => {
  while (g.homes().length < count) assert.ok(g.spawn(), "there is always room for house " + (g.homes().length + 1));
};
// Plays with one step every so many seconds and counts the houses.
function play(every, seconds, seed = 7) {
  const g = fresh(false, seed);
  g.wire(g.homes()[0], g.s.nodes[1]);
  for (let second = 0; second < seconds; second++) {
    if (second % every === 0) expand(g);
    run(g, 1);
    g.s.events.length = 0;
  }
  return g;
}
// A sandbox with one well equipped site, to try a rule on its own.
function wired(count) {
  const g = fresh(true);
  g.start();
  settle(g, count);
  g.route = () => ({ route: [], dst: 0 });
  g.revision++;
  return g;
}

test("there is no last house: towns keep opening, and each house stands on dry land", () => {
  const g = fresh(true, 7);
  settle(g, 320);
  assert.ok(g.s.regions >= 38, g.s.regions + " towns");
  for (const h of g.homes()) {
    const area = g.areas()[h.region];
    assert.ok(Math.abs(h.x - area.x) < Network.AREA_W / 2 && Math.abs(h.y - area.y) < Network.AREA_H / 2, "it stands in its own town");
    assert.ok(!g.country.wet(h, 20), "a house in the water");
    for (const hill of g.land(h.region).hills) assert.ok(Land.rise(hill, h) < 60, "a house on a mountain");
  }
  const living = g.areas().map((a) => g.homes().filter((h) => h.region === a.index).length);
  assert.ok(Math.max(...living) <= 8, "a town never gets crowded");
  const back = restore(JSON.parse(JSON.stringify(g.s)));
  assert.ok(back, "a wide country can be saved");
  assert.deepEqual([back.homes().length, back.s.regions], [320, g.s.regions]);
  assert.ok(back.spawn(), "and it goes on after that");
});
test("the first three towns are as small as before, later ones fill up as the country grows", () => {
  const g = fresh(true);
  const at = [];
  for (let n = 2; n <= 60; n++) {
    settle(g, n);
    at[n] = g.s.regions;
  }
  assert.deepEqual([at[4], at[5], at[8], at[9], at[12], at[13]], [1, 2, 2, 3, 3, 4]);
  assert.ok(at[60] < 12, "more houses go into old towns too: " + at[60]);
});
test("in the sandbox every twelve presents bring the next family after house twelve", () => {
  const g = wired(PACE);
  assert.deepEqual([g.growth().total, g.growth().remaining], [PACE, PACE]);
  for (const n of [13, 25, 60]) {
    settle(g, n);
    assert.equal(g.growth().total, PACE, "the price of a house does not rise");
    g.s.delivered += PACE - 1;
    assert.equal(g.growth().remaining, 1);
    g.s.delivered++;
    assert.equal(g.growth().remaining, 0);
  }
});
test("the more presents a second, the faster the houses come", () => {
  const counts = [12, 5, 2].map((every) => play(every, 600).homes().length);
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2], counts.join(" < "));
  assert.ok(counts[2] > 2 * PACE, counts.join());
});
test("one new house at a time: the next waits for a line, not for a clock", () => {
  const g = wired(14);
  const lonely = g.homes().at(-1);
  g.route = (h) => (h === lonely ? null : { route: [], dst: 0 });
  g.revision++;
  g.s.delivered += PACE;
  assert.equal(g.growth().remaining, 0);
  assert.equal(g.unsettled(), lonely);
  assert.equal(g.held(), "line");
  g.route = () => ({ route: [], dst: 0 });
  g.revision++;
  assert.equal(g.unsettled(), null);
  assert.equal(g.held(), "");
});
test("a jam holds the next house back, and its place can be shown", () => {
  const g = wired(14);
  assert.equal(g.held(), "");
  const hub = g.s.nodes.find((n) => n.kind === "router"),
    order = { home: g.homes()[0].id, sent: true, age: 30, phase: "queued", at: hub.id, route: [], step: 0 };
  g.s.orders.push(order);
  assert.equal(g.held(), "late");
  assert.equal(g.bottleneck(), hub);
  order.age = 5;
  assert.equal(g.held(), "", "it goes on by itself when the jam is gone");
});
test("nobody moves in while the player looks after the world", () => {
  const g = play(3, 330);
  assert.ok(g.homes().length >= PACE);
  g.away = true;
  const before = g.homes().length;
  g.s.delivered += 200;
  run(g, 30);
  assert.equal(g.homes().length, before);
  g.away = false;
  for (let i = 0; i < 60 && g.homes().length === before; i++) {
    expand(g);
    run(g, 1);
  }
  assert.ok(g.homes().length > before);
});
test("a new family far from any line costs no reputation while it waits", () => {
  const g = night(play(3, 330));
  Object.assign(g.s, { cleared: null, attack: null, announced: false, nextAttack: Infinity });
  while (g.homes().every((h) => g.parent(h))) assert.ok(g.spawn());
  const lonely = g.homes().find((h) => !g.parent(h));
  g.s.nextHome = Infinity;
  run(g, 45);
  const order = g.s.orders.find((o) => o.home === lonely.id);
  assert.ok(order && order.age <= 11, "the letter waits patiently: " + order?.age);
});
test("a very wide country is still quick to work out", () => {
  const g = play(1, 420, 42);
  settle(g, 300);
  const t = process.cpuUsage();
  run(g, 10);
  const { user, system } = process.cpuUsage(t);
  assert.ok((user + system) / 1000 < 1500, Math.round((user + system) / 1000) + " ms for ten seconds of 300 houses");
});
