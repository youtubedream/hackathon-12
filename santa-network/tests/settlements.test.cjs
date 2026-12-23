"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const N = require("../engine.js");
const { fresh, restore, region, adjacent, tileAt, AREA_W, AREA_H } = N;
const reload = (g) => restore(JSON.parse(JSON.stringify(g.s)));

test("#63 #68 surveyed river villages and the rival footprint are stable and never place orders", () => {
  for (const seed of [1, 17, 88287, 51328212]) {
    const g = fresh(false, seed);
    const start = structuredClone(g.s);
    assert.equal(g.market.companies()[0].tiles.length, 12);
    assert.deepEqual(g.market.frontier(), [1, 3, 5, 7]);
    assert.equal(g.market.census().direct, 0);
    for (const tile of [1, 3, 5, 7, 14, 23, 87]) {
      const v = g.market.view(tile);
      assert.equal(v.index, -1);
      assert.ok(v.demand > 0 && v.population > v.households && v.roofs.length > 0);
      assert.ok(!g.inWater(v.first, "home") && !g.inWater(v.office, "isp"));
      assert.deepEqual(reload(g).market.survey(tile).first, v.first);
    }
    assert.deepEqual(start, g.s);
    assert.equal(g.homes().length, 1);
    assert.equal(g.s.rep, 100);
  }
  for (let i = 0; i < 5000; i++) {
    const p = region(i);
    assert.equal(tileAt((p.x - 600) / AREA_W, (p.y - 400) / AREA_H), i);
    assert.ok(adjacent(i).every((t) => adjacent(t).includes(i)));
  }
});

function four(seed = 12) {
  const g = fresh(true, seed);
  g.connect(g.homes()[0], g.s.nodes[1]);
  g.s.points = 1e6;
  g.s.routing = 2;
  g.s.sandbox = false;
  g.s.business = 1;
  g.s.security = 3;
  for (const k of ["build","specialization","olt","ix","isp","radio"]) g.s.discovered[k] = true;
  g.insertNode("santa", 330, 460, "game", 0);
  assert.ok(g.connect(g.s.nodes.at(-1), g.s.nodes[1], undefined, true));
  const root = g.insertNode("isp", 780, 530, null, 0);
  assert.ok(g.connect(root, g.s.nodes[1], undefined, true));
  for(let i = 1; i < 4; i++) {
    assert.equal(g.market.expansion(5).ok, false);
    g.openRegion();
  }
  return {g, root};
}
function grow(g, tile, from) {
  const plan = g.market.expansion(tile), start = g.s.points;
  assert.ok(plan.ok, plan.reasons.join());
  const h = g.market.expand(tile);
  assert.equal(g.s.points, start - plan.price);
  assert.deepEqual([h.x, h.y], [plan.position.x, plan.position.y]);
  const {office, terminal} = g.market.survey(tile);
  const pop = g.insertNode("isp", office.x, office.y, null, 0);
  const olt = g.insertNode("olt", terminal.x, terminal.y, null, 0);
  assert.ok(g.connect(from,pop,undefined,true));
  assert.ok(g.connect(pop,olt,undefined,true));
  assert.ok(g.connect(olt,h,undefined,true));
  assert.ok(g.served(h));
  assert.ok(g.market.commission(tile));
  assert.equal(g.market.view(tile).local,16);
  return pop;
}
function nine() {
  const { g, root } = four();
  let pop = root;
  for (const tile of [7, 8, 9, 10, 11]) pop = grow(g, tile, pop);
  assert.equal(g.s.regions, 9);
  return {g, root};
}

