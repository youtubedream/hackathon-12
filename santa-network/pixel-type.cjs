"use strict";
// Dots only stay square when letters and icons are drawn at whole multiples of
// their own grid, and pixel art lives from few colours. The other stylesheets
// choose sizes and colours freely, so this reads all of them and writes
// pixel-type.css, which repeats each of those rules with the nearest size that
// fits and the nearest colour of the palette. Run it again whenever one of them
// has changed:
//   node pixel-type.cjs            writes pixel-type.css
//   node pixel-type.cjs --check    fails if it is out of date
const fs = require("node:fs");
const path = require("node:path");
const file = (p) => path.join(__dirname, p);
const OUT = "pixel-type.css";

// The sheets of the page in the order in which they are linked, without ours.
const sheets = () =>
  [...fs.readFileSync(file("index.html"), "utf8").matchAll(/<link rel="stylesheet" href="([\w-]+\.css)"/g)].map((m) => m[1]).filter((n) => !n.startsWith("pixel"));

// Rules with the @media blocks around them. Keyframes have no selectors.
function rules(css) {
  const out = [],
    around = [];
  let from = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      const head = text.slice(from, i).trim().replace(/\s+/g, " ");
      const close = text.indexOf("}", i),
        open = text.indexOf("{", i + 1);
      if (head.startsWith("@") && (open < 0 || close < open)) i = close;
      else if (head.startsWith("@")) around.push(head);
      else {
        if (!around.some((a) => a.startsWith("@keyframes"))) out.push({ around: [...around], selector: head, body: text.slice(i + 1, close) });
        i = close;
      }
      from = i + 1;
    } else if (text[i] === "}") {
      around.pop();
      from = i + 1;
    } else if (text[i] === ";") from = i + 1;
  }
  return out;
}
const parts = (body) => {
  const out = [];
  let depth = 0,
    from = 0;
  for (let i = 0; i <= body.length; i++) {
    if (body[i] === "(") depth++;
    else if (body[i] === ")") depth--;
    else if ((body[i] === ";" && !depth) || i === body.length) {
      const d = body.slice(from, i).trim(),
        at = d.indexOf(":");
      if (at > 0) out.push([d.slice(0, at).trim(), d.slice(at + 1).trim()]);
      from = i + 1;
    }
  }
  return out;
};
const split = (value, by) => {
  const out = [];
  let depth = 0,
    word = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === by && !depth) {
      if (word.trim()) out.push(word.trim());
      word = "";
    } else word += ch;
  }
  if (word.trim()) out.push(word.trim());
  return out;
};

// Letters come in two cuts, ten and twelve dots high.
const PLAIN = [[10.6, 10], [16.6, 12], [21.6, 20], [27, 24], [33, 30], [38, 36], [44, 40], [54, 48], [Infinity, 60]],
  FINE = [[10.6, 10], [13.6, 12], [16.6, 15], [19, 18], [22, 20], [27, 24], [33, 30], [38, 36], [44, 40], [54, 48], [Infinity, 60]];
