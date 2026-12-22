// A finite world from one number. The same seed always gives the same coasts,
// towns, borders and clocks, whichever part of it is looked at first.
// Only integer hashing and plain arithmetic decide the terrain, and heights are
// rounded to whole metres, so every browser builds the same planet.
const Earth = (() => {
  "use strict";
  const VERSION = 1,
    W = 1024,
    H = 512,
    HOUSEHOLDS = 262144,
    RADIUS = 6371,
    DEG = Math.PI / 180,
    KM = RADIUS * DEG;
  const HOME = { lon: 137, lat: 35 };
  const COUNTRIES = ["もみの木国", "ヒイラギ国", "オーロラ連邦", "ツンドラ共和国", "トナカイ王国", "ポインセチア", "つらら諸国", "ホワイトベイ"];
  const TOWNS = [
    "スズラン", "ゆきむすび", "シラカバ", "こなゆき", "キャロル", "ベルタウン", "ランタン", "マフラー", "ココア", "てぶくろ", "ジンジャー", "リースガルド",
    "シュトレン", "ひいらぎ坂", "アドベント", "キャンドル", "つばき港", "しもばしら", "ノエル", "ヴィンター", "はつゆき", "ナターレ", "ホットミルク", "こごえ谷",
    "シュネー", "くつした", "オーナメント", "リボン", "ミトン", "ユール", "セーター", "ポルカ", "コメット", "ダッシャー", "ブリッツェン", "ヴィクセン",
    "キューピッド", "ダンサー", "プランサー", "マロン", "シナモン", "フィンチ", "クローブ", "ナツメグ",
  ];
  const VILLAGES = ["ことり島", "みちしお島", "とうだい島", "ペンギン島", "くじら島", "みねの里"];
  // Households of every country, largest first. They add up to the whole world.
  const SHARES = [65536, 45056, 40960, 36864, 28672, 24576],
    HOME_TOWNS = [64, 192, 320, 512, 960, 2048],
    NEIGHBOUR = 12288,
    ISLANDS = [8, 24, 96, 480, 1152, 2336];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, k) => a + (b - a) * k;
  const step = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  function hash(x, y, z, seed) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }
  // A small generator for choices that are made in a fixed order.
  function dice(seed) {
    let n = 0;
    return () => hash(++n, 7919, 104729, seed);
  }
  function noise(x, y, z, seed) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let u = x - i, v = y - j, w = z - k;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    w *= w * (3 - 2 * w);
    const row = (b, c) => {
      const p = hash(i, b, c, seed);
      return p + (hash(i + 1, b, c, seed) - p) * u;
    };
    const near = mix(row(j, k), row(j + 1, k), v),
      far = mix(row(j, k + 1), row(j + 1, k + 1), v);
    return near + (far - near) * w;
  }
  const vec = (lon, lat) => {
    const c = Math.cos(lat * DEG);
    return [c * Math.sin(lon * DEG), Math.sin(lat * DEG), c * Math.cos(lon * DEG)];
  };
  const geo = ([x, y, z]) => ({ lon: Math.atan2(x, z) / DEG, lat: Math.asin(clamp(y, -1, 1)) / DEG });
  const wrap = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;
  const angle = (a, b) => {
    const p = vec(a.lon, a.lat), q = vec(b.lon, b.lat);
    return Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1)) / DEG;
  };
  const km = (a, b) => angle(a, b) * KM;
  const length = (points) => points.reduce((sum, p, i) => (i ? sum + km(points[i - 1], p) : 0), 0);
  // The shortest way over a sphere, cut into pieces of at most `gap` degrees.
  function arc(a, b, gap = 1) {
    const p = vec(a.lon, a.lat), q = vec(b.lon, b.lat), whole = angle(a, b) * DEG;
    const n = Math.max(1, Math.ceil(whole / DEG / gap));
    if (whole < 1e-9) return [a, b];
    return Array.from({ length: n + 1 }, (_, i) => {
      if (!i) return { lon: a.lon, lat: a.lat };
      if (i === n) return { lon: b.lon, lat: b.lat };
      const s = Math.sin((1 - i / n) * whole) / Math.sin(whole), t = Math.sin((i / n) * whole) / Math.sin(whole);
      return geo([p[0] * s + q[0] * t, p[1] * s + q[1] * t, p[2] * s + q[2] * t]);
    });
  }

  function build(seed) {
    const roll = dice(seed);
    // Five landmasses spread around the planet, so that night travels over one
    // after another, and small islands in the gaps between them.
    const lands = [{ lon: HOME.lon + 2, lat: HOME.lat + 3, r: 15.5 }];
    for (let i = 1; i < 5; i++) {
      const r = [23, 28, 22, 25][i - 1];
      lands.push({
        lon: wrap(HOME.lon + [40, 114, 192, 272][i - 1] + (roll() - 0.5) * 12),
        lat: [-15, 36, -4, 26][i - 1] + (roll() - 0.5) * 16,
        r,
      });
    }
    const isles = [];
    for (let tries = 0; isles.length < 5 && tries < 4000; tries++) {
      const p = { lon: wrap(isles.length < 2 ? HOME.lon + (roll() - 0.5) * 64 : roll() * 360), lat: (roll() - 0.42) * 84, r: 2.6 + roll() * 0.9 };
      if (lands.some((l) => angle(l, p) < l.r * 1.25 + 6) || isles.some((l) => angle(l, p) < 14)) continue;
      isles.push(p);
    }
    // A landmass is a chain of lobes, so that bays and capes appear.
    const lobes = lands.flatMap((l, i) =>
      Array.from({ length: i ? 5 : 3 }, (_, k) => {
        const turn = roll() * 2 * Math.PI, off = k ? l.r * (0.42 + roll() * 0.3) : 0;
        const lat = clamp(l.lat + Math.sin(turn) * off, -66, 68);
        return { lon: l.lon + (Math.cos(turn) * off) / Math.cos(lat * DEG), lat, r: l.r * (k ? 0.42 + roll() * 0.24 : 0.62) };
      }),
    );
    const round = (l) => {
      const [x, y, z] = vec(l.lon, l.lat), size = 2 * Math.sin((l.r * DEG) / 2);
      return { x, y, z, k: 1 / (size * size) };
    };
    const blobs = lobes.map(round), rocks = isles.map(round);
    const [hx, hy, hz] = vec(HOME.lon, HOME.lat);
    const height = new Int16Array(W * H);
    const sins = Array.from({ length: W }, (_, i) => Math.sin(((i + 0.5) / W) * 2 * Math.PI - Math.PI)),
      coss = Array.from({ length: W }, (_, i) => Math.cos(((i + 0.5) / W) * 2 * Math.PI - Math.PI));
    for (let j = 0; j < H; j++) {
      const lat = 90 - ((j + 0.5) / H) * 180, y = Math.sin(lat * DEG), c = Math.cos(lat * DEG);
      for (let i = 0; i < W; i++) {
        const x = c * sins[i], z = c * coss[i];
        let body = -1.2;
        const near = (x - hx) ** 2 + (y - hy) ** 2 + (z - hz) ** 2;
        const bend = near < 0.01 ? 0 : 0.2 * step(0.01, 0.06, near);
        const wx = x + (noise(x * 3.1, y * 3.1 + 7, z * 3.1, seed + 11) - 0.5) * bend,
          wy = y + (noise(x * 3.1 + 5, y * 3.1, z * 3.1, seed + 12) - 0.5) * bend,
          wz = z + (noise(x * 3.1, y * 3.1, z * 3.1 + 3, seed + 13) - 0.5) * bend;
        for (const b of blobs) {
          const d = ((wx - b.x) ** 2 + (wy - b.y) ** 2 + (wz - b.z) ** 2) * b.k;
          if (d < 4) body = Math.max(body, 1 - d);
        }
        const rough = noise(x * 5 + 40, y * 5, z * 5, seed) * 0.52 + noise(x * 11, y * 11 + 9, z * 11, seed + 1) * 0.29 +
          noise(x * 24, y * 24, z * 24 + 5, seed + 2) * 0.13 + noise(x * 52, y * 52, z * 52, seed + 3) * 0.06;
        const hearth = Math.max(0, 1 - near / 0.006);
        // Beyond the end of every landmass lies a shelf, then the deep sea.
        let v = body * 0.72 + (rough - 0.5) * 1.55 - 0.16 + hearth * 0.55 - step(66, 80, Math.abs(lat)) * 0.4;
        for (const b of rocks) {
          const d = ((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) * b.k;
          if (d < 2.5) v = Math.max(v, (1 - d) * 0.42 + (rough - 0.5) * 0.7);
        }
        let m;
        if (v > 0) {
          const ridge = 1 - Math.abs(noise(x * 7 + 3, y * 7, z * 7, seed + 4) * 2 - 1);
          const peak = Math.max(0, ridge - 0.76) * 4 * step(0.06, 0.34, v) * (1 - hearth);
          m = 8 + v * 620 + peak * 3900 * (0.5 + noise(x * 30, y * 30, z * 30, seed + 5));
        } else m = -12 + v * 900 - step(0.22, 0.75, -v) * 3900 * (0.7 + 0.6 * noise(x * 9, y * 9, z * 9, seed + 6));
        height[j * W + i] = Math.round(clamp(m, -8000, 6500));
      }
    }
    const world = { version: VERSION, seed, height, lands, isles };
    const cell = (lon, lat) => {
      const i = Math.floor(((wrap(lon) + 180) / 360) * W) % W, j = clamp(Math.floor(((90 - lat) / 180) * H), 0, H - 1);
      return j * W + i;
    };
    const spot = (n) => ({ lon: (((n % W) + 0.5) / W) * 360 - 180, lat: 90 - ((Math.floor(n / W) + 0.5) / H) * 180 });
    // Between the samples the ground is a smooth sheet, also for the picture.
    world.at = (p) => {
      const x = ((wrap(p.lon) + 180) / 360) * W - 0.5, y = clamp(((90 - p.lat) / 180) * H - 0.5, 0, H - 1.001);
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
      const h = (a, b) => height[b * W + ((a + W) % W)];
      return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
    };
    const around = (n) => {
      const i = n % W, j = (n - i) / W;
      return [j * W + ((i + 1) % W), j * W + ((i + W - 1) % W), ...(j ? [n - W] : []), ...(j < H - 1 ? [n + W] : [])];
    };
    // Number the landmasses.
    const mass = new Int16Array(W * H).fill(-1);
    let masses = 0;
    const sizes = [];
    for (let n = 0; n < W * H; n++) {
      if (height[n] <= 0 || mass[n] >= 0) continue;
      const stack = [n];
      let size = 0;
      mass[n] = masses;
      while (stack.length) {
        const c = stack.pop();
        size++;
        for (const q of around(c)) if (height[q] > 0 && mass[q] < 0) {
          mass[q] = masses;
          stack.push(q);
        }
      }
      sizes[masses++] = size;
    }
    world.mass = (p) => mass[cell(p.lon, p.lat)];
    // The one sea that touches every coast. Lakes and inland basins do not count.
    const ocean = new Uint8Array(W * H);
    {
      const from = cell(HOME.lon + 180, -72), stack = [from];
      ocean[from] = 1;
      while (stack.length) for (const q of around(stack.pop())) if (!ocean[q] && height[q] <= 0) (ocean[q] = 1), stack.push(q);
    }
    // Steps to the open sea, up to twelve cells inland.
    const shore = new Uint8Array(W * H).fill(99);
    let edge = [];
    for (let n = 0; n < W * H; n++) if (ocean[n]) shore[n] = 0;
    for (let n = 0; n < W * H; n++) if (shore[n] && around(n).some((q) => !shore[q])) edge.push(n), (shore[n] = 1);
    for (let d = 2; d < 13; d++) {
      const next = [];
      for (const n of edge) for (const q of around(n)) if (shore[q] === 99) (shore[q] = d), next.push(q);
      edge = next;
    }
    world.shore = (p) => shore[cell(p.lon, p.lat)];
    const beaches = [];
    for (let n = 0; n < W * H; n++) if (shore[n] === 1 && around(n).some((q) => ocean[q])) beaches.push({ ...spot(n), n });
    // Where a cable could come ashore nearest to a point, or null inland.
    world.beach = (p, reach = 0.8) => {
      let best = null, near = reach;
      for (const b of beaches) {
        if (Math.abs(b.lat - p.lat) > near) continue;
        const d = angle(b, p);
        if (d < near) (near = d), (best = b);
      }
      return best && { lon: best.lon, lat: best.lat };
    };
    // Up to three separate landing places for one town.
    const shores = new Map();
    world.landings = (t) => {
      const key = t.lon + "," + t.lat;
      if (shores.has(key)) return shores.get(key);
      const list = beaches.filter((b) => Math.abs(b.lat - t.lat) < 6 && mass[b.n] === t.mass).map((b) => ({ lon: b.lon, lat: b.lat, d: angle(b, t) }))
        .filter((b) => b.d < 6).sort((a, b) => a.d - b.d);
      const out = [];
      for (const b of list) if (out.length < 3 && out.every((o) => angle(o, b) > 1.6)) out.push(Object.freeze(b));
      shores.set(key, Object.freeze(out));
      return out;
    };
    world.fertile = (p) => {
      const [x, y, z] = vec(p.lon, p.lat);
      return noise(x * 13, y * 13, z * 13, seed + 8);
    };

    // Two countries can share a landmass. The line between them wanders.
    const split = lands.map((l, i) => ({ turn: roll() * 2 * Math.PI, two: i < 3, base: [0, 2, 4, 6, 7][i] }));
    const halves = (i, p) => {
      const l = lands[i], x = wrap(p.lon - l.lon) * Math.cos(l.lat * DEG), y = p.lat - l.lat, t = split[i].turn;
      const [a, b, c] = vec(p.lon, p.lat);
      return x * Math.cos(t) + y * Math.sin(t) + (noise(a * 9, b * 9, c * 9, seed + 7) - 0.5) * 9 - (i ? 0 : 0);
    };
    // Home always lies well inside its own half.
    let lean = halves(0, HOME);
    world.border = (i, p) => (split[i].two ? halves(i, p) - (i ? 0 : lean > 0 ? lean - 5.5 : lean + 5.5) : null);
    const side = (i, p) => (split[i].two && world.border(i, p) > 0 !== (i ? true : lean > 0) ? 1 : 0);
    world.country = (p) => {
      let best = 0, near = Infinity;
      lands.forEach((l, i) => {
        const d = angle(l, p) / l.r;
        if (d < near) (near = d), (best = i);
      });
      return near < 1.5 ? split[best].base + side(best, p) : 0;
    };

    // ---- towns
    const towns = [], names = [...TOWNS];
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    const candidates = [];
    for (let j = 60; j < H - 90; j += 2)
      for (let i = (j / 2) % 2; i < W; i += 2) {
        const n = j * W + i, m = height[n];
        if (m < 6 || m > 1300 || sizes[mass[n]] < 60) continue;
        const p = spot(n);
        candidates.push({ ...p, n, m, score: world.fertile(p) * 1.5 + (shore[n] < 5 ? 0.7 : shore[n] < 12 ? 0.35 : 0) - m / 900 + hash(i, j, 3, seed) * 0.35 });
      }
    candidates.sort((a, b) => b.score - a.score || a.n - b.n);
    // Where the line would leave the neighbour nothing but sea, turn it.
    for (let k = 0; k < 4 && !candidates.some((c) => angle(lands[0], c) < lands[0].r * 1.4 && world.country(c) === 1); k++) {
      split[0].turn += Math.PI / 2;
      lean = halves(0, HOME);
    }
    const homeMass = mass[cell(HOME.lon, HOME.lat)];
    const put = (p, country, households, extra = {}) => {
      const n = cell(p.lon, p.lat);
      const t = {
        id: towns.length, name: extra.name || names.pop(), lon: p.lon, lat: p.lat, country, households,
        mass: mass[n], coast: shore[n] < 6, elevation: height[n], village: false, ...extra,
      };
      towns.push(t);
      return t;
    };
    const choose = (test, gap) => {
      const p = candidates.find((c) => test(c) && towns.every((t) => angle(t, c) > gap));
      return p || null;
    };
    const portions = (total, n) => {
      const raw = Array.from({ length: n }, (_, i) => 1 / (i + 1.35) ** 1.05 * (0.85 + roll() * 0.3)), sum = raw.reduce((a, b) => a + b);
      const list = raw.map((v) => Math.max(64, Math.floor((v / sum) * total / 32) * 32)).sort((a, b) => b - a);
      list[0] += total - list.reduce((a, b) => a + b);
      return list;
    };
    put(HOME, 0, HOME_TOWNS[0], { name: "はじまりの町" });
    // The nearest town is always a short walk over land.
    const mine = (c) => mass[c.n] === homeMass && world.country(c) === 0;
    for (let i = 1; i < HOME_TOWNS.length; i++) {
      const reach = [0, 3.4, 5, 7, 9.5, 13][i];
      let p = null;
      for (let gap = 2.1; !p && gap > 0.8; gap -= 0.25)
        p = choose((c) => mine(c) && angle(HOME, c) < reach && (i < 5 || shore[c.n] < 6), gap) || (i === 5 && gap < 1.2 ? choose(mine, gap) : null);
      if (p) put(p, 0, HOME_TOWNS[i]);
      else towns[towns.length - 1].households += HOME_TOWNS[i];
    }
    const shares = [...SHARES];
    // Each landmass keeps a similar weight, which country is large varies.
    for (let i = shares.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [shares[i], shares[j]] = [shares[j], shares[i]];
    }
    for (let country = 1; country < 8; country++) {
      const land = split.findLastIndex((v) => v.base <= country), n = country === 1 ? 5 : [6, 5, 7, 5, 6, 4][country - 2];
      const list = portions(country === 1 ? NEIGHBOUR : shares[country - 2], n);
      const inside = (c) => angle(lands[land], c) < lands[land].r * 1.4 && world.country(c) === country;
      let main = null;
      const placed = [];
      for (const households of list) {
        let p = null;
        // The first town is the port through which the world arrives.
        for (let gap = 6; !p && gap > 0.9; gap -= 0.5)
          p = choose((c) => inside(c) && (main ? mass[c.n] === main.mass : shore[c.n] < 6 && sizes[mass[c.n]] > 1500), gap);
        if (!p) {
          (main || towns[0]).households += households;
          continue;
        }
        const t = put(p, country, households);
        placed.push(t);
        main ||= t;
      }
    }
    const used = new Set(towns.map((t) => t.mass));
    isles.forEach((l, i) => {
      const p = choose((c) => angle(l, c) < l.r * 2.4 && !used.has(mass[c.n]), 1) ||
        candidates.find((c) => angle(l, c) < l.r * 2.4 && towns.every((t) => angle(t, c) > 0.8));
      // An island too small for the coarse search still has one highest point.
      const q = p || { lon: l.lon, lat: l.lat };
      if (!p) for (const n of [cell(l.lon, l.lat), ...around(cell(l.lon, l.lat))]) height[n] = Math.max(height[n], 24), (mass[n] = masses);
      put(q, 0, ISLANDS[i], { name: VILLAGES[i], village: true, coast: true });
      masses++;
    });
    // One village sits high in the mountains, where a cable costs a fortune.
    const high = [];
    for (let n = 0; n < W * H; n += 3) if (height[n] > 1500 && height[n] < 3800 && mass[n] === homeMass) high.push({ ...spot(n), n, m: height[n] });
    const peak = high.filter((c) => towns.every((t) => angle(t, c) > 1.3)).sort((a, b) => b.m - a.m || a.n - b.n)[0];
    if (peak) put(peak, 0, ISLANDS[5], { name: VILLAGES[5], village: true, valley: true });
    const missing = HOUSEHOLDS - towns.reduce((a, t) => a + t.households, 0);
    if (missing) towns.filter((t) => !t.village).sort((a, b) => b.households - a.households)[0].households += missing;

    const countries = COUNTRIES.map((name, id) => {
      const list = towns.filter((t) => t.country === id && !t.village);
      const capital = list.reduce((a, b) => (b.households > a.households ? b : a), list[0]);
      const port = id ? (capital?.coast ? capital : list.find((t) => t.coast) || capital) : capital;
      return { id, name, towns: list.map((t) => t.id), capital: capital.id, port: port.id, zone: clamp(Math.round(capital.lon / 15), -11, 12) };
    });
    countries[0].zone = Math.round(HOME.lon / 15);
    for (const t of towns) t.zone = t.village && !t.valley ? clamp(Math.round(t.lon / 15), -11, 12) : countries[t.country].zone;
    world.towns = towns;
    world.countries = countries;
    // Networks meet in the largest city of the home country and of three more.
    world.exchanges = [0, 2, 4, 6].map((c) => countries[c].capital);

    // ---- rivers run downhill from the mountains to the coast
    const rivers = [];
    const springs = [];
    for (let j = 40; j < H - 60; j += 9)
      for (let i = 0; i < W; i += 9) {
        const n = j * W + i;
        if (height[n] > 620 && shore[n] > 5) springs.push({ n, k: hash(i, j, 11, seed) });
      }
    springs.sort((a, b) => a.k - b.k || a.n - b.n);
    const wet = new Set();
    for (const s of springs) {
      if (rivers.length >= 64) break;
      const line = [s.n], seen = new Set(line);
      let n = s.n, ended = false;
      while (line.length < 90) {
        // A river cuts through a small rise when it has no way down.
        let best = -1, low = Infinity;
        for (const q of around(n)) {
          const v = Math.max(height[q], 0) + shore[q] * 26 + hash(q, 1, 1, seed) * 30;
          if (!seen.has(q) && v < low) (low = v), (best = q);
        }
        if (best < 0) break;
        n = best;
        seen.add(n);
        line.push(n);
        if (height[n] <= 0 || wet.has(n)) {
          ended = true;
          break;
        }
      }
      if (!ended || line.length < 8) continue;
      line.forEach((v) => wet.add(v));
      const pts = line.filter((_, i) => i % 2 === 0 || i === line.length - 1).map(spot);
      if (towns.some((t) => pts.some((p) => angle(p, t) < 0.35))) continue;
      rivers.push(pts);
    }
    world.rivers = rivers;

    // ---- the sea: earthquakes along two long arcs, fishing over the shelf
    const plates = [roll() * 90, roll() * 90];
    world.quake = (p) => {
      const [x, y, z] = vec(p.lon, p.lat);
      const bend = noise(x * 2.2 + plates[0], y * 2.2, z * 2.2, seed + 9);
      return Math.abs(bend - 0.5) < 0.028;
    };
    world.fishing = (p) => {
      const m = world.at(p), [x, y, z] = vec(p.lon, p.lat);
      return m < 0 && m > -900 && noise(x * 8, y * 8, z * 8 + plates[1], seed + 10) > 0.5;
    };
    world.slope = (p) => {
      const d = 0.4, e = d / Math.max(0.2, Math.cos(p.lat * DEG));
      return Math.hypot(world.at({ lon: p.lon + e, lat: p.lat }) - world.at({ lon: p.lon - e, lat: p.lat }), world.at({ lon: p.lon, lat: p.lat + d }) - world.at({ lon: p.lon, lat: p.lat - d })) / (2 * d * KM * 10);
    };
    world.cell = cell;
    world.spot = spot;

    // ---- a search over coarse squares, shared by ships and cables at sea and
    // by the lines that look for a pass through the mountains
    const GX = 512, GY = 256;
    // Water this shallow still carries a causeway.
    const SHOAL = -6;
    const ground = new Float32Array(GX * GY), wetland = new Uint8Array(GX * GY);
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++) {
        let dry = 0, sum = 0;
        for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
          const m = height[(j * 2 + b) * W + i * 2 + a];
          sum += m;
          dry += m > SHOAL ? 1 : 0;
        }
        ground[j * GX + i] = sum / 4;
        wetland[j * GX + i] = dry;
      }
    const centre = (n) => ({ lon: (((n % GX) + 0.5) / GX) * 360 - 180, lat: 90 - ((Math.floor(n / GX) + 0.5) / GY) * 180 });
    const square = (p) => clamp(Math.floor(((90 - p.lat) / 180) * GY), 0, GY - 1) * GX + (Math.floor(((wrap(p.lon) + 180) / 360) * GX) % GX);
    // Tables for the search: where each square lies, and how far its eight
    // neighbours are, which depends on the row alone.
    const at3 = new Float64Array(GX * GY * 3), reach = new Float64Array(GY * 9);
    for (let n = 0; n < GX * GY; n++) {
      const c = centre(n), v = vec(c.lon, c.lat);
      at3[n * 3] = v[0], at3[n * 3 + 1] = v[1], at3[n * 3 + 2] = v[2];
    }
    for (let j = 1; j < GY - 1; j++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) reach[j * 9 + (b + 1) * 3 + a + 1] = km(centre(j * GX + 5), centre((j + b) * GX + 5 + a));
    const cost = new Float64Array(GX * GY), came = new Int32Array(GX * GY), done = new Uint8Array(GX * GY);
    function search(from, to, price, shut) {
      const start = square(from), goal = square(to), g = goal * 3;
      // Both ends stand on a beach, whose square may be mostly land.
      const near = (n, c) => Math.abs(((n % GX) - (c % GX) + GX * 1.5) % GX - GX / 2) <= 1 && Math.abs(Math.floor(n / GX) - Math.floor(c / GX)) <= 1;
      const toll = (n) => {
        const k = price(n);
        return k === Infinity && (near(n, start) || near(n, goal)) ? 3 : k;
      };
      cost.fill(Infinity), came.fill(-1), done.fill(0);
      cost[start] = 0;
      const rank = [0], heap = [start];
      const before = (r, n, i) => r < rank[i] || (r === rank[i] && n < heap[i]);
      const push = (r, n) => {
        let i = heap.push(n) - 1;
        rank.push(r);
        while (i) {
          const p = (i - 1) >> 1;
          if (!before(r, n, p)) break;
          (heap[i] = heap[p]), (rank[i] = rank[p]);
          i = p;
        }
        (heap[i] = n), (rank[i] = r);
      };
      const pop = () => {
        const top = heap[0], n = heap.pop(), r = rank.pop(), size = heap.length;
        if (size) {
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= size) break;
            if (c + 1 < size && before(rank[c + 1], heap[c + 1], c)) c++;
            if (r < rank[c] || (r === rank[c] && n <= heap[c])) break;
            (heap[i] = heap[c]), (rank[i] = rank[c]);
            i = c;
          }
          (heap[i] = n), (rank[i] = r);
        }
        return top;
      };
      while (heap.length) {
        const n = pop();
        if (n === goal) break;
        if (done[n]) continue;
        done[n] = 1;
        const i = n % GX, j = (n - i) / GX;
        for (let b = -1; b < 2; b++)
          for (let a = -1; a < 2; a++) {
            if ((!a && !b) || j + b < 6 || j + b > GY - 7) continue;
            const side = (i + a + GX) % GX, q = (j + b) * GX + side;
            if (done[q] || (shut.size && shut.has(n * GX * GY + q))) continue;
            const k = toll(q);
            if (k === Infinity) continue;
            // No squeezing diagonally between two corners of land.
            if (a && b && (toll(j * GX + side) === Infinity || toll((j + b) * GX + i) === Infinity)) continue;
            const v = cost[n] + reach[j * 9 + (b + 1) * 3 + a + 1] * k;
            if (v < cost[q]) {
              cost[q] = v;
              came[q] = n;
              const dot = at3[q * 3] * at3[g] + at3[q * 3 + 1] * at3[g + 1] + at3[q * 3 + 2] * at3[g + 2];
              push(v + (Math.acos(dot > 1 ? 1 : dot < -1 ? -1 : dot) / DEG) * KM * 0.98, q);
            }
          }
      }
      if (came[goal] < 0 && start !== goal) return null;
      const out = [];
      for (let n = came[goal]; n >= 0 && n !== start; n = came[n]) out.push(centre(n));
      return out.reverse();
    }
    // The squares are coarse. A step that turns out to be blocked is closed
    // and the search goes round it, so that a course found is always valid.
    function course(a, b, price, clear) {
      const shut = new Set();
      for (let tries = 0; tries < 24; tries++) {
        const way = search(a, b, price, shut);
        if (!way) return null;
        const points = [a, ...way, b], squares = [square(a), ...way.map(square), square(b)];
        let blocked = false;
        for (let i = 1; i < points.length; i++) {
          if (clear(points[i - 1], points[i])) continue;
          blocked = true;
          shut.add(squares[i - 1] * GX * GY + squares[i]);
        }
        if (!blocked) return points;
        if (squares.length < 3) return null;
      }
      return null;
    }
    // Land that a line can follow from end to end. A narrow neck may belong to
    // one landmass on the map and still be two for whoever digs.
    const solid = new Int32Array(GX * GY).fill(-1), extent = [];
    for (let n = 0; n < GX * GY; n++) {
      if (wetland[n] < 4 || solid[n] >= 0) continue;
      const id = extent.length, list = [n];
      solid[n] = id;
      for (const c of list) {
        const i = c % GX, j = (c - i) / GX;
        for (const q of [j * GX + ((i + 1) % GX), j * GX + ((i + GX - 1) % GX), c - GX, c + GX]) if (q >= 6 * GX && q < (GY - 6) * GX && wetland[q] === 4 && solid[q] < 0) (solid[q] = id), list.push(q);
      }
      extent.push(list.length);
    }
    for (const t of towns) {
      const c = square(t), i = c % GX, near = [];
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (solid[c + b * GX - i + ((i + a + GX) % GX)] >= 0) near.push(solid[c + b * GX - i + ((i + a + GX) % GX)]);
      t.land = near.length ? t.mass + ":" + near.sort((a, b) => extent[b] - extent[a] || a - b)[0] : "i" + t.id;
    }
    // Drop every waypoint that a straight run can do without.
    function relax(points, clear) {
      const out = [points[0]];
      for (let i = 0; i < points.length - 1; ) {
        let j = points.length - 1;
        while (j > i + 1 && !clear(points[i], points[j])) j--;
        out.push(points[j]);
        i = j;
      }
      return out;
    }
    const sample = (points, gap = 0.18) => points.flatMap((p, i) => (i ? arc(points[i - 1], p, gap).slice(1) : [p]));
    world.sample = sample;
    // Land under a cable, ignoring the beaches at both ends.
    world.aground = (points) => {
      const a = points[0], b = points.at(-1);
      return sample(points).find((p) => ashore(p, a, b)) || null;
    };
    const ashore = (p, a, b) => world.at(p) > 0 && km(p, a) > 75 && km(p, b) > 75;
    const lanes = [];
    // What a cable should stay away from, once for every square.
    let danger = null;
    const risky = () => {
      if (danger) return danger;
      danger = new Uint8Array(GX * GY);
      for (let n = 0; n < GX * GY; n++) {
        if (wetland[n] > 3) continue;
        const p = centre(n);
        danger[n] = (world.quake(p) ? 1 : 0) | (world.fishing(p) ? 2 : 0);
      }
      for (const l of lanes) for (const p of l) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) danger[clamp(square(p) + a + b * GX, 0, GX * GY - 1)] |= 4;
      return danger;
    };
    // For drawing: one byte for every square, 1 quake, 2 fishing, 4 freighters.
    world.danger = () => ({ width: GX, height: GY, data: risky() });
    // The ground never moves, so a course once found stays good.
    const known = new Map();
    const once = (find) => (a, b, avoid = false) => {
      const key = [find.name, a.lon, a.lat, b.lon, b.lat, avoid].join();
      if (!known.has(key)) {
        if (known.size > 600) known.delete(known.keys().next().value);
        known.set(key, find(a, b, avoid));
      }
      return known.get(key)?.map(({ lon, lat }) => ({ lon, lat })) || null;
    };
    world.seaRoute = once(function sea(a, b, avoid) {
      const price = (most) => (n) => (wetland[n] > most ? Infinity : 1 + (wetland[n] ? 5 : 0) + (avoid ? [0, 1.6, 0.7, 1.9][risky()[n] & 3] + (risky()[n] & 4 ? 0.5 : 0) : 0));
      // Only the beaches at the two ends may lie under the cable.
      const wet = (p, q) => !arc(p, q, 0.18).some((v) => ashore(v, a, b));
      const way = course(a, b, price(0), wet) || course(a, b, price(2), wet);
      if (!way) return null;
      return relax(way, (p, q) => wet(p, q) && (!avoid || !arc(p, q, 0.8).slice(1, -1).some((v) => world.quake(v))));
    });
    const wild = (m) => (m > 2200 ? 7 : m > 1300 ? 4 : m > 700 ? 2 : 1);
    world.wild = wild;
    world.dry = (points) => sample(points, 0.12).every((p) => world.at(p) > SHOAL - 0.01);
    // A narrow causeway can disappear at the resolution of the route grid.
    // Trace the original four-connected height samples in this case. This
    // also keeps existing landing stations usable after reopening a survey.
    function coastalPath(a, b) {
      const first = cell(a.lon, a.lat), last = cell(b.lon, b.lat);
      if (mass[first] < 0 || mass[first] !== mass[last]) return null;
      const from = new Map([[first, -1]]), front = [first];
      for (const n of front) {
        if (from.has(last)) break;
        for (const q of around(n)) if (height[q] > 0 && !from.has(q)) {
          from.set(q, n);
          front.push(q);
        }
      }
      if (!from.has(last)) return null;
      const points = [b];
      for (let n = last; n !== -1; n = from.get(n)) points.push(spot(n));
      points.push(a);
      points.reverse();
      return world.dry(points) ? points : null;
    }
    world.landRoute = once(function land(a, b) {
      if (mass[cell(a.lon, a.lat)] !== mass[cell(b.lon, b.lat)]) return null;
      let way = course(a, b, (n) => (wetland[n] < 4 ? Infinity : wild(ground[n])), (p, q) => world.dry([p, q]));
      const work = (list) => {
        const line = sample(list, 0.15);
        return line.reduce((sum, p, i) => (i ? sum + km(line[i - 1], p) * wild(world.at(p)) : 0), 0);
      };
      const straight = [a, b];
      if (!way) {
        if (world.dry(straight)) return straight;
        way = coastalPath(a, b);
        if (!way) return null;
      }
      const bent = relax(way, (p, q) => world.dry([p, q]) && work([p, q]) <= km(p, q) * 1.35);
      return world.dry(straight) && work(straight) <= work(bent) * 1.02 ? straight : bent;
    });
    // Freighters between the large ports, where anchors are dropped.
    const ports = countries.map((c) => world.landings(towns[c.port])[0]);
    for (const [i, j] of [[0, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 5]]) {
      if (!ports[i] || !ports[j]) continue;
      const line = world.seaRoute(ports[i], ports[j]);
      if (line) lanes.push(sample(line, 1.5));
    }
    world.lanes = lanes;
    world.lane = (p) => lanes.some((l) => l.some((q) => Math.abs(p.lat - q.lat) < 1.2 && angle(p, q) < 1.2));
    return world;
  }
  // Each latitude band has a fixed, integral number of cells around the
  // planet. The camera only selects cells: it never defines a longitude or
  // a seed. The same tree spans the antimeridian regardless of view.
  const TREE_STEP = 0.085;
  function treeBand(j) {
    const count = Math.max(1, Math.round((360 * Math.cos((j + 0.5) * TREE_STEP * Math.PI / 180)) / TREE_STEP));
    return { count, step: 360 / count };
  }
  function treeAt(i, j, seed, band = treeBand(j)) {
    i = ((i % band.count) + band.count) % band.count;
    const k = hash(i, j, 3, seed);
    if (noise(i / 11, j / 11, 4, seed) + k * 0.4 < 0.72) return null;
    return { lon: wrap((i + k) * band.step), lat: (j + ((k * 13) % 1)) * TREE_STEP, k };
  }
  let last = null;
  const create = (seed) => (last?.seed === seed ? last : (last = build(seed)));
  return { TREE_STEP, treeAt, treeBand, VERSION, W, H, HOUSEHOLDS, HOME, RADIUS, KM, create, build, hash, dice, noise, vec, geo, wrap, angle, km, length, arc };
})();
if (typeof module !== "undefined") module.exports = Earth;