test("#66 any adjacent plot can be opened beyond four without filling older towns", () => {
  const {g,root}=four();
  assert.ok(!g.market.takeover("tt").ok && !g.market.acquire("tt"));
  assert.ok(!g.market.expand(88) && !g.market.expand(0));
  const price = g.market.expansion(5).price;
  g.s.points = price - 1;
  assert.equal(g.market.expansion(5).short, 1);
  assert.equal(g.market.expand(5),null);
  g.s.points = 1e6;
  let pop=grow(g,5,root);
  const home=g.homes().at(-1), drop=g.neighbors(home)[0];
  g.remove(drop);
  assert.equal(g.market.view(5).local,0);
  assert.ok(!g.market.rollout(5).ok);
  assert.ok(g.connect(home,g.s.nodes.at(-1),undefined,true));
  for (const tile of [6,7,8,9]) pop=grow(g,tile,pop);
  const before=g.market.census();
  const again=reload(g);
  assert.ok(again);
  assert.deepEqual(again.areas(),g.areas());
  assert.deepEqual(again.s.plots,[0,1,2,3,5,6,7,8,9]);
  assert.equal(again.market.census().direct,before.direct);
  assert.equal(again.s.delivered, g.s.delivered);
  assert.deepEqual(again.land(4),g.landAt(5));
  assert.equal(again.nextPlot(),4);
  assert.equal(again.openRegion().index,9);
  assert.ok(again.market.expand(10));
  assert.ok(reload(again));
});

test("#68 real IX, transfer of ownership, inherited assets and a return to independent construction", () => {
  const {g,root}=nine();
  const ix = g.insertNode("ix",720,695,null,0);
  assert.equal(g.market.peering("tt").ix, ix, "the old exchange can be wired automatically");
  const cable = g.connect(root,ix,undefined,true);
  assert.ok(cable);
  const before=g.market.census(), n=g.s.nodes.length;
  assert.ok(g.market.partner("tt"));
  const shared=g.market.census();
  assert.ok(shared.via > 0 && before.direct === shared.direct && g.s.nodes.length===n);
  assert.equal(shared.total,shared.direct + shared.via);
  assert.ok(!g.market.partner("tt"));
  g.remove(cable);
  assert.equal(g.market.census().via,0);
  assert.ok(g.connect(root,ix,undefined,true));
  assert.equal(g.market.census().via,shared.via);
  const offer=g.market.takeover("tt");
  assert.ok(offer.ok,offer.reasons.join());
  g.s.points=offer.price-1;
  assert.ok(!g.market.acquire("tt"));
  g.s.points=1e6;
  const wires=g.s.links.slice(), houses=g.homes().length;
  assert.ok(g.market.acquire("tt"));
  assert.equal(g.s.points,1e6-offer.price);
  assert.ok(wires.every((e)=>g.links.get(e.id)===e));
  assert.equal(g.homes().length,houses+offer.plan.length);
  const merged=g.market.census();
  assert.equal(merged.via,0);
  assert.equal(merged.direct,shared.total);
  assert.ok(!g.market.acquire("tt"));
  assert.ok(g.homes().every((h)=>g.served(h)));
  const again=reload(g);
  assert.ok(again);
  assert.equal(again.market.census().direct, merged.direct);
  assert.ok(again.market.expand(again.market.frontier()[0]));
  assert.ok(reload(again));
});

test("#66 saves with no plot list migrate, corrupt land ownership is rejected",()=>{
  const {g}=four();
  const old=structuredClone(g.s);
  delete old.plots; delete old.market;
  assert.deepEqual(restore(old).s.plots,[0,1,2,3]);
  for(const plots of [[0,1,2,2],[0,3,-1,1],[0,1,2,900],[1,2,3,0],null,[]]){
    const s=structuredClone(g.s); s.plots=plots;
    assert.equal(restore(s),null);
  }
});
const W = require("../world.js");
const { player } = require("./worldplay.cjs");
function linkWorld(g, net) {
  const report = g.market.report();
  net.neighbours(g.s.delivered, report.personal, g.homes().length, report);
}

