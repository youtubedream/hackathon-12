"use strict";
// The terminal and its inspector share the game's bounded event journal.
// An event number identifies a row. A request ID ties retries and replies together.
const TrafficLog = (() => {
  const panel = $("trafficLog"),
    toggle = $("resizeLog"),
    history = $("trafficHistory"),
    rows = $("trafficRows"),
    latest = $("latest"),
    filter = $("trafficFilter"),
    search = $("trafficSearch"),
    detail = $("trafficDetail"),
    trail = $("trafficTrail"),
    close = $("trafficClose"),
    prev = $("trafficPrev"),
    next = $("trafficNext");
  const losses = {
    full: "順番待ちの列がいっぱいで、これ以上受け取れませんでした。",
    removed: "途中の設備や回線が取り外され、通信が途切れました。",
    timeout: Network.TIMEOUT + "秒以内に配達が完了しませんでした。",
  };
  function outcome(e) {
    if (e.status === 400) return ["error", "400 Bad Request", "不正な要求です。"];
    if (e.type === "loss") return ["error", "損失", losses[e.reason] || "通信が失われました。"];
    if (e.type === "late")
      return ["delay", "遅延", "依頼から" + Network.LATE + "秒が経過し、配達が遅れています。"];
    if (e.status === 200) return ["success", "200 OK", "要求に成功しました。"];
    if (e.type === "delivered") return ["success", "配達完了", "プレゼントが依頼元の家に届きました。"];
    if (e.type === "resent") return ["retry", "再送", e.gift ? "完成したプレゼントをサンタから再送しました。" : "同じ依頼番号で、手紙をもう一度送りました。"];
    return ["request", "送信", "家からサンタに手紙を送りました。"];
  }
  function timeLabel(time, precise = false) {
    const ticks = Math.round(time * 100);
    const pad = (n) => String(n).padStart(2, "0");
    return (
      pad(Math.floor(ticks / 6000)) +
      ":" +
      pad(Math.floor(ticks / 100) % 60) +
      (precise ? "." + pad(ticks % 100) : "")
    );
  }
  function endpoints(e) {
    const home = "家 " + e.home;
    const santa = e.dst ? "サンタ " + e.dst : "未定";
    return e.gift ? [santa, home] : [home, santa];
  }
  const kind = (e) => (e.status ? "HTTP" : e.gift ? "プレゼント" : "手紙");
  const incident = (e) => e.type === "loss" || e.type === "late" || e.status === 400;
  let expanded = false,
    filtered = false,
    query = "",
    selected = null;
  let visible = [],
    reading = null,
    unread = 0;

  // Only the expanded view floats. Keep its normal bounds separate from
  // both the compact HUD position and the maximized game-area rectangle.
  const logWindow = (() => {
    const bar = panel.querySelector(".trafficBar");
    const title = $("trafficTitle");
    const maximize = $("maximizeLog");
    const grip = $("trafficGrip");
    const gameArea = panel.parentElement;
    const preview = $("trafficSnap");
    const zones = {
      top: "上に寄せる",
      left: "左に寄せる",
      right: "右に寄せる",
      bottom: "下に寄せる",
      "top-left": "左上",
      "top-right": "右上",
      "bottom-left": "左下",
      "bottom-right": "4行表示に戻す",
    };
    const minW = 320,
      minH = 264;
    let saved = null,
      layout = null,
      beforeMax = null,
      anchor = null,
      frame,
      compact,
      drag = null;

    function bounds(box) {
      const w = gameArea.clientWidth,
        h = gameArea.clientHeight;
      if (!box) {
        const width = w <= 740 ? w : Math.min(864, Math.max(700, Math.round(w * 0.7)));
        const height = Math.min(478, Math.round(h * (h <= 520 ? 0.92 : w <= 740 ? 0.76 : 0.68)));
        box = { x: (w - width) / 2, y: w <= 740 ? h - height : (h - height) / 2, width, height };
      }
      const width = clamp(Math.round(box.width), Math.min(w, minW), w);
      const height = clamp(Math.round(box.height), Math.min(h, minH), h);
      return {
        x: clamp(Math.round(box.x), 0, w - width),
        y: clamp(Math.round(box.y), 0, h - height),
        width,
        height,
      };
    }
    function tile(zone, at = anchor) {
      const w = gameArea.clientWidth,
        h = gameArea.clientHeight;
      if (zone === "max") return { x: 0, y: 0, width: w, height: h };
      if (zone === "bottom-right") {
        const width = Math.min(w, compact.width), height = Math.min(h, compact.height);
        return { x: Math.max(0, w - compact.right - width), y: Math.max(0, h - compact.bottom - height), width, height };
      }
      const gap = Math.max(0, Math.min(12, Math.floor((w - minW) / 2), Math.floor((h - minH) / 2)));
      const width = Math.min(390, w - 2 * gap);
      // A short request should not reserve the height of a full event list.
      const lines = selected ? Math.min(4, trail.childElementCount) : 4;
      const height = Math.min(304 + lines * 36, h - 2 * gap);
      // Keep the free axis under the grab point, instead of centering the
      // window along the wall or jumping to an unrelated corner.
      const x = zone.endsWith("left") ? gap : zone.endsWith("right") ? w - width - gap :
        clamp(Math.round(at.x - at.fraction * width), gap, w - gap - width);
      const y = zone.startsWith("top") ? gap : zone.startsWith("bottom") ? h - height - gap :
        clamp(Math.round(at.y), gap, h - gap - height);
      return { x, y, width, height };
    }
    function target(event) {
      if (event.altKey) return null;
      const w = gameArea.clientWidth, h = gameArea.clientHeight;
      const px = event.clientX, py = event.clientY;
      const edge = event.pointerType === "touch" ? 16 : 8;
      // Contact with the frame alone should never snap a large window.
      const side = px <= edge ? "left" : px >= w - edge ? "right" : null;
      const end = py <= edge ? "top" : py >= h - edge ? "bottom" : null;
      if (!side && !end) return null;
      const corner = edge * 3;
      if (px >= w - corner && py >= h - corner) return "bottom-right";
      if (w >= minW * 2 && h >= minH * 2 &&
          Math.min(px, w - px) <= corner && Math.min(py, h - py) <= corner)
        return (py < h / 2 ? "top-" : "bottom-") + (px < w / 2 ? "left" : "right");
      if (side && w >= minW * 2) return side;
      return end === "top" || h >= minH * 2 ? end : null;
    }
    function showPreview(zone) {
      if (!zone && !drag.zone) return;
      drag.zone = zone;
      preview.hidden = !zone;
      if (!zone) return;
      drag.anchor = {
        x: drag.x,
        y: frame.y,
        fraction: (drag.x - frame.x) / frame.width,
      };
      const box = tile(zone, drag.anchor);
      preview.dataset.zone = zone;
      setText("trafficSnapLabel", zones[zone]);
      Object.assign(preview.style, {
        left: box.x + "px",
        top: box.y + "px",
        width: box.width + "px",
        height: box.height + "px",
      });
    }
    function place(box) {
      if (!expanded) return;
      frame = box || (layout && tile(layout)) || bounds(saved);
      panel.style.setProperty("--log-x", frame.x + "px");
      panel.style.setProperty("--log-y", frame.y + "px");
      panel.style.setProperty("--log-width", frame.width + "px");
      panel.style.setProperty("--log-height", frame.height + "px");
    }
    function arrange(zone) {
      if (zone === "max" && layout !== "max") beforeMax = layout;
      layout = zone;
      panel.classList.toggle("snapped", !!layout);
      panel.classList.toggle("maximized", layout === "max");
      maximize.title = layout === "max" ? "元のサイズに戻す" : "画面内で最大化";
      maximize.setAttribute("aria-label", maximize.title);
      place();
    }
    function stop(event) {
      if (!drag || (event?.pointerId != null && drag.id !== event.pointerId)) return;
      const { handle, id, moved, zone, anchor: drop } = drag;
      const commit = event?.type === "pointerup" && moved;
      drag = null;
      preview.hidden = true;
      panel.classList.remove("moving", "sizing");
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      if (commit && zone === "bottom-right") {
        saved = layout = beforeMax = anchor = null;
        resize(false);
        toggle.focus({ preventScroll: true });
        return;
      }
      if (commit && zone) anchor = drop;
      if (commit && !zone) saved = frame;
      if (moved) {
        arrange(commit ? zone : layout);
        if (selected && commit && (zone || handle === grip))
          rows.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
      }
    }
    function start(event) {
      if (!expanded || drag || event.button !== 0 || event.target.closest("button, label, input")) return;
      const handle = event.currentTarget;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      drag = { handle, id: event.pointerId, x: event.clientX, y: event.clientY, origin: frame, zone: null };
      panel.classList.add(handle === grip ? "sizing" : "moving");
    }
    function move(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const px = clamp(event.clientX, 0, gameArea.clientWidth),
        py = clamp(event.clientY, 0, gameArea.clientHeight);
      const dx = px - drag.x,
        dy = py - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        if (layout === "max" && drag.handle === bar) {
          const normal = beforeMax ? tile(beforeMax) : bounds(saved);
          const anchor = (drag.x - frame.x) / frame.width;
          drag.origin = { ...normal, x: drag.x - anchor * normal.width, y: frame.y };
        }
        panel.classList.remove("snapped", "maximized");
      }
      const { x, y, width, height } = drag.origin;
      if (drag.handle === grip) {
        place(
          bounds({
            x,
            y,
            width: Math.min(width + dx, gameArea.clientWidth - x),
            height: Math.min(height + dy, gameArea.clientHeight - y),
          }),
        );
      } else {
        // Discard movement past the wall. Reversing direction should move
        // the window immediately, even after dragging far beyond its bounds.
        drag.x = px;
        drag.y = py;
        drag.origin = {
          x: clamp(x + dx, 0, gameArea.clientWidth - width),
          y: clamp(y + dy, 0, gameArea.clientHeight - height),
          width,
          height,
        };
        place(bounds(drag.origin));
        showPreview(target(event));
      }
    }
    for (const handle of [bar, grip]) {
      handle.addEventListener("pointerdown", start);
      handle.addEventListener("pointermove", move);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        handle.addEventListener(type, stop);
    }
    window.addEventListener("blur", stop);
    window.addEventListener("resize", () => {
      stop();
      place();
    });
    window.addEventListener(
      "keydown",
      (event) => {
        if (drag && event.key === "Alt") showPreview(null);
        if (drag && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          stop();
        }
      },
      true,
    );
    const toggleMax = () => arrange(layout === "max" ? beforeMax : "max");
    maximize.onclick = toggleMax;
    bar.ondblclick = (event) => {
      if (expanded && !event.target.closest("button, label, input")) toggleMax();
    };
    title.onkeydown = (event) => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
        event.key
      ];
      if (!expanded || !delta || drag) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 48 : 12;
      const normal = layout === "max" ? bounds(saved) : frame;
      saved = bounds({ ...normal, x: frame.x + delta[0] * step, y: frame.y + delta[1] * step });
      arrange(null);
    };
    return {
      resize(open) {
        stop();
        if (open) {
          const r = panel.getBoundingClientRect();
          compact = { width: r.width, height: r.height, right: gameArea.clientWidth - r.right, bottom: gameArea.clientHeight - r.bottom };
        }
        panel.classList.toggle("expanded", open);
        maximize.hidden = !open;
        title.tabIndex = open ? 0 : -1;
        title.title = open ? "ドラッグで移動・右下で4行表示・ダブルクリックで最大化／復元" : "";
        arrange(layout === "max" ? beforeMax : layout);
      },
      fit() {
        if (layout && layout !== "max" && !drag) place();
      },
    };
  })();

  function matches(e) {
    if (filtered && !incident(e)) return false;
    if (!query) return true;
    if (/^(?:依頼)?#?\d+$/.test(query)) return e.requestId === Number(query.match(/\d+$/)[0]);
    if (/^(?:家|サンタ)\d+$/.test(query)) return query === "家" + e.home || query === "サンタ" + e.dst;
    return [...endpoints(e), outcome(e)[1], kind(e)].some((v) => v.replaceAll(" ", "").includes(query));
  }
  function renderRow(e) {
    const row = document.createElement("tr");
    const [tone, result] = outcome(e);
    const button = document.createElement("button");
    const route = endpoints(e);
    row.dataset.no = e.no;
    row.className = tone + (e.status ? " http" : "");
    button.textContent = !expanded && e.type === "delivered" ? "配達" : result;
    button.tabIndex = expanded ? -1 : 0;
    button.setAttribute(
      "aria-label",
      [result, timeLabel(e.time), "依頼 " + e.requestId, route.join(" → "), kind(e), "詳細を開く"].join("　"),
    );
    button.setAttribute("aria-controls", "trafficDetail");
    row.insertCell().append(button);
    for (const value of [timeLabel(e.time), "#" + e.requestId, ...route, kind(e), e.no])
      row.insertCell().textContent = value;
    return row;
  }

  // Anchor the view to an event, not an array index. Consecutive rows can
  // have non-consecutive numbers when showing only incidents.
  function updateLatest() {
    latest.hidden = !expanded || !visible.length || (!unread && atEnd());
    setText("trafficNew", unread ? "+" + unread : "");
  }
  const atEnd = () => history.scrollHeight - history.clientHeight - history.scrollTop <= 1;
  function remember() {
    if (!expanded || !rows.firstChild || !history.clientHeight) return;
    if (!selected && atEnd()) {
      reading = null;
      unread = 0;
    } else {
      const top = Math.max(0, history.scrollTop) / rows.firstChild.offsetHeight;
      const index = Math.min(visible.length - 1, Math.floor(top));
      reading = { no: visible[index].no, fraction: top - index };
    }
    updateLatest();
  }
  function align() {
    if (!expanded || !rows.firstChild || !history.clientHeight) return;
    if (reading === null) history.scrollTop = history.scrollHeight;
    else {
      const index = visible.findIndex((e) => e.no >= reading.no);
      history.scrollTop = (Math.max(0, index) + reading.fraction) * rows.firstChild.offsetHeight;
    }
    remember();
  }
  function highlight(focusRow) {
    const old = rows.querySelector("[aria-current]");
    const index = visible.indexOf(selected);
    const row = rows.rows[index];
    if (old !== row) {
      old?.removeAttribute("aria-current");
      row?.setAttribute("aria-current", "true");
    }
    const focusable = rows.querySelector('button[tabindex="0"]');
    const target = (row || focusRow || rows.lastChild)?.querySelector("button");
    if (focusable !== target) {
      if (focusable) focusable.tabIndex = -1;
      if (target) target.tabIndex = 0;
    }
    prev.disabled = index <= 0;
    next.disabled = index < 0 ? !visible.length : index === visible.length - 1;
    return row;
  }
  function updateTrail(entries) {
    const related = entries.filter((e) => e.requestId === selected.requestId);
    const expired = !related.includes(selected);
    if (expired) related.unshift(selected);
    const start = related.find((e) => e.type === "sent");
    const end = related.at(-1);
    const total = start && end.type === "delivered" && (!expired || start !== selected);
    setText("trafficDuration", total ? "往復 " + (end.time - start.time).toFixed(2) + " 秒" : "");
    $("trafficExpired").hidden = !expired && (entries[0]?.no === 1 || !!start);
    setText(
      "trafficExpired",
      expired ? "選択した行は直近500件の履歴から外れました。" : "保存されている経過のみ表示しています。",
    );

    // Do not replace a focused timeline button when unrelated arrivals stream in.
    if (
      Number(trail.firstChild?.dataset.no) === related[0].no &&
      Number(trail.lastChild?.dataset.no) === end.no &&
      trail.childElementCount === related.length
    )
      return;
    trail.replaceChildren();
    for (const e of related) {
      const [tone, result] = outcome(e);
      const b = document.createElement("button");
      b.className = tone;
      b.dataset.no = e.no;
      if (e === selected) b.setAttribute("aria-current", "step");
      for (const value of [timeLabel(e.time), result, endpoints(e).join(" → ")]) {
        const span = document.createElement("span");
        span.textContent = value;
        b.append(span);
      }
      if (!matches(e)) b.title = "絞り込みを解除して表示";
      b.onclick = () => select(e);
      trail.append(b);
    }
    logWindow.fit();
  }
  function showRoute(e) {
    const labels = endpoints(e);
    const ids = e.gift ? [e.dst, e.home] : [e.home, e.dst];
    for (const [i, button] of [$("trafficSource"), $("trafficTarget")].entries()) {
      button.firstElementChild.textContent = labels[i];
      button.disabled = !game.nodes.has(ids[i]);
      button.title = button.disabled ? "" : labels[i] + "を地図で見る";
      button.setAttribute("aria-label", button.title || labels[i]);
      button.onclick = () => {
        const node = game.nodes.get(ids[i]);
        if (!node) return;
        resize(false);
        board.focusHome(node);
        Inspection.open(node);
      };
    }
    setText("trafficKind", kind(e));
  }
  // Use recorded IDs and kinds, even when a cable has since been removed.
  // A send event cannot yet claim that any hop has been completed.
  function showHops(e) {
    const container = $("trafficHops");
    container.replaceChildren();
    container.hidden = !e.hops?.length && !e.active && !e.frames;
    if (container.hidden) return;
    function append(tag, value, parent = container) {
      const node = document.createElement(tag);
      node.textContent = value;
      parent.append(node);
      return node;
    }
    const label = (kind, id) => Diagnostics.label({ kind }) + " " + id;
    if (e.resolution) {
      const { id, hit, ms } = e.resolution;
      const resolver = id ? "DNS " + id : "外部 DNS";
      append("h4", "名前解決");
      append("p", resolver + (hit ? " ・ キャッシュ利用" : " ・ 問い合わせ") + "　" + (ms / 1000).toFixed(2) + " 秒");
    }
    if (e.frames) {
      append("h4", "送信データ");
      append("p", e.frames + " パケット ・ " + e.bytes.toLocaleString("ja-JP") + " B");
      append("small", "この時点では送信を開始したところです。配達行で往復の経路を確認できます。");
      return;
    }
    append("h4", "通過した経路");
    let direction;
    for (const hop of e.hops || []) {
      if (direction !== hop.gift) {
        direction = hop.gift;
        const head = append("p", direction ? "復路" : "往路");
        append("span", hop.frames + " パケット ・ " + hop.bytes.toLocaleString("ja-JP") + " B", head);
      }
      const row = append("div", "");
      append("b", label(hop.src, hop.from) + " → " + label(hop.dest, hop.to), row);
      append("time", (hop.ms / 1000).toFixed(2) + " 秒", row);
      const extra = hop.wait ? " ・ 送出待ち " + (hop.wait / 1000).toFixed(2) + " 秒" : "";
      append("small", "回線 " + hop.edge + " ・ " + hop.kbps + " kbps" + extra, row);
      if (hop.homeMs) append("small", "内訳　家庭用ルーター " + hop.homeMs + " ms", row);
      const providers = [hop.fromAS, hop.toAS].filter((id) => id !== undefined);
      if (providers.length) append("small", providers.map(Network.asName).join(" → "), row);
      if (hop.processing || hop.queued) {
        const wait = hop.queued ? " ・ 順番待ち " + (hop.queued / 1000).toFixed(2) + " 秒" : "";
        const work = hop.src === "santa" ? "製作 " : "転送処理 ";
        append("small", work + (hop.processing / 1000).toFixed(2) + " 秒" + wait, row);
      }
    }
    if (e.active) {
      const a = e.active;
      append("p", "通過中 ・ 回線 " + a.edge);
      append("small", label(a.src, a.from) + " → " + label(a.dest, a.to) +
        "　" + a.received + " / " + a.frames + " パケット受信");
    }
  }
  function showFields(e) {
    const fields = $("trafficFields");
    fields.replaceChildren();
    for (const [label, value] of [
      ["通信方式", e.secure === undefined ? null : e.secure ? "HTTPS（TLS）" : "HTTP"],
      ["家の LAN 内 IP", e.clientIP],
      ["拠点の LAN 内 IP", e.serverIP],
      ["ログ番号", e.no],
      ["依頼番号", e.requestId],
      ["経過時間", e.time.toFixed(2) + " 秒"],
      ["種類", kind(e)],
      ["イベント", e.type],
      ["理由", e.reason],
      ["HTTP", e.status],
    ]) {
      if (value == null) continue;
      const term = document.createElement("dt"),
        definition = document.createElement("dd");
      term.textContent = label;
      definition.textContent = value;
      fields.append(term, definition);
    }
    setText("trafficRaw", JSON.stringify(e, null, 2));
  }
  function select(e) {
    if (!e) return;
    if (!expanded) resize(true);
    if (!matches(e)) {
      search.value = "";
      setFilter(false);
    }
    selected = e;
    detail.hidden = false;
    panel.classList.add("hasDetail");
    const [tone, result, reason] = outcome(e);
    setText("trafficRequest", "依頼 #" + e.requestId);
    $("trafficSummary").className = tone;
    setText("trafficResult", result);
    setText("trafficTime", timeLabel(e.time, true) + "  ·  No." + e.no);
    showRoute(e);
    setText("trafficReason", reason);
    showFields(e);
    showHops(e);
    $("trafficContent").scrollTop = 0;
    trail.replaceChildren();
    updateTrail(s.traffic);
    const row = highlight();
    row?.scrollIntoView({ block: "nearest" });
    remember();
    close.focus({ preventScroll: true });
  }
  function dismiss() {
    if (!selected) return;
    const row = rows.rows[visible.indexOf(selected)];
    selected = null;
    panel.classList.remove("hasDetail");
    detail.hidden = true;
    $("trafficData").open = false;
    $("trafficData").querySelector("details").open = false;
    trail.replaceChildren();
    logWindow.fit();
    highlight(row);
    align();
    row?.scrollIntoView({ block: "nearest" });
    (row?.querySelector("button") || toggle).focus({ preventScroll: true });
  }
  function sync(entries) {
    const list = expanded ? entries.filter(matches) : entries.slice(-4);
    if (rows.firstChild) remember();
    const last = visible.at(-1)?.no;
    if (expanded && (selected || reading) && last) unread += list.filter((e) => e.no > last).length;
    visible = list;
    while (rows.firstChild && Number(rows.firstChild.dataset.no) < list[0]?.no) rows.firstChild.remove();
    if (!list.length || Number(rows.firstChild?.dataset.no) !== list[0].no) rows.replaceChildren();
    const batch = document.createDocumentFragment();
    for (let i = rows.childElementCount; i < list.length; i++) batch.append(renderRow(list[i]));
    rows.append(batch);
    $("noTraffic").hidden = !!list.length;
    $("trafficHint").hidden = !list.length;
    setText("trafficCount", list.length + " / " + entries.length + " 件を表示");
    setText(
      "noTraffic",
      query
        ? "該当する通信はありません"
        : filtered
          ? "遅延・損失はありません"
          : "通信が始まるとここに表示されます",
    );
    if (expanded) highlight();
    if (selected) updateTrail(entries);
    align();
    updateLatest();
  }
  function setFilter(value) {
    dismiss();
    filtered = value;
    query = search.value.normalize("NFKC").replace(/\s+/g, "");
    filter.setAttribute("aria-pressed", value);
    reading = null;
    unread = 0;
    rows.replaceChildren();
    sync(s.traffic);
  }
  function resize(open) {
    if (expanded === open) return;
    dismiss();
    remember();
    expanded = open;
    logWindow.resize(open);
    toggle.setAttribute("aria-expanded", open);
    toggle.setAttribute("aria-label", open ? "通信ログを縮小" : "通信ログを拡大");
    toggle.title = open ? "右下の4行表示に戻す" : "通信ログを拡大";
    filter.hidden = !open;
    if (!open && (filtered || search.value)) {
      search.value = "";
      setFilter(false);
    } else {
      rows.replaceChildren();
      sync(s.traffic);
    }
  }
  function reset() {
    resize(false);
    reading = null;
    unread = 0;
    rows.replaceChildren();
    sync(s.traffic);
  }
  rows.addEventListener("click", (event) => {
    const row = event.target.closest("tr");
    if (row) select(visible[row.sectionRowIndex]);
  });
  panel.addEventListener("keydown", (event) => {
    if (event.target === search) {
      if (event.isComposing || event.keyCode === 229) {
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape" && search.value) {
        event.stopPropagation();
        event.preventDefault();
        search.value = "";
        setFilter(filtered);
      } else if (event.key === "Enter") {
        event.preventDefault();
        select(visible.at(-1));
      }
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const delta = event.key === "ArrowUp" ? -1 : 1;
    const row = event.target.closest("tr");
    if (row || selected) {
      event.preventDefault();
      if (selected) select(visible[visible.indexOf(selected) + delta]);
      else rows.rows[row.sectionRowIndex + delta]?.querySelector("button").focus();
    }
  });
  history.addEventListener("scroll", remember);
  if (window.ResizeObserver) new ResizeObserver(align).observe(history);
  prev.onclick = () => select(visible[visible.indexOf(selected) - 1]);
  next.onclick = () => select(visible[visible.indexOf(selected) + 1]);
  close.onclick = dismiss;
  filter.onclick = () => {
    setFilter(!filtered);
    filter.focus({ preventScroll: true });
  };
  search.oninput = () => {
    setFilter(filtered);
    search.focus({ preventScroll: true });
  };
  toggle.onclick = () => {
    resize(!expanded);
    toggle.focus({ preventScroll: true });
  };
  latest.onclick = () => {
    dismiss();
    reading = null;
    unread = 0;
    align();
    rows.lastChild?.querySelector("button").focus({ preventScroll: true });
  };
  return {
    reset,
    sync,
    collapse() {
      if (!expanded) return false;
      if (selected) dismiss();
      else {
        resize(false);
        toggle.focus({ preventScroll: true });
      }
      return true;
    },
  };
})();
