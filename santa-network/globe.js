"use strict";
// Zooming out past the map climbs through the haze to a winter Earth.
// `rise` is the whole journey: 0 is the town map, about 0.5 is inside the haze,
// 1 is the full sphere. Outlines are simplified by hand from longitude and
// latitude; the sun stands where it really does on the night of the solstice.
const Globe = (() => {
  const LAND = [
    // Africa
    [-17,15,-17,21,-13,27.5,-9.8,31.5,-6,35.8,0,36,10,37.3,11,33.5,15,32.3,20,31,23,32.7,29,31,32.5,31.2,34,28,35.5,24,37.3,20.5,39.5,15.5,43,12,44.5,10.5,51,12,50,8,46,2.5,41,-2,39,-6,40.5,-11,40.5,-15,35,-20,35.5,-24,32.7,-26.5,31,-30,27,-33.8,20,-34.8,18.3,-33,16,-28,14.5,-22.5,12,-17,13.7,-11,12,-5.5,9,-1,9.5,3.8,6,4.3,2,6.2,-4,5.2,-8,4.4,-12.5,7.5,-15,11],
    // Eurasia
    [-9,37,-9.3,43.2,-1.5,43.6,-1.5,46.5,-4.7,48.4,2,51,5,53.2,8.3,54,8,57,10.6,57.6,11,54.3,14,54,18.5,54.7,21,57,24,57.3,23.5,59.3,30,60,22.5,60,21.4,63,25,65.3,22,65.7,17.3,61,18.5,59.7,16,56.3,12.8,55.5,10.8,59,7,58,5,61.5,13,66,19,70,26,71,31,70,41,67,40,64.5,44,66.3,46,68.3,54,68.3,60,69.5,68,68.5,67,72,73,72.5,73,67.5,80,72.5,87,75,100,76.5,104,77.7,113,75.5,113,73.5,128,73,131,71,140,72.5,152,71,162,69.5,171,70,180,69,190,66,183,65,180,62.5,170,60,163.5,59.5,162,56,157,51,156,57,163,61.5,155,59.3,143,59.3,135.5,54.8,141,53,140.3,48.5,135,43.5,130.5,42.3,127.7,39.5,129.4,36,126.5,34.4,126,37.5,122,39.5,118,39,122.3,37,119.5,35,122,31,119.5,25.5,114,22.3,108.5,21.5,106,19,109,13,107,10.4,105,8.7,102,12.5,100.3,13.4,99.5,9.5,103.5,4,104,1.4,101,3,98.5,8.3,98.5,13,97.3,16.8,94.3,16.3,94,19,91.5,22.6,87,21.3,80.3,15.5,80,11.5,77.5,8.1,73.5,16,72.7,21,69,22.3,66.7,25,57,25.6,56.5,27,51,28,48.5,30,48,29.5,51.5,25,54,24.1,56.3,26.2,59.7,22.5,55,17.3,45,12.8,43,13.5,42.5,16.5,39,21.3,35,28,34.3,31.3,36,36.5,30.5,36.5,27,37.5,26.5,40,29,41.1,35,42,41.5,41.5,37.5,45,39,47.2,33.5,46,30.8,46.3,28,43.5,28.5,41.3,24,40.8,22.8,40.3,24,37.9,22,36.6,19.5,41,13.7,45.5,12.3,44.3,18.3,40,16.5,38.2,15.8,40,10.3,43.8,7,43.6,3.2,43,3,41.7,-0.2,39,-2,36.8,-5.5,36.1],
    // North America
    [-168,65.7,-156,71.2,-141,69.7,-128,70,-115,68,-95,68,-94,72,-85,69.5,-81,67.5,-87,64.5,-94,61,-94.5,58.7,-92,57,-82,55,-80,51.3,-78.7,52.5,-77,56.5,-78,62.3,-70,61,-65,59,-61.5,57,-56,52.5,-60,50,-66,50,-70,47,-65,48.8,-64.5,46.3,-61,45.7,-66,43.7,-67,44.7,-70.5,43,-70,41.7,-74,40.5,-76,37,-75.7,35.3,-81,31.7,-80,26.5,-81,25.2,-82.7,28,-84,30,-90,29.3,-97,28,-97.6,22.5,-95.5,18.7,-91,18.6,-90.3,21,-87,21.4,-88.5,16,-83.5,15,-83.5,11,-79.5,9.5,-77.5,8.5,-80,7.3,-83.5,8.5,-86,11.5,-94,16,-101,17.3,-105.5,20.3,-106,23,-112.5,29.5,-114.7,31.6,-110,23,-114,27,-117.2,32.7,-120.6,34.6,-124,40,-124.5,47.8,-128,51,-134,57.5,-140,59.8,-147,61,-152,59.2,-160,55.7,-164,54.7,-158,58.5,-165,61,-161,64.3],
    // South America
    [-77.5,8.5,-71.7,12.2,-62,10.6,-52,5,-50,0,-44,-2.8,-35.3,-5.5,-35,-9,-39,-14,-39.5,-20,-42,-23,-48.5,-26,-49,-29,-53.5,-34,-58.3,-34,-57,-37,-62,-39,-65,-41.5,-66,-45.5,-69,-51,-68.5,-54,-72,-53.5,-75.5,-49,-73.5,-42,-73.5,-37,-71.5,-30,-70.3,-19,-76,-14,-81,-6,-80,-2.5,-78.5,1.5],
    // Australia, Greenland, Antarctica
    [114,-22,113.5,-26,115.7,-32,118,-35,124,-33.7,131.5,-31.5,137.5,-33.5,140,-37.7,146.3,-39,150,-37.4,153,-32,153.2,-26,149,-21,145.7,-16,142.5,-10.8,140.8,-17.5,136,-15.5,136.8,-12.2,131,-12,126,-14,122.3,-18],
    [-73,78.2,-60,82,-35,83.5,-20,81,-20,74,-25,70.5,-40,65.5,-43.5,60,-50,62,-54,68,-55,72,-62,76],
    [-180,-78,-160,-78,-145,-75.5,-120,-73.7,-100,-72.5,-78,-73,-67,-68,-57,-63.5,-62,-70,-60,-75,-35,-78,-15,-72,10,-70,35,-69,55,-66.5,75,-69,90,-66.5,115,-66.7,140,-66.8,160,-70,167,-77],
    // Japan: Honshu, Hokkaido, Kyushu, Shikoku
    [130.9,34,132.7,35.5,136,35.8,137,37.3,139.5,38.5,140,41,141.5,41.3,142,39.5,141,36.5,140.7,35.5,138.8,34.7,136.8,34.4,135.7,33.5,135,34.6],
    [140,41.5,140.3,43.2,141.7,45.4,145,43.7,143.3,42],
    [129.7,33,131,33.9,131.9,33,131.3,31.3,130.3,31.2],
    [132.2,33.5,134.3,34.3,134.5,33.7,133,32.8],
    // Islands
    [142,46,142.3,54,143.5,52,143.5,47],
    [120,23,121.5,25.2,121.7,24,120.8,22],
    [-5.5,50.1,-3,51.5,-5,53,-3,54.5,-5.5,56.5,-4.5,58.5,-2,57.6,0.3,53,1.6,52.6,1,51],
    [-10,52,-9,54.2,-6.5,55.2,-6,52.2],
    [-24,65.5,-18,66.3,-14,65,-18.5,63.5,-22.5,64],
    [44,-20,44.5,-16,49.3,-12,50.3,-15.5,47,-25,44,-25],
    [172.8,-34.5,175.7,-36.8,178.3,-37.8,176,-41,174.6,-39],
    [172.8,-40.6,174.2,-41.8,171,-44.5,168.5,-46.6,166.5,-46],
    [95.3,5.5,99.7,2.8,104,-2,105.7,-5.8,101,-2.8],
    [105.3,-6.5,110.8,-6.5,114.4,-7.8,114,-8.6,108,-7.7],
    [109,1.5,113,3.2,117,7,119,5,117.5,0.8,116,-4,111,-3],
    [119.5,-5.5,120,0.8,125,1.5,121.3,0.4,121.5,-1.5,122.8,-4.5,121,-2.8],
    [131,-0.8,135,-3.3,141,-2.6,147.5,-6,150.5,-10.5,144,-7.8,138.5,-8.2,134,-4],
    [120.3,16,120.7,18.5,122.2,18.4,121.6,16,124,12.6,120.7,13.8],
    [122,7,125.4,9.7,126.4,7.5,125.4,5.7],
    [79.8,8,80.3,9.7,81.8,7.5,80.5,6],
    [-84.8,22,-80,23,-74.3,20.2,-77.5,19.9],
    [-74,18.4,-73,19.9,-68.5,18.6],
    [-59,47.7,-55.7,51.5,-53,47],
    [-88,73.5,-78,73.5,-62,66.5,-66,62.2,-73,65,-74,68,-85,70],
    [-117,71,-107,73,-102,69,-115,69],
    [-90,77,-90,81,-66,82.8,-78,77],
    [52,71,56,75,68,76.8,57,71],
    [11,79,17,80,27,80,17,76.6],
    [144.8,-41,148.2,-41,147,-43.6],
  ];
  const CASPIAN = [47,45.5,51,47,53,45,51,43,53,40,54,37,50,37.3,49,41,47.5,43];
  // Longitude, latitude of large cities, lit on the night side.
  const CITIES = [139.7,35.7,135.5,34.7,130.4,33.6,141.3,43.1,127,37.5,116.4,39.9,121.5,31.2,114.2,22.3,121.5,25,121,14.6,106.8,-6.2,103.8,1.3,100.5,13.7,106.7,10.8,77.2,28.6,72.9,19.1,88.4,22.6,80.3,13.1,67,24.9,55.3,25.2,46.7,24.7,51.4,35.7,44.4,33.3,29,41,31.2,30,37.6,55.8,30.3,59.9,30.5,50.5,21,52.2,13.4,52.5,2.3,48.9,-0.1,51.5,4.9,52.4,12.5,41.9,-3.7,40.4,-9.1,38.7,18.1,59.3,10.8,59.9,24.9,60.2,16.4,48.2,23.7,38,3.4,6.5,36.8,-1.3,28,-26.2,18.4,-33.9,-17.4,14.7,-7.6,33.6,39.3,-6.8,82.9,55,92.9,56,104.3,52.3,131.9,43.1,151.2,-33.9,145,-37.8,153,-27.5,115.9,-32,174.8,-36.8,-74,40.7,-71,42.4,-77,38.9,-84.4,33.7,-80.2,25.8,-87.6,41.9,-95.4,29.8,-96.8,32.8,-104.9,39.7,-112,33.4,-118.2,34,-122.4,37.8,-122.3,47.6,-79.4,43.7,-73.6,45.5,-123.1,49.3,-99.1,19.4,-82.4,23.1,-74.1,4.7,-77,-12,-70.7,-33.5,-58.4,-34.6,-46.6,-23.5,-43.2,-22.9,-38.5,-3.7,-149.9,61.2,-157.9,21.3];
  // Where the real undersea cables run, very roughly.
  const CABLES = [
    [139.9,35, 180,44, -150,46, -124,43], [139.9,35, 170,27, -157.9,21.3, -118.2,34],
    [139.9,35, 125,24, 114.2,22.3, 109,9, 103.8,1.3], [103.8,1.3, 95,6, 80,5.5, 60,12, 44,12, 38,20, 32.5,30, 20,34.5, 5.4,43.3],
    [-5.5,50, -30,47, -55,43, -74,40.5], [-9.1,38.7, -25,15, -33,0, -38.5,-3.7], [151.5,-33.9, 172,-34, -160,-12, -157.9,21.3],
    [103.8,1.3, 106.5,-6, 112,-20, 115.7,-32], [-80.2,25.8, -70,20, -52,8, -38.5,-3.7], [-9.1,38.7, -19,14, 2,3, 9,-15, 18.4,-33.9],
  ];
  const TOWNS = [[141.6, 43.1], [138.1, 36.3], [130.8, 32.2]];
  const HOME = { lon: 137, lat: 33 };
  const HAZE = 0.5;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = $("globe"),
    ctx = canvas.getContext("2d"),
    frost = $("frost"),
    caption = $("orbit");
  const rad = Math.PI / 180;
  const vec = (lon, lat) => {
    const c = Math.cos(lat * rad);
    return [c * Math.sin(lon * rad), Math.sin(lat * rad), c * Math.cos(lon * rad)];
  };
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => {
    const k = clamp((v - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  // Points close enough together that an outline bends with the sphere.
  const trace = (flat, closed, gap) => {
    const out = [];
    for (let i = 0; i < flat.length - (closed ? 0 : 2); i += 2) {
      const x = flat[i], y = flat[i + 1];
      let u = flat[(i + 2) % flat.length];
      const v = flat[(i + 3) % flat.length];
      if (u - x > 180) u -= 360;
      else if (x - u > 180) u += 360;
      const wide = Math.hypot((u - x) * Math.cos(y * rad), v - y);
      const steps = Math.max(1, Math.ceil(wide / gap));
      for (let k = 0; k < steps; k++) out.push(vec(mix(x, u, k / steps), mix(y, v, k / steps)));
    }
    if (!closed) out.push(vec(flat.at(-2), flat.at(-1)));
    return out;
  };
  // A cable bends smoothly through its waypoints and stays on the surface.
  const curve = (flat) => {
    const p = [];
    for (let i = 0; i < flat.length; i += 2) p.push(vec(flat[i], flat[i + 1]));
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
      for (let k = 0; k < 24; k++) {
        const t = k / 24;
        const v = [0, 1, 2].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3));
        const l = Math.hypot(...v);
        out.push(v.map((n) => n / l));
      }
    }
    return [...out, p.at(-1)];
  };
  const inside = (flat, x, y) => {
    let hit = false;
    for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
      const a = flat[i], b = flat[i + 1], c = flat[j], d = flat[j + 1];
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
    }
    return hit;
  };
  let shapes = null;
  const prepare = () => {
    if (shapes) return shapes;
    const ring = (lat) => Array.from({ length: 120 }, (_, i) => vec(i * 3, lat));
    const trees = [];
    for (let lat = 47; lat < 68; lat += 6)
      for (let lon = -166; lon < 180; lon += 9 + ((lat * 7) % 4)) {
        const x = lon + ((lat * 13 + lon * 5) % 5), y = lat + ((lon * 3) % 4);
        if (LAND.slice(1, 3).some((l) => inside(l, x, y))) trees.push(vec(x, y));
      }
    const pairs = (flat) => flat.reduce((a, v, i) => (i % 2 ? a : [...a, vec(v, flat[i + 1])]), []);
    return (shapes = {
      land: LAND.map((l) => trace(l, true, 2.4)),
      lake: trace(CASPIAN, true, 3),
      ice: ring(76),
      trees, cities: pairs(CITIES), towns: TOWNS.map((t) => vec(...t)),
      cables: CABLES.map(curve),
    });
  };
  let rise = 0, goal = null, lon = HOME.lon, lat = HOME.lat, spin = 0,
    last = 0, frame = 0, idle = 0, heading = 0, hold = null, flakes = [], shade = null, shadeKey = "", thaw = null, thawKey = "";
  const held = new Map();

  const radius = () => {
    const full = Math.min(board.w * 0.43, (board.h - (board.h < 520 ? 96 : 230)) / 2);
    return Math.max(90, full) * Math.pow(6.5, 1 - smooth(HAZE - 0.08, 1, rise));
  };
  const middle = () => ({ x: board.w / 2, y: board.h * (board.h < 520 ? 0.5 : 0.485) });
  const sun = () => {
    // 18:00 in Japan is 09:00 UTC. The night of play runs until 06:00.
    const hours = 9 + (s.sandbox ? (s.time / 25) % 24 : clamp((game.clock / Network.NIGHT) * 12, 0, 12));
    return vec((12 - hours) * 15, -23.4);
  };
  function view() {
    const near = smooth(1, 0.62, rise);
    const a = mix(lon, HOME.lon + 360 * Math.round((lon - HOME.lon) / 360), near) * rad,
      b = mix(lat, HOME.lat + 3, near) * rad;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const turn = ([x, y, z]) => {
      const u = x * ca - z * sa, w = x * sa + z * ca;
      return [u, y * cb - w * sb, y * sb + w * cb];
    };
    turn.tilt = [cb, sb];
    return turn;
  }
  function outline(path, points, turn, r, c) {
    const seen = points.map(turn);
    if (seen.every((p) => p[2] < 0)) return;
    seen.forEach(([x, y, z], i) => {
      if (z < 0) {
        const d = Math.hypot(x, y) || 1;
        x /= d;
        y /= d;
      }
      path[i ? "lineTo" : "moveTo"](c.x + x * r, c.y - y * r);
    });
    path.closePath();
  }
  // December: snow lies over the north and Antarctica, and the ground greens
  // towards the equator and the southern summer.
  function thawMap([cb, sb]) {
    const key = cb.toFixed(2) + sb.toFixed(2);
    if (key === thawKey) return thaw;
    thawKey = key;
    const n = 80;
    thaw ||= Object.assign(document.createElement("canvas"), { width: n, height: n });
    const g = thaw.getContext("2d"), img = g.createImageData(n, n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const at = Math.asin(clamp(y * cb + z * sb, -1, 1)) / rad, k = (j * n + i) * 4;
        img.data[k] = 188; img.data[k + 1] = 219; img.data[k + 2] = 203;
        img.data[k + 3] = 235 * (at > 0 ? 1 - smooth(16, 45, at) : 1 - smooth(-50, -64, at));
      }
    g.putImageData(img, 0, 0);
    return thaw;
  }
  function shadeMap(light) {
    const key = light.map((v) => v.toFixed(2)).join();
    if (key === shadeKey) return shade;
    shadeKey = key;
    const n = 96;
    shade ||= Object.assign(document.createElement("canvas"), { width: n, height: n });
    const g = shade.getContext("2d"), img = g.createImageData(n, n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let x = ((i + 0.5) / n) * 2 - 1, y = 1 - ((j + 0.5) / n) * 2;
        const d = Math.hypot(x, y);
        if (d > 1) { x /= d; y /= d; }
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const lit = x * light[0] + y * light[1] + z * light[2];
        const night = 1 - smooth(-0.24, 0.12, lit), k = (j * n + i) * 4;
        img.data[k] = 24; img.data[k + 1] = 42; img.data[k + 2] = 92;
        img.data[k + 3] = 255 * (night * 0.52 + (1 - z) ** 3 * 0.13);
      }
    g.putImageData(img, 0, 0);
    return shade;
  }
  function pin(p, name, big, c, r) {
    const x = c.x + p[0] * r, y = c.y - p[1] * r;
    ctx.fillStyle = "#ffca5955";
    ctx.beginPath(); ctx.arc(x, y, big ? 13 : 8, 0, 7); ctx.fill();
    ctx.fillStyle = "#e9403d"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, big ? 6 : 4.5, 0, 7); ctx.fill(); ctx.stroke();
    if (!name) return;
    ctx.font = "700 13px " + getComputedStyle(document.body).fontFamily;
    const w = ctx.measureText(name).width + 20;
    ctx.fillStyle = "#1f303ae8";
    ctx.beginPath(); ctx.roundRect(x + 14, y - 14, w, 28, 14); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.fillText(name, x + 24, y + 1);
  }
  function snow(dt) {
    if (still.matches) return;
    if (flakes.length !== 90) flakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
    for (const f of flakes) {
      f.y += dt * (0.018 + f.z * 0.045);
      f.x += dt * Math.sin(last / 1700 + f.z * 9) * 0.008;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      ctx.fillStyle = f.z > 0.5 ? "#ffffff" : "#c6dae4";
      ctx.globalAlpha = 0.35 + f.z * 0.5;
      ctx.beginPath(); ctx.arc(f.x * board.w, f.y * board.h, 0.9 + f.z * 2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function paint(dt) {
    const { land, lake, ice, trees, cities, cables, towns } = prepare();
    const w = board.w, h = board.h, ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const c = middle(), r = radius(), turn = view(), light = turn(sun());
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#dbe8f1"); sky.addColorStop(0.55, "#edf3f6"); sky.addColorStop(1, "#f6f9f8");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(c.x, c.y, r * 0.96, c.x, c.y, r * 1.16);
    glow.addColorStop(0, "#8fc4e0cc"); glow.addColorStop(0.25, "#b9dcec80"); glow.addColorStop(1, "#ffffff00");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c.x, c.y, r * 1.16, 0, 7); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.clip();
    const sea = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.38, r * 0.1, c.x, c.y, r);
    sea.addColorStop(0, "#cfe7f1"); sea.addColorStop(0.7, "#aed3e4"); sea.addColorStop(1, "#8bbcd3");
    ctx.fillStyle = sea; ctx.fillRect(0, 0, w, h);
    const area = (list) => {
      const path = new Path2D();
      for (const points of list) outline(path, points, turn, r, c);
      return path;
    };
    ctx.fillStyle = "#ffffff9c"; ctx.fill(area([ice]));
    const ground = area(land), thick = clamp(r / 210, 1, 4);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#e9f5fa"; ctx.lineWidth = 3.4 * thick; ctx.stroke(ground);
    ctx.save();
    ctx.translate(0, 2 * thick); ctx.fillStyle = "#7fa9bf66"; ctx.fill(ground);
    ctx.restore();
    ctx.fillStyle = "#fbfdfd"; ctx.fill(ground);
    ctx.save();
    ctx.clip(ground);
    ctx.drawImage(thawMap(turn.tilt), c.x - r, c.y - r, r * 2, r * 2);
    ctx.fillStyle = "#aed3e4"; ctx.fill(area([lake]));
    ctx.restore();
    for (const t of trees) {
      const [x, y, z] = turn(t);
      if (z < 0.16) continue;
      const u = c.x + x * r, v = c.y - y * r, k = Math.min(3.2, r / 80) * (0.55 + z * 0.45);
      ctx.fillStyle = "#9cc3b8";
      ctx.beginPath(); ctx.moveTo(u, v - 3.4 * k); ctx.lineTo(u + 1.7 * k, v + k); ctx.lineTo(u - 1.7 * k, v + k); ctx.fill();
    }
    ctx.drawImage(shadeMap(light), c.x - r, c.y - r, r * 2, r * 2);
    const show = smooth(0.62, 0.85, rise);
    cables.forEach((line, i) => {
      const seen = line.map(turn);
      ctx.globalAlpha = show * 0.75; ctx.strokeStyle = "#f0a51f"; ctx.lineWidth = 1.3;
      ctx.beginPath();
      seen.forEach((p, k) => p[2] > 0 && ctx[k && seen[k - 1][2] > 0 ? "lineTo" : "moveTo"](c.x + p[0] * r, c.y - p[1] * r));
      ctx.stroke();
      if (still.matches) return;
      const at = (last / 95 + i * 17) % seen.length, p = seen[Math.floor(i % 2 ? seen.length - 1 - at : at)] || seen[0];
      if (p[2] < 0.05) return;
      ctx.globalAlpha = show; ctx.fillStyle = "#fff3cf";
      ctx.beginPath(); ctx.arc(c.x + p[0] * r, c.y - p[1] * r, 2.4, 0, 7); ctx.fill();
    });
    for (const city of cities) {
      const p = turn(city), dark = 1 - smooth(-0.12, 0.08, p[0] * light[0] + p[1] * light[1] + p[2] * light[2]);
      if (p[2] < 0.03 || dark < 0.05) continue;
      ctx.globalAlpha = dark; ctx.fillStyle = "#ffd97a55";
      ctx.beginPath(); ctx.arc(c.x + p[0] * r, c.y - p[1] * r, 5, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath(); ctx.arc(c.x + p[0] * r, c.y - p[1] * r, 1.7, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    const seen = towns.slice(0, Math.max(1, s.regions)).map(turn);
    ctx.globalAlpha = smooth(0.6, 0.75, rise);
    if (seen[0][2] > 0.05) {
      ctx.strokeStyle = "#e9403d"; ctx.lineWidth = 2.6; ctx.beginPath();
      seen.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](c.x + p[0] * r, c.y - p[1] * r));
      if (seen.length > 1) ctx.stroke();
      const apart = r > 520;
      seen.forEach((p, i) => i && pin(p, apart && townName(i), false, c, r));
      pin(seen[0], townName(0) + (seen.length > 1 && !apart ? "　ほか " + (seen.length - 1) : ""), true, c, r);
    }
    ctx.globalAlpha = 1;
    snow(dt);
  }
  function show() {
    const up = rise > 0, over = rise >= HAZE;
    canvas.hidden = !over;
    canvas.style.pointerEvents = over ? "auto" : "none";
    // The haze closes over the shrinking map and opens on the sphere.
    frost.style.setProperty("--haze", up ? smooth(0.04, HAZE - 0.06, rise) * (1 - smooth(HAZE + 0.03, 0.72, rise)) : 0);
    frost.style.setProperty("--drift", rise);
    board.svg.style.transform = up && !over && !still.matches ? "scale(" + Math.pow(0.2, rise / HAZE) + ")" : "";
    board.svg.style.maskImage = up && !over ? "radial-gradient(closest-side, #000 45%, transparent)" : "";
    board.svg.style.visibility = over ? "hidden" : "";
    if (document.body.classList.contains("onGlobe") !== over) {
      document.body.classList.toggle("onGlobe", over);
      if (over) {
        stopGesture();
        setTool("select");
      } else {
        held.clear();
        hold = null;
        spin = 0;
      }
    }
    caption.hidden = !over;
    if (over) {
      const text = `<b>冬の地球</b><span>町 ${s.regions}・家 ${game.homes().length} 軒・配達 ${s.delivered} 個</span><i>海底ケーブル</i>`;
      const copy = caption.firstElementChild;
      if (copy.dataset.text !== text) copy.innerHTML = copy.dataset.text = text;
    }
    const minus = document.querySelector('[data-zoom="-"]');
    if (up) minus.disabled = rise >= 1;
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    // Let go early and the town comes back, let go late and the climb goes on.
    if (goal === null && rise > 0 && rise < 0.74 && now > idle && !held.size && !pinch)
      goal = rise < (heading < 0 ? 0.62 : 0.24) ? 0 : 1;
    if (goal !== null) {
      const pace = still.matches ? 9 : 0.6;
      rise += clamp(goal - rise, -dt * pace, dt * pace);
      if (Math.abs(goal - rise) < 0.001) {
        rise = goal;
        goal = null;
      }
    }
    if (!hold && Math.abs(spin) > 0.4) {
      lon += spin * dt;
      spin *= Math.exp(-dt * 2.6);
    }
    show();
    if (rise >= HAZE) paint(dt);
    if (rise > 0) wake();
    else {
      lon = HOME.lon;
      lat = HOME.lat;
      board.transform();
    }
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(tick);
  }
  // Each doubling of the view takes a little less than half of the climb.
  function pull(factor) {
    if (document.body.classList.contains("finished") || modal) return;
    const before = rise;
    rise = clamp(rise - Math.log2(factor) * 0.42, 0, 1);
    heading = rise - before || heading;
    goal = null;
    idle = performance.now() + 420;
    if (!frame) last = performance.now();
    wake();
  }
  const travel = (to) => {
    heading = to ? 1 : -1;
    goal = to;
    if (!frame) last = performance.now();
    wake();
  };
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    pull(Math.exp(wheelStep(e)));
  }, { passive: false });
  const spread = () => {
    const [a, b] = held.values();
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
  };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    spin = 0;
    hold = held.size === 2 ? { gap: spread() } : { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY } };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!hold || !held.has(e.pointerId)) return;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (held.size === 2) {
      const gap = spread();
      pull(gap / hold.gap);
      hold = { gap };
      return;
    }
    if (hold.gap) return;
    const k = 57 / radius(), dx = e.clientX - hold.x;
    lon -= dx * k;
    lat = clamp(lat + (e.clientY - hold.y) * k, -72, 78);
    spin = -dx * k * 45;
    hold.x = e.clientX;
    hold.y = e.clientY;
  });
  const drop = (e) => {
    if (!held.delete(e.pointerId)) return;
    const from = hold?.from;
    hold = null;
    if (still.matches) spin = 0;
    // Pressing a town goes back down to it.
    if (e.type !== "pointerup" || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
    const c = middle(), r = radius(), turn = view(), box = canvas.getBoundingClientRect();
    const found = prepare().towns.slice(0, s.regions).map((t, i) => ({ i, p: turn(t) }))
      .filter(({ p }) => p[2] > 0)
      .map(({ i, p }) => ({ i, d: Math.hypot(c.x + p[0] * r + box.left - e.clientX, c.y - p[1] * r + box.top - e.clientY) }))
      .sort((a, b) => a.d - b.d)[0];
    if (found?.d < 26) land(found.i);
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  function land(index) {
    if (index !== undefined) board.focusArea(index);
    else board.fit();
    travel(0);
  }
  return {
    pull,
    land,
    launch: () => travel(1),
    // Called when the map itself is replaced or must be shown at once.
    close() {
      if (!rise) return;
      rise = 0;
      goal = null;
      show();
      board.transform();
    },
    get open() { return rise > 0; },
    get rise() { return rise; },
  };
})();
