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
  const drag = (a, b) => {
    const p = board.screen(a),
      q = board.screen(b);
    pointer("down", p, $("node" + a.id));
    pointer("move", q);
    pointer("up", q);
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
      set({ points: 44, delivered: 8, rep: 77 });
      check(s.points === 44 && s.rep === 77 && s.delivered === 8, "points, reputation and deliveries can be set");
      const introducing = () => {
        show("security");
        const label = find('.techNode[data-tech="security-0"]').getAttribute("aria-label");
        closeModal();
        return label;
      };
      check(introducing().includes("ポイント不足"), "44 pt does not introduce the firewall");
      set({ points: 45 });
      check(introducing().includes("導入可能"), "45 pt does");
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
    check(inView("#coach"), "the advice is on screen " + place("#coach"));
    check([santa, r, h].every((n) => {
      const p = board.screen(n);
      return $("node" + n.id).contains(document.elementFromPoint(p.x, p.y));
    }), "nothing covers the first three stations");
    // Issue 29: the first letter goes through the router, never straight to Santa.
    drag(h, santa);
    check(!game.parent(h) && $("notice").textContent.includes("ルーター"), "a direct wire to Santa is refused with the reason");
    drag(h, r);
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
      }), "every station is in view and clear of the advice: " + text);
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
    check(!modal && $("notice").textContent.includes("聖夜"), "without another screen in between");
    step(() => s.delivered >= 5);
    check(s.points > 0 && s.rep === 100, "it pays from the start");
    check(!document.querySelector('[data-act="stages"], [data-stage]'), "there are no stages to pick");
    click("#menu");
    check(inView("#modal"), "menu fits");
    closeModal();
    checkIcons();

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

    // Issue 26: the "i" explains without starting to build.
    rich();
    click("[data-tool=router]");
    const shown = [...document.querySelectorAll("#deviceList .ware")];
    check(shown.length >= 4 && shown.every((w) => w.querySelector("[data-device]") && w.querySelector(".about")), "every device has its own information button: " + shown.map((w) => w.textContent.trim()).join());
    for (const w of shown) {
      const kind = w.querySelector("[data-device]").dataset.device, count = s.nodes.length;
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
      check(["info", "move", "remove"].every((k) => kinds.includes(k)), "info, move and remove are all in the circle");
      check(reachable('#commands [data-act="move"]'), "move can be pressed");
      click('#commands [data-act="move"]');
      const site = validSite("switch"), links = game.neighbors(router).length, budget = s.points;
      const at = board.screen(site);
      pointer("move", at);
      check(!!document.querySelector("#preview *"), "the new place is shown before letting go");
      pointer("down", at);
      pointer("up", at);
      check(Network.dist(router, site) < 11 && game.neighbors(router).length === links, "the station moves with its wires");
      // What is drawn has to follow, not only the numbers behind it.
      const drawn = (n) => {
        const m = $("node" + n.id).getCTM(), p = board.local(n), o = board.origin;
        return Math.hypot(m.e - (o.x + p.x * board.scale), m.f - (o.y + p.y * board.scale));
      };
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

    // Issue 23: hold a technology to buy exactly that one.
    {
      rich(165);
      s.delivered = 20;
      hud();
      show("security");
      checkFit("research");
      const node = (id) => find('.techNode[data-tech="' + id + '"]');
      press(node("routing-0"));
      check(node("routing-0").getAttribute("aria-pressed") === "true" && s.points === 165, "a short press only selects");
      const price = Network.TECH[0][2];
      // Losing the window's focus cancels a hold, as it should. Another size
      // running beside this one can cause that, so such a hold starts again.
      const hold = async (id, ms, end) => {
        let blurred = false;
        const blur = () => (blurred = true);
        addEventListener("blur", blur);
        let ring = await holdOnce(id, ms, end);
        for (let i = 0; i < 8 && blurred; i++) {
          blurred = false;
          ring = await holdOnce(id, ms, end);
        }
        removeEventListener("blur", blur);
        return ring;
      };
      const holdOnce = async (id, ms, end) => {
        const el = node(id), b = el.getBoundingClientRect(), at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        pointer("down", at, el);
        // Read it now: a busy machine can finish the whole charge in one frame.
        const ring = el.classList.contains("charging");
        // The ring counts what was drawn, at most 60 ms a frame.
        const start = performance.now();
        for (let frames = 0; performance.now() - start < ms || (ms > 620 && frames * 60 < ms); frames++)
          await new Promise(requestAnimationFrame);
        if (end) end(at);
        else pointer("up", at, el);
        return ring;
      };
      // The dialogs closed above still have their close events to deliver.
      await wait(60);
      check(await hold("security-0", 120), "a ring grows while holding");
      check(s.points === 165 && s.security === 0, "letting go early buys nothing");
      await hold("security-0", 120, (at) => pointer("move", { x: at.x + 300, y: at.y }, find("#modal")));
      await wait(620);
      check(s.security === 0, "sliding away cancels");
      await hold("routing-1", 1100);
      await hold("security-1", 1100);
      check(s.points === 165 && s.routing === 0 && s.security === 0, "locked technologies cannot be bought");
      await hold("security-0", 1500);
      check(s.security === 1 && s.routing === 0 && s.points === 165 - price && price === 45, "holding buys the firewall once: 165 to 120");
      check(document.querySelector("#modal").textContent.includes("1 / 5") || document.querySelector("#modal").textContent.includes("1/5"), "coverage shows 1 of 5");
      await hold("security-0", 1100);
      check(s.points === 120, "a known technology is not bought again");
      s.points = 3;
      show("security");
      await hold("security-1", 1100);
      check(s.security === 1 && s.points === 3, "too expensive stays unbought");
      closeModal();
    }

    // Scrolling out stops at a view over everything. Scrolling once more from
    // there climbs through the haze to the globe.
    {
      const g = Network.fresh(true);
      g.connect(g.homes()[0], g.s.nodes[1]);
      while (g.spawn());
      loadGame(g, 0, 1);
      await wait(320);
      board.fit();
      const roll = (el, deltaY) => el.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: width / 2, clientY: height / 2, bubbles: true, cancelable: true }));
      const before = board.zoom;
      roll(svg, 100);
      check(board.zoom > before * 0.88, "one notch is a small step");
      for (let i = 0; i < 80; i++) roll(svg, 100);
      check(board.lowest && Globe.rise === 0 && !Globe.open, "however far the wheel is spun, the town stays");
      check(s.nodes.every((n) => {
        const p = board.screen(n);
        return p.x > 0 && p.y > 0 && p.x < width && p.y < height;
      }), "and every house of all three towns is in view");
      check(find('[data-zoom="-"]').title.includes("地球"), "the minus button now leads to the globe");
      await wait(320);
      roll(svg, 100);
      check(Globe.rise > 0 && Globe.rise < 0.2 && !document.body.classList.contains("onGlobe"), "a new turn of the wheel enters the haze");
      for (let i = 0; i < 40 && Globe.rise > 0; i++) await wait(100);
      check(Globe.rise === 0 && !Globe.open, "a single notch comes back to the town");
      await wait(320);
      for (let i = 0; i < 80 && Globe.rise < 1; i++) roll(Globe.rise < 0.5 ? svg : $("globe"), 100);
      for (let i = 0; i < 60 && (Globe.rise < 1 || $("globe").hidden || !document.body.classList.contains("onGlobe")); i++) await wait(50);
      await wait(120);
      check(Globe.rise === 1 && !$("globe").hidden && inView("#orbit") && reachable('#orbit [data-act="land"]'), "scrolling on reaches the globe");
      check(!visible(find("#tools")) || getComputedStyle($("dock")).visibility === "hidden", "building tools step aside");
      const c = $("globe").getContext("2d").getImageData($("globe").width / 2, $("globe").height * 0.48, 1, 1).data;
      check(c[3] === 255, "the globe is painted");
      click('#orbit [data-act="land"]');
      for (let i = 0; i < 40 && Globe.open; i++) await wait(100);
      check(!Globe.open && !board.svg.style.transform && $("globe").hidden, "the town returns");
      check(board.zoom === 1, "and fits the screen");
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
      const names = [...document.querySelectorAll("#atlas .signs button")];
      check(Atlas.open && names.length === 3 && names.every((b, i) => b.textContent.includes(townName(i))), "three towns are named");
      const boxes = names.map((b) => b.getBoundingClientRect());
      check(boxes.every((b) => b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height), "their names are on screen");
      check(boxes.every((b, i) => boxes.every((c, j) => i === j || b.right <= c.left || c.right <= b.left || b.bottom <= c.top || c.bottom <= b.top)), "and do not cover each other");
      check(names.every((b) => b.contains(document.elementFromPoint(b.getBoundingClientRect().x + b.offsetWidth / 2, b.getBoundingClientRect().y + b.offsetHeight / 2))), "each can be pressed");
      check(names[0].classList.contains("issue"), "a town with houses left out is marked");
      check(["areas", "orbit"].every((act) => inView('#atlas [data-act="' + act + '"]') && reachable('#atlas [data-act="' + act + '"]')), "both ways out can be pressed");
      check(getComputedStyle($("dock")).visibility === "hidden", "building tools step aside for the map");
      names[2].click();
      for (let i = 0; i < 30 && Atlas.open; i++) await wait(50);
      const p = board.screen(game.areas()[2]);
      check(!Atlas.open && $("atlas").hidden && Math.abs(p.x - board.mid.x) < 60 && Math.abs(p.y - board.mid.y) < 90, "pressing a town goes there " + JSON.stringify([p, board.mid]));
      keydown("m");
      check(Atlas.open, "M opens it as well");
      keydown("Escape");
      for (let i = 0; i < 30 && Atlas.open; i++) await wait(50);
      check(!Atlas.open && board.zoom === 1, "Escape returns to the whole network");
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
      while (g.spawn());
      const isps = g.areas().slice(1).map((a) => g.add("isp", a.x - 280, a.y - 10, null, true));
      check(isps.every(Boolean), "both other towns have an ISP");
      paying(g, 900);
      await wait(320);
      board.focusArea(0);
      await wait(320);
      click('[data-tool="router"]');
      check(!visible($("autoWire")), "no switch before the research");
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
      check(inView("#wireTip") && $("wireTip").textContent.includes("自動で"), "and said: " + $("wireTip").textContent);
      pointer("down", at);
      pointer("up", at);
      const tower = game.radios[0];
      check(tower && game.uplink(tower) && game.radioLoad(tower) >= 1, "one press places, plugs in and serves");
      check(s.points === money - 50, "for 45 and 5 pt");
      check(document.querySelectorAll(".track.air").length === game.radioLoad(tower), "each house on the air has a dotted line");
      check(!!Network.restore(JSON.parse(JSON.stringify(s))), "and it can be saved");
      setTool("select");
      tapNode(tower);
      check($("panel").textContent.includes("つながる家") && inView("#panel"), "its card counts the houses " + place("#panel"));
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
      while (g.spawn());
      for (const a of g.areas().slice(1)) g.add("isp", a.x - 280, a.y - 10, null, true);
      g.s.works = 2;
      paying(g, 900);
      await wait(320);
      click("#areaMap");
      await landed();
      const bar = (id) => find('#fleet [data-fleet="' + id + '"]');
      check(inView("#fleet"), "the bar for several towns is on screen " + place("#fleet"));
      bar("all").click();
      await wait(120);
      check(document.querySelectorAll("#atlas .signs button.picked").length === 3, "all three towns are chosen");
      bar("radio").click();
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
      await wait(60);
      check(!game.radios.length, "a finger only shows it first");
      check(!bar("build").hidden && inView("#fleet") && [...document.querySelectorAll("#fleet button")].filter(visible).every((b) => {
        const r = b.getBoundingClientRect(), f = rect("#fleet");
        return r.left >= f.left && r.right <= f.right + 1 && r.top >= f.top && r.bottom <= f.bottom + 1;
      }), "then offers to build, inside the bar " + place("#fleet"));
      const text = $("fleet").textContent;
      check(text.includes("3 か所") && text.includes("合計"), "with the number and the price: " + text);
      const plan = game.bulkPlan("radio", [0, 1, 2], ...(() => { const q = Atlas.world(p); return [q.x - base.x, q.y - base.y]; })());
      const money = s.points;
      bar("build").click();
      check(game.radios.length === plan.ready.length && new Set(game.radios.map((n) => n.region)).size === game.radios.length, "one station in each town");
      const places = game.radios.map((n) => { const a = game.areas()[n.region]; return Math.round(n.x - a.x) + "," + Math.round(n.y - a.y); });
      check(new Set(places).size === 1, "at the same place of each: " + places.join(" / "));
      check(money - s.points === plan.price, "for exactly the price shown");
      check(game.radios.every((n) => !game.uplink(n) || game.nodes.get(Network.other(game.uplink(n), n.id)).region === n.region), "each plugged in within its own town");
      check(!!Network.restore(JSON.parse(JSON.stringify(s))), "and it can be saved");
      keydown("Escape");
      if (Atlas.open) keydown("Escape");
      for (let i = 0; i < 30 && Atlas.open; i++) await wait(50);
      check(!Atlas.open, "Escape lets go of the towns, then leaves the map");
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
    click(".help");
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
      for (const [index, expected, color] of [
        [0, "200 OK", full ? "rgb(111, 226, 170)" : "rgb(0, 100, 79)"],
        [1, full ? "400 Bad Request" : "400", full ? "rgb(255, 147, 147)" : "rgb(174, 37, 50)"],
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
        stack: err.stack?.split("\n").slice(0, 4).join("\n"),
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
    [709, 761],
    [844, 390],
    [1024, 768],
    [1440, 810],
    [1470, 761],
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
const doc = `<!doctype html><meta charset="utf-8"><title>Santa Network browser regression suite</title>
<style>body{font:16px/1.6 system-ui;color:#243b47;background:#f5f9fa}pre{white-space:pre-wrap}pre{position:relative;z-index:1;background:#f5f9fa}iframe{border:0;position:absolute;left:0;top:0;opacity:.04}</style>
<h2>Santa Network browser regression suite</h2><pre></pre>
<script>(${suite.toString()})(${JSON.stringify(source).replaceAll("<", "\\u003c")})</script>`;
if (require.main === module) {
  const dest = process.argv[2];
  if (!dest || !dest.endsWith(".html") || dest.endsWith("index.html"))
    throw Error("Supply an output path for the browser tests.");
  fs.writeFileSync(dest, doc);
}
