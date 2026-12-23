"use strict";
// A workbench for reproducing bugs, only with ?debug=1. It works on a copy
// of the save: write() never reaches the browser's storage in this mode.
const Debug = debugMode();
function debugMode() {
  if (new URLSearchParams(location.search).get("debug") !== "1") return null;
  const panel = document.createElement("details");
  panel.id = "debug";
  panel.innerHTML = `<summary>デバッグ <small>保存されません</small></summary>
    <form class="values">
      <label>yen <input name="points" type="number" min="0" max="999999999" step="1"></label>
      <label>評判 <input name="rep" type="number" min="1" max="100" step="1"></label>
      <label>配達数 <input name="delivered" type="number" min="0" max="99999" step="1"></label>
      <button>反映</button>
    </form>
    <div class="debugButtons">
      <button data-debug="home">未接続の家を追加</button>
      <button data-debug="step">＋1秒（停止中）</button>
      <button data-debug="attack">悪い子を呼ぶ</button>
      <button data-debug="world">世界をひらく</button>
      <button data-debug="keep">盤面を一時保存</button>
      <button data-debug="back" disabled>保存した盤面に戻す</button>
    </div>
    <p class="kept" role="status">一時保存なし</p>
    <div class="debugTable"><table><thead><tr><th>設備</th><th>接続先</th><th>口</th></tr></thead><tbody></tbody></table></div>`;
  let kept = null,
    drawn = "";
  const form = panel.querySelector("form"),
    body = panel.querySelector("tbody"),
    note = panel.querySelector(".kept");
  const short = (n) => (n.kind === "home" ? "家" : n.kind === "santa" ? "サンタ" : devices[n.kind].label) + " " + n.id;
  function update() {
    if (!panel.isConnected) $("map").parentElement.append(panel);
    if (!panel.open) return;
    for (const key of ["points", "rep", "delivered"]) {
      const input = form.elements[key];
      if (document.activeElement !== input && input.value !== String(s[key]) && !input.dataset.edited)
        input.value = s[key];
    }
    panel.querySelector('[data-debug="step"]').disabled = !!speed || !!modal || s.ended || s.opening;
    const rows = s.nodes
      .map((n) => {
        const peers = game.neighbors(n).map((e) => short(game.nodes.get(Network.other(e, n.id))));
        if (n.kind === "ix") for (const f of game.market.census().firms) if (f.ix === n) peers.push(f.name);
        return `<tr data-focus-node="${n.id}"><td>${short(n)}</td><td>${peers.join("、") || "未接続"}</td><td>${peers.length}/${portLimit(n)}</td></tr>`;
      })
      .join("");
    if (rows !== drawn) {
      drawn = rows;
      body.innerHTML = rows;
    }
  }
  function apply() {
    const value = (key, min, max) => {
      const n = Math.round(Number(form.elements[key].value));
      delete form.elements[key].dataset.edited;
      return Number.isFinite(n) ? clamp(n, min, max) : s[key];
    };
    s.points = value("points", 0, 999999999);
    s.rep = value("rep", 1, 100);
    s.delivered = value("delivered", 0, 99999);
    s.grown = Math.min(s.grown, s.delivered);
    if (s.delivered) {
      game.start();
      game.nightfall();
    }
    // Reveal what a campaign with this many deliveries would have found.
    for (const [kind, count] of Object.entries({ build: 1, specialization: 3, switch: 4, dns: 6, research: 8, firewall: 8, olt: 9, isp: 9, splitter: 11, radio: 14 }))
      if (s.delivered >= count) s.discovered[kind] = true;
    game.revision++;
    board.redraw();
    hud();
    if (modal === "security") show("security");
  }
  function addHome() {
    const outside = s.outside;
    game.start();
    game.nightfall();
    if (!game.spawn()) return notice("いまは家を追加できません", true);
    if (!outside && s.outside) s.outside.seen = true;
    handleEvents();
  }
  function keep() {
    kept = JSON.stringify({ ...s, events: [] });
    note.textContent = `一時保存　${s.time.toFixed(2)} 秒・${Units.words(s.points)}・回線 ${s.links.length} 本`;
    panel.querySelector('[data-debug="back"]').disabled = false;
  }
  function back() {
    if (!kept) return;
    const state = JSON.parse(kept);
    const next = new Network.Game(state);
    loadGame(next, 0, 1);
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    apply();
  });
  form.addEventListener("input", (e) => (e.target.dataset.edited = "1"));
  panel.addEventListener("click", (e) => {
    const act = e.target.closest("[data-debug]")?.dataset.debug;
    if (act === "home") addHome();
    else if (act === "keep") keep();
    else if (act === "back") back();
    else if (act === "attack") {
      const home = game.riskTarget();
      if (home && game.route(game.nodes.get(home))) game.badKid(s.security >= 1 ? 4 : 0, home);
      else notice("つながっている家がありません", true);
      handleEvents();
    } else if (act === "world") {
      if (!s.started) game.start();
      if (s.guide || !game.night) return notice("先に最初の町をつなぎます", true);
      s.cleared = true;
      Realm.load(null);
      Globe.launch();
    } else if (act === "step") {
      for (let i = 0; i < Math.round(1 / DT); i++) game.tick();
      handleEvents();
      board.draw();
    } else {
      const id = Number(e.target.closest("[data-focus-node]")?.dataset.focusNode);
      if (id && game.nodes.has(id)) board.focusHome(game.nodes.get(id));
      return;
    }
    hud();
  });
  // Shortcuts of the game must not fire while a number is being typed.
  panel.addEventListener("keydown", (e) => e.stopPropagation());
  return { update };
}
