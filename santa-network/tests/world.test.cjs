const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../earth.js");
const W = require("../world.js");

const SEED = 5;
const run = (net, seconds) => {
  for (let i = 0; i < seconds / W.DT; i++) net.tick();
  return net;
};
const rich = (seed = SEED) => W.create(seed, { money: 1e12 });
const copy = (net) => {
  const next = W.restore(JSON.stringify(net.s));
  assert.ok(next, "the save can be opened again");
  next.counting = net.counting;
  return next;
};
const home = (net) => net.towns.filter((t) => t.country === 0 && !t.village && t.id);
function pop(net, t, full = true) {
  assert.ok(net.openPop(t));
  if (full) net.fillPop(t);
  return "p" + t;
}
function line(net, a, b, options) {
  const l = net.buildLine(net.plan(a, b, options));
  assert.ok(l, net.plan(a, b, options).error);
  return l;
}
// Two shores, their stations and backhauls, and a cable that is already in use.
function shore(net, t, i = 0) {
  const c = net.buildStation(net.planStation(net.earth.landings(net.towns[t])[i]));
  assert.ok(c);
  return "c" + c.id;
}
function lay(net, a, b, options) {
  const l = line(net, a, b, options);
  l.phase = "up";
  l.seen = true;
  net.s.ships.forEach((s) => (s.job = null));
  net.touch();
  return l;
}
function abroad(net = rich(), country = 2) {
  const from = home(net).find((t) => net.earth.landings(t).length > 1),
    to = net.towns[net.earth.countries[country].port];
  pop(net, from.id);
  const near = line(net, "p0", "p" + from.id, { tier: 5 });
  net.pop(from.id).ports = net.pop(0).ports = 30;
  pop(net, to.id);
  net.pop(to.id).ports = 30;
  const a = shore(net, from.id), b = shore(net, to.id);
  const h1 = line(net, "p" + from.id, a, { tier: 5 }), h2 = line(net, "p" + to.id, b, { tier: 5 });
  const sea = lay(net, a, b, { pairs: 4, tier: 4 });
  return { net, from: from.id, to: to.id, a, b, h1, h2, sea, near };
}
const bigSanta = (net) => {
  net.s.dcs[0].racks.forEach((r) => (r.gen = 5));
  net.s.dcs[0].grid = net.s.dcs[0].cool = 6;
  return net;
};

test("#68 a saved landing station on a narrow spit can still reach its own PoP", () => {
  const net = rich(928), t = net.towns[22];
  const shore = net.earth.landings(t)[1];
  assert.ok(!net.earth.dry([t, shore]), "the straight line crosses a bay");
  pop(net, t.id);
  const station = net.buildStation(net.planStation(shore));
  const key = "shore22", b = { ...shore, t: t.id }, a = { ...net.earth.landings(net.towns[8])[0], t: 8 };
  net.s.survey = { [key]: { a, b } };
  const resumed = copy(net), survey = resumed.crossing(key, [t.id]);
  assert.deepEqual(survey.b, b);
  const way = resumed.passage(key, survey, [0]);
  const haul = way.steps.find((step) => step.id === "haulB");
  assert.equal(haul.error, "");
  const before = resumed.s.money;
  assert.ok(haul.price > 0 && haul.go());
  assert.equal(before - resumed.s.money, haul.price);
  assert.equal(resumed.s.lines.at(-1).b, "c" + station.id);
  assert.ok(resumed.earth.dry(resumed.s.lines.at(-1).pts));
  assert.equal(resumed.earth.landRoute(t, a), null, "another continent still needs sea cable");
});

test("#68 the suggested crossing quotes the amount paid and does not block a second project", () => {
  const net = rich();
  let proposed = 0, delay = null;
  for (let i = 0; i < 60 && !delay; i++) {
    const goal = net.goal();
    if (goal.waitingFor) {
      delay = goal;
      break;
    }
    const { town, way } = goal;
    if (way.next) {
      const before = net.s.money;
      assert.ok(net.advance(way, town.id));
      if (way.next.id === "cable") {
        const cable = net.s.lines.at(-1);
        assert.equal(cable.kind, "sea");
        assert.equal(cable.pairs, 2);
        assert.equal(before - net.s.money, way.next.price);
        assert.equal(cable.phase, "wait");
        proposed++;
      }
    }
    run(net, 1);
  }
  assert.ok(proposed && delay);
  assert.equal(delay.way.next, null);
  const active = net.lines.get(delay.waitingFor);
  assert.equal(active.phase, "lay");
  const next = copy(net);
  assert.equal(next.goal().waitingFor, active.id);
  const manual = next.choices(delay.town.id).find((v) => v.kind === delay.way.kind && v.at === delay.way.at);
  assert.equal(manual.next.id, "stationA");
  assert.ok(next.advance(manual, delay.town.id), "a second build is still possible by hand");
  run(net, 100);
  assert.equal(active.phase, "up");
  assert.notEqual(net.goal()?.waitingFor, active.id, "opening the line re-evaluates the next landfall");
});

