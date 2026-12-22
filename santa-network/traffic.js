"use strict";
// Render only simulated events. The expanded table and four-line view use
// the same cells, including the result and its row colour.
const TrafficLog = (() => {
  const panel = $("trafficLog"),
    toggle = $("resizeLog"),
    history = $("trafficHistory"),
    rows = $("trafficRows"),
    latest = $("latest");
  const losses = {
    full: "待ち列がいっぱいです",
    removed: "設備や回線が撤去されました",
    timeout: "制限時間内に届きませんでした",
  };
  function outcome(e) {
    if (e.status === 400) return ["error", "400 Bad Request", "不正な要求です"];
    if (e.type === "loss") return ["error", "損失", losses[e.reason] || "通信が失われました"];
    if (e.type === "late") return ["delay", "遅延", "配達が遅れています"];
    if (e.status === 200) return ["success", "200 OK", "要求に成功しました"];
    if (e.type === "delivered") return ["success", "配達完了", "プレゼントが家に届きました"];
    if (e.type === "resent") return ["request", "手紙を再送", "同じ手紙をもう一度送りました"];
    return ["request", "手紙を送信", "サンタに品物を頼みました"];
  }
  function timeLabel(time) {
    if (!Number.isFinite(time)) return "—";
    const seconds = Math.floor(time + 1e-6);
    const pad = (n) => String(n).padStart(2, "0");
    return pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);
  }
  function renderRow(e) {
    const row = document.createElement("tr");
    const [tone, result, detail] = outcome(e);
    const home = e.home ? "家 " + e.home : "—";
    const santa = e.dst ? "サンタ " + e.dst : "—";
    const endpoints = e.gift ? [santa, home] : [home, santa];
    const kind = e.status ? "HTTP" : e.gift ? "プレゼント" : "手紙";
    const description = "依頼 " + (e.requestId ?? "—") + "　" + detail;
    row.dataset.no = e.no;
    row.className = tone;
    for (const text of [e.no, timeLabel(e.time), ...endpoints, kind, result, description])
      row.insertCell().textContent = text;
    return row;
  }

  let expanded = false;
  // Fractional row number under the sticky heading. Retain it even if the
  // panel is collapsed, the oldest entries expire, or row height changes.
  let reading = null;
  function remember() {
    if (!expanded || !rows.firstChild) return;
    const atEnd = history.scrollHeight - history.clientHeight - history.scrollTop <= 1;
    reading = atEnd
      ? null
      : Number(rows.firstChild.dataset.no) + history.scrollTop / rows.firstChild.offsetHeight;
    latest.hidden = atEnd;
  }
  function align() {
    if (!expanded || !rows.firstChild) return;
    history.scrollTop =
      reading === null
        ? history.scrollHeight
        : Math.max(0, reading - Number(rows.firstChild.dataset.no)) * rows.firstChild.offsetHeight;
    remember();
  }
  function sync(entries) {
    const start = expanded ? 0 : Math.max(0, entries.length - 4);
    const first = entries[start]?.no;
    if (expanded && rows.firstChild) remember();
    while (rows.firstChild && Number(rows.firstChild.dataset.no) < first) rows.firstChild.remove();
    if (!entries.length || Number(rows.firstChild?.dataset.no) !== first) rows.replaceChildren();
    const batch = document.createDocumentFragment();
    for (let i = start + rows.childElementCount; i < entries.length; i++) batch.append(renderRow(entries[i]));
    rows.append(batch);
    $("noTraffic").hidden = !!entries.length;
    align();
  }
  function resize(open) {
    if (expanded === open) return;
    remember();
    expanded = open;
    panel.classList.toggle("expanded", open);
    toggle.setAttribute("aria-expanded", open);
    toggle.setAttribute("aria-label", open ? "通信ログを縮小" : "通信ログを拡大");
    latest.hidden = true;
    history.tabIndex = open ? 0 : -1;
    rows.replaceChildren();
    sync(s.traffic);
  }
  function reset() {
    resize(false);
    reading = null;
    rows.replaceChildren();
    sync(s.traffic);
  }
  history.addEventListener("scroll", remember);
  if (window.ResizeObserver) new ResizeObserver(align).observe(history);
  toggle.addEventListener("click", () => resize(!expanded));
  latest.addEventListener("click", () => {
    reading = null;
    align();
    history.focus({ preventScroll: true });
  });
  return {
    reset,
    sync,
    collapse() {
      if (!expanded) return false;
      resize(false);
      toggle.focus({ preventScroll: true });
      return true;
    },
  };
})();
