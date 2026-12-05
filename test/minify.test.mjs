// tools/minify.mjs 的安全性测试：压缩前后语义一致（node:test）。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";
import { minifyCss, minifyHtml, minifyJs } from "../tools/minify.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BT = String.fromCharCode(96);
const DOLLAR = String.fromCharCode(36);
const MODULES = ["src/reminders.js", "src/quick-add.js", "src/store.js", "src/native.js", "src/ui.js", "src/app.js"];
const LF = String.fromCharCode(10);

function run(code) {
  const context = { result: undefined };
  vm.runInNewContext(code, context, { timeout: 2000 });
  return JSON.stringify(context.result === undefined ? null : context.result);
}

function assertSame(source) {
  const minified = minifyJs(source);
  assert.equal(run(minified), run(source), "压缩前后行为不一致");
  return minified;
}

async function readBundleSource() {
  const parts = [];
  for (const relative of MODULES) {
    const source = await readFile(join(root, relative), "utf8");
    const kept = source.split(LF).filter((line) => !line.startsWith("import "));
    parts.push("// " + relative + LF + kept.join(LF).replace(/^export /gm, ""));
  }
  return "(function () {" + LF + '"use strict";' + LF + parts.join(LF) + LF + "})();" + LF;
}

test("minifyJs：删除注释但保留字符串里的注释符号", () => {
  const source = [
    "var a = \"http://example.com/*not-comment*/\"; // 行注释",
    "var b = '/* also */';",
    "/* 块注释",
    "   跨行 */",
    "var c = 1; // 行尾",
    "result = [a, b, c];",
  ].join(LF);
  const minified = assertSame(source);
  assert.ok(minified.includes("http://example.com/*not-comment*/"));
  assert.ok(!minified.includes("行注释"));
});

