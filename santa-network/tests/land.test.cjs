"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Network = require("../engine.js");
const Land = require("../land.js");
const { expand } = require("./autoplay.cjs");
const { fresh, restore, region, dist } = Network;

const STARTERS = [[400, 315], [600, 427], [800, 350]].map(([x, y]) => ({ x, y }));
const copy = (g) => JSON.parse(JSON.stringify(g.s));

test("one number gives one country, and the next number another", () => {
  const shape = (seed) => {
    const { rivers, lakes } = fresh(false, seed).country;
    return JSON.stringify([rivers, lakes]);
  };
  const first = shape(12);
  for (let i = 100; i < 160; i++) shape(i); // out of the memory of the last few
  assert.equal(shape(12), first);
  assert.equal(new Set(Array.from({ length: 40 }, (_, i) => shape(i + 1))).size, 40);
});
test("every world has a river through the first town, streams, and dry feet for the first three", () => {
  const headings = new Set();
  for (let seed = 1; seed <= 999; seed += 7) {
    const g = fresh(false, seed),
      { rivers, wet } = g.country;
    assert.ok(g.land(0).rivers.some((r) => r.width > 30), "a river in the first town of " + seed);
    assert.ok(rivers.length >= 3, "streams join it");
    assert.ok(STARTERS.every((p) => !wet(p, 48)), "nobody stands near the water of " + seed);
    const [a, b] = [rivers[0].path[0], rivers[0].path.at(-1)];
    headings.add(Math.round((Math.atan2(b.y - a.y, b.x - a.x) / Math.PI) * 4));
  }
  assert.ok(headings.size > 5, "it comes from every side");
});
test("water goes round the mountains, and a lake is in one town or in none", () => {
  for (let seed = 3; seed < 999; seed += 13) {
    const { rivers, lakes, ridges, towns } = fresh(false, seed).country;
    for (const h of ridges) {
      assert.ok(rivers.every((r) => r.path.every((p) => Land.rise(h, p) < 12)), "a river over a ridge in " + seed);
      assert.ok(lakes.every((l) => l.outline.every((p) => Land.rise(h, p) < 12)));
    }
    for (const l of lakes)
      for (const t of towns) {
        const inside = l.outline.filter((p) => Math.abs(p.x - t.x) < t.w / 2 && Math.abs(p.y - t.y) < t.h / 2).length;
        assert.ok(!inside || inside === l.outline.length, "a lake across the border in " + seed);
      }
  }
});
test("houses and equipment stay out of the water, whatever the world", () => {
  for (const seed of [2, 7, 19, 88, 250, 404, 613, 777, 901]) {
    const g = fresh(false, seed);
    g.connect(g.homes()[0], g.s.nodes[1]);
    for (let i = 0; i < 4200 && !g.s.ended; i++) {
      if (i % 60 === 0) expand(g);
      g.tick();
      g.s.events.length = 0;
    }
    assert.ok(g.homes().length >= 8, "the towns grow in " + seed + ": " + g.homes().length);
    assert.ok(g.s.nodes.every((n) => !g.country.wet(n)), "somebody is in the water of " + seed);
    const river = g.land(0).rivers.find((r) => r.width > 30),
      middle = river.path.find((p) => Math.abs(p.x - 600) < 480 && Math.abs(p.y - 400) < 330 && g.s.nodes.every((n) => dist(n, p) > 130));
    if (middle) {
      g.s.points = 900;
      assert.equal(g.placeError("router", middle.x, middle.y), "水の上には置けません");
    }
    assert.deepEqual(restore(copy(g)).land(0), g.land(0), "the same ground after loading");
  }
});
test("a cable pays for the river once and for a lake once", () => {
  let lakes = 0;
  for (let seed = 1; seed < 400 && lakes < 5; seed++) {
    const g = fresh(true, seed);
    g.start();
    g.openRegion();
    g.openRegion();
    const lake = g.country.lakes.find((l) => g.regionAt(l));
    if (!lake) continue;
    const r = lake.r * 2.4,
      over = g.groundwork([{ x: lake.x - r, y: lake.y + 1 }, { x: lake.x + r, y: lake.y + 1 }]);
    if (over.bridges !== 1) continue; // a stream runs into this one
    lakes++;
    assert.equal(over.price - Math.ceil(over.steep / 30), 4);
  }
  assert.equal(lakes, 5);
});
test("a town from before the river moved keeps dry houses and its prices", () => {
  const g = fresh(false, 7);
  g.connect(g.homes()[0], g.s.nodes[1]);
  for (let i = 0; i < 2400; i++) {
    if (i % 60 === 0) expand(g);
    g.tick();
    g.s.events.length = 0;
  }
  for (const seed of [5, 60, 333, 808]) {
    const old = copy(g);
    old.seed = seed;
    delete old.ground;
    const spent = old.links.map((e) => e.spent);
    const back = restore(old);
    assert.ok(back, "it can be opened");
    assert.ok(back.s.nodes.every((n) => !back.country.wet(n)), "world " + seed);
    assert.deepEqual(back.s.links.map((e) => e.spent), spent);
    const again = restore(copy(back));
    assert.equal(again.s.ground, back.s.ground, "and stays as it is from then on");
  }
  // Without a number there are no prices for the ground, only a picture.
  const plain = copy(fresh());
  assert.deepEqual(restore(plain).land(0), { hills: [], rivers: [] });
  const bad = copy(g);
  bad.ground = -1;
  assert.equal(restore(bad), null);
  assert.deepEqual(region(0), { index: 0, x: 600, y: 400 });
});
