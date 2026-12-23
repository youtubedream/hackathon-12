"use strict";
// The live map as dots. map.js keeps drawing its SVG and that stays what is
// clicked, focused and read aloud, only nobody sees it. Everything on it,
// where it is and what state it is in, is read from there and painted here
// about fifteen times a second, or at once when the view moves.
const Dots = (() => {
  const { K, dye, hash, ramp, BAYER = Terrain.BAYER } = Pix,
    { C } = Terrain;
  const canvas = (id) => Object.assign(document.createElement("canvas"), { id, ariaHidden: "true" });
  const sheetEl = canvas("pixels"),
    tagsEl = canvas("tags");
  $("map").before(sheetEl);
  $("map").after(tagsEl);
  const paper = sheetEl.getContext("2d", { alpha: false }),
    ink = tagsEl.getContext("2d");
  const now = () => performance.now() / 1000;
  // `chart` is what atlas.js has chosen while the sheet of all towns is open.
  // `cam` is the camera of that sheet or of the map: where the country begins
  // on the page and how large it is.
  let chart = null,
    cam = { x: 0, y: 0, scale: 1 };
  const far = () => !chart && board.svg.classList.contains("far"),
    tiny = () => !chart && board.svg.classList.contains("tiny");
  function aim() {
    if (!Atlas.open) chart = null;
    if (!chart) return (cam = { ...board.origin, scale: board.scale });
    const a = board.local(Atlas.world({ x: 0, y: 0 })),
      b = board.local(Atlas.world({ x: board.w, y: 0 })),
      scale = board.w / (b.x - a.x);
    return (cam = { x: -a.x * scale, y: -a.y * scale, scale });
  }
  const world = (x, y) => {
    const q = { x: (x - cam.x) / cam.scale, y: (y - cam.y) / cam.scale };
    return board.tall ? { x: q.y, y: Network.Y - q.x } : q;
  };

  // ---- the view: how large a dot is, and which dots of the country are seen
  let P = 3,
    D = 1,
    S = 1,
    tier = 3,
    ground = null,
    groundKey = "",
    image = null,
    frame = null,
    slide = 0,
    lastCam = "",
    lastDrawn = -9,
    lastD = 0,
    still = 0;
  function measure() {
    S = board.unit * cam.scale;
    P = S >= 1.75 ? 4 : S >= 1.2 ? 3 : 2;
    // A very large window gets larger dots rather than more work.
    if (board.w * board.h > 3.4e6 && P < 3) P = 3;
    D = cam.scale / P;
    const room = S / P;
    tier = room >= 0.43 ? 3 : room >= 0.225 ? 2 : !tiny() && room >= 0.085 ? 1 : 0;
  }
  const at = (p) => {
    const q = board.local(p);
    return { x: Math.floor(q.x * D), y: Math.floor(q.y * D) };
  };

  // ---- the ground under it all, painted once for each view
  function villagesShown() {
    return chart || $("villages").style.display !== "none" && $("villages").childElementCount > 0;
  }
  let land = { key: "", hills: [], trees: [] };
  function scenery() {
    const g = game,
      shown = villagesShown(),
      key = [g.country.seed, g.country.turn, g.revision, g.s.regions, shown, g.market.phase].join("/");
    if (land.key === key && land.game === g) return land;
    const hills = [];
    for (let i = 0; i < g.s.regions; i++) hills.push(...g.land(i).hills);
    const own = hills.length;
    if (shown) for (const a of Villages.footprint(g)) if (!a.owned) hills.push(...g.market.view(a.tile).hills);
    const trees = Ground.standing(g).flat().concat(Ground.groves(g).wild);
    return (land = { key, game: g, hills, own, trees });
  }
  function paintGround(ox, oy, w, h, calm) {
    const { hills, trees, key } = scenery();
    const id = [D.toFixed(5), board.tall, key].join("|");
    const fits = ground && groundKey === id && ground.ox <= ox && ground.oy <= oy && ground.ox + ground.w >= ox + w && ground.oy + ground.h >= oy + h;
    if (fits) return;
    const pad = calm ? 40 : 0;
    ground = Terrain.paint({ w: w + pad * 2, h: h + pad * 2, ox: ox - pad, oy: oy - pad, D, tall: board.tall, country: game.country }, {
      hills,
      trees,
      sway: D > 0.3 && !reduced.matches,
      more: (sheet) => {
        borders(sheet);
        if (villagesShown()) for (const a of Villages.footprint(game)) village(sheet, a);
      },
    });
    groundKey = id;
    critters.length = 0;
  }
  const dashed = (sheet, x1, y1, x2, y2, v, on, off) => {
    const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let i = 0; i <= n; i++) if (i % (on + off) < on) sheet.dot(x1 + Math.round(((x2 - x1) * i) / (n || 1)), y1 + Math.round(((y2 - y1) * i) / (n || 1)), v);
  };
  const plot = (a) => {
    const p = board.local(a),
      w = (board.tall ? Network.AREA_H : Network.AREA_W) / 2,
      h = (board.tall ? Network.AREA_W : Network.AREA_H) / 2;
    return [Math.floor((p.x - w) * D), Math.floor((p.y - h) * D), Math.floor((p.x + w) * D), Math.floor((p.y + h) * D)];
  };
  // A low fence runs along the edge of every town.
  function borders(sheet) {
    const areas = game.areas();
    if (areas.length < 2) return;
    const post = D > 0.3,
      gap = post ? 12 : 6;
    for (const a of areas) {
      const [x1, y1, x2, y2] = plot(a);
      for (const y of [y1, y2]) {
        dashed(sheet, x1, y, x2, y, post ? C.rock3 : C.rock2, post ? 9 : 3, 3);
        if (post) for (let x = x1; x <= x2; x += gap) sheet.box(x, y - 2, 1, 4, C.rock1), sheet.dot(x, y - 3, C.white);
      }
      for (const x of [x1, x2]) {
        dashed(sheet, x, y1, x, y2, post ? C.rock3 : C.rock2, 3, 3);
        if (post) for (let y = y1; y <= y2; y += gap) sheet.box(x, y - 2, 1, 4, C.rock1), sheet.dot(x, y - 3, C.white);
      }
    }
  }
  // Villages around the network, and the country of the other companies.
  function village(sheet, a) {
    const v = game.market.view(a.tile),
      rival = v.firm && !v.firm.acquired,
      [x1, y1, x2, y2] = plot(a),
      colour = dye(a.owned ? "#0b8a78" : v.firm?.color || "#507683");
    if (x2 < sheet.ox || y2 < sheet.oy || x1 > sheet.ox + sheet.w || y1 > sheet.oy + sheet.h) return;
    if (!a.owned) {
      const strong = v.firm ? 0.2 : 0.05;
      for (let y = Math.max(y1, sheet.oy); y < Math.min(y2, sheet.oy + sheet.h); y++)
        for (let x = Math.max(x1, sheet.ox); x < Math.min(x2, sheet.ox + sheet.w); x++)
          if (BAYER[((y & 3) << 2) | (x & 3)] < strong) sheet.tint(x, y, colour, 64);
      for (const [p, q, r, s] of [[x1, y1, x2, y1], [x1, y2, x2, y2], [x1, y1, x1, y2], [x2, y1, x2, y2]]) dashed(sheet, p, q, r, s, colour, 4, 4);
    }
    if (a.owned && !v.tier && !rival) return;
    const quiet = a.owned;
    const c = v.first,
      span = Math.min(204, 64 + v.households),
      wide = Math.max(1, Math.round(11 * D));
    const trail = [];
    for (const d of [1, -1])
      for (let i = 0; i < span; i += Math.max(1, 0.6 / D)) {
        const p = { x: c.x + d * i * Math.cos(v.lane), y: c.y + d * i * Math.sin(v.lane) };
        if (Math.abs(p.x - v.area.x) > 490 || Math.abs(p.y - v.area.y) > 350 || v.country.wet(p, 8)) break;
        trail.push(at(p));
      }
    const r = wide >> 1;
    for (const p of trail) sheet.box(p.x - r - 1, p.y - r, wide + 2, wide + 1, C.snow3);
    for (const p of trail) sheet.box(p.x - r, p.y - r, wide, wide, hash(p.x >> 1, p.y >> 1, 4) > 0.8 ? C.snow1 : C.snow0);
    if (rival) {
      const hub = at(v.office);
      for (const tile of Network.adjacent(a.tile))
        if (tile < a.tile && v.firm.tiles.includes(tile)) {
          const q = at(game.market.survey(tile).office);
          dashed(sheet, hub.x, hub.y + 1, q.x, q.y + 1, C.ink2, 1, 0);
          dashed(sheet, hub.x, hub.y, q.x, q.y, colour, 1, 0);
        }
      const t = at(v.terminal);
      dashed(sheet, hub.x, hub.y, t.x, t.y, colour, 3, 2);
    }
    const n = v.households < 64 ? 12 : v.households < 256 ? 28 : 54,
      size = [3, 4, 5, 7, 9, 12, 16].reduce((best, k) => (Math.abs(k - 26 * D) < Math.abs(best - 26 * D) ? k : best), 3);
    const taken = [];
    const homes = v.roofs
      .slice(0, n)
      .map((p, i) => ({ ...at(p), i }))
      .filter((p) => {
        const free = taken.every((q) => Math.abs(q.x - p.x) > size || Math.abs(q.y - p.y) > size * 0.8);
        if (free) taken.push(p);
        return free;
      })
      .sort((p, q) => p.y - q.y);
    for (const p of homes) {
      const high = v.households >= 256 && p.i % 5 <= 1 ? Math.round((12 + 4 * (p.i % 3)) * D) : 0;
      const cel = Cast.cottage(size, rival && p.i % 3 === 0 ? v.firm.color : (p.i + a.tile) % 5, high);
      if (quiet) sheet.veil(cel, p.x - (cel.w >> 1), p.y - cel.h + 3, 0, S > 0.6 ? 70 : 120);
      else {
        if (size > 4) sheet.shade(p.x + 1, p.y + 2, size * 0.7, 1);
        sheet.put(cel, p.x - (cel.w >> 1), p.y - cel.h + 3);
      }
    }
    if (rival) office(sheet, v.office, colour);
  }
  function office(sheet, p, colour) {
    const hub = at(p),
      k = Math.max(2, Math.round(11 * D));
    sheet.box(hub.x - k - 1, hub.y - k - 1, k * 2 + 3, k * 2 + 3, C.ink);
    sheet.box(hub.x - k, hub.y - k, k * 2 + 1, k * 2 + 1, colour);
    sheet.box(hub.x - k, hub.y - k - 1, k * 2 + 1, Math.max(1, k >> 1), C.white);
    if (k > 3) sheet.box(hub.x - 1, hub.y, 3, 3, C.gold3);
    sheet.lights.push({ x: hub.x - sheet.ox, y: hub.y - sheet.oy, r: k + 5, c: "gold2" });
  }

  // ---- lines
  const LINE = new Map();
  function tones(hex) {
    if (!LINE.has(hex)) LINE.set(hex, ramp(hex).map(dye));
    return LINE.get(hex);
  }
  // Runs along a row of points and calls back for every half dot of it.
  function along(line, step, visit, limit = Infinity) {
    let s = 0;
    const { ox, oy, w, h } = frame;
    for (let i = 1; i < line.length; i++) {
      const ax = line[i - 1].x * D,
        ay = line[i - 1].y * D,
        bx = line[i].x * D,
        by = line[i].y * D,
        len = Math.hypot(bx - ax, by - ay);
      if (!len) continue;
      const seen = Math.max(ax, bx) > ox - 12 && Math.min(ax, bx) < ox + w + 12 && Math.max(ay, by) > oy - 12 && Math.min(ay, by) < oy + h + 12;
      if (seen) {
        const ux = (bx - ax) / len,
          uy = (by - ay) / len;
        for (let t = 0; t < len; t += step) {
          if (s + t > limit) return;
          visit(ax + ux * t, ay + uy * t, ux, uy, s + t);
        }
      }
      s += len;
    }
  }
  const lengthOf = (line) => (line.at(-1).at ?? 0) * D;
  // A band around a line. `v` is one colour, or asked for each place.
  function band(line, r, v, limit) {
    along(line, 0.7, (x, y, ux, uy, s) => {
      for (let k = -r; k <= r; k += 0.5) {
        const c = typeof v === "function" ? v(k, ux, uy, s) : v;
        if (c) frame.dot(Math.floor(x - uy * k), Math.floor(y + ux * k), c);
      }
    }, limit);
  }
  const born = new WeakMap();
  function cable(id, p, t) {
    const e = board.g.links.get(id);
    if (!e) return;
    const { line } = p,
      cls = p.el.classList,
      air = e.medium === "radio",
      busy = p.dir !== undefined && !p.el.matches(".severed"),
      total = lengthOf(line);
    const thick = air ? 1.5 : tier ? Math.max(1.5, Math.min(7, ((7.4 + e.level * 1.8) * S) / P)) : 1;
    const r = thick / 2,
      picked = cls.contains("selected") || p.el === hover || p.el === document.activeElement;
    if (cls.contains("new") && !born.has(p.el)) born.set(p.el, t);
    const age = born.has(p.el) ? t - born.get(p.el) : 9,
      limit = age < 0.45 && !reduced.matches ? total * (age / 0.45) : Infinity;
    const attacked = cls.contains("attacked"),
      severed = cls.contains("severed") || cls.contains("removing"),
      faint = cls.contains("replacing") || cls.contains("lifted");
    const tone = tones(severed ? "#d8322c" : attacked ? "#b24a74" : p.color);
    if (air) {
      // Nothing to hold on to: a row of sparks that runs towards the mast.
      const run = busy ? t * 9 : t * 2.4;
      along(line, 1, (x, y, ux, uy, s) => {
        const n = Math.floor(s / 5);
        if (s % 5 >= 1) return;
        const phase = (((p.dir ? n + run : n - run) % 5) + 5) % 5,
          big = phase < 1.4;
        const c = picked ? C.gold2 : big ? tone[3] : tone[2],
          gx = Math.floor(x),
          gy = Math.floor(y);
        if (big || picked) {
          frame.box(gx - 1, gy, 3, 1, c);
          frame.box(gx, gy - 1, 1, 3, c);
        } else frame.dot(gx, gy, c);
      });
      return;
    }
    const gap = (s) => (severed ? (s + t * 5) % 8 > 4.5 : false);
    if (tier && !faint) band(line, r, (k) => 0);
    if (tier > 1 && !faint) along(line, 1, (x, y) => frame.tint(Math.floor(x) + 1, Math.floor(y + r) + 2, SHADE, 60), limit);
    if (cls.contains("jammed")) {
      band(line, r + 4, C.wood0);
      const beat = Math.floor(t * 6);
      band(line, r + 3, (k, ux, uy, s) => ((Math.floor(s + Math.abs(k) * 1.4 - beat * (p.dir ? -1 : 1)) % 10) + 10) % 10 < 5 ? C.gold2 : C.gold3);
    } else if (picked) band(line, r + 2.5, (k, ux, uy, s) => ((s - t * 9) % 9 + 9) % 9 < 5 ? C.gold2 : C.gold4, limit);
    else if (cls.contains("splicing")) band(line, r + 2.5, C.mint2);
    if (tier) band(line, r + 1, (k, ux, uy, s) => (faint ? (Math.floor(s) & 1 ? 0 : C.snow4) : gap(s) ? 0 : C.ink), limit);
    const fiber = e.medium === "fiber" || e.medium === "peer" || e.medium === "transit" || p.el.querySelector(".peer");
    const jig = attacked && Math.floor(t * 12) % 5 === 0 ? 1 : 0;
    band(line, r, (k, ux, uy, s) => {
      if (faint) return Math.floor(s) % 3 ? 0 : tone[2];
      if (gap(s)) return 0;
      if (fiber && Math.abs(k) < 0.6 && thick > 2) return (Math.floor(s + jig) & 3) === 0 ? tone[3] : C.sea5;
      const light = (uy - ux) * k + (jig ? 1 : 0);
      if (thick > 2.4) return light > thick * 0.2 ? tone[3] : light < -thick * 0.24 ? tone[1] : Math.floor(s) % 7 === 0 && !fiber ? tone[1] : tone[2];
      return tone[2];
    }, limit);
    if (limit < total) {
      const q = onRope(line, limit / D);
      sparkle(Math.floor(q.x * D), Math.floor(q.y * D), t * 20, C.gold3);
    }
    if (busy && !faint) {
      // What is on the line lights it up as it passes.
      const v = 26 * Math.max(0.6, S / P / 0.5),
        dir = p.dir ? 1 : -1;
      along(line, 0.7, (x, y, ux, uy, s) => {
        const u = (((s + dir * t * v) % 22) + 22) % 22;
        if (u < 5) frame.dot(Math.floor(x), Math.floor(y), u < 3.4 === !!dir ? C.white : tone[4]);
      });
    }
    // Fairy lights hang from every cable that is in use.
    if (tier === 3 && !severed && !faint && limit === Infinity && !reduced.matches) {
      const beat = Math.floor(t * 2.2);
      let next = 9;
      along(line, 0.7, (x, y, ux, uy, s) => {
        if (s < next || s > total - 8) return;
        const n = Math.round((next - 9) / 13);
        next += 13;
        const gx = Math.floor(x) + (Math.abs(uy) > 0.8 ? Math.ceil(r) + 1 : 0),
          gy = Math.floor(y) + (Math.abs(uy) > 0.8 ? 0 : Math.ceil(r) + 1),
          on = (n + beat) % 3 !== 0,
          c = Cast.BULBS[(n + e.id) % 4];
        frame.dot(gx, gy, C.ink);
        frame.box(gx, gy + 1, 2, 2, on ? C[c] : C.ink2);
        if (on) frame.dot(gx, gy + 1, C.white), frame.lights.push({ x: gx - frame.ox, y: gy + 1 - frame.oy, r: 5, c });
      });
    }
  }

  // ---- rings, brackets and other marks around things
  const RINGS = new Map();
  function ring(r) {
    r = Math.max(1, Math.round(r));
    if (!RINGS.has(r)) {
      const out = [],
        n = Math.ceil(r * 9);
      let last = "";
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2,
          x = Math.round(Math.cos(a) * r),
          y = Math.round(Math.sin(a) * r),
          id = x + "," + y;
        if (id !== last) out.push(x, y);
        last = id;
      }
      RINGS.set(r, out);
    }
    return RINGS.get(r);
  }
  function circle(x, y, r, pick) {
    const list = ring(r);
    for (let i = 0; i < list.length; i += 2) {
      const c = typeof pick === "function" ? pick(i / 2, list.length / 2) : pick;
      if (c) frame.dot(x + list[i], y + list[i + 1], c);
    }
  }
  // Corners that close in on what is meant, as in the old games.
  function corners(x, y, rx, ry, c, t, w = 6) {
    const k = Math.floor((Math.sin(t * 6) + 1) * 1.2);
    rx += k;
    ry += k;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = x + sx * rx,
        cy = y + sy * ry;
      for (const [tone, g] of [[C.ink, 1], [c, 0]]) {
        frame.box(Math.min(cx, cx - sx * w) - g, cy - (sy < 0 ? 0 : 1) - g, w + 1 + g * 2, 2 + g * 2, tone);
        frame.box(cx - (sx < 0 ? 0 : 1) - g, Math.min(cy, cy - sy * w) - g, 2 + g * 2, w + 1 + g * 2, tone);
      }
    }
  }
  function sparkle(x, y, n, c) {
    const k = Math.floor(n) & 3;
    frame.dot(x, y, C.white);
    if (k) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) frame.dot(x + i * (k > 2 ? 2 : 1), y + j * (k > 2 ? 2 : 1), c);
  }
  function smoke(x, y, t, id) {
    if (reduced.matches) t = id;
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.32 + i / 4 + hash(id, 2)) % 1,
        r = 1 + u * 2.6,
        gx = Math.round(x + u * 6 + Math.sin(u * 7 + id) * 1.6),
        gy = Math.round(y - u * 17);
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++)
          if (k * k + j * j <= r * r && (u < 0.6 || (gx + k + gy + j) & 1)) frame.tint(gx + k, gy + j, k + j > 0 ? C.snow3 : C.snow0, Math.round(200 * (1 - u)));
    }
  }

  // ---- stations
  const known = new Map();
  let hover = null;
  const lookOf = (n) => (n.kind === "home" ? (n.id * 7 + (n.region || 0)) % 3 : 0);
  function note(d, t) {
    // What only has to be read from the page when the station is redrawn.
    let v = known.get(d.n.id);
    if (v?.el === d.el) return v;
    const text = (q) => d.el.querySelector(q)?.textContent || "",
      free = d.el.classList.contains("free");
    const next = {
      el: d.el,
      free,
      since: d.el.querySelector(".body.born") ? t : (v?.since ?? -9),
      wired: v?.free && !free ? t : (v?.wired ?? -9),
      name: text(".body > text"),
      as: text(".providerLabel text"),
      place: text(".placeLabel"),
      lan: text(".openingLan text"),
      home: d.el.querySelector(".openingLan rect")?.getAttribute("fill") === "#e0ebfb",
    };
    known.set(d.n.id, next);
    if (next.wired === t) burst(d.n, "wired");
    if (next.since === t) burst(d.n, "born");
    return next;
  }
  // Which picture stands for a station, and how far it reaches from its middle.
  function portrait(n, level, t, live) {
    const f = reduced.matches ? 0 : Math.floor(t * (live ? 4 : 1.6) + n.id * 1.7),
      job = n.job || "toy";
    if (level === 3) {
      if (n.kind === "home") return { cel: Cast.house(job, lookOf(n), f >> 1, live), dx: -19, dy: -24, r: 21 };
      if (n.kind === "santa") return { cel: Cast.santa(job, f >> 1, (t + n.id) % 3.7 < 0.16), dx: -19, dy: -32, r: 24 };
      return { cel: Cast.machine(n.kind, f, live), dx: -17, dy: n.kind === "radio" ? -34 : -24, r: 20 };
    }
    if (level === 2) {
      if (n.kind === "home") return { cel: Cast.hut(job, lookOf(n), f >> 1, live), dx: -10, dy: -12, r: 12 };
      if (n.kind === "santa") return { cel: Cast.elf(job, f >> 1, (t + n.id) % 3.7 < 0.16), dx: -10, dy: -15, r: 13 };
      return { cel: Cast.box(n.kind, f, live), dx: -10, dy: -14, r: 12 };
    }
    if (level === 1) {
      if (n.kind === "home") return { cel: Cast.speck(job), dx: -6, dy: -6, r: 8 };
      if (n.kind === "santa") return { cel: Cast.cap(job), dx: -7, dy: -8, r: 9 };
      return { cel: Cast.chip(n.kind), dx: -6, dy: -6, r: 8 };
    }
    if (n.kind === "home") return { cel: Cast.pip(job, false), dx: -3, dy: -4, r: 5 };
    if (n.kind === "santa") return { cel: Cast.pip(job, true), dx: -4, dy: -5, r: 6 };
    return { cel: Cast.chip(n.kind), dx: -6, dy: -6, r: 7 };
  }
  // DOM hit areas follow the SVG. The visible sprite and the animated
  // corners can reach farther, particularly when the dot size changes.
  function stationBounds(n, highlighted = false) {
    const level = tier < 2 && highlighted ? tier + 1 : tier;
    const { cel, dx, dy, r } = portrait(n, level, 0, true);
    const { x, y } = board.screen(n);
    // The highlight sits two dots above center, extends six past the
    // radius, pulses by two and has a one-dot outline.
    const edge = highlighted ? r + 6 + 2 + 1 : 0;
    return {
      left: x + Math.min(dx, -edge) * P,
      right: x + Math.max(dx + cel.w, edge + 1) * P,
      top: y + Math.min(dy, -2 - edge) * P,
      bottom: y + Math.max(dy + cel.h, edge - 1) * P,
    };
  }
  function bar(x, y, w, k, colour) {
    const c = tones(colour);
    frame.box(x - 1, y - 1, w + 2, 5, C.ink);
    frame.box(x, y, w, 3, C.ink2);
    const n = Math.round(w * Math.min(1, k));
    frame.box(x, y, n, 3, c[2]);
    frame.box(x, y, n, 1, c[3]);
    if (n) frame.dot(x + n - 1, y, C.white);
  }
  function station(d, t) {
    const { n, el } = d,
      cls = el.classList,
      info = note(d, t),
      { x, y } = at(n),
      home = n.kind === "home",
      { free } = info;
    if (x < frame.ox - 60 || x > frame.ox + frame.w + 60 || y < frame.oy - 60 || y > frame.oy + frame.h + 60) return;
    const has = (c) => cls.contains(c),
      loud = free || has("selected") || has("candidate") || has("bad") || has("blocked");
    const level = tier < 2 && loud ? tier + 1 : tier,
      look = portrait(n, level, t, !free),
      { cel, r } = look,
      foot = y + look.dy + cel.h;
    const age = t - info.since;
    let lift = 0;
    // A new one drops from the sky and settles.
    if (age < 0.62 && !reduced.matches) lift = Math.round(age < 0.3 ? 26 * (1 - (age / 0.3) ** 2) : -Math.abs(Math.sin(((age - 0.3) / 0.32) * Math.PI)) * -4);
    if (has("selected") || el === hover) lift += Math.floor(t * 3) & 1 && !reduced.matches ? 1 : 0;
    const job = tones(COLORS[n.job] || Network.devices[n.kind]?.color || COLORS.trunk);
    if (free && level > 1) {
      // Not connected: a ring of dashes goes round and round.
      const run = Math.floor(t * 9);
      circle(x, y, r + 6, (i) => ((i + run) % 9 < 5 ? job[2] : (i + run) % 9 < 6 ? job[1] : C.white));
      circle(x, y, r + 7, (i) => ((i + run) % 9 < 5 ? job[1] : 0));
      const u = (t * 0.7 + n.id * 0.3) % 1;
      circle(x, y, r + 7 + u * 9, (i) => (i % 3 === 0 && u < 0.8 ? job[3] : 0));
    }
    if (has("candidate") || has("bad")) {
      const c = has("bad") ? C.red3 : C.mint2;
      for (let j = -r - 5; j <= r + 5; j++) for (let i = -r - 5; i <= r + 5; i++) if (i * i + j * j <= (r + 5) ** 2 && (i + j) & 1) frame.dot(x + i, y + j, c);
    }
    if (has("covered") || has("lifted")) {
      frame.veil(cel, x + look.dx, y + look.dy, 0, 80);
      return;
    }
    if (level) frame.shade(x + 3, foot - 2, cel.w * 0.52, level > 1 ? cel.w * 0.13 : 1);
    if (home && !free && level === 3) smoke(x + [11, -8, 9][lookOf(n)], y - 25, t, n.id);
    frame.put(cel, x + look.dx, y + look.dy - lift);
    if (has("evicted")) for (let j = 0; j < cel.h; j++) for (let i = j & 1; i < cel.w; i += 2) if (cel.d[j * cel.w + i]) frame.dot(x + look.dx + i, y + look.dy + j, C.rock3);
    if (n.kind === "santa" && level === 3) frame.put(Cast.sack(n.job), x + 11, y);
    if (n.kind === "santa" && level === 2) frame.put(Cast.badge(n.job), x + 5, y + 1);
    if (home && level === 3) frame.put(Cast.wifi(Math.floor(t * 5) + n.id, !free), x + 9, foot - 13);
    if (n.level && level > 1) frame.put(Cast.rank(n.level + 1), x + r - 7, y + look.dy - 3);
    if (home && level > 1) {
      const w = board.wishes.get(n.id);
      if (w) {
        const small = level === 2,
          order = board.g.pending?.(n),
          bob = reduced.matches ? 0 : Math.round(Math.sin(t * (order ? 5 : 2.2) + n.id) * (order ? 1.4 : 0.8)),
          balloon = Cast.wish(n.job, w.angle, small),
          b = balloon.w,
          out = small ? 11 : 20;
        const px = w.angle === 90 ? x + out : w.angle === -90 ? x - out - b : x - (b >> 1),
          py = w.angle === 0 ? y + look.dy - b + (small ? 1 : 3) : w.angle === 180 ? foot + 1 : y - (b >> 1) - 1;
        frame.put(balloon, px, py + bob);
      }
    }
    if (has("selected") || el === document.activeElement) corners(x, y - 2, r + 5, r + 5, C.gold2, t, level > 1 ? 6 : 3);
    else if (el === hover) corners(x, y - 2, r + 4, r + 4, C.white, t, level > 1 ? 5 : 3);
    if (has("candidate")) corners(x, y - 2, r + 6, r + 6, C.mint2, t);
    if (has("bad")) corners(x, y - 2, r + 6, r + 6, C.red2, t);
    if (d.visible && level > 1) {
      const k = parseFloat(d.meter.getAttribute("stroke-dasharray")) || 0,
        w = level === 3 ? 26 : 15;
      bar(x - (w >> 1), foot + (level === 3 ? 2 : 1), w, k, d.meter.getAttribute("stroke") || "#27aa83");
    }
    if (!d.last || !level) return;
    const [count, fake, stuck, , lock, attacker] = d.last.split(":").map((v) => (v === "true" ? 1 : v === "false" ? 0 : +v || 0));
    const hop = Math.abs(Math.round(Math.sin(t * 5 + n.id) * 2));
    if (attacker) frame.put(Cast.imp(Math.floor(t * 5)), board.wishes.get(n.id)?.x < 0 ? x + 8 : x - 27, foot - 18 - hop);
    if (lock) frame.put(Cast.mark("lock", "gold0"), x + r - 9, y + look.dy + 1 - (hop >> 1));
    else if (stuck) frame.put(Cast.mark("bang", "red2"), x + r - 9, y + look.dy + 1 - hop);
    else if (count && level > 1) {
      const seen = Math.min(count, 9),
        full = !home && count >= Network.queueLimit(n) - 1,
        top = foot + (d.visible ? 8 : 2);
      for (let i = 0; i < seen; i++) frame.put(Cast.slip(i >= seen - Math.min(fake, seen) ? "vio3" : full ? "red4" : "white"), x - ((seen * 6 + 1) >> 1) + i * 6, top + (full && (i + Math.floor(t * 8)) % 3 === 0 ? -1 : 0));
    }
  }

  // ---- letters and presents on their way
  function mover(id, el, t) {
    const m = /translate\(([-\d.e]+) ([-\d.e]+)/.exec(el.getAttribute("transform") || "");
    if (!m) return;
    const x = Math.floor(m[1] * D),
      y = Math.floor(m[2] * D);
    if (x < frame.ox - 20 || x > frame.ox + frame.w + 20 || y < frame.oy - 20 || y > frame.oy + frame.h + 20) return;
    const seed = typeof id === "number" ? id : parseInt(String(id).replace(/\D/g, ""), 10) || 0,
      f = Math.floor(t * 9 + seed),
      hop = reduced.matches ? 0 : Math.round(Math.sin(t * 9 + seed) * 1);
    if (tier < 2) {
      if (tiny()) return;
      const c = String(id).startsWith("junk") ? C.vio2 : el.gift ? C.gold2 : C.white;
      frame.box(x - 2, y - 2, 5, 5, C.ink);
      frame.box(x - 1, y - 1, 3, 3, c);
      if (el.gift) frame.box(x, y - 1, 1, 3, C.red2);
      return;
    }
    if (tier === 3) frame.shade(x + 1, y + 7, 6, 1);
    const cel = String(id).startsWith("junk") ? Cast.junk(f >> 1, true) : el.gift ? Cast.parcel(seed, true) : tier === 3 ? Cast.post(f >> 1) : Cast.letter(0, true);
    frame.put(cel, x - (cel.w >> 1), y - (cel.h >> 1) - 1 - hop);
    if (el.frames > 1) frame.put(Cast.rank(el.frames), x + 3, y - 12 - hop);
    if (el.gift && !reduced.matches && (f & 3) === 0 && t - (el.spark || 0) > 0.09) {
      el.spark = t;
      motes.push({ x: x / D, y: y / D, dx: (hash(f, seed) - 0.5) * 8, dy: 4, vx: (hash(f, seed, 2) - 0.5) * 6, vy: 5, g: 0, at: t, life: 0.55, c: Cast.BULBS[f % 4], kind: "star" });
    }
  }

  // ---- particles. They remember a place of the country and drift from there.
  const motes = [];
  function burst(p, kind) {
    if (reduced.matches) return;
    const t = now(),
      { x, y } = board.local(p),
      add = (o) => motes.length < 420 && motes.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0, g: 0, at: t, life: 1, kind: "dot", c: "white", ...o });
    const r = (i, k) => hash(i, Math.floor(t * 100), k);
    if (kind === "born") for (let i = 0; i < 18; i++) add({ at: t + 0.28, dy: 16, dx: (r(i, 1) - 0.5) * 30, vx: (r(i, 2) - 0.5) * 60, vy: -r(i, 3) * 22, g: 60, life: 0.55, c: i & 1 ? "white" : "snow2", kind: "puff" });
    if (kind === "wired") for (let i = 0; i < 16; i++) add({ dx: 0, dy: -8, vx: Math.cos(i * 0.4) * 38, vy: Math.sin(i * 0.4) * 38 - 8, g: 30, life: 0.8, c: Cast.BULBS[i % 4], kind: "star" });
    if (kind === "joy") {
      for (let i = 0; i < 12; i++) add({ dy: -14, vx: (r(i, 4) - 0.5) * 70, vy: -30 - r(i, 5) * 38, g: 120, life: 1.05, c: ["red3", "gold2", "mint2", "blue3", "vio3", "white"][i % 6], kind: "bit" });
      for (let i = 0; i < 3; i++) add({ dx: -8 + i * 8, dy: -18, vx: (r(i, 6) - 0.5) * 14, vy: -20 - r(i, 7) * 10, life: 1.1, kind: i === 1 ? "heart" : "coin" });
    }
    if (kind === "sad") for (let i = 0; i < 7; i++) add({ dy: -10, vx: (r(i, 8) - 0.5) * 30, vy: -12 - r(i, 9) * 10, g: 50, life: 0.9, c: i & 1 ? "rock2" : "blue2", kind: "dot" });
  }
  const HEART = ["rr.rr", "rwrrr", "rrrrr", ".rrr.", "..r.."],
    COIN = [".gg.", "gwgg", "gggo", ".oo."];
  function particles(t) {
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i],
        a = t - m.at;
      if (a > m.life) {
        motes.splice(i, 1);
        continue;
      }
      if (a < 0) continue;
      const x = Math.round(m.x * D + m.dx + m.vx * a),
        y = Math.round(m.y * D + m.dy + m.vy * a + (m.g * a * a) / 2),
        c = C[m.c],
        k = a / m.life;
      if (m.kind === "star") sparkle(x, y, k < 0.5 ? 1 + k * 4 : 3 - k * 3, c);
      else if (m.kind === "puff") frame.box(x, y, k < 0.5 ? 3 : 2, k < 0.5 ? 3 : 1, c);
      else if (m.kind === "bit") Math.floor(a * 14 + i) & 1 ? frame.box(x, y, 2, 1, c) : frame.box(x, y, 1, 2, c);
      else if (m.kind === "heart" || m.kind === "coin") {
        const art = m.kind === "heart" ? HEART : COIN;
        if (k < 0.75 || Math.floor(a * 20) & 1) {
          art.forEach((row, j) => [...row].forEach((ch, n) => ch !== "." && frame.box(x + n - 3, y + j - 1, 3, 3, C.ink)));
          art.forEach((row, j) => [...row].forEach((ch, n) => ch !== "." && frame.dot(x + n - 2, y + j, { r: C.red2, w: C.white, g: C.gold2, o: C.gold1 }[ch])));
        }
      } else frame.dot(x, y, c);
    }
  }

  // ---- life in the snow: only where nothing is built, and never in the way
  const critters = [];
  let homesOf = { key: "", list: new Map() };
  function settle() {
    const g = game,
      key = g.country.seed + "/" + g.country.turn + "/" + g.revision;
    if (homesOf.key !== key || homesOf.game !== g) homesOf = { key, game: g, list: new Map(), lines: null };
    if (critters.length || D < 0.2) return;
    const cell = 330,
      { country } = g,
      a = world(0, 0),
      b = world(board.w, board.h);
    homesOf.lines ||= g.s.links.filter((e) => e.medium !== "radio").map((e) => g.path(e));
    const open = (p, gap) =>
      country.shore(p) > 34 && country.ridges.every((h) => Land.rise(h, p) < 4) && g.s.nodes.every((n) => Network.dist(n, p) > gap) && homesOf.lines.every((l) => Network.pathDistance(p, l) > gap * 0.5) && (g.s.opening ? Network.pathDistance(p, g.plan(g.homes()[0], g.s.nodes.find((n) => n.kind === "router"))) > 70 : true);
    for (let j = Math.floor(Math.min(a.y, b.y) / cell) - 1; j <= Math.max(a.y, b.y) / cell; j++)
      for (let i = Math.floor(Math.min(a.x, b.x) / cell) - 1; i <= Math.max(a.x, b.x) / cell; i++) {
        const id = i + "/" + j;
        if (!homesOf.list.has(id)) {
          const luck = hash(i, j, country.seed + 5),
            p = { x: (i + 0.15 + 0.7 * hash(i, j, 81)) * cell, y: (j + 0.15 + 0.7 * hash(i, j, 82)) * cell };
          const kind = luck < 0.17 ? "snowman" : luck < 0.4 ? "deer" : luck < 0.6 ? "rabbit" : luck < 0.68 ? "lamp" : luck < 0.72 ? "yule" : "";
          const d = board.tall ? { x: 0, y: 62 } : { x: 62, y: 0 };
          homesOf.list.set(id, kind && open(p, 84) && (kind === "snowman" || kind === "lamp" || kind === "yule" || open({ x: p.x + d.x, y: p.y + d.y }, 84)) ? { kind, ...p, id: i * 31 + j } : null);
        }
        const v = homesOf.list.get(id);
        if (v) critters.push(v);
      }
    if (!critters.length) critters.push({ kind: "none", x: 0, y: 0, id: 0 });
  }
  function creature(c, t) {
    if (c.kind === "none") return;
    if (reduced.matches) t = 0;
    const { x, y } = at(c),
      // They are as large as the houses around them ask for.
      small = tier < 3,
      put = (cel, i, j) => frame.put(cel, x + i - (cel.w >> 1), y + j - cel.h);
    if (tier < 2) return;
    if (c.kind === "snowman") {
      frame.shade(x + 2, y - 1, small ? 4 : 8, small ? 1 : 2);
      put(Cast.snowman(Math.floor(t * 1.5 + c.id) % 6 === 0 ? 1 : 0, small), 0, 0);
    } else if (c.kind === "lamp") {
      frame.shade(x + 2, y - 1, 3, 1);
      put(Cast.lamp(), 0, 0);
    } else if (c.kind === "yule") {
      frame.shade(x + 3, y - 1, small ? 8 : 16, small ? 2 : 4);
      put(Cast.yule(Math.floor(t * 2), small), 0, 0);
    } else {
      // Walks over, grazes for a while, walks back.
      const loop = (t * (c.kind === "deer" ? 0.045 : 0.08) + hash(c.id, 5)) % 1,
        there = loop < 0.22 ? loop / 0.22 : loop < 0.5 ? 1 : loop < 0.72 ? 1 - (loop - 0.5) / 0.22 : 0,
        walking = loop < 0.22 || (loop > 0.5 && loop < 0.72),
        dx = Math.round(there * 62 * D),
        back = loop >= 0.5;
      if (c.kind === "deer") {
        let cel = small ? Cast.fawn(walking ? Math.floor(t * 6) : 0) : Cast.deer(walking ? Math.floor(t * 8) : 0, false, true, !walking);
        if (back) cel = cel.mirror ||= cel.flip();
        frame.shade(x + dx + 1, y - 1, small ? 6 : 12, small ? 1 : 2);
        put(cel, dx, 1);
      } else {
        const hop = walking ? Math.abs(Math.sin(t * 11)) * 4 : 0;
        let cel = Cast.rabbit(walking ? 1 : Math.floor(t * 2 + c.id) % 5 === 0 ? 1 : 0);
        if (back) cel = cel.mirror ||= cel.flip();
        frame.shade(x + dx, y - 1, 4, 1);
        put(cel, dx, -Math.round(hop));
      }
    }
  }
  // A small boat rows around on every lake that has room for it.
  const boat = (f, back) => Pix.keep(["boat", f, back].join(), () => {
    const cel = Pix.make(21, 17, (c) => {
      c.poly([[2, 10], [18, 10], [15, 14], [5, 14]], (x, y) => (y > 12 ? "wood1" : "wood3")).box(3, 10, 14, 1, "wood4");
      c.box(8, 6, 5, 4, "red2").box(8, 9, 5, 1, "red1").box(8, 3, 4, 3, "skin2").box(7, 2, 5, 1, "white").box(8, 1, 3, 1, "red2").dot(7, 1, "white").dot(11, 4, "ink").box(9, 5, 3, 1, "white");
      const y = [8, 9, 11, 9][f];
      c.line(12, 8, 12 + [5, 6, 5, 4][f], y + 2, "wood2").box(3, 5, 1, 5, "wood1").box(2, 3, 3, 3, "gold2").dot(3, 4, "gold4");
      c.rim("ink");
    });
    return back ? cel.flip() : cel;
  });
  function boats(t) {
    if (tier < 1 || chart) return;
    if (reduced.matches) t = 0;
    for (const [i, l] of game.country.lakes.entries()) {
      const r = l.r * D, p = at(l);
      if (r < 19 || p.x < frame.ox - r || p.y < frame.oy - r || p.x > frame.ox + frame.w + r || p.y > frame.oy + frame.h + r) continue;
      const a = t * 0.14 + i * 2,
        x = Math.round(p.x + Math.cos(a) * r * 0.38),
        y = Math.round(p.y + Math.sin(a) * r * 0.2),
        back = Math.sin(a) > 0;
      for (let k = 0; k < 3; k++) if ((Math.floor(t * 3) + k) % 3) frame.box(x + (back ? 9 + k * 4 : -12 - k * 4), y + 1 + (k & 1), 3, 1, C.sea5 ?? C.white);
      frame.put(boat(Math.floor(t * 3) & 3, back), x - 10, y - 13 + (Math.floor(t * 1.5) & 1));
      frame.lights.push({ x: x + (back ? 7 : -7) - frame.ox, y: y - 9 - frame.oy, r: 9, c: "gold2" });
    }
  }
  // Shadows of clouds wander over the snow while it is light.
  const PUFFS = [[0, 0, 38, 13], [-27, 5, 24, 9], [29, 4, 26, 10], [12, -8, 20, 9], [-12, -6, 16, 7]];
  function clouds(t, dark) {
    if (reduced.matches || dark > 0.55) return;
    const { w, h, ox, oy } = frame, deep = Math.round(46 * (1 - dark / 0.55));
    for (let i = 0; i < 4; i++) {
      const wide = w + 260, tall = h + 90, k = 0.8 + hash(i, 3, 70) * 0.9,
        cx = Math.round((((hash(i, 1, 70) * wide + t * (3 + i) - ox) % wide) + wide) % wide - 130),
        cy = Math.round((((hash(i, 2, 70) * tall + t * 0.6 - oy) % tall) + tall) % tall - 45);
      for (let y = Math.max(0, Math.floor(cy - 24 * k)); y < Math.min(h, cy + 24 * k); y++)
        for (let x = Math.max(0, Math.floor(cx - 76 * k)); x < Math.min(w, cx + 76 * k); x++) {
          let q = 0;
          for (const [a, b, rx, ry] of PUFFS) q = Math.max(q, 1 - ((x - cx - a * k) / (rx * k)) ** 2 - ((y - cy - b * k) / (ry * k)) ** 2);
          if (q > 0 && q * 3 > BAYER[(((y + oy) & 3) << 2) | ((x + ox) & 3)]) frame.tint(x + ox, y + oy, SHADE, deep);
        }
    }
  }
  // Deep in the night, for a while, curtains of light hang over the country.
  function aurora(t, dark) {
    if (reduced.matches || chart || dark < 0.8) return;
    const show = Math.min(1, Math.max(0, Math.sin(t / 19) * 2.4 - 0.9));
    if (!show) return;
    const { w, h, ox, oy } = frame;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      for (const [k, tone, low] of [[0, C.mint2, C.mint3 ?? C.mint2], [1, C.vio2, C.vio3]]) {
        const foot = h * (0.2 + k * 0.1) + Math.sin(u * 7 + t * 0.35 + k * 2) * h * 0.06 + Math.sin(u * 17 - t * 0.5 + k) * h * 0.022,
          ray = 0.55 + 0.45 * Math.sin(x * 0.23 + t * 0.9 + Math.sin(x * 0.07 - t * 0.4) * 3),
          tall = h * (0.12 + 0.09 * ray);
        for (let y = Math.max(0, Math.floor(foot - tall)); y < foot; y++) {
          const q = (1 - (foot - y) / tall) * ray * show;
          if (q > BAYER[((y & 3) << 2) | (x & 3)] * 0.9) frame.tint(x + ox, y + oy, foot - y < 4 ? low : tone, 92);
        }
      }
    }
  }
  // The night is over and everything has arrived: rockets above the country.
  function rockets(t) {
    if (reduced.matches || !$("modal").open || $("modal").dataset.view !== "dawn") return;
    const { w, h, ox, oy } = frame;
    for (let i = 0; i < 7; i++) {
      const loop = 2.6 + i * 0.23, round = Math.floor(t / loop + i * 0.37), a = (t / loop + i * 0.37 - round) * loop,
        side = i & 1 ? 0.8 : 0.03,
        x = Math.round(w * (side + hash(round, i, 61) * 0.17)), top = h * (0.14 + 0.32 * hash(round, i, 62)),
        c = [C.red3, C.gold3, C.mint2, C.blue3, C.vio3][Math.floor(hash(round, i, 63) * 5)];
      if (a < 0.7) {
        const y = Math.round(h - (h - top) * (1 - (1 - a / 0.7) ** 2));
        for (let k = 0; k < 5; k++) frame.box(x + ox, y + k * 2 + oy, k ? 1 : 2, 2, k < 2 ? C.white : k < 4 ? C.gold2 : C.red2);
      } else {
        const b = a - 0.7, life = 1.5;
        if (b > life) continue;
        for (let n = 0; n < 34; n++) {
          const turn = n * 2.399, far = (n % 3 === 0 ? 17 : 30) * (1 - Math.exp(-b * 3.6)),
            px = Math.round(x + Math.cos(turn) * far), py = Math.round(top + Math.sin(turn) * far * 0.92 + b * b * 13);
          if (b > 1 && (n + Math.floor(t * 18)) % 3) continue;
          frame.box(px + ox, py + oy, b < 0.7 ? 2 : 1, b < 0.7 ? 2 : 1, b < 0.18 ? C.white : n % 3 ? c : C.gold4);
        }
        if (b < 0.12) sparkle(x + ox, Math.round(top) + oy, 3, C.white);
      }
    }
  }
  // Birds in the day, and at night now and then somebody else.
  function flyers(t, dark) {
    if (reduced.matches) return;
    const { w, h, ox, oy } = frame;
    if (dark < 0.55) {
      const round = Math.floor(t / 23),
        u = (t % 23) / 23,
        dir = hash(round, 7) > 0.5 ? 1 : -1;
      if (hash(round, 8) > 0.35)
        for (let i = 0; i < 5; i++) {
          const x = Math.round((dir > 0 ? u : 1 - u) * (w + 80) - 40 - dir * Math.abs(i - 2) * 9),
            y = Math.round(h * (0.15 + 0.6 * hash(round, 9)) + (i - 2) * 7 + Math.sin(t * 1.2 + i) * 2);
          frame.veil(Cast.bird(0), ox + x + 6, oy + y + 24, SHADE, 60);
          frame.put(Cast.bird(Math.floor(t * 6 + i * 1.7)), ox + x, oy + y);
        }
    } else {
      // Once in a while, high above the country, with a shadow far below.
      const loop = 73,
        u = (t % loop) / 11;
      if (u < 1) {
        const x = Math.round(u * (w + 200) - 170),
          y = Math.round(h * 0.3 + Math.sin(u * 5) * 12 - u * h * 0.16);
        const cel = Cast.sleigh(Math.floor(t * 13));
        frame.veil(cel, ox + x + 26, oy + y + 92, SHADE, 62);
        frame.put(cel, ox + x, oy + y);
        if (Math.floor(t * 30) % 2 === 0) {
          const q = { x: (ox + x + 2) / D, y: (oy + y + 48) / D };
          motes.push({ ...q, dx: 0, dy: 0, vx: -10, vy: 8, g: 6, at: t, life: 1.3, c: Cast.BULBS[Math.floor(t * 30) % 4], kind: "star" });
        }
      }
    }
  }

  // ---- drawings that come as shapes: guides, previews, warnings
  const rough = document.createElement("canvas"),
    pen = rough.getContext("2d", { willReadFrequently: true });
  function shapes(layer, t, skip) {
    const list = layer.querySelectorAll("path,circle,rect");
    if (!list.length) return;
    const { w, h } = frame,
      { left, top } = board.svg.getBoundingClientRect();
    for (const soft of [true, false]) {
      let any = false;
      if (rough.width !== w || rough.height !== h) Object.assign(rough, { width: w, height: h });
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, w, h);
      for (const el of list) {
        if (skip?.(el)) continue;
        const css = getComputedStyle(el);
        if (css.display === "none" || css.visibility === "hidden") continue;
        let veil = 1;
        for (let p = el; p !== layer.parentNode; p = p.parentNode) veil *= +getComputedStyle(p).opacity;
        const fill = css.fill !== "none" && +css.fillOpacity * veil,
          stroke = css.stroke !== "none" && +css.strokeOpacity * veil;
        if (!veil) continue;
        // To dots: the page first, then this sheet. Half a dot sharpens thin lines.
        const m = el.getScreenCTM(),
          k = 1 / P;
        pen.setTransform(m.a * k, m.b * k, m.c * k, m.d * k, (m.e - left - slide.x) * k, (m.f - top - slide.y) * k);
        const size = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * k,
          num = (n) => +el.getAttribute(n) || 0;
        const path = new Path2D();
        if (el.tagName === "path") path.addPath(new Path2D(el.getAttribute("d")));
        else if (el.tagName === "circle") path.arc(num("cx"), num("cy"), num("r") || parseFloat(css.r) || 0, 0, 7);
        else path.rect(num("x"), num("y"), num("width"), num("height"));
        if (fill && fill < 0.45 === soft) {
          pen.fillStyle = css.fill;
          pen.fill(path);
          any = true;
        }
        if (stroke && stroke < 0.45 === soft) {
          const wide = parseFloat(css.strokeWidth) * (css.vectorEffect === "non-scaling-stroke" ? k / size : 1);
          pen.strokeStyle = css.stroke;
          pen.lineWidth = Math.max(1.25 / size, wide);
          pen.lineCap = css.strokeLinecap;
          pen.lineJoin = css.strokeLinejoin;
          const dash = css.strokeDasharray === "none" ? [] : css.strokeDasharray.split(/[ ,]+/).map(parseFloat);
          pen.setLineDash(dash.length ? dash.map((v) => Math.max(v, 1.6 / size)) : []);
          pen.lineDashOffset = dash.length && !reduced.matches ? -t * 9 / size : 0;
          pen.stroke(path);
          any = true;
        }
      }
      if (!any) continue;
      const d = new Uint32Array(pen.getImageData(0, 0, w, h).data.buffer);
      for (let n = 0; n < d.length; n++) {
        const v = d[n];
        if (v >>> 24 < 118) continue;
        if (soft) {
          const x = n % w,
            y = (n / w) | 0;
          if ((x + frame.ox + y + frame.oy) & 1) frame.buf[n] = (v | 0xff000000) >>> 0;
        } else frame.buf[n] = (v | 0xff000000) >>> 0;
      }
    }
  }
  // How far a base station reaches: a ring that turns, and waves from the mast.
  function reach(el, t) {
    const o = el.querySelector("circle"),
      box = el.querySelector("rect");
    if (!o || !box) return;
    const num = (e, n) => +e.getAttribute(n);
    const x = Math.floor(num(o, "cx") * D),
      y = Math.floor(num(o, "cy") * D),
      r = num(o, "r") * D,
      x1 = num(box, "x") * D,
      y1 = num(box, "y") * D,
      x2 = x1 + num(box, "width") * D,
      y2 = y1 + num(box, "height") * D;
    const loud = el.classList.contains("selected") || el.classList.contains("placing"),
      c = tones(Network.devices.radio.color);
    const clip = (r, pick) => {
      const list = ring(r),
        run = Math.floor(t * 7);
      for (let i = 0; i < list.length; i += 2) {
        const gx = x + list[i],
          gy = y + list[i + 1],
          v = pick((i / 2 + run) | 0);
        if (v && gx >= x1 && gx <= x2 && gy >= y1 && gy <= y2) frame.dot(gx, gy, v);
      }
    };
    if (loud) {
      for (let gy = Math.max(frame.oy, Math.ceil(y1), Math.floor(y - r)); gy < Math.min(frame.oy + frame.h, y2, y + r); gy++)
        for (let gx = Math.max(frame.ox, Math.ceil(x1), Math.floor(x - r)); gx < Math.min(frame.ox + frame.w, x2, x + r); gx++) {
          const q = (gx - x) ** 2 + (gy - y) ** 2;
          if (q < r * r && BAYER[((gy & 3) << 2) | (gx & 3)] < (q < r * r * 0.49 ? 0.2 : 0.08)) frame.tint(gx, gy, c[3], 170);
        }
      for (let i = 0; i < 3; i++) clip(r * ((t * 0.28 + i / 3) % 1), (n) => (n % 3 ? c[3] : 0));
      clip(r, (n) => (n % 8 < 5 ? c[2] : C.white));
      clip(r + 1, (n) => (n % 8 < 5 ? c[1] : 0));
    } else clip(r, (n) => (n % 9 < 3 ? c[3] : 0));
  }
  function ghost(el, t) {
    const m = /translate\(([-\d.e]+) ([-\d.e]+)/.exec(el.getAttribute("transform") || "");
    if (!m) return;
    const x = Math.floor(m[1] * D),
      y = Math.floor(m[2] * D),
      bad = el.classList.contains("invalid"),
      kind = ["home", "santa", ...Object.keys(Network.devices)].find((k) => el.classList.contains(k));
    if (!kind) return;
    // Which Santa it is only shows in the colour of its drawing.
    const job = el.querySelector(`[fill="${COLORS.game}"],[stroke="${COLORS.game}"]`) ? "game" : "toy",
      look = portrait({ kind, job, id: 0 }, Math.max(2, tier), t, true),
      lift = 2 + Math.round(Math.sin(t * 5));
    const c = bad ? C.red2 : C.mint2;
    for (let j = -look.r - 4; j <= look.r + 4; j++) for (let i = -look.r - 4; i <= look.r + 4; i++) if (i * i + j * j <= (look.r + 4) ** 2 && (i + j) & 1) frame.dot(x + i, y + j, bad ? C.red4 : C.mint3);
    frame.shade(x + 3, y + look.dy + look.cel.h - 1, look.cel.w * 0.45, 2);
    frame.put(look.cel, x + look.dx, y + look.dy - lift);
    if (bad) {
      for (let j = 0; j < look.cel.h; j++) for (let i = 0; i < look.cel.w; i++) if (look.cel.d[j * look.cel.w + i]) frame.tint(x + look.dx + i, y + look.dy - lift + j, C.red2, 110);
      for (const [w, v] of [[5, C.ink], [3, C.red3]])
        for (let i = -9; i <= 9; i++) for (const s of [1, -1]) frame.box(x + i - (w >> 1), y + i * s - (w >> 1) - 2, w, w, v);
    }
    corners(x, y - 2, look.r + 4, look.r + 4, c, t);
  }

  // ---- night: everything turns blue, and what glows brings the day back
  let glow = new Uint8Array(0),
    hue = new Uint32Array(0);
  const LUT = [0, 1, 2].map(() => new Uint8Array(256));
  let lamps = [];
  // Built things are lit by themselves. They only cool down a little.
  function dusk(dark) {
    if (dark < 0.02) return;
    const { buf } = frame,
      [R, G, B] = LUT;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 256; i++) LUT[k][i] = i * (1 - dark * [0.16, 0.12, 0.02][k]);
    for (let n = 0; n < buf.length; n++) {
      const v = buf[n];
      buf[n] = (0xff000000 | (B[(v >> 16) & 255] << 16) | (G[(v >> 8) & 255] << 8) | R[v & 255]) >>> 0;
    }
  }
  // The lamps are those of the picture before: this comes under the houses.
  function night(dark) {
    if (dark < 0.02) return;
    const { buf, w, h } = frame,
      size = w * h;
    if (glow.length < size) {
      glow = new Uint8Array(size);
      hue = new Uint32Array(size);
    } else glow.fill(0, 0, size);
    const cool = [0.42, 0.53, 0.76];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 256; i++) LUT[k][i] = i * (1 - dark * (1 - cool[k]));
    const lit = (l, dx, dy) => {
      const r = l.r * 2.3 + 3,
        v = C[l.c] ?? dye(l.c),
        cx = l.x + dx,
        cy = l.y + dy;
      if (cx < -r || cy < -r || cx > w + r || cy > h + r) return;
      for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(h, cy + r); y++)
        for (let x = Math.max(0, Math.ceil(cx - r)); x < Math.min(w, cx + r); x++) {
          const q = 1 - Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) / r;
          if (q <= 0) continue;
          const n = y * w + x,
            a = Math.floor(q * 5.2 + BAYER[(((y + frame.oy) & 3) << 2) | ((x + frame.ox) & 3)]);
          if (a > glow[n]) {
            glow[n] = a;
            hue[n] = v;
          }
        }
    };
    if (lamps.D === D) for (const l of lamps) lit(l, lamps.ox - frame.ox, lamps.oy - frame.oy);
    for (const l of frame.lights) lit(l, 0, 0);
    for (const l of ground.sheet.lights) lit(l, ground.ox - frame.ox, ground.oy - frame.oy);
    const [R, G, B] = LUT;
    for (let n = 0; n < size; n++) {
      const v = buf[n];
      let r = R[v & 255],
        g = G[(v >> 8) & 255],
        b = B[(v >> 16) & 255];
      const a = glow[n];
      if (a) {
        // Back towards the day, and a little of the lamp's own colour.
        const k = Math.min(1, a / 5) * dark,
          c = hue[n],
          s = 0.32 * k;
        r += ((v & 255) - r) * k;
        g += ((v >> 8) & 255) * 0.96 * k - g * k;
        b += ((v >> 16) & 255) * 0.8 * k - b * k;
        r += ((c & 255) - r) * s;
        g += (((c >> 8) & 255) - g) * s;
        b += (((c >> 16) & 255) - b) * s;
      }
      buf[n] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    }
  }
  // Snow falls in three depths. The nearest flakes are the largest.
  function snowfall(t, dark) {
    if (reduced.matches) return;
    const { w, h, ox, oy, buf } = frame,
      n = Math.round((w * h) / 1500);
    const heavy = 0.45 + 0.55 * Math.max(0, Math.sin(t / 37));
    for (let i = 0; i < n * heavy; i++) {
      const depth = i % 3,
        v = [7, 12, 19][depth],
        px = hash(i, 1, 90) * w + Math.sin(t * 0.7 + i) * (3 + depth * 2) - t * (2 + depth * 2) - ox * (1 + depth * 0.12),
        py = hash(i, 2, 90) * h + t * v - oy * (1 + depth * 0.12),
        x = Math.floor(((px % w) + w) % w),
        y = Math.floor(((py % h) + h) % h),
        k = y * w + x;
      buf[k] = C.white;
      if (depth === 2) {
        if (x + 1 < w) buf[k + 1] = C.white;
        if (y + 1 < h) {
          buf[k + w] = C.white;
          if (x + 1 < w) buf[k + w + 1] = dark > 0.3 ? C.snow2 : C.snow3;
        }
      } else if (depth === 1 && y + 1 < h && dark < 0.3) buf[k + w] = C.snow3;
    }
  }

  // ---- words. They sit on their own sheet, one dot of the letters for one
  // pixel, so that they stay readable whatever the size of the map's dots.
  const words = new Map();
  let dpr = 1;
  const INK = K.ink;
  function word(text, size, color, { edge = "", plate = "", pad = 4, trim = "" } = {}) {
    const id = [text, size, color, edge, plate, pad, trim, dpr, ready].join("|");
    let c = words.get(id);
    if (c) return c;
    if (words.size > 700) words.clear();
    c = document.createElement("canvas");
    const x = c.getContext("2d"),
      font = `${size}px ${size % 10 ? "Pixel12" : "Pixel10"}, monospace`;
    x.font = font;
    const e = edge ? Math.max(1, Math.round(size / 12)) * (size >= 20 ? 1 : 1) : 0,
      p = plate ? pad : e,
      w = Math.ceil(x.measureText(text).width) + p * 2,
      h = size + (plate ? 6 : e * 2 + 2);
    c.w = w;
    c.h = h;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    x.scale(dpr, dpr);
    x.font = font;
    x.textBaseline = "alphabetic";
    // The feet of the letters stand on the pixel grid.
    const by = Math.round(size * (size % 10 ? 0.84 : 0.88)) + (plate ? 3 : e + 1);
    if (plate) {
      x.fillStyle = trim || INK;
      x.fillRect(1, 0, w - 2, h);
      x.fillRect(0, 1, w, h - 2);
      x.fillStyle = plate;
      x.fillRect(1, 1, w - 2, h - 2);
    }
    if (edge) {
      x.fillStyle = edge;
      for (let i = -e; i <= e; i++) for (let j = -e; j <= e; j++) if (i || j) x.fillText(text, p + i, by + j);
    }
    x.fillStyle = color;
    x.fillText(text, p, by);
    words.set(id, c);
    return c;
  }
  let ready = 0;
  function write(c, x, y, alpha = 1) {
    if (x > board.w || y > board.h || x + c.w < 0 || y + c.h < 0) return;
    ink.globalAlpha = alpha;
    ink.drawImage(c, Math.round(x) * dpr, Math.round(y) * dpr);
    ink.globalAlpha = 1;
  }
  const middle = (c, x, y, alpha) => write(c, x - c.w / 2, y, alpha);
  const seen = new WeakMap();
  function labels(t) {
    const w = Math.round(board.w * dpr),
      h = Math.round(board.h * dpr);
    if (tagsEl.width !== w || tagsEl.height !== h) Object.assign(tagsEl, { width: w, height: h });
    ink.imageSmoothingEnabled = false;
    ink.clearRect(0, 0, w, h);
    if (chart) return;
    const px = (x, y) => ({ x: cam.x + x * cam.scale, y: cam.y + y * cam.scale });
    const move = (el) => /translate\(([-\d.e]+) ([-\d.e]+)/.exec(el.getAttribute("transform") || "");
    // Heights of the mountains.
    if (!far())
      for (const r of ground.ranges.filter((r) => scenery().hills.indexOf(r.h) < scenery().own)) {
        const p = px(r.c.x, r.low + 34);
        middle(word(r.h.height + " m", 10, "#33576b", { edge: "#ffffff" }), p.x, p.y);
      }
    if (!tiny() && !board.svg.classList.contains("villageNames"))
      for (const el of $("regions").querySelectorAll(".region-label")) {
        if (el.style.visibility === "hidden") continue;
        const p = px(+el.getAttribute("x"), +el.getAttribute("y")),
          on = el === hover || el === document.activeElement;
        const c = word(el.textContent, cam.scale > 0.9 ? 20 : 12, on ? "#ffffff" : "#2d4a66", { plate: on ? "#0b8a78" : "#f4fbff", pad: 6 });
        middle(c, p.x, p.y - c.h / 2);
      }
    if (villagesShown()) {
      const rows = $("trafficLog"),
        log = rows.offsetParent && !rows.classList.contains("expanded") && !rows.classList.contains("quiet") && rows.getBoundingClientRect();
      const box = $("villages").classList,
        brief = box.contains("tinyArea");
      for (const el of $("villages").querySelectorAll(".villageFlag")) {
        const cls = el.classList;
        if (cls.contains("distant") || (box.contains("closeUp") && cls.contains("served"))) continue;
        const m = move(el);
        if (!m) continue;
        const p = px(+m[1], +m[2]),
          color = el.getAttribute("color"),
          on = el === hover || el === document.activeElement,
          text = el.querySelector(brief ? ".briefName text" : ".fullName text")?.textContent || "";
        const c = word(text, brief || box.contains("wideArea") ? 10 : 12, on ? "#1b1c36" : "#ffffff", { plate: on ? "#ffe57d" : color, pad: 5 });
        const x = Math.round(p.x),
          y = Math.round(p.y);
        // The rows of the log lie right on the map: no sign behind them.
        if (!on && log && x + c.w / 2 > log.left && x - c.w / 2 < log.right && y - 17 > log.top && y - 17 - c.h < log.bottom) continue;
        ink.fillStyle = INK;
        ink.fillRect((x - 1) * dpr, (y - 18) * dpr, 3 * dpr, 20 * dpr);
        ink.fillStyle = "#c47f47";
        ink.fillRect(x * dpr, (y - 17) * dpr, dpr, 18 * dpr);
        ink.fillStyle = "#33508c55";
        ink.fillRect((x - 3) * dpr, (y + 2) * dpr, 8 * dpr, 2 * dpr);
        middle(c, x, y - 17 - c.h);
      }
    }
    // Names of the machines, on a plate at their feet.
    for (const d of board.dials) {
      const v = known.get(d.n.id);
      if (!v || d.el.classList.contains("lifted") || d.el.classList.contains("covered")) continue;
      const q = board.screen(d.n);
      if (q.x < -90 || q.x > board.w + 90 || q.y < -60 || q.y > board.h + 60) continue;
      const foot = q.y + (tier === 3 ? 17 : 10) * P;
      let y = foot + 2;
      const kind = Network.devices[d.n.kind];
      if (tier > 1 && d.visible) y += tier === 3 ? 7 * P : 5 * P;
      if (v.place) {
        const c = word(v.place, S > 1.1 && board.w > 520 ? 20 : 12, "#1b1c36", { edge: "#ffffff" });
        const side = board.tall && d.n.kind !== "home";
        const x = side ? q.x - (tier === 3 ? 21 : 13) * P - c.w : q.x - c.w / 2;
        if (side) y = q.y - c.h;
        write(c, x, y);
        if (v.lan) {
          const l = word(v.lan, 12, v.home ? "#1f3f86" : "#0b4f50", { plate: v.home ? "#cfe2ff" : "#c4f2de", pad: 6 });
          write(l, side ? x + c.w - l.w : q.x - l.w / 2, y + c.h + 3);
        }
      } else if (kind && v.name && (tier === 3 || (tier === 2 && S > 0.62))) {
        const c = word(v.name, tier === 3 ? 12 : 10, "#ffffff", { plate: kind.color, pad: 4 });
        middle(c, q.x, y);
        y += c.h;
      }
      if (v.as && tier > 1) middle(word(v.as, 10, "#0b4f50", { plate: "#c4f2de", pad: 4 }), q.x, y + 1);
    }
    for (const el of $("jams").querySelectorAll(".queueSign")) {
      const m = move(el);
      if (!m) continue;
      const p = px(+m[1], +m[2]),
        worst = el.classList.contains("worst"),
        text = el.querySelector(":scope > text:not(.bang)")?.textContent || "";
      const c = word((worst ? "！" : "") + text, 12, worst ? "#ffffff" : "#3a1f30", { plate: worst ? "#97213d" : el.classList.contains("flood") ? "#d08fee" : "#f9bf3b", pad: 7, trim: worst ? "#ffe57d" : INK });
      middle(c, p.x, p.y - c.h / 2 - (worst && !reduced.matches ? Math.abs(Math.round(Math.sin(t * 5) * 2)) : 0));
    }
    // What a delivery brought in rises from the house.
    for (const g of $("fx").children) {
      const el = g.querySelector(".reward"),
        m = move(g);
      if (!el || !m) continue;
      if (!seen.has(g)) seen.set(g, t);
      const a = t - seen.get(g),
        k = +/scale\(([-\d.e]+)/.exec(g.getAttribute("transform"))?.[1] || 1 / cam.scale,
        p = px(+m[1] + (+el.getAttribute("x") || 0) * k, +m[2] + (+el.getAttribute("y") || 0) * k);
      const good = !/cc392e/.test(el.getAttribute("fill")),
        c = word(el.textContent, S > 0.6 ? 20 : 12, good ? "#ffe57d" : "#ffa07c", { edge: good ? "#1b1c36" : "#591432" }),
        side = el.getAttribute("text-anchor");
      const pop = a < 0.12 ? -4 : 0;
      write(c, side === "end" ? p.x - c.w : side === "middle" ? p.x - c.w / 2 : p.x, p.y - 14 - Math.min(1, a / 1.3) * 30 + pop, a > 1.15 ? 0.5 : 1);
    }
  }

  // What another company has laid to our exchange. It is theirs, so it lies
  // under everything of ours, and lights run along it while it works.
  function circuits(t) {
    const offices = [];
    if (!villagesShown()) return offices;
    for (const f of game.market.census().firms) {
      if (!f.circuit) continue;
      const line = [f.circuit.ix, f.circuit.office].map((p) => board.local(p)),
        tone = dye(f.live ? f.color : "#787f82"),
        r = tier > 1 ? 1.6 : 0.9,
        run = reduced.matches ? 0 : t * 14;
      band(line, r + 2, C.ink);
      band(line, r + 1, C.white);
      band(line, r, f.live ? (k, ux, uy, s) => ((((s - run) % 16) + 16) % 16 < 2.5 ? C.gold4 : tone) : (k, ux, uy, s) => (s % 12 < 7 ? tone : C.white));
      offices.push({ location: f.circuit.office, tone });
    }
    return offices;
  }

  // ---- one picture
  function guide(t) {
    if (board.svg.classList.contains("drawing")) return;
    const layer = $("guide"),
      hand = $("instructionHand"),
      wire = $("exampleWire");
    if (!layer.childElementCount) return;
    if (wire) {
      const pts = [],
        len = wire.getTotalLength();
      if (len) {
        if (seen.get(wire)?.len !== len) {
          for (let i = 0; i <= len; i += 3) pts.push(wire.getPointAtLength(i));
          seen.set(wire, { len, pts });
        }
        const { pts: line } = seen.get(wire),
          run = reduced.matches ? 0 : t * 11;
        const pick = (v) => (k, ux, uy, s) => (((s - run) % 10) + 10) % 10 < 6 ? v : 0;
        band(line, 2.5, C.white);
        band(line, 1.5, pick(C.ink2));
        band(line, 0.8, pick(C.gold2));
      }
    }
    shapes(layer, t, (el) => wire && layer.contains(el));
    if (hand && !reduced.matches) {
      const m = /translate\(([-\d.e]+) ([-\d.e]+)/.exec(hand.getAttribute("transform") || "");
      if (m && +hand.style.opacity > 0.3) {
        const x = Math.floor(m[1] * D),
          y = Math.floor(m[2] * D);
        circle(x, y, 4 + (Math.floor(t * 6) % 3), C.white);
        const cel = tier > 1 ? Cast.hand() : Cast.plug();
        frame.shade(x + 3, y + 16, 6, 2);
        frame.put(cel, x - 4, y);
      }
    }
  }
  // What is held down to be taken away: beads that burn down in a circle.
  const dialEl = $("holdDial"),
    sweep = dialEl.querySelector(".sweep");
  function dial(t) {
    if (dialEl.hasAttribute("hidden") || chart) return;
    const x = Math.floor((parseFloat(dialEl.style.left) - cam.x) / P),
      y = Math.floor((parseFloat(dialEl.style.top) - cam.y) / P),
      r = Math.max(6, (parseFloat(dialEl.style.width) / P / 104) * 94 / 2),
      n = Math.max(12, Math.min(40, Math.round((r * Math.PI * 2) / 6))),
      full = parseFloat(sweep.style.strokeDasharray) || 0,
      held = document.body.classList.contains("taking"),
      bead = (i, g, c) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        frame.box(Math.round(x + Math.cos(a) * r) - 1 - g, Math.round(y + Math.sin(a) * r) - 1 - g, 3 + g * 2, 3 + g * 2, c);
      };
    for (let i = 0; i < n; i++) bead(i, 1, C.ink);
    for (let i = 0; i < n; i++) bead(i, 0, i < full * n ? (i >= full * n - 1.5 ? C.gold3 : C.red2) : held ? C.snow2 : (i + Math.floor(t * 6)) % 3 ? C.red3 : C.white);
    if (held && full) {
      const a = full * Math.PI * 2 - Math.PI / 2;
      sparkle(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), t * 16, C.gold3);
    }
  }
  function render(t, calm) {
    const o = cam,
      ox = Math.floor(-o.x / P),
      oy = Math.floor(-o.y / P),
      w = Math.ceil(board.w / P) + 1,
      h = Math.ceil(board.h / P) + 1;
    slide = { x: o.x + ox * P, y: o.y + oy * P };
    dpr = window.devicePixelRatio || 1;
    paintGround(ox, oy, w, h, calm);
    if (!frame || frame.w !== w || frame.h !== h) {
      frame = new Sheet(w, h);
      sheetEl.width = w;
      sheetEl.height = h;
      image = new ImageData(new Uint8ClampedArray(frame.buf.buffer), w, h);
    }
    frame.ox = ox;
    frame.oy = oy;
    frame.lights = [];
    const from = ground.sheet;
    for (let y = 0; y < h; y++) {
      const n = (y + oy - from.oy) * from.w + ox - from.ox;
      frame.buf.set(from.buf.subarray(n, n + w), y * w);
    }
    const dark = clamp(parseFloat(document.body.style.getPropertyValue("--dark")) || 0, 0, 1),
      wind = (v) => (reduced.matches ? 0 : Math.round(Math.sin(t * 1.1 - v.x * 0.021 + v.y * 0.008) * Math.max(0.5, v.h / 26) + Math.sin(t * 2.7 + v.x) * 0.35));
    document.body.classList.toggle("moonlit", dark > 0.42);
    Terrain.flow(frame, ground, reduced.matches ? 0 : t);
    settle();
    const standing = critters.map((c) => ({ y: Math.floor(board.local(c).y * D), c }));
    // Trees and animals stand in front of each other by their feet.
    if (standing.length > 1) standing.sort((a, b) => a.y - b.y);
    let k = 0;
    for (const v of ground.trees) {
      while (k < standing.length && standing[k].y <= v.y) creature(standing[k++].c, t);
      Terrain.tree(frame, v, v.h > 12 ? wind(v) : 0);
    }
    while (k < standing.length) creature(standing[k++].c, t);
    boats(t);
    if (chart) distance();
    else {
      clouds(t, dark);
      night(dark);
      aurora(t, dark);
    }
    frame.lights = [];
    const offices = circuits(t);
    for (const el of $("cells").children) reach(el, t);
    for (const el of document.querySelectorAll("#preview > .cell, #devicePreview > .cell")) reach(el, t);
    // The chosen cable lies on top of the others.
    const top = [];
    for (const [id, p] of board.paths) p.el.matches(".selected,.jammed,.severed") || p.el === hover ? top.push([id, p]) : cable(id, p, t);
    for (const [id, p] of top) cable(id, p, t);
    guide(t);
    shapes($("townGuide"), t);
    shapes($("jams"), t, (el) => el.closest(".queueSign"));
    if (!board.svg.classList.contains("drawing") && !$("devicePreview").querySelector(".ghost")) shapes($("survey"), t);
    // Finish all cable layers before drawing either end, including lines
    // previewed across several towns and circuits to a partner's office.
    if ($("preview").childElementCount) shapes($("preview"), t, (el) => el.closest(".station,.cell"));
    if (chart) districtUnderlay(t);
    if (!tiny()) for (const [id, el] of board.movers) mover(id, el, t);
    for (const { location, tone } of offices) office(frame, location, tone);
    for (const d of [...board.dials].sort((a, b) => board.local(a.n).y - board.local(b.n).y)) station(d, t);
    for (const id of known.keys()) if (!board.g.nodes.has(id)) known.delete(id);
    if ($("devicePreview").childElementCount) {
      shapes($("devicePreview"), t, (el) => el.closest(".station,.cell"));
      for (const el of $("devicePreview").querySelectorAll(":scope > .station")) ghost(el, t);
    }
    if (chart) marks(t);
    dial(t);
    flyers(t, dark);
    if (!chart) dusk(dark);
    lamps = Object.assign(frame.lights, { D, ox, oy });
    particles(t);
    rockets(t);
    snowfall(t, dark);
    paper.putImageData(image, 0, 0);
    const snap = (v) => Math.round(v * dpr) / dpr;
    sheetEl.style.width = w * P + "px";
    sheetEl.style.height = h * P + "px";
    sheetEl.style.left = snap(slide.x) + "px";
    sheetEl.style.top = snap(slide.y) + "px";
    labels(t);
  }

  // ---- the sheet of all towns
  // Our own country lies in full light. The rest is blue with distance.
  function distance() {
    const { buf, w, h, ox, oy } = frame,
      ours = new Uint8Array(w * h);
    for (const a of chart.owned) {
      const [x1, y1, x2, y2] = plot(a),
        from = Math.max(0, x1 - ox),
        to = Math.min(w, x2 - ox + 1);
      if (from < to) for (let y = Math.max(0, y1 - oy); y < Math.min(h, y2 - oy + 1); y++) ours.fill(1, y * w + from, y * w + to);
    }
    const [R, G, B] = LUT;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 256; i++) LUT[k][i] = i * [0.55, 0.65, 0.85][k];
    for (let n = 0; n < buf.length; n++) {
      if (ours[n]) continue;
      const v = buf[n];
      buf[n] = (0xff000000 | (B[(v >> 16) & 255] << 16) | (G[(v >> 8) & 255] << 8) | R[v & 255]) >>> 0;
    }
  }
  const ALERT = () => Pix.keep("alert", () => Pix.make(9, 12, (c) => c.box(1, 1, 7, 7, "red2").box(1, 1, 7, 1, "red3").box(3, 8, 3, 1, "red2").dot(4, 9, "red2").rim("ink").box(4, 2, 1, 3, "white").dot(4, 6, "white")));
  function outline(x1, y1, x2, y2, tone, t, wide = 2) {
    // A frame whose light runs around it when it is chosen.
    const run = Math.floor(t * 14),
      n = 2 * (x2 - x1 + y2 - y1);
    for (let i = 0; i < n; i += 1) {
      const a = x2 - x1, b = y2 - y1;
      const [x, y] = i < a ? [x1 + i, y1] : i < a + b ? [x2, y1 + i - a] : i < 2 * a + b ? [x2 - (i - a - b), y2] : [x1, y2 - (i - 2 * a - b)];
      const c = typeof tone === "function" ? tone(i - run) : tone;
      if (c) frame.box(x, y, wide, wide, c);
    }
  }
  function districtUnderlay(t) {
    const { owned, caught, hover: near, armed, drag, bulk } = chart;
    for (const a of owned) {
      const [x1, y1, x2, y2] = plot(a),
        chosen = caught.has(a.index),
        lit = near === a.index && !armed && !drag;
      if (chosen || lit) for (let y = Math.max(y1, frame.oy); y < Math.min(y2, frame.oy + frame.h); y++) for (let x = Math.max(x1, frame.ox); x < Math.min(x2, frame.ox + frame.w); x++) if (((x + y) & 3) === 0) frame.tint(x, y, chosen ? C.blue2 : C.gold2, 120);
      outline(x1 - 1, y1 - 1, x2 - 1, y2 - 1, C.ink, 0, 4);
      outline(x1, y1, x2, y2, chosen ? (i) => (((i % 12) + 12) % 12 < 7 ? C.gold2 : C.white) : lit ? C.gold2 : C.mint1, t, 2);
    }
    if (bulk) {
      for (const site of bulk.sites) {
        const p = at(site);
        for (const path of site.paths) {
          const line = path.map((q) => board.local(q));
          band(line, 2, C.ink);
          band(line, 1, (k, ux, uy, s) => ((s - t * 9) % 8 + 8) % 8 < 5 ? C.gold2 : C.gold4);
        }
        if (!site.error) {
          if (site.kind === "radio") {
            const [x1, y1, x2, y2] = plot(game.areas()[site.region]),
              r = hw.radioRange({ level: 0, ...site }) * D;
            const list = ring(r);
            for (let i = 0; i < list.length; i += 2) {
              const x = p.x + list[i], y = p.y + list[i + 1];
              if (((i >> 1) + Math.floor(t * 8)) % 6 < 4 && x > x1 && x < x2 && y > y1 && y < y2) frame.dot(x, y, C.blue2);
            }
          }
          for (const q of site.homes) circle(at(q).x, at(q).y, 9, (i) => ((i + Math.floor(t * 8)) % 6 < 4 ? C.blue2 : C.white));
          for (const q of site.shade) {
            const ridge = game.obstruction({ level: 0, ...site, kind: "radio" }, q);
            if (ridge) {
              const [from, top, to] = [site, ridge, q].map((v) => board.local(v)), c = at(ridge);
              band([from, top], 1, C.gold1);
              band([top, to], 1, (k, ux, uy, s) => (s % 6 < 3 ? C.red2 : 0));
              frame.box(c.x - 2, c.y - 2, 5, 5, C.ink);
              frame.box(c.x - 1, c.y - 1, 3, 3, C.gold2);
            }
            circle(at(q).x, at(q).y, 9, (i) => (i % 4 < 2 ? C.wood2 : 0));
          }
        }
      }
    }
  }
  function marks(t) {
    const { bulk, drag } = chart;
    if (bulk) {
      for (const site of bulk.sites) {
        const p = at(site);
        const { cel, dx, dy, r } = portrait({ kind: site.kind, job: site.job || "toy", id: 0 }, Math.max(2, tier), t, true),
          y = p.y + dy - (site.error ? 0 : Math.round(Math.abs(Math.sin(t * 4)) * 3));
        frame.shade(p.x + 2, p.y + dy + cel.h - 1, cel.w * 0.45, 2);
        frame.put(cel, p.x + dx, y);
        if (site.error) {
          for (let j = 0; j < cel.h; j++) for (let i = 0; i < cel.w; i++) if (cel.d[j * cel.w + i]) frame.tint(p.x + dx + i, y + j, C.rock1, 120);
          for (const [w, v] of [[5, C.ink], [3, C.red3]]) for (let i = -6; i <= 6; i++) for (const s of [1, -1]) frame.box(p.x + i - (w >> 1), p.y + i * s - (w >> 1), w, w, v);
        } else corners(p.x, p.y, r + 2, r + 2, site.under ? C.gold2 : C.mint2, t, 4);
      }
    }
    for (const n of game.homes()) {
      if (game.served(n) && !game.needsTLS(n)) continue;
      const p = at(n), hop = reduced.matches ? 0 : Math.round(Math.abs(Math.sin(t * 3.8 + n.id)) * 3);
      frame.put(ALERT(), p.x - 4, p.y - [16, 19, 27, 39][tier] - hop);
    }
    if (drag?.kind === "box") {
      const [x1, x2] = [drag.a.x, drag.b.x].map((v) => Math.floor((v - cam.x) / P)).sort((a, b) => a - b),
        [y1, y2] = [drag.a.y, drag.b.y].map((v) => Math.floor((v - cam.y) / P)).sort((a, b) => a - b);
      for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) if ((x + y) & 1) frame.tint(x, y, C.blue3, 70);
      outline(x1, y1, x2, y2, (i) => (((i % 10) + 10) % 10 < 6 ? C.white : C.blue1), t);
    }
  }

  // ---- when to paint
  Atlas.painter = (sight) => (chart = sight);
  const covered = () => document.hidden || (board.svg.style.visibility === "hidden" && !chart);
  let failed = 0,
    cost = 0;
  function beat() {
    requestAnimationFrame(beat);
    if (typeof board === "undefined" || !board.paths || !board.dials) return;
    aim();
    const style = chart ? { transform: "", maskImage: "", visibility: "" } : board.svg.style;
    for (const el of [sheetEl, tagsEl]) {
      if (el.style.transform !== style.transform) el.style.transform = style.transform;
      // Seen from above the country is a round picture with a hard edge.
      const mask = style.maskImage ? "radial-gradient(closest-side, #000 92%, transparent 92.2%)" : "";
      if (el.style.maskImage !== mask) el.style.maskImage = mask;
      if (el.style.visibility !== style.visibility) el.style.visibility = style.visibility;
    }
    if (covered() || !board.w) return;
    const t = now(),
      place = [cam.x.toFixed(2), cam.y.toFixed(2), cam.scale.toFixed(6), board.w, board.h, board.unit, !!chart].join(),
      moved = place !== lastCam;
    measure();
    if (D !== lastD) still = t;
    lastD = D;
    const calm = t - still > 0.25;
    // A long gap between pictures is saved up when they are expensive.
    const lively = board.movers.size || motes.length || gesture || !dialEl.hasAttribute("hidden") || $("preview").childElementCount || $("devicePreview").childElementCount || $("instructionHand"),
      wait = Math.max(moved ? 0 : lively ? 1 / 31 : 1 / 16, moved ? cost * 0.6 : cost * 2.4);
    if (t - lastDrawn < wait) return;
    lastCam = place;
    lastDrawn = t;
    try {
      render(t, calm);
      failed = 0;
    } catch (e) {
      // One picture may fail while the page changes under it. Three may not.
      if (++failed === 3) console.error(e);
    }
    cost = cost * 0.8 + (now() - t) * 0.2;
  }
  const over = (e) => {
    hover = e.target.closest?.(".station,.track,.region-label,.villageFlag") || null;
  };
  $("map").addEventListener("pointerover", over);
  $("map").addEventListener("pointerleave", () => (hover = null));
  // What map.js lets float up is also a small feast.
  const { float, floatAt } = Board.prototype;
  Board.prototype.float = function (id, text, bad) {
    const n = this.g.nodes.get(id);
    if (n && this === board) burst(n, bad ? "sad" : "joy");
    return float.call(this, id, text, bad);
  };
  Board.prototype.floatAt = function (p, text) {
    if (this === board) burst(p, "joy");
    return floatAt.call(this, p, text);
  };
  // The shapes of the country are not needed any more, only their places.
  // The hooks for the rest of the page stay where they were.
  Ground.scenery = () => '<g id="wild"></g>';
  Ground.mountain = () => '<g class="hill"></g>';
  Ground.firs = () => '<path d="M0 0"/>';
  Promise.all(["10px Pixel10", "12px Pixel12"].map((f) => document.fonts.load(f, "あ"))).then(() => {
    ready = 1;
    words.clear();
  });
  // The button to the sheet of all towns carries a small picture of it.
  {
    const button = $("areaMap"),
      svg = button.querySelector("svg"),
      mini = document.createElement("canvas"),
      W = 26,
      H = 24;
    Object.assign(mini, { width: W, height: H, ariaHidden: "true" });
    svg.after(mini);
    const draw = () => {
      const cel = Pix.make(W, H, (c) => {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) c.dot(x, y, (x * 5 + y * 11) % 17 === 0 ? "white" : (x + y * 3) % 7 === 0 ? "snow2" : "snow3");
        for (let x = 0; x < W; x++) c.box(x, Math.round(H * 0.62 + Math.sin(x / 3.4) * 1.6), 1, 2, "sea2");
        const box = svg.viewBox.baseVal,
          k = Math.min(W / (box.width || W), H / (box.height || H));
        for (const g of svg.querySelectorAll("g")) {
          const [, x, y, size] = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g.getAttribute("transform")) || [];
          if (x === undefined) continue;
          const fits = Math.max(2, Math.floor(size * 20 * k)),
            n = fits > 4 && fits % 2 === 0 ? fits - 1 : fits,
            px = Math.round((W - (box.width || W) * k) / 2 + (x - box.x) * k),
            py = Math.round((H - (box.height || H) * k) / 2 + (y - box.y) * k),
            poor = !!g.querySelector(".poor"),
            tone = poor ? "red2" : "mint1";
          if (n < 5) c.box(px, py, n - 1, n - 1, tone);
          else {
            c.box(px, py, n, n, "ink").box(px + 1, py + 1, n - 2, n - 2, poor ? "red3" : "mint2");
            const m = px + (n >> 1), f = py + (n >> 1);
            if (n < 9) c.box(m - 1, f, 3, n > 6 ? 2 : 1, "white").dot(m, f - 1, "white");
            else {
              c.box(px + 2, py + 2, n - 4, n - 4, "white");
              c.dot(m, f - 2, tone).box(m - 1, f - 1, 3, 1, tone).box(m - 2, f, 5, 1, tone).box(m - 1, f + 1, 3, 2, tone).dot(m, f + 2, "gold2");
            }
          }
        }
      });
      mini.getContext("2d").clearRect(0, 0, W, H);
      mini.getContext("2d").drawImage(cel.canvas, 0, 0);
    };
    new MutationObserver(draw).observe(svg, { childList: true, attributes: true, attributeFilter: ["viewBox"] });
    draw();
  }
  requestAnimationFrame(beat);
  return { burst, word, stationBounds, get cost() { return cost; }, get view() { return { P, D, S, tier }; }, render };
})();
