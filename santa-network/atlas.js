"use strict";
// The whole region on one sheet, straight from above, the way a city builder
// shows its districts: square plots, ours in full colour, the rest greyed out.
// The lines are the roads, and the letters of this moment run along them.
const Atlas = (() => {
  const root = $("atlas"),
    canvas = root.querySelector("canvas"),
    signs = root.querySelector(".signs"),
    fleet = $("fleet"),
    button = $("areaMap");
  const W = Network.AREA_W,
    H = Network.AREA_H;
  const land = { canvas: document.createElement("canvas") };
  land.ctx = land.canvas.getContext("2d");
  let ctx = canvas.getContext("2d"),
    open = false,
    frame = 0,
    last = 0,
    cam = null,
    fly = null,
    hover = -1,
    leaving = false,
    plan = null,
    grove = null;
  // Building in several towns at once: the towns picked with a rectangle, the
  // drag in progress, and the same spot in each of them.
  let picked = new Set(),
    drag = null,
    armed = false,
    pinned = false,
    spot = null;

  // ---- camera: the point in the middle of the screen, and the scale
  const mix = (a, b, t) => a + (b - a) * t;
  const see = (p) => {
    const l = board.local(p);
    return { x: board.w / 2 + (l.x - cam.x) * cam.scale, y: board.h / 2 + (l.y - cam.y) * cam.scale };
  };
  const back = (x, y) => {
    const l = { x: cam.x + (x - board.w / 2) / cam.scale, y: cam.y + (y - board.h / 2) / cam.scale };
    return board.tall ? { x: l.y, y: Network.Y - l.x } : l;
  };
  const current = () => ({
    x: (board.w / 2 - board.origin.x) / board.scale,
    y: (board.h / 2 - board.origin.y) / board.scale,
    scale: board.scale,
  });
  function whole() {
    // Include the centres of *all* potential neighbours, not just the
    // next step of the automatic spiral.
    const centers = Villages.footprint(game).filter((a) => a.owned || a.edge).map((a) => board.local(a));
    const [halfW, halfH] = board.tall ? [H / 3, W / 3] : [W / 3, H / 3];
    const x1 = Math.min(...centers.map((p) => p.x)) - halfW,
      x2 = Math.max(...centers.map((p) => p.x)) + halfW,
      y1 = Math.min(...centers.map((p) => p.y)) - halfH,
      y2 = Math.max(...centers.map((p) => p.y)) + halfH;
    // Leave room for the status above and the two buttons below.
    const narrow = board.w <= 650, short = board.h <= 520;
    const top = short ? 53 : narrow ? 115 : 82;
    // Keep a steady camera while the price preview wraps onto a second line.
    const controls = board.w < 440 ? 127 : board.w < 901 ? 92 : 78;
    const low = (short ? 63 : 77) + (unlocked() ? controls : 0);
    const scale = Math.min((board.w * (narrow ? 0.92 : 0.86)) / (x2 - x1), Math.max(92, board.h - top - low) / (y2 - y1), 0.8);
    return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 + (low - top) / 2 / scale, scale };
  }

  // ---- construction palette. Pick once, then repeat with other equipment.
  const menu = $("fleetKind");
  const unlocked = () => game.buildOptions().length > 0;
  function options() {
    const keys = game.buildOptions(), stamp = keys.join("/");
    if (menu.dataset.keys !== stamp) {
      const selected = menu.value;
      menu.dataset.keys = stamp;
      menu.replaceChildren(...keys.map((key) => {
        const [kind, job] = key.split(":");
        return new Option(partName({ kind, job }), key);
      }));
      menu.value = keys.includes(selected) ? selected : keys.includes("radio") ? "radio" : keys[0];
    }
  }
  menu.addEventListener("change", () => {
    if (picked.size) armed = true;
    judged = null;
    tray();
  });
  // The middle of the plot under the pointer is zero. The other towns get
  // the same distance from their own middle.
  function aim(p) {
    const world = back(p.x, p.y),
      region = game.regionAt(world)?.index ?? -1;
    if (!picked.has(region)) return null;
    const a = game.areas()[region],
      round = (v) => Math.round(v / 10) * 10;
    return { dx: round(world.x - a.x), dy: round(world.y - a.y) };
  }
  let judged = null;
  function forecastPlan() {
    if (!spot || !picked.size) return null;
    const [kind, job = null] = menu.value.split(":");
    const key = [menu.value, s.works, s.autoWire, spot.dx, spot.dy, [...picked].join(), game.revision, s.nextId, s.spares.router, s.spares.santa].join("/");
    if (judged?.key !== key) {
      judged = { key, plan: game.bulkPlan(kind, [...picked].sort((a, b) => a - b), spot.dx, spot.dy, job) };
    }
    judged.plan.short = !game.canPay(judged.plan.needed);
    return judged.plan;
  }
  function unselect() {
    if (!picked.size && !armed && !drag) return false;
    if (spot || armed) {
      armed = false;
      spot = null;
    } else picked.clear();
    drag = null;
    refreshSelection();
    return true;
  }
  function establish() {
    const bulk = forecastPlan();
    if (!bulk) return;
    if (bulk.short || !bulk.ready.length) {
      notice(bulk.short ? "お金が足りません" : bulk.sites[0].error, true);
      return;
    }
    const failed = bulk.sites.length - bulk.ready.length,
      built = game.buildBulk(bulk);
    if (!built.length) {
      judged = null;
      notice("地図が変わりました。新しい見積もりを確認してください", true);
      return;
    }
    armed = pinned = false;
    spot = null;
    const loose = built.filter((n) => !game.neighbors(n).length).length,
      served = bulk.kind === "radio" ? built.reduce((sum, n) => sum + game.radioLoad(n), 0) : 0;
    finish(
      partName(built[0]) + "を " + built.length + " か所に設置" +
        (served ? "　無線で開通 " + served + " 軒" : "") +
        (loose ? "　未接続 " + loose + " か所" : "") +
        (failed ? "　見送り " + failed + " か所" : ""),
      0, true, "build",
    );
    handleEvents();
  }
  function command(act) {
    if (act === "all") picked = new Set(game.areas().map((a) => a.index));
    else if (act === "clear") {
      picked.clear();
      armed = pinned = false;
      spot = null;
    } else if (act === "build") establish();
    else if (act === "place") {
      if (!picked.size) picked = new Set(game.areas().map((a) => a.index));
      armed = !armed;
      pinned = false;
      spot = null;
    }
    refreshSelection();
  }
  // Keep the price, active buttons and selected town names in the same
  // input event. Terrain rendering may take longer than the next tap.
  function refreshSelection() {
    if (!open || leaving) return;
    label();
    tray();
  }
  function tray() {
    root.classList.toggle("aiming", armed || drag?.kind === "place" || drag?.kind === "box");
    fleet.hidden = !unlocked() || leaving;
    if (fleet.hidden) return;
    options();
    const [kind, job] = menu.value.split(":");
    const bulk = forecastPlan(), note = fleet.querySelector("p"),
      [all, place, build, clear] = ["all", "place", "build", "clear"].map((id) => fleet.querySelector(`[data-fleet="${id}"]`));
    let text = "町をドラッグで囲んで一括設置";
    if (bulk) {
      const reasons = bulk.sites.filter((v) => v.error).map((v) => townName(v.region) + "　" + v.error);
      const joins = bulk.ready.reduce((sum, v) => sum + (v.peers.length ? v.homes.length : 0), 0),
        shade = bulk.ready.reduce((sum, v) => sum + v.shade.length, 0),
        loose = bulk.ready.filter((v) => !v.peers.length).length;
      const remove = bulk.ready.filter((v) => v.under).map((v) => townName(v.region) + "の家 " + v.under.id + (v.cut ? "（撤去 " + v.cut + " 本）" : ""));
      text = [
        `<b>${bulk.ready.length} か所</b>`,
        s.sandbox ? "無料" : `本体${bulk.evicted ? "・移転精算" : ""} ${Units.yen(bulk.body)}　回線 ${Units.yen(bulk.wire)}　<b>合計 ${Units.yen(bulk.price)}</b>`,
        joins ? "無線 " + joins + " 軒" : "",
        shade ? `<em>山で圏外 ${shade} 軒</em>` : "",
        loose ? `<em>未接続 ${loose} か所</em>` : "",
        bulk.short ? `<em>あと ${Units.yen(bulk.needed - game.spendable())}</em>` : "",
      ].filter(Boolean).join("　") +
        (remove.length ? "<small>取り壊し　" + remove.join("、") + "</small>" : "") +
        (reasons.length ? "<small>" + reasons.join("　") + "</small>" : "");
    } else if (armed || drag?.kind === "place") text = `選択中の ${picked.size} 町で、同じ位置に置きます。地図を押して見積もりを確認`;
    else if (picked.size) text = `${picked.size} 町を選択中　設備を地図にドラッグ`;
    if (s.works < 1) text += "<small>研究で「AUTO配線」を解放できます</small>";
    if (note.dataset.html !== text) note.innerHTML = note.dataset.html = text;
    all.hidden = picked.size === s.regions || armed;
    place.setAttribute("aria-pressed", armed);
    const html = icon(kind === "santa" ? "santa" : devices[kind].icon) + (armed ? "中止" : s.sandbox ? "配置" : Units.yen(game.price(kind)));
    if (place.dataset.html !== html) place.innerHTML = place.dataset.html = html;
    place.setAttribute("aria-label", partName({ kind, job }) + (armed ? "の配置を中止" : "を配置"));
    build.hidden = !(armed && pinned && spot);
    build.disabled = !bulk?.ready.length || bulk.short;
    clear.hidden = !picked.size || armed;
  }
  const setLabel = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  // The reach of a station, cut off at the edge of its own plot.
  function cell(site, solid) {
    const p = see(site),
      r = hw.radioRange(site) * cam.scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(...plot(game.areas()[site.region]));
    ctx.clip();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fillStyle = solid ? "#2778b526" : "#2778b512";
    ctx.fill();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = solid ? "#2778b5" : "#2778b566";
    ctx.lineWidth = solid ? 2 : 1.3;
    ctx.stroke();
    ctx.restore();
  }
  // Draw every proposed link first, even when several towns are selected.
  function previewWires(sites, k) {
    for (const site of sites) {
      const shape = { level: 0, ...site };
      if (!site.error && site.kind === "radio") cell(shape, true);
      const p = see(site);
      for (const path of site.paths) {
        ctx.setLineDash([8, 6]);
        road(path.map(see), 4 * k, "#d98a12");
        ctx.setLineDash([]);
      }
      if (!site.error)
        for (const h of site.homes) {
          const q = see(h);
          ctx.beginPath();
          ctx.arc(q.x, q.y, 19 * k, 0, 7);
          ctx.lineWidth = 2.6 * k;
          ctx.strokeStyle = "#2778b5";
          ctx.stroke();
        }
      // Near enough, but behind the ridge of that town.
      if (!site.error)
        for (const h of site.shade) {
          const q = see(h);
          const block = game.obstruction({ ...shape, kind: "radio" }, h);
          if (block) {
            const ridge = see(block);
            road([p, ridge], Math.max(1.6, 3 * k), "#da7c14");
            ctx.setLineDash([5, 4]);
            road([ridge, q], Math.max(1.6, 3 * k), "#bf3620");
            disc(ridge, Math.max(3.5, 6 * k), "#ffbe3b", "#7a341f", 1.5);
          }
          ctx.setLineDash([3 * k, 4 * k]);
          ctx.beginPath();
          ctx.arc(q.x, q.y, 19 * k, 0, 7);
          ctx.lineWidth = 2.6 * k;
          ctx.strokeStyle = "#8a6d5a";
          ctx.stroke();
          ctx.setLineDash([]);
        }
    }
  }
  function previewDevices(sites, k) {
    for (const site of sites) {
      const p = see(site);
      ctx.globalAlpha = site.error ? 0.55 : 1;
      const spec = site.kind === "santa" ? { color: COLORS[site.job], icon: "santa" } : devices[site.kind];
      machine(p, site.error ? { ...spec, color: "#8b979d" } : spec, k * 1.12);
      ctx.globalAlpha = 1;
      const badge = site.error ? "#d8322c" : site.under ? "#c0541d" : "";
      if (!badge) continue;
      const q = { x: p.x + 15 * k, y: p.y - 15 * k },
        r = Math.max(8, 9 * k);
      disc(q, r, badge, "#fff", 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = r * 0.3;
      ctx.beginPath();
      if (site.error) {
        ctx.moveTo(q.x - r * 0.4, q.y - r * 0.4);
        ctx.lineTo(q.x + r * 0.4, q.y + r * 0.4);
        ctx.moveTo(q.x + r * 0.4, q.y - r * 0.4);
        ctx.lineTo(q.x - r * 0.4, q.y + r * 0.4);
      } else {
        ctx.moveTo(q.x - r * 0.5, q.y + r * 0.05);
        ctx.lineTo(q.x, q.y - r * 0.45);
        ctx.lineTo(q.x + r * 0.5, q.y + r * 0.05);
        ctx.moveTo(q.x, q.y - r * 0.45);
        ctx.lineTo(q.x, q.y + r * 0.5);
      }
      ctx.stroke();
    }
  }

  // ---- what stands where
  function survey() {
    const phase = game.market.phase;
    if (plan?.regions === s.regions && plan.game === game && plan.phase === phase) return plan;
    const owned = game.areas(), others = Villages.footprint(game).filter((a) => !a.owned);
    return (plan = { regions: s.regions, game, phase, owned, others, frontier: others.filter((a) => a.edge) });
  }
  function woods() {
    if (grove?.revision === game.revision && grove.plan === plan) return grove.trees;
    grove = {
      revision: game.revision,
      plan,
      trees: [...Ground.groves(game).wild, ...Ground.standing(game).flatMap((list) => list.map((t) => ({ ...t, ours: true })))],
    };
    return grove.trees;
  }

  // ---- drawing
  const pictures = new Map();
  // The game's own symbols, as pictures a canvas can use.
  function picture(name, color) {
    if (!pictures.has(name + color)) {
      const symbol = $("i-" + name),
        img = new Image();
      img.src =
        "data:image/svg+xml," +
        encodeURIComponent(
          `<svg xmlns="${svgNS}" width="96" height="96" viewBox="${symbol.getAttribute("viewBox")}" color="${color}" fill="none" stroke="${name === "santa" ? "none" : color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${symbol.innerHTML}</svg>`,
        );
      pictures.set(name + color, img);
    }
    const img = pictures.get(name + color);
    return img.complete && img.naturalWidth ? img : null;
  }
  const disc = (p, r, fill, stroke, width) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!stroke) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  function plot(area) {
    const a = see({ x: area.x - W / 2, y: area.y - H / 2 }),
      b = see({ x: area.x + W / 2, y: area.y + H / 2 });
    return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
  }
  // The same ground as on the map: steps of snow, woods, then the water.
  function country(steps, bank, water, woods) {
    const shape = Ground.outlines(game.country);
    ctx.save();
    ctx.translate(board.w / 2 - cam.x * cam.scale, board.h / 2 - cam.y * cam.scale);
    ctx.scale(cam.scale, cam.scale);
    if (board.tall) ctx.transform(0, 1, -1, 0, Network.Y, 0);
    ctx.fillStyle = steps;
    for (const step of shape.terraces) ctx.fill(step, "evenodd");
    ctx.fillStyle = woods;
    ctx.fill(shape.woods, "evenodd");
    ctx.lineJoin = "round";
    ctx.strokeStyle = bank;
    ctx.lineWidth = 14;
    ctx.stroke(shape.water);
    ctx.fillStyle = water;
    ctx.fill(shape.water);
    ctx.restore();
  }
  function relief(area) {
    const k = Math.max(0.16, cam.scale);
    for (const h of (area.index === undefined ? game.landAt(area.tile) : game.land(area.index)).hills) {
      const { steps, peaks } = Ground.slope(game.country, h);
      for (const { fill, rings } of steps) {
        ctx.fillStyle = fill;
        ctx.fill(new Path2D(Ground.ringsPath(rings, see)), "evenodd");
      }
      for (const { p, shape } of peaks.map((v) => ({ p: see(v), shape: { ...v, size: v.size * k } })).sort((a, b) => a.p.y - b.p.y))
        Ground.summit(p, shape).forEach((d, i) => {
          ctx.fillStyle = ["#a9bcc4", "#8aa2ad", "#fff", "#dce8ee"][i];
          ctx.fill(new Path2D(d));
        });
    }
  }
  function tree(t) {
    const p = see(t),
      k = Math.max(0.2, cam.scale * 0.95) * t.size;
    if (p.x < -20 || p.y < -20 || p.x > board.w + 20 || p.y > board.h + 20) return;
    for (const [y, w, h] of [[14, 15, 26], [0, 11, 24]]) {
      ctx.fillStyle = t.ours ? (y ? "#a9cdc2" : "#bcd9d0") : y ? "#93aab3" : "#9db3bb";
      ctx.beginPath();
      ctx.moveTo(p.x - w * k, p.y + y * k);
      ctx.lineTo(p.x + w * k, p.y + y * k);
      ctx.lineTo(p.x, p.y + (y - h) * k);
      ctx.fill();
    }
  }
  function road(points, width, color) {
    ctx.beginPath();
    points.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p.x, p.y));
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  // The same little house as on the map, in the colour of its wish.
  function house(p, color, k) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2 * k;
    ctx.beginPath();
    ctx.rect(p.x - 10.5 * k, p.y - 3 * k, 21 * k, 15 * k);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(p.x - 3 * k, p.y + 3 * k, 6 * k, 9 * k);
    ctx.beginPath();
    ctx.moveTo(p.x - 14.5 * k, p.y - 2 * k);
    ctx.lineTo(p.x, p.y - 14.5 * k);
    ctx.lineTo(p.x + 14.5 * k, p.y - 2 * k);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
  function machine(p, spec, k) {
    const r = 15 * k;
    ctx.beginPath();
    ctx.roundRect(p.x - r, p.y - r, r * 2, r * 2, 5 * k);
    ctx.fillStyle = spec.color;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.4 * k;
    ctx.stroke();
    const img = picture(spec.icon, "#ffffff");
    if (img) ctx.drawImage(img, p.x - r * 0.68, p.y - r * 0.68, r * 1.36, r * 1.36);
  }
  function along(points, t) {
    let left = Network.pathLength(points) * clamp(t, 0, 1);
    for (let i = 1; i < points.length; i++) {
      const d = Network.dist(points[i - 1], points[i]);
      if (left <= d && d) return point(points[i - 1], points[i], left / d);
      left -= d;
    }
    return points.at(-1);
  }

  function village(area, tile) {
    const v = game.market.view(tile), f = v.firm;
    const rival = f && !f.acquired;
    if (area.index !== undefined && !v.tier && !rival) return;
    const k = clamp(cam.scale, 0.085, 1.5);
    if (rival) {
      const p = see(v.office);
      for (const t of Network.adjacent(tile)) {
        if (t >= tile || !f.tiles.includes(t)) continue;
        road([p, see(game.market.survey(t).office)], Math.max(1.7, 6 * k), f.color);
      }
      ctx.setLineDash([4, 3]);
      road([p, see(v.terminal), see(v.first)], Math.max(1.5, 4 * k), f.color);
      ctx.setLineDash([]);
      land.offices.push({ p, radius: Math.max(3, 11 * k), color: f.color });
    }
    const roofs = v.roofs.slice(0, v.households < 64 ? 12 : v.households < 256 ? 28 : 54);
    for (const roof of roofs) {
      const { x, y } = see(roof);
      const height = v.households >= 256 ? 18 : 12;
      ctx.fillStyle = "#fffdf4";
      ctx.fillRect(x - 9*k, y - height*k, 19*k, (height+5)*k);
      ctx.fillStyle = rival ? f.color : "#688488";
      ctx.fillRect(x - 9*k, y - height*k, 19*k, 9*k);
    }
  }
  function terrain(owned, others, trees) {
    const { w, h } = board;
    // Everybody else's land first, greyed out and ruled into plots.
    ctx.fillStyle = "#b4c5ce";
    ctx.fillRect(0, 0, w, h);
    country("#ffffff14", "#c3d1d8", "#9dbccb", "#a3b8bf");
    for (const t of trees) if (!t.ours) tree(t);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#ffffff80";
    const corners = [back(0, 0), back(w, h)],
      span = (k) => corners.map((p) => p[k]).sort((a, b) => a - b);
    const [x1, x2] = span("x"), [y1, y2] = span("y");
    ctx.beginPath();
    const rule = (a, b) => {
      const p = see(a), q = see(b);
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    };
    for (let x = 60 + W * Math.ceil((x1 - 60) / W); x < x2; x += W) rule({ x, y: y1 }, { x, y: y2 });
    for (let y = H * Math.ceil(y1 / H); y < y2; y += H) rule({ x: x1, y }, { x: x2, y });
    ctx.stroke();
    for (const area of others) {
      const box = plot(area);
      if (box[0] > w || box[0] + box[2] < 0 || box[1] > h || box[1] + box[3] < 0) continue;
      const c = game.market.company(area.tile);
      ctx.fillStyle = c ? c.color + "38" : area.edge ? "#ffffff5c" : "#ffffff18";
      ctx.fillRect(...box);
      if (cam.scale > .075) relief(area);
      if (!area.edge) continue;
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = c ? c.color : "#fff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(...box);
      ctx.setLineDash([]);
    }
    // Our plots, in daylight whatever the hour, so that they can be read.
    ctx.save();
    ctx.beginPath();
    for (const a of owned) ctx.rect(...plot(a));
    ctx.fillStyle = "#e9f1f1";
    ctx.fill();
    ctx.clip();
    country("#ffffff66", "#ffffff", "#bcdeea", "#d8e8e3");
    for (const a of owned) relief(a);
    for (const t of trees) if (t.ours) tree(t);
    ctx.restore();
    land.offices = [];
    for (const a of others) village(a, a.tile);
    for (const a of owned) village(a, s.plots[a.index]);
  }
  // pixel-map.js paints this sheet with the same dots as the map. It is told
  // what is chosen and planned here.
  let painter = null;
  function paint() {
    const { owned, others } = survey();
    if (painter) {
      painter({ owned, others, caught: drag?.kind === "box" ? enclosed() : picked, hover, armed, drag, bulk: forecastPlan() });
      label();
      tray();
      return;
    }
    const trees = woods();
    const w = board.w,
      h = board.h,
      ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineJoin = ctx.lineCap = "round";
    // The land only moves with the camera. While that rests, last time's
    // picture of it is good enough.
    const view = [cam.x, cam.y, cam.scale, w, h, ratio, board.tall].join("/");
    if (land.view !== view || land.trees !== trees) {
      Object.assign(land, { view, trees });
      land.canvas.width = canvas.width;
      land.canvas.height = canvas.height;
      const front = ctx;
      ctx = land.ctx;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineJoin = ctx.lineCap = "round";
      terrain(owned, others, trees);
      ctx = front;
    }
    ctx.drawImage(land.canvas, 0, 0, w, h);
    const caught = drag?.kind === "box" ? enclosed() : picked;
    for (const a of [...owned].sort((x, y) => caught.has(x.index) - caught.has(y.index))) {
      const lit = hover === a.index && !armed && !drag,
        chosen = caught.has(a.index);
      if (lit || chosen) {
        ctx.fillStyle = chosen ? "#2778b51c" : "#ffd97a30";
        ctx.fillRect(...plot(a));
      }
      ctx.strokeStyle = chosen ? "#1f6fae" : lit ? "#f0a51f" : "#3f9c86";
      ctx.lineWidth = chosen ? 5.5 : lit ? 4.5 : 3;
      ctx.strokeRect(...plot(a));
    }
    for (const n of game.radios) cell(n, false);
    const k = clamp(cam.scale * 2.1, owned.length > 9 ? 0.26 : 0.62, 1.7);
    for (const e of s.links) {
      if (e.medium !== "radio") continue;
      ctx.setLineDash([1, 7 * k]);
      road(game.path(e).map(see), 3.4 * k, "#2778b5");
      ctx.setLineDash([]);
    }
    for (const f of game.market.census().firms) {
      if (!f.circuit) continue;
      const points = [see(f.ix), see(f.circuit.office)];
      road(points, 11 * k, "#fff");
      if (!f.live) ctx.setLineDash([10 * k, 7 * k]);
      road(points, 7 * k, f.live ? f.color : "#787f82");
      ctx.setLineDash([]);
      road(points, 1.7 * k, "#fff");
    }
    const lines = s.links.filter((e) => e.medium !== "radio").map((e) => ({ e, points: game.path(e).map(see), width: (5.5 + e.level * 1.5) * k }));
    for (const { points, width } of lines) road(points, width + 4.5 * k, "#fff");
    for (const { e, points, width } of lines) road(points, width, board.appearance(e));
    const sites = forecastPlan()?.sites || [];
    previewWires(sites, k);
    for (const { p, radius, color } of land.offices) disc(p, radius, color, "#fff", 1.3);
    for (const o of game.everything()) {
      const e = o.phase === "travel" && game.links.get(o.edge);
      if (!e) continue;
      const p = see(along(game.path(e), e.a === o.at ? o.progress : 1 - o.progress));
      disc(p, (o.junk ? 3.6 : 4.4) * k, o.junk ? "#8a3fae" : o.gift ? "#ffc23d" : "#fff", INK, 1.6 * k);
    }
    const lost = [];
    for (const n of s.nodes) {
      const p = see(n);
      if (n.kind === "home") {
        const reached = game.served(n) && !game.needsTLS(n);
        if (!reached) lost.push(p);
        house(p, COLORS[n.job], k);
      } else if (n.kind === "santa") {
        disc(p, 16 * k, "#324d5b", COLORS[n.job], 3.4 * k);
        const img = picture("santa", "#ffffff");
        if (img) ctx.drawImage(img, p.x - 12 * k, p.y - 12.5 * k, 24 * k, 24 * k);
      } else machine(p, devices[n.kind], k);
    }
    previewDevices(sites, k);
    if (drag?.kind === "box") {
      const { a, b } = drag;
      ctx.fillStyle = "#2778b526";
      ctx.strokeStyle = "#1f6fae";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.setLineDash([]);
    }
    const hop = reduced.matches ? 0 : Math.abs(Math.sin(last / 260)) * 4;
    for (const { x, y } of lost) {
      const p = { x, y: y - 27 * k - hop },
        r = Math.max(9, 10 * k);
      disc(p, r, "#d8322c", "#fff", r * 0.22);
      ctx.fillStyle = "#fff";
      ctx.font = `800 ${r * 1.4}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", p.x, p.y + r * 0.07);
    }
    label();
    tray();
  }
  // The names are real buttons, so that they can be read out and tabbed to.
  function label() {
    const { owned, frontier } = plan;
    const [, , wide, high] = plot(owned[0]);
    const compact = wide < 84 || high < 59, tight = wide < 152 || high < 96;
    const census = game.market.census();
    signs.style.setProperty("--town-width", Math.max(22, wide - 5) + "px");
    const html =
      owned
        .map((a) => {
          const v = census.towns.get(s.plots[a.index]);
          const off = v.homes.length - v.connected;
          const name = townName(a.index);
          return `<button data-area="${a.index}" aria-label="${name}の設備を編集" class="${off ? "issue" : ""} ${picked.has(a.index) ? "picked" : ""} ${hover === a.index ? "near" : ""}"><b>${picked.has(a.index) ? icon("check") : ""}<span class="areaName">${name}</span><i>${a.index+1}</i></b><span>${icon("house")}${v.local || v.homes.length}</span>${off ? `<em>あと ${off} 軒</em>` : ""}</button>`;
        }).join("") +
      frontier.map((a) => {
        const v = game.market.view(a.tile), name = plotName(a.tile);
        const carrier = v.firm?.name;
        return `<button data-frontier="${a.tile}" class="frontier" style="--company:${v.firm?.color || "#486877"}" aria-label="${name}　${v.households}世帯　${carrier || "未進出"}の詳細"><b>${compact ? "＋" : "＋ " + (carrier || name)}</b><small>${v.households} 戸</small></button>`;
      }).join("");
    if (signs.dataset.html !== html && !Hand.holds(signs)) signs.innerHTML = signs.dataset.html = html;
    signs.classList.toggle("tiny", wide < 65 || high < 33);
    signs.classList.toggle("tight", tight);
    signs.classList.toggle("compact", compact);
    const cells = [...owned, ...frontier];
    cells.forEach((a, i) => {
      const [x, y, width, height] = plot(a), el = signs.children[i];
      if (!el) return;
      const cx = x + width / 2, cy = i < owned.length ? y + Math.min(4, height * .09) : y + height / 2;
      el.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`;
    });
  }

  // ---- opening, closing and picking a town
  function tick(now) {
    frame = 0;
    if (!open) return;
    last = now;
    if (fly) {
      // A camera move has no physical state to integrate. Finish on time
      // even if painting several towns cost us a few animation frames.
      const t = clamp((now - fly.start) / fly.duration, 0, 1);
      const k = ease(t);
      cam = {
        x: mix(fly.from.x, fly.to.x, k),
        y: mix(fly.from.y, fly.to.y, k),
        scale: Math.exp(mix(Math.log(fly.from.scale), Math.log(fly.to.scale), k)),
      };
      if (t >= 1) {
        const { done } = fly;
        fly = null;
        if (done) return done();
      }
    } else cam = whole();
    paint();
    frame = requestAnimationFrame(tick);
  }
  function go(to, seconds, done) {
    fly = { from: cam, to, start: performance.now(), duration: reduced.matches ? 1 : seconds * 1000, done };
  }
  function show() {
    if (open || modal || s.ended || s.guide) return;
    if (Globe.open) Globe.close();
    setTool("select");
    TrafficLog.collapse();
    $("townOffer").hidden = true;
    open = true;
    root.hidden = false;
    document.body.classList.add("onAtlas");
    cam = current();
    go(whole(), 0.38);
    last = performance.now();
    tick(last);
    hud();
  }
  function hide() {
    Villages.close();
    open = leaving = armed = pinned = false;
    picked.clear();
    drag = spot = judged = null;
    fly = null;
    hover = -1;
    cancelAnimationFrame(frame);
    frame = 0;
    root.hidden = true;
    document.body.classList.remove("onAtlas");
    hud();
  }
  function leave() {
    leaving = true;
    armed = false;
    drag = spot = null;
    go(current(), 0.32, hide);
  }
  function close(now = false) {
    if (!open || (leaving && !now)) return;
    if (now) return hide();
    board.fit();
    leave();
  }
  function visit(index) {
    if (!open || leaving || !game.areas()[index]) return;
    board.focusArea(index);
    leave();
  }
  const at = (e) => (fly ? -1 : (game.regionAt(back(e.offsetX, e.offsetY))?.index ?? -1));
  const place = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  // The towns that the rectangle touches.
  function enclosed() {
    const { a, b } = drag,
      [x1, x2] = [a.x, b.x].sort((p, q) => p - q),
      [y1, y2] = [a.y, b.y].sort((p, q) => p - q);
    return new Set(
      game
        .areas()
        .filter((area) => {
          const [x, y, w, h] = plot(area);
          return x < x2 && x + w > x1 && y < y2 && y + h > y1;
        })
        .map((area) => area.index),
    );
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button || fly || leaving || drag) return;
    const p = place(e);
    drag = { kind: armed ? "aim" : "press", id: e.pointerId, a: p, b: p, touch: e.pointerType !== "mouse" };
    canvas.setPointerCapture(e.pointerId);
    if (armed) { pinned = false; spot = aim(p); }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = place(e);
    hover = at(e);
    canvas.style.cursor = armed ? "copy" : hover < 0 ? "" : "pointer";
    if (drag && drag.id === e.pointerId) {
      drag.b = p;
      if (drag.kind === "press" && unlocked() && Network.dist(drag.a, p) > 8) drag.kind = "box";
      if (drag.kind === "aim") spot = aim(p);
    } else if (armed && !pinned && e.pointerType === "mouse") spot = aim(p);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag?.id !== e.pointerId) return;
    const { kind } = drag;
    if (kind === "box") picked = enclosed();
    drag = null;
    if (kind === "aim") {
      spot = aim(place(e));
      pinned = !!spot;
    } else if (kind === "press") {
      const index = at(e);
      if (index >= 0) visit(index);
      else {
        const p = place(e);
        const area = Villages.onMap(game, back(p.x, p.y));
        if (area) Villages.select(area.tile);
        else { picked.clear(); Villages.close(); }
      }
    }
    refreshSelection();
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener("pointerleave", () => {
    hover = -1;
    if (armed && !pinned && !drag && spot && matchMedia("(hover: hover)").matches) spot = null;
  });
  // The selected part can be dragged from the tray onto a chosen town.
  const handle = fleet.querySelector('[data-fleet="place"]');
  let carried = false;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button || drag) return;
    carried = false;
    drag = { kind: "hold", id: e.pointerId, a: place(e) };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    const p = place(e);
    if (drag.kind === "hold") {
      if (Network.dist(drag.a, p) < 8) return;
      drag.kind = "place";
      carried = true;
      armed = false;
      if (!picked.size) picked = new Set(game.areas().map((a) => a.index));
    }
    spot = aim(p);
  });
  const drop = (e) => {
    if (drag?.id !== e.pointerId) return;
    const held = drag.kind === "place";
    drag = null;
    if (held) {
      spot = e.type === "pointerup" ? aim(place(e)) : null;
      armed = pinned = !!spot;
      refreshSelection();
    }
  };
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(event, drop);
  // The click after a drag must not arm the tool as well.
  handle.addEventListener(
    "click",
    (e) => {
      if (!carried || !e.detail) return;
      carried = false;
      e.stopPropagation();
    },
    true,
  );
  // Rolling in on a town goes there, as it does on the map.
  root.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (drag || leaving || armed || e.target.closest("#fleet,nav")) return;
      if (e.deltaY < 0) {
        const p = place(e);
        const d = e.target.closest("button")?.dataset;
        if (d?.area !== undefined) return visit(+d.area);
        if (d?.frontier !== undefined) return Villages.select(+d.frontier);
        const world = back(p.x, p.y), region = game.regionAt(world);
        if (region) return visit(region.index);
        const a = Villages.onMap(game, world);
        if (a) return Villages.select(a.tile);
        return;
      }
      if (e.deltaY > 0) {
        hide();
        board.fit();
        board.magnify(board.minZoom);
        Globe.launch();
      }
    },
    { passive: false },
  );

  // ---- the button: the same plots, small
  function badge() {
    button.hidden = s.guide || s.opening;
    if (button.hidden) return;
    const poor = new Set(
      game
        .homes()
        .filter((h) => !game.served(h))
        .map((h) => h.region),
    );
    // Fit the real footprint in the badge, including custom expansion
    // directions. Keep the total accessible when a cell becomes tiny.
    const cells = game.areas().map((a) => Villages.grid(a));
    const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
    const x1 = Math.min(...xs), y1 = Math.min(...ys);
    const cols = 1 + Math.max(...xs) - x1, rows = 1 + Math.max(...ys) - y1;
    const k = 39 / Math.max(cols, rows, 1);
    const html = cells.map(([c, r], i) => {
      const x = 24 + k * (c - x1 - cols / 2), y = 24 + k * (r - y1 - rows / 2);
      return `<g transform="translate(${x} ${y}) scale(${k / 20})"><rect class="town" x="1" y="1" width="18" height="18" rx="2.5"/><path class="${poor.has(i) ? "poor" : "roof"}" d="M4 10l6 -6 6 6h-2v5H6v-5Z"/></g>`;
    }).join("");
    button.dataset.regions = s.regions;
    button.setAttribute("aria-label", "地域マップ　" + s.regions + "町");
    const art = button.firstElementChild;
    if (art.dataset.html !== html) art.innerHTML = art.dataset.html = html;
    const blocked =
      game.homes().filter((h) => !game.parent(h)).length +
      s.orders.filter((o) => o.phase === "waiting" && o.retryAt > 0 && game.parent(game.nodes.get(o.home))).length;
    button.classList.toggle("issue", blocked > 0);
    button.dataset.count = blocked;
    button.title = "地域マップ　" + s.regions + "町" + (blocked ? "・未開通 " + blocked + " 軒" : "") + "（M）";
  }
  return {
    badge,
    close,
    visit,
    command,
    refreshSelection,
    unselect,
    get flying() {
      return !!fly;
    },
    set painter(f) {
      painter = f;
    },
    screen: see,
    world: (p) => back(p.x, p.y),
    toggle: () => (open ? close() : show()),
    get open() {
      return open;
    },
  };
})();
