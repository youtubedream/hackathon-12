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
  ["move", "locate", "移動", "ISP・IXをドラッグして移動"],
  ["isp", "globe", "ISP", "個人・法人の契約先を地図に追加"],
  ["santa", "santa", "サンタ", "専門を選択"],
  ["erase", "eraser", "撤去", "設備や回線を長押しで撤去"],
  ["security", "flask-conical", "研究", "技術ツリー"],
  ["ix", "network", "IX", "IXを地図にドラッグして各ISPから配線"],
];
const key = "santa-network.v3";
// A reviewer may try several builds on the same workers.dev origin.
const previewNumbers = new URLSearchParams(location.search).getAll("pr");
const saveKey =
  previewNumbers.length === 1 && /^[1-9][0-9]{0,8}$/.test(previewNumbers[0])
    ? key + ".pr-" + previewNumbers[0]
    : key;
let storageReady = true;
const memory = new Map();
function read(k, initial) {
  if (memory.has(k)) return JSON.parse(memory.get(k));
  try {
    return JSON.parse(localStorage.getItem(saveKey + k)) ?? initial;
  } catch {
    return initial;
  }
}
function write(k, data) {
  const text = JSON.stringify(data);
  if (memory.get(k) === text) return;
  memory.set(k, text);
  try {
    localStorage.setItem(saveKey + k, text);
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
let panButton = read(".panButton", "middle") === "left" ? "left" : "middle";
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
  market = "residential",
  chosen = "toy",
  changeTo = null;
const building = () => ["isp", "ix", "santa"].includes(tool);
const variant = (kind) => kind === "isp" ? market : kind === "santa" ? chosen : null;
function chooseBuild(value) {
  if (["business", "residential"].includes(value)) {
    market = value;
    setTool("isp");
  } else {
    chosen = value;
    setTool("santa");
  }
}
function showShelf(id) {
  const open = shelf !== id && id;
  setTool("select");
  shelf = open;
  updateTools();
  if (open && document.activeElement?.matches(":focus-visible")) {
    const choices = $("specialties");
    (
      choices.querySelector(".requested:not(:disabled)") || choices.querySelector("button:not(:disabled)")
    )?.focus();
  }
}
function toolClicked(id) {
  if (id === "isp" || id === "santa") {
    showShelf(id);
    return;
  }
  if (id === "security") {
    show("security");
    return;
  }
  setTool(id === tool ? "select" : id);
}
// Wait for a real console request before drawing attention to the category.
// Buying a specialist early or changing an existing Santa's job also counts.
function needsSantaHint() {
  if (s.sandbox || s.ended || s.consoleIntroduced || !specialist()) return false;
  if (!s.nodes.some((n) => n.kind === "home" && n.job === "game")) return false;
  if (s.nodes.some((n) => n.kind === "santa" && (n.job === "game" || n.nextJob === "game"))) {
    s.consoleIntroduced = true;
    return false;
  }
  return !(tool === "santa" && chosen === "game");
}
function updateTools() {
  const bar = $("tools"),
    dock = $("dock"),
    subs = $("specialties");
  dock.hidden = !advanced();
  if (dock.hidden) return;
  const signature = [shelf, s.sandbox, specialist(), chosen, tool === "santa"].join("/");
  if (signature !== toolKey) {
    toolKey = signature;
    bar.innerHTML = tools
      .map(([id, ic, label, desc], i) => {
        if (!specialist() && ["security", "santa"].includes(id)) return "";
        const cost = id === "isp" || id === "ix" ? 0 : COST[id];
        const price = cost && !s.sandbox ? '<b class="price">' + cost + "</b>" : "";
        const badge = id === "santa" && tool === "santa" ? icon(chosen, "selected-job " + chosen) : "";
        return `<button class="tool" data-tool="${id}" aria-label="${label}${cost ? "　" + money(cost) : ""}" title="${desc}（${i + 1}）" ${["isp", "santa"].includes(id) ? 'aria-controls="specialties"' : ""}>
        <kbd>${i + 1}</kbd><span class="token">${icon(ic)}${badge}</span>
        ${price}<span class="label">${label}</span>
        ${["isp", "santa"].includes(id) ? icon("chevron-up", "fold") : ""}
      </button>`;
      })
      .join("");
    subs.innerHTML = shelf === "isp" ? ["residential", "business"].map((k) =>
      `<button data-build="${k}"><span class="portrait">${icon(k === "business" ? "globe" : "house")}</span>
        <span>${k === "business" ? "法人ISP" : "個人ISP"}<small>${k === "business" ? "サンタ用" : "家用"}</small></span></button>`).join("") : ["toy", "game"]
      .map(
        (k) => `<button data-build="${k}" aria-label="${jobName(k)}サンタ　${money(COST.santa)}">
      <span class="portrait">${icon("santa")}${icon(k, "specialty " + k)}</span>
      <span>${jobName(k)}<small>${money(COST.santa)}</small></span>
    </button>`,
      )
      .join("");
  }
  const guide = needsSantaHint();
  for (const b of bar.querySelectorAll("button")) {
    const id = b.dataset.tool;
    const selected = shelf ? id === shelf : id === tool;
    b.classList.toggle("active", selected);
    if (id === "security") b.setAttribute("aria-haspopup", "dialog");
    else b.setAttribute("aria-pressed", selected);
    if (["isp", "santa"].includes(id)) b.setAttribute("aria-expanded", shelf === id);
    if (id === "santa") {
      b.classList.toggle("requested", guide && !shelf);
      if (guide) b.setAttribute("aria-description", "ゲーム機サンタを待っている家があります");
      else b.removeAttribute("aria-description");
    }
    b.classList.toggle("short", id !== "isp" && id !== "ix" && !game.canPay(COST[id] || 0));
    if (id === "security") b.classList.toggle("warning", atRisk());
  }
  for (const b of subs.children) {
    b.disabled = shelf === "santa" && !game.canPay(COST.santa);
    b.classList.toggle("requested", guide && shelf && b.dataset.build === "game");
  }
  subs.hidden = !shelf;
  document.body.classList.toggle("shelf", shelf);
  if (shelf) {
    const item = bar.querySelector(`[data-tool="${shelf}"]`);
    const margin = subs.offsetWidth / 2 + 4;
    const left = dock.getBoundingClientRect().left;
    subs.style.left = clamp(item.offsetLeft + item.offsetWidth / 2, margin - left, innerWidth - margin - left) + "px";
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
  const instruction = pick || modal ? "" :
    tool === "move" ? "ISP・IXをドラッグして移動" :
    tool === "isp" ? (market === "business" ? "法人ISP" : "個人ISP") + "の位置を指定" :
    tool === "ix" ? "IXの位置を指定" :
    s.opening ? "家から個人ISPへドラッグして接続" : "";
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
  if (Dismantle.holding) stopGesture();
  if (v) prior = v;
  speed = v;
  hud();
}
function resetSelection() {
  pick = 0;
  board.select(0);
  board.clearPreview();
  Dismantle.clear();
  Inspection.close();
}
function setTool(v) {
  shelf = false;
  if (Dismantle.holding) stopGesture();
  resetSelection();
  tool = v;
  board.svg.dataset.tool = v;
  document.body.classList.toggle("erasing", v === "erase");
  Dismantle.idle();
  hud();
}
function finish(message, id = 0, redraw = true, clip = "improve") {
  if (redraw) {
    board.redraw(id);
    if (gesture || pick) board.queuedFit = true;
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
      if (s.delivered === 1 && !pick) notice("家を押して「経路」で手紙の道を見てみよう");
      if (!s.sandbox && s.started && s.delivered > best) {
        best = s.delivered;
        write(".best", best);
      }
    } else if (e.type === "changed") {
      board.redraw(e.id);
      notice("サンタの専門を変更しました");
      if (pick && obj()) Inspection.open(obj());
    } else if (e.type === "home") {
      board.redraw(e.id);
      if (!gesture && !pick && !shelf && !paletteDrag && tool === "select") board.follow();
      else board.queuedFit = true;

      if (game.homes().length === 2) notice("新しい家から個人ISPへドラッグ　" + money(COST.link));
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
  Dismantle.clear();
  cancelPalette();
  pointers.clear();
  gesture = null;
  pinch = null;
  board.svg.classList.remove("panning");
  board.clearPreview();
}
function run() {
  board.onTransform = () => {
    if (pick) Inspection.position();
    if (Dismantle.subject) Dismantle.place();
  };
  setTool("select");
  if (s.ended) show("over");
  let prev = performance.now(),
    debt = 0,
    poll = 0;
  function draw(now) {
    const elapsed = Math.min(0.25, (now - prev) / 1000);
    prev = now;
    const wasHolding = !!Dismantle.holding;
    if (wasHolding) Dismantle.update(now);
    if (
      board.queuedFit &&
      !modal &&
      !s.ended &&
      !gesture &&
      !pick &&
      !shelf &&
      !paletteDrag &&
      tool === "select"
    ) {
      board.queuedFit = false;
      board.follow();
    }
    if (!document.hidden && !modal && gesture?.moved && gesture.start) scrollWire(now, elapsed);
    const moving = board.animate(now);
    if (!wasHolding && !modal && !s.ended && !s.opening && speed && !document.hidden) {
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
      if (pick) Inspection.values();
      Dismantle.refresh();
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
    if (pick) Inspection.position(true);
    if (modal === "over") Results.center();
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
  `<h2 id="modal-title">${icon(ic)}${text}${closable ? `<button data-act="close" class="close" aria-label="閉じる">${icon("x")}</button>` : ""}</h2>`;
function packetTrace(home, gift = false, step = 0) {
  const order = game.pending(home);
  const server = game.nodes.get(order?.dst || game.route(home)?.dst);
  const heading = title("route", "経路をたどる");
  if (!server) return heading + "<p>専門のサンタを法人ISPにつなぎ、個人ISPと法人ISPを直接、または同じIXを介してつなぎましょう。</p>";
  const from = gift ? server : home, to = gift ? home : server;
  const active = order?.route.length && order.gift === gift;
  const lines = active ? order.route : game.pathTo(from, to);
  const tabs = `<div class="traceTabs">${["手紙", "プレゼント"].map((text, i) =>
    `<button data-leg="${i}" aria-pressed="${gift === !!i}">${icon(i ? "gift" : "mail")}${text}</button>`).join("")}</div>`;
  if (!lines) return heading + tabs + "<p>宛先までの回線がつながっていません。</p>";
  const hops = [from];
  for (const id of lines) hops.push(game.nodes.get(Network.other(game.links.get(id), hops.at(-1).id)));
  const at = hops[step], next = hops[step + 1];
  const name = (n) => n.kind === "home" ? "家 " + n.id : n.kind === "santa" ? "サンタ " + n.id : nodeName(n);
  const destination = Network.prefix(game.parent(to));
  const reason = !next ? "宛先に到着しました。" :
    step === 0 ? "内蔵ルーターから、契約しているISPに送ります。" :
    next === to ? `宛先の先頭3つの数字が、自分の回線の範囲（${destination}）と一致します。ここから直接届けます。` :
    next.kind === "ix" ? "宛先側のISPと経路を交換しているので、IX経由で直接渡せます。" :
    at.kind === "ix" ? "IXのスイッチが、相手のISPにデータを渡します。" :
    next.asn === at.asn ? "同じISPの中で、宛先に向かう次の拠点へ送ります。" :
    "相手のISPにつながる専用回線を使います。";
  const stops = hops.map((n, i) =>
    `<button data-hop="${i}" aria-current="${i === step ? "step" : "false"}" class="${i < step ? "passed" : ""}">
      <span>${icon(n.kind === "home" ? "cabin" : n.kind === "santa" ? "santa" : n.kind === "ix" ? "network" : n.market === "residential" ? "house" : "globe")}</span>
      ${name(n)}</button>`).join("");
  return heading + tabs +
    `<div class="traceBody" data-gift="${+gift}">
      <div class="traceStops">${stops}</div>
      <div class="traceDecision" aria-live="polite"><small>宛先 IPv4　${game.ipv4(to)}</small>
        <b>${name(at)}${next ? " → " + name(next) : " に到着"}</b>${reason}</div>
      <div class="traceNav"><button data-hop="${step - 1}" ${step ? "" : "disabled"}>戻る</button>
        <span>${step + 1} / ${hops.length}</span>
        ${next ? `<button data-hop="${step + 1}">次へ →</button>` :
          `<button data-leg="${gift ? 0 : 1}">${gift ? "手紙" : "返信"}を見る</button>`}</div>
    </div>`;
}
function routingTable(site) {
  const rows = s.nodes.filter((n) => n.kind === "isp").map((origin) => {
    const route = game.forwarding(origin).get(site.id);
    const hop = route?.lines[0] && game.nodes.get(Network.other(game.links.get(route.lines[0]), site.id));
    const source = !route ? "経路なし" : !hop ? "自網" : hop.kind === "ix" ? "IX経由" : "直接ピアリング";
    const path = route?.path.slice(1).map(asName).join(" → ") || "";
    return `<div class="routeRow"><b>${Network.prefix(origin)}</b> · ${nodeName(origin)}
      <small>${source}　${hop ? "次の送り先 " + nodeName(hop.kind === "ix" ?
        game.nodes.get(Network.other(game.links.get(route.lines[1]), hop.id)) : hop) : ""}
      ${hop?.kind === "ix" ? "（" + nodeName(hop) + "経由）" : ""}</small>
      ${path ? `<small>経由するAS　${path}</small>` : ""}</div>`;
  });
  return title("route", "経路表") + `<b>${nodeName(site)} · ${asName(site.asn)}</b>
    <p class="sub">宛先のIPv4アドレスから、次に渡す相手を調べます。/24 は先頭3つの数字が同じ範囲です。</p>${rows.join("")}`;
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
      ${s.regions > 1 ? row("地域 / 相互接続回線", s.regions + " / " + s.links.filter((e) => game.peering(e)).length) : ""}
      ${s.routing >= 4 ? row("迂回成功", format(s.recovered) + " 件") : ""}
      ${row("希望別の軒数", icon("toy", "toy") + " " + byJob("toy") + "　" + icon("game", "game") + " " + byJob("game"))}
      ${!over ? row("次の家まで", next) : ""}
      ${row("送信した手紙", format(s.requests) + " 通")}
      ${s.sandbox ? "" : row("配達収入（直近30秒）", "+" + game.rate().toFixed(1) + " pt / 秒")}
      ${row("遅延 / パケットロス", format(s.late) + " 件 / " + format(s.lost) + " 件")}
      ${s.sandbox ? "" : row("被害 / 防御成功", format(s.incidents) + " 件 / " + format(s.blocked) + " 件")}
    </div>`;
}
function areaOverview() {
  const areas = game.areas().map((a) => ({ ...a, ...board.local(a) }));
  const xs = [...new Set(areas.map((a) => a.x))].sort((a, b) => a - b);
  const ys = [...new Set(areas.map((a) => a.y))].sort((a, b) => a - b);
  for (const a of areas) {
    a.cx = ((xs.indexOf(a.x) + 0.5) / xs.length) * 100;
    a.cy = ((ys.indexOf(a.y) + 0.5) / ys.length) * 100;
  }
  // Draw logical peers, independent of the IX building's location.
  const lines = new Map();
  function peer(x, y) {
    if (x === y) return;
    const a = areas[x], b = areas[y];
    lines.set([x, y].sort().join("/"), `<line x1="${a.cx}%" y1="${a.cy}%" x2="${b.cx}%" y2="${b.cy}%"/>`);
  }
  for (const e of s.links) {
    const a = game.nodes.get(e.a), b = game.nodes.get(e.b);
    if (a.kind === "isp" && b.kind === "isp") peer(a.region, b.region);
  }
  for (const ix of s.nodes.filter((n) => n.kind === "ix")) {
    const members = game.neighbors(ix).filter((e) => e.rs)
      .map((e) => game.nodes.get(Network.other(e, ix.id)).region);
    members.forEach((x, i) => members.slice(i + 1).forEach((y) => peer(x, y)));
  }
  const marks = areas.map((a) => {
    const local = s.nodes.filter((n) => n.region === a.index);
    const homes = local.filter((n) => n.kind === "home");
    const online = homes.filter((h) => game.route(h)).length;
    return `<button data-area="${a.index}" class="area ${online < homes.length ? "issue" : ""}" style="left:${a.cx}%;top:${a.cy}%"><strong>地域 ${a.index + 1}</strong><i>${icon("network")}</i><span>${icon("house")}${online} / ${homes.length}</span></button>`;
  });
  return (
    title("map", "地域マップ") +
    `<p class="sub">配送できる家 / 地域の家　　地域を選ぶと拡大します。</p>
    <div class="overviewScroll"><div class="overview" style="--cols:${xs.length};--rows:${ys.length}">
    <svg width="100%" height="100%" aria-hidden="true">${[...lines.values()].join("")}</svg>${marks.join("")}</div></div>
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
      <div class="panLine" role="group" aria-label="地図の移動に使うボタン">
        ${icon("mouse")}<span>地図移動</span>
        <span class="panOptions">
          <button data-pan="middle" aria-pressed="${panButton === "middle"}" title="ホイールを押し込んでドラッグ">ホイール押下</button>
          <button data-pan="left" aria-pressed="${panButton === "left"}" title="地図の余白を左ドラッグ">左クリック</button>
        </span>
      </div>
      ${button("credits", "参考作品・素材", "creditLink")}
      ${storageReady ? "" : '<p class="problem">保存領域が使えません。閉じると進行状況が失われます。</p>'}
    </div>`;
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
  if (type === "help" || type === "credits") {
    html = Handbook.render(type);
  } else if (type === "routes") {
    html = obj().kind === "home" ? packetTrace(obj()) : routingTable(obj());
  } else if (type === "areas") {
    html = areaOverview();
  } else if (type === "security") {
    html = Research.render(previous !== "security");
  } else if (type === "stats") {
    html = Reports.render(
      game,
      title("chart-no-axes-column", s.ended ? "配送記録" : "配送状況", false),
      stats(s.ended),
    );
  } else if (type === "settings") {
    html = settings();
  } else if (type === "over") {
    setTool("select");
    html = Results.render();
  } else if (type === "confirm") {
    html = Results.resetPrompt();
  }
  el.dataset.view = type;
  el.innerHTML = html;
  el.scrollTop = 0;
  if (!el.open) el.showModal();
  if (type === "over") Results.center();
  const focus =
    type === "security"
      ? el.querySelector('[data-tech][aria-pressed="true"]')
      : type === "settings"
        ? el.querySelector(".continue")
        : type === "help" || type === "credits"
          ? el.querySelector("[data-topic]")
          : type === "over"
            ? $("modal-title")
            : type === "confirm"
              ? el.querySelector('[data-act="close"]')
              : el.querySelector(".close,button");
  focus?.focus({ preventScroll: true });
  if (type === "areas") {
    const gap = el.querySelector(".area.issue");
    gap?.scrollIntoView({ block: "center", inline: "center" });
  }
  hud();
}
function closeModal() {
  if (s.ended) {
    if (modal !== "over") show("over");
    return;
  }
  if (menuChild) {
    show("settings");
    return;
  }
  $("modal").close();
  modal = "";
  hud();
}
function restart(sandbox, resume = false) {
  if (resume) save();
  stopGesture();
  resetSelection();
  Results.reset();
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
  Inspection.open(n);
}
function action(act) {
  const n = obj();
  switch (act) {
    case "move":
      setTool("move");
      break;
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
      if (n && changeTo) changeSpecialty(n, changeTo);
      break;
    case "job-cancel":
      Inspection.cancelJob();
      break;
    case "locate":
      Inspection.locate();
      break;
    case "remove":
      if (n && !modal && !Dismantle.holding) Dismantle.preview(n, Inspection.anchor);
      break;
    case "overview":
      closeModal();
      setTool("select");
      board.fit();
      break;
    case "buy":
      Research.buy();
      break;
    case "sound":
      sound = !(sound && volume);
      if (sound && !volume) volume = 0.38;
      adjustSound();
      if (sound) playSound("improve");
      break;
    case "upgrade":
      if (game.upgrade(n)) {
        const location = Inspection.anchor;
        finish("", 0, true);
        Inspection.open(n, location && board.screen(location));
        if (location) board.floatAt(location, "Lv. " + (n.level + 1));
      }
      break;
    case "access":
      Inspection.open(game.neighbors(n)[0]);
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
  if (!["upgrade", "buy", "remove", "sound", "job-confirm"].includes(d.act)) playSound("tap");
  if (d.hop !== undefined || d.leg !== undefined) {
    const gift = !!+(d.leg ?? $("modal").querySelector(".traceBody").dataset.gift);
    $("modal").innerHTML = packetTrace(obj(), gift, +(d.hop ?? 0));
    $("modal").querySelector(".traceNav button:last-child")?.focus({preventScroll: true});
    const current = $("modal").querySelector('[aria-current="step"]');
    if (current) current.parentElement.scrollLeft = current.offsetLeft - current.parentElement.offsetLeft -
      (current.parentElement.clientWidth - current.clientWidth) / 2;
    return;
  }
  if (d.pan) {
    panButton = d.pan === "left" ? "left" : "middle";
    write(".panButton", panButton);
    svg.dataset.panButton = panButton;
    for (const option of $("modal").querySelectorAll("[data-pan]"))
      option.setAttribute("aria-pressed", option.dataset.pan === panButton);
  } else if (d.act) action(d.act);
  else if (d.tech) Research.choose(d.tech);
  else if (d.goods || d.period) Reports.filter(game, d);
  else if (d.jump) {
    const h = game.nodes.get(Number(d.jump));
    if (!h || s.ended) return;
    menuChild = false;
    closeModal();
    setTool("select");
    board.focusHome(h);
    Inspection.open(h);
  } else if (d.area !== undefined) {
    closeModal();
    setTool("select");
    board.focusArea(Number(d.area));
  } else if (d.build) {
    chooseBuild(d.build);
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
        Inspection.confirmJob(d.job);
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
  const endpoint = a.job ? a : b.job ? b : null;
  const ix = [a, b].find((n) => n.kind === "ix");
  const message = endpoint ? nodeName(game.parent(endpoint)) + "に接続しました" :
    !ix ? "直接ピアリングを開始しました" :
    game.members(ix).length < 2 ? "もう一方のISPもこのIXにつなぎましょう" : "IX経由の経路を交換しました";
  finish(message, e.id, true, "cable");
}
function build(kind, p, multiple = false) {
  const error = game.placeError(kind, p.x, p.y);
  if (error) {
    notice(error, true);
    board.ghost(kind, p, true, variant(kind));
    return false;
  }
  const n = game.add(kind, p.x, p.y, variant(kind));
  if (!n) return false;
  clearNotice();
  setTool(multiple && game.canPay(COST[kind]) ? kind : "select");
  finish(kind === "santa" ? "サンタから法人ISPへドラッグ" :
    kind === "ix" ? "両方のISPからこのIXへ線を引きましょう" : "相手のISPへ直接、またはIXへ線を引きましょう", n.id, true, "build");
  return true;
}
function tap(n, p, multiple = false) {
  if (shelf) {
    setTool("select");
    return;
  }
  if (tool === "erase") return;
  if (building()) {
    if (p) build(tool, snap(p), multiple);
    return;
  }
  if (!n || tool === "move") return setTool("select");
  Inspection.open(n, p);
}
const svg = $("map"),
  pointers = new Map();
svg.dataset.panButton = panButton;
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
  const b = e.target.closest('[data-build], [data-tool="ix"]');
  if (!b || b.disabled || modal || e.button !== 0 || paletteDrag) return;
  paletteDrag = {
    p: position(e),
    id: e.pointerId,
    button: b,
    kind: b.dataset.tool || (["residential", "business"].includes(b.dataset.build) ? "isp" : "santa"),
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
  if (held.job) chooseBuild(held.job);
  else setTool(held.kind);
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
  // Prefer the clicked segment when inspecting a cable. The magnetic area
  // still wins when a player is wiring up an endpoint, especially by touch.
  if (
    (tool === "erase" || (tool === "select" && !s.opening && e.pointerType === "mouse")) &&
    game.links.has(id)
  )
    return game.links.get(id);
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
  const client = a.job ? a : b.job ? b : null;
  const replacing = client && game.parent(client);
  const action = replacing ? "つなぎ替え" : client ? "ISP契約" :
    a.kind === "ix" || b.kind === "ix" ? "IX参加" : "直接ピアリング";
  const cost = replacing ? 0 : game.linkPrice(a, b);
  board.preview(a, p, b, lastPlan.path, !!error, error || action + "　" + (cost ? money(cost) : "無料"));
}
// Suppress native middle-click scrolling on the playfield only. Scrolling the
// wheel still zooms around the pointer, independent of the pan preference.
for (const event of ["mousedown", "auxclick"]) {
  svg.addEventListener(event, (e) => {
    if (e.button === 1) e.preventDefault();
  });
}
svg.addEventListener("pointerdown", (e) => {
  if (modal) return;
  const mouse = e.pointerType === "mouse";
  const panOnly = mouse && e.button === 1 && panButton === "middle";
  if (e.button !== 0 && !panOnly) return;
  if (panOnly) {
    e.preventDefault();
    Dismantle.clear();
    board.clearPreview();
  }

  if (board.tween) {
    board.queuedFit = true;
    board.tween = null;
  }
  const p = position(e),
    n = panOnly ? null : target(e, p);
  pointers.set(e.pointerId, p);
  svg.setPointerCapture(e.pointerId);
  if (pointers.size === 2) {
    const [a, b] = pointers.values();
    Dismantle.clear();
    pinch = { d: Network.dist(a, b), z: board.zoom };
    gesture = null;
    board.clearPreview();
    return;
  }
  if (pointers.size > 2) return;
  if (panOnly) svg.classList.add("panning");
  else if (tool === "erase") {
    if (!n) Dismantle.clear();
    else Dismantle.begin(n, mapAnchor(n, p), e);
  }
  gesture = {
    p,
    n,
    id: e.pointerId,
    moved: false,
    panOnly,
    mayPan: panOnly || !mouse || panButton === "left",
    pan: { ...board.pan },
    moving: !panOnly && tool === "move" && ["isp", "ix"].includes(n?.kind) ? n : null,
    start: !panOnly && n && n.kind !== "link" && tool === "select" ? n : null,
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
    if (tool === "erase" && Dismantle.holding) {
      if (!Dismantle.moved(e)) return;
      Dismantle.clear();
    }
    if (!gesture.moved && Network.dist(gesture.p, p) > 5) {
      gesture.moved = true;
      if (gesture.start && pick) resetSelection();
    }
    if (!gesture.moved) return;
    if (gesture.moving) {
      const q = snap(p), n = gesture.moving;
      board.ghost(n.kind, q, !!game.moveError(n, q.x, q.y), n.market, n);
    } else if (!gesture.panOnly && building()) {
      const q = snap(p);
      board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), variant(tool));
    } else if (gesture.start) linkPreview(gesture.start, p);
    else if (gesture.mayPan) {
      svg.classList.add("panning");
      board.manual = true;
      board.tween = null;
      board.pan = { x: gesture.pan.x + p.x - gesture.p.x, y: gesture.pan.y + p.y - gesture.p.y };
      board.transform();
    }
  } else if (tool === "erase" && e.pointerType !== "touch" && !e.buttons) {
    const n = target(e, p);
    Dismantle.preview(n, n && mapAnchor(n, p));
  } else if (building()) {
    const q = snap(p);
    board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), variant(tool));
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (tool === "erase") Dismantle.release(e);
  if (pointers.size < 2) pinch = null;
  const drag = gesture;
  if (!drag || drag.id !== e.pointerId) return;
  gesture = null;

  svg.classList.remove("panning");
  board.clearPreview();
  if (drag.panOnly || e.type === "pointercancel" || e.type === "lostpointercapture") return;
  const p = position(e);
  if (drag.moved && drag.moving) {
    const q = snap(p), n = drag.moving;
    const error = game.moveError(n, q.x, q.y);
    if (error) return notice(error, true);
    game.move(n, q.x, q.y);
    setTool("select");
    finish("", n.id);
  } else if (!drag.moved || building()) tap(drag.n, p, e.shiftKey);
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
  if (!gesture) {
    board.clearPreview();
    if (tool === "erase" && !Dismantle.holding) Dismantle.clear();
  }
});
svg.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (e.pointerType === "touch" && Dismantle.holding) return;
  stopGesture();
  setTool("select");
});
svg.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();

    Dismantle.clear();
    board.magnify(board.zoom * Math.exp(-e.deltaY * 0.0025), position(e));
  },
  { passive: false },
);
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || ["SELECT", "INPUT"].includes(e.target.tagName)) return;
  if (modal) {
    if (modal === "routes" && ["ArrowRight", "ArrowLeft"].includes(e.key)) {
      e.preventDefault();
      $("modal").querySelector(e.key === "ArrowRight" ? ".traceNav button:last-child" : ".traceNav button:first-child")?.click();
      return;
    }
    if (modal === "stats" && e.key === "p" && !e.repeat) {
      closeModal();
      return;
    }
    if (modal === "security") Research.keys(e);
    if (modal === "over" && e.key === "p" && !e.repeat) show("stats");
    return;
  }
  if (Dismantle.keydown(e)) return;
  if (Dismantle.holding) stopGesture();
  if (changeTo && e.key === "Escape") {
    Inspection.cancelJob();
    return;
  }
  if (e.code === "Space" && e.target.closest?.("#commands button,#panel button")) return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) changeSpeed(!speed ? prior : 0);
  } else if (e.key === "Escape" || e.key === "q") {
    const idle = !gesture && !shelf && !pick && !paletteDrag && tool === "select";
    stopGesture();
    if (idle && e.key === "Escape") show("settings");
    else setTool("select");
  } else if (e.key === "?" || e.key === "h") show("help");
  else if (e.key === "p") show("stats");
  else if (e.key === "m" && s.regions > 1) show("areas");
  else if (e.key === "0") board.fit();
  else if (e.key === "+" || e.key === "=") board.magnify(board.zoom * 1.25);
  else if (e.key === "-") board.magnify(board.zoom * 0.8);
  else if (/^[1-7]$/.test(e.key)) {
    const action = tools[+e.key - 1][0];
    if (action === "ix" && !document.querySelector('[data-tool="ix"].tool')) return;
    if (!advanced() && action !== "select" && action !== "move") return;
    if (!specialist() && ["security", "santa"].includes(action)) return;
    if (shelf && ["1", "2"].includes(e.key)) {
      $("specialties").children[+e.key - 1].click();
    } else toolClicked(action);
  } else if (e.key === "Enter" && e.target.dataset.id) {
    const id = +e.target.dataset.id,
      n = game.nodes.get(id) || game.links.get(id);
    if (building()) return;
    if (!e.repeat) tap(n, null);
  }
});
Reports.bind($("modal"));
run();