test("#37 the same seed builds the same world in any order, and it holds everybody", () => {
  const a = E.build(77), b = E.build(77);
  const facts = (w, list) => list.map((p) => [w.at(p), w.country(p), w.quake(p), w.shore(p)]);
  const places = Array.from({ length: 300 }, (_, i) => ({ lon: ((i * 137) % 360) - 180, lat: ((i * 53) % 140) - 70 }));
  assert.deepEqual(facts(a, places), facts(b, [...places].reverse()).reverse());
  assert.deepEqual(a.towns, b.towns);
  assert.notDeepEqual(a.towns, E.build(78).towns);
  assert.equal(a.towns.reduce((n, t) => n + t.households, 0), 262144);
});
test("#37 the edge of the map is not an edge", () => {
  const w = E.build(3);
  for (let lat = -80; lat < 80; lat += 4) assert.ok(Math.abs(w.at({ lon: 179.999, lat }) - w.at({ lon: -179.999, lat })) < 5);
});
test("#37 every seed offers a first neighbour over land and a way to every island", () => {
  // In 808 the neighbour's half of the first island was all sea.
  for (const seed of [1, 9, 23, 31, 808]) {
    const w = E.build(seed), h = w.towns[0];
    assert.ok(w.towns.every((t) => w.at(t) > 0), "nobody lives in the sea");
    const near = w.towns.filter((t) => t.country === 0 && t.id && !t.village);
    assert.ok(near.every((t) => w.landRoute(h, t)));
    assert.ok(Math.min(...near.map((t) => E.km(h, t))) < 450);
    for (const t of w.towns.filter((v) => v.village && !v.valley)) {
      assert.notEqual(w.mass(t), w.mass(h));
      assert.ok(w.landings(t).length, t.name + " has a beach");
    }
    assert.ok(new Set(w.countries.map((c) => c.zone)).size >= 5);
  }
});

test("#38 hills and rivers cost more and going around is measured as it runs", () => {
  const net = rich(), [a, b] = [net.towns[0], home(net)[0]];
  const p = net.planLand("p0", "p" + b.id);
  assert.equal(p.error, "");
  const long = net.planLand("p0", "p" + b.id, [{ lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 + 1.5 }]);
  assert.ok(long.km > p.km && long.ms > p.ms && long.parts.base > p.parts.base);
  const money = net.s.money;
  net.plan("p0", "p" + b.id);
  assert.equal(net.s.money, money, "looking is free");
  const valley = net.towns.find((t) => t.valley);
  const up = net.planLand("p0", "p" + valley.id);
  assert.ok(up.parts.hill > 0 && up.price > up.km * 2 * 1.2, "a mountain costs extra");
  const isle = net.towns.find((t) => t.village && !t.valley);
  assert.match(net.planLand("p0", "p" + isle.id).error, /海/);
});

test("#41 two towns of 80 through a door of 100 leave 60 waiting", () => {
  const flows = [{ need: 80, use: [["door", 1]] }, { need: 80, use: [["door", 1]] }];
  let sent = 0;
  const queue = [80, 80], acc = [0, 0];
  for (let i = 0; i < 4; i++) {
    const rates = W.share(flows.map((f, k) => ({ ...f, need: queue[k] })), new Map([["door", 25]]));
    rates.forEach((r, k) => {
      const n = Math.floor(r + acc[k] + 1e-9);
      acc[k] = r + acc[k] - n;
      queue[k] -= n;
      sent += n;
    });
  }
  assert.ok(sent <= 100 && sent >= 99);
  assert.equal(queue[0] + queue[1] + sent, 160);
});
test("#41 what one cannot use goes to the others, and no line carries more than it can", () => {
  const rates = W.share([{ need: 10, use: [["a", 1]] }, { need: 100, use: [["a", 1], ["b", 1]] }, { need: 100, use: [["b", 1]] }], new Map([["a", 60], ["b", 80]]));
  assert.ok(rates[0] + rates[1] <= 60.0001 && rates[1] + rates[2] <= 80.0001);
  assert.ok(rates[1] + rates[2] > 79.99);
});
test("#41 saving in the middle changes nothing", () => {
  const { net } = abroad();
  bigSanta(net);
  run(net, 20);
  const other = copy(net);
  run(net, 60);
  run(other, 30);
  const third = copy(other);
  run(third, 30);
  const facts = (n) => [n.s.delivered, Math.round(n.s.money), n.pending(), n.s.lost, n.s.act];
  assert.deepEqual(facts(third), facts(net));
});
test("#41 no order is lost or invented on the way", () => {
  const { net } = abroad();
  run(net, 45);
  net.s.lines[0].tier = 0;
  let before = net.pending().all + net.s.delivered + net.s.lost;
  const act = { ...net.s.act };
  net.order = () => {};
  run(net, 200);
  assert.ok(Object.keys(act).length > 1);
  assert.equal(net.s.delivered + net.s.lost + net.pending().all, before);
  assert.equal(net.pending().all, 0, "everything ends as delivered or given up");
});

