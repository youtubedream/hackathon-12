"use strict";
// The pictures inside the windows: the postcards of a new town and of the
// morning, the lessons of the handbook, the dial of the clock and the curves
// of the report. Each is a small canvas of dots that keeps moving as long as
// it can be seen. A canvas says with data-dots which picture it wants.
const Scenes = (() => {
  const { K, dye, hash, make, keep, ramp, digits } = Pix;
  const { BAYER, C } = Terrain;
  const TAU = Math.PI * 2;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const grain = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];
  const mix = (tones, k, x, y) => tones[Math.max(0, Math.min(tones.length - 1, Math.floor(k * (tones.length - 1) + grain(x, y))))];
  const dyes = (list) => list.map(dye);

  // Words in the same letters as the page, cut to whole dots.
  function letters(text, tone, size = 10) {
    return keep(["letters", text, tone, size, document.fonts.check(`${size}px Pixel${size}`)].join(), () => {
      const c = document.createElement("canvas"),
        ctx = c.getContext("2d", { willReadFrequently: true }),
        font = `${size}px Pixel${size}, sans-serif`;
      ctx.font = font;
      const w = Math.ceil(ctx.measureText(text).width) + 2;
      c.width = w;
      c.height = size + 4;
      ctx.font = font;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(text, 1, size);
      const { data } = ctx.getImageData(0, 0, w, c.height);
      return make(w, c.height, (cel) => {
        for (let i = 0; i < w * c.height; i++) if (data[i * 4 + 3] > 120) cel.dot(i % w, Math.floor(i / w), tone);
      });
    });
  }
  const middle = (sheet, cel, x, y) => sheet.put(cel, Math.round(x - cel.w / 2), Math.round(y - cel.h / 2), false);

  // ---- postcards: a valley between two towns, at night or in the morning
  const SKY = {
    night: dyes(["#13142f", "#1a2150", "#22307a", "#2f4a9c", "#4470ba", "#6fa3d0", "#a9d3dd"]),
    morning: dyes(["#64308c", "#97418f", "#d2577c", "#f2705f", "#ff9f64", "#ffd07c", "#fff0b4"]),
  };
  function valleyBack(w, h, night) {
    const sheet = new Sheet(w, h),
      sky = night ? SKY.night : SKY.morning,
      low = Math.round(h * 0.62);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sheet.dot(x, y, mix(sky, (y / low) ** 1.15, x, y));
    // Moon or sun with its rings of light.
    const sx = Math.round(w * 0.63),
      sy = Math.round(h * (night ? 0.24 : 0.46)),
      r = Math.round(h * (night ? 0.1 : 0.14));
    for (let y = sy - r * 4; y < sy + r * 4; y++)
      for (let x = sx - r * 4; x < sx + r * 4; x++) {
        const d = Math.hypot(x - sx, y - sy) / r;
        if (d <= 1) sheet.dot(x, y, night ? (Math.hypot(x - sx + r * 0.45, y - sy - r * 0.3) / r < 0.82 ? dye("#e8dfb0") : C.gold4) : d > 0.8 ? C.gold3 : C.gold4);
        else if (d < 3.6 && (3.6 - d) / 3.4 > grain(x, y)) sheet.tint(x, y, night ? dye("#8fb6e6") : C.gold3, d < 2 ? 88 : 44);
      }
    if (night) sheet.box(sx - 3, sy - 2, 2, 2, dye("#d8cb94")), sheet.box(sx + 2, sy + 3, 2, 1, dye("#d8cb94"));
    // Two chains of mountains, lit from the side of the light.
    const chain = (base, tall, step, seed, lit, dark, white, shade) => {
      const tops = [];
      for (let i = -1; i <= w / step + 1; i++) tops.push([i * step + hash(i, seed) * step * 0.6, base - tall * (0.45 + 0.55 * hash(i, seed + 1))]);
      for (let x = 0; x < w; x++) {
        let best = null;
        for (const [tx, ty] of tops) {
          const slope = 0.72 + 0.25 * hash(Math.round(tx), seed + 2),
            y = ty + Math.abs(x - tx) * slope + (hash(x >> 1, seed + 3) - 0.5) * 2;
          if (!best || y < best.y) best = { y, tx, ty };
        }
        for (let y = Math.round(best.y); y < base + 12; y++) {
          if (y < 0 || y >= h) continue;
          const ridge = best.tx + (hash(y >> 1, seed + 4) - 0.5) * 5 + (y - best.ty) * 0.18,
            bright = x > ridge === true,
            cap = y - best.ty < tall * 0.3 + (hash(x >> 1, seed + 5) - 0.5) * 7;
          sheet.dot(x, y, cap ? (bright ? white : shade) : bright ? lit : dark);
        }
      }
    };
    const far = night ? ["#5f86c4", "#4a6cae", "#dbe9fa", "#9ab8e2"] : ["#d9798a", "#a8618f", "#ffe9d2", "#f3b6a4"],
      near = night ? ["#41609f", "#2f4785", "#c3d8f2", "#7d9dd0"] : ["#a35d8a", "#744579", "#ffdcc4", "#cf8f9d"];
    chain(low, h * 0.42, 38, 11, ...dyes(far));
    chain(low + 4, h * 0.27, 27, 31, ...dyes(near));
    // The dark edge of the woods and the snow in front of it.
    for (let x = -4; x < w + 4; x += 3) {
      const t = 7 + Math.floor(hash(x, 51) * 7),
        cel = Cast.fir(t, x % 3);
      const flat = keep(["dim", t, x % 3, night].join(), () => cel.flat(night ? "#1d3560" : "#5a3a6c"));
      sheet.put(flat, x, low + 5 - t, false);
    }
    const snow = night ? dyes(["#5d7fc0", "#86a6d8", "#aec8ea", "#cfe1f5", "#eaf4fc"]) : dyes(["#c98fa8", "#e8b2ae", "#fbd3bd", "#ffe8d2", "#fff8ea"]);
    for (let x = 0; x < w; x++) {
      const edge = low + 3 + Math.sin(x / 31) * 2.5 + Math.sin(x / 13 + 2) * 1.2,
        front = h * 0.84 + Math.sin(x / 44 + 1.5) * 4 + Math.sin(x / 17) * 1.5;
      for (let y = Math.round(edge); y < h; y++) {
        const k = y < front ? 0.35 + (y - edge) / (front - edge) * 0.45 : 0.62 + Math.min(1, (y - front) / 10) * 0.38;
        sheet.dot(x, y, y === Math.round(edge) || y === Math.round(front) ? snow[4] : mix(snow, k, x, y));
      }
    }
    return sheet;
  }
  const backs = new Map();
  const still = (name, draw) => {
    if (!backs.has(name)) {
      if (backs.size > 24) backs.clear();
      backs.set(name, draw());
    }
    return backs.get(name);
  };
  function valley(sheet, t, name) {
    const { w, h, buf } = sheet,
      night = name !== "morning",
      low = Math.round(h * 0.62);
    buf.set(still(["valley", w, h, night].join(), () => valleyBack(w, h, night)).buf);
    if (night) {
      for (let i = 0; i < w / 5; i++) {
        const x = Math.floor(hash(i, 71) * w),
          y = Math.floor(hash(i, 72) ** 1.4 * low * 0.7),
          beat = (Math.floor(t * 2 + hash(i, 73) * 9) % 7) / 7;
        if (beat < 0.75) sheet.dot(x, y, hash(i, 74) > 0.7 ? C.gold3 : C.white);
        else if (hash(i, 74) > 0.8) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) sheet.dot(x + a, y + b, C.white);
      }
      // One falling star now and then.
      const fall = (t % 7) / 0.7;
      if (fall < 1) for (let i = 0; i < 9; i++) sheet.dot(Math.round(w * 0.12 + fall * 60 - i), Math.round(6 + fall * 20 - i * 0.33), i < 3 ? C.white : C.blue3);
    } else {
      // Clouds drift by, their lower edge in the colour of the sun.
      for (let i = 0; i < 4; i++) {
        const y = 8 + i * 7,
          len = 26 + hash(i, 81) * 30,
          x = ((hash(i, 82) * w + t * (2 + i)) % (w + len * 2)) - len;
        for (let r = 0; r < 4; r++) {
          const a = Math.round(x + [6, 2, 0, 5][r] + hash(i, r, 83) * 5),
            n = Math.round(len * [0.45, 0.8, 1, 0.7][r]);
          sheet.box(a, y + r, n, 1, r === 3 ? C.gold3 : r === 0 ? C.white : dye("#ffe1cf"));
        }
      }
    }
    // The frozen stream from the woods down to the front.
    for (let y = low + 6; y < h; y++) {
      const k = (y - low - 6) / (h - low - 6),
        mid = w * 0.46 + Math.sin(k * 5 + 0.5) * w * 0.045 - k * w * 0.05,
        r = 1.5 + k * k * w * 0.07;
      for (let x = Math.round(mid - r); x <= mid + r; x++) {
        const edge = Math.abs(x - mid) > r - 1.2,
          glint = hash(x >> 2, y, Math.floor(t * 2)) > 0.965;
        sheet.dot(x, y, edge ? C.white : glint ? C.white : mix(night ? [C.sea0, C.sea1, C.sea2] : [C.sea2, C.sea3, dye("#ffcf9a")], 1 - k, x, y));
      }
    }
    // Houses, small ones behind and large ones in front.
    const f = Math.floor(t * 3);
    const homes = [
      [0.31, 0.73, "toy", 1], [0.4, 0.76, "game", 2], [0.57, 0.74, "toy", 0], [0.66, 0.78, "game", 1],
      [0.14, 0.93, "game", 1, true], [0.82, 0.95, "toy", 0, true],
    ];
    const smoke = (x, y, seed) => {
      for (let i = 0; i < 4; i++) {
        const k = ((t * 0.35 + i / 4 + hash(seed, 91)) % 1 + 1) % 1,
          sx = Math.round(x + Math.sin(k * 5 + seed) * 2 + k * 5),
          sy = Math.round(y - k * 16),
          tone = night ? dye("#b9cdec") : C.white;
        if (k < 0.3) sheet.dot(sx, sy, tone);
        else for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (k < 0.75 || (a + b) & 1) sheet.dot(sx + a, sy + b, tone);
      }
    };
    homes.forEach(([x, y, job, look, big], i) => {
      const cel = big ? Cast.house(job, look, f & 3, true) : Cast.hut(job, look, f & 3, true),
        px = Math.round(x * w - cel.w / 2),
        py = Math.round(y * h - cel.h);
      if (px < -cel.w || px > w) return;
      sheet.shade(Math.round(x * w) + 3, Math.round(y * h) - 1, cel.w * 0.5, cel.w * 0.12);
      smoke(px + (big ? 28 : 15), py + 2, i);
      sheet.put(cel, px, py);
    });
    // Poles, and the light that runs along the line between the towns.
    const poles = [-0.12, 0.235, 0.5, 0.735, 1.1].map((x, i) => [Math.round(x * w), Math.round(h * [0.95, 0.9, 0.84, 0.88, 0.95][i])]),
      tall = Math.round(h * 0.5),
      wood = dye(night ? "#1d2247" : "#4a2a45");
    for (const [x, y] of poles) {
      sheet.box(x, y - tall, 2, tall, wood);
      sheet.box(x - 5, y - tall + 3, 12, 1, wood);
      sheet.box(x - 4, y - tall + 8, 10, 1, wood);
      for (const a of [-5, 6]) sheet.box(x + a, y - tall + 1, 1, 2, C.white);
    }
    for (let i = 1; i < poles.length; i++) {
      const [ax, ay] = poles[i - 1],
        [bx, by] = poles[i];
      for (const [dx, dy] of [[-5, 3], [6, 3]])
        for (let x = ax + dx; x <= bx + dx; x++) {
          const k = (x - ax - dx) / (bx - ax),
            y = Math.round(ay - tall + dy + (by - ay) * k + Math.sin(k * Math.PI) * 9);
          sheet.dot(x, y, wood);
          const run = (((dx < 0 ? x : -x) - t * 46) % 74 + 74) % 74;
          if (run < 5) sheet.dot(x, y, run < 2 ? C.white : dx < 0 ? C.gold2 : C.mint2);
          if (run === 1) sheet.dot(x, y - 1, C.gold3), sheet.dot(x, y + 1, C.gold3);
        }
    }
    for (const [x, y, s] of [[0.035, 1.06, 48], [0.25, 0.99, 24], [0.93, 1.08, 55], [0.985, 1.0, 37], [0.72, 1.03, 21]]) {
      const cel = Cast.fir(s, 1, calm.matches ? 0 : Math.round(Math.sin(t * 0.9 + x * 9)));
      sheet.put(cel, Math.round(x * w - cel.w / 2), Math.round(y * h - cel.h), false);
    }
    // In the morning Santa flies home.
    if (!night) {
      const cel = Cast.sleigh(Math.floor(t * 12)),
        x = Math.round(((t * 34 + w * 0.5) % (w * 1.9)) - w * 0.62);
      sheet.put(cel, x, Math.round(-4 + Math.sin(t * 1.3) * 2), false);
    }
    snowfall(sheet, t, night ? 0.9 : 0.5);
    if (night) dusk(sheet);
  }
  function snowfall(sheet, t, k = 1) {
    const { w, h } = sheet;
    for (let i = 0; i < (w * h * k) / 260; i++) {
      const v = 5 + hash(i, 1, 7) * 9,
        x = Math.floor((hash(i, 2, 7) * w + Math.sin(t * 0.7 + i) * 4 + t * 3) % w),
        y = Math.floor((hash(i, 3, 7) * h + t * v) % h);
      sheet.dot(x, y, C.white);
      if (v > 12) sheet.dot(x + 1, y, C.white);
    }
  }
  // Lamps throw warm light around them.
  function dusk(sheet) {
    for (const l of sheet.lights) {
      const r = l.r * 1.4;
      for (let y = -r; y <= r; y++)
        for (let x = -r; x <= r; x++) {
          const d = Math.hypot(x, y) / r;
          if (d < 1 && (1 - d) * 0.9 > grain(l.x + x, l.y + y)) sheet.tint(Math.round(l.x + x), Math.round(l.y + y), dye(l.c), 46);
        }
    }
  }

  // ---- lessons. Places are given on a field of 330 by 112 as in scenes.js.
  const at = (points, k) => {
    // The place a share of the way along a line.
    let whole = 0;
    const parts = points.slice(1).map((p, i) => {
      const l = Math.hypot(p[0] - points[i][0], p[1] - points[i][1]);
      whole += l;
      return l;
    });
    let left = whole * k;
    for (let i = 0; i < parts.length; i++) {
      if (left <= parts[i] || i === parts.length - 1) {
        const q = parts[i] ? Math.min(1, left / parts[i]) : 0;
        return [points[i][0] + (points[i + 1][0] - points[i][0]) * q, points[i][1] + (points[i + 1][1] - points[i][1]) * q];
      }
      left -= parts[i];
    }
    return points[0];
  };
  function stage(sheet, t, topic) {
    const { w, h } = sheet,
      k = w / 330;
    const X = (x) => Math.round(x * k),
      Y = (y) => Math.round(h / 2 + (y - 56) * Math.min(k, h / 112));
    const paint = {
      cable(points, tone, { dash = 0, upto = 1, run = 0, thin = false } = {}) {
        const [, dark, base, light] = ramp(tone),
          list = points.map(([x, y]) => [X(x), Y(y)]),
          steps = [];
        for (let i = 1; i < list.length; i++) {
          const [a, b] = [list[i - 1], list[i]],
            n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1);
          for (let j = i > 1 ? 1 : 0; j <= n; j++) steps.push([Math.round(a[0] + ((b[0] - a[0]) * j) / n), Math.round(a[1] + ((b[1] - a[1]) * j) / n)]);
        }
        const shown = steps.slice(0, Math.ceil(steps.length * upto)).filter((_, i) => !dash || (((i - Math.floor(t * run)) % dash) + dash) % dash < dash * 0.56);
        const r = thin ? 1 : 2;
        for (const [x, y] of shown) sheet.shade(x + 1, y + 3, 1, 1);
        for (const [x, y] of shown) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.abs(i) + Math.abs(j) < r * 2) sheet.dot(x + i, y + j, C.ink);
        for (const [x, y] of shown) sheet.box(x - r + 1, y - r + 1, r * 2 - 1, r * 2 - 1, dye(base));
        shown.forEach(([x, y], i) => {
          sheet.dot(x - r + 1, y - r + 1, dye(light));
          if (r > 1) sheet.dot(x + 1, y + 1, dye(dark));
          if (!dash && (((i - Math.floor(t * 26)) % 16) + 16) % 16 < 3) sheet.dot(x, y, C.gold4);
        });
      },
      ride(points, cel, dur = 3, delay = 0, to = 1) {
        const u = (((t + delay) / dur) % 1) * to,
          [x, y] = at(points, calm.matches ? 0.5 : u);
        middle(sheet, cel, X(x), Y(y) - 2 + (Math.floor(t * 6 + delay) & 1));
      },
      put(cel, x, y) {
        sheet.shade(X(x) + 2, Y(y) + (cel.h >> 1) - 2, cel.w * 0.42, 2);
        middle(sheet, cel, X(x), Y(y));
      },
      home: (x, y = 56, job = "game", look = 1) => paint.put(Cast.hut(job, look, Math.floor(t * 3) & 3, true), x, y - 4),
      santa: (x, y = 56, job = "game") => paint.put(Cast.elf(job, Math.floor(t * 2.5) & 1, (t + x) % 3.4 < 0.15), x, y - 6),
      kit: (kind, x, y = 56) => paint.put(Cast.box(kind, Math.floor(t * 4) & 3, true), x, y - 4),
      sign(x, y, icon, tone, pop = 0) {
        const cel = keep(["sign", icon, tone].join(), () => make(18, 18, (c) => {
          c.box(1, 1, 16, 16, tone).box(1, 1, 16, 1, ramp(tone)[3]).box(1, 16, 16, 1, ramp(tone)[1]);
          for (const [a, b] of [[1, 1], [16, 1], [1, 16], [16, 16]]) c.dot(a, b, 0);
          c.rim("ink");
          Pix.stamp(c, icon, 3, 3, "white", ramp(tone)[3]);
        }));
        middle(sheet, cel, X(x), Y(y) + (pop ? -(Math.floor(t * pop) & 1) : 0));
      },
      text: (x, y, words, tone = "#1b1c36", size = 10) => middle(sheet, letters(words, tone, size), X(x), Y(y)),
      disc(x, y, rx, ry, tone) {
        const cx = X(x), cy = Y(y), a = rx * k, b = ry * k;
        for (let j = -Math.ceil(b); j <= b; j++)
          for (let i = -Math.ceil(a); i <= a; i++) {
            const q = Math.hypot(i / a, j / b);
            if (q > 1) continue;
            if (q > 1 - 1.4 / Math.min(a, b)) {
              if ((Math.floor(((Math.atan2(j, i) + Math.PI) / TAU) * 28 + t * 2) & 1) === 0) sheet.dot(cx + i, cy + j, dye(tone));
            } else if ((i + j) & 1) sheet.tint(cx + i, cy + j, dye(tone), 60);
          }
      },
    };
    const letter = (small = true) => Cast.letter(Math.floor(t * 4) & 1, small),
      gift = (look = 0) => Cast.parcel(look, true),
      junk = () => Cast.junk(Math.floor(t * 5) & 1, true);
    const red = "#d33a40", blue = "#3f80e0", green = "#128170", amber = "#f9bf3b", teal = "#2f8f9c", radio = Network.devices.radio.color, isp = Network.devices.isp.color;
    const P = paint;
    const direct = [[39, 56], [292, 56]],
      back = [[292, 56], [39, 56]];
    // What happens at a gate in the middle of the line.
    const gate = (icon) => {
        const x = 165, y = 56;
        P.kit("firewall", x, y);
        P.sign(x, y - 30, icon, green, 2);
      },
      guard = () => (P.cable([[30, 56], [165, 56]], blue), P.cable([[165, 56], [300, 56]], green)),
      sides = () => (P.home(27), P.santa(303)),
      attack = (many) => {
        for (let i = 0; i < many; i++) {
          const y = many === 1 ? 24 : 14 + 19 * i,
            u = ((t + i * 0.47) / 2.4) % 1,
            line = [[43, y], [112, y], [142, 50]];
          if (u < 0.72) P.ride(line, junk(), 2.4, i * 0.47, 1 / 0.72);
          else if (u < 0.86) {
            const [x, yy] = line[2];
            for (let n = 0; n < 6; n++) sheet.dot(Math.round(X(x) + Math.cos(n * 1.05) * (u - 0.7) * 60), Math.round(Y(yy) + Math.sin(n * 1.05) * (u - 0.7) * 60), n & 1 ? C.gold3 : C.red3);
          }
        }
      };
    const beat = (span) => (calm.matches ? 0.7 : (t % span) / span);
    const show = {
      connect() {
        const u = beat(4), grow = Math.min(1, u / 0.45);
        P.cable([[36, 56], [165, 56]], green);
        P.cable([[286, 56], [165, 56]], red, { upto: grow });
        if (u > 0.5) P.ride([[286, 56], [36, 56]], letter(), 2, 0);
        P.santa(36, 56, "toy"); P.kit("router", 165); P.home(291, 56, "toy", 0);
        P.text(46, 100, "サンタ側", "#0b4f50"); P.text(284, 100, "家側", "#2a50aa");
        const [hx, hy] = at([[286, 56], [165, 56]], grow);
        if (u < 0.55) sheet.put(Cast.hand(), X(hx) - 3, Y(hy) + 2, false);
      },
      specialists() {
        const upper = [[34, 56], [83, 56], [112, 26], [285, 26]], lower = [[34, 56], [83, 56], [112, 86], [285, 86]];
        P.cable(upper, red); P.cable(lower, blue);
        P.ride(upper, letter(), 3.2, 1); P.ride(lower, letter(), 3.2, 2.6);
        P.kit("router", 35); P.santa(290, 28, "toy"); P.santa(290, 88, "game");
        P.sign(240, 14, "toy", red); P.sign(240, 74, "game", blue);
      },
      remove() {
        const u = beat(3);
        P.cable([[35, 56], [295, 56]], red, { dash: u > 0.7 ? 7 : 0 });
        P.home(35); P.santa(295);
        if (u < 0.75) P.kit("router", 165);
        const n = 26;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU - Math.PI / 2, on = i / n < u / 0.7;
          sheet.box(Math.round(X(165) + Math.cos(a) * 19) - 1, Math.round(Y(54) + Math.sin(a) * 19) - 1, 2, 2, on ? C.red2 : C.white);
        }
        P.sign(207, 88, "eraser", red, 3);
      },
      reputation() {
        P.cable([[30, 56], [300, 56]], blue); P.ride(direct, letter(), 3.6); sides();
        P.sign(165, 56, "heart-crack", red, 3);
        const u = beat(1.8);
        if (u < 0.8) P.text(165, 30 - u * 12, "-3", "#97213d", 12);
      },
      ip() {
        P.cable([[30, 56], [300, 56]], blue); P.ride(direct, letter(), 3.6); P.ride(back, gift(1), 3.6, 1.8);
        sides(); P.kit("router", 165);
      },
      "routing-0"() { reroute(false); },
      "routing-3"() { reroute(true); },
      "routing-1"() {
        [51, 165, 279].forEach((x, i) => { P.disc(x, 58, 50, 46, teal); P.text(x, 22, "AS " + (i + 1), "#17504f"); });
        P.cable([[51, 64], [279, 64]], teal); P.ride([[54, 64], [279, 64]], letter(), 3, 2);
        for (const x of [51, 165, 279]) P.kit("router", x, 64);
      },
      "routing-2"() {
        P.cable([[30, 56], [300, 56]], blue); P.cable([[40, 22], [105, 22], [139, 56]], red);
        P.put(letter(), 48, 56); P.put(letter(), 88, 56);
        P.ride([[40, 22], [105, 22], [139, 56], [292, 56]], gift(1), 3, 1.3);
        P.kit("router", 165); P.santa(303); P.sign(30, 22, "timer", red, 2); P.text(68, 88, "20秒");
      },
      radio() {
        P.disc(222, 56, 104, 52, radio);
        P.cable([[35, 56], [205, 56]], amber);
        P.cable([[205, 56], [278, 26]], radio, { dash: 6, run: 9, thin: true }); P.cable([[205, 56], [286, 88]], radio, { dash: 6, run: 9, thin: true });
        P.ride([[280, 24], [205, 56], [40, 56]], letter(), 3.2); P.ride([[40, 56], [205, 56], [286, 88]], gift(0), 3.2, 1.6);
        P.kit("router", 35); P.kit("radio", 205); P.home(284, 28); P.home(290, 90, "toy", 0);
      },
      "business-0"() {
        const u = beat(3.6), line = [[62, 34], [165, 82], [268, 34]];
        for (const [x, y] of line) P.disc(x, y, 34, 30, isp);
        P.cable(line, isp, { upto: Math.min(1, u * 1.8) });
        P.kit("isp", 62, 34);
        if (u > 0.26) P.kit("isp", 165, 82);
        if (u > 0.55) P.kit("isp", 268, 34);
        if (u > 0.6) P.ride(line, letter(), 2);
      },
      exchange() {
        P.cable([[40, 48], [165, 48]], green); P.cable([[165, 48], [290, 48]], blue);
        P.ride([[40, 48], [290, 48]], letter(), 3.5); P.ride([[290, 48], [40, 48]], gift(1), 3.5, 1.75);
        P.kit("isp", 40, 48); P.kit("router", 165, 48); P.kit("isp", 290, 48);
        P.text(42, 94, "自社PoP"); P.text(165, 94, "IX"); P.text(286, 94, "他社PoP");
      },
      ocean() {
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const side = Math.min(x, w - 1 - x), shore = X(78) - (y - Y(46)) * 0.42 + Math.sin(y * 0.4 + t * 1.4) * 1.5;
            if (side > shore && y > Y(40)) {
              const deep = (y - Y(40)) / (h - Y(40));
              sheet.dot(x, y, side < shore + 2 || y === Y(40) + 1 ? C.white : hash((x + Math.floor(t * 4)) >> 2, y, 5) > 0.95 ? C.sea4 : mix([C.sea3, C.sea2, C.sea1, C.sea0], deep, x, y));
            }
          }
        const line = [[28, 40], [85, 40], [112, 78], [165, 92], [218, 78], [245, 40], [302, 40]];
        P.cable(line, green); P.ride(line, gift(2), 4); P.kit("isp", 26, 40); P.kit("isp", 304, 40);
        P.text(165, 28, "海底ケーブル");
      },
      "business-1"() {
        const x1 = X(66), y1 = Y(4), pw = X(264) - x1, ph = Y(108) - y1, u = beat(4);
        sheet.box(x1 - 2, y1 - 2, pw + 4, ph + 4, C.ink); sheet.box(x1, y1, pw, ph, dye("#23284f")); sheet.box(x1, y1, pw, 1, dye("#515ca0"));
        [[24, 0.62], [56, 0.96], [88, 0.42]].forEach(([y, n], i) => {
          const poor = i === 1 && u < 0.55, by = Y(y), bx = X(112), bw = X(200) - bx,
            fill = Math.round(bw * Math.min(1, n + Math.sin(t * 2 + i) * 0.06));
          Pix.stamp({ dot: (a, b, c) => sheet.dot(a, b, dye(c)) }, "route", X(74), by - 6, isp, "#515ca0");
          sheet.box(bx, by - 2, bw, 5, C.ink); sheet.box(bx, by - 2, fill, 4, poor ? C.red2 : C.mint2); sheet.box(bx, by - 2, fill, 1, poor ? C.red4 : C.mint3);
          P.sign(232, y, poor ? "circle-alert" : "check", poor ? red : green, poor ? 4 : 0);
        });
      },
      "works-0"() {
        const u = beat(4);
        [[[165, 56], [60, 56]], [[165, 56], [214, 56], [238, 32], [292, 32]], [[165, 56], [214, 56], [238, 84], [292, 84]]].forEach((l, i) => P.cable(l, [amber, red, blue][i], { upto: Math.max(0.05, Math.min(1, u * 3 - i * 0.6)) }));
        P.kit("radio", 48); P.kit("router", 165); P.santa(292, 30, "toy"); P.santa(292, 88); P.sign(165, 18, "auto", "#dc8421", 3);
      },
      "works-1"() {
        const u = beat(4);
        P.cable([[30, 56], [300, 56]], amber);
        if (u < 0.5) P.home(165, 56, "toy", 0);
        else P.kit("radio", 165);
        P.kit("router", 35); P.home(292);
        if (u > 0.42 && u < 0.58) for (let i = 0; i < 10; i++) sheet.box(Math.round(X(165) + Math.cos(i) * (u - 0.4) * 120), Math.round(Y(56) + Math.sin(i) * (u - 0.4) * 80), 2, 2, C.white);
        if (u > 0.5) middle(sheet, Cast.hut("toy", 0, 0, true), X(165 + (u - 0.5) * 170), Y(18 + Math.abs(Math.sin(u * 30)) * 4));
        P.sign(110, 20, "hammer", "#dc8421", 5);
      },
      "security-0"() { guard(); attack(1); P.ride([[177, 56], [292, 56]], letter(), 2.5, 1.25); sides(); gate("brick-wall"); },
      "security-4"() { guard(); attack(5); P.ride([[177, 56], [292, 56]], letter(), 2.5, 1.25); sides(); gate("shield-check"); },
      "security-1"() {
        guard(); P.ride([[39, 56], [153, 56]], letter(), 3.4, 0.35); P.ride([[177, 56], [292, 56]], keep("sealed", () => make(17, 14, (c) => (c.paste(Cast.letter(0, true), 0, 3).box(10, 6, 6, 5, "mint1").box(11, 3, 4, 3, "gold2").box(12, 4, 2, 2, 0).dot(12, 8, "white").dot(13, 8, "white")))), 3.4, 2);
        sides(); gate("lock-keyhole");
      },
      "security-2"() { guard(); P.ride([[290, 56], [175, 56]], gift(1), 3.5, 0.25); P.ride([[160, 56], [42, 56]], gift(1), 3.5, 2); sides(); gate("fingerprint"); },
      "security-3"() {
        P.cable([[160, 54], [191, 20], [278, 20]], "#97a6c3", { dash: 6, thin: true }); guard(); P.sign(286, 18, "x", red, 3);
        P.ride(direct, letter(), 3, 2.22); sides(); gate("globe");
      },
    };
    function reroute(late) {
      const detour = [[29, 56], [80, 56], [116, 90], [212, 90], [248, 56], [301, 56]], old = [[77, 56], [112, 22], [218, 22], [253, 56]];
      P.cable(old, late ? "#97a6c3" : amber, late ? { dash: 7, thin: true } : {});
      if (late) P.sign(165, 22, "x", red, 3);
      else [130, 165, 200].forEach((x, i) => middle(sheet, letter(), X(x), Y(22) - (Math.floor(t * 3 + i) % 3 === 0 ? 1 : 0)));
      P.cable(detour, blue); P.ride(detour, late ? gift(1) : letter(), 3.7, 1.34); P.kit("router", 33); P.kit("router", 297);
    }
    // A quiet field of snow with woods at its far side.
    sheet.buf.set(still(["field", w, h].join(), () => {
      const s = new Sheet(w, h);
      const snow = dyes(["#c9def2", "#d8e9f7", "#e6f2fb", "#f2f9fd", "#ffffff"]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s.dot(x, y, mix(snow, 0.25 + 0.5 * (y / h) + Math.sin(x / 19 + y / 11) * 0.13, x, y));
      for (let i = 0; i < w / 9; i++) {
        const x = Math.floor(hash(i, 101) * w), y = Math.floor(hash(i, 102) * h);
        if (hash(i, 103) > 0.5) s.box(x, y, 4, 1, dye("#b9d3eb")), s.box(x + 1, y - 1, 3, 1, C.white);
        else s.dot(x, y, dye("#7fa39b")), s.dot(x + 1, y - 1, dye("#7fa39b")), s.dot(x + 2, y, dye("#52807f"));
      }
      for (let i = 0; i < 9; i++) {
        const left = i % 2, size = 9 + Math.floor(hash(i, 104) * 8), x = Math.round((left ? 0.02 : 0.98) * w + (hash(i, 105) - 0.5) * w * 0.16), y = Math.round(h * (i < 5 ? 0.1 : 1.03) + hash(i, 106) * 4);
        const cel = Cast.fir(size, i % 3);
        s.put(cel, x - (cel.w >> 1), y - cel.h + 5, false);
      }
      return s;
    }).buf);
    (show[topic] || show["security-3"])();
    snowfall(sheet, t, 0.35);
  }

  // ---- the clock of the night
  function dial(sheet, t) {
    const { w, h } = sheet,
      m = (w - 1) / 2,
      [hour, minute] = ($("clock")?.textContent || "0:0").split(":").map(Number);
    sheet.buf.fill(0);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - m, y - m);
        if (d > m + 0.4) continue;
        sheet.dot(x, y, d > m - 0.6 ? C.ink : d > m - 1.7 ? (x + y < m * 2 ? C.gold3 : C.gold1) : d > m - 2.6 ? C.wood1 : x + y > m * 2.7 ? dye("#e2c88f") : dye("#fff8e4"));
      }
    for (let i = 0; i < 4; i++) sheet.dot(Math.round(m + Math.sin((i * TAU) / 4) * (m - 3.4)), Math.round(m - Math.cos((i * TAU) / 4) * (m - 3.4)), C.wood1);
    const arm = (turn, len, tone) => {
      for (let i = 0; i <= len * 2; i++) sheet.dot(Math.round(m + (Math.sin(turn * TAU) * i) / 2), Math.round(m - (Math.cos(turn * TAU) * i) / 2), tone);
    };
    arm(minute / 60, m - 4, C.red2);
    arm(((hour % 12) + minute / 60) / 12, m - 5.5, C.ink);
    sheet.dot(Math.round(m), Math.round(m), C.gold1);
  }

  // ---- the curves of the report, read from what reports.js has drawn
  function curves(sheet, t, _, el) {
    const { w, h } = sheet,
      svg = el.previousElementSibling;
    sheet.buf.fill(0);
    const rule = dye("#3d4585"), edge = dye("#6d78b4");
    for (let i = 0; i <= 6; i++) for (let y = 0; y < h; y += i % 6 ? 2 : 1) sheet.dot(Math.min(w - 1, Math.round((i / 6) * (w - 1))), y, rule);
    for (let i = 0; i <= 4; i++) for (let x = 0; x < w; x += i % 4 ? 2 : 1) sheet.dot(x, Math.min(h - 1, Math.round((i / 4) * (h - 1))), i === 4 ? edge : rule);
    for (const [name, line, light, fill] of [["giftTrace", C.mint2, C.mint3, C.mint1], ["letterTrace", C.gold2, C.gold3, 0]]) {
      const d = svg.querySelector("." + name)?.getAttribute("d");
      if (!d) continue;
      const p = [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((q) => [(+q[1] / 600) * (w - 1), (+q[2] / 100) * (h - 3)]);
      let last = null;
      for (let i = 1; i < p.length; i++)
        for (let x = Math.round(p[i - 1][0]); x <= p[i][0]; x++) {
          const k = (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1),
            y = Math.round(p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k);
          if (fill) for (let j = y + 2; j < h - 1; j++) if ((1 - (j - y) / h) * 0.62 > grain(x, j)) sheet.dot(x, j, fill);
          const from = last === null ? y : last, step = Math.sign(y - from) || 1;
          for (let j = from; ; j += step) {
            sheet.dot(x, j, light);
            sheet.dot(x, j + 1, line);
            if (j === y) break;
          }
          last = y;
        }
      if (last !== null && Math.floor(t * 3) & 1) for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [0, 1], [-1, 1], [-1, -1]]) sheet.dot(w - 2 + a, last + b, C.white);
    }
  }

  // ---- a night sky for the pages that cover everything
  function sky(sheet, t) {
    const { w, h, buf } = sheet;
    buf.set(still(["sky", w, h].join(), () => {
      const s = new Sheet(w, h), low = h - 34;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s.dot(x, y, mix(dyes(["#13142f", "#171a42", "#1d2456", "#26327a", "#344c9a", "#4a6db6"]), (y / h) ** 1.6, x, y));
      for (let x = 0; x < w; x++) {
        const a = low - 8 + Math.sin(x / 41) * 5 + Math.sin(x / 17 + 1) * 2, b = low + 8 + Math.sin(x / 57 + 2) * 5;
        for (let y = Math.round(a); y < h; y++) s.dot(x, y, y < b ? (y === Math.round(a) ? dye("#86a6d8") : mix(dyes(["#5674b8", "#4560a4"]), (y - a) / 22, x, y)) : y < b + 1 ? C.white : mix(dyes(["#b7cdec", "#93aedb", "#7391c9"]), (y - b) / 30, x, y));
      }
      const firs = [];
      for (let i = 0; i < w / 9; i++) firs.push([hash(i, 111) * w, low + hash(i, 112) * 34, 9 + Math.floor(hash(i, 113) * 22), i % 3]);
      for (const [x, y, size, look] of firs.sort((a, b) => a[1] - b[1])) s.put(Cast.fir(size, look), Math.round(x), Math.round(y - size), false);
      return s;
    }).buf);
    for (let i = 0; i < w / 4; i++) {
      const x = Math.floor(hash(i, 121) * w), y = Math.floor(hash(i, 122) * h * 0.7), beat = (Math.floor(t * 2 + hash(i, 123) * 11) % 9) / 9;
      if (beat < 0.8) sheet.dot(x, y, hash(i, 124) > 0.75 ? C.gold3 : dye("#aebdf0"));
      if (hash(i, 124) > 0.93 && beat < 0.5) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sheet.dot(x + a, y + b, C.white);
    }
    const mx = Math.round(w * 0.8), my = Math.round(h * 0.2);
    for (let y = -40; y <= 40; y++) for (let x = -40; x <= 40; x++) {
      const d = Math.hypot(x, y);
      if (d < 15) sheet.dot(mx + x, my + y, Math.hypot(x + 5, y - 3) < 13 ? (hash((mx + x) >> 2, (my + y) >> 2, 9) > 0.86 ? dye("#e4d59c") : C.gold4) : dye("#e4d59c"));
      else if (d < 40 && (40 - d) / 30 > grain(mx + x, my + y)) sheet.tint(mx + x, my + y, dye("#8fb6e6"), d < 24 ? 60 : 30);
    }
    const x = Math.round((t * 30) % (w + 420)) - 190;
    sheet.put(Cast.sleigh(Math.floor(t * 12)), x, Math.round(h * 0.42 - (x / w) * h * 0.16 + Math.sin(t) * 3), false);
    snowfall(sheet, t, 0.5);
  }

  const PICTURES = { valley, lesson: stage, dial, curves, sky };
  let last = 0;
  function draw(now) {
    const t = calm.matches ? 2.6 : now / 1000;
    for (const el of document.querySelectorAll("canvas[data-dots]")) {
      const wide = el.clientWidth,
        tall = el.clientHeight;
      if (!wide || !tall) continue;
      const p = +el.dataset.grain || 2,
        w = Math.max(8, Math.round(wide / p)),
        h = Math.max(8, Math.round(tall / p));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      const sheet = new Sheet(w, h);
      PICTURES[el.dataset.dots](sheet, t, el.dataset.of, el);
      const ctx = el.getContext("2d"),
        img = new ImageData(new Uint8ClampedArray(sheet.buf.buffer), w, h);
      ctx.putImageData(img, 0, 0);
    }
  }
  function beat(now) {
    requestAnimationFrame(beat);
    if (now - last < 62) return;
    last = now;
    draw(now);
  }
  const canvas = (picture, of = "", name = "", p = 2) => `<canvas class="${name}" data-dots="${picture}" data-of="${of}" data-grain="${p}" aria-hidden="true"></canvas>`;
  requestAnimationFrame(beat);
  return { canvas, draw, letters };
})();

