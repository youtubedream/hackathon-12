"use strict";
// Offline, disposable checkpoints made by playing the ordinary campaign.
// The parent holds the starting snapshots. Only the sandbox runs the game.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { fresh, restore, DT, ROUTING } = require("../engine.js");
const { bundle } = require("../build.cjs");
const { expand, night } = require("./autoplay.cjs");

function checkpoints() {
  let g = fresh();
  assert.ok(
    g.connect(
      g.homes()[0],
      g.s.nodes.find((n) => n.kind === "router"),
    ),
  );
  const state = {};
  const snapshot = () => {
    const save = JSON.parse(JSON.stringify(g.s));
    assert.ok(restore(JSON.parse(JSON.stringify(save))), "Preview needs a restorable campaign");
    return save;
  };
  for (let second = 0; second < 600 && !state.ddos; second++) {
    if (g.homes().some((n) => n.job === "game") && !state.santa) state.santa = snapshot();
    if (g.homes().length >= 8 && !state.inspect) state.inspect = snapshot();
    if (!state.research && g.unlocked("research") && g.canPay(ROUTING[0][2])) state.research = snapshot();
    if (g.s.outside?.phase === "offer" && !state.isp) state.isp = snapshot();
    if (g.homes().length >= 12 && !state.network) state.network = snapshot();
    if (!state.ix && g.s.business && g.s.routing >= 2 && g.s.points >= 300 && g.market.peering("tt").ok)
      state.ix = snapshot();
    if (second % 3 === 0) expand(g);
    for (let i = 0; i < 1 / DT && !g.s.ended; i++) {
      g.tick();
      // Waiting for the next whole second would skip most of the first
      // countdown interval. Capture the exact tick that took reputation.
      if (g.s.attack?.risk === 4 && g.alarm()?.loss && !g.alarm().held) {
        g.s.events.length = 0;
        state.ddos = snapshot();
        break;
      }
    }
    g.s.events.length = 0;
  }
  assert.ok(state.santa && state.inspect && state.research && state.isp && state.network && state.ix && state.ddos);
  // The night ends early when nobody connects the new houses.
  g = night(fresh());
  g.connect(g.homes()[0], g.s.nodes.find((n) => n.kind === "router"));
  for (let i = 0; i < 600 / DT && !g.s.ended; i++) g.tick();
  assert.ok(g.s.ended && g.s.lastPenalty.home);
  g.s.events.length = 0;
  state.end = snapshot();
  return state;
}

function enterScene(scene) {
  if (scene === "isp") changeSpeed(1);
  if (scene === "cable") {
    const home = game.homes().find((n) => n.job === "game" && game.parent(n));
    Inspection.open(game.neighbors(home)[0]);
  }
  if (scene === "inspect") jump(s.nodes.find((n) => n.kind === "isp" && n.region === 1).id);
  if (scene === "remove") {
    setTool("erase");
    const target = s.nodes
      .filter((n) => n.kind !== "home" && game.canRemove(n))
      .sort((a, b) => game.neighbors(b).length - game.neighbors(a).length)[0];
    Dismantle.preview(target, target);
  }
  if (scene === "research") {
    show("security");
    Research.choose("security-1", true);
  }
  if (scene === "ddos") {
    board.focusHome(game.nodes.get(game.alarm().home));
    hud();
  }
  if (scene === "ix") {
    board.magnify(board.minZoom);
    Villages.select(Network.tileAt(-1, 0));
    document.querySelector('#settlement [data-local="peer"]').click();
  }
}

