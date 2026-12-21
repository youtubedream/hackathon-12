"use strict";
document.body.insertAdjacentHTML("afterbegin", ICONS);
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const {
  TECH,
  ROUTING,
  asName,
  COST,
  DT,
  name: jobName,
  upgradeCost,
  capacity,
  service,
  portLimit,
  queueLimit,
} = Network;
const tools = [
  ["select", "mouse-pointer-2", "選択", "設備や回線を選択して設定"],
  ["link", "wire", "回線", "2点を選択して接続　5 pt"],
  ["router", "routerfill", "ルーター", "ルーターを設置　40 pt"],
  ["santa", "santa", "サンタ", "専門を選択"],
  ["erase", "eraser", "撤去", "設備や回線を撤去"],
  ["security", "flask-conical", "研究", "技術ツリー"],
];
const key = "santa-network.v3";
let storageReady = true;
const memory = new Map();
function read(k, initial) {
  if (memory.has(k)) return JSON.parse(memory.get(k));
  try {
    return JSON.parse(localStorage.getItem(key + k)) ?? initial;
  } catch {
    return initial;
  }
}
function write(k, data) {
  const text = JSON.stringify(data);
  if (memory.get(k) === text) return;
  memory.set(k, text);
  try {
    localStorage.setItem(key + k, text);
  } catch {
    storageReady = false;
  }
}
const bank = (sandbox) => (sandbox ? ".sandbox" : ".game");
function restored(sandbox) {
  const data = read(bank(sandbox), null);
  if (data?.sandbox !== sandbox) return null;
  return Network.restore(data);
}
let best = read(".best", 0),
  sound = read(".sound", true) === true;
if (!Number.isSafeInteger(best) || best < 0) best = 0;
const mode = read(".mode", false) === true;
const saved = restored(mode);
let game = saved || Network.fresh(mode);
let s = game.s,
  board = new Board(game);
const previousSpeed = read(".speed", 1);
let speed = saved && !s.opening ? 0 : 1,
  prior = saved && !s.opening && [1, 2, 4].includes(previousSpeed) ? previousSpeed : 1,
  tool = "select",
  src = null,
  gesture = null,
  pick = 0,
  modal = "",
  timer;
let context, master;
const buffers = new Map(),
  playing = new Set(),
  playedAt = new Map();
let volume = clamp(Number(read(".volume", 0.38)) || 0, 0, 1);
function prepareAudio() {
  if (!sound || !window.AudioContext) return;
  try {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.connect(context.destination);
      master.gain.value = volume;
      for (const [id, clip] of Object.entries(SOUNDS)) {
        const bytes = Uint8Array.from(atob(clip.sample), (v) => v.charCodeAt(0));
        buffers.set(
          id,
          context.decodeAudioData(bytes.buffer).catch(() => null),
        );
      }
    }
    if (context.state === "suspended") context.resume().catch(() => {});
  } catch {
    // A device without Web Audio support can still play the full game.
  }
}
document.addEventListener("pointerdown", prepareAudio, { capture: true, passive: true });
document.addEventListener("keydown", prepareAudio, true);
function adjustSound() {
  if (sound) prepareAudio();
  if (master) master.gain.setTargetAtTime(sound ? volume : 0, context.currentTime, 0.012);
  write(".volume", volume);
  write(".sound", sound);
  if ($("volume")) {
    $("volume").value = Math.round((sound ? volume : 0) * 100);
    setText("loudness", $("volume").value + "%");
    const toggle = $("sound");
    toggle.innerHTML = icon(sound && volume ? "volume-2" : "volume-x");
    toggle.setAttribute("aria-label", sound && volume ? "消音" : "消音を解除");
  }
}
async function playSound(id) {
  if (!sound || !context || !volume || document.hidden) return;
  const now = performance.now();
  const wait = { pay: 22000, home: 1800, warn: 6000, tap: 75 }[id] || 95;
  if (now - (playedAt.get(id) ?? -Infinity) < wait || playing.size >= 4) return;
  playedAt.set(id, now);
  const buffer = await buffers.get(id);
  if (!buffer || !sound || document.hidden) return;
  const voice = context.createBufferSource(),
    gain = context.createGain();
  voice.buffer = buffer;
  gain.gain.value = SOUNDS[id].gain;
  voice.connect(gain);
  gain.connect(master);
  playing.add(voice);
  voice.onended = () => {
    voice.disconnect();
    gain.disconnect();
    playing.delete(voice);
  };
  voice.start();
}
function save() {
  write(bank(s.sandbox), { ...s, events: [] });
  write(".mode", s.sandbox);
  write(".speed", prior);
}
function clearNotice() {
  clearTimeout(timer);
  $("notice").replaceChildren();
}
function notice(text, error = false) {
  clearNotice();
  $("notice").className = error ? "error" : "";
  $("notice").innerHTML = icon(error ? "circle-alert" : "circle-check") + text;
  timer = setTimeout(() => $("notice").replaceChildren(), 2600);
}
const money = (n) => (s.sandbox ? "無料" : n + " pt");
const setText = (id, text) => {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
};

const atRisk = () => s.announced && s.risk >= s.security;
const advanced = () => game.unlocked("build");
const specialist = () => game.unlocked("specialization");
let shownPoints = null,
  goalKey = "",
  toolKey = "";
const format = (n) => n.toLocaleString("ja-JP");
function compact(n) {
  return n < 100000
    ? format(n)
    : n < 1e8
      ? format(Math.floor(n / 1000) / 10) + "万"
      : format(Math.floor(n / 1e7) / 10) + "億";
}
function updatePoints() {
  const next = s.points;
  $("income").hidden = !advanced() || s.sandbox;
  if (!$("income").hidden) setText("income", "+" + game.rate().toFixed(1) + " /秒");
  if (shownPoints === next) return;
  const value = document.querySelector(".wallet");
  if (shownPoints !== null && !s.sandbox && !reduced.matches) {
    const f = $("points");
    f.getAnimations().forEach((a) => a.cancel());
    f.animate([{ color: next > shownPoints ? "#008662" : "#de4434" }, { color: "#263944" }], {
      duration: 400,
    });
  }
  shownPoints = next;
  setText("points", s.sandbox ? "∞" : compact(next));
  value.classList.toggle("compact", next >= 1000);
  value.classList.toggle("overflow", next >= 10000);
  value.title = s.sandbox ? "サンドボックス" : format(next) + " pt　配送状況を表示";
  value.setAttribute("aria-label", s.sandbox ? "所持ポイント 無制限" : "所持ポイント " + next + " pt");
}
let shelf = false,
  chosen = "toy",
  changeTo = null;
