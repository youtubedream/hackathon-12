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
    if (penalty.reason === "full") return "待ち列が満杯";
    if (!game.parent(home)) return "家が未接続";
    if (game.needsTLS(home)) return "HTTPS の指定に TLS が未導入";
    if (!game.route(home)) return "配送経路なし";
    if (penalty.reason === "timeout") return "62 秒で時間切れ";
    if (penalty.reason === "late") return "35 秒を超過";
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
  const router = (x, y = 56) => box(x, y, "routerfill");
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
      `<g font-size="12" font-weight="750" text-anchor="middle"><text x="36" y="100" fill="${green}">LAN 1</text><text x="291" y="100" fill="${blue}">LAN 2</text></g>` +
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
        [159, 222],
        [278, 66],
      ],
      mobile: [
        [14, 75],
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
        [841, 300],
        [841, 183],
        [722, 66],
      ],
      mobile: [
        [86, 75],
        [86, 58.5],
        [86, 42],
        [86, 25.5],
        [86, 9],
      ],
    },
  };
  let topic = "ip";
  function next() {
    if (atRisk()) return "security-" + (riskNow()?.risk ?? s.risk);
    if (game.homes().some((h) => game.needsTLS(h))) return "security-1";
    const side = s.security < TECH.length ? "security" : "routing";
    return side + "-" + Math.min(s[side], paths[side].steps.length - 1);
  }
  function label(n, cost, subtitle = "") {
    return `<span class="techName"><b>${n}</b>${subtitle ? `<small>${subtitle}</small>` : ""}${cost && !s.sandbox ? `<span class="techCost ${game.canPay(cost) ? "" : "unfunded"}">${icon("coin")}${cost}</span>` : ""}</span>`;
  }
  function node(k, i) {
    const config = paths[k],
      id = k + "-" + i;
    const [name, year, cost, , glyph] = config.steps[i];
    const [x, y] = config.nodes[i],
      [xm, ym] = config.mobile[i];
    const done = i < s[k],
      live = i === s[k];
    const status = done ? "導入済み" : live ? (game.canPay(cost) ? "導入可能" : "ポイント不足") : "未解放";
    const stamp = done ? "check" : live ? null : "lock";
    return `<button class="techNode ${k} ${done ? "known" : live ? "ready" : "future"}" data-tech="${id}" aria-pressed="${topic === id}"
     aria-label="${name}　${year}年　${status}　${money(cost)}" style="--x:${x / 10}%;--y:${y / 6}%;--xm:${xm}%;--ym:${ym}%">
      <span class="medal">${icon(glyph)}${stamp ? `<span class="seal">${icon(stamp)}</span>` : ""}</span>
      ${label(name, live ? cost : 0, live && !s.sandbox ? "" : year + " 年")}
    </button>`;
  }
  function tracks(mobile) {
    const lines = Object.entries(paths)
      .map(([k, branch]) => {
        const pts = mobile ? branch.mobile : branch.nodes;
        const root = mobile ? [50, 92] : [500, 534];
        return pts
          .map(([x, y], i) => {
            const [px, py] = i ? pts[i - 1] : root;
            const route = [[px, py]];
            if (!i && mobile) route.push([x === 14 ? 28 : 72, 92]);
            if (!mobile && k === "routing" && i === 1) route.push([x, py - 119]);
            if (!mobile && k === "routing" && i === 3) route.push([px, y + 119]);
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
      return `${demonstrate("ip")}<h3>IP 通信</h3><p>家とサンタは別々の LAN にいます。ルーターが宛先 IP を見て、もう一方の LAN に転送します。帰り道はサンタが応答するときに決まります。</p><span class="researched">${icon("check")}導入済み</span>`;
    }
    const [k, num] = topic.split("-"),
      i = +num;
    const meta = paths[k],
      [name, year, cost, desc] = meta.steps[i];
    const known = s[k] > i,
      locked = s[k] < i,
      afford = game.canPay(cost);
    const change =
      k === "security"
        ? `<span class="demand">${icon("addhome")}配達10件からの需要　×${(1 + i * 0.2).toFixed(1)} ${icon("arrow-right")} <b>×${(1 + (i + 1) * 0.2).toFixed(1)}</b></span>`
        : "";
    const detail =
      k === "security"
        ? [
            "設置済みの FW の検査を高速化し、TLS 研究に進めます。DoS を止めるには通り道の FW を「遮断」にします。",
            "HTTP を HTTPS に切り替え、手紙の盗み見を防ぎます。鍵のある家にも配達できます。",
            "信頼できる照合値と比べ、プレゼントの破損を見つけます。",
            "DNS の応答を検証して、偽の宛先を見分けます。通信の保護には TLS を使います。",
            "複数の送信元からの大量通信を抑え、配送網全体の低速化を防ぎます。",
          ][i]
        : desc;
    const toll = s.sandbox ? "" : `<span class="toll">${icon("coin")}${format(cost)}<small>pt</small></span>`;
    const buy = known
      ? `<span class="researched">${icon("check")}導入済み</span>`
      : locked
        ? `<button class="prerequisite" data-parent="${k}-${i - 1}">${icon("lock")}${meta.steps[i - 1][0]} が必要 ${icon("chevron-right")}</button>`
        : `<button data-act="buy" class="invest" ${afford ? "" : "disabled"}>${afford ? icon("circle-plus") + "導入する" + toll : "あと " + format(cost - game.spendable()) + " pt"}</button>`;
    return `${demonstrate(topic)}
      <div class="vintage">${year} 年${!s.sandbox && (known || locked || !afford) ? toll : ""}</div>
      <h3>${name}</h3><p>${detail}</p>${change}${buy}`;
  }
  function render(reset = true) {
    if (reset) topic = next();
    const start = `<button class="techNode known origin" data-tech="ip" aria-label="IP 通信　導入済み" aria-pressed="${topic === "ip"}">
       <span class="medal">${icon("globe")}</span><span class="techName"><b>IP</b></span></button>`;
    return `<h2 id="modal-title" class="sr">技術ツリー</h2>
      <div class="researchBalance" aria-label="所持ポイント">${icon("coin")}<b>${s.sandbox ? "∞" : format(s.points)}</b>${s.sandbox ? "" : "<small>pt</small>"}</div>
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
    if (k === "routing" ? game.buyRouting() : game.buyTech()) {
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
    if (branch === "ip") {
      branch = e.key === "ArrowRight" ? "security" : "routing";
      index = 0;
    } else if (e.key === "ArrowLeft") branch = "routing";
    else if (e.key === "ArrowRight") branch = "security";
    else index += e.key === "ArrowUp" ? 1 : -1;
    const dest = index < 0 ? "ip" : branch + "-" + Math.min(paths[branch].steps.length - 1, index);
    choose(dest, true);
  }
  $("modal").addEventListener("click", (e) => {
    const el = e.target.closest("[data-parent]");
    if (el) choose(el.dataset.parent, true);
  });
  return { render, choose, buy, keys };
})();

const Handbook = (() => {
  const lessons = [
    [
      "wire",
      "最初の回線",
      "ルーターで2つの LAN をつなぐ",
      "connect",
      "最初のルーターはサンタと LAN ケーブルでつながっています。家からルーターへドラッグするか、順に押して接続します。",
      "家は LAN 2、サンタは LAN 1 にいます。ルーターが両方の間を転送します。6軒目で基地局が使えるようになり、上流へ1本引くと圏内の家が自動で加入します。",
    ],
    [
      "mail",
      "配達",
      "手紙とプレゼント",
      "ip",
      "家（クライアント）からサンタ（サーバー）へ手紙でリクエスト。プレゼントが応答のパケットです。1軒につき手紙は1通まで、家に戻ると 10 pt です。",
      "空きポートが残り1つになると中継点が使えます。「ルーター」を押して設備を選び、家とサンタの間に置いて両側に線を引きましょう。",
    ],
    [
      "santa",
      "サンタ",
      "専門のサンタを増やす",
      "specialists",
      "初めてゲーム機の注文が来たら、光る「サンタ」から「ゲーム機」を選びます。地図に置いて、ルーターにつなぎます。",
      "サンタが増えて接続口が足りなくなったら DC スイッチを使えます。DC スイッチの「PC 増設」で配線もまとめて行えます。",
    ],
    [
      "routerfill",
      "混雑",
      "接続先と処理能力",
      "routing-0",
      "機器の周りに並ぶ点は待ち列です。点が増えたら機器を強化するか、家のアプリで接続先を変えます。「自動」は専門と処理待ちを考慮します。",
      "家の「配送テスト」で混雑箇所を確認できます。家から別の設備へ線を引くと、回線の強さを保ってつなぎ替えられます。",
    ],
    [
      "eraser",
      "強化・撤去",
      "赤い輪が一周するまで長押し",
      "remove",
      "上向きの矢印で強化、消しゴムの長押しで撤去します。回線を選んだときと、地図を縮めたときは画面下に操作が並びます。",
      "返金とロスは画面下に出ます。途中で離すと中止です。空きポートがあれば、ルーターの選択中に近くの家をまとめて接続できます。",
    ],
    [
      "map",
      "地域",
      "地域どうしをつなぐ",
      "routing-1",
      "家にはルーターが内蔵されています。町の外の家から境界へ線を引いて ISP と契約します。家と地元の ISP、サンタ側の ISP と拠点ルーターをそれぞれつなぎます。",
      "同じ地域でも異なる ISP を IX でつなげます。中継 AS 経由は BGP-4 が必要です。3地域目以降は家 → ONU → OLT → ISP の光回線を使います。",
    ],
    [
      "flask-conical",
      "研究",
      "経路制御とセキュリティ",
      "security-0",
      "7軒目から研究を進められます。左は経路、右は防御。悪い子の大量の手紙には経路上の FW で対処します。強い検査ほど転送に時間がかかります。",
      "鍵のある家には TLS で HTTPS を提供します。DNS はサンタの名前から宛先を調べ、結果を一時保存します。防御の研究で需要も増えます。",
    ],
    [
      "heartfull",
      "評判",
      "評判を守る",
      "reputation",
      "35秒で遅延（−4）、62秒で時間切れ。ロス1件は−3、障害は−8〜16。評判が0で配送終了です。",
      "所持ポイント → 配送ログで原因を確認できます。サンドボックスは予算と評判が無制限で、通常の配送網とは別に保存します。",
    ],
    ["mouse-pointer-2", "操作キー", "キーボードとマウス"],
  ];
  function shortcuts() {
    return `<dl>${[
      ["Space", "一時停止・再開"],
      ["1〜6", "建設欄の道具を選択"],
      ["Shift", "押しながら連続設置"],
      ["Q / Esc / 右クリック", "操作を解除"],
      [
        panButton === "left" ? "左ドラッグ" : "ホイール押し込み",
        panButton === "left" ? "余白をドラッグして移動" : "押したまま地図を移動",
      ],
      ["タッチ操作", "余白をドラッグして移動"],
      ["ホイール / ピンチ", "拡大・縮小"],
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
        const tryIt = help
          ? Object.entries(Practice.topics)
              .filter(([, lesson]) => lesson.chapter === i)
              .map(
                ([id, lesson]) =>
                  `<button class="tryMap" data-practice="${id}">${icon("playfull")}練習　${lesson.title}</button>`,
              )
              .join("")
          : "";
        return `<section id="chapter${i}" ${i ? "hidden" : ""}>${content}${tryIt}</section>`;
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
