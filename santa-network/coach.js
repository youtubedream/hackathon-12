"use strict";
// Santa points at the next part to touch, one short sentence at a time: first
// while the town is built, later when something new comes up.
const Coach = (() => {
  const box = $("coach");
  let tips = [],
    tip = null,
    since = 0,
    shown = "",
    mark = null,
    quiet = "",
    waiting = {};
  const knows = () => read(".toured", false) === true;
  // What comes below the advice has to know how tall it turned out.
  new ResizeObserver(() => {
    if (!box.hidden) box.parentElement.style.setProperty("--advice", box.offsetTop + box.offsetHeight + 8 + "px");
  }).observe(box);
  function pointTool(selector) {
    const el = selector && [...document.querySelectorAll(selector)].find((b) => b.offsetParent && !b.disabled);
    if (el === mark) return;
    mark?.classList.remove("pointed");
    mark = el || null;
    mark?.classList.add("pointed");
  }
  function tell(topic) {
    if (s.sandbox || !Object.hasOwn(Guide.topics, topic)) return;
    if (tip !== topic && !tips.includes(topic)) tips.push(topic);
  }
  // Those who have built a town before are only helped when they stop.
  function patient(a) {
    if (!knows()) return a;
    if (a?.key !== waiting.key) waiting = { key: a?.key, since: performance.now() };
    return performance.now() - waiting.since > 6000 ? a : null;
  }
  function advice() {
    if (s.sandbox || s.ended) return null;
    if (s.guide) return patient(Guide.opening(game));
    // One subject at a time: the contract with the next town has its own hints.
    if (game.teachingISP() && !tips.includes("outside") && tip !== "outside") {
      if (tip) tips.unshift(tip);
      tip = null;
      return null;
    }
    if (game.teachingISP() && tip !== "outside") {
      if (tip) tips.unshift(tip);
      tips = tips.filter((id) => id !== "outside");
      tip = "outside";
      since = s.time;
    }
    if (tip) {
      const now = Guide.topic(game, tip);
      if (now && !now.wait && (s.time - since < 30 || (tip === "olt" && now.wire))) return now;
      if (now?.wait) tips.push(tip);
      tip = null;
    }
    for (const id of [...tips]) {
      const next = Guide.topic(game, id);
      if (next?.wait) continue;
      tips = tips.filter((v) => v !== id);
      if (!next) continue;
      tip = id;
      since = s.time;
      return next;
    }
    // The automatic uplink or a save/reload may precede this topic. An
    // unfinished access leg remains actionable until used or dismissed.
    if (s.discovered.olt && s.nodes.some((n) => n.kind === "olt") && quiet !== "olt-home") {
      const next = Guide.topic(game, "olt");
      if (next?.key === "olt-home") return next;
    }
    const lost = Guide.stuck(game, s.outside?.trial?.id);
    return lost && lost.key !== quiet ? lost : null;
  }
  function update() {
    // Above the clouds the advice is about the world, below about the town.
    const far = Globe.open;
    let a = modal || s.ended || Atlas.open || (far && Globe.rise < 1) ? null : far ? Realm.advice() : advice();
    if (far && a && Realm.quiet(a.key)) a = null;
    const aiming = building() || !!paletteDrag,
      drawer = hardwareOpen || shelf;
    // Choosing a part and pressing a line belong to the advice, other work does not.
    const busy = !s.guide && ((!!pick && !a?.press) || !$("townOffer").hidden || (aiming && !a?.spot) || tool === "erase" || tool === "move");
    if (!a || (busy && !far)) {
      box.hidden = true;
      shown = "";
      pointTool("");
      board.advise(null);
      return;
    }
    // The card of a raid says the same and has the button for it.
    const doubled = !far && Alarm.shown;
    if (doubled) {
      box.hidden = true;
      shown = "";
    } else if (shown !== a.key + a.say) {
      const fresh = !shown || box.hidden;
      shown = a.key + a.say;
      box.dataset.key = a.key;
      const step = ["first", "second", "helper", "helper-line", "third"].indexOf(a.key);
      const badge = step >= 0 && !far
        ? `<span class="taskStep" aria-label="手順 ${step + 1} / 5"><b>${step + 1}</b><small>/5</small></span>`
        : icon(far ? "earth" : a.wire ? "wire" : a.spot ? "hammer" : "route", "taskIcon");
      box.innerHTML = `${badge}<p>${a.say}</p>${a.go ? `<button class="lead" data-do="${a.go}">見る</button>` : ""}<button data-act="tip-close" aria-label="ヒントを閉じる">${icon("x")}</button>`;
      box.hidden = false;
      if (!reduced.matches)
        box.animate(
          fresh
            ? [{ opacity: 0, translate: "0 -10px" }, { opacity: 1, translate: "0 0" }]
            : [{ scale: 1.03 }, { scale: 1 }],
          { duration: 200, easing: "ease-out" },
        );
    }
    if (aiming || far) pointTool("");
    else if (a.press && pick) pointTool(a.press);
    else pointTool(drawer && a.also ? a.also : a.tool);
    board.advise(
      a.wire && !aiming
        ? { wire: a.wire }
        : a.spot && aiming
          ? { spot: a.spot }
          : a.look && !aiming
            ? { look: a.look }
            : null,
    );
  }
  function next() {
    if (Globe.open) Realm.hush(box.dataset.key);
    else if (s.guide) {
      learned();
      waiting = { key: box.dataset.key, since: Infinity };
    } else if (tip) {
      quiet = box.dataset.key;
      tip = null;
    }
    else quiet = box.dataset.key;
    shown = "";
    update();
  }
  function dismiss() {
    if (box.hidden || s.guide || !tip) return false;
    next();
    return true;
  }
  function learned() {
    if (!knows()) write(".toured", true);
  }
  function reset() {
    tips = [];
    tip = null;
    shown = "";
    quiet = "";
    waiting = {};
    box.hidden = true;
    pointTool("");
  }
  return { update, tell, next, dismiss, reset, learned };
})();

