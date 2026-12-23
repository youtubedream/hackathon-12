"use strict";
// An active, uncontained attack slows the same simulation clock that moves
// letters and applies reputation loss. No forecast or wall-time countdown.
const Alarm = (() => {
  const SLOW = 0.25;
  const card = $("alert");
  let shown = "",
    calm = null;
  const news = () => (s.ended || s.opening ? null : game.alarm());
  const urgent = (a) => a?.phase === "now" && !a.held;
  function slow() {
    const a = news();
    return urgent(a) && s.brisk !== a.id;
  }
  const rate = () => (!speed ? 0 : slow() ? SLOW : speed);
  // Whoever picks a speed keeps it until this raid is over.
  function choose() {
    const a = news();
    if (urgent(a)) s.brisk = a.id;
  }
  function next() {
    const a = news();
    if (slow()) {
      choose();
      return 1;
    }
    if (prior === 4 && urgent(a)) {
      s.brisk = 0;
      return 1;
    }
    return prior === 4 ? 0.5 : prior * 2;
  }
  const place = (a) => a.edge || a.home;
  const words = {
    now: ["攻撃中", "shield-alert"],
    held: ["防御中", "shield-check"],
    after: ["攻撃終了", "timer"],
    calm: ["配送復旧", "check"],
  };
  function hud() {
    const a = news();
    if (a) calm = null;
    else if (calm && (performance.now() > calm.until || modal)) calm = null;
    const now = a || calm;
    card.hidden = !now || !!modal;
    if (card.hidden) {
      shown = "";
      return;
    }
    const phase = a?.held ? "held" : now.phase;
    card.dataset.phase = phase;
    card.classList.toggle("brief", tool !== "select" || shelf || hardwareOpen);
    const fault = urgent(a) ? Care.faults(game).find((f) => f.alarm) : null;
    const fix = fault?.offers.find((o) => ["wall", "block", "research"].includes(o.id));
    const edge = game.links.get(now.edge),
      home = game.nodes.get(now.home);
    const target =
      (edge ? Care.nameOf(game, edge.id, now.flood && home ? home.id : undefined) : home ? "家 " + home.id : "") +
      (now.count > 1 ? " ほか " + (now.count - 1) + " 軒" : "");
    const line =
      phase === "after"
        ? "配送がまだ追いついていません"
        : phase === "calm"
          ? now.harm ? "通常の配送に戻りました" : "被害はありませんでした"
          : target;
    const loss = now.loss ? "評判 −" + now.loss + (phase === "now" ? "<span>　" + Network.LOSS_INTERVAL + "秒ごとに −1</span>" : "　減少停止") : "";
    const key = [phase, now.risk, line, loss, fix?.label, fix?.cost, fix?.can].join("|");
    if (shown !== key) {
      const fresh = !shown;
      shown = key;
      const [word, ic] = words[phase];
      card.innerHTML = `${icon(ic)}<p><b><i>${word}</i>${HAZARDS[now.risk]}</b><span class="aim">${line}</span>${loss ? `<strong class="impact">${loss}</strong>` : ""}</p>
        <span class="left" ${a?.until ? "" : "hidden"}><small>残り</small><b></b><small>秒</small></span>
        ${a && phase !== "after" ? `<nav>${fix ? `<button class="fix" data-alarm="fix" ${fix.can ? "" : "disabled"}>${fix.label}${fix.cost ? " " + Units.yen(fix.cost) : ""}</button>` : ""}<button data-alarm="place">${icon("locate")}場所</button><button data-alarm="log">${icon("list-ordered")}ログ</button></nav>` : ""}
        <u aria-hidden="true"></u>`;
      if (fresh && !reduced.matches)
        card.animate([{ opacity: 0, translate: "0 -10px" }, { opacity: 1, translate: "0 0" }], { duration: 200, easing: "ease-out" });
    }
    if (a?.until) {
      const left = Math.max(0, now.until - s.time);
      const seconds = String(Math.ceil(left - 1e-8));
      const el = card.querySelector(".left b");
      if (el.textContent !== seconds) el.textContent = seconds;
      card.querySelector("u").style.width = (100 * left) / Network.FLOOD_TIME + "%";
    } else card.querySelector("u").style.width = "0";
  }
  function press(what) {
    const a = news();
    if (!a) return;
    if (Globe.open) Globe.close();
    if (Atlas.open) Atlas.close(true);
    Villages.close();
    if (what === "log") return TrafficLog.open("ops");
    if (what === "fix") {
      const fix = Care.faults(game).find((f) => f.alarm)?.offers.find((o) => ["wall", "block", "research"].includes(o.id));
      return fix && Remedy.press(fix);
    }
    jump(place(a));
  }
  // Letters are through again: say so once, for a moment.
  function over(e) {
    calm = { phase: "calm", risk: e.risk, harm: e.harm, home: e.id, edge: 0, until: performance.now() + 4500 };
    shown = "";
  }
  function reset() {
    calm = null;
    shown = "";
    card.hidden = true;
  }
  return { hud, rate, slow, next, choose, press, over, reset, get shown() { return !card.hidden && !!news(); } };
})();
