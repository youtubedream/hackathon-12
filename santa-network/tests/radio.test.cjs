"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fresh, restore, hw, COST, DT, MOVING_FEE, WORKS, bandwidth, radioRate, dist } = require("../engine.js");
const { inspect } = require("../diagnostics.js");
const { night, expand } = require("./autoplay.cjs");

const snapshot = (g) => JSON.parse(JSON.stringify(g.s));
const reload = (g) => restore(snapshot(g));
const seconds = (g, n) => {
  for (let i = 0; i < n / DT; i++) g.tick();
};
function until(g, check, limit = 40) {
  for (let i = 0; i < limit / DT && !check(); i++) g.tick();
  assert.ok(check(), "condition not met by " + g.s.time);
}
// Santa and the router of the first town, with a wired house and a station.
function setup(x = 600, y = 230) {
  const g = fresh(true);
  const [santa, router, start] = g.s.nodes;
  assert.ok(g.wire(start, router));
  const site = g.add("radio", x, y, null, true);
  assert.ok(site);
  const home = (hx, hy, job = "toy") => g.add("home", hx, hy, job, true);
  return { g, site, santa, router, start, home };
}

test("the sixth house brings the base station, also for a save from before", () => {
  const g = night(fresh());
  assert.ok(g.wire(g.homes()[0], g.s.nodes[1]));
  while (g.homes().length < 5) {
    assert.ok(g.spawn());
    if (g.s.outside) g.s.outside = { ...g.s.outside, phase: "done", local: 0, base: 0, trunk: 0, delivered: 0 };
  }
  assert.ok(!hw.allowed(g.s, "radio"));
  assert.ok(g.spawn());
  assert.ok(hw.allowed(g.s, "radio"));
  const old = snapshot(g);
  delete old.discovered.radio;
  assert.ok(hw.allowed(restore(old).s, "radio"));
});

test("one line serves every house in reach, later ones too, and leaves cables alone", () => {
  const { g, site, router, start, santa, home } = setup();
  const cable = g.neighbors(start)[0];
  const inside = home(950, 230),
    outside = home(1000, 230);
  assert.equal(inspect(g, inside).problem.code, "backhaul");
  assert.equal(g.wire(inside, site), null, "the station has no line of its own yet");
  assert.equal(g.wire(site, santa), null);
  assert.ok(g.wire(router, site));
  assert.equal(g.parent(inside), site);
  assert.equal(g.parent(outside), undefined);
  assert.equal(inspect(g, outside).problem.code, "range");
  assert.match(g.wireError(outside, site), /届きません/);
  assert.equal(g.neighbors(start)[0], cable);
  assert.equal(g.wire(site, g.add("router", 850, 640, null, true)), null, "one line only");
  const late = home(420, 90);
  assert.equal(g.parent(late), site);
  assert.deepEqual(g.stops(inside, g.route(inside).route), [inside, site, router, santa]);
  const air = g.neighbors(inside)[0];
  assert.equal(bandwidth(air), radioRate(site) / 2, "the edge of the cell is half as fast");
  assert.equal(bandwidth(g.neighbors(late)[0]), radioRate(site));
  assert.equal(g.upgrade(air), false);
  assert.equal(g.canRemove(air), false);
  assert.equal(g.spliceTarget("firewall", { x: 775, y: 230 }), null, "nothing can be put into the air");
  assert.ok(g.upgrade(site));
  assert.equal(air.level, 1);
  assert.equal(g.parent(outside), site, "a stronger station reaches further");
  assert.ok(reload(g));
});

test("the air is shared: bursts take turns, and the log and a save keep that", () => {
  const { g, site, router, home } = setup();
  const hs = [home(700, 90), home(820, 170), home(400, 120), home(950, 235)];
  assert.ok(g.wire(site, router));
  until(g, () => site.airUntil > g.s.time);
  const twin = reload(g);
  assert.equal(twin.nodes.get(site.id).airUntil, site.airUntil);
  let busy = 0,
    bursts = 0;
  for (let i = 0; i < 700; i++) {
    g.tick();
    twin.tick();
    for (const o of g.s.orders)
      if (o.flight?.radio && o.progress === 0) {
        assert.ok(g.s.time >= busy - 1e-8, "two bursts overlap");
        busy = site.airUntil;
        bursts++;
      }
  }
  assert.ok(bursts >= 12);
  assert.deepEqual(snapshot(g).traffic, snapshot(twin).traffic);
  const rows = g.s.traffic.filter((e) => e.type === "delivered" && hs.some((h) => h.id === e.home));
  assert.deepEqual(rows[0].hops.filter((h) => h.radio).map((h) => h.dest), ["radio", "home"]);
  assert.ok(rows.some((e) => e.hops.some((h) => h.radio && h.wait > 0)), "somebody had to wait for the air");
});