test("#42 a splitter has eight places, and one port has one gigabit", () => {
  const net = rich(), t = home(net)[0].id;
  pop(net, t, false);
  line(net, "p0", "p" + t);
  net.pop(t).bng = 5;
  assert.equal(net.seats(t).pon, 8);
  assert.equal(net.connected(t), 8);
  assert.match(net.diagnose(t).text, /空き口がありません（8 世帯/);
  const wish = [{ need: 800, use: [["port", 1]] }, { need: 800, use: [["port", 1]] }];
  const one = W.share(wish, new Map([["port", 1000]]));
  assert.ok(one[0] + one[1] <= 1000);
  const two = W.share([{ need: 800, use: [["p1", 1]] }, { need: 800, use: [["p2", 1]] }], new Map([["p1", 1000], ["p2", 1000]]));
  assert.deepEqual(two, [800, 800]);
  const before = net.capacity("a" + t);
  net.upgradePop(t, "split");
  assert.equal(net.seats(t).pon, 32);
  assert.equal(net.capacity("a" + t), before, "more places on the same port do not add bandwidth");
  net.upgradePop(t, "pon");
  assert.equal(net.capacity("a" + t), before * 8);
});
test("#43 one company, several cities, one number", () => {
  const net = rich(), [a, b] = home(net);
  pop(net, a.id);
  assert.equal(net.reachable(a.id), false, "a building without a line reaches nobody");
  line(net, "p0", "p" + a.id);
  pop(net, b.id);
  line(net, "p" + a.id, "p" + b.id);
  net.compute();
  assert.deepEqual(net.routes.get(b.id + ":0").fwd.as, ["own"]);
  assert.equal(net.routes.get(b.id + ":0").fwd.nodes.length, 3);
});
test("#43 another network in the same city shares nothing without a contract", () => {
  const { net, to } = abroad();
  assert.equal(net.reachable(to), true, "our own place there works");
  const other = net.earth.countries[2].towns.find((t) => t !== to);
  assert.equal(net.reachable(other), false);
  assert.equal(net.diagnose(other).code, "deal");
});
test("#44 only the contract limit and access links constrain the ninth family", () => {
  const net = rich(), t = home(net)[0].id;
  pop(net, t, false);
  line(net, "p0", "p" + t);
  const p = net.pop(t);
  p.pon = 3;
  assert.equal(net.diagnose(t).code, "bng");
  assert.match(net.diagnose(t).text, /加入者枠が満員です（8 契約/);
  net.upgradePop(t, "bng");
  assert.equal(net.connected(t), 64);
  p.bng = 4;
  p.pool = 0;
  assert.equal(net.connected(t), net.towns[t].households, "a legacy IP field no longer caps service");
  assert.equal(net.upgradePop(t, "pool"), false);
  const resumed = copy(net);
  assert.equal(resumed.connected(t), net.connected(t), "a save does not take a place twice");
  assert.equal("pool" in resumed.pop(t), false);
  assert.deepEqual(resumed.seats(t), net.seats(t));
  assert.equal(resumed.s.money, net.s.money);
});

test("#45 the smaller sum wins, and a cut moves the traffic", () => {
  const net = bigSanta(rich()), [a, b] = home(net);
  net.pop(0).ports = 20;
  pop(net, a.id);
  pop(net, b.id);
  const direct = line(net, "p0", "p" + b.id, { tier: 5 }), one = line(net, "p0", "p" + a.id, { tier: 5 }), two = line(net, "p" + a.id, "p" + b.id, { tier: 5 });
  net.setWeight(direct.id, 10);
  net.setWeight(one.id, 3);
  net.setWeight(two.id, 4);
  const way = () => (net.compute(), net.routes.get(b.id + ":0").back?.lines.map(([id]) => id));
  assert.deepEqual(way(), [one.id, two.id]);
  net.setWeight(direct.id, 5);
  assert.deepEqual(way(), [direct.id]);
  direct.off = true;
  net.touch();
  assert.deepEqual(way(), [one.id, two.id]);
  two.off = true;
  net.touch();
  assert.equal(net.reachable(b.id), false);
});
test("#45 a line that dies is noticed, then the routes change", () => {
  const { net, a, b, to, sea } = abroad();
  bigSanta(net);
  const c = shore(net, home(net).find((t) => net.pop(t.id)).id, 1), d = shore(net, to, 1);
  line(net, "p" + home(net).find((t) => net.pop(t.id)).id, c);
  line(net, "p" + to, d);
  const spare = lay(net, c, d, { pairs: 4, tier: 0 });
  net.setWeight(spare.id, 60000);
  net.compute();
  assert.ok(net.routes.get(to + ":0").back.lines.some(([id]) => id === sea.id));
  net.breakLine(sea.id, 500, "船の錨");
  net.tick();
  assert.equal(net.reachable(to), false, "nobody knows yet");
  run(net, 3);
  assert.ok(net.routes.get(to + ":0").back.lines.some(([id]) => id === spare.id));
  assert.equal(net.reachable(to), true);
  assert.ok(net.s.log.some((l) => l.kind === "OSPF"));
  void [a, b];
});

