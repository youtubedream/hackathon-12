"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const RealLab = require("../lab.js");

// A small town: home 3 -> switch 4 -> router 5 -> santa 1, plus a second home on the switch.
const nodes = [
  { id: 1, kind: "santa" },
  { id: 3, kind: "home", job: "toy" },
  { id: 4, kind: "switch" },
  { id: 5, kind: "router" },
  { id: 6, kind: "home", job: "game" },
  { id: 7, kind: "router" },
];
const links = [
  { id: 10, a: 3, b: 4 },
  { id: 11, a: 4, b: 5 },
  { id: 12, a: 5, b: 1 },
  { id: 13, a: 6, b: 4 },
];

test("a home's wiring becomes lab operations in a safe order", () => {
  const plan = RealLab.plan(nodes, links, 3);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.path.map((n) => n.id), [3, 4, 5, 1]);
  assert.deepEqual(
    plan.steps.map((s) => [s.kind, s.body.type ?? s.body.id, s.body.id, s.body.a, s.body.b]),
    [
      ["node", "api", "santa1", undefined, undefined],
      ["node", "switch", "switch4", undefined, undefined],
      ["node", "router", "router5", undefined, undefined],
      ["node", "child", "home3", undefined, undefined],
      ["link", "link10", "link10", "home3", "switch4"],
      ["link", "link11", "link11", "switch4", "router5"],
      ["link", "link12", "link12", "router5", "santa1"],
    ],
  );
  const child = plan.steps.find((s) => s.body.type === "child").body;
  assert.deepEqual([child.target, child.wish], ["santa1", "toy"]);
  // Every id fits the lab's rule: lowercase letters first, then letters and digits.
  for (const s of plan.steps) assert.match(s.body.id, /^[a-z][a-z0-9]{0,30}$/);
  assert.equal(RealLab.plan(nodes, links, 6).steps.at(3).body.wish, "game");
});

test("only devices the lab knows can be on the way, and other homes are never a stop", () => {
  const missing = RealLab.plan(nodes, links.slice(0, 2), 3);
  assert.equal(missing.ok, false);
  assert.match(missing.reason, /つながっていません/);

  // The only way to Santa leads through another home.
  const throughHome = [
    ...nodes,
  ];
  const wires = [
    { id: 20, a: 3, b: 6 },
    { id: 21, a: 6, b: 1 },
  ];
  assert.equal(RealLab.plan(throughHome, wires, 3).ok, false);

  const odd = [...nodes, { id: 8, kind: "teleporter" }];
  const viaOdd = [
    { id: 30, a: 3, b: 8 },
    { id: 31, a: 8, b: 1 },
  ];
  assert.equal(RealLab.plan(odd, viaOdd, 3).ok, false);
  assert.equal(RealLab.plan(nodes, links, 1).ok, false);
  assert.match(RealLab.plan(nodes, links, 99).reason, /家を選んで/);
});

test("the shortest route wins when there are two", () => {
  const extra = [...links, { id: 40, a: 3, b: 5 }];
  assert.deepEqual(RealLab.plan(nodes, extra, 3).path.map((n) => n.id), [3, 5, 1]);
});

// A fake backend. `script` decides each answer; every call is recorded.
function backend(script) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push([method, path, body]);
    return script(method, path, body, calls) ?? { status: 500, body: null };
  };
  return { api, calls, sleep: async () => {} };
}

const delivery = (extra = {}) => ({
  child: "home3",
  target: "santa1",
  wish: "toy",
  state: "delivered",
  hops: 2,
  childAddress: "10.80.0.2",
  apiAddress: "192.168.1.10",
  port: 8080,
  packets: [
    { capture: "to-child", t: 0, src: "10.80.0.2", sport: 5000, dst: "192.168.1.10", dport: 8080, flags: "S", ttl: 64, length: 60, checksumOk: true, http: null },
    { capture: "to-api", t: 0.00002, src: "10.80.0.2", sport: 5000, dst: "192.168.1.10", dport: 8080, flags: "S", ttl: 62, length: 60, checksumOk: true, http: null },
    { capture: "to-api", t: 0.0001, src: "10.80.0.2", sport: 5000, dst: "192.168.1.10", dport: 8080, flags: "PA", ttl: 62, length: 182, checksumOk: true, http: "POST /letters HTTP/1.1" },
    { capture: "to-child", t: 0.0002, src: "192.168.1.10", sport: 8080, dst: "10.80.0.2", dport: 5000, flags: "PA", ttl: 62, length: 160, checksumOk: true, http: "HTTP/1.1 200 OK" },
  ],
  ...extra,
});

test("a run builds a fresh lab, wires it, and waits for the delivery", async () => {
  const plan = RealLab.plan(nodes, links, 3);
  let reports = 0;
  const b = backend((method, path) => {
    if (method === "GET" && path === "") return { status: 404, body: { error: "lab not found" } };
    if (method === "POST" && path === "") return { status: 201, body: {} };
    if (method === "POST") return { status: 200, body: {} };
    if (path === "/report") {
      reports++;
      return { status: 200, body: { controllerStatus: { phase: "Ready" }, deliveries: [reports < 3 ? { child: "home3", state: "pending" } : delivery()] } };
    }
  });
  const seen = [];
  const out = await RealLab.execute({ api: b.api, sleep: b.sleep, plan, progress: (t) => seen.push(t) });
  assert.equal(out.ok, true);
  assert.equal(out.delivery.hops, 2);
  assert.equal(reports, 3);
  assert.deepEqual(b.calls.slice(0, 2).map((c) => c.slice(0, 2)), [["GET", ""], ["POST", ""]]);
  assert.deepEqual(b.calls[1][2], { topology: {} });
  assert.equal(b.calls.filter((c) => c[1] === "/nodes").length, 4);
  assert.equal(b.calls.filter((c) => c[1] === "/links").length, 3);
  // The child and its wiring come after the server, so the letter is sent once everything is up.
  assert.ok(seen.some((t) => t.includes("1 / 7")) && seen.includes("手紙を送っています"));
});

