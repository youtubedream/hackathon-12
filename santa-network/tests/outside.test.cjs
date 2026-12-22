"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { DT, fresh, restore, hw, ISP_FEE, COST, portLimit } = require("../engine.js");
const { expand } = require("./autoplay.cjs");

function until(g, check, seconds = 60) {
  for (let i = 0; i < seconds / DT && !check() && !g.s.ended; i++) g.tick();
  assert.ok(check(), "Timed out at " + g.s.time);
}
function playToBorder() {
  const g = fresh();
  g.wire(g.homes()[0], g.s.nodes[1]);
  for (let i = 0; i < 300 / DT && !g.s.outside; i++) {
    if (i % (3 / DT) === 0) expand(g);
    g.tick();
    g.s.events.length = 0;
  }
  assert.equal(g.homes().length, 5, "the fifth house opens the second town");
  assert.equal(g.s.outside.phase, "offer");
  assert.ok(
    g
      .homes()
      .slice(0, 4)
      .every((h) => h.region === 0 && g.parent(h)),
  );
  return g;
}
const reload = (g) => restore(JSON.parse(JSON.stringify(g.s)));

test("a low balance can recover without adding homes, lateness or attacks", () => {
  const g = playToBorder();
  const s = g.s,
    t = s.outside;
  s.points = 0;
  const before = JSON.stringify(s);
  assert.equal(g.signISP(), false);
  assert.equal(JSON.stringify(s), before);
  const end = s.time + 48;
  const incidents = s.incidents;
  until(g, () => s.time >= end);
  assert.equal(s.incidents, incidents);
  assert.ok(!s.announced && !s.events.some((e) => e.type === "warning"));
  assert.equal(g.homes().length, 5);
  assert.equal(g.pending(g.nodes.get(t.home)).age, 0);
  assert.ok(s.points >= 50 && !s.ended);
  assert.equal(g.spawn(), false);
  assert.ok(reload(g));
  for (const kind of ["isp", "ix", "transit", "border"]) assert.ok(!hw.allowed(s, kind));
});

for (const reverse of [false, true]) {
  test(
    "the first contract and two manual lines cost 50 pt in " + (reverse ? "reverse" : "forward") + " order",
    (ctx) => {
      let g = playToBorder();
      assert.ok(g.s.points >= ISP_FEE + 2 * COST.link);
      const initial = g.s.points;
      assert.ok(g.signISP());
      assert.equal(g.signISP(), false);
      assert.equal(initial - g.s.points, 40);
      assert.equal(g.ispWires().length, 2);
      assert.equal(g.s.nodes.filter((n) => n.kind === "isp").length, 2);
      assert.ok(!g.canRemove(g.links.get(g.s.outside.trunk)));
      assert.ok(!hw.allowed(g.s, "transit") && !hw.allowed(g.s, "ix"));
      let income = 0;
      for (let i = 0; i < 2; i++) {
        g = reload(g);
        assert.ok(g);
        const before = g.s.points;
        const time = g.s.time + 5;
        until(g, () => g.s.time >= time);
        income += g.s.points - before;
        const pairs = g.ispWires();
        assert.equal(pairs.length, 2 - i);
        const [a, b] = reverse ? pairs.at(-1).reverse() : pairs[0];
        assert.ok(g.wire(a, b));
      }
      assert.equal(initial + income - g.s.points, 50);
      const t = g.s.outside;
      const h = g.nodes.get(t.home);
      assert.deepEqual(
        g.stops(h, g.route(h).route).map((n) => n.kind),
        ["home", "isp", "isp", "router", "santa"],
      );
      until(g, () => t.phase === "done");
      ctx.diagnostic("initial delivery after " + t.delivered.toFixed(1) + " seconds");
      assert.equal(g.homes().length, 5);
      assert.ok(!g.s.announced && g.s.nextRisk >= g.s.time + 20);
      assert.ok(!g.s.events.some((e) => e.type === "late" && e.id === h.id));
      const end = g.s.time + 3.8;
      until(g, () => g.s.time >= end);
      assert.equal(g.homes().length, 5);
      until(g, () => !!t.trial);
      const next = g.nodes.get(t.trial.id);
      assert.equal(next.region, h.region);
      assert.deepEqual(g.ispWires(), []);
      assert.equal(g.parent(next), undefined);
      assert.equal(t.trial.hint, undefined);
      g.recordTrial(next, null, "released");
      const paid = g.s.points;
      assert.ok(g.wire(g.nodes.get(t.local), next));
      assert.equal(paid - g.s.points, 5);
      assert.equal(t.trial.attempts[1].dest, t.local);
      until(g, () => t.trial.delivered !== undefined);
      assert.ok(g.unlocked("research") && !t.trial.hint);
      assert.deepEqual(reload(g).s.outside, t);
      const invalid = structuredClone(g.s);
      invalid.outside.trial.attempts[0].dest = "bad";
      assert.equal(restore(invalid), null);
    },
  );
}

test("a saturated gateway, a reload and an exact budget still allow both cables", () => {
  let g = playToBorder();
  const t = g.s.outside,
    core = g.nodes.get(t.router);
  for (let x = 110; g.neighbors(core).length < portLimit(core); x += 40) {
    const node = g.add("switch", x, 85, null, true);
    if (node) assert.ok(g.connect(core, node, undefined, true));
  }
  g.s.points = 50;
  assert.ok(g.signISP());
  assert.equal(portLimit(core), g.neighbors(core).length + 1);
  assert.ok(!g.canPay(5));
  const bad = structuredClone(g.s);
  bad.outside.trunk = 5000;
  assert.equal(restore(bad), null);
  g = reload(g);
  for (const pair of g.ispWires()) assert.ok(g.wire(...pair));
  assert.equal(g.s.points, 0);
  assert.ok(reload(g));
  until(g, () => !g.teachingISP());
});
test("sandbox maps never start the guided contract or hold growth", () => {
  const g = fresh(true);
  g.start();
  while (g.spawn());
  assert.equal(g.homes().length, 12);
  assert.equal(g.s.outside, null);
  for (const [kind, spec] of Object.entries(hw.devices)) assert.equal(hw.allowed(g.s, kind), !spec.retired, kind);
});