const mapped = (net) => {
  const at = net.earth.exchanges[0];
  net.pop(0).ports = 20;
  if (!net.pop(at)) pop(net, at);
  net.pop(at).ports = 40;
  net.pop(at).edge = true;
  line(net, "p0", "p" + at, { tier: 5 });
  return at;
};
test("#46 cable, session, one side, both sides: four different states", () => {
  const net = rich(), at = mapped(net), t = net.earth.countries[1].towns[1];
  const d = net.sign("ix", "n1", at);
  assert.equal(net.diagnose(t).code, "session");
  net.setDeal(d.id, { session: true });
  assert.equal(net.diagnose(t).code, "none");
  net.setDeal(d.id, { out: 1 });
  assert.equal(net.diagnose(t).code, "in");
  assert.equal(net.reachable(t), false, "a letter that arrives is not a present");
  net.setDeal(d.id, { out: 0, in: true });
  assert.equal(net.diagnose(t).code, "out");
  net.setDeal(d.id, { out: 1 });
  assert.equal(net.diagnose(t).ok, true);
  assert.equal(net.reachable(t), true);
});
test("#46 the most specific range wins, and a path never contains the same network twice", () => {
  const r = (net, len, extra = {}) => ({ net, len, pref: 0, type: "peer", path: ["a", "b"], edge: { id: 1 }, ...extra });
  assert.equal(W.match([r("10.0.0.0", 8, { path: ["a"] }), r("10.1.0.0", 16)], "10.1.2.3").len, 16);
  assert.equal(W.match([r("10.0.0.0", 8), r("10.1.0.0", 16)], "10.2.0.1").len, 8);
  assert.equal(W.match([r("10.1.0.0", 16)], "11.0.0.1"), null);
  assert.equal(W.match([r("10.1.0.0", 16, { path: ["a", "b", "c"], edge: { id: 1 } }), r("10.1.0.0", 16, { edge: { id: 2 } })], "10.1.0.1").edge.id, 2);
  const ring = [{ id: 1, a: "x", b: "y", rel: "customer" }, { id: 2, a: "y", b: "z", rel: "customer" }, { id: 3, a: "z", b: "x", rel: "customer" }];
  const { best } = W.bgp("x", ring, () => 16);
  for (const v of best.values()) assert.equal(new Set(v.path).size, v.path.length);
});
test("#46 when the preferred route is withdrawn the other one takes over", () => {
  const net = rich(), at = mapped(net), t = net.earth.countries[1].towns[1];
  const peer = net.sign("ix", "n1", at), up = net.sign("transit", "k", at);
  for (const d of [peer, up]) net.setDeal(d.id, { session: true, out: 1, in: true });
  net.compute();
  assert.deepEqual(net.routes.get(t + ":0").fwd.as, ["n1", "own"]);
  net.setDeal(peer.id, { session: false });
  net.compute();
  assert.deepEqual(net.routes.get(t + ":0").fwd.as, ["n1", "k", "own"]);
  assert.equal(net.reachable(t), true);
  net.endDeal(up.id);
  assert.equal(net.reachable(t), false);
});
test("#47 meeting at an exchange is not an agreement, and a friend's friend stays unknown", () => {
  const { net, to } = abroad();
  net.pop(to).edge = true;
  net.pop(to).ports = 40;
  const n3 = net.earth.countries[3].towns[0], other = net.earth.countries[2].towns.find((t) => t !== to);
  assert.equal(net.reachable(other), false);
  const d = net.sign("direct", "n2", to);
  net.setDeal(d.id, { session: true, out: 1, in: true });
  assert.equal(net.reachable(other), true);
  assert.equal(net.reachable(n3), false, "n2 peers with n3, which is none of our business");
  const at = mapped(net), up = net.sign("transit", "k", at);
  net.setDeal(up.id, { session: true, out: 1, in: true });
  assert.equal(net.reachable(n3), true, "the carrier sells the way there");
});
test("#47 a broken peering falls back to transit, and an ended contract is not billed", () => {
  const net = bigSanta(rich()), at = mapped(net), t = net.earth.countries[1].towns[1];
  const peer = net.sign("ix", "n1", at), up = net.sign("transit", "k", at);
  for (const d of [peer, up]) net.setDeal(d.id, { session: true, out: 1, in: true });
  run(net, 30);
  const quiet = net.dealFee(up);
  net.setDeal(peer.id, { off: true });
  run(net, 30);
  assert.equal(net.reachable(t), true);
  assert.ok(net.dealFee(up) > quiet, "what moved over is billed there");
  net.endDeal(up.id);
  net.endDeal(peer.id);
  run(net, 2);
  assert.equal(net.s.fee, 0);
});

test("#48 a landing station stands on the coast and nowhere else", () => {
  const net = rich(), h = net.towns[0];
  const inland = net.earth.towns.find((t) => t.valley);
  assert.match(net.planStation(inland).error, /内陸/);
  assert.match(net.planStation({ lon: h.lon + 180, lat: -40 }).error, /海の上/);
  const ok = net.planStation(net.earth.landings(home(net).find((t) => net.earth.landings(t).length))[0]);
  assert.equal(ok.error, "");
  assert.ok(ok.price > 0 && Number.isFinite(ok.slope));
});
test("#48 without the backhaul the light in the sea helps nobody", () => {
  const { net, to, h2, sea } = abroad();
  assert.equal(net.reachable(to), true);
  net.removeLine(h2.id);
  assert.equal(net.alive(net.lines.get(sea.id)), true, "the cable itself is fine");
  assert.equal(net.reachable(to), false);
  assert.equal(net.diagnose(to).code, "haul");
  const back = line(net, "p" + to, "c" + net.s.stations[1].id, { tier: 0 });
  sea.tier = 0;
  net.compute();
  const use = net.use(net.routes.get(to + ":0"), to, 1).filter(([id]) => id[0] === "l");
  assert.equal(Math.min(...use.map(([id]) => net.capacity(id))), 10);
  sea.tier = 4;
  assert.equal(Math.min(...use.map(([id]) => net.capacity(id))), 10, "only the narrow end matters");
  void back;
});
test("#48 repeaters need power from the shore, short cables do not", () => {
  const { net, to, sea } = abroad();
  assert.ok(sea.repeaters > 0);
  net.s.stations.forEach((c) => (c.power = false));
  assert.equal(net.alive(net.lines.get(sea.id)), false);
  assert.equal(net.diagnose(to).code !== "ok", true);
  const short = net.lines.get(sea.id);
  short.repeaters = 0;
  assert.equal(net.alive(short), true);
});
test("#49 light needs 50 ms for 10,000 km whatever the capacity", () => {
  const { net, sea } = abroad();
  const l = net.lines.get(sea.id);
  l.km = 10000;
  l.tier = 0;
  const slow = net.lineDelay(l);
  l.tier = 3;
  assert.equal(net.lineDelay(l), slow);
  assert.ok(Math.abs(slow - 50) < 0.5);
});
test("#49 a cable may not cross land, and nobody uses it before it is tested", () => {
  const { net, a, to } = abroad();
  const c = net.earth.lands[0], over = net.planSea(a, net.s.stations[1] ? "c" + net.s.stations[1].id : a, [{ lon: c.lon, lat: c.lat }]);
  assert.match(over.error, /陸を横切って/);
  const w = rich(), from = home(w).find((t) => w.earth.landings(t).length > 1);
  pop(w, from.id);
  line(w, "p0", "p" + from.id);
  pop(w, to);
  const x = shore(w, from.id), y = shore(w, to);
  line(w, "p" + from.id, x);
  line(w, "p" + to, y);
  const l = line(w, x, y);
  run(w, 10);
  assert.equal(w.reachable(to), false);
  assert.equal(w.diagnose(to).code, "work");
  const mid = copy(w), laid = mid.lines.get(l.id).laid;
  assert.equal(laid, w.lines.get(l.id).laid, "work goes on where it stopped");
  let phases = new Set();
  for (let i = 0; i < 1200 && l.phase !== "up"; i++) run(w, 1), phases.add(l.phase);
  assert.deepEqual([...phases], ["lay", "test", "up"]);
  run(w, 2);
  assert.equal(w.reachable(to), true);
});
test("#49 a branch may break without taking the trunk along", () => {
  const { net, to, sea } = abroad();
  bigSanta(net);
  const isle = net.towns.find((t) => t.village && !t.valley);
  pop(net, isle.id);
  const c = shore(net, isle.id);
  line(net, "p" + isle.id, c);
  const mid = net.pointOn(sea, sea.km / 2), u = net.branch(sea.id, mid);
  assert.ok(u);
  assert.equal(net.reachable(to), true, "the two halves carry on");
  const arm = lay(net, "b" + u.id, c);
  assert.equal(net.reachable(isle.id), true);
  net.breakLine(arm.id, 100, "船の錨");
  run(net, 3);
  assert.equal(net.reachable(isle.id), false);
  assert.equal(net.reachable(to), true);
});

