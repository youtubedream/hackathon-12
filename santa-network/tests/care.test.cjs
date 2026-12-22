"use strict";
// Addresses, jams, raids and what the panels say about them.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Game, COST, DT, FLOOD_TIME, POOL, RESERVE, BLOCK, BLOCK_PRICE, fresh, restore } = require("../engine.js");
const { night } = require("./autoplay.cjs");
const Care = require("../care.js");

const copy = (g) => restore(JSON.parse(JSON.stringify(g.s)));
const run = (g, seconds, each) => {
  for (let i = 0; i < seconds / DT; i++) {
    g.tick();
    each?.(g);
    g.s.events.length = 0;
  }
};
const till = (g, done, limit = 90) => {
  for (let i = 0; i < limit / DT && !done(); i++) g.tick();
  assert.ok(done(), "in time");
};
const texts = (g) => g.s.ops.map((o) => Care.say(g, o).what);

// Two towns: Santa and a router in the first, a site in each, homes behind
// the second. The way between them is a line of its own.
function country(homes = 3, sandbox = false) {
  const g = sandbox ? fresh(true) : night(fresh());
  g.observer = Care.watch;
  g.s.nextHome = g.s.nextRisk = 1e6;
  g.s.nextHome = 1e6;
  g.s.risk = 1;
  g.s.points = 5000;
  g.s.business = 1;
  g.openRegion();
  const [santa, router, first] = g.s.nodes;
  if (!g.parent(first)) g.wire(first, router);
  const near = g.add("isp", 760, 620, null, true),
    far = g.add("isp", 1500, 420, null, true);
  assert.ok(near && far);
  far.level = 3;
  router.level = 2;
  assert.ok(g.connect(near, router));
  const trunk = g.connect(near, far);
  assert.ok(trunk);
  const list = [];
  const move = () => {
    const n = list.length,
      h = g.add("home", 1260 + (n % 6) * 105, 150 + Math.floor(n / 6) * 90 + (Math.floor(n / 6) > 1 ? 340 : 0), "toy", true);
    assert.ok(h, "a place for home " + n);
    assert.ok(g.connect(h, far), "a line for home " + n);
    list.push(h);
    return h;
  };
  for (let i = 0; i < homes; i++) move();
  g.leases();
  return { g, santa, router, first, near, far, trunk, list, move };
}

test("a site leases addresses, only new families wait when they run out, and one press serves them", () => {
  const { g, far, list, move } = country(3);
  // As in the example: eight in use, eight in reserve, two more move in.
  far.pool = 8;
  g.s.reserve = 8;
  for (let i = 0; i < 5; i++) move();
  g.leases();
  assert.deepEqual([g.addressUse(far).used, g.addressUse(far).free], [8, 0]);
  assert.equal(Care.faults(g).find((f) => f.code === "address").tone, "warn", "said before anybody has to wait");
  const late = [move(), move()];
  run(g, 12);
  assert.equal(g.addressUse(far).waiting.length, 2);
  assert.ok(list.slice(0, 8).every((h) => g.served(h)), "nobody loses what they have");
  assert.ok(g.s.delivered > 0 && late.every((h) => !g.served(h)));

  const fault = Care.faults(g).find((f) => f.code === "address");
  assert.deepEqual(fault.homes, late.map((h) => h.id));
  assert.match(fault.text, /2 軒が IP 待ち/);
  const [offer] = fault.offers;
  assert.equal(offer.cost, 0);
  assert.match(offer.effect, /8 → 16.*2 軒が開通/);
  const points = g.s.points;
  assert.ok(Care.perform(g, offer));
  assert.equal(g.s.points, points);
  assert.ok(late.every((h) => g.served(h)));
  run(g, 4);
  assert.ok(!g.s.faults.length);
  const said = texts(g).join("\n");
  assert.match(said, /使用中 8\/8・空き 0　2 軒が IP 待ち|使用中 8\/8・空き 0　1 軒が IP 待ち/);
  assert.match(said, /IP の配布枠 8 → 16/);
  assert.match(said, /DHCP　2 軒に割り当て　使用中 10\/16/);
  assert.match(said, /復旧　2 軒の配送テスト成功/);

  // Nothing is counted twice after a reload.
  const again = copy(g);
  again.observer = Care.watch;
  again.leases();
  assert.deepEqual([again.s.points, again.s.reserve, again.addressUse(again.nodes.get(far.id)).used], [g.s.points, 0, 10]);
  assert.equal(again.s.ops.length, g.s.ops.length, "loading writes nothing into the record");
});