function showShelf() {
  const open = !shelf;
  setTool("select");
  shelf = open;
  updateTools();
  if (open && document.activeElement?.matches(":focus-visible"))
    $("specialties").querySelector("button:not(:disabled)")?.focus();
}
function toolClicked(id) {
  if (id === "santa") {
    showShelf();
    return;
  }
  if (id === "security") {
    show("security");
    return;
  }
  setTool(id === tool ? "select" : id);
}
function updateTools() {
  const bar = $("tools"),
    dock = $("dock"),
    subs = $("specialties");
  dock.hidden = !advanced();
  if (dock.hidden) return;
  const signature = [s.sandbox, specialist(), chosen, tool === "santa"].join("/");
  if (signature !== toolKey) {
    toolKey = signature;
    bar.innerHTML = tools
      .map(([id, ic, label, desc], i) => {
        if (!specialist() && ["security", "santa"].includes(id)) return "";
        const cost = COST[id];
        const price = cost && !s.sandbox ? '<b class="price">' + cost + "</b>" : "";
        const badge = id === "santa" && tool === "santa" ? icon(chosen, "selected-job " + chosen) : "";
        return `<button class="tool" data-tool="${id}" aria-label="${label}${cost ? "　" + money(cost) : ""}" title="${desc}（${i + 1}）" ${id === "santa" ? 'aria-controls="specialties"' : ""}>
        <kbd>${i + 1}</kbd><span class="token">${icon(ic)}${badge}</span>
        ${price}<span class="label">${label}</span>
        ${id === "santa" ? icon("chevron-up", "fold") : ""}
      </button>`;
      })
      .join("");
    subs.innerHTML = ["toy", "game"]
      .map(
        (k) => `<button data-build="${k}" aria-label="${jobName(k)}サンタ　${money(COST.santa)}">
      <span class="portrait">${icon("santa")}${icon(k, "specialty " + k)}</span>
      <span>${jobName(k)}<small>${money(COST.santa)}</small></span>
    </button>`,
      )
      .join("");
  }
  for (const b of bar.querySelectorAll("button")) {
    const id = b.dataset.tool;
    const selected = shelf ? id === "santa" : id === tool;
    b.classList.toggle("active", selected);
    if (id !== "security") b.setAttribute("aria-pressed", selected);
    if (id === "santa") b.setAttribute("aria-expanded", shelf);
    if (id === "router") b.disabled = !game.canPay(COST.router);
    b.classList.toggle("short", !game.canPay(COST[id] || 0));
    if (id === "security") b.classList.toggle("warning", atRisk());
  }
  for (const b of subs.children) b.disabled = !game.canPay(COST.santa);
  subs.hidden = !shelf;
  document.body.classList.toggle("shelf", shelf);
  if (shelf) {
    const item = bar.querySelector('[data-tool="santa"]');
    subs.style.left = item.offsetLeft + item.offsetWidth / 2 + "px";
  }
}
function updateGoal() {
  const { remaining, done, total, n } = game.growth();
  const delay = remaining === 0 && s.nextHome > s.time ? Math.ceil(s.nextHome - s.time) : 0;
  const key = [done, total, delay, n].join("/");
  if (goalKey === key) return;
  if (goalKey && +goalKey.split("/")[3] < n && !reduced.matches) {
    $("growth").animate([{ scale: 1 }, { scale: 1.11, color: "#f04b41", offset: 0.26 }, { scale: 1 }], {
      duration: 620,
    });
  }
  goalKey = key;
  $("growth").classList.toggle("scheduled", remaining === 0);
  setText("goaltext", remaining === 0 ? "新しい家まで" : "次の家まで");
  $("ticks").classList.toggle("continuous", total > 11);
  $("ticks").innerHTML =
    total > 11
      ? `<i><em style="width:${(100 * done) / total}%"></em></i>`
      : Array.from({ length: total }, (_, i) => `<i class="${i < done ? "on" : ""}"></i>`).join("");
  setText("done", remaining === 0 ? delay : done);
  setText("total", remaining === 0 ? "秒" : total);
  $("growth").setAttribute(
    "aria-label",
    remaining === 0 ? "次の家まであと" + delay + "秒" : "次の家まであと" + remaining + "件",
  );
}
function hud() {
  updatePoints();
  setText("score", compact(s.delivered));
  setText("rep", s.sandbox ? "—" : s.rep);
  setText("level", s.security);
  $("deliveries").setAttribute("aria-label", "配達数 " + s.delivered);
  $("reputation").setAttribute("aria-label", s.sandbox ? "評判の制限なし" : "評判 " + s.rep);
  $("security").setAttribute("aria-label", "セキュリティ Lv. " + s.security);
  $("security").hidden = s.security === 0 && !atRisk();

  $("rep").classList.toggle("low", s.rep <= 30);
  document.body.classList.toggle("opening", s.opening);
  document.body.classList.toggle("advanced", advanced());
  const current = s.ended || modal ? 0 : speed;
  document.body.classList.toggle("paused", !current);
  const toggle = $("toggle"),
    pace = $("pace");
  if (toggle.dataset.play !== String(!!current)) {
    toggle.dataset.play = String(!!current);
    toggle.innerHTML = icon(current ? "stop" : "playfull");
    toggle.title = (current ? "一時停止" : "再生") + "（Space）";
    toggle.setAttribute("aria-label", current ? "一時停止" : "再生");
  }
  if (pace.dataset.factor !== String(prior)) {
    pace.dataset.factor = String(prior);
    pace.innerHTML = prior + "<span>×</span>";
    pace.classList.toggle("fast", prior > 1);
    pace.setAttribute("aria-label", "ゲーム速度 " + prior + "倍");
  }
  setText(
    "modeTag",
    [s.sandbox ? "サンドボックス" : "", !current && !modal && !s.ended ? "一時停止中" : ""]
      .filter(Boolean)
      .join("　"),
  );
  updateGoal();
  updateTools();
  const hint = $("hint");
  const instruction =
    s.opening && !pick && !modal
      ? src?.kind === "home"
        ? "ルーターを選択"
        : src?.kind === "router"
          ? "子供の家を選択"
          : "子供の家からルーターへドラッグ"
      : "";
  setText("hint", instruction);
  const risk = $("risk");
  risk.hidden = !atRisk() || !!modal || !!pick || shelf || tool !== "select";
  if (!risk.hidden) {
    const label = TECH[s.risk][0] + "　" + Math.ceil(s.nextRisk - s.time) + "秒";
    if (risk.dataset.label !== label) {
      risk.dataset.label = label;
      risk.innerHTML = icon("shield-alert") + label;
    }
  }
  const areaButton = $("areaMap");
  areaButton.hidden = s.regions === 1;
  if (s.regions > 1) {
    const blocked =
      game.homes().filter((h) => !game.parent(h)).length +
      s.orders.filter((o) => o.phase === "waiting" && o.retryAt > 0 && game.parent(game.nodes.get(o.home)))
        .length;
    areaButton.classList.toggle("issue", blocked > 0);
    areaButton.dataset.count = blocked;
    areaButton.title = blocked ? "経路のない家が " + blocked + " 軒あります（M）" : "地域マップ（M）";
  }
}
function changeSpeed(v) {
  if (s.ended || modal) return;
  if (v) prior = v;
  speed = v;
  hud();
}
function resetSelection() {
  pick = 0;
  src = null;
  board.select(0);
  board.clearPreview();
  $("panel").hidden = true;
}
function setTool(v) {
  shelf = false;
  resetSelection();
  tool = v;
  board.svg.dataset.tool = v;

  hud();
}
function finish(message, id = 0, redraw = true, clip = "improve") {
  if (redraw) {
    board.redraw(id);
    if (src || gesture) board.queuedFit = true;
    else if ((id && game.nodes.has(id)) || !id) board.follow();
  }
  if (message) notice(message);
  playSound(clip);
  hud();
  save();
}
function handleEvents() {
  for (const e of s.events) {
    if (e.type === "delivered") {
      if (s.regions < 3 || board.zoom > 1.4 || s.delivered % 8 === 0)
        board.float(e.id, s.sandbox ? "✓" : "+" + Network.REWARD);
      if (s.delivered === 1 || s.delivered % 100 === 0) playSound("pay");
      if (!s.sandbox && s.started && s.delivered > best) {
        best = s.delivered;
        write(".best", best);
      }
    } else if (e.type === "changed") {
      board.redraw(e.id);
      notice("サンタの専門を変更しました");
      if (pick && obj()) inspect(obj());
    } else if (e.type === "home") {
      board.redraw(e.id);
      if (!gesture && !src && !pick && !shelf && !paletteDrag && tool === "select") board.follow();
      else board.queuedFit = true;

      playSound("home");
    } else if (e.type === "recovered") {
      board.float(e.id, "迂回");
    } else if (e.type === "loss" || e.type === "late") {
      board.float(e.id, e.type === "late" ? "遅延" : "ロス", true);
      if (e.type === "late") playSound("warn");
    } else if (e.type === "warning") playSound("warn");
    else if (e.type === "incident") {
      notice(e.text, true);
      playSound("warn");
    }
  }
  s.events.length = 0;
  hud();
  if (s.ended && modal !== "over") {
    save();
    show("over");
  }
}
function stopGesture() {
  cancelPalette();
  pointers.clear();
  gesture = null;
  pinch = null;
  board.svg.classList.remove("panning");
  board.clearPreview();
}
function run() {
  setTool("select");
  if (s.ended) show("over");
  let prev = performance.now(),
    debt = 0,
    poll = 0;
  function draw(now) {
    const elapsed = Math.min(0.25, (now - prev) / 1000);
    prev = now;
    if (board.queuedFit && !gesture && !src && !pick && !shelf && !paletteDrag && tool === "select") {
      board.queuedFit = false;
      board.follow();
    }
    if (!document.hidden && !modal && gesture?.moved && gesture.start) scrollWire(now, elapsed);
    const moving = board.animate(now);
    if (!modal && !s.ended && !s.opening && speed && !document.hidden) {
      debt += elapsed * speed;
      while (debt >= DT) {
        game.tick();
        debt -= DT;
      }
      if (s.events.length || s.ended) handleEvents();
      board.draw(debt);
    } else if (moving) board.draw(debt);
    if (now - poll > 220) {
      hud();
      if (pick) panelValues();
      poll = now;
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  function syncViewport() {
    const rect = board.svg.getBoundingClientRect();
    if (!rect.width || !rect.height || (rect.width === board.w && rect.height === board.h)) return;
    stopGesture();
    board.resize();
    updateTools();
    if (modal === "areas") show("areas");
  }
  window.addEventListener("resize", syncViewport);
  window.addEventListener("pageshow", syncViewport);
  if (window.ResizeObserver) new ResizeObserver(syncViewport).observe(board.svg);
  window.addEventListener("blur", stopGesture);
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopGesture();
      save();
    } else {
      syncViewport();
      prev = performance.now();
    }
  });
  setInterval(save, 5000);
}

