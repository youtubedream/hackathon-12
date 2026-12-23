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
  const size = n.kind === "home" ? 32 : Network.hw.device(n) ? 40 : n.kind === "link" ? 10 : 54;
  return (
    size *
    board.scale *
    board.unit *
    (board.svg.classList.contains("far") ? clamp(0.26 / board.scale, 1, 5.5) : 1)
  );
}
const obj = () => game.nodes.get(pick) || game.links.get(pick);

// One explanation shared by the construction palette and the inspector.
const About = (() => {
  const entries = {
    router: ["ルーター", "手紙の宛先（IPアドレス）を見て、次に送る先を決めます。別のネットワークへ送るときは、ルーターを経由します。"],
    home: ["家（クライアント）", "欲しいプレゼントを手紙でサンタに伝えます。家にはルーターと、光回線につなぐためのONUが備わっています。"],
    santa: ["サンタ（サーバー）", "届いた手紙を順番に読み、プレゼントを作って返します。手紙がたまったら、同じ担当のサンタを増やして分担できます。"],
    link: ["回線（ケーブル）", "手紙とプレゼントは同時に反対方向へ進めます。回線を強化すると、1秒間に送れるデータ量（bps）が増えます。"],
    firewall: ["ファイアウォール（FW）", "ルールに沿って通信を選別します。にせの手紙が回線を埋めてしまう前に、送信元の近くで遮断しましょう。"],
    dns: ["DNS", "toy.santa.test のような名前から、宛先のIPアドレスを調べます。調べた結果は30秒間使い回せるので、毎回問い合わせずに済みます。"],
    switch: ["スイッチ", "同じネットワークの機器をつなぎます。ルーターの差し込み口が足りないとき、1つの口から複数の機器につなげます。"],
    isp: ["PoP（接続拠点）", "通信会社（ISP）が各地に設ける接続拠点です。町内の通信を集め、ほかの町のPoPへ送ります。AS番号で運営会社を見分けられます。"],
    olt: ["OLT（光回線の局側装置）", "各家庭のONUから届く光信号をまとめて、PoPへ送ります。スプリッタを挟むと1つの接続口を複数の家で使えます。"],
    splitter: ["光スプリッタ", "電源を使わずに光を分ける部品です。OLTの1つの口から最大8軒につなげます。1本の回線の帯域を各家庭で分け合う仕組みをPONと呼びます。"],
    ix: ["IX（インターネット交換点）", "複数の通信会社が集まり、直接通信を交換する場所です。各社と個別にケーブルを引かずに済み、どの相手へ流すかは各社が決めます。"],
    transit: ["トランジット", "上流のISPに料金を払い、その先のネットワークへ中継してもらいます。直接つながっていない相手にも送れるようになります。"],
    radio: ["無線基地局", "上流の回線をつなぐと、電波が届く家が自動で接続されます。山の向こうには電波が届かず、圏内の端では速度が半分になります。高台から見通せる場所を探しましょう。"],
    relay: ["中継点", "家からの回線をまとめます。新しく設置する場合はスイッチを使います。"],
    border: ["境界ルーター", "サンタの拠点と通信会社の境目で通信を受け渡します。新しく設置する場合はルーターを使います。"],
    onu: ["ONU（光回線終端装置）", "光ファイバーの光信号と、家庭内で使う電気信号を相互に変換します。各家庭に設置済みです。"],
  };
  return (kind) => {
    const [name, text] = entries[kind];
    return { name, html: `<p>${text}</p>` };
  };
})();