test("a flood uses up the air as well, and the firewall behind the station stops it there", () => {
  const { g, site, router, home } = setup();
  const h = home(700, 90);
  g.wire(site, router);
  g.s.attack = { risk: 0, home: h.id, status: "hit", edge: 0, until: g.s.time + 14, sources: [h.id], next: g.s.time };
  seconds(g, 3);
  assert.ok(g.s.junk.some((o) => g.links.get(o.route[0]).medium === "radio"));
  assert.ok(site.airUntil > 0);
  const line = g.uplink(site),
    path = g.path(line),
    mid = { x: (path[0].x + path.at(-1).x) / 2, y: (path[0].y + path.at(-1).y) / 2 };
  assert.equal(g.spliceTarget("firewall", mid), line);
  assert.ok(g.splice("firewall", line, mid.x, mid.y));
  assert.equal(g.parent(h), site, "the houses stay signed on");
  const before = g.s.filtered;
  seconds(g, 3);
  assert.ok(g.s.filtered > before);
  assert.ok(reload(g));
});

test("a full station, a paid cable instead of the air, and a removed line", () => {
  const { g, site, router, home } = setup();
  g.s.sandbox = false;
  g.s.points = 500;
  const hs = Array.from({ length: 7 }, (_, i) => home(660 + i * 40, 80));
  assert.ok(g.wire(site, router));
  assert.equal(g.radioLoad(site), 6);
  const last = hs.find((h) => !g.parent(h));
  assert.equal(inspect(g, last).problem.code, "radioFull");
  const balance = g.s.points;
  const cable = g.wire(hs[0], router);
  assert.equal(g.s.points, balance - COST.link);
  assert.deepEqual([cable.spent, cable.medium], [COST.link, undefined]);
  assert.equal(g.parent(last), site, "the free place is taken at once");
  const line = g.uplink(site);
  g.tick();
  const preview = g.removalPreview(line);
  assert.equal(preview.lines.length, 7);
  const lost = g.s.lost;
  assert.ok(g.remove(line));
  assert.equal(g.s.lost - lost, preview.lost);
  assert.equal(g.radioLoad(site), 0);
  assert.equal(g.parent(hs[0]), router);
  assert.ok(reload(g));
  assert.ok(g.wire(router, site));
  assert.equal(g.radioLoad(site), 6);
  assert.ok(g.remove(site));
  assert.ok(!g.s.links.some((e) => e.medium === "radio"));
});

test("another station takes over, and moving one changes whom it reaches", () => {
  const { g, site, router, home } = setup();
  const h = home(700, 90),
    second = g.add("radio", 900, 130, null, true);
  g.wire(site, router);
  g.wire(second, router);
  assert.equal(g.parent(h), site);
  assert.ok(g.remove(site));
  assert.equal(g.parent(h), second);
  assert.ok(g.route(h));
  const far = home(150, 640);
  assert.equal(g.parent(far), undefined);
  assert.ok(g.move(second, 330, 520));
  assert.equal(g.parent(far), second);
  const air = g.neighbors(far)[0];
  assert.ok(Math.abs(air.len - dist(far, second)) < 0.01);
  assert.ok(g.move(second, 1000, 640));
  assert.equal(g.parent(far), undefined, "out of reach again");
  assert.ok(reload(g));
});

test("the air stays inside a town, and leaves it only through the ISP", () => {
  const { g, router } = setup();
  const core = g.add("isp", 960, 600, null, true);
  assert.ok(g.connect(core, router));
  const area = g.openRegion();
  const isp = g.add("isp", area.x - 200, area.y + 60, null, true),
    tower = g.add("radio", area.x, area.y - 120, null, true),
    h = g.add("home", area.x + 60, area.y + 100, "toy", true);
  assert.ok(hw.pairError(tower, router));
  assert.ok(g.connect(tower, isp));
  assert.equal(g.parent(h), tower);
  assert.equal(g.route(h), null, "a station is not a way out of town");
  assert.ok(g.connect(isp, core));
  assert.deepEqual(g.stops(h, g.route(h).route).map((n) => n.kind), ["home", "radio", "isp", "isp", "router", "santa"]);
  const olt = g.add("olt", area.x + 220, area.y - 220, null, true);
  assert.ok(g.remove(g.uplink(tower)));
  assert.ok(g.connect(olt, isp) && g.connect(tower, olt));
  assert.equal(g.uplink(tower).medium, "fiber");
  assert.ok(g.route(h));
  assert.ok(reload(g));
});