test("#50 one break, one station, one sea: three separate exercises", () => {
  const build = () => {
    const v = abroad();
    v.spare = lay(v.net, v.a, v.b, { pairs: 4, tier: 2 });
    return v;
  };
  const one = build();
  one.net.fault("anchor", one.sea.id);
  run(one.net, 4);
  assert.equal(one.net.reachable(one.to), true, "the second cable carries on");
  assert.equal(one.net.independent("p0", "p" + one.to).single.length, 2, "but both share their two stations");
  const two = build();
  two.net.fault("station", Number(two.a.slice(1)));
  run(two.net, 4);
  assert.equal(two.net.reachable(two.to), false);
  const three = build();
  three.net.earth.quake = ((old) => (p) => old(p) || E.km(p, three.net.pointOn(three.sea, three.sea.km / 2)) < 200)(three.net.earth.quake);
  three.net.fault("quake", three.sea.id);
  assert.equal(three.net.s.lines.filter((l) => l.cut).length, 2, "one earthquake takes both");
  assert.deepEqual(three.net.shares(three.spare).map((v) => v.why), ["同じ陸揚局"]);
});
test("#50 a narrow way around carries what it can and the rest waits", () => {
  const [sent] = W.share([{ need: 80, use: [["spare", 1]] }], new Map([["spare", 30]]));
  assert.equal(sent, 30);
});
test("#50 one ship mends one cable, and a save in between pays once", () => {
  const { net, a, b, sea, to } = abroad();
  const spare = lay(net, a, b, { pairs: 4, tier: 0 });
  net.fault("anchor", sea.id);
  net.fault("anchor", spare.id);
  run(net, 3);
  assert.equal(net.reachable(to), false, "only these places are cut off");
  assert.equal(net.reachable(0), true);
  const money = net.s.money;
  assert.equal(net.repair(sea.id), true);
  assert.equal(net.repair(sea.id), false);
  const paid = money - net.s.money;
  assert.equal(net.repair(spare.id), true);
  assert.equal(net.s.ships.filter((v) => v.job).length, 1, "there is only one ship");
  run(net, 4);
  const other = copy(net);
  assert.ok(paid > 0 && other.s.spent === net.s.spent);
  for (const n of [net, other]) for (let i = 0; i < 400 && n.s.lines.some((l) => l.cut); i++) run(n, 1);
  assert.equal(net.s.lines.some((l) => l.cut), false);
  assert.equal(net.s.t, other.s.t, "both were mended at the same moment");
  run(net, 3);
  assert.equal(net.reachable(to), true);
});

test("#51 an island without a cable is served through the sky, if the ground side works", () => {
  const net = bigSanta(rich()), at = mapped(net), isle = net.towns.find((t) => t.village && !t.valley);
  pop(net, isle.id);
  assert.match(net.planSat(isle.id, "leo").error, /地上局/);
  net.upgradePop(at, "gate");
  const low = net.buildSat(net.planSat(isle.id, "leo"));
  assert.ok(low);
  net.compute();
  assert.equal(net.reachable(isle.id), true);
  const near = net.routes.get(isle.id + ":0").back.ms;
  net.removeLine(low.id);
  net.buildSat(net.planSat(isle.id, "geo"));
  net.compute();
  assert.ok(net.routes.get(isle.id + ":0").back.ms > near + 200, "a higher orbit takes longer");
  net.s.lines.find((l) => l.kind === "land" && [l.a, l.b].includes("p" + at)).off = true;
  net.touch();
  assert.equal(net.reachable(isle.id), false, "a satellite in sight is not a route");
});
test("#51 mountains hide the geostationary orbit, and everybody shares the sky", () => {
  const net = rich(), at = mapped(net), valley = net.towns.find((t) => t.valley);
  net.upgradePop(at, "gate");
  pop(net, valley.id);
  assert.match(net.planSat(valley.id, "geo").error, /山/);
  assert.equal(net.planSat(valley.id, "leo").error, "");
  const l = net.buildSat(net.planSat(valley.id, "leo"));
  net.compute();
  assert.ok(net.use(net.routes.get(valley.id + ":0"), valley.id, 1).some(([id]) => id === "leo"));
  assert.ok(net.autoWeight(l) > 10000, "it stands by while a cable works");
});

