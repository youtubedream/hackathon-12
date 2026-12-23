"use strict";
// The country as dots, straight from what land.js worked out: the same river,
// the same heights, the same woods. A `Sheet` is a rectangle of dots that lies
// at a fixed place of the country. The map and the sheet of all towns share it.
class Sheet {
  // `ox` and `oy` say which dot of the country is in the upper left corner.
  constructor(w, h, ox = 0, oy = 0) {
    this.w = w;
    this.h = h;
    this.ox = ox;
    this.oy = oy;
    this.buf = new Uint32Array(w * h);
    this.lights = [];
  }
  dot(x, y, v) {
    x -= this.ox;
    y -= this.oy;
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = v;
  }
  box(x, y, w, h, v) {
    const x1 = Math.max(0, x - this.ox),
      x2 = Math.min(this.w, x - this.ox + w),
      y2 = Math.min(this.h, y - this.oy + h);
    for (let j = Math.max(0, y - this.oy); j < y2; j++) this.buf.fill(v, j * this.w + x1, Math.max(x1, x2) + j * this.w);
  }
  // Copies a picture. `lit` keeps its lamps for the night.
  put(cel, x, y, lit = true) {
    x -= this.ox;
    y -= this.oy;
    if (x >= this.w || y >= this.h || x + cel.w <= 0 || y + cel.h <= 0) return;
    const { buf, w } = this,
      { d } = cel;
    const i1 = Math.max(0, -x),
      i2 = Math.min(cel.w, w - x),
      j2 = Math.min(cel.h, this.h - y);
    for (let j = Math.max(0, -y); j < j2; j++) {
      const from = j * cel.w,
        to = (y + j) * w + x;
      for (let i = i1; i < i2; i++) {
        const v = d[from + i];
        if (v) buf[to + i] = v;
      }
    }
    if (lit) for (const l of cel.lights) this.lights.push({ x: x + l.x, y: y + l.y, r: l.r, c: l.c });
  }
  // Mixes one colour into what is there. `k` runs from 0 to 256.
  tint(x, y, v, k) {
    x -= this.ox;
    y -= this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const n = y * this.w + x,
      o = this.buf[n],
      q = 256 - k;
    const rb = ((o & 0xff00ff) * q + (v & 0xff00ff) * k) >>> 8,
      g = ((o & 0xff00) * q + (v & 0xff00) * k) >>> 8;
    this.buf[n] = (0xff000000 | (rb & 0xff00ff) | (g & 0xff00)) >>> 0;
  }
  // A picture that lets the ground through, for ghosts and shadows.
  veil(cel, x, y, v, k) {
    for (let j = 0; j < cel.h; j++) for (let i = 0; i < cel.w; i++) if (cel.d[j * cel.w + i]) this.tint(x + i, y + j, v || cel.d[j * cel.w + i], k);
  }
  // The shadow at the foot of something, every second dot, light from the left.
  shade(x, y, rx, ry = Math.max(1, rx * 0.35), v = SHADE, k = 92) {
    for (let j = -Math.ceil(ry); j <= ry; j++)
      for (let i = -Math.ceil(rx); i <= rx; i++) {
        const q = (i / (rx + 0.3)) ** 2 + (j / (ry + 0.3)) ** 2;
        if (q <= 0.6 || (q <= 1 && (x + i + y + j) & 1)) this.tint(x + i, y + j, v, k);
      }
  }
}
const SHADE = Pix.dye("#33508c");

