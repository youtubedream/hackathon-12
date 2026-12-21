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
function expand(g) {
  const s = g.s;
  for (const h of g.homes().filter((h) => !g.parent(h))) {
    const routers = s.nodes.filter((n) => n.kind === "router").sort((a, b) => dist(a, h) - dist(b, h));
    let r = routers.find((n) => n.region === h.region);
    if (!r) {
      if (s.points < 55) continue;
      r = buildNear(g, "router", h);
      const peer = routers.find((n) => r && !g.connectError(r, n));
      assert.ok(peer && g.connect(r, peer));
    }

    // Keep funding for the first Santa of a newly requested specialty.
    const reserve = s.nodes.some((n) => n.kind === "santa" && n.job === h.job) ? 0 : 65;
    const closeToFull = () => g.neighbors(r).length >= portLimit(r) - 1;
    if ((closeToFull() || dist(r, h) > 330) && s.points >= 55 + reserve) {
      if (r.level < 3 && closeToFull()) g.upgrade(r);
      if ((dist(r, h) > 330 || closeToFull()) && s.points >= 55 + reserve) {
        const alt = buildNear(g, "router", h);
        const anchor = routers.find((n) => alt && !g.connectError(alt, n));
        if (alt && anchor) {
          g.connect(alt, anchor);
          r = alt;
        } else if (alt) g.remove(alt);
      }
    }
    if (!g.connect(h, r)) continue;
    const want = Math.ceil(g.homes().filter((n) => n.region === r.region && n.job === h.job).length / 5);
    const supply = s.nodes.filter(
      (n) => n.kind === "santa" && n.region === r.region && n.job === h.job,
    ).length;
    if (supply < want && s.points >= 65 && g.neighbors(r).length < portLimit(r)) {
      const santa = buildNear(g, "santa", r, h.job);
      if (santa) assert.ok(g.connect(santa, r));
    }
  }
  const options = [
    ...s.links.filter((e) => g.nodes.get(e.a).kind !== "home" && g.nodes.get(e.b).kind !== "home"),
    ...s.nodes.filter((n) => n.kind !== "home"),
  ]
    .filter((n) => n.level < 3)
    .sort((a, b) => a.level - b.level);
  if (ROUTING[s.routing] && s.points >= ROUTING[s.routing][2] + 130) g.buyRouting();
  const technology = TECH[s.security];
  if (technology && s.points >= technology[2] + (s.security === 0 && s.delivered < 10 ? 80 : 40))
    g.buyTech();
  if (options.length && s.points >= upgradeCost(options[0]) + 75) g.upgrade(options[0]);
}
module.exports = { expand };
