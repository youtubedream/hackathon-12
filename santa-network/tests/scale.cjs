"use strict";
// How the world weighs on a real machine. node tests/scale.cjs [seed]
// One world grows by the advice on the screen and is stopped at four sizes.
// Each of them then plays one minute: time, memory, save.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const W = require("../world.js");
const SIZES = [8, 512, 32768, 262144];
const homes = (net) => Object.values(net.s.act).reduce((a, b) => a + b, 0);

function measure(net) {
  global.gc?.();
  const before = net.s.delivered, times = [];
  for (let i = 0; i < 60 / W.DT; i++) {
    const t = process.hrtime.bigint();
    net.tick();
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  global.gc?.();
  return { homes: homes(net), minute: times.reduce((a, b) => a + b, 0), worst: Math.max(...times.slice(4)), heap: process.memoryUsage().heapUsed / 1048576, save: JSON.stringify(net.s).length / 1024, pps: (net.s.delivered - before) / 60 };
}
if (process.argv[2] === "-") console.log(JSON.stringify(measure(W.restore(fs.readFileSync(0, "utf8")))));
else {
  const { player } = require("./worldplay.cjs");
  const net = W.create(Number(process.argv[2]) || 7), act = player(net), saves = [];
  for (let sec = 0; sec < 3000 && saves.length < SIZES.length; sec += 2) {
    for (let i = 0; i < 2 / W.DT; i++) net.tick();
    act();
    while (saves.length < SIZES.length && homes(net) >= SIZES[saves.length] * 0.98) saves.push(JSON.stringify(net.s));
  }
  console.log("| 世帯 | 60秒ぶんの計算 | 最長の1歩 | メモリ | セーブ | 平均 PPS |\n|---:|---:|---:|---:|---:|---:|");
  for (const input of saves) {
    const r = JSON.parse(spawnSync(process.execPath, ["--expose-gc", __filename, "-"], { input, encoding: "utf8", maxBuffer: 1e8 }).stdout);
    console.log(`| ${r.homes.toLocaleString()} | ${r.minute.toFixed(0)} ms | ${r.worst.toFixed(1)} ms | ${r.heap.toFixed(1)} MB | ${r.save.toFixed(0)} KB | ${Math.round(r.pps).toLocaleString()} |`);
  }
}