const Terrain = (() => {
  const { K, dye, hash } = Pix;
  // Four by four thresholds. Two colours meet in this pattern, never in a blend.
  const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], (v) => (v + 0.5) / 16);
  const dyes = (list) => Uint32Array.from(list, dye);
  // For each height: in the shade, level, in the light.
  const SNOW = [
    ["#bcd8ef", "#cbe2f4", "#d8ebf8"],
    ["#c9e0f2", "#d7eaf7", "#e3f2fa"],
    ["#d5e8f5", "#e2f1fa", "#edf8fc"],
    ["#e0eff8", "#edf7fc", "#f7fdfe"],
    ["#eaf5fb", "#f7fcfe", "#ffffff"],
    ["#c0d1e7", "#d5e2f0", "#eaf3f9"],
    ["#aabdda", "#c0d0e6", "#d8e4f1"],
    ["#93a7ca", "#abbcda", "#c7d4e8"],
  ].map(dyes);
  const FLOOR = [
    ["#afd2dd", "#bfdee2", "#cfe8e9"],
    ["#b8d9e0", "#c9e4e6", "#d8eeec"],
    ["#c3e0e4", "#d3eae9", "#e1f3ef"],
    ["#cee7e7", "#ddf0ed", "#ebf8f4"],
    ["#d8ece9", "#e7f5f0", "#f4fcf8"],
  ].map(dyes);
  const CLIFF = dyes(["#93b6db", "#7da3cf", "#6b8fc0", "#5c7db0"]),
    CRAG = dyes(["#7d8fb5", "#66789f", "#55658c", "#46547a"]);
  const WATER = dyes([K.sea5, K.sea4, K.sea3, K.sea2, "#2f7abd"]);
  const C = Object.fromEntries(Object.keys(K).map((k) => [k, dye(k)]));

  const GAP = 60;
  const world = (x, y, tall) => (tall ? { x: y, y: Network.Y - x } : { x, y });
  // Samples at even distances, worked out where they are first looked at and
  // joined by a smooth curve, so that no corner of the grid can be seen.
  class Field {
    constructor(x0, y0, x1, y1, gap, f) {
      this.x0 = x0 - gap;
      this.y0 = y0 - gap;
      this.gap = gap;
      this.cols = Math.ceil((x1 - x0) / gap) + 4;
      this.rows = Math.ceil((y1 - y0) / gap) + 4;
      this.v = new Float32Array(this.cols * this.rows).fill(NaN);
      this.f = f;
    }
    // Adds itself to every dot of a view, or takes the place of what is there.
    spread(view, out, fresh) {
      const { w, h, ox, oy, D } = view,
        { cols, rows, gap, v } = this;
      const limit = (n, max) => Math.max(1, Math.min(n, max - 3));
      const at = new Int32Array(w),
        k = new Float32Array(w * 4);
      let from = cols,
        to = 0,
        x1 = w,
        x2 = 0;
      const weights = (t, into, n) => {
        const s = 1 - t;
        into[n] = (s * s * s) / 6;
        into[n + 1] = (3 * t * t * t - 6 * t * t + 4) / 6;
        into[n + 2] = (3 * s * s * s - 6 * s * s + 4) / 6;
        into[n + 3] = (t * t * t) / 6;
      };
      for (let x = 0; x < w; x++) {
        const u = ((x + ox + 0.5) / D - this.x0) / gap,
          i = Math.floor(u);
        if (!fresh && (i < 1 || i > cols - 3)) {
          at[x] = -1;
          continue;
        }
        const n = limit(i, cols);
        at[x] = n - 1;
        weights(Math.max(0, Math.min(1, u - n)), k, x * 4);
        from = Math.min(from, n - 1);
        to = Math.max(to, n + 2);
        x1 = Math.min(x1, x);
        x2 = Math.max(x2, x + 1);
      }
      const line = new Float32Array(cols),
        q = new Float32Array(4);
      for (let y = 0; y < h; y++) {
        const u = ((y + oy + 0.5) / D - this.y0) / gap,
          j = Math.floor(u);
        if (!fresh && (j < 1 || j > rows - 3)) continue;
        const m = limit(j, rows) - 1;
        weights(Math.max(0, Math.min(1, u - m - 1)), q, 0);
        for (let i = from; i <= to; i++) {
          let sum = 0;
          for (let r = 0; r < 4; r++) {
            const n = (m + r) * cols + i;
            let a = v[n];
            if (a !== a) a = v[n] = this.f(this.x0 + i * gap, this.y0 + (m + r) * gap);
            sum += a * q[r];
          }
          line[i] = sum;
        }
        for (let x = x1, n = y * w + x1; x < x2; x++, n++) {
          const i = at[x];
          if (i < 0) continue;
          const c = x * 4,
            a = line[i] * k[c] + line[i + 1] * k[c + 1] + line[i + 2] * k[c + 2] + line[i + 3] * k[c + 3];
          out[n] = fresh ? a : Math.max(out[n], a);
        }
      }
    }
  }

  // ---- what is worked out once for a country, for each way of holding it
  const memory = new WeakMap();
  function known(country, tall) {
    let all = memory.get(country);
    if (!all) memory.set(country, (all = {}));
    if (all[tall]) return all[tall];
    const xs = country.towns.map((t) => t.x),
      ys = country.towns.map((t) => t.y),
      c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    // Towards the rim the ground becomes level, so that no edge shows.
    const rim = (p) => Math.max(Math.abs(p.x - c.x) / 6600, Math.abs(p.y - c.y) / 5600);
    const mid = tall ? { x: Network.Y - c.y, y: c.x } : c,
      half = tall ? { x: 5700, y: 6700 } : { x: 6700, y: 5700 };
    const field = (f) => new Field(mid.x - half.x, mid.y - half.y, mid.x + half.x, mid.y + half.y, GAP, (x, y) => f(world(x, y, tall)));
    const turn = (p) => (tall ? { x: Network.Y - p.y, y: p.x } : p);
    const rivers = country.rivers.map(({ path, widths }) => {
      let s = 0;
      return path.map((p, i) => {
        const q = turn(p);
        if (i) s += Math.hypot(path[i - 1].x - p.x, path[i - 1].y - p.y);
        return { x: q.x, y: q.y, s, r: widths[i] / 2 };
      });
    });
    const lakes = country.lakes.map((l) => {
      const o = turn(l),
        round = new Float32Array(33);
      const list = l.outline.map((p) => {
        const q = turn(p);
        return { a: (Math.atan2(q.y - o.y, q.x - o.x) / (Math.PI * 2) + 1) % 1, r: Math.hypot(q.x - o.x, q.y - o.y) };
      });
      list.sort((a, b) => a.a - b.a);
      const around = [{ ...list.at(-1), a: list.at(-1).a - 1 }, ...list, { ...list[0], a: list[0].a + 1 }];
      for (let i = 0; i < 33; i++) {
        const a = i / 32,
          n = around.findIndex((q) => q.a >= a) || 1,
          [p, q] = [around[n - 1], around[n]];
        round[i] = p.r + ((q.r - p.r) * (a - p.a)) / (q.a - p.a || 1);
      }
      return { x: o.x, y: o.y, round, reach: Math.max(...round) };
    });
    return (all[tall] = {
      turn,
      rivers,
      lakes,
      hills: new Map(),
      height: field((p) => country.height(p.x, p.y) - Math.max(0, rim(p) - 0.8) * 6),
      woods: field((p) => (rim(p) > 1 || country.shore(p) < 26 ? -0.4 : country.woods(p.x, p.y))),
    });
  }
  // A mountain: the ground it lifts, with a wandering foot, and its summits.
  function range(country, tall, h) {
    const { hills, turn } = known(country, tall),
      id = h.x + "/" + h.y;
    if (!hills.has(id)) {
      const c = turn(h),
        reach = h.long * 1.7 + 60;
      const field = new Field(c.x - reach, c.y - reach, c.x + reach, c.y + reach, 22, (x, y) => {
        const p = world(x, y, tall);
        const dx = (country.noise(p.x / 85, p.y / 85, 31) - 0.5) * 46,
          dy = (country.noise(p.x / 85, p.y / 85, 32) - 0.5) * 46;
        return Land.rise(h, { x: p.x + dx, y: p.y + dy });
      });
      // Fewer and larger summits than in ground.js: dots need room for a face.
      const big = [1.3, 1.75, 0, 2.05, 0, 1.75, 1.3];
      const peaks = Ground.slope(country, h).peaks.map((p, i) => ({ ...p, ...turn(p), size: p.size * big[i % 7] })).filter((p) => p.size).sort((a, b) => a.y - b.y);
      hills.set(id, { h, c, field, peaks, low: Math.max(c.y, ...peaks.filter((p) => Math.abs(p.x - c.x) < 90).map((p) => p.y)) });
    }
    return hills.get(id);
  }

  // ---- water: how far each dot is from the bank, and where along the stream
  function wetting(view, land) {
    const { w, h, ox, oy, D } = view,
      size = w * h;
    const far = new Float32Array(size).fill(1e6),
      along = new Float32Array(size),
      side = new Float32Array(size),
      still = new Uint8Array(size);
    const more = 9 + 3 / D;
    for (const path of land.rivers)
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i],
          thin = 0.75 / D,
          ra = Math.max(a.r, thin),
          rb = Math.max(b.r, thin),
          reach = Math.max(ra, rb) + more;
        const x1 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) * D) - ox),
          x2 = Math.min(w - 1, Math.ceil((Math.max(a.x, b.x) + reach) * D) - ox),
          y1 = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) * D) - oy),
          y2 = Math.min(h - 1, Math.ceil((Math.max(a.y, b.y) + reach) * D) - oy);
        if (x1 > x2 || y1 > y2) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y,
          len = dx * dx + dy * dy || 1,
          l = Math.sqrt(len);
        for (let y = y1; y <= y2; y++) {
          const py = (y + oy + 0.5) / D - a.y;
          for (let x = x1, n = y * w + x1; x <= x2; x++, n++) {
            const px = (x + ox + 0.5) / D - a.x;
            let t = (px * dx + py * dy) / len;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = px - dx * t,
              ey = py - dy * t,
              d = Math.sqrt(ex * ex + ey * ey) - ra - (rb - ra) * t;
            if (d >= far[n]) continue;
            far[n] = d;
            along[n] = a.s + t * l;
            side[n] = (dx * ey - dy * ex) / l;
          }
        }
      }
    for (const o of land.lakes) {
      const reach = o.reach + more,
        x1 = Math.max(0, Math.floor((o.x - reach) * D) - ox),
        x2 = Math.min(w - 1, Math.ceil((o.x + reach) * D) - ox),
        y1 = Math.max(0, Math.floor((o.y - reach) * D) - oy),
        y2 = Math.min(h - 1, Math.ceil((o.y + reach) * D) - oy);
      for (let y = y1; y <= y2; y++)
        for (let x = x1, n = y * w + x1; x <= x2; x++, n++) {
          const px = (x + ox + 0.5) / D - o.x,
            py = (y + oy + 0.5) / D - o.y,
            a = ((Math.atan2(py, px) / (Math.PI * 2) + 1) % 1) * 32,
            i = Math.floor(a),
            d = Math.sqrt(px * px + py * py) - o.round[i] - (o.round[i + 1] - o.round[i]) * (a - i);
          if (d >= far[n]) continue;
          far[n] = d;
          along[n] = px;
          side[n] = py;
          still[n] = 1;
        }
    }
    return { far, along, side, still };
  }

  // ---- one summit, lit from the left
  const FACE = { snow: dyes(["#ffffff", "#e6f1fb", "#cfe0f2"]), dark: dyes(["#c0d4ec", "#a9c1e0", "#8facd2"]), rock: dyes(["#a9b8d4", "#8c9dc0", "#7486ad"]), deep: dyes(["#66779f", "#536389", "#424f74"]) };
  const EDGE = dye("#39466c");
  // The value at x of a line through points in order.
  function through(points, x) {
    for (let i = 1; i < points.length; i++)
      if (x <= points[i][0]) {
        const [a, b] = [points[i - 1], points[i]];
        return a[1] + ((b[1] - a[1]) * Math.max(0, x - a[0])) / (b[0] - a[0] || 1);
      }
    return points.at(-1)[1];
  }
  function summit(sheet, p, D) {
    const k = p.size * D,
      { lean, a, b } = p;
    const cx = Math.round(p.x * D),
      cy = Math.round(p.y * D),
      top = Math.round(-42 * k),
      low = Math.round(31 * k);
    if (low - top < 3) return;
    const left = [[-42, lean], [-19 - b * 6, -17 + lean * 0.8], [1 - a * 9, -36 + lean * 0.3], [25, -60], [36, -60]],
      right = [[-42, lean], [-20 + b * 7, 19 + lean * 0.8], [2 - a * 8, 37 + lean * 0.3], [25, 60], [36, 60]],
      ridge = [[-42, lean], [-19, lean - 1], [-5, 9 + lean * 0.5], [9, 1 + lean * 0.3], [31, 10], [36, 10]],
      snow = [[-60, -11 - b * 5], [-24 + lean * 0.7, -10 - b * 5], [-12 + lean * 0.6, -15], [-5 + lean * 0.6, -3], [3 + lean * 0.6, -16], [13 + lean * 0.7, -7], [19 + lean * 0.8, -14 + b * 7], [60, -14]];
    const fine = k > 0.55;
    for (let y = top; y <= low; y++) {
      const v = y / k,
        jag = fine ? (hash(y >> 1, cx, 5) - 0.5) * 3 : 0;
      const x1 = Math.round(through(left, v) * k + (v > -40 ? jag : 0)),
        x2 = Math.round(through(right, v) * k + (v > -40 ? (hash(y >> 1, cx, 6) - 0.5) * (fine ? 3 : 0) : 0)),
        mid = through(ridge, v) * k + jag * 0.7;
      for (let x = x1; x <= x2; x++) {
        const u = x / k,
          gx = cx + x,
          gy = cy + y;
        // The foot is lost in blown snow.
        const foot = 25 + 6 * (1 - (u / 60) ** 2) - v;
        if (foot < 7 && foot / 7 < BAYER[((gy & 3) << 2) | (gx & 3)] + (hash(gx >> 1, gy, 8) - 0.5) * 0.3) continue;
        const lit = x < mid,
          r = hash(gx >> 1, (gy + (gx >> 1)) >> 1, 7);
        const line = through(snow, u) + (fine ? (hash(gx >> 1, cy, 9) - 0.5) * 7 : 0);
        let tone;
        if (v < line) tone = (lit ? FACE.snow : FACE.dark)[r > 0.86 ? 2 : r > 0.62 || (!lit && x - mid > 9 * k) ? 1 : 0];
        else {
          // Streaks that run down with the slope.
          const streak = hash(Math.floor((gx + (lit ? gy : -gy) * 0.55) / 2), cx, 10),
            drift = streak > 0.8 && v < line + 16 && r > 0.25;
          tone = drift ? (lit ? FACE.snow[1] : FACE.dark[1]) : (lit ? FACE.rock : FACE.deep)[streak < 0.3 ? 2 : streak < 0.66 ? 1 : 0];
        }
        if (fine && (x === x1 || x === x2 || y === top)) tone = v < line && lit ? dye("#8aa6cf") : EDGE;
        sheet.dot(gx, gy, tone);
      }
    }
  }

  // ---- small things lying in the snow
  const TRACE = {
    drift: [["..aaa..", ".abbba.", "a.....b"], ["aaaa...", ".bbbbaa"], [".aaaaaa.", "abbbbbba"]],
    tuft: [["g.g.g", ".gGg.", "..G.."], ["g..g", ".gG."], ["G.g", ".G."]],
    pebble: [[".ww.", "rrRR", ".sss"], ["w.", "rR"]],
    star: [[".w.", "www", ".w."], ["w"]],
    dune: [["....aaaaaaa......", "..aabbbbbbbaaa...", ".abb..........bb.", "a...............b"], ["......aaaa..........", "..aaaabbbbaaaaa.....", "aabbbb.........bbbb."]],
    mound: [["...wwww....", ".wwwwwwww..", "wwwwwwwbba.", "wwbbbbbbaaa", ".aaaaaaaaa."], ["..www..", ".wwwwb.", "wwbbbba", ".aaaaa."]],
    bush: [["...ww....", ".wwwwgw..", "wwgGwggG.", "gGgGGgcGG", "GcGGGGGGG", ".DDDDDDD."], ["..ww..", ".wgwg.", "gGGcGG", ".DDDD."]],
    stump: [[".wwwww.", "wwwwwww", "tTTtTTt", "tTtTTtT", ".DDDDD."]],
    log: [["..wwwwwwwww.", ".wwwwwwwwwww", "tyTTTTTTTTTT", "tytTTtTTTtTt", ".DDDDDDDDDD."]],
    rock: [["..www...", ".wwwwwR.", "rrwwrRRR", "rrrRRRKK", ".KKKKKK."]],
    steps: [["ss...........", ".......ss....", "............."], ["s.s........", "......s.s..", "...........", "..........."]],
  };
  const TRACES = [["drift", 0.36], ["dune", 0.5], ["tuft", 0.62], ["pebble", 0.7], ["star", 0.81], ["mound", 0.88], ["steps", 0.92], ["bush", 0.957], ["rock", 0.985], ["stump", 0.994], ["log", 1]];
  const LEGEND = { a: dye("#b9d3eb"), b: C.white, g: dye("#7fa39b"), G: dye("#52807f"), w: C.white, r: C.rock3, R: C.rock2, K: C.rock1, s: dye("#a6c4e2"), c: C.red2, D: dye("#8fb0cf"), t: C.wood3, T: C.wood2, y: C.wood4 };
  function litter(sheet, view, open) {
    const { D, w, h } = view,
      cell = 46,
      dense = Math.min(1, ((cell * D) / 24) ** 2) * 0.62;
    if (dense < 0.01) return;
    const i1 = Math.floor(sheet.ox / D / cell),
      i2 = Math.ceil((sheet.ox + w) / D / cell),
      j1 = Math.floor(sheet.oy / D / cell),
      j2 = Math.ceil((sheet.oy + h) / D / cell);
    for (let j = j1; j <= j2; j++)
      for (let i = i1; i <= i2; i++) {
        if (hash(i, j, 61) > dense) continue;
        const gx = Math.round((i + 0.1 + 0.8 * hash(i, j, 62)) * cell * D),
          gy = Math.round((j + 0.1 + 0.8 * hash(i, j, 63)) * cell * D);
        const luck = hash(i, j, 64),
          // Far away only what is flat stays: a log must not outgrow a tree.
          [name] = TRACES.find(([, to]) => (D > 0.33 ? luck : luck * 0.81) <= to),
          art = TRACE[name][Math.floor(hash(i, j, 65) * TRACE[name].length)];
        if (!open(gx, gy, art[0].length)) continue;
        art.forEach((row, y) => [...row].forEach((ch, x) => LEGEND[ch] && sheet.dot(gx + x, gy + y, LEGEND[ch])));
      }
  }

  // Heights at which a fir is drawn. In between it would only differ by a dot.
  const TALL = [3, 4, 5, 6, 7, 8, 9, 11, 13, 15, 18, 21, 24, 28, 32, 37, 42, 48, 55];
  const grown = (size, D) => {
    const want = 41 * size * D + 1.4;
    let best = TALL[0];
    for (const v of TALL) if (Math.abs(v - want) < Math.abs(best - want)) best = v;
    return best;
  };
  // Where every tree of a view stands, the front ones last.
  function plant(view, trees) {
    const { D, ox, oy, w, h, tall } = view,
      out = [];
    const { turn } = known(view.country, tall);
    for (const t of trees) {
      const p = turn(t),
        gx = Math.round(p.x * D),
        gy = Math.round((p.y + 19 * t.size) * D),
        high = grown(t.size, D);
      if (gx < ox - high || gx > ox + w + high || gy < oy - 2 || gy > oy + h + high + 3) continue;
      out.push({ x: gx, y: gy, h: high, look: (hash(Math.round(t.x), Math.round(t.y), 3) * 3) | 0 });
    }
    return out.sort((a, b) => a.y - b.y);
  }
  function tree(sheet, t, lean = 0) {
    const cel = Cast.fir(t.h, t.look, lean);
    sheet.put(cel, t.x - (cel.w >> 1), t.y - cel.h + 2, false);
  }

  // Paints the ground of one view. `hills` are the mountains that may be
  // seen, `trees` the firs, `more` draws what people have put there.
  function paint(view, { hills = [], trees = [], sway = false, more } = {}) {
    const { w, h, ox, oy, D, tall, country } = view,
      size = w * h,
      land = known(country, tall),
      sheet = new Sheet(w, h, ox, oy),
      { buf } = sheet;
    const high = new Float32Array(size),
      wood = new Float32Array(size),
      rise = new Float32Array(size);
    land.height.spread(view, high, true);
    land.woods.spread(view, wood, true);
    const ranges = hills
      .map((v) => range(country, tall, v))
      .filter(({ h: v, c }) => {
        const reach = v.long * 1.7 + 120;
        return (c.x + reach) * D > ox && (c.x - reach) * D < ox + w && (c.y + reach) * D > oy && (c.y - reach) * D < oy + h;
      });
    for (const r of ranges) r.field.spread(view, rise, false);
    const { far, along, side, still } = wetting(view, land);
    const level = new Uint8Array(size);
    for (let n = 0; n < size; n++) {
      const a = high[n],
        r = rise[n];
      level[n] = r > 8 ? (r > 34 ? (r > 66 ? 7 : 6) : 5) : a > 0.45 ? (a > 0.76 ? 4 : a > 0.6 ? 3 : 2) : a > 0.3 ? 1 : 0;
      if (r > 0) high[n] = a + r / 130;
    }
    // A step of the ground shows its face where it looks at us.
    const deep = D > 0.95 ? 9 : D > 0.5 ? 8 : D > 0.3 ? 6 : D > 0.18 ? 4 : D > 0.09 ? 3 : D > 0.05 ? 2 : 1;
    const drop = new Uint8Array(w),
      craggy = new Uint8Array(w),
      bank = Math.max(1.2, 6.5 * D),
      steep = 130 * D;
    const wet = { x: [], y: [], a: [], s: [], d: [], still: [] };
    for (let y = 0, n = 0; y < h; y++)
      for (let x = 0; x < w; x++, n++) {
        const gx = x + ox,
          gy = y + oy,
          b = BAYER[((gy & 3) << 2) | (gx & 3)],
          l = level[n],
          d = far[n] * D;
        if (y && level[n - w] > l) {
          drop[x] = deep + (level[n - w] - l > 1 && deep > 2 ? 1 : 0);
          craggy[x] = level[n - w] > 4 ? 1 : 0;
        }
        const face = drop[x];
        if (face) drop[x]--;
        if (d < 0) {
          // The far bank throws a dark line on the water, the near one a light one.
          drop[x] = 0;
          const up = y ? far[n - w] * D : d,
            up2 = y > 1 ? far[n - 2 * w] * D : up;
          const depth = -d + (b - 0.5) * 1.6;
          let v = depth < 1.1 ? WATER[1] : depth < 3.4 ? WATER[2] : depth < 9 ? WATER[3] : WATER[4];
          if (up >= 0) v = C.sea0;
          else if (up2 >= 0 && D > 0.12) v = C.sea1;
          else if (-d < 1) v = WATER[0];
          buf[n] = v;
          if (-d >= 1 && up2 < 0) {
            wet.x.push(x);
            wet.y.push(y);
            wet.a.push(along[n] * D);
            wet.s.push(side[n] * D);
            wet.d.push(-d);
            wet.still.push(still[n]);
          }
          continue;
        }
        if (d < bank) {
          const under = y + 1 < h && far[n + w] * D < 0;
          buf[n] = under ? C.snow3 : d < bank - 1 || b > 0.4 ? (hash(gx >> 2, gy >> 1, 12) > 0.8 ? C.snow1 : C.white) : C.snow1;
          drop[x] = 0;
          continue;
        }
        if (face) {
          // Snow hangs over the edge, and dark streaks run down below it.
          const total = deep,
            row = total - face,
            r = hash(gx >> 1, craggy[x], 13);
          if (row <= 0 && r > 0.45) buf[n] = C.white;
          else {
            const tones = craggy[x] ? CRAG : CLIFF;
            const k = (row / total) * 3.4 + (r - 0.5) * 1.5 + (b - 0.5) * 0.5;
            buf[n] = tones[k < 0.6 ? 0 : k < 1.7 ? 1 : k < 2.8 ? 2 : 3];
          }
          continue;
        }
        const slope = x && y && x < w - 1 && y < h - 1 ? (high[n + w + 1] - high[n - w - 1]) * steep : 0;
        const v = slope + (b - 0.5) * 0.34,
          tone = v > 0.42 ? 2 : v < -0.42 ? 0 : 1;
        const green = l < 5 && (wood[n] - 0.004) * 9 + (b - 0.5) * 0.36 > 0;
        let c = (green ? FLOOR : SNOW)[l][tone];
        // The rim of a step catches the light, its foot lies in the shade.
        if (y + 1 < h && level[n + w] < l) c = C.white;
        else if (x && level[n - 1] < l) c = C.white;
        else if (x + 1 < w && level[n + 1] < l) c = SNOW[l][0];
        else if (y > deep + 1 && deep > 1 && (level[n - w * (deep + 1)] > l || (b > 0.4 && level[n - w * (deep + 2)] > l))) c = SNOW[l][0];
        buf[n] = c;
      }
    const plain = (gx, gy, r) => {
      const x = gx - ox,
        y = gy - oy;
      if (x < 1 || y < 1 || x + r >= w || y + 5 >= h) return false;
      const n = y * w + x,
        m = n + r + 3 * w;
      return far[n] * D > 6 && far[m] * D > 6 && rise[n] < 6 && rise[m] < 6 && level[n] === level[m] && level[n] === level[n + r] && level[n] === level[n + 3 * w] && level[Math.max(0, n - deep * w)] === level[n];
    };
    litter(sheet, view, plain);
    for (const r of ranges) for (const p of r.peaks) summit(sheet, p, D);
    const planted = plant(view, trees);
    if (D > 0.16) for (const t of planted) if (t.h > 5) sheet.shade(t.x + Math.round(t.h * 0.16), t.y, Math.max(1, t.h * 0.3), Math.max(1, t.h * 0.09));
    if (!sway) for (const t of planted) tree(sheet, t);
    more?.(sheet);
    return {
      ...view,
      sheet,
      ranges,
      trees: sway ? planted : [],
      wet: { x: Int16Array.from(wet.x), y: Int16Array.from(wet.y), a: Float32Array.from(wet.a), s: Float32Array.from(wet.s), d: Float32Array.from(wet.d), still: Uint8Array.from(wet.still) },
    };
  }

  // The water moves on: glints run down the middle, ice drifts along.
  function flow(sheet, ground, time) {
    const { wet, D } = ground,
      dx = ground.ox - sheet.ox,
      dy = ground.oy - sheet.oy,
      { buf, w, h } = sheet;
    const gap = D > 0.4 ? 5 : 4,
      fast = Math.max(2.5, 17 * D),
      beat = Math.floor(time * 3);
    for (let i = 0; i < wet.x.length; i++) {
      const x = wet.x[i] + dx,
        y = wet.y[i] + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const s = wet.s[i],
        a = wet.a[i],
        d = wet.d[i],
        calm = wet.still[i],
        lane = Math.round(s / gap),
        seed = hash(lane, calm, 21);
      let v = 0;
      if (Math.abs(s - lane * gap) <= 0.5) {
        const run = calm ? time * (seed > 0.5 ? 1.6 : -1.6) : time * fast * (0.75 + 0.5 * seed),
          loop = 34 + Math.floor(seed * 22),
          p = (((a - run + seed * 400) % loop) + loop) % loop,
          len = 5 + Math.floor(seed * 9);
        if (p < len) v = p > len - 3 && p < len - 1 ? C.white : d < 3 ? WATER[0] : WATER[1];
      }
      // Pieces of ice, slower than the water, where it is wide enough.
      if (!calm && gap === 5 && d > 2.2) {
        const loop = 150,
          run = a - time * fast * 0.42,
          k = Math.floor(run / loop),
          c = (hash(k, 3, 22) - 0.5) * 9,
          r = 2.4 + hash(k, 4, 22) * 2.2,
          u = run - k * loop - 40 - hash(k, 5, 22) * 60,
          q = (u / (r * 1.25)) ** 2 + ((s - c) / r) ** 2;
        if (q < 1) v = q > 0.62 ? C.snow2 : C.white;
      }
      if (!v && d > 1.5 && hash(wet.x[i] + ground.ox, wet.y[i] + ground.oy, 1000 + ((beat + lane) >> 1)) > 0.9965) v = C.white;
      if (v) buf[y * w + x] = v;
    }
  }
  return { paint, flow, tree, known, range, plant, grown, hash, BAYER, C };
})();
