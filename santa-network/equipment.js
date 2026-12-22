"use strict";
// The editor, simulation and save validator share these port and pairing rules.
// "region" is the site on the map. IXs are transparent and a transit AS has its
// own logical AS number, independent of the site where its symbol was placed.
const Equipment = (() => {
  const stages = [
    ["最初の往復", "家を拠点ルーターにつなぎ、別の LAN のサンタへ手紙を送ろう"],
    ["中継網", "家からルーターに線を引き、配達を増やそう"],
    ["網どうしの接続", "別の LAN の家はルーターへ。注文に合うサンタを用意しよう"],
    ["広域網", "家はルーター内蔵。家から ISP へつなぎ、ISP 同士を接続しよう"],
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
      "サンタと LAN ケーブルで接続します。複数のサンタで1台を共有できます。",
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
    radio: node(
      "基地局",
      "tower",
      "#2778b5",
      45,
      7,
      2,
      0.12,
      3,
      "圏内の家を自動接続。基地局から最初の町はルーター、隣町は ISP、光の町は ONU へ。",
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
      "複数の家が加入できます。別の ISP とは直接、または IX で接続します。",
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
      "異なる ISP 同士の交換点です。同じ地域でも接続できます。",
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
      "片側に家（ルーター内蔵）、もう片側に OLT をつなぎます。",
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
      "複数の ONU から来た光回線を束ね、ISP へ送ります。",
    ),
  };
  const device = (n) => !!n && Object.hasOwn(devices, n.kind);
  const gateway = (n) => ["router", "isp", "border"].includes(n.kind);
  const exchange = (n) => n.kind === "transit" || n.kind === "ix";
  const local = (n) => device(n) && !exchange(n) && n.kind !== "dns";
  const access = (n) => ["router", "relay", "isp"].includes(n.kind);
  // Each district has separate server and subscriber subnets from the first home.
  const lanFor = (n) => 2 * n.region + Number(n.kind === "home");
  const subnet = (n) => {
    const number = n.lan + 2;
    return "10." + (Math.floor(number / 256) % 256) + "." + (number % 256) + ".";
  };
  const sameLan = (a, b) => a.region === b.region && a.lan !== undefined && a.lan === b.lan;
  const optical = (home) => home.region >= 2;
  // One wired uplink, the remaining slots are fixed wireless subscribers.
  const radioSlots = (n) => portLimit(n) - 1;
  const radioRange = (n) => 390 + n.level * 75;
  const radioUplink = (n) => (optical(n) ? "onu" : n.region ? "isp" : "router");
  const radioGuide = (n) =>
    "基地局 → " + (optical(n) ? "ONU → OLT → ISP" : n.region ? "ISP" : "拠点ルーター");
  function accessHint(home, parent) {
    if (parent?.kind === "radio") return "家 〰 " + radioGuide(parent);
    if (optical(home) || parent?.kind === "onu") return "家 → ONU → OLT → ISP";
    if (parent?.kind === "isp") return "家（家庭用ルーター内蔵）→ ISP " + parent.id;
    if (home.region) return "家（家庭用ルーター内蔵）→ ISP";
    return "家 → 拠点ルーター → サンタ";
  }
  // State along the client-to-service path, also used when checking the
  // transpose for replies. A switch or a firewall cannot route a subnet.
  function accessStep(home, state, from, to) {
    // Every home terminates its own WAN line. A local switch cannot
    // replace the gateway of the server LAN or bridge an optical uplink.
    if (state === 0 && (to.kind === "router" || to.kind === "border")) return 1;
    if (to.kind === "isp") {
      if (state === 3) return -1;
      if (state < 2 && optical(home) && from.kind !== "olt") return -1;
      return 2;
    }
    if (state === 2 && (to.kind === "border" || to.kind === "router")) return 3;
    if (to.kind === "santa") {
      if (state === 0) return -1;
      if ((home.region || state >= 2) && state !== 3) return -1;
    }
    return state;
  }
  // Stage numbers describe the map. Equipment follows the problems encountered.
  const allowed = (s, kind) => s.sandbox || (kind === "router" ? s.delivered >= 3 : !!s.discovered[kind]);
  const portLimit = (n) => {
    const spec = devices[n.kind];
    return spec ? spec.ports + spec.increment * n.level + Number(!!n.wanPort) : 1;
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
    if (has("radio")) {
      const site = a.kind === "radio" ? a : b;
      const peer = mate("radio");
      if (peer.kind === "home")
        return Math.hypot(peer.x - site.x, peer.y - site.y) <= radioRange(site)
          ? ""
          : "圏外です。基地局を近くに置くか、強化してください";
      if (peer.kind === radioUplink(site) || (!site.region && peer.kind === "relay")) return "";
      return radioGuide(site) + " の順につなぎます";
    }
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
      if (peer.kind === "santa")
        return "家とサンタは別 LAN です。" + accessHint(home) + " の順につなぎましょう";
      if (peer.kind === "isp" && optical(home)) return "光回線の家は ONU → OLT → ISP の順につなぎます";
      return access(peer) || peer.kind === "firewall"
        ? ""
        : "この設備には家を直接つなげません。" + accessHint(home);
    }
    if (has("isp") && !["router", "border", "isp"].includes(mate("isp").kind))
      return "ISP から拠点への入口にルーターか DC 境界 R を置きます";
    if (has("santa") && !local(mate("santa"))) return "サンタ同士はスイッチを介してつなぎます";
    return "";
  }
  function socketError(n, peer, neighbors) {
    if (n.kind === "radio") {
      if (peer.kind === "home")
        return neighbors.filter((v) => v.kind === "home").length >= radioSlots(n)
          ? "基地局が満員です。強化するか別の基地局を置きます"
          : "";
      return neighbors.some((v) => v.kind !== "home") ? "基地局の上流回線は1本です" : "";
    }
    if (neighbors.length >= portLimit(n)) {
      const label = devices[n.kind]?.label;
      if (n.kind === "santa") return "このサンタの LAN は接続済みです";
      if (!label) return "接続済みです。先に回線を撤去してください";
      return (
        label + "のポートが満杯です" + (devices[n.kind].increment && n.level < 3 ? "。強化できます" : "")
      );
    }
    if (n.kind === "onu" && neighbors.some((v) => (v.kind === "olt") === (peer.kind === "olt")))
      return "ONU の宅内側と OLT 側は1本ずつです";
    return "";
  }
  function medium(a, b) {
    if ((a.kind === "radio" && b.kind === "home") || (a.kind === "home" && b.kind === "radio"))
      return "radio";
    if ((a.kind === "onu" && b.kind === "olt") || (a.kind === "olt" && b.kind === "onu")) return "fiber";
    if (a.kind === "ix" || b.kind === "ix") return "peer";
    if (a.kind === "transit" || b.kind === "transit") return "transit";
    if ([a, b].some((n) => ["border", "isp", "switch", "olt"].includes(n.kind))) return "trunk";
    return undefined;
  }
  function area(n) {
    if (n.kind === "ix") return null;
    if (n.kind === "isp") return n.asIndex;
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
    radioRange,
    radioSlots,
    radioUplink,
    radioGuide,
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
