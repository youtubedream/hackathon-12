"use strict";
// The editor, simulation and save validator share these port and pairing rules.
// "region" is the site on the map. IXs are transparent and a transit AS has its
// own logical AS number, independent of the site where its symbol was placed.
const Equipment = (() => {
  const stages = [
    ["最初の往復", "同じ LAN の家とサンタをつなぎ、手紙と応答を見よう"],
    ["中継網", "中継点で複数の家を束ね、共有回線の混雑を見よう"],
    ["網どうしの接続", "別の LAN の家はルーターへ。希望品に合うサンタを増やそう"],
    ["広域網", "家から ISP に直接つなぎ、別の地域の ISP と接続しよう"],
    ["光回線とデータセンター", "光の地域は家 → ONU → OLT → ISP とつなごう"],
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
      "サンタの横に置くと取り付けられます。外の回線や別のサンタをこのルーターへ。",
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
      "LAN 内で家を束ねるスイッチです。別の LAN へはルーターが必要です。",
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
      "複数の家が加入できるネットワークです。家は直接、光回線は OLT から接続します。",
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
      "別の AS の ISP 同士が通信を交換します。同じ AS の ISP 同士は直接つなぎます。",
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
      "家庭用ルーター内蔵の家と局側の OLT を、両側につなぎます。",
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
      "複数の ONU から来た光回線を束ね、地域の ISP へ送ります。",
    ),
  };
  const device = (n) => !!n && Object.hasOwn(devices, n.kind);
  const gateway = (n) => ["router", "isp", "border"].includes(n.kind);
  const exchange = (n) => n.kind === "transit" || n.kind === "ix";
  const local = (n) => device(n) && !exchange(n) && n.kind !== "dns";
  const access = (n) => ["router", "relay", "isp"].includes(n.kind);
  // One server subnet and one subscriber subnet per district. The first
  // three clients share the original lab LAN, including after expansion.
  function lanFor(n, ordinal) {
    return 2 * n.region + Number(n.kind === "home" && (n.region > 0 || ordinal >= 3));
  }
  const subnet = (n) => {
    const number = n.lan + 2;
    return "10." + (Math.floor(number / 256) % 256) + "." + (number % 256) + ".";
  };
  const sameLan = (a, b) => a.region === b.region && a.lan !== undefined && a.lan === b.lan;
  const optical = (home) => home.region >= 2;
  function accessHint(home, parent) {
    if (optical(home) || parent?.kind === "onu") return "家 → ONU → OLT → ISP";
    if (parent?.kind === "isp") return "家（家庭用ルーター内蔵）→ ISP " + parent.id;
    if (home.region) return "家（家庭用ルーター内蔵）→ ISP";
    return home.lan === 0 ? "同じ LAN のサンタへ直結、またはルーター経由" : "別 LAN へはルーター経由";
  }
  // State along the client-to-service path, also used when checking the
  // transpose for replies. A switch or a firewall cannot route a subnet.
  function accessStep(home, state, from, to) {
    // Only a subscriber uplink uses the home's built-in router. A relay
    // still cannot bridge two LANs, and the server still needs its gateway.
    if (from.kind === "home" && (to.kind === "isp" || to.kind === "onu")) state = 1;
    if (to.kind === "router" && state === 0) return 1;
    if (to.kind === "isp") {
      if (state === 0 || (state === 1 && optical(home) && from.kind !== "olt")) return -1;
      return 2;
    }
    if (state === 2 && (to.kind === "border" || to.kind === "router")) return 3;
    if (to.kind === "santa") {
      if (!state && !sameLan(home, to)) return -1;
      if ((home.region || state >= 2) && state !== 3) return -1;
    }
    return state;
  }
  const allowed = (s, kind) => s.sandbox || stage(s) >= devices[kind].unlock;
  const portLimit = (n) => {
    if (n.kind === "santa") return 2; // one direct client plus one LAN
    const spec = devices[n.kind];
    return spec ? spec.ports + spec.increment * n.level : 1;
  };
  function pairError(a, b) {
    if (exchange(a) || exchange(b)) {
      if ((exchange(a) ? b : a).kind !== "isp") return "IX・中継 AS は各地域の ISP へつなぎます";
      return "";
    }
    if (a.region !== b.region && (a.kind !== "isp" || b.kind !== "isp"))
      return "同じ地域の設備へ。地域をまたぐ回線は ISP 同士でつなぎます";
    const has = (kind) => a.kind === kind || b.kind === kind;
    const mate = (kind) => (a.kind === kind ? b : a);
    if (has("onu"))
      return ["home", "router", "olt"].includes(mate("onu").kind)
        ? ""
        : "ONU は家またはルーターと OLT の間に置きます";
    if (has("olt")) return mate("olt").kind === "isp" ? "" : "OLT は ONU と ISP の間に置きます";
    if (has("dns"))
      return local(mate("dns")) && mate("dns").kind !== "firewall"
        ? ""
        : "DNS をルーターやスイッチにつないでください";
    if (has("home")) {
      const peer = mate("home");
      const home = a.kind === "home" ? a : b;
      if (peer.kind === "isp" && optical(home)) return "この地域は光回線です。" + accessHint(home);
      if (peer.kind === "santa")
        return sameLan(home, peer) ? "" : "別 LAN には直結できません。" + accessHint(home);
      return access(peer) || peer.kind === "firewall"
        ? ""
        : "家は地域内の接続先につなぎます。" + accessHint(home);
    }
    if (has("isp") && !["router", "border", "isp"].includes(mate("isp").kind))
      return "ISP から拠点への入口にルーターか DC 境界 R を置きます";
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
    if ([a, b].some((n) => n.kind === "home")) return undefined;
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
    lanFor,
    subnet,
    sameLan,
    optical,
    accessHint,
    accessStep,
    allowed,
    portLimit,
    pairError,
    socketError,
    medium,
    area,
  };
})();
if (typeof module !== "undefined") module.exports = Equipment;