const row = (label, val) => `<div class="row"><span>${label}</span><b>${val}</b></div>`;
const button = (id, label, cls = "secondary", disabled = false) =>
  `<button class="${cls}" data-act="${id}" ${disabled ? "disabled" : ""}>${label}</button>`;
const title = (ic, text, closable = true) =>
  `<h2 id="${modal ? "modal" : "panel"}-title">${icon(ic)}${text}${closable ? `<button data-act="close" class="close" aria-label="閉じる">${icon("x")}</button>` : ""}</h2>`;
const statusItem = (label, id) => row(label, '<span id="' + id + '"></span>');
const obj = () => game.nodes.get(pick) || game.links.get(pick);
const options = (n, job) =>
  `<div class="row"><span>${icon(job, job)} ${jobName(job)}</span><select data-policy="${job}" aria-label="${jobName(job)}の転送先"><option value="0">自動</option>${s.nodes
    .filter((t) => t.kind === "santa" && t.job === job)
    .map(
      (t) =>
        `<option value="${t.id}" ${n.policy[job] === t.id ? "selected" : ""}>サンタ ${t.id} · ${n.region === t.region ? game.address(t) : asName(t.region)}</option>`,
    )
    .join("")}</select></div>`;
function jobs(current) {
  return `<div class="jobs">${["toy", "game"].map((k) => `<button data-job="${k}" class="${k} ${k === current ? "active" : ""}" aria-pressed="${k === current}">${icon(k)}${jobName(k)}</button>`).join("")}</div>`;
}
const coinTag = (value) =>
  s.sandbox ? "無料" : `<span class="costTag">${icon("coin")}${format(value)}<small>pt</small></span>`;
