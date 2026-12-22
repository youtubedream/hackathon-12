"use strict";
const { TECH, ROUTING, portLimit, dist, upgradeCost, other } = require("../engine.js");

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
  const isp = ensure("isp", h);
  // Until BGP lets a third network carry the traffic, every town needs its
  // own line to the servers' provider.
  return join(g, isp, root) ? isp : null;
}
function expand(g, savings = 0) {
  const s = g.s;
  if (s.gift) g.takeGift(s.gift[0]);
  for (const h of g.homes().filter((h) => !g.parent(h))) {
    const r = connectArea(g, h);
    if (!r || !join(g, h, r)) return;
  }
  for (const job of ["toy", "game"]) {
    const demand = g.homes().filter((h) => h.job === job).length;
    const supply = s.nodes.filter((n) => n.kind === "santa" && n.job === job).length;
    if (!demand || supply >= Math.ceil(demand / 5) || s.points < 70) continue;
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
module.exports = { night, expand, connectOne, improveOne };
