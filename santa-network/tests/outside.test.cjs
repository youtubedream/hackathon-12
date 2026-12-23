"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { DT, fresh, restore, hw, ISP_FEE, COST, portLimit } = require("../engine.js");
const Guide = require("../guide.js");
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
  assert.ok(!s.attack && !s.events.some((e) => e.type === "attack"));
  assert.equal(g.homes().length, 5);
  assert.equal(g.pending(g.nodes.get(t.home)).age, 0);
  assert.ok(s.points >= ISP_FEE + 2 * COST.link && !s.ended);
  assert.equal(g.spawn(), false);
  assert.ok(reload(g));
  for (const kind of ["isp", "ix", "transit", "border"]) assert.ok(!hw.allowed(s, kind));
});

for (const reverse of [false, true]) {
  test(
    "the first contract and two manual lines cost 120 yen in " + (reverse ? "reverse" : "forward") + " order",
    (ctx) => {
      let g = playToBorder();
      assert.ok(g.s.points >= ISP_FEE + 2 * COST.link);
      const initial = g.s.points;
      assert.ok(g.signISP());
      assert.equal(g.signISP(), false);
      assert.equal(initial - g.s.points, ISP_FEE);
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
      assert.equal(initial + income - g.s.points, 120);
      const t = g.s.outside;
      const h = g.nodes.get(t.home);
      assert.deepEqual(
        g.stops(h, g.route(h).route).map((n) => n.kind),
        ["home", "isp", "isp", "router", "santa"],
      );
      until(g, () => t.phase === "done");
      ctx.diagnostic("initial delivery after " + t.delivered.toFixed(1) + " seconds");
      assert.equal(g.homes().length, 5);
      assert.ok(!g.alarm() && g.s.nextRisk >= g.s.time + 20);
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
      assert.equal(paid - g.s.points, COST.link);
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
  g.s.points = ISP_FEE + 2 * COST.link;
  assert.ok(g.signISP());
  assert.equal(portLimit(core), g.neighbors(core).length + 1);
  assert.ok(!g.canPay(1));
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
  while (g.homes().length < 12) assert.ok(g.spawn());
  assert.equal(g.homes().length, 12);
  assert.equal(g.s.outside, null);
  for (const [kind, spec] of Object.entries(hw.devices)) assert.equal(hw.allowed(g.s, kind), !spec.retired && kind !== "ix", kind);
});

// Issue 59: a router and the right Santa beside the first house abroad.
function beside(g, h) {
  const put = (kind, job) => {
    for (let r = 130; r < 420; r += 30)
      for (let a = 0; a < 12; a++) {
        const x = h.x + Math.cos((a * Math.PI) / 6) * r,
          y = h.y + Math.sin((a * Math.PI) / 6) * r;
        if (g.placeError(kind, x, y) || g.regionAt({ x, y })?.index !== h.region) continue;
        const n = g.add(kind, x, y, job);
        if (n) return n;
      }
    assert.fail("no place for a " + kind);
  };
  return { router: put("router"), santa: put("santa", h.job) };
}
for (const reverse of [false, true])
  test("the first house abroad may use a router of its own town" + (reverse ? ", wired from the router" : ""), () => {
    let g = playToBorder();
    g.s.points = 600;
    assert.ok(g.signISP());
    const h = g.nodes.get(g.s.outside.home);
    const { router, santa } = beside(g, h);
    // The rules of the border and of the two networks stay as they were.
    assert.match(g.wireError(h, santa), /ルーターが必要/);
    assert.match(g.wireError(h, g.nodes.get(g.s.outside.router)), /町をまたぐ線/);
    assert.ok(g.wire(router, santa));
    assert.equal(g.ispWires().length, 2);
    assert.equal(g.s.points - g.spendable(), 2 * COST.link);
    // One cable is enough: the two suggested lines are not needed any more.
    g.s.points = COST.link;
    assert.equal(g.wireError(h, router), "");
    assert.ok(reverse ? g.wire(router, h) : g.wire(h, router));
    assert.equal(g.s.points, 0);
    assert.deepEqual(g.ispWires(), []);
    g = reload(g);
    assert.ok(g, "and can be saved half way");
    const t = g.s.outside;
    assert.deepEqual(g.stops(g.nodes.get(t.home), g.route(g.nodes.get(t.home)).route).map((n) => n.kind), ["home", "router", "santa"]);
    until(g, () => t.phase === "done");
    assert.equal(g.spendable(), g.s.points, "nothing is held back");
    until(g, () => !!t.trial);
    assert.ok(reload(g));
    // The second family wants the other present. Its PoP has to be joined to
    // the Santas at home, and the advice says so.
    g.s.points = 100;
    const next = g.nodes.get(t.trial.id);
    assert.ok(g.wire(next, g.nodes.get(t.local)));
    until(g, () => g.pending(next)?.age > 7 || !!g.route(next));
    const tip = Guide.stuck(g, next.id);
    assert.deepEqual(tip.wire.map((n) => n.id), [t.base, g.serviceRouter(next).id]);
    assert.ok(g.wire(...tip.wire));
    until(g, () => t.trial.delivered !== undefined);
  });
test("a line that leads nowhere yet keeps the suggestion and only its cost", () => {
  const g = playToBorder();
  g.s.points = 600;
  assert.ok(g.signISP());
  const t = g.s.outside,
    h = g.nodes.get(t.home),
    { router, santa } = beside(g, h);
  assert.ok(g.wire(h, router));
  assert.equal(g.ispWires().length, 2, "no Santa answers there, both lines are still suggested");
  assert.equal(g.s.points - g.spendable(), COST.link, "moving the line of the house is free");
  // Following the suggestion moves that line, without paying again.
  const before = g.s.points;
  assert.ok(g.wire(h, g.nodes.get(t.local)));
  assert.equal(g.s.points, before);
  assert.deepEqual(g.ispWires().map(([a, b]) => [a.id, b.id]), [[t.base, t.router]]);
  // Back again, and the Santa of the town joins: the suggestion is gone.
  assert.ok(g.wire(h, router));
  assert.ok(g.wire(router, santa));
  assert.deepEqual(g.ispWires(), []);
  // Taking the Santa away brings it back.
  g.remove(santa);
  assert.equal(g.ispWires().length, 2);
  assert.ok(reload(g));
});
test("a way round by a switch ends the suggestion as well", () => {
  const g = playToBorder();
  g.s.points = 600;
  assert.ok(g.signISP());
  const t = g.s.outside,
    base = g.nodes.get(t.base),
    router = g.nodes.get(t.router);
  const hub = g.insertNode("switch", router.x + 60, router.y + 160, null, 0);
  assert.equal(g.wireError(base, hub), "");
  assert.ok(g.wire(base, hub));
  const wan = () => g.ispWires().some(([a, b]) => a === base && b === router);
  assert.ok(wan(), "the switch leads nowhere yet");
  // The last socket and the last money may finish the way.
  while (g.neighbors(router).length < portLimit(router) - 1)
    assert.ok(g.connect(router, g.insertNode("switch", router.x, router.y + 300, null, 0), undefined, true));
  g.s.points = COST.link;
  assert.equal(g.wireError(router, hub), "");
  assert.ok(g.wire(router, hub));
  assert.ok(!wan(), "nothing is left to draw between the PoP and the router");
  assert.deepEqual(g.ispWires().map(([a, b]) => [a.id, b.id]), [[t.home, t.local]]);
  assert.ok(reload(g));
});
test("a Santa of its own serves the new town without the contract, and the game can be saved", () => {
  const g = playToBorder();
  g.s.points = 600;
  const h = g.nodes.get(g.s.outside.home);
  const put = (kind, job) => {
    for (let r = 150; r < 420; r += 30)
      for (let a = 0; a < 12; a++) {
        const x = h.x + Math.cos((a * Math.PI) / 6) * r,
          y = h.y + Math.sin((a * Math.PI) / 6) * r;
        if (!g.placeError(kind, x, y) && g.regionAt({ x, y })?.index === 1) return g.add(kind, x, y, job);
      }
  };
  const router = put("router"),
    santa = put("santa", h.job);
  assert.ok(g.wire(router, santa) && g.wire(h, router));
  until(g, () => g.s.outside.phase === "done");
  assert.ok(g.s.discovered.isp, "the PoP is still there to be found");
  const again = reload(g);
  assert.ok(again, "the save is accepted");
  // Saves written before this was allowed are read as well.
  const old = JSON.parse(JSON.stringify(g.s));
  for (const k of ["local", "base", "trunk"]) delete old.outside[k];
  assert.ok(restore(old));
});
