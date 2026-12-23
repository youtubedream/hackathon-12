"use strict";
// The country around the towns. One number decides all of it: the bends of the
// river, the streams that join it, the lakes, the lie of the land and the
// woods. This is plain geometry in map units. The rules ask it what a cable
// crosses and where nothing can stand, and ground.js draws the same shapes.
const Land = (() => {
  // How far the rivers run from the first town.
  const REACH = 9000,
    CENTER = { x: 600, y: 400 },
    CELL = 380,
    TAU = Math.PI * 2;
  function dice(seed) {
    let x = seed >>> 0;
    return () => {
      x = (x + 0x6d2b79f5) >>> 0;
      let t = Math.imul(x ^ (x >>> 15), 1 | x);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix = (a, b, t) => a + (b - a) * t,
    smooth = (t) => t * t * (3 - 2 * t),
    dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // How high a ridge stands at one place. The rules measure climbs with it.
  function rise(h, p) {
    const dx = p.x - h.x,
      dy = p.y - h.y,
      c = Math.cos(h.turn),
      s = Math.sin(h.turn);
    const u = (dx * c + dy * s) / h.long,
      v = (dy * c - dx * s) / h.wide;
    return h.height * Math.exp(-(u ** 4) - v * v);
  }
  function toSegment(p, a, b) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return { d: Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t), t };
  }

  // keep: places that have to stay dry. ridges: mountains that water goes
  // round. towns: the first plots. grid: how the country is divided into plots.
  // A lake lies within one of them and never across a border.
  function build(seed, turn, { keep = [], ridges = [], towns = [], grid = { x: 0, y: 0, w: 1080, h: 800 } } = {}) {
    const roll = dice(Math.imul(seed, 104729) + turn * 7919 + 17),
      between = (a, b) => a + roll() * (b - a);
    const salt = Math.floor(roll() * 1e6);
    const at = (i, j, k) => {
      let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k + salt, 2147483647 - 58);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const noise = (x, y, k) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        u = smooth(x - i),
        v = smooth(y - j);
      return mix(mix(at(i, j, k), at(i + 1, j, k), u), mix(at(i, j + 1, k), at(i + 1, j + 1, k), u), v);
    };
    const nature = { wooded: between(0.36, 0.52), rolling: between(0.85, 1.2) };

    // ---- water
    // A river swings from side to side of its own direction, as real ones do:
    // the length of a bend is about a dozen times the width of the water.
    function course(from, heading, length, { step, bend, wave, sway, dir = 1, phase = 0, k = 0 }) {
      const out = [{ x: from.x, y: from.y }];
      let { x, y } = from,
        turn = phase;
      for (let s = step; s <= length; s += step) {
        const far = (s * dir) / 1000;
        turn += (dir * TAU * step) / (wave * (0.75 + 0.5 * noise(far * 1.4, 0.5, 100 + k)));
        const a = heading + bend * (0.6 + 0.8 * noise(far * 1.1, 0.5, 200 + k)) * Math.sin(turn) + sway * 2 * (noise(far * 0.55, 0.5, 300 + k) - 0.5);
        x += Math.cos(a) * step * dir;
        y += Math.sin(a) * step * dir;
        if (Math.hypot(x - CENTER.x, y - CENTER.y) > REACH) break;
        out.push({ x, y });
      }
      return out;
    }
    const dry = (p, gap) => keep.every((q) => dist(p, q) > gap) && ridges.every((h) => rise(h, p) < 7);
    const nearTowns = (p) => p.x > -700 && p.x < 2900 && p.y > -500 && p.y < 2000;
    const rivers = [];
    const width = Math.round(between(38, 54));
    let main = null;
    for (let i = 0; i < 260 && !main; i++) {
      // The river comes through the first town. If no way is left there, it passes by.
      const inside = i < 200;
      const from = inside ? { x: CENTER.x + between(-420, 420), y: CENTER.y + between(-300, 300) } : { x: CENTER.x + between(-900, -640), y: CENTER.y + between(-500, 500) };
      const heading = roll() * TAU,
        shape = { step: 34, bend: between(0.55, 1.05), wave: between(620, 900), sway: between(0.3, 0.65), phase: roll() * TAU, k: i };
      const path = [...course(from, heading, REACH * 2.2, { ...shape, dir: -1 }).reverse(), ...course(from, heading, REACH * 2.2, shape).slice(1)];
      if (path.every((p) => !nearTowns(p) || dry(p, width / 2 + 84))) main = path;
    }
    main ||= course({ x: -1500, y: -REACH }, Math.PI / 2, REACH * 2, { step: 34, bend: 0.5, wave: 700, sway: 0.1 });
    rivers.push({ path: main, widths: main.map((_, i) => width * (0.84 + 0.36 * noise(i / 9, 0.5, 11))), width });
    // Streams are followed from where they join, up to where they rise.
    const mouths = main.map((p, i) => ({ p, i })).filter(({ p, i }) => i > 2 && i < main.length - 2 && nearTowns(p));
    const wanted = 2 + Math.floor(roll() * 3);
    for (let i = 0; i < 90 && rivers.length <= wanted && mouths.length; i++) {
      const { p, i: n } = mouths[Math.floor(roll() * mouths.length)];
      if (rivers.some((r) => r.mouth && dist(r.mouth, p) < 420)) continue;
      const along = Math.atan2(main[n + 1].y - main[n - 1].y, main[n + 1].x - main[n - 1].x);
      const heading = along + Math.PI + (roll() < 0.5 ? -1 : 1) * between(0.7, 1.25),
        wide = between(15, 25),
        length = between(900, 3200);
      const path = course(p, heading, length, { step: 24, bend: between(0.5, 0.95), wave: wide * between(13, 18), sway: between(0.3, 0.7), phase: 0, k: 400 + i });
      const clear = path.slice(5).every((q) => dry(q, wide / 2 + 56) && rivers.every((r) => r.path.every((v) => dist(v, q) > 95 || dist(v, p) < 150)));
      if (path.length > 20 && clear)
        rivers.push({ path, widths: path.map((_, j) => mix(wide, 7, (j / path.length) ** 0.8) * (0.9 + 0.2 * noise(j / 6, 0.5, 500 + i))), width: Math.round(wide), mouth: p });
    }
    const lakes = [];
    const outline = (l, more = 0) =>
      Array.from({ length: 30 }, (_, i) => {
        const a = (i / 30) * TAU,
          r = radius(l, a) + more;
        return { x: l.x + Math.cos(a) * r, y: l.y + Math.sin(a) * r };
      });
    const radius = (l, a) => {
      const c = Math.cos(a - l.turn),
        s = Math.sin(a - l.turn);
      return (l.r / Math.hypot(c / l.long, s)) * (0.8 + 0.42 * noise(2 + 1.5 * Math.cos(a), 2 + 1.5 * Math.sin(a), l.k));
    };
    function lake(x, y, r, k, from = null) {
      const l = { x, y, r, k, turn: roll() * TAU, long: between(1.1, 1.75) };
      const edge = outline(l, 26);
      const left = grid.x + Math.floor((x - grid.x) / grid.w) * grid.w,
        top = grid.y + Math.floor((y - grid.y) / grid.h) * grid.h;
      if (!edge.every((p) => p.x > left + 20 && p.x < left + grid.w - 20 && p.y > top + 20 && p.y < top + grid.h - 20)) return;
      if (!edge.every((p) => dry(p, 58)) || keep.some((p) => dist(p, l) < r * l.long + 58)) return;
      if (rivers.some((v) => v !== from && v.path.some((p) => dist(p, l) < r * l.long + 70))) return;
      if (lakes.some((v) => dist(v, l) < 2 * (v.r + r) + 200)) return;
      lakes.push({ ...l, outline: outline(l) });
    }
    for (const r of rivers.slice(1)) {
      const before = lakes.length;
      lake(r.path.at(-1).x, r.path.at(-1).y, between(48, 130), 600 + before, r);
      // Without a lake it begins as a spring and is thin there.
      if (lakes.length === before) r.widths = r.widths.map((w, i) => w * Math.min(1, (r.widths.length - 1 - i) / 12));
    }
    // One pond in a town at most, so that there is still room to build.
    for (const t of towns)
      for (let i = 0, had = lakes.length; i < 7 && lakes.length === had && roll() < 0.8; i++)
        lake(t.x + between(-0.38, 0.38) * t.w, t.y + between(-0.34, 0.34) * t.h, between(30, 46), 650 + lakes.length);
    for (let i = 0; i < 16; i++) lake(CENTER.x + between(-3600, 4800), CENTER.y + between(-3000, 3900), between(60, 165), 700 + lakes.length);

    // ---- looking things up
    const cells = new Map(),
      key = (i, j) => i * 100003 + j;
    for (const r of rivers)
      for (let i = 1; i < r.path.length; i++) {
        const a = r.path[i - 1],
          k = key(Math.floor(a.x / CELL), Math.floor(a.y / CELL));
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push([a, r.path[i], r.widths[i - 1], r.widths[i]]);
      }
    // The distance to the nearest bank, below zero in the water. Further away
    // than one cell nobody needs to know.
    function shore(p) {
      let best = CELL;
      const ci = Math.floor(p.x / CELL),
        cj = Math.floor(p.y / CELL);
      for (let i = ci - 1; i <= ci + 1; i++)
        for (let j = cj - 1; j <= cj + 1; j++)
          for (const [a, b, wa, wb] of cells.get(key(i, j)) || []) {
            if (Math.abs(a.x - p.x) > best + 60 || Math.abs(a.y - p.y) > best + 60) continue;
            const { d, t } = toSegment(p, a, b);
            best = Math.min(best, d - mix(wa, wb, t) / 2);
          }
      for (const l of lakes) {
        const d = dist(l, p);
        if (d < best + l.r * 2.2) best = Math.min(best, d - radius(l, Math.atan2(p.y - l.y, p.x - l.x)));
      }
      return best;
    }
    const wet = (p, margin = 0) => shore(p) < margin;
    // The lie of the land between 0 and 1, lower along the water. It is only
    // gentle ground: what a cable has to climb are the ridges.
    function height(x, y) {
      const h = 0.6 * noise(x / 1180, y / 1180, 1) + 0.28 * noise(x / 540, y / 540, 2) + 0.12 * noise(x / 250, y / 250, 3);
      const d = shore({ x, y });
      return 0.5 + (h - 0.5) * 1.75 * nature.rolling - 0.3 * Math.exp(-((Math.max(0, d) / 150) ** 2));
    }
    // Woods grow in patches and like the foot of the mountains. In the towns
    // most of them have been felled.
    function woods(x, y) {
      const p = { x, y },
        foot = ridges.reduce((a, h) => Math.max(a, rise(h, p)), 0);
      if (foot > 46) return -1;
      const town = towns.some((t) => Math.abs(t.x - x) < t.w / 2 && Math.abs(t.y - y) < t.h / 2);
      return 0.66 * noise(x / 760, y / 760, 4) + 0.34 * noise(x / 230, y / 230, 5) - (1 - nature.wooded) - (town ? 0.1 : 0) + (foot > 3 ? 0.14 : 0);
    }
    function trees(x1, y1, x2, y2) {
      const out = [],
        gap = 58;
      for (let j = Math.floor(y1 / gap); j * gap < y2; j++)
        for (let i = Math.floor(x1 / gap); i * gap < x2; i++) {
          const x = (i + 0.12 + 0.76 * at(i, j, 21)) * gap,
            y = (j + 0.12 + 0.76 * at(i, j, 22)) * gap,
            d = woods(x, y),
            luck = at(i, j, 23);
          if (d <= -1 || (d > 0 ? luck > 0.3 + d * 4.2 : luck > 0.016)) continue;
          if (wet({ x, y }, 15)) continue;
          out.push({ x, y, size: 0.62 + 0.42 * at(i, j, 24) + Math.max(0, d) * 0.9 });
        }
      return out.sort((a, b) => a.y - b.y);
    }
    // The part of every river that lies in one plot, for the rules.
    function within(t) {
      const out = [];
      for (const { path, width } of rivers) {
        let run = null;
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1],
            b = path[i];
          const here = Math.abs((a.x + b.x) / 2 - t.x) < t.w / 2 && Math.abs((a.y + b.y) / 2 - t.y) < t.h / 2;
          if (!here) run = null;
          else if (run) run.path.push(b);
          else out.push((run = { width, path: [a, b] }));
        }
      }
      for (const l of lakes)
        if (Math.abs(l.x - t.x) < t.w / 2 && Math.abs(l.y - t.y) < t.h / 2) out.push({ width: 20, lake: true, path: [...l.outline, l.outline[0]] });
      return out;
    }
    return { seed, turn, rivers, lakes, ridges, towns, noise, shore, wet, height, woods, trees, within };
  }
  // The towns of one game ask for the same country again and again.
  const known = new Map();
  function create(seed, turn, plan) {
    const id = seed + "/" + turn;
    if (!known.has(id)) {
      if (known.size > 40) known.clear();
      known.set(id, build(seed, turn, plan));
    }
    return known.get(id);
  }
  return { create, dice, rise, REACH };
})();
if (typeof module !== "undefined") module.exports = Land;