test("nobody else moves in while a family waits for an address", () => {
  const { g, far } = country(11);
  far.pool = 10;
  g.revision++;
  assert.deepEqual([g.homes().length, g.held()], [12, "address"]);
  far.pool = 11;
  g.revision++;
  assert.equal(g.held(), "");
});

test("another cause that remains is named, and the houses do not count as mended", () => {
  const { g, far, trunk, move } = country(4);
  assert.equal(far.pool, POOL);
  const late = [move(), move()];
  run(g, 3);
  g.remove(trunk);
  assert.ok(Care.perform(g, Care.faults(g).find((f) => f.code === "address").offers[0]));
  run(g, 4);
  assert.ok(late.every((h) => g.hasAddress(h) && !g.served(h)));
  assert.ok(!texts(g).some((t) => /復旧/.test(t)));
  const left = Care.about(g, late[0]);
  assert.ok(left.length && left[0].code !== "address" && left[0].text);
});

test("an empty reserve is filled by buying a block, once, at the price that was shown", () => {
  const { g, far, move } = country(4);
  g.s.reserve = 0;
  move();
  const fault = Care.faults(g).find((f) => f.code === "address"),
    points = g.s.points;
  assert.deepEqual([fault.offers[0].label, fault.offers[0].cost], ["IP を調達して増強", BLOCK_PRICE]);
  g.s.points = BLOCK_PRICE - 1;
  assert.equal(g.growPool(far), 0, "not without the money");
  g.s.points = points;
  assert.ok(Care.perform(g, fault.offers[0]));
  assert.equal(g.s.points, points - BLOCK_PRICE);
  assert.deepEqual([far.pool, g.s.reserve, g.s.blocks], [POOL + 8, BLOCK - 8, 1]);
  g.remove(far);
  assert.equal(g.s.reserve, BLOCK, "a site that goes leaves its extra addresses");
});

test("a home behind a router of its town needs no address from a site", () => {
  const { g, first } = country(0);
  assert.equal(g.hasAddress(first), true);
  assert.equal(first.lease, undefined);
  assert.equal(g.s.reserve, RESERVE);
});

test("an address can be chosen, is refused with a reason, and goes back to automatic", () => {
  const { g, santa, list } = country(3);
  const [a, b] = list;
  assert.match(g.addressError(a, b.host), new RegExp("家 " + b.id));
  for (const wrong of [0, 1, 255, 1000, 2.5, NaN]) assert.ok(g.addressError(a, wrong), "refuses " + wrong);
  const links = g.s.links.length,
    points = g.s.points;
  assert.equal(g.setAddress(a, b.host), false);
  assert.ok(g.setAddress(a, 77));
  assert.match(g.address(a), /\.77$/);
  assert.deepEqual([g.s.links.length, g.s.points], [links, points], "changes no line and costs nothing");
  assert.ok(g.served(a));
  assert.equal(copy(g).nodes.get(a.id).host, 77);
  assert.ok(g.autoAddress(a));
  assert.ok(a.host >= 128 && !a.fixed);
  assert.ok(g.setAddress(santa, 9));
  run(g, 20);
  assert.ok(g.s.delivered > 0);
});

test("a queue on one side of a line is found with its direction, and is noted until it has gone", () => {
  const { g, near, far, trunk } = country(12);
  far.pool = 20;
  g.revision++;
  for (const e of g.s.links) if (e !== trunk) e.level = 3;
  for (const n of g.s.nodes) if (["router", "santa", "isp"].includes(n.kind)) n.level = 3;
  let jam;
  run(g, 60, () => (jam ||= Care.faults(g).find((f) => f.part === trunk.id && f.code === "line")));
  assert.ok(jam, "twelve houses are too many for one thin line");
  assert.ok([near.id, far.id].includes(jam.from));
  const [a, b] = Care.ends(g, trunk, jam.from);
  assert.equal(a.id, jam.from);
  assert.ok(jam.title.startsWith(Care.label(a) + " → " + Care.label(b)));
  assert.ok(jam.count > 0 && jam.homes.length > 0 && !jam.flood);
  const grow = jam.offers.find((o) => o.id === "upgrade");
  assert.equal(grow.part, trunk.id);
  while (trunk.level < 3) assert.ok(g.upgrade(trunk));
  run(g, 25);
  assert.ok(!g.s.jams.some((j) => j.part === trunk.id));
  const said = texts(g).join("\n");
  assert.match(said, /混雑　\d+件待ち[^]*混雑が解消/);
  assert.ok(copy(g));
});

