"use strict";
// From customer to provider, the ground under the cables, and light that is
// shared by eight houses.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const { fresh, restore, hw, devices, BUSINESS, OWN_AS, DT, COST, dist, region } = E;
const { inspect } = require("../diagnostics.js");
const Guide = require("../guide.js");
const Units = require("../units.js");
const { expand, night } = require("./autoplay.cjs");

const copy = (g) => restore(JSON.parse(JSON.stringify(g.s)));
const pass = (g, seconds) => {
  for (let i = 0; i < seconds / DT; i++) g.tick();
};
// A town played with ordinary purchases until the given moment.
function town(until, seed = 7) {
  const g = fresh(false, seed);
  g.connect(g.homes()[0], g.s.nodes.find((n) => n.kind === "router"));
  for (let second = 0; second < E.NIGHT + 120 && !until(g); second++) {
    if (second % 2 === 0) expand(g);
    pass(g, 1);
    g.s.events.length = 0;
  }
  assert.ok(until(g));
  return g;
}

test("a contract lends two sites, and only the research allows one's own", () => {
  const g = town((g) => g.s.outside?.trial?.delivered !== undefined);
  assert.equal(g.s.business, 0);
  const [near, far] = [g.nodes.get(g.s.outside.base), g.nodes.get(g.s.outside.local)];
  assert.equal(near.asIndex, far.asIndex, "both sites belong to the company of the contract");
  assert.notEqual(near.asIndex, OWN_AS);
  assert.ok(g.s.delivered > 0, "the first parcel out of town needs no research");
  g.s.points = 1000;
  assert.ok(!hw.allowed(g.s, "isp"), "signing alone does not unlock it");
  assert.match(g.placeError("isp", 900, 140), /ISPになる/);
  assert.equal(g.add("isp", 900, 140, null), null);
  assert.ok(g.unlocked("research"));
  const purse = g.s.points;
  assert.ok(g.buyBusiness());
  assert.equal(g.s.points, purse - BUSINESS[0][2]);
  assert.ok(hw.allowed(g.s, "isp"));
  const site = region(1);
  const spot = Guide.site(g, "isp", { x: site.x + 300, y: site.y + 200 }, 1);
  const own = g.add("isp", spot.x, spot.y, null);
  assert.ok(own, "it can be placed by hand at once");
  assert.equal(own.asIndex, OWN_AS);
  const again = copy(g);
  assert.ok(again && again.s.business === 1 && hw.allowed(again.s, "isp"));
  const spot2 = Guide.site(again, "isp", { x: site.x + 100, y: site.y - 250 }, 1);
  const second = again.add("isp", spot2.x, spot2.y, null);
  assert.equal(second.asIndex, own.asIndex, "every further site belongs to the same company");
  assert.ok(copy(again));
});
test("the third town asks for the research first, and waits without complaint", () => {
  const g = town((g) => g.s.regions === 3 && g.homes().length === 9);
  if (g.s.business) g.s.business = 0;
  for (const n of g.s.nodes.filter((n) => n.kind === "isp" && n.region === 2)) g.remove(n);
  const home = g.homes().find((h) => h.region === 2);
  assert.ok(g.unserved(home));
  const problem = inspect(g, home).problem;
  assert.equal(problem.code, "provider");
  assert.equal(problem.tech, "business-0");
  assert.match(Guide.topic(g, "pop").say, /ISP になろう/);
  const rep = g.s.rep;
  for (const n of g.s.nodes) if (n.kind === "home" && n !== home) n.ready = 1e6;
  g.s.orders = [];
  g.s.nextRisk = 1e6;
  pass(g, 80);
  assert.equal(g.s.rep, rep);
  g.s.points = 1000;
  g.buyBusiness();
  const steps = [];
  for (let i = 0; i < 5; i++) {
    const a = Guide.topic(g, "pop");
    if (!a) break;
    steps.push(a.kind || a.wire.map((n) => n.kind).join("-"));
    if (a.kind) assert.ok(g.add(a.kind, a.spot.x, a.spot.y, null));
    else assert.ok(g.wire(...a.wire), g.wireError(...a.wire));
  }
  assert.deepEqual(steps, ["isp", "isp-isp", "home-isp"]);
  assert.ok(g.route(home));
});
test("sites from older towns keep their place, lines, level, company and letters on the way", () => {
  const g = town((g) => g.homes().length === 12);
  const old = JSON.parse(JSON.stringify(g.s));
  delete old.business;
  delete old.seed;
  for (const n of old.nodes) if (n.kind === "isp") n.asIndex = n.region;
  old.nodes.find((n) => n.kind === "isp").level = 2;
  const back = restore(old);
  assert.ok(back);
  assert.equal(back.s.business, 1, "whoever could build sites still can");
  for (const n of old.nodes.filter((v) => v.kind === "isp")) {
    const now = back.nodes.get(n.id);
    assert.deepEqual([now.x, now.y, now.level, now.asIndex], [n.x, n.y, n.level, n.region]);
    assert.equal(back.neighbors(now).length, old.links.filter((e) => e.a === n.id || e.b === n.id).length);
  }
  assert.equal(devices.isp.label, "PoP");
  assert.equal(Object.values(devices).filter((d) => /ISP|PoP/.test(d.label)).length, 1, "one entry for one kind of part");
  const before = back.s.delivered;
  pass(back, 40);
  assert.ok(back.s.delivered > before);
  assert.ok(copy(back));
});
test("a sandbox can hand a site to another company to try an exchange", () => {
  const g = fresh(true);
  const a = g.add("isp", 850, 200, null);
  assert.equal(a.asIndex, OWN_AS);
  assert.ok(g.setProvider(a, false));
  assert.notEqual(a.asIndex, OWN_AS);
  assert.ok(copy(g));
  assert.ok(g.setProvider(a, true));
  assert.equal(fresh().setProvider(a, false), false);
});

