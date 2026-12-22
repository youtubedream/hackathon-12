"use strict";
// Bad news needs time to react. From the warning on the clock runs at a
// quarter of its speed, through a flood until its end. Only the clock slows
// down: the rules, the letters and the junk are the same at every speed.
const Alarm = (() => {
  const SLOW = 0.25;
  const card = $("alert");
  let shown = "",
    calm = null,
    warned = null,
    since = 0;
  const news = () => (s.ended || s.opening ? null : game.alarm());
  // A spy only needs the warning. A flood goes on, and so does the time to
  // build something against it and to see what that does.
  const urgent = (a) => !!a && (a.phase === "coming" || (a.phase === "now" && a.flood));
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
    return prior === 1 ? 2 : prior === 2 ? 4 : 1;
  }
  const place = (a) => a.edge || a.home;
  const words = {
    coming: ["予告中", "shield-alert"],
    now: ["攻撃中", "shield-alert"],
    held: ["防御中", "shield-check"],
    after: ["攻撃終了", "timer"],
    calm: ["配送復旧", "check"],
    ready: ["守れます", "shield-check"],
  };
  function hud() {
    const a = news();
    if (warned && !a && s.announced && s.raids < warned.id)
      // What was built in time is worth a word before the clock runs on.
      calm = { ...warned, phase: "ready", until: performance.now() + 2600 };
    warned = a?.phase === "coming" ? a : null;
    if (a) calm = null;
    else if (calm && (performance.now() > calm.until || modal)) calm = null;
    const now = a || calm;
    card.hidden = !now || !!modal || Globe.open || Atlas.open;
    if (card.hidden) {
      shown = "";
      return;
    }
    const phase = a?.held ? "held" : now.phase;
    card.dataset.phase = phase;
    card.classList.toggle("brief", tool !== "select" || shelf || hardwareOpen);
    const fault = a && Care.faults(game).find((f) => f.alarm);
    const fix = fault?.offers.find((o) => ["wall", "block", "research"].includes(o.id));
    const edge = game.links.get(now.edge),
      home = game.nodes.get(now.home);
    const target =
      (edge ? Care.nameOf(game, edge.id, now.flood && home ? home.id : undefined) : home ? "家 " + home.id : "") +
      (now.count > 1 ? " ほか " + (now.count - 1) + " 軒" : "");
    const line =
      phase === "after"
        ? "配送はまだ追いついていません"
        : phase === "ready"
          ? "このまま来ても、被害は出ません"
          : phase === "calm"
            ? now.harm
              ? "遅れていた手紙がなくなりました"
              : "被害なし。手紙は止まりませんでした"
            : "対象　" + target;
    const key = [phase, now.risk, line, fix?.label, fix?.cost, fix?.can].join("|");
    if (shown !== key) {
      const fresh = !shown;
      shown = key;
      const [word, ic] = words[phase];
      card.innerHTML = `${icon(ic)}<p><b><i>${word}</i>${HAZARDS[now.risk]}</b><span class="aim">${line}</span></p>
        <span class="left" ${a?.until ? "" : "hidden"}><small>${phase === "coming" ? "あと" : "残り"}</small><b></b><small>秒</small></span>
        ${a && phase !== "after" ? `<nav>${fix ? `<button class="fix" data-alarm="fix" ${fix.can ? "" : "disabled"}>${fix.label}${fix.cost ? " " + Units.yen(fix.cost) : ""}</button>` : ""}<button data-alarm="place">${icon("locate")}場所</button><button data-alarm="log">${icon("list-ordered")}ログ</button><button data-alarm="rate" title="速さを変える"></button></nav>` : ""}
        <u aria-hidden="true"></u>`;
      if (fresh && !reduced.matches)
        card.animate([{ opacity: 0, translate: "0 -10px" }, { opacity: 1, translate: "0 0" }], { duration: 200, easing: "ease-out" });
    }
    if (a?.until) {
      // Seconds as the player lives them, not those of the game's clock.
      const left = Math.max(0, now.until - s.time),
        pace = slow() ? SLOW : prior;
      const seconds = String(Math.ceil(left / pace));
      const el = card.querySelector(".left b");
      if (el.textContent !== seconds) el.textContent = seconds;
      card.querySelector("u").style.width = (100 * left) / Network.FLOOD_TIME + "%";
      const button = card.querySelector('[data-alarm="rate"]'),
        text = (!speed ? "停止中" : (slow() ? SLOW : speed) + "×");
      if (button && button.textContent !== text) button.textContent = text;
    } else card.querySelector("u").style.width = "0";
  }
  function press(what) {
    const a = news();
    if (!a) return;
    if (what === "rate") return action("pace");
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
    calm = warned = null;
    shown = "";
    card.hidden = true;
  }
  return { hud, rate, slow, next, choose, press, over, reset, get shown() { return !card.hidden && !!news(); } };
})();
