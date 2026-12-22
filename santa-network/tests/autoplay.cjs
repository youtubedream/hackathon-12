"use strict";
const { COST, PACE, TECH, ROUTING, portLimit, dist, upgradeCost, other } = require("../engine.js");

// Use only normal purchases and wires. No test money, instant builds,
// pre-filled orders or scripted rewards. Construct near underserved houses,
// then spend spare points on the least developed backbone.
function buildNear(g, kind, near, job = null) {
  const places = [],
    a = g.areas()[near.region];
  for (let x = a.x - 450; x < a.x + 470; x += 60) {
    for (let y = a.y - 310; y < a.y + 320; y += 55) places.push({ x, y });
  }
  const site = places
    .sort((a, b) => dist(a, near) - dist(b, near))
    .find((p) => !g.placeError(kind, p.x, p.y));
  if (site) return g.add(kind, site.x, site.y, job);
}
function join(g, a, b) {
  if (!a || !b) return false;
  if (g.neighbors(a).some((e) => other(e, a.id) === b.id)) return true;
  for (const n of [a, b]) if (g.neighbors(n).length >= portLimit(n) && !g.upgrade(n)) return false;
  return !!g.connect(a, b);
}
function connectArea(g, h) {
  const local = (kind, region = h.region) => g.s.nodes.find((n) => n.kind === kind && n.region === region);
  const core = local("router", 0);
  if (!h.region) return core;
  const ensure = (kind, near) => local(kind, near.region) || buildNear(g, kind, near);
  if (g.s.outside?.phase === "offer" && !g.signISP()) return null;
  const root = ensure("isp", core);
  if (!join(g, root, core)) return null;
  // Sites of one's own come with the research, not with the contract.
  if (!local("isp") && !g.unlocked("isp")) return null;
  if (!local("isp") && !g.s.sandbox && !g.s.business && !g.buyBusiness()) return null;
  const isp = ensure("isp", h);
  // Every town gets its own line to the site next to the servers.
  if (!isp) return null;
  if (g.neighbors(isp).length && g.reaches(isp, (n) => n === root)) return isp;
  if (join(g, isp, root)) return isp;
  // The first site is full. The nearest town with a free socket is as good.
  const next = g.s.nodes.filter((n) => n.kind === "isp" && n !== isp && n !== root && g.reaches(n, (v) => v === root)).sort((a, b) => dist(a, isp) - dist(b, isp));
  return next.some((n) => !g.wireError(isp, n) && join(g, isp, n)) ? isp : null;
}
// The usual place is full: any other socket of this town will do, on a
// machine that is already connected, or on a switch behind one.
function elsewhere(g, n) {
  const sites = g.s.nodes
    .filter((v) => v.region === n.region && ["router", "isp", "switch"].includes(v.kind) && g.reaches(v, (x) => x.kind === "santa"))
    .sort((a, b) => dist(a, n) - dist(b, n));
  if (sites.some((v) => !g.wireError(n, v) && join(g, n, v))) return true;
  if (!g.canPay(COST.switch + 2 * COST.link)) return false;
  for (const v of sites) {
    if (v.kind === "switch" || g.neighbors(v).length >= portLimit(v)) continue;
    const hub = buildNear(g, "switch", n);
    return !!hub && join(g, hub, v) && join(g, n, hub);
  }
  return false;
}
// Later towns get a Santa of their own behind their site.
function serveTown(g, job) {
  for (const a of g.areas().slice(1)) {
    const here = g.s.nodes.filter((n) => n.region === a.index),
      isp = here.find((n) => n.kind === "isp");
    if (!isp || here.some((n) => n.kind === "santa" && n.job === job) || !here.some((n) => n.kind === "home" && n.job === job)) continue;
    let router = here.find((n) => n.kind === "router");
    if (!router) {
      if (g.neighbors(isp).length >= portLimit(isp) && !g.upgrade(isp)) continue;
      router = buildNear(g, "router", isp);
      if (!router || !join(g, router, isp)) continue;
    }
    const server = buildNear(g, "santa", router, job);
    return !!server && join(g, server, router);
  }
  return false;
}
// Sites that ran out of addresses get more.
function addresses(g) {
  const dry = g.s.nodes.filter((n) => n.kind === "isp" && g.addressUse(n).waiting.length);
  return dry.filter((n) => g.growPool(n)).length > 0;
}
function expand(g, savings = 0) {
  const s = g.s;
  if (s.gift) g.takeGift(s.gift[0]);
  addresses(g);
  for (const h of g.homes().filter((h) => !g.parent(h))) {
    const r = connectArea(g, h);
    if (r && join(g, h, r)) continue;
    if (g.homes().length <= PACE || !elsewhere(g, h)) return;
  }
  for (const job of ["toy", "game"]) {
    const demand = g.homes().filter((h) => h.job === job).length;
    const supply = s.nodes.filter((n) => n.kind === "santa" && n.job === job).length;
    if (!demand || supply >= Math.ceil(demand / 5) || s.points < COST.santa + COST.link) continue;
    if (g.homes().length > PACE && s.points > 160 && serveTown(g, job)) continue;
    const core = s.nodes.find((n) => n.kind === "router");
    const server = buildNear(g, "santa", core, job);
    if (server) join(g, server, core);
  }
  const route = g.homes().map((h) => g.route(h)).find(Boolean);
  if (s.discovered.firewall && s.security < 1 && route && s.points >= TECH[0][2] + 40) g.buyTech();
  if (!g.unlocked("research")) return;
  if (ROUTING[s.routing] && s.points >= ROUTING[s.routing][2] + 130) g.buyRouting();
  const technology = TECH[s.security];
  if (technology && s.points >= technology[2] + 40) g.buyTech();
  const options = [...s.links, ...s.nodes.filter((n) => n.kind !== "home")]
    .filter((n) => n.level < 3)
    .sort((a, b) => a.level - b.level);
  for (const n of options) {
    const reserve = s.security < TECH.length ? Math.max(130, TECH[s.security][2] + 40) : 130;
    if (s.points < upgradeCost(n) + Math.max(reserve, savings)) break;
    g.upgrade(n);
  }
}
// A slower player: one connection or one improvement per turn.
function connectOne(g, h) {
  const need = h.job === "game" && !g.s.nodes.some((n) => n.kind === "santa" && n.job === "game");
  const r = connectArea(g, h);
  if (r) join(g, h, r);
  if (need && g.canPay(65)) {
    const core = g.s.nodes.find((n) => n.kind === "router");
    const server = buildNear(g, "santa", core, "game");
    if (server) join(g, server, core);
  }
}
function improveOne(g) {
  const s = g.s;
  if (s.attack || s.announced) {
    if (s.points >= TECH[s.security]?.[2] && g.unlocked("research")) return g.buyTech();
  }
  const worst = [...s.links, ...s.nodes.filter((n) => n.kind !== "home")]
    .filter((n) => n.level < 3 && s.points >= upgradeCost(n) + 30)
    .sort((a, b) => a.level - b.level || (a.kind === "santa" ? -1 : 1))[0];
  if (g.homes().some((h) => g.needsTLS(h)) && s.points >= TECH[s.security][2]) return g.buyTech();
  if (worst) g.upgrade(worst);
}
// The night itself, without the help that builds the first network and with
// an empty purse. Tests of a single rule start here.
function night(g) {
  Object.assign(g.s, { guide: false, points: 0, dusk: g.s.time });
  return g;
}
// One more Santa where there is room for him.
function addSanta(g, job) {
  if (g.homes().length > PACE && serveTown(g, job)) return true;
  const core = g.s.nodes.find((n) => n.kind === "router");
  const server = buildNear(g, "santa", core, job);
  return !!server && (join(g, server, core) || elsewhere(g, server));
}
module.exports = { night, addresses, expand, connectOne, improveOne, addSanta, elsewhere };
