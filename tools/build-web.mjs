// 把 src/*.js 拼成单文件、压缩 Web 资源并同步到 Android assets。
// 环境变量 MINIFY_WEB=0 可跳过压缩（仅用于对比构建体积）。
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { minifyCss, minifyHtml, minifyJs } from "./minify.mjs";

const LF = String.fromCharCode(10);
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const modules = ["src/reminders.js", "src/quick-add.js", "src/store.js", "src/native.js", "src/ui.js", "src/app.js"];
const parts = [];

for (const relative of modules) {
  const source = await readFile(join(root, relative), "utf8");
  const kept = source.split(LF).filter((line) => !line.startsWith("import "));
  const code = kept.join(LF).replace(/^export /gm, "");
  parts.push("// " + relative + LF + code);
}

const bundle = "(function () {" + LF + '"use strict";' + LF + parts.join(LF) + LF + "})();" + LF;

const minifyEnabled = process.env.MINIFY_WEB !== "0";

function compress(label, source, compressFn, validate) {
  if (!minifyEnabled) return source;
  try {
    const output = compressFn(source);
    if (validate) validate(output);
    return output;
  } catch (error) {
    console.warn("[build-web] " + label + " 压缩失败，回退未压缩输出：" + error.message);
    return source;
  }
}

function assertCompilable(code) {
  new vm.Script(code);
}

function gzipSize(text) {
  return gzipSync(Buffer.from(text, "utf8"), { level: 9 }).length;
}

const bundleMin = compress("app.bundle.js", bundle, minifyJs, assertCompilable);
const cssMin = compress("styles.css", await readFile(join(root, "styles.css"), "utf8"), minifyCss);
const favicon = await readFile(join(root, "favicon.svg"), "utf8");

let html = await readFile(join(root, "index.html"), "utf8");
const scriptPattern = /<script[^>]*\bsrc="src\/app\.js"[^>]*><\/script>/;
if (!scriptPattern.test(html)) throw new Error("index.html 中未找到 src/app.js 的 script 标签，无法替换为 app.bundle.js");
html = html.replace(scriptPattern, '<script src="app.bundle.js"></script>');
const htmlMin = compress("index.html", html, minifyHtml);

const files = [
  { name: "app.bundle.js", before: bundle, after: bundleMin },
  { name: "styles.css", before: await readFile(join(root, "styles.css"), "utf8"), after: cssMin },
  { name: "index.html", before: html, after: htmlMin },
  { name: "favicon.svg", before: favicon, after: favicon },
];

const www = join(root, "www");
await rm(www, { recursive: true, force: true });
await mkdir(www, { recursive: true });
await writeFile(join(www, "app.bundle.js"), bundleMin, "utf8");
await writeFile(join(www, "styles.css"), cssMin, "utf8");
await writeFile(join(www, "index.html"), htmlMin, "utf8");
await writeFile(join(www, "favicon.svg"), favicon, "utf8");

const assets = join(root, "android/app/src/main/assets/www");
await rm(assets, { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await cp(www, assets, { recursive: true });

function byteLength(text) {
  return Buffer.byteLength(text, "utf8");
}

function formatBytes(value) {
  return value.toLocaleString("en-US");
}

function formatDelta(before, after) {
  if (before === after) return "unchanged";
  const percent = ((after - before) / before) * 100;
  return formatBytes(after) + " B (" + (percent >= 0 ? "+" : "") + percent.toFixed(1) + "%)";
}

let totalBefore = 0;
let totalAfter = 0;
let gzipBefore = 0;
let gzipAfter = 0;
console.log("[build-web] " + (minifyEnabled ? "minified www" : "raw www (MINIFY_WEB=0)"));
for (const file of files) {
  const beforeBytes = byteLength(file.before);
  const afterBytes = byteLength(file.after);
  totalBefore += beforeBytes;
  totalAfter += afterBytes;
  gzipBefore += gzipSize(file.before);
  gzipAfter += gzipSize(file.after);
  console.log(
    "  " + file.name.padEnd(15, " ") +
    " " + formatBytes(beforeBytes).padStart(9, " ") +
    " -> " + formatDelta(beforeBytes, afterBytes) +
    " | gzip " + formatBytes(gzipSize(file.before)) + " -> " + formatBytes(gzipSize(file.after))
  );
}
const totalPercent = ((totalAfter - totalBefore) / totalBefore) * 100;
const gzipPercent = ((gzipAfter - gzipBefore) / gzipBefore) * 100;
console.log(
  "  " + "total".padEnd(15, " ") +
  " " + formatBytes(totalBefore).padStart(9, " ") +
  " -> " + formatBytes(totalAfter) + " B (" + totalPercent.toFixed(1) + "%)" +
  " | gzip " + formatBytes(gzipBefore) + " -> " + formatBytes(gzipAfter) + " B (" + gzipPercent.toFixed(1) + "%)"
);
console.log("[build-web] www + android assets synced: " + assets);
