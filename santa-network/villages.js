"use strict";
// Both the live map and the atlas project the *same* surveyed rooftops.
// All geometry here is in map units, including the footprint of the rivals.
const Villages = (() => {
  const W = Network.AREA_W, H = Network.AREA_H;
  const panel = $("settlement"), layer = $("villages");
  let selected = null, session = null, confirm = null, quoting = false, stamp = "", report = "";
  const pointOf = (a) => a.x.toFixed(1) + " " + a.y.toFixed(1);
  const grid = (a) => [(a.x - 600) / W, (a.y - 400) / H];
  const footprint = (g) => {
    const { market } = g;
    if (market.visibleAt === g.s.regions + "/" + market.phase) return market.visible;
    const rim = market.frontier(), cells = new Set([...g.s.plots, ...rim]);
    for (const tile of rim) for (const v of Network.adjacent(tile)) cells.add(v);
    for (const f of market.companies()) for (const v of f.tiles) cells.add(v);
    market.visibleAt = g.s.regions + "/" + market.phase;
    return (market.visible = [...cells].map((id) => ({ ...Network.region(id), tile: id,
      owned: g.s.plots.includes(id), edge: rim.includes(id) })));
  };
  const onMap = (g, p) => {
    const tile = Network.tileAt(Math.round((p.x - 600) / W), Math.round((p.y - 400) / H));
    return footprint(g).find((v) => v.tile === tile);
  };
  // Snow sits on one plane of the roof. The bright front, shaded side
  // and cast shadow remain separate at street level. Group by ink colour.
  function buildings(v, at) {
    let shadows = "", walls = "", sides = "", snow = "", doors = "", road = "";
    const roofs = ["", "", ""], size = v.households;
    const homes = v.roofs.slice(0, size < 64 ? 12 : size < 256 ? 28 : 54);
    for (let i = 0; i < homes.length; i++) {
      const p = at(homes[i]), high = size >= 256 && i % 5 <= 1 ? 12 + 4 * (i % 3) : 0;
      const x = Math.round(p.x), y = Math.round(p.y);
      shadows += `M${x-10} ${y+6}l16 -11 17 9 -15 9 -18 -5Z`;
      walls += `M${x-9} ${y+5}v-${11+high}h13v${11+high}l-7 3Z`;
      sides += `M${x+4} ${y+5}l7 -4v-${11+high}l-7 3Z`;
      roofs[(i+v.tile)%3] += `M${x-12} ${y-4-high}l10 -10 14 4 -8 10Z`;
      snow += `M${x-11} ${y-5-high}l9 -9 14 4 -6 1 -7 -1 -5 6Z`;
      doors += `M${x-6} ${y+5}v-6l4 1v6Z`;
      for(let j=0;j<high;j+=6) doors+=`M${x-6} ${y-4-j}v-3l6 1v3Z`;
    }
    const c = v.first, a = v.lane, span = Math.min(204, 64 + size);
    for (const d of [1,-1]) {
      road += "M"+pointOf(at(c));
      for (let i=14;i<span;i+=14) {
        const p = { x: c.x + d * i * Math.cos(a), y: c.y + d * i * Math.sin(a) };
        if (Math.abs(p.x - v.area.x) > 490 || Math.abs(p.y - v.area.y) > 350 || v.country.wet(p, 8)) break;
        road += "L"+pointOf(at(p));
      }
    }
    const colors = v.firm && !v.firm.acquired ? [v.firm.color, "#66758d", "#ac7d77"] : ["#568579","#a56b58","#52718a"];
    const path = (d, fill) => d ? `<path fill="${fill}" d="${d}"/>` : "";
    return `<path d="${road}" fill="none" stroke="#c3cfc9" stroke-width="19" stroke-linecap="round"/>
      <path d="${road}" fill="none" stroke="#fffcf2" stroke-width="12" stroke-linecap="round"/>` +
      path(shadows,"#49657940") + path(walls,"#fff9e8") + path(sides,"#8ea3aa") +
      roofs.map((d,i)=>path(d,colors[i])).join("") + path(snow,"#ffffff") + path(doors,"#496174");
  }
  function draw(b) {
    const g = b.g, market = g.market;
    const show = Object.keys(market.data.peers).length > 0 || b.zoom < 0.74 || g.s.regions > 1 || (b.manual && b.scale < 0.68);
    layer.style.display = show ? "" : "none";
    b.svg.classList.toggle("villageNames", show && b.scale <= 0.50);
    if (!show) return;
    const at = (v) => b.local(v);
    const key = [b.tall, g.revision, market.phase, g.s.regions].join("/");
    layer.style.setProperty("--pin", clamp(1 / b.scale, 0.8, 8.5));
    layer.classList.toggle("closeUp", b.scale > 0.50 && g.s.regions > 1);
    layer.classList.toggle("wideArea", b.scale < 0.18);
    layer.classList.toggle("tinyArea", b.scale < (b.tall ? 0.136 : 0.108));
    if (session === g && stamp === key) return;
    session = g;
    stamp = key;
    const all = footprint(g);
    let relief = "", terrain = "", wires = "", offices = "", blocks = "", signs = "";
    for (const a of all) {
      const v = market.view(a.tile), p = at(a), center = at(v.first);
      const color = a.owned ? "#087264" : v.firm?.color || "#507683";
      const w = b.tall ? H : W, h = b.tall ? W : H;
      if (!a.owned) {
        for (const hill of v.hills) relief += Ground.mountain(g.country, hill, at);
        terrain += `<rect x="${p.x-w/2}" y="${p.y-h/2}" width="${w}" height="${h}" fill="${color}" fill-opacity="${v.firm ? .085 : .028}" stroke="${color}" stroke-dasharray="11 10" stroke-opacity=".42" stroke-width="2"/>`;
      }
      if (!a.owned || v.tier || (v.firm && !v.firm.acquired)) {
        blocks += `<g class="hamlet ${a.owned?"established":""}" data-village="${a.tile}">${buildings(v, at)}</g>`;
      }
      if (v.firm && !v.firm.acquired) {
        const office = at(v.office), line = (t) => "M" + pointOf(office)+"L"+pointOf(at(t));
        const trunk = Network.adjacent(a.tile).filter((tile) => tile < a.tile && v.firm.tiles.includes(tile))
          .map((tile) => line(market.survey(tile).office)).join("");
        wires += `<path d="${trunk}" stroke="#fff" stroke-width="11"/><path d="${trunk}" stroke="${color}" stroke-width="6"/>
          <path d="${line(v.terminal)}L${pointOf(center)}" stroke="${color}" stroke-width="4" stroke-dasharray="11 6"/>`;
        offices += `<rect x="${office.x-13}" y="${office.y-13}" width="26" height="26" rx="6" fill="${color}" stroke="white" stroke-width="4"/>`;
      }
      // Active nodes remain the input targets. The small name flag sits just
      // inside the upper boundary and never intercepts a wire drag.
      const where = a.owned ? {x:p.x, y:p.y-h*.38} : center;
      const label = a.owned ? plotName(a.tile) + "　" + v.local + " 戸" :
        v.firm ? v.firm.name + "　" + v.households + " 戸" : plotName(a.tile) + "　" + v.households + " 戸";
      signs += `<g class="villageFlag ${a.owned?"served":a.edge?"next":"distant"}" transform="${tr(where)}" data-village="${a.tile}" role="button" tabindex="0" aria-label="${plotName(a.tile)} ${v.sizeName}の需要 ${v.households}世帯 ${v.firm?.name||""}" color="${color}">
        <g class="nameplate"><path d="M0 0V-23" stroke="currentColor" stroke-width="1.75"/><circle r="4.5" fill="currentColor" stroke="white" stroke-width="1.5"/>
        <g class="fullName"><rect x="-57" y="-39" width="114" height="24" rx="4" fill="#fffef9" stroke="currentColor" stroke-width="1.3"/>
        <text y="-23" text-anchor="middle" font-size="11.5" font-weight="750" fill="currentColor">${label}</text></g>
        <g class="briefName"><rect x="-23" y="-38" width="46" height="23" rx="4" fill="#fffef9" stroke="currentColor" stroke-width="1.3"/>
        <text y="-22" text-anchor="middle" font-size="12" font-weight="750" fill="currentColor">${a.owned ? v.index + 1 : v.firm?.name || "+" + v.households}</text></g>
        </g></g>`;
    }
    // These circuits terminate at a rival's office. They belong to the
    // rival and cannot be moved or sold by editing a player-owned wire.
    for (const f of market.census().firms) {
      if (!f.circuit) continue;
      const { ix, office, tile } = f.circuit;
      const path = "M" + pointOf(at(ix)) + "L" + pointOf(at(office));
      wires += `<g class="interconnect" data-peer="${f.id}" data-village="${tile}">
        <title>${f.name} ↔ IX ${ix.id}　${f.live ? amount(f.visitors) + " 世帯" : "回線停止中"}</title>
        <path d="${path}" stroke="white" stroke-width="5" vector-effect="non-scaling-stroke"/>
        <path d="${path}" stroke="${f.live ? f.color : "#787f82"}" vector-effect="non-scaling-stroke" stroke-width="3" ${f.live ? "" : 'stroke-dasharray="13 10"'}/>
        <path d="${path}" stroke="transparent" vector-effect="non-scaling-stroke" stroke-width="11"/></g>`;
    }
    layer.innerHTML = terrain + relief + '<g fill="none" stroke-linejoin="round" opacity=".78">' + wires + '</g>' + blocks + offices + signs;
  }
  function close() {
    if (selected === null) return false;
    selected = confirm = null;
    quoting = false;
    panel.hidden = true;
    panel.replaceChildren();
    report = "";
    document.body.classList.remove("viewVillage");
    return true;
  }
  function select(tile) {
    if (!Number.isSafeInteger(tile) || !footprint(game).some((a) => a.tile === tile)) return;
    setTool("select");
    selected = tile;
    document.body.classList.add("viewVillage");
    panel.hidden = false;
    confirm = null;
    quoting = false;
    paint();
  }
  const amount = (n) => Number(n).toLocaleString("ja-JP");
  const fact = (name,value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
  const charge = (q) => s.sandbox ? "無料" : Units.yen(q.price);
  function order(name,label,q) {
    const reasons = [...q.reasons];
    if (q.short) reasons.push("あと " + Units.yen(q.short));
    return `<div class="localBid">
      <button data-local="${name}" ${q.ok ? "" : "disabled"}><span>${label}</span><b>${charge(q)}</b></button>
      ${reasons.length ? `<p>${reasons.join(" ・ ")}</p>` : ""}</div>`;
  }
  function quotation(f, c) {
    const q = game.market.peering(f.id);
    const { pop, ix, shared, repair, added = 0, credit = 0 } = q;
    const origin = pop ? "PoP " + pop.id : "自社 PoP";
    const border = s.plots.find((tile) => game.market.border(f, tile));
    const local = pop ? townName(pop.region) : border !== undefined ? plotName(border) + " など" : "隣の町に進出";
    const end = game.market.nearest(f, ix || q.spot || pop || Network.region(selected));
    const route = (glyph, title, where) =>
      `<span>${icon(glyph)}<b>${title}</b><small>${where}</small></span>`;
    const needs = !s.business ? "business-0" : !s.sandbox && s.routing < 2 ? "routing-1" : "";
    const fee = (n) => n ? Units.yen(n) : "無料";
    const detail = q.offline ? "IX と自社回線は設置済み" : shared ? "IX と自社回線を共用" :
      (ix ? "既存の IX を使用" : "IX 参加 " + fee(q.start)) + " ＋ 回線 " + fee(q.line);
    const balance = (n) => (n >= 0 ? "＋" : "−") + Math.abs(n) + " yen";
    const issues = q.reasons.concat(q.short ? ["あと " + Units.yen(q.short) + " 必要です"] : []);
    return `<div class="villageTitle"><h2>${f.name} ${repair ? "との回線復旧" : "と相互接続"}</h2>
        <span>AS${f.as}</span><button data-local="close" aria-label="相互接続の詳細を閉じる">${icon("x")}</button></div>
      <div class="districtSheet contract" style="--firm:${f.color}">
        <div class="peerPath">${route("route", origin, local)}<i></i>
          ${route("cable", ix ? "IX " + ix.id : "地域 IX", shared ? "共用" : ix ? "設置済み" : "自動開通")}<i></i>
          ${route("network", f.name, plotName(end.tile))}</div>
        <dl>${fact("営業地域", f.tiles.length + " 町・" + amount(f.customers) + " 世帯")}
          ${fact("新たに配送", "＋" + amount(added) + " 世帯")}
          ${fact("国内の配送先", amount(c.total) + " → " + amount(c.total + added) + " 世帯")}
          ${fact("5件ごとの収支変化", balance(credit))}</dl>
        <div class="terms"><span>${detail}</span>
          <p>${issues.length ? issues.join("。") : "相手の設備と顧客は " + f.name + " が管理します。"}</p>
        </div>
        <div class="sign">
          <button class="refuse" data-local="cancel">やめる</button>
          ${needs && q.f ? `<button data-research="${needs}">${icon("flask-conical")}研究を開く</button>` :
            `<button data-local="connect" data-quote="${q.key || ""}" ${q.ok ? "" : "disabled"}>${repair ? "回線を復旧" : "契約する"}<b>${fee(q.price)}</b></button>`}
        </div>
      </div>`;
  }
  function paint() {
    if (selected === null) return;
    if (s.ended || Globe.open || modal) return close();
    const tile = selected, m = game.market, c = m.census(), v = m.view(tile);
    const f = v.firm, own = v.index >= 0;
    const carrier = [own ? "自社" : "", f && !f.acquired ? f.name : ""].filter(Boolean).join("・") || "未進出";
    let actions = "";
    if (!own) {
      const q = m.expansion(tile);
      actions += order("start", "自前で進出", q);
    } else {
      actions += '<button data-local="visit" class="localVisit">' + icon("scan") + '設備を編集</button>';
      const q = m.rollout(tile);
      if (q.next) actions += order("commission", "一括開通　＋" + amount(q.added) + " 世帯", q);
    }
    let trade = "";
    if (f && !f.acquired && f.live) quoting = false;
    if (f && !f.acquired && !quoting) {
      const terms = m.takeover(f.id);
      const signed = m.data.peers[f.id] !== undefined;
      const linked = f.live
        ? `<p class="settled">PoP ${f.circuit.pop.id} ↔ IX ${f.ix.id} ↔ ${f.name}　${amount(f.visitors)} 世帯　＋${f.credit} yen / 5件</p>`
        : `<button data-local="peer">${signed ? "接続停止中　復旧方法を確認" : "相互接続"}</button>`;
      trade = `<div class="firm" style="--firm:${f.color}"><div class="firmTitle"><b>${f.name}</b>　AS${f.as}　${f.tiles.length} マス ・ ${amount(f.customers)} 世帯</div>
        ${linked}${order("take", confirm ? "設備・幹線・顧客を引き継ぐ" : f.name + " を買収", terms)}
        ${confirm ? '<button data-local="cancel" class="refuse">やめる</button>' : ""}</div>`;
    }
    const html = quoting && f && !f.acquired ? quotation(f, c) : `<div class="villageTitle"><h2>${plotName(tile)}</h2><span>${v.sizeName}　${carrier}</span><button data-local="close" aria-label="地域の詳細を閉じる">${icon("x")}</button></div>
      <div class="districtSheet"><dl>
        ${fact("人口",amount(v.population) + " 人")}${fact("未接続",amount(v.unserved) + " / " + amount(v.households) + " 世帯")}
        ${fact("通信需要",v.demand + " Mbps")}${fact("自社で接続",amount(v.local) + " 世帯")}
      </dl><div class="localActions">${actions}</div>${trade}
      <footer>国内　自社 <b>${amount(c.direct)}</b> ＋ IX <b>${amount(c.via)}</b>　計 <b>${amount(c.total)}</b> / 4,096 世帯</footer></div>`;
    if (report !== html && !Hand.holds(panel)) {
      const old = panel.querySelector(".districtSheet")?.scrollTop ?? 0;
      const focus = panel.contains(document.activeElement) && document.activeElement?.dataset.local;
      panel.innerHTML = report = html;
      panel.querySelector(".districtSheet").scrollTop = old;
      if (focus) panel.querySelector(`[data-local="${focus}"]`)?.focus({preventScroll:true});
    }
  }
  function visit(index) {
    close();
    if (Atlas.open) return Atlas.visit(index);
    board.focusArea(index);
  }
  panel.addEventListener("click", (e) => {
    const action = e.target.closest("button")?.dataset.local;
    if (!action || selected === null) return;
    const tile = selected, m = game.market, v = m.view(tile);
    const name = plotName(tile);
    if (action === "close") return close();
    if (action === "visit") return visit(v.index);
    if (action === "cancel" || action === "peer") {
      quoting = action === "peer";
      confirm = null;
      paint();
      panel.querySelector(".districtSheet").scrollTop = 0;
      return;
    }
    if (action === "connect" && quoting) {
      const key = e.target.closest("button").dataset.quote;
      const restore = m.data.peers[v.firm.id] !== undefined;
      if (!m.partner(v.firm.id, key)) {
        notice("接続条件が変わりました。見積もりを確認してください", true);
        return paint();
      }
      const f = m.view(tile).firm;
      close();
      finish(f.name + (restore ? " との回線が復旧" : " と相互接続") + "　" + amount(f.visitors) + " 世帯に配送", f.ix.id, true, "cable");
      return;
    }
    if (action === "take") {
      const bid = m.takeover(v.firm.id);
      if (!bid.ok) return;
      if (confirm !== bid.price) { confirm = bid.price; report = ""; paint(); return; }
      if (!m.acquire(v.firm.id)) return;
      const owner = v.firm.name;
      close();
      finish(owner + " の回線と顧客を引き継ぎました",0,true,"build");
      if (!Atlas.open) board.fit();
    } else if (action === "start") {
      const home = m.expand(tile);
      if (!home) return;
      if (Atlas.open) Atlas.close(true);
      close();
      handleEvents();
      board.focusArea(home.region);
      finish(name + " に進出しました。PoPと幹線をつなぎましょう",0,false,"home");
    } else if (action === "commission" && m.commission(tile)) {
      finish(name + "　" + m.view(tile).local + " 世帯が開通",0,true);
    }
    confirm = null;
    report = "";
  });
  function update() {
    if (stamp && session === game && stamp !== [board.tall, game.revision, game.market.phase, s.regions].join("/")) draw(board);
    paint();
  }
  return { draw, update, select, close, footprint, onMap, grid, get open() { return selected !== null; } };
})();
