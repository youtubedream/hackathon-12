"use strict";
const $ = (id) => document.getElementById(id);
const icon = (name, cls = "") => `<svg aria-hidden="true" class="icon ${cls}"><use href="#i-${name}"/></svg>`;
const use = (name, x, y, size, color = "currentColor", sw = 2.1) =>
  `<use href="#i-${name}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" color="${color}" stroke-width="${sw}"/>`;
const INK = "#273944",
  COLORS = { toy: "#f04b41", game: "#3684de", trunk: "#e6a130" };
const PAPER = "#f6f9f8";
const svgNS = "http://www.w3.org/2000/svg";
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const tr = (p) => `translate(${p.x} ${p.y})`;
const point = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const ease = (t) => t * t * (3 - 2 * t);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
// Attached blocks keep a fixed footprint, even when the camera rotates.
function blockFrame(color, shadow, face) {
  return `<rect class="halo" x="-49" y="-49" width="98" height="98" rx="21" fill="#b6dadc"/>
    <rect x="-39" y="-34" width="78" height="78" rx="13" fill="${shadow}" stroke="${shadow}" stroke-width="2"/>
    <rect class="blockFace" x="-39" y="-39" width="78" height="78" rx="13" fill="${color}" stroke="${shadow}" stroke-width="2"/>
    <rect x="-33" y="-33" width="66" height="66" rx="9" fill="${face}" stroke="#ffffff" stroke-width="2.5"/> `;
}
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
// A temporary sender badge keeps the original house, wish and wiring intact.
const prankster = `<g class="prankster" aria-hidden="true">
  <circle r="17" fill="#fff"/>
  <path d="M-13 -14L-5 -9Q0 -11 5 -9L13 -14L12 -2Q16 12 0 14Q-16 12 -12 -2Z" fill="#713f87" stroke="#482b60" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M-9 -4L-2 -1Q-4 5 -9 -4M9 -4L2 -1Q4 5 9 -4" fill="#fff"/>
  <path d="M-5 6Q1 10 6 4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
</g>`;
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
    const top = landscape ? 54 : w < 540 ? 90 : wide ? 81 : 100;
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
    this.zoom = clamp(Math.max(fit, 0.275) / this.base, 0.48, this.maxZoom);
    this.transform();
    this.draw();
  }
  focusHome(n) {
    this.tween = null;
    this.manual = true;
    this.center = this.local(n);
    this.zoom = clamp(Math.max(this.base, 0.86) / this.base, 0.48, this.maxZoom);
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
  stationUnit(n) {
    // Docked faces are fixed in map coordinates, independent of camera
    // scale, portrait rotation and adaptive sizes of free-standing icons.
    return this.g.mountLink(n) ? 1 : this.unit;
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
    document.querySelector('[data-zoom="-"]').disabled = this.zoom <= 0.48;
    document.querySelector('[data-zoom="+"]').disabled = this.zoom >= this.maxZoom;
    $("map").classList.toggle("magnified", this.manual);
    this.svg.classList.toggle("far", this.g.s.regions > 1 && this.scale < 0.22);
    this.svg.classList.toggle("tiny", this.g.s.regions > 1 && this.scale < 0.105);
    this.svg.style.setProperty("--mark-size", clamp(0.26 / this.scale, 1, 5.5));
    this.svg.style.setProperty("--focus-border", 3.5 / this.scale);
    if (this.g.s.nodes.length === 3)
      this.svg.style.setProperty("--starter-font", clamp(11 / this.scale, 13.5, 29) + "px");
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
    for (const d of this.dials) {
      const scale = d.mounted ? 1 : unit;
      if (d.unit === scale) continue;
      d.unit = scale;
      d.el.setAttribute("transform", tr(this.local(d.n)) + " scale(" + scale + ")");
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
    const factor = clamp(z, 0.48, this.maxZoom) / this.zoom;
    this.pan.x += (p.x - this.pan.x - this.mid.x) * (1 - factor);
    this.pan.y += (p.y - this.pan.y - this.mid.y) * (1 - factor);
    this.zoom = clamp(z, 0.48, this.maxZoom);
    this.tween = null;
    this.manual = true;
    this.transform();
  }
  fit() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.manual = false;
    this.follow(true);
    this.intro();
    this.draw();
  }
  nearest(p, radius = 35) {
    let closest = null,
      best = Infinity;
    for (const n of this.g.s.nodes) {
      const pos = this.screen(n),
        size = this.stationUnit(n) * this.scale;
      let d = Network.dist(p, pos);
      const wish = this.wishes.get(n.id);
      if (wish) {
        const q = { x: pos.x + wish.x * size, y: pos.y + wish.y * size };
        d = Math.min(d, Network.dist(p, q) + 11 * size);
      }
      if (d < best && d < Math.max(19, (radius + (n.kind === "santa" ? 13 : 0)) * size)) {
        closest = n;
        best = d;
      }
    }
    return closest;
  }
  terrain() {
    // Fixed scenery in map space: the same groves and river banks are visible at
    // every scale. Construction mode alone adds alignment dots.
    const trees = [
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
    const terrain = trees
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
    const river =
      "M1000 -24000 V-156 L836 8 Q806 38 806 83 V157 Q806 185 788 203 L741 250 Q704 287 704 326 V429 Q704 464 671 497 L572 596 Q538 630 479 630 H326 Q283 630 233 680 L-23600 24513";
    const creek =
      "M-23000 -23160 L130  -30 Q165 5 165 48 V126 Q165 166 194 195 L231 232 Q254 255 254 273 V285 Q254 310 224 340 L184 380 Q163 401 163 443 V536 Q163 565 189 591 L251 653";
    const lake = "M-24000 800H-46Q-19 800 4 777L91 690Q126 655 126 598V478Q126 440 160 406L253 313";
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
          ${[
            [river, 51],
            [creek, 12],
            [lake, 34],
          ]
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
    const geometry = this.g.s.links.map((e) => this.g.path(e));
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
  appearance(e) {
    const a = this.g.nodes.get(e.a),
      b = this.g.nodes.get(e.b);
    if (e.medium === "fiber") return "#078db1";
    if (e.medium === "peer") return "#16845e";
    if (e.medium === "transit") return "#8055ad";
    return this.g.peering(e) ? "#2c8895" : COLORS[a.job || b.job || "trunk"];
  }
  intro() {
    const sub = $("guide");
    if (!this.g.s.opening) {
      this.hand = null;
      sub.replaceChildren();
      return;
    }
    const a = this.g.homes()[0],
      b = this.g.s.nodes.find((n) => n.kind === "router");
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
    const mount = this.g.mountLink(n);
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
      labelY = 66;
      rad = 40;
      html =
        blockFrame("#167e80", "#164d57", "#f6ffff") +
        `
        ${use("wifi", 0, -11, 36, "#194750", 2.6)}
        <rect x="-23" y="6" width="46" height="17" rx="5.5" fill="${INK}"/>
        <circle cx="-13" cy="14.5" r="3.1" fill="${led}"/>
        <circle cx="-3" cy="14.5" r="3.1" fill="${led}"/>
        <path d="M8 14.5h7" stroke="white" stroke-width="3" stroke-linecap="round"/>`;
      if (mount) {
        const a = this.local(n),
          b = this.local(this.g.nodes.get(Network.other(mount, n.id)));
        const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        html += `<g class="mountedPort" transform="rotate(${angle})" pointer-events="none">
          <rect x="34" y="-13" width="5" height="26" rx="2.5" fill="#63f5bd"/>
        </g>`;
      }
    } else if (Network.hw.device(n)) {
      const spec = Network.devices[n.kind];
      label = spec.label;
      labelY = 55;
      rad = 39;
      const short =
        n.id && (kind === "isp" || kind === "ix")
          ? label + " " + n.id
          : { switch: "SW", transit: "AS", border: "DC", relay: "中継" }[kind] || label;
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
      html =
        blockFrame(c, n.job === "toy" ? "#b13a35" : "#275b98", "#324d5b") +
        `
        ${use("santa", 0, -1, 58)}
        <circle cx="28" cy="28" r="14" stroke="#fff" stroke-width="3" fill="${c}"/>
        ${use(n.job, 28, 28, 20, "#fff")}`;
    }
    if (kind === "isp" && n.id) {
      html += `<g pointer-events="none" class="providerLabel" transform="translate(0 47)">
        <rect x="-48" y="-9" width="96" height="18" rx="6" fill="#e3f4ef" stroke="#fff" stroke-width="2"/>
        <text y="4" text-anchor="middle" fill="#06645e" font-size="11" font-weight="750">${Network.asName(n.asIndex)}</text></g>`;
    }
    if (!intro && n.lan !== undefined) {
      const below = mount && this.local(this.g.nodes.get(Network.other(mount, n.id))).y > this.local(n).y;
      const y = kind === "santa" ? (below ? -59 : 61) : 42;
      html += `<g class="lanMark" transform="translate(0 ${y})" pointer-events="none">
        <rect x="-23" y="-9" width="46" height="17" rx="6" fill="${n.lan % 2 ? "#e0ebfb" : "#d7f0e6"}" stroke="white"/>
        <text y="3" font-size="10.5" font-weight="800" text-anchor="middle" fill="${n.lan % 2 ? "#244c82" : "#185745"}">LAN ${n.lan + 1}</text>
      </g>`;
    }
    const sideLabel = mount
      ? this.local(this.g.nodes.get(Network.other(mount, n.id))).x === this.local(n).x
      : this.tall;
    const beside = sideLabel && kind !== "home";
    const labelX = beside ? -53 : 0;
    if (sideLabel) labelY = kind === "home" ? 47 : 5;
    if (n.level)
      html += `<g transform="translate(24 -27)"><circle r="11" fill="${INK}" stroke="white" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="12" font-weight="900">${n.level + 1}</text></g>`;
    const meter =
      kind === "santa" || kind === "router"
        ? `<rect x="-46" y="-46" width="92" height="92" rx="20"`
        : Network.hw.device(n)
          ? `<path d="M0 -35 H15Q35 -35 35 -15V16Q35 37 15 37H-15Q-35 37 -35 16V-15Q-35 -35 -15 -35Z"`
          : `<circle r="${rad}" transform="rotate(-90)"`;
    const mark = Network.hw.device(n)
      ? `<rect width="49" height="49" x="-24.5" y="-24.5" rx="7" fill="white" stroke="${Network.devices[kind].color}" stroke-width="12"/>
            ${kind === "router" ? "" : use(Network.devices[kind].icon, 0, 0, 32, Network.devices[kind].color)}`
      : kind === "home"
        ? `<circle r="20" fill="${c}" stroke="white" stroke-width="5"/>`
        : `<rect x="-34" y="-34" width="68" height="68" rx="12" stroke="${c}" fill="white" stroke-width="9"/>${use("santa", 0, 0, 50)}`;
    return `<g class="station ${kind} ${free ? "free" : ""} ${mount ? "mounted" : ""}" id="node${n.id}" data-id="${n.id}" role="button" tabindex="0" aria-label="${nodeName(n)}${kind === "home" ? "・家庭用ルーター内蔵・" + Network.name(n.job) : ""}" transform="${tr(this.local(n))} scale(${this.stationUnit(n)})">
        <g class="symbol">${mark}</g>
        <g class="body"><circle r="${rad}" fill="transparent"/>${html}
        ${meter} class="meter" pathLength="1" stroke-width="4" stroke-linecap="round" fill="none" visibility="hidden"/>
        <g class="queue"></g>
        ${intro ? `<text class="placeLabel" text-anchor="${beside ? "end" : "middle"}" x="${labelX}" y="${labelY}">${label}</text>` : ""}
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
      const mark = `<text class="region-label" text-anchor="middle" x="${x + best * w}" y="${y}" fill="#577781">第${area.index + 1}地域</text>`;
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
    const added = [];
    let tracks = "";
    for (const e of this.g.s.links) {
      const color = this.appearance(e),
        old = this.paths.get(e.id);
      if (old && old.geometry === e.path && old.color === color) continue;
      old?.el.remove();
      added.push({ e, color });
      const d = curved(this.g.path(e).map((p) => this.local(p)));
      tracks += `<g id="line${e.id}" class="track ${e.id === newId ? "new" : ""}" data-id="${e.id}" tabindex="0" role="button" aria-label="回線 ${e.a} – ${e.b}">
        <path d="${d}" stroke="transparent" stroke-width="var(--hit)"/>
        <path d="${d}" stroke="${PAPER}" stroke-width="var(--keyline)"/>
        <path d="${d}" stroke="${color}" stroke-opacity=".25" stroke-width="var(--halo)" class="halo"/>
        <path d="${d}" stroke="${color}" stroke-width="var(--line)" pathLength="1" class="rail"/>
        ${this.g.peering(e) ? `<path d="${d}" stroke="#f6f9f8" stroke-width="2.6" class="peer"/>` : ""}
        <path d="${d}" stroke="white" stroke-width="2.8" stroke-dasharray="5 19" opacity=".65" class="motion" vector-effect="non-scaling-stroke"/>
      </g>`;
    }
    if (tracks) this.trackLayer.insertAdjacentHTML("beforeend", tracks);
    this.wishes = this.planWishes();
    const changed = [];
    let stations = "";
    for (const n of this.g.s.nodes) {
      const mount = this.g.mountLink(n);
      const signature = [
        n.x,
        n.y,
        mount?.id,
        mount?.path[0].x,
        mount?.path[0].y,
        mount?.path.at(-1).x,
        mount?.path.at(-1).y,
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
        unit: this.stationUnit(n),
        mounted: !!this.g.mountLink(n),
        meter: el.querySelector(".meter"),
        queue: el.querySelector(".queue"),
      });
    }
    const newcomer = $("node" + newId);
    if (newcomer) {
      const body = newcomer.querySelector(".body");
      const node = this.g.nodes.get(newId);
      const joint = this.g.mountLink(node);
      if (joint && node.kind === "router") {
        const a = this.local(node),
          b = this.local(this.g.nodes.get(Network.other(joint, newId)));
        body.style.setProperty("--latch-x", (a.x - b.x) * 0.14 + "px");
        body.style.setProperty("--latch-y", (a.y - b.y) * 0.14 + "px");
      }
      body.classList.add("born");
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
    if (home?.kind === "home") {
      const order = this.g.pending(home);
      const route = order?.route.length ? order : this.g.route(home);
      for (const e of route?.route || []) $("line" + e)?.classList.add("selected");
      $("node" + route?.dst)?.classList.add("selected");
    }
  }
  clearPreview() {
    this.svg.classList.remove("drawing");
    if (this.replacing) {
      this.replacing.classList.remove("replacing");
      this.replacing = null;
    }
    $("preview").replaceChildren();
    $("mountGuide").replaceChildren();
    if (this.mountFace) {
      const { el, transform } = this.mountFace;
      el.setAttribute("transform", transform);
      this.mountFace = null;
    }
    for (const el of this.svg.querySelectorAll(".mounting,.movingRouter"))
      el.classList.remove("mounting", "movingRouter");
    for (const el of this.svg.querySelectorAll(".candidate,.bad")) el.classList.remove("bad", "candidate");
  }
  preview(a, p, b, path, invalid) {
    this.clearPreview();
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
    const d = curved((path || Network.bends(a, b || this.world(p), 0.5)).map((p) => this.local(p)));
    $("preview").innerHTML =
      `<path d="${d}" stroke="${color}" stroke-width="${6 * this.unit}" fill="none" stroke-dasharray="9 8" stroke-linecap="round"/>`;
  }
  mountPreview(plan) {
    this.clearPreview();
    const { santa, router, error } = plan;
    const a = this.local(santa),
      b = this.local(plan);
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const color = error ? "#da383c" : "#00b984";
    const preview = $("preview");
    const face = $("node" + santa.id);
    if (face) {
      this.mountFace = { el: face, transform: face.getAttribute("transform") };
      face.setAttribute("transform", tr(a));
      face.classList.add("mounting");
    }
    if (router) $("node" + router.id)?.classList.add("movingRouter");
    this.ghost("router", plan, !!error);
    const ghost = preview.firstElementChild;
    // Leave room for the illuminated side until the router slides into place.
    ghost.setAttribute("transform", tr(point(a, b, 1.14)));
    ghost.classList.add("mountGhost");
    // Keep the instruction at a constant screen size, including at map zoom.
    const price = plan.price && !this.g.s.sandbox ? "　" + plan.price + " pt" : "";
    const caption = error ? "取り付け不可" : "離して取り付け" + price;
    const width = error ? 112 : price ? 164 : 124;
    const screen = this.screen(santa),
      other = this.screen(plan);
    const mid = (screen.x + other.x) / 2;
    const labelX = clamp(mid, width / 2 + 5, this.w - width / 2 - 5) - screen.x;
    const above = Math.min(screen.y, other.y) - 52 * this.scale - 22;
    const below = Math.max(screen.y, other.y) + 58 * this.scale + 22;
    const labelY = clamp(above < 28 ? below : above, 16, this.h - 16) - screen.y;
    $("mountGuide").innerHTML = `<g transform="${tr(a)}">
      <g class="mountFace" data-side="${angle}" data-ready="${!error}" transform="rotate(${angle})" fill="none" stroke-linecap="round">
        <path d="M40 -23V23" stroke="${color}" stroke-width="15" opacity=".3"/>
        <path d="M40 -23V23" stroke="${color}" stroke-width="8"/>
        <path d="M40 -16V16" stroke="white" stroke-width="2.6"/>
      </g>
      <g transform="scale(${1 / this.scale}) translate(${labelX} ${labelY})">
        <rect x="${-width / 2}" y="-14" width="${width}" height="28" rx="8" fill="${error ? "#96372d" : "#006454"}" stroke="white" stroke-width="1.5"/>
        <text y="4.5" font-size="13" font-weight="750" text-anchor="middle" fill="white">${caption}</text>
      </g>
    </g>`;
  }
  ghost(kind, p, bad, job) {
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
    for (const o of this.g.s.orders) {
      orders.set(o.home, o);
      const group = o.phase === "travel" ? lanes : work;
      const key = o.phase === "travel" ? o.edge : o.at;
      if (!group.has(key)) group.set(key, []);
      group.get(key).push(o);
    }
    for (const o of this.g.s.orders) {
      if (o.phase !== "travel") continue;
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
      let el = this.movers.get(o.home);
      if (!el) {
        el = document.createElementNS(svgNS, "g");
        this.movers.set(o.home, el);
        $("traffic").append(el);
      }
      const frames = o.frameTimes?.length || 1;
      if (el.gift !== o.gift || el.frames !== frames) {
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
      live.add(o.home);
    }
    for (const [id, el] of this.movers)
      if (!live.has(id)) {
        this.movers.delete(id);
        el.remove();
      }
    for (const [id, p] of this.paths) {
      const dir = directions.get(id);
      const congested = this.g.slowdown(this.g.links.get(id)) > 1;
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
      : state.attack?.status !== "blocked" && state.attack?.until > state.time
        ? state.attack.home
        : 0;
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
      const count = list.filter((o) => o.phase !== "working").length;
      const stuck = home && o?.phase === "waiting" && o.retryAt > 0 && !!this.g.neighbors(n).length;
      const lock = home && this.g.needsTLS(n);
      const attacker = suspect === n.id;
      const key = count + ":" + stuck + ":" + !!o?.late + ":" + lock + ":" + attacker;
      if (key !== data.last) {
        data.last = key;
        data.el.classList.toggle("blocked", stuck || !!o?.late || lock || attacker);
        if (home)
          data.el.setAttribute(
            "aria-label",
            nodeName(n) +
              "・家庭用ルーター内蔵・" +
              Network.name(n.job) +
              "・家庭用ルーター内蔵" +
              (lock ? "・HTTPS が必要" : "") +
              (attacker ? "・悪い子" : ""),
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
                ? `<g transform="translate(${Network.hw.device(n) ? 0 : -8} ${Network.hw.device(n) ? 44 : 57})">${Array.from({ length: count }, (_, i) => `<circle cx="${(i - (count - 1) / 2) * 10}" r="4" fill="${count >= Network.queueLimit(n) - 1 ? COLORS.toy : INK}"/>`).join("")}</g>`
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