function upgradeOffer(n) {
  if (n.level === 3) return `<div class="maximum">${icon("circle-check")} 最大レベル</div>`;
  const up = { ...n, level: n.level + 1 };
  const parts =
    n.kind === "link"
      ? [
          ["同時通行", capacity(n), capacity(up), "件"],
          ["片道", game.travelTime(n).toFixed(2), game.travelTime(up).toFixed(2), "秒"],
        ]
      : n.kind === "router"
        ? [
            ["ポート", portLimit(n), portLimit(up), "口"],
            ["転送", service(n).toFixed(2), service(up).toFixed(2), "秒"],
          ]
        : [
            ["処理・待機", queueLimit(n), queueLimit(up), "件"],
            ["製作", service(n).toFixed(2), service(up).toFixed(2), "秒"],
          ];
  return `<div class="upgrade-block">
    <div class="upgrade-specs">${parts.map(([label, a, b, unit]) => `<span>${label}<b>${a}${icon("arrow-right")}<strong>${b}</strong><small>${unit}</small></b></span>`).join("")}</div>
    ${button("upgrade", icon("chevrons-up") + "強化" + coinTag(upgradeCost(n)), "primary upgrade", !game.canPay(upgradeCost(n)))}
    <div class="shortfall" id="shortfall"></div>
  </div>`;
}
function panelValues() {
  const n = obj();
  if (!n) return;
  if (n.kind === "home") {
    const o = game.pending(n);
    const states = {
      waiting: !game.parent(n) ? "未接続" : o?.retryAt > s.time && !game.route(n) ? "経路なし" : "送信待ち",
      queued: "順番待ち",
      ready: "回線待ち",
      working: o && o.at === o.dst ? "製作中" : "転送中",
      travel: o?.gift ? "プレゼントを配送中" : "手紙を送信中",
    };
    setText("state", o ? states[o.phase] : "配達済み");
    $("state").classList.toggle("toy", o?.phase === "waiting" || o?.late);
    setText("elapsed", o ? Math.floor(o.age) + " 秒" : "—");
    setText("target", o?.dst ? "サンタ " + o.dst : "—");
    if ($("asRoute")) {
      const route = o?.route.length ? (o.gift ? o.route.slice().reverse() : o.route) : game.route(n)?.route;
      setText("asRoute", route ? game.asPath(n, route).map(asName).join(" → ") : "経路なし");
    }
    if (o?.route.length && o.dst !== board.focusDst) {
      board.select(n.id);
      board.focusDst = o.dst;
    }
  } else {
    const busy = n.kind === "link" ? game.passengers(n).length : game.queue(n).length;
    const capacityNow = n.kind === "link" ? capacity(n) : queueLimit(n);
    setText("busy", busy + " / " + capacityNow);
    $("busy").classList.toggle("toy", busy >= capacityNow);
    const up = $("panel").querySelector("[data-act=upgrade]");
    if (up) {
      const cost = upgradeCost(n);
      up.disabled = !game.canPay(cost);
      setText("shortfall", up.disabled ? "あと " + format(cost - s.points) + " pt" : "");
    }
  }
}
function inspect(n) {
  setTool("select");
  pick = n.id;
  board.select(pick);
  board.focusDst = null;
  const link = n.kind === "link",
    home = n.kind === "home",
    santa = n.kind === "santa";
  const anchor = link ? point(game.nodes.get(n.a), game.nodes.get(n.b), 0.5) : n;
  const panel = $("panel");
  panel.classList.toggle("left", board.screen(anchor).x > board.w * 0.52);
  const label = link ? "配送回線" : home ? "子供の家 " + n.id : nodeName(n);
  const glyph = link ? "wire" : home ? n.job : santa ? "santa" : "routerfill";
  let content = title(glyph, label);
  if (!link && s.regions > 1) content += row("地域", asName(n.region));
  if (home) {
    content +=
      row("希望", icon(n.job, n.job) + " " + jobName(n.job)) +
      statusItem("配送状況", "state") +
      statusItem("経過時間", "elapsed") +
      statusItem("配送元", "target");
    if (s.regions > 1) content += statusItem("経由地域", "asRoute");
    const parent = game.parent(n);
    if (parent) {
      if (!game.route(n))
        content += `<p class="sub problem">${icon("unplug")} ${jobName(n.job)}サンタまでの経路と、ルーターの転送先を確認してください。</p>`;
      content += `<div class="section stack">${button("from", icon("wire") + "つなぎ替える")}${button("ingress", icon("routerfill") + "ルーター " + parent.id + " を見る")}${button("access", icon("wire") + "接続回線を見る")}</div>`;
    } else content += button("from", icon("wire") + "ここから接続");
  } else {
    if (link) {
      const ends = [game.nodes.get(n.a), game.nodes.get(n.b)];
      const type = game.peering(n)
        ? "地域間接続"
        : ends.some((t) => t.kind === "santa")
          ? "LAN"
          : ends.some((t) => t.kind === "home")
            ? "アクセス回線"
            : "ルーター間";
      content +=
        `<p class="ends">${ends.map(nodeName).join(" ↔ ")}</p>` +
        row(type, "Lv. " + (n.level + 1)) +
        statusItem("回線使用数", "busy");
      if (game.peering(n)) content += row("地域", ends.map((t) => asName(t.region)).join(" ↔ "));
      if (s.slowUntil > s.time)
        content += `<p class="problem sub">大量通信のため片道の所要時間が通常の2倍です。</p>`;
    } else {
      content += row(
        santa ? "プライベート IP" : "接続ポート",
        santa ? game.address(n) : game.neighbors(n).length + " / " + portLimit(n),
      );
      content += row("レベル", n.level + 1) + statusItem("処理・待機", "busy");
    }
    if (!s.opening && n.level < 3) content += upgradeOffer(n);
    else {
      content += row(
        link ? "片道" : santa ? "製作時間" : "転送時間",
        (link ? game.travelTime(n) : service(n)).toFixed(2) + " 秒",
      );
      if (n.level === 3) content += upgradeOffer(n);
    }
    if (santa && specialist()) {
      const only = !s.nodes.some(
        (t) => t !== n && t.kind === "santa" && (t.nextJob || t.job) === n.job && game.parent(t),
      );
      content += `<div class="section"><h3>専門を変更</h3>${jobs(n.nextJob || n.job)}
        <p class="sub">${n.nextJob ? jobName(n.nextJob) + "に変更予約中。元の専門を選ぶと取り消せます。" : only ? "切り替えると、ほかに" + jobName(n.job) + "を作れるサンタがいません。" : "受注済みの手紙を処理してから切り替えます。"}</p></div>`;
    } else if (!link && specialist()) {
      content += `<div class="section"><h3>手紙の転送先</h3>${options(n, "toy")}${options(n, "game")}<p class="sub">自動では${s.routing ? "混雑と距離" : "距離とサンタの負荷"}で決めます。次の手紙から反映します。</p></div>`;
    }
    let actions = "";
    if (!link && game.neighbors(n).length < portLimit(n))
      actions += button("from", icon("wire") + "ここから接続");
    if (santa && game.parent(n)) actions += button("access", icon("wire") + "接続回線を見る");
    if (!n.starter && !s.opening) actions += button("remove", icon("trash-2") + "撤去する", "danger");
    if (actions) content += `<div class="section stack">${actions}</div>`;
  }
  panel.innerHTML = content;
  panel.hidden = false;
  panel.scrollTop = 0;
  panelValues();
  hud();
}