const Inspection = (() => {
  const panel = $("panel"),
    commands = $("commands"),
    info = $("partInfo");
  let anchor,
    signal,
    pairOnTap = false,
    slots = [];
  function close() {
    dismiss(false);
    pairOnTap = false;
    if ($("inspectNote")) observer?.unobserve($("inspectNote"));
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
    if (!home && n.medium !== "radio" && !s.opening && n.level < 3) {
      const cost = upgradeCost(n);
      add(
        "upgrade",
        "chevrons-up",
        "強化　" + money(cost),
        s.sandbox ? "強化" : Units.yen(cost),
        !game.canPay(cost),
      );
    }
    if (home && game.parent(n)) {
      const parent = game.parent(n);
      const spec = hw.device(parent) && devices[parent.kind];
      add("ingress", spec?.icon || "santa", spec?.label || "サンタ");
    }
    if (!isLink && (home || (n.kind === "radio" ? !game.uplink(n) : game.usedPorts(n) < portLimit(n))))
      add("from", "wire", home && game.parent(n) ? "つなぎ替え" : "接続");
    if ((home || n.kind === "santa") && game.parent(n)) add("access", "ethernet-port", "回線");
    if (!isLink && game.canMove(n)) add("move", "move", "移動", "移動");
    if (game.canRemove(n)) add("remove", "eraser", "長押しで撤去", "撤去");
    add("info", "info", "解説と設定", "解説");
    commands.innerHTML = actions.join("");
    slots = [...commands.querySelectorAll("button")];
    slots.at(-1).setAttribute("aria-haspopup", "dialog");
    commands.hidden = false;
  }
  // The selected equipment takes the place of the construction shelf.
  function dockActions() {
    panel.querySelector(".commandLine").append(commands);
    commands.classList.add("docked");
    panel.classList.add("hasActions");
  }
  function explain() {
    const n = obj();
    if (!n || !info.hidden) return;
    pairOnTap = false;
    Dismantle.clear();
    fillInfo(n.medium === "radio" ? "radio" : n.kind);
    info.insertAdjacentHTML("beforeend", Remedy.details(n));
    panel.inert = commands.inert = true;
    position();
    info.querySelector("button").focus({ preventScroll: true });
  }
  function fillInfo(kind) {
    const { name, html } = About(kind);
    info.innerHTML = `<h2 id="infoTitle">${icon("info")}${name}</h2>
      <button data-act="close-info" aria-label="解説を閉じる">${icon("x")}</button>${html}`;
    info.hidden = false;
    info.scrollTop = 0;
  }
  // The same text from the palette, before anything is bought. Building does
  // not start, and closing it goes back to the choices.
  let shown = null;
  function explainKind(kind, from) {
    dismiss(false);
    shown = from;
    fillInfo(kind);
    const at = from.getBoundingClientRect(),
      dockTop = $("dock").getBoundingClientRect().top;
    info.style.maxHeight = Math.max(140, dockTop - 20) + "px";
    info.style.left = clamp(at.left + at.width / 2 - info.offsetWidth / 2, 10, board.w - info.offsetWidth - 10) + "px";
    info.style.top = Math.max(10, dockTop - info.offsetHeight - 10) + "px";
    info.querySelector("button").focus({ preventScroll: true });
  }
  function dismiss(restoreFocus = true) {
    if (info.hidden) return false;
    info.hidden = true;
    if (shown) {
      const back = shown;
      shown = null;
      if (restoreFocus) back.focus({ preventScroll: true });
      return true;
    }
    panel.inert = commands.inert = false;
    if (restoreFocus) {
      position();
      commands.querySelector("[data-act=info]").focus({ preventScroll: true });
    }
    return true;
  }
  function placeInfo(p, n, bottom) {
    const gap = markSize(n) + 14;
    const width = info.offsetWidth;
    const right = p.x + gap + width <= board.w - 10;
    const left = p.x - gap - width >= 10;
    const x = right ? p.x + gap : left ? p.x - gap - width : p.x - width / 2;
    const log = $("trafficLog").getBoundingClientRect();
    const safeBottom = x + width >= log.left && log.top > 225 ? Math.min(bottom, log.top) : bottom;
    info.style.maxHeight = safeBottom - 20 + "px";
    const height = info.offsetHeight;
    const y = right || left ? p.y - height / 2 : p.y > safeBottom / 2 ? p.y - gap - height : p.y + gap;
    info.style.left = clamp(x, 10, board.w - width - 10) + "px";
    info.style.top = clamp(y, 10, safeBottom - height - 10) + "px";
  }
  // Keep the map still while zooming and panning. On selection, reveal
  // the station above the bottom bar without covering its actions.
  let aligning = false;
  function position(reveal = false) {
    // The log can resize before game.js has set up the map.
    if (!anchor || panel.hidden || aligning) return;
    const n = obj();
    if (!n) return;
    const w = board.w,
      h = board.h;
    if (!panel.contains(commands)) dockActions();
    // Long device names and the length of the action row vary by selection.
    const zoom = document.querySelector(".zoom");
    zoom.classList.toggle("behindSelection", panel.getBoundingClientRect().right + 8 > zoom.getBoundingClientRect().left);
    const selected = $("node" + n.id);
    if (selected) {
      // Preserve a readable symbol inside the commands on a map with many ASes.
      const min = (n.kind === "santa" ? 25 : 18) / (n.kind === "santa" ? 48 : 35);
      selected.style.setProperty("--selected-scale", clamp(min / (board.scale * board.unit), 1, 26));
      selected.classList.add("primarySelection");
    }
    const edge = Math.max(23, markSize(n) + 10);
    const toolbar = $("inspectNote").getBoundingClientRect().top || panel.getBoundingClientRect().top;
    $("salvage").style.setProperty("--panel-inset", h - toolbar + 5 + "px");
    const log = $("trafficLog");
    log.style.setProperty("--inspection-inset", h - toolbar + 8 + "px");
    let p = board.screen(anchor);
    if (!info.hidden) {
      placeInfo(p, n, toolbar);
      return;
    }
    const bounds = log.getBoundingClientRect();
    const bottom =
      bounds.height && !log.classList.contains("expanded") && p.x + edge >= bounds.left
        ? Math.min(toolbar, bounds.top - 6)
        : toolbar;
    if (reveal) {
      let top =
        p.x < Math.min(242, w * 0.55) + edge || p.x > w - 158 - edge
          ? h < 510
            ? 48
            : w < 580
              ? 76
              : 99
          : 14;
      // The clock and warning move down on narrow maps. Only reserve
      // their actual column, so a tap beside a warning leaves the map still.
      for (const overlay of [$("night"), $("alert")]) {
        if (overlay.hidden) continue;
        const box = overlay.getBoundingClientRect();
        if (box.height && p.x + edge > box.left && p.x - edge < box.right)
          top = Math.max(top, box.bottom + 4, overlay.offsetTop + overlay.offsetHeight + 4);
      }
      // The AS label extends below a PoP, so the mark is asymmetric.
      // Use its painted bounds when available, including the label.
      const symbol = n.kind === "isp" && selected?.querySelector(".body")?.getBoundingClientRect();
      const upper = top + (symbol?.height ? Math.max(23, p.y - symbol.top) : edge);
      const lower = bottom - (symbol?.height ? Math.max(23, symbol.bottom - p.y) + 4 : edge + 8);
      const y = upper <= lower ? clamp(p.y, upper, lower) : (upper + lower) / 2;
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
  }
  function performanceSpecs(n) {
    const next = { ...n, level: Math.min(n.level + 1, 3) };
    const link = n.kind === "link",
      router = hw.device(n) && devices[n.kind].increment > 0;
    const two = (v) => v.toFixed(2);
    const amount = router ? portLimit : link ? capacity : queueLimit;
    const duration = link ? (m) => game.travelTime(m) : service;
    const label = link ? "同時に通れる数" : router ? "差しこみ口" : "待てる数";
    const time = link ? "片道" : n.kind === "santa" ? "製作" : n.kind === "dns" ? "応答" : "転送";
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
    if (!specialist()) return "";
    const job = n.job;
    return `<div class="routeSlots" role="group" aria-label="家のアプリで接続先を選ぶ"><label>
      ${icon(job, job)}<select data-policy="${job}" data-part="${n.id}" aria-label="${jobName(job)}の接続先"><option value="0">自動</option>${s.nodes
        .filter((t) => t.kind === "santa" && t.job === job)
        .map(
          (t) =>
            `<option value="${t.id}" ${n.policy[job] === t.id ? "selected" : ""}>サンタ ${t.id}　${n.region === t.region ? game.address(t) : townName(t.region)}</option>`,
        )
        .join("")}</select>${icon("chevron-down")}</label></div>`;
  }
  function identity(n) {
    const link = n.kind === "link",
      home = n.kind === "home",
      santa = n.kind === "santa";
    const ends = link ? [game.nodes.get(n.a), game.nodes.get(n.b)] : [];
    const exchange = link && ends.every((v) => v.kind === "isp" || hw.exchange(v));
    const medium = { radio: "無線（電波）", fiber: "光回線", peer: "IX への回線", transit: "上位 ISP への回線" }[n.medium];
    const type = link
      ? medium ||
        (exchange
          ? "PoP 間の回線"
          : ends.some((t) => t.kind === "santa")
            ? "サンタの回線"
            : ends.some((t) => t.kind === "home")
              ? "家の回線"
              : "まとめの回線")
      : nodeName(n);
    const secondary = link
      ? (exchange
          ? ends.map((t) => (t.kind === "ix" ? "IX" : asName(hw.area(t))))
          : ends.map((t) => t.id)
        ).join(" ↔ ")
      : home || santa
        ? "IP " + game.address(n)
        : n.kind === "ix"
          ? "交換点"
          : n.kind === "isp" || n.kind === "transit"
            ? asName(hw.area(n))
            : townName(n.region);
    const glyph = link ? (n.medium === "radio" ? "tower" : "wire") : home ? "cabin" : santa ? "santa" : devices[n.kind].icon;
    const title = link
      ? ends.map(nodeName).join(" ↔ ")
      : santa
        ? townName(n.region) + "　IP " + game.address(n)
        : secondary;
    return `<button data-act="locate" class="identity" title="${title}" aria-label="${type}　${title}を地図の中心に表示">
       <span class="effigy ${n.job || ""}">${icon(glyph)}${!home ? `<b aria-label="レベル${n.level + 1}">${n.level + 1}</b>` : ""}</span>
       <span class="identifier"><b>${type}</b><small>${secondary}${santa && s.regions > 1 ? `<span>　${townName(n.region)}</span>` : ""}</small></span>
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
      isRouter = hw.device(n);
    const max = n.kind === "link" ? 2 * capacity(n) : queueLimit(n);
    return `<div class="loadout" aria-label="稼働状況">
      <div class="occupancy">
        <span>${n.kind === "link" ? "通行中" : "処理・待機"} <b id="busy"></b></span>
        <div class="sockets" aria-hidden="true">${"<i></i>".repeat(max)}</div>
      </div>
      ${n.kind === "radio" ? `<div class="ports"><span>接続中の家</span><b id="radioLoad"></b></div>` : isRouter ? `<div class="ports"><span>差しこみ口</span><b>${game.usedPorts(n)} / ${portLimit(n)}</b></div>` : ""}
      <div class="interval"><span>${a.time}</span><b id="duration"><strong id="effectiveTime">${a.duration}</strong><small> 秒</small></b></div>
    </div>`;
  }
  function open(n, p, allowPair = false) {
    if (!n || s.ended) return;
    setTool("select");
    clearNotice();
    pairOnTap = allowPair;
    pick = n.id;
    board.select(pick);
    board.focusDst = null;
    anchor = mapAnchor(n, p);
    document.body.classList.add("inspecting");
    const action = n.kind === "santa" ? jobs(n) : n.kind === "home" ? routing(n) : "";
    panel.innerHTML = `<div id="inspectNote"></div>${identity(n)}${readout(n)}<div class="commandLine">${action}</div>
      <button data-act="close" class="close" aria-label="選択を解除">${icon("x")}</button>`;
    panel.hidden = false;
    observer?.observe($("inspectNote"));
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
        `<b>強化</b>${n.kind === "radio" ? "つながる家 " + hw.radioSlots(n) + " → " + hw.radioSlots({ ...n, level: n.level + 1 }) + "　電波が広く、2倍速く" : performanceSpecs(n).title}` +
        (btn.disabled ? `<em>あと ${Units.yen(cost - game.spendable())}</em>` : "");
    } else if (n.nextJob) content = jobName(n.nextJob) + "に変更予約中　" + jobName(n.job) + "で取消";
    else if (n.kind === "home") {
      const reason = Diagnostics.blocked(game, n, game.route(n));
      const parent = game.parent(n);
      const trial = s.outside?.trial;
      const testing = trial?.id === n.id && trial.delivered === undefined && trial.hint === undefined;
      const hint =
        reason?.code === "unwired"
          ? testing
            ? "未接続"
            : s.outside?.phase === "offer" && n.id === s.outside.home
              ? "町の境界へ線を引こう"
              : hw.accessHint(n)
          : reason?.summary ||
            (parent?.kind === "radio"
              ? "電波で基地局 " + parent.id + " に接続中 ・ " + Network.bandwidth(game.neighbors(n)[0]) / 1000 + " kbps"
              : parent?.kind === "isp"
              ? "PoP " + parent.id + " に接続中"
              : n.named
                ? (s.security >= 2 ? "HTTPS" : "HTTP") + "・名前で配送"
                : "");
      const probe = button("probe", icon("route") + "配送テスト");
      content =
        (hint ? "<span>" + hint + "</span>" : "") +
        (testing && !parent ? button("town", "ヒント") : "") +
        probe;
    } else if (n.kind === "link" && game.flooded(n)) content = "にせの手紙が通っています。FW を途中に置くと止められます";
    else if (n.medium === "radio")
      content = "電波 ・ " + Network.bandwidth(n) / 1000 + " kbps をみんなで共有 ・ 強化は基地局から";
    else if (n.kind === "radio")
      content = !game.uplink(n)
        ? hw.radioGuide(n) + " に1本つなぐと、" + game.radioCandidates(n).length + " 軒が電波でつながります"
        : "全体で " + Network.radioRate(n) / 1000 + " kbps ・ " + (game.radioLoad(n) >= hw.radioSlots(n) ? "満員です" : "新しい家も自動でつながります");
    else if (n.kind === "link")
      content = "同時に " + capacity(n) + " つまで ・ 帯域 " + Network.bandwidth(n) / 1000 + " kbps（上り下り別々）";
    else if (n.kind === "switch" && toolOpen("santa")) {
      const price = game.price("santa") + COST.link;
      const disabled = !game.canPay(price) || game.neighbors(n).length >= portLimit(n);
      content =
        "<span>サンタを増やす　" +
        money(price) +
        "</span>" +
        ["toy", "game"]
          .map(
            (job) =>
              `<button data-expand="${job}" ${disabled ? "disabled" : ""}>${icon(job, job)}${jobName(job)}</button>`,
          )
          .join("");
    } else if (n.kind === "firewall") {
      content =
        "<span>FW の検査</span>" +
        [
          ["monitor", "見るだけ"],
          ["limit", "へらす"],
          ["block", "止める"],
        ]
          .map(
            ([mode, label]) =>
              `<button data-filter="${mode}" aria-pressed="${n.filterMode === mode}">${label}</button>`,
          )
          .join("");
    } else if (n.kind === "dns") {
      const names = ["toy", "game"].filter((job) => n.cache[job] > s.time).map(jobName);
      content = !game.parent(n)
        ? "ルーターへつなぐと、住所を聞きに行けます"
        : names.length
          ? "おぼえている住所　" + names.join("・")
          : "住所の問い合わせを待っています";
    } else if (n.kind === "ix") {
      const peers = game.neighbors(n).map((e) => game.nodes.get(Network.other(e, n.id)));
      const networks = new Set(peers.map((v) => v.asIndex));
      const companies = game.market.census().firms.filter((f) => f.ix === n);
      if (companies.length) {
        content = '<span class="deviceRole">' +
          companies.map((f) => f.name + (f.live ? "　" + f.visitors + " 世帯" : "　回線停止中")).join(" ／ ") + "</span>";
      } else if (peers.length) {
        const status =
          peers.length === 1
            ? "PoP " + peers[0].id + " が接続中。地図で他社の町を選び「相互接続」を開きます"
            : networks.size === 1
              ? "どちらも " + asName(peers[0].asIndex) + " です。IX は別の会社どうしの場所です"
              : networks.size + " 社の ISP が集まっています";
        content = '<span class="deviceRole">' + status + "</span>";
      }
    } else if (hw.access(n) && advanced()) {
      const { homes, price } = game.batchPlan(n);
      if (homes.length > 1)
        content = button("batch", icon("wire") + "近くの " + homes.length + " 軒を接続　" + money(price));
      else if (n.kind === "isp") {
        const subscribers = game
          .neighbors(n)
          .filter((e) => ["home", "olt"].includes(game.nodes.get(Network.other(e, n.id)).kind)).length;
        content = subscribers
          ? "家庭・OLTへの回線 " + subscribers + " 本　ほかの町へはPoPどうしをつなぎます"
          : "この町のルーターやOLTを、ほかの町のPoPにつなぐ拠点です";
      }
    } else if (n.kind === "transit" && s.routing < 2) {
      content = `<span>使うには BGP-4 が必要</span><button data-research="routing-1">研究</button>`;
    } else if (n.kind === "santa" && specialist()) {
      content = ["サーバー1台", "高速サーバー", "サーバーラック", "データセンター"][n.level];
    }
    if (n.kind === "isp" && s.business && signal !== "upgrade") {
      const v = game.market.view(s.plots[n.region]);
      content = `<button data-frontier="${v.tile}">${townName(n.region)}　${v.local} 世帯・一括開通</button>` + (content.includes("<button") ? content : "");
    }
    if (!content && hw.device(n))
      content = '<span class="deviceRole">' + devices[n.kind].hint + "</span>";
    if (signal !== "upgrade") content = Remedy.strip(n, content);
    if (note.dataset.note !== content && !Hand.holds(note)) {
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
          : game.needsTLS(n)
            ? "TLS 待ち"
            : o?.lookup
              ? "住所を調べ中"
              : o?.retryAt > s.time && !game.route(n)
                ? "経路なし"
                : "送信待ち",
        queued: "順番待ち",
        ready: "回線待ち",
        working: o && o.at === o.dst ? "製作中" : "転送中",
        travel: o?.gift ? "プレゼントを配送中" : "手紙を送信中",
      };
      setText("state", o ? states[o.phase] : !game.parent(n) ? "未接続" : "配達済み");
      $("state").classList.toggle("problematic", !!o?.late || o?.phase === "waiting");
      setText("elapsed", o ? Math.floor(o.age) + " 秒" : "");
      const route = o?.route.length ? o.route : game.route(n)?.route;
      setText("target", o?.dst ? "サンタ " + o.dst : game.parent(n) ? nodeName(game.parent(n)) : "未接続");
      const aspath = route
        ? game
            .asPath(o?.gift ? game.nodes.get(o.dst) : n, route)
            .map(asName)
            .join(" → ")
        : "";
      setText("asRoute", aspath);
      $("asRoute").title = aspath;
      if (o?.route.length && o.route !== board.focusDst) {
        board.select(n.id);
        board.focusDst = o.route;
      }
    } else {
      if (n.kind === "radio") setText("radioLoad", game.radioLoad(n) + " / " + hw.radioSlots(n));
      const line = n.kind === "link";
      const busy = line
        ? game.passengers(n).length
        : n.kind === "dns"
          ? game.dnsLoad(n)
          : game.queue(n).length;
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
  for (const ev of ["pointerover", "pointerout", "focusin", "focusout"]) commands.addEventListener(ev, hover);
  const observer = window.ResizeObserver && new ResizeObserver(() => position());
  observer?.observe(panel);
  observer?.observe($("trafficLog"));
  return {
    open,
    renew() {
      const n = obj();
      if (n) open(n, anchor && board.screen(anchor));
    },
    close,
    explain,
    explainKind,
    dismiss,
    values,
    position,
    locate,
    confirmJob,
    cancelJob,
    get pairOnTap() {
      return pairOnTap;
    },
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
  const duration = 520;
  // The ring is drawn once a frame, so a finger lifted on the frame that
  // closes it is a few milliseconds early. A gap too small to see counts.
  const CLOSED = 0.965;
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
    const back = !s.sandbox && refund ? `<b>${Units.yen(refund, "+")}</b>` : "";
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
        else if (n.starter) status(s.guide ? "最初の設備は、まだ外せません" : "いまは外せません");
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
    const sheet = pick ? $("panel") : $("dock").offsetHeight ? $("dock") : null;
    const strip = sheet?.getBoundingClientRect() || { width: 430, height: 60, bottom: innerHeight - 14 };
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
    sweep.style.strokeDasharray = (ratio < CLOSED ? ratio : 1) + " 1";
    hint.style.setProperty("--taken", ratio * 100 + "%");
    if (ratio < CLOSED) return false;
    const { n } = hold,
      refund = estimate.refund,
      where = at;
    clear();
    if (!game.remove(n)) return false;
    if (gesture) gesture = null;
    resetSelection();
    clearNotice();
    finish("", 0, true, "remove");
    if (refund && !s.ended) board.floatAt(where, "+" + Units.words(refund));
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
  sweep.style.strokeLinecap = "butt";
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
