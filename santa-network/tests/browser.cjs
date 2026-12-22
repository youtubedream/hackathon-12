"use strict";
// Build a local test page. A sandboxed frame with a unique origin prevents
// these simulated campaigns from reading or writing the player's saves.
const fs = require("node:fs");
const { bundle } = require("../build.cjs");

async function exercise(width, height, checkpoint) {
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
    const infoButton = '#commands [data-act="info"]';
    const closeInfo = '#partInfo [data-act="close-info"]';
    check(
      game.homes().length === 1 &&
        s.nodes.length === 3 &&
        s.links.length === 1 &&
        !game.parent(h) &&
        game.parent(santa) === r &&
        Network.dist(r, santa) > 120 &&
        !s.links[0].mounted,
      "one unconnected family and a separate wired gateway",
    );
    check(
      $("dock").hidden && !!$("exampleWire") && !document.querySelector("header,h1"),
      "first wire is the sole build prompt",
    );
    const guide = $("exampleWire");
    const end = guide.getPointAtLength(guide.getTotalLength());
    check(
      Network.dist(end, board.local(r)) < 0.1 && $("hint").textContent.includes("ルーター"),
      "the opening guide ends at the LAN router",
    );
    check(
      [santa, r].every((n) => {
        const p = board.screen(n);
        return $("node" + n.id).contains(document.elementFromPoint(p.x, p.y));
      }) && svg.querySelectorAll("#stations .placeLabel").length === 3,
      "both starter stations have their own labels and can be selected",
    );
    check(
      [santa, h].every((n) => {
        const tag = find("#node" + n.id + " .openingLan");
        const box = tag.getBoundingClientRect();
        return (
          box.height >= 15 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.bottom <= innerHeight &&
          tag.textContent.trim() === "LAN " + (n.lan + 1) &&
          $("node" + n.id)
            .getAttribute("aria-label")
            .includes(tag.textContent.trim())
        );
      }) && h.lan !== santa.lan,
      "the opening labels show two separate LANs",
    );
    const labels = [santa, r].map((n) => rect("#node" + n.id + " .placeLabel"));
    check(
      labels.every((box) => box.left >= 0 && box.height >= 10) &&
        (board.tall ? labels[0].bottom < labels[1].top : labels[0].right < labels[1].left),
      "both opening labels are legible and do not overlap",
    );
    checkIcons();
    check(panButton === "middle" && panMap(0) === 0, "empty left drag does not move the map by default");
    check(
      panMap(1, "mouse", r) > 20 && !pick && !src && s.links.length === 1,
      "wheel drag over a router pans without wiring",
    );
    check(panMap(0, "touch") > 20, "touch panning remains independent of the mouse");
    click("#menu");
    check(
      find('[data-pan="middle"]').getAttribute("aria-pressed") === "true",
      "menu identifies the default pan button",
    );
    click('[data-pan="left"]');
    check(
      svg.dataset.panButton === "left" && find('[data-pan="left"]').getAttribute("aria-pressed") === "true",
      "left button pan is selectable",
    );
    click("#modal .close");
    check(panMap(0) > 20 && panMap(1) === 0, "swapping pan buttons changes the active drag");
    click("#menu");
    click('[data-pan="middle"]');
    click("#modal .close");
    const wish = board.wishes.get(h.id);
    check(!board.tall || wish.x !== 0, "portrait guide and request balloon do not overlap");
    const original = $("line" + s.links[0].id);
    check(!$("noTraffic").hidden && reachable("#resizeLog"), "empty traffic log stays accessible");
    const beforeInfo = JSON.stringify(s);
    for (const [part, name] of [
      [r, "ルーター"],
      [h, "家"],
      [santa, "サンタ"],
      [s.links[0], "ケーブル"],
    ]) {
      if (part.kind === "link") Inspection.open(part);
      else tapNode(part);
      check(reachable(infoButton), name + " has an accessible Info command");
      click(infoButton);
      check(
        $("infoTitle").textContent.startsWith(name) &&
          reachable(closeInfo) &&
          $("partInfo").textContent.includes("試してみよう"),
        name + " has its own explanation and experiment",
      );
      if (part === h) {
        tapNode(r);
        check($("partInfo").hidden && obj() === r && !game.parent(h), "switching while reading never wires");
      } else {
        if (part === r) keydown("Escape");
        else click(closeInfo);
        check(
          !modal &&
            $("partInfo").hidden &&
            obj() === part &&
            reachable(infoButton) &&
            (!document.hasFocus() || document.activeElement === find(infoButton)),
          "closing Info restores the selection and its commands",
        );
        if (part === r) {
          tapNode(h);
          check(obj() === h && !game.parent(h), "reading one part then choosing another does not wire them");
        }
      }
      click("#panel .close");
      board.fit();
    }
    check(JSON.stringify(s) === beforeInfo, "reading all four explanations has no simulation side effects");
    for (const [from, to] of [
      [h, santa],
      [santa, h],
    ]) {
      drag(from, to);
      check(
        s.opening &&
          !game.parent(h) &&
          s.links.length === 1 &&
          s.points === 0 &&
          s.time === 0 &&
          $("notice").textContent.includes("ルーター") &&
          $("exampleWire"),
        "a rejected shortcut leaves the free first wire and its guide available",
      );
    }
    drag(h, r);
    check(
      game.parent(h) === r && !s.opening && s.points === 0 && !$("exampleWire"),
      "wire starts at the child",
    );
    check(original === $("line" + s.links[0].id), "an unrelated line retains its DOM node");
    step(() => s.orders.some((o) => o.phase === "travel" && !o.gift));
    check(!!find('#traffic use[href="#i-mail"]'), "letter moves on the route");
    step(() => s.orders.some((o) => o.phase === "travel" && o.gift));
    check(s.points === 0 && !!find('#traffic use[href="#i-gift"]'), "gift is visible before any payment");
    step(() => s.delivered === 1);
    check(s.points === 10, "first return earns ten points");
    handleEvents();
    const logRows = $("trafficRows").rows;
    check(
      logRows.length === 2 &&
        logRows[0].cells[3].textContent === "家 " + h.id &&
        logRows[1].cells[3].textContent === "サンタ " + santa.id &&
        logRows[0].cells[4].textContent === logRows[1].cells[3].textContent &&
        logRows[1].cells[2].textContent === "#1",
      "the same request travels both ways and another frame cannot duplicate rows",
    );
    const beforeLog = JSON.stringify(s);
    logRows[0].cells[3].click();
    check(
      reachable("#trafficClose") &&
        !$("trafficDetail").hidden &&
        $("trafficRequest").textContent === "依頼 #1" &&
        $("trafficResult").textContent === "送信" &&
        $("trafficTrail").children.length === 2 &&
        $("trafficDuration").textContent.includes("往復"),
      "a compact row opens the real round trip in a single click",
    );
    click("#trafficTrail button:last-child");
    check(
      $("trafficResult").textContent === "配達完了" &&
        $("trafficSource").textContent === "サンタ " + santa.id &&
        $("trafficTarget").textContent === "家 " + h.id &&
        find("#trafficRows [aria-current]").dataset.no === "2",
      "selecting the reply updates the inspector and the active row together",
    );
    check(
      $("trafficHops").textContent.includes("ルーター " + r.id) &&
        $("trafficHops").textContent.includes("復路") &&
        $("trafficHops").textContent.includes("2 パケット"),
      "the delivery inspector shows both legs and the actual response packets",
    );
    keydown("ArrowUp", $("trafficClose"));
    check(
      $("trafficResult").textContent === "送信" && $("trafficPrev").disabled,
      "arrow navigation respects the first row",
    );
    keydown("Escape");
    // Sandboxed frames cannot focus without user activation. Verify the tab
    // stop here and exercise actual keyboard focus in the standalone game.
    check(
      $("trafficDetail").hidden &&
        $("resizeLog").getAttribute("aria-expanded") === "true" &&
        logRows[0].querySelector("button").tabIndex === 0 &&
        JSON.stringify(s) === beforeLog,
      "closing details keeps the row keyboard-accessible without changing gameplay",
    );
    keydown("Escape");
    step(() => game.homes().length === 2);
    check(
      s.delivered === 3 && !$("dock").hidden && !document.querySelector("[data-tool=santa]"),
      "first milestone at three",
    );
    const h2 = game.homes()[1];
    check(
      logRows.length === 4 &&
        logRows[0].dataset.no === "3" &&
        reachable("#resizeLog") &&
        (rect("#trafficLog").bottom <= rect("#tools").top ||
          rect("#trafficLog").left >= rect("#tools").right) &&
        reachable("[data-tool=router]"),
      "latest four entries leave the construction toolbar usable",
    );
    tapNode(h2);
    tapNode(r);
    check(game.parent(h2) === r, "two taps connect the second house");
    step(() => game.homes().length === 3);
    const h3 = game.homes()[2];
    check(
      s.delivered === 6 && !document.querySelector("[data-tool=santa],[data-tool=security]"),
      "six deliveries do not unlock multiple tools",
    );
    check(!document.querySelector("#dock .requested"), "no prompt before anyone wants a console");
    drag(h3, r);
    step(() => game.homes().length === 4);
    const h4 = game.homes()[3];
    check(h4.job === "game" && s.delivered === 10, "console request at ten");
    drag(h4, santa);
    check(
      !game.parent(h4) && $("notice").textContent.includes("別 LAN"),
      "a cross-LAN drag explains why a router is needed",
    );
    check(
      find("[data-tool=santa]").classList.contains("requested"),
      "the first unmet console order lights the Santa category",
    );
    click("[data-tool=santa]");
    check(
      !$("specialties").hidden && $("specialties").childElementCount === 2 && !modal,
      "category contains both specialists",
    );
    check(
      find("[data-build=game]").classList.contains("requested") &&
        document.querySelectorAll("#dock .requested").length === 1,
      "the highlight moves to the console specialist alone",
    );
    click("[data-build=game]");
    check(!document.querySelector("#dock .requested"), "placement is free of extra cues");
    const beforePan = [s.points, s.nodes.length, s.links.length].join();
    check(
      panMap(1, "mouse", r) > 20 &&
        tool === "santa" &&
        [s.points, s.nodes.length, s.links.length].join() === beforePan,
      "middle drag during placement pans without buying or cancelling",
    );
    keydown("Escape");
    check(
      find("[data-tool=santa]").classList.contains("requested"),
      "cancelling an unplaced specialist restores the cue",
    );
    click("[data-tool=santa]");
    const toolButton = find("[data-build=game]");
    const p = board.screen(validSite("santa"));
    pointer("down", center("[data-build=game]"), toolButton);
    pointer("move", p, toolButton);
    check(!!document.querySelector(".ghost.santa"), "placement preview follows the palette drag");
    pointer("up", p, toolButton);
    const second = s.nodes.at(-1);
    check(
      second.kind === "santa" &&
        second.job === "game" &&
        !game.parent(second) &&
        !modal &&
        $("panel").hidden &&
        !shelf,
      "release places only the selected specialist",
    );
    check(
      s.consoleIntroduced && !document.querySelector("#dock .requested"),
      "the first specialist completes the tutorial",
    );
    board.fit();
    drag(second, r);
    drag(h4, r);
    check(game.route(h4)?.dst === second.id, "console order reaches its own specialist");
    tapNode(second);
    check(
      pick === second.id &&
        !$("commands").hidden &&
        !$("panel").hidden &&
        getComputedStyle($("dock")).display === "none" &&
        !modal,
      "selection takes the real palette position, no inspector window",
    );
    const visible = (e) => {
      const box = e.getBoundingClientRect();
      return box.left >= -1 && box.right <= width + 1 && box.top >= -1 && box.bottom <= height + 1;
    };
    check(
      [...$("commands").querySelectorAll("button,button span"), $("panel")].every(visible) &&
        rect("#panel").height <= 116,
      "selection controls and narrow dock fit the viewport",
    );
    board.magnify(2, board.screen(second));
    board.pan.x += 12 - board.screen(second).x;
    board.transform();
    check(
      pick === second.id &&
        $("panel").contains($("commands")) &&
        [...$("commands").querySelectorAll("button")].every(visible),
      "the selected station keeps its commands on screen when moved against the edge",
    );
    check(reachable(infoButton), "edge Info is reachable");
    click(infoButton);
    check(reachable(closeInfo) && visible($("partInfo")), "edge explanation fits on the map");
    keydown("Escape");
    check(pick === second.id && !modal, "Escape from an edge explanation keeps the selected specialist");
    board.fit();
    check(
      pick === second.id &&
        !$("commands").hidden &&
        [...$("commands").querySelectorAll("button")].every(visible),
      "fitting the map restores usable controls without dropping the selection",
    );
    click("[data-job=toy]");
    check(
      !modal && !!find("#inspectNote [data-act=job-confirm]") && second.job === "game",
      "losing the last specialist requires an inline decision",
    );
    click("[data-act=job-cancel]");
    check(!changeTo && !second.nextJob && second.job === "game", "cancelling keeps the current specialty");
    click("#commands [data-act=access]");
    check(obj() === game.neighbors(second)[0] && !$("commands").hidden, "inspect the Santa LAN directly");
    check(
      $("panel").contains($("commands")) && getComputedStyle(find("#commands .orbit")).display === "none",
      "cable actions never cover the map",
    );
    check(
      svg.classList.contains("selectedCable") &&
        $("node" + r.id).classList.contains("selected") &&
        $("node" + second.id).classList.contains("selected"),
      "the selected cable marks both endpoints",
    );
    tapNode(r);
    check(!svg.classList.contains("selectedCable"), "selecting a station clears cable highlighting");
    check(
      !document.querySelector("[data-policy]") && !document.querySelector("#commands [data-act=remove]"),
      "the protected router does not choose application servers",
    );
    click("#panel .close");
    tapNode(h4);
    const policy = find("[data-policy=game]");
    policy.value = String(second.id);
    policy.dispatchEvent(new Event("change", { bubbles: true }));
    check(
      h4.policy.game === second.id && !r.policy.game,
      "the client selects the service independently from router forwarding",
    );
    policy.value = "0";
    policy.dispatchEvent(new Event("change", { bubbles: true }));
    click("#panel .close");
    board.fit();
    checkIcons();
    step(() => s.points >= 50 && game.unlocked("research"), 80);
    const before = s.points;
    click("[data-tool=security]");
    checkFit("research");
    check(
      modal === "security" && document.querySelectorAll("[data-tech]").length === 10,
      "IP and two technology branches",
    );
    for (const tech of document.querySelectorAll("[data-tech]")) {
      tech.click();
      if (
        !document.querySelector(".lesson .specimen") ||
        !visible(tech) ||
        !visible(tech.querySelector(".techName")) ||
        !visible($("techInfo"))
      )
        throw Error("Research content clipped or missing on " + tech.dataset.tech);
    }
    check(s.points === before, "every research example and name is visible with no charge to preview");
    check(
      !document.querySelector("[data-act=buy]") && find("[data-parent]").dataset.parent === "security-3",
      "locked technology names the previous step",
    );
    click("[data-parent]");
    check(
      find('[data-tech="security-3"]').getAttribute("aria-pressed") === "true",
      "prerequisite links select the right node",
    );
    keydown("ArrowLeft", find('[data-tech="security-3"]'));
    check(
      find('[data-tech="routing-3"]').getAttribute("aria-pressed") === "true",
      "arrows cross the research branches",
    );
    click('[data-tech="security-0"]');
    click('[data-act="buy"]');
    check(
      s.security === 1 &&
        s.points === before - 45 &&
        find('[data-tech="security-0"]').classList.contains("known"),
      "research charges once",
    );
    check(
      !document.querySelector("[data-act=buy]") &&
        find('[data-tech="security-1"]').classList.contains("ready"),
      "buying advances only the selected technology branch",
    );
    click("#modal .close");
    keydown("p");
    check(modal === "stats" && $("traces"), "P opens the throughput view");
    click("[data-period='600']");
    click("[data-goods=game]");
    checkFit("statistics");
    check(
      find("[data-period='600']").getAttribute("aria-pressed") === "true" &&
        find("[data-goods=game]").getAttribute("aria-pressed") === "true",
      "period and specialty filters",
    );
    keydown("ArrowLeft", $("traces"));
    check(
      !$("probe").hidden && $("sampleText").textContent.includes("配達"),
      "chart cursor reports a time interval",
    );
    click("[data-goods=all]");
    const first = find("[data-jump]");
    const id = Number(first.dataset.jump);
    first.click();
    const target = board.screen(game.nodes.get(id)),
      panel = rect("#panel");
    check(!modal && pick === id && $("panel").hidden === false, "waiting row selects its own family");
    check(
      target.x > 0 &&
        target.x < innerWidth &&
        target.y > 0 &&
        target.y < innerHeight &&
        (target.x < panel.left || target.x > panel.right || target.y < panel.top || target.y > panel.bottom),
      "family remains visible outside the inspector",
    );
    click("#panel .close");
    board.fit();
    board.magnify(1.5);
    const point = board.screen(r),
      edge = { x: 2, y: innerHeight * 0.4 },
      origin = board.pan.x;
    pointer("down", point, $("node" + r.id));
    pointer("move", edge);
    scrollWire(1000, 0.016);
    scrollWire(1280, 0.016);
    check(board.pan.x > origin, "holding a wire near the edge scrolls a zoomed map");
    window.dispatchEvent(new Event("blur"));
    check(
      !gesture && !pointers.size && !$("preview").childElementCount,
      "interrupted gesture leaves no wire",
    );
    board.fit();
    click("#menu");
    click("[data-act=switch]");
    check(
      s.sandbox && s.opening && game.homes().length === 1 && !s.links[0].mounted,
      "sandbox starts with a separate router",
    );
    click("#menu");
    click("[data-act=switch]");
    check(
      !s.sandbox && s.security === 1 && s.points === before - 45 && s.delivered >= 10 && !speed,
      "normal orders and budget return paused",
    );
    const actual = game.nodes.get(second.id),
      position = board.screen(actual),
      point0 = s.points;
    const activeEl = () => $("node" + actual.id);
    const lan = game.neighbors(actual)[0];
    click('[data-tool="erase"]');
    tapNode(actual);
    check(
      !modal &&
        game.nodes.has(actual.id) &&
        $("line" + lan.id).classList.contains("removing") &&
        !$("holdDial").hasAttribute("hidden") &&
        !$("salvage").hidden &&
        s.points === point0,
      "a tap previews the actual link, no window or sale",
    );
    pointer("down", position, activeEl());
    Dismantle.update(Dismantle.holding.start + 200);
    check(
      !!Dismantle.holding && document.body.classList.contains("taking") && visible($("salvage")),
      "holding shows a progress ring and impact in the tool area",
    );
    pointer("up", position);
    check(
      !Dismantle.holding && game.nodes.has(actual.id) && s.points === point0,
      "early release keeps equipment",
    );
    pointer("down", position, activeEl());
    pointer("cancel", position);
    check(!Dismantle.holding && $("holdDial").hasAttribute("hidden"), "cancel clears the whole preview");
    pointer("down", position, activeEl());
    pointer("move", { x: position.x + 27, y: position.y });
    pointer("up", { x: position.x + 27, y: position.y });
    check(
      !Dismantle.update(performance.now() + 2000) && game.nodes.has(actual.id),
      "moving into a pan aborts dismantling",
    );
    board.fit();
    keydown("Enter", activeEl());
    check(!!Dismantle.holding, "keyboard can start removal");
    window.dispatchEvent(new Event("blur"));
    check(!Dismantle.holding && game.nodes.has(actual.id), "loss of window focus aborts the hold");
    tapNode(game.nodes.get(r.id));
    check(
      !Dismantle.holding && !modal && $("holdDial").hasAttribute("hidden") && game.nodes.has(r.id),
      "starter is protected",
    );
    click('[data-tool="select"]');
    tapNode(actual);
    const eraser = find("#commands [data-act=remove]"),
      cursor = center("#commands [data-act=remove]");
    const estimate = game.removalPreview(actual),
      lost = s.lost;
    pointer("down", cursor, eraser);
    check(
      !!Dismantle.holding && Dismantle.update(Dismantle.holding.start + Dismantle.duration + 1),
      "holding the remove action works directly, even when paused",
    );
    pointer("up", cursor, eraser);
    check(
      !game.nodes.has(actual.id) &&
        !game.links.has(lan.id) &&
        !modal &&
        !pick &&
        $("panel").hidden &&
        !Dismantle.update(performance.now() + 4000) &&
        s.points === point0 + estimate.refund &&
        s.lost === lost + estimate.lost,
      "the station and its own links are removed once with the quoted refund and losses",
    );
    check(
      s.consoleIntroduced && !document.querySelector("#dock .requested"),
      "switching modes and later removing the specialist do not restart the tutorial",
    );
    tapNode(game.nodes.get(r.id));
    const finalHome = game.nodes.get(h4.id);
    s.rep = 3;
    game.penalize(3, "パケットロス", finalHome.id, "timeout");
    handleEvents();
    check(
      modal === "over" &&
        !pick &&
        $("panel").hidden &&
        $("commands").hidden &&
        !$("lastStop").hidden &&
        !document.querySelector("#modal .metrics-list") &&
        visible($("lastStop")),
      "end scene closes equipment and points to the last home",
    );
    check(
      visible(find(".playAgain")) &&
        visible(find(".seeRecord")) &&
        !document.querySelector(".lastCause .row"),
      "score, cause and both actions fit without a report table",
    );
    click(".seeRecord");
    check(
      modal === "stats" && !!$("traces") && !document.querySelector("[data-jump]"),
      "postgame totals and chart are read only",
    );
    click("#modal .close");
    check(modal === "over" && !$("lastStop").hidden, "closing statistics returns to the same result");
    click(".playAgain");
    check(
      s.opening && !s.ended && !document.body.classList.contains("finished") && !modal,
      "retry clears every result layer",
    );
    click(".help");
    check(
      modal === "help" &&
        document.querySelectorAll(".chapters button").length === 9 &&
        !document.querySelector(".helpRow"),
      "the illustrated guide opens on demand and starts on the wiring lesson",
    );
    checkFit("guide");
    keydown("ArrowRight", find('[data-topic="0"]'));
    check(!find("#chapter1").hidden && find("#chapter0").hidden, "arrows navigate the guide");
    for (const tab of document.querySelectorAll(".chapters button")) {
      tab.click();
      const chapter = $(tab.getAttribute("aria-controls"));
      if (
        chapter.hidden ||
        !chapter.querySelector(".lesson, dl") ||
        chapter.scrollWidth > chapter.clientWidth + 1
      )
        throw Error("Guide topic is missing or too wide: " + tab.dataset.topic);
    }
    check(
      !find("#chapter8").hidden && s.delivered === 0 && s.time === 0,
      "help examples have no effect on play",
    );
    checkIcons();
    click("#modal .close");
    click("#menu");
    click("[data-act=credits]");
    checkFit("references");
    check(
      document.querySelectorAll("#modal .references p").length >= 41,
      "embedded credits include every interface source",
    );
    click('.chapters [data-topic="4"]');
    check(
      !find("#chapter4").hidden && find("#chapter4 details pre"),
      "license texts open without leaving the game",
    );
    checkIcons();
    click("#modal .close");
    click("#modal .close");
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
        $("trafficResult").textContent === "配達完了",
      "Enter opens the last match without also activating the close button",
    );
    click("#trafficClose");
    searchLog("サンタ 9");
    check(logRows.length === 2, "endpoint search works in both directions");
    searchLog("家 300");
    check(!logRows.length && !$("noTraffic").hidden, "search has an explicit empty state");
    keydown("Escape", $("trafficSearch"));
    check(logRows.length === 5 && !$("trafficSearch").value, "Escape clears the query first");
    s.traffic = [fixture(1, 200), fixture(2, 400)];
    TrafficLog.reset();
    const checkStatuses = (full) => {
      for (const [index, expected, color] of [
        [0, "200 OK", full ? "rgb(111, 226, 170)" : "rgb(0, 100, 79)"],
        [1, "400 Bad Request", full ? "rgb(255, 147, 147)" : "rgb(174, 37, 50)"],
      ]) {
        const row = logRows[index];
        const result = row.querySelector("button");
        check(
          result.textContent === expected &&
            getComputedStyle(result).color === color &&
            result.scrollWidth <= result.clientWidth + 1 &&
            result.getBoundingClientRect().right <= rect("#trafficLog").right + 1 &&
            getComputedStyle(result).backgroundColor === "rgba(0, 0, 0, 0)",
          "terminal status is readable and uses the correct foreground: " + expected,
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
    click("#menu");
    click("[data-act=new]");
    click("[data-act=retry]");
    check(
      s.opening &&
        s.points === 0 &&
        s.delivered === 0 &&
        s.nodes.length === 3 &&
        game.neighbors(s.nodes[0])[0] === s.links[0] &&
        !modal &&
        !logRows.length &&
        !$("noTraffic").hidden,
      "explicit reset restores the opening state",
    );
    checkIcons();
    changeSpeed(0);
    const [host, gateway, client] = s.nodes;
    tapNode(client);
    tapNode(host);
    check(
      s.opening && !game.parent(client) && $("notice").textContent.includes("別 LAN"),
      "tapping the server cannot bypass the gateway",
    );
    tapNode(gateway);
    check(
      game.parent(client) === gateway && game.parent(host) === gateway,
      "two taps reach the correct gateway",
    );
    step(() => s.delivered === 3);
    click("[data-tool=router]");
    check(
      !$("hardware").hidden &&
        find("[data-device=router]").disabled &&
        !document.querySelector("[data-device=relay],[data-device=ix]"),
      "devices stay hidden until their first use case",
    );
    click("[data-tool=router]");
    step(() => s.points >= 40);
    click("[data-tool=router]");
    click("[data-device=router]");
    const placeRouter = board.screen(validSite("router"));
    pointer("down", placeRouter);
    pointer("up", placeRouter);
    check(s.nodes.at(-1).kind === "router" && s.points === 0, "tap places the chosen router exactly once");
    board.magnify(1.3);
    const accessible = (n) => {
      const { x, y } = board.screen(n);
      return svg.contains(document.elementFromPoint(x, y));
    };
    const separatesCommands = () => {
      const note = rect("#inspectNote");
      return [...$("commands").querySelectorAll("button")].every((b) => {
        const box = b.getBoundingClientRect();
        return (
          visible(b) &&
          (box.bottom <= note.top ||
            note.bottom <= box.top ||
            box.right <= note.left ||
            box.left >= note.right)
        );
      });
    };
    const originalGame = game;
    const beforeTrial = JSON.stringify(s);
    save();
    const banks = () =>
      JSON.stringify([".game", ".sandbox", ".mode", ".best", ".speed"].map((k) => memory.get(k)));
    const savedBanks = banks();
    click(".help");
    check(
      document.querySelectorAll("[data-practice]").length === 8,
      "the guide links all eight practice maps",
    );
    click("[data-practice=relay]");
    for (const [lesson, next] of [
      ["relay", "capacity"],
      ["capacity", "dc"],
      ["dc", "isp"],
      ["isp", "peering"],
      ["peering", "firewall"],
      ["firewall", "tls"],
      ["tls", "radio"],
      ["radio", null],
    ]) {
      check(practice?.id === lesson && modal === "mission" && s.sandbox, "opened practice " + lesson);
      checkFit(lesson + " introduction");
      click(".exerciseActions .primary");
      changeSpeed(0);
      const goal = practice.target;
      if (lesson === "relay") {
        click("[data-tool=router]");
        const list = [...document.querySelectorAll("#deviceList button")];
        check(
          list.length === Object.keys(Network.devices).length && list.every(visible),
          "every network device is available and fits",
        );
        const initialTop = rect("#deviceList").top;
        for (const item of list) deviceHint(item.dataset.device);
        check(
          Math.abs(rect("#deviceList").top - initialTop) < 1,
          "descriptions cannot move a palette target",
        );
        checkIcons();
        const item = find("[data-device=dns]");
        const site = board.screen(validSite("dns"));
        pointer("down", center("[data-device=dns]"), item);
        pointer("move", site, item);
        pointer("up", site, item);
        check(
          s.nodes.at(-1).kind === "dns" && !hardwareOpen,
          "dragging from the equipment list places one DNS",
        );
        board.fit();
        drag(practice.home, goal);
      }
      if (lesson === "capacity") {
        tapNode(practice.home);
        const testState = JSON.stringify(s);
        click("[data-act=probe]");
        checkFit("delivery test");
        check(
          modal === "probe" && JSON.stringify(s) === testState,
          "a probe never sends the letter or earns points",
        );
        click('.testLine[data-focus="' + goal.id + '"]');
        check(!modal && obj() === goal, "a hop in the delivery test selects its own cable");
        click("#commands [data-act=upgrade]");
      }
      if (lesson === "dc") {
        tapNode(goal);
        check(separatesCommands(), "DC additions clear the original command buttons");
        check(
          visible(find("[data-expand=game]")) && visible(find("[data-expand=toy]")),
          "both DC expansion buttons are on screen",
        );
        click("[data-expand=game]");
        check(game.parent(s.nodes.at(-1)) === goal, "DC expansion includes the new LAN cable");
      }
      if (lesson === "isp") {
        const router = s.nodes.find((n) => n.kind === "router");
        const base = s.nodes.find((n) => n.kind === "isp" && n.region === 0);
        check([router, base, goal, practice.home].every(accessible), "both pairs are accessible");
        drag(practice.home, goal);
        drag(router, base);
        check(
          game.route(practice.home)?.dst === s.nodes.find((n) => n.kind === "santa").id,
          "the ISP pair connects the home to Santa",
        );
      }
      if (lesson === "peering") {
        const peer = s.nodes.find((n) => n.kind === "isp" && n.region === 1);
        check(accessible(goal) && accessible(peer), "both IX exercise targets are exposed");
        check(game.asPath(practice.home, game.route(practice.home).route).length === 3, "transit adds an AS");
        drag(goal, peer);
        check(
          game.asPath(practice.home, game.route(practice.home).route).length === 2,
          "peering skips transit",
        );
      }
      if (lesson === "firewall") {
        check(visible($("risk")) && !$("risk").hidden, "bad kid has an active countdown");
        check(accessible(goal), "the countdown leaves the firewall tappable");
        tapNode(goal);
        click("[data-filter=limit]");
        check(s.attack.status === "limited", "acceptance limit eases congestion");
        click("[data-filter=block]");
        check(s.attack.status === "blocked", "an on-path firewall blocks the flood");
      }
      if (lesson === "radio") {
        const r = s.nodes.find((n) => n.kind === "router");
        check(
          !!document.querySelector("#radioZones circle") && game.radioLoad(goal) === 0,
          "offline site still shows coverage",
        );
        board.ghost("radio", { x: goal.x, y: goal.y }, false, null);
        check(
          !!$("preview").querySelector(".cell.placing circle") &&
            $("preview").querySelectorAll(":scope > circle").length === 4,
          "station preview marks all four eligible homes",
        );
        board.clearPreview();
        drag(goal, r);
        check(
          game.radioLoad(goal) === 4 && !game.parent(game.homes().at(-1)),
          "one cable connects four in-range homes",
        );
        check(document.querySelectorAll(".track.air").length === 4, "wireless access is visually distinct");
        tapNode(goal);
        check($("inspectNote").textContent.includes("共有"), "the station explains shared airtime");
        checkFit("radio details");
      }
      if (lesson === "tls") {
        check(accessible(practice.home), "the protected house remains selectable");
        tapNode(practice.home);
        check(separatesCommands(), "the test button leaves all household actions accessible");
        click("[data-act=probe]");
        check(
          find(".testResult").textContent.includes("HTTPS") && find(".lookupInfo"),
          "TLS and DNS are distinct",
        );
        click("[data-research=security-1]");
        click("[data-act=buy]");
        click("#modal .close");
        check(s.security === 2 && !game.needsTLS(practice.home), "research releases the waiting order");
      }
      if (pick) click("#panel .close");
      step(() => practice.done, 85);
      save();
      check(banks() === savedBanks, "practice " + lesson + " leaves campaign and sandbox saves intact");
      if (lesson === "firewall") {
        keydown("p");
        click("[data-report=log]");
        checkFit("journal");
        check(
          find(".waitList").textContent.includes("DoS") && !find(".waitList").textContent.includes("−0"),
          "journal lists the incident without a fictitious reputation penalty",
        );
        click(".logEntry[data-jump]");
        check(!modal && obj()?.kind === "home", "an incident links back to the affected family");
        click("#panel .close");
      }
      click("#growth");
      check(modal === "mission" && practice.done, "the return trip completes " + lesson);
      checkIcons();
      if (next) click('.exerciseActions [data-practice="' + next + '"]');
    }
    click("[data-act=leave-practice]");
    check(
      !practice &&
        !modal &&
        game === originalGame &&
        JSON.stringify(s) === beforeTrial &&
        board.zoom === 1.3 &&
        speed === 0 &&
        banks() === savedBanks,
      "leaving the series restores the exact campaign, view, pause state and both saves",
    );
    {
      const town = Network.fresh(true);
      const [server, site, subscriber] = town.s.nodes;
      const isp1 = town.add("isp", 810, 590, null, true);
      const ix = town.add("ix", 610, 655, null, true);
      const isp2 = town.add("isp", 400, 565, null, true);
      town.wire(subscriber, isp1);
      town.connect(isp1, ix);
      town.connect(isp2, site);
      loadGame(town, 0, 1);
      Inspection.open(subscriber);
      click('[data-act="probe"]');
      check(
        $("modal").textContent.includes("IX " + ix.id) && $("modal").textContent.includes("ISP " + isp2.id),
        "delivery probe names both ends of incomplete peering",
      );
      click("#modal .close");
      wire(ix, isp2);
      Inspection.open(town.neighbors(ix).find((e) => Network.other(e, ix.id) === isp2.id));
      check(
        find(".identifier small").textContent.includes(Network.asName(isp2.asIndex)),
        "a local IX link identifies its ISP by AS number",
      );
      Inspection.open(subscriber);
      check(
        $("asRoute").textContent === [isp1.asIndex, isp2.asIndex].map(Network.asName).join(" → "),
        "the home shows its AS path even when both ISPs are on the same tile",
      );
      click('[data-act="probe"]');
      checkFit("two ISPs inside a single region");
      check(
        find(".legAS").textContent === [isp1.asIndex, isp2.asIndex].map(Network.asName).join(" → "),
        "same-region IX connects two distinct provider ASes",
      );
      click("#modal .close");
      step(() => s.delivered > 0);
      check(
        s.traffic.at(-1).hops.some((hop) => hop.dest === "ix"),
        "the actual delivery crossed the local IX",
      );
      $("trafficRows").rows[1].click();
      check(
        $("trafficHops").textContent.includes("家庭用ルーター") &&
          $("trafficHops").textContent.includes(Network.asName(isp2.asIndex)),
        "traffic details identify the integrated router and destination ISP",
      );
    }
    {
      loadGame(Network.restore(checkpoint), 0, 1);
      const t = s.outside,
        home = game.nodes.get(t.home),
        r = game.nodes.get(t.router);
      const start = board.screen(home);
      const midway = board.screen({ x: home.x - 95, y: home.y });
      const open = () => {
        pointer("down", start, $("node" + home.id));
        pointer("move", midway);
      };
      const points = s.points;
      open();
      check($("townGuide").classList.contains("crossing"), "the boundary lights on a short drag");
      pointer("cancel", midway);
      check($("townOffer").hidden && !t.seen, "cancelling a drag never offers or charges a contract");
      open();
      pointer("up", midway);
      const offer = $("townOffer");
      check(!offer.hidden && !modal && s.points === points, "early release opens a live, unpaid quote");
      check(
        ["40 pt", "50 pt", "1軒 5 pt", "拠点ルーター"].every((text) => offer.innerText.includes(text)),
        "both costs and both cable endpoints are shown in advance",
      );
      click("[data-act=town-close]");
      drag(r, home);
      check(!offer.hidden && s.points === points, "a reverse drag shows the same quote");
      click("[data-act=town-sign]");
      const local = game.nodes.get(t.local),
        base = game.nodes.get(t.base);
      const dashed = () => document.querySelectorAll("#townGuide .ispHint").length;
      check(
        offer.hidden && s.points === points - 40 && dashed() === 2 && game.links.has(t.trunk),
        "one agreement buys two providers and exactly one trunk",
      );
      check([home, local, base, r].every(accessible), "all four cable targets remain reachable");
      drag(home, local);
      check(dashed() === 1 && !game.route(home), "only the second hint remains");
      drag(base, r);
      check(
        !dashed() && s.points === points - 50 && game.route(home),
        "the two manual lines activate service",
      );
      step(() => t.phase === "done");
      check(game.homes().length === 9 && !s.announced, "a successful reply releases growth without a burst");
      step(() => !!t.trial);
      const second = game.nodes.get(t.trial.id);
      check(!dashed() && offer.hidden && !modal && !t.trial.hint, "no automatic second-house walkthrough");
      tapNode(second);
      check(
        !$("inspectNote").textContent.includes("ISP") && !$("inspectNote").textContent.includes("ONU"),
        "selecting the second house does not disclose a provider",
      );
      click("#panel .close");
      drag(second, r);
      check(offer.hidden && t.trial.attempts[0]?.dest === r.id, "the first attempt is logged locally");
      click("#growth");
      check(
        modal === "town" && $("modal").innerText.includes("ISP " + local.id),
        "the player may ask for a hint",
      );
      click("#modal .close");
      const initial = s.points;
      drag(second, local);
      check(
        s.points === initial - 5 && game.parent(second) === local,
        "an additional subscriber pays only 5 pt",
      );
      step(() => !!t.trial.delivered);
      click("#deliveries");
      check(
        !!find(".townRecord") && find(".townRecord").textContent.includes("接続不可"),
        "stats retain the attempted endpoints",
      );
      click("#modal .close");
    }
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
  ];
  const total = sizes.length;
  const frame = document.querySelector("iframe");
  const log = document.querySelector("pre");
  let complete = 0;
  function next() {
    if (!sizes.length) {
      log.insertAdjacentText("beforeend", "Finished " + complete + "/" + total);
      frame.remove();
      document.title = "Complete";
      log.id = "complete";
      return;
    }
    const [width, height] = sizes.shift();
    frame.width = width;
    frame.height = height;
    log.insertAdjacentText("beforeend", width + "×" + height + "   ");
    // Commit the requested frame dimensions before the sandbox starts.
    if (frame.clientWidth !== width || frame.clientHeight !== height)
      throw Error("Frame did not size correctly");
    frame.srcdoc = source.replace("/*test dimensions*/", width + "," + height);
  }
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow) return;
    if (e.data.pass) complete++;
    log.insertAdjacentText(
      "beforeend",
      e.data.pass
        ? "PASS " + e.data.checks + " checks\n"
        : "FAIL after " + e.data.checks + " checks\n" + e.data.stack + "\n",
    );
    next();
  });
  next();
}
const source = bundle().replace(
  "</body>",
  () =>
    "<script>(" +
    exercise.toString() +
    ")(/*test dimensions*/," +
    JSON.stringify(require("./preview.cjs").checkpoints().isp) +
    ");</script></body>",
);
const doc = `<!doctype html><meta charset="utf-8"><title>Santa Network browser regression suite</title>
<style>body{font:16px/1.6 system-ui;color:#243b47;background:#f5f9fa}pre{white-space:pre-wrap}iframe{border:0}</style>
<h2>Santa Network browser regression suite</h2><pre></pre><iframe sandbox="allow-scripts"></iframe>
<script>(${suite.toString()})(${JSON.stringify(source).replaceAll("<", "\\u003c")})</script>`;
if (require.main === module) {
  const dest = process.argv[2];
  if (!dest || !dest.endsWith(".html") || dest.endsWith("index.html"))
    throw Error("Supply an output path for the browser tests.");
  fs.writeFileSync(dest, doc);
}
