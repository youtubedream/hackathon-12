"use strict";
// The pages of the sheet beside the planet. Each function reads the network
// and returns HTML; a button carries its command in data-do="name:argument".
const Panels = (() => {
  const P = (n) => (n ? Units.yen(n) : "無料");
  const refund = (n) => Units.yen(n, "+");
  const bits = (gbit) => Units.bits(gbit * 1e9);
  // A need is rounded up: what is offered has to be enough.
  const wide = (gbit) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, gbit))) - 1); return bits(Math.ceil(gbit / step - 1e-9) * step); };
  const pct = (v) => (v > 0 && v < 0.01 ? "1% 未満" : Math.floor(v * 100 + 1e-9) + "%");
  const n0 = (v) => Math.round(v).toLocaleString("ja-JP");
  const ms = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + " ms";
  const time = (hour) => {
    const m = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6);
    return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  };
  const local = (net, t) => time(World.hourOf(net.s.clock, t.zone));
  const jobs = { toy: "おもちゃ", game: "ゲーム機", special: "特注品" };
  const tone = (v) => (v >= 0.9 ? "bad" : v >= 0.7 ? "warm" : "");

  const head = (glyph, name, note = "") =>
    `<div class="siteHead">${icon(glyph)}<div><h2>${name}</h2>${note ? `<small>${note}</small>` : ""}</div><button data-do="close" class="shut" aria-label="閉じる">${icon("x")}</button></div>`;
  const fact = (label, value) => `<div class="fact"><span>${label}</span><b>${value}</b></div>`;
  const buy = (net, cmd, label, cost, cls = "", off = false) =>
    `<button data-do="${cmd}" class="buy ${cls}" ${off || !net.can(cost) ? "disabled" : ""}><span>${label}</span>${cost ? `<b>${P(cost)}</b>` : ""}</button>`;
  const act = (cmd, label, cls = "", off = false) => `<button data-do="${cmd}" class="${cls}" ${off ? "disabled" : ""}>${label}</button>`;
  const meter = (v, cls = tone(v)) => `<i class="meter ${cls}"><i style="width:${Math.min(100, v * 100).toFixed(0)}%"></i></i>`;
  const tabs = (list, now) =>
    `<nav class="tabs" role="tablist">${list.map(([id, label, badge]) => `<button role="tab" data-do="tab:${id}" aria-selected="${id === now}">${label}${badge ? `<i>${badge}</i>` : ""}</button>`).join("")}</nav>`;

  // ---- how to get there, step by step
  function road(net, t, choice, picked) {
    const list = choice.map((v) => ({ v, key: [v.kind, v.orbit || "", v.at].join("/") }));
    const now = list.find((v) => v.key === picked) || list[0];
    if (!now) return `<p class="why bad">ここまでの経路がまだありません</p>`;
    const v = now.v,
      left = v.steps.filter((s) => !s.done),
      building = v.steps.find((s) => s.busy);
    const seen = new Set();
    const others = list.filter(({ v: o, key }) => key === now.key || (!seen.has(o.kind + o.orbit) && o.kind + o.orbit !== v.kind + v.orbit && seen.add(o.kind + o.orbit)));
    const pick = others.length > 1
      ? `<div class="picks">${others.map(({ v: o, key }) => `<button data-do="way:${key}" aria-pressed="${key === now.key}"><b>${o.name}</b><small>${o.done ? "開通済み" : o.price ? P(o.price) : "残りは設定のみ"}</small></button>`).join("")}</div>`
      : "";
    const extra = [v.note, v.fee ? `従量制の通信費（最大で毎秒 ${P(v.fee)}）` : ""].filter(Boolean).join("。");
    const steps = left.length > 1 || building
      ? `<ol class="steps">${v.steps.map((s) => `<li class="${s.done ? (s.busy ? "busy" : "done") : s === v.next ? "next" : ""}">${s.done && !s.busy ? icon("check") : s.busy ? icon("timer") : "<i></i>"}<span>${s.text}${s.busy ? "　工事中" : ""}</span>${s.done ? "" : `<b>${s.price ? P(s.price) : ""}</b>`}</li>`).join("")}</ol>`
      : "";
    const next = v.next;
    const wait = !next && building ? `<p class="why">${icon("timer")}海底ケーブルの工事が終わると開通します</p>` : "";
    const buttons = next
      ? `<div class="go">${next.draft ? act("draft:" + t, `航路を決める${next.price ? "　約 " + P(next.price) : ""}`, "primary") : buy(net, "step", next.price ? next.text.replace(/^(.+?)に /, "") : next.text, next.price, "primary", !!next.error)}
        ${left.length > 1 ? buy(net, "steps", `残り ${left.length} 工程をまとめて`, v.price, "", !!next.error) : ""}</div>${next.error && next.error !== "wait" ? `<p class="why bad">${next.error}</p>` : !net.can(next.price) ? `<p class="why">あと ${P(next.price - net.s.money)}</p>` : ""}`
      : "";
    return pick + (extra && left.length ? `<p class="note">${extra}</p>` : "") + steps + wait + buttons;
  }

  function town(net, sel, status) {
    const t = net.towns[sel.t],
      p = net.pop(t.id),
      own = net.ownerOf(t.id),
      home = net.earth.countries[t.country],
      on = net.connected(t.id);
    const place = [t.village ? (t.valley ? "山あいの集落" : "離島") : home.name, "現地 " + local(net, t)].join("・");
    const state = status.text;
    const cure = net.remedy(status);
    const strip = on === t.households && status.code === "ok"
      ? `<p class="why ok">${icon("circle-check")}<span>全${n0(on)}世帯と双方向に通信できます</span></p>`
      : `<div class="why ${status.ok ? "warm" : "bad"}">${icon(status.ok ? "timer" : "circle-alert")}<span>${state}</span>${status.fix && !(status.fix.node === "p" + t.id && !status.fix.deal && !status.fix.dc) && !["pop", "deal"].includes(status.code) ? act("fix", "場所を見る") : ""}</div>${cure ? buy(net, "cure", cure.text, cure.price, "primary wide") : ""}`;
    const gauge = `<div class="reach"><b>${n0(on)}<small> / ${n0(t.households)} 世帯</small></b>${meter(on / t.households, on === t.households ? "full" : "")}</div>`;
    const district = net.district(t.id);
    const region = district?.on && net.s.regional && (net.s.regional.via || net.s.regional.direct > net.s.near.linked)
      ? `<div class="facts">${fact("地域網から", "自社 " + n0(district.direct) + " ／ IX " + n0(district.via) + " 世帯")}</div>`
      : "";
    if (!p && own === null) {
      const near = net.frontier(60).find((f) => f.t === t.id), option = net.choices(t.id), line = option[0]?.steps[0]?.plan?.list?.[0]?.line;
      const land = line ? [line.hill > 1 ? "山 +" + P(line.parts.hill) : "", line.rivers ? "川 " + line.rivers + " 本 +" + P(line.parts.river) : ""].filter(Boolean).join("、") || "平ら" : t.valley ? "高い山" : "海の向こう";
      return head(t.village ? "house" : "route", t.name, place) + (on ? gauge + region + strip : "") + `<div class="facts">
        ${fact("人口", n0(t.households) + " 世帯")}${fact("想定ピーク", Units.pps(Math.round((t.households * World.PER_HOME * 2 * World.EVE_PACE) / 5)))}
        ${fact("地形", land)}${near ? fact("近い拠点", net.towns[near.from].name + "　" + n0(near.km) + " km") : ""}</div>` +
        (net.s.isp ? road(net, t.id, option, sel.way) : `<p class="why">${icon("lock")}研究の「ISPになる」で、自社の PoP を置けます</p>${act("isp", "研究をひらく", "primary")}`);
    }
    if (!p) {
      const option = net.choices(t.id), deals = net.s.deals.filter((d) => option.some((v) => v.deal === d.id));
      return head("network", t.name, place + "・" + World.asn(own)) + gauge + strip +
        (option.some((v) => v.done) ? "" : road(net, t.id, option, sel.way)) +
        (deals.length ? `<h3>つながる契約</h3>${deals.map((d) => dealRow(net, d)).join("")}` : "") +
        act("country:" + t.country, home.name + "の全体を見る", "link") + probe(net, sel);
    }
    const offers = net.offers(t.id), mine = net.s.deals.filter((d) => d.at === t.id), dc = net.s.dcs[t.id];
    const list = [["parts", "設備"], ["lines", "線", net.portsUsed(t.id)], ...(offers.length || mine.length ? [["deals", "契約", mine.length]] : []), ...(dc || t.households > 500 ? [["dc", dc ? "DC" : "DC・配信"]] : [])];
    const now = list.some(([id]) => id === sel.tab) ? sel.tab : "parts";
    return head("route", t.name, "PoP　" + World.asn("own") + "・" + place) + gauge + region + strip +
      tabs(list, now) + `<div class="page">${{ parts, lines, deals, dc: centre }[now](net, t, p, sel)}</div>` + (net.reachable(t.id) ? probe(net, sel) : road(net, t.id, net.choices(t.id), sel.way));
  }

  function parts(net, t, p) {
    const seats = net.seats(t.id), need = t.households, act2 = net.connected(t.id);
    const load = net.s.load["a" + t.id] || 0;
    const seat = (label, note, have, part) => {
      const short = have < need, cost = short ? net.modulePrice(t.id, part) : 0;
      return `<li><div><b>${label}</b><small>${note}</small></div><span class="${short && act2 >= have ? "bad" : ""}">${n0(Math.min(act2, have))} / ${n0(have)}</span>${meter(Math.min(1, act2 / have), short ? tone(act2 / have) : "")}${short ? buy(net, "part:" + part, "8倍に", cost) : ""}</li>`;
    };
    return `<ol class="chain">
      ${seat("光スプリッタ", `PON ${n0(8 ** p.pon)} 口 × ${World.SPLIT[p.split]} 分岐`, seats.pon, "pon")}
      <li><div><b>PON の帯域</b><small>1口を ${World.SPLIT[p.split]} 世帯で共有・${bits(8 ** p.pon * (net.s.tech.xgs ? 10 : 1))}</small></div><span>${pct(load)}</span>${meter(load)}${load > 0.6 && 8 ** (p.pon + 1) < 262144 ? buy(net, "part:pon", "口を8倍に", net.modulePrice(t.id, "pon")) : ""}${!p.split && seats.pon < need ? buy(net, "part:split", "32分岐に", net.modulePrice(t.id, "split")) : ""}</li>
      ${seat("BNG（加入者枠）", "契約を確認して接続する", seats.bng, "bng")}
      <li><div><b>コアルーター</b><small>ほかの拠点や契約へつなぐ口</small></div><span>${net.portsUsed(t.id)} / ${p.ports}</span>${meter(net.portsUsed(t.id) / p.ports)}${buy(net, "part:ports", "口 +4", 800 * (p.ports - 4))}</li>
      <li><div><b>AS 境界ルーター</b><small>他社と BGP で経路を交換する</small></div><span>${p.edge ? "設置ずみ" : "なし"}</span>${p.edge ? "" : buy(net, "part:edge", "設置", 3000)}</li>
      <li><div><b>衛星の地上局</b><small>離島で衛星回線を受信する</small></div><span>${p.gate ? "設置ずみ" : "なし"}</span>${p.gate ? "" : buy(net, "part:gate", "設置", 5000)}</li>
    </ol>`;
  }
  const lineState = (net, l) => (l.cut ? "断線" : l.off ? "停止中" : l.kind === "sea" && l.phase !== "up" ? { wait: "船を待っています", lay: "敷設中 " + pct(l.laid / l.km), test: "試験中" }[l.phase] : !net.alive(l) ? "停止" : !l.seen ? "確認中" : "");
  const loadOf = (net, l) => Math.max(net.s.load["l" + l.id + "+"] || 0, net.s.load["l" + l.id + "-"] || 0);
  const kinds = { land: "陸の光回線", sea: "海底ケーブル", sat: "衛星回線" };
  function lineRow(net, l, from = null) {
    const name = from ? net.nameOf(l.a === from ? l.b : l.a) : net.nameOf(l.a) + " — " + net.nameOf(l.b), state = lineState(net, l), v = loadOf(net, l);
    return `<button class="item ${state && l.phase !== "lay" && l.phase !== "test" && l.phase !== "wait" ? "bad" : ""}" data-do="line:${l.id}">${icon(l.kind === "sat" ? "satellite" : l.kind === "sea" ? "anchor" : "cable")}<span><b>${name}</b><small>${state || `${n0(l.km)} km・${ms(net.lineDelay(l))}・${bits(net.lineCapacity(l))}`}</small></span><em class="${tone(v)}">${pct(v)}</em></button>`;
  }
  function lines(net, t, p) {
    const list = net.s.lines.filter((l) => l.a === "p" + t.id || l.b === "p" + t.id);
    const sats = ["leo", "geo"].map((o) => net.planSat(t.id, o)).filter((v) => !v.error);
    return (list.length ? list.map((l) => lineRow(net, l, "p" + t.id)).join("") : `<p class="note">まだ線がありません</p>`) +
      `<p class="note">拠点から拠点へドラッグすると、線を引けます</p>` +
      sats.map((v) => buy(net, "sat:" + v.orbit, `予備に${World.ORBIT[v.orbit].name}衛星　${ms(v.ms)}`, v.price)).join("");
  }
  function dealRow(net, d) {
    const v = net.s.load["d" + d.id] || 0, name = net.asName(d.as), kind = World.DEALS[d.kind].name;
    const state = !net.dealUp(d) ? "回線が停止しています" : !d.session ? "BGP 未接続" : d.out && d.in ? "双方に広告ずみ" : d.out ? "こちらだけ広告" : d.in ? "相手だけ広告" : "広告なし";
    return `<button class="item ${net.dealUp(d) && d.session && d.out && d.in ? "" : "bad"}" data-do="deal:${d.id}">${icon("globe")}<span><b>${name}</b><small>${kind}・${net.towns[d.at].name}・${state}</small></span><em class="${tone(v)}">${pct(v)}</em></button>`;
  }
  function deals(net, t) {
    const mine = net.s.deals.filter((d) => d.at === t.id), p = net.pop(t.id), full = net.portsUsed(t.id) >= p.ports;
    const offers = net.offers(t.id).filter((o) => !o.signed);
    return mine.map((d) => dealRow(net, d)).join("") +
      (p.edge ? "" : `<p class="note">ほかの会社とつなぐには、先にAS境界ルーターを置きましょう</p>${buy(net, "part:edge", "AS 境界ルーターを設置", 3000, "primary")}`) +
      offers.map((o) => `<div class="offer"><div><b>${net.asName(o.as)}</b><small>${World.DEALS[o.kind].name}・${World.DEALS[o.kind].note}</small><small>届く国　${o.reach.map((n) => net.earth.countries[Number(n.slice(1))].name).join("、")}</small><small>満杯で毎秒 ${P(World.DEALS[o.kind].fee[0])}・${bits(World.PORT[0])}</small></div>${buy(net, "sign:" + [o.kind, o.as].join("/"), full ? "接続口に空きがありません" : "契約", net.dealPrice(o.kind), "", !p.edge || full)}</div>`).join("");
  }
  function deal(net, sel) {
    const d = net.deal(sel.id), up = net.dealUp(d), v = net.s.load["d" + d.id] || 0, name = net.asName(d.as);
    const flip = (cmd, label, note, on, off = false) => `<button class="flip" role="switch" aria-checked="${on}" data-do="${cmd}" ${off ? "disabled" : ""}><span><b>${label}</b><small>${note}</small></span><i></i></button>`;
    const routes = [...net.routes.entries()].filter(([, r]) => r.fwd?.deals?.includes(d.id) || r.back?.deals?.includes(d.id));
    const towns = new Set(routes.map(([k]) => Number(k.split(":")[0])));
    const lost = sel.ending ? net.losing(d) : null;
    return head("globe", name, World.DEALS[d.kind].name + "・" + net.towns[d.at].name) + `<div class="facts">
      ${fact("相手", World.asn(d.as))}${fact("契約した容量", bits(World.PORT[d.tier]))}${fact("いまの使用率", pct(v))}${fact("通信費", "毎秒 " + P(net.dealFee(d)))}</div>
      ${meter(v)}
      <ol class="wires">
        <li class="${up ? "ok" : "bad"}">${flip(`flip:${d.id}/off`, "1　回線", up ? "光信号を受信中" : "止まっています", !d.off)}</li>
        <li class="${d.session ? "ok" : ""}">${flip(`flip:${d.id}/session`, "2　BGP 接続", d.session ? "接続済み" : "未接続", d.session, !up)}</li>
        <li class="${d.out ? "ok" : ""}">${flip(`flip:${d.id}/out`, "3　こちらの広告", d.out ? "サンタへの経路を広告済み" : "相手にサンタへの経路が伝わっていません", !!d.out, !d.session)}</li>
        <li class="${d.in ? "ok" : ""}">${flip(`flip:${d.id}/in`, "4　相手の広告", d.in ? "帰りの経路を受信済み" : "帰りの経路を受信していません", d.in, !d.session)}</li>
      </ol>
      <div class="line2"><span>伝える範囲<small>より具体的な宛先が優先されます</small></span>${[[1, "全体 /15"], [2, "この国だけ /24"]].map(([k, label]) => `<button data-do="out:${d.id}/${k}" aria-pressed="${d.out === k}" ${d.session ? "" : "disabled"}>${label}</button>`).join("")}</div>
      <div class="line2"><span>優先度<small>同じ宛先なら値が大きい方を優先します</small></span>${[0, 100, 200].map((k) => `<button data-do="pref:${d.id}/${k}" aria-pressed="${d.pref === k}">${k}</button>`).join("")}</div>
      <p class="note">この契約を使う町：${towns.size ? [...towns].slice(0, 6).map((t) => net.towns[t].name).join("、") + (towns.size > 6 ? " ほか " + (towns.size - 6) : "") : "なし"}</p>
      ${d.tier < World.PORT.length - 1 ? buy(net, "wider:" + d.id, `容量を ${bits(World.PORT[d.tier + 1])} にします`, net.dealPrice(d.kind, d.tier + 1), v > 0.8 ? "primary" : "") : ""}
      ${sel.ending ? `<p class="why ${lost.length ? "bad" : ""}">${lost.length ? "解約すると届かなくなる町：" + lost.map((t) => net.towns[t].name).join("、") : "解約しても別の道で届きます"}</p><div class="go">${act("keep", "やめておく")}${act("end:" + d.id, "解約する", "danger")}</div>` : act("ending", "解約…", "link")}`;
  }

  // ---- data centres and drawings kept near the children
  // Copies of drawings help only where somebody makes presents from them.
  const abroad = (net) => Object.keys(net.s.dcs).some((d) => d !== "0");
  function centre(net, t) {
    const dc = net.s.dcs[t.id], cache = net.s.caches[t.id];
    const store = t.id === 0 ? "" : cache
      ? `<h3>設計図のコピー（CDN）</h3><ol class="chain">${["toy", "game"].map((job) => {
          const item = cache.items[job], ok = net.fresh(t.id, job), size = job === "toy" ? 1200 : 2400;
          return `<li><div><b>${jobs[job]}</b><small>${ok ? `v${item.ver}　あと ${Math.max(0, Math.round(item.until - net.s.clock))} 時間` : item?.left > 0 ? `v${net.s.versions[job]} を配布中 ${pct(1 - item.left / size)}` : item ? "古いバージョンです" : "まだない"}</small></div><span>${ok ? "使える" : "—"}</span>${ok || item?.left > 0 ? "" : act("warm:" + job, "事前に配る")}</li>`;
        }).join("")}</ol>
        ${fact("ヒット率", cache.hit + cache.miss ? pct(cache.hit / (cache.hit + cache.miss)) : "—")}
        <div class="line2"><span>コピーの有効期限</span>${[24, 48, 96].map((h) => `<button data-do="ttl:${h}" aria-pressed="${cache.ttl === h}">${h} 時間</button>`).join("")}</div><p class="note">特注品にはコピーを使えないため、毎回北のサンタに問い合わせます</p>`
      : `<h3>設計図のコピー（CDN）</h3><p class="note">設計図を先に配っておくと、海底ケーブルを通る通信量が減ります</p>${buy(net, "cache", "キャッシュサーバーを設置", net.cachePrice())}`;
    if (!dc) return `<h3>データセンター</h3><p class="note">この町でサンタが製作します。海を渡るのは設計図だけです</p>${buy(net, "dc", "データセンターを開設", net.dcPrice(), "primary")}${cache || abroad(net) ? store : ""}`;
    const power = net.power(t.id), chain = ["境界", "FW", "振り分け", "スイッチ", "サンタ"];
    const dark = dc.out > 0;
    return `<div class="rail">${chain.map((v) => `<span>${v}</span>`).join("<i></i>")}</div>
      <ol class="racks">${dc.racks.map((r, i) => {
        const on = r.up && !power.dark && power.running.has(r.id);
        return `<li class="${on ? "" : "bad"}">${icon(r.job === "special" ? "star" : r.job, r.job)}<div><b>${jobs[r.job]}　${8 * 8 ** r.gen} 人</b><small>${!r.up ? "故障" : power.dark ? "停電" : !power.running.has(r.id) ? "電力または冷却能力が不足しています" : !r.seen ? "確認中" : `毎秒 ${n0(net.rackRate(r))} 件・待ち ${n0(r.q)}`}</small></div>${r.gen < 5 ? buy(net, "rack:" + r.id, "8倍" + (net.feedFor(t.id, 4 * 2 ** r.gen).parts.length ? "（電気不足）" : ""), net.rackPrice(r.gen + 1)) : ""}${power.limit && i ? act("first:" + r.id, "優先", "small") : ""}${dc.racks.filter((v) => v.job === r.job).length > 1 ? `<button data-do="unrack:${r.id}" class="small" aria-label="撤去">${icon("x")}</button>` : ""}</li>`;
      }).join("")}</ol>
      ${dc.racks.length < World.DC_SLOTS ? `<div class="row3">${(t.id ? ["toy", "game"] : ["toy", "game", "special"]).map((job) => buy(net, "add:" + job, "＋" + jobs[job], net.rackPrice(Math.max(0, ...dc.racks.filter((r) => r.job === job).map((r) => r.gen))))).join("")}</div>` : ""}
      <div class="line2"><span>振り分け方</span>${[["least", "待ちが少ない順"], ["turn", "順番"]].map(([id, label]) => `<button data-do="policy:${id}" aria-pressed="${dc.policy === id}">${label}</button>`).join("")}</div>
      <h3>電気と冷却</h3>
      <ol class="chain">
        <li><div><b>受電</b><small>${power.total > power.grid ? "足りない" : "余裕あり"}</small></div><span>${power.total} / ${power.grid} kW</span>${meter(power.total / power.grid)}${buy(net, "power:grid", "2倍", net.partPrice(t.id, "grid"), power.limit === "grid" || power.limit === "both" ? "primary" : "")}</li>
        <li><div><b>冷却</b><small>${power.total > power.cool ? "足りない" : "余裕あり"}</small></div><span>${power.total} / ${power.cool} kW</span>${meter(power.total / power.cool)}${buy(net, "power:cool", "2倍", net.partPrice(t.id, "cool"), power.limit === "cool" || power.limit === "both" ? "primary" : "")}</li>
        <li><div><b>UPS</b><small>${dark ? `停電中：あと ${Math.ceil(dc.battery)} 秒` : `停電しても ${dc.ups} 秒間動きます`}</small></div><span>${Math.ceil(dc.battery)} 秒</span>${meter(dc.battery / dc.ups, dc.battery < 10 ? "bad" : "")}${buy(net, "power:ups", "+30秒", net.partPrice(t.id, "ups"))}</li>
        <li><div><b>発電機</b><small>${dark ? (dc.start >= dc.gen ? `運転中：燃料あと ${Math.ceil(dc.tank)} 秒` : `起動まであと ${Math.ceil(dc.gen - dc.start)} 秒`) : `${dc.gen} 秒で起動`}</small></div><span>${dc.gen <= dc.ups ? "停電中も稼働" : `${dc.gen - dc.ups} 秒の空白`}</span>${dc.gen > 10 ? buy(net, "power:gen", "起動を速く", net.partPrice(t.id, "gen")) : ""}</li>
      </ol>${store}`;
  }

  // ---- one line, one station
  function line(net, sel) {
    const l = net.lines.get(sel.line), state = lineState(net, l), up = loadOf(net, l), cap = net.lineCapacity(l), cost = net.tierPrice(l);
    const ship = net.s.ships.find((v) => v.job?.line === l.id);
    const shared = net.shares(l), auto = l.weight === null;
    const phase = { move: "移動中", find: "故障箇所の調査", splice: "引き揚げて接続", test: "試験", lay: "敷設中" };
    const hit = l.cut ? net.behind(l) : null;
    return head(l.kind === "sat" ? "satellite" : l.kind === "sea" ? "anchor" : "cable", net.nameOf(l.a) + " — " + net.nameOf(l.b), kinds[l.kind]) +
      (state ? `<p class="why ${["lay", "test", "wait"].includes(l.phase) ? "" : "bad"}">${icon(l.cut ? "circle-alert" : "timer")}<span>${l.cut ? l.cut.why + "で線が切れました" : state}${ship ? "　船 " + ship.id + "：" + phase[ship.job.phase] : l.cut?.call ? "　船の順番待ちです" : ""}</span></p>` : "") +
      (hit ? `<p class="note">${hit.lost.length ? `届かない町：${hit.lost.map((t) => net.towns[t].name).join("、")}（${n0(hit.homes)} 世帯）` : "別の経路で迂回中です。すべての町に届きます"}</p>` : "") +
      (l.cut && !l.cut.call ? buy(net, "repair:" + l.id, `修理船を出す　約 ${Math.ceil(Object.values(net.repairHours(l, net.s.ships[0])).reduce((a, b) => a + b) / net.pace)} 秒`, net.repairPrice(l), "primary wide") : "") +
      `<div class="facts">${fact("長さ", n0(l.km) + " km")}${fact("片道", ms(net.lineDelay(l)))}${fact("容量", bits(cap))}${fact("使用率", pct(up))}${l.kind === "sea" ? fact("中継器", l.repeaters ? l.repeaters + " 台" : "なし") + fact("給電", l.repeaters ? (net.fed(l) ? "足りている" : "不足") : "いらない") : ""}${l.kind === "sat" ? fact("継続費", "毎秒 " + P(World.ORBIT[l.orbit].fee * (l.tier + 1))) : ""}</div>${meter(up)}` +
      (cost ? buy(net, "wide:" + l.id, `${bits(l.kind === "sea" ? World.SEA[l.tier + 1] : l.kind === "sat" ? World.ORBIT[l.orbit].tiers[l.tier + 1] : World.LAND[l.tier + 1])} に増強`, cost, up > 0.8 ? "primary" : "") : "") +
      `<div class="line2"><span>OSPF コスト<small>${auto ? "帯域から自動設定" : "手動で設定"}</small></span><button data-do="cost:${l.id}/-" aria-label="下げる">−</button><b>${net.weight(l)}</b><button data-do="cost:${l.id}/+" aria-label="上げる">＋</button>${auto ? "" : act("cost:" + l.id + "/auto", "自動")}</div>` +
      (l.kind === "sea" && l.phase === "up" && !l.cut ? act("branch:" + l.id, "途中に分岐装置（BU）を入れる", "wide") : "") +
      (shared.length ? `<h3>同時に断線するおそれがあります</h3>${shared.slice(0, 4).map((v) => `<button class="item bad" data-do="line:${v.id}">${icon("circle-alert")}<span><b>${net.nameOf(net.lines.get(v.id).a)} — ${net.nameOf(net.lines.get(v.id).b)}</b><small>${v.why}</small></span></button>`).join("")}` : "") +
      `<div class="go">${act("off:" + l.id, l.off ? "回線を再開する" : "試しに止める")}${sel.ending ? act("unline:" + l.id, "撤去を確定　" + refund(Math.floor(l.cost * 0.4)), "danger") : act("ending", "撤去…")}</div>`;
  }
  // A beach, before anything stands on it.
  function shore(net, sel) {
    const v = sel.plan, t = net.towns[v.town], near = v.same.map((id) => net.nameOf("c" + id));
    const row = (name, value, note, bad) => `<li><div><b>${name}</b><small>${note}</small></div><span class="${bad ? "bad" : ""}">${value}</span></li>`;
    return head("anchor", t.name + "の海岸", "陸揚局の候補地") +
      `<ol class="chain">${row("海底の傾き", v.slope > World.STEEP ? "急" : "なだらか", "急な斜面ではケーブルが滑りやすくなります", v.slope > World.STEEP)}
      ${row("船の航路", v.lane ? "多い" : "少ない", "船の錨（いかり）がケーブルに引っかかることがあります", v.lane)}
      ${row("都市まで", n0(v.km) + " km", t.name + "まで陸上回線を延ばす", v.km > 300)}
      ${row("地震", v.quake ? "起きやすい" : "少ない", "海底ケーブルが切れる原因", v.quake)}
      ${row("同じ災害の影響を受ける局", near.length ? near.length + " 局" : "なし", near.length ? near.join("、") : "すでにある局から 330km 以上離れています", near.length)}</ol>
      <div class="go">${buy(net, "site", "ここに建てる", v.price, "primary", !!v.error)}</div>`;
  }
  function station(net, sel) {
    const c = net.stations.get(sel.id), node = "c" + c.id, all = net.s.lines.filter((l) => l.a === node || l.b === node), sea = all.filter((l) => l.kind === "sea"), land = all.filter((l) => l.kind === "land");
    const inside = sea.reduce((a, l) => a + net.lineCapacity(l), 0), out = land.reduce((a, l) => a + net.lineCapacity(l), 0);
    return head("anchor", net.nameOf(node), "海底ケーブルの陸揚げ地点です。AS 番号はありません") +
      (c.up ? "" : `<p class="why bad">${icon("circle-alert")}<span>機器が停止しています。あと約 ${Math.ceil((c.back - net.s.clock) / net.pace)} 秒で直ります</span></p>`) +
      (sea.length && !land.length ? `<p class="why bad">${icon("circle-alert")}<span>町につながる陸上回線がありません</span></p>` : "") +
      `<ol class="chain"><li><div><b>光海底端局装置（SLTE）</b><small>海側の光信号</small></div><span>${sea.length ? bits(inside) : "未接続"}</span></li>
      <li><div><b>給電装置（PFE）</b><small>${c.feed ? `海底の中継器 ${n0(c.feed * 5000)} km ぶん` : "中継器がある回線に必要です"}</small></div><span>${c.feed ? (c.power ? "給電中" : "停止") : "—"}</span>${c.feed ? act("feed:" + c.id, c.power ? "止めてみる" : "再開", "small") : ""}</li>
      <li><div><b>陸側の線</b><small>${net.towns[c.town].name}の PoP へ</small></div><span class="${land.length && out < inside ? "bad" : ""}">${land.length ? bits(out) : "なし"}</span></li></ol>` +
      (land.length && out < inside ? `<p class="note">町に送れる量は最大 ${bits(out)} です。海底ケーブルだけを増強しても上限は変わりません</p>` : "") +
      all.map((l) => lineRow(net, l, node)).join("") + (land.length || !net.pop(c.town) ? "" : buy(net, "haul:" + c.id, net.towns[c.town].name + "と陸上回線でつなぐ", net.planLand("p" + c.town, node, null, 1).price, "primary")) +
      `<p class="note">ここから海の向こうの陸揚局までドラッグして、海底ケーブルを引こう</p>` + (all.length ? "" : act("unstation:" + c.id, "撤去　" + refund(Math.floor(c.cost * 0.4)), "link"));
  }
  function unit(net, sel) {
    const node = "b" + sel.id;
    return head("split", "海中分岐装置（BU）", "本線から支線を出す") + net.s.lines.filter((l) => l.a === node || l.b === node).map((l) => lineRow(net, l)).join("") + `<p class="note">ここから陸揚局までドラッグして、支線を引こう。支線が止まっても本線は動きます</p>`;
  }
  function bundle(net, sel) {
    return head("cable", sel.name, sel.ids.length + " 本の線をまとめて表示") + sel.ids.map((id) => net.lines.get(id)).filter(Boolean).map((l) => lineRow(net, l)).join("");
  }
  function country(net, sel) {
    const c = net.earth.countries[sel.c], towns = c.towns.map((t) => net.towns[t]), all = towns.reduce((a, t) => a + t.households, 0), on = towns.reduce((a, t) => a + net.connected(t.id), 0);
    const rate = towns.reduce((a, t) => a + (net.s.rate[t.id] || 0), 0);
    const choice = c.id ? net.choices(c.capital) : [];
    return head("globe", c.name, (c.id ? net.asName("n" + c.id) + "・" : "") + "現地 " + local(net, towns[0])) +
      `<div class="reach"><b>${n0(on)}<small> / ${n0(all)} 世帯</small></b>${meter(on / all, on === all ? "full" : "")}</div>
      <div class="facts">${fact("配送", Units.pps(rate))}${fact("本番のピーク", "こちらの " + time(21 - c.zone + net.earth.countries[0].zone))}</div>` +
      (c.id && on < all && !choice.some((v) => v.done) ? road(net, c.capital, choice, sel.way) : "") +
      `<h3>町</h3>${towns.map((t) => townRow(net, t)).join("")}`;
  }
  const townRow = (net, t) => {
    const on = net.connected(t.id);
    return `<button class="item ${on === t.households ? "" : "bad"}" data-do="town:${t.id}">${icon(on === t.households ? "circle-check" : "circle-alert")}<span><b>${t.name}</b><small>${n0(t.households)} 世帯</small></span><em>${on === t.households ? "開通" : n0(on) + "/" + n0(t.households)}</em></button>`;
  };
  function left(net) {
    const c = net.coverage(), rest = net.towns.filter((t) => net.connected(t.id) < t.households);
    const front = new Map(net.frontier(60).map((f, i) => [f.t, i]));
    rest.sort((a, b) => (front.get(a.id) ?? 99) - (front.get(b.id) ?? 99));
    return head("earth", "世界の普及率　" + share(c.rate), `開通した町 ${c.open} / ${c.towns}・${n0(c.on)} / ${n0(c.all)} 世帯`) + meter(c.rate, "full") +
      (rest.length ? `<h3>まだ届いていない町</h3>${rest.slice(0, 40).map((t) => townRow(net, t)).join("")}` : `<p class="why ok">${icon("circle-check")}<span>世界じゅうに届くようになりました！</span></p>${act("eve", "世界同時配送へ", "primary wide")}`);
  }
  // 99.99% is not everybody. Only the last family makes it 100%.
  const share = (rate) => (rate >= 1 ? "100%" : rate > 0.999 ? "99.9%" : rate < 0.001 ? "0.1%" : (Math.floor(rate * 1000) / 10).toFixed(1) + "%");
  function house(net, sel) {
    const t = net.towns[sel.t], seats = net.seats(t.id), i = sel.house, ok = (v) => (v ? "ok" : "bad"), on = net.connected(t.id);
    const from = (i - 1) * sel.each + 1, name = t.name + "　" + (sel.each > 1 ? `${n0(from)}〜${n0(i * sel.each)} 番の家` : i + " 番の家");
    const last = i * sel.each, reach = net.reachable(t.id), near = t.id === 0 && last > on && on < t.households && seats && Math.min(seats.pon, seats.bng) >= t.households;
    const row = (good, label, note) => `<li class="${ok(good)}">${icon(good ? "check" : "x")}<span>${label}</span><b>${note}</b></li>`;
    return head("house", name, sel.each > 1 ? `屋根1つが ${sel.each} 世帯を表します` : "") + `<ol class="checks">` +
      (seats ? row(last <= seats.pon, "光の線（ONU → スプリッタ）", last <= seats.pon ? `PON ${Math.ceil(last / World.SPLIT[net.pop(t.id).split])} 口目` : "接続口に空きがありません") + row(last <= seats.bng, "加入者枠（BNG）", last <= seats.bng ? "契約あり" : "満員")
        : row(on >= last, "この国の ISP の回線", on >= last ? "加入済み" : "つながらない")) +
      row(reach, "サンタまでの往復", reach ? "届く" : "経路なし") + `</ol>` + (near ? `<p class="why bad"><span>町の中で線がつながっていません</span>${act("near", "家を見にいく")}</p>` : last > on ? act("town:" + t.id, "町の設備を直す", "primary") : "");
  }

  // ---- a cable at sea, before it is ordered
  function draft(net, d) {
    const seg = (cmd, list, now) => `<div class="picks">${list.map(([id, label, note]) => `<button data-do="${cmd}:${id}" aria-pressed="${id === now}"><b>${label}</b>${note ? `<small>${note}</small>` : ""}</button>`).join("")}</div>`;
    const r = d.risk || { lane: 0, fish: 0, quake: 0, steep: 0 };
    const danger = [["地震域", r.quake], ["航路", r.lane], ["漁場", r.fish], ["急な斜面", r.steep]].filter(([, km]) => km > 1);
    return head("anchor", "海底ケーブル", net.nameOf(d.a) + " — " + net.nameOf(d.b)) +
      `<h3>航路</h3>${seg("course", [["short", "最短"], ["safe", "危険をよける"], ["hand", "自分で曲げる", "点を動かす"]], d.course)}
      <h3>ファイバー</h3>${seg("pairs", [[2, "2 ペア", "最大 " + bits(World.SEA[3]) + " まで増強可能"], [4, "4 ペア", "最大 " + bits(World.SEA[4]) + " まで増強可能"]], d.pairs)}
      <h3>はじめの容量</h3>${seg("tier", World.SEA.slice(0, d.pairs > 2 ? 4 : 3).map((v, i) => [i, bits(v)]), d.tier)}
      <div class="facts">${fact("長さ", n0(d.km) + " km")}${fact("片道", ms(d.ms))}${fact("中継器", d.repeaters ? d.repeaters + " 台" : "いらない")}${fact("工事", "約 " + Math.ceil(d.hours / net.pace) + " 秒")}${fact("維持費", "毎秒 " + P(d.upkeep || 0))}</div>
      <p class="note">${danger.length ? "通る場所　" + danger.map(([n, km]) => n + " " + n0(km) + " km").join("、") : "危ない場所を通りません"}</p>
      <div class="sum">${fact("ケーブル", P(d.parts?.cable))}${d.parts?.repeater ? fact("中継器", P(d.parts.repeater)) : ""}${d.parts?.feed ? fact("給電装置", P(d.parts.feed)) : ""}</div>
      ${d.error ? `<p class="why bad">${icon("circle-alert")}<span>${d.error}</span></p>` : ""}
      <div class="go">${act("undraft", "やめる")}${buy(net, "order", "発注する", d.price, "primary", !!d.error)}</div>`;
  }

  // ---- what the company has learned
  function study(net, town) {
    const isp = net.s.isp;
    return head("flask-conical", "通信事業", "研究") + `<ol class="study"><li class="${isp ? "done" : "open"}">${icon("route")}<div><b>ISPになる</b><small>${town}</small></div>${isp ? `<em>${icon("check")}</em>` : act("isp", "研究へ", "primary")}</li>
      ${net.gates().map((g) => `<li class="${g.done ? "done" : g.open ? "open" : "locked"}">${icon({ bulk: "network", auto: "auto", bgp: "globe", xgs: "ethernet-port", ship: "ship" }[g.id])}<div><b>${g.name}</b><small>${g.text}</small>${g.done ? "" : `${g.need.map((n) => `<small class="need ${n.ok ? "ok" : ""}">${icon(n.ok ? "check" : "lock")}${n.text}${n.ok ? "" : `　${n0(n.now)} / ${n0(n.goal)}`}</small>`).join("")}${g.why ? `<small class="pain">${g.why}</small>` : ""}`}</div>${g.done ? `<em>${icon("check")}</em>` : buy(net, "learn:" + g.id, "", g.price, g.open ? "primary" : "", !g.open && !net.free)}</li>`).join("")}</ol>`;
  }

  // ---- Christmas Eve
  // Strong enough for the peak, and no big region on a single cable.
  function steady(net) {
    const w = net.detour();
    return !net.prepare().some((v) => !v.stuck) && (!w || (!!w.weak && w.weak.homes <= World.SMALL));
  }
  // What tonight would break, and one button for all of it.
  function prepare(net) {
    if (!net.coverage().full) return "";
    const list = net.prepare().filter((v) => !v.stuck), sum = list.reduce((a, v) => a + v.price, 0), way = net.detour();
    const kin = way?.weak?.lost.map((t) => net.towns[t]) || [], step = way?.steps.find((v) => !v.done), busy = way?.steps.find((v) => v.busy);
    const small = list.length || (way?.weak && way.weak.homes <= World.SMALL), left = way?.steps.filter((v) => !v.done) || [], rest = left.reduce((a, v) => a + v.price, 0);
    return `<h3>夜への備え</h3>` +
      (list.length
        ? `<ul class="gear">${list.slice(0, 5).map((v) => `<li><span>${v.text}</span><small>${v.id.includes(":") ? `${n0(v.have)} → ${n0(v.need)} 件/秒${v.late > 5 ? `・いま ${n0(v.late)} 秒待ち` : ""}` : v.id[0] === "u" ? `UPS の持続時間は ${v.have} 秒です（発電機の起動には ${v.need} 秒必要）` : wide(v.have) + " → " + wide(v.need)}</small>${buy(net, "gear:" + v.id, "増設", v.first)}</li>`).join("")}</ul>
          <div class="go">${act("gears", `${list.length} か所をまとめて増設`, "primary", !list.some((v) => net.can(v.first)))}</div><p class="note">全部で ${P(sum)}。${sum > net.s.money ? "予算の範囲内で、不足の大きい順に増設します" : ""}</p>`
        : `<p class="why ok">${icon("check")}21時のピークにも対応できる見込みです</p>`) +
      (!way ? `<p class="why ok">${icon("check")}ケーブルが1本切れても、すべての家に届きます</p>`
        : `<p class="why">${icon("anchor")}<span>${way.weak?.thin ? `${kin[0].name}は衛星回線しかなく、ピーク時に容量が足りません` : way.weak ? `${kin[0].name}${kin.length > 1 ? `など ${kin.length} 拠点` : ""} は、${way.weak.node.line ? "ケーブル1本" : "陸揚局1か所"} が止まると届かなくなります` : step ? `${net.towns[way.at].name}への2本目の道をつくっています` : "2本目の経路を工事中です。完成すると、1本切れても届きます"}</span></p>
          <div class="go">${step && left.length > 1 ? buy(net, "detours", way.weak ? "2本目の経路を作る" : `残り ${left.length} 工程をまとめて`, rest, small ? "" : "primary", !!step.error) : ""}${step ? buy(net, "detour", step.text, step.price, small || (left.length > 1 && net.can(rest)) ? "" : "primary", !!step.error) : ""}</div>${!step && busy ? `<p class="why">${icon("timer")}海底ケーブルを敷設中です</p>` : ""}`);
  }
  function eve(net, sel, compare) {
    const c = net.coverage(), list = net.forecast(), size = Math.max(...list.map((g) => g.peak)), short = list.reduce((a, g) => a + g.short, 0);
    const cables = net.s.lines.filter((l) => l.kind === "sea" && l.phase === "up");
    const ready = c.full;
    const compared = compare?.done
      ? `<table class="versus"><tr><th></th><th>配らない</th><th>先に配る</th></tr>${[["期限内", (r) => rate(r.ok, r.total)], ["間に合わない", (r) => n0(r.missed) + " 件"], ["海をわたる量", (r) => n0(r.sea / 1000) + " Tbit"], ["混雑箇所", (r) => r.top], ["最高 PPS", (r) => Units.pps(r.peak)]].map(([label, f]) => `<tr><th>${label}</th>${compare.list.map((r) => `<td>${f(r)}</td>`).join("")}</tr>`).join("")}</table>`
      : compare ? `<div class="reach"><small>2つの夜をくらべています</small>${meter(compare.k, "full")}</div>` : "";
    return head("moon", "世界同時配送", "夜が地球を一周する間に、1世帯あたり8個ずつ届けよう") +
      (ready ? "" : `<p class="why">${icon("lock")}<span>本番は普及率が 100% になってから始めます（いま ${share(c.rate)}）</span></p>`) +
      `${prepare(net)}
      <div class="go start">${act("begin", "本番をはじめる", ready && steady(net) ? "primary" : "", !ready)}${act("rehearse", "予行演習")}</div>
      <h3>夜が来る順</h3><ol class="nights">${list.map((g) => `<li class="${g.short ? "bad" : ""}"><b>${g.name}</b><small>現地 ${time(g.local)}・21時まで ${Math.round(g.until)} 時間</small><i class="twin"><i style="width:${Math.max(2, Math.sqrt(g.peak / size) * 100)}%"></i></i><em>${g.room === 0 ? "道がない" : g.short ? `毎秒 ${n0(g.short)} 件足りません` : "足りる見込み"}</em></li>`).join("")}</ol>
      ${short ? `<p class="note">21時のピークに回線や契約の容量が足りない国があります。国名を押して確認しましょう</p>` : ""}
      <h3>障害を試す</h3><p class="note">世界のコピーで試します。本編には影響しません</p>
      <div class="row3">${[["anchor", "錨で断線", cables.length], ["station", "陸揚局の停止", cables.length], ["quake", "海底地震", cables.length], ["blackout", "停電", 1], ["server", "サンタの故障", 1]].map(([id, label, ok]) => act("test:" + id, label, "", !ok)).join("")}</div>
      ${Object.keys(net.s.caches).length && abroad(net) ? `<h3>設計図を先に配ると？</h3>${compared || act("compare", "同じ夜を2回ためす")}` : ""}`;
  }
  const rate = (ok, total) => (total ? (Math.floor((ok / total) * 10000) / 100).toFixed(2) + "%" : "—");
  const causes = { route: "経路が見つからなかった", make: "製作の遅れ", line: "回線の混雑", late: "期限を過ぎてから到着" };
  function result(net) {
    const e = net.s.event, all = e.total, clear = e.clear;
    const worst = Object.entries(e.lost).sort((a, b) => b[1] - a[1]).slice(0, 5), most = Math.max(1, ...Object.values(e.why));
    return `<div class="dawnSky">${icon(clear ? "earth" : "sun")}</div><small class="kicker">${net.s.practice ? "予行演習の結果" : "12月25日の朝"}</small>
      <h2 id="modal-title">${clear ? (net.s.practice ? "この調子なら本番もクリアできそうです！" : "世界中へのクリスマス配送、成功！") : "期限内の配達率が目標に届きませんでした"}</h2>
      <div class="rank" data-rank="${clear ? "S" : "B"}"><b>${rate(e.ok, all)}</b><p>期限内　${n0(e.ok)} / ${n0(all)} 件<br>99% 以上でクリア</p></div>
      <div class="tally"><span>${icon("giftfull")}<b>${Units.pps(e.peak)}</b><small>最高配送速度</small></span><span>${icon("earth")}<b>${share(e.cover.rate)}</b><small>普及率</small></span><span>${icon("network")}<b>${e.cover.open}/${e.cover.towns}</b><small>開通した町</small></span><span>${icon("anchor")}<b>${n0(e.bytes.sea / 1000)}T</b><small>海底回線の通信量</small></span></div>
      ${e.missed ? `<div class="causes"><h3>間に合わなかった理由</h3>${Object.entries(e.why).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<div><span>${causes[id]}</span>${meter(n / most, "bad")}<b>${n0(n)}</b></div>`).join("")}${e.top ? `<p>最も混雑した場所　${net.spotName(e.top.id)}（${pct(e.top.v)}）</p>` : ""}</div>
      <div class="lostTowns">${worst.map(([t, n]) => `<button data-do="result:${t}">${net.towns[t].name}<small>−${n0(n)}</small></button>`).join("")}</div>` : ""}
      <div class="choices"><button data-do="result" class="primary continue">${clear && !net.s.practice ? "このまま運営を続ける" : net.s.practice ? "本編にもどる" : "改善して再挑戦"}</button></div>`;
  }

  // ---- one letter there, one present back
  function probe(net, sel) {
    const t = sel.t, d = net.diagnose(t), r = d.route;
    if (!sel.probe) return act("probe", icon("route") + "配送テスト", "test");
    if (!r) return `<p class="why bad">${d.text}</p>`;
    const hop = (n) => (n[0] === "f" ? net.towns[Number(n.slice(1))].name + "（相手の網）" : net.nameOf(n));
    const way = (path, label, from) => path
      ? `<div class="way"><b>${label}</b><small>${path.as.map(World.asn).join(" → ")}</small><ol>${path.nodes.map((n) => `<li>${hop(n)}</li>`).join("")}</ol><em>${n0(path.km)} km・${ms(path.ms)}</em></div>`
      : `<div class="way bad"><b>${label}</b><small>${from}</small></div>`;
    return `<section class="probe"><h3>配送テスト　${net.towns[d.dc].name}のサンタまで</h3>${way(r.fwd, "手紙", "相手にこちらの宛先が伝わっていません")}${way(r.back, "プレゼント", "帰り道の広告がありません")}
      <p class="why ${r.ok ? (d.code === "ok" ? "ok" : "warm") : "bad"}"><span>${r.ok && d.code === "ok" ? `往復 ${ms(r.fwd.ms + r.back.ms)}` : d.text}</span></p>${waiting(net, t)}</section>`;
  }
  function waiting(net, t) {
    const w = net.pending(t);
    return `<div class="facts">${fact("道をさがす", n0(w.route))}${fact("製作待ち", n0(w.make))}${fact("回線の順番待ちです", n0(w.line))}${fact("配送中", n0(w.fly))}</div>`;
  }
  return { steady, town, line, shore, station, unit, bundle, country, left, house, draft, study, eve, deal, result, share, time, pct, lineState, rate };
})();
