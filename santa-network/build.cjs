"use strict";
// Optional single-file distribution. The unpacked index.html works on its own too.
const fs = require("node:fs");
const path = require("node:path");
const file = (p) => path.join(__dirname, p);
const read = (p) => fs.readFileSync(file(p), "utf8");
const escapeHTML = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const licenseTitles = {
  lucide: "Lucide · ISC / MIT",
  mdi: "Material Design Icons · Pictogrammers",
  "apache-2.0": "Apache License 2.0",
  openmoji: "OpenMoji · CC BY-SA 4.0",
  twemoji: "Twemoji · CC BY 4.0",
  "twemoji-package": "@twemoji/svg · MIT",
  outfit: "Outfit · SIL OFL 1.1",
  sfx: "Wyzowl SFX Kit · CC0 1.0",
  rounded: "M PLUS Rounded 1c · SIL OFL 1.1",
  "fusion-pixel": "Fusion Pixel Font · SIL OFL 1.1",
};
// Keep the playable copy and the written reference index in sync. Only
// explicit HTTPS links from a row are turned into anchors.
function guiReferences() {
  const groups = [];
  for (const line of read("GUI-SOURCES.md").split("\n")) {
    if (line.startsWith("## ")) {
      groups.push({ title: line.slice(3), items: [] });
    } else if (line.startsWith("|") && !line.startsWith("|対象") && !line.startsWith("|---")) {
      const [, name, refs, scope] = line.split("|");
      const links = [...refs.matchAll(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g)].map(
        ([, label, url]) =>
          `<a href="${escapeHTML(url).replaceAll('"', "&quot;")}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`,
      );
      if (!name || !scope || !links.length) throw new Error("Incomplete GUI source row: " + line);
      groups
        .at(-1)
        .items.push(
          `<p><strong>${escapeHTML(name)}</strong><br>${links.join(" ・ ")}<br>${escapeHTML(scope)}</p>`,
        );
    }
  }
  const content = groups
    .filter((g) => g.items.length)
    .map(
      (g) =>
        `<details><summary>${escapeHTML(g.title)}の参考場面</summary><div class="references">${g.items.join("\n")}</div></details>`,
    );
  return '<template id="guiReferences">' + content.join("\n") + "</template>";
}
// The unbundled index works as a file as well. Generate its reference
// template from the same Markdown so local users have clickable sources
// without fetching Markdown or running a server.
function referenceAsset() {
  return (
    "// Generated from GUI-SOURCES.md with node build.cjs --sync-references.\n" +
    'document.body.insertAdjacentHTML("beforeend",' +
    JSON.stringify(guiReferences()) +
    ");\n"
  );
}
function licenses() {
  const rows = fs
    .readdirSync(file("assets/licenses"))
    .filter((p) => p.endsWith(".txt"))
    .sort()
    .map((name) => {
      const title = licenseTitles[path.basename(name, ".txt")] ?? name;
      return `<details><summary>${escapeHTML(title)}</summary><pre>${escapeHTML(read("assets/licenses/" + name))}</pre></details>`;
    });
  return `<template id="bundledLicenses"><details><summary>素材とクレジット</summary><pre>${escapeHTML(read("CREDITS.md"))}</pre></details>${rows.join("\n")}</template>`;
}
function bundle(web = false) {
  const css = (filename) =>
    read(filename).replace(
      /assets\/[\w-]+\.woff2/g,
      (name) => "data:font/woff2;base64," + fs.readFileSync(file(name)).toString("base64"),
    );
  const html = read("index.html")
    .replace(" data-lab", web ? " data-lab" : "")
    .replace(
      /<link rel="stylesheet" href="([\w-]+\.css)"\s*\/?>/g,
      (_, name) => `<style>${css(name)}</style>`,
    )
    .replace('<script src="assets/references.js"></script>', () => guiReferences())
    .replace(/<script src="([^"]+)"><\/script>/g, (_, name) => `<script>${read(name)}</script>`)
    .replace("</body>", () => licenses() + "\n</body>");
  if (/<script src=|<link rel="stylesheet"|url\(["']?assets\//.test(html))
    throw new Error("Some assets were not inlined");
  return html;
}
if (require.main === module && process.argv[2] === "--sync-references") {
  fs.writeFileSync(file("assets/references.js"), referenceAsset());
} else if (require.main === module && process.argv[2] === "--web") {
  const dir = path.resolve(process.argv[3]);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), bundle(true));
  for (const name of ["lab.mjs", "lab-topology.mjs"])
    fs.copyFileSync(file(name), path.join(dir, name));
} else if (require.main === module) {
  const out = path.resolve(process.argv[2] || "Santa-Network.html");
  if (out === file("index.html")) throw new Error("Choose an output file other than index.html");
  fs.writeFileSync(out, bundle());
  console.log(out);
}
module.exports = { bundle, referenceAsset };
