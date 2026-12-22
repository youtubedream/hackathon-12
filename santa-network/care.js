"use strict";
// What is wrong, whom it affects and what one press can do about it. The
// panel of a part, the management center, the map and the log all read this,
// so that they always tell the same story at the same price.
const Care = (() => {
  const node = typeof module !== "undefined";
  const net = node ? require("./engine.js") : Network;
  const diag = node ? require("./diagnostics.js") : Diagnostics;
  const guide = node ? require("./guide.js") : Guide;
  const { hw, devices, capacity, service, portLimit, queueLimit, upgradeCost, TECH, ROUTING, BUSINESS, HAZARDS } = net;

  const label = (n) => (n ? diag.label(n) + " " + n.id : "");
  const ends = (g, e, from = 0) => {
    const list = [g.nodes.get(e.a), g.nodes.get(e.b)];
    return from === e.b ? list.reverse() : list;
  };
  const partOf = (g, id) => g.nodes.get(id) || g.links.get(id) || null;
  function nameOf(g, id, from = 0) {
    const n = partOf(g, id);
    if (!n) return id ? "撤去済み " + id : "";
    return n.kind === "link" ? ends(g, n, from).map(label).join(from ? " → " : " – ") : label(n);
  }
  const two = (v) => v.toFixed(2);

  // ---- what one press can do
  function upgradeOffer(g, n) {
    if (!n || n.kind === "home" || n.kind === "splitter" || n.medium === "radio" || n.level >= 3) return null;
    const next = { ...n, level: n.level + 1 };
    const effect =
      n.kind === "link"
        ? "同時に通れる数 " + capacity(n) + " → " + capacity(next)
        : n.kind === "santa"
          ? "製作時間 " + two(service(n)) + " → " + two(service(next)) + "秒"
          : n.kind === "radio"
            ? "接続数 " + hw.radioSlots(n) + " → " + hw.radioSlots(next) + "軒・通信速度2倍"
            : devices[n.kind].increment
              ? "接続口 " + portLimit(n) + " → " + portLimit(next) + "・転送時間 " + two(service(n)) + " → " + two(service(next)) + " 秒"
              : "待ち列の上限 " + queueLimit(n) + " → " + queueLimit(next);
    return offer(g, "upgrade", n, n.kind === "link" ? "回線を増強" : label(n) + " を強化", upgradeCost(n), effect);
  }
  function offer(g, id, part, text, cost, effect, more = {}) {
    const price = g.s.sandbox ? 0 : cost;
    return { id, part: part?.id || 0, label: text, cost: price, effect, can: g.canPay(price), ...more };
  }
  function addressOffer(g, site) {
    const { take, buy, price } = g.poolPlan();
    const waiting = g.addressUse(site).waiting.length;
    return offer(
      g,
      "addresses",
      site,
      buy ? "IP を調達して増強" : "IP を増強",
      price,
      "配布枠 " + site.pool + " → " + (site.pool + take) + (waiting ? "・待っている " + Math.min(waiting, take) + " 軒が開通" : "") +
        "・予備は残り " + (g.s.reserve + buy - take),
    );
  }
  function standbyOffer(g, e) {
    if (e.standby) return offer(g, "resume", e, "この線にもどす", 0, "通常の経路に戻す");
    if (!g.detour(e)) return null;
    return offer(g, "standby", e, "予備経路に切り替える", 0, g.usersOf(e).length + " 軒の通信を迂回させ、この回線を予備にします");
  }
  function hookOffer(g, h) {
    if (g.s.business < 2) return null;
    const plan = g.hookPlan(h);
    return plan && offer(g, "hook", h, label(plan.to) + " へつなぐ", plan.price, "一番近い設備へ線を引く");
  }
  // Research keys are those of the research screen, "tree-number".
  function research(g, key) {
    const [tree, i] = key.split("-"),
      list = { security: TECH, routing: ROUTING, business: BUSINESS }[tree];
    return offer(g, "research", null, "研究「" + list[i][0] + "」へ", list[i][2], "研究画面を開く", { key, can: true });
  }
  // A filter works where it stands. Take the place the adviser would point at.
  function wallOffer(g) {
    const a = g.s.attack || (g.s.announced && { home: g.s.warningHome });
    const home = a && g.nodes.get(a.home),
      path = home && g.pathOf(home);
    if (!path) return null;
    const lax = g.stops(home, path.route).find((n) => n.kind === "firewall" && n.filterMode !== "block");
    if (lax) return offer(g, "block", lax, label(lax) + " で止める", 0, "にせの手紙を通さずに捨てる");
    if (!hw.allowed(g.s, "firewall")) return null;
    const place = guide.gate(g, home);
    if (!place) return null;
    return offer(g, "wall", place.line, "FW を置く", g.price("firewall") + net.COST.link, "サンタに届く前に、にせの手紙を遮断します", { spot: place.spot });
  }

  // ---- what is wrong
  const TITLES = {
    address: "IP の空きがありません",
    ports: "差しこみ口がいっぱいです",
    unwired: "まだつながっていません",
    provider: "この町に PoP がありません",
    tls: "HTTPS の家が待っています",
    line: "線が混んでいます",
    queue: "順番待ちが伸びています",
    air: "電波が混んでいます",
    flood: "にせの手紙が押し寄せています",
    watch: "通信がねらわれています",
  };
  // Families that have not moved in properly yet are work to do, not trouble.
  const TODO = ["unwired", "provider"];
  function faults(g) {
    const s = g.s,
      stamp = [g.revision, Math.floor(s.time * 2), s.points, s.ops.at(-1)?.no || 0].join("/");
    if (g.careful?.stamp === stamp) return g.careful.list;
    const list = [];
    const add = (code, part, homes, more = {}) =>
      list.push({
        key: [code, part?.id || 0, more.from || 0].join(":"),
        code,
        part: part?.id || 0,
        from: 0,
        homes: homes.map((h) => h.id),
        region: (part?.kind === "link" ? g.nodes.get(part.a) : part || homes[0])?.region ?? 0,
        tone: "bad",
        title: TITLES[code],
        text: "",
        offers: [],
        ...more,
        offers: (more.offers || []).filter(Boolean),
      });

    for (const site of s.nodes) {
      if (site.kind !== "isp") continue;
      const use = g.addressUse(site);
      if (use.waiting.length)
        add("address", site, use.waiting, {
          text: use.waiting.length + " 軒が IP 待ち。ほかの家には届いています",
          offers: [addressOffer(g, site)],
        });
      else if (use.used && !use.free)
        add("address", site, [], {
          tone: "warn",
          title: "IP の空きが 0 です",
          text: "次に来る家は、待つことになります",
          offers: [addressOffer(g, site)],
        });
    }

    const groups = new Map();
    for (const h of g.homes()) {
      const path = g.pathOf(h);
      if (path && !g.needsTLS(h)) continue;
      const issue = diag.blocked(g, h, path);
      if (!issue || issue.code === "address") continue;
      let { code, target } = issue;
      if (code === "unwired") {
        const near = s.nodes.filter((n) => n.region === h.region && ["router", "isp"].includes(n.kind));
        const full = near.length && near.every((n) => g.neighbors(n).length >= portLimit(n));
        if (full) (code = "ports"), (target = near[0]);
        else target = h;
      }
      const key = code + ":" + (target?.id || (code === "provider" ? "town" + h.region : 0));
      if (!groups.has(key)) groups.set(key, { code, target, issue, homes: [] });
      groups.get(key).homes.push(h);
    }
    for (const { code, target, issue, homes } of groups.values())
      add(code, target, homes, {
        region: homes[0].region,
        tone: TODO.includes(code) ? "todo" : "bad",
        title: TITLES[code] || issue.summary,
        text: code === "ports" ? "設備を強化すると接続口が増えます。スイッチを追加する方法もあります" : issue.action,
        offers: [
          code === "ports" && upgradeOffer(g, target),
          code === "unwired" && hookOffer(g, homes[0]),
          code === "pin" && offer(g, "automatic", homes[0], "自動にもどす", 0, "配達できるサンタを選び直します"),
          issue.tech && research(g, issue.tech),
        ],
      });

    for (const jam of s.jams) {
      const part = partOf(g, jam.part);
      if (!part) continue;
      const waiting = s.orders.filter((o) =>
        part.kind === "link"
          ? o.phase === "ready" && o.at === jam.from && o.route[o.step] === part.id
          : part.kind === "radio"
            ? (o.phase === "ready" || o.phase === "queued") && [o.at, g.links.get(o.route[o.step])?.a, g.links.get(o.route[o.step])?.b].includes(part.id)
            : o.phase === "queued" && o.at === part.id,
      );
      const homes = waiting.map((o) => g.nodes.get(o.home)).filter(Boolean);
      const more = { from: jam.from, count: Math.max(jam.count, 1), wait: jam.wait, since: jam.since, flood: !!jam.flood };
      more.severe = jam.wait >= 8 || jam.count >= 4;
      if (part.kind === "link") {
        const [a, b] = ends(g, part, jam.from);
        const grow = upgradeOffer(g, part),
          spare = standbyOffer(g, part);
        add("line", part, homes, {
          ...more,
          title: label(a) + " → " + label(b) + "　" + more.count + "件待ち",
          text: jam.flood
            ? "にせの手紙で回線が混み、本物の手紙が順番待ちです"
            : grow || spare
              ? "この方向の通信量が回線の容量を超えています"
              : "これ以上強化できません。別の経路を作って通信を分散しましょう",
          offers: [jam.flood && wallOffer(g), grow, !part.standby && spare],
        });
      } else {
        const code = part.kind === "radio" ? "air" : "queue";
        const last = part.level >= 3;
        add(code, part, homes, {
          ...more,
          title: label(part) + "　" + more.count + "件待ち",
          text:
            part.kind === "santa"
              ? "プレゼントを作る順番を待っています" + (last ? "。同じ担当のサンタを増やしましょう" : "")
              : code === "air"
                ? "1つの電波を順番に使っています"
                : "手紙の処理が追いついていません",
          offers: [
            jam.flood && wallOffer(g),
            upgradeOffer(g, part),
            part.kind === "santa" && offer(g, "santa", part, "サンタを増やす", g.price("santa"), "置く場所を選ぶ", { can: true }),
          ],
        });
      }
    }

    const alarm = g.alarm();
    if (alarm && alarm.phase !== "after" && !alarm.held) {
      const { flood } = alarm,
        home = g.nodes.get(alarm.home),
        edge = g.links.get(alarm.edge);
      add(flood ? "flood" : "watch", flood ? home : edge || home, home ? [home] : [], {
        tone: alarm.phase === "now" ? "bad" : "warn",
        title: (alarm.phase === "now" ? "攻撃中　" : "予告　") + HAZARDS[alarm.risk],
        text: flood
          ? label(home) + "から来ます。サンタに届く前に止めましょう"
          : "この区間に保護されていない手紙が流れると、被害が出ます",
        alarm,
        offers: [
          flood && wallOffer(g),
          (alarm.risk === 4 ? s.security === 4 : alarm.risk > 0 && s.security <= alarm.risk) && research(g, "security-" + s.security),
        ],
      });
    }
    const weight = { bad: 0, todo: 1, warn: 2 };
    list.sort((a, b) => weight[a.tone] - weight[b.tone] || b.homes.length - a.homes.length || a.part - b.part);
    g.careful = { stamp, list };
    return list;
  }
  // What concerns one part: trouble at it, and for a house also trouble on
  // the way its letters take.
  function about(g, n) {
    return faults(g).filter((f) => f.part === n.id || f.alarm?.edge === n.id || (n.kind === "home" && f.homes.includes(n.id)));
  }
  // Everything that can be done to a part right now, trouble or not.
  function offers(g, n) {
    const all = about(g, n).flatMap((f) => f.offers);
    const own = [
      n.kind === "isp" && addressOffer(g, n),
      upgradeOffer(g, n),
      n.kind === "link" && n.medium !== "radio" && standbyOffer(g, n),
      n.kind === "home" && !g.parent(n) && hookOffer(g, n),
    ].filter(Boolean);
    const seen = new Set();
    return [...all, ...own].filter((o) => {
      const key = o.id + o.part + (o.key || "");
      return !seen.has(key) && seen.add(key);
    });
  }
  function perform(g, { id, part, spot }) {
    const n = partOf(g, part);
    if (id === "upgrade") return g.upgrade(n) && { clip: "improve", redraw: true };
    if (id === "addresses") return g.growPool(n) > 0 && { clip: "improve", redraw: true };
    if (id === "standby" || id === "resume") return g.setStandby(n, id === "standby") && { clip: "cable", redraw: true };
    if (id === "block") return g.setFilter(n, "block") && { clip: "improve" };
    if (id === "wall") {
      const wall = g.splice("firewall", n, spot.x, spot.y);
      return !!wall && { clip: "build", redraw: true, made: wall.id };
    }
    if (id === "hook") {
      const plan = g.hookPlan(n);
      return !!plan && !!g.connect(n, plan.to) && { clip: "cable", redraw: true };
    }
    if (id === "automatic") {
      n.policy[n.job] = 0;
      g.revision++;
      for (const o of g.s.orders) if (o.home === n.id && o.phase === "waiting") o.retryAt = 0;
      return { clip: "tap" };
    }
    return false;
  }
  // One press for the whole country: the first remedy of every trouble, the
  // largest first, as long as there is money for it.
  function plan(g) {
    const list = [];
    let cost = 0,
      reserve = g.s.reserve;
    for (const f of faults(g)) {
      if (f.tone === "warn") continue;
      const o = f.offers.find((v) => ["addresses", "upgrade", "hook", "wall", "block", "automatic"].includes(v.id));
      if (!o || list.some((v) => v.id === o.id && v.part === o.part)) continue;
      let price = o.cost;
      if (o.id === "addresses" && !g.s.sandbox) {
        price = reserve > 0 ? 0 : net.BLOCK_PRICE;
        reserve += (reserve > 0 ? 0 : net.BLOCK) - net.POOL_STEP;
        if (reserve < 0) reserve = 0;
      }
      if (!g.canPay(cost + price)) continue;
      cost += price;
      list.push(o);
    }
    return { list, cost };
  }

  // ---- the record. Trouble that lasts is noted when it begins, and as mended
  // only once letters of the same houses get through again.
  function watch(g) {
    const s = g.s,
      now = faults(g).filter((f) => f.tone === "bad" && f.homes.length && !["line", "queue", "air", "flood", "watch"].includes(f.code));
    for (const f of now) {
      let old = s.faults.find((v) => v.code === f.code && v.part === f.part);
      if (!old) s.faults.push((old = { code: f.code, part: f.part, since: s.time, homes: [], told: f.code === "address" }));
      old.homes = [...new Set([...old.homes, ...f.homes])].slice(-40);
      if (!old.told && s.time - old.since >= 1) {
        old.told = true;
        g.op("fault", { code: f.code, part: f.part, home: f.homes[0], homes: f.homes.length });
      }
    }
    s.faults = s.faults.filter((old) => {
      if (now.some((f) => f.code === old.code && f.part === old.part)) return true;
      const homes = old.homes.map((id) => g.nodes.get(id)).filter((h) => h?.kind === "home");
      const well = homes.filter((h) => g.served(h) && !g.needsTLS(h));
      if (old.told && homes.length && well.length === homes.length)
        g.op("fixed", { code: old.code, part: old.part, home: homes[0].id, homes: homes.length, b: Math.round(s.time - old.since) });
      return false;
    });
  }
  const SHORT = {
    address: "IP 不足",
    ports: "差しこみ口の不足",
    tls: "TLS 待ち",
    unwired: "未接続",
    backhaul: "基地局が上流の回線につながっていません",
    radioFull: "基地局が満員",
    shade: "山のかげ",
    range: "電波が届かない",
    bgp: "BGP-4 が必要",
    pin: "指定のサンタに届かない",
    specialty: "担当のサンタがいない",
    isp: "PoP につながっていない",
  };
  // A line of the record: where, what, and how good or bad that is.
  function say(g, row) {
    // A line may have been replaced since. The house is still where it was.
    const place = row.part && (partOf(g, row.part) || !row.home) ? nameOf(g, row.part, row.from) : row.home ? "家 " + row.home : "全体";
    const homes = (row.homes || 1) + " 軒";
    const danger = HAZARDS[row.risk];
    const code = SHORT[row.code] || "経路がない";
    const acts = {
      addresses: () => "IP の配布枠 " + row.a + " → " + row.b,
      address: () => "IP の末尾 " + row.a + " → " + row.b,
      standby: () => "予備の道へ切り替え",
      resume: () => "ふだんの道にもどす",
      upgrade: () => "強化 Lv. " + (row.a + 1) + " → " + (row.b + 1),
      wall: () => "FW を設置",
      filter: () => "FW の検査を変更",
      security: () => "研究 " + TECH[row.a]?.[0],
      routing: () => "研究 " + ROUTING[row.a]?.[0],
      business: () => "研究 " + BUSINESS[row.a]?.[0],
    };
    const [what, tone] = {
      lease: () => ["DHCP　" + homes + "に割り当て　使用中 " + row.a + "/" + row.b, "good"],
      dry: () => ["DHCP　使用中 " + row.a + "/" + row.b + "・空き 0　" + homes + "が IP 待ち", "bad"],
      act: () => ["操作　" + (acts[row.code]?.() || "変更") + (row.cost ? "　" + row.cost + " yen" : ""), "act"],
      jam: () => [(row.b ? "にせの手紙で混雑　" : "混雑　") + row.a + "件待ち", "bad"],
      clear: () => ["混雑が解消　最大 " + row.a + "件・" + row.b + "秒", "good"],
      alert: () => ["予告　" + danger, "warn"],
      attack: () => ["攻撃　" + danger, "warn"],
      harm: () => ["被害　" + danger + (row.a ? "　評判 −" + row.a : ""), "bad"],
      held: () => ["防御成功　" + danger, "good"],
      over: () => ["攻撃終了　捨てた " + row.a + "・サンタに届いた " + row.b, "act"],
      recover: () => ["配送が復旧　攻撃終了から " + row.a + "秒", "good"],
      fault: () => ["障害　" + code + "　" + homes, "bad"],
      fixed: () => ["復旧　" + homes + "の配送テスト成功", "good"],
    }[row.type]();
    return { place, what, tone };
  }
  const history = (g, id) => g.s.ops.filter((o) => o.part === id || o.from === id || o.home === id);
  return { faults, about, offers, perform, plan, watch, say, history, label, nameOf, ends, partOf, upgradeOffer };
})();
if (typeof module !== "undefined") module.exports = Care;
