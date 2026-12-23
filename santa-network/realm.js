"use strict";
// The player's side of the world: which network is running, what is selected,
// and what every button does. World decides, Globe draws, Panels words it.
const Realm = (() => {
  const sheet = $("site"),
    root = $("planet"),
    dock = $("worldDock"),
    cover = $("cover"),
    logBox = $("worldLog"),
    eveBar = $("eve"),
    banner = $("practice");
  let net = null,
    main = null,
    sel = null,
    draft = null,
    tool = "select",
    from = null,
    ghost = null,
    trail = null,
    debt = 0,
    bank = null,
    seen = null,
    drawn = 0,
    compare = null,
    target = null,
    logOpen = false,
    plans = { key: "" };
  const hush = new Set();
  const ready = () => s.sandbox || !!s.cleared;
  // A town from before has no seed. Its planet gets one of its own.
  const seed = () => s.seed || (s.planet ||= randomSeed());
  const earth = () => Earth.create(seed());
  const linked = () => game.homes().filter((h) => game.served(h)).length;

  // ---- one world, one purse
  function start() {
    const homes = game.homes().length;
    net = new World.Net(World.fresh(seed(), { money: s.sandbox ? 0 : s.points, isp: s.sandbox || s.business > 0, total: homes, linked: linked() }));
    net.s.delivered = net.s.nearSeen = s.delivered;
    net.s.recent = Array.from({ length: 30 }, (_, i) => s.recent.filter((t) => Math.floor(s.time - t) === 29 - i).length);
    net.free = s.sandbox;
    bank = s.points;
  }
  function load(state) {
    net = main = null;
    known = { key: "", map: new Map() };
    sel = draft = from = ghost = trail = compare = seen = null;
    debt = 0;
    tool = "select";
    hush.clear();
    if (state) {
      net = World.restore(state);
      if (net) {
        net.free = s.sandbox;
        // Whatever stands in the town's own save is the balance.
        if (!s.sandbox) net.s.money = s.points;
        bank = s.points;
        seen = net.s.log.at(-1) || null;
      }
    }
    if (!net && ready()) start();
    if (net) neighbours();
    render(true);
  }
  let nearRevision = -1;
  function neighbours() {
    nearRevision = game.revision;
    census = performance.now();
    const market = game.market.report();
    net.neighbours(s.delivered, market.personal, game.homes().length, market);
  }
  // The town and the world pay from the same balance.
  function settle() {
    if (net && !main && nearRevision !== game.revision) neighbours();
    if (!net || main || s.sandbox) return;
    if (s.points !== bank) net.s.money = Math.max(0, net.s.money + s.points - bank);
    s.points = bank = Math.floor(net.s.money);
    if (s.business && !net.s.isp) (net.s.isp = true), net.touch();
  }
  let census = 0;
  function advance(dt) {
    if (!net) {
      if (!ready()) return;
      start();
      Globe.refresh();
    }
    settle();
    if (!main && (nearRevision !== game.revision || performance.now() - census > 700)) neighbours();
    else if (!main) net.neighbours(s.delivered, net.s.near.linked, net.s.near.total);
    debt = Math.min(debt + dt, 2.5);
    while (debt >= World.DT) {
      net.tick();
      debt -= World.DT;
      if (net.s.event?.done && !net.s.event.told) {
        net.s.event.told = true;
        debt = 0;
        news();
        settle();
        playSound("improve");
        show("world-result");
        return;
      }
    }
    news();
    settle();
  }
  // Tell only what needs a hand, or is worth a cheer.
  function news() {
    const log = net.s.log;
    let i = seen ? log.lastIndexOf(seen) + 1 : Math.max(0, log.length - 1);
    for (; i < log.length; i++) {
      const e = log[i];
      if (e.kind === "開通" && e.at) {
        const at = locate(e.at);
        if (at) Globe.pulse(at);
        playSound("home");
        if (net.s.t > 1) notice(e.text.replace("　最初の 8 世帯が注文を始めた", " に開通！"));
      } else if (["障害", "災害", "停電"].includes(e.kind) && !/起動/.test(e.text)) {
        notice(e.text, true);
        playSound("warn");
        const at = e.at && locate(e.at);
        if (at) Globe.pulse(at, "#d8322c");
      } else if (e.kind === "修理" && /再開/.test(e.text)) notice(e.text);
    }
    seen = log.at(-1) || null;
  }
  const locate = (node) => {
    const id = Number(node.slice(1));
    return node[0] === "c" ? net.stations.get(id) : node[0] === "b" ? net.units.get(id) : earth().towns[id];
  };

  // ---- what every town says about itself, worked out once a second
  let known = { key: "", map: new Map() };
  function status(t) {
    const key = [net.revision, Math.floor(net.s.t), !!main, net.s.near.linked, net.s.near.total].join();
    if (known.key !== key) known = { key, map: new Map() };
    if (!known.map.has(t)) known.map.set(t, net.diagnose(t));
    return known.map.get(t);
  }
  const centres = new Map();
  function middleOf(c) {
    const key = earth().seed + ":" + c.id;
    if (!centres.has(key)) {
      const v = c.towns.map((t) => earth().towns[t]).map((t) => Earth.vec(t.lon, t.lat)).reduce((a, b) => a.map((n, i) => n + b[i]));
      centres.set(key, Earth.geo(v.map((n) => n / Math.hypot(...v))));
    }
    return centres.get(key);
  }
  // Lines that leave a country, gathered by the pair of shores they join.
  function bundles() {
    const groups = new Map();
    const land = (n) => (n[0] === "b" ? "海" : (() => {
      const t = earth().towns[n[0] === "c" ? net.stations.get(Number(n.slice(1))).town : Number(n.slice(1))];
      return t.village ? t.name : earth().countries[t.country].name;
    })());
    for (const l of net.s.lines) {
      const pair = [land(l.a), land(l.b)].sort();
      if (pair[0] === pair[1]) continue;
      const key = pair.join(" — ");
      groups.set(key, [...(groups.get(key) || []), l]);
    }
    return [...groups].filter(([, list]) => list.length > 1);
  }
  const small = (n) => Units.scale(n, 1, true).join("");
  // Names and marks for the present height, given to Globe one by one.
  function signs(level, add) {
    const world = earth();
    if (!net) {
      add("p0", world.towns[0], "own full first", "はじまりの町", "", "santa", 900);
      if (level) for (const t of world.towns.slice(1)) add("p" + t.id, t, "far", t.name, "", "", t.households / 1e6);
      else for (const c of world.countries) add("n" + c.id, middleOf(c), "land none", c.name, "", "", 100);
      return;
    }
    const night = (sel?.kind === "eve" || (net.s.event && !net.s.event.done));
    if (!level) {
      for (const c of world.countries) {
        const towns = c.towns.map((t) => world.towns[t]), all = towns.reduce((a, t) => a + t.households, 0), on = towns.reduce((a, t) => a + net.connected(t.id), 0);
        const sick = towns.some((t) => net.s.first["t" + t.id] && !status(t.id).ok);
        add("n" + c.id, middleOf(c), `land ${on === all ? "full" : on ? "part" : "none"} ${sick ? "bad" : ""} ${sel?.c === c.id ? "chosen" : ""}`, c.name, (night ? Panels.time(World.hourOf(net.s.clock, c.zone)) + "　" : "") + (on ? Panels.share(on / all) : towns.some((t) => net.s.first["t" + t.id]) ? "停止中" : "未開通"), "", 600 + on / all);
      }
      for (const t of world.towns) if (t.village && net.connected(t.id) < t.households) add("p" + t.id, t, "far " + (target === "p" + t.id ? "target" : ""), t.name, "", "", 50);
      if (Globe.ppd > 3.4) for (const [name, list] of bundles()) {
        const l = list[0], sick = list.some((v) => !net.alive(v) && !(v.kind === "sea" && v.phase !== "up"));
        add("x" + list.map((v) => v.id).join("-"), Earth.arc(l.pts[0], l.pts.at(-1), 1).at(Math.floor(Earth.angle(l.pts[0], l.pts.at(-1)) / 2)) || l.pts[0], "bundle " + (sick ? "bad" : ""), list.length + " 本", sick ? list.filter((v) => !net.alive(v)).length + " 本停止" : "", "", 300);
        void name;
      }
      return;
    }
    const near = new Map(net.frontier(level > 1 ? 14 : 8).map((f, i) => [f.t, i]));
    for (const t of world.towns) {
      const own = net.pop(t.id), on = net.connected(t.id), chosen = sel?.t === t.id || from === "p" + t.id;
      let cls = own ? "own" : on ? "via" : near.has(t.id) ? "new" : "far", note = "";
      if (own || on) {
        const d = status(t.id), late = (net.pending(t.id).all || 0) > 40 + (net.s.act[t.id] || 0) * 2;
        cls += on === t.households ? (d.ok ? (late ? " slow" : " full") : " bad") : own && !on ? " bad" : " part";
        if (on < t.households) note = small(on) + "/" + small(t.households);
        else if (level > 2) note = n0(t.households) + " 世帯";
      } else if (near.has(t.id) || level > 1) note = small(t.households) + " 世帯";
      if (target === "p" + t.id) cls += " target";
      if (chosen) cls += " chosen";
      if (!t.id) cls += " first";
      const glyph = net.s.dcs[t.id] ? "santa" : own ? "route" : t.village ? "house" : on ? "network" : "house";
      add("p" + t.id, t, cls, t.name, note, glyph, (chosen ? 1000 : 0) + (target === "p" + t.id ? 700 : 0) + (cls.includes("bad") ? 500 : 0) + (own ? 200 : 0) + (near.has(t.id) ? 120 - near.get(t.id) : 0) + Math.log2(t.households));
    }
    for (const c of net.s.stations) {
      const node = "c" + c.id, dry = !net.s.lines.some((l) => l.kind === "land" && (l.a === node || l.b === node));
      add(node, c, `shore ${!c.up || (dry && net.s.lines.some((l) => l.a === node || l.b === node)) ? "bad" : ""} ${sel?.kind === "station" && sel.id === c.id ? "chosen" : ""}`, level > 1 ? "陸揚局" : "", "", "anchor", 60);
    }
    for (const u of net.s.units) add("b" + u.id, u, "unit" + (sel?.kind === "unit" && sel.id === u.id ? " chosen" : ""), "", "", "split", 40);
    if (ghost && !ghost.error) add("ghost", ghost, "shore ghost", Units.words(ghost.price), "", "anchor", 1000);
  }
  const n0 = (n) => Math.round(n).toLocaleString("ja-JP");

  // ---- choosing something
  function choose(next, look = true) {
    sel = next;
    if (next?.kind !== "draft") draft = null;
    ghost = null;
    trail = null;
    compare = next?.kind === "eve" ? compare : null;
    sheet.scrollTop = 0;
    render(true);
    if (next && look) visit();
    Globe.refresh();
  }
  function visit() {
    const near = (p, ppd) => (Globe.seen(p) && Globe.ppd >= ppd * 0.5 ? null : Globe.fly(p, Math.max(ppd, Math.min(Globe.ppd, ppd * 3))));
    if (sel.t !== undefined) near(earth().towns[sel.t], 30);
    else if (sel.kind === "station" || sel.kind === "unit") near((sel.kind === "station" ? net.stations : net.units).get(sel.id), 24);
    else if (sel.kind === "line") {
      const l = net.lines.get(sel.line);
      if (!l.pts.every((p) => Globe.seen(p))) Globe.frameAll(l.pts);
    } else if (sel.kind === "country") Globe.frameAll(earth().countries[sel.c].towns.map((t) => earth().towns[t]), 0.62);
    else if (sel.kind === "deal") near(earth().towns[net.deal(sel.id).at], 24);
    else if (sel.kind === "eve" || sel.kind === "left") Globe.whole();
  }
  function open(key) {
    const id = Number(key.slice(1));
    if (key[0] === "p") choose({ kind: "town", t: id });
    else if (key[0] === "c") choose({ kind: "station", id });
    else if (key[0] === "b") choose({ kind: "unit", id });
    else if (key[0] === "n") choose({ kind: "country", c: id });
    else if (key[0] === "x") choose({ kind: "bundle", ids: key.slice(1).split("-").map(Number), name: bundles().find(([, l]) => l.map((v) => v.id).join("-") === key.slice(1))?.[0] || "まとめた線" }, false);
  }
  // Where the diagnosis says the fault is.
  function follow(fix) {
    if (!fix) return;
    if (fix.town) return near();
    if (fix.deal) return choose({ kind: "deal", id: fix.deal });
    if (fix.line) return choose({ kind: "line", line: fix.line });
    if (fix.country) return choose({ kind: "country", c: fix.country });
    if (fix.node?.[0] === "p" || fix.node?.[0] === "f") return choose({ kind: "town", t: Number(fix.node.slice(1)), tab: fix.dc !== undefined ? "dc" : undefined });
    if (fix.node) open(fix.node);
  }
  // Down into the real town, to the house that has no line.
  function near() {
    if (main) return notice("予行演習のあいだは町にもどれません");
    const h = game.homes().find((v) => !game.served(v));
    choose(null);
    Globe.land();
    if (h) {
      board.focusHome(h);
      Inspection.open(h);
    }
  }

  // ---- hands on the planet
  const owned = (key) => key && (key[0] === "p" ? !!net.pop(Number(key.slice(1))) : key[0] === "c" || key[0] === "b");
  const grab = (key) => !!net && tool !== "station" && !draft?.edit && owned(key);
  // The work a cable from here to there would be, kept while nothing changes.
  function plan(a, b) {
    const key = [a, b, net.revision].join();
    if (plans.key === key) return plans.plan;
    const id = Number(b.slice(1));
    let p;
    if (a === b) p = null;
    else if (owned(b)) p = net.plan(a, b, { pairs: 4 });
    else if (b[0] === "p" && a[0] === "p") {
      if (net.popError(id)) p = { error: net.popError(id), pts: [locate(a), locate(b)] };
      else {
        const series = net.planSeries([id], Number(a.slice(1))), v = series.list[0];
        p = v ? { ...v.line, price: series.price, series } : { error: "海の向こうの町です。押すと接続方法を確認できます", pts: [locate(a), locate(b)] };
        if (v && net.portsUsed(Number(a.slice(1))) >= net.pop(Number(a.slice(1))).ports) p.price += 0;
      }
    } else if (b[0] === "p") p = { error: "先にその町に拠点（PoP）を建てましょう", pts: [locate(a), locate(b)] };
    else p = null;
    plans = { key, plan: p };
    return p;
  }
  function words(p) {
    if (p.error) return p.error;
    const parts = [];
    if (p.series) parts.push("PoP " + Units.yen(p.series.list[0].pop));
    if (p.parts?.hill) parts.push("山 " + Units.yen(p.parts.hill));
    if (p.parts?.river) parts.push("川 " + Units.yen(p.parts.river));
    return `${Math.round(p.km)} km・片道 ${p.ms.toFixed(1)} ms　${net.free ? "" : (parts.length ? "うち " + parts.join("、") + "　" : "") + Units.yen(p.price)}`;
  }
  function aim(a, p, key, at) {
    const b = key && key !== a && ["p", "c", "b"].includes(key[0]) ? key : null, found = b && plan(a, b);
    if (found) {
      draft = { pts: found.pts, kind: found.kind || "land", error: found.error || !net.can(found.price) };
      board.tip(p, !found.error && !net.can(found.price) ? `あと ${Units.yen(found.price - net.s.money)} 足りません（${Units.yen(found.price)}）` : words(found), !!draft.error);
    } else {
      draft = at ? { pts: [locate(a), at], kind: a[0] === "p" ? "land" : "sea" } : null;
      board.tip(p, "");
    }
  }
  function drop(a, p, key) {
    board.tip(p, "");
    draft = null;
    if (key && key !== a) join(a, key);
    else Globe.refresh();
  }
  function join(a, b) {
    from = null;
    if (!["p", "c", "b"].includes(b[0])) return open(b);
    const p = plan(a, b), twin = net.s.lines.find((l) => l.kind === "land" && [l.a, l.b].includes(a) && [l.a, l.b].includes(b));
    if (twin) return choose({ kind: "line", line: twin.id }, false);
    if (!p || p.error) {
      if (p?.error) notice(p.error, true);
      if (!owned(b)) open(b);
      return;
    }
    if (p.kind === "sea") return sketch(a, b);
    if (!net.can(p.price)) return notice("あと " + Units.yen(p.price - net.s.money) + " 足りません", true);
    const done = p.series ? net.buildSeries(p.series) > 0 : net.buildLine(p);
    if (!done) return;
    setTool("select");
    built(b);
    if (p.series) choose({ kind: "town", t: Number(b.slice(1)) }, false);
  }
  function built(key = null, clip = "build") {
    const at = key && locate(key);
    if (at) Globe.pulse(at);
    playSound(clip);
    changed();
  }
  function changed() {
    settle();
    render(true);
    Globe.refresh();
    hud();
    save();
  }
  function sketch(a, b, pairs = 4) {
    draft = { edit: true, a, b, tier: 0, pairs, course: "short", via: null };
    replan();
    sel = { kind: "draft" };
    render(true);
    Globe.frameAll(draft.pts);
    setTool("select", true);
  }
  function replan() {
    const d = draft, way = d.course === "hand" ? d.via : null;
    Object.assign(d, net.plan(d.a, d.b, { via: way, tier: d.tier, pairs: d.pairs, avoid: d.course === "safe" }));
    d.via = d.pts.slice(1, -1);
    Globe.refresh();
  }
  function bend(grip, at) {
    if (!at || !draft?.edit) return;
    draft.course = "hand";
    const via = draft.via.slice();
    if (grip.bend % 2) {
      via.splice((grip.bend - 1) / 2, 0, at);
      grip.bend += 1;
    } else via[grip.bend / 2 - 1] = at;
    draft.via = via;
    replan();
    renderSoon();
  }
  function hover(p, key, at) {
    root.dataset.over = grab(key) ? "node" : "";
    if (tool === "station") {
      const v = at && net?.planStation(at);
      ghost = v ? { ...v } : null;
      board.tip(p, v ? v.error || siteWords(v) : "", !!v?.error);
      Globe.refresh();
      return;
    }
    if (tool === "link" && from) return aim(from, p, key, at);
  }
  const siteWords = (v) => `${earth().towns[v.town].name}まで ${Math.round(v.km)} km　${[v.slope > World.STEEP ? "急な斜面" : "", v.lane ? "航路の近く" : "", v.quake ? "地震域" : "", v.same.length ? "ほかの局と同じ災害エリアです" : ""].filter(Boolean).join("・") || "安全な海岸"}　${Units.yen(v.price)}`;
  function press({ key, line, house, at }) {
    if (!net) return key === "p0" ? Globe.land() : undefined;
    if (tool === "station") {
      if (!at) return;
      const v = net.planStation(at);
      if (v.error) return notice(v.error, true);
      sel = { kind: "shore", plan: v };
      ghost = { ...v };
      render(true);
      return Globe.refresh();
    }
    if (tool === "link") {
      if (from && key && key !== from) return join(from, key);
      if (owned(key)) {
        from = key;
        return render(true);
      }
      if (key) notice("接続元には自社の拠点か陸揚局を選んでください");
      from = null;
      return render(true);
    }
    if (draft?.edit) return;
    if (key === "ghost") return;
    playSound("tap");
    if (key) {
      open(key);
      return;
    }
    if (house) {
      const last = Math.round((house.i + 1) * house.each);
      return choose({ kind: "house", t: house.t, house: house.i + 1, each: house.each, last }, false);
    }
    if (line) return choose({ kind: "line", line }, false);
    choose(null);
  }
  function cancel(all = false) {
    board.tip({ x: 0, y: 0 }, "");
    if (!draft?.edit) draft = null;
    if (all) setTool("select");
  }

  // ---- the tools at the bottom
  function setTool(next, keep = false) {
    tool = next;
    from = null;
    ghost = null;
    board.tip({ x: 0, y: 0 }, "");
    root.dataset.tool = next;
    if (!keep && next !== "select") {
      sel = null;
      draft = null;
    }
    render(true);
    Globe.refresh();
  }
  const seaOpen = () => net && (net.s.stations.length > 0 || net.s.sandbox || net.free || net.earth.countries[0].towns.every((t) => net.pop(t)));
  function tools() {
    const c = net.coverage();
    return [
      ["town", "house", "町へ", true, false],
      ["select", "mouse-pointer-2", "選択", true, tool === "select" && !["study", "eve"].includes(sel?.kind)],
      ["link", "wire", "回線", true, tool === "link"],
      ["station", "anchor", "陸揚局", seaOpen(), tool === "station", "国内のすべての町に PoP をつくる"],
      ["study", "flask-conical", "研究", true, sel?.kind === "study", "", net.gates().some((g) => g.open && !g.done && net.can(g.price)) && !net.free],
      ["eve", "moon", "イブ", true, sel?.kind === "eve", "", c.full && !net.s.cleared],
    ];
  }

  // ---- every command of the sheet
  const commands = {
    close: () => choose(null),
    fix: () => follow(status(sel.t).fix),
    town: (id) => (sel?.kind === "eve" || sel?.kind === "left" ? (choose({ kind: "town", t: +id }, false), Globe.fly(earth().towns[+id], 40)) : choose({ kind: "town", t: +id })),
    country: (id) => choose({ kind: "country", c: +id }),
    line: (id) => choose({ kind: "line", line: +id }),
    deal: (id) => choose({ kind: "deal", id: +id }),
    tab: (id) => ((sel.tab = id), render(true)),
    way: (key) => ((sel.way = key), render(true)),
    near,
    gear(id) {
      if (net.prepare().find((v) => v.id === id)?.go()) built(null, "improve");
    },
    gears() {
      const n = net.equip();
      if (!n) return notice("お金が足りません", true);
      built(null, "improve");
      notice(`増設を ${n} 回`);
    },
    detour: () => second(false),
    detours: () => second(true),
    isp() {
      if (main) return;
      show("security");
      Research.choose("business-0", true);
    },
    left: () => choose({ kind: "left" }),
    eve: () => choose({ kind: "eve" }),
    study: () => choose({ kind: "study" }, false),
    step: () => take(false),
    steps: () => take(true),
    draft(t) {
      const c = picked(+t)?.cross || picked(+t);
      const cross = c?.a ? c : net.crossing(...surveyOf(+t));
      sketch("c" + net.stationNear(cross.a).id, "c" + net.stationNear(cross.b).id, World.SEA_PAIRS);
    },
    part: (id) => net.upgradePop(sel.t, id) && built("p" + sel.t),
    cure: () => net.remedy(status(sel.t))?.go() && built("p" + sel.t, "improve"),
    sat: (orbit) => net.buildSat(net.planSat(sel.t, orbit)) && built("p" + sel.t, "cable"),
    sign(arg) {
      const [kind, as] = arg.split("/"), d = net.sign(kind, as, sel.t);
      if (!d) return;
      built("p" + sel.t);
      choose({ kind: "deal", id: d.id }, false);
    },
    flip(arg) {
      const [id, what] = arg.split("/"), d = net.deal(+id);
      net.setDeal(d.id, { [what]: what === "out" ? (d.out ? 0 : 1) : !d[what] });
      playSound("cable");
      changed();
    },
    out(arg) {
      const [id, v] = arg.split("/").map(Number);
      net.setDeal(id, { out: v });
      changed();
    },
    pref(arg) {
      const [id, pref] = arg.split("/").map(Number);
      net.setDeal(id, { pref });
      changed();
    },
    wider: (id) => net.upgradeDeal(+id) && built(null, "improve"),
    ending: () => ((sel.ending = true), render(true)),
    keep: () => ((sel.ending = false), render(true)),
    end: (id) => net.endDeal(+id) && (choose(null), changed()),
    dc: () => net.openDC(sel.t) && built("p" + sel.t),
    cache: () => net.openCache(sel.t) && built("p" + sel.t),
    warm: (job) => net.warm(sel.t, job) && changed(),
    ttl: (h) => ((net.s.caches[sel.t].ttl = +h), changed()),
    rack: (id) => net.upgradeRack(sel.t, +id) && built("p" + sel.t, "improve"),
    unrack: (id) => net.removeRack(sel.t, +id) && changed(),
    first: (id) => (net.promote(sel.t, +id), changed()),
    add: (job) => net.addRack(sel.t, job) && built("p" + sel.t),
    policy: (id) => ((net.s.dcs[sel.t].policy = id), changed()),
    power: (part) => net.upgradeDC(sel.t, part) && built("p" + sel.t, "improve"),
    wide: (id) => net.upgradeLine(+id) && built(null, "improve"),
    repair: (id) => net.repair(+id) && built(null, "cable"),
    cost(arg) {
      const [id, way] = arg.split("/"), now = net.weight(net.lines.get(+id));
      net.setWeight(+id, way === "auto" ? null : way === "+" ? now + Math.max(1, Math.round(now * 0.25)) : now - Math.max(1, Math.round(now * 0.2)));
      changed();
    },
    off(id) {
      const l = net.lines.get(+id);
      l.off = !l.off;
      net.touch();
      changed();
    },
    unline: (id) => net.removeLine(+id) && (choose(null), changed()),
    branch(id) {
      const l = net.lines.get(+id), u = net.branch(+id, net.pointOn(l, l.km / 2));
      if (u) choose({ kind: "unit", id: u.id }), built("b" + u.id);
    },
    feed(id) {
      const c = net.stations.get(+id);
      c.power = !c.power;
      changed();
    },
    haul(id) {
      const c = net.stations.get(+id);
      if (net.portsUsed(c.town) >= net.pop(c.town).ports && !net.upgradePop(c.town, "ports")) return notice("接続口がいっぱいです", true);
      const p = net.plan("p" + c.town, "c" + id);
      if (p.error) return notice(p.error, true);
      if (net.buildLine(p)) built("c" + id, "cable");
    },
    unstation: (id) => net.removeStation(+id) && (choose(null), changed()),
    site() {
      const c = net.buildStation(sel.plan);
      if (!c) return notice("お金が足りません", true);
      setTool("select");
      choose({ kind: "station", id: c.id }, false);
      built("c" + c.id);
    },
    course(id) {
      draft.course = id;
      if (id === "hand") draft.via = draft.pts.slice(1, -1);
      replan();
      render(true);
    },
    pairs(n) {
      draft.pairs = +n;
      draft.tier = Math.min(draft.tier, +n > 2 ? 3 : 2);
      hold();
    },
    tier: (n) => ((draft.tier = +n), hold()),
    undraft: () => choose(null),
    order() {
      const l = net.buildLine(draft);
      if (!l) return notice("お金が足りません", true);
      choose({ kind: "line", line: l.id }, false);
      built(l.a, "cable");
      notice("発注しました。船がケーブルを敷きに向かいます");
    },
    learn(id) {
      if (!net.buyTech(id)) return;
      built(null, "improve");
      notice("研究「" + World.TECH[id].name + "」を導入");
    },
    probe() {
      sel.probe = !sel.probe;
      render(true);
    },
    begin() {
      if (!net.coverage().full) return;
      net.begin();
      choose(null);
      Globe.whole();
      changed();
    },
    rehearse: () => practise(net.rehearse()),
    test: (kind) => drill(kind),
    compare: weigh,
    result(t) {
      closeModal();
      if (main) stopPractice();
      if (t) choose({ kind: "town", t: +t });
      else changed();
    },
    stop: () => stopPractice(),
    log() {
      logOpen = !logOpen;
      render(true);
    },
    jump: (node) => net && (node[0] === "f" ? choose({ kind: "town", t: Number(node.slice(1)) }) : locate(node) && open(node)),
    tool(id) {
      if (id === "town") return main ? notice("予行演習のあいだは町にもどれません") : Globe.land();
      if (id === "study" || id === "eve") return sel?.kind === id ? choose(null) : (setTool("select"), choose({ kind: id }, id === "eve"));
      setTool(tool === id ? "select" : id);
    },
  };
  const hold = () => (draft.course === "hand" ? null : (draft.via = null), replan(), render(true));
  // The way that is open in the sheet, with its steps as they stand now.
  function picked(t) {
    const list = net.choices(t);
    return list.find((v) => [v.kind, v.orbit || "", v.at].join("/") === sel?.way) || list[0];
  }
  const surveyOf = (t) => {
    const p = earth().towns[t];
    return p.village ? ["v" + t, [t]] : ["c" + p.country, earth().countries[p.country].towns];
  };
  function take(all) {
    const t = sel.kind === "country" ? earth().countries[sel.c].capital : sel.t, v = picked(t);
    if (!v) return;
    sel.way = [v.kind, v.orbit || "", v.at].join("/");
    const n = net.advance(v, t, all);
    if (!n) return notice(net.can(v.next?.price || 0) ? "まだ進められません" : "お金が足りません", true);
    built("p" + v.at, n > 1 ? "improve" : "build");
    if (v.next?.look && !Globe.seen(v.next.look)) Globe.fly(v.next.look, Math.max(18, Math.min(Globe.ppd, 40)));
  }

  // ---- a copy of the world in which nothing can be lost
  // The other way round for whoever hangs on one cable.
  function second(all) {
    let look = null, n = 0;
    for (let i = 0; i < 8; i++) {
      net.round = null;
      const step = net.detour()?.steps.find((v) => !v.done);
      if (!step || step.error || !net.can(step.price) || !step.go()) break;
      look = step.look || look;
      net.round = null;
      n++;
      if (!all) break;
    }
    if (!n) return notice("お金が足りません", true);
    built(null, "cable");
    if (look) Globe.fly(look, Math.max(18, Math.min(Globe.ppd, 40)));
  }
  function practise(copy) {
    save();
    main = net;
    net = copy;
    net.free = main.free;
    seen = net.s.log.at(-1) || null;
    choose(null);
    Globe.whole();
    if (!speed) changeSpeed(prior);
  }
  function stopPractice() {
    if (!main) return;
    net = main;
    main = null;
    debt = 0;
    seen = net.s.log.at(-1) || null;
    choose({ kind: "eve" });
    hud();
  }
  function drill(kind) {
    const copy = net.rehearse({ event: false });
    practise(copy);
    if (!copy.fault(kind)) return stopPractice(), notice("いまの世界では起こりません", true);
    news();
    const bad = copy.s.lines.find((l) => l.cut || (l.kind === "sea" && !copy.alive(l)));
    if (bad) choose({ kind: "line", line: bad.id });
    else choose({ kind: "town", t: Number(Object.entries(copy.s.dcs).find(([, d]) => d.out || d.racks.some((r) => !r.up))?.[0] || 0), tab: "dc" });
  }
  // The same night twice, with and without drawings sent ahead. It runs in
  // small pieces, so that the picture never stops.
  function weigh() {
    const runs = [false, true].map((warm) => net.rehearse({ warm, trouble: [] })), hours = runs[0].s.event.end - runs[0].s.clock;
    const job = (compare = { k: 0, done: false, list: [] });
    const work = () => {
      if (compare !== job) return;
      const until = performance.now() + 14;
      while (performance.now() < until) {
        const run = runs.find((r) => !r.s.event.done);
        if (!run) {
          job.list = runs.map((r) => ({ ok: r.s.event.ok, total: r.s.event.total, missed: r.s.event.missed, sea: r.s.event.bytes.sea, peak: r.s.event.peak, top: r.s.event.top ? r.spotName(r.s.event.top.id) : "なし" }));
          job.done = true;
          return render(true);
        }
        run.tick();
      }
      job.k = runs.reduce((a, r) => a + (r.s.event.done ? 1 : 1 - (r.s.event.end - r.s.clock) / hours), 0) / 2;
      renderSoon();
      setTimeout(work, 0);
    };
    work();
    render(true);
  }

  // ---- what to say next, one short sentence
  function advice() {
    if (!net) return { key: "sky", say: "ほかの町でも子供たちが待っています。夜明けを迎えたら、世界へ配送網を広げましょう。" };
    target = null;
    if (main || (net.s.event && !net.s.event.done) || draft?.edit) return null;
    const say = (key, text, go, mark = null) => ((target = mark), { key, say: text, go });
    const cut = net.s.lines.find((l) => l.cut && !l.cut.call);
    if (cut) return say("cut" + cut.id, `${net.nameOf(cut.a)} のケーブルが切れました。修理船を出しましょう`, "line:" + cut.id);
    const mine = Object.keys(net.s.pops).map(Number);
    // A ship is already on its way: time to look after something else.
    const busy = (d) => {
      const l = d.fix?.line && net.lines.get(d.fix.line);
      return d.code === "calc" || !!l && l.kind === "sea" && (!!l.cut?.call || l.phase !== "up");
    };
    const sick = mine.concat(net.towns.filter((t) => net.s.first["t" + t.id] && !net.pop(t.id)).map((t) => t.id)).map((t) => ({ t, d: status(t) }))
      .filter(({ t, d }) => !busy(d) && (d.ok ? ["make", "full"].includes(d.code) && net.pending(t).all > 30 + (net.s.act[t] || 0) * 1.5 : net.s.first["t" + t] || net.pop(t)))
      .sort((a, b) => Number(a.d.ok) - Number(b.d.ok) || (net.s.act[b.t] || 0) - (net.s.act[a.t] || 0))[0];
    if (sick && !(net.s.tech.auto && sick.d.ok)) {
      const { t, d } = sick, name = net.towns[t].name, cure = net.remedy(d), short = cure && !net.can(cure.price) ? `あと ${Units.yen(cure.price - net.s.money)}。` : "";
      return say("sick" + t + d.code, (d.text.includes(name) ? "" : name + "：") + d.text + "。" + short, cure || !d.fix ? "town:" + t : "goto:" + t, "p" + t);
    }
    const learn = net.gates().find((g) => g.open && !g.done && net.can(g.price * 1.2) && !net.free);
    if (learn) return say("learn" + learn.id, `「${learn.name}」を研究できるようになりました。${learn.text}`, "study");
    if (net.coverage().full) {
      if (net.s.cleared) return null;
      const list = net.prepare().filter((v) => !v.stuck), head = list[0];
      if (list.length) return say("gear", head.late > 5 ? `世界中に配送網が広がりました！　イブに備えて、まず${head.text}を増やしましょう。` : `世界中に配送網が広がりました！　イブのピーク時には、${list.length}か所で容量が足りません。`, "eve");
      const w = net.detour();
      if (w?.weak && w.weak.homes > World.SMALL) return say("spare" + w.key, `${net.towns[w.weak.lost[0]].name}への通信は${w.weak.node.line ? "ケーブル1本" : "1か所の設備"}に頼っています。予備の経路を用意しましょう。`, "eve");
      const step = w && !w.weak && w.steps.find((v) => !v.done);
      if (step) return say("spare" + w.key + step.id, `2本目の経路を作りましょう。${step.text}。`, "eve");
      return say(w && !w.weak ? "laying" : "eve", w && !w.weak ? "2本目のケーブルを工事中です。終わったら、イブの本番へ進みましょう" : "準備はばっちりです。イブの本番へ進みましょう", "eve");
    }
    const next = net.goal();
    if (!next) return null;
    const { town, way } = next, cost = way?.next?.price ?? 0, name = town.village || !town.country ? town.name : earth().countries[town.country].name;
    const pending = net.lines.get(next.waitingFor);
    if (pending) return say("landfall" + pending.id, `${net.nameOf(pending.b)}がまもなく開通します。開通後に、${name}までの最短ルートを調べ直しましょう。`, "line:" + pending.id);
    if (!way?.next) return way ? say("wait" + town.id, `${name}への海底ケーブルを敷設中です。船が着くまでに、ほかの回線を増強しましょう。`, "town:" + town.id, "p" + town.id) : null;
    if (!net.can(cost)) return say("save" + town.id, `次は${name}（${n0(net.people(town))} 世帯）。あと ${Units.yen(cost - net.s.money)}。`, "town:" + town.id, "p" + town.id);
    const first = mine.length === 1 ? "となりの町でも子どもたちが待っています。" : town.village ? "" : town.country && !net.s.deals.length ? "となりの国は別の会社が担当しています。契約すれば届きます。" : "";
    return say("go" + town.id + way.next.id, `${first || `次は${name}（${n0(net.people(town))} 世帯）。`}${mine.length === 1 ? "光っている町を押しましょう。" : way.next.text + "。"}`, "town:" + town.id, "p" + town.id);
  }

  // ---- words on the page. Only what changed is touched, so a button stays
  // the same button while the numbers next to it run.
  function morph(old, html) {
    const box = document.createElement(old.tagName);
    box.innerHTML = html;
    const sync = (a, b) => {
      for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
      kids(a, b);
    };
    const kids = (a, b) => {
      const from = [...a.childNodes], to = [...b.childNodes];
      to.forEach((n, i) => {
        const o = from[i];
        if (!o) a.append(n);
        else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) o.replaceWith(n);
        else if (n.nodeType === 3) o.data !== n.data && (o.data = n.data);
        else sync(o, n);
      });
      from.slice(to.length).forEach((n) => n.remove());
    };
    kids(old, box);
  }
  const texts = new WeakMap();
  function fill(el, html) {
    if (texts.get(el) === html) return;
    texts.set(el, html);
    morph(el, html);
  }
  function page() {
    if (!net || !sel) return "";
    const gone = (sel.kind === "line" && !net.lines.has(sel.line)) || (sel.kind === "station" && !net.stations.has(sel.id)) || (sel.kind === "unit" && !net.units.has(sel.id)) || (sel.kind === "deal" && !net.deal(sel.id)) || (sel.kind === "draft" && !draft?.edit);
    if (gone) return (sel = null), "";
    switch (sel.kind) {
      case "town": return Panels.town(net, sel, status(sel.t));
      case "draft": return Panels.draft(net, draft);
      case "study": return Panels.study(net, "自社の PoP を好きな町に置けます。");
      case "eve": return Panels.eve(net, sel, compare);
      default: return Panels[sel.kind](net, sel);
    }
  }
  let waiting = 0;
  const renderSoon = () => (waiting ||= requestAnimationFrame(() => ((waiting = 0), render(true))));
  function render(now = false) {
    const time = performance.now();
    if (!now && time - drawn < 480) return;
    drawn = time;
    const over = Globe.rise >= 0.5, html = over ? page() : "";
    trail = net && sel?.probe && sel.t !== undefined ? { lines: ["fwd", "back"].flatMap((k) => status(sel.t).route?.[k]?.lines.map(([id]) => id) || []) } : null;
    sheet.hidden = !html;
    document.body.classList.toggle("reading", !!html);
    if (html) fill(sheet, html);
    const wide = board.w > 760 || (board.h < 520 && board.w > 560);
    if (over) Globe.room(html && wide ? -Math.min(190, board.w * 0.17) : 0, html && !wide ? -board.h * 0.2 : 0);
    dock.hidden = !over || !net;
    $("orbit").hidden = !over || !!net;
    cover.hidden = !over || !net;
    logBox.hidden = !over || !net?.s.log.length;
    banner.hidden = !over || !main;
    const e = net?.s.event, live = over && e && !e.done;
    eveBar.hidden = !live;
    if (!over || !net) return;
    fill(dock, tools().map(([id, glyph, label, open, on, need, hot], i) => (open || need ? `<button class="tool ${on ? "active" : ""} ${hot ? "hot" : ""}" data-do="tool:${id}" ${open ? "" : "disabled"} aria-pressed="${on}" title="${open ? label + (i ? "（" + i + "）" : "") : need + " で使えます"}">${i ? `<kbd>${i}</kbd>` : ""}<span class="token">${icon(open ? glyph : "lock")}</span><span class="label">${label}</span></button>` : "")).join(""));
    const c = net.coverage();
    fill(cover, `<span>${icon("earth")}<b>${Panels.share(c.rate)}</b><small>普及率</small></span><i class="meter full"><i style="width:${(c.rate * 100).toFixed(1)}%"></i></i><small>${c.open}/${c.towns} の町　${n0(c.on)} 世帯</small>`);
    const say = net.s.log.filter((v) => logOpen || v.kind !== "例" || net.s.log.length < 6).slice(logOpen ? -80 : board.w < 760 ? -2 : -4);
    logBox.classList.toggle("open", logOpen);
    fill(logBox, `<ol>${(logOpen ? say.reverse() : say).map((v) => `<li data-kind="${v.kind}" ${v.at ? `data-do="jump:${v.at}"` : ""}><time>${Panels.time(v.clock + 9)}</time><b>${v.kind}</b><span>${v.text}</span></li>`).join("")}</ol><button data-do="log" aria-label="${logOpen ? "ログを閉じる" : "ログをひらく"}">${icon(logOpen ? "chevron-down" : "chevron-up")}</button>`);
    if (main) fill(banner, `${icon("rotate-ccw")}<b>予行演習</b><span>本編には影響しません</span><button data-do="stop">終わる</button>`);
    if (live) {
      const start = Math.min(...Object.values(e.open)), len = e.end - start, at = (v) => ((v - start) / len) * 100;
      const zones = net.earth.countries.map((v) => ({ v, peak: e.open[v.capital] + 3 }));
      fill(eveBar, `<div class="score"><b>${Panels.rate(e.ok, Math.max(1, e.ok + e.missed))}</b><small>期限内</small><span>${n0(e.ok)} / ${n0(e.total)}</span>${e.missed ? `<em>遅れ ${n0(e.missed)}</em>` : ""}</div>
        <div class="track"><i class="gone" style="width:${clamp(at(net.s.clock), 0, 100).toFixed(1)}%"></i>${zones.map(({ v, peak }) => `<i class="peak ${Math.abs(net.s.clock - peak) < 3 ? "now" : ""}" style="left:${at(peak).toFixed(1)}%" title="${v.name}　21:00"></i>`).join("")}</div>
        <small>${(() => { const next = zones.filter((z) => z.peak > net.s.clock).sort((a, b) => a.peak - b.peak)[0]; return next ? `次の21時　${next.v.name}（あと ${Math.max(1, Math.round((next.peak - net.s.clock) / World.EVE_PACE))} 秒）` : "最後の町で夜が明けるのを待ちましょう。"; })()}</small>`);
    }
    const line = tool === "link" ? (from ? net.nameOf(from) + "からつなぎたい相手を選ぼう。" : "接続元を選ぼう。拠点からドラッグしても線を引けます。") : tool === "station" ? "海岸を選ぼう。" : "";
    setText("worldHint", line);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-do]");
    if (!b || b.disabled) return;
    const [name, ...rest] = b.dataset.do.split(":");
    if (name === "goto") return (choose({ kind: "town", t: +rest[0] }, false), commands.fix());
    commands[name]?.(rest.join(":"));
  });
  function keys(e) {
    if (e.key === "Escape") {
      if (tool !== "select") setTool("select");
      else if (sel) choose(null);
      else if (main) stopPractice();
      else Globe.land();
      return true;
    }
    if (net && /^[1-5]$/.test(e.key)) {
      const [id, , , open] = tools()[+e.key];
      if (open) commands.tool(id);
      return true;
    }
    return false;
  }
  return {
    load, advance, settle, render, signs, press, grab, aim, drop, hover, bend, cancel, keys, status, advice, choose, near,
    bent: () => render(true),
    straighten(i) {
      if (!draft?.edit) return;
      draft.via.splice(i - 1, 1);
      draft.course = "hand";
      replan();
      render(true);
    },
    earth, seed, ready,
    hush: (key) => hush.add(key),
    quiet: (key) => hush.has(key),
    // Hours in Greenwich, which is where the sun is.
    hour: () => (net ? World.hourOf(net.s.clock, 0) : 9 + clamp((game.clock / Network.NIGHT) * 12, 0, 12)),
    warns: () => !!net && (tool === "station" || !!draft?.edit),
    shown(over) {
      if (!over) (sel = null), (draft = null), (tool = "select"), (from = null), (ghost = null);
      root.dataset.tool = tool;
      const c = $("orbit").firstElementChild;
      c.innerHTML = `<b>冬の地球</b><span>町 50・262,144 世帯</span>`;
      render(true);
      // Do not pull the camera back to the capital mid-gesture.
      if (over && net) net.s.seen.view = true;
    },
    save: () => (main || net)?.s || null,
    result: () => Panels.result(net),
    get net() { return net; },
    get practice() { return !!main; },
    get draft() { return draft; },
    get trail() { return trail; },
    get tool() { return tool; },
    get selected() { return sel && { line: sel.kind === "line" ? sel.line : null, house: sel.kind === "house" ? sel.house : 0, t: sel.t }; },
  };
})();