test("letters that wait for Santa point at Santa, never at the empty line in front", () => {
  const { g, santa, trunk } = country(12);
  for (const n of [...g.s.links, ...g.s.nodes]) if (n.kind !== "home" && n !== santa) n.level = 3;
  g.s.nodes.filter((n) => n.kind === "isp").forEach((n) => (n.pool = 20));
  g.revision++;
  let queue;
  run(g, 60, () => {
    queue ||= Care.faults(g).find((f) => f.code === "queue" && f.part === santa.id);
    assert.ok(!Care.faults(g).some((f) => f.part === trunk.id));
  });
  assert.ok(queue, "one slow Santa for thirteen houses");
  assert.equal(queue.offers[0].part, santa.id);
  assert.ok(!queue.offers.some((o) => g.links.has(o.part)));
});

test("a line can be put on standby when there is another way, and only then", () => {
  const { g, near, far, trunk, list } = country(3);
  assert.equal(g.detour(trunk), false);
  assert.equal(g.setStandby(trunk, true), false, "it is the only way");
  const third = g.add("isp", 1150, 700, null, true);
  for (const n of [near, far]) assert.equal(g.connectError(third, n), "");
  assert.ok(g.connect(third, near) && g.connect(third, far));
  g.s.routing = 1;
  g.revision++;
  assert.ok(g.pathOf(list[0]).route.length);
  const used = g.pathOf(list[0]).route.includes(trunk.id) ? trunk : g.neighbors(third).find((e) => [e.a, e.b].includes(far.id));
  assert.ok(g.setStandby(used, true));
  assert.ok(!g.pathOf(list[0]).route.includes(used.id));
  const again = copy(g);
  assert.equal(again.links.get(used.id).standby, true);
  // It still carries letters when the other way is gone.
  const other = [trunk, ...g.neighbors(third)].find((e) => e !== used && [e.a, e.b].includes(far.id));
  g.remove(other);
  assert.ok(list.every((h) => g.served(h)));
  assert.ok(g.setStandby(used, false));
});

function raid(risk, prepare) {
  const world = country(3);
  const { g } = world;
  prepare?.(world);
  run(g, 5);
  g.s.risk = risk;
  g.s.nextRisk = g.s.time + 14.5;
  run(g, 1);
  return world;
}
test("whether a raid does harm depends on the network, not on the clock", () => {
  // A letter that nobody protects is read, a protected one is not.
  const open = raid(1);
  assert.equal(open.g.alarm().phase, "coming");
  run(open.g, 40);
  assert.deepEqual([open.g.s.leaks, open.g.s.incidents, open.g.s.blocked], [1, 1, 0]);
  assert.ok(open.g.s.rep < 100);
  const safe = raid(1, ({ g }) => (g.s.security = 2));
  assert.equal(safe.g.alarm(), null, "nothing to react to");
  run(safe.g, 40);
  assert.deepEqual([safe.g.s.leaks, safe.g.s.incidents, safe.g.s.blocked, safe.g.s.rep], [0, 0, 1, 100]);
  assert.ok(texts(safe.g).some((t) => t.startsWith("防御成功")));
  // Nobody writes while the spy listens, so there is nothing to steal.
  const quiet = raid(1);
  run(quiet.g, 13);
  for (const h of quiet.g.homes()) h.ready = 1e6;
  quiet.g.s.orders = [];
  run(quiet.g, 30);
  assert.deepEqual([quiet.g.s.leaks, quiet.g.s.incidents, quiet.g.s.blocked, quiet.g.s.rep], [0, 0, 1, 100]);
});

test("the same flood delays a thin network and not a strong one", () => {
  const strong = raid(0, ({ g }) => {
    for (const n of [...g.s.links, ...g.s.nodes]) if (n.kind !== "home") n.level = 3;
    g.revision++;
  });
  run(strong.g, 40);
  assert.deepEqual([strong.g.s.raids, strong.g.s.incidents, strong.g.s.blocked], [1, 0, 1]);
  assert.equal(strong.g.s.jams.length, 0);
  assert.ok(strong.g.s.rejected > 0 || strong.g.s.junkId > 1, "the junk did come");
});

test("the alarm runs from the warning to the end and says when deliveries are back", () => {
  const { g } = raid(0);
  const first = g.alarm();
  assert.equal(first.phase, "coming");
  assert.ok(first.flood && first.until > g.s.time);
  const phases = [];
  const start = g.s.time;
  let calm = null;
  for (let i = 0; i < 90 / DT; i++) {
    g.tick();
    calm ||= g.s.events.find((e) => e.type === "calm");
    g.s.events.length = 0;
    const a = g.alarm();
    if ((a?.phase || "") !== phases.at(-1)?.[0]) phases.push([a?.phase || "", g.s.time - start]);
  }
  assert.deepEqual(phases.map(([p]) => p).slice(0, 3), ["coming", "now", "after"]);
  const [, now, after] = phases;
  assert.ok(Math.abs(after[1] - now[1] - FLOOD_TIME) < 0.2);
  assert.ok(calm, "the last word is that letters arrive again");
  assert.equal(g.s.raids, g.s.incidents + g.s.blocked);
});