test("made-up air in a save is refused", () => {
  const { g, site, router, home } = setup();
  home(700, 90);
  g.wire(site, router);
  assert.ok(reload(g));
  for (const key of ["spent", "level", "medium", "missing", "range", "time"]) {
    const state = snapshot(g),
      tower = state.nodes.find((n) => n.id === site.id),
      e = state.links.find((l) => l.medium === "radio");
    if (key === "missing") state.links = state.links.filter((l) => l.medium === "radio" || ![l.a, l.b].includes(site.id));
    else if (key === "range") {
      const h = state.nodes.find((n) => n.id === (e.a === site.id ? e.b : e.a)),
        end = e.a === h.id ? e.path[0] : e.path[1];
      h.x = end.x = 90;
      h.y = end.y = 700;
      e.len = Math.hypot(h.x - site.x, h.y - site.y);
    } else if (key === "time") tower.airUntil = state.time + 20;
    else e[key] = key === "medium" ? "fiber" : 1;
    assert.equal(restore(state), null, key);
  }
});

const works = (g, n) => {
  g.s.points += 1000;
  while (g.s.works < n) assert.ok(g.buyWorks());
};

test("automatic wiring plugs a new part into the nearest one that leads to a Santa", () => {
  const g = fresh(true);
  const [, router, start] = g.s.nodes;
  g.wire(start, router);
  const site = g.add("radio", 600, 230, null, true);
  assert.deepEqual(g.autoConnect(site), [], "not before the research");
  works(g, 1);
  g.s.autoWire = false;
  assert.deepEqual(g.autoConnect(site), [], "and only while it is switched on");
  g.s.autoWire = true;
  const useless = g.add("router", 740, 160, null, true);
  assert.ok(!g.reaches(useless) && dist(useless, site) < dist(router, site));
  const plan = g.autoPlan({ id: 0, kind: "radio", level: 0, region: 0, x: 600, y: 230 });
  assert.deepEqual([plan.peers, plan.price], [[router], COST.link]);
  const [line] = g.autoConnect(site);
  assert.ok(line && g.uplink(site) === line && g.route(start));
  assert.deepEqual(g.autoConnect(site), [], "one line is enough");
  // Each kind asks for its own neighbour.
  const santa = g.add("santa", 420, 600, "game", true),
    dns = g.add("dns", 740, 600, null, true),
    isp = g.add("isp", 960, 560, null, true);
  for (const n of [santa, dns, isp]) {
    g.autoConnect(n);
    assert.equal(g.parent(n), router, n.kind);
  }
  const area = g.openRegion();
  const other = g.add("isp", area.x, area.y, null, true);
  g.autoConnect(other);
  assert.equal(g.parent(other), isp);
  const olt = g.add("olt", area.x + 200, area.y, null, true),
    tower = g.add("radio", area.x, area.y - 200, null, true);
  g.autoConnect(olt);
  g.autoConnect(tower);
  assert.equal(g.parent(olt), other);
  assert.equal(g.parent(tower), other);
  assert.ok(reload(g));
  // Nothing to plug into: the part simply stays without a line.
  const lonely = g.openRegion();
  const alone = g.add("radio", lonely.x, lonely.y, null, true);
  assert.deepEqual(g.autoConnect(alone), []);
});

test("one drop builds the station at the same place of every chosen town", () => {
  const g = fresh(true);
  g.wire(g.homes()[0], g.s.nodes[1]);
  works(g, 1);
  g.s.sandbox = false;
  g.s.discovered.radio = true;
  const core = g.add("isp", 900, 600, null, true);
  g.connect(core, g.s.nodes[1], undefined, true);
  const isps = [core];
  for (let i = 0; i < 4; i++) {
    const a = g.openRegion();
    isps.push(g.add("isp", a.x - 330, a.y + 190, null, true));
  }
  // The four maps of the issue, and a fifth that is not selected.
  g.s.points = 1000;
  const plan = g.bulkPlan("radio", [0, 1, 2, 3], 0, -160);
  assert.equal(plan.ready.length, 4);
  assert.equal(plan.price, 4 * (COST.radio + COST.link));
  assert.deepEqual(plan.sites.map((v) => v.peers[0]), [g.s.nodes[1], ...isps.slice(1, 4)], "each looks in its own town");
  const built = g.buildBulk(plan);
  assert.equal(g.s.points, 1000 - plan.price);
  assert.deepEqual(built.map((n) => n.region), [0, 1, 2, 3]);
  for (const n of built) {
    const a = g.areas()[n.region];
    assert.deepEqual([n.x - a.x, n.y - a.y], [0, -160]);
    assert.equal(g.nodes.get([g.uplink(n).a, g.uplink(n).b].find((id) => id !== n.id)).region, n.region);
  }
  assert.ok(!g.s.nodes.some((n) => n.kind === "radio" && n.region === 4));
  assert.ok(reload(g));
  // A spot that is taken in one town does not stop the others.
  g.remove(built[2]);
  const second = g.bulkPlan("radio", [1, 2], 0, -160);
  assert.deepEqual(second.sites.map((v) => !!v.error), [true, false]);
  assert.equal(second.price, COST.radio + COST.link);
  g.s.points = second.price - 1;
  const poor = g.bulkPlan("radio", [1, 2], 0, -160);
  assert.ok(poor.short && poor.ready.length === 1);
  assert.deepEqual(g.buildBulk(poor), [], "never half of it for lack of money");
});