test("a splitter takes eight houses on one port of the OLT, and refuses the ninth", () => {
  const g = fresh(true);
  g.start();
  const at = region(0);
  const isp = g.add("isp", at.x - 350, at.y - 330, null, true),
    olt = g.add("olt", at.x - 100, at.y - 330, null, true),
    splitter = g.add("splitter", at.x + 150, at.y - 330, null, true);
  g.connect(isp, olt, undefined, true);
  assert.match(g.connectError(splitter, isp), /OLT と家の間/);
  assert.ok(g.connect(olt, splitter, undefined, true));
  const homes = Array.from({ length: 9 }, (_, i) => g.add("home", at.x - 400 + i * 105, at.y + 330, "toy", true));
  for (const h of homes.slice(0, 8)) assert.ok(g.connect(h, splitter, undefined, true));
  assert.match(g.wireError(homes[8], splitter), /8口まで/);
  assert.equal(g.neighbors(olt).length, 2, "one port towards the houses");
  assert.equal(E.service(splitter), 0);
  assert.equal(splitter.lan, undefined, "no address");
  assert.equal(g.upgrade(splitter), false, "glass cannot be made faster");
  assert.ok(copy(g));
});
test("houses behind a splitter share the light of one port, and a second port relieves them", () => {
  const share = (split) => {
    const g = night(fresh(true));
    g.start();
    g.s.nextHome = 1e6;
    const router = g.s.nodes[1];
    g.remove(g.neighbors(g.homes()[0])[0]);
    const isp = g.add("isp", 850, 520, null, true),
      olt = g.add("olt", 850, 660, null, true);
    const nets = Array.from({ length: split }, (_, i) => g.add("splitter", 700 - 200 * i, 700, null, true));
    g.connect(isp, router, undefined, true);
    g.connect(isp, olt, undefined, true);
    for (const n of nets) g.connect(olt, n, undefined, true);
    const homes = Array.from({ length: 8 }, (_, i) => g.add("home", 160 + i * 110, 90, "toy", true));
    homes.forEach((h, i) => assert.ok(g.connect(h, nets[i % split], undefined, true)));
    // Every letter at once, straight onto the shared fibre.
    const lines = nets.map((n) => g.neighbors(n).find((e) => g.nodes.get(E.other(e, n.id)) === olt));
    let most = 0;
    // Everything else has room to spare, so the shared fibre is what counts.
    for (let i = 0; i < 2; i++) g.add("santa", 380 + 200 * i, 560, "toy", true);
    for (const n of g.s.nodes.filter((n) => n.kind === "santa")) {
      n.level = 3;
      if (!g.neighbors(n).length) g.connect(n, router, undefined, true);
    }
    for (const n of [isp, router, olt]) n.level = 3;
    for (const e of g.s.links) if (!lines.includes(e) && !g.homes().some((h) => h.id === e.a || h.id === e.b)) e.level = 2;
    for (let i = 0; i < 40 / DT; i++) {
      g.tick();
      if (i % 200 === 0) for (const h of g.homes()) if (!g.pending(h)) h.ready = g.s.time;
      for (const e of lines) most = Math.max(most, g.passengers(e, e.a).length, g.passengers(e, e.b).length);
    }
    // How long the letters stood in front of the shared fibre.
    const waits = g.s.traffic
      .filter((e) => e.type === "delivered")
      .flatMap((e) => e.hops.filter((v) => (v.src === "splitter" && v.dest === "olt") || (v.src === "olt" && v.dest === "splitter")))
      .map((v) => v.wait);
    return { most, g, wait: waits.reduce((a, b) => a + b, 0) / waits.length };
  };
  const one = share(1),
    two = share(2);
  assert.ok(one.most <= 4, "never more on the port than it can carry");
  assert.ok(one.g.s.delivered > 0 && two.g.s.delivered > 0);
  assert.ok(one.wait > 0, "eight houses queue for one port");
  assert.ok(two.wait < one.wait, `two ports are faster than one (${two.wait} ms, ${one.wait} ms)`);
});
test("a splitter goes into a running fibre without losing the line when it does not fit", () => {
  const g = fresh(true);
  const isp = g.add("isp", 960, 160, null, true),
    olt = g.add("olt", 800, 160, null, true),
    h = g.add("home", 260, 160, "toy", true);
  g.connect(isp, olt, undefined, true);
  const line = g.connect(h, olt, undefined, true);
  line.level = 1;
  assert.equal(g.spliceTarget("splitter", { x: 520, y: 160 }), line);
  assert.equal(g.splice("splitter", line, 800, 175), null);
  assert.equal(g.links.get(line.id), line, "a refused place changes nothing");
  const n = g.splice("splitter", line, 520, 160);
  assert.ok(n);
  assert.deepEqual(g.stops(h, [g.neighbors(h)[0].id]).map((v) => v.kind), ["home", "splitter"]);
  assert.ok(g.neighbors(n).every((e) => e.medium === "fiber" && e.level === 1));
  const tower = g.add("radio", 420, 300, null, true);
  assert.equal(g.connectError(tower, n), "", "a base station can sit behind it as well");
});

