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
    if (penalty.reason === "attack") return "家 " + home.id + " の通信が攻撃を受けました";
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
  } else if (topic === "exchange") {
    const peering = "M40 51H290";
    scene =
      line("M40 51H165", green) + line("M165 51H290", blue) +
      moving(peering, packet(false), 3.5) + moving("M290 51H40", packet(true), 3.5, 1.75) +
      box(40, 51, "route", green, false, 44) + box(165, 51, "network", INK, false, 44) +
      box(290, 51, "route", blue, false, 44) +
      `<g font-size="13" text-anchor="middle" fill="${INK}" font-weight="700"><text x="40" y="99">自社 PoP</text><text x="165" y="99">IX</text><text x="290" y="99">他社 PoP</text></g>`;
  } else if (topic === "ocean") {
    const cable = "M28 37H85Q117 92 165 92T245 37H302";
    scene =
      '<path d="M0 48H330V110H0Z" fill="#aedbe5"/><path d="M0 26Q67 11 93 48L129 110H0ZM330 26Q270 12 237 48L201 110H330Z" fill="#ecdfbc"/>' +
      line(cable, green) + moving(cable, packet(true), 4) +
      box(28, 37, "route", green, false, 35) + box(302, 37, "route", green, false, 35) +
      sign(85, 37, "tower", green, 26) + sign(245, 37, "tower", green, 26) +
      `<text x="165" y="34" text-anchor="middle" fill="${INK}" font-size="13" font-weight="700">海底ケーブル</text>`;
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
    routing: { name: "経路制御", steps: Network.ROUTING, emblem: "route" },
    security: { name: "セキュリティ", steps: Network.TECH, emblem: "strong" },
    works: { name: "建設", steps: Network.WORKS, emblem: "hammer" },
    business: { name: "通信事業", steps: Network.BUSINESS, emblem: "earth" },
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
      "他社と相互接続でき、トランジットも使えます",
      "遅れそうな手紙を優先します",
      "回線を外しても別の経路があれば迂回できます",
    ],
    works: ["置くだけでつながるようになります", "家の上にも設備を建てられます"],
    business: ["設備の一覧に「PoP」が増えます"],
  };
  let topic = "ip";
  function next() {
    if (atRisk()) return "security-" + (riskNow()?.risk ?? s.risk);
    if (game.homes().some((h) => game.unserved(h))) return "business-0";
    if (game.homes().some((h) => game.needsTLS(h))) return "security-1";
    const side = s.security < TECH.length ? "security" : "routing";
    return side + "-" + Math.min(s[side], paths[side].steps.length - 1);
  }
  function node(k, i) {
    const config = paths[k], id = k + "-" + i;
    const [name, year, , , glyph] = config.steps[i];
    const { missing, price: total, short } = game.researchPlan(k, i);
    const done = !missing.length, chain = missing.length > 1;
    const status = done ? "導入済み" : short ? "残高不足" : "クリックで導入";
    const price = done ? "導入済み" : s.sandbox ? "無料" : (chain ? "計 " : "") + Units.yen(total);
    const spokenPrice = s.sandbox ? "無料" : (chain ? "計 " : "") + Units.words(total);
    const bundle = chain ? "　" + missing.slice(0, -1).map(([title]) => title).join("・") + " を含む" : "";
    return `<button class="techNode ${done ? "known" : short ? "future" : "ready"}" data-tech="${id}" aria-pressed="${topic === id}"
      aria-label="${name}　${year ? year + "年　" : ""}${status}${done ? "" : "　" + spokenPrice + bundle}">
      <span class="medal">${icon(glyph)}${done ? `<span class="seal">${icon("check")}</span>` : ""}</span>
      <b>${name}</b><small>${price}</small>
    </button>`;
  }
  function description() {
    if (topic === "ip") {
      return `${demonstrate("ip")}<h3>IP</h3><p>家にもサンタにも、IP アドレスという住所があります。ルーターは手紙の宛先を見て、次の送り先を決めます。帰りの経路は、サンタがプレゼントを送り出すときに決まります。</p><span class="researched">${icon("check")}導入済み</span>`;
    }
    const [k, num] = topic.split("-"),
      i = +num;
    const meta = paths[k],
      [name, year, cost, desc] = meta.steps[i];
    const { missing, price, short } = game.researchPlan(k, i);
    const known = !missing.length, chain = missing.length > 1;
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
    const charge = s.sandbox ? "無料" : Units.yen(price);
    const prerequisites = chain ? `<p class="also">一緒に導入　${missing.slice(0, -1).map(([title]) => title).join("、")}</p>` : "";
    const buy = known
      ? `<span class="researched">${icon("check")}導入済み</span>`
      : `<button data-act="buy" class="invest" ${short ? "disabled" : ""}>${short ? "あと " + Units.yen(short) : icon("circle-plus") + (chain ? "まとめて導入" : "導入する")}<span class="toll">${charge}</span></button>`;
    return `${demonstrate(topic)}
      <div class="vintage">${year ? year + " 年" : meta.name}${!s.sandbox && (known || chain) ? "<span>" + Units.yen(cost) + "</span>" : ""}</div>
      <h3>${name}</h3><p>${detail}</p>${change}${prerequisites}${buy}`;
  }
  function render(reset = true) {
    if (reset) topic = next();
    const branch = ([k, meta]) => `<section class="branch ${k}">
      <h3>${icon(meta.emblem)}${meta.name}<small>${s[k]} / ${meta.steps.length}</small></h3>
      <div class="levels">${meta.steps.map((_, i) => node(k, i)).join("")}</div>
    </section>`;
    return `<div class="techTop">
      <h2 id="modal-title">${icon("flask-conical")}研究</h2>
      <div class="researchBalance" aria-label="残高">${icon("coin")}<b>${s.sandbox ? "∞" : Units.held(s.points)}</b>${s.sandbox ? "" : "<small>yen</small>"}</div>
      <button class="close researchExit" data-act="close" aria-label="研究を閉じる" title="配送マップに戻る（Esc）">${icon("x")}</button></div>
      <div id="techGrid">
        <div class="techKey">
          <button class="techNode known origin" data-tech="ip" aria-label="IP 通信　導入済み" aria-pressed="${topic === "ip"}">${icon("globe")} IP 通信</button>
          <span>${icon("check")}導入済み</span><span>クリックで導入（前提込み）</span>
        </div>
        ${Object.entries(paths).map(branch).join("")}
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
      $("techInfo").scrollTop = 0;
    }
    if (focus) selected.focus({ preventScroll: true });
    if (focus) selected.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function buy(id = topic) {
    if (modal !== "security" || !$("techGrid").querySelector('[data-tech="' + id + '"]')) return;
    choose(id);
    const [k, i] = id.split("-");
    if (game.research(k, +i)) {
      finish("", 0, false);
      show("security");
      $("techGrid")
        .querySelector('[data-tech="' + topic + '"]')
        .classList.add("freshTech");
    }
  }
  function keys(e) {
    if (e.key === "6" && !e.repeat) {
      closeModal();
      return;
    }
    if (e.key === "Enter" && e.target.dataset.tech) {
      e.preventDefault();
      if (!e.repeat) buy(e.target.dataset.tech);
      return;
    }
    if (e.key === "Home") { e.preventDefault(); return choose("ip", true); }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    let [branch, num] = topic.split("-");
    let index = Number(num);
    // Arrow keys follow the visible rows. Home returns to the IP primer.
    const order = Object.keys(paths);
    const row = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (branch === "ip") {
      branch = order[0];
      index = 0;
    } else if (row) {
      const which = order.indexOf(branch) + row;
      if (which < 0) return choose("ip", true);
      branch = order[Math.min(which, order.length - 1)];
    } else index += e.key === "ArrowLeft" ? -1 : 1;
    const dest = index < 0 ? "ip" : branch + "-" + Math.min(paths[branch].steps.length - 1, index);
    choose(dest, true);
  }
  // Preview without spending. Purchase only on a normal click or keyboard
  // activation, never on pointerdown or a touch scroll through the tree.
  function preview(e) {
    const el = e.target.closest("#techGrid [data-tech]");
    if (el) choose(el.dataset.tech);
  }
  $("modal").addEventListener("focusin", preview);
  $("modal").addEventListener("pointerover", (e) => {
    if (e.pointerType === "mouse" && !e.buttons) preview(e);
  });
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
      "子供たちの手紙がサンタに届くと、同じ家にプレゼントが届きます。最初の配線を終えると夜が始まります。18時から翌朝6時まで、等速で8分間です。",
      "最初の12軒までは、1個届けると10 yen。家が増えるにつれて1個あたりの収入は下がり、最低で4 yenになります。朝の評価は配達数と評判で決まります。",
    ],
    [
      "wire",
      "つなぐ",
      "家 → ルーター → サンタ",
      "ip",
      "家の中にはルーターがあります。サンタは別のネットワークにいるので、サンタ側にもルーターが必要です。設備から相手までドラッグして回線を引きましょう。",
      "相手に線が吸い付いたら指を離します。家から別の設備へ引き直すと接続先を変更できます。設備や線を選ぶと、画面下に操作と料金が出ます。",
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
      "設備の下に点が並ぶと順番待ちです。混んだ線を選ぶと、どちら向きに通信が詰まったか分かります。回線の強化で一度に運べる量が増えます。",
      "家を選んで「配送テスト」を押すと、どこに何秒かかったか分かります。遠い家には光回線が便利です。OLT と PoP を結んだら、家から OLT へ線を引き直してください。",
    ],
    [
      "map",
      "町の外",
      "PoP どうしをつないで別の町へ",
      "routing-1",
      "PoP は通信会社（ISP）が町に置く接続拠点です。家は地元の PoP に、サンタの町の PoP はルーターにつなぎます。最後に両方の PoP を結びます。",
      "最初の2つの PoP は契約先の設備です。「通信事業」の「ISPになる」を研究すると、自社の PoP を置けます。自社の拠点どうしは直接つなげます。",
    ],
    [
      "tower",
      "基地局",
      "線を引かずに、電波でつなごう",
      "radio",
      "6軒目から基地局を建てられます。設置費は240 yen。上流の設備に1本つなぐと、圏内の家が最大6軒まで無線でつながります。強化するたびに2軒ずつ増えます。",
      "円の中でも、山の陰には電波が届きません。設置前に家と基地局の間の山を確認し、山の横に回り込むか、反対側にもう1台置きましょう。電波は共有なので、混むときは一部を有線に戻すのも手です。",
    ],
    [
      "auto",
      "AUTO",
      "建てる手間をへらそう",
      "works-0",
      "地域マップで町をドラッグして囲み、設置する設備を選びます。1つの町で位置を決めると、ほかの町の同じ位置にも建ちます。続けて置くときも選んだ町はそのままです。",
      "「AUTO配線」を研究してオンにすると、近くの設備まで線を引きます。オフなら本体のみ。確定前に、線の費用や未接続の町を確認できます。「上書き建設」で家の上に建てると引っ越し代もかかります。",
    ],
    [
      "route",
      "村を開拓",
      "4町目の先へ",
      "business-0",
      "町を4つ開き、「ISPになる」を研究して、自社の PoP をサンタのいる網につなぎます。地図を引いて隣の村を選ぶと、人口や需要、進出に必要な費用が見えます。",
      "「自前で進出」を選んだら、現地の PoP と幹線をつなぎ、家を OLT か基地局経由で開通させます。町を選んで「一括開通」を押すと、16、64、256、1,024世帯と広げられます。",
    ],
    [
      "network",
      "他社とIX",
      "相手の網にも届ける",
      "exchange",
      "BGP-4 を研究し、他社の営業地域に接する町で、自社の PoP をサンタの網につなぎます。相手の町を選び「相互接続」で契約すると、IX と回線が自動で開通します。別の会社とは同じ IX で個別に契約できます。",
      "9町に進出し、自社の PoP で5町を開通させ、直接64世帯に届けると、買収も選べます。自社で少しずつ隣へ広げても、最後まで遊べます。",
    ],
    [
      "earth",
      "世界へ",
      "海を越えて別の大陸へ",
      "ocean",
      "地図を縮小し続けると地球が見えます。最初の夜が明けたら、海外にも建設できます。町に戻るときは、行きたい地域を中心に拡大してください。",
      "陸続きの町は PoP どうしを陸上回線で結びます。海の向こうへは、両岸に陸揚局を建てて海底ケーブルを敷き、それぞれの局と内陸の PoP をつなぎましょう。",
    ],
    [
      "shield-alert",
      "攻撃と対策",
      "攻撃の通知から発生場所を確認",
      "security-0",
      "紫の手紙は、サンタを困らせるにせの手紙です。通り道に FW を置くと遮断できます。間に合わないときは、送り元の家の線を外しましょう。",
      "攻撃中は自動で0.25倍速になります。DoS・DDoSが通ると評判が2下がり、遮断するまでゲーム内で3秒ごとに1ずつ下がります。盗み見は TLS、偽の宛先情報は DNSSEC で防げます。",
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
      "配達に35秒かかると評判が4下がります。荷物が途中で失われたり、攻撃で被害が出たりしても評判は下がります。",
      "配送状況を開くと、配達を待っている家が分かります。通信ログの「運用」で記録を選ぶと、その場所を地図で確認できます。",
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
      ["ホイール / ピンチ", "町から地球まで拡大・縮小"],
      ["0 / M / P", "全体表示・地域マップ・配送状況"],
      ["H", "遊び方"],
      ["← → / ↑ ↓", "研究の技術・系統を移動"],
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
        `<p>コインは Twitter ほか Twemoji contributors の <a href="https://github.com/jdecked/twemoji" target="_blank" rel="noopener">Twemoji</a>（CC BY 4.0）を加工しました。</p>
       <p>サンタ、家、山や木、谷の風景は Stanter net 用に描きました。</p>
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
       <div class="lessonBody" tabindex="0" aria-live="polite">${chapters}</div>
      </div>`;
  }
  function choose(b) {
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    const current = $("modal").querySelector('.chapters [aria-pressed="true"]');
    current.setAttribute("aria-pressed", "false");
    $(current.getAttribute("aria-controls")).hidden = true;
    b.setAttribute("aria-pressed", "true");
    $(b.getAttribute("aria-controls")).hidden = false;
    $("modal").querySelector(".lessonBody").scrollTop = 0;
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
