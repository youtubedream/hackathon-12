"use strict";
// The report operates on the game clock, never wall time. The modal pauses
// the network, so the head of the queue stays stable while choosing a house.
const Reports = (() => {
  const status = {
    unwired: "未接続",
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
    const description = `直近${seconds}秒で手紙${sent}通、配達${delivered}件。左右のキーで時点を選択`;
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
  function waitList(g) {
    const list = g.waitingHomes(type);
    const multi = g.s.regions > 1;
    return `<div class="outstanding"><h3>配達待ち <b>${format(list.length)} 軒</b></h3>
      <div class="waitList">
        ${
          list.length
            ? list
                .map(
                  ({ home, age, urgent, state }) =>
                    `<button class="waitEntry${urgent ? " urgent" : ""}" ${g.s.ended ? "disabled" : `data-jump="${home.id}"`}>
            ${icon(home.job, home.job)}
            <b>家 ${home.id}</b>
            <span>${multi ? Network.asName(home.region) : Network.name(home.job)}</span>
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
    return graph(snapshot) + waitList(g);
  }
  function render(g, heading, totals) {
    type = "all";
    period = 60;
    return `<div class="studyHead">${heading}<button class="close" data-act="close" aria-label="閉じる">${icon("x")}</button></div>
      <div class="reportLayout">
        <section class="reportMain">${controls()}<div id="reportBody">${details(g)}</div></section>
        <section class="reportTotals"><h3>配送網全体</h3>${totals}</section>
      </div>`;
  }
  function filter(g, data) {
    if (data.period) period = Number(data.period);
    if (data.goods) type = data.goods;
    for (const b of $("modal").querySelectorAll("[data-goods],[data-period]")) {
      b.setAttribute(
        "aria-pressed",
        b.dataset.goods ? type === b.dataset.goods : period === Number(b.dataset.period),
      );
    }
    $("reportBody").innerHTML = details(g);
  }
  function showSample(index) {
    const { bins } = snapshot;
    const i = clamp(index, 0, bins.length - 1),
      b = bins[i];
    const second = bins.at(-1).from + bins.at(-1).seconds - b.from - b.seconds;
    const copy =
      ago(second) + "・" + b.seconds + "秒間　手紙 " + b.sent + " 通　配達 " + b.delivered + " 件";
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
  return { render, filter, bind };
})();