// Two ends of the same length, on flat ground and over something.
test("a crossing of the river costs more than the same length on the flat, and says why", () => {
  const g = fresh(false, 12);
  g.nightfall();
  g.s.points = 500;
  const router = g.s.nodes[1];
  // The river runs somewhere else in every world: look on both of its sides.
  const free = [];
  for (let x = 160; x <= 1040; x += 40)
    for (let y = 110; y <= 690; y += 40)
      if (!g.placeError("home", x, y) && dist({ x, y }, router) > 120) free.push({ x, y });
  const crosses = (p) => g.groundwork(g.plan({ ...p, id: -1, kind: "router" }, router)).bridges;
  const house = (p) => g.add("home", p.x, p.y, "toy", true);
  const wet = house(free.find((p) => crosses(p) === 1));
  const dry = house(free.find((p) => !crosses(p) && dist(p, wet) > 150));
  const over = g.quote(wet, router),
    flat = g.quote(dry, router);
  assert.equal(flat.bridges, 0);
  assert.equal(flat.price, COST.link);
  assert.ok(over.bridges >= 1);
  assert.equal(over.price, over.base + over.extra);
  assert.ok(over.price > flat.price);
  const purse = g.s.points;
  g.quote(wet, router);
  assert.equal(g.s.points, purse, "looking costs nothing");
  const line = g.connect(wet, router);
  assert.equal(line.spent, over.price);
  assert.equal(purse - g.s.points, over.price);
  assert.ok(g.remove(line));
  assert.equal(g.s.points, purse);
  assert.equal(fresh().quote(router, dry).extra, 0, "towns from before stay flat");
});
test("a ridge hides a house at the same distance, and a station on top sees both", () => {
  for (const seed of [1, 12, 99, 500, 999]) {
    const g = fresh(true, seed);
    g.start();
    g.openRegion();
    const ridge = g.land(1).hills[0];
    // Across the narrow side of the ridge, and along it on this side.
    const out = { x: -Math.sin(ridge.turn), y: Math.cos(ridge.turn) },
      side = { x: Math.cos(ridge.turn), y: Math.sin(ridge.turn) };
    const at = (a, b) => ({ x: Math.round(ridge.x + out.x * a + side.x * b), y: Math.round(ridge.y + out.y * a + side.y * b) });
    const low = { id: 0, kind: "radio", level: 0, region: 1, ...at(-150, 0) };
    const behind = g.insertNode("home", at(150, 0).x, at(150, 0).y, "toy", 0),
      beside = g.insertNode("home", at(-150, 300).x, at(-150, 300).y, "toy", 0);
    assert.ok(Math.abs(dist(low, behind) - dist(low, beside)) < 3);
    assert.deepEqual(g.radioCandidates(low), [beside], "seed " + seed);
    assert.deepEqual(g.radioShade(low), [behind]);
    assert.deepEqual(g.radioSurvey(low), { homes: [beside], shade: [behind], full: 0 });
    const peak = g.obstruction(low, behind);
    assert.ok(peak.gap > 0 && peak.ground > peak.beam);
    assert.ok(Math.abs(dist(low, peak) + dist(peak, behind) - dist(low, behind)) < 1e-6, "the marker is on the actual ray");
    assert.equal(g.obstruction(low, beside), null);
    assert.deepEqual(g.radioSurvey(low, behind).shade, [], "a removed house is never counted");
    const high = { ...low, ...at(0, 0) };
    assert.ok(g.ground(high) > 90);
    assert.deepEqual(new Set(g.radioCandidates(high)), new Set([behind, beside]), "seed " + seed);
    // The same two answers on the network and in the delivery test.
    const tower = g.insertNode("radio", low.x, low.y, null, 0),
      pop = g.insertNode("isp", at(-300, 0).x, at(-300, 0).y, null, 0);
    assert.ok(g.connect(tower, pop, undefined, true));
    assert.equal(g.parent(beside), tower);
    assert.equal(g.parent(behind), undefined);
    assert.equal(inspect(g, behind).problem.code, "shade");
    g.move(tower, high.x, high.y);
    if (g.nodes.get(tower.id).x === high.x) assert.equal(g.parent(behind), tower, "moving it uphill is judged again");
    assert.ok(copy(g));
  }
});
test("a line over the ridge pays for the climb, and distance and price ignore the zoom", () => {
  const g = fresh(true, 12);
  g.start();
  g.openRegion();
  const ridge = g.land(1).hills[0];
  const across = [
    { x: ridge.x - Math.sin(ridge.turn) * -200, y: ridge.y + Math.cos(ridge.turn) * -200 },
    { x: ridge.x - Math.sin(ridge.turn) * 200, y: ridge.y + Math.cos(ridge.turn) * 200 },
  ];
  const markers = [];
  const work = g.groundwork(across, markers);
  assert.deepEqual(work, g.groundwork(across), "preview and construction follow one set of contours");
  assert.equal(Math.round(markers.filter((m) => m.kind === "steep").reduce((sum, m) => sum + dist(m.a, m.b), 0)), work.steep);
  assert.ok(work.steep > 60 && work.price > 0);
  const around = g.groundwork([across[0], { x: ridge.x + Math.cos(ridge.turn) * 420 - 0, y: ridge.y + Math.sin(ridge.turn) * 420 }, across[1]]);
  assert.ok(around.steep < work.steep, "the long way round is flatter");
  assert.deepEqual(fresh(true, 12).land(2), g.land(2), "the same seed, whatever was opened first");
  assert.notDeepEqual(fresh(true, 13).land(1), g.land(1));
});
test("placing the same station in several towns judges the ground of each", () => {
  const g = fresh(true, 12);
  g.start();
  g.openRegion();
  g.openRegion();
  g.s.works = 1;
  g.s.discovered.radio = true;
  for (const i of [1, 2]) {
    const a = region(i);
    for (const [dx, dy] of [[-300, -200], [330, 60], [-300, 220], [60, 300]])
      if (g.ground({ x: a.x + dx, y: a.y + dy }) < 30) g.insertNode("home", a.x + dx, a.y + dy, "toy", 0);
  }
  const plan = g.bulkPlan("radio", [1, 2], -120, 40);
  for (const site of plan.sites) {
    const shape = { id: 0, kind: "radio", level: 0, region: site.region, x: site.x, y: site.y };
    assert.deepEqual(site.homes, g.radioCandidates(shape));
    assert.deepEqual(site.shade, g.radioShade(shape));
  }
  assert.notDeepEqual(
    plan.sites.map((v) => v.homes.length),
    plan.sites.map(() => 0),
  );
});

