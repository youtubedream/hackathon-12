"use strict";
const $ = (id) => document.getElementById(id);
const icon = (name, cls = "") =>
  `<svg aria-hidden="true" class="icon ${cls}"><use href="#i-${name}"/></svg>`;
const use = (name, x, y, size, color = "currentColor", sw = 2.1) =>
  `<use href="#i-${name}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" color="${color}" stroke-width="${sw}"/>`;
const INK = "#222933",
  COLORS = { toy: "#ef554c", game: "#3881df", trunk: "#ebb232" };
const svgNS = "http://www.w3.org/2000/svg";
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const tr = (p) => `translate(${p.x} ${p.y})`;
const point = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
function curved(points) {
  const xy = (p) => p.x + " " + p.y;
  let path = "M" + xy(points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1];
    const d = Math.min(20, Network.dist(a, b) / 2, Network.dist(b, c) / 2);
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
  n.kind === "router"
    ? "ルーター " + n.id
    : n.kind === "home"
      ? "子供の家 " + n.id
      : Network.name(n.job) + "サンタ";
const packet = (gift) =>
  gift
    ? `<rect x="-8.8" y="-5.3" width="17.6" height="15" fill="#fff" rx="2"/>${use("gift", 0, 0, 25, INK, 2.2)}`
    : `<rect x="-9.7" y="-7.7" width="19.4" height="15.4" fill="white" rx="2"/>${use("mail", 0, 0, 23, INK, 2.15)}`;
class Board {
  constructor(game) {
    this.g = game;
    this.svg = $("map");
    this.pan = { x: 0, y: 0 };
    this.zoom = 1;
    this.sel = 0;
    this.movers = new Map();
    this.resize();
  }
  resize() {
    const { width: w, height: h } = this.svg.getBoundingClientRect();
    this.w = w;
    this.h = h;
    this.tall = w < 0.98 * h;
    const top = w <= 820 && h > 500 ? 48 : 5;
    const bottom =
      parseInt(getComputedStyle(document.documentElement).getPropertyValue("--toolHeight")) +
      (h < 500 ? 24 : 53);
    this.available = Math.max(160, h - top - bottom);
    this.mid = { x: w / 2, y: top + this.available / 2 };
    this.rings = this.g.s.rings;
    const xSize = (this.tall ? 580 : 1200) + this.rings * 288;
    const ySize = (this.tall ? 1200 : 580) + this.rings * 288;
    this.base = Math.min(w / (xSize + 10), this.available / ySize);
    // On near-square windows, spread stations through the available space.
    this.widen = clamp(w / xSize / this.base, 1, 1.36);
    this.stretch = clamp(this.available / ySize / this.base, 1, 1.32);
    this.unit = clamp(1 / this.base, 0.87, 1.46);
    this.pan = { x: 0, y: 0 };
    this.zoom = 1;
    this.redraw();
  }
  get scale() {
    return this.base * this.zoom;
  }
  local(p) {
    return this.tall
      ? { x: (580 - p.y) * this.widen, y: p.x * this.stretch }
      : { x: p.x * this.widen, y: p.y * this.stretch };
  }
  get origin() {
    return {
      x: this.mid.x + this.pan.x - (this.tall ? 290 : 600) * this.widen * this.scale,
      y: this.mid.y + this.pan.y - (this.tall ? 600 : 290) * this.stretch * this.scale,
    };
  }
  screen(p) {
    const q = this.local(p),
      o = this.origin;
    return { x: o.x + q.x * this.scale, y: o.y + q.y * this.scale };
  }
  world(p) {
    const o = this.origin;
    const x = (p.x - o.x) / this.scale / this.widen,
      y = (p.y - o.y) / this.scale / this.stretch;
    return this.tall ? { x: y, y: 580 - x } : { x, y };
  }
  transform() {
    const x = Math.max(0, ((this.zoom - 0.8) * this.w) / 2),
      y = Math.max(0, ((this.zoom - 0.8) * this.h) / 2);
    this.pan = { x: clamp(this.pan.x, -x, x), y: clamp(this.pan.y, -y, y) };
    for (const layer of this.svg.children)
      layer.setAttribute("transform", tr(this.origin) + " scale(" + this.scale + ")");
    document.querySelector('[data-zoom="-"]').disabled = this.zoom <= 0.75;
    document.querySelector('[data-zoom="+"]').disabled = this.zoom >= 2.75;
  }
  magnify(z, p = this.mid) {
    const factor = clamp(z, 0.75, 2.75) / this.zoom;
    this.pan.x += (p.x - this.pan.x - this.mid.x) * (1 - factor);
    this.pan.y += (p.y - this.pan.y - this.mid.y) * (1 - factor);
    this.zoom = clamp(z, 0.75, 2.75);
    this.transform();
  }
  fit() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.transform();
  }
  nearest(p, radius = 35) {
    let closest = null,
      best = Infinity;
    for (const n of this.g.s.nodes) {
      const d = Network.dist(p, this.screen(n));
      if (d < best && d < Math.max(22, (radius + (n.kind === "santa" ? 12 : 0)) * this.unit * this.scale)) {
        closest = n;
        best = d;
      }
    }
    return closest;
  }
  terrain() {
    const woods = [
      [40, 38, 1],
      [207, 70, 0.72],
      [349, 388, 0.8],
      [211, 511, 1],
      [27, 370, 0.63],
      [501, 230, 0.72],
      [822, 320, 0.66],
      [979, 61, 0.98],
      [1150, 326, 0.77],
      [975, 487, 0.94],
      [660, 487, 0.7],
      [1183, 539, 0.8],
      [-95, 225, 0.96],
      [1328, 208, 1],
      [1260, 23, 0.8],
      [58, 567, 0.8],
      [353, -76, 1],
      [926, 637, 1],
    ];
    const firs = woods
      .map(([x, y, s], i) => {
        const items =
          i % 3 === 0
            ? [
                [-19, 6, 24],
                [0, -5, 34],
                [20, 10, 20],
              ]
            : [
                [0, 0, 30],
                [17, 8, 21],
              ];
        return `<g transform="${tr(this.local({ x, y }))} scale(${s})">${items.map(([x, y, r]) => use("pine", x, y, r, "#cfdfd8")).join("")}</g>`;
      })
      .join("");
    // A continuous pale river runs under the interactive network.
    const orient = this.tall ? "translate(580 0) rotate(90)" : "";
    $("terrain").innerHTML = `
      <defs><pattern id="grid" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.05" fill="#dfe4e2"/></pattern></defs>
      <rect x="-2400" y="-2400" width="6200" height="6200" fill="url(#grid)"/>
      <g transform="scale(${this.widen} ${this.stretch}) ${orient}" fill="#d7ebf4">
        <path d="M871 -1700 L871 -148 L790 -57 L714 21 L693 68 L681 130 L643 182 L568 219 L518 232 L486 269 L476 318 L505 378 L493 428 L460 492 L453 537 L404 600 L318 638 L183 676 L-1400 1920 L-1300 2040 L211 711 L357 671 L451 623 L498 561 L510 503 L539 440 L548 387 L517 314 L525 279 L561 259 L597 246 L681 205 L723 145 L735 81 L758 43 L831 -34 L925 -129 L925 -1700Z"/>
        <path d="M482 340 L435 356 L358 344 L315 359 L274 389 L249 440 L204 481 L129 490 L-112 460 L-1260 265 L-1260 296 L-116 481 L128 511 L214 502 L266 451 L290 399 L325 374 L360 363 L441 371 L493 360Z"/>
        <path fill="#fafbf8" d="M709 94l-4 25-17 33 9-32zM511 402l8 4-12 37-5 2zM481 533l-1 13-11 16z"/>
      </g>${firs}`;
  }
  appearance(e) {
    const a = this.g.nodes.get(e.a),
      b = this.g.nodes.get(e.b);
    return COLORS[a.job || b.job || "trunk"];
  }
  station(n) {
    const c = COLORS[n.job],
      free = !this.g.neighbors(n).length;
    let html = "",
      rad = 30;
    if (n.kind === "home") {
      rad = 26;
      const pos = this.tall ? -47 : -49;
      html = `<circle class="halo" r="31" fill="#dce5ec"/>
        ${free ? `<circle r="30" stroke="${c}" fill="none" stroke-width="2.2" class="pulse"/><circle r="28" stroke="${c}" stroke-width="2" stroke-dasharray="5 5" fill="white"/>` : ""}
        <path d="M-16 -3 L0 -17 16 -3 V16 H-16 Z" fill="white"/>
        <rect x="-5" y="4" width="10" height="14" fill="${INK}"/>${use("house", 0, 0, 44, INK, 2.25)}
        <g transform="translate(0 ${pos})">
          <path d="M-11 -16H11Q20 -16 20 -7V5Q20 14 11 14H5L0 20L-5 14H-11Q-20 14 -20 5V-7Q-20 -16 -11 -16Z" fill="#fff" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>
          ${use(n.job, 0, -1, n.job === "toy" ? 27 : 26, c)}
        </g>`;
    } else if (n.kind === "router") {
      html = `<rect class="halo" x="-34" y="-34" width="68" height="68" rx="18" fill="#dce5ec"/>
        <rect x="-24.5" y="-24.5" width="49" height="49" rx="11.5" fill="#fff" stroke="${INK}" stroke-width="3.6"/>
        ${use("router", 0, -1, 33, INK, 2.2)}`;
    } else {
      rad = 43;
      html = `<circle class="halo" r="49" fill="#dce5ec"/><circle r="37" fill="white" stroke="${c}" stroke-width="4.5"/>
        ${use("santa", 0, 0, 62)}
        <circle cx="28" cy="25" r="16" stroke="white" stroke-width="3" fill="${c}"/>
        ${use(n.job, 28, 25, 21, "#fff")}`;
    }
    if (n.level)
      html += `<g transform="translate(21 -24)"><circle r="10" fill="${INK}" stroke="white" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="11" font-weight="800">${n.level + 1}</text></g>`;
    return `<g class="station" id="node${n.id}" data-id="${n.id}" role="button" tabindex="0" aria-label="${nodeName(n)}${n.kind === "home" ? "・" + Network.name(n.job) : ""}" transform="${tr(this.local(n))} scale(${this.unit})">
      <g class="body"><circle r="${rad}" fill="transparent"/>${html}
      <circle class="meter" r="${rad}" pathLength="1" stroke-width="3.5" stroke-linecap="round" transform="rotate(-90)" fill="none" visibility="hidden"/>
      <g class="queue"></g></g></g>`;
  }
  redraw(newId = 0) {
    if (this.g.s.rings !== this.rings) {
      this.resize();
      return;
    }
    this.terrain();
    const pathMap = new Map();
    let tracks = "",
      under = "";
    for (const e of this.g.s.links) {
      const d = curved(this.g.path(e).map((p) => this.local(p))),
        color = this.appearance(e),
        width = (7 + e.level * 1.7) * this.unit;
      under += `<path d="${d}" stroke="#fafbf8" stroke-width="${width + 4}"/>`;
      tracks += `<g id="line${e.id}" class="track ${e.id === newId ? "new" : ""}" data-id="${e.id}" tabindex="0" role="button" aria-label="回線 ${e.a} – ${e.b}">
        <path d="${d}" stroke="transparent" stroke-width="${width + 17}"/>
        <path d="${d}" stroke="${color}" stroke-opacity=".21" stroke-width="${width + 11}" class="halo"/>
        <path d="${d}" stroke="${color}" stroke-width="${width}" pathLength="1" class="rail"/>
        <path d="${d}" stroke="white" stroke-width="${1.8 * this.unit}" stroke-dasharray="4 20" opacity=".42" class="motion"/>
      </g>`;
    }
    $("tracks").innerHTML =
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${under}${tracks}</g>`;
    $("stations").innerHTML = this.g.s.nodes.map((n) => this.station(n)).join("");
    if ($("node" + newId))
      $("node" + newId)
        .querySelector(".body")
        .classList.add("born");
    for (const e of this.g.s.links) {
      const el = $("line" + e.id),
        rail = el.querySelector(".rail");
      pathMap.set(e.id, { rail, len: rail.getTotalLength(), motion: el.querySelector(".motion") });
    }
    this.paths = pathMap;
    this.dials = this.g.s.nodes.map((n) => ({
      n,
      meter: $("node" + n.id).querySelector(".meter"),
      queue: $("node" + n.id).querySelector(".queue"),
    }));
    this.select(this.sel);
    this.transform();
    this.draw();
  }
  select(id) {
    this.sel = id;
    for (const el of this.svg.querySelectorAll(".selected")) el.classList.remove("selected");
    ($("node" + id) || $("line" + id))?.classList.add("selected");
    const home = this.g.nodes.get(id);
    if (home?.kind === "home") {
      const order = this.g.pending(home);
      const route = order?.route.length ? order : this.g.route(home);
      for (const e of route?.route || []) $("line" + e)?.classList.add("selected");
      $("node" + route?.dst)?.classList.add("selected");
    }
  }
  clearPreview() {
    $("preview").replaceChildren();
    for (const el of this.svg.querySelectorAll(".candidate,.bad")) el.classList.remove("bad", "candidate");
  }
  preview(a, p, b, bend, invalid) {
    this.clearPreview();
    if (b) $("node" + b.id).classList.add(invalid ? "bad" : "candidate");
    const color = invalid ? "#cf3933" : COLORS[a.job || b?.job || "trunk"];
    const d = curved(Network.bends(a, b || this.world(p), bend).map((p) => this.local(p)));
    $("preview").innerHTML =
      `<path d="${d}" stroke="${color}" stroke-width="${6 * this.unit}" fill="none" stroke-dasharray="9 8" stroke-linecap="round"/>`;
  }
  ghost(kind, p, bad) {
    $("preview").innerHTML = `<g transform="${tr(this.local(p))} scale(${this.unit})" opacity=".8">
      <circle r="30" fill="#fff" stroke="${bad ? "#e54434" : "#209874"}" stroke-width="3" stroke-dasharray="5 5"/>${use(kind, 0, 0, 37)}</g>`;
  }
  draw(fraction = 0) {
    const live = new Set(),
      directions = new Map();
    for (const o of this.g.s.orders) {
      if (o.phase !== "travel") continue;
      const e = this.g.links.get(o.edge),
        path = this.paths.get(o.edge);
      if (!e || !path) continue;
      const reverse = e.a !== o.at;
      directions.set(e.id, reverse);
      const t = Math.min(1, o.progress + fraction / o.duration);
      const pos = path.rail.getPointAtLength(path.len * (reverse ? 1 - t : t));
      let el = this.movers.get(o.home);
      if (!el) {
        el = document.createElementNS(svgNS, "g");
        this.movers.set(o.home, el);
        $("traffic").append(el);
      }
      if (el.gift !== o.gift) {
        el.gift = o.gift;
        el.innerHTML = packet(o.gift);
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
      if (dir !== p.dir || !p.init) {
        p.init = true;
        p.dir = dir;
        p.motion.style.visibility = dir === undefined ? "hidden" : "visible";
        p.motion.style.animationDirection = dir ? "reverse" : "normal";
      }
    }
    for (const data of this.dials) {
      const { n, meter, queue } = data,
        home = n.kind === "home";
      const list = home ? [] : this.g.queue(n),
        o = home ? this.g.pending(n) : list.find((o) => o.phase === "working");
      let progress = home ? (o?.age || 0) / 35 : o?.progress || 0;
      const show = home ? this.g.s.started && progress > 0.58 : progress > 0;
      if (show) {
        meter.setAttribute(
          "stroke",
          home ? (progress >= 1 ? "#d8382c" : "#e9a326") : COLORS[n.job] || "#27aa83",
        );
        meter.setAttribute("stroke-dasharray", Math.min(1, progress) + " 1");
      }
      meter.setAttribute("visibility", show ? "visible" : "hidden");
      const count = list.filter((o) => o.phase !== "working").length;
      const stuck =
        home && o?.phase === "waiting" && o.retryAt > this.g.s.time && !!this.g.neighbors(n).length;
      const key = count + ":" + stuck;
      if (key !== data.last) {
        data.last = key;
        queue.innerHTML = stuck
          ? `<circle cx="21" cy="-14" r="10" fill="#da473a"/><text x="21" y="-10" text-anchor="middle" fill="white">!</text>`
          : count
            ? `<g transform="translate(${n.kind === "router" ? 0 : -8} ${n.kind === "router" ? 35 : 51})">${Array.from({ length: count }, (_, i) => `<circle cx="${(i - (count - 1) / 2) * 10}" r="4" fill="${count >= Network.queueLimit(n) - 1 ? COLORS.toy : INK}"/>`).join("")}</g>`
            : "";
      }
    }
  }
  float(id, text, bad = false) {
    const n = this.g.nodes.get(id);
    if (!n) return;
    const g = document.createElementNS(svgNS, "g");
    g.setAttribute("transform", tr(this.local(n)) + " scale(" + this.unit + ")");
    g.innerHTML = `<text class="reward" x="27" y="-14" fill="${bad ? "#d43b34" : "#128362"}">${text}</text>`;
    $("fx").append(g);
    setTimeout(() => g.remove(), 1500);
  }
}
