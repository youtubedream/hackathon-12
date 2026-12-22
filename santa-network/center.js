"use strict";
// Every town on one screen, once it has been researched. The list on the left
// picks a part, and the same panel as on the map shows and mends it.
const Center = (() => {
  const box = $("center"),
    entry = $("centerOpen");
  const KINDS = [
    ["site", "拠点", (n) => hw.device(n)],
    ["santa", "サンタ", (n) => n.kind === "santa"],
    ["link", "回線", (n) => n.kind === "link"],
    ["home", "家", (n) => n.kind === "home"],
  ];
  const LIMIT = 150;
  let open = false,
    view = "trouble",
    town = -1,
    hurt = false,
    painted = {};
  const allowed = () => s.business >= 2 && !s.ended;
  const regionOf = (n) => (n.kind === "link" ? game.nodes.get(n.a) : n).region ?? 0;
  const inTown = (f) => town < 0 || f.region === town || f.homes.some((id) => game.nodes.get(id)?.region === town);
  const troubles = () => Care.faults(game).filter(inTown).filter((f) => !hurt || f.homes.length);

  function faultRow(f) {
    const n = Care.partOf(game, f.part) || game.nodes.get(f.homes[0]);
    if (!n) return "";
    const o = f.offers[0];
    const towns = [...new Set(f.homes.map((id) => game.nodes.get(id)?.region))].filter((r) => r !== undefined);
    const extent = f.homes.length
      ? f.homes.length + " 軒に影響" + (towns.length > 1 ? "・" + towns.length + " つの町" : "")
      : "影響はまだありません";
    return `<li class="${f.tone} ${pick === n.id ? "on" : ""}"><button class="go" data-focus="${n.id}"><i aria-hidden="true"></i>
        <span><b>${f.title}</b><small>${townName(f.region)}　${Care.nameOf(game, n.id, f.from)}　<em>${extent}</em></small></span></button>
      ${o ? Remedy.offerButton(o, f.tone !== "warn") : ""}</li>`;
  }
  function partRow(n) {
    const list = Care.faults(game).filter((f) => f.part === n.id);
    const tone = list[0]?.tone || "ok";
    let a = "",
      b = "";
    if (n.kind === "isp") {
      a = asName(hw.area(n));
      b = `加入者枠 <b>${game.neighbors(n).length}</b>/${portLimit(n)}`;
    } else if (n.kind === "link") {
      a = n.medium === "radio" ? "電波" : `通行中 <b>${game.passengers(n).length}</b>/${capacity(n) * 2}`;
      b = n.standby ? "予備" : "Lv. " + (n.level + 1);
    } else if (n.kind === "home") {
      a = Remedy.states(n, game.pending(n));
      b = "IP " + (game.parent(n) ? game.address(n) : "なし");
    } else if (n.kind === "santa") {
      a = `待ち <b>${game.queue(n).length}</b>/${queueLimit(n)}`;
      b = jobName(n.job) + "　Lv. " + (n.level + 1);
    } else {
      a = n.kind === "radio" ? `家 <b>${game.radioLoad(n)}</b>/${hw.radioSlots(n)}` : `口 <b>${game.neighbors(n).length}</b>/${portLimit(n)}`;
      b = "Lv. " + (n.level + 1);
    }
    return `<li class="${tone} ${pick === n.id ? "on" : ""}"><button class="go part" data-focus="${n.id}"><i aria-hidden="true"></i>
      <span><b>${Care.nameOf(game, n.id)}</b><small>${list[0]?.title || townName(regionOf(n))}</small></span><span class="figure">${a}</span><span class="figure">${b}</span></button></li>`;
  }
  function parts(kind) {
    const test = KINDS.find(([id]) => id === kind)[2];
    const worry = new Map();
    for (const f of Care.faults(game)) {
      worry.set(f.part, 0);
      if (kind === "home") for (const id of f.homes) worry.set(id, 0);
    }
    return [...s.nodes, ...s.links]
      .filter((n) => test(n) && (town < 0 || regionOf(n) === town) && (!hurt || worry.has(n.id)))
      .sort((a, b) => (worry.get(a.id) ?? 1) - (worry.get(b.id) ?? 1) || regionOf(a) - regionOf(b) || a.id - b.id);
  }
  function put(key, el, html) {
    if (painted[key] === html || Hand.holds(el)) return;
    painted[key] = html;
    const active = el.contains(document.activeElement) && document.activeElement;
    const mark = active && ["data-focus", "data-offer", "data-center"].map((k) => [k, active.getAttribute(k)]).find(([, v]) => v);
    el.innerHTML = html;
    if (mark) el.querySelector(`[${mark[0]}="${mark[1]}"]`)?.focus({ preventScroll: true });
  }
  function refresh() {
    entry.hidden = !allowed();
    const bad = allowed() ? Care.faults(game).filter((f) => f.tone !== "warn").length : 0;
    entry.classList.toggle("alarmed", bad > 0);
    setText("centerBadge", bad || "");
    if (!open) return;
    if (!allowed()) return close();
    const all = Care.faults(game),
      affected = new Set(all.filter((f) => f.tone !== "warn").flatMap((f) => f.homes)).size;
    put(
      "sum",
      box.querySelector(".sum"),
      `<span>対応が必要 <b class="${bad ? "off" : ""}">${bad}</b></span><span>影響 <b>${affected}</b> 軒</span><span>家 <b>${game.homes().length}</b> 軒</span>`,
    );
    const towns = game.areas();
    put(
      "towns",
      box.querySelector(".towns"),
      `<option value="-1">すべての町</option>` + towns.map((a) => `<option value="${a.index}" ${a.index === town ? "selected" : ""}>${townName(a.index)}</option>`).join(""),
    );
    const mine = troubles();
    put(
      "tabs",
      box.querySelector(".tabs"),
      [["trouble", "警告 " + mine.length], ...KINDS]
        .map(([id, label]) => `<button data-center="${id}" role="tab" aria-selected="${view === id}">${label}</button>`)
        .join("") + `<button data-center="log" role="tab" aria-selected="false">ログ</button>`,
    );
    const { list, cost } = Care.plan(game);
    put(
      "all",
      box.querySelector(".all"),
      list.length > 1 ? `<button data-center="all">${icon("auto")}まとめて直す　${list.length} か所　<em>${priceTag(cost)}</em></button>` : "",
    );
    const rows = view === "trouble" ? mine : parts(view);
    put(
      "rows",
      box.querySelector("ul"),
      rows.length
        ? rows.slice(0, LIMIT).map(view === "trouble" ? faultRow : partRow).join("") + (rows.length > LIMIT ? `<li class="rest">ほか ${rows.length - LIMIT}件。町で絞り込めます</li>` : "")
        : `<li class="rest">${view === "trouble" ? "いま対応が必要なところはありません" : "あてはまる設備はありません"}</li>`,
    );
  }
  function show() {
    if (!allowed()) return;
    if (Globe.open) return;
    Atlas.close(true);
    if (modal) closeModal();
    setTool("select");
    open = true;
    if (town >= game.areas().length) town = -1;
    if (troubles().length) view = "trouble";
    else if (view === "trouble") view = "site";
    painted = {};
    box.hidden = false;
    document.body.classList.add("onCenter");
    box.innerHTML = `<div class="centerHead"><h2>${icon("chart-no-axes-column")}管理センター</h2>
        <label><span>町</span><select class="towns" data-center-town aria-label="町で絞り込む"></select></label>
        <label class="hurt"><input type="checkbox" data-center-hurt ${hurt ? "checked" : ""}/>影響のある所だけ</label>
        <button data-center="close" class="close" aria-label="管理センターを閉じる">${icon("x")}</button></div>
      <p class="sum"></p><div class="tools"><nav class="tabs" role="tablist"></nav><div class="all"></div></div><ul class="scrolls"></ul>`;
    refresh();
    box.querySelector('.tabs [aria-selected="true"]').focus({ preventScroll: true });
  }
  function close() {
    if (!open) return false;
    open = false;
    box.hidden = true;
    box.replaceChildren();
    document.body.classList.remove("onCenter");
    if (pick) Inspection.position(true);
    return true;
  }
  function command(what) {
    if (what === "close") {
      setTool("select");
      close();
    } else if (what === "all") Remedy.all();
    else if (what === "log") TrafficLog.open("ops");
    else {
      view = what;
      refresh();
      box.querySelector("ul").scrollTop = 0;
    }
  }
  box.addEventListener("change", (e) => {
    if (e.target.dataset.centerTown !== undefined) town = +e.target.value;
    else if (e.target.dataset.centerHurt !== undefined) hurt = e.target.checked;
    else return;
    refresh();
  });
  return {
    show,
    close,
    refresh,
    command,
    toggle: () => (open ? command("close") : show()),
    get open() {
      return open;
    },
  };
})();
