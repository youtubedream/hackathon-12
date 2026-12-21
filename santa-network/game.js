"use strict";
document.body.insertAdjacentHTML("afterbegin", ICONS);
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
const { TECH, COST, DT, name: jobName, upgradeCost, capacity, service, portLimit, queueLimit } = Network;
const tools = [
  ["select", "mouse-pointer-2", "選択", "設備や回線を選択して設定"],
  ["link", "wire", "回線", "2点を選択して接続　5 pt"],
  ["router", "router", "ルーター", "ルーターを設置　40 pt"],
  ["santa", "santa", "サンタの家", "専門サンタの家を設置　60 pt"],
  ["erase", "eraser", "撤去", "設備や回線を撤去"],
  ["security", "shield-check", "セキュリティ", "セキュリティを強化"],
];
const key = "santa-network.v1";
function read(k, initial) {
  try {
    return JSON.parse(localStorage.getItem(key + k)) ?? initial;
  } catch {
    return initial;
  }
}
function write(k, data) {
  try {
    localStorage.setItem(key + k, JSON.stringify(data));
  } catch {
    /* Private browsing can disable storage. */
  }
}
let best = read(".best", 0),
  sound = read(".sound", true);
const saved = read(".game", null);
let game = saved?.version === 1 ? new Network.Game(saved) : Network.fresh();
let s = game.s,
  board = new Board(game);
let speed = saved && !s.awaiting ? 0 : 1,
  prior = 1,
  tool = "select",
  src = null,
  gesture = null,
  pick = 0,
  modal = "",
  timer,
  mutedUntil = 0;
let audio;
function tone(f = 600, up = 0) {
  if (!sound || !window.AudioContext || !navigator.userActivation?.hasBeenActive) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume().catch(() => {});
    const t = audio.currentTime;
    if (t < mutedUntil) return;
    mutedUntil = t + 0.09;
    for (const [freq, start] of [
      [f, t],
      [up, t + 0.07],
    ]) {
      if (!freq) continue;
      const a = audio.createOscillator(),
        gain = audio.createGain();
      a.type = "sine";
      a.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.043, start + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      a.connect(gain);
      gain.connect(audio.destination);
      a.start(start);
      a.stop(start + 0.33);
    }
  } catch {
    /* The game is fully playable without sound. */
  }
}
function save() {
  write(".game", { ...s, events: [] });
}
function notice(text, error = false) {
  clearTimeout(timer);
  $("notice").className = error ? "error" : "";
  $("notice").innerHTML = icon(error ? "circle-alert" : "circle-check") + text;
  timer = setTimeout(() => $("notice").replaceChildren(), 2600);
}
const money = (n) => (s.sandbox ? "無料" : n + " pt");
const setText = (id, text) => {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
};
const canResearch = () => !!TECH[s.security] && game.canPay(TECH[s.security][2]);
const atRisk = () => s.announced && s.risk >= s.security;
function hud() {
  setText("score", s.delivered.toLocaleString("ja-JP"));
  setText("points", s.sandbox ? "∞" : s.points.toLocaleString("ja-JP"));
  setText("rep", s.sandbox ? "—" : s.rep);
  setText("level", s.security);
  $("rep").classList.toggle("low", s.rep <= 30);
  const current = s.awaiting || s.ended || modal ? 0 : speed;
  document.querySelectorAll("[data-speed]").forEach((b) => {
    const active = +b.dataset.speed === current;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", active);
  });
  document.body.classList.toggle("paused", !current);
  document.querySelector("#tools [data-act=security]").classList.toggle("available", canResearch());
  const status = [s.sandbox ? "サンドボックス" : "", !current && !s.ended && !modal ? "一時停止中" : ""]
    .filter(Boolean)
    .join("　");
  setText("modeTag", status);
  let hint = "";
  if (!pick && !modal) {
    if (src) hint = icon("wire") + "接続先を選択　" + money(COST.link);
    else if (tool !== "select")
      hint =
        icon(tools.find((t) => t[0] === tool)[1]) +
        tools.find((t) => t[0] === tool)[3].replace(/\d+ pt/, s.sandbox ? "無料" : "$&");
    else if (!s.started) hint = icon("mouse-pointer-click") + "未接続の家からルーターへドラッグ";
    else if (!current) hint = icon("playfull") + "再生ボタンで配送を再開";
    else if (atRisk())
      hint =
        icon("shield-alert") + TECH[s.risk][0] + "で防御　あと" + Math.ceil(s.nextRisk - s.time) + "秒";
    else if (s.time < s.slowUntil) hint = icon("timer") + "大量通信で回線が低速化しています";
  }
  if ($("hint").dataset.last !== hint) {
    $("hint").dataset.last = hint;
    $("hint").innerHTML = hint;
  }
}
$("tools").innerHTML = tools
  .map(
    ([id, ic, label, desc], i) =>
      (i === 1 || i === 5 ? "<i></i>" : "") +
      `<button ${id === "security" ? 'data-act="security"' : 'data-tool="' + id + '"'} title="${desc}（${i + 1}）"><span class="key">${i + 1}</span>${icon(ic)}${label}</button>`,
  )
  .join("");