// The night is one screen wide: what is coming, and how much is left of it.
const Night = (() => {
  const bar = $("night");
  const { NIGHT, GIFT_TIMES, RUSH } = Network;
  const at = (t) => (100 * t) / NIGHT + "%";
  const gifts = {
    budget: ["coin", "配達の予算", `今すぐ ${Units.yen(100, "+")}`],
    lines: ["wire", "太い回線", "すべての回線を1段階強化"],
    santas: ["santa", "お手伝いの妖精", "サンタを全員1段階強化"],
    rep: ["heartfull", "お礼のカード", "評判を +25"],
    double: ["star", "ボーナスタイム", "45秒間、もらえるお金が2倍"],
    shield: ["shield-check", "トナカイの見回り", "悪い子を1回追い返す"],
  };
  bar.innerHTML = `<svg class="dial" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="18" fill="#fffdf4" stroke="currentColor" stroke-width="2.7"/>
    <path d="M20 4v4m16 12h-4M20 36v-4M4 20h4" stroke="currentColor" stroke-width="2"/>
    <path class="hand" d="M20 11v9" stroke="currentColor" stroke-linecap="round" stroke-width="3.2"/>
    <path class="minute" d="M20 7v16" stroke="#e34534" stroke-linecap="round" stroke-width="2"/>
    <circle cx="20" cy="20" r="2.4" fill="currentColor"/>
    </svg><b id="clock"></b><span class="track"><i class="gone"></i>
    ${RUSH.map(([a, b]) => `<i class="busy" style="left:${at(a)};width:${at(b - a)}" title="手紙が増える時間"></i>`).join("")}
    ${GIFT_TIMES.map((t) => `<i class="present" style="left:${at(t)}" title="贈り物を選べる時間">${icon("giftfull")}</i>`).join("")}
    <i class="foe" title="悪い子が来る時刻">${icon("shield-alert")}</i></span>${icon("sun")}`;
  const hand = bar.querySelector(".hand"), minute = bar.querySelector(".minute");
  let readout = "";
  const gone = bar.querySelector(".gone"),
    foe = bar.querySelector(".foe"),
    presents = [...bar.querySelectorAll(".present")];
  const state = {
    offer: false,
    hud() {
      const on = game.night && !s.cleared;
      bar.hidden = !on;
      const pending = $("giftWaiting");
      pending.hidden = !s.gift || !!modal;
      document.body.classList.toggle("rush", on && game.rush());
      document.body.style.setProperty("--dark", game.night ? darkness(game.clock) : 0);
      if (!on) return;
      gone.style.width = at(Math.min(NIGHT, game.clock));
      setText("clock", game.hour());
      if (readout !== game.hour()) {
        readout = game.hour();
        const [h, m] = readout.split(":").map(Number);
        hand.setAttribute("transform", `rotate(${(h % 12 + m / 60) * 30} 20 20)`);
        minute.setAttribute("transform", `rotate(${m * 6} 20 20)`);
      }
      presents.forEach((el, i) => el.classList.toggle("taken", i < s.gifts));
      const warning = game.clock + (s.nextRisk - s.time);
      foe.hidden = warning >= NIGHT || game.teachingISP();
      foe.style.left = at(warning);
      const label = `${game.hour()}　朝6:00までに届けよう`;
      if (bar.title !== label) bar.title = label;
    },
    reset() {
      state.offer = !!game.s.gift;
    },
    gift() {
      return `<small class="kicker">${game.hour()}</small><h2 id="modal-title">贈り物をひとつ選ぼう</h2>
        <div class="gifts">${s.gift
          .map(
            (id, i) => `<button data-gift="${id}" class="${i ? "" : "continue"}">${icon(gifts[id][0])}<b>${gifts[id][1]}</b><small>${gifts[id][2]}</small></button>`,
          )
          .join("")}</div>
        <button data-act="close" class="later">地図を見てから決める</button>`;
    },
    take(id) {
      if (!game.takeGift(id)) return;
      menuChild = false;
      closeModal();
      finish("", 0, true, "improve");
      notice(gifts[id][1] + "　" + gifts[id][2]);
    },
    dawn() {
      const rank = game.rank(),
        missed = game.homes().filter((h) => !game.route(h)).length;
      const words = {
        S: "お見事！　サンタも大喜びだよ！",
        A: "混み始めた回線を早めに増強して、S ランクを目指そう。",
        B: "遠くの家は光回線でつなぎ、混んでいる回線を増強しよう。",
        C: "攻撃に備えてファイアウォールを置き、回線も早めに増強しよう。",
      };
      return `<div class="dawnSky">${icon("sun")}</div><small class="kicker">6:00　夜が明けた</small>
        <h2 id="modal-title">${missed ? `サンタとつながっていない家が${missed}軒あります` : "すべての家がサンタとつながりました！"}</h2>
        <div class="rank" data-rank="${rank}"><b>${rank}</b><p>${words[rank]}</p></div>
        <div class="tally">
          <span>${icon("giftfull")}<b>${format(s.delivered)}</b><small>配達</small></span>
          <span>${icon("timer")}<b>${game.averageResponse().toFixed(1)}秒</b><small>往復の平均</small></span>
          <span>${icon("heartfull")}<b>${s.rep}</b><small>評判</small></span>
          <span>${icon("shield-check")}<b>${format(s.filtered)}</b><small>にせの手紙を遮断</small></span>
        </div>
        <div class="choices">${button("orbit", icon("earth") + "世界に配送網を広げる", "primary continue")}
        ${button("close", "この町を見る")}${button("confirm", "別の世界で最初から")}</div>`;
    },
  };
  // Dusk to deep night and back, never so dark that a label is hard to read.
  function darkness(t) {
    const k = clamp(t / NIGHT, 0, 1);
    return (Math.sin(Math.PI * k) ** 0.7 * (s.cleared ? 0 : 1)).toFixed(3);
  }
  return state;
})();
