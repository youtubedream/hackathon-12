"use strict";
// Build a local test page. A sandboxed frame with a unique origin prevents
// these simulated campaigns from reading or writing the player's saves.
const fs = require("node:fs");
const { bundle } = require("../build.cjs");

async function exercise(width, height, mode) {
  const results = [];
  const check = (v, message) => {
    if (!v) throw Error(message);
    results.push(message);
  };
  const find = (selector) => {
    const node = document.querySelector(selector);
    if (!node) throw Error("Missing " + selector);
    return node;
  };
  const click = (selector) => find(selector).click();
  const rect = (selector) => find(selector).getBoundingClientRect();
  const center = (selector) => {
    const r = rect(selector);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const keydown = (key, el = document) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        code: key === " " ? "Space" : "Key" + key.toUpperCase(),
        bubbles: true,
        cancelable: true,
      }),
    );
  const pointer = (type, p, el = svg, button = 0, pointerType = "mouse") =>
    el.dispatchEvent(
      new PointerEvent("pointer" + type, {
        bubbles: true,
        clientX: p.x,
        clientY: p.y,
        pointerId: 7,
        isPrimary: true,
        pointerType,
        button,
        buttons: type === "up" ? 0 : button === 1 ? 4 : 1,
      }),
    );
  // Sibling SVG layers paint back to front. A cable can be pointer-inert
  // and still cover a station, so a hit test alone would miss this bug.
  const behind = (back, front) => !!(back.compareDocumentPosition(front) & Node.DOCUMENT_POSITION_FOLLOWING);
  const underStations = (path) => path && behind(path, $("stations")) && getComputedStyle(path).pointerEvents === "none";
  const drag = (a, b, checkPreview = false) => {
    const p = board.screen(a),
      q = board.screen(b);
    pointer("down", p, $("node" + a.id));
    pointer("move", q);
    if (checkPreview) {
      check(underStations(document.querySelector("#preview path")), "both ends of the drag are behind their icons");
      const tip = $("wireTip").getBoundingClientRect(), badge = $("node" + b.id).querySelector(".halo").getBoundingClientRect();
      const art = Dots.stationBounds(b, true);
      check(!$("wireTip").hidden && (tip.bottom <= Math.min(badge.top, art.top) || tip.top >= Math.max(badge.bottom, art.bottom)),
        "the quote stays clear of the destination and highlight " + JSON.stringify([tip, badge, art]));
    }
    pointer("up", q);
    if (checkPreview) check(!$("preview").childElementCount, "dropping clears tentative wires");
  };
  const panMap = (button, pointerType = "mouse", node = null) => {
    board.fit();
    const start = node ? board.screen(node) : { x: 35, y: height - 98 };
    const end = { x: start.x + 21, y: start.y - 19 };
    pointer("down", start, node ? $("node" + node.id) : svg, button, pointerType);
    pointer("move", end, svg, button, pointerType);
    pointer("up", end, svg, button, pointerType);
    const moved = Math.hypot(board.pan.x, board.pan.y);
    board.fit();
    return moved;
  };
  const tapNode = (n) => {
    const p = board.screen(n);
    pointer("down", p, $("node" + n.id));
    pointer("up", p);
  };
  const step = (until, limit = 40) => {
    for (let i = 0; i < limit / Network.DT && !until(); i++) {
      game.tick();
      if (s.events.length) handleEvents();
    }
    if (!until()) throw Error("Simulation timed out at " + s.time + " s");
    board.fit();
    hud();
  };
  const validSite = (type) => {
    const sites = [];
    for (let x = 140; x < 1070; x += 30)
      for (let y = 90; y < 728; y += 30) {
        const world = { x, y },
          q = board.screen(world);
        if (
          q.x < 48 ||
          q.x > innerWidth - 48 ||
          q.y < 99 ||
          q.y > innerHeight - 144 ||
          game.placeError(type, x, y)
        )
          continue;
        sites.push(world);
      }
    return sites.sort((a, b) => Network.dist(a, game.nodes.get(2)) - Network.dist(b, game.nodes.get(2)))[0];
  };
  const checkIcons = () =>
    check(
      Array.from(document.querySelectorAll("use")).every((u) => !!$(u.getAttribute("href").slice(1))),
      "all visible SVG symbols resolve",
    );
  const checkFit = (label) =>
    check($("modal").scrollWidth <= $("modal").clientWidth + 1, label + " has no horizontal overflow");
  try {
    // Synthetic events do not own a native pointer. The native drag path is
    // exercised separately in Chrome. Here the test sends each event itself.
    Element.prototype.setPointerCapture = () => {};
    sound = false;
    speed = 0;
    hud();
    // A new srcdoc can execute before Chrome has dispatched resize/pageshow
    // for the new frame. Verify that the app itself settles at the requested
    // size without directly resizing the board from the harness.
    if (document.readyState !== "complete")
      await new Promise((done) => window.addEventListener("load", done, { once: true }));
    await document.fonts.ready;
    const sized = () =>
      board.w === width && board.h === height && innerWidth === width && innerHeight === height;
    if (!sized()) {
      await new Promise((resolve) => {
        const stop = () => {
          window.removeEventListener("resize", update);
          window.removeEventListener("pageshow", update);
          clearTimeout(timeout);
          resolve();
        };
        const update = () => {
          if (sized()) stop();
        };
        const timeout = setTimeout(stop, 2800);
        window.addEventListener("resize", update);
        window.addEventListener("pageshow", update);
      });
    }
    check(
      sized(),
      "expected " +
        width +
        "×" +
        height +
        "; browser " +
        innerWidth +
        "×" +
        innerHeight +
        ", map " +
        board.w +
        "×" +
        board.h,
    );
    const [santa, r, h] = s.nodes;
    const reachable = (selector) => {
      const { x, y } = center(selector);
      return find(selector).contains(document.elementFromPoint(x, y));
    };
    const visible = (el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    // Camera updates only run on rendered frames. Timer callbacks may
    // outnumber those frames by a wide margin on a busy renderer.
    const untilPainted = async (ready, label) => {
      for (let i = 0; i < 150 && !ready(); i++) await new Promise(requestAnimationFrame);
      if (!ready()) throw Error("Camera did not settle: " + label + " " +
        JSON.stringify({ rise: Globe.rise, hidden: $("planet").hidden, world: document.body.classList.contains("onGlobe"), atlas: Atlas.open }));
    };
    const localView = () => untilPainted(() => !Globe.open && $("planet").hidden, "local map");
    const worldView = () => untilPainted(() => Globe.rise === 1 && !$("planet").hidden && document.body.classList.contains("onGlobe"), "Earth");
    const districtClosed = () => untilPainted(() => !Atlas.open && $("atlas").hidden, "district exit");
    const half = (n) => 40 * board.unit * board.scale;
    // A press on a control, with the click the browser would add.
    const press = (el, p = null, type = "mouse") => {
      const b = el.getBoundingClientRect(),
        at = p || { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      pointer("down", at, el, 0, type);
      pointer("up", at, el, 0, type);
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, clientX: at.x, clientY: at.y }));
    };
    const reset = () => {
      restart(false);
      changeSpeed(0);
      if (modal) closeModal();
      return s.nodes;
    };
    const rich = (points = 9999, sandbox = false) => {
      const g = Network.fresh(sandbox);
      g.connect(g.homes()[0], g.s.nodes[1]);
      g.nightfall();
      g.s.points = points;
      g.s.delivered = g.s.grown = 20;
      for (const k of ["build", "specialization", "switch", "dns", "research", "firewall"]) g.s.discovered[k] = true;
      loadGame(g, 0, 1);
      return s.nodes;
    };
    checkIcons();

    if (mode === "debug") {
      // Issue 24: a separate workbench with its own copy of the save.
      const panel = find("#debug");
      check(!panel.open && $("modeTag").textContent.includes("デバッグ"), "debug mode is marked and starts folded");
      panel.open = true;
      const set = (values) => {
        const form = panel.querySelector("form");
        for (const [k, v] of Object.entries(values)) {
          form.elements[k].value = v;
          form.elements[k].dispatchEvent(new Event("input", { bubbles: true }));
        }
        form.requestSubmit();
      };
      changeSpeed(0);
      game.connect(h, r);
      set({ points: TECH[0][2] - 1, delivered: 8, rep: 77 });
      check(s.points === TECH[0][2] - 1 && s.rep === 77 && s.delivered === 8, "points, reputation and deliveries can be set");
      const introducing = () => {
        show("security");
        const label = find('.techNode[data-tech="security-0"]').getAttribute("aria-label");
        closeModal();
        return label;
      };
      check(introducing().includes("残高不足"), "one yen short of the firewall");
      set({ points: TECH[0][2] });
      check(introducing().includes("クリックで導入"), "the price suffices");
      const homes = game.homes().length;
      click("[data-debug=home]");
      const added = game.homes().at(-1);
      check(game.homes().length === homes + 1 && !game.parent(added), "one unconnected house is added");
      hud();
      check(
        [...panel.querySelectorAll("tbody tr")].some((row) => row.textContent.includes("家 " + added.id) && row.textContent.includes("未接続")),
        "the table names every part and what it is wired to",
      );
      click("[data-debug=keep]");
      const [points, time, links] = [s.points, s.time, s.links.length];
      game.connect(added, r);
      const before = s.time;
      click("[data-debug=step]");
      check(Math.abs(s.time - before - 1) < 0.001 && s.links.length === links + 1, "one second runs while paused");
      click("[data-debug=back]");
      check(
        s.points === points && s.time === time && s.links.length === links && !game.parent(game.nodes.get(added.id)),
        "the kept board returns with its wires, budget and time",
      );
      check(debugging, "saves stay in memory");
      parent.postMessage({ pass: true, checks: results.length }, "*");
      return;
    }

    // The first launch helps to build the town the game then goes on with.
    check(s.guide && !$("coach").hidden && $("coach").textContent.includes("ルーター"), "the first launch teaches the first wire");
    check(!document.querySelector("#debug") && $("dock").hidden, "no debug panel and no toolbox on the first map");
    const inView = (selector) => {
      // Entrances slide a few pixels. Judge where they come to rest.
      for (const a of find(selector).getAnimations()) if (Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish();
      const b = rect(selector);
      return b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
    };
    const place = (selector) => JSON.stringify(rect(selector));
    const counters = ["#balance .wallet", "#purse", "#deliveries", "#reputation"];
    check(
      counters.every((q) => find(q).matches('button[data-act="stats"]') && inView(q) && reachable(q)) &&
        visible(find(".wallet #pps")) && !!find('.wallet [data-icon="giftfull"]'),
      "delivery speed, money, deliveries and reputation have independent controls from the first wire",
    );
    const clearOf = (q, r) => {
      const a = rect(q), b = rect(r);
      return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
    };
    check(inView("#coach"), "the advice is on screen " + place("#coach"));
    check(clearOf("#balance", "#coach"), "the first advice leaves the counters visible " + place("#coach"));
    check([santa, r, h].every((n) => {
      const p = board.screen(n);
      return $("node" + n.id).contains(document.elementFromPoint(p.x, p.y));
    }), "nothing covers the first three stations");
    // Santa's hat extends above the SVG button. The card must leave the
    // whole sprite visible, including at the two landscape breakpoints.
    await new Promise(requestAnimationFrame);
    {
      const card = rect("#coach"), sprite = Dots.stationBounds(santa);
      check(card.bottom + 8 <= sprite.top || card.left >= sprite.right + 4 || card.right <= sprite.left - 4,
        "the first card clears Santa's hat " + JSON.stringify({ card, sprite }));
    }
    // Issue 29: the first letter goes through the router, never straight to Santa.
    check(["tracks", "guide", "traffic", "survey", "jams"].every((id) => behind($(id), $("stations"))),
      "normal wires, tutorial dashes, packets and overlays sit behind the icons");
    drag(h, santa, true);
    check(!game.parent(h) && $("notice").textContent.includes("ルーター"), "a direct wire to Santa is refused with the reason");
    drag(h, r, true);
    check(game.parent(h) === r, "house to router is the first wire");
    // Each step is there the moment the last one is done.
    const coach = () => $("coach").textContent.replace(/閉じる/g, "");
    const advised = (text) => {
      Coach.update();
      check(inView("#coach") && coach().includes(text), "the advice goes on: " + text + " / " + coach());
      const b = rect("#coach");
      check(s.nodes.every((n) => {
        const p = board.screen(n), e = half(n) * 0.6;
        return p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight && (p.y - e > b.bottom || p.y + e < b.top || p.x - e > b.right || p.x + e < b.left);
      }), "every station is in view and clear of the advice: " + text + " " + JSON.stringify({
        hint: b, stations: s.nodes.map((n) => [n.id, board.screen(n), half(n) * 0.6]),
      }));
    };
    step(() => game.homes().length === 2, 1);
    advised("もう1軒");
    drag(game.homes()[1], r);
    step(() => game.homes().length === 3, 1);
    advised("ゲーム機");
    check(inView("#dock") && find('[data-tool="santa"]').classList.contains("pointed"), "the tool to press is marked");
    click('[data-tool="santa"]');
    Coach.update();
    check(find('[data-build="game"]').classList.contains("pointed"), "then the Santa in it");
    press(find('[data-build="game"]'));
    const spot = board.screen(Guide.opening(game).spot);
    pointer("move", spot);
    pointer("down", spot);
    pointer("up", spot);
    const helper = s.nodes.find((n) => n.kind === "santa" && n.job === "game");
    check(!!helper, "the helper stands where the ring was");
    advised("サンタもルーター");
    drag(helper, r);
    advised("完成");
    await wait(60);
    $("notice").textContent = "確認";
    check(rect("#notice").top >= rect("#coach").bottom, "a message stands below the advice");
    $("notice").textContent = "";
    const town = s.nodes.map((n) => n.id).join();
    drag(game.homes()[2], r);
    step(() => !s.guide, 1);
    check(s.nodes.map((n) => n.id).join().startsWith(town) && !$("night").hidden && inView("#night"), "the night begins in the very same town");
    check(!modal && $("notice").textContent.includes("朝6時"), "without another screen in between");
    step(() => s.delivered >= 5);
    check(s.points > 0 && s.rep === 100, "it pays from the start");
    check(!document.querySelector('[data-act="stages"], [data-stage]'), "there are no stages to pick");
    check(counters.every((q) => reachable(q) && clearOf(q, "#night") && clearOf(q, ".controls")),
      "time and map counters stay separate " + [place("#balance"), place("#night"), place(".controls")]);
    for (const q of counters) {
      click(q);
      check(modal === "stats", q + " opens the statistics");
      closeModal();
    }
    click("#menu");
    check(inView("#modal"), "menu fits");
    closeModal();
    checkIcons();

    rich(888888888);
    s.delivered = 88888888;
    s.security = 2;
    game.pps = () => 888888;
    hud();
    check([...counters, "#security"].every((q) =>
      inView(q) && reachable(q) && ["#night", ".controls", "#modeTag"].every((other) => clearOf(q, other))),
      "large counters and security fit while paused " + [place("#balance"), place("#night"), place(".controls")]);

    // Issue 22: clicking and dropping agree at every point of a router.
    for (const scale of [1, 0.62]) {
      const [, router, home] = reset();
      board.magnify(scale);
      const p = board.screen(router), e = half(router);
      const spots = {
        center: [0, 0], topRight: [e * 0.93, -e * 0.93], topLeft: [-e * 0.93, -e * 0.93],
        bottomRight: [e * 0.93, e * 0.8], edge: [e * 0.99, 0], justOutside: [e + 7, 0],
      };
      for (const [name, [dx, dy]] of Object.entries(spots)) {
        const at = { x: p.x + dx, y: p.y + dy };
        pointer("down", board.screen(home), $("node" + home.id));
        pointer("move", { x: at.x + 40, y: at.y - 30 });
        pointer("move", at);
        check(svg.dataset.snapped === "yes", "the line is drawn as caught at " + name + " ×" + scale);
        pointer("up", at);
        const cable = game.neighbors(home)[0];
        check(game.parent(home) === router, "dropping connects at " + name + " ×" + scale);
        game.remove(cable, true) || game.remove(cable);
        if (game.parent(home)) reset();
        board.magnify(scale);
      }
      const [, r2, h2] = s.nodes;
      const far = { x: p.x + e + 60, y: p.y + e + 60 };
      if (!board.nearest(far, 18)) {
        pointer("down", board.screen(h2), $("node" + h2.id));
        pointer("move", far);
        check(underStations(find("#preview path")), "a loose wire starts under its source");
        check(svg.dataset.snapped === "no", "a loose line is not drawn as caught ×" + scale);
        pointer("up", far);
        check(!game.parent(h2) && $("notice").textContent.length > 5, "missing says why nothing was connected ×" + scale);
      }
      void r2;
    }

    // Issue 28: the first objects can go too.
    {
      const [one, two] = rich();
      check(game.canRemove(one) && game.canRemove(two), "the first Santa and router can be removed");
    }
    // Issue 21: the coordinates from the report.
    {
      rich();
      const g = new Network.Game(JSON.parse(JSON.stringify(s)));
      const other = g.s.nodes.find((n) => n.kind === "router");
      check(!!g.placeError("santa", other.x + 109, other.y) && Network.dist({ x: 410, y: 160 }, { x: 490, y: 240 }) > 110, "Santa and a router keep 110 apart");
    }

    // The early two-button shelf used to squeeze its hint to two letters
    // per line next to the locked AUTO switch, even on a wide screen.
    {
      const early = Network.fresh();
      early.connect(early.homes()[0], early.s.nodes[1]);
      early.nightfall();
      early.s.points = 510;
      Object.assign(early.s.discovered, { build: true, switch: true });
      loadGame(early, 0, 1);
      click("[data-tool=router]");
      check($("deviceList").children.length === 2 && $("autoWire").disabled, "only the router and switch are available");
      const readable = () => {
        const css = getComputedStyle($("deviceHint"));
        const twoLines = 2 * parseFloat(css.lineHeight) + parseFloat(css.paddingBlockStart) + parseFloat(css.paddingBlockEnd);
        return $("deviceHint").scrollHeight <= twoLines + 1 && $("deviceHint").scrollWidth <= $("deviceHint").clientWidth + 1 &&
          clearOf("#deviceHint", "#autoWire") && inView("#hardware") && inView("#autoWire");
      };
      check(readable(), "the initial hint has room for two lines " + place("#deviceHint"));
      for (const device of ["router", "switch"]) {
        const selector = '[data-device="' + device + '"]';
        find(selector).dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
        check($("deviceHint").textContent === devices[device].hint, "hover shows the " + device + " description");
        check(readable(), "the " + device + " hint fits beside AUTO " + place("#deviceHint"));
        check(reachable(selector) && reachable('[data-about="' + device + '"]'), "both " + device + " buttons are usable");
      }
      setTool("select");
    }

    // Issue 26: the "i" explains without starting to build.
    rich();
    click("[data-tool=router]");
    const shown = [...document.querySelectorAll("#deviceList .ware")];
    check(shown.length >= 4 && shown.every((w) => w.querySelector("[data-device], [data-research]") && w.querySelector(".about")), "every device has its own information button: " + shown.map((w) => w.textContent.trim()).join());
    for (const w of shown) {
      const kind = w.querySelector("[data-device]")?.dataset.device || "locked", count = s.nodes.length;
      press(w.querySelector(".about"));
      check(!$("partInfo").hidden && tool === "select" && s.nodes.length === count, "information opens without choosing " + kind);
      check(inView("#partInfo") && $("partInfo").scrollWidth <= $("partInfo").clientWidth + 1, "information fits: " + kind);
      press(find('#partInfo [data-act="close-info"]'));
      check($("partInfo").hidden && !$("hardware").hidden, "closing returns to the same choice: " + kind);
    }
    press(find("[data-device=switch]"));
    check(tool === "switch", "pressing the part itself still starts placing it");
    setTool("select");
    click("[data-tool=santa]");
    press(find("#specialties .about"));
    check(!$("partInfo").hidden && tool === "select", "a Santa explains itself too");
    keydown("Escape");
    setTool("select");

    // Issue 31: move from the circle around a station.
    {
      const nodes = rich(), router = nodes[1];
      board.fit();
      tapNode(router);
      const kinds = [...document.querySelectorAll("#commands button")].filter(visible).map((b) => b.dataset.act);
      check(["info", "move", "remove"].every((k) => kinds.includes(k)), "info, move and remove are all in the bottom toolbar");
      check(reachable('#commands [data-act="move"]'), "move can be pressed");
      click('#commands [data-act="move"]');
      const site = validSite("switch"), links = game.neighbors(router).length, budget = s.points;
      const at = board.screen(site);
      pointer("move", at);
      check(underStations(find("#preview path")) && behind($("stations"), find("#devicePreview .ghost")),
        "moving a device keeps the wires below all stations and the carried device on top");
      pointer("down", at);
      pointer("up", at);
      check(Network.dist(router, site) < 11 && game.neighbors(router).length === links, "the station moves with its wires");
      // What is drawn has to follow, not only the numbers behind it.
      const drawn = (n) => {
        const m = $("node" + n.id).getCTM(), p = board.local(n), o = board.origin;
        return Math.hypot(m.e - (o.x + p.x * board.scale), m.f - (o.y + p.y * board.scale));
      };
      check(!document.querySelector("#devicePreview *, #preview *"), "both placement layers clear on drop");
      check(drawn(router) < 1, "its picture stands at the new place: " + drawn(router));
      check(s.nodes.every((n) => drawn(n) < 1) && !document.querySelector(".lifted"), "and so does everything else");
      check(s.points <= budget && tool === "select", "moving ends the tool");
      const old = { x: router.x, y: router.y };
      tapNode(router);
      click('#commands [data-act="move"]');
      keydown("Escape");
      check(router.x === old.x && router.y === old.y && tool === "select", "Escape leaves it where it was");
    }

    // A part put on top of another replaces it and inherits its lines.
    {
      const nodes = rich(), router = nodes[1];
      board.fit();
      const lines = game.neighbors(router).map((e) => e.id).join();
      setTool("switch");
      const at = board.screen(router);
      pointer("move", { x: at.x + 6, y: at.y - 5 });
      check($("node" + router.id).classList.contains("covered") && $("wireTip").textContent.includes("入れ替え"), "covering is announced: " + $("wireTip").textContent);
      check(inView("#wireTip"), "the announcement fits " + place("#wireTip"));
      pointer("down", { x: at.x + 6, y: at.y - 5 });
      pointer("up", { x: at.x + 6, y: at.y - 5 });
      const part = s.nodes.find((n) => n.kind === "switch");
      check(part && !game.nodes.has(router.id) && part.x === router.x && part.y === router.y, "the switch stands in the router's place");
      check(game.neighbors(part).map((e) => e.id).join() === lines && tool === "select", "with the same lines");
      // A Santa takes one line only, so the others are shown as lost.
      setTool("select");
      const extra = game.add("home", 745, 590, "toy", true);
      game.connect(extra, part);
      game.cover(part, "router");
      const hub = s.nodes.find((n) => n.kind === "router");
      board.redraw();
      setTool("firewall");
      pointer("move", board.screen(hub));
      check(document.querySelectorAll(".track.severed").length === 1 && $("wireTip").textContent.includes("1 本が切れます"), "the line that will be cut is marked: " + $("wireTip").textContent);
      keydown("Escape");
      check(!document.querySelector(".severed, .covered") && game.nodes.has(hub.id), "Escape changes nothing");
      setTool("select");
    }

    // Issue 25: a closed ring is final, an open one never is.
    for (const scale of [1, 0.6]) {
      const [, router] = rich();
      const site = validSite("switch");
      const part = game.add("switch", site.x, site.y);
      board.redraw();
      board.fit();
      board.magnify(scale);
      void router;
      click("[data-tool=erase]");
      const at = board.screen(part), el = () => $("node" + part.id);
      pointer("down", at, el());
      Dismantle.update(Dismantle.holding.start + Dismantle.duration * 0.9);
      pointer("up", at);
      check(game.nodes.has(part.id), "letting go early keeps it ×" + scale);
      pointer("down", at, el());
      Dismantle.update(Dismantle.holding.start + Dismantle.duration);
      pointer("up", at);
      check(!game.nodes.has(part.id), "letting go right after the ring closes removes it ×" + scale);
      setTool("select");
    }

    // Research nodes are buttons, with an all-or-nothing bundle price.
    {
      rich(219);
      show("security");
      checkFit("research");
      const tech = (id) => find('.techNode[data-tech="' + id + '"]');
      check(!document.querySelector('[data-tech="business-1"]') && !find("#techGrid").textContent.includes("管理センター"), "no retired research");
      check(tech("security-1").textContent.includes("220"), "TLS quotes the firewall too");
      check(tech("security-1").getAttribute("aria-label").includes("計 220 yen") &&
        [...document.querySelectorAll(".techNode")].every((n) => !n.textContent.includes('">') && !n.getAttribute("aria-label").includes("<")),
        "research labels contain words, never markup");
      tech("security-1").focus();
      check(find("#techInfo").textContent.includes("ファイアウォール") && !s.security, "focus previews prerequisites for free");
      press(tech("security-1"));
      check(s.points === 219 && !s.security && find("#techInfo .invest").disabled && find("#techInfo").textContent.includes("あと 1"), "one yen short, no partial purchase");
      s.points = 578;
      show("security");
      press(tech("security-1"), null, "touch");
      check(s.security === 2 && s.points === 358 && tech("security-1").classList.contains("known"), "a tap on TLS buys the two missing technologies");
      press(tech("security-0"));
      check(s.points === 358 && s.security === 2, "an installed prerequisite can be inspected for free");
      keydown("Enter", tech("routing-1"));
      check(s.routing === 2 && s.points === 123, "Enter buys the selected route bundle");
      press(tech("security-2"));
      check(s.security === 2 && s.points === 123 && find("#techInfo").textContent.includes("あと 117"), "uses the price of missing steps only");
      check(!find("#techGrid").textContent.includes("長押し") && !find("#techInfo").textContent.includes("長押し"), "no hold gesture needed");
      closeModal();
      check(!$("centerOpen") && !$("center"), "management no longer appears");
      keydown("c");
      check(!modal, "C cannot open the retired center");
    }

    // A continuous wheel gesture passes the local map, the neighbourhood
    // and the entire planet without a pause or a separate world button.
    {
      const g = Network.fresh(true);
      g.connect(g.homes()[0], g.s.nodes[1]);
      while (g.homes().length < 12) g.spawn();
      loadGame(g, 0, 1);
      await wait(320);
      board.fit();
      const roll = (el, deltaY) => el.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: width / 2, clientY: height / 2, bubbles: true, cancelable: true }));
      const before = board.zoom;
      roll(svg, 100);
      check(board.zoom > before * 0.88, "one notch is a small step");
      for (let i = 0; i < 90 && !board.lowest; i++) roll(svg, 100);
      check(board.lowest && Globe.rise < 0.2, "one step passes smoothly through the edge of the region");
      check(s.nodes.every((n) => {
        const p = board.screen(n);
        return p.x > 0 && p.y > 0 && p.x < width && p.y < height;
      }), "and every house of all three towns is in view");
      check(find('[data-zoom="-"]').title.includes("地球"), "the minus button now leads to the globe");
      for (let i = 0; i < 90; i++) roll(svg, 100);
      check(Globe.level === 0, "one unbroken swipe reaches the world scale");
      await worldView();
      await wait(120);
      check(Globe.rise === 1 && !$("planet").hidden && inView("#worldDock") && reachable('#worldDock [data-do="tool:town"]'), "scrolling on reaches the globe");
      check(!visible(find("#tools")) || getComputedStyle($("dock")).visibility === "hidden", "building tools step aside");
      const eye = document.createElement("canvas");
      eye.width = eye.height = 1;
      let shade = [];
      // The picture is only there in the frame that drew it.
      for (let i = 0; i < 20 && !shade[3]; i++) {
        Globe.refresh();
        await new Promise(requestAnimationFrame);
        eye.getContext("2d").drawImage($("globe"), $("globe").width / 2, $("globe").height / 2, 1, 1, 0, 0, 1, 1);
        shade = eye.getContext("2d").getImageData(0, 0, 1, 1).data;
      }
      check(shade[3] === 255, "the globe is painted");
      for (let i = 0; i < 60 && Globe.open; i++) roll($("planet"), -100);
      check(!Globe.open, "zooming in on the first town returns without pressing a button");
      await localView();
      check(!Globe.open && !board.svg.style.transform && $("planet").hidden, "the town returns");
      check(board.zoom >= board.minZoom, "continues into a valid local map");
    }

    // The camera has arrived once the towns stop moving on the screen.
    const landed = async () => {
      for (let i = 0, still = 0, before = ""; i < 160 && still < 3; i++) {
        await new Promise(requestAnimationFrame);
        await wait(25);
        const now = JSON.stringify(Atlas.screen(game.areas()[0]));
        still = !Atlas.flying && now === before ? still + 1 : 0;
        before = now;
      }
    };
    // The district map: every town as a plot, seen straight from above.
    {
      check(inView("#areaMap") && $("areaMap").dataset.count === "11", "the map button counts the houses without a line: " + $("areaMap").dataset.count);
      const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      check(apart(rect("#areaMap"), rect("#resizeLog")) && reachable("#resizeLog") && reachable("#areaMap"), "the map button and the log button do not touch");
      click("#areaMap");
      await landed();
      const names = [...document.querySelectorAll("#atlas .signs [data-area]")];
      check(Atlas.open && names.length === 3 && names.every((b, i) => b.textContent.includes(townName(i))), "three towns are named");
      const boxes = names.map((b) => b.getBoundingClientRect());
      check(boxes.every((b) => b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height), "their names are on screen");
      check(boxes.every((b, i) => boxes.every((c, j) => i === j || b.right <= c.left || c.right <= b.left || b.bottom <= c.top || c.bottom <= b.top)), "and do not cover each other");
      check(names.every((b) => b.contains(document.elementFromPoint(b.getBoundingClientRect().x + b.offsetWidth / 2, b.getBoundingClientRect().y + b.offsetHeight / 2))), "each can be pressed");
      check(names[0].classList.contains("issue"), "a town with houses left out is marked");
      check(["areas", "orbit"].every((act) => inView('#atlas [data-act="' + act + '"]') && reachable('#atlas [data-act="' + act + '"]')), "both ways out can be pressed");
      check(getComputedStyle($("dock")).visibility === "hidden", "building tools step aside for the map");
      names[2].click();
      await districtClosed();
      const p = board.screen(game.areas()[2]);
      check(!Atlas.open && $("atlas").hidden && Math.abs(p.x - board.mid.x) < 60 && Math.abs(p.y - board.mid.y) < 90, "pressing a town goes there " + JSON.stringify([p, board.mid]));
      keydown("m");
      check(Atlas.open, "M opens it as well");
      keydown("Escape");
      await districtClosed();
      check(!Atlas.open && board.zoom === 1, "Escape returns to the whole network");
    }

    // Issue 59: the first house abroad is wired to a router of its own town.
    {
      const fresh59 = () => {
        rich(600);
        for (let i = 0; i < 9 && !s.outside; i++) game.spawn();
        s.points = 600;
        game.signISP();
        const h = game.nodes.get(s.outside.home);
        const put = (kind, job) => {
          for (let r = 150; r < 420; r += 30)
            for (let a = 0; a < 12; a++) {
              const x = h.x + Math.cos((a * Math.PI) / 6) * r, y = h.y + Math.sin((a * Math.PI) / 6) * r;
              if (game.placeError(kind, x, y) || game.regionAt({ x, y })?.index !== 1) continue;
              const n = game.add(kind, x, y, job);
              if (n) return n;
            }
        };
        const near = put("router"), server = put("santa", h.job);
        game.wire(near, server);
        loadGame(Network.restore(JSON.parse(JSON.stringify(s))), 0, 1);
        board.focusArea(1);
        return [h, near, server].map((n) => game.nodes.get(n.id));
      };
      const hints = () => document.querySelectorAll(".ispHint").length;
      let [h, near, server] = fresh59();
      check(hints() === 2 && s.points - game.spendable() === 2 * COST.link, "both suggested lines are drawn and paid for");
      tapNode(h);
      check(obj() === h && inView("#panel") && $("panel").textContent.includes("未接続"), "a tap shows the house " + place("#panel"));
      const before = [s.links.length, s.points].join();
      tapNode(near);
      check(obj() === near && !game.parent(h) && [s.links.length, s.points].join() === before, "looking at the next part lays no cable and costs nothing");
      tapNode(h);
      $("commands").querySelector('[data-act="from"]').click();
      tapNode(near);
      check(!!game.route(h) && !hints() && game.spendable() === s.points, "connect and a tap wire the house, the suggestion goes away");
      step(() => s.outside.phase === "done");
      check(!game.teachingISP() && !hints(), "the present arrives and the lesson is over");
      [h, near, server] = fresh59();
      drag(h, near);
      check(!!game.route(h) && !hints(), "dragging does the same");
      [h, near, server] = fresh59();
      setTool("link");
      tapNode(h);
      tapNode(server);
      check(src === h && $("notice").textContent.includes("空いた所") && inView("#notice"), "with the cable in hand it says how to stop " + place("#notice"));
      setTool("select");
      // The two suggested lines still work, in either order.
      for (const turn of [0, 1]) {
        fresh59();
        const pairs = game.ispWires();
        for (const [a, b] of turn ? pairs.reverse() : pairs) check(!!game.wire(a, b), "the suggested line can be drawn " + turn);
        check(!!game.route(game.nodes.get(s.outside.home)) && !game.ispWires().length, "and they reach the Santa " + turn);
      }
    }
    // The world above the town: the same houses, more and more of them.
    {
      const g = Network.fresh(true);
      for (let i = 0; i < 9; i++) g.spawn();
      g.homes().slice(0, 7).forEach((h) => g.connect(h, g.s.nodes[1]));
      loadGame(g, 0, 1);
      Globe.launch();
      Globe.close();
      await new Promise(requestAnimationFrame);
      check(Globe.rise === 0 && $("planet").hidden, "a cancelled launch cannot reopen the planet on a new map");
      Globe.launch();
      await worldView();
      const n = Realm.net, go = (cmd) => {
        const b = document.createElement("button");
        b.dataset.do = cmd;
        document.body.append(b);
        b.click();
        b.remove();
        Realm.render(true);
      };
      const mark = (key) => document.querySelector(`.mark[data-mark="${key}"]`);
      // The houses of the town are counted a little later than they change.
      Realm.net.neighbours(s.delivered, g.homes().filter((h) => g.route(h)).length, g.homes().length);
      Realm.render(true);
      const total = g.homes().length, on = n.connected(0) - (64 - total);
      {
        // The widest numbers a grown world shows.
        const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        const kept = ["pps", "ppsUnit", "points", "pointsUnit", "score"].map((id) => [id, $(id).textContent]);
        for (const [id, v] of [["pps", "888.88"], ["ppsUnit", "kPPS"], ["points", "888.88M"], ["pointsUnit", "yen"], ["score", "8,888.8万"]]) $(id).textContent = v;
        const cards = ["#balance", ".controls", "#cover"].map(rect);
        check(cards.every((a, i) => cards.every((b, j) => i === j || apart(a, b))), "large numbers stay in their card " + JSON.stringify(cards.map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round))));
        for (const [id, v] of kept) $(id).textContent = v;
      }
      check(n && visible($("worldDock")) && inView("#balance") && inView(".zoom"), "the world has its own tools " + place("#balance") + place(".zoom") + place("#worldDock"));
      check([...document.querySelectorAll("#worldDock button")].every((b) => b.contains(document.elementFromPoint(b.getBoundingClientRect().x + b.offsetWidth / 2, b.getBoundingClientRect().y + b.offsetHeight / 2))), "and each can be pressed");
      check(mark("p0")?.textContent.replace(/\s/g, "").includes(`${n.connected(0)}/64`) && on === g.homes().filter((h) => g.route(h)).length && on < total, "the houses without a line are counted from far away: " + mark("p0")?.textContent + " " + [on, total]);
      go("town:0");
      check(inView("#site") && $("site").textContent.replace(/\s/g, "").includes(`${64 - n.connected(0)}軒`), "and the town says how many: " + $("site").textContent.slice(0, 90));
      // One press for the nearest town.
      const next = n.goal().town;
      go("town:" + next.id);
      check(inView("#site") && $("site").scrollWidth <= $("site").clientWidth + 1 && $("site").textContent.includes(next.name), "a new town introduces itself");
      const build = document.querySelector("#site button.primary:not(:disabled)");
      build.scrollIntoView({ block: "center" });
      check(build.contains(document.elementFromPoint(build.getBoundingClientRect().x + build.offsetWidth / 2, build.getBoundingClientRect().y + build.offsetHeight / 2)), "its button can be pressed");
      build.click();
      check(!!n.pop(next.id) && n.reachable(next.id), "one press builds the PoP and its line");
      // Grow the rest without a player.
      for (let guard = 0; guard < 900 && n.goal(); guard++) {
        const { way, town } = n.goal();
        if (!way.next || !n.advance(way, town.id, true)) n.s.lines.forEach((l) => l.kind === "sea" && l.phase !== "up" && ((l.phase = "up"), (l.seen = true), n.s.ships.forEach((v) => (v.job = null)), n.touch())), n.tick(), n.tick(), n.tick(), n.tick();
      }
      for (const t of Object.keys(n.s.pops)) n.fillPop(Number(t));
      for (let i = 0; i < 40; i++) n.tick();
      const cover = n.coverage();
      check(cover.rate > 0.99, "the whole world can be reached: " + cover.rate);
      Globe.whole();
      await wait(900);
      Realm.render(true);
      check($("planet").querySelectorAll("*").length < 700, "262,144 families are not 262,144 elements: " + $("planet").querySelectorAll("*").length);
      // Every page of the sheet, on this screen.
      const sea = n.s.lines.find((l) => l.kind === "sea"), own = Object.keys(n.s.pops).map(Number).find((t) => t && !n.towns[t].village);
      const pages = ["town:0", "tab:dc", "tab:lines", "town:" + own, "country:1", "country:2", "line:" + sea.id, "deal:" + n.s.deals[0].id, "study", "eve", "left"];
      for (const cmd of pages) {
        if (!cmd.startsWith("tab:")) Realm.choose(null);
        go(cmd);
        const box = $("site");
        check(inView("#site") && box.scrollWidth <= box.clientWidth + 1 && box.textContent.trim().length > 20, "the sheet fits: " + cmd + " " + place("#site") + [...box.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > box.getBoundingClientRect().right).slice(0, 4).map((e) => e.outerHTML.slice(0, 90)));
        check(!/undefined|NaN|\[object/.test(box.innerHTML), "and says something: " + cmd);
        check([...box.querySelectorAll("button")].every((b) => b.offsetHeight >= 30 || b.classList.contains("link")), "its buttons are large enough: " + cmd + [...box.querySelectorAll("button")].filter((b) => b.offsetHeight < 30).map((b) => b.outerHTML.slice(0, 90) + b.offsetHeight));
      }
      // Going up and down changes nothing but the picture.
      const kept = JSON.stringify([n.s.lines, n.s.pops, n.s.money, n.s.delivered]);
      for (let i = 0; i < 12; i++) Globe.step(i % 2 ? 2 : 0.5);
      await wait(200);
      check(JSON.stringify([n.s.lines, n.s.pops, n.s.money, n.s.delivered]) === kept, "zooming moves nothing");
      check(!!World.restore(JSON.parse(JSON.stringify(n.s))), "and the world can be saved");
      Realm.choose(null);
      // The night itself, with the widest numbers and the smallest screens.
      check(!!n.begin(), "the night can begin");
      Realm.render(true);
      {
        const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        const kept = ["pps", "ppsUnit", "points", "pointsUnit"].map((id) => [id, $(id).textContent]);
        for (const [id, v] of [["pps", "888.88"], ["ppsUnit", "kPPS"], ["points", "888.88M"], ["pointsUnit", "yen"]]) $(id).textContent = v;
        const cards = ["#balance", ".controls", "#cover", "#eve", "#worldDock"].filter((q) => visible(document.querySelector(q))).map((q) => [q, rect(q)]);
        check(cards.some(([q]) => q === "#eve") && cards.every(([, a], i) => cards.every(([, b], j) => i === j || apart(a, b))), "the night has its own place " + JSON.stringify(cards.map(([q, r]) => [q, ...[r.left, r.top, r.right, r.bottom].map(Math.round)])));
        for (const [id, v] of kept) $(id).textContent = v;
      }
      n.s.event = null;
      go("tool:town");
      await localView();
      check(!Globe.open && g.homes().length === total && !document.body.classList.contains("onGlobe"), "the first town is still the same");
    }

    const paying = (g, points) => {
      g.nightfall();
      g.s.sandbox = false;
      g.s.points = points;
      for (const k of ["build", "specialization", "switch", "dns", "research", "firewall", "radio"]) g.s.discovered[k] = true;
      g.s.events.length = 0;
      loadGame(g, 0, 1);
    };
    // Issues 32 and 33: base stations, automatic wiring, several towns at once
    // and building over a house, all through the same buttons as a player.
    {
      const g = Network.fresh(true);
      g.connect(g.homes()[0], g.s.nodes[1]);
      while (g.homes().length < 12) g.spawn();
      const isps = g.areas().slice(1).map((a) => g.add("isp", a.x - 280, a.y - 10, null, true));
      check(isps.every(Boolean), "both other towns have an ISP");
      paying(g, 1800);
      await wait(320);
      board.focusArea(0);
      await wait(320);
      click('[data-tool="router"]');
      check(visible($("autoWire")) && $("autoWire").disabled && $("autoWire").title.includes("研究"), "explains how to unlock automatic wiring");
      check(visible(find('[data-device="radio"]')), "the station is on the palette");
      s.works = 2;
      hud();
      const lever = () => $("autoWire").getAttribute("aria-checked");
      check(inView("#autoWire") && reachable("#autoWire") && lever() === "true", "the switch of automatic wiring fits");
      click("#autoWire");
      check(lever() === "false" && s.autoWire === false, "it turns off");
      click("#autoWire");
      check(lever() === "true" && s.autoWire === true, "and on again");
      check(find("#hardware").scrollWidth <= find("#hardware").clientWidth + 1 && inView("#hardware"), "nine parts and the switch fit " + place("#hardware"));
      click('[data-device="radio"]');
      check(tool === "radio" && $("hardware").hidden, "the station is in hand");
      // Free ground within sight that would reach at least one house.
      const sites = [];
      for (let x = 260; x < 1000; x += 20)
        for (let y = 100; y < 700; y += 20) {
          const p = board.screen({ x, y }), shape = { id: 0, kind: "radio", region: 0, x, y, level: 0 };
          if (p.x < 40 || p.x > width - 40 || p.y < 130 || p.y > height - 170 || document.elementFromPoint(p.x, p.y)?.closest("#map") !== svg) continue;
          const joins = game.radioCandidates(shape).length;
          if (!game.placeError("radio", x, y) && joins && game.autoPeers(shape).length) sites.push({ x, y, joins });
        }
      const site = sites.sort((a, b) => b.joins - a.joins)[0];
      check(!!site, "there is a place for it on this screen");
      const at = board.screen(site), money = s.points;
      pointer("move", at);
      check(document.querySelectorAll("#preview .joins").length >= 1 && !!document.querySelector("#preview .autoLine"), "reach, houses and the automatic line are shown first");
      check(underStations(find("#preview .autoLine")) && behind($("stations"), find("#devicePreview .ghost")),
        "AUTO wiring leaves the new radio and its peers in front");
      check(inView("#wireTip") && $("wireTip").textContent.includes("自動で"), "and said: " + $("wireTip").textContent);
      pointer("down", at);
      pointer("up", at);
      const tower = game.radios[0];
      check(tower && game.uplink(tower) && game.radioLoad(tower) >= 1, "one press places, plugs in and serves");
      check(s.points === money - COST.radio - COST.link, "station and uplink are both paid");
      check(document.querySelectorAll(".track.air").length === game.radioLoad(tower), "each house on the air has a dotted line");
      check(!!Network.restore(JSON.parse(JSON.stringify(s))), "and it can be saved");
      setTool("select");
      tapNode(tower);
      check($("panel").textContent.includes("接続中の家") && inView("#panel"), "its card counts the houses " + place("#panel"));
      setTool("select");
      // Over a house: said first, then done, and the family moves.
      setTool("switch");
      const victim = game.homes().find((h) => {
        if (h.region || game.placeError("switch", h.x, h.y) === "") return false;
        const p = board.screen(h);
        return p.x > 40 && p.x < width - 40 && p.y > 130 && p.y < height - 170 && document.elementFromPoint(p.x, p.y)?.closest("#map") === svg;
      });
      check(!!victim, "a house is in view to build over");
      const over = board.screen(victim);
      pointer("move", over);
      check($("wireTip").textContent.includes("取り壊") && inView("#wireTip"), "taking down a house is announced: " + $("wireTip").textContent);
      check($("node" + victim.id).matches(".evicted, .covered"), "and the house is marked");
      pointer("down", over);
      pointer("up", over);
      check(!game.nodes.has(victim.id) && s.nodes.some((n) => n.kind === "switch" && n.x === victim.x && n.y === victim.y), "the switch stands where the house was");
      check(!s.orders.some((o) => o.home === victim.id) && !s.links.some((e) => [e.a, e.b].includes(victim.id)), "with nothing of the house left behind");
      check(!!Network.restore(JSON.parse(JSON.stringify(s))), "and it can be saved as well");
      setTool("select");
    }
    {
      // The same spot of several towns, chosen on the district map.
      const g = Network.fresh(true);
      g.connect(g.homes()[0], g.s.nodes[1]);
      while (g.homes().length < 12) g.spawn();
      for (const a of g.areas().slice(1)) g.add("isp", a.x - 280, a.y - 10, null, true);
      g.s.works = 2;
      paying(g, 1800);
      await wait(320);
      click("#areaMap");
      await landed();
      const bar = (id) => find('#fleet [data-fleet="' + id + '"]');
      check(inView("#fleet"), "the bar for several towns is on screen " + place("#fleet"));
      bar("all").click();
      check(document.querySelectorAll("#atlas .signs button.picked").length === 3, "all three towns are chosen");
      bar("place").click();
      await landed();
      const canvas = find("#atlas canvas");
      const base = game.areas()[1];
      let spot = null;
      for (let dx = -300; dx <= 300 && !spot; dx += 30)
        for (let dy = -200; dy <= 200; dy += 30)
          if (game.bulkPlan("radio", [0, 1, 2], dx, dy).ready.length === 3) {
            spot = { x: base.x + dx, y: base.y + dy, dx, dy };
            break;
          }
      check(!!spot, "one place suits all three towns");
      const p = Atlas.screen(spot);
      pointer("down", p, canvas, 0, "touch");
      pointer("up", p, canvas, 0, "touch");
      check(!game.radios.length, "a finger only shows it first");
      check(!bar("build").hidden && inView("#fleet") && [...document.querySelectorAll("#fleet button")].filter(visible).every((b) => {
        const r = b.getBoundingClientRect(), f = rect("#fleet");
        return r.left >= f.left && r.right <= f.right + 1 && r.top >= f.top && r.bottom <= f.bottom + 1;
      }), "then offers to build, inside the bar " + place("#fleet"));
      const text = $("fleet").textContent;
      check(text.includes("3 か所") && text.includes("合計"), "with the number and the price: " + text);
      const plan = game.bulkPlan("radio", [0, 1, 2], ...(() => { const q = Atlas.world(p); return [q.x - base.x, q.y - base.y]; })());
      const toggle = find('#fleet [data-act="auto"]');
      const money = s.points;
      // The SVG is invisible under the pixel renderer. Compare the centers
      // of the existing endpoints at the same animation time with AUTO on
      // and off: a preview painted over them changes those pixels.
      const checkPixels = width === 1470 && height === 824;
      const still = performance.now() / 1000;
      const endpointPixels = async () => {
        await new Promise(requestAnimationFrame); // let the atlas publish its updated plan
        Dots.render(still, true);
        const sheet = $("pixels"), bounds = rect("#pixels"), ctx = sheet.getContext("2d");
        return plan.ready.flatMap((site) => site.peers).map((n) => {
          const q = Atlas.screen(n);
          const x = Math.floor((q.x - bounds.left) * sheet.width / bounds.width);
          const y = Math.floor((q.y - bounds.top) * sheet.height / bounds.height);
          return ctx.getImageData(x - 1, y - 1, 3, 3).data.join();
        });
      };
      const wired = checkPixels ? await endpointPixels() : null;
      toggle.click();
      if (checkPixels) {
        const manual = await endpointPixels();
        check(wired.length && wired.every((pixels, i) => pixels === manual[i]), "bulk preview cables stay behind existing equipment");
      }
      check(!s.autoWire && $("autoWire").getAttribute("aria-checked") === "false" && s.points === money, "AUTO OFF is shared and does not commit a preview");
      const noAuto = game.bulkPlan("radio", [0, 1, 2], spot.dx, spot.dy);
      const manualQuote = find("#fleet p").textContent;
      check(!noAuto.wire && manualQuote.includes("回線 0 yen") && manualQuote.includes("合計 " + Units.words(noAuto.price)),
        "the manual quote is visible on the same tap: " + manualQuote);
      toggle.click();
      check($("fleet").textContent === text, "AUTO restores the complete quote before the next tap");
      check(s.autoWire && !bar("build").hidden, "switching the estimate keeps its placement");
      bar("build").click();
      check(game.radios.length === plan.ready.length && new Set(game.radios.map((n) => n.region)).size === game.radios.length, "one station in each town");
      const places = game.radios.map((n) => { const a = game.areas()[n.region]; return Math.round(n.x - a.x) + "," + Math.round(n.y - a.y); });
      check(new Set(places).size === 1, "at the same place of each: " + places.join(" / "));
      check(money - s.points === plan.price, "for exactly the price shown");
      check(game.radios.every((n) => !game.uplink(n) || game.nodes.get(Network.other(game.uplink(n), n.id)).region === n.region), "each plugged in within its own town");
      check(!!Network.restore(JSON.parse(JSON.stringify(s))), "and it can be saved");
      keydown("Escape");
      if (Atlas.open) keydown("Escape");
      await districtClosed();
      check(!Atlas.open, "Escape lets go of the towns, then leaves the map");
    }

    // #69: the operator's own village, quote, cancellation and payment.
    {
      rich(1000);
      for (let i = 1; i < 4; i++) game.openRegion();
      const pop = game.insertNode("isp", 780, 530, null, 0);
      game.connect(pop, s.nodes[1], undefined, true);
      board.redraw(0);
      board.fit();
      hud();
      const inspect = (tile) => {
        const flag = find('#villages .villageFlag[data-village="' + tile + '"]');
        keydown("Enter", flag);
        check(Villages.open, "the operator can be selected from the map");
        click('#settlement [data-local="peer"]');
      };
      const cost = () => [s.points, s.nodes.length, s.links.length, JSON.stringify(s.market)].join("/");
      const contract = () => find('#settlement [data-local="connect"]');
      const receipt = () => $("settlement").textContent;
      const west = Network.tileAt(-1, 0);
      inspect(west);
      check(receipt().includes("BGP-4") && receipt().includes("ISPになる") && find("#settlement [data-research]"), "missing peering research is actionable");
      click('#settlement [data-local="cancel"]');
      check(game.research("business", 0) && game.research("routing", 1), "both requirements can be purchased");
      check(!game.buildOptions().includes("ix"), "no IX in either tool palette");
      s.points = 169;
      const poor = cost();
      click('#settlement [data-local="peer"]');
      check(contract().disabled && receipt().includes("あと 1") && poor === cost(), "no partial connection on a short balance");
      click('#settlement [data-local="cancel"]');
      s.points = 500;
      const before = cost();
      click('#settlement [data-local="peer"]');
      check(["PoP " + pop.id, "TT&T", "地域 IX", "営業地域", "新たに配送", "収支", "170"].every((v) => receipt().includes(v)), "the quote states the two endpoints, reach, fee and new income");
      check($("settlement").scrollWidth <= $("settlement").clientWidth + 1 && find(".contract").scrollWidth <= find(".contract").clientWidth + 1, "the quote stays within the panel");
      check(reachable('#settlement [data-local="connect"]'), "the contract button is visible " + place('#settlement [data-local="connect"]'));
      click('#settlement [data-local="cancel"]');
      check(before === cost(), "cancel leaves no equipment or bill");
      click('#settlement [data-local="peer"]');
      contract().click();
      const { tt: ix } = s.market.peers;
      check(!Villages.open && ix && s.points === 330 && game.neighbors(game.nodes.get(ix))[0] && $("node" + ix), "one click installs the IX and port");
      check(!!find('#villages [data-peer="tt"]') && !document.querySelector('#villages [data-peer="sk"]'), "only a signed carrier gets a circuit");
      inspect(Network.tileAt(2, 0));
      check(receipt().includes("共用") && contract().textContent.includes("無料"), "the second carrier quotes the same IX for free");
      contract().click();
      check(s.market.peers.sk === ix && s.points === 330 && find('#villages [data-peer="sk"]'), "the second signed carrier gets a separate circuit at no new cost");
      check(game.market.census().firms.every((v) => v.live), "two separate active routes");
    }

    // A non-spiral expansion stays in place through every map view.
    {
      const g = Network.fresh(true, 12);
      g.connect(g.homes()[0], g.s.nodes[1]);
      g.s.business = 1;
      g.s.routing = 2;
      g.s.works = 2;
      const office = g.insertNode("isp", 780, 530, null, 0);
      g.connect(office, g.s.nodes[1], undefined, true);
      for (let i = 1; i < 4; i++) g.openRegion();
      loadGame(g, 0, 1);
      board.fit();
      const rollAt = (el, p, deltaY) => el.dispatchEvent(new WheelEvent("wheel", {deltaY, clientX:p.x, clientY:p.y, bubbles:true, cancelable:true}));
      const first = g.market.survey(7).first;
      click("#areaMap");
      await landed();
      const offer = '#atlas [data-frontier="7"]';
      check(reachable(offer) && !find(offer).disabled, "the fifth town can be selected without waiting for 21 households");
      click(offer);
      const start = '#settlement [data-local="start"]';
      check(Villages.open && inView("#settlement") && !find(start).disabled, "the neighbour shows its demand, price and requirements");
      check(["人口","未接続","通信需要","自前で進出"].every((v) => $("settlement").textContent.includes(v)), "this is a live surveyed district");
      click(start);
      check(s.regions === 5 && s.plots[4] === 7 && !Atlas.open && !Villages.open, "construction opens the requested district");
      check(Network.dist(first, game.homes().at(-1)) < 0.01, "the surveyed house is now an editable endpoint");
      for (const tile of [8,9,10,11]) check(!!game.market.expand(tile), "the adjacent town opens " + tile);
      handleEvents();
      board.fit();
      hud();
      check($("areaMap").querySelectorAll(".town").length === 9, "all nine towns have a place on the miniature");
      const memory = JSON.stringify(s);
      const currentWorld = JSON.stringify(Realm.net.s);
      const again = Network.restore(JSON.parse(memory));
      check(!!again, "irregular expansion can be saved");
      loadGame(again, 0, 1, JSON.parse(currentWorld));
      check(s.plots.join() === "0,1,2,3,7,8,9,10,11", "town identities survive reloading");
      click("#areaMap");
      await landed();
      const edge = game.areas()[8], here = Atlas.screen(edge);
      check(document.querySelectorAll("#atlas [data-area]").length === 9, "regional planning includes every opened plot");
      rollAt(find("#atlas canvas"), here, -100);
      await districtClosed();
      check(!Atlas.open && Network.dist(board.screen(edge),board.mid) < 95, "the wheel enters the ninth town, not the original one");
      const home = game.homes().at(-1);
      tapNode(home);
      check(pick === home.id && !document.querySelector("#panel").hidden, "the house at the far edge can be inspected");
      const bar = rect("#panel");
      check(bar.bottom > height * 0.88 && inView("#panel") && find("#panel").contains(find("#commands")), "inspection and actions stay on the bottom rail");
      check(!/配布枠|IP.{0,4}(不足|増強|配布中|予備)/.test(find("#panel").textContent), "retired address-pool notices do not return");
      check(!visible(find(".zoom")) || rect(".zoom").left >= bar.right || rect(".zoom").bottom <= bar.top, "the lower rail leaves the map switch reachable");
      setTool("select");
      const before = board.screen(home);
      for (let i=0; i<5; i++) rollAt(svg, before, -100);
      for (let i=0; i<5; i++) rollAt(svg, before, 100);
      check(Network.dist(board.screen(home),before) < .05, "a zoom round trip does not move the home");
      const count = game.market.census().total, delivered = s.delivered;
      Globe.launch();
      await worldView();
      click('#worldDock [data-do="tool:town"]');
      await localView();
      check(!Globe.open && Network.dist(board.screen(edge),board.mid)<95, "returning from Earth remembers the far town");
      check(s.delivered === delivered && game.market.census().total === count, "zoom cannot grant a delivery or a subscriber");
      click("#areaMap");
      await landed();
      click('#atlas [data-area="4"]');
      await districtClosed();
      check(!Atlas.open && Network.dist(board.screen(game.areas()[4]),board.mid)<95, "the fifth town opens from the named map button");
    }

    // The towns never stop growing: no last house, one new family at a time,
    // and the goal bar leads to whatever holds the next one back.
    {
      const g = Network.fresh(true);
      g.connect(g.homes()[0], g.s.nodes[1]);
      while (g.homes().length < 40) g.spawn();
      loadGame(g, 0, 1);
      speed = 0;
      await wait(320);
      check(!document.body.innerText.includes("家はこれで全部"), "no last house is announced");
      check(document.querySelectorAll("#hills .hill").length === g.areas().flatMap((a) => g.land(a.index).hills).length, "each town has its mountain");
      check(document.querySelectorAll("#woods > g").length === g.s.regions && !!find("#wild path"), "and its own trees");
      check(new Set(g.areas().map((a) => townName(a.index))).size === g.s.regions && new Set(Array.from({ length: 200 }, (_, i) => townName(i))).size === 200, "every town has a name of its own");
      g.s.delivered += 99;
      g.s.nextHome = 0;
      hud();
      const lost = g.unsettled();
      check($("goaltext").textContent === "この家をつなぐと次の家が建ちます", "the bar says what the next family waits for");
      check(inView("#growth") && reachable("#growth"), "and is in reach");
      click("#growth");
      await wait(420);
      const at = board.screen(lost);
      check(board.sel === lost.id && at.x > 0 && at.y > 0 && at.x < width && at.y < height, "a click shows the house");
      setTool("select");
      Inspection.close?.();
      const hills = $("hills").childElementCount,
        first = $("hills").firstElementChild;
      const towns = g.s.regions;
      while (g.s.regions === towns) g.spawn();
      board.redraw(g.homes().at(-1).id);
      check($("hills").firstElementChild === first && $("hills").childElementCount >= hills && $("woods").childElementCount === g.s.regions, "a new town is added without drawing the old ones again");
      hud();
      Night.hud();
      check(!$("abroad"), "no extra floating button is needed to reach the world");
      for (let i = 0; i < 120 && Globe.rise < 1; i++) board.scroll(-0.12, board.mid);
      await worldView();
      check(Globe.rise === 1, "and leads up to the globe");
      const homes = g.homes().length, start = s.time;
      speed = 1;
      // A 500 ms wall timer can expire before the first frame on a busy
      // renderer. Require half a second of actual simulation on the globe.
      for (let i = 0; i < 360 && s.time - start < 0.5 - 1e-6; i++) await new Promise(requestAnimationFrame);
      speed = 0;
      check(s.time - start >= 0.5 - 1e-6 && Globe.open, "the world clock advances during the visit");
      check(game.away === true && game.homes().length === homes, "nobody moves in while the player is there");
      Globe.land();
      await localView();
      check(!Globe.open, "and back again");
    }

    // Issues 60 to 62: bottom controls, jams on the map and time
    // to react. Two towns, and the only way between them is one thin line.
    {
      const country = (homes) => {
        rich(5000);
        game.openRegion();
        Object.assign(s, { business: 1, routing: 1, nextHome: 1e6, nextRisk: 1e6 });
        const router = s.nodes[1], away = game.regionAt({ x: 1500, y: 420 }).index;
        const near = game.add("isp", 760, 620, null, true), far = game.add("isp", 1500, 420, null, true);
        far.level = 3;
        router.level = 2;
        check(game.connect(near, router) && away === far.region, "two towns");
        const trunk = game.connect(near, far), list = [];
        const move = () => {
          const n = list.length, h = game.add("home", 1260 + (n % 6) * 105, 150 + Math.floor(n / 6) * 90, "toy", true);
          check(h && game.connect(h, far), "house " + n);
          list.push(h);
        };
        for (let i = 0; i < homes; i++) move();
        for (let i = 0; i < 40; i++) game.tick();
        s.events.length = 0;
        board.redraw(0);
        board.fit();
        hud();
        return { near, far, trunk, list, move, router };
      };
      const fullLog = () => {
        const b = rect("#trafficLog");
        return b.x === 0 && b.y === 0 && b.width === width && b.height === height;
      };
      // Scrolled into view, a button has to take the press.
      const pressable = (q) => {
        const el = find(q);
        el.scrollIntoView({ block: "center" });
        const b = el.getBoundingClientRect();
        return b.height >= 28 && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      };
      const pass = (seconds, until) => {
        for (let i = 0; i < seconds / Network.DT && !until?.(); i++) {
          game.tick();
          if (s.events.length) handleEvents();
        }
        board.redraw(0);
        hud();
        if (pick) Inspection.renew();
      };
      const text = (q) => find(q).textContent.replace(/\s+/g, " ");
      const money = () => [s.points, s.links.length, s.nodes.length].join();

      // Bottom toolbar, optional host configuration and no finite-IP faults.
      let c = country(4);
      let before = money();
      for (const part of [c.router, game.neighbors(game.homes()[0])[0]]) {
        jump(part.id);
        const bar = rect("#panel");
        check(
          obj() === part && bar.bottom >= height - 44 && bar.height < height * 0.46 &&
            inView("#panel") && !$("panel").querySelector("h3") && $("partInfo").hidden &&
            !/問題なく動いています|できること|いまは影響ありません/.test(text("#panel")),
          part.kind + " opens directly in the bottom toolbar " + place("#panel"),
        );
        check(
          document.querySelectorAll('#panel button[data-act="upgrade"]').length === 1 &&
            reachable('#panel #commands [data-act="upgrade"]') && !find("#panel").querySelector("[data-offer]"),
          part.kind + " has one accessible upgrade command",
        );
      }
      jump(c.trunk.id);
      check(obj() === c.trunk && text("#inspectNote").includes("帯域") && rect("#panel").bottom >= height - 40, "a line without trouble says so");
      for (const n of [c.list[0], c.far, c.router, s.nodes[0]]) {
        tapNode(n);
        check(obj() === n && inView("#panel"), "the panel shows " + n.kind + " " + place("#panel"));
        check($("panel").scrollWidth <= $("panel").clientWidth + 1, n.kind + " panel has no horizontal overflow");
        const p = board.screen(n), box = rect("#panel");
        check(box.bottom > height - 44 && box.height < height * 0.46 && $("panel").contains($("commands")), "commands occupy the lower shelf");
        check(!(p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom), n.kind + " stays in sight beside its panel");
      }
      check(money() === before && !src, "reading four parts in a row changes nothing");
      tapNode(c.list[0]);
      click('#commands [data-act="info"]');
      check(text("#panel").includes("IP ") && text("#partInfo").includes("家の中（LAN）"), "the address outside and the ones at home are told apart");
      const field = () => find("#partInfo form.ip input");
      const enter = (v) => {
        field().value = v;
        field().dispatchEvent(new Event("input", { bubbles: true }));
      };
      enter(c.list[1].host);
      check(find("#partInfo form.ip button").disabled && text("#partInfo form.ip output").includes("家 " + c.list[1].id), "a taken address is refused with its owner");
      enter("300");
      check(find("#partInfo form.ip button").disabled && text("#partInfo form.ip output").length > 3, "and one out of range with the range");
      enter("77");
      check(!find("#partInfo form.ip button").disabled, "a free one can be used");
      click("#partInfo form.ip button");
      check(c.list[0].host === 77 && money() === before && obj() === c.list[0], "it is in use, nothing else has changed");
      click('#commands [data-act="info"]');
      click("#partInfo [data-auto-ip]");
      check(c.list[0].host !== 77 && !c.list[0].fixed, "and back to automatic");
      c.move();
      c.move();
      pass(4);
      jump(c.far.id);
      check(!text("#panel").includes("IP") && !text("#panel").includes("できること"), "PoP selection has no IP inventory or long report");
      check(c.list.every((h) => game.served(h)) && !Care.faults(game).some((f) => f.code === "address"), "all connected without buying address blocks");
      jump(c.list[0].id);
      click('#commands [data-act="info"]');
      $("partInfo").querySelector("[data-log]").click();
      check(fullLog() && !$("opsLog").hidden && $("opsLog").querySelectorAll("li").length > 0, "the panel leads to its own history");
      check([...$("opsLog").querySelectorAll("li")].every((li) => li.scrollWidth <= li.clientWidth + 1), "every line of it fits");
      $("opsLog").querySelector("li [data-jump], li [data-focus]")?.click();
      check($("resizeLog").getAttribute("aria-expanded") === "false" && inView("#panel"), "and a line leads back to the part");
      setTool("select");

      check(!$("centerOpen") && !$("center"), "ISP play has no management panel");

      // 61: one direction of one line.
      c = country(12);

      for (const n of [...s.links, ...s.nodes]) if (n !== c.trunk && n.kind !== "home") n.level = 3;
      game.revision++;
      pass(60, () => s.jams.some((j) => j.part === c.trunk.id));
      const jam = s.jams.find((j) => j.part === c.trunk.id);
      check(!!jam && !!$("jams").childElementCount, "a lasting queue is drawn on the map");
      const sign = document.querySelector('#queues [data-id="' + c.trunk.id + '"]');
      const [from, to] = Care.ends(game, c.trunk, jam.from);
      check(sign.textContent.includes(Care.label(from)) && sign.textContent.includes(Care.label(to)) && /\d+件/.test(sign.textContent), "its sign names the direction and the count: " + sign.textContent);
      check(document.querySelectorAll(".track.jammed").length === s.jams.filter((j) => game.links.has(j.part)).length, "no other line is marked");
      jump(c.trunk.id);
      check(text("#inspectNote").includes(jam.count + "件待ち"), "the bottom strip and the map agree on the unit and count");
      check(text("#inspectNote").includes("→") && reachable('#commands [data-act="upgrade"]'), "the bottom strip names the affected direction and offers one upgrade");
      click('#commands [data-act="upgrade"]');
      while (c.trunk.level < 3) game.upgrade(c.trunk);
      pass(30);
      check(!s.jams.some((j) => j.part === c.trunk.id) && !document.querySelector('#queues [data-id="' + c.trunk.id + '"]'), "the mark goes with the queue");
      check(s.ops.some((o) => Care.say(game, o).what.includes("混雑が解消")), "and the record keeps it");
      setTool("select");

      // 62: a flood at four times the speed.
      c = country(3);
      Object.assign(s, { risk: 0, nextRisk: s.time + 1 });
      changeSpeed(4);
      speed = 0;
      pass(0.9);
      speed = 4;
      hud();
      check(!game.alarm() && $("alert").hidden && Alarm.rate() === 4 && !document.querySelector("#night .foe"), "no advance warning, indicator or slowdown");
      const reputation = s.rep;
      speed = 0;
      pass(0.1);
      speed = 4;
      hud();
      const secondsLeft = () => +find("#alert .left b").textContent;
      check(game.alarm()?.phase === "now" && Alarm.rate() === 0.25 && $("pace").textContent.includes("0.25"), "impact slows the clock " + $("pace").textContent);
      check(s.rep === reputation - 2 && text("#alert").includes("評判 −2"), "the initial hit is visible immediately");
      check(inView("#alert") && text("#alert").includes("攻撃中") && secondsLeft() === Network.FLOOD_TIME, "alert shows simulation seconds " + place("#alert"));
      check([...counters, "#security"].every((q) => inView(q) && reachable(q) && clearOf(q, "#night") && clearOf(q, "#alert")),
        "the restored security indicator is reachable during an attack " + [place("#balance"), place("#night"), place("#alert")]);
      check(["fix", "place", "log"].every((what) => pressable('#alert [data-alarm="' + what + '"]')) && reachable("#pace"), "alarm actions and the single global speed control can be pressed");
      // The loop deliberately caps a stalled frame at 250 ms. Sample the
      // same frames even when several viewport tests share one renderer.
      let prevFrame = await new Promise(requestAnimationFrame), elapsed = 0;
      const t0 = s.time;
      while (elapsed < 1) {
        const frame = await new Promise(requestAnimationFrame);
        elapsed += Math.min(0.25, (frame - prevFrame) / 1000);
        prevFrame = frame;
      }
      const pace = (s.time - t0) / elapsed;
      check(Math.abs(s.time - t0 - elapsed * 0.25) <= Network.DT + 1e-6, "the clock advances at a quarter of normal speed: " + pace.toFixed(2));
      hud();
      check(secondsLeft() === Network.FLOOD_TIME, "one wall second does not deduct a whole game second");
      changeSpeed(0);
      pass(1);
      check(secondsLeft() === Network.FLOOD_TIME - 1, "one simulation second updates the countdown by one");
      check(Alarm.rate() === 0, "a pause stays a pause");
      changeSpeed(4);
      check(Alarm.rate() === 0.25, "and going on is slow again");
      show("security");
      closeModal();
      check(Alarm.rate() === 0.25, "research in between changes nothing");
      loadGame(Network.restore(JSON.parse(JSON.stringify(s))), 4, 4);
      check(Alarm.rate() === 0.25, "neither does a reload");
      click("#pace");
      check(Alarm.rate() === 1 && secondsLeft() === Network.FLOOD_TIME - 1, "a speed change cannot rescale the countdown");
      click("#pace");
      click("#pace");
      check(Alarm.rate() === 4, "and four times as fast is possible");
      // Containment ends the loss and the slowdown, but keeps the receipt.
      const reserve = JSON.stringify(s);
      s.discovered.firewall = true;
      hud();
      find('#alert [data-alarm="fix"]').click();
      check(game.alarm()?.held && Alarm.rate() === 4 && text("#alert").includes("防御中") && inView("#alert"), "one press contains the incident: " + text("#alert"));
      speed = 0;
      pass(4);
      check(s.rep === reputation - 2, "no continuing loss with the firewall in place");
      loadGame(Network.restore(JSON.parse(reserve)), 4, 4);
      s.brisk = 0;
      speed = 0;
      pass(2);
      check(s.rep === reputation - 3 && text("#alert").includes("評判 −3"), "further loss only after three game seconds");
      speed = 4;
      hud();
      check(game.alarm().phase === "now" && Alarm.rate() === 0.25 && text("#alert").includes("攻撃中"), "the flood itself is slow too");
      click('#alert [data-alarm="log"]');
      check(fullLog() && text("#opsLog").includes("攻撃"), "the alert leads to the log");
      click("#resizeLog");
      click('#alert [data-alarm="place"]');
      check(inView("#panel") && !!obj(), "and to the place");
      jump(c.far.id);
      const name = find("#panel .identifier b");
      check(name.clientWidth >= 32 && name.scrollWidth <= name.clientWidth + 1, "the PoP name fits beside the controls " + place("#panel .identifier b"));
      const pin = rect("#node" + c.far.id + " .body"), strip = rect("#inspectNote").top || rect("#panel").top;
      const alertBox = rect("#alert"), alertBottom = Math.max(alertBox.bottom, $("alert").offsetTop + $("alert").offsetHeight);
      check(pin.height > 0 && pin.top >= alertBottom && pin.bottom <= strip,
        "the selected PoP and its AS label fit between the alert and the bottom strip " + JSON.stringify({ pin, strip, alertBottom }));
      setTool("select");
      speed = 0;
      pass(60, () => !game.alarm());
      speed = 4;
      check(Alarm.rate() === 4 && prior === 4, "afterwards the old speed is back");
      speed = 0;
      hud();
    }

    // Contracts, tips and the other cards fit too.
    rich();
    s.gift = ["budget", "lines", "santas"];
    show("gift");
    checkFit("gifts");
    check(document.querySelectorAll(".gifts [data-gift]").length === 3 && inView("#modal"), "three presents to choose from");
    click(".gifts [data-gift]");
    check(!modal && !s.gift, "choosing closes the card");
    show("stats");
    check(modal === "stats" && $("traces"), "statistics open");
    closeModal();
    show("dawn");
    checkFit("dawn");
    check(!!document.querySelector(".rank") && inView("#modal"), "dawn shows a rank");
    closeModal();
    click("#menu");
    click('#modal [data-act="help"]');
    for (const tab of document.querySelectorAll(".chapters button")) {
      tab.click();
      const chapter = $(tab.getAttribute("aria-controls"));
      if (chapter.hidden || chapter.scrollWidth > chapter.clientWidth + 1) throw Error("Guide topic is missing or too wide: " + tab.dataset.topic);
    }
    checkIcons();
    click("#modal .close");
    click("#menu");
    click("[data-act=credits]");
    checkFit("references");
    click("#modal .close");
    if (modal) click("#modal .close");
    // Only fixtures have HTTP statuses. Ordinary game losses stay game results.
    const fixture = (no, status) => ({
      no,
      status,
      time: no,
      home: 3,
      dst: 1,
      requestId: no,
      type: "sent",
      gift: false,
    });
    const logRows = $("trafficRows").rows;
    s.traffic = [
      fixture(1),
      fixture(2),
      { ...fixture(3), type: "loss", requestId: 1, reason: "removed", gift: true },
      { ...fixture(4), type: "resent", requestId: 1, dst: 9 },
    ];
    TrafficLog.reset();
    click("#trafficRows .error button");
    check(
      $("trafficReason").textContent.includes("回線") &&
        $("trafficTrail").children.length === 3 &&
        $("trafficDuration").textContent === "" &&
        !$("trafficData").open,
      "an interrupted request excludes other requests and has no invented duration",
    );
    const originalEvent = $("trafficRaw").textContent;
    s.traffic.push({ ...fixture(5), type: "delivered", gift: true, dst: 9, requestId: 1 });
    TrafficLog.sync(s.traffic);
    check(
      $("trafficRaw").textContent === originalEvent &&
        $("trafficTrail").children.length === 4 &&
        $("trafficDuration").textContent.includes("4.00") &&
        $("trafficNew").textContent === "+1",
      "a reply updates the timeline without rewriting a selected loss",
    );
    click("#trafficClose");
    click("#trafficFilter");
    check(logRows.length === 1 && logRows[0].dataset.no === "3", "incident filter preserves event numbers");
    click("#trafficRows .error button");
    click("#trafficTrail button:last-child");
    check(
      logRows.length === 5 &&
        $("trafficSource").textContent === "サンタ 9" &&
        $("trafficFilter").getAttribute("aria-pressed") === "false",
      "following a retry outside a filter restores the full list and the new server",
    );
    click("#trafficClose");
    const searchLog = (text) => {
      $("trafficSearch").value = text;
      $("trafficSearch").dispatchEvent(new Event("input"));
    };
    searchLog("＃１");
    check(logRows.length === 4, "full-width request search");
    $("trafficSearch").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }),
    );
    check($("trafficDetail").hidden, "confirming Japanese input does not open a row");
    check(
      !keydown("Enter", $("trafficSearch")) &&
        !$("trafficDetail").hidden &&
        $("trafficResult").textContent === "200 OK",
      "Enter opens the last match without also activating the close button",
    );
    click("#trafficClose");
    searchLog("サンタ 9");
    check(logRows.length === 2, "endpoint search works in both directions");
    searchLog("家 300");
    check(!logRows.length && !$("noTraffic").hidden, "search has an explicit empty state");
    keydown("Escape", $("trafficSearch"));
    check(logRows.length === 5 && !$("trafficSearch").value, "Escape clears the query first");
    s.traffic = [
      { ...fixture(1), type: "delivered", gift: true },
      { ...fixture(2), type: "rejected" },
    ];
    TrafficLog.reset();
    const checkStatuses = (full) => {
      // On the map the letters are dark on snow and light at night.
      const moonlit = document.body.classList.contains("moonlit");
      for (const [index, expected, color] of [
        [0, "200 OK", full || moonlit ? "rgb(155, 240, 185)" : "rgb(34, 112, 90)"],
        [1, full ? "400 Bad Request" : "400", full || moonlit ? "rgb(255, 160, 124)" : "rgb(151, 33, 61)"],
      ]) {
        const row = logRows[index];
        const result = row.querySelector("button");
        check(
          result.textContent === expected &&
            getComputedStyle(result).color === color &&
            result.scrollWidth <= result.clientWidth + 1 &&
            result.getBoundingClientRect().right <= rect("#trafficLog").right + 1 &&
            getComputedStyle(result).backgroundColor === "rgba(0, 0, 0, 0)",
          "terminal status is readable and uses the correct foreground: " +
            JSON.stringify([full, result.textContent, getComputedStyle(result).color, result.scrollWidth, result.clientWidth]),
        );
      }
    };
    checkStatuses(false);
    const compactLog = rect("#trafficLog");
    check(
      compactLog.height <= 46 &&
        !rect("#trafficTitle").height &&
        getComputedStyle($("trafficLog")).backgroundColor === "rgba(0, 0, 0, 0)" &&
        getComputedStyle(find(".trafficBar")).backgroundColor === "rgba(0, 0, 0, 0)",
      "compact rows sit directly on the map with no title strip or panel background",
    );
    click("#resizeLog");
    checkStatuses(true);
    const fillsGame = () => {
      const box = rect("#trafficLog");
      return box.x === 0 && box.y === 0 && box.width === width && box.height === height;
    };
    const mapView = JSON.stringify([board.pan, board.zoom, board.center, pick]);
    check(fillsGame() && reachable("#resizeLog"), "the journal fills the game and can be closed");
    const background = getComputedStyle($("trafficLog")).backgroundColor;
    check(
      background.startsWith("rgba(") && getComputedStyle($("trafficLog")).opacity === "1",
      "only the journal background is translucent",
    );
    const heading = $("trafficTitle");
    pointer("down", center("#trafficTitle"), heading);
    pointer("move", { x: 1, y: height - 1 }, heading);
    pointer("up", { x: 1, y: height - 1 }, heading);
    heading.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    keydown("+", $("resizeLog"));
    check(
      fillsGame() && JSON.stringify([board.pan, board.zoom, board.center, pick]) === mapView,
      "the journal stays fixed and covers the map controls",
    );
    click("#resizeLog");
    check(
      JSON.stringify(rect("#trafficLog")) === JSON.stringify(compactLog) &&
        $("resizeLog").getAttribute("aria-expanded") === "false" &&
        !$("menu").inert,
      "closing the journal restores the small log and controls",
    );
    click("#trafficRows tr button");
    check(fillsGame() && !$("trafficDetail").hidden, "a compact row opens full-screen details");
    click("#resizeLog");
    click("#resizeLog");
    check(fillsGame() && $("trafficDetail").hidden, "reopening always starts with the full journal");
    const historyView = $("trafficHistory");
    const following = () => historyView.scrollHeight - historyView.clientHeight - historyView.scrollTop <= 1;
    const append = (no) => {
      s.traffic.push(fixture(no));
      if (s.traffic.length > 500) s.traffic.shift();
      TrafficLog.sync(s.traffic);
    };
    for (let i = 3; i < 500; i++) s.traffic.push(fixture(i));
    append(500);
    check(logRows.length === 500 && following(), "expanded log follows incoming rows");
    historyView.scrollTop = 1000;
    const past = logRows[50];
    const y = past.getBoundingClientRect().top;
    append(501);
    check(
      past.isConnected && past.getBoundingClientRect().top === y && !$("latest").hidden,
      "reading an older entry survives eviction of the oldest one",
    );
    click("#resizeLog");
    click("#resizeLog");
    check(
      logRows[49].getBoundingClientRect().top === y && !$("latest").hidden,
      "shrinking and reopening keeps the reader's place",
    );
    const zoom = board.zoom;
    historyView.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
    check(board.zoom === zoom, "scrolling traffic does not move the map");
    click("#latest");
    append(502);
    check(following() && $("latest").hidden, "latest button resumes following");
    keydown("Escape");
    check(!modal && logRows.length === 4 && logRows[3].dataset.no === "502", "Escape only shrinks the log");
    click("#resizeLog");
    check(logRows.length === 500 && logRows[0].dataset.no === "3", "resizing preserves retained history");
    logRows[0].click();
    append(503);
    check(
      !$("trafficExpired").hidden &&
        $("trafficRequest").textContent === "依頼 #3" &&
        !document.querySelector("#trafficRows [aria-current]") &&
        $("trafficPrev").disabled,
      "eviction retains the selected snapshot and never highlights a different request",
    );
    click("#trafficNext");
    check(
      $("trafficRequest").textContent === "依頼 #4",
      "next moves from an expired snapshot to the oldest remaining row",
    );
    click("#resizeLog");
    reset();
    check(s.opening && s.guide && s.points === Network.ALLOWANCE && s.delivered === 0 && s.nodes.length === 3 && !modal, "starting over restores the opening state");
    const offline = new OfflineAudioContext(1, 24000, 24000);
    const sounds = await Promise.all(
      Object.values(SOUNDS).map((clip) => {
        const bytes = Uint8Array.from(atob(clip.sample), (c) => c.charCodeAt(0));
        return offline.decodeAudioData(bytes.buffer);
      }),
    );
    check(
      sounds.length === 8 &&
        sounds.every(
          (b) =>
            b.duration > 0 && b.numberOfChannels === 1 && b.getChannelData(0).some((v) => Math.abs(v) > 0.05),
        ),
      "all eight embedded samples decode in Web Audio",
    );
    parent.postMessage({ pass: true, checks: results.length }, "*");
  } catch (err) {
    parent.postMessage(
      {
        pass: false,
        checks: results.length,
        error: err.message,
        stack: err.stack?.split("\n").slice(0, 4).join("\n") + "\n    after: " + results.at(-1),
      },
      "*",
    );
  }
}
function suite(source) {
  const sizes = [
    [320, 568],
    [360, 640],
    [390, 844],
    [568, 320],
    [581, 320],
    [709, 761],
    [844, 390],
    [1024, 768],
    [1440, 810],
    [1470, 761],
    [1470, 824],
    [1280, 901],
    [1280, 800, "debug"],
  ];
  // "?part=1/2" and "?part=2/2" can run in two browsers at the same time.
  const [part, parts] = (new URLSearchParams(location.search).get("part") || "1/1").split("/").map(Number);
  sizes.splice(0, sizes.length, ...sizes.filter((_, i) => i % parts === part - 1));
  const total = sizes.length;
  const log = document.querySelector("pre");
  const started = performance.now();
  let complete = 0,
    finished = 0;
  // Sizes do not depend on each other, so several frames run side by side.
  // They lie on top of one another: a frame scrolled out of view is throttled.
  const jobs = new Map();
  function next(frame) {
    if (!sizes.length) {
      frame.remove();
      if (finished < total) return;
      log.insertAdjacentText(
        "beforeend",
        "Finished " + complete + "/" + total + " in " + ((performance.now() - started) / 1000).toFixed(0) + " s",
      );
      document.title = "Complete";
      log.id = "complete";
      return;
    }
    const [width, height, mode = ""] = sizes.shift();
    frame.width = width;
    frame.height = height;
    jobs.set(frame, width + "×" + height + " " + mode);
    // Commit the requested frame dimensions before the sandbox starts.
    if (frame.clientWidth !== width || frame.clientHeight !== height)
      throw Error("Frame did not size correctly");
    const query = mode === "debug" ? "?debug=1" : "";
    frame.srcdoc = source
      .replace("/*test dimensions*/", width + "," + height + "," + JSON.stringify(mode))
      .replaceAll("location.search", JSON.stringify(query));
  }
  addEventListener("message", (e) => {
    const frame = [...jobs.keys()].find((f) => f.contentWindow === e.source);
    if (!frame) return;
    finished++;
    if (e.data.pass) complete++;
    log.insertAdjacentText(
      "beforeend",
      jobs.get(frame) +
        "   " +
        (e.data.pass
          ? "PASS " + e.data.checks + " checks\n"
          : "FAIL after " + e.data.checks + " checks\n" + e.data.stack + "\n"),
    );
    next(frame);
  });
  for (let i = 0; i < 4; i++) {
    const frame = document.createElement("iframe");
    frame.sandbox = "allow-scripts allow-forms";
    document.body.append(frame);
    next(frame);
  }
}
const source = bundle().replace(
  "</body>",
  () =>
    "<script>(" +
    exercise.toString() +
    ")(/*test dimensions*/);</script></body>",
);
const doc = `<!doctype html><meta charset="utf-8"><title>Stanter net browser regression suite</title>
<style>body{font:16px/1.6 system-ui;color:#243b47;background:#f5f9fa}pre{white-space:pre-wrap}pre{position:relative;z-index:1;background:#f5f9fa}iframe{border:0;position:absolute;left:0;top:0;opacity:.04}</style>
<h2>Stanter net browser regression suite</h2><pre></pre>
<script>(${suite.toString()})(${JSON.stringify(source).replaceAll("<", "\\u003c")})</script>`;
if (require.main === module) {
  const dest = process.argv[2];
  if (!dest || !dest.endsWith(".html") || dest.endsWith("index.html"))
    throw Error("Supply an output path for the browser tests.");
  fs.writeFileSync(dest, doc);
}
