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
// A winter valley drawn for the two postcards. Telephone wires cross the
// same road from one exchange to another. All artwork is local to this game.
function valley(scene) {
  const night = scene === "exchange";
  const tree = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">
    <path fill="#274859" d="M-2 0v-12h4V0z M0-57l-16 30h5l-10 19h42L11-27h5Z"/>
    <path fill="#458476" d="M0-57l-16 30h5l-10 19 12-4 8 3L3-27l-6-4Z"/>
    <path fill="#d2f1ef" d="M0-57l-13 25 9-6 5 2 4-5 6 6Z M-13-25l-6 12 7-4 6 1 4-7-9 3Z"/>
  </g>`;
  const hut = (x, y, k, roof) => `<g transform="translate(${x} ${y}) scale(${k})">
    <path fill="#7394ad" d="M0 0h66l20 9H20Z"/>
    <path fill="#c6784e" d="M1 0v-30h63V0Z"/>
    <path fill="#44637d" d="M27 0v-28l19-20 18 20V0Z"/>
    <path fill="#43586e" d="M12-32v-21h8v21Z"/>
    <path fill="#fff5ea" d="M10-54h12v5H10Z"/>
    <path fill="${roof}" d="M-6-25L12-48h35L28-25Z"/>
    <path fill="#ffeeda" d="M-6-25l-2-4 18-23h38l23 24-4 4-21-21-17 21-6-1 16-21-24 1-12 10Z"/>
    <path fill="#ffd67b" d="M5-19h7v10H5z M16-19h7v10h-7z M34-20h8v10h-8z M53-20h7v10h-7z"/>
    <path fill="#192f44" d="M44 0v-18h7V0Z"/>
    <path fill="#edf5f6" d="M29 0l8-3h7l7-1 14 4Z"/>
  </g>`;
  const pole = (x,y) => `<path transform="translate(${x} ${y})" d="M0 0v-93m-12 4h24m-24 10h24m-19-5v-10m14 10v-10" stroke="#243c4d" stroke-width="4" stroke-linecap="round"/>`;
  return `<svg class="valley" viewBox="0 0 680 168" aria-hidden="true">
    <defs><linearGradient id="morning-${scene}" x2="0" y2="1">
      <stop stop-color="${night ? "#143d64" : "#f0866d"}"/><stop offset="1" stop-color="${night ? "#78cbd0" : "#ffedaa"}"/></linearGradient></defs>
    <rect width="680" height="168" fill="url(#morning-${scene})"/>
    <circle cx="425" cy="76" r="58" fill="#fff2be" opacity=".18"/><circle cx="425" cy="76" r="38" fill="#fff4cd"/>
    <g fill="#fff8e1">${Array.from({length:51},(_,i)=>`<circle cx="${(i*97)%677}" cy="${(i*i*17+7)%93}" r="${i%4===1 ? 1.55 : .9}"/>`).join("")}</g>
    <path fill="#688aa0" d="M0 55l54-32 55 32 29-20 71 59 82-66 60 49 28-8 43 21 57-36 25 12 68-45 108 64v83H0Z"/>
    <path fill="#fef0de" d="M10 50l44-27 55 32-37-13-6 4-12-10-11 9-9-6Z M246 64l45-36 49 41-32-11-6-8-8 4-8-14-16 21 1-8Z M528 50l44-29 60 36-43-11-9-10-8 8-6-9-13 13-6-4Z"/>
    <path fill="#3f6b82" d="M0 31Q66 79 159 78T345 105L455 77Q531 105 680 59V168H0Z"/>
    <path fill="#bfd5de" d="M0 85Q166 63 305 112T680 70V168H0Z"/>
    ${[[14,132,1.6],[50,128,1],[194,124,.88],[214,114,.58],[236,119,.67],[389,123,.57],[485,111,.8],[501,116,.66],[626,117,1.2],[662,122,1.7]].map((p)=>tree(...p)).join("")}
    <path fill="#eaf2ef" d="M0 113Q88 133 207 115T424 121Q535 98 680 117V168H0Z"/>
    <path fill="#82b6c8" d="M409 114Q335 129 370 132T390 168H262Q357 147 330 136T409 114Z"/>
    ${hut(254,117,.72,"#a84139")}${hut(404,128,.82,"#477990")}${hut(528,145,1.5,"#cd4538")}${hut(80,145,1.32,"#296a75")}
    ${pole(175,148)}${pole(467,136)}
    <path fill="none" stroke="#243c4d" stroke-width="2.5" d="M-10 20Q97 63 168 55Q319 117 460 43Q569 84 684 23M-10 28Q97 74 182 55Q319 104 474 43Q569 78 684 29"/>
    <path fill="#fffef6" d="M0 139Q109 132 310 168H0Zm680-9Q559 123 395 168h285Z"/>
    ${tree(27,181,1.91)}${tree(622,181,1.08)}${tree(657,175,1.95)}
  </svg>`;
}

const Night = (() => {
  const bar = $("night");
  const { NIGHT, GIFT_TIMES, RUSH } = Network;
  const at = (t) => (100 * t) / NIGHT + "%";
  const gifts = {
    budget: ["coin", "追加予算", `所持金 ${Units.yen(100, "+")}`],
    lines: ["wire", "回線の増強", "すべての回線を1段階強化"],
    santas: ["santa", "サンタの応援", "サンタを全員1段階強化"],
    rep: ["heartfull", "お礼のカード", "評判を +25"],
    double: ["star", "ボーナスタイム", "45秒間、もらえるお金が2倍"],
    shield: ["shield-check", "夜間パトロール", "次の攻撃を1回防ぐ"],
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
      return `<small class="kicker">${game.hour()}</small><h2 id="modal-title">贈り物を1つ選ぶ</h2>
        <div class="gifts">${s.gift
          .map(
            (id, i) => `<button data-gift="${id}" class="${i ? "" : "continue"}"><span class="giftIcon">${icon(gifts[id][0])}</span><b>${gifts[id][1]}</b><small>${gifts[id][2]}</small></button>`,
          )
          .join("")}</div>
        <button data-act="close" class="later">あとで選ぶ</button>`;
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
        S: "配達も評判も最高ランクです。" ,
        A: "もう少しでSランク。混雑した回線を増強すると、次はもっと早く届けられます。" ,
        B: "遠い家には光回線を。混雑が続く区間は、回線を増強すると待ち時間が減ります。" ,
        C: "配達記録で、どこに時間がかかったか確認できます。" ,
      };
      return `${valley("morning")}<small class="kicker">12月25日　6:00</small>
        <h2 id="modal-title">${missed ? `未接続の家が${missed}軒残りました` : `全${game.homes().length}軒がつながりました`}</h2>
        <div class="rank" data-rank="${rank}"><b>${rank}</b><p>${words[rank]}</p></div>
        <div class="tally">
          <span>${icon("giftfull")}<b>${format(s.delivered)}</b><small>配達</small></span>
          <span>${icon("timer")}<b>${game.averageResponse().toFixed(1)}秒</b><small>往復の平均</small></span>
          <span>${icon("heartfull")}<b>${s.rep}</b><small>評判</small></span>
          <span>${icon("shield-check")}<b>${format(s.filtered)}</b><small>迷惑通信を遮断</small></span>
        </div>
        <div class="choices">${button("close", "町に戻る")}${button("orbit", icon("earth") + "世界に進出", "primary continue")}</div>`;
    },
  };
  // Dusk to deep night and back, never so dark that a label is hard to read.
  function darkness(t) {
    const k = clamp(t / NIGHT, 0, 1);
    return (Math.sin(Math.PI * k) ** 0.7 * (s.cleared ? 0 : 1)).toFixed(3);
  }
  return state;
})();