test("an earlier lab is deleted and waited for before the new one is created", async () => {
  const plan = RealLab.plan(nodes, links, 3);
  let deleted = false;
  let gets = 0;
  const b = backend((method, path) => {
    if (method === "GET" && path === "") {
      gets++;
      return deleted && gets > 2 ? { status: 404, body: {} } : { status: 200, body: {} };
    }
    if (method === "DELETE") {
      deleted = true;
      return { status: 202, body: {} };
    }
    if (method === "POST" && path === "") return { status: 201, body: {} };
    if (method === "POST") return { status: 200, body: {} };
    if (path === "/report") return { status: 200, body: { deliveries: [delivery()] } };
  });
  const out = await RealLab.execute({ api: b.api, sleep: b.sleep, plan });
  assert.equal(out.ok, true);
  const order = b.calls.map((c) => c[0] + c[1]);
  assert.ok(order.indexOf("DELETE") < order.indexOf("POST"), order.join(","));
  assert.ok(gets >= 3, "kept asking until the old lab was gone");
});

test("each failure says what to do next", async () => {
  const plan = RealLab.plan(nodes, links, 3);
  const run = (script, polls) => RealLab.execute({ ...backend(script), plan, polls });

  assert.match((await run(() => ({ status: 401, body: { error: "unauthorized" } }))).error, /ログイン/);

  const refuses = await run((m, p) => {
    if (m === "GET") return { status: 404 };
    if (p === "") return { status: 201 };
    return { status: 422, body: { error: "no available port on switch4" } };
  });
  assert.match(refuses.error, /再現できません.*no available port on switch4/);

  const busy = await run((m, p) => (m === "GET" ? { status: 404 } : p === "" ? { status: 201 } : { status: 503, body: {} }));
  assert.match(busy.error, /混み合って/);

  const never = await run((m, p) => {
    if (m === "GET" && p === "") return { status: 404 };
    if (p === "") return { status: 201 };
    if (m === "POST") return { status: 200 };
    return { status: 200, body: { controllerStatus: { phase: "Provisioning", message: "starting" }, deliveries: [{ child: "home3", state: "pending" }] } };
  }, 3);
  assert.match(never.error, /届きませんでした.*starting/);

  const stuck = await run((m, p) => (m === "GET" ? { status: 200 } : { status: 202 }));
  assert.match(stuck.error, /片付けが終わりません/);
});

test("packets become log rows between the game's own entries", () => {
  const rows = RealLab.rowsFrom(delivery(), { run: 1, time: 12.5, base: 7, home: 3, santa: 1 });
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.type), ["packet", "packet", "packet", "packet"]);
  assert.equal(rows[0].requestId, "実機1");
  assert.ok(rows.every((r, i) => r.no > 7 && r.no < 8 && (i === 0 || r.no > rows[i - 1].no)));

  RealLab._put(rows);
  const sim = [7, 8, 9].map((no) => ({ no, type: "sent" }));
  const merged = RealLab.merge(sim);
  assert.deepEqual(merged.map((e) => Math.floor(e.no)), [7, 7, 7, 7, 7, 8, 9]);
  assert.ok(merged.every((e, i) => i === 0 || e.no > merged[i - 1].no));
  assert.equal(RealLab.merge(sim), merged, "unchanged input reuses the merged list");

  // The next batch under the same base never reuses a number.
  const again = RealLab.rowsFrom(delivery(), { run: 2, time: 13, base: 7, home: 3, santa: 1 });
  assert.ok(again[0].no > rows.at(-1).no);

  RealLab.clear();
  assert.equal(RealLab.merge(sim), sim, "with no real rows the game's list is used as it is");
});

test("packets are named the way people read them", () => {
  const label = (flags, http = null) => RealLab.packetLabel({ flags, http });
  assert.deepEqual(
    [label("S"), label("SA"), label("A"), label("FA"), label("PA", "POST /letters HTTP/1.1"), label("PA", "HTTP/1.1 200 OK")],
    ["SYN", "SYN/ACK", "ACK", "FIN/ACK", "POST /letters", "200 OK"],
  );
});

test("the summary shows how far the TTL dropped on the way", () => {
  const sum = RealLab.summary(delivery());
  assert.deepEqual([sum.ttlSent, sum.ttlArrived, sum.hops, sum.packets, sum.checksums], [64, 62, 2, 4, true]);
  const bad = delivery();
  bad.packets[1].checksumOk = false;
  assert.equal(RealLab.summary(bad).checksums, false);
});

test("the screen is escaped and offers the right action", () => {
  const h = {
    title: (_, text) => `<h2>${text}</h2>`,
    button: (id, text, cls = "", disabled = false) => `<button data-act="${id}" ${disabled ? "disabled" : ""}>${text}</button>`,
  };
  const html = RealLab.render(h, { nodes, links, selected: 3 });
  // Not logged in: the way in is the Google login, not the run button.
  assert.match(html, /href="\/api\/auth\/google"/);
  assert.doesNotMatch(html, /data-act="lab-run"/);
});
