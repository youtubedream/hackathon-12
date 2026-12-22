"use strict";
document.body.insertAdjacentHTML("afterbegin", ICONS);
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const {
  TECH,
  HAZARDS,
  hw,
  devices,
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
  ["router", "routerfill", "ルーター", "ルーターを設置・ネットワーク設備を選択"],
  ["santa", "santa", "サンタ", "専門を選択"],
  ["erase", "eraser", "撤去", "設備や回線を長押しで撤去"],
  ["security", "flask-conical", "研究", "技術ツリー"],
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
  src = null,
  gesture = null,
  pick = 0,
  modal = "",
  timer;
let context, master;
let practice = null,
  returnGame = null;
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
  if (practice) return;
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

const riskNow = () =>
  s.attack && s.attack.status !== "blocked" && s.attack.until > s.time && [0, 3, 4].includes(s.attack.risk)
    ? s.attack
    : null;
const atRisk = () => (s.announced && game.defense(s.risk, s.warningHome).status !== "blocked") || !!riskNow();
const advanced = () => game.unlocked("build");
const specialist = () => game.unlocked("specialization");
const toolOpen = (id) => (id === "santa" ? specialist() : id !== "security" || game.unlocked("research"));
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
const isDevice = (kind) => Object.hasOwn(devices, kind);
const building = () => isDevice(tool) || tool === "santa";
const cursor = (kind) => (isDevice(kind) ? "router" : kind);
let hardwareOpen = false,
  deviceKey = "";
function deviceHint(kind) {
  const spec = devices[kind];
  setText("deviceHint", spec ? spec.hint : "設備を選んでから地図を押すか、そのままドラッグ");
}
function updateHardware() {
  $("hardware").hidden = !hardwareOpen;
  const category = $("tools").querySelector('[data-tool="router"]');
  if (!category) return;
  category.setAttribute("aria-expanded", hardwareOpen);
  if (!hardwareOpen) return;
  const signature = Object.keys(devices)
    .filter((k) => hw.allowed(s, k))
    .join("/");
  const list = $("deviceList");
  if (deviceKey !== signature) {
    deviceKey = signature;
    list.innerHTML = Object.entries(devices)
      .filter(([k]) => hw.allowed(s, k))
      .map(
        ([k, spec]) =>
          `<button data-device="${k}" title="${spec.hint}" aria-label="${spec.label}　${money(spec.cost)}">
        ${icon(spec.icon)}<span>${spec.label}<small>${money(spec.cost)}</small></span>
      </button>`,
      )
      .join("");
    list.style.setProperty("--cols", Math.min(4, list.children.length));
    deviceHint();
  }
  for (const b of list.children) {
    b.disabled = !game.canPay(COST[b.dataset.device]);
    b.setAttribute("aria-pressed", b.dataset.device === tool && !b.disabled);
  }
}
for (const event of ["pointerover", "focusin"])
  $("deviceList").addEventListener(event, (e) => deviceHint(e.target.closest("button")?.dataset.device));
$("deviceList").addEventListener("pointerleave", () => deviceHint());
let shelf = false,
  chosen = "toy",
  changeTo = null;
function showShelf() {
  const open = !shelf;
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
  if (id === "santa") {
    showShelf();
    return;
  }
  if (id === "router") {
    if (hardwareOpen || isDevice(tool)) return setTool("select");
    // The original single tap still arms a router. The palette is optional.
    setTool(game.canPay(COST.router) ? "router" : "select");
    hardwareOpen = true;
    deviceHint();
    updateTools();
    if (document.activeElement?.matches(":focus-visible"))
      $("deviceList").querySelector("button:enabled")?.focus({ preventScroll: true });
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
  const selectedDevice = isDevice(tool) ? tool : "router";
  const signature = [
    s.sandbox,
    specialist(),
    toolOpen("security"),
    chosen,
    tool === "santa",
    selectedDevice,
  ].join("/");
  if (signature !== toolKey) {
    toolKey = signature;
    bar.innerHTML = tools
      .map(([id, ic, label, desc], i) => {
        if (!toolOpen(id)) return "";
        if (id === "router") {
          const spec = devices[selectedDevice];
          ic = spec.icon;
          label = spec.label;
        }
        const cost = COST[id === "router" ? selectedDevice : id];
        const price = cost && !s.sandbox ? '<b class="price">' + cost + "</b>" : "";
        const badge = id === "santa" && tool === "santa" ? icon(chosen, "selected-job " + chosen) : "";
        return `<button class="tool" data-tool="${id}" aria-label="${label}${cost ? "　" + money(cost) : ""}" title="${desc}（${i + 1}）" ${id === "santa" ? 'aria-controls="specialties"' : id === "router" ? 'aria-controls="hardware"' : ""}>
        <kbd>${i + 1}</kbd><span class="token">${icon(ic)}${badge}</span>
        ${price}<span class="label">${label}</span>
        ${id === "santa" || id === "router" ? icon("chevron-up", "fold") : ""}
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
  const guide = needsSantaHint();
  for (const b of bar.querySelectorAll("button")) {
    const id = b.dataset.tool;
    const selected = shelf
      ? id === "santa"
      : id === "router"
        ? hardwareOpen || isDevice(tool)
        : id === tool && !hardwareOpen;
    b.classList.toggle("active", selected);
    if (id !== "security") b.setAttribute("aria-pressed", selected);
    if (id === "santa") {
      b.setAttribute("aria-expanded", shelf);
      b.classList.toggle("requested", guide && !shelf);
      if (guide) b.setAttribute("aria-description", "ゲーム機サンタを待っている家があります");
      else b.removeAttribute("aria-description");
    }
    b.classList.toggle("short", !game.canPay(COST[id === "router" ? selectedDevice : id] || 0));
    if (id === "router") {
      b.classList.toggle("hasChoice", game.canPay(COST.relay));
      b.setAttribute("aria-description", "押すと中継点などの設備を選べます。ドラッグですぐ設置できます。");
    }
    if (id === "security") b.classList.toggle("warning", atRisk());
  }
  for (const b of subs.children) {
    b.disabled = !game.canPay(COST.santa);
    b.classList.toggle("requested", guide && shelf && b.dataset.build === "game");
  }
  subs.hidden = !shelf;
  updateHardware();
  document.body.classList.toggle("shelf", shelf || hardwareOpen);
  if (shelf) {
    const item = bar.querySelector('[data-tool="santa"]');
    subs.style.left = item.offsetLeft + item.offsetWidth / 2 + "px";
  }
}
const townPrice = Network.ISP_FEE + COST.link * 2;
function townOffer() {
  if (s.outside?.phase !== "offer") return;
  setTool("select");
  s.outside.seen = true;
  $("townGuide").classList.add("lit");
  const offer = $("townOffer");
  offer.querySelector(".townPrices").innerHTML = `<div><b>初回の合計</b><b>${townPrice} pt</b></div>
    <small>契約 ${Network.ISP_FEE} pt ＋ 回線 ${COST.link} pt × 2本</small>
    <div>同じ町での追加<b>1軒 ${COST.link} pt</b></div>`;
  offer.hidden = false;
  clearNotice();
  hud();
  offer.querySelector(".dismiss").focus({ preventScroll: true });
}
function townRecord() {
  const t = s.outside;
  if (!t) return "";
  const tr = t.trial;
  const time = (n) => (n === undefined ? "未完了" : n.toFixed(1) + " 秒");
  const attempts = tr?.attempts
    .map((a) => {
      const dest = a.dest
        ? (devices[a.kind]?.label || (a.kind === "home" ? "家" : "サンタ")) + " " + a.dest
        : "地図の途中";
      return `<li>${time(a.at)}　${dest} ・ ${a.result === "connected" ? "接続" : a.result === "released" ? "線を離した" : "接続不可"}</li>`;
    })
    .join("");
  return `<details class="townRecord"><summary>町外配送の記録</summary>
    <p>家が現れてからのゲーム内時間です。この端末のセーブに保存します。</p>
    ${row("1軒目の初配達", time(t.delivered))}
    ${
      tr
        ? row("2軒目の初接続", time(tr.connected)) +
          row("2軒目の初配達", time(tr.delivered)) +
          row("ヒントを開いた時刻", tr.hint === undefined ? "未使用" : time(tr.hint)) +
          `<ol>${attempts}</ol>`
        : ""
    }
    </details>`;
}
function updateGoal() {
  const bar = $("growth");
  if (practice) {
    const label = practice.done ? "配達成功　結果を見る" : practice.topic.goal;
    setText("goaltext", label);
    bar.title = "練習の目標・ヒント・終了";
    bar.dataset.act = "mission";
    bar.classList.toggle("achieved", practice.done);
    bar.setAttribute("aria-label", label + "。練習の説明を開く");
    return;
  }
  const t = s.outside;
  if (!$("townOffer").hidden) {
    const sign = $("townOffer").querySelector(".townSign");
    sign.disabled = !game.canPay(townPrice);
    sign.textContent = sign.disabled
      ? `あと ${townPrice - s.points} pt ・ 既存の家の配達で貯めよう`
      : `ISP と契約する　${Network.ISP_FEE} pt`;
  }
  if (game.teachingISP() || (t?.trial && t.trial.delivered === undefined)) {
    const pending = game.ispWires().length;
    const label =
      t.phase === "offer"
        ? t.seen
          ? "町外配送の料金を見る"
          : "町の外の家へ届けよう"
        : t.phase === "wiring"
          ? pending
            ? `点線に沿って接続　残り${pending}本`
            : "町外への初配達を見よう"
          : "町外の2軒目　ヒント";
    setText("goaltext", label);
    bar.dataset.act = "town";
    bar.classList.remove("scheduled", "achieved");
    bar.title = "町外配送の案内を開く";
    bar.setAttribute("aria-label", label + "。町外配送の案内を開く");
    goalKey = "";
    return;
  }
  if (bar.dataset.act !== "stats") {
    bar.dataset.act = "stats";
    bar.title = "次の家までの配達数";
    bar.classList.remove("achieved");
  }
  const { done, total, n, remaining: gap } = game.growth();
  const remaining = t?.phase === "done" && !t.trial ? 0 : gap;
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
    [
      practice ? "練習・保存なし" : s.sandbox ? "サンドボックス" : "",
      !current && !modal && !s.ended ? "一時停止中" : "",
    ]
      .filter(Boolean)
      .join("　"),
  );
  updateGoal();
  updateTools();
  const hint = $("hint");
  const instruction =
    s.opening && !pick && !modal
      ? src?.kind === "home"
        ? "拠点ルーターを選択"
        : src?.kind === "router"
          ? "子供の家を選択"
          : "子供の家からルーターへドラッグ"
      : "";
  setText("hint", instruction);
  const risk = $("risk");
  risk.hidden = !atRisk() || !!modal || !!pick || shelf || hardwareOpen || tool !== "select";
  if (!risk.hidden) {
    const ongoing = riskNow();
    const type = ongoing?.risk ?? s.risk;
    const label =
      "悪い子・" +
      ["DoS", "盗み見", "破損", "偽の宛先", "DDoS"][type] +
      (ongoing ? "　残り" : "　あと") +
      Math.ceil((ongoing?.until ?? s.nextRisk) - s.time) +
      "秒";
    risk.title = HAZARDS[type] + "　" + TECH[type][0] + "の研究を開く";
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
  src = null;
  board.select(0);
  board.clearPreview();
  Dismantle.clear();
  Inspection.close();
}
function setTool(v) {
  shelf = false;
  hardwareOpen = false;
  if (Dismantle.holding) stopGesture();
  resetSelection();
  tool = v;
  board.svg.dataset.tool = cursor(v);
  document.body.classList.toggle("erasing", v === "erase");
  Dismantle.idle();
  hud();
}
function finish(message, id = 0, redraw = true, clip = "improve") {
  if (redraw) {
    board.redraw(id);
    if (src || gesture || pick) board.queuedFit = true;
    else if ((id && game.nodes.has(id)) || !id) board.follow();
  }
  if (message) notice(message);
  playSound(clip);
  hud();
  save();
}
function handleEvents() {
  TrafficLog.sync(s.traffic);
  for (const e of s.events) {
    if (e.type === "delivered") {
      if (practice && !practice.done && practice.achieved(e)) {
        practice.done = true;
        notice("練習クリア　" + practice.topic.title);
        playSound("improve");
      }
      if (s.regions < 3 || board.zoom > 1.4 || s.delivered % 8 === 0)
        board.float(e.id, s.sandbox ? "✓" : "+" + Network.REWARD);
      if (s.delivered === 1 || s.delivered % 100 === 0) playSound("pay");
      if (!s.sandbox && s.started && s.delivered > best) {
        best = s.delivered;
        write(".best", best);
      }
    } else if (e.type === "tip") {
      if (!game.teachingISP()) notice(e.text);
    } else if (e.type === "outsideDone") {
      $("townOffer").hidden = true;
      board.townGuide();
      if (!board.manual) board.fit();
      notice("町の外へ初配達！　次は同じ町にもう1軒増えます");
      playSound("improve");
    } else if (e.type === "changed") {
      board.redraw(e.id);
      notice("サンタの専門を変更しました");
      if (pick && obj()) Inspection.open(obj());
    } else if (e.type === "home") {
      board.redraw(e.id);
      if (!gesture && !src && !pick && !shelf && !paletteDrag && tool === "select") board.follow();
      else board.queuedFit = true;

      const newHome = game.nodes.get(e.id);
      if (!s.sandbox) {
        const count = game.homes().length;
        if (count === 4) notice("ゲーム機の注文です。「サンタ」でゲーム機を選び、ルーターにつなごう");
        else if (count === 5)
          notice("名前で届く注文です。DNS をルーターにつなぐと次の問い合わせが速くなります");
        else if (count === 6)
          notice("基地局を解放！「ルーター」で選び、上流に1本つなぐと圏内の家が自動で加入します");
        else if (count === 7) notice("「研究」で通信を守る技術を準備できます");
        else if (game.needsTLS(newHome)) notice("鍵の家には HTTPS が必要です。「研究」で TLS を導入しよう");
        else if (s.outside?.home === e.id) notice("町の外に家が増えました。家から線を引いてみよう");
        else if (count === Network.HOMES_PER_AREA * 2 + 1) notice("光回線の町です。まず家と ONU をつなごう");
      }
      if (game.parent(newHome)?.kind === "radio") board.float(newHome.id, "無線接続");
      playSound("home");
    } else if (e.type === "recovered") {
      board.float(e.id, "迂回");
    } else if (e.type === "loss" || e.type === "late") {
      board.float(e.id, e.type === "late" ? "遅延" : "ロス", true);
      if (e.type === "late") playSound("warn");
    } else if (e.type === "warning") {
      board.float(e.id, "悪い子", true);
      playSound("warn");
    } else if (e.type === "protected") {
      board.float(e.id || s.attack?.home, "防御");
    } else if (e.type === "incident") {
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
  TrafficLog.reset();
  board.onTransform = () => {
    if (pick) Inspection.position();
    if (Dismantle.subject) Dismantle.place();
  };
  setTool("select");
  board.focusWiring();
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
      !src &&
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
        if (practice && !practice.done) practice.repeat();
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
function stats(over = false) {
  const homes = game.homes(),
    connected = homes.filter((n) => game.parent(n)).length;
  const byJob = (key) => homes.filter((n) => n.job === key).length;
  const gap = game.growth().remaining;
  const playing = over ? "今回の配達" : "配達成功";
  const next = game.teachingISP()
    ? "町外の初配達後"
    : gap && !(s.outside?.phase === "done" && !s.outside.trial)
      ? "あと " + format(gap) + " 件"
      : Math.max(0, Math.ceil(s.nextHome - s.time)) + " 秒後";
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
      ${game.radios.length ? row("基地局 / 無線加入", game.radios.length + " 局 / " + homes.filter((h) => game.parent(h)?.kind === "radio").length + " 軒") : ""}
      ${s.regions > 1 ? row("地域 / 地域間接続", s.regions + " / " + s.links.filter((e) => game.peering(e)).length) : ""}
      ${s.routing >= 4 ? row("迂回成功", format(s.recovered) + " 件") : ""}
      ${row("希望別の軒数", icon("toy", "toy") + " " + byJob("toy") + "　" + icon("game", "game") + " " + byJob("game"))}
      ${!over && !practice ? row("次の家まで", next) : ""}
      ${row("送信した手紙", format(s.requests) + " 通")}
      ${s.sandbox ? "" : row("配達収入（直近30秒）", "+" + game.rate().toFixed(1) + " pt / 秒")}
      ${row("遅延 / パケットロス", format(s.late) + " 件 / " + format(s.lost) + " 件")}
      ${s.sandbox ? "" : row("被害 / 防御成功", format(s.incidents) + " 件 / " + format(s.blocked) + " 件")}
      ${s.queries ? row("DNS キャッシュ命中", format(s.cacheHits) + " / " + format(s.queries) + " 件") : ""}
    </div>
    ${townRecord()}
    <div class="stageMemo"><b>${practice ? "練習　" + practice.topic.title : s.sandbox ? "全設備を解放" : "STAGE " + game.stage() + "　" + hw.stages[game.stage() - 1][0]}</b>
      <p>${practice ? (practice.done ? practice.topic.why : practice.topic.hint) : s.sandbox ? "最初の接続後に「ルーター」で設備を選べます。" : hw.stages[game.stage() - 1][1]}</p></div>`;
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
    const online = homes.filter((h) => !game.needsTLS(h) && game.route(h)).length;
    return `<button data-area="${a.index}" class="area ${online < homes.length ? "issue" : ""}" style="left:${a.cx}%;top:${a.cy}%"><strong>第${a.index + 1}地域</strong><i>${icon("network")}</i><span>${icon("house")}${online} / ${homes.length}</span></button>`;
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
      ${practice ? button("mission", "練習の目標とヒント") : button("switch", mode + (alt ? "に戻る" : ""))}
      ${practice ? button("leave-practice", "練習を終了") : button("new", "最初から")}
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
  } else if (type === "areas") {
    html = areaOverview();
  } else if (type === "town") {
    const t = s.outside;
    const second = t.phase === "done";
    const local = game.nodes.get(t.local) || s.nodes.find((n) => n.kind === "isp" && n.region === 1);
    if (second) game.trialHint();
    html =
      title("route", second ? "同じ町の家を追加" : "町の外への配線") +
      `<p>${
        second
          ? local
            ? `新しい家から、同じ町の ISP ${local.id} に1本つなぎます。追加料金は ${COST.link} pt です。`
            : "地元の ISP を置き直して、サンタ側の ISP につなぎます。"
          : `家と地元の ISP ${t.local}、サンタ側の ISP ${t.base} と拠点ルーターをそれぞれつなぎます。どちらからでも始められます。`
      }</p>
      ${townRecord()}${button("close", "地図に戻る", "primary")}`;
  } else if (type === "mission") {
    const { topic, done, id } = practice;
    const ids = Object.keys(Practice.topics);
    const next = ids[ids.indexOf(id) + 1];
    html =
      title(done ? "circle-check" : "route", done ? "配達成功" : "練習の目標") +
      `<h3>${topic.title}</h3><p>${done ? topic.why : topic.hint}</p>
      <div class="exerciseActions">
        ${done && next ? `<button class="primary" data-practice="${next}">次の練習へ${icon("arrow-right")}</button>` : button("close", "地図に戻る", "primary")}
        <button class="secondary" data-practice="${id}">もう一度</button>
        ${button("leave-practice", "練習を終了")}
      </div>`;
  } else if (type === "probe") {
    if (obj()?.id === s.outside?.trial?.id) game.trialHint();
    html = Reports.probe(game, obj());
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
  const previous = resume ? restored(sandbox) : null;
  loadGame(previous || Network.fresh(sandbox), previous && !previous.s.opening ? 0 : 1, 1);
  save();
}
function loadGame(next, pace, preferred) {
  stopGesture();
  resetSelection();
  Results.reset();
  $("modal").close();
  $("townOffer").hidden = true;
  modal = "";
  menuChild = false;
  game = next;
  s = game.s;
  TrafficLog.reset();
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
  prior = preferred;
  speed = pace;
  pointers.clear();
  gesture = null;
  pinch = null;
  setTool("select");
  board.focusWiring();
  if (s.ended) show("over");
}
function beginPractice(id, fromURL = false) {
  const lesson = Practice.create(id);
  if (!lesson) return;
  if (!practice) {
    if (!fromURL) save();
    const { w, h, center, zoom, pan, manual, base } = board;
    returnGame = { game, speed, prior, view: { w, h, center, zoom, pan, manual, base } };
  }
  practice = lesson;
  loadGame(practice.game, 1, 1);
  // The full map spans two regions. Give the two peering ports a large
  // enough touch target on a phone. The existing fit control shows all hops.
  if (id === "peering" && board.scale < 0.48) {
    const top = board.h < 520 ? 38 : 96;
    const bottom = $("growth").getBoundingClientRect().top - 30;
    const available = board.tall ? board.w - 74 : bottom - top;
    const scale = Math.min(0.62, available / 465);
    if (scale > board.scale) {
      board.center = board.local({ x: 1100, y: 408 });
      board.magnify(scale / board.base);
      if (!board.tall) board.pan.y = (top + bottom) / 2 - board.mid.y;
      board.transform();
      board.draw();
    }
  }
  show("mission");
}
function leavePractice() {
  if (!practice) return;
  practice = null;
  const { game: original, speed, prior, view } = returnGame;
  returnGame = null;
  loadGame(original, speed, prior);
  if (!s.ended && view.w === board.w && view.h === board.h) {
    Object.assign(board, view);
    board.transform();
    board.draw();
  }
  if (new URLSearchParams(location.search).has("lesson")) {
    const url = new URL(location.href);
    url.searchParams.delete("lesson");
    try {
      history.replaceState(null, "", url);
    } catch {
      /* local file policy */
    }
  }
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
    case "town":
      if (s.outside?.phase === "offer") townOffer();
      else if (s.outside) show("town");
      break;
    case "town-close":
      $("townOffer").hidden = true;
      $("growth").focus({ preventScroll: true });
      break;
    case "town-sign":
      if (!game.signISP()) return notice("境界付近に ISP を置く空き地が必要です", true);
      $("townOffer").hidden = true;
      setTool("select");
      finish("", 0, true, "build");
      board.fit();
      board.focusWiring();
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
    case "leave-practice":
      leavePractice();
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
    case "info":
      Inspection.explain();
      break;
    case "close-info":
      Inspection.dismiss();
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
    case "batch": {
      const links = game.batchConnect(n);
      if (!links.length) return;
      finish(links.length + " 軒を接続しました", 0, true, "cable");
      Inspection.open(n);
      break;
    }
    case "ingress":
      Inspection.open(game.parent(n));
      break;
    case "access":
      Inspection.open(game.neighbors(n).find((e) => Network.other(e, n.id) === game.parent(n).id));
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
  if (!["upgrade", "buy", "remove", "sound", "job-confirm"].includes(d.act)) playSound("tap");
  if (d.pan) {
    panButton = d.pan === "left" ? "left" : "middle";
    write(".panButton", panButton);
    svg.dataset.panButton = panButton;
    for (const option of $("modal").querySelectorAll("[data-pan]"))
      option.setAttribute("aria-pressed", option.dataset.pan === panButton);
  } else if (d.act) action(d.act);
  else if (d.practice) beginPractice(d.practice);
  else if (d.tech) Research.choose(d.tech);
  else if (d.research) {
    show("security");
    Research.choose(d.research, true);
  } else if (d.expand) {
    const sw = obj();
    const pc = game.expandDC(sw, d.expand);
    if (!pc) return notice("ポート・残高と拠点の空き地を確認してください", true);
    finish(jobName(pc.job) + "サンタを増設しました", pc.id, true, "build");
    Inspection.open(sw);
  } else if (d.filter) {
    if (game.setFilter(obj(), d.filter)) {
      const wall = obj();
      finish("", 0, false);
      Inspection.open(wall);
    }
  } else if (d.device) setTool(d.device);
  else if (d.goods || d.period || d.report) Reports.filter(game, d);
  else if (d.jump) {
    const h = game.nodes.get(Number(d.jump));
    if (!h || s.ended) return;
    menuChild = false;
    closeModal();
    setTool("select");
    board.focusHome(h);
    Inspection.open(h);
  } else if (d.focus) {
    const item = game.nodes.get(+d.focus) || game.links.get(+d.focus);
    if (!item || s.ended) return;
    menuChild = false;
    closeModal();
    setTool("select");
    board.focusHome(mapAnchor(item));
    Inspection.open(item);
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
        Inspection.confirmJob(d.job);
      } else changeSpecialty(n, d.job);
    }
  }
});
$("panel").addEventListener("change", (e) => {
  const job = e.target.dataset.policy;
  if (!job || obj()?.kind !== "home" || obj().job !== job) return;
  obj().policy[job] = +e.target.value;
  game.revision++;
  board.select(obj().id);
  for (const order of s.orders) if (order.phase === "waiting") order.retryAt = 0;
  game.refreshDefense();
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
    notice(hw.device(n) ? devices[n.kind].label + "のポートが満杯です" : "この家はすでに接続済みです", true);
    return;
  }
  src = n;
  board.select(n.id);
  hud();
}
function crossingTown(a, p) {
  const t = s.outside;
  if (t?.phase !== "offer") return false;
  const x = board.world(p).x;
  // Detect intent even if the player lets go between the house and the border.
  return a.id === t.home ? x < a.x - 32 : a.region === 0 && x >= Network.region(0).x + Network.AREA_W / 2;
}
function wire(a, b) {
  if (s.outside?.phase === "offer" && a.region !== b.region && [a.id, b.id].includes(s.outside.home))
    return townOffer();
  if (a === b) {
    setTool("select");
    return;
  }
  const error = game.wireError(a, b);
  if (error) {
    game.recordTrial(a, b, "rejected");
    notice(error, true);
    board.clearPreview();
    return;
  }
  const e = game.wire(a, b);
  if (!e) return;
  clearNotice();
  setTool("select");
  const site = [a, b].find((n) => n.kind === "radio");
  finish(site ? "基地局に " + game.radioLoad(site) + " 軒が無線接続" : "", e.id, true, "cable");
}
function build(kind, p, multiple = false) {
  const error = game.placeError(kind, p.x, p.y);
  if (error) {
    notice(error, true);
    if (game.canPay(COST[kind])) board.ghost(kind, p, true, chosen);
    return false;
  }
  const n = game.add(kind, p.x, p.y, kind === "santa" ? chosen : null);
  if (!n) return false;
  clearNotice();
  setTool(multiple && game.canPay(COST[kind]) ? kind : "select");
  finish(n.kind === "radio" ? hw.radioGuide(n) + " の順に接続しましょう" : "", n.id, true, "build");
  return true;
}
function tap(n, p, multiple = false) {
  if (shelf || (hardwareOpen && !building())) {
    setTool("select");
    return;
  }
  if (tool === "erase") return;
  if (building()) {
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
    else if (n) Inspection.open(n, p);
    else setTool("select");
    return;
  }
  if (!n) {
    setTool("select");
    return;
  }
  // A first tap also exposes Info on the initial map and unwired homes.
  // Reading Info cancels the shortcut so inspecting the next part is safe.
  const first = obj();
  const unwired = (v) => ["santa", "home"].includes(v.kind) && !game.neighbors(v).length;
  if (Inspection.pairOnTap && first !== n && n.kind !== "link") {
    if (unwired(first) || ((hw.device(first) || (s.opening && first.kind === "santa")) && unwired(n))) {
      wire(first, n);
      return;
    }
  }
  Inspection.open(n, p, true);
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
  board.svg.dataset.tool = cursor(tool);
  board.clearPreview();
  dock.classList.remove("lifting");
}
dock.addEventListener("pointerdown", (e) => {
  suppressClick = null;
  const b = e.target.closest('[data-build],[data-device],[data-tool="router"]');
  if (!b || b.disabled || modal || e.button !== 0 || paletteDrag) return;
  paletteDrag = {
    p: position(e),
    id: e.pointerId,
    button: b,
    kind: b.dataset.build ? "santa" : b.dataset.device || (isDevice(tool) ? tool : "router"),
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
  board.svg.dataset.tool = cursor(held.kind);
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
  // Prefer the clicked segment when inspecting a cable. The magnetic area
  // still wins when a player is wiring up an endpoint, especially by touch.
  if (
    (tool === "erase" || (tool === "select" && !s.opening && !src && e.pointerType === "mouse")) &&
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
  if (crossingTown(a, p)) {
    if (gesture) gesture.crossed = true;
    board.preview(a, p, null, null, false);
    $("townGuide").classList.add("crossing");
    return;
  }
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
// Suppress native middle-click scrolling on the playfield only. Scrolling the
// wheel still zooms around the pointer, independent of the pan preference.
for (const event of ["mousedown", "auxclick"]) {
  svg.addEventListener(event, (e) => {
    if (e.button === 1) e.preventDefault();
  });
}
// Selection may pan the map and put an orbit command under the finger on
// pointerup. The map already handles taps via pointer events. Suppress the
// subsequent compatibility click so it cannot activate that new command.
svg.addEventListener(
  "touchstart",
  (e) => {
    if (e.cancelable) e.preventDefault();
  },
  { passive: false },
);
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
    start: panOnly ? null : src || (n && n.kind !== "link" && ["select", "link"].includes(tool) ? n : null),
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
    if (Network.dist(gesture.p, p) > 5) gesture.moved = true;
    if (!gesture.moved) return;
    if (!gesture.panOnly && building()) {
      const q = snap(p);
      board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), chosen);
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
  } else if (src) linkPreview(src, p);
  else if (building()) {
    const q = snap(p);
    board.ghost(tool, q, !!game.placeError(tool, q.x, q.y), chosen);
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
  if (!drag.moved || building()) tap(drag.n, p, e.shiftKey);
  else if (drag.start) {
    const b = board.nearest(p, 42);
    if (drag.crossed || crossingTown(drag.start, p)) return townOffer();
    if (b && b !== drag.start) wire(drag.start, b);
    else {
      game.recordTrial(drag.start, null, "released");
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
  if (e.key === "Escape" && !$("townOffer").hidden && !modal) {
    action("town-close");
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!modal && e.key === "Escape" && (e.repeat || TrafficLog.collapse() || Inspection.dismiss())) {
    e.preventDefault();
    return;
  }
  if (!modal && TrafficLog.expanded) return;
  if (["SELECT", "INPUT"].includes(e.target.tagName)) return;
  if (modal) {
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
  if (
    e.code === "Space" &&
    e.target.closest?.("#commands button,#panel button,#hardware button,#partInfo,#trafficLog")
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) changeSpeed(!speed ? prior : 0);
  } else if (e.key === "Escape" || e.key === "q") {
    const idle = !gesture && !shelf && !hardwareOpen && !pick && !src && !paletteDrag && tool === "select";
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
    if (!toolOpen(action)) return;
    if (action === "router" && game.canPay(COST.router)) {
      setTool(tool === "router" ? "select" : "router");
      return;
    }
    if (shelf && ["1", "2"].includes(e.key) && game.canPay(COST.santa)) {
      chosen = e.key === "1" ? "toy" : "game";
      setTool("santa");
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
if (game.migratedLinks)
  notice("旧配線 " + game.migratedLinks + " 本を外して返金しました。配送テストで接続先を確認できます");
else if (game.rewiredHomes) notice("直結していた家を拠点ルーターにつなぎ替えました");
const requestedLesson = new URLSearchParams(location.search).get("lesson");
if (requestedLesson) beginPractice(requestedLesson, true);