test("minifyJs：保留字符串转义与中文", () => {
  const source = [
    "var quote = \"a\\\"b\\nc\";",
    "var path = 'C:\\\\temp\\\\file.js';",
    "var zh = \"今天 9 点提醒\";",
    "result = [quote, path, zh];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：正则字面量与除法不混淆", () => {
  const source = [
    "var a = 20, b = 2, c = 5;",
    "var re = /a\\/b[/*]c/g;",
    "var divided = a / b / c;",
    "var text = \"/* keep */ // keep\";",
    "var matched = /^\\d+$/.test(\"123\");",
    "var spaced = /a b/.test(\"a b\");",
    "result = [re.source, divided, text, matched, spaced];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：ASI 敏感换行（return/++/表达式续行）", () => {
  const source = [
    "function early() {",
    "  return",
    "  42;",
    "}",
    "var a = 1;",
    "var b = 1;",
    "a",
    "++b;",
    "var f = function (x) { return x + 1; };",
    "var called = f",
    "(2);",
    "result = [early(), a, b, called];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：正则出现在 if 语句体与块之后", () => {
  const source = [
    "var ok = false;",
    "if (true) /re/.test(\"re\") && (ok = true);",
    "function noop() {}",
    "var tail = 4;",
    "result = [ok, tail];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：可选链与三元中的小数点", () => {
  const source = [
    "var a = { b: 2 };",
    "var x = a?.b ?? 0;",
    "var y = true ? .5 : 1;",
    "result = [x, y];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：模板字符串（含嵌套表达式、注释符号、反引号转义）", () => {
  const source = [
    "var name = \"世界\";",
    "var n = 1;",
    "var t = " + BT + "hello " + DOLLAR + "{name} v" + DOLLAR + "{n + 1} // not comment /* nor block */" + BT + ";",
    "var nested = " + BT + "a" + DOLLAR + "{" + BT + "b" + DOLLAR + "{n}" + BT + "}c" + BT + ";",
    "var brace = " + BT + "}" + DOLLAR + "{ { k: 1 }.k }{" + BT + ";",
    "result = [t, nested, brace];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：小于号与感叹号相邻不被合并", () => {
  const source = [
    "var a = 1, b = 0;",
    "var lt = a < !b;",
    "var notEqual = a != b;",
    "result = [lt, notEqual];",
  ].join(LF);
  assertSame(source);
});

test("minifyJs：对真实源码打包结果保持可编译且体积显著下降", async () => {
  const source = await readBundleSource();
  const minified = minifyJs(source);
  assert.doesNotThrow(() => new vm.Script(minified), "压缩后的 bundle 必须可编译");
  assert.ok(minified.length < source.length, "压缩后必须更小");
  const reduction = 1 - minified.length / source.length;
  assert.ok(reduction > 0.15, "真实 bundle 压缩率应大于 15%，实际 " + (reduction * 100).toFixed(1) + "%");
});

test("minifyJs：未闭合字符串会明确报错", () => {
  assert.throws(() => minifyJs("var a = \"oops;"), /未闭合/);
});

test("minifyCss：注释、空白、calc 与字符串", () => {
  const source = [
    "/* 顶部注释 */",
    ".a , .b > .c {",
    "  color: red ;",
    "  .a :hover { color: blue; }",
    "  margin: 0 10px;",
    "  width: calc(100% - 10px);",
    "  content: \"a;b\";",
    "}",
    "@media (prefers-color-scheme: dark) and (min-width: 360px) {",
    "  .a { background: url(data:image/png;base64,AAA) no-repeat; }",
    "}",
    "/* 末尾注释 */",
  ].join(LF);
  const minified = minifyCss(source);
  assert.ok(!minified.includes("/*"), "CSS 注释应被删除");
  assert.ok(minified.includes("calc(100% - 10px)"), "calc 的加减号两侧空格必须保留");
  assert.ok(minified.includes('content:"a;b"'), "字符串内容必须保留");
  assert.ok(minified.includes("url(data:image/png;base64,AAA)"), "url() 内容必须原样保留");
  assert.ok(minified.includes(".a,.b>.c{"), "选择器空白应被压缩");
  assert.ok(minified.includes("color:red"), "声明空白应被压缩");
  assert.ok(minified.includes("media (prefers-color-scheme:dark) and (min-width:360px)"), "媒体查询空格规则");
  assert.ok(minified.includes(".a :hover{color:blue}"), "后代伪类选择器前的空格必须保留");
  assert.ok(!minified.includes(";}"), "} 前的多余分号应删除");
  assert.equal((minified.match(/{/g) || []).length, 4);
  assert.equal((minified.match(/}/g) || []).length, 4);
});

test("minifyCss：字符串里的花括号不参与结构校验", () => {
  const minified = minifyCss(".x { content: \"a}b{c\"; color: red; }");
  assert.ok(minified.includes('content:"a}b{c"'), "字符串内容必须原样保留");
  assert.ok(minified.includes(".x{content:\"a}b{c\";color:red}"), "声明压缩结果");
  assert.doesNotThrow(() => minifyCss(".x { content: \"}}}{{{\"; }"), "字符串花括号不应干扰自检");
});

test("minifyCss：真实 styles.css 结构保真", async () => {
  const source = await readFile(join(root, "styles.css"), "utf8");
  const minified = minifyCss(source);
  assert.ok(minified.length < source.length, "压缩后必须更小");
  assert.ok(minified.startsWith(":root{"), "样式应仍然以 :root 开头");
  assert.ok(!minified.includes("/*"), "不应残留注释");
  const open = (minified.match(/{/g) || []).length;
  const close = (minified.match(/}/g) || []).length;
  assert.equal(open, close, "花括号必须配对");
  assert.ok(minified.includes("--primary:"), "CSS 变量必须保留");
  assert.ok(minified.includes("calc("), "calc() 必须保留");
});

test("minifyHtml：注释、块级标签空白、行内空白与属性", () => {
  const source = [
    "<!doctype html>",
    "<html lang=\"zh-CN\">",
    "  <head>",
    "    <!-- 注释 -->",
    "    <meta charset=\"utf-8\" />",
    "    <title>备忘提醒</title>",
    "  </head>",
    "  <body>",
    "    <div  class=\"app\"   id=\"app\" >",
    "      <span>a</span> <span>b</span>",
    "    </div>",
    "    <pre>  keep",
    "  this</pre>",
    "    <script>var a = 1 < 2;</script>",
    "  </body>",
    "</html>",
  ].join(LF);
  const minified = minifyHtml(source);
  assert.ok(!minified.includes("<!--"), "HTML 注释应被删除");
  assert.ok(minified.startsWith("<!doctype html><html lang=\"zh-CN\">"), "文档声明与根标签保真");
  assert.ok(minified.includes("<title>备忘提醒</title>"), "文本内容保真");
  assert.ok(minified.includes("<div class=\"app\" id=\"app\"><span>a</span> <span>b</span></div>"), "块级空白删除、行内空白保留");
  assert.ok(minified.includes("<pre>  keep" + LF + "  this</pre>"), "pre 内容必须原样保留");
  assert.ok(minified.includes("<script>var a = 1 < 2;</script>"), "script 内容必须原样保留");
  assert.ok(minified.includes("id=\"app\""), "属性必须保留");
});

test("minifyHtml：真实 index.html 保真（脚本替换后）", async () => {
  const source = await readFile(join(root, "index.html"), "utf8");
  const withBundle = source.replace(
    '<script type="module" src="src/app.js"></script>',
    '<script src="app.bundle.js"></script>'
  );
  const minified = minifyHtml(withBundle);
  assert.ok(minified.length < withBundle.length, "压缩后必须更小");
  assert.ok(!minified.includes("<!--"), "不应残留注释");
  assert.ok(minified.includes('src="app.bundle.js"'), "bundle 脚本标签必须保留");
  assert.ok(minified.includes('id="app"'), "根节点 id 必须保留");
  assert.ok(minified.includes("id=\"quick-add-form\""), "表单 id 必须保留");
  assert.ok(minified.includes("今天还没有安排"), "文本内容不能丢");
  assert.ok(minified.includes("今天的安排"), "文本内容不能丢");
  assert.ok(minified.includes("点右下角"), "文本内容不能丢");
  const divsBefore = (withBundle.match(/<div\b/g) || []).length;
  const divsAfter = (minified.match(/<div\b/g) || []).length;
  assert.equal(divsAfter, divsBefore, "div 数量必须一致");
});