test("the suggested firewall holds back the whole flood, whichever Santa the letters go to", () => {
  const { g } = raid(0, ({ g, router }) => {
    // Two more Santas behind the same router, and a firewall that is no help.
    g.s.discovered.firewall = true;
    for (const [x, y] of [[260, 620], [420, 700]]) {
      const n = g.add("santa", x, y, "toy", true);
      assert.ok(n && g.connect(n, router));
    }
    assert.ok(g.add("firewall", 900, 180, null, true));
  });
  const alarm = g.alarm(),
    edge = alarm.edge;
  assert.equal(g.links.get(edge).a === alarm.home || g.links.get(edge).b === alarm.home, true, "it comes in by the line of the house");
  const fault = Care.faults(g).find((f) => f.alarm);
  assert.ok(Care.about(g, g.links.get(edge)).includes(fault), "the line says so as well");
  const offer = fault.offers.find((o) => o.id === "wall");
  const points = g.s.points;
  assert.ok(Care.perform(g, offer));
  assert.equal(points - g.s.points, offer.cost);
  run(g, 40, () => assert.ok(!g.s.attack || g.s.attack.status === "blocked"));
  assert.deepEqual([g.s.raids, g.s.incidents, g.s.blocked, g.s.rep], [1, 0, 1, 100]);
});

test("a listener stays on the line that was announced", () => {
  const { g } = raid(1);
  const { edge } = g.alarm();
  run(g, 12, () => assert.equal(g.alarm()?.edge ?? edge, edge));
  till(g, () => g.s.attack);
  assert.equal(g.s.attack.edge, edge);
  assert.ok(copy(g));
});

test("the speed that is chosen during a raid changes nothing about it", () => {
  // The clock only runs slower: the rules see the same steps either way.
  const { g } = raid(0);
  const a = copy(g),
    b = copy(g);
  b.s.brisk = b.alarm().id;
  for (const world of [a, b]) run(world, 60);
  delete a.s.brisk;
  delete b.s.brisk;
  assert.equal(JSON.stringify(a.s), JSON.stringify(b.s));
});

test("the center offers one press for several places and never spends more than there is", () => {
  const { g, far, move } = country(4);
  g.s.business = 2;
  move();
  const lone = g.add("home", 1900, 700, "toy", true);
  assert.ok(lone && !g.parent(lone));
  assert.ok(g.hookPlan(lone));
  const { list, cost } = Care.plan(g);
  assert.ok(list.some((o) => o.id === "addresses") && list.some((o) => o.id === "hook"));
  const points = g.s.points;
  for (const o of list) assert.ok(Care.perform(g, o));
  assert.equal(points - g.s.points, cost);
  assert.ok(g.served(lone));
  g.s.points = COST.link;
  move();
  assert.ok(Care.plan(g).cost <= 0);
});

test("the record survives a reload with the open trouble, and a damaged one is refused", () => {
  const { g, trunk } = country(3);
  run(g, 3);
  g.remove(trunk);
  run(g, 4);
  assert.ok(g.s.faults.length);
  const again = copy(g);
  again.observer = Care.watch;
  assert.deepEqual(again.s.faults, g.s.faults);
  assert.equal(again.s.business, g.s.business);
  again.connect(again.s.nodes.find((n) => n.id === trunk.a), again.nodes.get(trunk.b));
  run(again, 4);
  assert.ok(texts(again).some((t) => t.startsWith("復旧")));
  for (const spoil of [(s) => (s.ops[0].type = "<b>"), (s) => (s.reserve = -1), (s) => (s.ops[0].code = "<img>"), (s) => (s.raids = "x")]) {
    const bad = JSON.parse(JSON.stringify(g.s));
    spoil(bad);
    assert.equal(restore(bad), null);
  }
});

test("saves from before keep every subscriber and start with the usual reserve", () => {
  const { g, list } = country(9);
  const old = JSON.parse(JSON.stringify(g.s));
  for (const k of ["reserve", "blocks", "jams", "faults", "ops", "raids", "brisk", "leaks", "wake"]) delete old[k];
  for (const n of old.nodes) for (const k of ["pool", "lease"]) delete n[k];
  const again = restore(old);
  again.leases();
  assert.ok(list.every((h) => again.hasAddress(again.nodes.get(h.id))));
  assert.equal(again.s.reserve, RESERVE);
  assert.ok(new Game(again.s));
});