const near = (px, table) => table.find(([to]) => px <= to)[1];
const family = (size) => (size % 12 === 0 || size === 18 ? "Pixel12" : "Pixel10");
const letters = (size) => `font-size:${size}px;font-family:var(--${family(size)})`;
function type(value) {
  const px = /^([\d.]+)px$/.exec(value);
  if (px) return [letters(near(+px[1], PLAIN)), letters(near(+px[1], FINE))];
  if (/^(inherit|1em|100%)$/.test(value)) return null;
  return [`font-size:max(12px,round(nearest,${value},var(--dots)));font-family:var(--Pixel12)`];
}
function side(prop, value) {
  const px = /^([\d.]+)px$/.exec(value);
  if (px) return [`${prop}:${Math.max(12, Math.round(+px[1] / 12) * 12)}px`, `${prop}:${Math.max(12, Math.round(+px[1] / 6) * 6)}px`];
  if (/^([\d.]+em|[\d.]+%|clamp\(.*\))$/.test(value) && value !== "100%") return [`${prop}:max(12px,round(nearest,${value},var(--dots)))`];
  return null;
}
// What floats with a soft shadow gets the frame. Hard edges stay as they are.
function shadow(value) {
  const list = split(value, ",");
  if (!list.length || value === "none" || value.includes("!important")) return null;
  const soft = list.filter((l) => !l.startsWith("inset") && parseFloat(split(l.replace(/#\w+|rgba?\(.*?\)|var\(.*?\)|currentColor/g, ""), " ")[2] || 0) > 0);
  if (!soft.length) return null;
  const hard = list.filter((l) => !soft.includes(l) && !/^0 0 0 1px/.test(l) && !/^0 2px 0/.test(l));
  return [`box-shadow:${[...hard.map((l) => l.replace(/#[\da-f]{3,8}\b/gi, (h) => snap(h, true))), ...(hard.some((l) => !l.startsWith("inset")) ? [] : ["var(--frame)"])].join(",")}`];
}
// ---- colours. Surfaces are parchment or night, letters are ink or moonlight,
// and whatever has a colour of its own takes the closest one of the game's.
const HUES = [
  "#591432", "#97213d", "#d33a40", "#f2645a", "#ffa07c", "#99491f", "#dc8421", "#f9bf3b", "#ffe57d", "#fff0b4",
  "#10323d", "#17504f", "#22705a", "#3a9363", "#74bb76", "#0b4f50", "#128170", "#33c088", "#9bf0b9",
  "#1f2c70", "#2a50aa", "#3f80e0", "#74b6f6", "#bfe2ff", "#381b57", "#64308c", "#9850c0", "#d08fee", "#643538", "#94523c",
];
// Lightness from which each step holds.
const SURFACE = [[0.965, "#fff8e4"], [0.93, "#fbedc8"], [0.88, "#f3dfae"], [0.81, "#e2c88f"], [0.7, "#bfa277"], [0.58, "#6d78b4"], [0.47, "#515ca0"], [0.385, "#3d4585"], [0.32, "#2f3669"], [0.26, "#23284f"], [0.2, "#1b1c36"], [0, "#13142a"]];
const LETTER = [[0.985, "#ffffff"], [0.93, "#fff8e4"], [0.86, "#dfe4fb"], [0.76, "#c0c8ee"], [0.64, "#99a3d4"], [0.55, "#7a6a86"], [0.42, "#5f4c6c"], [0, "#2b1f3d"]];
const lab = (rgb) => {
  const [r, g, b] = rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hues = HUES.map((h) => [h, lab(rgb(h))]);
function snap(hex, surface) {
  let h = hex.toLowerCase();
  if (h.length < 6) h = "#" + [...h.slice(1)].map((c) => c + c).join("");
  const alpha = h.slice(7),
    [l, a, b] = lab(rgb(h)),
    chroma = Math.hypot(a, b);
  const vivid = chroma > (l < 0.42 ? 0.062 : l > 0.9 ? 0.05 : 0.075);
  if (!vivid) return (surface ? SURFACE : LETTER).find(([from]) => l >= from)[1] + alpha;
  let best = "",
    least = Infinity;
  for (const [name, [L, A, B]] of hues) {
    const d = (l - L) ** 2 * 1.4 + (a - A) ** 2 * 3 + (b - B) ** 2 * 3;
    if (d < least) [best, least] = [name, d];
  }
  return best + alpha;
}
function colours(prop, value) {
  if (/url\(/.test(value) || !/#[\da-f]{3}|\brgb/i.test(value)) return null;
  const surface = /^(background|border|outline|--(paper|deep|slot|edge|rule|light|card|line|console|console-bar|console-line|console-active|pad)$)/.test(prop);
  const made = value
    .replace(/rgba?\(([^)]*)\)/g, (_, inner) => {
      const n = inner.split(/[\s,/]+/).filter(Boolean),
        alpha = n[3] ? (n[3].endsWith("%") ? parseFloat(n[3]) / 100 : +n[3]) : 1;
      return "#" + n.slice(0, 3).map((v) => (+v).toString(16).padStart(2, "0")).join("") + (alpha < 1 ? Math.round(alpha * 255).toString(16).padStart(2, "0") : "");
    })
    .replace(/#[\da-f]{3,8}\b/gi, (hex) => snap(hex, surface));
  return `${prop}:${made}`;
}
function sheet() {
  const plain = [],
    fine = [];
  for (const name of sheets())
    for (const { around, selector, body } of rules(fs.readFileSync(file(name), "utf8"))) {
      // The shapes on the map are not seen.
      if (/^#map\b|^\.(station|track|cell)\b|^#(stations|survey|villages)\b/.test(selector)) continue;
      const a = [],
        b = [];
      const drawn = split(selector, ",").every((s) => /(\.icon|svg)[^ >+~]*$/.test(s));
      for (const [prop, raw] of parts(body)) {
        const loud = /!important/.test(raw) ? "!important" : "",
          value = raw.replace(/\s*!important/, "").trim();
        let made = null;
        if (selector === ":root" && !/^--|^color$|^background$/.test(prop)) continue;
        const tint = prop === "box-shadow" ? null : colours(prop, raw);
        if (tint) a.push(tint);
        if (prop === "font-size") made = type(value);
        else if (prop === "font" && value !== "inherit") {
          const size = split(value, " ").find((w) => /^[\d.]+(px|em)|^clamp/.test(w))?.split("/")[0];
          if (size) made = type(size);
        } else if (drawn && (prop === "width" || prop === "height")) made = side(prop, value);
        else if (prop === "box-shadow") made = shadow(raw) || (colours(prop, raw) && [colours(prop, raw)]);
        else if (prop === "font-family") made = ["font-family:var(--Pixel12)"];
        if (!made) continue;
        a.push(/!important/.test(made[0]) ? made[0] : made[0].replaceAll(";", loud + ";") + loud);
        if (made[1] && made[1] !== made[0]) b.push(made[1].replaceAll(";", loud + ";") + loud);
      }
      const wrap = (list) => around.map((w) => w + "{").join("") + `${selector}{${list.join(";")}}` + "}".repeat(around.length);
      if (a.length) plain.push(wrap(a));
      if (b.length) fine.push(wrap(b));
    }
  return `/* Generated by node pixel-type.cjs from the other stylesheets. Do not edit. */\n${plain.join("\n")}\n@media (min-resolution:1.9dppx){\n${fine.join("\n")}\n}\n`;
}
module.exports = { sheet, OUT };
if (require.main === module) {
  const made = sheet();
  if (process.argv[2] === "--check") {
    if (fs.readFileSync(file(OUT), "utf8") !== made) {
      console.error(OUT + " is out of date. Run node pixel-type.cjs");
      process.exitCode = 1;
    }
  } else fs.writeFileSync(file(OUT), made);
}
