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
    full: "順番待ちの列がいっぱいで、受け取れませんでした。",
    removed: "途中の設備や回線が外れたため、通信が途切れました。",
    timeout: Network.TIMEOUT + "秒以内に配達できませんでした。",
  };
  function outcome(e) {
    if (e.type === "packet") {
      const where = e.packet.capture === "to-child" ? "家の側" : "サンタの側";
      return [
        "real",
        RealLab.packetLabel(e.packet),
        "実機の Linux で記録した、本物のパケットです（" + where + "で記録）。",
      ];
    }
    if (e.type === "rejected")
      return ["error", "400 Bad Request", "書式が正しくない手紙です。サンタは受け取りを断りましたが、確認に時間がかかりました。"];
    if (e.type === "filtered")
      return ["dropped", "FW 破棄", nodeLabel(e.by) + "がにせの手紙を遮断し、サンタへの到達を防ぎました。"];
    if (e.type === "loss") return ["error", "損失", losses[e.reason] || "通信が途切れました。"];
    if (e.type === "late")
      return ["delay", "遅延", "依頼から" + Network.LATE + "秒が経過しました。配達が遅れています。"];
    if (e.type === "delivered")
      return ["success", "200 OK", "リクエスト成功。プレゼントが依頼元の家に届きました。"];
    if (e.type === "resent") return ["retry", "再送", e.gift ? "サンタが完成したプレゼントを送り直しました。" : "同じ依頼番号で手紙をもう一度送りました。"];
    return ["request", "送信", "家からサンタに手紙を送りました。"];
  }
  const nodeLabel = (id) => {
    const n = game.nodes.get(id);
    return n && Network.hw.device(n) ? Network.devices[n.kind].label + " " + id : "FW";
  };
  // Made up letters from an attack are requests as well, but nobody asked.
  const junk = (e) => e.type === "rejected" || e.type === "filtered";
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
    if (e.type === "packet") {
      const p = e.packet;
      return [p.src + ":" + p.sport, p.dst + ":" + p.dport];
    }
    const home = "家 " + e.home;
    const santa = e.dst ? "サンタ " + e.dst : "未定";
    return e.gift ? [santa, home] : [home, santa];
  }
  const kind = (e) =>
    e.type === "packet"
      ? "実機・" + (e.packet.capture === "to-child" ? "家側" : "サンタ側") + " TTL " + e.packet.ttl
      : junk(e) ? "にせの手紙" : e.gift ? "プレゼント" : "手紙";
  const incident = (e) =>
    e.type === "loss" || e.type === "late" || junk(e) || (e.type === "packet" && !e.packet.checksumOk);
  let expanded = false,
    filtered = false,
    query = "",
    selected = null;
  // The other journal: what happened to the network and what was done.
  const opsBox = $("opsLog"),
    opsRows = opsBox.querySelector("ol"),
    opsNav = opsBox.querySelector("nav"),
    lastOp = $("lastOp");
  const GROUPS = [
    ["all", "すべて", () => true],
    ["bad", "障害と攻撃", (o) => o.type !== "act"],
    ["act", "操作", (o) => o.type === "act"],
  ];
  let mode = "mail",
    about = 0,
    group = "all",
    opsKey = "";
  function renderOps() {
    // Good or bad news stays in the small view for a while, letters rush by.
    const last = s.ops.findLast((o) => o.type !== "act");
    const news = !expanded && last && s.time - last.time < 14 ? last : null;
    lastOp.hidden = !news;
    if (news && lastOp.dataset.no !== String(news.no)) {
      const { place, what, tone } = Care.say(game, news);
      lastOp.dataset.no = news.no;
      lastOp.dataset.part = news.part || news.home || 0;
      lastOp.className = tone;
      lastOp.innerHTML = `<b>${what}</b><span>${place}</span>`;
    }
    if (!expanded || mode !== "ops") return;
    const list = s.ops.filter((o) => (!about || o.part === about || o.from === about || o.home === about) && GROUPS.find(([id]) => id === group)[2](o));
    const key = [list.length, list.at(-1)?.no, group, about, game.revision].join();
    if (key === opsKey || Hand.holds(opsBox)) return;
    opsKey = key;
    opsNav.innerHTML =
      GROUPS.map(([id, label]) => `<button data-ops="${id}" aria-pressed="${id === group}">${label}</button>`).join("") +
      (about ? `<button data-ops="part" class="only">${Care.nameOf(game, about)} だけ ${icon("x")}</button>` : "");
    const { scrollTop, scrollHeight } = opsRows;
    opsRows.innerHTML =
      list
        .map((o) => {
          const { place, what, tone } = Care.say(game, o),
            id = [o.part, o.home].find((v) => Care.partOf(game, v));
          const n = Care.partOf(game, id),
            region = n && (n.kind === "link" ? game.nodes.get(n.a) : n).region;
          return `<li class="${tone}"><button data-focus="${id || 0}" ${id ? "" : "disabled"}><time>${timeLabel(o.time)}</time><span>${place}${n && s.regions > 1 ? `<small>${townName(region)}</small>` : ""}</span><b>${what}</b></button></li>`;
        })
        .reverse()
        .join("") || "<li><p>記録はまだありません</p></li>";
    // New lines come in at the top. Whoever reads further down stays there.
    if (scrollTop > 4) opsRows.scrollTop = scrollTop + opsRows.scrollHeight - scrollHeight;
  }
  function setMode(next, part = 0) {
    mode = next;
    about = part;
    opsKey = "";
    if (part) group = "all";
    dismiss();
    panel.classList.toggle("ops", expanded && mode === "ops");
    opsBox.hidden = !(expanded && mode === "ops");
    for (const b of $("logTabs").children) b.setAttribute("aria-pressed", b.dataset.logs === mode);
    renderOps();
  }
  let visible = [],    reading = null,
    unread = 0;

  // Leave controls that were already inert (such as a covered inspector) alone.
  const covered = [];
  function coverMap(open) {
    if (open) {
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      for (const el of panel.parentElement.children) {
        if (el === panel || el.hasAttribute("inert")) continue;
        el.setAttribute("inert", "");
        covered.push(el);
      }
    } else {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
      for (const el of covered) el.removeAttribute("inert");
      covered.length = 0;
    }
  }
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
    row.className = tone;
    button.textContent = !expanded && e.type === "rejected" ? "400" : result;
    button.tabIndex = expanded ? -1 : 0;
    button.setAttribute(
      "aria-label",
      [result, timeLabel(e.time), "依頼 " + e.requestId, route.join(" → "), kind(e), "詳細を開く"].join("　"),
    );
    button.setAttribute("aria-controls", "trafficDetail");
    row.insertCell().append(button);
    for (const value of [timeLabel(e.time), "#" + e.requestId, ...route, kind(e), e.type === "packet" ? "実機" : e.no])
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
    $("trafficExpired").hidden = selected.type === "packet" || (!expired && (entries[0]?.no === 1 || !!start));
    setText(
      "trafficExpired",
      expired ? "選択した行は直近500件の履歴から外れました。" : "保存された履歴のみ表示しています。",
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
  }
  function showRoute(e) {
    const labels = endpoints(e);
    const ids = e.type === "packet" ? [] : e.gift ? [e.dst, e.home] : [e.home, e.dst];
    for (const [i, button] of [$("trafficSource"), $("trafficTarget")].entries()) {
      button.firstElementChild.textContent = labels[i];
      button.disabled = !game.nodes.has(ids[i]);
      button.title = button.disabled ? "" : labels[i] + "を地図で見る";
      button.setAttribute("aria-label", button.title || labels[i]);
      button.onclick = () => {
        const node = game.nodes.get(ids[i]);
        if (!node) return;
        setExpanded(false);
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
    container.hidden = e.type === "packet" || (!e.hops?.length && !e.active && !e.frames);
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
      const resolver = id ? "DNS " + id : "遠くの DNS";
      append("h4", "名前解決");
      append("p", resolver + (hit ? " ・ キャッシュ利用" : " ・ 問い合わせ") + "　" + (ms / 1000).toFixed(2) + " 秒");
    }
    if (e.frames) {
      append("h4", "送信データ");
      append("p", e.frames + " パケット ・ " + e.bytes.toLocaleString("ja-JP") + " B");
      append("small", "送信を開始しました。配達後に「200 OK」の行を選ぶと、往復の経路を確認できます。");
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
      const extra = hop.wait ? " ・送り出し待ち " + (hop.wait / 1000).toFixed(2) + " 秒" : "";
      append("small", (hop.radio ? "無線（みんなで共有） " : "回線 ") + hop.edge + " ・ " + hop.kbps + " kbps" + extra, row);
      if (hop.homeMs) append("small", "内訳：家庭用ルーター " + hop.homeMs + " ms", row);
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
      append("p", "通過中：回線 " + a.edge);
      append("small", label(a.src, a.from) + " → " + label(a.dest, a.to) +
        "　" + a.received + " / " + a.frames + " パケット受信");
    }
  }
  function showFields(e) {
    const fields = $("trafficFields");
    fields.replaceChildren();
    const p = e.packet;
    for (const [label, value] of e.type === "packet" ? [
      ["記録した場所", p.capture === "to-child" ? "家の側の回線" : "サンタの側の回線"],
      ["送信元", p.src + ":" + p.sport],
      ["宛先", p.dst + ":" + p.dport],
      ["TTL", p.ttl],
      ["TCP フラグ", p.flags],
      ["長さ", p.length + " バイト"],
      ["チェックサム", p.checksumOk ? "正しい" : "誤り"],
      ["配送の開始から", p.t.toFixed(6) + " 秒"],
      ["HTTP", p.http],
    ] : [
      ["通信方式", e.secure === undefined ? null : e.secure ? "HTTPS（TLS）" : "HTTP"],
      ["家の IP", e.clientIP],
      ["サンタの IP", e.serverIP],
      ["ログ番号", e.no],
      ["依頼番号", e.requestId],
      ["経過時間", e.time.toFixed(2) + " 秒"],
      ["種類", kind(e)],
      ["イベント", e.type],
      ["理由", e.reason],
      ["HTTP", { delivered: "200 OK", rejected: "400 Bad Request" }[e.type]],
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
    if (!expanded) setExpanded(true);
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
    setText(
      "trafficTime",
      e.type === "packet" ? timeLabel(e.time, true) + "  ·  実機 +" + e.packet.t.toFixed(6) + " 秒" : timeLabel(e.time, true) + "  ·  No." + e.no,
    );
    showRoute(e);
    setText("trafficReason", reason);
    showFields(e);
    showHops(e);
    $("trafficContent").scrollTop = 0;
    trail.replaceChildren();
    updateTrail(RealLab.merge(s.traffic));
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
    highlight(row);
    align();
    row?.scrollIntoView({ block: "nearest" });
    (row?.querySelector("button") || toggle).focus({ preventScroll: true });
  }
  function sync(own) {
    // Rows of real packets sit among the game's own entries, ordered by number.
    const entries = RealLab.merge(own);
    panel.classList.toggle("quiet", !entries.length && !s.ops?.length);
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
  function setExpanded(open) {
    if (expanded === open) return;
    dismiss();
    remember();
    expanded = open;
    panel.classList.toggle("expanded", open);
    coverMap(open);
    toggle.setAttribute("aria-expanded", open);
    toggle.title = open ? "通信ログを閉じる" : "通信ログを開く";
    toggle.setAttribute("aria-label", toggle.title);
    filter.hidden = !open;
    $("logTabs").hidden = !open;
    setMode(open ? mode : "mail");
    if (!open && (filtered || search.value)) {
      search.value = "";
      setFilter(false);
    } else {
      rows.replaceChildren();
      sync(s.traffic);
    }
  }
  function reset() {
    setExpanded(false);
    reading = null;
    unread = 0;
    rows.replaceChildren();
    sync(s.traffic);
  }
  $("logTabs").addEventListener("click", (event) => {
    const next = event.target.closest("[data-logs]")?.dataset.logs;
    if (next) setMode(next);
  });
  opsNav.addEventListener("click", (event) => {
    const next = event.target.closest("[data-ops]")?.dataset.ops;
    if (!next) return;
    if (next === "part") about = 0;
    else group = next;
    renderOps();
    opsRows.scrollTop = 0;
  });
  lastOp.addEventListener("click", () => {
    const part = +lastOp.dataset.part;
    if (Care.partOf(game, part)) jump(part);
    else open("ops");
  });
  function open(next = "mail", part = 0) {
    mode = next;
    setExpanded(true);
    setMode(next, part);
    panel.querySelector(`[data-logs="${next}"]`).focus({ preventScroll: true });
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
    setExpanded(!expanded);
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
    open,
    renderOps,
    clock: timeLabel,
    get expanded() {
      return expanded;
    },
    shut: () => setExpanded(false),
    collapse() {
      if (!expanded) return false;
      if (selected) dismiss();
      else {
        setExpanded(false);
        toggle.focus({ preventScroll: true });
      }
      return true;
    },
  };
})();