function changeSpeed(v) {
  if (s.ended || modal) return;
  if (v) {
    prior = v;
    if (s.awaiting) game.start();
  }
  speed = v;
  hud();
}
function resetSelection() {
  pick = 0;
  src = null;
  board.select(0);
  board.clearPreview();
  $("panel").hidden = true;
  $("popover").hidden = true;
}
function setTool(v) {
  clearHover();
  resetSelection();
  tool = v;
  board.svg.dataset.tool = v;
  for (const b of document.querySelectorAll("#tools [data-tool]")) {
    b.classList.toggle("active", b.dataset.tool === v);
    b.setAttribute("aria-pressed", b.dataset.tool === v);
  }
  hud();
}
function finish(message, id = 0, redraw = true) {
  if (redraw) board.redraw(id);
  if (message) notice(message);
  tone(520, 780);
  hud();
  save();
}
function handleEvents() {
  for (const e of s.events) {
    if (e.type === "delivered") {
      board.float(e.id, s.sandbox ? "✓" : "+5 pt");
      tone(785, 988);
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
      notice("新しい家が増えました");
      tone(494, 660);
    } else if (e.type === "loss" || e.type === "late") {
      board.float(e.id, e.type === "late" ? "遅延" : "ロス", true);
      tone(247);
    } else notice(e.text, ["incident", "warning"].includes(e.type));
  }
  s.events.length = 0;
  if (s.ended && modal !== "over") {
    save();
    show("over");
  }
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
    if (!modal && !s.ended && !s.awaiting && speed && !document.hidden) {
      debt += elapsed * speed;
      while (debt >= DT) {
        game.tick();
        debt -= DT;
      }
      if (s.events.length || s.ended) handleEvents();
      board.draw(debt);
    }
    if (now - poll > 220) {
      hud();
      if (pick) panelValues();
      poll = now;
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  window.addEventListener("resize", () => {
    gesture = null;
    board.clearPreview();
    board.resize();
  });
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) save();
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
        `<option value="${t.id}" ${n.policy[job] === t.id ? "selected" : ""}>サンタ ${t.id} · ${game.address(t)}</option>`,
    )
    .join("")}</select></div>`;
function jobs(current) {
  return `<div class="jobs">${["toy", "game"].map((k) => `<button data-job="${k}" class="${k} ${k === current ? "active" : ""}" aria-pressed="${k === current}">${icon(k)}${jobName(k)}</button>`).join("")}</div>`;
}
function panelValues() {
  const n = obj();
  if (!n) return;
  if (n.kind === "home") {
    const o = game.pending(n);
    const states = {
      waiting: game.parent(n) ? (o?.retryAt > s.time ? "再送待ち" : "送信待ち") : "未接続",
      queued: "順番待ち",
      ready: "回線待ち",
      working: o && o.at === o.dst ? "製作中" : "転送中",
      travel: o?.gift ? "プレゼントを配送中" : "手紙を送信中",
    };
    setText("state", o ? states[o.phase] : "配達済み");
    setText("elapsed", o ? Math.floor(o.age) + " 秒" : "—");
    setText("target", o?.dst ? "サンタ " + o.dst : "—");
  } else {
    if (n.kind === "link") setText("busy", game.passengers(n).length + " / " + capacity(n));
    else setText("busy", game.queue(n).length + " / " + queueLimit(n));
    const up = $("panel").querySelector("[data-act=upgrade]");
    if (up) up.disabled = !game.canPay(upgradeCost(n));
  }
}
function inspect(n) {
  setTool("select");
  pick = n.id;
  board.select(pick);
  const isLink = n.kind === "link",
    isHome = n.kind === "home",
    isSanta = n.kind === "santa";
  const side = board.screen(isLink ? game.nodes.get(n.a) : n).x > board.w * 0.55;
  $("panel").classList.toggle("left", side);
  let content = title(isLink ? "wire" : isHome ? "house" : n.kind, isLink ? "配送回線" : nodeName(n));
  if (isHome) {
    content +=
      row("希望", icon(n.job, n.job) + " " + jobName(n.job)) +
      statusItem("配送状況", "state") +
      statusItem("経過時間", "elapsed") +
      statusItem("配送元", "target");
  } else if (isLink) {
    const ends = [game.nodes.get(n.a), game.nodes.get(n.b)];
    const type = ends.some((n) => n.kind === "santa")
      ? "LAN"
      : ends.some((n) => n.kind === "home")
        ? "アクセス回線"
        : "ルーター間";
    content +=
      `<p>${ends.map(nodeName).join(" ↔ ")}</p>` +
      row("種別", type) +
      row("レベル", n.level + 1) +
      statusItem("回線使用数", "busy") +
      row("片道", game.travelTime(n).toFixed(1) + " 秒");
  } else {
    content += row(
      isSanta ? "プライベート IP" : "接続ポート",
      isSanta ? game.address(n) : game.neighbors(n).length + " / " + portLimit(n),
    );
    content +=
      row("レベル", n.level + 1) +
      statusItem("処理・待機", "busy") +
      row(isSanta ? "製作時間" : "転送時間", service(n).toFixed(2) + " 秒");
    if (isSanta)
      content += `<div class="section"><h3>専門を変更</h3>${jobs(n.job)}<p class="sub">${n.nextJob ? jobName(n.nextJob) + "に変更予約中。元の専門を選ぶと取り消せます。" : "受注済みの手紙を処理してから切り替えます。"}</p></div>`;
    else
      content += `<div class="section"><h3>子供の家からの転送先</h3>${options(n, "toy")}${options(n, "game")}<p class="sub">自動では距離と混雑を考慮します。設定は次の手紙から反映されます。</p></div>`;
  }
  content += '<div class="section stack">';
  if (!isLink && game.neighbors(n).length < portLimit(n))
    content += button("from", icon("wire") + "ここから接続　" + money(5));
  if (!isLink && n.kind !== "router" && game.parent(n))
    content += button("access", icon("router") + "接続回線を見る");
  if (!isHome) {
    if (n.level < 3)
      content += button(
        "upgrade",
        icon("chevrons-up") +
          (isLink ? "容量と速度" : isSanta ? "製作と待機枠" : "転送とポート") +
          "を強化　" +
          money(upgradeCost(n)),
        "primary",
        !game.canPay(upgradeCost(n)),
      );
    else content += row("強化", "最大レベル");
    content += button("remove", icon("trash-2") + "撤去する", "danger");
  }
  $("panel").innerHTML = content + "</div>";
  $("panel").hidden = false;
  panelValues();
  hud();
}
let placement = null,
  chosen = "toy",
  modeWanted = false;
function stats() {
  return (
    row("配達成功", s.delivered + " 件") +
    row("子供の家", game.homes().length + " 軒") +
    row("未接続の家", game.homes().filter((n) => !game.parent(n)).length + " 軒") +
    row("パケットロス", s.lost + " 件") +
    row("遅延", s.late + " 件") +
    row("セキュリティ被害", s.incidents + " 件") +
    row("防御成功", s.blocked + " 件") +
    row("最高記録", best + " 件")
  );
}
function show(type) {
  clearHover();
  board.clearPreview();
  modal = type;
  $("popover").hidden = true;
  clearTimeout(timer);
  $("notice").replaceChildren();
  const el = $("modal");
  let html = "";
  if (type === "help") {
    html =
      title("circle-help", "遊び方") +
      `<div>${[
        [
          "wire",
          "家とルーターをつなぐ",
          "点線の家から四角のルーターまでドラッグします。回線ツールで両端を順にタップしても接続できます。",
        ],
        [
          "mail",
          "手紙を届け、プレゼントを返す",
          "クマはおもちゃ、ゲームパッドはゲーム機。手紙は対応するサンタに届き、包みが家に戻ると 5 pt 獲得します。",
        ],
        [
          "router",
          "混雑を解消する",
          "黒い点は待機中の注文です。設備や回線を選んで強化できます。サンタの家はルーターの LAN に接続します。",
        ],
        [
          "shield-check",
          "評判を守る",
          "遅延やロス、未対策の障害で評判が下がり、0 で終了します。セキュリティを上げると新しい家が早く増えます。",
        ],
      ]
        .map(
          ([ic, h, p]) =>
            `<div class="helpRow"><span>${icon(ic)}</span><div><h3>${h}</h3><p>${p}</p></div></div>`,
        )
        .join("")}</div>
    <p class="sub section">Space で一時停止・再開、1〜6 でツール選択、Esc で解除。余白のドラッグで移動し、ホイールかピンチで拡大できます。</p>
    <div class="section">${button("close", "マップへ戻る", "primary")}</div>`;
  } else if (type === "security") {
    html =
      title("shield-check", "セキュリティ") +
      row("現在のレベル", "Lv. " + s.security + " / 5") +
      row("所持ポイント", s.sandbox ? "無制限" : money(s.points)) +
      `<p class="sub">レベルごとに家の増加率が 20% ずつ上がります。年代は関連する技術文書の公表年です。</p><div>` +
      TECH.map(
        ([label, year, cost, risk, ic], i) => `<div class="tech">
        <span class="${i <= s.security ? "safe" : ""}">${icon(ic)}</span>
        <div><h3>${label}<small>${year}</small></h3><p class="sub ${s.risk === i && atRisk() ? "toy" : ""}">${risk}を防ぐ</p></div>
        ${i < s.security ? icon("circle-check", "safe") : i === s.security ? button("buy", money(cost), "primary", !game.canPay(cost)) : `<div class="sub" style="flex:none">${icon("lock")} ${money(cost)}</div>`}
        </div>`,
      ).join("") +
      "</div>" +
      (s.security < 5 && !canResearch()
        ? `<p class="sub">次の導入まで あと ${TECH[s.security][2] - s.points} pt</p>`
        : "");
  } else if (type === "stats") {
    html =
      title("chart-no-axes-column", "配送状況") +
      stats() +
      `<p class="sub section">35秒で遅延（評判 −4）、62秒で再送します。ロスは −3、未対策の障害は −8〜16 です。</p>`;
  } else if (type === "settings") {
    html =
      title("settings", "設定") +
      row("プレイモード", s.sandbox ? "サンドボックス" : "通常") +
      `<div class="stack section">${button("sound", icon(sound ? "volume-2" : "volume-x") + "効果音　" + (sound ? "オン" : "オフ"))}
      ${button("new", icon("rotate-ccw") + "最初から遊ぶ")}${button("switch", icon("sliders-horizontal") + (s.sandbox ? "通常モードに切り替え" : "サンドボックスで遊ぶ"))}
      ${button("credits", "素材・ライセンス")}</div><p class="sub section">進行状況はこのブラウザに自動保存されます。サンドボックスでは所持ポイントと評判を気にせず建設できます。</p>`;
  } else if (type === "credits") {
    html =
      title("info", "素材・ライセンス") +
      `<p>Santa Claus / <a href="https://openmoji.org/" target="_blank" rel="noopener">OpenMoji</a> contributors (CC BY-SA 4.0)。色と表示範囲を調整。そり / Font Awesome Free by Fonticons, Inc. (CC BY 4.0)。SVG シンボルに変換。</p><p>Lucide (ISC・MIT)、Material Design Icons (Pictogrammers Free License)、Manrope (SIL OFL 1.1)。</p><div class="section"><a href="CREDITS.md" target="_blank" rel="noopener">配布元とライセンス一覧</a></div>`;
  } else if (type === "over") {
    html =
      title("gift", "配送終了", false) +
      `<p>評判が 0 になりました。</p><div class="big">${s.delivered} 件</div>` +
      stats() +
      `<div class="section">${button("retry", "もう一度遊ぶ", "primary")}</div>`;
  } else if (type === "confirm") {
    html =
      title("rotate-ccw", modeWanted ? "サンドボックスを開始" : "新しい配送を開始") +
      `<p>現在の配送網と進行状況はリセットされます。最高記録は残ります。</p><div class="section stack">${button("retry", "開始する", "primary")}${button("close", "キャンセル")}</div>`;
  } else if (type === "santa") {
    html =
      title("santa", "サンタの家を設置") +
      row("建設費", money(COST.santa)) +
      `<p>専門を選んでください。設置後にルーターと回線でつなぐと配送が始まります。</p>${jobs(chosen)}${button("build", "設置する", "primary")}`;
  } else if (type === "remove") {
    const n = obj(),
      links = n.kind === "link" ? [n] : game.neighbors(n);
    const lost = s.orders.filter((o) => o.route.some((id) => links.some((e) => e.id === id))).length;
    html =
      title("eraser", (n.kind === "link" ? "回線" : nodeName(n)) + "を撤去") +
      `<p>${n.kind !== "link" ? "接続する回線もすべて撤去します。" : ""}${lost ? "配送中の " + lost + " 件がロスになり、再送されます。" : "この設備を撤去しますか？"}</p>` +
      (s.sandbox ? "" : row("返金額", game.refund(n) + " pt")) +
      `<div class="section stack">${button("delete", "撤去する", "danger")}${button("close", "キャンセル")}</div>`;
  }
  el.innerHTML = html;
  if (!el.open) el.showModal();
  el.querySelector(".close,button")?.focus({ preventScroll: true });
  hud();
}
function closeModal() {
  if (s.ended) return;
  if (modal === "remove" && tool === "erase") resetSelection();
  $("modal").close();
  modal = "";
  hud();
}
function restart(sandbox) {
  $("modal").close();
  modal = "";
  game = Network.fresh(sandbox);
  s = game.s;
  board.g = game;
  $("fx").replaceChildren();
  board.fit();
  board.redraw();
  speed = prior = 1;
  setTool("select");
  save();
}
function action(act) {
  const n = obj();
  switch (act) {
    case "close":
      if (modal) closeModal();
      else setTool("select");
      break;
    case "new":
    case "switch":
      modeWanted = act === "new" ? s.sandbox : !s.sandbox;
      show("confirm");
      break;
    case "retry":
      restart(modal === "over" ? false : modeWanted);
      break;
    case "buy":
      if (game.buyTech()) {
        finish("", 0, false);
        show("security");
      }
      break;
    case "sound":
      sound = !sound;
      write(".sound", sound);
      tone(660);
      show("settings");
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
      finish("撤去しました");
      handleEvents();
      break;
    case "access":
      inspect(game.neighbors(n)[0]);
      break;
    case "from":
      setTool("link");
      chooseSource(n);
      break;
    case "build":
      closeModal();
      build("santa", placement);
      break;
    default:
      show(act);
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.act) action(d.act);
  else if (d.tool) setTool(d.tool === tool ? "select" : d.tool);
  else if (d.speed !== undefined) changeSpeed(+d.speed);
  else if (d.zoom) {
    if (d.zoom === "reset") board.fit();
    else board.magnify(board.zoom * (d.zoom === "+" ? 1.25 : 0.8));
  } else if (d.job) {
    if (modal === "santa") {
      chosen = d.job;
      show("santa");
    } else if (obj().job !== d.job || obj().nextJob) {
      const cancel = obj().job === d.job;
      game.changeJob(obj(), d.job);
      finish(
        cancel
          ? "変更予約を取り消しました"
          : obj().nextJob
            ? "専門変更を予約しました"
            : "専門を変更しました",
      );
      inspect(obj());
    }
  }
});
$("panel").addEventListener("change", (e) => {
  const job = e.target.dataset.policy;
  if (!job || !obj()) return;
  obj().policy[job] = +e.target.value;
  save();
  tone();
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
  if (game.neighbors(n).length >= portLimit(n)) {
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
    resetSelection();
    hud();
    return;
  }
  const error = game.connectError(a, b);
  if (error) {
    notice(error, true);
    board.clearPreview();
    return;
  }
  const e = game.connect(a, b);
  if (!e) return;
  resetSelection();
  finish("回線を接続しました", e.id);
}
function build(kind, p) {
  const err = game.placeError(kind, p.x, p.y);
  if (err) {
    notice(err, true);
    return;
  }
  const n = game.add(kind, p.x, p.y, kind === "santa" ? chosen : null);
  if (!n) return;
  setTool("link");
  chooseSource(n);
  finish(kind === "santa" ? "ルーターを選んで LAN に接続" : "接続する家かルーターを選択", n.id);
}
function tap(n, p) {
  if (tool === "erase") {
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
    const q = snap(p);
    const err = game.placeError(tool, q.x, q.y);
    if (err) {
      notice(err, true);
      return;
    }
    if (tool === "santa") {
      placement = q;
      show("santa");
    } else build("router", q);
    return;
  }
  if (src) {
    if (!n || n.kind === "link") {
      resetSelection();
      hud();
      return;
    }
    wire(src, n);
    return;
  }
  if (tool === "link") {
    if (n && n.kind !== "link") chooseSource(n);
    else if (n) inspect(n);
    return;
  }
  if (!n) {
    setTool("select");
    return;
  }
  if (n.kind === "home" && !game.neighbors(n).length) {
    setTool("link");
    chooseSource(n);
    return;
  }
  inspect(n);
}
const svg = $("map"),
  pointers = new Map();
let pinch = null,
  hoverTimer,
  lastHover = null,
  lastBend = null;
const position = (e) => ({ x: e.clientX, y: e.clientY - svg.getBoundingClientRect().top });
const snap = (p) => {
  const q = board.world(p);
  return { x: Math.round(q.x / 10) * 10, y: Math.round(q.y / 10) * 10 };
};
function target(e, p) {
  const id = Number(e.target.closest?.("[data-id]")?.dataset.id);
  return game.nodes.get(id) || board.nearest(p, 26) || game.links.get(id);
}
function clearHover() {
  clearTimeout(hoverTimer);
  lastHover = null;
  $("popover").hidden = true;
}
function hover(n, p) {
  if (!n || pick) {
    clearHover();
    return;
  }
  if (n === lastHover) return;
  clearHover();
  lastHover = n;
  hoverTimer = setTimeout(() => {
    if (gesture || modal) return;
    const el = $("popover");
    const text =
      n.kind === "home"
        ? jobName(n.job) + (game.parent(n) ? "を希望" : "・未接続")
        : n.kind === "santa"
          ? game.address(n)
          : n.kind === "router"
            ? "ポート " + game.neighbors(n).length + " / " + portLimit(n)
            : "使用中 " + game.passengers(n).length + " / " + capacity(n);
    el.innerHTML = `<b>${n.kind === "link" ? "配送回線" : nodeName(n)}</b><small>${text}</small>`;
    el.hidden = false;
    el.style.left = clamp(p.x + 22, 8, board.w - el.offsetWidth - 8) + "px";
    el.style.top = clamp(p.y + 22, 8, board.h - el.offsetHeight - 8) + "px";
  }, 410);
}
function linkPreview(a, p) {
  $("popover").hidden = true;
  const b = board.nearest(p, 42);
  if (!b || b === a) {
    board.preview(a, p, null, 0.5, false);
    return;
  }
  if (lastBend?.a !== a || lastBend?.b !== b || lastBend?.revision !== game.revision)
    lastBend = { a, b, revision: game.revision, bend: game.chooseBend(a, b) };
  const error = game.connectError(a, b);
  board.preview(a, p, b, lastBend.bend, !!error);
  const el = $("popover");
  el.textContent = error || "接続　" + money(COST.link);
  el.hidden = false;
  el.style.left = clamp(p.x + 28, 8, board.w - el.offsetWidth - 8) + "px";
  el.style.top = clamp(p.y - 57, 8, board.h - el.offsetHeight - 8) + "px";
}
svg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || modal) return;
  clearHover();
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
    if (gesture.start) linkPreview(gesture.start, p);
    else {
      svg.classList.add("panning");
      board.pan = { x: gesture.pan.x + p.x - gesture.p.x, y: gesture.pan.y + p.y - gesture.p.y };
      board.transform();
    }
  } else if (src) linkPreview(src, p);
  else if (tool === "router" || tool === "santa") {
    const q = snap(p);
    board.ghost(tool, q, !!game.placeError(tool, q.x, q.y));
  } else if (tool === "select" && e.pointerType === "mouse") hover(target(e, p), p);
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  const drag = gesture;
  if (!drag || drag.id !== e.pointerId) return;
  gesture = null;
  clearHover();
  svg.classList.remove("panning");
  board.clearPreview();
  if (e.type === "pointercancel" || e.type === "lostpointercapture") return;
  const p = position(e);
  if (!drag.moved) tap(drag.n, p);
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
  clearHover();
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
    clearHover();
    board.magnify(board.zoom * Math.exp(-e.deltaY * 0.0025), position(e));
  },
  { passive: false },
);
document.addEventListener("keydown", (e) => {
  if (modal || e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "SELECT") return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) changeSpeed(s.awaiting || !speed ? prior : 0);
  } else if (e.key === "Escape") {
    gesture = null;
    setTool("select");
  } else if (e.key === "?" || e.key === "h") show("help");
  else if (e.key === "0") board.fit();
  else if (e.key === "+" || e.key === "=") board.magnify(board.zoom * 1.25);
  else if (e.key === "-") board.magnify(board.zoom * 0.8);
  else if (/^[1-6]$/.test(e.key)) {
    const action = tools[+e.key - 1][0];
    if (action === "security") show(action);
    else setTool(action);
  } else if (e.key === "Enter" && e.target.dataset.id) {
    const id = +e.target.dataset.id,
      n = game.nodes.get(id) || game.links.get(id);
    if (tool === "router" || tool === "santa") return;
    tap(n, null);
  }
});
run();