const letters = (net, t, job, n, tag = 0) => (net.s.hold[t + ":" + job] ||= []).push([net.s.t, n, tag]);
const idle = (net) => {
  net.order = () => {};
  net.accidents = () => {};
  net.catalogue = () => {};
  return net;
};
test("#52 twelve letters take one Santa 24 seconds and two Santas 12", () => {
  for (const [racks, seconds] of [[1, 24], [2, 12]]) {
    const net = idle(W.create(SEED));
    // One worker instead of a rack of eight.
    net.s.dcs[0].racks = [...Array(racks)].map((_, i) => ({ id: 50 + i, job: "toy", gen: -1, q: 0, acc: 0, up: true, seen: true, wake: 0 }));
    net.touch();
    letters(net, 0, "toy", 12);
    let t = 0, made = null;
    while (made === null && t < 60) {
      net.tick();
      t += W.DT;
      if (Object.values(net.s.work).reduce((n, w) => n + W.count(w.make), 0) === 0) made = t;
    }
    assert.ok(Math.abs(made - seconds) <= 0.5, racks + " took " + made);
  }
});
test("#52 a server that stops is left out, and its letters are neither lost nor doubled", () => {
  const net = idle(W.create(SEED));
  net.s.dcs[0].grid = net.s.dcs[0].cool = 5;
  const [toy] = net.s.dcs[0].racks;
  net.s.dcs[0].racks.push({ ...toy, id: 60 });
  net.touch();
  letters(net, 0, "toy", 400);
  run(net, 3);
  toy.up = false;
  run(net, 5);
  assert.equal(toy.seen, false);
  assert.equal(toy.q, 0);
  const delivered = net.s.delivered;
  letters(net, 0, "toy", 40);
  run(net, 1);
  assert.equal(toy.q, 0, "new letters go to the other one");
  assert.ok(copy(net));
  net.expire = () => {};
  run(net, 200);
  assert.equal(net.s.delivered, 440);
  assert.ok(delivered < 440);
});
test("#52 more servers do not widen a full line", () => {
  const net = rich(), [a] = home(net).sort((x, y) => y.households - x.households);
  bigSanta(net);
  pop(net, a.id);
  const l = line(net, "p0", "p" + a.id, { tier: 0 });
  run(net, 60);
  const before = net.s.rate[a.id];
  net.addRack(0, "toy");
  net.addRack(0, "game");
  run(net, 40);
  assert.ok(net.s.rate[a.id] < before * 1.2);
  assert.ok(net.s.load["l" + l.id + "+"] > 0.9);
  assert.equal(net.narrow(a.id)?.code, "full");
});
test("#53 power alone does not help when the cooling is the limit", () => {
  const net = rich(), dc = net.s.dcs[0];
  dc.racks.forEach((r) => (r.gen = 3));
  dc.grid = 5;
  assert.equal(net.power(0).limit, "cool");
  const on = net.power(0).running.size;
  dc.grid = 8;
  assert.equal(net.power(0).running.size, on);
  dc.cool = 5;
  assert.equal(net.power(0).running.size, 3);
});
test("#53 thirty seconds of battery cover a generator that needs twenty, not one that needs forty", () => {
  for (const [start, gap] of [[20, 0], [40, 10]]) {
    const net = idle(W.create(SEED)), dc = net.s.dcs[0];
    dc.gen = start;
    net.fault("blackout", 0);
    dc.out = net.s.t + 80;
    let dark = 0;
    for (let i = 0; i < 75 / W.DT; i++) {
      net.tick();
      if (net.power(0).dark) dark += W.DT;
      if (i === 30) {
        const again = copy(net);
        assert.equal(again.s.dcs[0].battery, dc.battery);
        assert.equal(again.s.dcs[0].tank, dc.tank);
      }
    }
    assert.ok(Math.abs(dark - gap) <= 0.5, start + ": dark for " + dark);
    assert.ok(dc.tank < 240);
  }
});

test("#54 drawings travel once, and an old one is never used", () => {
  const { net, to } = abroad();
  bigSanta(net);
  idle(net);
  delete net.catalogue;
  net.s.edition = 1e9;
  net.openDC(to);
  net.openCache(to);
  assert.equal(net.source(to, "toy").from, 0, "nothing here yet");
  net.warm(to, "toy");
  const before = net.s.bytes.warm || 0;
  run(net, 20);
  assert.equal(net.fresh(to, "toy"), true);
  assert.equal(net.source(to, "toy").from, to);
  assert.equal(net.source(to, "special").from, to, "special wishes are not cached and not made here");
  assert.deepEqual(net.centres(to, "special"), [0]);
  assert.ok(Math.abs(net.s.bytes.warm - before - 1200) < 1);
  net.s.versions.toy++;
  assert.equal(net.fresh(to, "toy"), false);
  assert.equal(net.source(to, "toy").from, 0);
});
test("#54 of 256 letters 192 stay in the region and the special ones go home", () => {
  const { net, to } = abroad();
  bigSanta(net);
  idle(net);
  net.pop(to).edge = true;
  const d = net.sign("direct", "n2", to);
  net.setDeal(d.id, { session: true, out: 1, in: true });
  net.openDC(to);
  net.s.dcs[to].grid = net.s.dcs[to].cool = 6;
  net.s.caches[to] = { ttl: 48, hit: 0, miss: 0, items: { toy: { ver: 1, left: 0, until: 1e9 }, game: { ver: 1, left: 0, until: 1e9 } } };
  net.touch();
  const towns = net.earth.countries[2].towns;
  let made = { 0: 0, [to]: 0 };
  // Six towns stand in for the thirty-two, visited again and again.
  for (let i = 0; i < 32; i++) {
    const t = towns[i % towns.length];
    letters(net, t, "toy", 4);
    letters(net, t, "game", 2);
    letters(net, t, "special", 2);
  }
  net.tick();
  for (const [key, w] of Object.entries(net.s.work)) made[key.split(":")[2]] += W.count(w.make) + W.count(w.send) + W.count(w.fly);
  // The families next door to the data centre have theirs at once.
  made[to] += net.s.delivered;
  assert.deepEqual(made, { 0: 64, [to]: 192 });
  run(net, 30);
  assert.equal(net.s.delivered, 256);
  assert.equal(net.s.caches[to].hit, 192);
});