// The rest of the game asks for these pictures by the same names as before.
demonstrate = (topic) => Scenes.canvas("lesson", topic, "lesson");
valley = (scene) => Scenes.canvas("valley", scene, "valley");
{
  const face = document.querySelector("#night .dial");
  face?.insertAdjacentHTML("afterend", Scenes.canvas("dial", "", "dial"));
  if (face) face.style.display = "none";
  // Pages that cover the map get a sky, the report gets its curves.
  new MutationObserver(() => {
    const el = $("modal"),
      plot = el.querySelector(".traces > svg");
    if (plot && !plot.nextElementSibling?.matches("canvas")) plot.insertAdjacentHTML("afterend", Scenes.canvas("curves"));
    if (el.dataset.view === "settings" && !el.querySelector(".nightSky")) el.insertAdjacentHTML("afterbegin", Scenes.canvas("sky", "", "nightSky", 3));
  }).observe($("modal"), { childList: true, subtree: true, attributes: true, attributeFilter: ["data-view"] });
}
// Where paper lies half over the map it does not fade, it thins out in dots.
{
  const N = 72,
    veil = (up) => {
      const el = document.createElement("canvas"),
        g = el.getContext("2d");
      el.width = up ? 4 : N;
      el.height = up ? N : 4;
      g.fillStyle = Pix.K.cream || "#fff3d2";
      for (let k = 0; k < N; k++)
        for (let j = 0; j < 4; j++) {
          const x = up ? j : k, y = up ? N - 1 - k : j;
          if (1 - (k + 1) / (N + 1) > Terrain.BAYER[((y & 3) << 2) | (x & 3)]) g.fillRect(x, y, 1, 1);
        }
      return `url(${el.toDataURL()})`;
    };
  document.documentElement.style.setProperty("--veil", veil(false));
  document.documentElement.style.setProperty("--veilUp", veil(true));
}
