// 一键构建 release APK：压缩 Web 资源 -> gradlew assembleRelease -> 复制到 dist/。
import { cp, mkdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const android = join(root, "android");
const dist = join(root, "dist");
const versionName = "1.3.2";
const targetName = "memo-reminder-v" + versionName + ".apk";
const legacyName = "memo-reminder-v1.2.0.apk";
const legacyBaselineBytes = 128781;

const web = spawnSync(process.execPath, [join(root, "tools/build-web.mjs")], { stdio: "inherit" });
if (web.status !== 0) process.exit(web.status || 1);

const releaseKeystore = join(homedir(), ".android", "debug.keystore");
let keystoreOk = false;
try {
  keystoreOk = (await stat(releaseKeystore)).isFile();
} catch {
  keystoreOk = false;
}
if (!keystoreOk) {
  console.error("缺少 release 签名用的 debug keystore: " + releaseKeystore);
  console.error("生成命令: keytool -genkeypair -keystore \"" + releaseKeystore + "\" -alias androiddebugkey -storepass android -keypass android -keyalg RSA -validity 10000 -dname \"CN=Android Debug,O=Android,C=US\"");
  process.exit(1);
}

const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
const build = spawnSync(gradlew, ["assembleRelease", "--console=plain"], {
  cwd: android,
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (build.status !== 0) process.exit(build.status || 1);

const source = join(android, "app/build/outputs/apk/release/app-release.apk");
const info = await stat(source);
await mkdir(dist, { recursive: true });
const target = join(dist, targetName);
if (target === join(dist, legacyName)) throw new Error("拒绝覆盖旧版本 APK: " + legacyName);
await cp(source, target);

function formatBytes(value) {
  return value.toLocaleString("en-US");
}

let legacyBytes = legacyBaselineBytes;
try {
  const legacy = await stat(join(dist, legacyName));
  legacyBytes = legacy.size;
} catch {
  // 旧 APK 不存在时退回任务给定的基准值
}
const delta = info.size - legacyBytes;
const percent = (delta / legacyBytes) * 100;
console.log("");
console.log("[build-apk] release APK: " + target);
console.log(
  "[build-apk] 体积: " + formatBytes(info.size) + " B (" + (info.size / 1024).toFixed(1) + " KB)" +
  " | v1.2.0 基线: " + formatBytes(legacyBytes) + " B (" + (legacyBytes / 1024).toFixed(1) + " KB)" +
  " | 变化: " + (delta >= 0 ? "+" : "") + formatBytes(delta) + " B (" + percent.toFixed(1) + "%)"
);
console.log("[build-apk] 旧版本 APK 保持不变: " + join(dist, legacyName));
