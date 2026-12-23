"use strict";
// The cast: houses, Santas, machines, letters, and what lives in the woods.
// Sizes are in dots. Most of them come large for a close look and small for
// the whole town, because a shrunken picture would no longer have even dots.
const Cast = (() => {
  const { make, keep, ramp, stamp, mini, digits, hash } = Pix;
  const BULBS = ["gold3", "red3", "mint2", "blue3"];
  const ROOFS = {
    toy: ["red0", "red1", "red2", "red3"],
    game: ["blue0", "blue1", "blue2", "blue3"],
  };
  const roofOf = (job) => ROOFS[job] || ROOFS.toy;

  // ---- houses
  function snowEdge(c, x, y, i) {
    c.dot(x, y, "snow0").dot(x, y + 1, "snow1");
    if (hash(i, 3) > 0.55) c.dot(x, y + 2, "snow2");
  }
  function logs(c, x, y, w, h) {
    c.box(x, y, w, h, (i, j) => (j % 4 === 3 ? "wood1" : i > w - 4 ? "wood2" : j % 4 === 0 ? "wood4" : "wood3"));
  }
  let warm = true;
  function pane(c, x, y, w, h, lit = warm) {
    c.box(x - 1, y - 1, w + 2, h + 2, "wood0");
    c.box(x, y, w, h, (i, j) => (!lit ? (i + j < 3 ? "blue3" : "blue1") : j < h / 2 ? "gold3" : "gold2"));
    c.box(x + (w >> 1), y, 1, h, "wood1").box(x, y + (h >> 1), w, 1, "wood1");
    c.dot(x, y, lit ? "gold4" : "white");
    c.box(x - 1, y + h, w + 2, 1, "snow1");
    if (lit) c.glow(x + w / 2, y + h / 2, 9);
  }
  function door(c, x, y, tone) {
    const [a, b, d] = tone;
    c.box(x, y, 7, 10, "wood0").box(x + 1, y + 1, 5, 9, (i) => (i === 0 ? d : i === 4 ? a : b));
    c.dot(x + 5, y + 6, "gold3");
    // The wreath on the door.
    c.box(x + 2, y + 2, 3, 3, "pine3").dot(x + 3, y + 3, b).dot(x + 3, y + 4, "red2").dot(x + 2, y + 2, "pine4");
  }
  const bulb = (c, x, y, i, f) => {
    c.dot(x, y, warm ? BULBS[(i + f) & 3] : "ink2");
    if (warm && (i + f) % 4 === 0) c.glow(x, y, 3, BULBS[(i + f) & 3]);
  };
  function chimney(c, x, y, h) {
    c.box(x, y, 6, h, (i, j) => (j % 3 === 2 ? "red0" : (i + (j % 6 < 3 ? 0 : 2)) % 4 === 3 ? "red0" : i < 2 ? "red3" : "red1"));
    c.box(x - 1, y - 2, 8, 2, "snow0").box(x + 4, y - 1, 3, 1, "snow2");
  }
  const HOUSE = [
    // A cabin seen from its gable.
    (c, roof, f) => {
      chimney(c, 27, 5, 10);
      logs(c, 7, 19, 24, 17);
      for (let y = 9; y < 19; y++) c.box(19 - (y - 7), y, 2 * (y - 7), 1, (i) => (i % 3 === 2 ? "wood2" : "wood3"));
      for (let x = 1; x < 37; x++) {
        const d = Math.abs(x - 18.5), y = Math.floor(3 + d * 0.92);
        c.box(x, y + 3, 1, 5, (_, j) => (j === 4 ? roof[0] : j === 3 ? roof[1] : x < 19 ? roof[3 - (j > 1)] : roof[2 - (j > 1)]));
        c.box(x, y, 1, 3, (_, j) => (j === 0 ? "white" : x < 19 ? "snow0" : "snow1"));
        if (hash(x, 9) > 0.6) c.dot(x, y + 3, "snow1");
        if (x % 3 === 1) bulb(c, x, y + 8, x / 3 | 0, f);
      }
      for (const [x, n] of [[2, 3], [4, 2], [33, 2], [35, 3]]) c.box(x, 23, 1, n, "snow2");
      c.oval(18.5, 15, 2, 2, "wood0").oval(18.5, 15, 1, 1, warm ? "gold3" : "blue1");
      if (warm) c.glow(18.5, 15, 6);
      pane(c, 21, 25, 7, 6);
      door(c, 11, 26, [roof[0], roof[1], roof[2]]);
    },
    // A long house, its roof towards us.
    (c, roof, f) => {
      chimney(c, 8, 4, 9);
      logs(c, 5, 22, 28, 14);
      for (let y = 7; y < 23; y++) {
        const out = Math.round((y - 7) * 0.32), x0 = 7 - out, w = 24 + out * 2;
        c.box(x0, y, w, 1, (i) => {
          const edge = 14 + Math.round(2.4 * Math.sin((x0 + i) * 0.55) + hash(x0 + i, 5) * 1.6);
          if (y < edge) return y === 7 ? "white" : i > w - 6 ? "snow1" : "snow0";
          if (y === edge) return "snow2";
          if (y === 22) return roof[0];
          return (i + (y % 4 < 2 ? 0 : 2)) % 4 === 0 || y % 2 === 0 ? roof[1] : i < w / 3 ? roof[3] : roof[2];
        });
      }
      // The little window in the roof.
      for (let y = 10; y < 15; y++) c.box(19 - (y - 9), y, 2 * (y - 9), 1, "wood3");
      for (let i = 0; i < 6; i++) c.box(18 - i, 8 + i, 2, 2, "snow0").box(20 + i - 1, 8 + i, 2, 2, "snow1");
      c.box(16, 15, 6, 4, "wood3").box(17, 14, 4, 4, "wood0").box(17, 14, 3, 3, warm ? "gold3" : "blue1");
      if (warm) c.glow(19, 16, 6);
      for (let x = 4; x < 35; x += 3) bulb(c, x, 23, x / 3 | 0, f);
      door(c, 16, 26, [roof[0], roof[1], roof[2]]);
      pane(c, 8, 26, 5, 5);
      pane(c, 26, 26, 5, 5);
    },
    // A narrow house of two floors with a shop front.
    (c, roof, f) => {
      chimney(c, 25, 4, 10);
      c.box(9, 14, 21, 22, (i, j) => (i > 17 ? "snow3" : j % 5 === 4 ? "snow2" : "snow1"));
      for (const x of [9, 19, 29]) c.box(x, 15, 1, 21, "wood1");
      c.box(9, 24, 21, 1, "wood1");
      for (let y = 7; y < 15; y++) c.box(19 - (y - 5), y, 2 * (y - 5) + 1, 1, "snow1");
      for (let x = 5; x < 34; x++) {
        const d = Math.abs(x - 19), y = Math.floor(1 + d * 1.05);
        c.box(x, y + 3, 1, 4, (_, j) => (j === 3 ? roof[0] : x < 19 ? roof[3 - (j > 1)] : roof[1]));
        c.box(x, y, 1, 3, (_, j) => (j === 0 ? "white" : x < 19 ? "snow0" : "snow1"));
        if (x % 3 === 0) bulb(c, x, y + 7, x / 3 | 0, f);
      }
      pane(c, 12, 18, 4, 4);
      pane(c, 22, 18, 4, 4);
      c.oval(19, 12, 1, 1, "wood0").dot(19, 12, warm ? "gold3" : "blue3");
      door(c, 11, 26, [roof[0], roof[1], roof[2]]);
      pane(c, 21, 29, 7, 5);
      for (let i = 0; i < 10; i++) c.box(20 + i, 25, 1, 3, (_, j) => (i % 4 < 2 ? (j === 2 ? "snow2" : "white") : j === 2 ? roof[1] : roof[2]));
    },
  ];
  // What stands on snow gets a drift at its foot.
  const drift = (c, x, y, w) => {
    c.oval(x, y, w, 2, "snow1").oval(x - 1, y - 0.6, w - 2, 1, "snow0");
    for (let i = -w + 2; i < w; i += 5) c.dot(x + i, y - 2, "snow0").dot(x + i + 1, y - 2, "snow0");
  };
  const house = (job, look, f = 0, lit = true) =>
    keep(["house", job, look % 3, lit ? f & 3 : 0, lit].join(), () => make(38, 41, (c) => {
      warm = lit;
      HOUSE[look % 3](c, roofOf(job), f & 3);
      warm = true;
      c.rim("ink");
      const { lights } = c;
      drift(c, 19, 37.5, 17);
      c.lights = lights;
    }));
  const hut = (job, look, f = 0, lit = true) =>
    keep(["hut", job, look % 3, lit ? f & 3 : 0, lit].join(), () => make(20, 21, (c) => {
      const roof = roofOf(job),
        g2 = lit ? "gold2" : "blue1",
        g3 = lit ? "gold3" : "blue2";
      if (look % 3 === 1) {
        c.box(3, 1, 3, 5, "red1").box(2, 0, 5, 1, "snow0");
        c.box(3, 11, 14, 7, (i, j) => (j % 3 === 2 ? "wood2" : i > 11 ? "wood2" : "wood3"));
        for (let y = 3; y < 12; y++) {
          const o = (y - 3) >> 2;
          c.box(3 - o, y, 14 + o * 2, 1, (i) => (y < 7 + (hash(i, 4) > 0.5) ? (y === 3 ? "white" : "snow0") : y === 11 ? roof[0] : y % 2 ? roof[2] : roof[1]));
        }
        c.box(8, 13, 3, 5, roof[1]).dot(10, 15, "gold3");
        c.box(4, 13, 2, 2, g3).box(13, 13, 2, 2, g2);
        if (lit) c.glow(5, 14, 5).glow(14, 14, 5);
      } else {
        const tall = look % 3 === 2;
        c.box(14, tall ? 1 : 2, 3, 6, "red1").box(13, tall ? 0 : 1, 5, 1, "snow0");
        c.box(tall ? 5 : 4, 9, tall ? 10 : 12, 9, (i, j) => (tall ? (i > 7 ? "snow3" : "snow1") : j % 3 === 2 ? "wood2" : i > 9 ? "wood2" : "wood3"));
        for (let y = 5; y < 10; y++) c.box(10 - (y - 4), y, 2 * (y - 4), 1, tall ? "snow1" : "wood3");
        for (let x = tall ? 2 : 1; x < (tall ? 18 : 19); x++) {
          const y = Math.floor(1 + Math.abs(x - 9.5) * (tall ? 1.05 : 0.9));
          c.box(x, y + 2, 1, 3, (_, j) => (j === 2 ? roof[0] : x < 10 ? roof[3 - j] : roof[2 - j]));
          c.dot(x, y, "white").dot(x, y + 1, x < 10 ? "snow0" : "snow1");
        }
        c.box(6, 13, 3, 5, roof[1]).dot(8, 15, "gold3");
        c.box(11, 13, 3, 3, g3).dot(12, 14, "wood2").dot(13, 15, g2);
        if (lit) c.glow(12, 14, 6);
        if (tall) c.box(11, 9, 3, 2, g2);
      }
      if (!lit) c.dot(4, 9, "ink2").dot(16, 9, "ink2");
      else if (f & 1) c.dot(4, 9, "gold3").dot(16, 9, "mint2");
      else c.dot(4, 9, "red3").dot(16, 9, "blue3");
      c.rim("ink");
      const { lights } = c;
      c.oval(10, 18.6, 9, 1, "snow0");
      c.lights = lights;
    }));
  // From far away only the roof and its colour are left.
  const speck = (job) =>
    keep("speck" + job, () => make(12, 12, (c) => {
      const roof = roofOf(job);
      c.box(3, 6, 6, 4, "wood4").box(5, 7, 2, 3, "wood1").dot(8, 7, "gold3");
      for (let x = 1; x < 11; x++) {
        const y = Math.floor(1 + Math.abs(x - 5.5) * 0.9);
        c.dot(x, y, "white").dot(x, y + 1, roof[3]).dot(x, y + 2, roof[2]);
      }
      c.rim("ink").glow(6, 8, 4);
    }));

  // ---- the Santas. Head and body are drawn as one half and mirrored.
  const SUIT = {
    toy: { r: "red2", o: "red3", R: "red1", d: "red0" },
    game: { r: "blue2", o: "blue3", R: "blue1", d: "blue0" },
  };
  const SKIN = {
    k: "ink", w: "white", W: "snow1", V: "snow2", s: "skin2", S: "skin1", l: "skin3", p: "red4", N: "red3", n: "red2", m: "red1", E: "ink",
    b: "ink2", g: "gold2", G: "gold3", t: "wood1", T: "wood0", h: "pine2", H: "pine3",
  };
  const FACE = [
    "..kwwslllllllllll".slice(0, 16),
    "..kwwslwwwllllll",
    "..kwwsslllssllll",
    "..kwwsssEEsssNNN",
    "..kwwsssEEssNNNN",
    ".kwwwpppEEssnNNN",
    ".kwwwppppsssSnnn",
    ".kwwwwwpswwwwwnn",
    "kwwwwwwwwwwwwwww",
    "kwwWwwwwwwwwwwww",
    "kwwWWwwwwwWWVmmm",
    "kwwwWWWWWWWwwVmm",
    ".kwwwwwwwwwwwwVV",
    ".kWwwwWwwwwWwwww",
    "..kWwwwwwwwwwwww",
    "...kWwwwWwwwwwWw",
    "....kWWwwwwWwwww",
    ".....kVWWwwwwwww",
    "......kkVWWwwwww",
    "........kkVVWwww",
  ];
  const BODY = [
    ".....kkkrrrrrrrr",
    "...kkooorrrrrrrr",
    "..kooorrrrrrrrrr",
    ".kooorrrRrrrrrrr",
    ".korrrrRkorrrrrr",
    "korrrrRkoorrrrrr",
    "korrrrRkorrrrrrr",
    "korrrRRkorrrrrrr",
    "kwwwwwWkorrrrrww",
    "kwwwwWkbbbbbbbgg",
    ".kWWWWkbbbbbbbgG",
    ".khHhhkbbbbbbbgg",
    ".khhhhkRrrrrrrww",
    "..kkkkkwwwwwwwww",
    "......kwwwwwwwww",
    "......kWWWWWWWWW",
    ".......kddddddkk",
    ".......kttttttk.",
    "......ktttttttk.",
    "......kTTTTTTTk.",
    ".......kkkkkkk..",
  ];
  // The cap folds over to one side, with its bobble at the end.
  function hat(c, x, y, tone, big = true) {
    const { r, o, R, d } = tone;
    const crown = big ? [[12, 19], [9, 22], [7, 24], [6, 25], [5, 26], [4, 27], [4, 27], [3, 28], [3, 28]] : [[6, 10], [4, 12], [3, 13], [3, 14], [2, 14]];
    crown.forEach(([a, b], j) => c.box(x + a, y + j, b - a + 1, 1, (i) => (i < 3 + (j >> 2) && j ? o : i > b - a - 4 ? R : r)));
    if (big) {
      c.poly([[x + 19, y], [x + 26, y + 2], [x + 31, y + 6], [x + 33, y + 11], [x + 29, y + 11], [x + 27, y + 7], [x + 21, y + 4]], (i, j) => (i - x + (y - j) > 19 ? r : R));
      c.line(x + 20, y + 5, x + 26, y + 8, d);
      c.oval(x + 31, y + 13, 3, 3, (i, j) => (i + j > x + y + 46 ? "snow2" : "white"));
    } else {
      c.poly([[x + 10, y], [x + 14, y + 1], [x + 17, y + 5], [x + 14, y + 6], [x + 12, y + 3]], (i, j) => (i - x + (y - j) > 10 ? r : R));
      c.oval(x + 16, y + 7, 1.4, 1.4, "white");
    }
  }
  function santa(job, f = 0, blink = false) {
    return keep(["santa", job, f & 1, blink].join(), () => make(38, 50, (c) => {
      const tone = SUIT[job || "toy"],
        legend = { ...SKIN, ...tone },
        y = f & 1;
      c.art(1, 28, BODY, legend, true);
      c.art(1, 14 + y, FACE, legend, true);
      if (blink) c.box(9, 17 + y, 2, 2, "skin2").box(23, 17 + y, 2, 2, "skin2").box(8, 19 + y, 4, 1, "ink").box(22, 19 + y, 4, 1, "ink");
      else c.dot(9, 17 + y, "white").dot(23, 17 + y, "white");
      const cap = make(38, 50, (v) => {
        hat(v, 1, 1, tone);
        v.rim("ink");
        v.box(3, 10, 28, 1, "ink").box(3, 11, 28, 4, (i, j) => (j === 3 ? "snow1" : j === 0 && i % 4 === 3 ? "snow1" : "white")).box(2, 11, 1, 4, "ink").box(31, 11, 1, 4, "ink");
        v.dot(3, 11, "ink").dot(30, 11, "ink").box(3, 15, 28, 1, "snow3");
        v.oval(32, 14, 3, 3, (i, j) => (i + j > 48 ? "snow2" : "white"));
        for (const [i, j] of [[28, 14], [29, 11], [30, 17], [31, 18], [32, 18], [33, 18], [34, 17], [35, 16], [36, 15], [36, 14], [36, 13], [35, 12], [34, 11], [29, 17], [29, 16]]) v.dot(i, j, "ink");
      });
      c.paste(cap, 0, y);
    }));
  }
  // The face alone, for buttons.
  const santaFace = (job = "toy") => keep("face" + job, () => make(38, 36, (c) => {
    c.paste(santa(job), 0, 0);
    for (let y = 30; y < 36; y++) for (let x = 0; x < 38; x++) if (c.has(x, y) && (x < 3 + (y - 30) * 1.4 || x > 30 - (y - 30) * 1.4)) c.dot(x, y, 0);
  }));
  const TINY = [
    "..kkkkkkkkkkkkk....",
    ".kwwwwwwwwwwwwwk...",
    ".kWWWWWWWWWWWWWk...",
    "..kwslllllllswk....",
    "..kwslElllElswk....",
    "..kwssEsssEsswk....",
    ".kwwppsNNNsppwwk...",
    ".kwwwwwwnwwwwwwk...",
    ".kwwWwwmmmwwWwwk...",
    ".kWwwWWwwwWWwwWk...",
    "..kwwwwwwwwwwwk....",
    "..kkVwwwwwwwVkk....",
    ".korrkVwwwVkrrRk...",
    ".korrrkkVkkrrrRk...",
    ".kwwkrrrwrrrkwwk...",
    ".khhkbbbGbbbkhhk...",
    "..kkkwwwwwwwkkk....",
    "....kttk.kttk......",
    "....kkkk.kkkk......",
  ];
  const elf = (job, f = 0, blink = false) =>
    keep(["elf", job, f & 1, blink].join(), () => make(20, 25, (c) => {
      const legend = { ...SKIN, ...SUIT[job || "toy"] },
        y = f & 1;
      if (blink) legend.E = "skin1";
      c.art(0, 18, TINY.slice(12), legend).art(0, 6 + y, TINY.slice(0, 12), legend);
      const cap = make(20, 12, (v) => (hat(v, 0, 1, SUIT[job || "toy"], false), v.rim("ink"), v.box(1, 6, 15, 1, 0).box(1, 7, 13, 5, 0)));
      c.paste(cap, 0, y);
    }));
  // The sack next to him shows what he makes.
  const sack = (job) =>
    keep("sack" + job, () => make(19, 20, (c) => {
      c.box(3, 0, 6, 5, "gold2").box(3, 2, 6, 1, "red2").box(5, 0, 2, 5, "red2");
      c.box(10, 1, 6, 4, job === "game" ? "vio2" : "mint2").box(12, 1, 1, 4, "gold3");
      c.oval(9, 12, 8, 7, (x, y) => (x + y > 24 ? "wood1" : x + y > 18 ? "wood2" : x < 5 && y < 12 ? "wood4" : "wood3"));
      c.box(3, 5, 13, 2, "wood2").box(4, 5, 10, 1, "gold3");
      c.rim("ink");
      c.box(4, 9, 11, 9, "snow0").rim("ink");
      mini(c, job === "game" ? "game" : "toy", 6, 11, job === "game" ? "blue1" : "red1");
    }));
  const badge = (job, bright = false) =>
    keep("badge" + job + bright, () => make(11, 11, (c) => {
      const [, b, d] = roofOf(job);
      c.oval(5, 5, 4, 4, bright ? "white" : d).rim(bright ? b : "ink");
      mini(c, job, 2, 2, bright ? b : "white");
    }));

  // ---- machines. Each is a hut in its own colour; the plate on its front
  // carries the sign from the menu, and the roof what it is known by.
  const LED = ["mint2", "mint3", "gold2", "mint2"];
  function snowcap(c, x, y, w) {
    c.box(x, y, w, 2, "white").box(x, y + 2, w, 1, "snow1");
    for (let i = 0; i < w; i++) if (hash(i, w, 2) > 0.52) c.box(x + i, y + 3, 1, 1 + (hash(i, w, 7) > 0.6), "snow1");
  }
  function rack(c, tone, glyph, f, live, y = 16) {
    const [a, b, d, e] = tone;
    c.box(3, y, 28, 22, (i, j) => (i > 24 ? a : j > 18 ? a : i < 2 ? e : d));
    c.box(3, y + 16, 28, 1, b);
    c.box(8, y + 3, 16, 14, "ink").box(9, y + 4, 14, 12, "snow0").box(9, y + 14, 14, 2, "snow1");
    stamp(c, glyph, 10, y + 4, b, e);
    // Lamps down both sides: busy ones flicker, a loose end stays amber.
    for (let i = 0; i < 4; i++) {
      const c1 = live ? LED[(i + f) & 3] : f & 2 ? "gold2" : "gold0";
      c.dot(5, y + 4 + i * 3, c1).dot(6, y + 4 + i * 3, c1);
      c.dot(26, y + 4 + i * 3, live ? LED[(i * 3 + f + 1) & 3] : a).dot(27, y + 4 + i * 3, live && (f + i) & 1 ? "mint3" : a);
    }
    for (let i = 0; i < 6; i++) c.box(6 + i * 4, y + 19, 3, 2, "ink").dot(7 + i * 4, y + 19, live && (i + f) % 3 === 0 ? "gold3" : b);
    snowcap(c, 2, y - 2, 30);
  }
  const TOPS = {
    router(c, f) {
      for (const x of [7, 26]) c.box(x, 4, 2, 11, "rock2").box(x, 2, 2, 2, "red2").dot(x, 2, f & 1 ? "gold3" : "red4");
      for (const [x, w] of f & 2 ? [[14, 6]] : [[12, 10]]) c.box(x, 8, w, 1, "blue3").dot(x - 1, 9, "blue3").dot(x + w, 9, "blue3");
    },
    switch(c, f) {
      for (let i = 0; i < 4; i++) c.box(7 + i * 6, 9, 3, 5, "rock1").box(7 + i * 6, 8, 3, 1, (i + f) % 4 ? "vio3" : "gold3");
    },
    firewall(c, f) {
      for (let i = 0; i < 5; i++) {
        const h = 6 + Math.round(3 * hash(i, f, 1));
        c.box(5 + i * 5, 14 - h, 4, h, (x, j) => (j < 2 ? "red2" : j < h - 3 ? "gold1" : "gold2")).dot(6 + i * 5, 13 - h, "red3").box(6 + i * 5, 12, 2, 2, "gold3");
      }
      c.glow(16, 10, 12, "gold1");
    },
    dns(c, f) {
      c.oval(16.5, 7, 6, 6, (x, y) => (y < 3 ? "blue3" : "blue2")).rim("ink");
      for (const [x, y, w, h] of [[-3, 4, 4, 3], [2, 8, 4, 3], [-5, 9, 3, 2], [6, 5, 3, 2]]) {
        const u = ((x + f * 2 + 18) % 14) - 7;
        c.box(16 + u, y, w, h, (i) => (c.has(16 + u + i, y) && Math.abs(16 + u + i - 16.5) < 5.6 ? "mint2" : undefined));
      }
      c.dot(13, 4, "white").dot(14, 3, "white");
    },
    isp(c, f) {
      c.box(22, 6, 2, 9, "rock2");
      c.oval(20, 6, 6, 5, (x, y) => (x + y < 23 ? "snow0" : x + y < 28 ? "snow2" : "snow4")).rim("ink");
      c.line(16, 9, 21, 5, "rock1").dot(14, 11, f & 1 ? "red4" : "red2").dot(15, 10, "red2");
      c.box(5, 8, 7, 6, "mint1").box(6, 9, 2, 2, "gold3").box(9, 9, 2, 2, "gold2");
    },
    olt(c, f) {
      const s = ["mint3", "blue3", "gold3", "red4", "vio3"];
      for (let i = 0; i < 5; i++) {
        const x = 7 + i * 5, y = 4 + Math.abs(i - 2) * 2;
        c.box(x, y + 2, 1, 14 - y, "rock3").box(x - 1, y, 3, 2, s[(i + f) % 5]).dot(x, y, "white").glow(x, y, 5, s[(i + f) % 5]);
      }
    },
    splitter(c, f) {
      for (let y = 3; y < 14; y++) c.box(16 - ((y - 2) >> 1), y, ((y - 2) >> 1) * 2 + 1, 1, (i) => (i < 2 ? "white" : i < 5 ? "sea4" : "sea3"));
      c.rim("ink").line(2, 9, 11, 9, "gold3");
      ["red3", "gold2", "mint2", "blue3"].forEach((v, i) => c.line(22, 9, 31, 3 + i * 3, v));
      if (f & 1) c.dot(4, 9, "white").dot(28, 5, "white").dot(28, 11, "white");
    },
    ix(c, f) {
      for (const [x, v] of [[6, "mint2"], [26, "blue2"]]) {
        c.box(x, 2, 1, 12, "rock1");
        for (let i = 0; i < 6; i++) c.box(x + 1 + i, 3 + ((i + f) >> 1) % 2, 1, 4, v);
      }
      c.oval(16, 9, 4, 4, "gold2").oval(16, 9, 2, 2, "gold0").rim("ink");
      for (let i = 0; i < 4; i++) {
        const a = ((i + (f & 1) * 0.5) * Math.PI) / 2;
        c.dot(16 + Math.cos(a) * 5, 9 + Math.sin(a) * 5, "gold3");
      }
    },
    transit(c, f) {
      c.box(14, 5, 6, 9, "wood2").box(13, 4, 8, 2, "snow0").box(15, 8, 4, 3, "gold3").box(16, 1, 1, 3, "rock1");
      for (let i = 0; i < 6; i++) c.box(17 + i, 1 + ((i + f) >> 1) % 2, 1, 3, "vio2");
      c.glow(17, 9, 8);
    },
  };
  TOPS.border = TOPS.router;
  TOPS.relay = TOPS.switch;
  // The base station is a lattice mast that stands above everything else.
  const mast = (f, live) => (c) => {
    for (let y = 6; y < 46; y++) {
      const w = 2 + (y - 6) * 0.2, l = Math.round(16.5 - w), r = Math.round(16.5 + w);
      const tone = Math.floor((y - 6) / 7) & 1 ? "white" : "red2";
      c.dot(l, y, tone).dot(l + 1, y, tone).dot(r, y, tone === "white" ? "snow3" : "red1");
      const k = (y - 6) % 7;
      if (k === 0) c.box(l, y, r - l + 1, 1, "rock2");
      else c.dot(l + ((r - l) * k) / 7, y, "rock3").dot(r - ((r - l) * k) / 7, y, "rock2");
    }
    for (let y = 6; y < 46; y++) {
      const w = 3 + (y - 6) * 0.2;
      c.dot(Math.round(16.5 - w), y, "ink").dot(Math.round(16.5 + w), y, "ink");
    }
    c.box(8, 11, 5, 10, "ink").box(9, 12, 3, 8, "snow0").box(21, 11, 5, 10, "ink").box(22, 12, 3, 8, "snow2").box(13, 15, 8, 1, "rock1");
    c.box(15, 3, 4, 3, "rock1").box(15, 0, 4, 3, live ? (f & 2 ? "red3" : "red1") : "gold1").dot(16, 0, "red4");
    if (live && f & 2) c.glow(17, 2, 10, "red3");
    c.box(7, 40, 20, 8, (i, j) => (i > 16 ? "blue0" : j < 1 ? "blue3" : "blue1")).box(9, 42, 4, 4, "gold3").box(16, 42, 2, 2, live ? LED[f & 3] : "gold1").box(20, 42, 2, 2, live ? LED[(f + 1) & 3] : "blue0");
    c.box(6, 39, 1, 9, "ink").box(27, 39, 1, 9, "ink").box(6, 47, 22, 1, "ink");
    snowcap(c, 6, 38, 22);
    c.glow(11, 44, 8);
  };
  const machine = (kind, f = 0, live = true) =>
    keep(["machine", kind, f & 3, live].join(), () => {
      if (kind === "radio") return make(34, 51, (c) => (mast(f & 3, live)(c), drift(c, 17, 48, 14)));
      const spec = Network.devices[kind];
      return make(34, 41, (c) => {
        TOPS[kind]?.(c, f & 3);
        rack(c, ramp(spec.color), spec.icon, f & 3, live);
        c.rim("ink");
        const { lights } = c;
        drift(c, 17, 38.5, 15);
        c.lights = lights;
      });
    });
  const box = (kind, f = 0, live = true) =>
    keep(["box", kind, f & 3, live].join(), () => make(20, 24, (c) => {
      const spec = Network.devices[kind], [a, b, d, e] = ramp(spec.color);
      if (kind === "radio") {
        for (let y = 2; y < 17; y++) {
          const w = 1 + (y - 2) * 0.24, tone = (y >> 2) & 1 ? "white" : "red2";
          c.dot(9.5 - w, y, tone).dot(9.5 + w, y, tone).dot(9.5 + (y % 4) - 1.5, y, "rock3");
        }
        c.box(9, 0, 2, 2, live && f & 2 ? "red4" : "red2").box(5, 16, 10, 5, d).box(6, 17, 2, 2, "gold3").box(11, 17, 2, 1, live ? LED[f & 3] : "gold1");
      } else {
        c.box(2, 6, 16, 16, (i, j) => (i > 14 || j > 14 ? a : i < 1 ? e : d)).box(3, 7, 14, 13, "snow0");
        stamp(c, spec.icon, 4, 7, b, e);
        c.dot(3, 21, live ? LED[f & 3] : "gold2").dot(5, 21, live ? LED[(f + 1) & 3] : a).dot(7, 21, live ? LED[(f + 2) & 3] : a);
        if (["router", "border"].includes(kind)) c.box(4, 1, 1, 4, "rock2").box(15, 1, 1, 4, "rock2").dot(4, 1, "red3").dot(15, 1, "red3");
        if (kind === "firewall") for (let i = 0; i < 5; i++) c.box(3 + i * 3, 3 + ((i + f) & 1), 2, 3, i & 1 ? "gold2" : "red3");
        if (kind === "isp") c.oval(13, 3, 2, 2, "snow1").box(5, 2, 3, 3, "mint2");
        if (kind === "ix") c.box(4, 1, 1, 4, "rock1").box(5, 1, 3, 2, "mint2").box(14, 1, 1, 4, "rock1").box(15, 1, 3, 2, "blue2");
        if (kind === "olt") for (let i = 0; i < 4; i++) c.box(4 + i * 4, 2, 1, 3, ["mint3", "blue3", "gold3", "red4"][(i + f) & 3]);
        c.box(2, 5, 16, 1, "white");
        for (let i = 0; i < 16; i++) if (hash(i, 4) > 0.6) c.dot(2 + i, 6, "snow1");
      }
      c.rim("ink");
    }));
  const chip = (kind) =>
    keep("chip" + kind, () => make(12, 12, (c) => {
      const [a, b, d, e] = ramp(Network.devices[kind].color);
      c.box(1, 1, 10, 10, (i, j) => (i > 8 || j > 8 ? a : i < 1 || j < 1 ? e : d)).box(3, 3, 6, 6, "snow0").box(4, 4, 4, 4, b).rim("ink");
    }));

  // ---- what travels
  const letter = (f = 0, small = false) =>
    keep("letter" + (f & 1) + small, () => small
      ? make(11, 9, (c) => {
          c.box(1, 2, 9, 6, "snow0").line(1, 2, 5, 5, "snow3").line(9, 2, 5, 5, "snow3").box(5, 4, 1, 2, "red2").box(1, 7, 9, 1, "snow2").rim("ink");
        })
      : make(24, 16, (c) => {
          // A letter flies on its own small wings.
          const up = f & 1 ? 0 : 4;
          c.box(1, 3 + up, 5, 2, "white").box(2, 5 + up, 4, 2, "snow1").box(18, 3 + up, 5, 2, "white").box(18, 5 + up, 4, 2, "snow1");
          c.box(5, 3, 14, 11, "snow0").box(5, 12, 14, 2, "snow2");
          c.line(5, 3, 11, 9, "snow3").line(18, 3, 12, 9, "snow3").line(5, 13, 9, 9, "snow2").line(18, 13, 14, 9, "snow2");
          c.rim("ink").box(10, 7, 4, 4, "red2").dot(10, 7, "red3").dot(13, 10, "red1");
        }));
  const WRAP = [["red2", "red3", "red1", "gold2", "gold3"], ["mint1", "mint2", "mint0", "red2", "red3"], ["blue2", "blue3", "blue1", "snow0", "white"], ["vio2", "vio3", "vio1", "gold2", "gold3"], ["gold2", "gold3", "gold1", "red2", "red3"]];
  const parcel = (look = 0, small = false) =>
    keep("parcel" + (look % 5) + small, () => {
      const [m, hi, lo, r, rh] = WRAP[look % 5];
      return small
        ? make(11, 12, (c) => c.box(1, 5, 9, 6, (i, j) => (j < 2 ? hi : i > 6 ? lo : m)).box(5, 5, 2, 6, r).box(1, 6, 9, 1, r).box(3, 2, 2, 2, rh).box(7, 2, 2, 2, r).box(5, 3, 2, 2, r).rim("ink"))
        : make(18, 18, (c) => {
            c.box(2, 8, 14, 9, (i, j) => (i > 10 ? lo : j === 8 ? lo : m)).box(1, 6, 16, 4, (i, j) => (j === 0 ? hi : i > 12 ? lo : j === 3 ? lo : m));
            c.box(8, 6, 3, 11, (i) => (i ? r : rh)).box(4, 2, 4, 3, rh).box(5, 3, 2, 1, lo).box(11, 2, 4, 3, r).box(12, 3, 2, 1, lo).box(8, 3, 3, 3, r);
            c.rim("ink");
          });
    });
  const junk = (f = 0, small = false) =>
    keep("junk" + (f & 1) + small, () => small
      ? make(11, 9, (c) => c.box(1, 2, 9, 6, "vio3").box(1, 7, 9, 1, "vio2").line(2, 3, 8, 7, "vio0").line(8, 3, 2, 7, "vio0").rim("vio0"))
      : make(20, 17, (c) => {
          const y = f & 1;
          c.box(3, 3 + y, 14, 11, "vio3").box(3, 12 + y, 14, 2, "vio2").line(3, 3 + y, 9, 8 + y, "vio2").line(16, 3 + y, 10, 8 + y, "vio2");
          c.dot(3, 1 + y, "vio2").dot(4, 2 + y, "vio2").dot(16, 1 + y, "vio2").dot(15, 2 + y, "vio2").rim("vio0");
          c.box(6, 6 + y, 2, 2, "vio0").box(12, 6 + y, 2, 2, "vio0").box(7, 10 + y, 6, 1, "vio0").dot(8, 11 + y, "white").dot(11, 11 + y, "white");
        }));
  const imp = (f = 0) =>
    keep("imp" + (f & 1), () => make(19, 18, (c) => {
      const y = f & 1;
      c.box(2, 1 + y, 2, 5, "vio2").box(15, 1 + y, 2, 5, "vio1").dot(3, y, "gold3").dot(15, y, "gold3");
      c.oval(9.5, 9 + y, 6, 6, (x) => (x > 12 ? "vio1" : x < 6 ? "vio3" : "vio2")).rim("ink");
      c.box(5, 7 + y, 3, 3, "gold4").box(11, 7 + y, 3, 3, "gold4").box(7, 8 + y, 1, 2, "ink").box(11, 8 + y, 1, 2, "ink");
      c.line(5, 6 + y, 7, 7 + y, "ink").line(13, 6 + y, 11, 7 + y, "ink").box(7, 12 + y, 5, 1, "ink").dot(8, 13 + y, "white").dot(10, 13 + y, "white");
    }));
  // A wish in its balloon. The tail points at the house.
  const wish = (job, turn, small = false) =>
    keep(["wish", job, turn, small].join(), () => {
      const [, b, d] = roofOf(job), n = small ? 13 : 19, m = small ? 10 : 15, p = 3;
      return make(n + p, n + p, (c) => {
        const x = turn === -90 ? 1 : turn === 90 ? 4 : (n + p - m) >> 1, y = turn === 0 ? 1 : turn === 180 ? 4 : (n + p - m) >> 1, mid = m >> 1;
        c.box(x + 1, y, m - 2, m, "white").box(x, y + 1, m, m - 2, "white").box(x + 1, y + m - 1, m - 2, 1, "snow1");
        const tail = [[0, 0], [1, 0], [0, 1]];
        for (const [i, j] of tail)
          if (turn === 0) c.dot(x + mid + i, y + m + j, "white");
          else if (turn === 180) c.dot(x + mid + i, y - 1 - j, "white");
          else if (turn === 90) c.dot(x - 1 - j, y + mid + i, "white");
          else c.dot(x + m + j, y + mid + i, "white");
        c.rim(b);
        if (small) mini(c, job, x + 1, y + 2, d);
        else stamp(c, job, x + 1, y + 1, d, b === "red1" ? "red4" : "blue4");
      });
    });
  // Houses of a village nobody serves yet, by their width in dots.
  const cottage = (w, look, high = 0) =>
    keep(["cottage", w, look, high].join(), () => {
      const roof = ramp(["#568579", "#a56b58", "#52718a", "#ae5a4e", "#6b6fa3"][look % 5] || look),
        half = w >> 1,
        wall = Math.max(2, Math.round(w * 0.42)) + high,
        top = Math.max(2, Math.round(w * 0.5));
      // From afar: a roof with a bit of snow, a wall with a lamp in it.
      if (w < 7)
        return make(w + 2, w + high + 2, (c) => {
          const y = Math.ceil(w / 2);
          c.box(1, 1, w, y, (i, j) => (j === 0 && (i === 0 || i === w - 1) ? undefined : i > w / 2 ? roof[1] : roof[2]));
          c.box(1 + (w > 3 ? 1 : 0), 1, w - (w > 3 ? 2 : 1), 1, "white");
          c.box(1, 1 + y, w, w - y + high, (i) => (i > w / 2 ? "#d3bfa4" : "#fff3dc"));
          for (let j = y + 1; j < w + high; j += 2) c.dot(2, j + 1, "gold2");
          if (w > 4) c.rim("ink2");
          c.glow(w / 2, w - 1, 3);
        });
      return make(w + 2, wall + top + 2, (c) => {
        const l = w > 6 ? 2 : 1;
        c.box(l + (w > 4 ? 1 : 0), top, w - (w > 4 ? 2 : 0), wall + 1, (i) => (i > w * 0.6 ? "#c9b9a8" : "#fff3dc"));
        for (let y = 0; y <= top; y++) {
          const r = Math.round((half * y) / top);
          c.box(l + half - r - (w & 1 ? 0 : 1), y, r * 2 + (w & 1 ? 1 : 2), 1, (i) => (y < top * 0.55 || i < 1 ? "white" : y === top ? roof[1] : i > r ? roof[2] : roof[3]));
        }
        if (w > 4) for (let y = top + 2; y < top + wall; y += 3) c.box(l + 2, y, w > 8 ? 2 : 1, 1, "gold2").box(l + w - 4, y, w > 8 ? 2 : 1, 1, "gold2");
        if (w > 8) c.box(l + half, top + wall - 2, 2, 3, "wood1");
        if (w > 6) c.rim("ink2");
        if (w > 4) c.glow(half, top + 2, w > 8 ? 6 : 4);
      });
    });
  // From very far: a roof or a hat in a few dots.
  const pip = (job, santa) =>
    keep("pip" + job + santa, () => make(santa ? 9 : 7, santa ? 9 : 7, (c) => {
      const [, b, d, e] = roofOf(job);
      if (santa) c.box(3, 1, 3, 1, e).box(2, 2, 5, 2, d).box(1, 4, 7, 1, "white").box(2, 5, 5, 1, "skin2").box(2, 6, 5, 1, "white").box(3, 7, 3, 1, "white").dot(7, 3, "white");
      else c.box(3, 1, 1, 1, "white").box(2, 2, 3, 1, e).box(1, 3, 5, 1, d).box(2, 4, 3, 2, "gold3").dot(3, 5, b);
      c.rim("ink");
    }));
  const cap = (job) =>
    keep("cap" + job, () => make(15, 15, (c) => {
      const [, b, d, e] = roofOf(job);
      c.box(6, 1, 4, 1, e).box(4, 2, 7, 1, d).box(3, 3, 9, 2, (i) => (i > 6 ? b : i < 2 ? e : d)).box(11, 4, 3, 3, "white").box(2, 5, 11, 2, "white").box(3, 7, 9, 2, "skin2").dot(5, 7, "ink").dot(9, 7, "ink").dot(7, 8, "red3").box(3, 9, 9, 3, "white").box(4, 12, 7, 1, "snow1").rim("ink");
    }));
  // The little router every house has got.
  const wifi = (f, lit) =>
    keep(["wifi", f & 3, lit].join(), () => make(12, 12, (c) => {
      c.box(1, 6, 10, 4, "mint1").box(1, 6, 10, 1, "mint2").box(2, 2, 1, 4, "ink2").box(9, 2, 1, 4, "ink2").dot(3, 8, lit ? "mint3" : "gold2").dot(5, 8, lit && f & 1 ? "gold3" : "mint0").dot(7, 8, lit && f & 2 ? "mint3" : "mint0").rim("ink");
    }));
  // One waiting letter.
  const slip = (c1) => keep("slip" + c1, () => make(7, 6, (c) => (c.box(1, 1, 5, 4, c1).dot(1, 1, "ink2").dot(5, 1, "ink2").dot(2, 2, "ink2").dot(4, 2, "ink2").dot(3, 3, "ink2").rim("ink"))));
  // A letter on the road, with wings that beat.
  const post = (f = 0) =>
    keep("post" + (f & 1), () => make(17, 11, (c) => {
      const y = f & 1 ? 1 : 4;
      c.box(1, y, 3, 2, "white").box(2, y + 2, 2, 1, "snow2").box(13, y, 3, 2, "white").box(13, y + 2, 2, 1, "snow2");
      c.box(4, 2, 9, 7, "snow0").box(4, 8, 9, 1, "snow2").line(4, 2, 8, 6, "snow3").line(12, 2, 8, 6, "snow3").rim("ink").box(7, 5, 3, 3, "red2").dot(7, 5, "red3");
    }));
  const HAND = ["....kk.......", "...kwwk......", "...kwwk......", "...kwwk......", "...kwwkkk....", "...kwwkwwkk..", ".kkkwwkwwkwk.", "kwwkwwwwwwwwk", "kwwwwwwwwwwwk", ".kwwwwwwwwwwk", ".kwwwwwwwwwWk", "..kwwwwwwwWk.", "...kwwwwwWk..", "...krrrrrRk..", "...krrrrrRk..", "...kkkkkkkk.."];
  const hand = () => keep("hand", () => make(13, 16, (c) => c.art(0, 0, HAND, { k: "ink", w: "white", W: "snow2", r: "red2", R: "red1" })));
  const plug = () => keep("plug", () => make(9, 9, (c) => c.oval(4, 4, 3, 3, "white").rim("ink").dot(4, 4, "rock1")));
  const mark = (name, c1, c2) =>
    keep("mark" + name + c1, () => make(13, 13, (c) => (c.oval(6, 6, 5, 5, c1).rim(c2 || "white"), mini(c, name, 3, name === "lock" ? 3 : 4, "white"))));
  const rank = (n) => keep("rank" + n, () => make(11, 11, (c) => (c.oval(5, 5, 4, 4, "ink2").rim("gold3"), digits(c, n, n > 9 ? 2 : 4, 3, "gold4"))));

  // ---- the woods
  // A fir of any height. Snow lies on the upper left of every tier.
  const fir = (h, look = 0, lean = 0) =>
    keep(["fir", h, look % 3, lean].join(), () => {
      const half = Math.max(2, Math.round(h * (0.3 + (look % 3) * 0.035))), w = half * 2 + 5, mid = half + 2;
      const trunk = h > 9 ? Math.max(2, Math.round(h * 0.14)) : 1, tiers = h < 8 ? 1 : h < 14 ? 2 : h < 24 ? 3 : 4, crown = h - trunk;
      return make(w, h + 2, (c) => {
        const sway = (y) => Math.round(lean * (1 - y / h) ** 1.5);
        for (let y = crown; y < h; y++) c.box(mid - (h > 14 ? 1 : 0), y + 1, h > 14 ? 3 : 1, 1, (i) => (i > 1 ? "wood0" : "wood1"));
        const deep = crown / (tiers + 0.35);
        for (let t = tiers - 1; t >= 0; t--) {
          const top = Math.round(t * deep * 0.92), low = Math.round(top + deep * 1.5), reach = (half * (t + 1.35)) / (tiers + 0.35);
          for (let y = top; y <= Math.min(low, crown); y++) {
            const k = (y - top) / Math.max(1, low - top), r = Math.max(0, Math.round(reach * k + (h > 12 ? hash(y, t, look) - 0.5 : 0)));
            for (let x = -r; x <= r; x++) {
              const u = r ? x / r : 0;
              let tone = u < -0.45 ? "pine3" : u < 0.25 ? "pine2" : "pine1";
              if (y >= low - 1 && h > 7) tone = (x + t) % 3 === 0 && h > 12 ? tone : u > 0 ? "pine0" : "pine1";
              if (h > 9 && hash(x, y, look) > 0.87) tone = "pine3";
              // Snow: thick at the top of the tier and thinning out below.
              const snow = k * 1.35 + u * 0.52 + hash(x >> 1, t, look + 4) * 0.34;
              if (snow < (h > 7 ? 0.66 : 0.4)) tone = u > 0.2 ? "snow2" : snow < 0.36 ? "white" : "snow1";
              c.dot(mid + x + sway(y), y + 1, tone);
            }
          }
        }
        if (h > 7) c.rim("pine0");
      });
    });
  const snowman = (f = 0, small = false) =>
    keep("snowman" + (f & 1) + small, () => small
      ? make(13, 17, (c) => {
          c.oval(6, 12, 4, 3.4, (x, y) => (x + y > 20 ? "snow2" : "white")).oval(6, 6.6, 2.6, 2.6, (x, y) => (x + y > 14 ? "snow1" : "white"));
          c.box(4, 1, 5, 3, "ink2").box(3, 4, 7, 1, "ink2").box(4, 3, 5, 1, "red2").dot(5, 6, "ink").dot(7, 6, "ink").dot(6, 7, "gold1").box(4, 9, 5, 1, "red2").box(7, 10, 1, 2, "red1").dot(6, 13, "ink");
          c.rim("snow5").line(0, f & 1 ? 8 : 10, 2, 11, "wood1").line(10, 11, 12, f & 1 ? 10 : 8, "wood1");
        })
      : make(23, 31, (c) => {
          // Three balls, each lit from the left and shaded towards the right.
          const ball = (x0, y0, r) => c.oval(x0, y0, r, r * 0.92, (x, y) => {
            const u = (x - x0) / r + ((y - y0) / r) * 0.9;
            return u > 0.95 ? "snow3" : u > 0.55 ? "snow2" : u > 0.1 ? "snow1" : "white";
          });
          ball(11, 23, 7);
          ball(11, 13.5 + (f & 1) * 0.4, 4.6);
          c.box(7, 1, 9, 6, "ink2").box(7, 1, 2, 6, "rock1").box(4, 7, 15, 2, "ink2").box(4, 7, 15, 1, "rock1").box(7, 5, 9, 2, "red2").box(7, 5, 2, 2, "red3").dot(13, 5, "gold3");
          c.box(6, 17, 11, 2, "red2").box(6, 17, 11, 1, "red3").box(13, 19, 3, 6, "red1").box(13, 19, 1, 6, "red2").box(13, 25, 3, 1, "red3");
          c.rim("snow5");
          c.box(8, 11, 2, 2, "ink").box(13, 11, 2, 2, "ink").dot(8, 11, "white").dot(13, 11, "white").box(11, 13, 4, 1, "gold1").box(11, 14, 2, 1, "gold0").dot(9, 15, "ink2").dot(10, 16, "ink2").dot(12, 16, "ink2").dot(13, 15, "ink2");
          c.box(10, 21, 2, 2, "ink2").box(10, 26, 2, 2, "ink2").box(8, 14, 1, 1, "red4").box(14, 14, 1, 1, "red4");
          const l = f & 1 ? 14 : 17, r = f & 1 ? 17 : 14;
          c.line(5, 20, 0, l, "wood1").line(1, l + 1, 1, l - 2, "wood1").line(17, 20, 22, r, "wood1").line(21, r + 1, 21, r - 2, "wood1");
        }));
  const DEER = [
    "...................bb.bb.......",
    "....................bbbbb......",
    "....................bbbEbbb....",
    "....................bbbbbbbbb..",
    "...................bbbbbbblllN.",
    "..................dbbbbbdlll...",
    ".w...............ddbbbbd.......",
    "www..bbbbbbbbbbbdddbbbd........",
    ".wwbbllllllllllbbRRbbbd........",
    "..bblllllllllbbbbrrgbbd........",
    "..bbbbllllbbbbbbbbrrbb.........",
    "..bbbbbbbbbbbbbbbbbrbb.........",
    "..dbbbbbbbbbbbbbbbbbbb.........",
    "..ddbbbbbbbbbbbbbbbbbd.........",
    "..dddbbdddddddddddbbdd.........",
    "...ddbd..........dddd..........",
  ];
  // Hip, knee and hoof of one leg, by the angle it swings at.
  function leg(c, x, y, swing, bend, tone, hoof) {
    const kx = x + Math.sin(swing) * 5,
      ky = y + Math.cos(swing) * 5,
      hx = kx + Math.sin(swing - bend) * 6,
      hy = ky + Math.cos(swing - bend) * 6;
    c.line(x, y, kx, ky, tone, 2).line(kx, ky, hx, hy, tone).line(kx + 1, ky, hx + 0.4, hy, tone);
    c.box(Math.round(hx), Math.round(hy), 2, 1, hoof);
  }
  // `f` runs through eight steps of a gallop, or a walk with `calm`.
  const deer = (f = 0, nose = false, calm = true, stand = false) =>
    keep(["deer", f & 7, nose, calm, stand].join(), () => make(33, 36, (c) => {
      const legend = { b: "wood3", l: "wood4", d: "wood2", w: "snow0", E: "ink", N: nose ? "red2" : "wood0", r: "red2", R: "red3", g: "gold3" };
      if (calm) legend.r = legend.R = legend.g = "wood3";
      const a = stand ? 0 : (f / 8) * Math.PI * 2,
        reach = stand ? 0 : calm ? 0.36 : 0.95;
      const step = (phase) => [Math.sin(a + phase) * reach, stand ? 0 : Math.max(0, Math.cos(a + phase)) * (calm ? 0.5 : 1.25)];
      const hop = calm ? 0 : Math.round(Math.sin(a) * 1.2);
      const far = calm ? Math.PI : 0.55;
      leg(c, 6, 22 + hop, step(Math.PI + far)[0], step(Math.PI + far)[1], "wood1", "ink");
      leg(c, 19, 22 + hop, step(far)[0], step(far)[1], "wood1", "ink");
      const body = make(33, 36, (v) => v.art(1, 8 + hop, DEER, legend).rim("wood0"));
      c.paste(body, 0, 0);
      leg(c, 4, 22 + hop, step(Math.PI)[0], step(Math.PI)[1], "wood2", "wood0");
      leg(c, 17, 22 + hop, step(0)[0], step(0)[1], "wood2", "wood0");
      // Antlers are two thin beams with their tines, without a rim: a rim would fill the gaps.
      for (const [dx, tone, edge] of [[3, "wood2", "wood1"], [0, "wood3", "wood1"]]) {
        const x = 21 + dx,
          y = 8 + hop;
        c.path([[x + 1, y], [x, y - 2], [x - 2, y - 4], [x - 2, y - 7]], edge).path([[x, y], [x - 1, y - 2], [x - 3, y - 4], [x - 3, y - 7]], tone);
        c.path([[x - 1, y - 3], [x + 2, y - 5], [x + 2, y - 7]], tone).path([[x - 3, y - 4], [x - 5, y - 6]], tone);
      }
      if (nose) c.glow(29, 13 + hop, 8, "red3");
      if (!calm) c.dot(20, 19 + hop, "gold4").dot(5, 17 + hop, "gold2");
    }));
  const FAWN = ["..........a..a..", "..........a.a.a.", "...........aaa..", "..........b.a...", "..........bbbb..", "..........bbEbb.", ".w.......dbbbbN.", "wbbbbbbbbbbb....", ".bllllllbbbd....", ".bbbbbbbbbbd....", ".dbwwwwwwbbd...."];
  // The same animal for a map seen from further up.
  const fawn = (f = 0) =>
    keep("fawn" + (f & 3), () => make(18, 17, (c) => {
      c.paste(make(18, 17, (v) => v.art(1, 5, FAWN.slice(4), { b: "wood3", l: "wood4", d: "wood2", w: "snow0", E: "ink", N: "wood0" }).rim("wood0")), 0, 0);
      c.art(1, 1, FAWN.slice(0, 4), { a: "wood2", b: "wood3" });
      const k = [0, 1, 0, -1][f & 3];
      for (const [x, d, tone] of [[4, -k, "wood1"], [11, k, "wood1"], [2, k, "wood2"], [10, -k, "wood2"]]) c.line(x, 12, x + d, 14, tone).dot(x + d, 15, "wood0");
    }));
  const rabbit = (f = 0) =>
    keep("rabbit" + (f & 1), () => make(11, 10, (c) => {
      const y = f & 1 ? 0 : 1;
      c.oval(4, 6 + y, 3, 2, "snow0").oval(8, 4 + y, 1.4, 1.4, "white").box(6, y, 1, 4, "snow0").box(8, y, 1, 3, "snow1").dot(9, 4 + y, "ink").dot(1, 5 + y, "white").rim("snow4");
    }));
  const bird = (f = 0) =>
    keep("bird" + (f & 1), () => make(9, 5, (c) => (f & 1 ? c.line(0, 3, 3, 1, "ink2").line(5, 1, 8, 3, "ink2").box(3, 2, 3, 1, "ink2") : c.line(0, 0, 3, 2, "ink2").line(5, 2, 8, 0, "ink2").box(3, 3, 3, 1, "ink2"))));
  const stone = (n) =>
    keep("stone" + (n % 3), () => make(10, 7, (c) => c.oval(4.5, 4, 3 + (n % 2), 2, (x, y) => (x + y > 9 ? "rock1" : x + y > 6 ? "rock2" : "rock3")).box(3, 1, 4, 2, "white").box(2, 2, 3, 1, "snow1").rim("rock0")));
  const lamp = (lit = true) =>
    keep("lamp" + lit, () => make(9, 21, (c) => {
      c.box(4, 6, 1, 14, "rock1").box(3, 18, 3, 2, "rock1").box(2, 2, 5, 5, lit ? "gold3" : "blue4").box(3, 3, 2, 2, lit ? "gold4" : "white").box(1, 1, 7, 1, "rock1").rim("ink").box(2, 0, 5, 1, "white");
      if (lit) c.glow(4, 4, 14, "gold2");
    }));
  // The tree on the square of the first town.
  const yule = (f = 0, small = false) =>
    keep("yule" + (f & 3) + small, () => {
      const h = small ? 22 : 44,
        tree = fir(h, 1),
        pad = small ? 2 : 6;
      return make(tree.w + pad * 2, h + (small ? 5 : 9), (c) => {
        const mid = pad + (tree.w >> 1),
          top = small ? 3 : 6;
        c.paste(tree, pad, top);
        // Garlands sag from side to side, with a lamp at every third dot.
        const rows = small ? 3 : 6;
        for (let i = 0; i < rows; i++) {
          const y = top + h * (0.24 + (i / rows) * 0.62),
            r = (tree.w / 2 - 2) * (0.24 + (i / rows) * 0.7);
          for (let x = -r; x <= r; x++) {
            const gx = Math.round(mid + x),
              gy = Math.round(y + (1 - (x / r) ** 2) * (small ? 1.5 : 3) + (x / r) * 1.5);
            if (!c.has(gx, gy)) continue;
            const n = Math.round(x + r);
            if (n % 4 === 0) {
              const v = BULBS[((n >> 2) + i + f) & 3];
              c.dot(gx, gy, v);
              if (!small) c.dot(gx, gy + 1, v).dot(gx + 1, gy, "gold4").dot(gx + 1, gy + 1, v);
              if ((n >> 2) % 2 === 0) c.glow(gx, gy, small ? 3 : 5, v);
            } else if (!small) c.dot(gx, gy, "gold1");
          }
        }
        const s = small ? 1 : 2,
          y = small ? 2 : 4;
        const star = make(c.w, c.h, (v) => {
          v.poly([[mid, y - s * 2], [mid + s, y - s + 1], [mid + s * 2.4, y], [mid + s, y + s], [mid + s * 1.6, y + s * 2.4], [mid, y + s * 1.4], [mid - s * 1.6, y + s * 2.4], [mid - s, y + s], [mid - s * 2.4, y], [mid - s, y - s + 1]], (x) => (x < mid ? "gold4" : "gold2"));
          v.rim("gold0");
        });
        c.paste(star, 0, 0).glow(mid, y, small ? 9 : 16);
        if (!small) c.paste(parcel(0, true), 1, h - 3).paste(parcel(2, true), tree.w + pad - 6, h - 4).paste(parcel(4, true), 9, h - 2);
      });
    });
  // Santa from the side, leaning into the wind.
  const DRIVER = [
    ".......kkkkkk.....",
    "..kk.kkoorrrrk....",
    ".kwwkkoorrrrrrk...",
    "kwwwwkorrrrrrrRk..",
    "kwwwWkkkrrrrrRRk..",
    ".kWWk..kkkkkkkkkk.",
    "..kk..kwwwwwwwwwwk",
    "......kwwwwwwwwwWk",
    ".......kwwsllllsk.",
    "......kwwwslwwlsk.",
    "......kwwwsslEssk.",
    "......kwwwwspEsNNk",
    "......kwwwwppsssnk",
    ".....kwwwwwwwwwwwk",
    ".....kwwwWwwwwwwwk",
    ".....kwwwwWWwwwWk.",
    "......kwwwwwwwwwk.",
    "......kWwwwwwwWk..",
    ".......kkWwwwWk...",
    ".........kkkkk....",
  ];
  const TEAM = 34;
  // The sleigh crosses the sky: a curved body on gold runners, the sack behind
  // Santa, and three reindeer at a gallop. The reins run behind their heads.
  const sleigh = (f = 0) =>
    keep("sleigh" + (f & 7), () => make(56 + TEAM * 3, 56, (c) => {
      const rock = [0, 0, 1, 1, 1, 1, 0, 0][f & 7],
        up = (i) => 10 - i * 5 + Math.round(Math.sin(((f + i * 3) / 8) * Math.PI * 2) * 1.4);
      const cart = make(56, 56, (v) => {
        // Sack and what looks out of it.
        v.paste(parcel(1), 13, 1).box(9, 4, 9, 8, "blue2").box(12, 4, 2, 8, "white").box(9, 4, 9, 1, "blue3");
        v.path([[25, 14], [25, 4], [27, 2], [29, 3], [30, 5]], "white", 2).box(25, 11, 2, 1, "red2").box(25, 8, 2, 1, "red2").box(25, 5, 2, 1, "red2").box(28, 2, 1, 2, "red2");
        v.oval(18, 20, 11, 10, (x, y) => (x + y > 46 ? "wood1" : x + y > 39 ? "wood2" : x < 13 && y < 21 ? "wood4" : "wood3"));
        v.path([[9, 12], [15, 14], [22, 14], [27, 12]], "gold2").path([[9, 13], [15, 15], [22, 15], [27, 13]], "wood1");
        v.rim("ink");
      });
      const man = make(56, 56, (v) => {
        const legend = { ...SKIN, ...SUIT.toy };
        v.oval(36, 29, 8, 9, (x) => (x < 31 ? "red3" : x > 40 ? "red1" : "red2")).box(28, 31, 17, 3, "ink2").rim("ink");
        v.art(27, 5, DRIVER, legend);
        // The arm and the mitten that hold the reins.
        v.line(38, 26, 46, 27, "red2", 4).line(38, 26, 45, 26, "red3").box(46, 25, 3, 6, "white").box(49, 26, 4, 4, "pine2").box(49, 26, 4, 1, "pine3");
        for (const [x, y, w] of [[38, 30, 8], [39, 25, 7], [46, 24, 3], [46, 31, 3], [49, 25, 4], [49, 30, 4]]) v.box(x, y, w, 1, "ink");
        v.box(53, 26, 1, 4, "ink");
      });
      const body = make(56, 56, (v) => {
        v.poly([[2, 20], [8, 18], [11, 26], [16, 30], [34, 30], [40, 28], [44, 22], [50, 20], [54, 23], [53, 27], [49, 27], [47, 33], [43, 40], [36, 43], [14, 43], [7, 39], [4, 31]], (x, y) => (y > 39 ? "red0" : y > 35 || x > 46 ? "red1" : y < 33 ? "red3" : "red2"));
        v.rim("ink");
        v.path([[3, 19], [8, 18], [11, 26], [16, 30], [34, 30], [40, 28], [44, 22], [50, 20], [54, 22]], "gold2", 2).path([[3, 19], [8, 18], [11, 25], [16, 29]], "gold3");
        v.path([[14, 38], [19, 35], [24, 38], [29, 35], [34, 38], [39, 35]], "gold2").dot(19, 34, "gold4").dot(29, 34, "gold4").dot(39, 34, "gold4");
        v.oval(3, 18, 2, 2, "gold3").oval(53, 24, 2, 2, "gold3");
        const run = [[1, 50], [40, 50], [48, 48], [53, 43], [53, 39], [50, 38]];
        v.path(run.map(([x, y]) => [x, y + 1]), "ink", 2).path(run, "gold2", 2).path(run.map(([x, y]) => [x, y - 1]), "gold4");
        for (const x of [15, 36]) v.line(x, 44, x - 2, 49, "gold1", 2).line(x + 5, 44, x + 7, 49, "gold1", 2);
      });
      for (const v of [cart, man, body]) c.paste(v, 0, 2 + rock);
      // Reins hang from the hand to every collar.
      const hold = [53, 30 + rock];
      for (let i = 0; i < 3; i++) {
        const x = 56 + i * TEAM,
          y = up(i);
        const collar = [x + 18, y + 18],
          tail = i ? [56 + (i - 1) * TEAM + 21, up(i - 1) + 19] : hold;
        c.path([tail, [(tail[0] + collar[0]) / 2, Math.max(tail[1], collar[1]) + 2], collar], "wood1");
      }
      for (let i = 0; i < 3; i++) c.paste(deer(f + i * 3, i === 2, false), 56 + i * TEAM, up(i));
      c.lights = [{ x: 56 + 2 * TEAM + 29, y: up(2) + 13, r: 12, c: "red3" }, { x: 40, y: 20, r: 16, c: "gold2" }];
    }));
  // A picture in one colour, kept with the picture itself.
  const flash = (cel, tone) => {
    cel.flats ||= {};
    return (cel.flats[tone] ||= cel.flat(tone));
  };

  const coin = () =>
    keep("coin", () => make(12, 12, (c) => {
      c.oval(5.5, 5.5, 5, 5, (x, y) => (x + y > 14 ? "gold1" : x + y < 7 ? "gold3" : "gold2"));
      for (const [x, y] of [[4, 0], [5, 0], [6, 0], [7, 0]]) c.dot(x, y, "gold3");
      c.art(3, 3, ["..GG..", "GGGGGG", ".GGGG.", ".GGGG.", ".G..G."], { G: "gold4" }).art(3, 8, [".o..o."], { o: "gold0" });
    }));
  // The mark of the game: a parcel in a hurry.
  const brand = () =>
    keep("brand", () => make(30, 21, (c) => {
      c.box(1, 7, 6, 2, "red3").box(0, 11, 8, 2, "red3").box(3, 15, 5, 2, "red3");
      c.box(12, 6, 16, 14, (i, j) => (j < 3 ? "red3" : i > 11 ? "red1" : "red2")).box(18, 6, 4, 14, (i) => (i < 2 ? "gold4" : "gold3")).box(12, 9, 16, 1, "red0");
      c.box(14, 1, 5, 4, "gold2").box(15, 2, 2, 2, "gold0").box(21, 1, 5, 4, "gold2").box(23, 2, 2, 2, "gold0").box(18, 3, 4, 3, "gold3").rim("ink");
    }));
  return {
    house, hut, speck, santa, elf, sack, santaFace, badge, machine, box, chip, cottage, pip, cap, wifi, slip, post, hand, plug, letter, parcel, junk, imp, wish, mark, rank,
    fir, snowman, deer, fawn, rabbit, bird, stone, lamp, yule, sleigh, flash, coin, brand, BULBS,
  };
})();