test("building over a house needs the research, and leaves nothing of it behind", () => {
  const g = night(fresh());
  g.start();
  g.wire(g.homes()[0], g.s.nodes[1]);
  g.s.points = 2000;
  while (g.homes().length < 4) {
    g.spawn();
    g.wire(g.homes().at(-1), g.s.nodes[1]);
  }
  g.discover("radio");
  seconds(g, 9);
  const h = g.homes()[1],
    router = g.s.nodes[1];
  assert.match(g.coverPlan(h, "radio").error, /上書き建設/);
  assert.equal(g.cover(h, "radio"), null);
  works(g, 2);
  until(g, () => g.pending(h)?.phase === "travel");
  g.s.warningHome = h.id;
  const plan = g.coverPlan(h, "radio");
  assert.deepEqual([plan.error, plan.evict, plan.price], ["", true, COST.radio + MOVING_FEE]);
  assert.equal(plan.keep.length, 1, "its cable becomes the line of the station");
  const before = { points: g.s.points, rep: g.s.rep, lost: g.s.lost };
  const tower = g.cover(h, "radio");
  assert.deepEqual([tower.x, tower.y], [h.x, h.y]);
  assert.equal(g.s.points, before.points - plan.price);
  assert.deepEqual([g.s.rep, g.s.lost], [before.rep, before.lost], "a move is not a loss");
  assert.ok(!g.nodes.has(h.id) && !g.pending(h) && g.s.warningHome === 0);
  assert.equal(g.parent(tower), router);
  assert.ok(g.s.links.every((e) => g.nodes.has(e.a) && g.nodes.has(e.b)));
  assert.ok(g.s.traffic.some((row) => row.home === h.id), "the journal still tells what happened");
  const twin = reload(g);
  assert.ok(twin);
  seconds(g, 5);
  seconds(twin, 5);
  assert.deepEqual(snapshot(g), { ...snapshot(twin), events: snapshot(g).events });
  // The family comes back somewhere else in the same town.
  until(g, () => g.homes().length === 4, 60);
  assert.ok(g.homes().every((v) => v.region === 0));
  const back = g.homes().at(-1);
  assert.equal(g.parent(back), dist(back, tower) > hw.radioRange(tower) ? undefined : tower, "the station serves it when in reach");
});

test("the last house, a lesson and the very first town are left alone", () => {
  const g = fresh();
  g.wire(g.homes()[0], g.s.nodes[1]);
  g.s.works = 2;
  g.s.discovered.radio = true;
  assert.notEqual(g.coverPlan(g.homes()[0], "radio").error, "");
  night(g);
  g.s.points = 500;
  assert.match(g.coverPlan(g.homes()[0], "radio").error, /最後の家/);
});

test("a whole night of moving houses about never breaks a save", () => {
  const g = fresh();
  g.wire(g.homes()[0], g.s.nodes[1]);
  let evicted = 0;
  for (let second = 0; second < 320 && !g.s.ended; second++) {
    if (second % 3 === 0) expand(g);
    if (g.s.outside?.trial?.delivered !== undefined && second % 11 === 0) {
      g.s.works = 2;
      g.s.points += 150;
      const h = g.homes()[(second * 7) % g.homes().length];
      if (g.cover(h, second % 2 ? "radio" : "switch")) evicted++;
    }
    seconds(g, 1);
    if (g.s.gift) g.takeGift(g.s.gift[0]);
    g.s.events.length = 0;
    const twin = reload(g);
    assert.ok(twin, "second " + second);
    assert.ok(g.s.links.every((e) => g.nodes.has(e.a) && g.nodes.has(e.b)));
  }
  assert.ok(evicted > 6, "houses moved " + evicted);
  assert.ok(g.homes().length <= 12);
  assert.equal(WORKS.length, 2);
});
