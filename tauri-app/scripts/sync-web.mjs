import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const srcStatic = path.resolve(appDir, "..", "static");
const distDir = path.join(appDir, "dist");
const bridgeSrc = path.join(appDir, "bridge", "tauri-bridge.js");

if (!fs.existsSync(srcStatic)) {
  console.error("[sync-web] static 폴더를 찾을 수 없습니다:", srcStatic);
  process.exit(1);
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

function copyRecursive(src, dst) {
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      fs.mkdirSync(d, { recursive: true });
      copyRecursive(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

copyRecursive(srcStatic, distDir);
fs.copyFileSync(bridgeSrc, path.join(distDir, "tauri-bridge.js"));

const BRIDGE_TAG = '<script src="/tauri-bridge.js"></script>';

// 1. index.html: 최상단에 tauri-bridge.js 주입 + Service Worker 등록 비활성화 (앱 로컬 번들 충돌 방지)
const indexPath = path.join(distDir, "index.html");
if (fs.existsSync(indexPath)) {
  let html = fs.readFileSync(indexPath, "utf8");
  if (!html.includes("/tauri-bridge.js")) {
    html = html.replace(/<head\b[^>]*>/i, (m) => m + "\n" + BRIDGE_TAG);
  }
  html = html.replace(/navigator\.serviceWorker\.register\([^)]*\)/g, "Promise.resolve()");
  fs.writeFileSync(indexPath, html, "utf8");
}

// 2. tabs/*.html 및 watchroom/room.html에도 브릿지 주입
for (const sub of ["tabs", "watchroom"]) {
  const dir = path.join(distDir, sub);
  if (!fs.existsSync(dir)) continue;
  for (const fn of fs.readdirSync(dir)) {
    if (!fn.endsWith(".html")) continue;
    const fp = path.join(dir, fn);
    let h = fs.readFileSync(fp, "utf8");
    if (!h.includes("/tauri-bridge.js")) {
      h = h.replace(/<head\b[^>]*>/i, (m) => m + "\n" + BRIDGE_TAG);
      fs.writeFileSync(fp, h, "utf8");
    }
  }
}

console.log("[sync-web] static -> tauri-app/dist 동기화 및 tauri-bridge.js 주입 완료!");