function renderPlayer(gameSource, states) {
  const frame = document.querySelector("iframe");
  const choices = [...document.querySelectorAll("[data-scene]")];
  function render() {
    const scene = choices.find((b) => b.hash === location.hash)?.dataset.scene || "isp";
    const state = states[["remove", "cable"].includes(scene) ? "network" : scene];
    for (const el of choices) {
      if (el.dataset.scene === scene) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    }
    const selected = document.querySelector("[aria-current]");
    selected.scrollIntoView({ block: "nearest", inline: "nearest" });
    frame.title = selected.textContent + "の試遊画面";
    frame.srcdoc = gameSource
      .replace("/*checkpoint*/", () => JSON.stringify(state))
      .replace("/*scene*/", () => JSON.stringify(scene));
  }
  document.querySelector("#reset").onclick = render;
  for (const el of choices)
    el.onclick = (e) => {
      if (el.hash === location.hash) {
        e.preventDefault();
        render();
      }
    };
  frame.addEventListener("load", () => frame.focus());
  addEventListener("hashchange", render);
  render();
}
function preview() {
  const source = bundle()
    .replace('const key = "santa-network.v3";', 'const key = "santa-preview";')
    .replace("const saved = restored(mode);", "const saved = Network.restore(/*checkpoint*/);")
    .replace("</body>", () => `<script>(${enterScene.toString()})(/*scene*/)</script></body>`);
  assert.ok(source.includes("/*checkpoint*/") && !source.includes("santa-network.v3"));
  const safe = (v) => JSON.stringify(v).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Stanter net｜9場面の試遊</title>
<style>
*{box-sizing:border-box}
body{margin:0;overflow:hidden;background:#203440;color:white;font:600 14px system-ui,sans-serif;
display:grid;grid-template-rows:auto minmax(0,1fr);height:100vh;height:100dvh;padding-top:env(safe-area-inset-top)}
nav{overflow-x:auto;display:flex;align-items:stretch;justify-content:safe center;padding:0 max(5px,env(safe-area-inset-left));white-space:nowrap}
span,a,button{display:flex;align-items:center;justify-content:center;color:inherit;font:inherit;min-height:41px;
padding:0 clamp(12px,2vw,24px);background:none;border:none;cursor:pointer;text-decoration:none}
span{color:#cbd9dd;font-size:12px;cursor:default;margin-right:auto}
button{margin-left:auto;color:#cbd9dd;gap:7px;font-size:13px}
button svg{width:17px;height:17px}
a[aria-current]{color:#ffda79;box-shadow:inset 0 -3px #ffcf52}
a:hover,button:hover{background:#334c59}
:focus-visible{outline:2px solid #ffcf52;outline-offset:-3px}
iframe{width:100%;height:100%;border:0;outline:0;background:#f7f9f9}
@media(max-width:840px){button b{display:none}span{font-size:0;padding:0 4px}span:after{content:"保存なし";font-size:10px}
button,a{padding:0 8px;font-size:12px;min-height:38px}}
@media(max-width:460px){a{flex:1;padding:0 3px}button{padding:0 8px}span{display:none}}
@media(max-width:350px){a{padding:0 2px}button{padding:0 5px}button,a{font-size:11px}}
@media(max-height:420px){span,a,button{min-height:31px}}
</style></head>
<body><nav aria-label="試遊する場面"><span>試遊用　保存なし</span>
<a href="#isp" data-scene="isp">町外</a>
<a href="#santa" data-scene="santa">サンタ</a>
<a href="#cable" data-scene="cable">回線</a>
<a href="#inspect" data-scene="inspect">PoP</a>
<a href="#remove" data-scene="remove">撤去</a>
<a href="#research" data-scene="research">研究</a>
<a href="#ddos" data-scene="ddos">DDoS</a>
<a href="#ix" data-scene="ix">相互接続</a>
<a href="#end" data-scene="end">配送終了</a>
<button id="reset" aria-label="この場面を最初に戻す" title="この場面を最初に戻す">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8.5 8.5 0 1 1 1.4 7M4 4v6h6"/></svg><b>場面を戻す</b></button>
</nav><iframe sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" title="試遊画面"></iframe>
<script>(${renderPlayer.toString()})(${safe(source)},${safe(checkpoints())});</script></body></html>`;
}
if (require.main === module) {
  const dest = process.argv[2];
  if (!dest || !dest.endsWith(".html") || dest.endsWith("index.html"))
    throw Error("Supply an output file for the preview.");
  fs.writeFileSync(dest, preview());
}
module.exports = { checkpoints, preview };
