"use strict";
// Where letters really wait, drawn on the map. A line keeps its own colour and
// gets a border with arrows in the direction that is full, a machine gets a
// ring. The number says how many are waiting, and 「！」 marks the place that
// holds up most houses. Junk that only passes by looks different: violet.
const Jams = (() => {
  const EDGE = "#4a2210",
    BAND = "#ffbd3a";
  const CODES = ["line", "queue", "air"];
  let last = "",
    marked = [];
  const list = () => Care.faults(game).filter((f) => CODES.includes(f.code));
  // Text on the map has to be placed before it is drawn.
  const width = (text, size) => [...text].reduce((sum, c) => sum + (/[ -~]/.test(c) ? 0.58 : c === "　" ? 0.5 : 1), 0) * size;

  function refresh(force = false) {
    const jams = s.ended || s.opening ? [] : list();
    const o = board.origin;
    const stamp = [Math.round(o.x / 40), Math.round(o.y / 40), board.unit, board.scale, game.revision, board.tall, jams.map((f) => [f.key, f.count, f.flood].join()).join("|")].join("/");
    if (!force && stamp === last) return;
    last = stamp;
    for (const el of marked) el.classList.remove("jammed");
    marked = [];
    let arrows = "",
      signs = "";
    const taken = [];
    jams.forEach((f, i) => {
      const part = Care.partOf(game, f.part);
      if (!part) return;
      const link = part.kind === "link",
        path = link && board.paths.get(part.id);
      if (link && !path) return;
      if (link) {
        path.el.classList.add("jammed");
        board.trackLayer.append(path.el);
        marked.push(path.el);
        arrows += flow(path, f.from !== part.a, jams.some((o) => o !== f && o.part === f.part));
      } else arrows += ring(part);
      signs += sign(f, part, path, i === 0, taken);
    });
    $("jams").innerHTML = arrows;
    $("queues").innerHTML = signs;
  }
  function flow(path, reverse, both) {
    const u = board.unit,
      gap = 30 * u,
      room = path.len - 76 * u;
    const count = Math.max(1, Math.floor(room / gap));
    let out = "";
    for (let i = 0; i < count; i++) {
      const at = path.len / 2 + (i - (count - 1) / 2) * gap;
      const p = onRope(path.line, at),
        a = onRope(path.line, Math.max(0, at - 1)),
        b = onRope(path.line, Math.min(path.len, at + 1));
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + (reverse ? 180 : 0);
      out += `<path transform="${tr(p)} rotate(${angle.toFixed(1)}) scale(${u})" d="${both ? "M-4 3L4 8L-4 13" : "M-5 -8L5 0L-5 8"}"/>`;
    }
    return `<g class="flow">${out}</g>`;
  }
  function ring(n) {
    const r = Network.hw.device(n) ? 41 : 49;
    return `<g class="ring" transform="${tr(board.local(n))} scale(${board.unit})"><circle r="${r}" stroke="${EDGE}" stroke-width="13"/><circle r="${r}" stroke="${BAND}" stroke-width="8"/></g>`;
  }
  // The sign of the worst place names both ends, the others only count.
  function sign(f, part, path, worst, taken) {
    const k = 1 / board.scale,
      size = 12.5;
    const text = worst ? f.title : f.count + "件待ち";
    const w = width(text, size) + (worst ? 34 : 18) + (f.flood ? 18 : 0),
      h = 24;
    const spots = [];
    if (path)
      for (const t of [0.5, 0.34, 0.66]) {
        const p = onRope(path.line, path.len * t);
        for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]])
          spots.push({ x: p.x + x * (w / 2 + 17) * k, y: p.y + y * 29 * k, cost: x ? 14 : 0 });
      }
    else {
      const p = board.local(part),
        r = 55 * board.unit;
      spots.push({ x: p.x, y: p.y - r - 14 * k, cost: 0 }, { x: p.x, y: p.y + r + 24 * k, cost: 8 });
    }
    // At the edge of the screen it moves inwards rather than being cut off.
    const o = board.origin,
      inside = { lo: (8 + w / 2 - o.x) * k, hi: (board.w - 8 - w / 2 - o.x) * k };
    for (const spot of [...spots]) {
      const x = clamp(spot.x, Math.min(inside.lo, inside.hi), inside.hi);
      if (x === spot.x) continue;
      if (Math.abs(x - spot.x) < (w / 2 + 30) * k) spots.push({ ...spot, x, cost: spot.cost + 6 });
      spot.cost += 500;
    }
    const around = game.s.nodes.map((n) => ({ ...board.local(n), r: (n.kind === "home" ? 27 : 42) * board.unit }));
    for (const spot of spots) {
      const over = (o, rx, ry) =>
        Math.max(0, (w / 2) * k + rx - Math.abs(o.x - spot.x)) * Math.max(0, (h / 2) * k + ry - Math.abs(o.y - spot.y)) * board.scale * board.scale;
      for (const n of around) spot.cost += over(n, n.r, n.r) / 12;
      for (const o of taken) spot.cost += over(o, (o.w / 2) * k, (h / 2) * k) / 4;
    }
    const spot = spots.sort((a, b) => a.cost - b.cost)[0];
    taken.push({ ...spot, w });
    let x = -w / 2 + 9;
    let content = "";
    if (worst) {
      content += `<circle cx="${x + 7}" r="8.5" fill="#c4281c"/><text class="bang" x="${x + 7}" y="4.6" text-anchor="middle">!</text>`;
      x += 20;
    }
    if (f.flood) {
      content += `<g transform="translate(${x + 7} 0) scale(.62)">${junkMail}</g>`;
      x += 18;
    }
    return `<g class="queueSign ${worst ? "worst" : ""} ${f.flood ? "flood" : ""}" data-id="${f.part}" data-jam="${f.key}" transform="${tr(spot)} scale(${k})"
      role="button" tabindex="0" aria-label="${f.title}">
      <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12"/>${content}<text x="${x}" y="4.4" font-size="${size}">${text}</text></g>`;
  }
  return { refresh, list };
})();
