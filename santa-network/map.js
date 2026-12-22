"use strict";
const $ = (id) => document.getElementById(id);
const icon = (name, cls = "") => `<svg aria-hidden="true" class="icon ${cls}"><use href="#i-${name}"/></svg>`;
const use = (name, x, y, size, color = "currentColor", sw = 2.1) =>
  `<use href="#i-${name}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" color="${color}" stroke-width="${sw}"/>`;
const INK = "#273944",
  COLORS = { toy: "#f04b41", game: "#3684de", trunk: "#e6a130" };
const PAPER = "#f6f9f8";
// Scenery in map space, shared by the map and the sheet of the whole region.
const WATER = [
  ["M1000 -24000 V-156 L836 8 Q806 38 806 83 V157 Q806 185 788 203 L741 250 Q704 287 704 326 V429 Q704 464 671 497 L572 596 Q538 630 479 630 H326 Q283 630 233 680 L-23600 24513", 51],
  ["M-23000 -23160 L130  -30 Q165 5 165 48 V126 Q165 166 194 195 L231 232 Q254 255 254 273 V285 Q254 310 224 340 L184 380 Q163 401 163 443 V536 Q163 565 189 591 L251 653", 12],
  ["M-24000 800H-46Q-19 800 4 777L91 690Q126 655 126 598V478Q126 440 160 406L253 313", 34],
];
const TREES = [
  [277, 224, 1],
  [422, 178, 0.9],
  [527, 206, 0.68],
  [887, 264, 0.94],
  [930, 430, 1.1],
  [813, 516, 0.72],
  [561, 562, 0.78],
  [380, 474, 0.92],
  [268, 379, 0.62],
  [329, 569, 1],
  [675, 251, 0.5],
  [770, 128, 0.58],
  [244, 106, 0.9],
  [88, 257, 0.95],
  [82, 367, 0.67],
  [148, 475, 0.92],
  [73, 648, 0.89],
  [218, 689, 0.87],
  [464, 684, 0.7],
  [732, 693, 0.92],
  [931, 679, 0.78],
  [1090, 550, 1],
  [1182, 397, 0.68],
  [1031, 190, 0.86],
  [1142, 74, 1.1],
  [483, 22, 0.6],
  [844, 13, 0.97],
  [357, 84, 0.72],
  [614, 85, 0.84],
  [920, 77, 0.75],
  [-36, 37, 1.2],
  [-86, 555, 1],
  [1287, 305, 0.8],
  [410, -88, 0.9],
  [1028, 920, 1],
  [566, 901, 0.85],
  [206, 898, 0.94],
  [1207, 841, 1.2],
  [293, -162, 1],
  [785, -69, 0.84],
];
const svgNS = "http://www.w3.org/2000/svg";
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const tr = (p) => `translate(${p.x} ${p.y})`;
const point = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const ease = (t) => t * t * (3 - 2 * t);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function curved(points) {
  const xy = (p) => p.x + " " + p.y;
  let path = "M" + xy(points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const d = Math.min(19, Network.dist(a, b) / 2, Network.dist(b, c) / 2);
    path +=
      " L" +
      xy(point(b, a, d / Network.dist(a, b))) +
      " Q" +
      xy(b) +
      " " +
      xy(point(b, c, d / Network.dist(b, c)));
  }
  return path + " L" + xy(points.at(-1));
}
const nodeName = (n) =>
  Network.hw.device(n)
    ? Network.devices[n.kind].label + " " + n.id
    : n.kind === "home"
      ? "子供の家 " + n.id
      : Network.name(n.job) + "サンタ";
const townName = (i) => ["もみの木町", "ゆきだるま町", "ほしぞら町"][i] ?? "第" + (i + 1) + "の町";
const stationLabel = (n) =>
  nodeName(n) + (n.kind === "home" ? "・家庭用ルーター内蔵・" + Network.name(n.job) + "がほしい" : "");
// A temporary sender badge keeps the original house, wish and wiring intact.
const prankster = `<g class="prankster" aria-hidden="true">
  <circle r="17" fill="#fff"/>
  <path d="M-13 -14L-5 -9Q0 -11 5 -9L13 -14L12 -2Q16 12 0 14Q-16 12 -12 -2Z" fill="#713f87" stroke="#482b60" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M-9 -4L-2 -1Q-4 5 -9 -4M9 -4L2 -1Q4 5 9 -4" fill="#fff"/>
  <path d="M-5 6Q1 10 6 4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
</g>`;
// Letters nobody meant to send. Their colour matches the prankster.
const junkMail = `<rect x="-11" y="-9" width="22" height="18" rx="3" fill="#f3e6fb"/>${use("mail", 0, 0, 26, "#8a3fae", 2.4)}
  <path d="M-4 1L4 7M4 1L-4 7" stroke="#8a3fae" stroke-width="2.4" stroke-linecap="round"/>`;
const packet = (gift) =>
  gift
    ? `<rect x="-10" y="-6" width="20" height="16" rx="3" fill="#fff"/>${use("giftfull", 0, 0, 26, "#f9b338")}${use("gift", 0, 0, 26, INK, 1.8)}`
    : `<rect x="-11" y="-9" width="22" height="18" rx="3" fill="white"/>${use("mail", 0, 0, 26, INK, 2.2)}`;

