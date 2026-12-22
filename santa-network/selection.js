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

// What a part is, in everyday words, then the real thing it stands for.
// The palette opens the same text before anything is built.
const About = (() => {
  const entries = {
    router: [
      "ルーター",
      "ちがうネットワークどうしをつなぎ、手紙の宛先（IP アドレス）を見て、次にどの線へ送るかを決めます。",
      "家にある Wi-Fi の箱もルーターです。会社やサーバーの入口にも、もっと大きなルーターが置かれています。",
    ],
    home: [
      "家（クライアント）",
      "手紙で「これください」とお願いする側です。家の中には、家庭用ルーターと光回線の ONU がひとつずつ入っています。",
      "スマホやパソコンがクライアントです。ページを開くたびに、サーバーへお願いの手紙（リクエスト）を送っています。",
    ],
    santa: [
      "サンタ（サーバー）",
      "手紙を読み、プレゼントを作って返す側です。1つずつしか作れないので、手紙が重なると列ができます。",
      "動画や検索のサイトも、サーバーがお願いを受けて中身を返しています。人気のサイトは同じ役のサーバーを何台も並べます。",
    ],
    link: [
      "回線（ケーブル）",
      "手紙とプレゼントの通り道です。上りと下りは別々なので、行きと帰りはぶつかりません。強化すると、同時に通れる数が増えます。",
      "この「同時に通れる量」を帯域といい、1秒あたりのビット数（bps）で表します。",
    ],
    firewall: [
      "FW（ファイアウォール）",
      "線の途中で手紙を調べ、悪い子のにせの手紙だけを捨てます。守れるのは、置いた場所より先だけです。",
      "会社やサーバーの入口に置かれる門番です。通してよい通信のルールを決め、それ以外を止めます。",
    ],
    dns: [
      "DNS",
      "「toy.santa.test」のような名前から、サンタの住所（IP アドレス）を調べます。調べた住所は30秒おぼえておきます。",
      "インターネットの電話帳です。止まると、線がつながっていてもサイトを名前で開けなくなります。",
    ],
    switch: [
      "スイッチ",
      "たくさんの線を1本にまとめます。ルーターの差しこみ口が足りないときに使います。",
      "同じネットワークの中で機器をつなぐ箱です。学校やオフィス、データセンターの棚に必ずあります。",
    ],
    isp: [
      "ISP（通信会社）",
      "町の家やサンタが加入する会社です。町の外へは、ISP どうしの線を通って届きます。",
      "インターネットの契約先のことです。ISP はそれぞれ AS 番号という背番号を持っています。",
    ],
    olt: [
      "OLT（光回線の局側）",
      "家からの光回線をまとめて ISP へ渡します。光は遠くまで速いので、離れた家ほど効きます。",
      "電話局の中にある装置です。家側の ONU とペアで働き、1本の光ファイバーを何軒かで分け合います。",
    ],
    ix: [
      "IX（交換点）",
      "たくさんの ISP が1か所に集まって、直接手紙を渡し合う場所です。町が増えても、それぞれ1本つなぐだけで済みます。",
      "東京や大阪にある大きな施設です。IX は手紙の行き先を決めず、ISP どうしを引き合わせるだけです。",
    ],
    transit: [
      "上位 ISP",
      "ほかの ISP の手紙を代わりに運ぶ、大きな通信会社です。どこへでも届くかわりに、ひとつ余分に通ります。",
      "小さな ISP は、上位の ISP にお金を払って世界中とつないでもらいます。これをトランジットといいます。",
    ],
    radio: [
      "基地局（無線）",
      "まわりの家を電波でつなぎます。線は基地局から先の1本だけ。電波はみんなで順番に使うので、家が増えると待ち時間がのび、はしの家は速さが半分になります。",
      "家に線を引かずに使う「ホームルーター」のしくみです。スマホの電波も、いちばん近い基地局から先は光ファイバーの線を通っています。",
    ],
    relay: [
      "中継点",
      "家からの線を1本にまとめます。いまは「スイッチ」が同じ役をします。",
      "マンションの配線盤にある集線スイッチにあたります。",
    ],
    border: [
      "境界ルーター",
      "サンタの拠点と通信会社の間に立つルーターです。いまは「ルーター」が同じ役をします。",
      "データセンターの出入口に置かれるルーターです。",
    ],
    onu: [
      "ONU",
      "光の信号と電気の信号を変換します。いまは家の中に入っています。",
      "光回線を契約すると、家に置かれる小さな箱です。",
    ],
  };
  return (kind) => {
    const [name, what, real] = entries[kind];
    return { name, html: `<p>${what}</p><p><b>本物では</b>${real}</p>` };
  };
})();

