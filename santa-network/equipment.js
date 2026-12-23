"use strict";
// The editor, simulation and save validator share these port and pairing rules.
// One rule everywhere: a router joins different networks inside a town, a PoP
// (the site of an internet provider, kind "isp") carries traffic out of it. "region" is the town on the map. An IX is
// transparent and a transit AS has its own logical AS number.
const Equipment = (() => {
  const node = (label, icon, color, cost, ports, increment, seconds, hint, retired = false) => ({
    label,
    icon,
    color,
    cost,
    ports,
    increment,
    seconds,
    hint,
    retired,
  });
  // Retired kinds load from older saves but are never offered. A border
  // router is a router, an access relay is a switch, and every house already
  // contains its ONU together with the home router.
  const devices = {
    router: node(
      "ルーター",
      "crossroads",
      "#273944",
      70,
      6,
      3,
      0.22,
      "違うネットワークをつなぎ、\n宛先を見て送り先を決めます。",
    ),
    switch: node(
      "スイッチ",
      "network",
      "#7452ac",
      45,
      8,
      4,
      0.08,
      "ルーターの空きが足りないときに、\n複数の回線を1本にまとめます。",
    ),
    radio: node(
      "基地局",
      "tower",
      "#2778b5",
      240,
      7,
      2,
      0.12,
      "電波の届く家を自動でつなぎます。基地局から先は1本の回線で済みます。",
    ),
    firewall: node(
      "FW",
      "brick-wall",
      "#c34d39",
      65,
      2,
      0,
      0.15,
      "通り道に置くと、悪い子からの大量の手紙を見分けて捨ててくれます。",
    ),
    dns: node(
      "DNS",
      "globe",
      "#4b6ac1",
      70,
      1,
      0,
      0.16,
      "サンタの名前から住所（IP）を調べ、30秒間覚えておきます。",
    ),
    isp: node(
      "PoP",
      "route",
      "#067d86",
      150,
      9,
      4,
      0.13,
      "通信会社の拠点です。町の家をまとめ、町の外にある PoP とつなぎます。",
    ),
    olt: node(
      "OLT",
      "list-ordered",
      "#097d91",
      110,
      10,
      4,
      0.09,
      "複数の家を光回線でまとめて PoP につなぎます。遠い家への配達に便利です。",
    ),
    // Glass and nothing else: no address, no table, no waiting. What limits
    // the houses behind it is the one port of the OLT that they share.
    splitter: node(
      "スプリッタ",
      "split",
      "#097d91",
      30,
      9,
      0,
      0,
      "1本の光回線を8軒に分けます。電源は不要で、OLT の接続口は1つだけ使います。",
    ),
    ix: node(
      "IX",
      "cable",
      "#16845e",
      160,
      6,
      3,
      0.06,
      "通信会社どうしが経路を交換する場所です。BGP-4 を研究し、他社と初めて相互接続すると開通します。",
    ),
    transit: node(
      "トランジット",
      "map",
      "#7856a2",
      120,
      6,
      3,
      0.24,
      "ほかの通信会社への配送を中継する大手の通信会社です。BGP-4 が必要です。",
    ),
    relay: node("中継点", "split", "#936016", 20, 5, 2, 0.32, "家の線をまとめるスイッチです。", true),
    border: node("DC境界R", "ethernet-port", "#37628c", 75, 8, 4, 0.1, "拠点の入口のルーターです。", true),
    onu: node("ONU", "wifi", "#097d91", 25, 2, 0, 0.05, "家側の光回線の終端装置です。", true),
  };
  const device = (n) => !!n && Object.hasOwn(devices, n.kind);
  const gateway = (n) => ["router", "isp", "border"].includes(n.kind);
  const exchange = (n) => n.kind === "transit" || n.kind === "ix";
  const local = (n) => device(n) && !exchange(n) && n.kind !== "dns";
  const access = (n) => ["router", "relay", "switch", "isp", "olt", "splitter"].includes(n.kind);
  // Each town has separate server and subscriber address blocks.
  const lanFor = (n) => 2 * n.region + Number(n.kind === "home");
  // Subscribers get an address from the shared ISP range (RFC 6598). Servers
  // use the benchmarking range (RFC 2544), so neither is a real public host.
  const subnet = (n) => {
    const home = n.lan % 2 === 1,
      town = Math.floor(n.lan / 2) + 2;
    return home
      ? "100." + (64 + (Math.floor(town / 256) % 64)) + "." + (town % 256) + "."
      : "198." + (18 + (Math.floor(town / 256) % 2)) + "." + (town % 256) + ".";
  };
  // Fixed wireless access: one wired uplink, the other places are subscribers.
  // Houses have a receiver built in, next to the router and the ONU.
  const radioSlots = (n) => devices.radio.ports - 1 + devices.radio.increment * n.level;
  const radioRange = (n) => 390 + n.level * 75;
  const UPLINKS = ["router", "switch", "isp", "olt", "splitter", "firewall", "relay", "border"];
  const radioGuide = (n) => "基地局 → " + (n.region ? "この町の PoP" : "ルーター");
  const sameLan = (a, b) => a.region === b.region && a.lan !== undefined && a.lan === b.lan;
  function accessHint(home, parent) {
    if (parent?.kind === "radio") return "家 → 電波 → " + radioGuide(parent);
    if (parent?.kind === "olt" || parent?.kind === "onu") return "家 → OLT（光回線）→ PoP";
    if (parent?.kind === "splitter") return "家 → スプリッタ → OLT → PoP";
    if (parent?.kind === "isp") return "家 → PoP " + parent.id;
    if (home.region) return "家 → この町の PoP";
    return "家 → ルーター → サンタ";
  }
  // State along the client-to-service path, also used when checking the
  // transpose for replies. A switch or a firewall cannot route a subnet, and
  // a PoP hands traffic to the router in front of the servers.
  // 0: subscriber side, 1: past the server router, 2: in a PoP, 3: both.
  function accessStep(home, state, from, to) {
    if (state === 0 && (to.kind === "router" || to.kind === "border")) return 1;
    if (to.kind === "isp") return state === 3 ? -1 : 2;
    if (state === 2 && (to.kind === "border" || to.kind === "router")) return 3;
    if (to.kind === "santa" && state !== 1 && state !== 3) return -1;
    return state;
  }
  // Equipment follows the problems encountered. A contract lends two sites of
  // another company. Sites of one's own need the research "become an ISP".
  const allowed = (s, kind) =>
    kind !== "ix" && Object.hasOwn(devices, kind) && !devices[kind].retired &&
    (s.sandbox ||
      (kind === "isp" ? s.business > 0 : !!s.discovered[kind]) ||
      (kind === "router" && (!!s.discovered.build || s.spares?.router > 0)));
  const portLimit = (n) => {
    const spec = devices[n.kind];
    return spec ? spec.ports + spec.increment * n.level + Number(!!n.wanPort) : 1;
  };
  function pairError(a, b) {
    if (exchange(a) || exchange(b)) {
      if ((exchange(a) ? b : a).kind !== "isp") return "IX やトランジットには PoP をつなごう。";
      return "";
    }
    if (a.region !== b.region && (a.kind !== "isp" || b.kind !== "isp"))
      return "町をまたぐ線は PoP どうしでしか引けません。";
    const has = (kind) => a.kind === kind || b.kind === kind;
    const mate = (kind) => (a.kind === kind ? b : a);
    if (has("radio")) {
      const site = a.kind === "radio" ? a : b,
        peer = mate("radio");
      if (peer.kind === "home")
        return Math.hypot(peer.x - site.x, peer.y - site.y) <= radioRange(site) ? "" : "電波が届きません。近くに基地局を置くか、線でつなごう。";
      return UPLINKS.includes(peer.kind) ? "" : radioGuide(site) + " の順につなごう。";
    }
    if (has("onu"))
      return ["home", "router", "olt"].includes(mate("onu").kind) ? "" : "ONU は家と OLT の間に置こう。";
    if (has("splitter"))
      return ["olt", "home"].includes(mate("splitter").kind) ? "" : "スプリッタは OLT と家の間に置こう。";
    if (has("olt")) return ["isp", "home"].includes(mate("olt").kind) ? "" : "OLT は家と PoP の間に置こう。";
    if (has("dns"))
      return local(mate("dns")) && mate("dns").kind !== "firewall"
        ? ""
        : "DNS はルーターかスイッチ、PoP につなごう。";
    if (has("home")) {
      const peer = mate("home");
      if (peer.kind === "home") return "家どうしはつなげません。ルーターへ線を引こう。";
      if (peer.kind === "santa")
        return "家とサンタは別々のネットワークにあるため、間にルーターが必要です。";
      return access(peer) || peer.kind === "firewall" ? "" : "この設備に家はつなげません。";
    }
    if (has("isp") && !["router", "border", "isp", "switch", "relay"].includes(mate("isp").kind))
      return "PoP とサンタの間には、入り口のルーターを置こう。";
    if (has("santa") && !local(mate("santa"))) return "サンタどうしはスイッチでつなごう。";
    return "";
  }
  function socketError(n, peer, neighbors) {
    if (n.kind === "radio") {
      const homes = neighbors.filter((v) => v.kind === "home").length;
      if (peer.kind !== "home") return neighbors.length > homes ? "基地局から先の線は1本だけです" : "";
      return homes >= radioSlots(n) ? "基地局が満員です。強化するか、もう1台置こう。" : "";
    }
    if (n.kind === "splitter") {
      const lit = neighbors.some((v) => v.kind === "olt");
      if (peer.kind === "olt") return lit ? "スプリッタの局側は1口だけです" : "";
      return neighbors.length - Number(lit) >= devices.splitter.ports - 1
        ? "スプリッタの家側は8口までです。空きがありません。"
        : "";
    }
    if (neighbors.length >= portLimit(n)) {
      const label = devices[n.kind]?.label;
      if (n.kind === "santa") return "このサンタはもう接続ずみです";
      if (!label) return "接続ずみです";
      return (
        label +
        "に空きがありません" +
        (devices[n.kind].increment && n.level < 3 ? "。強化するか、スイッチを追加しよう。" : "")
      );
    }
    if (n.kind === "onu" && neighbors.some((v) => (v.kind === "olt") === (peer.kind === "olt")))
      return "ONU の家側と OLT 側はそれぞれ1本ずつつなごう。";
    return "";
  }
  function medium(a, b) {
    const pair = [a.kind, b.kind];
    if (pair.includes("radio"))
      return pair.includes("home") ? "radio" : pair.includes("olt") || pair.includes("splitter") ? "fiber" : "trunk";
    if (pair.includes("splitter")) return "fiber";
    if (pair.includes("olt") && (pair.includes("onu") || pair.includes("home"))) return "fiber";
    // The ordinary drop to a house is a copper pair, whatever it plugs into.
    if (pair.includes("home")) return undefined;
    if (a.kind === "ix" || b.kind === "ix") return "peer";
    if (a.kind === "transit" || b.kind === "transit") return "transit";
    if (pair.some((kind) => ["border", "isp", "switch", "olt"].includes(kind))) return "trunk";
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
    gateway,
    exchange,
    local,
    access,
    lanFor,
    subnet,
    sameLan,
    radioSlots,
    radioRange,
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
