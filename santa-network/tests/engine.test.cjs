const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, empty, fresh, DT, portLimit, capacity, other, TECH } = require("../engine.js");
function pass(g, seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) g.tick();
}
function simple() {
  const g = new Game(empty());
  g.s.nextHome = 1e6;
  const a = g.add("router", 210, 255, null, true),
    b = g.add("router", 335, 255, null, true);
  const h = g.add("home", 85, 255, "game", true),
    wrong = g.add("santa", 205, 115, "toy", true);
  const santa = g.add("santa", 455, 255, "game", true);
  const access = g.connect(h, a),
    trunk = g.connect(a, b),
    lan = g.connect(b, santa);
  g.connect(a, wrong);
  return { g, a, b, h, santa, wrong, access, trunk, lan };
}
test("initial map has service in both directions, with room for the first connection", () => {
  const g = fresh(),
    s = g.s;
  assert.equal(s.points, 120);
  assert.equal(s.orders.filter((o) => o.gift).length, 3);
  assert.equal(s.orders.filter((o) => !o.gift).length, 3);
  const home = g.homes().find((h) => !g.parent(h));
  for (const r of s.nodes.filter((n) => n.kind === "router")) assert.equal(g.connectError(home, r), "");
  pass(g, 45);
  assert.equal(s.awaiting, true);
  assert.equal(s.rep, 100);
  const time = s.time;
  pass(g, 100);
  assert.equal(s.time, time);
  assert.ok(g.connect(home, g.nodes.get(2)));
  assert.equal(s.awaiting, false);
  pass(g, 35);
  assert.ok(s.events.some((e) => e.type === "delivered" && e.id === home.id));
});
test("one request per child returns along the reversed route, credited exactly once", () => {
  const { g, h, santa, access, trunk, lan } = simple();
  const before = g.s.points;
  assert.deepEqual(g.route(h), { dst: santa.id, route: [access.id, trunk.id, lan.id] });
  let returning = false;
  for (let i = 0; i < 500 && !g.s.delivered; i++) {
    g.tick();
    assert.ok(g.s.orders.length <= 1);
    const o = g.pending(h);
    if (o?.gift) {
      returning = true;
      assert.deepEqual(o.route, [lan.id, trunk.id, access.id]);
    }
  }
  assert.ok(returning);
  assert.equal(g.s.points, before + 5);
  assert.equal(g.s.delivered, 1);
  assert.equal(g.pending(h), undefined);
});
test("a link cut during a trip cancels the outstanding path and retries without double credit", () => {
  const { g, a, b, h, trunk } = simple();
  pass(g, 3);
  g.remove(trunk);
  const points = g.s.points;
  assert.equal(g.s.lost, 1);
  assert.equal(g.s.rep, 97);
  pass(g, 8);
  assert.equal(g.s.delivered, 0);
  assert.equal(g.pending(h).phase, "waiting");
  g.connect(a, b);
  pass(g, 15);
  assert.equal(g.s.delivered, 1);
  assert.equal(g.s.points, points);
});
test("home/santa are endpoints only, duplicate connections fail, ports and costs are enforced", () => {
  const { g, a, h, santa, wrong, b } = simple();
  const before = g.s.points;
  assert.equal(g.connect(wrong, h), null);
  assert.equal(g.connect(santa, a), null);
  assert.equal(g.connect(a, b), null);
  assert.equal(g.connect(a, a), null);
  assert.equal(g.s.points, before);
  while (g.neighbors(a).length < portLimit(a))
    assert.ok(g.connect(a, g.add("home", 100, 100, "game", true)));
  const extra = g.add("home", 50, 340, "game", true);
  assert.equal(g.connect(extra, a), null);
  assert.ok(g.upgrade(a));
  assert.ok(g.connect(extra, a));
  g.s.points = 0;
  assert.equal(g.upgrade(b), false);
  assert.equal(g.add("router", 800, 200), null);
  assert.equal(g.buyTech(), false);
});
test("LAN addresses are unique and unaffected by unrelated cable removal", () => {
  const { g, b, santa, trunk } = simple();
  const newSanta = g.add("santa", 350, 451, "game", true);
  g.connect(newSanta, b);
  const ip = g.address(newSanta);
  assert.match(ip, /^10\.0\.\d+\.\d+$/);
  assert.notEqual(g.address(santa), ip);
  g.remove(trunk);
  assert.equal(g.address(newSanta), ip);
});
test("Dijkstra handles cycles, pinned destinations, load balancing and unreachable servers", () => {
  const { g, h, santa, a, b, lan } = simple();
  const c = g.add("router", 330, 360, null, true),
    alt = g.add("santa", 455, 360, "game", true);
  g.connect(a, c);
  g.connect(c, b);
  g.connect(c, alt);
  assert.equal(g.route(h).dst, santa.id);
  g.s.orders.push({ at: santa.id, phase: "working", dst: santa.id, gift: false, route: [] });
  assert.equal(g.route(h).dst, alt.id);
  a.policy.game = santa.id;
  assert.equal(g.route(h).dst, santa.id);
  g.remove(lan);
  assert.equal(g.route(h), null);
  a.policy.game = 0;
  assert.equal(g.route(h).dst, alt.id);
});
test("a job change drains accepted work and invalidates the outdated manual rule", () => {
  const { g, santa, h, a } = simple();
  a.policy.game = santa.id;
  pass(g, 1);
  g.changeJob(santa, "toy");
  assert.equal(santa.job, "game");
  assert.equal(santa.nextJob, "toy");
  assert.equal(g.route(h), null);
  pass(g, 15);
  assert.equal(santa.job, "toy");
  assert.equal(g.s.delivered, 1);
  assert.equal(a.policy.game, 0);
});
test("costs, upgrades and refunds balance including any attached links", () => {
  const g = new Game(empty());
  g.s.points = 1000;
  const a = g.add("router", 120, 220),
    b = g.add("santa", 320, 170, "toy"),
    c = g.connect(a, b);
  assert.equal(g.s.points, 895);
  for (let i = 0; i < 3; i++) assert.ok(g.upgrade(c));
  assert.equal(capacity(c), 8);
  assert.equal(g.upgrade(c), false);
  g.upgrade(a);
  g.upgrade(b);
  g.remove(a);
  assert.equal(g.s.links.length, 0);
  assert.equal(g.s.points, 905);
  g.remove(b);
  assert.equal(g.s.points, 1000);
});
test("technology follows publication years, increases demand and blocks five events", () => {
  const g = new Game(empty());
  g.s.points = 1000;
  g.s.delivered = 30;
  assert.equal(g.targetCount(), 12);
  assert.deepEqual(
    TECH.map((t) => t[1]),
    [1994, 1999, 2002, 2005, 2006],
  );
  for (let i = 1; i <= 5; i++) {
    assert.ok(g.buyTech());
    assert.equal(g.s.security, i);
    assert.equal(g.targetCount(), 12 + i);
  }
  assert.equal(g.buyTech(), false);
  g.start();
  for (let i = 0; i < 5; i++) {
    g.s.time = g.s.nextRisk;
    g.threats();
  }
  assert.equal(g.s.blocked, 5);
  assert.equal(g.s.rep, 100);
});
test("unprotected incident warning, damage, delayed request, timeout and terminal state", () => {
  const g = new Game(empty());
  g.s.nextHome = 1e6;
  g.start();
  g.add("home", 100, 200, "game");
  pass(g, 36);
  assert.equal(g.s.late, 1);
  assert.equal(g.s.rep, 96);
  pass(g, 10);
  assert.equal(g.s.announced, true);
  pass(g, 17);
  assert.equal(g.s.incidents, 1);
  assert.equal(g.s.lost, 1);
  pass(g, 500);
  assert.equal(g.s.rep, 0);
  assert.equal(g.s.ended, true);
  const time = g.s.time;
  pass(g, 30);
  assert.equal(g.s.time, time);
});
test("sandbox ignores money and does not end; suburbs grow past the starting district", () => {
  const g = fresh(true);
  g.s.points = 0;
  assert.ok(g.buyTech());
  assert.ok(g.upgrade(g.nodes.get(1)));
  for (let i = 0; i < 40; i++) assert.ok(g.spawn());
  assert.ok(g.s.rings > 0);
  assert.equal(g.homes().length, 47);
  pass(g, 90);
  assert.equal(g.s.rep, 100);
  assert.equal(g.s.ended, false);
});
test("serialization preserves in-flight orders and future outcomes", () => {
  const { g } = simple();
  pass(g, 6);
  const copy = new Game(JSON.parse(JSON.stringify(g.s)));
  pass(g, 60);
  pass(copy, 60);
  assert.deepEqual(JSON.parse(JSON.stringify(g.s)), JSON.parse(JSON.stringify(copy.s)));
});
test("six simulated minutes of expansion and rewiring preserve capacity, accounting and valid hops", () => {
  const g = fresh(true),
    s = g.s;
  for (let sec = 0; sec < 360; sec++) {
    const routers = s.nodes.filter((n) => n.kind === "router");
    for (const h of g.homes().filter((n) => !g.parent(n))) {
      let r = routers.find((n) => !g.connectError(h, n));
      if (!r) {
        r = routers.find((n) => n.level < 3);
        if (r) g.upgrade(r);
      }
      if (r) g.connect(h, r);
    }
    if (sec % 40 === 0) g.buyTech();
    if (sec % 10 === 0) {
      const edge = s.links.find((e) => g.nodes.get(e.a).kind === "home");
      if (edge) g.remove(edge);
      const line = s.links.find((e) => e.level < 2);
      if (line) g.upgrade(line);
    }
    for (let i = 0; i < 20; i++) {
      g.tick();
      assert.equal(s.orders.length, new Set(s.orders.map((o) => o.home)).size);
      for (const o of s.orders)
        if (o.phase === "travel") {
          const e = g.links.get(o.edge);
          assert.ok(e.a === o.at || e.b === o.at);
          assert.ok(g.nodes.has(other(e, o.at)));
          assert.ok(g.passengers(e).length <= capacity(e));
        }
    }
  }
  assert.ok(s.delivered > 80);
  assert.ok(s.lost > 0);
});
