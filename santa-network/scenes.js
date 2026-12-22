"use strict";
// The last route remains on screen. A saved game from before house tracking,
// or a network-wide incident, gets an overview instead of a guessed location.
const Results = (() => {
  const formatTime = (t) =>
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
      .slice(t >= 3600 ? 0 : 1)
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  const lastHome = () => game.nodes.get(s.lastPenalty?.home);
  function outcome() {
    const penalty = s.lastPenalty;
    const home = lastHome();
    if (!penalty) return "評判が 0 になりました";
    if (!home)
      return penalty.cause === "不正アクセス" || TECH.some((t) => penalty.cause === t[3]) ? "配送網全体" : "";
    if (penalty.reason === "removed") return "配達中の回線を撤去";
    if (penalty.reason === "full") return "順番待ちの列が満杯";
    if (!game.parent(home)) return "家が未接続";
    if (game.needsTLS(home)) return "HTTPS を使うには TLS が必要です";
    if (!game.route(home)) return "配送経路なし";
    if (penalty.reason === "timeout") return Network.TIMEOUT + " 秒で時間切れ";
    if (penalty.reason === "late") return Network.LATE + " 秒を超過";
    return "";
  }
  function render() {
    document.body.classList.add("finished");
    const h = lastHome(),
      penalty = s.lastPenalty;
    const number = format(s.delivered);
    const reason = outcome();
    return `<div class="lastStop" id="lastStop" aria-hidden="true" ${h ? "" : "hidden"}>
      <i></i><span>${h ? icon(h.job, h.job) : ""}家 ${h?.id || ""}</span></div>
      <section class="resultCopy">
        <h2 tabindex="-1" id="modal-title">配送終了</h2>
        <div class="finalScore" style="--digits:${number.length}" aria-label="配達成功 ${number}件">
          ${icon("giftfull")}<b>${number}</b><small>件</small>
        </div>
        <div class="runBest">
          <span>${icon("trophy")}最高記録 <b>${format(Math.max(best, s.delivered))}</b></span>
          <span aria-label="配達時間">${icon("clock-3")}<b>${formatTime(s.time)}</b></span>
        </div>
        <div class="lastCause">
          ${penalty ? `<div>${icon("heart-crack")}<b>${penalty.cause}</b><span>評判 −${penalty.amount}</span></div>` : ""}
          ${reason ? `<p>${reason}</p>` : ""}
        </div>
        <div class="endOptions">
          ${button("retry", icon("rotate-ccw") + "もう一度", "playAgain")}
          ${button("stats", icon("chart-no-axes-column") + "配送記録", "seeRecord")}
        </div>
      </section>`;
  }
  function center() {
    const h = lastHome(),
      pin = $("lastStop");
    if (!pin) return;
    const w = board.w,
      H = board.h,
      portrait = matchMedia("(max-aspect-ratio: 9/10)").matches;
    const x = w * (portrait ? 0.5 : 0.724),
      y = H * (portrait ? 0.215 : 0.49);
    board.tween = null;
    board.manual = true;
    // Use the final topology, not the camera's opening extent. Frame the last
    // home together with its gateway or, when disconnected, a nearby LAN.
    const areaW = w * (portrait ? 0.84 : 0.45),
      areaH = H * (portrait ? 0.315 : 0.81);
    const coords = s.nodes.map((n) => board.local(n));
    const bounds = (key) => {
      const v = coords.map((q) => q[key]);
      return [Math.min(...v), Math.max(...v)];
    };
    const [left, right] = bounds("x"),
      [top, bottom] = bounds("y");
    const fit = Math.min(areaW / (right - left + 110), areaH / (bottom - top + 120));
    let scale = Math.min(1.55, fit);
    board.center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    if (h) {
      const end = board.local(h);
      const nearest =
        game.parent(h) ||
        s.nodes.filter((n) => n.kind === "router").sort((a, b) => Network.dist(h, a) - Network.dist(h, b))[0];
      const gateway = board.local(nearest || h);
      const close = Math.min(
        areaW / (Math.abs(end.x - gateway.x) + 260),
        areaH / (Math.abs(end.y - gateway.y) + 230),
      );
      scale = Math.max(scale, Math.min(0.97 / board.unit, close, fit * 2.4));
      const extend = (v, min, max, size) => {
        const radius = size / (2 * scale),
          margin = Math.min(radius * 0.76, (portrait ? 39 : 79) / scale);
        const goal = min + radius < max - radius ? clamp(v, min + radius, max - radius) : (min + max) / 2;
        return clamp(goal, v - radius + margin, v + radius - margin);
      };
      board.center = { x: extend(end.x, left, right, areaW), y: extend(end.y, top, bottom, areaH) };
    }
    board.zoom = Math.min(scale / board.base, board.maxZoom);
    board.pan = { x: x - board.mid.x, y: y - board.mid.y };
    board.transform();
    board.draw();
    if (h) {
      const p = board.screen(h);
      const d = Math.max(portrait ? 45 : 60, 81 * board.unit * board.scale);
      Object.assign(pin.style, { left: p.x + "px", top: p.y + "px", width: d + "px", height: d + "px" });
      pin.classList.toggle("labelTop", p.y > y);
      board.svg.style.setProperty("--result-scale", String((d - 9) / (70 * board.unit * board.scale)));
      $("node" + h.id)?.classList.add("finalHouse");
    }
  }
  function reset() {
    document.body.classList.remove("finished");
    document.querySelector(".finalHouse")?.classList.remove("finalHouse");
  }
  function resetPrompt() {
    return `<section class="resetAsk">
      <h2 id="modal-title">${s.sandbox ? "サンドボックス" : "配送網"}をリセット</h2>
      <p>${game.homes().length} 軒の家と回線を消して、最初の 1 軒に戻ります。最高記録は残ります。</p>
      <label class="seedLine">世界の番号<input id="seed" type="number" inputmode="numeric" min="1" max="999" step="1" value="${randomSeed()}"><small>同じ番号なら、山や海岸線の形が同じになります${s.seed ? "　いまは " + s.seed : ""}</small></label>
      ${button("close", icon("arrow-left") + "戻る", "backToGame")}
      ${button("retry", icon("rotate-ccw") + "最初から", "playAgain")}
    </section>`;
  }
  return { center, render, reset, resetPrompt };
})();