test("presents per second come from what arrived, not from the purse or the pace", () => {
  const g = town((g) => g.homes().length === 12);
  const rate = g.pps();
  assert.equal(rate, g.s.recent.length / 30);
  g.s.points += 500;
  const spot = Guide.site(g, "santa", region(0));
  assert.ok(g.add("santa", spot.x, spot.y, "toy"));
  assert.equal(g.pps(), rate, "a purchase leaves it alone");
  const start = fresh();
  start.s.time = 12;
  start.s.recent = [3, 6, 9];
  assert.equal(start.pps(), 0.25, "at the beginning, over the time that has passed");
});
test("both units climb by thousands and come back down", () => {
  const shown = (n) => Units.pps(n);
  assert.deepEqual(
    [8, 999, 1000, 12500, 1e6, 12840000, 1e9, 1e12, 999, 0].map(shown),
    ["8 PPS", "999 PPS", "1 kPPS", "12.5 kPPS", "1 MPPS", "12.84 MPPS", "1 GPPS", "1 TPPS", "999 PPS", "0 PPS"],
  );
  assert.equal(shown(3e7 / 30), "1 MPPS");
  assert.equal(shown(999.9999), "1 kPPS", "never 1,000 PPS");
  assert.equal(Units.held(1999.999), "1.99k", "a balance never shows more than there is");
  assert.equal(Units.words(17530), "17.53k yen");
});
test("after sunrise the town keeps earning, without attacks and without an end", () => {
  const g = town((g) => g.s.cleared);
  assert.ok(g.calm);
  const { incidents, delivered, rep } = g.s;
  for (const n of g.s.nodes.filter((v) => v.kind === "santa")) g.remove(n);
  pass(g, 240);
  assert.equal(g.s.incidents, incidents);
  assert.equal(g.s.rep, rep);
  assert.ok(!g.s.ended && g.s.delivered >= delivered);
  assert.ok(copy(g));
});