// The page asks for its icons by name. They keep their names and change their
// drawing, so that nothing else has to know. game.js puts them into the page.
document.addEventListener("DOMContentLoaded", () => {
  const symbol = (name) => document.getElementById("i-" + name);
  const swap = (el, box, markup) => {
    for (const a of ["fill", "stroke", "stroke-linecap", "stroke-linejoin", "stroke-width"]) el.removeAttribute(a);
    el.setAttribute("viewBox", box);
    el.setAttribute("shape-rendering", "crispEdges");
    el.innerHTML = markup;
  };
  const names = [...Object.keys(Pix.GLYPHS), ...Object.keys(Pix.turned)];
  for (const el of document.querySelectorAll('symbol[id^="i-"]')) if (names.includes(el.id.slice(2))) swap(el, "0 0 12 12", Pix.glyphMarkup(el.id.slice(2)));
  const picture = (name, cel, live, box = `0 0 ${cel.w} ${cel.h}`) => symbol(name) && swap(symbol(name), box, cel.paths(live));
  picture("santa", Cast.santaFace("toy"), {}, "0 -1 38 38");
  picture("coin", Cast.coin(), {});
  // Its roof takes the colour of whoever lives there.
  picture("cabin", Cast.hut("toy", 0), { red0: ["currentColor", "#1a103a80"], red1: ["currentColor", "#1a103a55"], red2: ["currentColor"], red3: ["currentColor", "#fff6d855"] }, "0 0 20 20");
  picture("postmark", Cast.brand(), {});
});