test("#68 regional customers, IX payments and failures cross the boundary exactly once", () => {
  const { g, root } = nine(), net = W.create(12);
  const ix = g.insertNode("ix", 720, 695, null, 0);
  const cable = g.connect(root, ix, undefined, true);
  const direct = g.market.report().direct;
  linkWorld(g, net);
  assert.equal(net.coverage().on, direct);
  assert.equal(net.district(1).direct, direct - 64);
  assert.ok(g.market.partner("tt"));
  linkWorld(g, net);
  const expected = g.market.census().total;
  assert.equal(net.coverage().on, expected);
  const before = net.s.delivered;
  for (let i = 0; i < 90 / W.DT; i++) net.tick();
  assert.ok(net.s.exchangeEarned > 0 && net.s.delivered > before);
  const copy = W.restore(JSON.stringify(net.s));
  assert.ok(copy);
  assert.deepEqual(copy.coverage(), net.coverage());
  assert.equal(copy.s.delivered, net.s.delivered);
  assert.equal(copy.s.exchangeEarned, net.s.exchangeEarned);
  linkWorld(g, copy);
  assert.equal(copy.s.delivered, net.s.delivered);
  g.remove(cable);
  linkWorld(g, copy);
  assert.equal(copy.coverage().on, direct);
  assert.equal(copy.reachable(2), false);
  assert.equal(copy.connected(1), direct - 64);
  // Replacing a regional path with a national PoP does not add users.
  assert.ok(copy.openPop(1));
  assert.equal(copy.connected(1), direct - 64);
  const broken = JSON.parse(JSON.stringify(net.s));
  broken.regional.via = 4097;
  assert.equal(W.restore(broken), null);
});

test("#66 #68 access upgrades need a live optical path, then scale fourfold", () => {
  const { g } = nine(), town = g.market.view(7);
  assert.equal(town.tier, 1);
  assert.equal(town.local, 16);
  assert.ok(!g.market.rollout(7).ok);
  for (const next of [64, 256, 1024]) {
    const v = g.market.view(7), n = g.parent(v.access);
    n.level = v.tier;
    v.pop.level = v.tier - 1;
    g.revision++;
    const quote = g.market.rollout(7);
    assert.equal(quote.next, next);
    assert.ok(g.market.commission(7), quote.reasons.join());
    const opened = g.market.view(7);
    assert.ok(opened.population > v.population && opened.demand > v.demand);
    assert.equal(opened.local, next);
    assert.ok(reload(g));
  }
  assert.ok(!g.market.commission(7));
  assert.equal(g.market.view(7).sizeName, "都市");
  const link = g.neighbors(town.access)[0];
  g.remove(link);
  assert.equal(g.market.view(7).local, 0);
  assert.ok(g.connect(town.access, g.nodes.get(N.other(link, town.access.id)), undefined, true));
  assert.equal(g.market.view(7).local, 1024);
});

test("#66 #68 all 262,144 households are reachable via construction or after a takeover", () => {
  for (const take of [false, true]) {
    const { g } = nine();
    if (take) assert.ok(g.market.acquire("tt"));
    const restored = reload(g);
    assert.ok(restored);
    const net = W.create(g.s.seed, { money: 3500 });
    linkWorld(restored, net);
    const act = player(net);
    for (let sec = 0; sec < 2500 && !net.coverage().full; sec += 2) {
      for (let i = 0; i < 2 / W.DT; i++) net.tick();
      act();
    }
    assert.equal(net.coverage().on, 262144);
    assert.equal(net.coverage().open, net.towns.length);
    assert.deepEqual(W.restore(JSON.stringify(net.s)).coverage(), net.coverage());
    assert.equal("tt" in restored.s.market.bought, take);
  }
});

test("#69 IX is not a build tool, even in sandbox or with AUTO and all research", () => {
  for (const g of [four().g, fresh(true)]) {
    g.s.works = 2;
    g.s.discovered.ix = true;
    assert.equal(N.hw.allowed(g.s, "ix"), false);
    assert.ok(!g.buildOptions().includes("ix"));
    assert.equal(g.add("ix", 790, 680), null);
    const before = structuredClone(g.s);
    const plan = g.bulkPlan("ix", [0, 1], 240, 0);
    assert.equal(plan.ready.length, 0);
    assert.deepEqual(g.buildBulk(plan), []);
    assert.deepEqual(g.s, before);
  }
});

