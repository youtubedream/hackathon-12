"use strict";
// Compact operational feedback for the bottom toolbar and management center.
// A list that is written anew under a finger would swallow the click.
const Hand = (() => {
  let at = null;
  addEventListener("pointerdown", (e) => (at = e.target), true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => setTimeout(() => (at = null)), true);
  return { holds: (el) => !!at && el.contains(at) };
})();

const Remedy = (() => {
  const keyOf = (o) => [o.id, o.part, o.key || ""].join(":");
  const costOf = (o) => (o.id === "research" ? Units.yen(o.cost) : o.cost ? Units.yen(o.cost) : "無料");
  const offerButton = (o, main) =>
    `<button class="offer ${main ? "main" : ""}" data-offer="${keyOf(o)}" ${o.can ? "" : "disabled"}>
      <span><b>${o.label}</b><small>${o.effect}</small></span><em>${costOf(o)}</em></button>`;
  const fact = (label, value, more = "") => `<div class="fact ${more}"><span>${label}</span><b>${value}</b></div>`;
  function states(n, o) {
    if (!game.parent(n)) return "未接続";
    if (!o) return "配達ずみ";
    return {
      waiting: game.needsTLS(n) ? "TLS 待ち" : o.lookup ? "住所を調べ中" : o.retryAt > s.time && !game.pathOf(n) ? "経路なし" : "送信待ち",
      queued: "順番待ち",
      ready: "回線待ち",
      working: o.at === o.dst ? "製作中" : "転送中",
      travel: o.gift ? "プレゼントを配送中" : "手紙を送信中",
    }[o.phase];
  }
  function details(n) {
    const speed = (e) => Network.bandwidth(e) / 1000 + " kbps";
    if (n.kind === "home") {
      const o = game.pending(n),
        path = o?.route.length ? o.route : game.pathOf(n)?.route,
        e = game.neighbors(n)[0];
      const route = path ? game.asPath(o?.gift ? game.nodes.get(o.dst) : n, path).map(asName).join(" → ") : "";
      return (
        fact("家の中（LAN）", "192.168.1.0/24") +
        (e ? fact("つなぎ方", (e.medium === "radio" ? "電波" : e.medium === "fiber" ? "光回線" : "回線") + "　" + speed(e)) : "") +
        (route ? fact("通る会社", route) : "")
      );
    }
    if (n.kind === "link") return n.medium === "radio" ? "" : fact("容量", "片方向 " + capacity(n) + " 通・" + speed(n)) + fact("片道", game.travelTime(n).toFixed(2) + " 秒");
    if (n.kind === "radio") return fact("電波", Network.radioRate(n) / 1000 + " kbps をみんなで共有");
    if (n.kind === "santa") return fact("担当", jobName(n.job)) + fact("製作", service(n).toFixed(2) + " 秒");
    if (n.kind === "dns") return "";
    return (n.kind === "isp" ? fact("会社", asName(hw.area(n))) + fact("手紙の宛先", "この町の家 " + hw.subnet({ lan: 2 * n.region + 1 }) + "0/24") : "") + fact("転送", service(n).toFixed(2) + " 秒");
  }
  function more(n) {
    const rows = [`<div class="facts">${details(n)}</div>`];
    if (n.host !== undefined) {
      rows.push(`<form class="ip" data-part="${n.id}"><label for="ip${n.id}">IP を変える</label>
        <span><i>${hw.subnet(n)}</i><input id="ip${n.id}" inputmode="numeric" autocomplete="off" maxlength="3" value="${n.host}" aria-describedby="ipwhy${n.id}"/></span>
        <button disabled>適用</button>${n.fixed ? `<button type="button" data-auto-ip="${n.id}">自動にもどす</button>` : ""}
        <output id="ipwhy${n.id}">${n.fixed ? "手動で決めた番号です" : "自動で割り当てた番号です。2〜254 の数字に変更できます"}</output></form>`);
    }
    const records = Care.history(game, n.id);
    if (records.length) rows.push(`<button class="more" data-log="${n.id}">${icon("info")} この設備の記録　${records.length} 件</button>`);
    return rows.join("");
  }
  // Only show actions that add something to the standard upgrade and
  // connection commands. Keep the map visible while a queue is being fixed.
  function strip(n, base) {
    const shade = n.kind === "radio" ? game.radioShade(n).length : 0;
    if (shade) base = `<span class="terrainWarning">山で ${shade} 軒が圏外。高台に移すか、有線で接続</span>`;
    const jam = s.jams.find((j) => j.part === n.id && j.count);
    if (jam) {
      const next = n.kind === "link" ? game.nodes.get(Network.other(n, jam.from)) : null;
      const where = next ? Care.label(game.nodes.get(jam.from)) + " → " + Care.label(next) : Care.label(n);
      base = `<span class="jammed">${where}　${jam.count} 通待ち</span>`;
    } else if (n.standby) base = "予備回線　通常の配送には使いません";
    const choices = Care.offers(game, n).filter((o) => o.id !== "upgrade" && o.id !== "block");
    const action = choices.find((o) => ["resume", "wall", "standby", "hook", "automatic"].includes(o.id));
    if (!action) return base;
    return base + `<button data-offer="${keyOf(action)}" ${action.can ? "" : "disabled"}>${action.label}${action.cost ? "　" + Units.yen(action.cost) : ""}</button>`;
  }
  // Prices and effects are looked up again when the button is pressed.
  function find(key) {
    const id = +key.split(":")[1],
      n = Care.partOf(game, id) || obj();
    const known = [...Care.faults(game).flatMap((f) => f.offers), ...(n ? Care.offers(game, n) : []), ...(obj() ? Care.offers(game, obj()) : [])];
    return known.find((o) => keyOf(o) === key);
  }
  function press(o) {
    if (typeof o === "string") o = find(o);
    if (!o) return;
    if (o.id === "research") {
      Center.close();
      show("security");
      return Research.choose(o.key, true);
    }
    if (o.id === "santa") {
      chosen = game.nodes.get(o.part)?.job || chosen;
      Center.close();
      return setTool("santa");
    }
    const n = Care.partOf(game, o.part),
      spot = n && mapAnchor(n);
    const done = Care.perform(game, o);
    if (!done) return notice(o.can ? "いまは変えられません" : "お金が足りません", true);
    finish("", done.made || 0, !!done.redraw, done.clip);
    if (spot) board.floatAt(spot, o.label);
    refresh();
  }
  function all() {
    const { list } = Care.plan(game);
    let done = 0;
    for (const o of list) if (Care.perform(game, o)) done++;
    if (!done) return notice("お金が足りません", true);
    finish(done + " か所を直しました", 0, true, "improve");
    refresh();
  }
  // Whatever was changed may have replaced the part that is on show.
  function refresh() {
    if (pick && !obj()) setTool("select");
    else if (pick) Inspection.renew();
    Center.refresh();
  }
  document.addEventListener("input", (e) => {
    const form = e.target.closest("form.ip");
    if (!form) return;
    const n = game.nodes.get(+form.dataset.part),
      text = e.target.value.trim().normalize("NFKC");
    const why = game.addressError(n, /^\d+$/.test(text) ? +text : NaN);
    const out = form.querySelector("output");
    out.textContent = why || (+text === n.host ? "いまの番号です" : hw.subnet(n) + +text + " に変えられます");
    out.classList.toggle("wrong", !!why);
    form.querySelector("button").disabled = !!why || +text === n.host;
  });
  document.addEventListener("submit", (e) => {
    const form = e.target.closest("form.ip");
    if (!form) return;
    e.preventDefault();
    const n = game.nodes.get(+form.dataset.part),
      input = form.querySelector("input");
    if (!game.setAddress(n, +input.value.trim().normalize("NFKC"))) return;
    input.blur();
    Inspection.dismiss(false);
    finish("", 0, false, "cable");
    refresh();
  });
  return {
    strip,
    details: more,
    press,
    all,
    refresh,
    offerButton,
    states,
    automatic(id) {
      if (!game.autoAddress(game.nodes.get(id))) return;
      Inspection.dismiss(false);
      finish("", 0, false, "cable");
      refresh();
    },
  };
})();
