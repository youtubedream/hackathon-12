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
  ["link", "wire", "回線", `2点を選んで接続　${COST.link} yen〜`],
  ["router", "hammer", "設備", "ルーターなどの設備を選んで置く"],
  ["santa", "santa", "サンタ", "専門を選択"],
  ["erase", "eraser", "撤去", "設備や回線を長押しして撤去"],
  ["security", "flask-conical", "研究", "通信の技術を導入"],
];
const query = new URLSearchParams(location.search);
// Nothing in a debugging session reaches the real saves.
const debugging = query.get("debug") === "1";
const key = "santa-network.v3";
// A reviewer may try several builds on the same workers.dev origin.
const previewNumbers = query.getAll("pr");
const saveKey =
  previewNumbers.length === 1 && /^[1-9][0-9]{0,8}$/.test(previewNumbers[0])
    ? key + ".pr-" + previewNumbers[0]
    : key;
let storageReady = true;
const memory = new Map();
function read(k, initial) {
  if (memory.has(k)) return JSON.parse(memory.get(k)) ?? initial;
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
  if (debugging) return;
  try {
    localStorage.setItem(saveKey + k, text);
  } catch {
    storageReady = false;
  }
}
const bank = (sandbox) => (sandbox ? ".sandbox" : ".game");
// The night has new rules: fewer houses, and an end at dawn. A town and a
// record from before are set aside, never deleted. The menu can open them.
if (read(".rules", 1) !== 2) {
  for (const k of [bank(false), bank(true), ".best"]) {
    const data = read(k, null);
    if (data === null || data.perTown !== undefined) continue;
    write(".old" + k, data);
    write(k, null);
  }
  write(".rules", 2);
}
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
// The seed of the hills and of the planet. The same number gives the same world.
const randomSeed = () => 1 + Math.floor(Math.random() * 999);
let game = saved || Network.fresh(mode, randomSeed());
let s = game.s,
  board = new Board(game);
const previousSpeed = read(".speed", 1);
let speed = saved && !s.opening ? 0 : 1,
  prior = saved && !s.opening && [0.5, 1, 2, 4].includes(previousSpeed) ? previousSpeed : 1,
  tool = "select",
  src = null,
  gesture = null,
  pick = 0,
  modal = "",
  timer;
let context, master;
let moving = null;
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
  Realm.settle();
  write(bank(s.sandbox), { ...s, events: [] });
  write(".world" + bank(s.sandbox), Realm.save());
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
  $("notice").innerHTML = icon(error ? "circle-alert" : "circle-check") + `<span>${text}</span>`;
  timer = setTimeout(() => $("notice").replaceChildren(), 2600);
}
// In words for labels that are read aloud, as a tag for the eye.
const money = (n) => (s.sandbox || !n ? "無料" : Units.words(n));
const priceTag = (n) => (s.sandbox || !n ? "無料" : Units.yen(n));
const setText = (id, text) => {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
};

const riskNow = () => (s.attack && s.attack.status !== "blocked" && s.attack.until > s.time ? s.attack : null);
const atRisk = () => !!riskNow();
const specialist = () => game.unlocked("specialization");
const available = () => game.buildOptions().filter((k) => Object.hasOwn(devices, k));
// The one part that is shown before it can be used, with what it needs.
const lockedPart = () => (game.unlocked("research") && !hw.allowed(s, "isp") && !game.teachingISP() ? "isp" : "");
const toolOpen = (id) =>
  id === "santa"
    ? specialist()
    : id === "security"
      ? game.unlocked("research")
      : id === "router"
        ? available().length > 0
        : true;
const advanced = () => game.unlocked("build");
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
let purseFlash = null;
function updatePoints() {
  // The speed of delivery and the balance are two things. Building something
  // lowers the balance and leaves the speed alone.
  const speedNow = Realm.net ? Realm.net.pps() : game.pps(),
    [pace, step] = Units.scale(speedNow);
  setText("pps", pace);
  setText("ppsUnit", step + "PPS");
  const wallet = document.querySelector(".wallet");
  wallet.title = "1秒あたりの平均配達数（直近30秒）";
  wallet.setAttribute("aria-label", "配送速度 " + Units.pps(speedNow) + "　配送状況を表示");
  const next = Realm.practice ? Math.floor(Realm.net.s.money) : s.points;
  if (shownPoints === next) return;
  const value = $("purse");
  if (shownPoints !== null && !s.sandbox && !reduced.matches) {
    const f = $("points");
    // Asking the page for running animations would lay out the whole map.
    purseFlash?.cancel();
    purseFlash = f.animate([{ color: next > shownPoints ? "#008662" : "#de4434" }, { color: "#263944" }], {
      duration: 400,
    });
  }
  shownPoints = next;
  setText("points", s.sandbox ? "∞" : Units.held(next));
  setText("pointsUnit", s.sandbox ? "" : "yen");
  value.title = s.sandbox ? "サンドボックス" : "残高 " + format(next) + " yen";
  value.setAttribute("aria-label", s.sandbox ? "残高 無制限" : "残高 " + Units.held(next) + " yen");
}
const isDevice = (kind) => Object.hasOwn(devices, kind);
const building = () => isDevice(tool) || tool === "santa" || tool === "move";
const cursor = (kind) => (isDevice(kind) || kind === "move" ? "router" : kind);
let hardwareOpen = false,
  deviceKey = "";