/* These demonstrations share the playfield's station and packet symbols.
   They have no connection to the player's orders or clock. */
function demonstrate(topic) {
  const line = (path, color, marks = "") =>
    `<path d="${path}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-linecap="round" stroke-width="7" ${marks}/>`;
  const road = (x, y, z, color) => line(`M${x} ${y}H${z}`, color);
  const object = (x, y, image) => `<g transform="translate(${x} ${y})">${image}</g>`;
  const box = (x, y, glyph, tint = INK, round = false, size = 38) =>
    object(
      x,
      y,
      `<rect x="${-size / 2}" y="${-size / 2 + 2}" width="${size}" height="${size}" rx="${round ? size / 2 : 10}" fill="#d6e2e6" stroke="${tint}" stroke-width="3"/>
      <rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size - 1}" rx="${round ? size / 2 : 10}" fill="#fff" stroke="${tint}" stroke-width="3"/>` +
        use(glyph, 0, -1, size * 0.67, tint, 2.4),
    );
  const router = (x, y = 56) => box(x, y, "crossroads");
  const blue = COLORS.game,
    red = COLORS.toy,
    green = "#098664",
    amber = COLORS.trunk;
  const house = (x, y = 56) => use("cabin", x, y, 47, blue);
  const server = (x, y = 56, tint = blue) =>
    object(
      x,
      y,
      `<circle r="23" fill="#fff" stroke="${tint}" stroke-width="4"/><circle r="18.5" fill="#2a404d"/>` +
        use("santa", 0, 0, 31),
    );
  const sign = (x, y, ic, color, size = 23) =>
    object(
      x,
      y,
      `<circle r="${size / 2 + 2}" fill="${color}" stroke="white" stroke-width="2"/>` +
        use(ic, 0, 0, size * 0.71, "white", 3),
    );
  const moving = (path, shape = packet(false), t = 3, delay = 0, pause = false) =>
    `<g class="specimen ${pause ? "stopAtGate" : ""}" style="offset-path:path('${path}');animation-duration:${t}s;animation-delay:${-delay}s">${shape}</g>`;
  const direct = "M39 56 H292",
    secure = "M39 56 H153",
    received = "M177 56 H292";
  const pipe = road(30, 56, 300, blue);
  const sides = house(27) + server(303);
  const gates = (ic) => box(165, 56, ic, green, true, 49);
  const guard = road(30, 56, 165, blue) + road(165, 56, 300, green);
  const blocked = (many) =>
    Array.from({ length: many }, (_, i) =>
      moving(
        `M43 ${many === 1 ? 21 : 17 + 15 * i}H112 Q121 ${many === 1 ? 21 : 17 + 15 * i} 138 46`,
        sign(0, 0, "x", red, 16),
        2.45,
        i * 0.41,
        true,
      ),
    ).join("");
  let scene;
  if (topic === "connect") {
    const first = "M286 56 H165";
    scene =
      line(first, red, 'class="demoCable" pathLength="1"') +
      road(36, 56, 165, green) +
      server(36, 56, red) +
      router(165) +
      use("cabin", 291, 56, 47, red) +
      `<g font-size="11" font-weight="750" text-anchor="middle"><text x="46" y="100" fill="${green}">サンタ側</text><text x="286" y="100" fill="${blue}">家側</text></g>` +
      `<g class="demoFinger" transform="translate(230 72)">${use("handpt", 0, 0, 29, INK)}</g>`;
  } else if (topic === "specialists") {
    const upper = "M34 56H83 L112 26 H285",
      lower = "M34 56H83 L112 86 H285";
    scene =
      line(upper, red) +
      line(lower, blue) +
      moving(upper, packet(false), 3.2, 1) +
      moving(lower, packet(false), 3.2, 2.6) +
      router(35) +
      server(286, 26, red) +
      server(286, 86) +
      sign(246, 11, "toy", red, 20) +
      sign(246, 71, "game", blue, 20);
  } else if (topic === "remove") {
    scene =
      road(35, 56, 165, red) +
      road(165, 56, 295, red) +
      line("M35 56 H295", "white", 'stroke-dasharray="3 10"').replace('width="7"', 'width="3"') +
      house(35) +
      router(165) +
      server(295) +
      `<circle cx="165" cy="56" r="37" stroke="${red}" fill="none" class="demoDial" stroke-width="5" transform="rotate(-90 165 56)" pathLength="1"/>` +
      sign(197, 80, "eraser", red, 28);
  } else if (topic === "reputation") {
    scene =
      pipe +
      moving(direct, packet(false), 3.6) +
      sides +
      sign(165, 55, "heart-crack", red, 33) +
      `<text x="165" y="24" text-anchor="middle" font-size="18" fill="${red}">−3</text>`;
  } else if (topic === "ip") {
    scene =
      pipe +
      moving(direct, packet(false), 3.6) +
      moving("M292 56 H39", packet(true), 3.6, 1.8) +
      sides +
      router(165);
  } else if (topic === "routing-0" || topic === "routing-3") {
    const detour =
      "M29 56 H80 Q86 56 93 63 L112 82 Q118 88 127 88 H202 Q211 88 218 81 L236 63 Q243 56 251 56 H301";
    const old = "M77 56 L104 29 Q110 22 119 22 H211 Q220 22 226 29 L253 56";
    const issue =
      topic === "routing-0"
        ? [137, 165, 193].map((x) => object(x, 22, packet(false))).join("")
        : sign(165, 22, "x", red, 25);
    scene =
      line(
        old,
        topic === "routing-0" ? amber : "#d9dfe1",
        topic === "routing-3" ? 'stroke-dasharray="8 11"' : "",
      ) +
      issue +
      line(detour, blue) +
      moving(detour, packet(topic === "routing-3"), 3.7, 1.34) +
      router(33) +
      router(297);
  } else if (topic === "routing-1") {
    const zones = [51, 165, 279]
      .map(
        (x, i) =>
          `<circle cx="${x}" cy="56" r="48" stroke="#b7d6d7" stroke-width="1.6" stroke-dasharray="4 4" fill="#e9f4f2"/><text x="${x}" y="25" text-anchor="middle" font-size="12" fill="#527c86">AS ${i + 1}</text>`,
      )
      .join("");
    scene =
      zones +
      road(51, 61, 279, "#188490") +
      road(51, 61, 279, "white").replace('width="7"', 'width="2"') +
      moving("M54 61H279", packet(false), 3, 2) +
      router(51, 61) +
      router(165, 61) +
      router(279, 61);
  } else if (topic === "routing-2") {
    scene =
      pipe +
      object(62, 56, packet(false)) +
      object(94, 56, packet(false)) +
      moving("M40 22H105 L139 56 H292", packet(false) + sign(8, -11, "timer", red, 15), 3, 1.3) +
      router(165) +
      server(303) +
      `<text x="67" y="94" font-size="14" text-anchor="middle" fill="${INK}">20 秒</text>`;
  } else if (topic === "radio") {
    const tint = Network.devices.radio.color;
    scene =
      `<ellipse cx="216" cy="56" rx="100" ry="52" fill="${tint}" fill-opacity=".1" stroke="${tint}" stroke-width="1.6" stroke-dasharray="6 5"/>` +
      road(35, 56, 205, amber) +
      ["M205 56 L278 24", "M205 56 L286 88"].map((d) => line(d, tint, 'stroke-dasharray="1 9"').replace('width="7"', 'width="4.5"')).join("") +
      moving("M280 24 L205 56 H40", packet(false), 3.2) +
      moving("M40 56 H205 L286 88", packet(true), 3.2, 1.6) +
      router(35) +
      box(205, 56, "tower", tint, false, 42) +
      house(281, 24) +
      use("cabin", 288, 86, 47, red);
  } else if (topic === "business-0") {
    const tint = Network.devices.isp.color;
    scene =
      [[62, 30], [165, 84], [268, 30]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i ? 27 : 24}" fill="#e3f1f2" stroke="${tint}" stroke-width="1.6" stroke-dasharray="4 4"/>`).join("") +
      line("M62 30 L165 84 L268 30", tint, 'class="demoCable" pathLength="1"') +
      moving("M62 30 L165 84 L268 30", packet(false), 3.4) +
      box(62, 30, "route", tint, false, 36) +
      `<g class="demoArrives">${box(165, 84, "route", tint, false, 36)}${box(268, 30, "route", tint, false, 36)}</g>`;
  } else if (topic === "business-1") {
    // Every town on one board, and the red line in it is put right.
    const tint = Network.devices.isp.color;
    const row = (y, state) =>
      use("route", 88, y, 20, tint, 2.4) +
      `<rect x="106" y="${y - 4}" width="96" height="8" rx="4" fill="#d6e2e6"/><rect x="106" y="${y - 4}" width="${state}" height="8" rx="4" fill="${tint}"/>`;
    scene =
      `<rect x="66" y="4" width="198" height="104" rx="10" fill="#fff" stroke="${tint}" stroke-width="3"/>` +
      row(26, 62) +
      row(56, 96) +
      row(86, 40) +
      sign(230, 26, "check", green, 20) +
      `<g class="demoLeaves">${sign(230, 56, "circle-alert", red, 22)}</g><g class="demoArrives">${sign(230, 56, "check", green, 20)}</g>` +
      sign(230, 86, "check", green, 20);
  } else if (topic === "works-0") {
    const wires = ["M165 56 H60", "M165 56 H214 L238 32 H292", "M165 56 H214 L238 80 H292"];
    scene =
      wires.map((d, i) => line(d, [amber, red, blue][i], 'class="demoCable" pathLength="1"')).join("") +
      box(48, 56, "tower", Network.devices.radio.color, false, 42) +
      router(165) +
      server(292, 30, red) +
      server(292, 84) +
      sign(165, 24, "auto", "#a66a00", 27);
  } else if (topic === "works-1") {
    scene =
      road(30, 56, 300, amber) +
      `<g class="demoLeaves">${use("cabin", 165, 54, 50, red)}</g><g class="demoArrives">${box(165, 56, "tower", Network.devices.radio.color, false, 46)}</g>` +
      router(35) +
      house(292) +
      moving("M165 20 H250", use("cabin", 0, 0, 27, red), 3.2, 0);
  } else if (topic === "security-0" || topic === "security-4") {
    scene =
      guard +
      blocked(topic === "security-0" ? 1 : 5) +
      moving(received, packet(false), 2.5, 1.25) +
      sides +
      gates(topic === "security-0" ? "brick-wall" : "shield-check");
  } else if (topic === "security-1") {
    scene =
      guard +
      moving(secure, packet(false), 3.4, 0.35) +
      moving(received, packet(false) + sign(8, 7, "lock-keyhole", green, 19), 3.4, 2) +
      sides +
      gates("lock-keyhole");
  } else if (topic === "security-2") {
    scene =
      guard +
      moving("M290 56 H175", packet(true), 3.5, 0.25) +
      moving("M160 56 H42", packet(true) + sign(9, -9, "check", green, 15), 3.5, 2) +
      sides +
      gates("fingerprint");
  } else {
    scene =
      line("M160 54 L191 23 Q197 17 206 17 H278", "#e6c2bc", 'stroke-dasharray="6 9"') +
      sign(281, 17, "x", red, 18) +
      guard +
      moving(direct, packet(false), 3, 2.22) +
      sides +
      gates("globe") +
      sign(184, 70, "check", green, 19);
  }
  return `<svg class="lesson" viewBox="0 0 330 112" aria-hidden="true">${scene}</svg>`;
}

