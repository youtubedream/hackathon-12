"use strict";
// One part, told in the same order everywhere: how it is, whom that affects,
// why and what helps, what can be set, and what has happened to it. The panel
// next to the map and the management center both show this.
// A list that is written anew under a finger would swallow the click.
const Hand = (() => {
  let at = null;
  addEventListener("pointerdown", (e) => (at = e.target), true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => setTimeout(() => (at = null)), true);
  return { holds: (el) => !!at && el.contains(at) };
})();

const Remedy = (() => {
  const chip = (id, label) => `<button class="chip" data-focus="${id}">${label}</button>`;
  const keyOf = (o) => [o.id, o.part, o.key || ""].join(":");
  const costOf = (o) => (o.id === "research" ? Units.yen(o.cost) : o.cost ? Units.yen(o.cost) : "無料");
  const offerButton = (o, main) =>
    `<button class="offer ${main ? "main" : ""}" data-offer="${keyOf(o)}" ${o.can ? "" : "disabled"}>
      <span><b>${o.label}</b><small>${o.effect}</small></span><em>${costOf(o)}</em></button>`;
  const fact = (label, value, more = "") => `<div class="fact ${more}"><span>${label}</span><b>${value}</b></div>`;
  const load = (label, used, room, waiting = null) =>
    `<div class="load ${used >= room ? "full" : ""}"><span>${label}</span><b>${used}/${room}</b>
      <u aria-hidden="true"><i style="width:${Math.min(100, (100 * used) / Math.max(1, room))}%"></i></u>${waiting === null ? "" : `<small>${waiting ? waiting + "件待ち" : "待ちなし"}</small>`}</div>`;

  // Where this end of a line leads, in words a player can find on the map.
  function heading(from, to) {
    return from.region !== to.region ? townName(to.region) + "方面" : Care.label(to) + " へ";
  }
  const waitingFor = (e, from) => s.orders.filter((o) => o.phase === "ready" && o.at === from && o.route[o.step] === e.id).length;
  function states(n, o) {
    if (!game.parent(n)) return "未接続";
    if (!game.hasAddress(n)) return "IP 待ち";
    if (!o) return "配達ずみ";
    return {
      waiting: game.needsTLS(n) ? "TLS 待ち" : o.lookup ? "住所を調べ中" : o.retryAt > s.time && !game.pathOf(n) ? "経路なし" : "送信待ち",
      queued: "順番待ち",
      ready: "回線待ち",
      working: o.at === o.dst ? "製作中" : "転送中",
      travel: o.gift ? "プレゼントを配送中" : "手紙を送信中",
    }[o.phase];
  }
  function wan(h) {
    const site = game.gatewayOf(h);
    if (!site) return "なし（未接続）";
    if (!game.hasAddress(h)) return "IP 待ち";
    return game.address(h);
  }
  function facts(n) {
    if (n.kind === "home") {
      const o = game.pending(n);
      return (
        fact("配送", `<i class="state">${states(n, o)}</i>${o ? "　" + Math.floor(o.age) + " 秒" : ""}`, o?.late || (o?.phase === "waiting" && o.retryAt > 0) ? "off" : "") +
        fact("届け先", o?.dst ? "サンタ " + o.dst : jobName(n.job) + "のサンタ") +
        fact("IP（WAN 側）", wan(n), n.lease === 0 ? "off" : "")
      );
    }
    if (n.kind === "link") {
      const room = capacity(n),
        ends = [game.nodes.get(n.a), game.nodes.get(n.b)];
      const riders = game.passengers(n);
      if (n.medium === "radio") {
        const site = game.radioSite(n);
        return load("電波（みんなで共有）", game.radioLoad(site), hw.radioSlots(site)) + fact("速さ", Network.bandwidth(n) / 1000 + " kbps");
      }
      const way = ([a, b]) => load(heading(a, b), game.passengers(n, a.id).length, room, waitingFor(n, a.id));
      const fakes = riders.filter((o) => o.junk).length;
      return (
        way(ends) +
        way([...ends].reverse()) +
        (fakes ? fact("にせの手紙", fakes + " 通が通過中", "fake") : "") +
        (n.standby ? fact("役目", "予備（ふだんは使わない）") : "")
      );
    }
    const queue = game.queue(n).length;
    let out = "";
    if (n.kind === "isp") {
      const use = game.addressUse(n);
      out +=
        load("IP　配布中", use.used, use.pool) +
        load("加入者枠（接続口）", game.neighbors(n).length, portLimit(n)) +
        fact("IP　空き・予備", (use.waiting.length ? use.waiting.length + " 軒が待ち　" : "") + "空き " + use.free + "・予備 " + s.reserve, use.waiting.length ? "off wide" : "wide");
    } else if (n.kind === "radio") {
      out += load("接続中の家", game.radioLoad(n), hw.radioSlots(n));
      const shade = game.radioShade(n);
      if (shade.length) out += `<p class="terrainWarning">山が${shade.length}軒への電波を遮っています。高台に移すか、有線でつなぎましょう。</p>`;
    }
    else if (n.kind === "santa") out += fact("IP", game.address(n));
    else if (n.kind === "dns") {
      const names = ["toy", "game"].filter((job) => n.cache[job] > s.time).map(jobName);
      out += fact("おぼえている住所", names.join("・") || "なし");
    } else {
      out += load("差しこみ口", game.neighbors(n).length, portLimit(n));
      if (hw.exchange(n)) out += fact("接続している会社", new Set(game.neighbors(n).map((e) => game.nodes.get(Network.other(e, n.id)).asIndex)).size);
    }
    if (!["isp", "radio"].includes(n.kind) || queue > 1) out += load("処理と順番待ち", n.kind === "dns" ? game.dnsLoad(n) : queue, queueLimit(n));
    return out;
  }
  // Figures that seldom decide anything stand below the settings.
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
  // The sentence at the top: the worst thing that is going on, or all is well.
  function state(n, list) {
    const worst = list[0];
    if (worst) return [worst.tone, worst.title];
    if (n.kind === "link" && game.flooded(n)) return ["fake", "にせの手紙が通過中・配送の遅れはありません"];
    if (n.kind === "link" && n.standby) return ["ok", "予備の回線です"];
    if (n.kind === "home") return game.served(n) ? ["ok", "届いています"] : ["todo", "まだ届きません"];
    if (n.kind !== "link" && !game.neighbors(n).length) return ["todo", "どこにもつながっていません"];
    return ["ok", "問題なく動いています"];
  }
  function reach(n, list) {
    const hurt = [...new Set(list.flatMap((f) => f.homes))].filter((id) => id !== n.id);
    const show = (ids) => {
      const some = ids.slice(0, 8);
      return `<div class="chips">${some.map((id) => chip(id, "家 " + id)).join("")}${ids.length > some.length ? `<small>ほか ${ids.length - some.length} 軒</small>` : ""}</div>`;
    };
    if (n.kind === "home") {
      const e = game.neighbors(n)[0],
        parent = game.parent(n);
      const text = list.some((f) => f.tone === "bad") ? "この家への配送が遅れるか、止まっています。" : game.served(n) ? "この家の配送に影響はありません。" : "つながるまで、この家には届きません。";
      return `<p>${text}</p>${parent ? `<div class="chips">${chip(e.id, "この家の回線")}${chip(parent.id, Care.label(parent))}</div>` : ""}`;
    }
    if (hurt.length) return `<p><b>${hurt.length} 軒</b>の配送に影響しています。</p>${show(hurt)}`;
    const users = game.usersOf(n).map((h) => h.id);
    return users.length ? `<p>${users.length} 軒の手紙が通ります。いまは影響ありません。</p>` : `<p>ここを通る配送はありません。</p>`;
  }
  function cause(n, list) {
    const all = Care.offers(game, n);
    let out = "";
    const used = new Set();
    for (const f of list) {
      out += `<div class="trouble ${f.tone}">${f === list[0] ? "" : `<b>${f.title}</b>`}<p>${f.text}</p>${f.offers
        .map((o, i) => {
          used.add(keyOf(o));
          return offerButton(o, i === 0 && f.tone !== "warn");
        })
        .join("")}${f.part && f.part !== n.id && Care.partOf(game, f.part) ? `<div class="chips">${chip(f.part, "原因の場所　" + Care.nameOf(game, f.part, f.from))}</div>` : ""}</div>`;
    }
    const more = all.filter((o) => !used.has(keyOf(o)));
    if (!list.length && !more.length) return "";
    return out + more.map((o) => offerButton(o)).join("");
  }
  function setup(n) {
    const rows = [];
    if (n.host !== undefined && (n.kind === "santa" || n.lease !== 0)) {
      rows.push(`<form class="ip" data-part="${n.id}"><label for="ip${n.id}">IP を変える</label>
        <span><i>${hw.subnet(n)}</i><input id="ip${n.id}" inputmode="numeric" autocomplete="off" maxlength="3" value="${n.host}" aria-describedby="ipwhy${n.id}"/></span>
        <button disabled>適用</button>${n.fixed ? `<button type="button" data-auto-ip="${n.id}">自動にもどす</button>` : ""}
        <output id="ipwhy${n.id}">${n.fixed ? "手動で決めた番号です" : "自動で割り当てた番号です。2〜254 の数字に変更できます"}</output></form>`);
    }
    if (n.kind === "home" && specialist())
      rows.push(`<label class="choose">${icon(n.job, n.job)}<span>届けるサンタ</span><select data-policy="${n.job}" data-part="${n.id}"><option value="0">自動</option>${s.nodes
        .filter((t) => t.kind === "santa" && t.job === n.job)
        .map((t) => `<option value="${t.id}" ${n.policy[n.job] === t.id ? "selected" : ""}>サンタ ${t.id}　${n.region === t.region ? game.address(t) : townName(t.region)}</option>`)
        .join("")}</select></label>`);
    if (n.kind === "santa" && specialist()) {
      const homes = game.homes().filter((h) => h.job === n.job).length;
      rows.push(
        changeTo
          ? `<div class="ask"><p>${jobName(n.job)} ${homes} 軒の受付が止まります</p><button data-act="job-confirm">${icon("check")}${jobName(changeTo)}に変更</button><button data-act="job-cancel">やめる</button></div>`
          : `<div class="jobSlots" role="group" aria-label="専門の変更">${["toy", "game"]
              .map((k) => `<button data-job="${k}" class="${k}" aria-pressed="${k === (n.nextJob || n.job)}" aria-label="${jobName(k)}サンタ">${icon(k)}<span>${jobName(k)}</span>${n.nextJob === k ? icon("timer", "pendingMark") : ""}</button>`)
              .join("")}</div>${n.nextJob ? "<p>今の作業が終わると切り替わります</p>" : ""}`,
      );
    }
    if (n.kind === "firewall")
      rows.push(`<div class="modes" role="group" aria-label="FW の検査">${[
        ["monitor", "見るだけ"],
        ["limit", "へらす"],
        ["block", "止める"],
      ]
        .map(([mode, label]) => `<button data-filter="${mode}" aria-pressed="${n.filterMode === mode}">${label}</button>`)
        .join("")}</div>`);
    if (hw.access(n) && advanced()) {
      const { homes, price } = game.batchPlan(n);
      if (homes.length > 1) rows.push(button("batch", icon("wire") + "近くの " + homes.length + " 軒をまとめて接続　" + priceTag(price)));
    }
    if (n.kind === "isp" && s.sandbox)
      rows.push(`<button data-provider="${n.asIndex === Network.OWN_AS ? "other" : "own"}">${n.asIndex === Network.OWN_AS ? "自社の PoP" : "ほかの会社の PoP"}　切り替え</button>`);
    if (n.kind === "switch" && toolOpen("santa")) {
      const price = game.price("santa") + COST.link,
        off = !game.canPay(price) || game.neighbors(n).length >= portLimit(n);
      rows.push(`<div class="modes">${["toy", "game"].map((job) => `<button data-expand="${job}" ${off ? "disabled" : ""}>${icon(job, job)}${jobName(job)}サンタを足す　${priceTag(price)}</button>`).join("")}</div>`);
    }
    if (n.kind === "home" && game.parent(n)) rows.push(button("probe", icon("route") + "配送テスト"));
    const more = details(n);
    if (more) rows.push(`<div class="facts">${more}</div>`);
    return rows.join("");
  }
  function past(n) {
    const rows = Care.history(game, n.id).slice(-4).reverse();
    if (!rows.length) return "";
    return `<ol>${rows
      .map((row) => {
        const { what, tone } = Care.say(game, row);
        return `<li class="${tone}"><time>${TrafficLog.clock(row.time)}</time>${what}</li>`;
      })
      .join("")}</ol><button class="more" data-log="${n.id}">この設備のログを全部見る</button>`;
  }
  const skeleton = `<p class="now"></p><div class="facts"></div>
    <section class="reach"><h3>影響</h3><div></div></section>
    <section class="cause"><h3></h3><div></div></section>
    <section class="setup"><h3>くわしく</h3><div></div></section>
    <section class="past"><h3>記録</h3><div></div></section>`;
  // Only what has changed is written, so a pressed or focused control stays.
  function put(el, html) {
    if (el.painted === html || Hand.holds(el)) return;
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    if (active?.matches("input") && active.value !== active.defaultValue) return;
    const mark = active && ["data-offer", "data-focus", "data-act", "data-job", "data-filter", "data-policy", "data-log"].map((k) => [k, active.getAttribute(k)]).find(([, v]) => v);
    el.painted = html;
    el.innerHTML = html;
    if (mark) el.querySelector(`[${mark[0]}="${mark[1]}"]`)?.focus({ preventScroll: true });
  }
  function paint(box, n) {
    if (!box.querySelector(".now")) box.innerHTML = skeleton;
    const list = Care.about(game, n);
    const [tone, text] = state(n, list);
    const now = box.querySelector(".now");
    now.dataset.tone = tone;
    put(now, `<i aria-hidden="true"></i>${text}`);
    put(box.querySelector(".facts"), facts(n));
    const parts = { reach: reach(n, list), cause: cause(n, list), setup: setup(n), past: past(n) };
    for (const [key, html] of Object.entries(parts)) {
      const section = box.querySelector("." + key);
      section.hidden = !html;
      put(section.lastElementChild, html);
    }
    setHTML(box.querySelector(".cause h3"), list.length ? "原因と対応" : "できること");
  }
  const setHTML = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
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
    form.closest("div").painted = "";
    finish("", 0, false, "cable");
    refresh();
  });
  return {
    paint,
    press,
    all,
    refresh,
    offerButton,
    states,
    automatic(id) {
      if (!game.autoAddress(game.nodes.get(id))) return;
      finish("", 0, false, "cable");
      refresh();
    },
  };
})();