const Inspection = (() => {
  const panel = $("panel"),
    commands = $("commands"),
    info = $("partInfo");
  let anchor,
    signal,
    pairOnTap = false,
    slots = [],
    spin = 0;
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
        s.sandbox ? "強化" : icon("coin") + format(cost),
        !game.canPay(cost),
      );
    }
    if (home && game.parent(n)) {
      const parent = game.parent(n);
      const spec = hw.device(parent) && devices[parent.kind];
      add("ingress", spec?.icon || "santa", spec?.label || "サンタ");
    }
    if (!isLink && (home || (n.kind === "radio" ? !game.uplink(n) : game.neighbors(n).length < portLimit(n))))
      add("from", "wire", home && game.parent(n) ? "つなぎ替え" : "接続");
    if ((home || n.kind === "santa") && game.parent(n)) add("access", "ethernet-port", "回線");
    if (!isLink && game.canMove(n)) add("move", "move", "移動", "移動");
    if (game.canRemove(n)) add("remove", "eraser", "長押しで撤去", "撤去");
    add("info", "info", "Info（解説）", "Info");
    commands.innerHTML = `<i class="orbit" aria-hidden="true"></i>` + actions.join("");
    slots = [...commands.querySelectorAll("button")];
    slots.at(-1).setAttribute("aria-haspopup", "dialog");
    commands.hidden = false;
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
    // The last slot is Info. Keep it on the right even on a busy map.
    for (let rot = -30; rot <= 30; rot += 15) {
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
  function explain() {
    const n = obj();
    if (!n || !info.hidden) return;
    pairOnTap = false;
    Dismantle.clear();
    fillInfo(n.medium === "radio" ? "radio" : n.kind);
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
  // Keep the map still while zooming and panning. If the actions no longer
  // fit around the selected station, keep them reachable in the bottom bar.
  let aligning = false;
  function position(reveal = false) {
    // The log can resize before game.js has set up the map.
    if (!anchor || panel.hidden || aligning) return;
    const n = obj();
    if (!n) return;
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
    const edge = dock ? Math.max(23, markSize(n) + 10) : radius + (tight ? 26 : 32);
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
      !log.classList.contains("expanded") && p.x + edge >= bounds.left
        ? Math.min(toolbar, bounds.top - 6)
        : toolbar;
    if (reveal) {
      const top =
        p.x < Math.min(242, w * 0.55) + edge || p.x > w - 158 - edge
          ? h < 510
            ? 48
            : w < 580
              ? 76
              : 99
          : 14;
      // Leave room for command captions above the palette and traffic log.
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
    const circle = [
      [0],
      [-90, 0],
      [-105, 135, 0],
      [-90, 180, 90, 0],
      [-72, -144, 144, 72, 0],
      [-60, -120, 180, 120, 60, 0],
    ][
      slots.length - 1
    ];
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
        return cx < 35 || cx > w - 42 || cy < top + (tight ? 24 : 28) || cy > bottom - (tight ? 38 : 44);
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
      ${icon(job, job)}<select data-policy="${job}" aria-label="${jobName(job)}の接続先"><option value="0">自動</option>${s.nodes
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
          ? "ISP 間接続"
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
      ${n.kind === "radio" ? `<div class="ports"><span>つながる家</span><b id="radioLoad"></b></div>` : isRouter ? `<div class="ports"><span>差しこみ口</span><b>${game.neighbors(n).length} / ${portLimit(n)}</b></div>` : ""}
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
        (btn.disabled ? `<em>あと ${format(cost - game.spendable())} pt</em>` : "");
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
              ? "ISP " + parent.id + " に加入中"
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
      if (peers.length) {
        const status =
          peers.length === 1
            ? "ISP " + peers[0].id + " だけ。ほかの町の ISP もつなぎましょう"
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
        content = "この町の加入 " + subscribers + " 本 ・ ほかの町へは ISP どうしでつなぎます";
      }
    } else if (n.kind === "transit" && s.routing < 2) {
      content = `<span>使うには BGP-4 が必要</span><button data-research="routing-1">研究</button>`;
    } else if (n.kind === "santa" && specialist()) {
      content = ["サーバー1台", "高速サーバー", "サーバーラック", "データセンター"][n.level];
    }
    if (!content && hw.device(n))
      content = '<span class="deviceRole">' + devices[n.kind].hint + "</span>";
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
