const messages = {
  400: "実習データの形式を確認してください。",
  401: "学園アカウント（@nnn.ed.jp）でログインしてください。",
  403: "このサイトからは操作できません。バックエンドの AUTH_ORIGIN を確認してください。",
  404: "実習が見つかりません。状態を更新してください。",
  409: "実習が変更されたか、削除中です。状態を更新してから操作してください。",
  413: "配線データが大きすぎます。設備や回線を減らしてください。",
  422: "実習の配線ルールに合いません。接続先やポート数を確認してください。",
  503: "実習サーバーを利用できません。時間をおいて状態を更新してください。",
};

async function request(path, method = "GET", body) {
  const response = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: body ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
  if (response.status === 204 && path === "auth/logout") return;
  // A static server may serve index.html for unknown paths, even with HTTP 200.
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("実習APIに接続できません。サイトの /api の転送設定を確認してください。");
  const data = await response.json();
  if (path === "lab" && method === "GET" && response.status === 404 && data.error === "lab not found")
    return null;
  if (!response.ok) {
    if (response.status === 503 && data.error === "login not configured")
      throw new Error("ログインが未設定です。バックエンドのGoogle認証と AUTH_ORIGIN を確認してください。");
    if (response.status === 503 && data.error === "lab API not configured")
      throw new Error("実習APIが未設定です。バックエンドの LAB_NAMESPACE を確認してください。");
    const detail = response.status === 422 && data.error ? " " + data.error : "";
    const error = new Error((messages[response.status] ?? "実習サーバーでエラーが発生しました。") + detail);
    throw Object.assign(error, { status: response.status });
  }
  const valid = path === "auth/me" ? typeof data?.player === "string"
    : method === "DELETE" ? data?.deleting === true
    : data?.resourceVersion && data.topology?.links && data.name;
  if (!valid) throw new Error("実習APIの応答を確認できませんでした。");
  return data;
}

export const labApi = {
  me: () => request("auth/me"),
  logout: () => request("auth/logout", "POST"),
  read: () => request("lab"),
  save: (topology, lab) => lab
    ? request("lab/topology", "PUT", { topology, resourceVersion: lab.resourceVersion })
    : request("lab", "POST", { topology }),
  remove: () => request("lab", "DELETE"),
};

function summary(graph) {
  const count = ["children", "routers", "apis", "equipment"]
    .reduce((n, group) => n + Object.keys(graph[group] ?? {}).length, 0);
  return count + "台・" + Object.keys(graph.links).length + "回線";
}

// The Rust API serializes maps in key order, independent of insertion order.
function canonical(graph) {
  return JSON.stringify(graph, (_, value) => value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value);
}

/** @param {HTMLElement} root @param {() => object} makeTopology */
export function mountLab(root, makeTopology) {
  root.innerHTML = `
    <p class="lab-local"></p>
    <p class="lab-remote"></p>
    <p role="status"></p>
    <a href="/api/auth/google" target="_blank" rel="noopener noreferrer" hidden>Googleでログイン ↗</a>
    <button type="button" class="lab-send" hidden></button>
    <div class="lab-actions">
      <button type="button" class="lab-refresh">状態を更新</button>
      <button type="button" class="lab-logout" hidden>ログアウト</button>
    </div>
    <button type="button" class="lab-remove" hidden>実習を削除</button>`;
  const find = (selector) => root.querySelector(selector);
  const login = find("a"), send = find(".lab-send"), refresh = find(".lab-refresh");
  const logout = find(".lab-logout"), remove = find(".lab-remove");
  const remote = find(".lab-remote"), status = find('[role="status"]');
  let topology, lab, busy = false, closed = false;
  try {
    topology = makeTopology();
    const local = find(".lab-local");
    local.textContent = "このマップ　" + summary(topology);
    if (Object.entries(topology.equipment ?? {}).some(([id, kind]) => /^(onu|olt)-/.test(id) && kind === "switch"))
      local.append("　ルーターにつながる光回線は、実習ではスイッチで中継します。");
  } catch (error) {
    find(".lab-local").textContent = error.message;
  }

  function display(current, saved = false) {
    lab = current;
    const matches = lab && topology && canonical(topology) === canonical(lab.topology);
    remote.textContent = lab ? "実習　" + summary(lab.topology) : "実習はまだありません。";
    send.hidden = !topology || !!matches;
    send.textContent = lab ? "実習をこの配線に変更" : "この配線で実習を作成";
    remove.hidden = !lab;
    const phase = lab?.controllerStatus?.phase;
    const state = { Ready: "準備完了", Provisioning: "準備中", Invalid: "構成エラー", Conflict: "競合" };
    if (saved) {
      status.textContent = "配線を保存しました。「状態を更新」で反映状況を確認できます。";
    } else if (lab) {
      const comparison = matches ? "配線は一致しています。" : topology ? "配線が異なります。" : "";
      status.textContent = comparison + "実習環境は" + (state[phase] ?? "反映待ち") + "です。";
    } else {
      status.textContent = topology ? "マップの設備と配線を実習サーバーに送れます。" : "";
    }
  }

  function signedOut() {
    lab = null;
    login.hidden = false;
    send.hidden = logout.hidden = remove.hidden = true;
    remote.textContent = "";
    status.textContent = messages[401] + "別タブにプレイヤーIDが表示されたら、ここに戻ってください。";
  }

  async function run(action) {
    if (busy || closed) return;
    busy = true;
    login.hidden = true;
    const buttons = root.querySelectorAll("button");
    for (const button of buttons) button.disabled = true;
    status.textContent = "通信中…";
    try {
      await action();
    } catch (error) {
      if (closed) return;
      if (error.status === 401) return signedOut();
      // A timed-out write may already have succeeded. Require a fresh GET.
      send.hidden = remove.hidden = true;
      remote.textContent = "";
      status.textContent = error.name === "Error" ? error.message :
        "通信結果を確認できませんでした。「状態を更新」で再確認してください。";
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  const reload = () => run(async () => {
    await labApi.me();
    if (closed) return;
    logout.hidden = false;
    display(await labApi.read());
  });
  refresh.onclick = reload;
  logout.onclick = () => run(async () => {
    await labApi.logout();
    signedOut();
  });
  send.onclick = () => {
    if (lab && !confirm("今の実習をこのマップの配線に置き換えます。削除した家や希望・宛先が変わる家の配送記録も消えます。続けますか？")) return;
    run(async () => display(await labApi.save(topology, lab), true));
  };
  remove.onclick = () => {
    if (!confirm("実習とサーバー上の配送記録・通信記録を削除します。元に戻せません。ゲームのセーブは残ります。削除しますか？")) return;
    run(async () => {
      const current = await labApi.read();
      if (closed) return;
      if (current?.name !== lab.name || current.resourceVersion !== lab.resourceVersion)
        throw new Error(messages[409]);
      await labApi.remove();
      send.hidden = remove.hidden = true;
      remote.textContent = "";
      status.textContent = "削除を受け付けました。しばらくしてから状態を更新してください。";
    });
  };
  // The backend's OAuth callback redirects to /api/auth/me (a JSON response).
  // Keep the game in this tab and recheck its HttpOnly session on return.
  const onFocus = () => { if (!login.hidden) reload(); };
  window.addEventListener("focus", onFocus);
  queueMicrotask(reload);
  return () => {
    closed = true;
    window.removeEventListener("focus", onFocus);
  };
}
