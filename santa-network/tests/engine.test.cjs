const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  Game,
  empty,
  fresh,
  DT,
  portLimit,
  capacity,
  other,
  TECH,
  pathDistance,
  pathLength,
  bends,
  restore,
  HOME_GAP,
  COST,
  WARNING,
  REWARD,
  FIRST_HOMES,
  ALLOWANCE,
} = require("../engine.js");
const { night } = require("./autoplay.cjs");
function pass(g, seconds) {
  for (let i = 0; i < Math.round(seconds / DT); i++) g.tick();
}
function simple() {
  const g = new Game(empty());
  g.s.points = 1000;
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
function until(g, predicate, seconds = 80) {
  for (let i = 0; i < seconds / DT && !predicate(); i++) g.tick();
  assert.ok(predicate(), "simulation condition timed out at " + g.s.time.toFixed(2) + "s");
}
function first(g = night(fresh()), reverse = false) {
  const [santa, router, home] = g.s.nodes;
  const access = reverse ? g.connect(home, router) : g.connect(router, home);
  assert.ok(access);
  return { g, santa, router, home, access };
}
test("the initial map waits indefinitely with one child, one router and just the Santa LAN", () => {
  for (const sandbox of [false, true]) {
    const g = fresh(sandbox),
      s = g.s;
    assert.deepEqual(
      s.nodes.map((n) => n.kind),
      ["santa", "router", "home"],
    );
    assert.equal(s.points, sandbox ? 0 : ALLOWANCE);
    assert.equal(s.guide, !sandbox);
    assert.equal(s.links.length, 1);
    assert.equal(g.parent(s.nodes[0]), s.nodes[1]);
    const [santa, router] = s.nodes;
    assert.equal(s.links[0].mounted, undefined);
    assert.ok(router.x - santa.x > 120 && s.links[0].len > 120);
    assert.equal(s.links[0].spent, 0);
    assert.equal(g.address(s.nodes[0]), "198.18.2.2");
    assert.equal(g.parent(s.nodes[2]), undefined);
    assert.ok(s.opening && !s.started);
    assert.equal(g.unlocked("build"), false);
    const initial = JSON.stringify(s);
    pass(g, 60 * 60);
    assert.equal(JSON.stringify(s), initial);
    assert.equal(g.remove(s.links[0]), false);
    assert.equal(g.connect(s.nodes[2], s.nodes[2]), null);
    assert.equal(JSON.stringify(s), initial);
  }
});
test("old joints become separate stations without resetting in-flight deliveries or investments", () => {
  const old = fresh(true);
  const [santa, router, home] = old.s.nodes;
  const line = old.s.links[0];
  Object.assign(router, { x: santa.x + 80, y: santa.y });
  line.mounted = true;
  line.path = bends(santa, router, 0.5);
  line.len = pathLength(line.path);
  const opening = restore(structuredClone(old.s));
  assert.equal(opening.s.links[0].mounted, undefined);
  assert.ok(opening.s.opening && !opening.s.started && opening.s.links[0].len > 120);
  assert.ok(old.wire(home, router));
  old.upgrade(line);
  old.upgrade(router);
  until(old, () => old.pending(home)?.edge === line.id);
  const resumed = restore(structuredClone(old.s));
  assert.ok(resumed && resumed.links.get(line.id).len > 120);
  assert.equal(resumed.nodes.get(router.id).level, 1);
  assert.equal(resumed.links.get(line.id).level, 1);
  assert.deepEqual(resumed.s.orders, old.s.orders);
  const saved = restore(structuredClone(resumed.s));
  assert.deepEqual(saved.s.links, resumed.s.links);
  until(saved, () => saved.s.delivered === 1);
  assert.equal(saved.s.lost, 0);
  const invalid = fresh();
  invalid.s.links[0].mounted = true;
  assert.equal(restore(invalid.s), null);
});
test("first drag works either way at zero points and reverses into the same guide shape", () => {
  const a = first(),
    b = first(night(fresh()), true);
  assert.deepEqual(a.g.path(a.access), b.g.path(b.access).slice().reverse());
  const start = fresh();
  assert.deepEqual(a.g.path(a.access), start.plan(...start.s.nodes.slice(1)));
  for (const { g, home, access } of [a, b]) {
    const s = g.s;
    assert.equal(access.spent, 0);
    assert.equal(s.opening, false);
    assert.equal(s.started, true);
    g.tick();
    assert.equal(s.requests, 1);
    assert.equal(s.delivered, 0);
    assert.equal(s.points, 0);
    assert.equal(g.pending(home).gift, false);
    until(g, () => g.pending(home)?.gift, 6);
    assert.equal(s.points, 0);
    until(g, () => s.delivered === 1, 4);
    assert.ok(s.time >= 3 && s.time <= 5, "a round trip at " + s.time);
    assert.equal(s.points, REWARD);
    assert.equal(s.requests, 1);
    assert.equal(g.homes().length, 2, "the first present brings the next family");
    assert.equal(g.growth().remaining, 2);
  }
});
test("the first network is built with help, and the night begins in that same town", () => {
  const { g } = first(fresh());
  const s = g.s,
    router = g.nodes.get(2);
  const waits = () => {
    const before = s.time;
    pass(g, 40);
    assert.ok(s.time > before && s.guide && s.rep === 100 && !s.incidents && !s.late);
    assert.equal(g.clock, 0, "no night, no loss and no attack while the player learns");
  };
  g.tick();
  assert.equal(g.homes().length, 2, "the next house is there at once");
  waits();
  assert.equal(g.homes().length, 2);
  assert.ok(g.connect(g.homes()[1], router));
  g.tick();
  const blue = g.homes()[2];
  assert.equal(blue.job, "game");
  assert.ok(g.unlocked("specialization") && g.unlocked("build"), "a console wish introduces the second Santa");
  waits();
  assert.ok(g.connect(blue, router));
  assert.equal(g.route(blue), null);
  assert.ok(g.canPay(65), "the allowance and the first presents pay for the helper");
  const santa = g.add("santa", 540, 560, "game");
  assert.ok(santa && g.connect(santa, router));
  const { nodes, links } = structuredClone({ nodes: s.nodes, links: s.links });
  s.events.length = 0;
  g.tick();
  assert.equal(s.guide, false);
  assert.ok(s.events.some((e) => e.type === "night"));
  assert.deepEqual(s.nodes.slice(0, nodes.length).map((n) => [n.id, n.x, n.y]), nodes.map((n) => [n.id, n.x, n.y]));
  assert.deepEqual(s.links.map((e) => e.id), links.map((e) => e.id));
  assert.equal(g.homes().length, FIRST_HOMES);
  assert.ok(restore(structuredClone(s)));
  pass(g, 1);
  assert.ok(g.clock > 0.9 && g.hour() === "18:00");
});
test("houses arrive one at a time, a new town waits for the last line, and the first twelve fill three towns", () => {
  const { g } = first();
  const wire = () => {
    for (const h of g.homes()) if (!g.parent(h)) assert.ok(g.connect(h, g.nodes.get(2)));
  };
  g.s.points = 1000;
  assert.ok(g.connect(g.add("santa", 540, 560, "game"), g.nodes.get(2)));
  until(g, () => g.homes().length === 2);
  let moved = g.s.time;
  for (const n of [3, 4]) {
    wire();
    until(g, () => g.homes().length === n, 60);
    assert.ok(g.s.time - moved >= HOME_GAP - 0.1, "never two arrivals at once");
    moved = g.s.time;
  }
  assert.deepEqual(g.homes().map((h) => h.job), ["toy", "toy", "game", "toy"]);
  pass(g, 25);
  assert.equal(g.growth().remaining, 0);
  assert.equal(g.homes().length, 4, "nobody moves to a new town while this one is unfinished");
  assert.equal(g.unsettled(), g.homes()[3]);
  wire();
  until(g, () => g.homes().length === 5, 5);
  assert.equal(g.homes()[4].region, 1);
  const sand = fresh(true);
  sand.start();
  while (sand.homes().length < 12) assert.ok(sand.spawn());
  assert.equal(sand.s.regions, 3);
  assert.ok(sand.spawn(), "twelve houses are not the end");
});
test("the first Santa, router and cables can all be taken down and restored at zero cost", () => {
  const spare = first();
  assert.ok(spare.g.canRemove(spare.router) && spare.g.canRemove(spare.santa));
  assert.ok(spare.g.remove(spare.router));
  assert.ok(spare.g.remove(spare.santa));
  assert.equal(spare.g.s.links.length, 0);
  assert.equal(spare.g.price("router"), 0);
  assert.equal(spare.g.price("santa"), 0);
  const newRouter = spare.g.add("router", 610, 520),
    newSanta = spare.g.add("santa", 230, 300, "toy");
  assert.ok(newRouter && newSanta && spare.g.s.points === 0);
  assert.ok(spare.g.price("router") > 0 && spare.g.price("santa") > 0, "only one replacement is free");
  assert.ok(restore(structuredClone(spare.g.s)));
  const { g, router, home, santa, access } = first();
  g.tick();
  assert.equal(g.remove(home), false);
  assert.ok(g.remove(access));
  assert.ok(g.remove(g.s.links[0]));
  pass(g, 4);
  assert.equal(g.s.lost, 1);
  assert.equal(g.s.requests, 1);
  assert.equal(g.s.points, 0);
  assert.ok(g.connect(santa, router));
  assert.ok(g.connect(router, home));
  until(g, () => g.s.delivered === 1, 15);
  assert.ok(g.s.points >= REWARD);
  assert.equal(g.s.requests, 1);
});
test("a waiting letter is not sent or counted until a path exists; retries do not produce income", () => {
  const { g, access, router, home } = first();
  g.remove(access);
  pass(g, 25);
  assert.equal(g.s.requests, 0);
  assert.equal(g.s.delivered, 0);
  assert.equal(g.s.points, 0);
  assert.equal(g.rate(), 0);
  assert.equal(g.homes().length, 1);
  assert.equal(g.s.orders.length, 1);
  assert.equal(g.request(home), g.pending(home));
  const newEdge = g.connect(home, router);
  until(g, () => g.s.delivered === 1);
  assert.ok(g.rate() > 0 && g.rate() <= 0.5);
  assert.ok(g.remove(newEdge));
  pass(g, 31);
  assert.equal(g.rate(), 0);
});
test("one request per child returns over the only available route, credited exactly once", () => {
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
  assert.equal(g.s.points, before + REWARD);
  assert.equal(g.s.delivered, 1);
  assert.equal(g.pending(h), undefined);
});
test("a link cut during a trip cancels the outstanding path and retries without double credit", () => {
  const { g, a, b, h, trunk } = simple();
  pass(g, 1);
  g.remove(trunk);
  const points = g.s.points;
  assert.equal(g.s.lost, 1);
  assert.equal(g.s.rep, 97);
  pass(g, 8);
  assert.equal(g.s.delivered, 0);
  assert.equal(g.pending(h).phase, "waiting");
  g.connect(a, b);
  until(g, () => g.s.delivered === 1, 10);
  assert.equal(g.s.points, points - COST.link + REWARD);
});
test("home/santa are endpoints only, duplicate connections fail, ports and costs are enforced", () => {
  const { g, a, h, santa, wrong, b } = simple();
  const before = g.s.points;
  assert.equal(g.connect(wrong, h), null);
  assert.equal(g.connect(santa, a), null);
  assert.equal(g.connect(a, b), null);
  assert.equal(g.connect(a, a), null);
  assert.equal(g.s.points, before);
  while (g.neighbors(a).length < portLimit(a)) assert.ok(g.connect(a, g.add("home", 100, 100, "game", true)));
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
  assert.match(ip, /^198\.18\.\d+\.\d+$/);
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
  h.policy.game = santa.id;
  assert.equal(g.route(h).dst, santa.id);
  g.remove(lan);
  assert.equal(g.route(h), null);
  h.policy.game = 0;
  assert.equal(g.route(h).dst, alt.id);
});
test("a job change drains accepted work and invalidates the outdated manual rule", () => {
  const { g, santa, h, a } = simple();
  h.policy.game = santa.id;
  pass(g, 1);
  g.changeJob(santa, "toy");
  assert.equal(santa.job, "game");
  assert.equal(santa.nextJob, "toy");
  assert.equal(g.route(h), null);
  pass(g, 15);
  assert.equal(santa.job, "toy");
  assert.equal(g.s.delivered, 1);
  assert.equal(h.policy.game, 0);
});
test("costs, upgrades and refunds balance including any attached links", () => {
  const g = new Game(empty());
  g.s.points = 1000;
  const a = g.add("router", 120, 220),
    b = g.add("santa", 320, 170, "toy"),
    c = g.connect(a, b);
  assert.equal(g.s.points, 1000 - COST.router - COST.santa - COST.link);
  for (let i = 0; i < 3; i++) assert.ok(g.upgrade(c));
  assert.equal(capacity(c), 8);
  assert.equal(g.upgrade(c), false);
  g.upgrade(a);
  g.upgrade(b);
  g.remove(a);
  assert.equal(g.s.links.length, 0);
  assert.equal(g.s.points, 1000 - b.spent);
  g.remove(b);
  assert.equal(g.s.points, 1000);
});
test("research shortens the pause between letters and a deployed firewall completes coverage", () => {
  const g = new Game(empty());
  g.s.points = TECH.reduce((sum, t) => sum + t[2], 3 * COST.link);
  g.s.delivered = 180;
  let pause = g.pause();
  assert.deepEqual(
    TECH.map((t) => t[1]),
    [1994, 1999, 2002, 2005, 2006],
  );
  for (let i = 1; i <= 5; i++) {
    assert.ok(g.buyTech());
    assert.equal(g.s.security, i);
    assert.ok(g.pause() < pause, "a trusted network is used more");
    pause = g.pause();
  }
  assert.equal(g.buyTech(), false);
  const h = g.add("home", 100, 200, "toy", true);
  const fw = g.add("firewall", 300, 200, null, true);
  const santa = g.add("santa", 500, 200, "toy", true);
  const gateway = g.add("router", 400, 320, null, true);
  assert.ok(g.connect(h, fw) && g.connect(fw, gateway) && g.connect(gateway, santa));
  g.s.nextHome = 1e6;
  g.start();
  for (let i = 0; i < 5; i++) {
    g.s.time = g.s.nextRisk;
    g.threats();
  }
  // A flood is judged when it is over and nothing is held up any more.
  g.s.time = g.s.attack.until;
  g.threats();
  assert.equal(g.s.blocked, 5);
  assert.equal(g.s.incidents, 0);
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
  pass(g, g.s.nextRisk - WARNING - g.s.time + 0.1);
  assert.equal(g.s.announced, true, "a warning comes before the first attack");
  assert.equal(g.s.raids, 0);
  pass(g, 14);
  assert.equal(g.s.raids, 1);
  assert.equal(g.s.incidents, 0, "an attack that reaches nobody is no accident");
  assert.ok(g.s.lost >= 1);
  // A town that nobody helps loses its last trust before sunrise.
  g.s.rep = 12;
  pass(g, 150);
  assert.equal(g.s.rep, 0);
  assert.equal(g.s.ended, true);
  const time = g.s.time;
  pass(g, 30);
  assert.equal(g.s.time, time);
});
test("sandbox ignores money and does not end; suburbs grow past the starting district", () => {
  const { g } = first(fresh(true));
  g.s.points = 0;
  assert.ok(g.buyTech());
  assert.ok(g.upgrade(g.nodes.get(1)));
  while (g.homes().length < 12) assert.ok(g.spawn());
  assert.equal(g.s.regions, 3);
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
          assert.ok(g.passengers(e, o.at).length <= capacity(e));
        }
    }
  }
  assert.ok(s.delivered > 80);
  assert.ok(s.lost > 0);
});