test("#55 nine o'clock comes eight hours later in the west", () => {
  assert.equal(W.hourOf(12, 9), 21);
  assert.equal(W.hourOf(20, 1), 21);
  assert.equal(W.written(18), 0);
  assert.ok(Math.abs(W.written(23) - 1) < 1e-12);
  const rate = (h) => W.written(h + 0.01) - W.written(h - 0.01);
  for (const h of [18.5, 19.5, 20.5, 21.5, 22.5]) assert.ok(rate(21) > rate(h));
});
test("#55 every family writes once, whatever the speed, the pause or the save", () => {
  const { net } = abroad();
  const e = net.begin({ trouble: [] });
  assert.equal(e.total, 262144 * W.PER_HOME);
  run(net, 60);
  const other = copy(net);
  while (!net.s.event.done) net.tick();
  for (let i = 0; !other.s.event.done; i++) other.tick();
  const end = net.s.event;
  assert.equal(end.ok + end.missed, end.total);
  assert.deepEqual(other.s.event.sent, end.sent);
  assert.equal(other.s.event.ok, end.ok);
  for (const [key, n] of Object.entries(end.plan)) assert.equal(end.sent[key], n, key);
  const zones = net.towns.map((t) => end.open[t.id]);
  assert.ok(Math.max(...zones) - Math.min(...zones) >= 16);
});
test("#55 a rehearsal leaves the real world alone", () => {
  const { net } = abroad();
  run(net, 20);
  const before = JSON.stringify(net.s);
  const warm = net.rehearse({ trouble: [], warm: true }), cold = net.rehearse({ trouble: [], warm: false });
  assert.deepEqual(warm.s.event.plan, cold.s.event.plan);
  for (const n of [warm, cold]) while (!n.s.event.done) n.tick();
  assert.equal(JSON.stringify(net.s), before);
  assert.ok(warm.s.event.top && Number.isFinite(cold.s.event.bytes.sea));
});
test("#56 99 percent means 990 of 1000, and the last family counts", () => {
  assert.equal(W.passed(990, 1000), true);
  assert.equal(W.passed(989, 1000), false);
  assert.equal(W.passed(2076180, 2097152), 2076180 / 2097152 >= 0.99);
  const net = rich(), t = home(net)[0];
  pop(net, t.id);
  line(net, "p0", "p" + t.id);
  const all = net.connected(0) + net.connected(t.id);
  assert.equal(all, 64 + t.households);
  net.neighbours(0, 11, 12);
  const c = net.coverage();
  assert.equal(c.on, all - 1);
  assert.equal(c.all, 262144);
  assert.equal(c.full, false);
  assert.equal(net.diagnose(0).code, "house");
});
test("#56 presents from the first town are counted once", () => {
  const net = W.create(SEED);
  net.neighbours(40, 12, 12);
  assert.equal(net.s.delivered, 0, "what came before the world is not counted again");
  net.neighbours(43, 12, 12);
  net.neighbours(43, 12, 12);
  assert.equal(net.s.delivered, 3);
});
test("#57 our own points of presence wait for the company", () => {
  const net = W.create(SEED, { money: 1e6, isp: false }), t = home(net)[0].id;
  assert.match(net.popError(t), /ISPになる/);
  assert.equal(net.openPop(t), false);
  net.s.isp = true;
  assert.equal(net.openPop(t), true);
  assert.equal(copy(net).s.isp, true);
});
test("#36 a broken way is named by the part that broke", () => {
  const { net, to, sea, a, h2 } = abroad();
  run(net, 3);
  assert.equal(net.diagnose(to).ok, true);
  sea.off = true;
  net.touch();
  run(net, 4);
  assert.deepEqual([net.diagnose(to).code, net.diagnose(to).fix.line], ["off", sea.id]);
  sea.off = false;
  net.breakLine(sea.id, null, "船の錨");
  run(net, 4);
  assert.deepEqual([net.diagnose(to).code, net.diagnose(to).fix.line], ["cut", sea.id]);
  sea.cut = null;
  net.stations.get(Number(a.slice(1))).up = false;
  net.stations.get(Number(a.slice(1))).back = 1e9;
  net.touch();
  run(net, 4);
  assert.equal(net.diagnose(to).code, "power");
  net.stations.get(Number(a.slice(1))).up = true;
  net.removeLine(h2.id);
  run(net, 4);
  assert.equal(net.diagnose(to).code, "haul", "the light in the sea is fine, the way into town is missing");
  // The workshop's side of it.
  net.s.dcs[0].racks = net.s.dcs[0].racks.filter((r) => r.job !== "special");
  net.touch();
  assert.equal(net.diagnose(0).code, "santa");
});
test("#39 research opens by what has been built, and the next step is always known", () => {
  const net = rich();
  const open = () => net.gates().filter((g) => g.open).map((g) => g.id);
  assert.deepEqual(open(), []);
  assert.equal(net.buyTech("bulk"), false, "money alone does not open it");
  for (const t of home(net).slice(0, 3)) pop(net, t.id);
  assert.ok(open().includes("bulk"));
  assert.ok(net.gates().every((g) => g.need.every((n) => n.text && n.goal > 0)));
  assert.ok(net.buyTech("bulk"));
  assert.equal(net.buyTech("bulk"), false, "and is bought once");
});
test("#39 a town of hundreds is opened with one press, not house by house", () => {
  const net = rich(), t = net.goal().town;
  assert.ok(t.households >= 100);
  let presses = 0;
  while (net.goal().town === t && presses < 9) presses += net.advance(net.goal().way, t.id) ? 1 : 9;
  while (net.seats(t.id).bng < t.households && presses < 9) presses += net.remedy({ ok: false, t: t.id, code: "pon", fix: { node: "p" + t.id } }).go() ? 1 : 9;
  assert.ok(presses <= 5, "took " + presses);
  assert.ok(Math.min(net.seats(t.id).pon, net.seats(t.id).bng) >= t.households);
});
test("#53 the cure for a slow workshop brings its own power and cooling", () => {
  const net = rich();
  net.s.act[0] = 64;
  for (let i = 0; i < 12; i++) {
    const cure = net.remedy({ ok: true, t: 0, code: "make", fix: { dc: 0, job: "toy" } });
    if (!cure) break;
    assert.ok(cure.go());
    assert.equal(net.power(0).limit, "", "nothing has to stop after step " + i);
  }
  assert.ok(net.s.dcs[0].racks.filter((r) => r.job === "toy").length > 1, "after the biggest rack comes another one");
});
test("#50 a region on one cable is found, and the second way cures it", () => {
  const { net, to, sea } = abroad();
  run(net, 2);
  const weak = net.weak();
  assert.ok(weak.some((w) => w.node.line === sea.id && w.lost.includes(to)));
  assert.equal(sea.phase, "up", "looking does not touch the network");
  assert.ok(net.reachable(to));
  for (let i = 0; i < 40; i++) {
    const step = net.detour()?.steps.find((v) => !v.done);
    if (step) assert.ok(!step.error && step.go(), step.text + step.error);
    else if (!net.detour()) break;
    run(net, 10);
  }
  assert.deepEqual(net.weak(), []);
  assert.equal(net.detour(), null);
  net.breakLine(sea.id, null, "船の錨");
  run(net, 4);
  assert.ok(net.reachable(to), "one break is no longer the end");
});
test("#55 what the night will ask for is known before, and one press covers it", () => {
  const { net } = abroad();
  for (const t of net.towns) if (net.reachable(t.id)) net.s.act[t.id] = net.serves(t.id);
  run(net, 2);
  const list = net.prepare().filter((v) => !v.stuck);
  assert.ok(list.some((v) => v.id === "0:toy") && list.every((v) => v.need > v.have && v.first > 0 && v.price >= v.first));
  assert.ok(net.equip() > 0);
  assert.deepEqual(net.prepare().filter((v) => !v.stuck), []);
});
test("#37 every place can be reached, also in worlds with narrow necks of land", () => {
  // These worlds once offered a line over a strait or a cable over a cape.
  for (const seed of [18, 55, 96, 102, 160]) {
    const net = rich(seed);
    let still = 0;
    for (let i = 0; i < 600 && net.goal() && still < 3; i++) {
      const { way, town } = net.goal();
      if (way.next && net.advance(way, town.id, true)) still = 0;
      else {
        still++;
        for (const l of net.s.lines) if (l.kind === "sea") l.phase = "up", l.seen = true;
        net.s.ships.forEach((v) => (v.job = null));
        net.touch();
      }
      run(net, 1);
    }
    assert.equal(net.goal(), null, "world " + seed + " stops at " + net.goal()?.town.name);
    for (const l of net.s.lines) if (l.kind === "sea") assert.equal(net.earth.aground(l.pts), null);
  }
});
test("a world that was edited by hand is refused", () => {
  const { net } = abroad();
  run(net, 20);
  for (const spoil of [(s) => (s.money = -1), (s) => (s.lines[0].a = "p49"), (s) => (s.lines[0].tier = 40), (s) => (s.dcs[0].racks[0].q += 3), (s) => (s.deals.push({ kind: "gift" })), (s) => (s.seed = 1.5), (s) => (s.nextId = 1)]) {
    const s = JSON.parse(JSON.stringify(net.s));
    spoil(s);
    assert.equal(W.restore(s), null, String(spoil));
  }
});

test("#63 a visible tree belongs to the same ground cell from any camera latitude and across the date line", () => {
  const E = require("../earth.js");
  let seen = 0;
  for (const j of [-655, 0, 415, 770]) {
    const band = E.treeBand(j);
    for (let i = -100; i < 100; i++) {
      const p = E.treeAt(i,j,9);
      if (p) seen++;
      assert.deepEqual(E.treeAt(i + band.count, j, 9), p);
      assert.deepEqual(E.treeAt(i - band.count, j, 9), p);
      if (p) assert.ok(Math.abs(p.lat - j * E.TREE_STEP) <= E.TREE_STEP);
    }
  }
  assert.ok(seen > 20);
});
