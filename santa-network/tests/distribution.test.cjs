"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Script } = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { bundle, referenceAsset } = require("../build.cjs");

test("the portable HTML is self-contained, reproducible and has no visible title banner", () => {
  const page = bundle();
  assert.equal(page, bundle());
  assert.doesNotMatch(page, /<(?:header|h1)\b/i);
  assert.doesNotMatch(
    page,
    /<script[^>]+src=|<link rel="stylesheet"|url\(['"]?(?:http|assets)|<iframe\b/,
  );
  // The game sends nothing of its own. The one exception is real-packet mode, which only
  // talks to the same origin: the login check and the /api/lab routes (lab.js).
  const requests = [...page.matchAll(/\bfetch\s*\(\s*([^,)]+)/g)].map((m) => m[1].trim());
  assert.deepEqual(requests.sort(), ['"/api/auth/me"', "API + path"]);
  assert.match(page, /const API = "\/api\/lab";/);
  assert.equal(page.match(/data:font\/woff2;base64,/g).length, 4);
  assert.match(page, /<template id="bundledLicenses">/);
  const licenseFiles = fs
    .readdirSync(path.join(__dirname, "../assets/licenses"))
    .filter((f) => f.endsWith(".txt"));
  assert.equal(page.match(/<details>/g).length, licenseFiles.length + 4);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 36);
  assert.doesNotMatch(page, /id="center(Open)?"|data-center=|class="foe"/);
  for (const [, script] of scripts) assert.doesNotThrow(() => new Script(script));
});

test("the sizes and colours of the pixel skin follow the stylesheets they are made from", () => {
  const { sheet } = require("../pixel-type.cjs");
  const kept = fs.readFileSync(path.join(__dirname, "../pixel-type.css"), "utf8");
  assert.equal(kept, sheet(), "run node pixel-type.cjs after a change of a stylesheet");
});

test("every directly referenced icon and security level has an inline SVG symbol", () => {
  const page = bundle();
  const symbols = Array.from(page.matchAll(/<symbol id="i-([\w-]+)"/g), (m) => m[1]);
  const ids = new Set(symbols);
  assert.equal(ids.size, symbols.length);
  const references = Array.from(page.matchAll(/(?:icon\(|use\(|data-icon=)"([a-z0-9-]+)"/g), (m) => m[1]);
  const { TECH, ROUTING, WORKS, BUSINESS, devices } = require("../engine.js");
  const tech = TECH.concat(ROUTING, WORKS, BUSINESS);
  for (const name of [
    ...references,
    ...tech.map((t) => t[4]),
    ...Object.values(devices).map((d) => d.icon),
    "toy",
    "game",
    "cabin",
    "santa",
    "handpt",
    "coin",
    "routerfill",
    "strong",
    "stop",
    "playfull",
    "wire",
  ])
    assert.ok(ids.has(name), name);
});
test("the offline source index contains a timestamped video, store screenshot or original GUI manual for every surface", () => {
  const page = bundle();
  const references = page.match(/<template id="guiReferences">([\s\S]*?)<\/template>/)[1];
  const surfaces = Array.from(references.matchAll(/<p><strong>([^<]+)<\/strong>(.*?)<\/p>/g));
  const expected = [
    "初期配置",
    "初手の方向",
    "注文",
    "回線",
    "往復",
    "配達範囲",
    "地域",
    "縮尺",
    "残高",
    "評判",
    "時間操作",
    "次の家",
    "通知",
    "建設欄",
    "サンタのカテゴリ",
    "費用",
    "グリッド",
    "撤去",
    "長押し",
    "設備の周囲",
    "詳細",
    "強化",
    "専門",
    "研究ツリー",
    "研究内容",
    "研究効果の実演",
    "研究の前提",
    "配送状況",
    "通信量のグラフ",
    "配達待ちの家",
    "配線しながら",
    "再開",
    "効果音",
    "遊び方",
    "確認",
    "配達終了",
    "再挑戦",
    "山の遮蔽",
    "基地局の範囲",
    "OLT のつなぎ替え",
    "村の開拓",
    "相互接続と買収",
    "一括開通",
    "ヒント",
    "混雑予報",
    "DDoS",
    "町外配送の契約",
    "AUTO配線と一括設置",
    "見積もりと確定",
    "贈り物",
    "アドレス設定",
    "相互接続の見積もり",
    "運用ログ",
    "通過区間",
    "夜明け",
    "国別の普及率",
    "世界の道具",
    "世界の町",
    "PON と BNG",
    "トランジット",
    "海底ケーブル",
    "敷設船",
    "衛星、DC と CDN",
    "世界の研究",
    "イブの時差",
  ];
  for (const item of expected)
    assert.ok(
      surfaces.some(([, name]) => name.includes(item)),
      item,
    );
  for (const [, name, links] of surfaces)
    assert.match(
      links,
      /href="https:\/\/(?:www\.youtube\.com\/watch\?v=[\w-]{11}&amp;t=\d+s|wiki\.(?:openttd\.org|factorio\.com)\/[^"]+|factorio\.com\/blog\/post\/fff-361|shared\.akamai\.steamstatic\.com\/store_item_assets\/steam\/apps\/\d+\/(?:[a-f0-9]{40}\/)?ss_[a-f0-9]{40}\.1920x1080\.jpg\?t=\d+|satisfactory\.wiki\.gg\/wiki\/[^"]+)"/,
      name,
    );
  assert.equal(new Set(surfaces.map(([, title]) => title)).size, surfaces.length);
  assert.match(references, /Rail Route Steam/);
  assert.match(references, /Mini Airways Steam/);
  assert.match(references, /Mini Motorways 日本語実況 7:02/);
  assert.match(references, /Upload Labs 日本語実況 11:29/);
  assert.match(references, /Nodebuster/);
  assert.match(references, /Mini Metro/);
  assert.match(references, /Factorio/);
  assert.match(references, /Revolution Idle/);
  assert.match(references, /Upload Labs/);
  assert.match(references, /Kingdom Rush/);
  assert.match(references, /The Battle of Polytopia/);
  assert.match(references, /Satisfactory Build Gun/);
  assert.match(references, /Mini Motorways 28:45/);
});
test("sound clips are bundled PCM files with no clipped peaks or external downloads", () => {
  const script = fs.readFileSync(path.join(__dirname, "../assets/sounds.js"), "utf8");
  const sounds = JSON.parse(script.split("const SOUNDS = ")[1].split(";")[0]);
  assert.deepEqual(Object.keys(sounds), [
    "tap",
    "cable",
    "build",
    "remove",
    "improve",
    "pay",
    "home",
    "warn",
  ]);
  for (const clip of Object.values(sounds)) {
    const bytes = Buffer.from(clip.sample, "base64");
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString(), "WAVE");
    assert.equal(bytes.readUInt32LE(24), 24000);
    assert.equal(bytes.readUInt16LE(22), 1);
    assert.equal(bytes.readUInt16LE(34), 16);
    assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
    let peak = 0;
    for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
    assert.ok(peak > 1600 && peak < 25000);
    assert.ok(clip.gain > 0 && clip.gain < 1);
  }
});

test("the unbundled game and offline edition share the indexed GUI sources", () => {
  const stored = fs.readFileSync(path.join(__dirname, "../assets/references.js"), "utf8");
  assert.equal(
    stored,
    referenceAsset(),
    "after editing GUI-SOURCES.md run node build.cjs --sync-references",
  );
  const template = bundle().match(/<template id="guiReferences">[\s\S]*?<\/template>/)[0];
  assert.ok(stored.includes(JSON.stringify(template)));
  assert.equal((template.match(/<p><strong>/g) || []).length, 69);
  assert.equal((bundle().match(/id="guiReferences"/g) || []).length, 1);
});

test("preview checkpoints use an isolated game, normal upgrades and an actual final order", () => {
  const { checkpoints, preview } = require("./preview.cjs");
  const { restore, FLOOD_TIME, LOSS_INTERVAL } = require("../engine.js");
  const data = checkpoints();
  const guide = restore(data.santa),
    early = restore(data.inspect),
    growth = restore(data.research),
    final = restore(data.end);
  assert.ok(guide && early && growth && final);
  assert.equal(restore(data.isp).s.outside.phase, "offer");
  assert.ok(guide.homes().some((n) => n.job === "game"));
  assert.ok(!guide.s.nodes.some((n) => n.kind === "santa" && n.job === "game"));
  assert.ok(guide.canPay(60) && !guide.s.consoleIntroduced);
  assert.equal(early.homes().length, 8);
  assert.ok(early.s.nodes.some((n) => n.kind === "isp" && n.region === 1), "there is an out-of-town PoP to inspect");
  assert.ok(early.s.nodes.some((n) => n.kind === "santa" && n.job === "game" && !n.starter));
  assert.ok(!growth.s.sandbox && growth.s.routing === 0 && growth.canPay(require("../engine.js").ROUTING[0][2]));
  assert.ok(
    final.s.ended && final.s.rep === 0 && final.nodes.get(final.s.lastPenalty.home)?.kind === "home",
  );
  const page = preview();
  assert.match(page, /<iframe sandbox="allow-scripts [^"]+"/);
  assert.doesNotMatch(page, /allow-same-origin|santa-network\.v3/);
  assert.equal(page.match(/<a href="#\w+" data-scene=/g).length, 9);
  const active = restore(data.ddos), ready = restore(data.ix);
  assert.equal(active.alarm().risk, 4);
  assert.equal(active.alarm().loss, 2);
  assert.equal(active.alarm().count, 3);
  assert.equal(active.alarm().until - active.s.time, FLOOD_TIME);
  assert.equal(active.s.attack.nextPenalty - active.s.time, LOSS_INTERVAL);
  assert.deepEqual(active.s.events, []);
  assert.ok(ready.market.peering("tt").ok && ready.market.partner("tt"));
  assert.ok(ready.market.peering("sk").shared);
  assert.equal(growth.s.security, 0);
  assert.ok(growth.research("security", 1));
});