function deviceHint(kind) {
  const spec = devices[kind];
  setText("deviceHint", spec ? spec.hint : "設備を選んで地図を押してください。\nドラッグでも置けます。");
}
function updateHardware() {
  $("hardware").hidden = !hardwareOpen;
  for (const b of document.querySelectorAll('[data-act="auto"]')) {
    b.hidden = false;
    b.disabled = s.works < 1;
    const on = !b.disabled && s.autoWire;
    b.setAttribute("aria-checked", on);
    b.title = b.disabled ? "研究の「AUTO配線」で解放" : "建設時に近くの設備へつなぐ";
    b.setAttribute("aria-label", "AUTO配線 " + (b.disabled ? b.title : on ? "ON" : "OFF"));
    b.querySelector("b").textContent = b.disabled ? "要研究" : on ? "ON" : "OFF";
  }
  const category = $("tools").querySelector('[data-tool="router"]');
  if (!category) return;
  category.setAttribute("aria-expanded", hardwareOpen);
  if (!hardwareOpen) return;
  const kinds = available();
  const locked = lockedPart();
  const signature = kinds.map((k) => k + game.price(k)).join("/") + locked;
  const list = $("deviceList");
  if (deviceKey !== signature) {
    deviceKey = signature;
    list.innerHTML = kinds
      .map((k) => {
        const spec = devices[k],
          cost = money(game.price(k));
        return `<div class="ware"><button data-device="${k}" aria-label="${spec.label}　${cost}">
        ${icon(spec.icon)}<span>${spec.label}<small>${priceTag(game.price(k))}</small></span></button>${aboutButton(k, spec.label)}</div>`;
      })
      .join("");
    if (locked)
      list.insertAdjacentHTML(
        "beforeend",
        `<div class="ware locked"><button data-research="business-0" aria-label="${devices[locked].label} 研究「ISPになる」が必要です">
        ${icon(devices[locked].icon)}<span>${devices[locked].label}<small>${icon("lock")}ISPになる</small></span></button>${aboutButton(locked, devices[locked].label)}</div>`,
      );
    list.style.setProperty("--cols", list.children.length > 8 ? 5 : Math.min(4, list.children.length));
    deviceHint();
  }
  for (const b of list.querySelectorAll("[data-device]")) {
    b.disabled = !game.canPay(game.price(b.dataset.device));
    b.setAttribute("aria-pressed", b.dataset.device === tool && !b.disabled);
  }
}
const aboutButton = (kind, label) =>
  `<button class="about" data-about="${kind}" aria-label="${label}の説明" title="${label}の説明">i</button>`;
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
    const open = !hardwareOpen;
    setTool("select");
    hardwareOpen = open;
    deviceHint();
    updateTools();
    if (open && document.activeElement?.matches(":focus-visible"))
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
  if (s.guide || s.sandbox || s.ended || s.consoleIntroduced || !specialist()) return false;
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
  const picked = isDevice(tool) ? tool : "";
  const cheapest = Math.min(...available().map((k) => game.price(k)));
  const signature = [
    s.sandbox,
    ...tools.map(([id]) => toolOpen(id)),
    chosen,
    tool === "santa",
    picked,
    game.price("santa"),
  ].join("/");
  if (signature !== toolKey) {
    toolKey = signature;
    bar.innerHTML = tools
      .map(([id, ic, label, desc], i) => {
        if (!toolOpen(id)) return "";
        if (id === "router" && picked) {
          ic = devices[picked].icon;
          label = devices[picked].label;
        }
        const cost = id === "router" ? picked && game.price(picked) : id === "link" ? COST.link : id === "santa" ? game.price(id) : 0;
        const price = cost && !s.sandbox ? '<b class="price">' + Units.yen(cost) + "</b>" : "";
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
        (k) => `<div class="ware"><button data-build="${k}" aria-label="${jobName(k)}サンタ　${money(game.price("santa"))}">
      <span class="portrait">${icon("santa")}${icon(k, "specialty " + k)}</span>
      <span>${jobName(k)}<small>${priceTag(game.price("santa"))}</small></span>
    </button>${aboutButton("santa", jobName(k) + "サンタ")}</div>`,
      )
      .join("");
  }
  const guide = needsSantaHint();
  for (const b of bar.querySelectorAll("[data-tool]")) {
    const id = b.dataset.tool;
    const selected = shelf
      ? id === "santa"
      : id === "router"
        ? hardwareOpen || isDevice(tool)
        : id === (tool === "move" ? "select" : tool) && !hardwareOpen;
    b.classList.toggle("active", selected);
    if (id !== "security") b.setAttribute("aria-pressed", selected);
    if (id === "santa") {
      b.setAttribute("aria-expanded", shelf);
      b.classList.toggle("requested", guide && !shelf);
      if (guide) b.setAttribute("aria-description", "ゲーム機サンタを待っている家があります");
      else b.removeAttribute("aria-description");
    }
    b.classList.toggle(
      "short",
      !game.canPay(id === "router" ? cheapest : id === "santa" ? game.price(id) : id === "link" ? COST.link : 0),
    );
    if (id === "security") b.classList.toggle("warning", atRisk());
  }
  for (const b of subs.querySelectorAll("[data-build]")) {
    b.disabled = !game.canPay(game.price("santa"));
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
  offer.querySelector(".exchangeArt").innerHTML = valley("exchange");
  offer.querySelector(".townPrices").innerHTML = `<div><b>最初の1軒まで</b><b>${Units.yen(townPrice)}</b></div>
    <small>契約時 ${Units.yen(Network.ISP_FEE)} ＋ 手動配線 ${Units.yen(COST.link)} × 2本</small>
    <div>隣町の2軒目から<b>1軒 ${Units.yen(COST.link)}</b></div>`;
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
  bar.hidden = s.guide;
  if (s.guide) return;
  const t = s.outside;
  if (!$("townOffer").hidden) {
    const sign = $("townOffer").querySelector(".townSign");
    sign.disabled = !game.canPay(townPrice);
    sign.innerHTML = sign.disabled
      ? `契約と配線まで あと ${Units.yen(townPrice - s.points)}`
      : `ISPと契約　${Units.yen(Network.ISP_FEE)}`;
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
            ? `点線に沿ってつなごう　残り${pending}本`
            : "新しい町へ配達中"
          : "町外の2軒目　ヒント";
    setText("goaltext", label);
    bar.dataset.act = "town";
    delete bar.dataset.focus;
    bar.classList.remove("scheduled", "achieved", "full");
    bar.title = "町外配送の案内を開く";
    bar.setAttribute("aria-label", label + "。町外配送の案内を開く");
    goalKey = "";
    return;
  }
  const { done, total, n, remaining: gap } = game.growth();
  const remaining = t?.phase === "done" && !t.trial ? 0 : gap;
  const delay = remaining === 0 && s.nextHome > s.time ? Math.ceil(s.nextHome - s.time) : 0;
  // The presents are there and still nobody comes: say why, and lead there.
  const held = remaining || delay ? "" : game.held();
  const lone = held && held !== "late" ? game.unsettled() : null;
  const spot = lone || (held && game.bottleneck());
  bar.classList.toggle("full", !!held);
  if (held) {
    // With every late letter on the road there is no single spot to show.
    if (spot) {
      bar.dataset.focus = spot.id;
      bar.removeAttribute("data-act");
    } else {
      bar.dataset.act = "stats";
      delete bar.dataset.focus;
    }
    if (goalKey === held) return;
    goalKey = held;
    bar.classList.remove("scheduled", "achieved");
    const [label, tip] = {
      late: ["混雑を解消すると次の家が建ちます", "混んでいる所を見る"],
      line: [n < Network.PACE ? "すべての家をつなぐと次の町に進めます" : "この家をつなぐと次の家が建ちます", "つながっていない家を見る"],
    }[held];
    setText("goaltext", label);
    bar.title = tip;
    bar.setAttribute("aria-label", $("goaltext").textContent + "。" + bar.title);
    return;
  }
  if (bar.dataset.act !== "stats" || ["line", "late"].includes(goalKey)) {
    bar.dataset.act = "stats";
    delete bar.dataset.focus;
    bar.title = "次の家までの配達数";
    bar.classList.remove("achieved");
  }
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
  const total = Realm.net ? Realm.net.s.delivered : s.delivered;
  const delivered = compact(total);
  setText("score", delivered);
  setText("rep", s.sandbox ? "—" : s.rep);
  setText("level", s.security);
  $("deliveries").setAttribute("aria-label", "配達数 " + total);
  $("reputation").setAttribute("aria-label", s.sandbox ? "評判の制限なし" : "評判 " + s.rep);
  $("security").setAttribute("aria-label", "セキュリティ Lv. " + s.security);
  $("security").hidden = s.security === 0 && !atRisk();
  // On a phone the second row shares space with the pause indicator.
  // Count the displayed digits and suffixes without measuring the map.
  const digits = delivered.length + $("points").textContent.length;
  $("balance").classList.toggle("long-counts", digits > ($("security").hidden ? 9 : 6));

  document.body.classList.toggle("guided", s.guide);
  $("rep").classList.toggle("low", s.rep <= 30);
  Night.hud();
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
  const factor = Alarm.slow() ? 0.25 : prior;
  if (pace.dataset.factor !== String(factor)) {
    pace.dataset.factor = String(factor);
    pace.innerHTML = factor + "<span>×</span>";
    pace.classList.toggle("fast", factor > 1);
    pace.classList.toggle("slow", factor < 1);
    pace.setAttribute("aria-label", "ゲーム速度 " + factor + "倍");
  }
  setText(
    "modeTag",
    [
      debugging ? "デバッグ中・保存なし" : "",
      s.sandbox ? "サンドボックス" : "",
      !current && !modal && !s.ended ? "一時停止中" : "",
    ]
      .filter(Boolean)
      .join("　"),
  );
  updateGoal();
  updateTools();
  const hint = $("hint");
  const instruction =
    tool === "move"
      ? "移動先を押す（Esc で中止）"
      : isDevice(tool)
        ? devices[tool].label + "を置く場所を選ぼう" + (tool === "firewall" ? "。線の上にも置けます" : "")
        : tool === "santa"
          ? jobName(chosen) + "サンタを置く場所を選ぼう"
          : tool === "link" && !src
            ? "つなぎたい設備を2つ、順番に押そう"
            : src && !gesture
              ? "接続先を選ぼう"
              : "";
  // The tutorial already identifies a placement and points to its tool.
  setText("hint", s.guide && !src ? "" : instruction);
  Alarm.hud();
  TrafficLog.renderOps();
  Jams.refresh();
  Atlas.badge();
  Villages.update();
  Realm.render();
  Coach.update();
  Debug?.update();
}
function changeSpeed(v) {
  if (s.ended || modal) return;
  if (Dismantle.holding) stopGesture();
  if (v) prior = v;
  speed = v;
  hud();
}
function resetSelection() {
  Villages.close();
  pick = 0;
  src = null;
  moving = null;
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
let puffs = 0;
function handleEvents() {
  TrafficLog.sync(s.traffic);
  for (const e of s.events) {
    if (e.type === "delivered") {
      if (s.regions < 3 || board.zoom > 1.4 || s.delivered % 4 === 0)
        board.float(e.id, s.sandbox ? "✓" : "+" + e.gain);
      if (s.delivered === 1 || s.delivered % 100 === 0) playSound("pay");
      if (!s.sandbox && s.perTown !== undefined && s.started && s.delivered > best) {
        best = s.delivered;
        write(".best", best);
      }
    } else if (e.type === "night") {
      Coach.learned();
      playSound("improve");
      notice("3軒の接続が完了！　朝6時まで配達しよう");
    } else if (e.type === "tip") {
      Coach.tell(e.topic);
    } else if (e.type === "outsideDone") {
      $("townOffer").hidden = true;
      board.townGuide();
      if (!board.manual) board.fit();
      notice("町の外へ初配達！");
      playSound("improve");
    } else if (e.type === "changed") {
      board.redraw(e.id);
      notice("サンタの専門を変更しました");
      if (pick && obj()) Inspection.open(obj());
    } else if (e.type === "home") {
      if (s.regions === 4 && game.homes().filter((v) => v.region === 3).length === 1) Coach.tell("expansion");
      board.redraw(e.id);
      if (game.parent(game.nodes.get(e.id))?.kind === "radio") board.float(e.id, "電波で接続");
      if (!gesture && !src && !pick && !shelf && !paletteDrag && tool === "select") board.follow();
      else board.queuedFit = true;

      if (s.outside?.home === e.id) Coach.tell("outside");
      playSound("home");
    } else if (e.type === "recovered") {
      board.float(e.id, "迂回");
    } else if (e.type === "loss" || e.type === "late") {
      board.float(e.id, e.type === "late" ? "遅延" : "ロス", true);
      if (e.type === "late") playSound("warn");
    } else if (e.type === "attack") {
      playSound("warn");
    } else if (e.type === "protected") {
      board.float(e.id || s.attack?.home, "防御");
      if (e.text) notice(e.text);
    } else if (e.type === "junk") {
      if (e.result === "filtered" && ++puffs % 3 === 1) board.float(e.id, "破棄");
    } else if (e.type === "floodOver") {
      notice(
        e.bonus
          ? `攻撃を防いだ！　にせの手紙を ${e.filtered} 通遮断　${Units.yen(e.bonus, "+")}`
          : `攻撃が終了。にせの手紙が ${e.rejected} 通サンタに届きました`,
      );
      if (e.bonus) playSound("improve");
    } else if (e.type === "gift") {
      Night.offer = true;
    } else if (e.type === "dawn") {
      save();
      playSound("improve");
      show("dawn");
    } else if (e.type === "calm") {
      Alarm.over(e);
    } else if (e.type === "incident") {
      if (e.amount) board.float(e.id, "評判 −" + e.amount, true);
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
  game.observer = Care.watch;
  RealLab.clear();
  TrafficLog.reset();
  board.onTransform = () => {
    if (pick) Inspection.position();
    if (Dismantle.subject) Dismantle.place();
    Jams.refresh();
  };
  Realm.load(read(".world" + bank(s.sandbox), null));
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
      let rate = Alarm.rate(), advance = elapsed * rate;
      // Nobody moves in while the player is away looking at the globe.
      game.away = Globe.open;
      debt += advance;
      while (debt >= DT && !s.ended) {
        game.tick();
        debt -= DT;
        // The first tick of an attack can land halfway through a fast
        // frame. Only the unused fraction should run at the new speed.
        const next = Alarm.rate();
        if (rate !== next) {
          const remaining = debt * next / rate;
          advance += remaining - debt;
          debt = remaining;
          rate = next;
        }
      }
      Realm.advance(advance);
      if (s.events.length || s.ended) handleEvents();
      board.draw(debt);
    } else if (moving) board.draw(debt);
    if (now - poll > 220) {
      hud();
      if (pick) Inspection.values();
      Dismantle.refresh();
      if (Night.offer && s.gift && !Alarm.shown && !modal && !gesture && !src && !pick && !paletteDrag && tool === "select" && !shelf && !hardwareOpen)
        show("gift");
      poll = now;
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  function syncViewport() {
    if (Globe.rise > 0 && Globe.rise < 0.5) return;
    const rect = board.svg.getBoundingClientRect();
    if (!rect.width || !rect.height || (rect.width === board.w && rect.height === board.h)) return;
    stopGesture();
    board.resize();
    updateTools();
    if (pick) Inspection.position(true);
    if (modal === "over") Results.center();
    Realm.render(true);
    Globe.refresh();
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
  const held = gap ? "" : game.held();
  const next = game.teachingISP()
    ? "町外の初配達後"
    : held
      ? { late: "混雑が解消したら", line: "家をつないだら" }[held]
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
      ${game.radios.length ? row("基地局 / 電波でつながる家", game.radios.length + " 局 / " + homes.filter((h) => game.parent(h)?.kind === "radio").length + " 軒") : ""}
      ${row("往復の平均", s.delivered ? game.averageResponse().toFixed(1) + " 秒" : "—")}
      ${s.routing >= 4 ? row("迂回成功", format(s.recovered) + " 件") : ""}
      ${row("希望別の軒数", icon("toy", "toy") + " " + byJob("toy") + "　" + icon("game", "game") + " " + byJob("game"))}
      ${!over && !s.guide ? row("次の家まで", next) : ""}
      ${row("送信した手紙", format(s.requests) + " 通")}
      ${s.sandbox ? "" : row("配達収入（直近30秒）", `<span class="yen">+${game.rate().toFixed(1)} <abbr>yen</abbr></span> / 秒`)}
      ${row("遅延 / パケットロス", format(s.late) + " 件 / " + format(s.lost) + " 件")}
      ${s.sandbox ? "" : row("悪い子の被害 / 防いだ数", format(s.incidents) + " 件 / " + format(s.blocked) + " 件")}
      ${s.queries ? row("保存中の住所（DNS）", format(s.cacheHits) + " / " + format(s.queries) + " 件") : ""}
    </div>
    ${townRecord()}`;
}
function settings() {
  const alt = read(bank(!s.sandbox), null);
  const mode = s.sandbox ? "通常モード" : "サンドボックス";
  return `<h2 class="sr" id="modal-title">メニュー</h2><button data-act="close" aria-label="閉じる" class="close">${icon("x")}</button>
    <div class="pauseMenu">
      <div class="pauseBrand">${icon("postmark")}<strong>Stanter net</strong></div>
      <div class="pauseNav">
        ${button("close", "ゲームに戻る<kbd>Esc</kbd>", "continue")}
        ${button("stats", "配送状況<kbd>P</kbd>")}
        ${RealLab.available ? button("lab", "実機で確かめる") : ""}
        ${button("help", "遊び方<kbd>H</kbd>")}
        ${button("switch", mode + (alt ? "に戻る" : ""))}
        ${read(".old" + bank(s.sandbox), null) ? button("swap-town", s.perTown === undefined ? "今の町に戻る" : "前の町をひらく") : ""}
        ${button("new", "最初から")}
      </div>
      <div class="pauseOptions">
      <div class="soundLine">
        <button id="sound" data-act="sound" aria-label="${sound && volume ? "消音" : "消音を解除"}">${icon(sound && volume ? "volume-2" : "volume-x")}</button>
        <label for="volume">効果音</label><input id="volume" type="range" min="0" max="100" step="1" value="${Math.round((sound ? volume : 0) * 100)}"><output id="loudness" for="volume">${Math.round((sound ? volume : 0) * 100)}%</output>
      </div>
      <div class="panLine" role="group" aria-label="地図の移動に使うボタン">
        ${icon("mouse")}<span>地図移動</span>
        <span class="panOptions">
          <button data-pan="middle" aria-pressed="${panButton === "middle"}" title="ホイールを押し込んでドラッグ">ホイール押し込み</button>
          <button data-pan="left" aria-pressed="${panButton === "left"}" title="地図の余白を左ドラッグ">左クリック</button>
        </span>
      </div>
      ${button("credits", "参考作品・素材", "creditLink")}
      </div>
      ${storageReady ? "" : '<p class="problem">保存できません。画面を閉じると進行状況が失われます。</p>'}
    </div>`;
}
let menuChild = false;
function show(type) {
  stopGesture();
  const previous = modal;
  menuChild = modal === "settings" && ["stats", "help", "credits", "confirm", "lab"].includes(type);
  modal = type;

  clearNotice();
  const el = $("modal");
  let html = "";
  if (type === "help" || type === "credits") {
    html = Handbook.render(type);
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
            ? `新しい家を同じ町の PoP ${local.id} に1本の線でつなぎます。追加料金は ${Units.yen(COST.link)} です。` +
              (game.reaches(local) ? "" : "この PoP からサンタまでの経路も必要です。")
            : "この町に PoP を置き直して、サンタ側の PoP へつなぎましょう。"
          : `家をこの町の PoP ${t.local} に、サンタ側の PoP ${t.base} をルーターにつなぎましょう。順番はどちらが先でも構いません。家と同じ町に担当のサンタとルーターを置き、家をそのルーターにつなぐ方法もあります。`
      }</p>
      ${townRecord()}${button("close", "地図に戻る", "primary")}`;
  } else if (type === "gift") {
    Night.offer = false;
    html = Night.gift();
  } else if (type === "dawn") {
    html = Night.dawn();
  } else if (type === "world-result") {
    html = Realm.result();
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
  } else if (type === "lab") {
    html = RealLab.render({ title, button }, { nodes: s.nodes, links: s.links, selected: labHome() });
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
      : ["settings", "dawn", "gift", "world-result"].includes(type)
        ? el.querySelector(".continue")
        : type === "help" || type === "credits"
          ? el.querySelector("[data-topic]")
          : type === "over"
            ? $("modal-title")
            : type === "confirm"
              ? el.querySelector('[data-act="close"]')
              : el.querySelector(".close,button");
  focus?.focus({ preventScroll: true });
  if (type === "security") focus?.scrollIntoView({ block: "nearest" });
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
function restart(sandbox, resume = false, seed = randomSeed()) {
  if (resume) save();
  const previous = resume ? restored(sandbox) : null;
  const world = previous && read(".world" + bank(sandbox), null);
  loadGame(previous || Network.fresh(sandbox, seed), previous && !previous.s.opening ? 0 : 1, 1, world);
  save();
}
// Trade places with the town kept from the earlier rules.
function swapTown() {
  const k = bank(s.sandbox),
    next = Network.restore(read(".old" + k, null));
  if (!next) return;
  save();
  const world = read(".old.world" + k, null);
  write(".old" + k, read(k, null));
  write(".old.world" + k, read(".world" + k, null));
  loadGame(next, 0, 1, world);
  save();
}
function loadGame(next, pace, preferred, world = null) {
  stopGesture();
  Globe.close();
  resetSelection();
  Results.reset();
  $("modal").close();
  $("townOffer").hidden = true;
  Atlas.close(true);
  modal = "";
  menuChild = false;
  game = next;
  s = game.s;
  RealLab.clear();
  TrafficLog.reset();
  board.g = game;
  board.sel = 0;
  $("fx").replaceChildren();
  $("notice").replaceChildren();
  board.resize();
  shownPoints = null;
  goalKey = "";
  toolKey = "";
  deviceKey = "";
  game.observer = Care.watch;
  Coach.reset();
  Night.reset();
  Alarm.reset();
  Realm.load(world);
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
function changeSpecialty(n, job) {
  const cancel = n.job === job;
  game.changeJob(n, job);
  finish(cancel ? "変更予約を取り消しました" : n.nextJob ? "専門変更を予約しました" : "専門を変更しました");
  Inspection.open(n);
}
// The home picked on the map, if one is. Real packets are sent from a single home.
function labHome() {
  const picked = obj();
  return picked?.kind === "home" ? picked.id : undefined;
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
      if (!game.signISP()) return notice("境界の近くに、PoP を置くための空き地が必要です。", true);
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
      changeSpeed(Alarm.next());
      break;

    case "close":
      if (modal) closeModal();
      else setTool("select");
      break;
    case "swap-town":
      swapTown();
      break;
    case "lab":
      show("lab");
      break;
    case "lab-run":
      RealLab.run({
        nodes: s.nodes,
        links: s.links,
        selected: labHome(),
        time: () => s.time,
        base: () => s.traffic.at(-1)?.no ?? 0,
      });
      break;
    case "lab-log":
      menuChild = false;
      closeModal();
      TrafficLog.open("mail");
      break;
    case "tip-close":
      Coach.next();
      break;
    case "move":
      if (game.canMove(n)) {
        setTool("select");
        moving = n;
        tool = "move";
        board.svg.dataset.tool = "router";
        board.carry(n, n, "");
        hud();
      }
      break;
    case "switch":
      restart(!s.sandbox, true);
      break;
    case "new":
      show("confirm");
      break;
    case "retry":
      restart(s.sandbox, false, clamp(Math.round(Number($("seed")?.value)) || randomSeed(), 1, 999));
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
    case "auto":
      if (s.works < 1) break;
      s.autoWire = !s.autoWire;
      Atlas.refreshSelection();
      hud();
      save();
      break;
    case "areas":
      Atlas.toggle();
      break;
    case "orbit":
      if (modal) closeModal();
      Atlas.close(true);
      Globe.launch();
      break;
    case "land":
      Globe.land();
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
  else if (d.offer) Remedy.press(d.offer);
  else if (d.alarm) Alarm.press(d.alarm);
  else if (d.log) { Inspection.dismiss(false); TrafficLog.open("ops", +d.log); }
  else if (d.autoIp) Remedy.automatic(+d.autoIp);
  else if (d.about) Inspection.explainKind(d.about, b);
  else if (d.gift) Night.take(d.gift);
  else if (d.tech) Research.buy(d.tech);
  else if (d.research) {
    show("security");
    Research.choose(d.research, true);
  } else if (d.expand) {
    const sw = obj();
    const pc = game.expandDC(sw, d.expand);
    if (!pc) return notice("接続口、残高、空き地のいずれかが足りません", true);
    finish(jobName(pc.job) + "サンタを増設しました", pc.id, true, "build");
    Inspection.open(sw);
  } else if (d.filter) {
    if (game.setFilter(obj(), d.filter)) {
      const wall = obj();
      finish("", 0, false);
      Inspection.open(wall);
    }
  } else if (d.provider) {
    const n = obj();
    if (game.setProvider(n, d.provider === "own")) {
      finish("", n.id, true, "cable");
      Inspection.open(n);
    }
  } else if (d.device) setTool(d.device);
  else if (d.goods || d.period || d.report) Reports.filter(game, d);
  else if (d.jump) jump(+d.jump);
  else if (d.focus) jump(+d.focus);
  else if (d.fleet) {
    Atlas.command(d.fleet);
  } else if (d.frontier !== undefined) {
    Villages.select(Number(d.frontier));
  } else if (d.area !== undefined) {
    Atlas.visit(Number(d.area));
  } else if (d.build) {
    chosen = d.build;
    setTool("santa");
  } else if (d.tool) toolClicked(d.tool);
  else if (d.speed !== undefined) {
    if (+d.speed) Alarm.choose();
    changeSpeed(+d.speed);
  }
  else if (d.zoom) {
    if (d.zoom === "reset") Globe.open ? Globe.whole() : board.fit();
    else board.step(d.zoom === "+" ? 1.3 : 1 / 1.3);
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
  const job = e.target.dataset.policy,
    n = game.nodes.get(+e.target.dataset.part);
  if (!job || n?.kind !== "home" || n.job !== job) return;
  n.policy[job] = +e.target.value;
  game.revision++;
  board.select(n.id);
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
// From any message, list or log to the part it is about.
function jump(id) {
  const n = Care.partOf(game, id);
  if (!n || s.ended) return;
  menuChild = false;
  closeModal();
  TrafficLog.shut();
  Atlas.close(true);
  setTool("select");
  board.focusHome(mapAnchor(n));
  Inspection.open(n);
}
function chooseSource(n) {
  if (n.kind !== "home" && game.usedPorts(n) >= portLimit(n)) {
    notice(hw.device(n) ? devices[n.kind].label + "に空いている接続口がありません" : "このサンタはすでに接続されています", true);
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
    // The next tap would be another cable, so say how to stop.
    notice(error + (src ? "<small>空いた所を押すと配線を中止できます</small>" : ""), true);
    board.clearPreview();
    return error;
  }
  const e = game.wire(a, b);
  if (!e) return;
  clearNotice();
  setTool("select");
  const site = [a, b].find((n) => n.kind === "radio");
  finish(site && game.uplink(site) ? "電波で " + game.radioLoad(site) + " 軒がつながりました" : "", e.id, true, "cable");
}
// Where a part would go: on top of another one, free ground, a new spot for
// the one being moved, or the middle of a cable for a firewall. The preview
// and the drop share it.
function placement(p, kind = tool, job = chosen) {
  const q = snap(p);
  const under = game.coverTarget(board.world(p));
  if (under && under !== moving) {
    const plan = moving
      ? game.coverPlan(under, moving.kind, moving.job, moving)
      : game.coverPlan(under, kind, kind === "santa" ? job : null);
    const at = { x: under.x, y: under.y };
    return { q: at, under, plan, error: plan.error, ...(plan.error || moving || plan.keep.length ? {} : brings(kind, at, under)) };
  }
  if (moving) return { q, error: game.placeError(moving.kind, q.x, q.y, moving) };
  const edge = game.spliceTarget(kind, board.world(p));
  if (edge) return { q, edge, error: game.spliceError(kind, edge, q.x, q.y) };
  return { q, error: game.placeError(kind, q.x, q.y), ...brings(kind, q) };
}
// The lines that automatic wiring would add at this spot.
function brings(kind, q, under = null) {
  if (s.works < 1 || !s.autoWire || !Network.PLUGS[kind]) return {};
  const shape = { id: s.nextId, kind, job: chosen, level: 0, ...q, region: game.regionAt(q)?.index ?? 0 };
  const { peers, price } = game.autoPlan(shape);
  return peers.includes(under) ? {} : { auto: { peers, price } };
}
// After building: plug it in, and say so when there was nothing to plug into.
function plugIn(n) {
  if (s.works < 1 || !s.autoWire || !Network.PLUGS[n.kind] || game.neighbors(n).length) return "";
  if (!game.autoPeers(n).length) return partName(n) + "を置きました。近くに接続できる設備がありません";
  const lines = game.autoConnect(n);
  if (!lines.length) return partName(n) + "を置きました。回線の費用が足りないため未接続です";
  const joined = n.kind === "radio" ? game.radioLoad(n) : 0;
  return (
    partName(n) + "を " + lines.map((e) => partName(game.nodes.get(Network.other(e, n.id)))).join("・") + " に自動でつなぎました" +
    (joined ? "　電波で " + joined + " 軒" : "")
  );
}
function showPlacement(p, kind = tool, job = chosen) {
  const { q, edge, under, plan, error, auto } = placement(p, kind, job);
  board.replacingPart(under, plan);
  if (moving) board.carry(moving, q, error);
  else board.ghost(kind, q, !!error, job, edge, auto?.peers);
  const swap = under && !error
    ? partName(under) + (plan.evict ? "を取り壊して建てます" : "と入れ替え") +
      (plan.cut.length ? `　線 ${plan.cut.length} 本が切れます` : plan.keep.length ? "　線はそのまま" : "") +
      (s.sandbox || !plan.price ? "" : plan.price > 0 ? "　" + Units.yen(plan.price) : "　" + Units.yen(-plan.price, "+"))
    : "";
  const line = !error && auto
    ? auto.peers.length
      ? "自動で " + auto.peers.map(partName).join("・") + " へつなぎます　" + (s.sandbox ? "" : Units.yen(auto.price, "+"))
      : "近くに接続先がないため、未接続で置きます"
    : "";
  board.tip(p, error || [board.survey, swap, line].filter(Boolean).join("<br>") || (edge ? "この線の途中に入れます" : ""), !!error, $("devicePreview").firstElementChild);
}
const partName = (n) => (n.kind === "home" ? "家" : n.kind === "santa" ? jobName(n.job) + "サンタ" : devices[n.kind].label);
function build(kind, p, multiple = false) {
  const { q, edge, under, plan, error } = placement(p, kind);
  if (error) {
    notice(error, true);
    if (moving || game.canPay(game.price(kind))) showPlacement(p, kind);
    return false;
  }
  if (under) {
    const n = moving
      ? game.cover(under, moving.kind, moving.job, moving)
      : game.cover(under, kind, kind === "santa" ? chosen : null);
    if (!n) return false;
    if (moving) game.refreshRadio();
    const plugged = moving ? "" : plugIn(n);
    setTool(multiple && !moving && game.canPay(game.price(kind)) ? kind : "select");
    finish(
      (plan.evict ? "家を取り壊しました。家族は同じ町に引っ越してきます" : plan.cut.length ? `入れ替えました。引き継げない線を ${plan.cut.length} 本外しました` : "") || plugged,
      n.id,
      true,
      "build",
    );
    return true;
  }
  if (moving) {
    const n = moving;
    if (!game.move(n, q.x, q.y)) return false;
    setTool("select");
    finish("", n.id, true, "build");
    return true;
  }
  const n = edge
    ? game.splice(kind, edge, q.x, q.y)
    : game.add(kind, q.x, q.y, kind === "santa" ? chosen : null);
  if (!n) return false;
  clearNotice();
  const plugged = edge ? "" : plugIn(n);
  setTool(multiple && game.canPay(game.price(kind)) ? kind : "select");
  finish(plugged, n.id, true, "build");
  return true;
}
function tap(n, p, multiple = false) {
  if (shelf || (hardwareOpen && !building())) {
    setTool("select");
    return;
  }
  if (tool === "erase") return;
  if (building()) {
    if (p) build(tool, p, multiple);
    return;
  }
  if (src) {
    if (!n || n.kind === "link") {
      setTool("select");
      notice("接続を中止しました。線の先を設備に重ねてから離してください");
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
  if (s.guide && Inspection.pairOnTap && first !== n && n.kind !== "link") {
    if (unwired(first) || ((hw.device(first) || (s.opening && first.kind === "santa")) && unwired(n))) {
      // What cannot be wired is shown instead, so that no choice gets stuck.
      const error = wire(first, n);
      if (error) {
        Inspection.open(n, p);
        notice(error, true);
      }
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
  const b = e.target.closest("[data-build],[data-device]");
  if (!b || b.disabled || modal || e.button !== 0 || paletteDrag) return;
  paletteDrag = {
    p: position(e),
    id: e.pointerId,
    button: b,
    kind: b.dataset.build ? "santa" : b.dataset.device,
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
  showPlacement(p, held.kind, held.job);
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
  build(held.kind, p, e.shiftKey);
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

// How far outside its outline a station still reacts, in pixels. A click and
// a drop use the same reach, so both pick the same station at any point.
const reach = (e) => (e.pointerType === "mouse" ? 10 : 18);
function target(e, p) {
  const id = Number(e.target.closest?.("[data-id]")?.dataset.id);
  const wiring = src || tool === "link";
  // The sign of a queue belongs to its line, whatever lies underneath.
  if (tool === "select" && !wiring && e.target.closest?.("[data-jam]")) return Care.partOf(game, id);
  // Prefer the clicked segment when inspecting a cable. The magnetic area
  // still wins when a player is wiring up an endpoint, especially by touch.
  if (
    (tool === "erase" || (tool === "select" && !s.opening && !wiring && e.pointerType === "mouse")) &&
    game.links.has(id)
  )
    return game.links.get(id);
  return board.nearest(p, wiring || e.pointerType !== "mouse" ? reach(e) : 4) || game.nodes.get(id) || game.links.get(id);
}
// Once a cable has caught a station, a trembling hand does not lose it.
function dropTarget(p, slack, held) {
  const found = board.nearest(p, slack);
  if (found) return found;
  return held && game.nodes.has(held.id) && board.outline(held, p) <= slack + 12 ? held : null;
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
  const target = dropTarget(p, drag.reach, drag.caught);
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
    board.preview(a, p, null, null);
    $("townGuide").classList.add("crossing");
    return;
  }
  const found = dropTarget(p, gesture?.reach ?? hoverReach, gesture?.caught);
  const b = found === a ? null : found;
  if (gesture) gesture.caught = b;
  if (!b) {
    board.preview(a, p, null, null);
    return;
  }
  if (lastPlan?.a !== a || lastPlan?.b !== b || lastPlan?.revision !== game.revision)
    lastPlan = { a, b, revision: game.revision, path: game.plan(a, b), note: estimate(a, b) };
  board.preview(a, p, b, lastPlan.path, game.wireError(a, b), lastPlan.note);
}
// What a line costs and why, before it is laid. A line that only moves is free.
function estimate(a, b) {
  const moving = [a, b].find((n) => n.kind === "home" && game.parent(n) && game.neighbors(n)[0].medium !== "radio");
  const { base, bridges, steep, price } = game.quote(a, b);
  const parts = [Units.yen(base)];
  if (bridges) parts.push((bridges > 1 ? "橋" + bridges + "本" : "橋") + " " + Units.yen(price - base - Math.ceil(steep / 30)));
  if (steep) parts.push("急斜面 " + Units.yen(Math.ceil(steep / 30)));
  const e = { medium: hw.medium(a, b), level: 0, a: a.id, b: b.id };
  e.len = Network.pathLength(game.plan(a, b));
  if (e.medium === "radio") e.level = (a.kind === "radio" ? a : b).level;
  const time = "片道 " + game.travelTime(e).toFixed(2) + " 秒";
  const terrain = [bridges ? "川を横断" : "", steep ? "山の急斜面" : ""].filter(Boolean).join("・");
  if (s.sandbox || moving || !price) return [terrain, time].filter(Boolean).join("　");
  return (parts.length > 1 ? parts.join(" ＋ ") + " ＝ " : "") + Units.yen(price) + "　" + time;
}
let hoverReach = 10;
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
    pinch = { d: Math.max(1, Network.dist(a, b)) };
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
    village: !panOnly && !src && !n && tool === "select" ? e.target.closest("[data-village]")?.dataset.village : undefined,
    id: e.pointerId,
    moved: false,
    panOnly,
    mayPan: panOnly || !mouse || panButton === "left",
    pan: { ...board.pan },
    reach: reach(e),
    caught: null,
    start: panOnly ? null : src || (n && n.kind !== "link" && ["select", "link"].includes(tool) ? n : null),
  };
});
svg.addEventListener("pointermove", (e) => {
  const p = position(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
  if (pinch && pointers.size === 2) {
    const [a, b] = pointers.values();
    const d = Math.max(1, Network.dist(a, b));
    board.scroll(Math.log(d / pinch.d), point(a, b, 0.5));
    if (pinch) pinch.d = d;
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
    if (!gesture.panOnly && building()) showPlacement(p);
    else if (gesture.start) linkPreview(gesture.start, p);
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
  } else if (src) {
    hoverReach = reach(e);
    linkPreview(src, p);
  } else if (building()) showPlacement(p);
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
  if (!drag.moved && drag.village !== undefined) return Villages.select(Number(drag.village));
  if (!drag.moved || building()) tap(drag.n, p, e.shiftKey);
  else if (drag.start) {
    const b = dropTarget(p, drag.reach, drag.caught);
    if (drag.crossed || crossingTown(drag.start, p)) return townOffer();
    if (b && b !== drag.start) wire(drag.start, b);
    else {
      game.recordTrial(drag.start, null, "released");
      resetSelection();
      if (!b) notice("まだつながっていません。線の先を設備に合わせて離してください", true);
      hud();
    }
  }
}
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  svg.addEventListener(event, endPointer);
svg.addEventListener("pointerleave", () => {
  if (!gesture && !moving) {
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
// One notch of a mouse wheel and one swipe of a trackpad report very
// different numbers. Both should move the camera by a small, even step.
const wheelStep = (e) => {
  const lines = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 240 : 1;
  return -clamp(e.deltaY * lines, -72, 72) * (e.ctrlKey ? 0.007 : 0.00175);
};
svg.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();

    Dismantle.clear();
    board.scroll(wheelStep(e), position(e));
  },
  { passive: false },
);
document.addEventListener("keydown", (e) => {
  if (!modal && e.key === "Escape" && Villages.close()) return e.preventDefault();
  if (!modal && (e.key === "Enter" || e.key === " ") && e.target.dataset?.village !== undefined) {
    e.preventDefault();
    return Villages.select(Number(e.target.dataset.village));
  }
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
  if (["SELECT", "INPUT"].includes(e.target.tagName)) {
    if (!modal && e.key === "Escape") e.target.blur();
    return;
  }
  if (modal) {
    if (modal === "settings" && (e.key === "p" || e.key === "h") && !e.repeat) {
      show(e.key === "p" ? "stats" : "help");
      return e.preventDefault();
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
  if (
    e.code === "Space" &&
    e.target.closest?.("#commands button,#panel button,#hardware button,#partInfo,#trafficLog,#planet,#site button,#worldDock button,#cover,#worldLog")
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) changeSpeed(!speed ? prior : 0);
  } else if (e.key === "Escape" || e.key === "q") {
    if (Atlas.open) return Atlas.unselect() || Atlas.close();
    if (Globe.open) return Realm.keys(e);
    if (Coach.dismiss()) return;
    const idle = !gesture && !shelf && !hardwareOpen && !pick && !src && !paletteDrag && tool === "select";
    stopGesture();
    if (idle && e.key === "Escape") show("settings");
    else setTool("select");
  } else if (e.key === "?" || e.key === "h") show("help");
  else if (e.key === "p") show("stats");
  else if (e.key === "m") Atlas.toggle();
  else if (e.key === "0") Globe.open ? Globe.whole() : board.fit();
  else if (e.key === "+" || e.key === "=") board.step(1.3);
  else if (e.key === "-") board.step(1 / 1.3);
  else if (Globe.open) Realm.keys(e);
  else if (Atlas.open) return;
  else if (/^[1-6]$/.test(e.key)) {
    const action = tools[+e.key - 1][0];
    if (!advanced() && action !== "select" && action !== "link") return;
    if (!toolOpen(action)) return;
    if (shelf && ["1", "2"].includes(e.key) && game.canPay(game.price("santa"))) {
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
RealLab.bind({
  notice,
  refresh: () => {
    if (modal === "lab") show("lab");
  },
});
RealLab.init();
run();
if (game.migratedLinks)
  notice("古い配線を " + game.migratedLinks + " 本外し、費用を返しました。接続先は配送テストで確認できます");
else if (game.rewiredHomes) notice("サンタに直接つながっていた家をルーターにつなぎ替えました");