test("#69 quotes are side effect free, actionable and atomic if too poor or stale", () => {
  const { g, root } = four();
  const m = g.market, s = g.s;
  s.routing = 0;
  s.business = 0;
  const needs = m.peering("tt");
  assert.match(needs.reasons.join(), /BGP-4/);
  assert.match(needs.reasons.join(), /ISPになる/);
  assert.ok(!m.partner("tt"));
  s.routing = 2;
  s.business = 1;
  assert.match(m.peering("sk").reasons.join(), /Snowlink.*PoP/);
  assert.ok(!m.partner("sk"), "the first local connection must border the firm");
  const before = structuredClone(s);
  const quote = m.peering("tt");
  assert.deepEqual(s, before, "closing the quote needs no transaction or refund");
  assert.ok(quote.ok && quote.pop === root && quote.spot && !quote.ix);
  assert.deepEqual([quote.start, quote.line, quote.price], [160, 10, 170]);
  s.points = quote.price - 1;
  const poor = structuredClone(s);
  assert.equal(m.peering("tt").short, 1);
  assert.equal(m.partner("tt", quote.key), false);
  assert.deepEqual(s, poor);
  s.points = quote.price;
  const line = g.neighbors(root)[0];
  g.remove(line);
  assert.ok(!m.peering("tt").ok);
  assert.equal(m.peering("tt").pop, root, "the quote identifies the disconnected PoP");
  assert.ok(g.connect(root, s.nodes[1], undefined, true));
  g.insertNode("router", quote.spot.x, quote.spot.y, null, 0);
  const changed = structuredClone(s);
  assert.ok(!m.partner("tt", quote.key), "a changed construction site needs a fresh quote");
  assert.deepEqual(s, changed);
  const updated = m.peering("tt");
  assert.ok(updated.ok && updated.key !== quote.key);
  assert.ok(m.partner("tt", updated.key));
  assert.equal(s.points, 0);
});

test("#69 a full PoP must make room before a contract can be signed", () => {
  const { g, root } = four();
  const spare = N.portLimit(root) - g.usedPorts(root);
  const plugs = Array.from({ length: spare }, (_, i) => {
    const device = g.insertNode("switch", 200 + i * 110, 665, null, 0);
    return g.connect(root, device, undefined, true);
  });
  assert.ok(spare > 0 && plugs.every(Boolean));
  const before = structuredClone(g.s);
  const blocked = g.market.peering("tt");
  assert.ok(!blocked.ok && blocked.pop === root);
  assert.match(blocked.reasons.join(), /接続口/);
  assert.ok(!g.market.partner("tt"));
  assert.deepEqual(g.s, before);
  assert.ok(g.remove(plugs[0]));
  assert.ok(g.market.partner("tt"));
  assert.equal(g.usedPorts(root), N.portLimit(root));
});

test("#69 the first signature builds once, the second gets its own round trip over the same IX", () => {
  const { g, root } = four();
  const s = g.s, m = g.market;
  const own = g.neighbors(root)[0];
  const { total, direct } = m.census();
  const first = m.peering("tt");
  const [points, nodes, lines] = [s.points, s.nodes.length, s.links.length];
  assert.ok(m.partner("tt", first.key));
  const ix = g.nodes.get(s.market.peers.tt), c = m.census();
  assert.equal(ix.kind, "ix");
  assert.equal(g.usedPorts(ix), 2);
  assert.equal(s.nodes.length, nodes + 1);
  assert.equal(s.links.length, lines + 1);
  assert.equal(points - s.points, first.price);
  assert.equal(ix.spent + g.neighbors(ix)[0].spent, first.price);
  assert.equal(c.direct, direct);
  assert.equal(c.via, first.added);
  assert.equal(c.credit, first.credit);
  assert.equal(c.total, total + first.added);
  const [tt, sk] = c.firms;
  assert.ok(tt.live && !tt.acquired && tt.visitors > 0);
  assert.deepEqual(tt.circuit.request.slice(0, 3), ["tt", ix.id, root.id]);
  assert.equal(g.nodes.get(tt.circuit.request.at(-1)).kind, "santa");
  assert.deepEqual(tt.circuit.reply, tt.circuit.request.slice().reverse());
  assert.ok(sk.customers > 0 && !sk.live && !sk.circuit && !sk.visitors);
  assert.ok(!m.partner("tt"));
  const second = m.peering("sk");
  assert.ok(second.ok && second.shared && second.ix === ix && second.pop === root);
  assert.equal(second.price, 0);
  assert.ok(m.partner("sk", second.key));
  const both = m.census();
  assert.equal(both.total, c.total + second.added);
  assert.equal(both.credit, c.credit + second.credit);
  assert.deepEqual([s.nodes.length, s.links.length, s.points], [nodes + 1, lines + 1, points - first.price]);
  assert.ok(both.firms.every((f) => f.live && !f.acquired && f.circuit.line === tt.circuit.line));
  assert.deepEqual(s.market.peers, { tt: ix.id, sk: ix.id });
  assert.equal(g.usedPorts(ix), 3);
  const loaded = reload(g);
  assert.ok(loaded);
  assert.deepEqual(loaded.market.report(), m.report());
  assert.equal(loaded.s.points, s.points);
  assert.deepEqual(loaded.s.market, s.market);
  assert.ok(g.remove(own));
  assert.equal(m.census().total, direct, "local homes remain connected");
  assert.equal(m.census().credit, 0);
  assert.ok(m.census().firms.every((f) => !f.live && !f.circuit.reply.length));
  const repair = m.peering("tt");
  assert.ok(repair.offline && !repair.ok && repair.repair && repair.pop === root);
  assert.equal(repair.price, 0, "a cable still attached to the IX is not quoted a second time");
  assert.ok(!m.partner("tt"), "a physical fault does not sell another membership");
  const offline = reload(g);
  assert.equal(offline.market.census().via, 0);
  assert.ok(offline.connect(offline.nodes.get(root.id), offline.s.nodes[1], undefined, true));
  assert.deepEqual(offline.market.report(), loaded.market.report());
  assert.deepEqual(offline.s.market.peers, loaded.s.market.peers);
  assert.equal(offline.s.points, loaded.s.points);
});