test("new and partially completed campaigns resume during every stage of the round trip", () => {
  const g = fresh();
  const copy = () => restore(JSON.parse(JSON.stringify(g.s)));
  assert.ok(copy().s.opening);
  g.connect(g.homes()[0], g.nodes.get(2));
  const phases = new Set();
  for (let i = 0; i < 1800; i++) {
    g.tick();
    for (const o of g.s.orders) phases.add(o.phase);
    const restored = copy();
    assert.ok(restored, "restore failed at " + g.s.time.toFixed(2));
    if (i % 100 === 0) {
      restored.tick();
      const identical = copy();
      identical.tick();
      assert.deepEqual(restored.s, identical.s);
    }
  }
  assert.ok(phases.has("travel") && phases.has("queued") && phases.has("working") && phases.has("waiting"));
});
test("stale, truncated and invalid saves are rejected without a renderer exception", () => {
  const { g } = first();
  g.tick();
  assert.equal(restore(null), null);
  assert.equal(restore({ version: 1 }), null);
  const invalid = [
    (s) => s.nodes.pop(),
    (s) => (s.links[0].path = []),
    (s) => (s.orders[0].edge = 100000),
    (s) => s.orders[0].route.push(90210),
    (s) => (s.orders[0].duration = 0),
    (s) => (s.nodes[0].id = "invalid"),
    (s) => (s.links[0].id = s.nodes[0].id),
    (s) => (s.links[0].len = 0),
    (s) => (s.security = 6),
    (s) => (s.points = -1),
    (s) => (s.nodes[0].job = "unsupported"),
    (s) => (s.nextId = 0),
    (s) => (s.links[0].a = s.links[0].b),
    (s) => s.links.push(null),
  ];
  for (const edit of invalid) {
    const data = structuredClone(g.s);
    edit(data);
    assert.equal(restore(data), null);
  }
});
test("a direct wire detours around a house, with consistent lengths and octilinear turns", () => {
  const g = new Game(empty(true));
  const a = g.add("router", 200, 200);
  const b = g.add("router", 600, 200);
  const blocker = g.add("home", 405, 200, "toy");
  const path = g.plan(a, b);
  assert.deepEqual(g.plan(b, a), path.slice().reverse());
  assert.ok(pathDistance(blocker, path) >= 40);
  assert.ok(pathLength(path) > 400);
  const e = g.connect(b, a);
  assert.equal(e.len, pathLength(path));
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i].x - path[i - 1].x),
      dy = Math.abs(path[i].y - path[i - 1].y);
    assert.ok(dx === 0 || dy === 0 || Math.abs(dx - dy) < 0.001);
  }
});
test("two diagonal destinations on the same bearing do not share an invisible stretch", () => {
  const g = new Game(empty(true));
  const r = g.add("router", 200, 200);
  const near = g.add("home", 330, 330, "game"),
    far = g.add("home", 530, 530, "game");
  g.connect(r, near);
  const e = g.connect(r, far);
  assert.ok(pathDistance(near, g.path(e)) >= 38);
});
test("the next family needs one present for every house so far", () => {
  const { g } = first(fresh(true));
  for (let n = 1; n < 4; n++) {
    assert.equal(g.homes().length, n);
    assert.deepEqual(g.growth(), { n, done: 0, total: n, remaining: n });
    g.s.delivered += n;
    g.s.nextHome = 0;
    for (const h of g.homes()) if (!g.parent(h)) g.connect(h, g.nodes.get(2));
    g.tick();
  }
});
test("a large backlog of deliveries still brings one house at a time", () => {
  const { g } = first(fresh(true));
  g.s.delivered = 100;
  g.tick();
  assert.equal(g.homes().length, 2);
  assert.equal(g.growth().remaining, 2);
  g.s.delivered = 200;
  pass(g, g.settlementGap() - 0.2);
  assert.equal(g.homes().length, 2);
  pass(g, 0.4);
  assert.equal(g.homes().length, 3);
});
test("reputation, queue limits and terminal state survive a complete unattended session", () => {
  const { g } = first();
  until(g, () => g.s.ended, 500);
  assert.ok(g.s.lastPenalty);
  assert.equal(g.s.rep, 0);
  const resumed = restore(JSON.parse(JSON.stringify(g.s)));
  assert.ok(resumed.s.ended);
  const time = resumed.s.time;
  pass(resumed, 60);
  assert.equal(resumed.s.time, time);
});
