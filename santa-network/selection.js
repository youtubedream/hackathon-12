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

const Inspection = (() => {
  const panel = $("panel"),
    commands = $("commands"),
    info = $("partInfo");
  const explanations = {
    router: [
      "ルーター",
      "宛先 IP に応じて別のネットワークへ転送します。家庭用は家に内蔵されており、拠点用は別売りです。",
      "サンタとは LAN ケーブルでつなぎます。複数のサンタで同じルーターを共有できます。",
    ],
    home: [
      "家（クライアント）",
      "手紙を送る子供がクライアントです。家には家庭用ルーターが1台あり、追加費用はかかりません。",
      "家とサンタは別の LAN です。最初の町は家から拠点ルーターへ、次の町は ISP へ、光の地域は ONU へつなぎます。",
    ],
    santa: [
      "サンタ（サーバー）",
      "サーバーは、依頼を受けて結果を返す側です。サンタは手紙を読み、専門に合ったプレゼントを作って返します。",
      "サンタからルーターへ線を引きます。町の外への回線はルーターにつなぎます。",
    ],
    link: [
      "ケーブル（リンク）",
      "リンクは、機器どうしをつなぐ通信の通り道です。同じ回線に手紙やプレゼントが集中すると、順番待ちが起こります。",
      "上下別々に送れる全二重の回線です。通信ログの「通過した経路」で帯域とパケット数を比べよう。",
    ],
    radio: [
      "無線基地局",
      "固定無線アクセス（FWA）は家と基地局の間を電波でつなぐ方式です。家には受信機を内蔵。基地局から先は有線で、町の外では ISP も必要です。",
      "圏内の家は同じ電波を順番に使います。外周部は速度が半分です。通信ログで送出待ちを比べ、混雑したら基地局を強化するか、一部の家を有線に戻そう。",
    ],
    relay: [
      "中継点",
      "複数の家からの線をまとめる機器です。サンタへ向かう手紙は、中継点から先の回線を共有します。",
      "中継点の先の回線を選んで、何通の手紙が同時に通るか見てみよう。",
    ],
    firewall: [
      "FW（ファイアウォール）",
      "通信を調べて、通してよいかを判断する機器です。悪い子が送る大量の手紙を減らしたり、止めたりできます。",
      "「監視のみ」と「受信制限」で、回線の混み方を比べよう。",
    ],
    dns: [
      "DNS",
      "名前から通信相手のアドレス（宛先）を調べる仕組みです。サンタの宛先をしばらく覚えて、次の問い合わせに早く答えます。",
      "同じ品物を頼む家で「配送テスト」を開き、宛先を調べる時間を比べよう。",
    ],
    switch: [
      "DC スイッチ",
      "DC はサーバーを集めた施設、データセンターの略です。スイッチは施設内の機器をつなぎ、手紙を担当のサンタに届けます。",
      "「PC 増設」でサンタを増やして、製作待ちの数を比べよう。",
    ],
    isp: [
      "ISP",
      "複数の家が加入できるネットワークです。ISP ごとに異なる AS 番号があり、同じ地域にも複数の ISP を置けます。",
      "複数の家から同じ ISP に線を引きます。光の地域では、OLT から ISP へつなぎます。",
    ],
    transit: [
      "中継 AS",
      "AS は同じ方針で管理されるネットワークのまとまりです。中継 AS は、直接つながっていない ISP どうしの手紙を運びます。",
      "ISP 同士を直接つないだときと、配送テストで通る AS の数を比べよう。",
    ],
    ix: [
      "IX（交換点）",
      "ネットワークどうしが直接通信を交換する場所です。ここを通ると、別の事業者に手紙の中継を頼まずに済みます。",
      "2つの ISP を同じ IX につなぎ、配送テストで往路と復路の AS 番号を比べよう。",
    ],
    border: [
      "DC 境界ルーター",
      "DC はサーバーを集めた施設、データセンターの略です。外のネットワークと施設の間で、手紙やプレゼントを振り分けます。",
      "外から届いた手紙が、どのサンタへ進むか線をたどろう。",
    ],
    onu: [
      "ONU",
      "家の側で光信号と電気信号を変換する機器です。宅内ルーターを光回線につなぎ、手紙を通信事業者へ送ります。",
      "家の側から水色の線をたどって、反対側の機器を見つけよう。",
    ],
    olt: [
      "OLT",
      "通信事業者の側で光回線をまとめる機器です。複数の家から光で届いた手紙を、地域のネットワークに中継します。",
      "水色の線をたどり、何台の機器がこの OLT につながっているか数えよう。",
    ],
  };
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
    if (!isLink && (home || game.neighbors(n).length < portLimit(n)))
      add("from", "wire", home && game.parent(n) ? "つなぎ替え" : "接続");
    if ((home || n.kind === "santa") && game.parent(n)) add("access", "ethernet-port", "回線");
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
    const [name, description, experiment] = explanations[n.medium === "radio" ? "radio" : n.kind];
    pairOnTap = false;
    Dismantle.clear();
    info.innerHTML = `<h2 id="infoTitle">${icon("info")}${name}とは？</h2>
      <button data-act="close-info" aria-label="解説を閉じる">${icon("x")}</button>
      <p>${description}</p><p><b>試してみよう</b>${experiment}</p>`;
    panel.inert = commands.inert = true;
    info.hidden = false;
    info.scrollTop = 0;
    position();
    info.querySelector("button").focus({ preventScroll: true });
  }
  function dismiss(restoreFocus = true) {
    if (info.hidden) return false;
    info.hidden = true;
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
    const circle = [[0], [-90, 0], [-105, 135, 0], [-90, 180, 90, 0], [-72, -144, 144, 72, 0]][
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
    const duration = link ? (m) => game.travelTime(m) * game.slowdown(m) : service;
    const label = link ? "片方向の枠" : router ? "ポート" : "注文枠";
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
            `<option value="${t.id}" ${n.policy[job] === t.id ? "selected" : ""}>サンタ ${t.id}　${n.region === t.region ? game.address(t) : "第" + (t.region + 1) + "地域"}</option>`,
        )
        .join("")}</select>${icon("chevron-down")}</label></div>`;
  }
  function identity(n) {
    const link = n.kind === "link",
      home = n.kind === "home",
      santa = n.kind === "santa";
    const ends = link ? [game.nodes.get(n.a), game.nodes.get(n.b)] : [];
    const exchange = link && ends.every((v) => v.kind === "isp" || hw.exchange(v));
    const medium = { radio: "無線アクセス", fiber: "光回線", peer: "IX 接続", transit: "中継AS接続" }[
      n.medium
    ];
    const type = link
      ? medium ||
        (exchange
          ? "ISP 間接続"
          : ends.some((t) => t.kind === "santa")
            ? "LAN 回線"
            : ends.some((t) => t.kind === "home")
              ? "アクセス回線"
              : "中継回線")
      : nodeName(n);
    const secondary = link
      ? (exchange
          ? ends.map((t) => (t.kind === "ix" ? "IX" : asName(hw.area(t))))
          : ends.map((t) => t.id)
        ).join(" ↔ ")
      : home || santa
        ? "LAN " + (n.lan + 1) + " ・ " + game.address(n)
        : n.kind === "ix"
          ? "交換点"
          : n.kind === "isp" || n.kind === "transit"
            ? asName(hw.area(n))
            : "第" + (n.region + 1) + "地域";
    const glyph = link
      ? n.medium === "radio"
        ? "tower"
        : "wire"
      : home
        ? "cabin"
        : santa
          ? "santa"
          : devices[n.kind].icon;
    const title = link
      ? ends.map(nodeName).join(" ↔ ")
      : santa
        ? "第" + (n.region + 1) + "地域　プライベート IP " + game.address(n)
        : secondary;
    return `<button data-act="locate" class="identity" title="${title}" aria-label="${type}　${title}を地図の中心に表示">
       <span class="effigy ${n.job || ""}">${icon(glyph)}${!home ? `<b aria-label="レベル${n.level + 1}">${n.level + 1}</b>` : ""}</span>
       <span class="identifier"><b>${type}</b><small>${secondary}${santa && s.regions > 1 ? `<span>　第${n.region + 1}地域</span>` : ""}</small></span>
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
      ${
        n.kind === "radio"
          ? `<div class="ports"><span>無線加入</span><b id="radioLoad"></b></div>`
          : isRouter
            ? `<div class="ports"><span>ポート</span><b>${game.neighbors(n).length} / ${portLimit(n)}</b></div>`
            : ""
      }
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
      const hint =
        n.kind === "radio"
          ? "最大 " + hw.radioSlots({ ...n, level: n.level + 1 }) + " 軒 ・ 範囲拡大 ・ 帯域2倍"
          : performanceSpecs(n).title;
      content =
        `<b>強化</b>${hint}` + (btn.disabled ? `<em>あと ${format(cost - game.spendable())} pt</em>` : "");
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
              ? "無線 ・ 基地局 " +
                parent.id +
                " ・ " +
                Network.bandwidth(game.neighbors(n)[0]) / 1000 +
                " kbps"
              : parent?.kind === "isp"
                ? "家庭用ルーター内蔵 ・ ISP " + parent.id
                : n.named
                  ? (s.security >= 2 ? "HTTPS" : "HTTP") + "・名前で配送"
                  : "");
      const probe = button("probe", icon("route") + "配送テスト");
      content =
        (hint ? "<span>" + hint + "</span>" : "") +
        (testing && !parent ? button("town", "ヒント") : "") +
        probe;
    } else if (n.kind === "link" && game.slowdown(n) > 1)
      content = "悪い子の大量通信　片道の所要時間 ×" + game.slowdown(n);
    else if (n.medium === "radio")
      content = "無線 ・ " + Network.bandwidth(n) / 1000 + " kbps ・ 送受信で共有。強化は基地局から";
    else if (n.kind === "radio") {
      content = !game.radioOnline(n)
        ? hw.radioGuide(n) + " ・ 圏内の未接続 " + game.radioCandidates(n).length + " 軒"
        : "共有 " +
          Network.radioRate(n) / 1000 +
          " kbps ・ 外周は半速 ・ " +
          (game.radioLoad(n) === hw.radioSlots(n) ? "満員" : "新しい家も自動接続");
    } else if (n.kind === "link")
      content = "全二重 ・ 片方向 " + Network.bandwidth(n) / 1000 + " kbps ・ " + capacity(n) + " 枠";
    else if (n.kind === "switch") {
      const price = COST.santa + COST.link;
      const disabled = !game.canPay(price) || game.neighbors(n).length >= portLimit(n);
      content =
        "<span>PC 増設　" +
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
        "<span>FW</span>" +
        [
          ["monitor", "監視のみ"],
          ["limit", "受信制限"],
          ["block", "遮断"],
        ]
          .map(
            ([mode, label]) =>
              `<button data-filter="${mode}" aria-pressed="${n.filterMode === mode}">${label}</button>`,
          )
          .join("");
    } else if (n.kind === "dns") {
      const names = ["toy", "game"].filter((job) => n.cache[job] > s.time).map(jobName);
      content = !game.parent(n)
        ? "名前解決を速めるにはルーターへ接続"
        : names.length
          ? "キャッシュ中　" + names.join("・")
          : "名前の問い合わせ待ち";
    } else if (n.kind === "ix") {
      const peers = game.neighbors(n).map((e) => game.nodes.get(Network.other(e, n.id)));
      const networks = new Set(peers.map((v) => v.asIndex));
      if (peers.length) {
        const status =
          peers.length === 1
            ? "ISP " + peers[0].id + " のみ接続中。もう一方の ISP をつなぎます"
            : networks.size === 1
              ? "同じ " + asName(peers[0].asIndex) + " です。ISP 同士を直接つなぎます"
              : networks.size + " AS ・ ISP " + peers.length + " 台が接続中";
        content = '<span class="deviceRole">' + status + "</span>";
      }
    } else if (hw.access(n) && advanced()) {
      const { homes, price } = game.batchPlan(n);
      if (homes.length > 1)
        content = button("batch", icon("wire") + "近くの " + homes.length + " 軒を接続　" + money(price));
      else if (n.kind === "router") content = "サンタと LAN ケーブルで接続";
      else if (n.kind === "isp") {
        const subscribers = game
          .neighbors(n)
          .filter((e) => game.nodes.get(Network.other(e, n.id)).kind === "home").length;
        content = "直接加入 " + subscribers + " 軒 ・ 別の ISP とは IX でも接続できます";
      }
    } else if (n.kind === "transit" && s.routing < 2) {
      content = `<span>中継には BGP-4 が必要</span><button data-research="routing-1">研究</button>`;
    } else if (n.kind === "santa" && specialist()) {
      content =
        ["自宅の PC", "高速 PC", "サーバー", "サーバーラック"][n.level] +
        "　" +
        (game.neighbors(n).some((e) => game.nodes.get(Network.other(e, n.id)).kind === "switch")
          ? "データセンター"
          : "サンタの拠点");
    }
    if (!content && ["onu", "olt", "border", "ix", "transit", "isp", "relay"].includes(n.kind))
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
              ? "名前解決中"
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
      if (line) setText("effectiveTime", (game.travelTime(n) * game.slowdown(n)).toFixed(2));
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
