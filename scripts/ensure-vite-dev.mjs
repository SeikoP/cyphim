import http from "node:http";
import { spawn } from "node:child_process";

const viteUrl = process.env.CY_PHIM_VITE_URL || "http://127.0.0.1:1420/";
const requireExistingVite = process.env.CY_PHIM_REQUIRE_EXISTING_VITE === "1";

function probeUrl(url) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, { method: "HEAD", timeout: 2000 }, (response) => {
      const statusCode = response.statusCode || 0;
      response.resume();
      resolve(statusCode >= 200 && statusCode < 500);
    });

    request.on("timeout", () => {
      request.destroy(new Error("timeout"));
    });
    request.on("error", reject);
    request.end();
  });
}

const viteAvailable = await probeUrl(viteUrl).catch(() => false);
if (viteAvailable) {
  console.log(`[vite] Reusing existing dev server at ${viteUrl}`);
  process.exit(0);
}

if (requireExistingVite) {
  console.error(`[vite] Khong tim thay dev server dang chay tai ${viteUrl}`);
  console.error("android:dev hien duoc cau hinh o che do reuse-only.");
  console.error("Hay mo Vite truoc o terminal/tab rieng:");
  console.error("");
  console.error("  npm run vite:dev");
  console.error("");
  console.error("Sau khi thay dong reuse existing dev server, moi chay tiep:");
  console.error("");
  console.error("  npm run android:dev");
  process.exit(1);
}

console.log(`[vite] No existing dev server at ${viteUrl}. Starting npm run vite:dev...`);

const npmExecutable = process.platform === "win32" ? "npm.cmd" : "npm";
const child = spawn(npmExecutable, ["run", "vite:dev"], {
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