const Research = (() => {
  const paths = {
    routing: {
      name: "経路制御",
      steps: Network.ROUTING,
      emblem: "route",
      nodes: [
        [278, 534],
        [159, 378],
        [159, 236],
        [159, 96],
      ],
      mobile: [
        [14, 78],
        [14, 53],
        [14, 31],
        [14, 9],
      ],
    },
    security: {
      name: "セキュリティ",
      steps: Network.TECH,
      emblem: "strong",
      nodes: [
        [722, 534],
        [841, 417],
        [841, 310],
        [841, 203],
        [841, 96],
      ],
      mobile: [
        [86, 78],
        [86, 60],
        [86, 42],
        [86, 25.5],
        [86, 9],
      ],
    },
    // Not protocols, so they do not grow out of IP: pairs of their own.
    works: {
      name: "建設",
      steps: Network.WORKS,
      emblem: "hammer",
      nodes: [
        [587, 66],
        [707, 66],
      ],
      mobile: [
        [50, 26],
        [50, 8.5],
      ],
    },
    business: {
      name: "通信事業",
      steps: Network.BUSINESS,
      emblem: "earth",
      nodes: [
        [293, 66],
        [413, 66],
      ],
      mobile: [
        [50, 62],
        [50, 44],
      ],
    },
  };
  // What changes on the map the moment it is bought.
  const gains = {
    security: [
      "FW の検査速度が2倍に",
      "盗み見を防ぎ、鍵のマークの家にも配達できます",
      "すり替えを防ぐ",
      "にせの住所を見抜けます",
      "DDoS を防ぐ",
    ],
    routing: [
      "混雑時に別の経路を使えます",
      "IX とトランジットを使えます",
      "遅れそうな手紙を優先します",
      "回線を外しても別の経路があれば迂回できます",
    ],
    works: ["置くだけでつながるようになります", "家の上にも設備を建てられます"],
    business: ["設備の一覧に「PoP」が増えます", "右下の「管理」から全地域の障害に対応できます"],
  };
  let topic = "ip";
  function next() {
    if (atRisk()) return "security-" + (riskNow()?.risk ?? s.risk);
    if (game.homes().some((h) => game.unserved(h))) return "business-0";
    if (game.homes().some((h) => game.needsTLS(h))) return "security-1";
    const side = s.security < TECH.length ? "security" : "routing";
    return side + "-" + Math.min(s[side], paths[side].steps.length - 1);
  }
  function label(n, cost, subtitle = "") {
    return `<span class="techName"><b>${n}</b>${subtitle ? `<small>${subtitle}</small>` : ""}${cost && !s.sandbox ? `<span class="techCost ${game.canPay(cost) ? "" : "unfunded"}">${Units.yen(cost)}</span>` : ""}</span>`;
  }
  function node(k, i) {
    const config = paths[k],
      id = k + "-" + i;
    const [name, year, cost, , glyph] = config.steps[i];
    const [x, y] = config.nodes[i],
      [xm, ym] = config.mobile[i];
    const done = i < s[k],
      live = i === s[k];
    const status = done ? "導入済み" : live ? (game.canPay(cost) ? "導入可能" : "残高不足") : "未解放";
    const stamp = done ? "check" : live ? null : "lock";
    return `<button class="techNode ${k} ${done ? "known" : live ? "ready" : "future"}" data-tech="${id}" aria-pressed="${topic === id}"
     aria-label="${name}　${year ? year + "年　" : ""}${status}　${money(cost)}" style="--x:${x / 10}%;--y:${y / 6}%;--xm:${xm}%;--ym:${ym}%">
      <span class="medal">${live ? '<svg class="charge" viewBox="-50 -50 100 100" aria-hidden="true"><circle r="46" pathLength="1" transform="rotate(-90)"/></svg>' : ""}${icon(glyph)}${stamp ? `<span class="seal">${icon(stamp)}</span>` : ""}</span>
      ${label(name, live ? cost : 0, live && !s.sandbox ? "" : year ? year + " 年" : done ? "導入済み" : "")}
    </button>`;
  }
  function tracks(mobile) {
    const lines = Object.entries(paths)
      .map(([k, branch]) => {
        const pts = mobile ? branch.mobile : branch.nodes;
        const lone = k === "works" || k === "business";
        const root = mobile ? [50, 92] : [500, 534];
        return pts
          .map(([x, y], i) => {
            if (lone && !i) return "";
            const [px, py] = i ? pts[i - 1] : root;
            const route = [[px, py]];
            if (!i && mobile) route.push([x === 14 ? 28 : 72, 92]);
            if (!mobile && k === "routing" && i === 1) route.push([x, py - 119]);
            route.push([x, y]);
            const d = curved(route.map(([x, y]) => (mobile ? { x: x * 3.6, y: y * 4.3 } : { x, y })));
            const state = i < s[k] ? "done" : i === s[k] ? "next" : "later";
            return `<g class="${k} ${state}" data-trace="${k}-${i}">
          <path class="conduit" d="${d}" pathLength="1"/>
          ${state === "later" ? "" : `<path d="${d}" class="flow"/>`}
        </g>`;
          })
          .join("");
      })
      .join("");
    return `<svg class="techRails ${mobile ? "inPortrait" : "inWide"}" aria-hidden="true" viewBox="0 0 ${mobile ? "360 430" : "1000 600"}" preserveAspectRatio="none">${lines}</svg>`;
  }
  function description() {
    if (topic === "ip") {
      return `${demonstrate("ip")}<h3>IP</h3><p>家にもサンタにも、IP アドレスという住所があります。ルーターは手紙の宛先を見て、次の送り先を決めます。帰りの経路は、サンタがプレゼントを送り出すときに決まります。</p><span class="researched">${icon("check")}導入済み</span>`;
    }
    const [k, num] = topic.split("-"),
      i = +num;
    const meta = paths[k],
      [name, year, cost, desc] = meta.steps[i];
    const known = s[k] > i,
      locked = s[k] < i,
      afford = game.canPay(cost);
    const change = known ? "" : '<span class="demand">' + icon({ security: "shield-check", routing: "route", works: "hammer", business: "route" }[k]) + gains[k][i] + "</span>";
    const detail =
      k === "security"
        ? [
            "手紙を1通ずつ調べる門番です。FW を通り道に置くと、にせの手紙だけを捨てます。導入すると調べるのが速くなります。",
            "手紙を暗号にして、途中の人に読めなくします。相手が本物のサンタかも確かめます。HTTP が HTTPS に変わります。",
            "プレゼントの中身から短い「指紋」を作ります。途中ですり替えられると指紋が変わるので、すぐに分かります。",
            "DNS の答えに署名を付けて、にせの住所を見分けます。手紙の中身を隠すのは TLS の役目です。",
            "乗っ取られたたくさんの家から来る大量の手紙を、入口の近くでまとめて捨てます。",
          ][i]
        : k === "works" && i
          ? desc + "引っ越し代は1軒 " + Units.yen(Network.MOVING_FEE) + " です。"
          : desc;
    const toll = s.sandbox ? "" : `<span class="toll">${Units.yen(cost)}</span>`;
    const buy = known
      ? `<span class="researched">${icon("check")}導入済み</span>`
      : locked
        ? `<button class="prerequisite" data-parent="${k}-${i - 1}">${icon("lock")}${meta.steps[i - 1][0]} が必要 ${icon("chevron-right")}</button>`
        : `<button data-act="buy" class="invest" ${afford ? "" : "disabled"}>${afford ? icon("circle-plus") + "導入する" + toll : "あと " + Units.yen(cost - game.spendable())}</button>`;
    return `${demonstrate(topic)}
      <div class="vintage">${year ? year + " 年" : meta.name}${!s.sandbox && (known || locked || !afford) ? toll : ""}</div>
      <h3>${name}</h3><p>${detail}</p>${change}${buy}
      ${!known && !locked && afford ? '<small class="holdHint">周りのボタンを長押ししても導入できます</small>' : ""}`;
  }
  function render(reset = true) {
    if (reset) topic = next();
    const start = `<button class="techNode known origin" data-tech="ip" aria-label="IP 通信　導入済み" aria-pressed="${topic === "ip"}">
       <span class="medal">${icon("globe")}</span><span class="techName"><b>IP</b></span></button>`;
    return `<h2 id="modal-title" class="sr">技術ツリー</h2>
      <div class="researchBalance" aria-label="残高">${icon("coin")}<b>${s.sandbox ? "∞" : Units.held(s.points)}</b>${s.sandbox ? "" : "<small>yen</small>"}</div>
      <button class="close researchExit" data-act="close" aria-label="研究を閉じる" title="配送マップに戻る（Esc）">${icon("x")}</button>
      <div id="techGrid">${tracks(false)}${tracks(true)}
        ${start}
        ${Object.entries(paths)
          .map(
            ([k, branch]) =>
              `<div class="arm ${k}">${icon(branch.emblem)}${branch.name}<span>${s[k]}<i>/</i>${branch.steps.length}</span></div>` +
              branch.steps.map((_, i) => node(k, i)).join(""),
          )
          .join("")}
      </div>
      <section id="techInfo" aria-live="polite" class="${topic.split("-")[0]}">${description()}</section>`;
  }
  function choose(id, focus = false) {
    if (modal !== "security") return;
    const selected = $("techGrid").querySelector('[data-tech="' + id + '"]');
    if (!selected) return;
    if (topic !== id) {
      topic = id;
      for (const b of $("techGrid").querySelectorAll("[data-tech]")) {
        b.setAttribute("aria-pressed", b.dataset.tech === topic);
      }
      $("techInfo").className = topic.split("-")[0];
      $("techInfo").innerHTML = description();
    }
    if (focus || document.activeElement?.dataset.tech) selected.focus({ preventScroll: true });
  }
  function buy() {
    if (modal !== "security") return;
    const [k, i] = topic.split("-");
    if (!paths[k] || +i !== s[k]) return;
    if ({ routing: () => game.buyRouting(), security: () => game.buyTech(), works: () => game.buyWorks(), business: () => game.buyBusiness() }[k]()) {
      finish("", 0, false);
      show("security");
      $("techGrid")
        .querySelector('[data-tech="' + topic + '"]')
        .classList.add("freshTech");
      for (const link of $("techGrid").querySelectorAll('[data-trace="' + topic + '"]'))
        link.classList.add("justBuilt");
    }
  }
  function keys(e) {
    if (e.key === "6" && !e.repeat) {
      closeModal();
      return;
    }
    if (e.key === "Enter" && e.target.dataset.tech && e.target.dataset.tech === topic) {
      e.preventDefault();
      if (!e.repeat) $("techInfo").querySelector("button")?.click();
      return;
    }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    let [branch, num] = topic.split("-");
    let index = Number(num);
    // Left and right walk over the branches, up and down along one.
    const order = ["routing", "business", "works", "security"],
      side = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (branch === "ip") {
      branch = side > 0 ? "security" : side < 0 ? "routing" : "works";
      index = 0;
    } else if (side) branch = order[clamp(order.indexOf(branch) + side, 0, order.length - 1)];
    else index += e.key === "ArrowUp" ? 1 : -1;
    const dest = index < 0 ? "ip" : branch + "-" + Math.min(paths[branch].steps.length - 1, index);
    choose(dest, true);
  }
  $("modal").addEventListener("click", (e) => {
    const el = e.target.closest("[data-parent]");
    if (el) choose(el.dataset.parent, true);
  });
  // Hold a technology to introduce it on the spot. One press buys at most
  // one thing: the node is redrawn, and the pointer has to come up first.
  const HOLD = 620;
  let press = null,
    spent = false;
  const purchasable = (id) => {
    const [k, i] = id.split("-");
    return !!paths[k] && +i === s[k] && game.canPay(paths[k].steps[i][2]);
  };
  function stop() {
    if (!press) return;
    cancelAnimationFrame(press.frame);
    press.el.classList.remove("charging");
    press.el.style.removeProperty("--charge");
    press = null;
  }
  function charge(now) {
    if (!press) return;
    if (modal !== "security" || !press.el.isConnected) return stop();
    // Count what the player could see. A frozen moment must not finish the ring.
    press.held += clamp(now - press.last, 0, 60);
    press.last = now;
    const k = clamp(press.held / HOLD, 0, 1);
    press.el.style.setProperty("--charge", k);
    if (k < 1) {
      press.frame = requestAnimationFrame(charge);
      return;
    }
    const { id } = press;
    stop();
    spent = true;
    if (!purchasable(id)) return;
    choose(id);
    buy();
  }
  $("modal").addEventListener("pointerdown", (e) => {
    stop();
    spent = false;
    const el = e.target.closest("#techGrid .techNode[data-tech]");
    if (!el || modal !== "security" || e.button !== 0 || !e.isPrimary || !purchasable(el.dataset.tech)) return;
    press = { el, id: el.dataset.tech, pointer: e.pointerId, held: 0, last: performance.now() };
    el.classList.add("charging");
    press.frame = requestAnimationFrame(charge);
  });
  $("modal").addEventListener("pointermove", (e) => {
    if (!press || e.pointerId !== press.pointer) return;
    const r = press.el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) stop();
  });
  for (const event of ["pointerup", "pointercancel", "blur"]) window.addEventListener(event, stop);
  // This event arrives late. By then another dialog may already be open.
  $("modal").addEventListener("close", () => $("modal").open || stop());
  $("modal").addEventListener("contextmenu", (e) => {
    if (e.target.closest(".techNode")) e.preventDefault();
  });
  // The click that follows a completed hold must not select or buy again.
  $("modal").addEventListener(
    "click",
    (e) => {
      if (!spent || !e.detail) return;
      spent = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  return { render, choose, buy, keys };
})();

const Handbook = (() => {
  // Icon, tab, heading, picture and two short paragraphs.
  const lessons = [
    [
      "giftfull",
      "ねらい",
      "夜明けまで、みんなに届ける",
      "connect",
      "18:00 から翌朝 6:00 までに、子供たちの手紙をサンタに届け、プレゼントを家に届けましょう。最初の3つの町には合計12軒の家が建ち、その後も配達を重ねると家が増えます。",
      "1個届くと 10 yen。家が12軒を超えると、1個の料金は少しずつ下がります（最低 4 yen）。早く届く町ほど、次の手紙も早く来ます。朝の評価は、届けた数と評判で決まります。",
    ],
    [
      "wire",
      "つなぐ",
      "家 → ルーター → サンタ",
      "ip",
      "家とサンタは別のネットワークなので、間にルーターが必要です。設備から設備へドラッグするか、順番に押してつなぎましょう。",
      "線が設備に吸い付いて実線になれば接続完了です。点線のまま離すとつながりません。家の接続先を変えるには、新しい設備へ線を引き直します。",
    ],
    [
      "santa",
      "サンタ",
      "プレゼントごとに担当のサンタがいます",
      "specialists",
      "おもちゃとゲーム機では、担当のサンタが違います。ルーターが子供の希望に合ったサンタに手紙を届けます。",
      "サンタの周りの点は、順番待ちの手紙です。点が増えたら、サンタを強化するか、もうひとり置きましょう。",
    ],
    [
      "chevrons-up",
      "速くする",
      "混んでいるところを探そう",
      "routing-0",
      "設備の下に点が並んでいたら、そこが混んでいます。回線を強化すると一度に運べる量が増え、サンタを強化するとプレゼントを作る時間が短くなります。",
      "家をタップして「配送テスト」を開くと、どこで何秒かかっているか分かります。遠い家は OLT で光回線につなぐと速くなります。",
    ],
    [
      "map",
      "町の外",
      "PoP どうしをつないで別の町へ",
      "routing-1",
      "PoP は通信会社（ISP）が町に置く接続拠点です。家は地元の PoP に、サンタの町の PoP はルーターにつなぎます。最後に両方の PoP を結びます。",
      "最初の2つの PoP は契約先の設備です。「ISPになる」を研究すると、3つ目の町から好きな場所に自社の PoP を置けます。いくつ置いても同じ会社の拠点です。",
    ],
    [
      "tower",
      "基地局",
      "線を引かずに、電波でつなごう",
      "radio",
      "町の外に2軒目の家が建つと、基地局が使えます。基地局を回線に1本つなげば、あとから建つ家も含め、圏内の家が自動でつながります。1台で6軒まで接続でき、強化するたびに2軒ずつ増えます。",
      "基地局の電波は各家庭が順番に使います。混んできたら基地局を強化するか、一部の家を有線に切り替えましょう。圏内の端では通信速度が半分になります。地域マップで複数の町をドラッグして囲むと、各町の同じ位置に基地局を置けます。",
    ],
    [
      "auto",
      "AUTO",
      "建てる手間をへらそう",
      "works-0",
      "AUTO配線を研究すると、設備を置いたときに近くの接続先まで自動で線を引きます。設備一覧でオン・オフを切り替えられます。",
      "「上書き建設」を研究すると、家の上にも設備を建てられます。そこに住んでいた家族は同じ町の中で引っ越します。",
    ],
    [
      "shield-alert",
      "悪い子",
      "5種類のいたずらを防ごう",
      "security-0",
      "紫の手紙は、サンタを困らせるにせの手紙です。通り道に FW を置くと遮断できます。間に合わないときは、送り元の家の線を外しましょう。",
      "盗み見やすり替えは「研究」で防ぎます。いたずらが来る時間は、画面上の夜のバーに表示されます。",
    ],
    [
      "eraser",
      "片づける",
      "移動と撤去",
      "remove",
      "設備の「移動」を選ぶと、線をつないだまま動かせます。別の設備を重ねて置くと、線を引き継いで入れ替わります。撤去するときは赤い輪が一周するまで長押ししてください。費用は全額戻ります。",
      "配達中の線を外すと、荷物がなくなってしまいます。最初のサンタとルーターも外せます。置き直しは無料です。",
    ],
    [
      "heartfull",
      "評判",
      "0 になると配送終了",
      "reputation",
      "35秒待たせると −4、荷物をなくすと −3、悪い子のいたずらで被害が出ると −8～−12 です。",
      "左上の残高を押すと、どの家が配達を待っているか、最近どんなことが起きたかを確認できます。",
    ],
    ["mouse-pointer-2", "操作キー", "キーボードとマウス"],
  ];
  function shortcuts() {
    return `<dl>${[
      ["Space", "一時停止・再開"],
      ["1〜6", "下の欄の道具を選ぶ"],
      ["Shift", "押しながら連続設置"],
      ["Q / Esc / 右クリック", "操作を解除"],
      [
        panButton === "left" ? "左ドラッグ" : "ホイール押し込み",
        panButton === "left" ? "余白をドラッグして移動" : "押したまま地図を移動",
      ],
      ["タッチ操作", "余白をドラッグして移動"],
      ["ホイール / ピンチ", "町から地球までズーム。はじまりの町に寄ると配線図に戻ります"],
      ["0 / M / P", "全体表示・地域マップ・配送状況"],
      ["← → / ↑ ↓", "研究の系統・技術を移動"],
      ["Enter", "導入・長押しで撤去"],
    ]
      .map(([key, note]) => `<dt>${key}</dt><dd>${note}</dd>`)
      .join("")}</dl>`;
  }
  function sources() {
    const topics = $("guiReferences").content.querySelectorAll("details");
    const pages = Array.from(topics, (group, i) => [
      ["map", "hammer", "flask-conical"][i],
      ["配送マップ", "表示と建設", "設備と研究"][i],
      group.querySelector("summary").textContent,
      group.querySelector(".references").outerHTML,
    ]);
    pages.push(
      [
        "santa",
        "素材",
        "SVG・書体・効果音",
        `<p>サンタとコインは Twitter ほか Twemoji contributors の <a href="https://github.com/jdecked/twemoji" target="_blank" rel="noopener">Twemoji</a>（CC BY 4.0）を加工しました。</p>
       <p>子供の家は <a href="https://openmoji.org/" target="_blank" rel="noopener">OpenMoji</a> contributors（CC BY-SA 4.0）の配色と線幅を調整し、同条件で提供します。</p>
       <p>Lucide（ISC・MIT）、Material Design Icons（Pictogrammers Free License）。書体は Outfit、M PLUS Rounded 1c（SIL OFL 1.1）です。</p>
       <p>効果音には Wyzowl SFX Kit（CC0 1.0）を加工して使用しています。</p>`,
      ],
      [
        "book-open",
        "ライセンス",
        "配布元とライセンス",
        $("bundledLicenses")?.innerHTML ||
          '<p><a href="CREDITS.md" target="_blank" rel="noopener">素材の配布元とライセンス一覧を開く</a></p>',
      ],
    );
    return pages;
  }
  function render(type) {
    const help = type === "help";
    const pages = help ? lessons : sources();
    const label = help ? "遊び方" : "参考作品・素材";
    const list = pages
      .map(
        ([glyph, name], i) =>
          `<button data-topic="${i}" aria-pressed="${!i}" aria-controls="chapter${i}">${icon(glyph)}${name}</button>`,
      )
      .join("");
    const chapters = pages
      .map(([, , heading, topic, body, detail], i) => {
        const title = `<h3>${heading}</h3>`;
        const content = help
          ? topic
            ? `${demonstrate(topic)}${title}<p>${body}</p><p>${detail}</p>`
            : title + shortcuts()
          : title + topic;
        return `<section id="chapter${i}" ${i ? "hidden" : ""}>${content}</section>`;
      })
      .join("");
    return `<button data-act="close" aria-label="閉じる" class="close">${icon("x")}</button>
      <div class="handbook">
       <div class="chapters"><h2 id="modal-title">${label}</h2><nav aria-label="${label}の項目">${list}</nav></div>
       <div class="reading" tabindex="0" aria-live="polite">${chapters}</div>
      </div>`;
  }
  function choose(b) {
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    const current = $("modal").querySelector('.chapters [aria-pressed="true"]');
    current.setAttribute("aria-pressed", "false");
    $(current.getAttribute("aria-controls")).hidden = true;
    b.setAttribute("aria-pressed", "true");
    $(b.getAttribute("aria-controls")).hidden = false;
    $("modal").querySelector(".reading").scrollTop = 0;
  }
  $("modal").addEventListener("click", (e) => choose(e.target.closest("[data-topic]")));
  $("modal").addEventListener("keydown", (e) => {
    if (!e.target.matches("[data-topic]") || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const buttons = [...$("modal").querySelectorAll("[data-topic]")];
    const grid = buttons[0].offsetTop === buttons[1].offsetTop;
    const step = grid && ["ArrowUp", "ArrowDown"].includes(e.key) ? 3 : 1;
    const delta = ["ArrowUp", "ArrowLeft"].includes(e.key) ? -step : step;
    const next = buttons[(buttons.indexOf(e.target) + buttons.length + delta) % buttons.length];
    choose(next);
    next.focus();
  });
  return { render };
})();
