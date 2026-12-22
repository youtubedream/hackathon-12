"use strict";
// Keep a map-space anchor for focus, refund and removal feedback, even when
// the actions themselves are in the bottom toolbar.
function mapAnchor(n, p) {
  if (n.kind !== "link") return n;
  const path = board.paths.get(n.id);
  if (!path) return point(game.nodes.get(n.a), game.nodes.get(n.b), 0.5);
  if (p) return board.world(p);
  const loc = path.rail.getPointAtLength(path.len / 2);
  return board.tall ? { x: loc.y, y: Network.Y - loc.x } : { x: loc.x, y: loc.y };
}
function markSize(n) {
  const size = n.kind === "home" ? 32 : ["isp", "ix"].includes(n.kind) ? 40 : n.kind === "link" ? 10 : 54;
  return (
    size *
    board.scale *
    board.unit *
    (board.svg.classList.contains("far") ? clamp(0.26 / board.scale, 1, 5.5) : 1)
  );
}
const obj = () => game.nodes.get(pick) || game.links.get(pick);

const Inspection = (() => {
  const panel = $("panel"),
    commands = $("commands");
  let anchor,
    signal,
    slots = [],
    spin = 0;
  function close() {
    anchor = null;
    changeTo = null;
    document.querySelector(".primarySelection")?.classList.remove("primarySelection");
    document.body.classList.remove("inspecting");
    commands.hidden = panel.hidden = true;
    if (panel.contains(commands)) panel.before(commands);
    commands.classList.remove("docked");
    panel.classList.remove("hasActions");
    commands.replaceChildren();
    panel.replaceChildren();
    slots = [];
  }
  function putActions(n) {
    const actions = [];
    const isLink = n.kind === "link",
      home = n.kind === "home";
    const add = (action, glyph, label, caption = "", disabled = false) => {
      actions.push(`<button data-act="${action}" aria-label="${label}" ${disabled ? "disabled" : ""}>
        ${icon(glyph)}<span>${caption || label}</span></button>`);
    };
    if (!home && !s.opening && n.level < 3) {
      const cost = upgradeCost(n);
      add(
        "upgrade",
        "chevrons-up",
        "強化　" + money(cost),
        s.sandbox ? "強化" : icon("coin") + format(cost),
        !game.canPay(cost),
      );
    }
    if (n.kind === "isp") add("routes", "route", "経路表");
    if (home && game.parent(n)) add("routes", "route", "経路");
    if (["isp", "ix"].includes(n.kind)) add("move", "locate", "移動");
    if ((home || n.kind === "santa") && game.parent(n)) add("access", "ethernet-port", "回線");
    if (game.canRemove(n)) add("remove", "eraser", "長押しで撤去", "撤去");
    commands.innerHTML = actions.length
      ? `<i class="orbit" aria-hidden="true"></i>` + actions.join("")
      : "";
    slots = [...commands.querySelectorAll("button")];
    commands.hidden = !slots.length;
  }
  // Rotate the whole control group as one. Prefer the top slot for upgrades,
  // but avoid covering another station, a request balloon or the selected home.
  function turn(p, angles, radius, bottom) {
    const blockers = [];
    for (const node of s.nodes) {
      const q = board.screen(node);
      if (Network.dist(p, q) > radius + 180) continue;
      if (node.id !== pick) blockers.push({ ...q, r: Math.max(8, markSize(node) * 0.82) });
      const wish = board.wishes.get(node.id);
      if (wish) {
        const f = board.scale * board.unit;
        blockers.push({ x: q.x + f * wish.x, y: q.y + f * wish.y, r: Math.max(8, 20 * f) });
      }
    }
    let best = Infinity,
      deg = 0;
    for (let rot = -150; rot <= 165; rot += 15) {
      let cost = Math.abs(rot) * 0.4;
      for (const a of angles) {
        const angle = ((a + rot) * Math.PI) / 180;
        const at = { x: p.x + Math.cos(angle) * radius, y: p.y + Math.sin(angle) * radius + 4 };
        if (at.y + 40 > bottom || at.y < 26 || at.x < 31 || at.x > board.w - 31) cost += 1e4;
        for (const block of blockers) cost += Math.max(0, block.r + 33 - Network.dist(block, at)) ** 2;
      }
      if (cost < best) {
        best = cost;
        deg = rot;
      }
      if (best === 0) break;
    }
    return deg;
  }
  function moveActions(dock) {
    if (!slots.length || dock === panel.contains(commands)) return;
    const focused = commands.querySelector("button:focus-visible");
    if (dock) panel.querySelector(".commandLine").append(commands);
    else panel.before(commands);
    commands.classList.toggle("docked", dock);
    panel.classList.toggle("hasActions", dock);
    commands.hidden = false;
    commands.removeAttribute("style");
    slots.forEach((btn) => btn.removeAttribute("style"));
    focused?.focus({ preventScroll: true });
  }
  // Keep the map still while zooming and panning. If the actions no longer
  // fit around the selected station, keep them reachable in the bottom bar.
  let aligning = false;
  function position(reveal = false) {
    const n = obj();
    if (!n || !anchor || panel.hidden || aligning) return;
    const w = board.w,
      h = board.h;
    const tight = w <= 470 || h < 510;
    // Cables have no station at their midpoint. A wheel there would surround
    // unrelated houses. Use the selection strip for links and overview scales.
    const radius = clamp(markSize(n) + (tight ? 33 : 37), tight ? 54 : 58, tight ? 87 : 122);
    const dock =
      slots.length > 0 &&
      (n.kind === "link" || board.scale * board.unit < 0.63 || markSize(n) + (tight ? 24 : 28) > radius);
    if (reveal || dock) moveActions(dock);
    const selected = $("node" + n.id);
    if (selected) {
      // Preserve a readable symbol inside the commands on a map with many ASes.
      const min = (n.kind === "santa" ? 25 : 18) / (n.kind === "santa" ? 48 : 35);
      selected.style.setProperty("--selected-scale", clamp(min / (board.scale * board.unit), 1, 26));
      selected.classList.add("primarySelection");
    }
    const edge = dock ? Math.max(23, markSize(n) + 10) : radius + (tight ? 26 : 32),
      bottom = panel.getBoundingClientRect().top;
    $("salvage").style.setProperty("--panel-inset", h - bottom + 5 + "px");
    let p = board.screen(anchor);
    if (reveal) {
      const top =
        p.x < Math.min(242, w * 0.55) + edge || p.x > w - 158 - edge
          ? h < 510
            ? 48
            : w < 580
              ? 76
              : 99
          : 14;
      // With three choices the lower two sit at half the radius. Keep the
      // arc above the palette without pushing other stations off the top.
      const below = dock
        ? edge + 8
        : slots.length === 3
          ? Math.max(radius + 6, radius * 0.5 + (tight ? 48 : 59))
          : 16 + edge + (tight ? 14 : 18);
      const low = bottom - below;
      const y = clamp(
        p.y,
        Math.min(top + edge, (low + top + edge) / 2),
        Math.max(low, (low + top + edge) / 2),
      );
      const dx = clamp(p.x, edge, w - edge) - p.x,
        dy = y - p.y;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        board.tween = null;
        board.pan.x += dx;
        board.pan.y += dy;
        board.queuedFit = true;
        aligning = true;
        try {
          board.transform();
        } finally {
          aligning = false;
        }
        p = board.screen(anchor);
      }
    }
    if (dock || !slots.length) return;
    const circle = slots.length === 4 ? [-90, 0, 90, 180] : slots.length === 3 ? [-90, 30, 150] : slots.length === 2 ? [-90, 90] : [-90];
    const outside = Math.min(p.x, w - p.x, p.y, bottom - p.y) < radius + 4;
    if (!outside && (reveal || panel.contains(commands))) spin = turn(p, circle, radius, bottom);
    const offsets = circle.map((deg) => {
      const angle = ((deg + spin) * Math.PI) / 180;
      return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) };
    });
    const hitsEdge =
      outside ||
      offsets.some(({ x, y }) => {
        const cx = p.x + x,
          cy = p.y + y;
        const top =
          cx < Math.min(244, w * 0.55) + 32 || cx > w - 190 ? (h < 510 ? 48 : w < 580 ? 76 : 99) : 0;
        return cx < 35 || cx > w - 35 || cy < top + (tight ? 24 : 28) || cy > bottom - (tight ? 38 : 44);
      });
    if (hitsEdge !== panel.contains(commands)) {
      moveActions(hitsEdge);
      $("salvage").style.setProperty("--panel-inset", h - panel.getBoundingClientRect().top + 5 + "px");
    }
    if (hitsEdge) return;
    commands.style.left = p.x + "px";
    commands.style.top = p.y + "px";
    commands.style.setProperty("--orbit", radius + "px");
    slots.forEach((btn, i) => {
      btn.style.left = offsets[i].x + "px";
      btn.style.top = offsets[i].y + "px";
    });
  }
  function performanceSpecs(n) {
    const next = { ...n, level: Math.min(n.level + 1, 3) };
    const link = n.kind === "link",
      multiport = ["isp", "ix"].includes(n.kind);
    const two = (v) => v.toFixed(2);
    const amount = multiport ? portLimit : link ? capacity : queueLimit;
    const duration = link ? (m) => game.travelTime(m) : service;
    const label = link ? "同時通行" : multiport ? "ポート" : "注文枠";
    const time = link ? "片道" : multiport ? "転送" : "製作";
    const title =
      n.level === 3
        ? "最大レベル"
        : `${label} ${amount(n)} → ${amount(next)}　${time} ${two(duration(n))} → ${two(duration(next))}秒`;
    return { time, label, amount: amount(n), duration: two(duration(n)), title };
  }
  function jobs(n) {
    if (!specialist()) return "";
    const current = n.nextJob || n.job;
    return `<div class="jobSlots" role="group" aria-label="専門の変更">
      ${["toy", "game"]
        .map(
          (
            k,
          ) => `<button data-job="${k}" class="${k}" aria-pressed="${k === current}" aria-label="${jobName(k)}サンタ">
        ${icon(k)}<span>${jobName(k)}</span>${n.nextJob === k ? icon("timer", "pendingMark") : ""}</button>`,
        )
        .join("")}</div>`;
  }
  function routing(n) {
    if (!specialist() || s.nodes.filter((t) => t.kind === "santa" && t.job === n.job).length < 2) return "";
    return `<div class="routeSlots" role="group" aria-label="配送サービスの選択">${[n.job]
      .map(
        (job) => `<label>
      ${icon(job, job)}<select data-policy="${job}" aria-label="${jobName(job)}の転送先"><option value="0">自動</option>${s.nodes
        .filter((t) => t.kind === "santa" && t.job === job)
        .map(
          (t) =>
            `<option value="${t.id}" ${n.policy[job] === t.id ? "selected" : ""}>サンタ ${t.id}　${game.parent(t) ? nodeName(game.parent(t)) : "未契約"}</option>`,
        )
        .join("")}</select>${icon("chevron-down")}</label>`,
      )
      .join("")}</div>`;
  }
  function identity(n) {
    const link = n.kind === "link",
      home = n.kind === "home",
      santa = n.kind === "santa";
    const ends = link ? [game.nodes.get(n.a), game.nodes.get(n.b)] : [];
    const exchange = n.kind === "ix";
    const members = exchange ? game.members(n) : [];
    const ixLink = ends.find((t) => t.kind === "ix");
    const type = link
      ? ixLink ? (game.members(ixLink).length > 1 ? "IX・経路交換中" : "IX・相手待ち") : n.customer ? "トランジット" : game.peering(n) ? "直接ピアリング"
        : ends.every((t) => t.kind === "isp") ? "ISP内幹線" : "アクセス回線"
      : nodeName(n);
    const secondary = link
      ? ends.map((t) => t.kind === "ix" ? nodeName(t) : game.peering(n) ? asName(t.asn) : t.id).join(" ↔ ")
      : home ? jobName(n.job) + "　" + (game.parent(n) ? nodeName(game.parent(n)) : "未契約")
      : santa ? game.ipv4(n)
      : exchange ? "参加ISP " + members.length + " 社" : asName(n.asn);
    const glyph = link ? "wire" : home ? "cabin" : santa ? "santa" : exchange ? "network" : n.market === "residential" ? "house" : "globe";
    const lan = game.router(n);
    const title = link ? ends.map(nodeName).join(" ↔ ")
      : lan ? "内蔵ルーター " + lan.gateway + "　端末 " + lan.host + "　" + (lan.isp ? nodeName(lan.isp) : "未接続")
      : exchange ? members.map(asName).join("・") || "インターネット交換所" : secondary;
    return `<button data-act="locate" class="identity" title="${title}" aria-label="${type}　${title}を地図の中心に表示">
       <span class="effigy ${n.job || ""}">${icon(glyph)}${!home ? `<b aria-label="レベル${n.level + 1}">${n.level + 1}</b>` : ""}</span>
       <span class="identifier"><b>${type}</b><small>${secondary}${santa && game.parent(n) ? `<span>　${asName(game.parent(n).asn)}</span>` : ""}</small></span>
    </button>`;
  }
  function readout(n) {
    if (n.kind === "home") {
      return `<div class="journey">
        <b>${icon(n.job, n.job)}<span id="state"></span><span id="elapsed"></span></b>
        <div><span id="target"></span><span id="asRoute"></span></div>
      </div>`;
    }
    const a = performanceSpecs(n),
      multiport = ["isp", "ix"].includes(n.kind);
    const max = n.kind === "link" ? capacity(n) : queueLimit(n);
    return `<div class="loadout" aria-label="稼働状況">
      <div class="occupancy">
        <span>${n.kind === "link" ? "通行中" : "処理・待機"} <b id="busy"></b></span>
        <div class="sockets" aria-hidden="true">${"<i></i>".repeat(max)}</div>
      </div>
      ${multiport ? `<div class="ports"><span>ポート</span><b>${game.neighbors(n).length} / ${portLimit(n)}</b></div>` : ""}
      <div class="interval"><span>${a.time}</span><b id="duration">${a.duration}<small> 秒</small></b></div>
    </div>`;
  }
  function open(n, p) {
    if (!n || s.ended) return;
    setTool("select");
    clearNotice();
    pick = n.id;
    board.select(pick);
    board.focusDst = null;
    anchor = mapAnchor(n, p);
    document.body.classList.add("inspecting");
    const action = n.kind === "santa" ? jobs(n) : n.kind === "home" ? routing(n) : "";
    panel.innerHTML = `<div id="inspectNote"></div>${identity(n)}${readout(n)}<div class="commandLine">${action}</div>
      <button data-act="close" class="close" aria-label="選択を解除">${icon("x")}</button>`;
    panel.hidden = false;
    putActions(n);
    signal = "";
    values();
    position(true);
    hud();
  }
  function brief() {
    const n = obj(),
      note = $("inspectNote");
    if (!note || !n || changeTo) return;
    let content = "";
    const btn = commands.querySelector("[data-act=upgrade]");
    if (n.kind !== "home" && btn && (btn.matches(":hover,:focus-visible") || signal === "upgrade")) {
      const cost = upgradeCost(n);
      content =
        `<b>強化</b>${performanceSpecs(n).title}` +
        (btn.disabled ? `<em>あと ${format(cost - s.points)} pt</em>` : "");
    } else if (n.nextJob) content = jobName(n.nextJob) + "に変更予約中　" + jobName(n.job) + "で取消";
    else if (n.job && !game.parent(n))
      content = n.kind === "home" ? "家から個人ISPへドラッグ" : "サンタから法人ISPへドラッグ";
    else if (n.kind === "isp")
      content = "ISP同士を直接つなぐか、同じIXへ線を引きます";
    else if (n.kind === "home" && game.parent(n) && !game.route(n))
      content = jobName(n.job) + "サンタへの経路がありません";
    else if (n.kind === "ix" && game.neighbors(n).filter((e) => e.rs).length < 2)
      content = "2社のISPからこのIXへ線を引きましょう";
    else if (n.kind === "link" && s.slowUntil > s.time) content = "大量通信　片道の所要時間 ×2";
    if (note.dataset.note !== content) {
      note.dataset.note = content;
      note.innerHTML = content;
    }
  }
  function values() {
    const n = obj();
    if (!n || panel.hidden) return;
    if (n.kind === "home") {
      const o = game.pending(n);
      const states = {
        waiting: !game.parent(n)
          ? "未接続"
          : o?.retryAt > s.time && !game.route(n)
            ? "経路なし"
            : "送信待ち",
        queued: "順番待ち",
        ready: "回線待ち",
        working: o && o.at === o.dst ? "製作中" : "転送中",
        travel: o?.gift ? "プレゼントを配送中" : "手紙を送信中",
      };
      setText("state", o ? states[o.phase] : "配達済み");
      $("state").classList.toggle("problematic", !!o?.late || o?.phase === "waiting");
      setText("elapsed", o ? Math.floor(o.age) + " 秒" : "");
      const route = o?.route.length ? o.route : game.route(n)?.route;
      const step = o?.step || 0;
      const at = game.nodes.get(o?.at || n.id);
      const edge = game.links.get(route?.[step]);
      const next = edge && game.nodes.get(Network.other(edge, at.id));
      setText("target", next ? "次は " + nodeName(next) : o && o.at === o.dst ? "サンタに到着" : "");
      setText("asRoute", route && next ? (step + 1) + " / " + route.length : "");
      const signature = route?.join("/");
      if (signature !== board.focusDst) {
        board.select(n.id);
        board.focusDst = signature;
      }
    } else {
      const line = n.kind === "link";
      const busy = line ? game.passengers(n).length : game.queue(n).length;
      const sockets = panel.querySelector(".sockets").children;
      setText("busy", busy + " / " + sockets.length);
      for (let i = 0; i < sockets.length; i++) sockets[i].classList.toggle("busy", i < busy);
      panel.querySelector(".occupancy").classList.toggle("full", busy >= sockets.length);
      const up = commands.querySelector("[data-act=upgrade]");
      if (up) up.disabled = !game.canPay(upgradeCost(n));
    }
    brief();
  }
  function confirmJob(job) {
    const n = obj();
    if (!n || n.kind !== "santa") return;
    changeTo = job;
    const affected = game.homes().filter((h) => h.job === n.job).length;
    const note = $("inspectNote");
    note.innerHTML = `<span>${jobName(n.job)} ${affected} 軒の受付が止まります</span>
      <button data-act="job-confirm">${icon("check")}${jobName(job)}に変更</button>
      <button data-act="job-cancel" aria-label="変更を取り消す">${icon("x")}</button>`;
    if (document.activeElement?.matches(":focus-visible"))
      note.querySelector("[data-act=job-cancel]").focus({ preventScroll: true });
  }
  function cancelJob() {
    if (!changeTo) return;
    changeTo = null;
    $("inspectNote").dataset.note = "pending";
    brief();
  }
  function locate() {
    if (!anchor) return;
    board.focusHome(anchor);
    position(true);
  }
  function hover(e) {
    const b = e.target.closest("[data-act]");
    if (!b || b.contains(e.relatedTarget)) return;
    const entering = e.type === "pointerover" || e.type === "focusin";
    signal = entering ? b.dataset.act : "";
    if (b.dataset.act === "remove" && !Dismantle.holding) {
      if (entering) Dismantle.preview(obj(), anchor);
      else Dismantle.clear();
    }
    brief();
  }
  for (const ev of ["pointerover", "pointerout", "focusin", "focusout"])
    commands.addEventListener(ev, hover);
  return {
    open,
    close,
    values,
    position,
    locate,
    confirmJob,
    cancelJob,
    get anchor() {
      return anchor;
    },
  };
})();

