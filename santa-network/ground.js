"use strict";
// The picture of the country: what land.js worked out, as shapes. The map
// draws them as SVG and the sheet of all towns on its canvas, from the same
// outlines, so a river is in the same place on both.
const Ground = (() => {
  // From the low ground along the water to the snow on the heights.
  const STEPS = [
    [0.3, "#deedf0"],
    [0.45, "#e9f3f3"],
    [0.6, "#eff7f6"],
    [0.76, "#fbfbf5"],
  ];
  const LOW = "#d1e6ec",
    EDGE = "#bed8e0",
    ROCK = [
      [8, "#dde7ea"],
      [34, "#cfdce1"],
      [66, "#c1d1d8"],
    ];
  const GRID = 84;
  // What was worked out for a country is kept as long as the country is.
  const memory = new WeakMap();
  const once = (country, name, make) => {
    if (!memory.has(country)) memory.set(country, new Map());
    const known = memory.get(country);
    if (!known.has(name)) known.set(name, make());
    return known.get(name);
  };

  // ---- outlines
  // The lines at one height through a grid of samples, joined into rings.
  // Each corner pair of a square is one bit; the table says which sides meet.
  const SIDES = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]], [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], []];
  function rings(field, level) {
    const { x0, y0, cols, rows, gap, v } = field;
    const next = new Map(),
      spot = new Map();
    const put = (i, j, side) => {
      // The crossing on one side of a square, named by the two samples it lies between.
      const [ai, aj, bi, bj] = [[i, j, i + 1, j], [i + 1, j, i + 1, j + 1], [i, j + 1, i + 1, j + 1], [i, j, i, j + 1]][side];
      const id = (aj * cols + ai) * 2 + (ai === bi ? 1 : 0);
      if (!spot.has(id)) {
        const a = v[aj * cols + ai],
          b = v[bj * cols + bi],
          t = (level - a) / (b - a || 1);
        spot.set(id, { x: x0 + (ai + (bi - ai) * t) * gap, y: y0 + (aj + (bj - aj) * t) * gap });
      }
      return id;
    };
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const n = j * cols + i;
        const k = (v[n] > level) | ((v[n + 1] > level) << 1) | ((v[n + cols + 1] > level) << 2) | ((v[n + cols] > level) << 3);
        for (const [a, b] of SIDES[k]) next.set(put(i, j, a), put(i, j, b));
      }
    const out = [];
    while (next.size) {
      const start = next.keys().next().value,
        ring = [];
      for (let at = start; next.has(at); ) {
        ring.push(spot.get(at));
        const to = next.get(at);
        next.delete(at);
        at = to;
      }
      if (ring.length > 5) out.push(ring);
    }
    return out;
  }
  function sample(box, gap, f) {
    const cols = Math.ceil((box.x2 - box.x1) / gap) + 1,
      rows = Math.ceil((box.y2 - box.y1) / gap) + 1,
      v = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        // The outermost samples are low, which closes every ring.
        v[j * cols + i] = i && j && i < cols - 1 && j < rows - 1 ? f(box.x1 + i * gap, box.y1 + j * gap) : -9;
    return { x0: box.x1, y0: box.y1, cols, rows, gap, v };
  }
  // A closed line through the middle of every side, rounded at the corners.
  const ringPath = (pts, at, fine) => {
    const q = pts.map(at),
      m = q.map((p, i) => ({ x: (p.x + q[(i + 1) % q.length].x) / 2, y: (p.y + q[(i + 1) % q.length].y) / 2 }));
    const k = 10 ** fine,
      f = (p) => Math.round(p.x * k) / k + " " + Math.round(p.y * k) / k;
    return "M" + f(m.at(-1)) + q.map((p, i) => "Q" + f(p) + " " + f(m[i])).join("") + "Z";
  };
  const ringsPath = (list, at, fine = 1) => list.map((r) => ringPath(r, at, fine)).join("");
  // The two banks of a river as one closed line.
  function banks(path, widths, more) {
    const left = [],
      right = [];
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)],
        d = Math.hypot(b.x - a.x, b.y - a.y) || 1,
        r = Math.max(0.5, (widths[i] / 2 + more) * Math.min(1, widths[i] / 7)),
        nx = (-(b.y - a.y) / d) * r,
        ny = ((b.x - a.x) / d) * r;
      left.push({ x: p.x + nx, y: p.y + ny });
      right.push({ x: p.x - nx, y: p.y - ny });
    });
    return [...left, ...right.reverse()];
  }
  const swell = (l, more) =>
    l.outline.map((p) => {
      const d = Math.hypot(p.x - l.x, p.y - l.y) || 1;
      return { x: l.x + ((p.x - l.x) * (d + more)) / d, y: l.y + ((p.y - l.y) * (d + more)) / d };
    });

  // ---- the shapes of one country, in map units
  // As wide as the furthest view. Towards the rim the ground becomes level,
  // so that no straight edge shows.
  function frame(country) {
    const xs = country.towns.map((t) => t.x),
      ys = country.towns.map((t) => t.y);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    return { c, x1: c.x - 6600, x2: c.x + 6600, y1: c.y - 5600, y2: c.y + 5600 };
  }
  const terraces = (country) =>
    once(country, "terraces", () => {
      const box = frame(country);
      const field = sample(box, GRID, (x, y) => {
        const rim = Math.max(Math.abs(x - box.c.x) / 6600, Math.abs(y - box.c.y) / 5600);
        return country.height(x, y) - Math.max(0, rim - 0.8) * 6;
      });
      return STEPS.map(([level, fill]) => ({ fill, rings: rings(field, level) }));
    });
  const thickets = (country) =>
    once(country, "thickets", () => {
      const box = frame(country);
      const field = sample(box, 74, (x, y) => (country.shore({ x, y }) < 26 ? -1 : country.woods(x, y) - 0.012));
      return rings(field, 0);
    });
  const water = (country, more) =>
    once(country, "water" + more, () => {
      const box = frame(country),
        seen = (p) => p.x > box.x1 && p.x < box.x2 && p.y > box.y1 && p.y < box.y2;
      return [
        ...country.rivers.map(({ path, widths }) => {
          const from = Math.max(0, path.findIndex(seen) - 1),
            to = path.findLastIndex(seen) + 2;
          return banks(path.slice(from, to), widths.slice(from, to), more);
        }),
        ...country.lakes.map((l) => swell(l, more)),
      ];
    });
  // The foot of a mountain wanders a little; its height is that of the rules.
  const slope = (country, h) =>
    once(country, "slope" + h.x + "/" + h.y, () => {
      const reach = h.long * 1.7 + 60,
        box = { x1: h.x - reach, x2: h.x + reach, y1: h.y - reach, y2: h.y + reach };
      const field = sample(box, 22, (x, y) => {
        const dx = (country.noise(x / 85, y / 85, 31) - 0.5) * 46,
          dy = (country.noise(x / 85, y / 85, 32) - 0.5) * 46;
        return Land.rise(h, { x: x + dx, y: y + dy });
      });
      return { h, steps: ROCK.map(([level, fill]) => ({ fill, rings: rings(field, level) })), peaks: summits(country, h) };
    });
  // A range of summits, the highest near the middle, each with its own shape.
  function summits(country, h) {
    const roll = Land.dice(country.seed * 31 + Math.round(h.x)),
      out = [];
    for (let i = 0; i < 7; i++) {
      const u = -0.78 + (i / 6) * 1.56 + (roll() - 0.5) * 0.16,
        v = (roll() - 0.5) * 0.7,
        c = Math.cos(h.turn),
        s = Math.sin(h.turn);
      out.push({
        x: h.x + u * h.long * c - v * h.wide * s,
        y: h.y + u * h.long * s + v * h.wide * c,
        size: (0.5 + h.height / 260) * (1.32 - 0.72 * Math.abs(u)) * (0.86 + 0.34 * roll()),
        lean: (roll() - 0.5) * 16,
        a: roll(),
        b: roll(),
      });
    }
    return out;
  }

  // ---- as SVG
  const fmt = (n) => n.toFixed(1);
  // One summit in the light from the left: rock, its shaded side, the snow.
  function summit(p, { size, lean, a, b }) {
    const at = (x, y) => fmt(p.x + x * size) + " " + fmt(p.y + y * size);
    // Two shoulders on each side, so that no two outlines are alike.
    const left = at(-17 + lean * 0.8, -19 - b * 6),
      right = at(19 + lean * 0.8, -20 + b * 7),
      low = at(37 + lean * 0.3, 2 - a * 8),
      top = at(lean, -42);
    return [
      `M${at(-60, 25)}L${at(-36 + lean * 0.3, 1 - a * 9)}L${left}L${top}L${right}L${low}L${at(60, 25)}Q${at(0, 36)} ${at(-60, 25)}Z`,
      `M${top}L${right}L${low}L${at(60, 25)}Q${at(30, 31)} ${at(10, 31)}L${at(1 + lean * 0.3, 9)}L${at(9 + lean * 0.5, -5)}L${at(lean - 1, -19)}Z`,
      `M${top}L${left}L${at(-24 + lean * 0.7, -11 - b * 5)}L${at(-12 + lean * 0.6, -14)}L${at(-5 + lean * 0.6, -4)}L${at(lean * 0.6 + 3, -16)}L${at(lean * 0.7 + 13, -8)}L${right}Z`,
      `M${top}L${at(lean - 1, -19)}L${at(lean * 0.6 + 3, -16)}L${at(lean * 0.7 + 13, -8)}L${right}Z`,
    ];
  }
  // Firs, all of one colour in one path: their number does not matter then.
  // Each part is a start and the steps from there, for the lower and upper
  // tier. Trees in the wild are only seen from afar and go without a shadow.
  const FIR = [
    ["#b2cfd4", [[-9, 12, 17, -4, 18, 3, -18, 5]]],
    ["#6cae9e", [[-13, 13, 13, -20, 13, 20, -13, 3], [-10, 1, 10, -20, 10, 20, -10, 3]]],
    ["#498c84", [[0, -7, 13, 20, -11, 2.4], [0, -19, 10, 20, -8.5, 1.8]]],
    ["#fff", [[0, -19, -5.6, 11, 4, -2, 3, 3, 4, -1.4], [-8.6, 6, -4.4, 7, 6, -2.5, 3, 1.5]]],
  ];
  function firs(list, at, shadow = true) {
    const short = (n) => String(Math.round(n * 10) / 10);
    const spots = list.map((t) => ({ ...at(t), k: t.size }));
    return FIR.slice(shadow ? 0 : 1).map(([fill, parts]) => {
      let d = "";
      for (const { x, y, k } of spots)
        for (const [x0, y0, ...steps] of parts) {
          d += "M" + short(x + x0 * k) + " " + short(y + y0 * k) + "l" + short(steps[0] * k);
          for (let i = 1; i < steps.length; i++) d += " " + short(steps[i] * k);
          d += "z";
        }
      return d ? `<path d="${d}" fill="${fill}"/>` : "";
    }).join("");
  }
  // Every tree of the country, the front ones last. Far from the first towns
  // fewer and larger ones stand for the wood.
  const forest = (country) =>
    once(country, "trees", () => {
      const { c } = frame(country);
      const near = (t) => Math.abs(t.x - c.x) < 1700 && Math.abs(t.y - c.y) < 1350;
      // Small groups at the edges of the starting route keep the prologue
      // legible even if the generated forest starts outside the viewport.
      const groves = [[289, 396], [479, 457], [666, 259], [893, 414], [724, 502], [509, 230]];
      const borders = groves.flatMap(([x, y], i) =>
        [[0, 0, 0.94], [21, 6, 0.66], [-15, 10, 0.53]].slice(0, i % 3 ? 3 : 2)
          .map(([dx, dy, size]) => ({ x: x + dx + Math.sin(country.seed * 5 + i) * 19, y: y + dy + Math.cos(country.seed * 2 + i) * 11, size }))
          .filter((p) => !country.wet(p, 18)));
      return country
        .trees(c.x - 4300, c.y - 3600, c.x + 4300, c.y + 3600)
        .concat(borders)
        .filter((t, i) => near(t) || i % 3 === 0)
        .map((t) => (near(t) ? t : { ...t, size: t.size * 1.35 }));
    });
  // Which of them grow in the open towns, and which in the wild.
  let sorted = null;
  function groves(game) {
    const { country } = game,
      { regions } = game.s;
    if (sorted?.country === country && sorted.regions === regions) return sorted;
    const areas = game.areas(),
      towns = areas.map(() => []),
      wild = [];
    for (const t of forest(country)) {
      const i = areas.findIndex((a) => Math.abs(a.x - t.x) < Network.AREA_W / 2 && Math.abs(a.y - t.y) < Network.AREA_H / 2);
      if (i < 0) wild.push(t);
      else if (game.land(i).hills.every((h) => Land.rise(h, t) < 46)) towns[i].push(t);
    }
    return (sorted = { country, regions, towns, wild });
  }
  // Short strokes that show which way the water goes.
  function ripples(country, at) {
    const d = [];
    for (const r of country.rivers)
      for (let i = 5; i < r.path.length - 2; i += r.width > 30 ? 6 : 13) {
        const a = r.path[i],
          b = r.path[i + 1],
          n = Math.hypot(b.x - a.x, b.y - a.y) || 1,
          ux = (b.x - a.x) / n,
          uy = (b.y - a.y) / n,
          side = (country.noise(i * 0.7, 3.3, 41) - 0.5) * r.widths[i] * 0.55;
        for (const [along, off, len] of r.width > 30 ? [[0, side, 15], [9, side + 6, 9]] : [[0, 0, 9]]) {
          const p = at({ x: a.x + ux * along - uy * off, y: a.y + uy * along + ux * off }),
            q = at({ x: a.x + ux * (along + len) - uy * off, y: a.y + uy * (along + len) + ux * off });
          d.push(`M${fmt(p.x)} ${fmt(p.y)}L${fmt(q.x)} ${fmt(q.y)}`);
        }
      }
    for (const l of country.lakes)
      for (const [x, y, len] of [[-0.35, -0.2, 0.3], [0.1, 0.15, 0.42], [-0.1, 0.45, 0.2]]) {
        const p = at({ x: l.x + x * l.r, y: l.y + y * l.r });
        d.push(`M${fmt(p.x)} ${fmt(p.y)}h${fmt(len * l.r)}`);
      }
    return d.join("");
  }
  function scenery(country, at) {
    const paint = (list, fill, extra = "", fine = 1) => `<path d="${ringsPath(list, at, fine)}" fill="${fill}" ${extra}/>`;
    // Every step of the ground lies on its own shadow.
    const steps = terraces(country);
    const land = steps.map(({ fill }, i) => `<use href="#step${i}" y="7" fill="${EDGE}"/><use href="#step${i}" fill="${fill}"/>`).join("");
    return `
      <rect x="-24000" y="-24000" width="48000" height="48000" fill="${LOW}"/>
      <defs>${steps.map(({ rings: r }, i) => `<path id="step${i}" d="${ringsPath(r, at, 0)}"/>`).join("")}</defs>
      <g fill-rule="evenodd">${land}${paint(thickets(country), "#cee6dc", 'opacity=".75"', 0)}</g>
      ${paint(water(country, 7), "#fff")}${paint(water(country, 1.5), "#72b8d1")}${paint(water(country, -2), "#8bcce1")}${paint(water(country, -9), "#a9e1ed")}
      <path d="${ripples(country, at)}" fill="none" stroke="#f4fbfe" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>
      <defs><pattern id="iceCrystals" patternUnits="userSpaceOnUse" width="347" height="253">
        <g fill="#94b7c1" opacity=".52"><path d="M44 40l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z M226 168l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>
          <circle cx="98" cy="202" r="1.6"/><circle cx="274" cy="46" r="1.8"/><circle cx="132" cy="81" r="1.25"/><circle cx="25" cy="154" r="1.3"/></g>
        <g stroke="white" stroke-width="2" opacity=".8" stroke-linecap="round"><path d="M111 121h10m-5-5v10m176 86h13m-6-7v13M10 226h5m130-201h3m89 56h5"/></g>
      </pattern></defs>
      <rect class="snow" x="-1800" y="-1800" width="4700" height="4300" fill="url(#iceCrystals)"/>
      <g id="wild"></g>`;
  }
  // The mountain of one town, its summits back to front.
  function mountain(country, h, at) {
    const { steps, peaks } = slope(country, h),
      faces = ["#97b3c2", "#638a9e", "#fff", "#d1e2ec"];
    const range = peaks
      .map((p) => ({ p: at(p), shape: p }))
      .sort((a, b) => a.p.y - b.p.y)
      .map(({ p, shape }) => summit(p, shape).map((d, i) => `<path d="${d}" fill="${faces[i]}"/>`).join(""))
      .join("");
    return `<g class="hill">${steps.map(({ fill, rings: r }) => `<path d="${ringsPath(r, at)}" fill="${fill}"/>`).join("")}${range}</g>`;
  }
  // How high it is, in front of the trees at its foot.
  function height(country, h, at) {
    const foot = at(h),
      low = Math.max(...slope(country, h).peaks.map(at).map((p) => (Math.abs(p.x - foot.x) > 90 ? -Infinity : p.y)), foot.y);
    return `<text class="hillName" x="${fmt(foot.x)}" y="${fmt(low + 40)}" dy=".85em" text-anchor="middle">${h.height} m</text>`;
  }
  // Trees make way for whatever is built. The answer is a list for each town,
  // so that one new house does not redraw the country.
  let grown = null;
  function standing(game) {
    if (grown?.game === game && grown.revision === game.revision && grown.regions === game.s.regions) return grown.towns;
    const { nodes, links } = game.s,
      lines = links.filter((e) => e.medium !== "radio").map((e) => game.path(e));
    // The first cable is shown before it is drawn.
    if (game.s.opening) lines.push(game.plan(nodes.find((n) => n.kind === "home"), nodes.find((n) => n.kind === "router")));
    const spans = lines.map((path) => {
      const xs = path.map((p) => p.x),
        ys = path.map((p) => p.y);
      return { path, x1: Math.min(...xs) - 24, x2: Math.max(...xs) + 24, y1: Math.min(...ys) - 24, y2: Math.max(...ys) + 24 };
    });
    const { towns } = groves(game);
    const left = game.areas().map((a, i) => {
      const [w, h] = [Network.AREA_W / 2, Network.AREA_H / 2];
      const sites = nodes.filter((n) => Math.abs(n.x - a.x) < w + 62 && Math.abs(n.y - a.y) < h + 62),
        near = spans.filter((v) => v.x2 > a.x - w && v.x1 < a.x + w && v.y2 > a.y - h && v.y1 < a.y + h);
      return towns[i].filter(
        (t) =>
          sites.every((n) => Network.dist(n, t) > 62) &&
          near.every((v) => t.x < v.x1 || t.x > v.x2 || t.y < v.y1 || t.y > v.y2 || Network.pathDistance(t, v.path) > 24),
      );
    });
    grown = { game, revision: game.revision, regions: game.s.regions, towns: left };
    return left;
  }

  // ---- for a canvas
  const plain = (p) => p;
  const outlines = (country) =>
    once(country, "canvas", () => ({
      terraces: terraces(country).map(({ rings: r }) => new Path2D(ringsPath(r, plain))),
      water: new Path2D(ringsPath(water(country, 0), plain)),
      woods: new Path2D(ringsPath(thickets(country), plain)),
    }));
  return { scenery, mountain, height, firs, groves, standing, slope, outlines, summit, ringsPath };
})();
