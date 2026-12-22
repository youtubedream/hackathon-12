"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, hw, COST, DT, bandwidth, radioRate } = require("../engine.js");
const { inspect } = require("../diagnostics.js");
const { create } = require("../practice.js");

const snapshot = (g) => JSON.parse(JSON.stringify(g.s));
function tickUntil(g, check, seconds = 40) {
  for (let i = 0; i < seconds / DT && !check(); i++) g.tick();
  assert.ok(check(), "condition not met by " + g.s.time);
}
function setup() {
  const g = fresh(true);
  const [santa, router, start] = g.s.nodes;
  assert.ok(g.wire(start, router));
  const site = g.add("radio", 600, 260, null, true);
  return { g, site, santa, router, start };
}
test("the sixth home unlocks fixed wireless, including on existing saves", () => {
  const g = fresh();
  assert.ok(g.wire(g.homes()[0], g.s.nodes[1]));
  for (let i = 1; i < 5; i++) g.spawn();
  assert.ok(!hw.allowed(g.s, "radio"));
  g.spawn();
  assert.ok(hw.allowed(g.s, "radio"));
  const old = snapshot(g);
  delete old.discovered.radio;
  const restored = restore(old);
  assert.ok(restored && hw.allowed(restored.s, "radio"));
});
test("one backhaul fills nearby slots, future subscribers join and the first cable stays intact", () => {
  const { g, site, router, start, santa } = setup();
  const old = g.neighbors(start)[0];
  const add = (x, y) => g.add("home", x, y, "toy", true);
  const included = add(990, 260),
    far = add(991, 260);
  assert.equal(inspect(g, included).problem.code, "backhaul");
  assert.equal(g.wire(included, site), null);
  assert.equal(g.wire(site, santa), null);
  assert.ok(g.wire(router, site));
  assert.equal(g.parent(included), site);
  assert.equal(g.parent(far), undefined);
  assert.equal(inspect(g, far).problem.code, "range");
  assert.match(g.wireError(far, site), /圏外/);
  assert.equal(g.neighbors(start)[0], old);
  assert.equal(g.parent(start), router);
  assert.equal(g.wire(site, g.add("router", 850, 640, null, true)), null);
  assert.ok(g.spawn());
  const h = g.homes().at(-1);
  assert.equal(g.parent(h), site);
  assert.deepEqual(g.stops(included, g.route(included).route), [included, site, router, santa]);
  assert.equal(bandwidth(g.neighbors(included)[0]), radioRate(site) / 2);
  const e = g.neighbors(included)[0];
  assert.equal(g.upgrade(e), false);
  assert.equal(g.canRemove(e), false);
  assert.ok(g.upgrade(site));
  assert.equal(e.level, 1);
  assert.equal(g.parent(far), site);
  assert.equal(g.linkPrice(far, site), 0);
  assert.ok(restore(snapshot(g)));
});
test("radio is a shared half-duplex channel, with one delivery journal and restorable airtime", () => {
  const { game: g, target, home } = create("radio");
  assert.ok(
    g.wire(
      target,
      g.s.nodes.find((n) => n.kind === "router"),
    ),
  );
  tickUntil(g, () => target.airUntil > g.s.time);
  const s = snapshot(g);
  const reload = restore(s);
  assert.ok(reload);
  assert.equal(reload.nodes.get(target.id).airUntil, target.airUntil);
  let until = 0,
    seen = 0;
  for (let i = 0; i < 500; i++) {
    g.tick();
    reload.tick();
    for (const o of g.s.orders) {
      if (!o.flight?.radio || o.progress !== 0) continue;
      assert.ok(g.s.time >= until - 1e-8, "radio bursts may not overlap");
      until = target.airUntil;
      seen++;
    }
  }
  assert.ok(seen >= 6);
  assert.deepEqual(snapshot(g).traffic, snapshot(reload).traffic);
  const entries = g.s.traffic.filter((e) => e.type === "delivered");
  const first = entries.find((e) => e.home === home.id);
  assert.deepEqual(
    first.hops.filter((h) => h.radio).map((h) => h.dest),
    ["radio", "home"],
  );
  assert.ok(entries.some((e) => e.hops.some((h) => h.radio && h.wait > 0)));
  assert.ok(restore(snapshot(g)));
});
test("at capacity, a wired upgrade charges once and frees a seat. Removing the uplink releases all links", () => {
  const { g, site, router } = setup();
  g.s.sandbox = false;
  g.s.points = 500;
  const hs = Array.from({ length: 7 }, (_, i) => g.add("home", 680 + i * 23, 280, "toy", true));
  assert.ok(g.wire(site, router));
  assert.equal(g.radioLoad(site), 6);
  assert.equal(inspect(g, hs[6]).problem.code, "radioFull");
  assert.equal(g.parent(hs[6]), undefined);
  const balance = g.s.points;
  const line = g.wire(hs[0], router);
  assert.equal(g.s.points, balance - COST.link);
  assert.equal(line.spent, COST.link);
  assert.equal(line.medium, undefined);
  assert.equal(g.parent(hs[6]), site);
  const uplink = g.neighbors(site).find((e) => e.medium !== "radio");
  g.tick();
  const preview = g.removalPreview(uplink);
  assert.equal(preview.lines.length, 7);
  const before = g.s.lost;
  assert.ok(g.remove(uplink));
  assert.equal(g.s.lost - before, preview.lost);
  assert.equal(g.s.points, balance);
  assert.ok(hs.slice(1).every((h) => !g.parent(h)));
  assert.equal(g.radioLoad(site), 0);
  assert.equal(g.parent(hs[0]), router);
  assert.ok(restore(snapshot(g)));
  assert.ok(g.wire(router, site));
  assert.equal(g.radioLoad(site), 6);
  assert.ok(g.remove(site));
  assert.ok(!g.s.links.some((e) => e.medium === "radio"));
});
test("a second base station can cover a failed site without replacing working or paid access", () => {
  const { g, site, router } = setup();
  const h = g.add("home", 690, 160, "toy", true);
  const second = g.add("radio", 865, 160, null, true);
  g.wire(site, router);
  g.wire(second, router);
  assert.equal(g.parent(h), site);
  g.remove(site);
  assert.equal(g.parent(h), second);
  assert.ok(g.route(h));
  assert.ok(restore(snapshot(g)));
});
test("wireless cannot bridge districts or bypass ISP and optical access", () => {
  const { g, router } = setup();
  const core = g.add("isp", 960, 484, null, true);
  assert.ok(g.connect(core, router));
  g.openRegion();
  const first = g.add("isp", 1580, 480, null, true);
  const t = g.add("radio", 1800, 280, null, true);
  const h = g.add("home", 1750, 420, "toy", true);
  assert.ok(g.connect(t, first));
  assert.equal(g.route(h), null);
  assert.ok(g.connect(first, core));
  assert.deepEqual(g.asPath(h, g.route(h).route), [1, 0]);
  const a = g.openRegion();
  const add = (k, x, y) => g.add(k, a.x + x, a.y + y, k === "home" ? "toy" : null, true);
  const tower = add("radio", 0, -350),
    client = add("home", 180, -290);
  assert.ok(hw.pairError(t, client));
  const local = add("isp", -300, 180);
  assert.ok(g.connect(local, first));
  assert.equal(g.connect(tower, local), null);
  const onu = add("onu", -200, -190),
    olt = add("olt", -260, 0);
  assert.ok(g.connect(tower, onu));
  assert.equal(g.route(client), null);
  assert.ok(g.connect(onu, olt) && g.connect(olt, local));
  assert.equal(g.route(client), null, "three ASes still need BGP");
  g.buyRouting();
  g.buyRouting();
  assert.deepEqual(g.stops(client, g.route(client).route).slice(0, 5), [client, tower, onu, olt, local]);
  assert.ok(restore(snapshot(g)));
});
test("save validation rejects invented radio range, level, credit and missing backhaul", () => {
  const { game: g, target } = create("radio");
  g.wire(
    target,
    g.s.nodes.find((n) => n.kind === "router"),
  );
  for (const key of ["spent", "level", "medium", "missing", "range", "time"]) {
    const state = snapshot(g);
    const site = state.nodes.find((n) => n.id === target.id);
    const e = state.links.find((e) => e.medium === "radio");
    if (key === "missing")
      state.links = state.links.filter((l) => l.medium === "radio" || ![l.a, l.b].includes(site.id));
    else if (key === "range") {
      const h = state.nodes.find((n) => n.id === e.a);
      h.x = 150;
      e.path[0].x = h.x;
      e.len = Math.hypot(h.x - site.x, h.y - site.y);
    } else if (key === "time") site.airUntil = state.time + 20;
    else e[key] = key === "medium" ? "fiber" : 1;
    assert.equal(restore(state), null, key);
  }
});