function stats(over = false) {
  const homes = game.homes(),
    connected = homes.filter((n) => game.parent(n)).length;
  const byJob = (key) => homes.filter((n) => n.job === key).length;
  const gap = game.growth().remaining;
  const playing = over ? "今回の配達" : "配達成功";
  const next = gap ? "あと " + format(gap) + " 件" : Math.max(0, Math.ceil(s.nextHome - s.time)) + " 秒後";
  return `<div class="record">
      <div><small>${playing}</small><div class="big">${icon("giftfull")}${format(s.delivered)} <small>件</small></div></div>
      <div class="best"><small>最高記録</small><b>${format(s.sandbox ? best : Math.max(best, s.delivered))} 件</b></div>
    </div>
    <div class="health">
      <span>${icon("heartfull")} 評判</span>
      <div><i style="width:${clamp(s.rep, 0, 100)}%"></i></div>
      <b>${s.sandbox ? "—" : s.rep}</b>
    </div>
    ${over ? `<p class="problem">最後の原因　${s.lastPenalty?.cause || "評判低下"}　−${s.lastPenalty?.amount || 0}</p>` : ""}
    <div class="metrics-list">
      ${row("接続済みの家", connected + " / " + homes.length + " 軒")}
      ${s.regions > 1 ? row("地域 / 地域間接続", s.regions + " / " + s.links.filter((e) => game.peering(e)).length) : ""}
      ${s.routing >= 4 ? row("迂回成功", format(s.recovered) + " 件") : ""}
      ${row("希望別の軒数", icon("toy", "toy") + " " + byJob("toy") + "　" + icon("game", "game") + " " + byJob("game"))}
      ${!over ? row("次の家まで", next) : ""}
      ${row("送信した手紙", format(s.requests) + " 通")}
      ${s.sandbox ? "" : row("配達収入（直近30秒）", "+" + game.rate().toFixed(1) + " pt / 秒")}
      ${row("遅延 / パケットロス", format(s.late) + " 件 / " + format(s.lost) + " 件")}
      ${s.sandbox ? "" : row("被害 / 防御成功", format(s.incidents) + " 件 / " + format(s.blocked) + " 件")}
    </div>`;
}
const branches = {
  routing: { title: "経路制御", items: ROUTING },
  security: { title: "セキュリティ", items: TECH },
};
let studied = "security-0";
function nextTopic() {
  if (atRisk()) return "security-" + s.risk;
  const branch = s.security < TECH.length ? "security" : "routing";
  return branch + "-" + Math.min(s[branch], branches[branch].items.length - 1);
}
function topicInfo() {
  if (studied === "ip") {
    return `<div class="detailCopy"><h3>IP 通信</h3><p>家の手紙をルーターが受け取り、希望品を作れるサンタに転送します。地域同士はルーターで接続します。</p></div><span class="built">${icon("check")}導入済み</span>`;
  }
  const [branch, num] = studied.split("-"),
    i = Number(num);
  const tree = branches[branch],
    level = s[branch];
  const [name, year, cost, desc] = tree.items[i];
  const learned = i < level,
    locked = i > level;
  const effect =
    branch === "security"
      ? desc +
        "を防ぎます。配達10件以降の需要係数が ×" +
        (1 + i * 0.2).toFixed(1) +
        " から ×" +
        (1 + (i + 1) * 0.2).toFixed(1) +
        " に上がります。"
      : desc;
  const action = learned
    ? `<span class="built">${icon("check")}導入済み</span>`
    : locked
      ? `<span class="requires">${icon("lock")}先に ${tree.items[i - 1][0]} を導入</span>`
      : button(
          "buy",
          game.canPay(cost) ? "導入する " + coinTag(cost) : "あと " + format(cost - s.points) + " pt",
          "primary acquire",
          !game.canPay(cost),
        );
  return `<div class="detailCopy"><h3>${name}<small>${year} 年</small>${!s.sandbox ? "<small>" + cost + " pt</small>" : ""}</h3><p>${effect}</p></div>${action}`;
}
function chooseTech(topic) {
  if (modal !== "security") return;
  studied = topic;
  for (const el of $("modal").querySelectorAll("[data-tech]"))
    el.setAttribute("aria-pressed", el.dataset.tech === topic);
  $("techInfo").innerHTML = topicInfo();
}
function techTree() {
  const node = (branch, i) => {
    const [label, , cost, , glyph] = branches[branch].items[i];
    const learned = i < s[branch],
      locked = i > s[branch];
    const status = learned
      ? "導入済み"
      : locked
        ? "未解放"
        : game.canPay(cost)
          ? "導入可能"
          : "ポイント不足";
    const key = branch + "-" + i;
    return `<button class="techNode ${learned ? "known" : locked ? "future" : "ready"}" data-tech="${key}" aria-pressed="${studied === key}" style="--column:${i + 2};--row:${branch === "routing" ? 1 : 2}" aria-label="${label}　${status}　${money(cost)}">
      <span class="techIcon">${icon(glyph)}${learned ? icon("check", "seal") : locked ? icon("lock", "seal") : ""}</span>
      <span class="techName">${label}</span>
      ${learned || locked || s.sandbox ? "" : `<span class="techCost ${game.canPay(cost) ? "" : "unfunded"}">${icon("coin")}${cost}</span>`}
    </button>`;
  };
  const rail = (vertical) => {
    const point = (x, y) => (vertical ? [y, x] : [x, y]);
    const line = (d, cls) =>
      `<path d="${d}" class="${cls}" fill="none" vector-effect="non-scaling-stroke"/>`;
    const paths = Object.entries(branches)
      .map(([k, { items }], row) => {
        const y = 50 + 100 * row;
        return items
          .map((_, i) => {
            const prev = 50 + 100 * i;
            const shape = i
              ? `M${point(prev, y)} L${point(prev + 100, y)}`
              : `M${point(50, 100)} L${point(81, 100)} L${point(113, y)} L${point(150, y)}`;
            return line(shape, i < s[k] ? "known" : i === s[k] ? "open" : "");
          })
          .join("");
      })
      .join("");
    return `<svg class="railDiagram ${vertical ? "vertical" : "horizontal"}" aria-hidden="true" viewBox="0 0 ${vertical ? "200 600" : "600 200"}" preserveAspectRatio="none">${paths}</svg>`;
  };
  return `<div class="studyHead">${title("flask-conical", "技術ツリー", false)}<div class="researchBalance">${icon("coin")}${s.sandbox ? "∞" : format(s.points)}<small>pt</small></div>
    <button data-act="close" aria-label="閉じる" class="close">${icon("x")}</button></div>
    <div class="trackLabels">${Object.entries(branches)
      .map(
        ([k, { title, items }]) =>
          `<span>${icon(k === "routing" ? "route" : "shield")}${title}<b>${s[k]} / ${items.length}</b></span>`,
      )
      .join("")}</div>
    <div class="techScroller"><div id="techGrid">${rail(false)}${rail(true)}
      <button class="techNode origin known" aria-label="IP 通信　導入済み" aria-pressed="${studied === "ip"}" data-tech="ip"><span class="techIcon">${icon("globe")}</span><span class="techName">IP</span></button>
      ${Object.entries(branches)
        .map(([k, { items }]) => items.map((_, i) => node(k, i)).join(""))
        .join("")}
    </div></div>
    <div id="techInfo" aria-live="polite">${topicInfo()}</div>`;
}
function areaOverview() {
  const areas = game.areas().map((a) => ({ ...a, ...board.local(a) }));
  const xs = [...new Set(areas.map((a) => a.x))].sort((a, b) => a - b);
  const ys = [...new Set(areas.map((a) => a.y))].sort((a, b) => a - b);
  for (const a of areas) {
    a.cx = ((xs.indexOf(a.x) + 0.5) / xs.length) * 100;
    a.cy = ((ys.indexOf(a.y) + 0.5) / ys.length) * 100;
  }
  const lines = s.links
    .filter((e) => game.peering(e))
    .map((e) => {
      const a = areas[game.nodes.get(e.a).region],
        b = areas[game.nodes.get(e.b).region];
      return `<line x1="${a.cx}%" y1="${a.cy}%" x2="${b.cx}%" y2="${b.cy}%"/>`;
    });
  const marks = areas.map((a) => {
    const local = s.nodes.filter((n) => n.region === a.index);
    const homes = local.filter((n) => n.kind === "home");
    const online = homes.filter((h) => game.route(h)).length;
    return `<button data-area="${a.index}" class="area ${online < homes.length ? "issue" : ""}" style="left:${a.cx}%;top:${a.cy}%"><strong>${asName(a.index)}</strong><i>${icon("network")}</i><span>${icon("house")}${online} / ${homes.length}</span></button>`;
  });
  return (
    title("map", "地域マップ") +
    `<p class="sub">配送できる家 / 地域の家　　地域を選ぶと拡大します。</p>
    <div class="overviewScroll"><div class="overview" style="--cols:${xs.length};--rows:${ys.length}">
    <svg width="100%" height="100%" aria-hidden="true">${lines.join("")}</svg>${marks.join("")}</div></div>
    ${button("overview", "全体に戻る", "secondary")}`
  );
}
function settings() {
  const alt = read(bank(!s.sandbox), null);
  const mode = s.sandbox ? "通常モード" : "サンドボックス";
  return `<h2 class="sr" id="modal-title">メニュー</h2><button data-act="close" aria-label="閉じる" class="close">${icon("x")}</button>
    <div class="pauseMenu">
      ${button("close", "ゲームに戻る", "continue")}
      ${button("stats", "配送状況")}
      ${button("help", "遊び方")}
      ${button("switch", mode + (alt ? "に戻る" : ""))}
      ${button("new", "最初から")}
      <div class="soundLine">
        <button id="sound" data-act="sound" aria-label="${sound && volume ? "消音" : "消音を解除"}">${icon(sound && volume ? "volume-2" : "volume-x")}</button>
        <label for="volume">効果音</label><input id="volume" type="range" min="0" max="100" step="1" value="${Math.round((sound ? volume : 0) * 100)}"><output id="loudness" for="volume">${Math.round((sound ? volume : 0) * 100)}%</output>
      </div>
      ${button("credits", "参考作品・素材", "creditLink")}
      ${storageReady ? "" : '<p class="problem">保存領域が使えません。閉じると進行状況が失われます。</p>'}
    </div>`;
}
const helpTopics = [
  [
    "wire",
    "家からルーターへ",
    "家からルーターにドラッグ。順にタップしてもつながります。接続済みの家から別のルーターへドラッグでつなぎ替え。クマはおもちゃ、コントローラーはゲーム機です。",
  ],
  [
    "mail",
    "手紙とプレゼント",
    "家ごとに手紙を1通ずつ送り、プレゼントが戻ると10 pt。合計3件、6件、10件で次の家が現れます。",
  ],
  [
    "santa",
    "サンタを増やす",
    "6件配達したら、下の「サンタ」で専門を選んで地図に設置。直接ドラッグでも置けます。サンタの家は近くのルーターの LAN につなぎます。専門は設置後も変更できます。",
  ],
  [
    "routerfill",
    "混雑を解消する",
    "点は待ち列、外周は作業の進み具合です。設備や回線を押して強化できます。ルーターでは希望品別の転送先を指定できます。",
  ],
  [
    "map",
    "地域をつなぐ",
    "9軒目からは別の地域（AS）が加わります。新しい地域にもルーターを置き、地域間はルーター同士で接続します。青緑の二重線が地域間の回線です。",
  ],
  [
    "flask-conical",
    "経路制御とセキュリティ",
    "研究の経路制御で混雑を避けたり、複数の地域を経由できるようになります。防御を固めると評判を守り、家が早く増えます。",
  ],
  [
    "heartfull",
    "評判を守る",
    "35秒で遅延（−4）、62秒でタイムアウト。ロスは−3、障害は−8〜16。評判が0で終了です。サンドボックスは予算と評判が無制限で、通常モードと別に保存します。",
  ],
];
function help() {
  return (
    title("circle-help", "遊び方") +
    helpTopics
      .map(([ic, h, p]) => `<div class="helpRow">${icon(ic)}<div><h3>${h}</h3><p>${p}</p></div></div>`)
      .join("") +
    `<p class="sub section">Space で一時停止、数字 1〜6 で道具を選択。Shift で連続設置。Q、Esc、右クリックで解除。余白で移動、ホイール・ピンチで拡大。0 で全体、M で地域、P で配送状況を表示します。拡大中は回線を端まで引いて少し待つと地図が動きます。配達待ちの家を選ぶと、その家に移動します。</p>`
  );
}
let menuChild = false;
function show(type) {
  stopGesture();
  const previous = modal;
  menuChild = modal === "settings" && ["stats", "help", "credits", "confirm"].includes(type);
  modal = type;

  clearNotice();
  const el = $("modal");
  let html = "";
  if (type === "help") {
    html = help();
  } else if (type === "areas") {
    html = areaOverview();
  } else if (type === "security") {
    if (previous !== "security") studied = nextTopic();
    html = techTree();
  } else if (type === "stats") {
    html = Reports.render(game, title("chart-no-axes-column", "配送状況", false), stats());
  } else if (type === "settings") {
    html = settings();
  } else if (type === "credits") {
    const licensePanel =
      $("bundledLicenses")?.innerHTML ||
      '<a href="CREDITS.md" target="_blank" rel="noopener">配布元とライセンス一覧</a>';
    html =
      title("info", "参考作品・素材") +
      `<p>GUI の参考作品は Mini Metro、Factorio、Upload Labs、Revolution Idle、shapez 2、Mindustry、Nodebuster、Civilization VI などです。</p>
      ${$("guiReferences")?.innerHTML || '<a href="GUI-SOURCES.md" target="_blank" rel="noopener">操作別の参考場面</a>'}
      <p>サンタとコインは Twitter ほか Twemoji contributors の <a href="https://github.com/jdecked/twemoji" target="_blank" rel="noopener">Twemoji</a>（CC BY 4.0）を加工しました。子供の家は <a href="https://openmoji.org/" target="_blank" rel="noopener">OpenMoji</a> contributors（CC BY-SA 4.0）の配色と線幅を調整し、同条件で提供します。</p><p>Lucide（ISC・MIT）、Material Design Icons（Pictogrammers Free License）、Outfit、M PLUS Rounded 1c（SIL OFL 1.1）。効果音は Wyzowl SFX Kit（CC0 1.0）を加工しました。</p><div class="section">${licensePanel}</div>`;
  } else if (type === "over") {
    html =
      title("gift", "配送終了", false) +
      stats(true) +
      `<div class="section">${button("retry", "もう一度遊ぶ", "primary")}</div>`;
  } else if (type === "confirm") {
    html =
      title("rotate-ccw", s.sandbox ? "サンドボックスをやり直す" : "新しい配送を開始") +
      `<p>現在の配送網と進行状況はリセットされます。最高記録は残ります。</p><div class="section stack">${button("retry", "開始する", "primary")}${button("close", "キャンセル")}</div>`;
  } else if (type === "change") {
    const n = obj();
    const count = game.homes().filter((h) => h.job === n.job).length;
    html =
      title("santa", "専門の変更") +
      `<p>${jobName(n.job)}サンタがいなくなり、${count}軒の新しい注文が止まります。受け付けた手紙の処理後に、${jobName(changeTo)}サンタに変更しますか？</p><div class="section stack">${button("job-confirm", "専門を変更", "primary")}${button("close", "キャンセル")}</div>`;
  } else if (type === "remove") {
    const n = obj(),
      links = n.kind === "link" ? [n] : game.neighbors(n);
    const affected = s.orders.filter((o) => o.route.some((id) => links.some((e) => e.id === id))).length;
    let lost = affected;
    if (affected && s.routing >= 4) {
      const copy = new Network.Game(JSON.parse(JSON.stringify(s)));
      copy.remove(copy.nodes.get(n.id) || copy.links.get(n.id));
      lost = copy.s.lost - s.lost;
    }
    html =
      title("eraser", (n.kind === "link" ? "回線" : nodeName(n)) + "を撤去") +
      `<p>${n.kind !== "link" ? "接続する回線もすべて撤去します。" : ""}${lost ? "配送中の " + lost + " 件がロスになり、再送されます。" : affected ? "配送中の " + affected + " 件は別の経路で迂回します。" : "この設備を撤去しますか？"}</p>` +
      (s.sandbox ? "" : row("返金額", game.refund(n) + " pt")) +
      `<div class="section stack">${button("delete", "撤去する", "danger")}${button("close", "キャンセル")}</div>`;
  }
  el.dataset.view = type;
  el.innerHTML = html;
  el.scrollTop = 0;
  if (!el.open) el.showModal();
  const focus =
    type === "security"
      ? el.querySelector('[aria-pressed="true"]')
      : type === "settings"
        ? el.querySelector(".continue")
        : el.querySelector(".close,button");
  focus?.focus({ preventScroll: true });
  if (type === "security") focus?.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (type === "areas") {
    const gap = el.querySelector(".area.issue");
    gap?.scrollIntoView({ block: "center", inline: "center" });
  }
  hud();
}
function closeModal() {
  if (s.ended) return;
  if (menuChild) {
    show("settings");
    return;
  }
  if (modal === "remove" && tool === "erase") resetSelection();
  $("modal").close();
  modal = "";
  hud();
}
function restart(sandbox, resume = false) {
  if (resume) save();
  const previous = resume ? restored(sandbox) : null;
  $("modal").close();
  modal = "";
  game = previous || Network.fresh(sandbox);
  s = game.s;
  board.g = game;
  board.sel = 0;
  $("fx").replaceChildren();
  $("notice").replaceChildren();
  board.resize();
  shownPoints = null;
  goalKey = "";
  toolKey = "";
  shelf = false;
  chosen = "toy";
  prior = 1;
  speed = previous && !s.opening ? 0 : 1;
  pointers.clear();
  gesture = null;
  pinch = null;
  setTool("select");
  save();
  if (s.ended) show("over");
}
function changeSpecialty(n, job) {
  const cancel = n.job === job;
  game.changeJob(n, job);
  finish(cancel ? "変更予約を取り消しました" : n.nextJob ? "専門変更を予約しました" : "専門を変更しました");
  inspect(n);
}
function action(act) {
  const n = obj();
  switch (act) {
    case "toggle":
      changeSpeed(speed ? 0 : prior);
      break;
    case "pace":
      prior = prior === 1 ? 2 : prior === 2 ? 4 : 1;
      changeSpeed(prior);
      break;

    case "close":
      if (modal) closeModal();
      else setTool("select");
      break;
    case "switch":
      restart(!s.sandbox, true);
      break;
    case "new":
      show("confirm");
      break;
    case "retry":
      restart(s.sandbox);
      break;
    case "job-confirm":
      closeModal();
      changeSpecialty(n, changeTo);
      break;
    case "overview":
      closeModal();
      setTool("select");
      board.fit();
      break;
    case "buy": {
      const [branch, num] = studied.split("-");
      if (!branches[branch] || Number(num) !== s[branch]) break;
      if (branch === "routing" ? game.buyRouting() : game.buyTech()) {
        finish("", 0, false);
        show("security");
      }
      break;
    }
    case "sound":
      sound = !(sound && volume);
      if (sound && !volume) volume = 0.38;
      adjustSound();
      if (sound) playSound("improve");
      break;
    case "upgrade":
      if (game.upgrade(n)) {
        finish("レベル " + (n.level + 1) + " に強化しました");
        inspect(n);
      }
      break;
    case "delete":
      game.remove(n);
      $("modal").close();
      modal = "";
      resetSelection();
      finish("", 0, true, "remove");
      handleEvents();
      break;
    case "ingress":
      inspect(game.parent(n));
      break;
    case "access":
      inspect(game.neighbors(n)[0]);
      break;
    case "from":
      setTool("link");
      chooseSource(n);
      break;
    default:
      show(act);
  }
}
$("modal").addEventListener("input", (e) => {
  if (e.target.id !== "volume") return;
  volume = +e.target.value / 100;
  sound = volume > 0;
  adjustSound();
});
$("modal").addEventListener("change", (e) => {
  if (e.target.id === "volume") playSound("cable");
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (!["upgrade", "buy", "delete", "sound", "job-confirm"].includes(d.act)) playSound("tap");
  if (d.act) action(d.act);
  else if (d.tech) chooseTech(d.tech);
  else if (d.goods || d.period) Reports.filter(game, d);
  else if (d.jump) {
    const h = game.nodes.get(Number(d.jump));
    if (!h) return;
    menuChild = false;
    closeModal();
    setTool("select");
    board.focusHome(h);
    inspect(h);
  } else if (d.area !== undefined) {
    closeModal();
    setTool("select");
    board.focusArea(Number(d.area));
  } else if (d.build) {
    chosen = d.build;
    setTool("santa");
  } else if (d.tool) toolClicked(d.tool);
  else if (d.speed !== undefined) changeSpeed(+d.speed);
  else if (d.zoom) {
    if (d.zoom === "reset") board.fit();
    else board.magnify(board.zoom * (d.zoom === "+" ? 1.25 : 0.8));
  } else if (d.job) {
    if (obj() && (obj().job !== d.job || obj().nextJob)) {
      const n = obj();
      if (
        d.job !== n.job &&
        game.homes().some((h) => h.job === n.job) &&
        !s.nodes.some(
          (t) => t !== n && t.kind === "santa" && (t.nextJob || t.job) === n.job && game.parent(t),
        )
      ) {
        changeTo = d.job;
        show("change");
      } else changeSpecialty(n, d.job);
    }
  }
});
$("panel").addEventListener("change", (e) => {
  const job = e.target.dataset.policy;
  if (!job || !obj()) return;
  obj().policy[job] = +e.target.value;
  game.revision++;
  save();
  playSound("tap");
});
$("modal").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeModal();
});
$("modal").addEventListener("click", (e) => {
  const r = $("modal").getBoundingClientRect();
  if (
    e.target === $("modal") &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    closeModal();
});
function chooseSource(n) {
  if (n.kind !== "home" && game.neighbors(n).length >= portLimit(n)) {
    notice(
      n.kind === "router" ? "ポートが満杯です。ルーターを強化してください" : "この家はすでに接続済みです",
      true,
    );
    return;
  }
  src = n;
  board.select(n.id);
  hud();
}
function wire(a, b) {
  if (a === b) {
    setTool("select");
    return;
  }
  const error = game.wireError(a, b);
  if (error) {
    notice(error, true);
    board.clearPreview();
    return;
  }
  const e = game.wire(a, b);
  if (!e) return;
  clearNotice();
  setTool("select");
  finish("", e.id, true, "cable");
}
function build(kind, p, multiple = false) {
  const error = game.placeError(kind, p.x, p.y);
  if (error) {
    if (!game.canPay(COST[kind])) notice(error, true);
    else board.ghost(kind, p, true, chosen);
    return false;
  }
  const n = game.add(kind, p.x, p.y, kind === "santa" ? chosen : null);
  if (!n) return false;
  clearNotice();
  setTool(multiple && game.canPay(COST[kind]) ? kind : "select");
  finish("", n.id, true, "build");
  return true;
}
function tap(n, p, multiple = false) {
  if (shelf) {
    setTool("select");
    return;
  }
  if (tool === "erase") {
    if (n?.starter) {
      notice("最初の拠点は残して回線を引き直せます", true);
      return;
    }
    if (!n || n.kind === "home") {
      notice("回線か設備を選んでください", true);
      return;
    }
    pick = n.id;
    board.select(pick);
    show("remove");
    return;
  }
  if (tool === "router" || tool === "santa") {
    if (p) build(tool, snap(p), multiple);
    return;
  }
  if (src) {
    if (!n || n.kind === "link") {
      setTool("select");
      return;
    }
    wire(src, n);
    return;
  }
  if (tool === "link") {
    if (n && n.kind !== "link") chooseSource(n);
    else if (n) inspect(n);
    else setTool("select");
    return;
  }
  if (!n) {
    setTool("select");
    return;
  }
  if (obj()?.kind === "router" && ["santa", "home"].includes(n.kind) && !game.parent(n)) {
    wire(obj(), n);
    return;
  }
  if (
    (s.opening && n.kind === "router") ||
    ((n.kind === "santa" || n.kind === "home") && !game.neighbors(n).length)
  ) {
    setTool("link");
    chooseSource(n);
    return;
  }
  inspect(n);
}
const svg = $("map"),
  pointers = new Map();
let pinch = null,
  lastPlan = null;
const position = (e) => ({ x: e.clientX, y: e.clientY - svg.getBoundingClientRect().top });
const snap = (p) => {
  const q = board.world(p);
  return { x: Math.round(q.x / 10) * 10, y: Math.round(q.y / 10) * 10 };
};
// A tool can be selected with a tap or dragged straight from the palette.
// Avoid rebuilding the originating button until pointer capture has ended.
let paletteDrag = null,
  suppressClick = null;
const dock = $("dock");
function cancelPalette() {
  if (!paletteDrag) return;
  paletteDrag = null;
  board.svg.dataset.tool = tool;
  board.clearPreview();
  dock.classList.remove("lifting");
}
dock.addEventListener("pointerdown", (e) => {
  suppressClick = null;
  const b = e.target.closest('[data-build],[data-tool="router"]');
  if (!b || b.disabled || modal || e.button !== 0 || paletteDrag) return;
  paletteDrag = {
    p: position(e),
    id: e.pointerId,
    button: b,
    kind: b.dataset.build ? "santa" : "router",
    job: b.dataset.build,
    moved: false,
  };
  b.setPointerCapture(e.pointerId);
});
dock.addEventListener("pointermove", (e) => {
  const held = paletteDrag;
  if (!held || held.id !== e.pointerId) return;
  const p = position(e);
  if (!held.moved && Network.dist(held.p, p) < 7) return;
  held.moved = true;
  dock.classList.add("lifting");
  board.svg.dataset.tool = held.kind;
  const q = snap(p);
  board.ghost(held.kind, q, !!game.placeError(held.kind, q.x, q.y), held.job);
});
function releasePalette(e) {
  const held = paletteDrag;
  if (!held || held.id !== e.pointerId) return;
  cancelPalette();
  if (!held.moved || e.type !== "pointerup") return;
  suppressClick = held.button;
  setTimeout(() => {
    if (suppressClick === held.button) suppressClick = null;
  }, 220);
  const p = position(e);
  if (p.y >= dock.getBoundingClientRect().top || p.y < 0 || p.x < 0 || p.x > board.w) return;
  if (held.job) chosen = held.job;
  setTool(held.kind);
  build(held.kind, snap(p), e.shiftKey);
}
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  dock.addEventListener(event, releasePalette);
dock.addEventListener(
  "click",
  (e) => {
    if (suppressClick?.contains(e.target) && e.detail) {
      suppressClick = null;
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);

function target(e, p) {
  const id = Number(e.target.closest?.("[data-id]")?.dataset.id);
  return game.nodes.get(id) || board.nearest(p, 26) || game.links.get(id);
}
// Allow a long interconnect without dropping the line to pan the map.
// Dwell near an edge only during a real drag. Never move a fitted map or
// scroll the intended endpoint out from underneath the pointer.
function scrollWire(now, elapsed) {
  const drag = gesture,
    p = pointers.get(drag.id);
  if (!board.manual || !p || pinch || s.opening) return;
  const edge = Math.min(42, board.w * 0.065, board.h * 0.075);
  const push = (v, size) => clamp(1 - v / edge, 0, 1) - clamp(1 - (size - v) / edge, 0, 1);
  const dx = push(p.x, board.w),
    dy = push(p.y, board.h);
  if (!dx && !dy) {
    drag.since = 0;
    return;
  }
  const target = board.nearest(p, 38);
  if (target && target !== drag.start && !game.wireError(drag.start, target)) {
    drag.since = 0;
    return;
  }
  if (!drag.since) drag.since = now;
  if (now - drag.since < 220) return;
  const step = Math.min(0.05, elapsed) * Math.min(board.w * 0.92, 610);
  board.pan.x += dx * step;
  board.pan.y += dy * step;
  board.transform();
  linkPreview(drag.start, p);
}
function linkPreview(a, p) {
  const b = board.nearest(p, 42);
  if (!b || b === a) {
    board.preview(a, p, null, null, false);
    return;
  }
  if (lastPlan?.a !== a || lastPlan?.b !== b || lastPlan?.revision !== game.revision)
    lastPlan = { a, b, revision: game.revision, path: game.plan(a, b) };
  const error = game.wireError(a, b);
  board.preview(a, p, b, lastPlan.path, !!error);
}
svg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || modal) return;

  if (board.tween) {
    board.queuedFit = true;
    board.tween = null;
  }
  const p = position(e),
    n = target(e, p);
  pointers.set(e.pointerId, p);
  svg.setPointerCapture(e.pointerId);
  if (pointers.size === 2) {
    const [a, b] = pointers.values();
    pinch = { d: Network.dist(a, b), z: board.zoom };
    gesture = null;
    board.clearPreview();
    return;
  }
  if (pointers.size > 2) return;
  gesture = {
    p,
    n,
    id: e.pointerId,
    moved: false,
    pan: { ...board.pan },
    start: src || (n && n.kind !== "link" && ["select", "link"].includes(tool) ? n : null),
  };
});
svg.addEventListener("pointermove", (e) => {
  const p = position(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
  if (pinch && pointers.size === 2) {
    const [a, b] = pointers.values();
    board.magnify((pinch.z * Network.dist(a, b)) / Math.max(1, pinch.d), point(a, b, 0.5));
    return;
  }
  if (gesture) {
    if (gesture.id !== e.pointerId) return;
    if (Network.dist(gesture.p, p) > 5) gesture.moved = true;
    if (!gesture.moved) return;
    if (tool === "router" || tool === "santa") {
      const q = snap(p);
      board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), chosen);
    } else if (gesture.start) linkPreview(gesture.start, p);
    else {
      svg.classList.add("panning");
      board.manual = true;
      board.tween = null;
      board.pan = { x: gesture.pan.x + p.x - gesture.p.x, y: gesture.pan.y + p.y - gesture.p.y };
      board.transform();
    }
  } else if (src) linkPreview(src, p);
  else if (tool === "router" || tool === "santa") {
    const q = snap(p);
    board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), chosen);
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  const drag = gesture;
  if (!drag || drag.id !== e.pointerId) return;
  gesture = null;

  svg.classList.remove("panning");
  board.clearPreview();
  if (e.type === "pointercancel" || e.type === "lostpointercapture") return;
  const p = position(e);
  if (!drag.moved || tool === "router" || tool === "santa") tap(drag.n, p, e.shiftKey);
  else if (drag.start) {
    const b = board.nearest(p, 42);
    if (b) wire(drag.start, b);
    else {
      resetSelection();
      hud();
    }
  }
}
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  svg.addEventListener(event, endPointer);
svg.addEventListener("pointerleave", () => {
  if (!gesture) board.clearPreview();
});
svg.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  setTool("select");
});
svg.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();

    board.magnify(board.zoom * Math.exp(-e.deltaY * 0.0025), position(e));
  },
  { passive: false },
);
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || ["SELECT", "INPUT"].includes(e.target.tagName)) return;
  if (modal) {
    if (modal === "stats" && e.key === "p" && !e.repeat) {
      closeModal();
      return;
    }
    if (modal === "security" && e.target.dataset.tech && e.key.startsWith("Arrow")) {
      const narrow = matchMedia("(max-width:650px) and (orientation:portrait)").matches;
      const down = narrow ? "ArrowRight" : "ArrowDown",
        up = narrow ? "ArrowLeft" : "ArrowUp";
      let [key, id] = e.target.dataset.tech.split("-");
      let i = Number(id);
      if (key === "ip") {
        key = e.key === down ? "security" : "routing";
        i = 0;
      } else if (e.key === down) key = "security";
      else if (e.key === up) key = "routing";
      else i += ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1;
      const dest = i < 0 ? "ip" : key + "-" + Math.min(branches[key].items.length - 1, i);
      e.preventDefault();
      chooseTech(dest);
      $("modal")
        .querySelector('[data-tech="' + dest + '"]')
        .focus();
    }
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) changeSpeed(!speed ? prior : 0);
  } else if (e.key === "Escape" || e.key === "q") {
    const idle = !gesture && !shelf && !pick && !src && !paletteDrag && tool === "select";
    stopGesture();
    if (idle && e.key === "Escape") show("settings");
    else setTool("select");
  } else if (e.key === "?" || e.key === "h") show("help");
  else if (e.key === "p") show("stats");
  else if (e.key === "m" && s.regions > 1) show("areas");
  else if (e.key === "0") board.fit();
  else if (e.key === "+" || e.key === "=") board.magnify(board.zoom * 1.25);
  else if (e.key === "-") board.magnify(board.zoom * 0.8);
  else if (/^[1-6]$/.test(e.key)) {
    const action = tools[+e.key - 1][0];
    if (!advanced() && action !== "select" && action !== "link") return;
    if (!specialist() && ["security", "santa"].includes(action)) return;
    if (action === "router" && !game.canPay(COST.router)) return;
    if (shelf && ["1", "2"].includes(e.key) && game.canPay(COST.santa)) {
      chosen = e.key === "1" ? "toy" : "game";
      setTool("santa");
    } else toolClicked(action);
  } else if (e.key === "Enter" && e.target.dataset.id) {
    const id = +e.target.dataset.id,
      n = game.nodes.get(id) || game.links.get(id);
    if (tool === "router" || tool === "santa") return;
    tap(n, null);
  }
});
Reports.bind($("modal"));
run();
