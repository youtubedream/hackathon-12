"use strict";
const assert = require("node:assert/strict");
const { TECH, ROUTING, portLimit, dist, upgradeCost } = require("../engine.js");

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
function connectArea(g, h) {
  const local = (kind, region = h.region) => g.s.nodes.find((n) => n.kind === kind && n.region === region);
  const core = local("router", 0);
  if (!h.region) return core;
  const ensure = (kind, near) => local(kind, near.region) || buildNear(g, kind, near);
  const join = (a, b) => {
    if (!a || !b) return false;
    if (g.neighbors(a).some((e) => e.a === b.id || e.b === b.id)) return true;
    for (const n of [a, b]) if (g.neighbors(n).length >= portLimit(n) && !g.upgrade(n)) return false;
    return !!g.connect(a, b);
  };
  if (g.s.outside?.phase === "offer" && !g.signISP()) return null;
  const root = ensure("isp", core);
  if (!join(root, core)) return null;
  const isp = ensure("isp", h);
  if (!join(isp, local("isp", h.region - 1))) return null;
  if (h.region === 1) return isp;
  // Each household has a router and may take its own optical drop.
  // Reuse an unfinished purchase when resuming after a budget shortage.
  const onu =
    g.s.nodes.find((n) => n.region === h.region && n.kind === "onu" && g.neighbors(n).length < 2) ||
    buildNear(g, "onu", h);
  const olt = ensure("olt", isp);
  return join(olt, isp) && join(onu, olt) ? onu : null;
}
function expand(g, savings = 0) {
  const s = g.s;
  for (const h of g.homes().filter((h) => !g.parent(h))) {
    const r = connectArea(g, h);
    if (!r) return;
    if (r.kind !== "onu" && g.neighbors(r).length >= portLimit(r) - 1) g.upgrade(r);
    if (!g.connect(h, r)) return;
  }
  for (const h of g.homes()) {
    const supply = s.nodes.filter((n) => n.kind === "santa" && n.region === h.region && n.job === h.job);
    if ((h.region && !s.discovered.border) || supply.length || s.points < (h.region ? 180 : 65)) continue;
    const core = s.nodes.find((n) => n.kind === (h.region ? "isp" : "router") && n.region === h.region);
    let dest = core;
    if (h.region) {
      dest = s.nodes.find((n) => n.kind === "border" && n.region === h.region);
      if (!dest) {
        dest = buildNear(g, "border", core);
        assert.ok(dest && g.connect(core, dest));
      }
    }
    if (g.neighbors(dest).length === portLimit(dest)) g.upgrade(dest);
    if (h.region && s.discovered.firewall) {
      const fw = buildNear(g, "firewall", dest);
      assert.ok(fw && g.connect(dest, fw));
      dest = fw;
    }
    const server = buildNear(g, "santa", dest, h.job);
    assert.ok(server && g.connect(server, dest));
  }
  const options = [...s.links, ...s.nodes.filter((n) => n.kind !== "home")]
    .filter((n) => n.level < 3)
    .sort((a, b) => a.level - b.level);
  if (!g.unlocked("research")) return;
  if (ROUTING[s.routing] && s.points >= ROUTING[s.routing][2] + 130) g.buyRouting();
  const technology = TECH[s.security];
  if (technology && s.points >= technology[2] + (s.security === 0 && s.delivered < 10 ? 80 : 40)) g.buyTech();
  for (const n of options) {
    const reserve = s.security < TECH.length ? Math.max(130, TECH[s.security][2] + 40) : 130;
    if (s.points < upgradeCost(n) + Math.max(reserve, savings)) break;
    g.upgrade(n);
  }
}
module.exports = { expand };
