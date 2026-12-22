"use strict";
// The report operates on the game clock, never wall time. The modal pauses
// the network, so the head of the queue stays stable while choosing a house.
const Reports = (() => {
  const status = {
    unwired: "未接続",
    tls: "TLS 待ち",
    address: "IP 待ち",
    dns: "名前解決中",
    unreachable: "経路なし",
    late: "遅延",
    working: "製作中",
    queue: "順番待ち",
    waiting: "送信待ち",
    delivering: "配送中",
    request: "手紙を送信中",
  };
  const periods = [
    [60, "1分"],
    [600, "10分"],
    [3600, "1時間"],
  ];
  let period = 60,
    type = "all",
    panel = "waiting",
    snapshot = null;
  const ago = (seconds) => {
    if (seconds === 0) return "現在";
    if (seconds === 3600) return "1時間前";
    const minutes = Math.floor(seconds / 60),
      secondsLeft = seconds % 60;
    return (minutes ? minutes + "分" : "") + (secondsLeft ? secondsLeft + "秒" : "") + "前";
  };
  const choose = (key, value, label, active) =>
    `<button data-${key}="${value}" aria-pressed="${active}">${label}</button>`;
  function controls() {
    return `<div class="reportFilters"><div class="goodsFilter" role="group" aria-label="希望品">
      ${choose("goods", "all", "すべて", type === "all")}
      ${["toy", "game"].map((job) => choose("goods", job, icon(job, job) + Network.name(job), type === job)).join("")}
    </div><div class="timeFilter" role="group" aria-label="集計期間">
      ${periods.map(([n, label]) => choose("period", n, label, period === n)).join("")}
    </div></div>`;
  }
  function graph(sample) {
    const { sent, delivered, bins, seconds } = sample;
    const maxRate = Math.max(1, ...bins.map((b) => Math.max(b.sent, b.delivered) / b.seconds));
    const unit = 10 ** Math.floor(Math.log10(maxRate));
    const roof = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * unit >= maxRate) * unit;
    const line = (key, cls) => {
      const coords = bins.map((b, i) => [
        (i * 600) / Math.max(1, bins.length - 1),
        100 - (100 * b[key]) / b.seconds / roof,
      ]);
      if (coords.length === 1) coords.push([600, coords[0][1]]);
      const d = "M" + coords.map(([x, y]) => x.toFixed(2) + " " + y.toFixed(3)).join(" L");
      const area = key === "delivered" ? `<path class="volumeFill" d="${d} L600 100 H0Z"/>` : "";
      return (
        area +
        `<path class="${cls}" d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
      );
    };
    const peak = [roof, roof / 2, 0];
    const middle = Math.floor(seconds / 2);
    const description = `直近${seconds}秒で手紙${sent}通、配達${delivered}件。左右のキーで時点を選べます`;
    return `<div class="volume" role="group" aria-label="毎秒の処理件数">
      <div class="volumeLegend">
        <span>${icon("mail")}手紙 <b>${format(sent)}</b><small>通</small></span>
        <span>${icon("giftfull")}配達 <b>${format(delivered)}</b><small>件</small></span>
        <small>件 / 秒</small>
      </div>
      <div class="plot">
        <div class="yaxis">${peak.map((v) => "<b>" + v + "</b>").join("")}</div>
        <div class="traces" id="traces" role="slider" aria-label="${description}" aria-valuemin="0" aria-valuemax="${bins.length - 1}" aria-valuenow="${bins.length - 1}" tabindex="0">
          <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 0H600 M0 25H600 M0 50H600 M0 75H600 M0 100H600 M0 0V100 M100 0V100 M200 0V100 M300 0V100 M400 0V100 M500 0V100 M600 0V100" vector-effect="non-scaling-stroke" fill="none" stroke="#455c67"/>
            ${line("delivered", "giftTrace")}${line("sent", "letterTrace")}
          </svg>
          ${sent || delivered ? "" : '<span class="noTraffic">この期間の通信はありません</span>'}
          <div id="probe" hidden><output id="sampleText"></output></div>
        </div>
        <div class="xaxis"><b>${ago(seconds)}</b><b>${seconds > 2 ? ago(middle) : ""}</b><b>現在</b></div>
      </div>
    </div>`;
  }
  function tabs(count, unit) {
    return `<h3 class="logTabs">${choose("report", "waiting", "配達待ち", panel === "waiting")}
      ${choose("report", "log", "配送ログ", panel === "log")}<b>${format(count)} ${unit}</b></h3>`;
  }
  function eventText(g, e) {
    const who = e.home ? "家 " + e.home : "配送網";
    if (e.type === "delivered")
      return `${who} → サンタ ${e.dst} → 到着　復路 ${e.hops} 区間・${e.seconds.toFixed(1)} 秒`;
    if (e.type === "loss") {
      const cause = { full: "機器 " + e.at + " の待ち列が満杯", removed: "回線の撤去", timeout: "時間切れ" }[
        e.reason
      ];
      return who + "　" + cause + "のためロスが発生。自動で再送します";
    }
    if (e.type === "recovered") return who + " 別の道を使ってサンタ " + e.dst + " と通信を続けます";
    if (e.type === "late")
      return (
        who +
        "　35秒を超えました・" +
        (e.edge
          ? "回線 " + e.edge + " を通過中"
          : e.home === e.at
            ? "送信待ち"
            : "機器 " + e.at + " で処理待ち")
      );
    const source = e.by ? "FW " + e.by : g.s.security > e.risk ? Network.TECH[e.risk][0] : "トナカイの見回り";
    const result =
      e.type === "blocked"
        ? source + " で防御"
        : e.type === "mitigated"
          ? source + " で緩和"
          : (e.type === "limited" ? source + " で制限・" : "") +
            (e.amount ? "評判 −" + e.amount : "にせの手紙で回線や待ち列が混んでいます");
    return `${who}　悪い子の${Network.HAZARDS[e.risk]}・${result}`;
  }
  function journal(g) {
    const list = g.s.log
      .filter((e) => g.s.time - e.time <= period && (type === "all" || g.nodes.get(e.home)?.job === type))
      .reverse();
    const log = list
      .map((e) => {
        const good = ["delivered", "blocked", "mitigated", "recovered"].includes(e.type);
        const glyph =
          e.type === "delivered"
            ? "giftfull"
            : e.type === "recovered"
              ? "split"
              : good
                ? "shield-check"
                : "circle-alert";
        const jump = g.s.ended || !e.home ? "disabled" : `data-jump="${e.home}"`;
        return `<button class="logEntry ${good ? "good" : "bad"}" ${jump}>${icon(glyph)}
        <time>${ago(Math.floor(g.s.time - e.time))}</time><span>${eventText(g, e)}</span>
        ${jump === "disabled" ? "" : icon("chevron-right")}</button>`;
      })
      .join("");
    return `<div class="outstanding">${tabs(list.length, "件")}
      <div class="waitList">${log || '<p class="sub">この期間の配送記録はありません</p>'}</div>
      <p class="sub">配達・遅延・ロス・防御の記録を合わせて最大60件まで保存します</p></div>`;
  }
  function probe(g, h) {
    const test = Diagnostics.inspect(g, h);
    const { problem, rows, lookup } = test;
    const technology = problem.tech && specialist();
    const jump = technology
      ? `<button data-research="${problem.tech}">${icon("flask-conical")}研究を開く</button>`
      : problem.target
        ? `<button data-focus="${problem.target.id}">${icon("locate")}${Diagnostics.label(problem.target)} ${problem.target.id} を見る</button>`
        : "";
    const secured = g.s.security >= 2;
    const leg = (hops, gift) => {
      const frames = Network.packets(h.job, gift);
      const bytes = Network.wireBytes(frames);
      const line = hops
        .map(({ n, e, transit, work, busy, queued }) => {
          const glyph =
            n.kind === "santa" ? "santa" : n.kind === "home" ? "cabin" : Network.devices[n.kind].icon;
          return `<li>
        <button class="testLine" data-focus="${e.id}">${e.medium === "radio" ? icon("tower") + "無線" : icon("wire") + "回線"} ${e.id}<span>${e.medium === "radio" ? Network.bandwidth(e) / 1000 + " kbps を共有しています" : busy + "/" + Network.capacity(e) + " 通行中"}</span><b>${transit.toFixed(2)} 秒</b></button>
        <button class="testNode" data-focus="${n.id}">${icon(glyph)}${Diagnostics.label(n)} ${n.id}<span>処理・待機 ${queued}</span><b>${work.toFixed(2)} 秒</b></button>
      </li>`;
        })
        .join("");
      return `<h3 class="legHeading">${gift ? "復路 ・ プレゼント" : "往路 ・ 手紙"}
        <small>${frames.length} パケット　${bytes.toLocaleString("ja-JP")} B</small></h3>
        <div class="legAS">${(gift ? test.returnAreas : test.areas).map(Network.asName).join(" → ")}</div>
        <ol class="testHops">${line}</ol>`;
    };
    const subtitle =
      !rows.length || g.needsTLS(h) ? "送信保留" : "往復 約 " + test.seconds.toFixed(1) + " 秒";
    const dns = !lookup
      ? ""
      : `<div class="lookupInfo">${icon("globe")} ${h.job}.santa.test
      <span>${lookup.id ? "DNS " + lookup.id + (lookup.hit ? "・キャッシュ" : "") : "遠くの DNS"}　${lookup.seconds.toFixed(2)} 秒</span></div>`;
    return (
      title("route", "配送テスト") +
      `<div class="testHeading"><span>${icon(h.job, h.job)}家 ${h.id} ・ ${Network.name(h.job)}</span><strong>${subtitle}</strong></div>
      <div class="testResult ${problem.code === "ready" ? "ready" : ""}"><b>${problem.summary}</b>
      <p>${problem.action}</p>${jump}</div>
      <div class="pathInfo">${icon(secured ? "lock-keyhole" : "mail")}
        ${secured ? "HTTPS（TLS）" : "HTTP"}${h.https ? " ・ HTTPS 指定" : ""}
        <span>${test.areas.length ? "PoP 経由" : ""}</span>
      </div>${dns}
      <div class="probeNetwork">
        <b>家　${g.address(h)}</b>
        ${rows.length ? `<b>サンタ　${g.address(rows.at(-1).n)}</b>` : ""}
        <span>家庭用ルーターと ONU を内蔵${rows.length && g.homeForwarding(rows[0].e) ? " ・ 片道 0.10 秒（回線時間に含む）" : ""}</span>
        <span>${Network.hw.accessHint(h, g.parent(h))}</span>
      </div>
      ${rows.length ? leg(rows, false) + leg(test.back, true) : ""}
      <p class="sub">今の配線で、待ち時間を除いた往復時間を見積もります。実際の復路はプレゼントの完成時に決まり、通信ログの配達行で確認できます。</p>`
    );
  }
  function waitList(g) {
    const list = g.waitingHomes(type);
    const multi = g.s.regions > 1;
    return `<div class="outstanding">${tabs(list.length, "軒")}
      <div class="waitList">
        ${
          list.length
            ? list
                .map(
                  ({ home, age, urgent, state }) =>
                    `<button class="waitEntry${urgent ? " urgent" : ""}" ${g.s.ended ? "disabled" : `data-jump="${home.id}"`}>
            ${icon(home.job, home.job)}
            <b>家 ${home.id}</b>
            <span>${multi ? townName(home.region) : Network.name(home.job)}</span>
            <span>${status[state]}</span>
            <strong>${Math.floor(age)} 秒</strong>
            ${g.s.ended ? "" : icon("chevron-right")}
          </button>`,
                )
                .join("")
            : '<p class="sub">配達を待っている家はありません</p>'
        }
      </div></div>`;
  }
  function details(g) {
    snapshot = g.activity(period, type);
    return graph(snapshot) + (panel === "log" ? journal(g) : waitList(g));
  }
  function render(g, heading, totals) {
    type = "all";
    period = 60;
    panel = "waiting";
    return `<div class="studyHead">${heading}<button class="close" data-act="close" aria-label="閉じる">${icon("x")}</button></div>
      <div class="reportLayout">
        <section class="reportMain">${controls()}<div id="reportBody">${details(g)}</div></section>
        <section class="reportTotals"><h3>配送網全体</h3>${totals}</section>
      </div>`;
  }
  function filter(g, data) {
    if (data.period) period = Number(data.period);
    if (data.goods) type = data.goods;
    if (data.report) panel = data.report;
    for (const b of $("modal").querySelectorAll("[data-goods],[data-period]")) {
      b.setAttribute(
        "aria-pressed",
        b.dataset.goods ? type === b.dataset.goods : period === Number(b.dataset.period),
      );
    }
    $("reportBody").innerHTML = details(g);
    if (data.report)
      $("reportBody").querySelector('[data-report][aria-pressed="true"]').focus({ preventScroll: true });
  }
  function showSample(index) {
    const { bins } = snapshot;
    const i = clamp(index, 0, bins.length - 1),
      b = bins[i];
    const second = bins.at(-1).from + bins.at(-1).seconds - b.from - b.seconds;
    const copy = ago(second) + "・" + b.seconds + "秒間　手紙 " + b.sent + " 通　配達 " + b.delivered + " 件";
    const p = $("probe");
    p.hidden = false;
    const ratio = i / Math.max(1, bins.length - 1);
    p.style.left = 100 * ratio + "%";
    $("sampleText").textContent = copy;
    $("sampleText").style.transform = "translateX(" + -100 * ratio + "%)";
    $("traces").setAttribute("aria-valuenow", i);
    $("traces").setAttribute("aria-valuetext", copy);
  }
  function bind(container) {
    function trace(e) {
      const plot = e.target.closest("#traces");
      if (!plot || !snapshot) return;
      const r = plot.getBoundingClientRect();
      showSample(Math.round(((e.clientX - r.left) / r.width) * (snapshot.bins.length - 1)));
    }
    container.addEventListener("pointerdown", trace);
    container.addEventListener("pointermove", trace);
    container.addEventListener("pointerout", (e) => {
      const plot = e.target.closest("#traces");
      if (plot && !plot.contains(e.relatedTarget) && e.pointerType !== "touch" && $("probe"))
        $("probe").hidden = true;
    });
    container.addEventListener("focusout", (e) => {
      if (e.target.id === "traces" && $("probe")) $("probe").hidden = true;
    });
    container.addEventListener("keydown", (e) => {
      if (e.target.id !== "traces") return;
      const i = Number(e.target.getAttribute("aria-valuenow"));
      const to = { ArrowLeft: i - 1, ArrowRight: i + 1, End: snapshot.bins.length - 1, Home: 0 }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        showSample(to);
      }
    });
  }
  return { render, filter, bind, probe };
})();
