"use strict";
// Disposable learning maps. Every cable, request, decision and delivery uses
// the same Game methods as the campaign. Only the site layout is scripted.
const Practice = (() => {
  const net = typeof module !== "undefined" ? require("./engine.js") : Network;
  const topics = {
    relay: {
      chapter: 0,
      title: "中継点で3軒をつなぐ",
      goal: "破線の家を中継点へ",
      hint: "破線の家から「中継」と書かれた機器へ線を引きます。手紙とプレゼントがどの回線を共有するか見てみましょう。",
      why: "家ごとの回線が中継点に集まると、その先の回線を複数の家で共有できます。",
    },
    capacity: {
      chapter: 3,
      title: "混雑する回線を広げる",
      goal: "サンタ側の回線を強化",
      hint: "子供の家を選んで「配送テスト」で回線の空きを確認します。サンタとルーターを結ぶ回線を選び、上向きの矢印で強化しましょう。",
      why: "共有回線で同時に運べる数が増えました。次はサンタの処理待ちにも注目してみましょう。",
    },
    dc: {
      chapter: 2,
      title: "データセンターに PC を増設",
      goal: "SW でゲーム機サンタを増設",
      hint: "紫の SW は DC スイッチです。選んで「PC 増設」のゲーム機を押します。手紙が追加したサンタに届き、青い家へプレゼントが戻ります。",
      why: "回線が空いていても、希望品を作れるサーバーが必要です。PC の増設でゲーム機の注文が届くようになりました。",
    },
    isp: {
      chapter: 5,
      title: "ISP を通って町の外へ",
      goal: "家と拠点をそれぞれ ISP へ",
      hint: "家から近くの ISP へ線を引き、もう一方の ISP を拠点ルーターにつなぎます。町の間の回線は開通済みです。",
      why: "家の中には家庭用ルーターがあります。同じ町の家が増えたら、同じ ISP にもう1本つなげば届けられます。",
    },
    peering: {
      chapter: 5,
      title: "中継 AS と IX を比べる",
      goal: "IX を両方の ISP に接続",
      hint: "緑の IX と、まだ線のない側の ISP をつなぎます。全体表示に戻して家の「配送テスト」で AS の列を比べましょう。送信中の手紙は元の経路を通り、返信時に帰り道を選び直します。",
      why: "IX は交換点です。直接通信する2つの ISP の間に別の AS は増えません。中継 AS もそのまま代替経路に使えます。",
    },
    firewall: {
      chapter: 6,
      title: "悪い子の大量通信を止める",
      goal: "FW で悪い子を遮断",
      hint: "赤い FW を選び、「監視のみ」を「遮断」に切り替えます。受信制限との違いは回線を選ぶと確認できます。対策するまで攻撃は繰り返されます。",
      why: "悪い子の通信を遮断し、普通の手紙が届きました。経路上の FW で検査を強めると処理時間も増えます。",
    },
    tls: {
      chapter: 1,
      title: "名前解決と通信の保護",
      goal: "TLS を研究して鍵の家へ",
      hint: "DNS はすでに接続されています。鍵のある家の「配送テスト」を開いて、手紙が送れない理由を確認してから、研究で TLS を導入しましょう。",
      why: "DNS は宛先を調べます。TLS を使った HTTPS で通信を保護し、依頼に応えられました。配送テストでキャッシュの有無も確認できます。",
    },
    radio: {
      chapter: 0,
      title: "基地局で4軒を自動接続",
      goal: "基地局からルーターへ",
      hint: "青い基地局からルーターへ1本だけ線を引きます。円内の4軒が自動でつながります。円の外の家はどうなるでしょう？",
      why: "無線で省けたのは家ごとの配線です。基地局の電波は全員で共有します。通信ログで近い家と遠い家の速度を比べてみよう。",
    },
  };
  function create(id) {
    if (!Object.hasOwn(topics, id)) return null;
    const g = new net.Game(net.empty(true));
    const node = (kind, x, y, job = null) => g.add(kind, x, y, job, true);
    const connect = (...nodes) => {
      for (let i = 1; i < nodes.length; i++)
        if (!g.connect(nodes[i - 1], nodes[i])) throw Error("Invalid practice route: " + id);
    };
    let home, router, santa, target;
    if (id === "radio") {
      santa = node("santa", 183, 370, "toy");
      router = node("router", 411, 370);
      target = node("radio", 697, 370);
      home = node("home", 900, 288, "toy");
      node("home", 586, 176, "toy");
      node("home", 755, 585, "toy");
      node("home", 997, 506, "toy");
      node("home", 285, 597, "toy");
      connect(santa, router);
    } else if (id === "isp") {
      santa = node("santa", 430, 355, "toy");
      router = node("router", 710, 460);
      const base = node("isp", 970, 350);
      g.openRegion();
      target = node("isp", 1300, 350);
      home = node("home", 1570, 460, "toy");
      connect(santa, router);
      connect(base, target);
    } else if (id === "peering") {
      home = node("home", 145, 235, "toy");
      const blue = node("home", 145, 560, "game");
      const onu = node("onu", 390, 560),
        olt = node("olt", 600, 560);
      const isp = node("isp", 795, 315),
        provider = node("transit", 1085, 175);
      target = node("ix", 1085, 640);
      g.openRegion();
      const peer = node("isp", 1300, 400);
      santa = node("santa", 1840, 270, "toy");
      router = node("router", 1600, 270);
      connect(santa, router);
      const consoles = node("santa", 1930, 540, "game");
      connect(home, isp, provider, peer, router);
      connect(blue, onu, olt, isp);
      connect(isp, target);
      connect(router, consoles);
      connect(peer, node("dns", 1500, 595));
      home.named = blue.named = true;
      g.buyRouting();
      g.buyRouting();
    } else {
      home = node("home", 905, 370, id === "dc" ? "game" : "toy");
      router = node("router", 610, 370);
      santa = node("santa", 265, 370, "toy");
      if (id === "relay") {
        target = node("relay", 760, 490);
        connect(santa, router, target, node("home", 930, 600, "toy"));
        connect(target, node("home", 640, 685, "toy"));
      } else if (id === "capacity") {
        connect(home, router, santa);
        for (const [x, y] of [
          [680, 160],
          [880, 630],
          [575, 600],
          [915, 120],
        ])
          connect(router, node("home", x, y, "toy"));
        g.upgrade(santa);
        g.upgrade(santa);
        target = g.neighbors(santa)[0];
      } else if (id === "dc") {
        target = node("switch", 440, 370);
        connect(home, router, target, santa);
        connect(router, node("home", 825, 590, "toy"));
      } else if (id === "firewall") {
        target = node("firewall", 435, 370);
        connect(home, router, target, santa);
        connect(router, node("home", 770, 590, "toy"));
        g.setFilter(target, "monitor");
        g.badKid(0, home.id);
      } else {
        target = node("dns", 650, 605);
        connect(home, router, santa);
        connect(router, target);
        g.buyTech();
        home.named = home.https = true;
      }
    }
    for (const n of [home, router, santa]) n.starter = true;
    g.s.nextHome = Number.MAX_SAFE_INTEGER;
    // Open with some traffic, without fabricating any samples or deliveries.
    const warmUp = { peering: 82, capacity: 46 }[id] ?? 21;
    for (let i = 0; i < warmUp; i++) g.tick();
    g.s.events.length = 0;
    const stops = (e) => g.stops(g.nodes.get(e.id), e.route.slice().reverse());
    function achieved(e) {
      if (e.type !== "delivered") return false;
      if (id === "capacity")
        return e.route.some((edge) => {
          const link = g.links.get(edge);
          return link.level > 0 && [link.a, link.b].includes(santa.id);
        });
      if (id === "radio") return e.id === home.id && stops(e).includes(target) && g.radioLoad(target) >= 4;
      if (id === "isp") return e.id === home.id && stops(e).filter((n) => n.kind === "isp").length === 2;
      if (id === "peering") return stops(e).some((n) => n.kind === "ix");
      if (e.id !== home.id) return false;
      if (id === "firewall") return stops(e).some((n) => n.kind === "firewall" && n.filterMode === "block");
      if (id === "tls") return g.s.security >= 2;
      if (id === "dc") {
        const path = stops(e);
        return path.at(-1) !== santa && path.at(-2).kind === "switch";
      }
      return stops(e).some((n) => n.kind === "relay");
    }
    function repeat() {
      if (id === "firewall" && !g.s.attack && g.defense(0, home.id).status !== "blocked")
        g.badKid(0, home.id);
    }
    return { id, game: g, topic: topics[id], home, target, achieved, repeat, done: false };
  }
  return { topics, create };
})();
if (typeof module !== "undefined") module.exports = Practice;
