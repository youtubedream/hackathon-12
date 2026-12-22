"use strict";
// The editor, simulation and save validator share these port and pairing rules.
// "region" is the site on the map. IXs are transparent and a transit AS has its
// own logical AS number, independent of the site where its symbol was placed.
const Equipment = (() => {
  const stages = [
    ["最初の往復", "家から手紙を送り、プレゼントが戻る道を作ろう"],
    ["中継網", "中継点で複数の家を束ね、共有回線の混雑を見よう"],
    ["網どうしの接続", "専門ごとに転送先を選び、サンタの待ち列を減らそう"],
    ["広域網", "隣の地域とつなぎ、IX と中継 AS の違いを比べよう"],
    ["光回線とデータセンター", "光回線でアクセス網を強化し、拠点の PC を増やそう"],
  ];
  const stage = (s) =>
    s.sandbox && !s.opening
      ? 5
      : s.regions >= 3
        ? 5
        : s.regions >= 2
          ? 4
          : s.delivered >= 6
            ? 3
            : s.delivered >= 3
              ? 2
              : 1;
  const node = (label, icon, color, cost, ports, increment, seconds, unlock, hint) => ({
    label,
    icon,
    color,
    cost,
    ports,
    increment,
    seconds,
    unlock,
    hint,
  });
  const devices = {
    router: node(
      "ルーター",
      "routerfill",
      "#273944",
      40,
      6,
      3,
      0.22,
      2,
      "家の手紙を振り分けます。ルーター同士で地域をつなげます。",
    ),
    relay: node(
      "中継点",
      "split",
      "#936016",
      20,
      5,
      2,
      0.32,
      2,
      "近くの家を束ねます。上流の回線はみんなで共有します。",
    ),
    firewall: node(
      "FW",
      "brick-wall",
      "#c34d39",
      30,
      2,
      0,
      0.15,
      3,
      "経路上のファイアウォールです。悪い子の手紙を制限・遮断します。",
    ),
    dns: node(
      "DNS",
      "globe",
      "#4b6ac1",
      35,
      1,
      0,
      0.16,
      3,
      "経路上の機器につなぎ、サンタの名前を引きます。通信の保護は TLS です。",
    ),
    switch: node(
      "DCスイッチ",
      "network",
      "#7452ac",
      65,
      8,
      4,
      0.08,
      3,
      "拠点のサンタを束ねます。PC の増設と配線をまとめて行えます。",
    ),
    isp: node(
      "ISP",
      "route",
      "#067d86",
      70,
      9,
      4,
      0.13,
      4,
      "加入者の回線を集める地域の出口です。別の ISP や IX につなげます。",
    ),
    transit: node(
      "中継AS",
      "map",
      "#7856a2",
      55,
      6,
      3,
      0.24,
      4,
      "広い範囲を中継する別の AS です。通過には BGP-4 の研究が必要です。",
    ),
    ix: node(
      "IX",
      "cable",
      "#16845e",
      95,
      6,
      3,
      0.06,
      4,
      "地域同士を直接つなぐ交換点です。経由する AS の数を増やしません。",
    ),
    border: node(
      "DC境界R",
      "ethernet-port",
      "#37628c",
      75,
      8,
      4,
      0.1,
      4,
      "データセンターの入口です。ISP から FW や DC スイッチへつなぎます。",
    ),
    onu: node(
      "ONU",
      "wifi",
      "#097d91",
      25,
      2,
      0,
      0.05,
      5,
      "家か宅内ルーターを片側に、局側の OLT をもう片側につなぎます。",
    ),
    olt: node(
      "OLT",
      "list-ordered",
      "#097d91",
      80,
      10,
      4,
      0.09,
      5,
      "複数の ONU から来た光回線を束ね、ルーターや ISP へ送ります。",
    ),
  };
  const device = (n) => !!n && Object.hasOwn(devices, n.kind);
  const gateway = (n) => ["router", "isp", "border"].includes(n.kind);
  const exchange = (n) => n.kind === "transit" || n.kind === "ix";
  const local = (n) => device(n) && !exchange(n) && n.kind !== "dns";
  const access = (n) => ["router", "relay", "isp", "switch"].includes(n.kind);
  const allowed = (s, kind) => s.sandbox || stage(s) >= devices[kind].unlock;
  const portLimit = (n) => {
    if (n.kind === "santa") return 2; // one direct client plus one LAN
    const spec = devices[n.kind];
    return spec ? spec.ports + spec.increment * n.level : 1;
  };
  function pairError(a, b) {
    if (exchange(a) || exchange(b)) {
      if (!gateway(exchange(a) ? b : a)) return "IX・中継ASはルーター、ISP、DC境界Rにつなぎます";
      return "";
    }
    if (a.region !== b.region && !(gateway(a) && gateway(b))) return "同じ地域の設備につないでください";
    const has = (kind) => a.kind === kind || b.kind === kind;
    const mate = (kind) => (a.kind === kind ? b : a);
    if (has("onu"))
      return ["home", "router", "olt"].includes(mate("onu").kind)
        ? ""
        : "ONU は家か宅内ルーターと OLT の間に置きます";
    if (has("olt")) return gateway(mate("olt")) ? "" : "OLT は ONU とルーター・ISP の間に置きます";
    if (has("dns"))
      return local(mate("dns")) && mate("dns").kind !== "firewall"
        ? ""
        : "DNS をルーターやスイッチにつないでください";
    if (has("home")) {
      const peer = mate("home");
      return access(peer) || peer.kind === "santa" || peer.kind === "firewall"
        ? ""
        : "家はサンタか近くの中継点・ルーターにつなぎます";
    }
    if (has("santa") && !local(mate("santa"))) return "サンタ同士はスイッチを介してつなぎます";
    return "";
  }
  function socketError(n, peer, neighbors) {
    if (neighbors.length >= portLimit(n)) {
      const label = devices[n.kind]?.label;
      if (!label) return "接続済みです。先に回線を撤去してください";
      return (
        label + "のポートが満杯です" + (devices[n.kind].increment && n.level < 3 ? "。強化できます" : "")
      );
    }
    if (n.kind === "santa" && neighbors.some((v) => (v.kind === "home") === (peer.kind === "home")))
      return peer.kind === "home" ? "直結は1軒まで。ほかの家は中継点へ" : "このサンタの LAN は接続済みです";
    if (n.kind === "onu" && neighbors.some((v) => (v.kind === "olt") === (peer.kind === "olt")))
      return "ONU の宅内側と OLT 側は1本ずつです";
    return "";
  }
  function medium(a, b) {
    if ((a.kind === "onu" && b.kind === "olt") || (a.kind === "olt" && b.kind === "onu")) return "fiber";
    if (a.kind === "ix" || b.kind === "ix") return "peer";
    if (a.kind === "transit" || b.kind === "transit") return "transit";
    if ([a, b].some((n) => ["border", "isp", "switch", "olt"].includes(n.kind))) return "trunk";
    return undefined;
  }
  function area(n) {
    if (n.kind === "ix") return null;
    return n.kind === "transit" ? -n.id : n.region;
  }
  return {
    devices,
    device,
    stages,
    stage,
    gateway,
    exchange,
    local,
    access,
    allowed,
    portLimit,
    pairError,
    socketError,
    medium,
    area,
  };
})();
if (typeof module !== "undefined") module.exports = Equipment;