// Keep camera transforms outside the graph. A zoom never changes distances,
// service times, the chosen router or the path of a package in flight.
class Board {
  constructor(game) {
    this.g = game;
    this.svg = $("map");
    this.sel = 0;
    this.movers = new Map();
    this.pan = { x: 0, y: 0 };
    this.zoom = 1;
    this.manual = false;
    this.resize();
  }
  local(p) {
    return this.tall ? { x: Network.Y - p.y, y: p.x } : { x: p.x, y: p.y };
  }
  layout() {
    const pts = this.g.s.nodes.map((n) => this.local(n));
    for (const e of this.g.s.links) for (const p of this.g.path(e).slice(1, -1)) pts.push(this.local(p));
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    // Fit the active network, including enough room past the last house
    // to build its access router. A single home near a new AS border must
    // not force the whole empty district into the frame.
    if (this.g.s.regions > 1) {
      const dx = (this.tall ? Network.AREA_H : Network.AREA_W) / 2;
      const dy = (this.tall ? Network.AREA_W : Network.AREA_H) / 2;
      const centers = this.g.areas().map((a) => this.local(a));
      const ax = centers.map((p) => p.x),
        ay = centers.map((p) => p.y);
      xs.push(
        Math.max(Math.min(...ax) - dx + 30, Math.min(...xs) - 164),
        Math.min(Math.max(...ax) + dx - 30, Math.max(...xs) + 164),
      );
      ys.push(
        Math.max(Math.min(...ay) - dy + 28, Math.min(...ys) - 180),
        Math.min(Math.max(...ay) + dy - 28, Math.max(...ys) + 160),
      );
    }
    const xmin = Math.min(...xs),
      xmax = Math.max(...xs),
      ymin = Math.min(...ys),
      ymax = Math.max(...ys);
    const count = this.g.s.nodes.length;
    const { w, h } = this,
      landscape = h <= 520 && w > h;
    // Reserve the compact log's footprint even before the first letter so
    // incoming rows never move a target. Short screens fit beside the log.
    const mapWidth = landscape ? Math.max(220, w - (w <= 960 ? 310 : 365)) : w;
    const wide = w >= 930 && count >= 6;
    // While the first town is built Santa's advice sits above the map.
    // Later the names on the borders start below the clock of the night.
    const top = this.g.s.guide
      ? landscape ? 66 : w <= 650 ? 158 : 122
      : landscape
        ? 54
        : this.g.s.regions > 1 && w <= 1080
          ? w <= 650 ? 114 : 132
          : w < 540 ? 90 : wide ? 81 : 100;
    let bottom = count <= 3 ? 118 : 190;
    if (landscape) bottom = 78;
    else if (w <= 960) bottom = count <= 3 ? 210 : 242;
    else if (w <= 1200) bottom = 220;
    const padX = clamp(
      mapWidth * (count <= 3 ? 0.179 : count < 6 ? 0.125 : 0.067),
      Math.min(mapWidth * 0.143, 55),
      250,
    );
    const padY = Math.max(18, Math.min((h - top - bottom) * 0.22, landscape ? 34 : count > 6 ? 56 : 77));
    const outside = this.g.s.regions > 1;
    const availableX = mapWidth - (outside ? Math.min(62, 2 * padX) : 2 * padX),
      availableY = h - top - bottom - (outside ? Math.min(padY, 62) : padY * 2);
    const scale = Math.max(
      0.009,
      Math.min(
        availableX / Math.max(1, xmax - xmin),
        Math.max(65, availableY) / Math.max(1, ymax - ymin),
        2.18,
        h / (this.tall ? 710 : 355),
      ),
    );
    const center = { x: (xmin + xmax) / 2, y: (ymin + ymax) / 2 };
    this.mid = { x: mapWidth / 2, y: top + (h - top - bottom) / 2 + (count > 3 ? 5 : -10) };
    return { scale, center };
  }
  resize() {
    // A freshly mounted or hidden iframe may not have a layout box yet.
    // The resize observer replaces this provisional viewport once visible.
    const box = this.svg.getBoundingClientRect();
    const w = box.width || window.innerWidth || this.w || 320;
    const h = box.height || window.innerHeight || this.h || 568;
    this.w = w;
    this.h = h;
    this.tall = w < 0.71 * h;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.manual = false;
    this.tween = null;
    this.auto = this.layout();
    this.base = this.auto.scale;
    this.center = this.auto.center;
    this.queuedFit = false;
    this.terrain();
    this.redraw();
  }
  get scale() {
    return this.base * this.zoom;
  }
  // The widest view shows every town with as much country again around it.
  get minZoom() {
    const centers = this.g.areas().map((a) => this.local(a)),
      span = (k) => Math.max(...centers.map((p) => p[k])) - Math.min(...centers.map((p) => p[k]));
    const wide = span("x") + (this.tall ? Network.AREA_H : Network.AREA_W),
      high = span("y") + (this.tall ? Network.AREA_W : Network.AREA_H);
    return Math.min(0.62, (0.4 * Math.min(this.w / wide, this.h / high)) / this.base);
  }
  get lowest() {
    return this.zoom <= this.minZoom * 1.001;
  }
  get maxZoom() {
    return clamp(1.85 / this.base, 3, 220);
  }
  focusArea(index) {
    const area = this.g.areas()[index];
    if (!area) return;
    this.tween = null;
    this.manual = true;
    this.center = this.local(area);
    this.pan = { x: 0, y: 0 };
    const regionWidth = this.tall ? Network.AREA_H : Network.AREA_W;
    const regionHeight = this.tall ? Network.AREA_W : Network.AREA_H;
    const fit = Math.min((this.w - 20) / regionWidth, (this.h - (this.h < 520 ? 130 : 210)) / regionHeight);
    this.zoom = clamp(Math.max(fit, 0.275) / this.base, this.minZoom, this.maxZoom);
    // Keep the name on the upper border clear of the clock and the status.
    const half = (regionHeight * this.scale) / 2,
      top = this.h < 520 ? 0 : this.w <= 650 ? 132 : 78;
    this.pan.y = clamp(top - (this.mid.y - half), 0, Math.max(0, this.h - 118 - (this.mid.y + half)));
    this.transform();
    this.draw();
  }
  focusWiring() {
    const ends = this.g.ispWires().flat();
    if (!ends.length || this.scale >= 0.5) return;
    const points = ends.map((n) => this.local(n));
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const width = Math.max(...xs) - Math.min(...xs),
      height = Math.max(...ys) - Math.min(...ys);
    const fit = Math.min(
      0.56,
      (2 * this.mid.x - 52) / Math.max(width, 1),
      (this.h - (this.h <= 520 ? 176 : 342)) / Math.max(height, 1),
    );
    if (fit <= this.scale) return;
    this.tween = null;
    this.center = { x: Math.min(...xs) + width / 2, y: Math.min(...ys) + height / 2 };
    this.zoom = fit / this.base;
    this.transform();
    this.draw();
  }
  focusHome(n) {
    this.tween = null;
    this.manual = true;
    this.center = this.local(n);
    this.zoom = clamp(Math.max(this.base, 0.86) / this.base, this.minZoom, this.maxZoom);
    const x = this.w * 0.5,
      y = this.h * 0.46;
    this.pan = { x: x - this.mid.x, y: y - this.mid.y };
    this.transform();
    this.draw();
  }
  get unit() {
    // Nodes remain legible while the map grows. Zooming manually still enlarges them.
    const nominal = clamp(Math.pow(this.base, 0.47) * 1.085, 0.44, 1.45) / this.base;
    const spacious = this.g.s.nodes.length < 7;
    return Math.min(spacious ? 1.46 : 1.13, nominal);
  }
  get origin() {
    return {
      x: this.mid.x + this.pan.x - this.center.x * this.scale,
      y: this.mid.y + this.pan.y - this.center.y * this.scale,
    };
  }
  screen(p) {
    const q = this.local(p),
      o = this.origin;
    return { x: o.x + q.x * this.scale, y: o.y + q.y * this.scale };
  }
  world(p) {
    const o = this.origin,
      x = (p.x - o.x) / this.scale,
      y = (p.y - o.y) / this.scale;
    return this.tall ? { x: y, y: Network.Y - x } : { x, y };
  }
  transform() {
    const sw = this.tall ? Network.Y : Network.X,
      sh = this.tall ? Network.X : Network.Y;
    const pad = this.g.s.rings * 144;
    this.pan.x = clamp(
      this.pan.x,
      (this.center.x - sw - pad) * this.scale,
      (this.center.x + pad) * this.scale,
    );
    this.pan.y = clamp(
      this.pan.y,
      (this.center.y - sh - pad) * this.scale,
      (this.center.y + pad) * this.scale,
    );
    for (const layer of this.svg.children)
      layer.setAttribute("transform", tr(this.origin) + " scale(" + this.scale + ")");
    const out = document.querySelector('[data-zoom="-"]'),
      lowest = this.lowest;
    out.disabled = false;
    if (out.dataset.low !== String(lowest)) {
      out.dataset.low = String(lowest);
      out.innerHTML = icon(lowest ? "earth" : "minus");
      out.title = lowest ? "地球を見る（−）" : "縮小（−）";
      out.setAttribute("aria-label", lowest ? "地球を見る" : "縮小");
    }
    document.querySelector('[data-zoom="+"]').disabled = this.zoom >= this.maxZoom;
    $("map").classList.toggle("magnified", this.manual);
    this.svg.classList.toggle("far", this.g.s.regions > 1 && this.scale < 0.22);
    this.svg.classList.toggle("tiny", this.g.s.regions > 1 && this.scale < 0.105);
    this.svg.style.setProperty("--mark-size", clamp(0.26 / this.scale, 1, 5.5));
    this.svg.style.setProperty("--focus-border", 3.5 / this.scale);
    if (this.g.s.opening)
      this.svg.style.setProperty("--opening-font", clamp(11 / (this.scale * this.unit), 13.5, 23) + "px");
    const fontSize = clamp(10.5 / this.scale, 17, 79);
    this.svg.style.setProperty("--label-size", fontSize + "px");
    this.placeDistrictNames(fontSize * this.scale);
    this.checkOutside();
    this.onTransform?.();
  }
  checkOutside() {
    let count = 0;
    if (this.manual) {
      for (const h of this.g.homes()) {
        if (this.g.parent(h)) continue;
        const p = this.screen(h);
        if (p.x < 20 || p.x > this.w - 20 || p.y < 62 || p.y > this.h - 105) count++;
      }
    }
    const button = document.querySelector('[data-zoom="reset"]');
    button.classList.toggle("outside", count > 0);
    button.dataset.missing = count;
    button.title = count ? "画面外に未接続の家が " + count + " 軒あります（0）" : "全体表示（0）";
  }
  updateSizes() {
    const unit = this.unit;
    // A part keeps its drawing when it is moved, so its place counts too.
    for (const d of this.dials) {
      const place = tr(this.local(d.n)) + " scale(" + unit + ")";
      if (d.place === place) continue;
      d.place = place;
      d.el.setAttribute("transform", place);
    }
    for (const [id, path] of this.paths) {
      const e = this.g.links.get(id);
      const width = (8 + e.level * 1.8) * unit;
      if (path.width === width) continue;
      path.width = width;
      path.el.style.setProperty("--line", width);
      path.el.style.setProperty("--halo", width + 12 * this.unit);
      path.el.style.setProperty("--hit", width + 19 * this.unit);
      path.el.style.setProperty("--keyline", width + 5 * this.unit);
    }
  }
  follow(immediate = false) {
    const oldMid = { ...this.mid };
    const dest = this.layout();
    if (this.manual && !immediate) {
      this.mid = oldMid;
      return;
    }
    if (immediate || reduced.matches) {
      this.tween = null;
      this.center = dest.center;
      this.pan = { x: 0, y: 0 };
      this.base = dest.scale;
      this.updateSizes();
      this.transform();
      return;
    }
    if (
      Math.abs(this.base - dest.scale) < 0.0001 &&
      Network.dist(this.center, dest.center) < 0.001 &&
      Math.hypot(this.pan.x, this.pan.y) < 0.01 &&
      Network.dist(oldMid, this.mid) < 1
    )
      return;
    this.tween = {
      start: performance.now(),
      from: this.center,
      fromPan: this.pan,
      fromScale: this.base,
      oldMid,
      toMid: this.mid,
      to: dest.center,
      toScale: dest.scale,
    };
    this.mid = oldMid;
  }
  animate(now) {
    if (this.hand && !reduced.matches) {
      const k = ((now - this.hand.start) % 2900) / 2900;
      const progress = ease(clamp((k - 0.08) / 0.69, 0, 1));
      this.hand.el.setAttribute(
        "transform",
        tr(this.hand.line.getPointAtLength(this.hand.length * (0.19 + 0.62 * progress))),
      );
      this.hand.el.style.opacity = clamp(Math.min(k / 0.07, (0.92 - k) / 0.1), 0, 1);
    }
    const t = this.tween;
    if (!t) return false;
    const k = ease(clamp((now - t.start) / 810, 0, 1));
    this.center = point(t.from, t.to, k);
    this.pan = { x: t.fromPan.x * (1 - k), y: t.fromPan.y * (1 - k) };
    this.mid = point(t.oldMid, t.toMid, k);
    this.base = t.fromScale + (t.toScale - t.fromScale) * k;
    this.updateSizes();
    this.transform();
    if (k >= 1) this.tween = null;
    return true;
  }
  magnify(z, p = this.mid) {
    const next = clamp(z, this.minZoom, this.maxZoom),
      factor = next / this.zoom;
    this.pan.x += (p.x - this.pan.x - this.mid.x) * (1 - factor);
    this.pan.y += (p.y - this.pan.y - this.mid.y) * (1 - factor);
    this.zoom = next;
    this.tween = null;
    this.manual = true;
    this.transform();
  }
  // Scrolling out stops at the widest view, however hard the wheel was spun.
  // Only a new turn of the wheel from there climbs on to the globe.
  scroll(step, p) {
    if (Globe.open) return Globe.pull(Math.exp(step));
    const now = performance.now(),
      fresh = now - (this.scrolled || 0) > 280;
    this.scrolled = now;
    if (step < 0 && this.lowest) {
      if (fresh) this.climbing = true;
      if (this.climbing) Globe.pull(Math.exp(step));
      return;
    }
    this.climbing = false;
    this.magnify(this.zoom * Math.exp(step), p);
  }
  // The buttons and keys: the same way out, one step at a time.
  step(factor) {
    if (Globe.open) return factor > 1 ? Globe.land() : undefined;
    if (factor < 1 && this.lowest) return Globe.launch();
    this.magnify(this.zoom * factor);
  }
  fit() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.manual = false;
    this.follow(true);
    this.intro();
    this.draw();
  }
  // Distance in pixels from the pointer to the drawn outline of a station,
  // zero when it is on top. Selecting, starting a cable and dropping one all
  // use this, so a corner that can be clicked can also be connected.
  outline(n, p) {
    const at = this.screen(n),
      far = this.svg.classList.contains("far"),
      size = this.unit * this.scale * (far ? clamp(0.26 / this.scale, 1, 5.5) : 1);
    const dx = Math.abs(p.x - at.x),
      dy = Math.abs(p.y - at.y);
    if (Network.hw.device(n)) {
      const half = (far ? 31 : 40) * size,
        corner = (far ? 7 : 24) * size;
      const x = dx - half + corner,
        y = dy - half + corner;
      return Math.max(0, Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - corner);
    }
    const radius = n.kind === "santa" ? (far ? 38 : 50) : far ? 22 : 35;
    const body = Math.max(0, Math.hypot(dx, dy) - radius * size);
    const wish = !far && this.wishes.get(n.id);
    if (!wish) return body;
    const balloon = Network.dist(p, { x: at.x + wish.x * size, y: at.y + wish.y * size });
    return Math.min(body, Math.max(0, balloon - 23 * size));
  }
  // Overlapping reach belongs to the station whose centre is closer.
  nearest(p, slack = 8) {
    let closest = null,
      best = Infinity;
    for (const n of this.g.s.nodes) {
      const centre = Network.dist(p, this.screen(n));
      const gap = this.outline(n, p);
      if (gap > slack && centre > 19) continue;
      const score = gap * 100 + centre;
      if (score < best) {
        closest = n;
        best = score;
      }
    }
    return closest;
  }
  terrain() {
    // Fixed scenery in map space: the same groves and river banks are visible at
    // every scale. Construction mode alone adds alignment dots.
    const terrain = TREES
      .map(([x, y, s], i) => {
        const items = [
          [
            [-25, 12, 33],
            [0, -6, 46],
            [26, 7, 31],
            [5, 20, 24],
          ],
          [
            [-13, 1, 33],
            [8, 7, 28],
            [22, -14, 20],
          ],
          [
            [0, 0, 38],
            [22, 9, 22],
          ],
          [
            [0, 0, 36],
            [-24, -6, 24],
            [-15, 11, 20],
            [12, 14, 22],
          ],
        ][i % 4];
        return `<g transform="${tr(this.local({ x, y }))} scale(${s})">${items
          .map(
            ([x, y, r], j) =>
              `<g transform="translate(${x} ${y}) scale(${r / 36})">
          <ellipse cx="5" cy="13" rx="15" ry="4" fill="#dce9e9" transform="rotate(18 5 13)"/>
          ${use("pine2", 0, 0, 36, j % 2 ? "#b2d2ca" : "#a7cac3")}
          ${use("pine2", 0, -4, 28, "#d2e6df")}
          <path d="M-6 -10L0 -17L6 -10Z" fill="#fff"/>
        </g>`,
          )
          .join("")}</g>`;
      })
      .join("");
    const orient = this.tall ? "translate(" + Network.Y + " 0) rotate(90)" : "";
    const flecks = [
      [397, 227],
      [496, 457],
      [594, 302],
      [773, 435],
      [628, 591],
      [335, 366],
      [880, 384],
      [345, 182],
      [544, 505],
      [802, 207],
      [620, 133],
      [944, 482],
      [541, 360],
      [235, 471],
      [678, 180],
      [328, 531],
    ];
    const spark = flecks
      .map(
        ([x, y], i) =>
          `<g class="glint" style="animation-delay:-${(i * 0.43).toFixed(2)}s">${use("star", x, y, 6 + (i % 3) * 3, "#c5d9dc")}</g>`,
      )
      .join("");
    const ripples = [
      [749, 237],
      [699, 331],
      [715, 424],
      [662, 495],
      [588, 577],
      [467, 634],
      [322, 628],
      [243, 681],
      [795, 125],
      [956, -112],
    ];
    $("terrain").innerHTML = `
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="0" cy="0" r="1.1" fill="#9eb6bf"/>
        </pattern>
        <pattern id="drift" x="0" y="0" width="254" height="230" patternUnits="userSpaceOnUse">
          <path d="M35 62h6 M39 58v8 M175 143h4 M177 141v4" stroke="#e2ecef" stroke-width="1.3" stroke-linecap="round"/>
          <circle cx="67" cy="156" r="2" fill="#e0ecee"/><circle cx="149" cy="11" r="1.4" fill="#dfebed"/>
          <circle cx="201" cy="82" r="1.7" fill="#e0ebed"/><circle cx="17" cy="14" r="1.8" fill="#e0ebed"/>
        </pattern>
      </defs>
      <rect x="-24000" y="-24000" width="48000" height="48000" fill="${PAPER}"/>
      <g transform="${orient}">
        <g fill="#eaf2f2">
          <path d="M-24000 190H65Q121 190 154 157L221 90Q243 68 303 68H445Q515 68 565 18L722 -139V-24000H-24000Z"/>
          <path d="M-24000 706H241Q286 706 339 759L501 921Q555 966 665 966H942Q994 966 1070 890L24000 -22040V24000H-24000Z"/>
          <path d="M1053 -24000V112Q1053 139 1018 174L943 249Q910 282 910 331V418Q910 455 960 505L1205 750H24000V-24000Z"/>
          <path d="M-24000 600H275Q302 600 320 582L368 534Q385 517 363 495L223 355H-24000Z"/>
        </g>
        <rect x="-24000" y="-24000" width="48000" height="48000" fill="url(#drift)"/>
        <g fill="none" stroke-linejoin="round">
          ${WATER
            .map(
              ([d, w]) => `
          <path d="${d}" stroke="white" stroke-width="${w + 9}"/>
          <path d="${d}" stroke="#b4dce9" stroke-width="${w + 2}"/>
          <path d="${d}" stroke="#c6e5ef" stroke-width="${w - 3}"/>`,
            )
            .join("")}
        </g>
        <path d="M703 453l-7 18-15 12 7-16zm-13-133 4-25 6 6-4 24zM778 194l15-18-4 14-13 11zM598 543l15-7 4 4-20 13z" fill="#f3fbfc"/>
        ${ripples.map(([x, y], i) => `<g transform="translate(${x} ${y})" fill="none" stroke="#f6fcff" opacity=".84" stroke-width="2" stroke-linecap="round"><path d="M-8 0h13m-7 5h12"/><path d="M12 -8h${i % 2 ? 5 : 2}"/></g>`).join("")}
        ${spark}
      </g>
      ${terrain}
      <rect id="dotgrid" x="-24000" y="-24000" width="48000" height="48000" fill="url(#grid)"/>
    `;
  }
  // Score the four sides of each house against the actual line segments,
  // station silhouettes and already occupied wish balloons. Keep the icon
  // upright even when its tail must point sideways on narrow maps.
  planWishes() {
    const marks = new Map(),
      placed = [];
    const u = this.unit;
    const geometry = this.g.s.links.filter((e) => e.medium !== "radio").map((e) => this.g.path(e));
    if (this.g.s.opening)
      geometry.push(
        this.g.plan(
          this.g.homes()[0],
          this.g.s.nodes.find((n) => n.kind === "router"),
        ),
      );
    const routes = geometry.map((points) => {
      const path = points.map((p) => this.local(p));
      const xs = path.map((p) => p.x),
        ys = path.map((p) => p.y);
      return { path, x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
    });
    const sites = this.g.s.nodes.map((n) => ({
      ...this.local(n),
      n,
      r: n.kind === "home" ? 28 : n.kind === "santa" ? 50 : 40,
    }));
    const candidates = [
      [0, -54, 0, 0],
      [53, 0, 90, 12],
      [-53, 0, -90, 12],
      [0, 54, 180, 18],
    ];
    for (const a of sites) {
      if (a.n.kind !== "home") continue;
      // A balloon can move by at most 54 units. Only nearby objects can
      // change the score. Keep the exact distance calculation for those.
      const near = (p, r) => Math.abs(p.x - a.x) <= r * u && Math.abs(p.y - a.y) <= r * u;
      const neighbours = sites.filter((b) => b !== a && near(b, 134));
      const balloons = placed.filter((p) => near(p, 111));
      const wires = routes.filter(
        (e) => a.x >= e.x1 - 79 * u && a.x <= e.x2 + 79 * u && a.y >= e.y1 - 79 * u && a.y <= e.y2 + 79 * u,
      );
      let best = null;
      for (const [x, y, angle, base] of candidates) {
        const p = { x: a.x + x * u, y: a.y + y * u };
        let score = base;
        for (const other of neighbours) {
          score += Math.max(0, other.r + 30 - Network.dist(p, other) / u) * 9;
        }
        for (const other of balloons) score += Math.max(0, 57 - Network.dist(p, other) / u) * 10;
        for (const route of wires) score += Math.max(0, 25 - Network.pathDistance(p, route.path) / u) * 1.6;
        if (!best || score < best.score) best = { x, y, angle, score, p };
      }
      marks.set(a.n.id, best);
      placed.push(best.p);
    }
    return marks;
  }
  // How far a base station reaches, cut off at the edge of its town. The
  // inner circle is where the air runs at full speed.
  cell(site, preview = false) {
    const center = this.local(Network.region(site.region)),
      p = this.local(site);
    const w = this.tall ? Network.AREA_H : Network.AREA_W,
      h = this.tall ? Network.AREA_W : Network.AREA_H;
    const r = Network.hw.radioRange(site),
      tint = Network.devices.radio.color,
      id = "cellClip" + (preview ? "New" : site.id);
    return `<g class="cell ${preview ? "placing" : this.g.uplink(site) ? "online" : ""}" ${preview ? "" : `id="cell${site.id}"`} pointer-events="none">
      <clipPath id="${id}"><rect x="${center.x - w / 2}" y="${center.y - h / 2}" width="${w}" height="${h}"/></clipPath>
      <g clip-path="url(#${id})" fill="${tint}" stroke="${tint}">
        <circle cx="${p.x}" cy="${p.y}" r="${r}" fill-opacity=".08" stroke-width="2" stroke-dasharray="7 6" vector-effect="non-scaling-stroke"/>
        <circle cx="${p.x}" cy="${p.y}" r="${r * 0.7}" fill-opacity=".07" stroke="none"/>
      </g></g>`;
  }
  appearance(e) {
    const a = this.g.nodes.get(e.a),
      b = this.g.nodes.get(e.b);
    if (e.medium === "radio") return Network.devices.radio.color;
    if (e.medium === "fiber") return "#078db1";
    if (e.medium === "peer") return "#16845e";
    if (e.medium === "transit") return "#8055ad";
    return this.g.peering(e) ? "#2c8895" : COLORS[a.job || b.job || "trunk"];
  }
  townGuide() {
    const t = this.g.s.outside;
    const layer = $("townGuide");
    layer.replaceChildren();
    if (!this.g.teachingISP()) return;
    const x = Network.region(0).x + Network.AREA_W / 2;
    const line = curved([this.local({ x, y: 35 }), this.local({ x, y: Network.AREA_H - 35 })]);
    const routes = this.g.ispWires().map(([a, b]) => {
      const d = curved(this.g.plan(a, b).map((p) => this.local(p)));
      return `<g class="ispHint"><path d="${d}" stroke="white" stroke-width="7"/>
        <path d="${d}" stroke="#00796d" stroke-width="3.5" stroke-dasharray="5 8"/></g>`;
    });
    layer.innerHTML = `<g class="townBorder"><path d="${line}" stroke-width="14" opacity=".22"/>
      <path d="${line}" stroke-width="3" stroke-dasharray="8 9"/></g>${routes.join("")}`;
    layer.classList.toggle("lit", t.phase === "offer" && !!t.seen);
  }
  // The advisor points at one thing: a cable to draw, a place to build on,
  // or a station or cable to look at.
  advise(guide) {
    const key = guide
      ? [guide.wire?.map((n) => n.id), guide.look?.id, guide.spot?.x, guide.spot?.y].join("/")
      : "";
    if (this.pointed === key) return;
    this.pointed = key;
    this.hint = guide;
    this.intro();
  }
  mark() {
    const { spot, look } = this.hint || {};
    if (this.hint?.wire || (!spot && !look)) return "";
    const u = this.unit;
    if (look?.kind === "link") {
      const path = this.paths?.get(look.id);
      return path
        ? `<path class="lookHere" d="${path.rail.getAttribute("d")}" fill="none" stroke="#f0a92d" stroke-width="${26 * u}" stroke-linecap="round" opacity=".45"/>`
        : "";
    }
    const p = this.local(spot || look),
      r = spot ? 34 : look.kind === "santa" ? 61 : 50;
    return `<g transform="${tr(p)} scale(${u})"><circle class="lookHere" r="${r}" fill="${spot ? "#fff" : "none"}" fill-opacity=".55" stroke="#f0a92d" stroke-width="5" ${spot ? 'stroke-dasharray="7 8"' : ""}/>
      ${spot ? use("plus", 0, 0, 30, "#c07c08", 3) : ""}</g>`;
  }
  intro() {
    this.townGuide();
    const sub = $("guide");
    const wire = this.hint?.wire;
    if (!this.g.s.opening && !wire?.every((n) => this.g.nodes.get(n.id) === n)) {
      this.hand = null;
      sub.innerHTML = this.mark();
      return;
    }
    const [a, b] = wire || [this.g.homes()[0], this.g.s.nodes.find((n) => n.kind === "router")];
    const pts = this.g.plan(a, b).map((p) => this.local(p));
    const d = curved(pts),
      u = this.unit;
    // A hand traces the actual connector; it can also be clicked through.
    sub.innerHTML = `<g stroke-linecap="round" fill="none">
        <path d="${d}" stroke="white" stroke-width="${8 * u}" opacity=".9"/>
        <path id="exampleWire" d="${d}" stroke="#79919e" stroke-width="${4 * u}" stroke-dasharray="${5 * u} ${10 * u}"/>
      </g>
      <g id="instructionHand" opacity="0">
        <g transform="scale(${u}) rotate(-21)">
          <circle r="9" fill="#fff" stroke="${INK}" stroke-width="1.8"/>
          <circle r="5.5" fill="#dbe8ee"/>
          ${use("handpt", 2, 16, 43, INK)}
          ${use("handpt", 2, 16, 36, "#fff")}
        </g>
      </g>`;
    const line = $("exampleWire");
    const len = line.getTotalLength();
    for (const f of [0.35, 0.45]) {
      const pos = line.getPointAtLength(len * f);
      const dir = line.getPointAtLength(len * f + 1);
      const angle = (Math.atan2(dir.y - pos.y, dir.x - pos.x) * 180) / Math.PI;
      line.insertAdjacentHTML(
        "afterend",
        `<g transform="${tr(pos)} rotate(${angle}) scale(${u})"><path d="M-4 -6L2 0 -4 6" stroke="#fff" stroke-width="7" stroke-linejoin="round"/><path d="M-4 -6L2 0 -4 6" stroke="#506979" stroke-width="3.5" stroke-linejoin="round"/></g>`,
      );
    }
    this.hand = { line, el: $("instructionHand"), length: len, start: performance.now() - 370 };
  }
  station(n) {
    const c = COLORS[n.job],
      free = !this.g.neighbors(n)?.length;
    const intro = this.g.s.nodes.length === 3 && n.id !== 0;
    let html = "",
      rad = 35,
      label,
      labelY,
      kind = n.kind;
    const led = free ? "#f4b940" : "#31b888";
    if (kind === "home") {
      label = "子供の家";
      labelY = 49;
      rad = 32;
      const id = "roof" + n.id;
      const wish = this.wishes.get(n.id);
      html = `<circle class="halo" r="35" fill="#d5e5e9"/>
        ${
          free
            ? `<circle r="35" stroke="${c}" fill="none" stroke-width="2.2" class="pulse"/>
          <circle r="32" stroke="${c}" fill="#fff" fill-opacity=".78" stroke-width="2.5" stroke-dasharray="4 7" stroke-linecap="round"/>`
            : ""
        }
        <ellipse rx="25" ry="5" cy="22" cx="2" fill="#253a45" opacity=".13"/>
        <g id="${id}">${use("cabin", 0, -1, 53, c)}</g>
        <g class="homeRouter" transform="translate(14 17)">
          <title>家庭用ルーター内蔵</title>
          <rect x="-11" y="-10" width="22" height="19" rx="6" fill="#176b66" stroke="white" stroke-width="2"/>
          ${use("wifi", 0, -0.5, 14, "white", 2.6)}
        </g>
        <g class="wish" transform="translate(${wish.x} ${wish.y})">
          <g transform="rotate(${wish.angle})">
          <path d="M-10 -17H10Q22 -17 22 -6V5Q22 15 11 15H5L0 21L-5 15H-11Q-22 15 -22 5V-6Q-22 -17 -10 -17Z" fill="#fff" stroke="${c}" stroke-width="2.7" stroke-linejoin="round"/></g>
          ${use(n.job, 0, -1, 29, c)}
        </g>`;
    } else if (kind === "router") {
      label = "ルーター";
      labelY = 54;
      rad = 39;
      html = `<rect class="halo" x="-40" y="-40" width="80" height="80" rx="24" fill="#c9dce1"/>
        <rect x="-29" y="-25" width="58" height="58" rx="15" fill="#a3b6be" stroke="${INK}" stroke-width="4"/>
        <rect x="-29" y="-29" width="58" height="57" rx="15" fill="#fff" stroke="${INK}" stroke-width="4"/>
        ${use("crossroads", 0, -8, 33, INK, 2.5)}
        <rect x="-19" y="12" width="38" height="11" rx="5" fill="${INK}"/>
        <circle cx="-10" cy="17.5" r="2.3" fill="${led}"/><circle cx="-2" cy="17.5" r="2.3" fill="${led}"/>
        <rect x="7" y="16" width="7" height="3" rx="1.5" fill="white"/>`;
    } else if (Network.hw.device(n)) {
      const spec = Network.devices[n.kind];
      label = spec.label;
      labelY = 55;
      rad = 39;
      const short =
        n.id && (kind === "isp" || kind === "ix")
          ? label + " " + n.id
          : { switch: "スイッチ", border: "境界R", relay: "中継" }[kind] || label;
      html = `<rect class="halo" x="-40" y="-40" width="80" height="80" rx="24" fill="#c9dce1"/>
        <rect x="-29" y="-25" width="58" height="58" rx="15" fill="${spec.color}" stroke="${INK}" stroke-width="3.5"/>
        <rect x="-29" y="-29" width="58" height="57" rx="15" fill="white" stroke="${INK}" stroke-width="3.5"/>
        ${use(spec.icon, 0, -9, 27, spec.color, 2.5)}
        <rect x="-22" y="6" width="44" height="17" rx="5" fill="${spec.color}"/>
        <text y="19" font-weight="820" font-size="${Math.min(13, 68 / short.length)}" fill="#fff" text-anchor="middle">${short}</text>
        <circle cx="-22" cy="-21" r="4" fill="${led}" stroke="white" stroke-width="1.75"/>`;
    } else {
      label = "サンタ";
      labelY = 66;
      rad = 50;
      html = `<circle class="halo" r="55" fill="#ccdde1"/>
        <circle r="42" cy="4" fill="${INK}" opacity=".18"/>
        <circle r="42" fill="white" stroke="${c}" stroke-width="4.5"/>
        <circle r="36" fill="#324d5b"/>
        ${use("santa", 1, 0, 60)}
        <circle cx="30" cy="29" r="16" stroke="#fff" stroke-width="3" fill="${c}"/>
        ${use(n.job, 30, 29, 22, "#fff")}`;
    }
    if (kind === "isp" && n.id) {
      html += `<g pointer-events="none" class="providerLabel" transform="translate(0 47)">
        <rect x="-48" y="-9" width="96" height="18" rx="6" fill="#e3f4ef" stroke="#fff" stroke-width="2"/>
        <text y="4" text-anchor="middle" fill="#06645e" font-size="11" font-weight="750">${Network.asName(n.asIndex)}</text></g>`;
    }
    const labelX = this.tall ? (kind === "santa" ? -79 : kind === "router" ? -75 : 0) : 0;
    if (this.tall) labelY = kind === "home" ? 47 : 5;
    if (n.lan !== undefined && intro) {
      // The first map shows that the two ends are separate networks. Later
      // the addresses are in the inspector and the map stays quiet.
      const size = clamp(1 / (this.base * this.unit), 1.14, 2);
      const home = n.lan % 2;
      html += `<g class="openingLan" transform="translate(${labelX} ${labelY + 16 * size}) scale(${size})" pointer-events="none">
        <rect x="${home ? -44 : -53.5}" y="-9.5" width="${home ? 88 : 107}" height="18" rx="7" fill="${home ? "#e0ebfb" : "#d7f0e6"}" stroke="white"/>
        <text y="3" font-size="9.5" font-weight="800" text-anchor="middle" fill="${home ? "#244c82" : "#185745"}">${home ? "家の" : "サンタの"}ネットワーク</text>
      </g>`;
    }
    if (n.level)
      html += `<g transform="translate(24 -27)"><circle r="11" fill="${INK}" stroke="white" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="12" font-weight="900">${n.level + 1}</text></g>`;
    const meter = Network.hw.device(n)
      ? `<path d="M0 -35 H15Q35 -35 35 -15V16Q35 37 15 37H-15Q-35 37 -35 16V-15Q-35 -35 -15 -35Z"`
      : `<circle r="${rad}" transform="rotate(-90)"`;
    const mark = Network.hw.device(n)
      ? `<rect width="49" height="49" x="-24.5" y="-24.5" rx="7" fill="white" stroke="${Network.devices[kind].color}" stroke-width="12"/>
            ${kind === "router" ? "" : use(Network.devices[kind].icon, 0, 0, 32, Network.devices[kind].color)}`
      : kind === "home"
        ? `<circle r="20" fill="${c}" stroke="white" stroke-width="5"/>`
        : `<circle r="34" stroke="${c}" fill="white" stroke-width="9"/>${use("santa", 0, 0, 50)}`;
    return `<g class="station ${kind} ${free ? "free" : ""}" id="node${n.id}" data-id="${n.id}" role="button" tabindex="0" aria-label="${stationLabel(n)}" transform="${tr(this.local(n))} scale(${this.unit})">
        <g class="symbol">${mark}</g>
        <g class="body"><circle r="${rad}" fill="transparent"/>${html}
        ${meter} class="meter" pathLength="1" stroke-width="4" stroke-linecap="round" fill="none" visibility="hidden"/>
        <g class="queue"></g>
        ${intro ? `<text class="placeLabel" text-anchor="middle" x="${labelX}" y="${labelY}">${label}</text>` : ""}
      </g></g>`;
  }
  // The map can slide under the controls. Pick an unoccupied part of the
  // same boundary and omit the name if there is no room to read it.
  placeDistrictNames(fontSize) {
    if (!this.districtNames?.length) return;
    const origin = this.origin,
      pad = fontSize * 2.8;
    const short = this.h < 520;
    const hudHeight = short ? 60 : this.w < 540 ? 92 : 125;
    const areaWidth = (this.tall ? Network.AREA_H : Network.AREA_W) * this.scale;
    for (const label of this.districtNames) {
      const y = origin.y + label.y * this.scale;
      const visible = y > fontSize && y < this.h - (short ? 66 : 114) && areaWidth > pad * 3.7;
      const pos =
        visible &&
        label.choices.find((q) => {
          const x = origin.x + q * this.scale;
          if (x < pad || x > this.w - pad) return false;
          if (y < hudHeight && (x < 295 + pad || x > this.w - 194 - pad)) return false;
          return true;
        });
      if (pos === label.last) continue;
      label.last = pos;
      label.el.style.visibility = Number.isFinite(pos) ? "" : "hidden";
      if (Number.isFinite(pos)) label.el.setAttribute("x", pos);
    }
  }
  districts() {
    const layer = $("regions"),
      areas = this.g.areas();
    if (areas.length < 2) {
      layer.replaceChildren();
      this.regionDrawing = null;
      this.districtNames = [];
      return;
    }
    const crossings = [];
    for (const e of this.g.s.links) {
      if (!this.g.peering(e)) continue;
      const path = this.g.path(e).map((p) => this.local(p));
      for (let i = 1; i < path.length; i++) crossings.push([path[i - 1], path[i]]);
    }
    const w = this.tall ? Network.AREA_H : Network.AREA_W,
      h = this.tall ? Network.AREA_W : Network.AREA_H;
    // A district is fixed in world space. Draw shared borders only once.
    const edges = new Map(),
      names = [];
    let out = "";
    for (const area of areas) {
      const p = this.local(area);
      const x = p.x - w / 2,
        y = p.y - h / 2;
      for (const [x1, y1, x2, y2] of [
        [x, y, x + w, y],
        [x, y, x, y + h],
        [x + w, y, x + w, y + h],
        [x, y + h, x + w, y + h],
      ]) {
        const key = [x1, y1, x2, y2].join("/");
        if (edges.has(key)) edges.get(key).inner = true;
        else edges.set(key, { x1, y1, x2, y2, inner: false });
      }
      // Print district names on the boundary, away from the balloons of
      // the highest houses. Prefer the left margin unless a line crosses it.
      const residents = this.g.s.nodes.filter((n) => n.region === area.index).map((n) => this.local(n));
      const anchors = [0.28, 0.5, 0.72];
      const rank = (t) => {
        let score = t;
        for (const q of residents) {
          const gap = Math.hypot(Math.max(0, Math.abs(q.x - (x + w * t)) - 145), q.y - y);
          score += Math.max(0, 112 - gap);
        }
        for (const [a, b] of crossings) {
          if (y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y) || a.y === b.y) continue;
          const cross = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
          score += Math.max(0, 180 - Math.abs(cross - x - w * t));
        }
        return score;
      };
      const best = anchors.sort((a, b) => rank(a) - rank(b))[0];
      names.push({ y, choices: anchors.map((v) => x + v * w), last: null });
      const mark = `<text class="region-label" text-anchor="middle" x="${x + best * w}" y="${y}" fill="#577781">${townName(area.index)}</text>`;
      if (area.index) {
        const grove = [
          [0.1, 0.69],
          [0.28, 0.17],
          [0.78, 0.27],
          [0.85, 0.8],
          [0.51, 0.55],
          [0.17, 0.37],
          [0.46, 0.89],
        ];
        out += `<g opacity=".9">${grove
          .map(([a, b], i) => {
            const dx = (((a + area.index * 0.19) % 0.82) + 0.09) * w,
              dy = (((b + area.index * 0.11) % 0.82) + 0.09) * h;
            return `<g transform="translate(${x + dx} ${y + dy})">${use("pine2", 0, 0, i % 2 ? 40 : 30, "#b0d2ca")}${use("pine2", 22, 9, 22, "#c8ded9")}</g>`;
          })
          .join("")}</g>`;
      }
      out += mark;
    }
    const drawing =
      Array.from(
        edges.values(),
        ({ x1, y1, x2, y2, inner }) =>
          `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${inner ? "#86a2aa" : "#c7d8db"}" stroke-width="${inner ? 1.8 : 1}" stroke-dasharray="5 7" vector-effect="non-scaling-stroke"/>`,
      ).join("") + out;
    if (this.regionDrawing !== drawing) {
      layer.innerHTML = drawing;
      this.regionDrawing = drawing;
    }
    const labels = layer.querySelectorAll(".region-label");
    this.districtNames = names.map((entry, i) => ({ ...entry, el: labels[i] }));
  }
  redraw(newId = 0) {
    this.districts();
    // Keep existing SVG nodes and animation clocks. Building one house in
    // a distant AS should never recreate every route on the network.
    if (!this.trackLayer || this.lastTall !== this.tall || this.source !== this.g) {
      this.source = this.g;
      this.lastTall = this.tall;
      $("tracks").innerHTML = '<g fill="none" stroke-linecap="round" stroke-linejoin="round"></g>';
      this.trackLayer = $("tracks").firstElementChild;
      $("stations").replaceChildren();
      this.paths = new Map();
      this.dialMap = new Map();
    }
    for (const [id, p] of this.paths) {
      if (!this.g.links.has(id)) {
        p.el.remove();
        this.paths.delete(id);
      }
    }
    for (const [id, d] of this.dialMap) {
      if (!this.g.nodes.has(id)) {
        d.el.remove();
        this.dialMap.delete(id);
      }
    }
    $("cells").innerHTML = this.g.radios.map((n) => this.cell(n)).join("");
    const added = [];
    let tracks = "";
    for (const e of this.g.s.links) {
      const color = this.appearance(e),
        old = this.paths.get(e.id);
      if (old && old.geometry === e.path && old.color === color) continue;
      old?.el.remove();
      added.push({ e, color });
      const d = curved(this.g.path(e).map((p) => this.local(p)));
      const air = e.medium === "radio";
      tracks += `<g id="line${e.id}" class="track ${air ? "air" : e.id === newId ? "new" : ""}" data-id="${e.id}" tabindex="0" role="button" aria-label="${air ? "無線" : "回線"} ${e.a} – ${e.b}">
        <path d="${d}" stroke="transparent" stroke-width="var(--hit)"/>
        <path d="${d}" stroke="${PAPER}" stroke-width="var(--keyline)"/>
        <path d="${d}" stroke="${color}" stroke-opacity=".25" stroke-width="var(--halo)" class="halo"/>
        <path d="${d}" stroke="${color}" stroke-width="var(--line)" ${air ? 'stroke-dasharray="1 13"' : 'pathLength="1"'} class="rail"/>
        ${this.g.peering(e) ? `<path d="${d}" stroke="#f6f9f8" stroke-width="2.6" class="peer"/>` : ""}
        <path d="${d}" stroke="white" stroke-width="2.8" stroke-dasharray="5 19" opacity=".65" class="motion" vector-effect="non-scaling-stroke"/>
      </g>`;
    }
    if (tracks) this.trackLayer.insertAdjacentHTML("beforeend", tracks);
    this.wishes = this.planWishes();
    const changed = [];
    let stations = "";
    for (const n of this.g.s.nodes) {
      const signature = [
        n.job,
        n.level,
        !this.g.neighbors(n).length,
        this.g.s.nodes.length === 3,
        this.wishes.get(n.id)?.angle,
      ].join("|");
      const old = this.dialMap.get(n.id);
      if (old?.signature === signature) continue;
      old?.el.remove();
      changed.push({ n, signature });
      stations += this.station(n);
    }
    if (stations) $("stations").insertAdjacentHTML("beforeend", stations);
    for (const { n, signature } of changed) {
      const el = $("node" + n.id);
      this.dialMap.set(n.id, {
        n,
        el,
        signature,
        meter: el.querySelector(".meter"),
        queue: el.querySelector(".queue"),
      });
    }
    const newcomer = $("node" + newId);
    if (newcomer) {
      newcomer.querySelector(".body").classList.add("born");
      if (newcomer.classList.contains("home") && !reduced.matches) {
        const color = COLORS[this.g.nodes.get(newId).job];
        newcomer.insertAdjacentHTML(
          "afterbegin",
          `<circle class="arrival" stroke="${color}" stroke-width="3" fill="none" r="35"/>`,
        );
      }
    }
    for (const { e, color } of added) {
      const el = $("line" + e.id),
        rail = el.querySelector(".rail");
      this.paths.set(e.id, {
        el,
        rail,
        color,
        geometry: e.path,
        len: rail.getTotalLength(),
        motion: el.querySelector(".motion"),
      });
    }
    this.dials = Array.from(this.dialMap.values());
    this.select(this.sel);
    this.updateSizes();
    this.intro();
    this.transform();
    this.draw();
  }
  select(id) {
    this.sel = id;
    for (const el of this.svg.querySelectorAll(".selected")) el.classList.remove("selected");
    ($("node" + id) || $("line" + id))?.classList.add("selected");
    const cable = this.g.links.get(id);
    this.svg.classList.toggle("selectedCable", !!cable);
    if (cable) {
      $("node" + cable.a)?.classList.add("selected");
      $("node" + cable.b)?.classList.add("selected");
    }
    const home = this.g.nodes.get(id);
    const site = home?.kind === "radio" ? home : home?.kind === "home" ? this.g.parent(home) : cable?.medium === "radio" ? this.g.radioSite(cable) : null;
    if (site?.kind === "radio") {
      $("cell" + site.id)?.classList.add("selected");
      if (home === site) for (const e of this.g.neighbors(site)) $("line" + e.id)?.classList.add("selected");
    }
    if (home?.kind === "home") {
      const order = this.g.pending(home);
      const route = order?.route.length ? order : this.g.route(home);
      for (const e of route?.route || []) $("line" + e)?.classList.add("selected");
      $("node" + route?.dst)?.classList.add("selected");
    }
  }
  clearPreview() {
    this.svg.classList.remove("drawing");
    $("wireTip").hidden = true;
    this.replacingPart(null);
    for (const el of this.svg.querySelectorAll(".splicing")) el.classList.remove("splicing");
    $("townGuide").classList.remove("crossing");
    for (const el of this.svg.querySelectorAll(".lifted")) el.classList.remove("lifted");
    if (this.replacing) {
      this.replacing.classList.remove("replacing");
      this.replacing = null;
    }
    $("preview").replaceChildren();
    for (const el of this.svg.querySelectorAll(".candidate,.bad")) el.classList.remove("bad", "candidate");
  }
  // A line that will connect is solid and ends on the station. Anything else
  // is a loose dashed end, with the reason next to the pointer.
  preview(a, p, b, path, error = "") {
    this.clearPreview();
    const invalid = !!b && !!error;
    this.svg.classList.add("drawing");
    if (b) $("node" + b.id).classList.add(invalid ? "bad" : "candidate");
    if (a.kind === "home" && this.g.parent(a)) {
      this.replacing = $("line" + this.g.neighbors(a)[0].id);
      this.replacing?.classList.add("replacing");
    }
    const color = invalid
      ? "#cf3933"
      : b && a.region !== b.region
        ? "#2c8895"
        : COLORS[a.job || b?.job || "trunk"];
    const u = this.unit;
    const d = curved((path || Network.bends(a, b || this.world(p), 0.5)).map((p) => this.local(p)));
    const loose = !b || invalid;
    const end = this.local(b || this.world(p));
    $("preview").innerHTML =
      `<path d="${d}" stroke="${loose && !invalid ? "#7d929c" : color}" stroke-width="${(loose ? 4.5 : 8) * u}" fill="none" ${loose ? `stroke-dasharray="${9 * u} ${9 * u}"` : ""} stroke-linecap="round"/>` +
      (b
        ? `<circle cx="${end.x}" cy="${end.y}" r="${(b.kind === "santa" ? 62 : 52) * u}" fill="none" stroke="${color}" stroke-width="${5 * u}"/>`
        : `<circle cx="${end.x}" cy="${end.y}" r="${7 * u}" fill="white" stroke="#7d929c" stroke-width="${3 * u}"/>`);
    this.svg.dataset.snapped = b ? (invalid ? "bad" : "yes") : "no";
    this.tip(p, b ? error || "離すとつながります" : "", invalid);
  }
  tip(p, text, bad = false) {
    const tip = $("wireTip");
    tip.hidden = !text;
    if (!text) return;
    tip.textContent = text;
    tip.className = bad ? "bad" : "";
    const half = tip.offsetWidth / 2 + 8;
    tip.style.left = clamp(p.x, half, Math.max(half, this.w - half)) + "px";
    tip.style.top = (p.y > 110 ? p.y - 62 : p.y + 34) + "px";
  }
  // The part underneath fades, and so do the cables the new one cannot take.
  replacingPart(n, plan) {
    for (const el of this.svg.querySelectorAll(".covered,.severed")) el.classList.remove("covered", "severed", "evicted");
    if (!n || plan.error) return;
    $("node" + n.id)?.classList.add("covered");
    if (plan.evict) $("node" + n.id)?.classList.add("evicted");
    for (const e of plan.cut) $("line" + e.id)?.classList.add("severed");
  }
  // Show a station being carried with its cables still attached.
  carry(n, p, error) {
    this.ghost(n.kind, p, !!error, n.job, null, [], { id: n.id, level: n.level });
    for (const id of ["node" + n.id, ...this.g.neighbors(n).map((e) => "line" + e.id)]) $(id)?.classList.add("lifted");
    const u = this.unit;
    const cables = this.g
      .neighbors(n)
      .filter((e) => e.medium !== "radio")
      .map((e) => {
        const peer = this.g.nodes.get(Network.other(e, n.id));
        const d = curved(Network.bends(p, peer, 0.5).map((q) => this.local(q)));
        return `<path d="${d}" stroke="${error ? "#cf3933" : this.appearance(e)}" stroke-width="${5 * u}" fill="none" stroke-dasharray="${9 * u} ${8 * u}" stroke-linecap="round"/>`;
      })
      .join("");
    $("preview").insertAdjacentHTML("afterbegin", cables);
    this.tip(this.screen(p), error, true);
  }
  // The cables a new part will plug in by itself, and whom the air reaches.
  brings(shape, peers = []) {
    const u = this.unit;
    let html = shape.kind === "radio" ? this.cell(shape, true) : "";
    for (const v of peers) {
      const d = curved(Network.bends(shape, v, 0.5).map((q) => this.local(q)));
      html += `<path class="autoLine" d="${d}" stroke="${COLORS.trunk}" stroke-width="${6 * u}" fill="none" stroke-dasharray="${10 * u} ${8 * u}" stroke-linecap="round"/>`;
    }
    if (shape.kind === "radio")
      for (const h of this.g.radioCandidates(shape).filter((v) => v.x !== shape.x || v.y !== shape.y).slice(0, Network.hw.radioSlots(shape)))
        html += `<circle class="joins" transform="${tr(this.local(h))}" r="${42 * u}" fill="none" stroke="${Network.devices.radio.color}" stroke-width="${4 * u}"/>`;
    return html;
  }
  ghost(kind, p, bad, job, edge = null, peers = [], shape = {}) {
    for (const el of this.svg.querySelectorAll(".splicing")) el.classList.remove("splicing");
    if (edge && !bad) $("line" + edge.id)?.classList.add("splicing");
    const sample = { ...p, id: 0, kind, job: kind === "santa" ? job : null, level: 0 };
    const html = this.station(sample);
    const preview = $("preview");
    preview.innerHTML = html;
    const body = preview.firstElementChild;
    body.removeAttribute("id");
    body.removeAttribute("data-id");
    body.removeAttribute("role");
    body.removeAttribute("tabindex");
    body.removeAttribute("aria-label");
    body.classList.add("ghost");
    body.classList.toggle("invalid", bad);
    if (!bad) preview.insertAdjacentHTML("afterbegin", this.brings({ ...sample, region: this.g.regionAt(p)?.index ?? 0, ...shape }, peers));
    if (bad)
      body.insertAdjacentHTML(
        "beforeend",
        `<path d="M-24 -24L24 24M-24 24L24 -24" stroke="#c33228" stroke-width="5.5" stroke-linecap="round" />`,
      );
  }
  draw(fraction = 0) {
    const live = new Set(),
      directions = new Map(),
      work = new Map(),
      orders = new Map(),
      lanes = new Map();
    const everything = this.g.everything();
    for (const o of everything) {
      if (!o.junk) orders.set(o.home, o);
      const group = o.phase === "travel" ? lanes : work;
      const key = o.phase === "travel" ? o.edge : o.at;
      if (!group.has(key)) group.set(key, []);
      group.get(key).push(o);
    }
    for (const o of everything) {
      if (o.phase !== "travel") continue;
      const id = o.junk ? "junk" + o.id : o.home;
      const e = this.g.links.get(o.edge),
        path = this.paths.get(o.edge);
      if (!e || !path) continue;
      const reverse = e.a !== o.at;
      directions.set(e.id, reverse);
      const t = Math.min(1, o.progress + fraction / o.duration);
      const offset = path.len * (reverse ? 1 - t : t);
      const pos = path.rail.getPointAtLength(offset);
      const riders = lanes.get(e.id);
      if (riders.length > 1) {
        const rank = riders.indexOf(o) - (riders.length - 1) / 2;
        const a = path.rail.getPointAtLength(Math.max(0, offset - 1));
        const b = path.rail.getPointAtLength(Math.min(path.len, offset + 1));
        const band = Math.min(20, 40 / (riders.length - 1)) * this.unit * rank;
        const scale = (band * Math.min(t * 6, (1 - t) * 6, 1)) / Math.max(0.01, Network.dist(a, b));
        pos.x -= (b.y - a.y) * scale;
        pos.y += (b.x - a.x) * scale;
      }
      let el = this.movers.get(id);
      if (!el) {
        el = document.createElementNS(svgNS, "g");
        this.movers.set(id, el);
        $("traffic").append(el);
        if (o.junk) el.innerHTML = junkMail;
      }
      const frames = o.frameTimes?.length || 1;
      if (!o.junk && (el.gift !== o.gift || el.frames !== frames)) {
        el.gift = o.gift;
        el.frames = frames;
        el.innerHTML =
          packet(o.gift) +
          (frames > 1
            ? `<g transform="translate(11 -11)"><circle r="8" fill="#213944" stroke="white" stroke-width="1.5"/>
             <text y="3.5" fill="white" text-anchor="middle" font-size="10" font-weight="800">${frames}</text></g>`
            : "");
      }
      el.setAttribute("transform", tr(pos) + " scale(" + this.unit + ")");
      live.add(id);
    }
    for (const [id, el] of this.movers)
      if (!live.has(id)) {
        this.movers.delete(id);
        el.remove();
      }
    for (const [id, p] of this.paths) {
      const dir = directions.get(id);
      const congested = this.g.flooded(this.g.links.get(id));
      if (congested !== p.congested) {
        p.el.classList.toggle("attacked", congested);
        p.congested = congested;
      }
      if (dir !== p.dir || !p.init) {
        p.init = true;
        p.dir = dir;
        p.motion.style.visibility = dir === undefined ? "hidden" : "visible";
        p.motion.style.animationDirection = dir ? "reverse" : "normal";
      }
    }
    const state = this.g.s;
    const suspect = state.announced
      ? state.warningHome
      : state.attack?.until > state.time && (state.attack.sources || state.attack.status !== "blocked")
        ? state.attack.home
        : 0;
    const flooders = (!state.announced && state.attack?.until > state.time && state.attack.sources) || [];
    for (const data of this.dials) {
      const { n, meter, queue } = data,
        home = n.kind === "home";
      const list = home ? [] : work.get(n.id) || [],
        o = home ? orders.get(n.id) : list.find((o) => o.phase === "working");
      let progress = home ? (o?.age || 0) / Network.LATE : o?.progress || 0;
      const show = home ? this.g.s.started && progress > 0.58 : progress > 0;
      if (show) {
        meter.setAttribute(
          "stroke",
          home ? (progress >= 1 ? "#d8382c" : "#e9a326") : COLORS[n.job] || "#27aa83",
        );
        meter.setAttribute("stroke-dasharray", Math.min(1, progress) + " 1");
      }
      if (data.visible !== show) {
        meter.setAttribute("visibility", show ? "visible" : "hidden");
        data.visible = show;
      }
      const waiting = list.filter((o) => o.phase !== "working");
      const count = waiting.length,
        fake = waiting.filter((o) => o.junk).length;
      const stuck = home && o?.phase === "waiting" && o.retryAt > 0 && !!this.g.neighbors(n).length;
      const lock = home && this.g.needsTLS(n);
      const attacker = suspect === n.id || flooders.includes(n.id);
      const key = [count, fake, stuck, !!o?.late, lock, attacker].join(":");
      if (key !== data.last) {
        data.last = key;
        data.el.classList.toggle("blocked", stuck || !!o?.late || lock || attacker);
        if (home)
          data.el.setAttribute(
            "aria-label",
            stationLabel(n) + (lock ? "・HTTPS が必要" : "") + (attacker ? "・悪い子" : ""),
          );
        const badge = attacker
          ? `<g transform="translate(${this.wishes.get(n.id).x < 0 ? 28 : -28} 17)">${prankster}</g>`
          : "";
        queue.innerHTML =
          badge +
          (lock
            ? `<g transform="translate(20 -14)"><circle r="12" fill="#bd551d" stroke="white" stroke-width="2"/>${use("lock", 0, 0, 15, "#fff", 2.8)}</g>`
            : stuck
              ? `<circle cx="21" cy="-14" r="10" fill="#da473a"/><text x="21" y="-10" text-anchor="middle" fill="white">!</text>`
              : count
                ? `<g transform="translate(${Network.hw.device(n) ? 0 : -8} ${Network.hw.device(n) ? 44 : 57})">${Array.from({ length: count }, (_, i) => `<circle cx="${(i - (count - 1) / 2) * 10}" r="4.4" stroke="white" stroke-width="1" fill="${i >= count - fake ? "#8a3fae" : count >= Network.queueLimit(n) - 1 ? COLORS.toy : INK}"/>`).join("")}</g>`
                : "");
      }
    }
  }
  floatAt(p, text) {
    const g = document.createElementNS(svgNS, "g");
    g.setAttribute("transform", tr(this.local(p)) + " scale(" + 1 / this.scale + ")");
    g.innerHTML = `<text class="reward" text-anchor="middle" y="-18" fill="#087458">${text}</text>`;
    $("fx").append(g);
    setTimeout(() => g.remove(), 1450);
  }
  float(id, text, bad = false) {
    const n = this.g.nodes.get(id);
    if (!n || (!bad && this.scale < 0.24)) return;
    const g = document.createElementNS(svgNS, "g");
    const { x, y } = this.screen(n);
    const size = clamp(this.unit * this.scale, 0.8, 1.2);
    const wish = this.wishes.get(id);
    const toLeft = x > this.w - 120 * size || (wish?.x > 0 && x > 110 * size);
    const offset = (30 * this.unit * this.scale) / size + 7;
    g.setAttribute("transform", tr(this.local(n)) + " scale(" + size / this.scale + ")");
    g.innerHTML = `<text class="reward" x="${toLeft ? -offset : offset}" y="${y < 135 ? 26 : -9}" text-anchor="${toLeft ? "end" : "start"}" fill="${bad ? "#cc392e" : "#0c8562"}">${text}</text>`;
    $("fx").append(g);
    setTimeout(() => g.remove(), 1500);
  }
}