const Dismantle = (() => {
  const hint = $("salvage"),
    dial = $("holdDial"),
    sweep = dial.querySelector(".sweep");
  const commands = $("commands");
  const duration = 560;
  let subject = null,
    at = null,
    estimate = null,
    hold = null,
    marks = [],
    last = "";
  function status(html) {
    if (last === html) return;
    last = html;
    hint.hidden = !html;
    hint.innerHTML = html;
  }
  function idle() {
    status(tool === "erase" ? icon("eraser") + "設備・回線を長押しで撤去" : "");
  }
  function clear() {
    hold = subject = at = estimate = null;
    marks.forEach((el) => el.classList.remove("removing"));
    marks = [];
    dial.setAttribute("hidden", "");
    document.body.classList.remove("taking", "aiming");
    hint.classList.remove("away");
    idle();
  }
  function place() {
    if (!at || !estimate) return;
    const p = board.screen(at);
    const diameter =
      subject.kind === "link"
        ? clamp(board.scale * 46, 24, 46)
        : clamp(markSize(subject) * 2.18 + 16, 40, 260);
    hint.classList.toggle(
      "away",
      p.y + diameter / 2 > board.h - (pick ? 150 : 126) && Math.abs(p.x - board.w / 2) < 235,
    );
    Object.assign(dial.style, {
      left: p.x + "px",
      top: p.y + "px",
      width: diameter + "px",
      height: diameter + "px",
    });
    dial.removeAttribute("hidden");
  }
  function describe() {
    if (!estimate) return;
    const { refund, lines, lost, diverted } = estimate;
    const back = !s.sandbox && refund ? `<b>${icon("coin")}+${format(refund)}<small>pt</small></b>` : "";
    const risk = lost
      ? `<em>ロス ${lost} 件${s.sandbox ? "" : "　" + icon("heartfull") + "−" + lost * 3}</em>`
      : "";
    const reroute = diverted ? `<b class="divert">${icon("split")}迂回 ${diverted} 件</b>` : "";
    const cuts =
      subject.kind !== "link" && lines.length
        ? `<span class="cutLines">${icon("wire")}×${lines.length}</span>`
        : "";
    status(
      `<span>${icon("eraser")}${hold ? "離すと中止" : "長押しで撤去"}</span>${cuts}${back}${risk}${reroute}`,
    );
  }
  function preview(n, loc, force = false) {
    if (hold) return;
    if (!n) {
      if (subject) clear();
      return;
    }
    if (subject !== n || force) {
      clear();
      subject = n;
      estimate = game.removalPreview(n);
      if (!estimate) {
        if (n.kind === "home") status("子供の家は撤去できません");
        else if (n.managed) status("契約画面から回線を解約できます");
        else if (n.starter) status("最初の設備は撤去できません");
        return;
      }
      marks = estimate.lines.map((id) => $("line" + id)).filter(Boolean);
      if (n.kind !== "link") marks.push($("node" + n.id));
      for (const mark of marks) mark.classList.add("removing");
      document.body.classList.add("aiming");
      sweep.style.strokeDasharray = "0 1";
      describe();
    }
    if (estimate) {
      at = loc || mapAnchor(n);
      place();
    }
  }
  function refresh() {
    if (!subject || !estimate || hold) return;
    if (!game.canRemove(subject)) {
      clear();
      return;
    }
    if (speed && !modal) {
      estimate = game.removalPreview(subject);
      describe();
    }
    place();
  }
  function begin(n, loc, e) {
    if (hold || modal || s.ended) return;
    preview(n, loc, true);
    if (!estimate) return;
    hold = {
      start: performance.now(),
      n,
      revision: game.revision,
      key: e.type === "keydown" ? e.key : null,
      id: e.pointerId,
      origin: { x: e.clientX, y: e.clientY },
    };
    const strip = (pick ? $("panel") : $("dock")).getBoundingClientRect();
    hint.style.setProperty("--bar-width", Math.max(strip.width, Math.min(430, innerWidth - 16)) + "px");
    hint.style.setProperty("--bar-height", Math.max(55, strip.height) + "px");
    hint.style.setProperty("--bar-inset", Math.max(3, innerHeight - strip.bottom) + "px");
    document.body.classList.add("taking");
    describe();
    if (board.tween) {
      board.tween = null;
      board.queuedFit = true;
    }
  }
  function update(now) {
    if (!hold) return false;
    if (modal || s.ended || hold.revision !== game.revision || !game.canRemove(hold.n)) {
      clear();
      return false;
    }
    const ratio = clamp((now - hold.start) / duration, 0, 1);
    sweep.style.strokeDasharray = ratio + " 1";
    hint.style.setProperty("--taken", ratio * 100 + "%");
    if (ratio < 1) return false;
    const { n } = hold,
      refund = estimate.refund,
      where = at;
    clear();
    if (!game.remove(n)) return false;
    if (gesture) gesture = null;
    resetSelection();
    clearNotice();
    finish("", 0, true, "remove");
    if (refund && !s.ended) board.floatAt(where, "+" + format(refund) + " pt");
    handleEvents();
    return true;
  }
  function moved(e) {
    return (
      hold &&
      hold.id === e.pointerId &&
      Network.dist(hold.origin, { x: e.clientX, y: e.clientY }) > (e.pointerType === "touch" ? 14 : 9)
    );
  }
  function release(e) {
    if (!hold) return;
    if (hold.key ? e.type !== "keyup" || hold.key !== e.key : hold.id !== e.pointerId || e.type === "keyup")
      return;
    if (!["pointerup", "keyup"].includes(e.type) || moved(e)) {
      clear();
      return;
    }
    if (!update(performance.now())) {
      hold = null;
      sweep.style.strokeDasharray = "0 1";
      document.body.classList.remove("taking");
      describe();
    }
  }
  function keydown(e) {
    const button = e.target.closest?.("[data-act=remove]");
    const target = e.target.closest?.("[data-id]");
    if (!button && !(tool === "erase" && target)) return false;
    if (e.key !== "Enter" && e.code !== "Space") return false;
    e.preventDefault();
    if (e.repeat) return true;
    const id = Number(target?.dataset.id);
    const n = button ? obj() : game.nodes.get(id) || game.links.get(id);
    if (n) begin(n, button ? Inspection.anchor : mapAnchor(n), e);
    return true;
  }
  document.addEventListener("keyup", release);
  document.addEventListener("focusout", () => {
    if (hold?.key) clear();
  });
  $("map").addEventListener("focusin", (e) => {
    if (hold || tool !== "erase" || !e.target.matches(":focus-visible")) return;
    const id = Number(e.target.dataset.id);
    const n = game.nodes.get(id) || game.links.get(id);
    if (n) preview(n, mapAnchor(n));
  });
  $("map").addEventListener("focusout", () => {
    if (tool === "erase" && !hold) clear();
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (hold && (e.pointerId !== hold.id || e.button !== 0)) clear();
    },
    true,
  );
  commands.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-act=remove]");
    if (!b || modal || e.button !== 0 || !obj()) return;
    b.setPointerCapture(e.pointerId);
    begin(obj(), Inspection.anchor, e);
  });
  // A successful hold replaces the command bar before the finger comes up.
  // Suppress the compatibility click that would hit the newly exposed tool.
  commands.addEventListener(
    "touchstart",
    (e) => {
      if (e.cancelable && e.target.closest("[data-act=remove]")) e.preventDefault();
    },
    { passive: false },
  );
  commands.addEventListener("pointermove", (e) => {
    if (moved(e)) clear();
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    commands.addEventListener(event, release);
  commands.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (e.pointerType !== "touch") clear();
  });
  return {
    idle,
    begin,
    preview,
    refresh,
    release,
    moved,
    keydown,
    clear,
    update,
    place,
    get holding() {
      return hold;
    },
    get subject() {
      return subject;
    },
    get duration() {
      return duration;
    },
  };
})();