test("#69 legacy contracts, manual IX and independent paths survive a reload", () => {
  const { g, root } = four();
  const east = g.insertNode("isp", 1480, 465, null, 0);
  const eastWire = g.connect(root, east, undefined, true);
  const westIX = g.insertNode("ix", 750, 690, null, 160);
  const eastIX = g.insertNode("ix", 1530, 690, null, 160);
  const westLine = g.connect(root, westIX);
  assert.ok(eastWire && westLine && g.connect(east, eastIX));
  g.s.market.peers = { tt: westIX.id, sk: eastIX.id };
  g.s.business = 2;
  const before = g.market.census();
  const copy = reload(g);
  assert.equal(copy.s.points, g.s.points);
  assert.equal(copy.s.nodes.length, g.s.nodes.length);
  assert.equal(copy.s.links.length, g.s.links.length);
  assert.deepEqual(copy.s.market.peers, g.s.market.peers);
  assert.deepEqual(copy.market.report(), g.market.report());
  assert.equal(copy.market.census().via, before.firms[0].visitors + before.firms[1].visitors);
  assert.ok(copy.remove(copy.links.get(westLine.id)));
  assert.equal(copy.market.census().via, before.firms[1].visitors);
  assert.equal(copy.market.census().firms[0].live, false);
  assert.equal(copy.market.census().firms[1].live, true);
  assert.ok(copy.connect(copy.nodes.get(root.id), copy.nodes.get(westIX.id)));
  assert.equal(copy.market.census().total, before.total);
  assert.equal(copy.s.points, g.s.points);
});

test("#69 a single existing IX and cable never need a second payment, including reload", () => {
  const { g, root } = four();
  const ix = g.insertNode("ix", 750, 690, null, 160);
  const wire = g.connect(root, ix);
  const old = reload(g);
  const before = structuredClone(old.s);
  const q = old.market.peering("tt");
  assert.ok(q.ok && q.shared && q.price === 0 && q.ix.id === ix.id);
  assert.ok(old.market.partner("tt", q.key));
  assert.deepEqual(old.s.nodes, before.nodes);
  assert.deepEqual(old.s.links, before.links);
  assert.equal(old.s.points, before.points);
  assert.equal(old.market.census().firms[0].circuit.line.id, wire.id);
  const next = reload(old);
  assert.deepEqual(next.market.report(), old.market.report());
  assert.ok(!next.market.partner("tt"));
  assert.equal(next.s.points, before.points);
});
