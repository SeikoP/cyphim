import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const vitePort = Number(process.env.CY_PHIM_VITE_PORT || 1420);
const hmrPort = Number(process.env.CY_PHIM_VITE_HMR_PORT || 1421);
const viteUrl = process.env.CY_PHIM_VITE_URL || `http://127.0.0.1:${vitePort}/`;
const viteClientUrl = new URL("/@vite/client", viteUrl).toString();
const hmrHost = process.env.CY_PHIM_VITE_HMR_HOST || process.env.TAURI_DEV_HOST || "127.0.0.1";
const requireExistingVite = process.env.CY_PHIM_REQUIRE_EXISTING_VITE === "1";
const requireHmrReady = process.env.CY_PHIM_ANDROID_EXPECT_HMR === "1";
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const readinessTimeoutMs = Number(process.env.CY_PHIM_VITE_READY_TIMEOUT_MS || 30000);
const readinessPollMs = 500;

function log(message) {
  console.log(`[vite] ${message}`);
}

function error(message) {
  console.error(`[vite] ${message}`);
}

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

function probeTcp(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(1500);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function getReadiness() {
  const [httpOk, viteClientOk, hmrOk] = await Promise.all([
    probeUrl(viteUrl).catch(() => false),
    probeUrl(viteClientUrl).catch(() => false),
    requireHmrReady ? probeTcp(hmrHost, hmrPort).catch(() => false) : Promise.resolve(false),
  ]);

  const usable = httpOk && viteClientOk && (!requireHmrReady || hmrOk);
  return {
    usable,
    httpOk,
    viteClientOk,
    hmrOk,
  };
}

function formatReadiness(readiness) {
  const hmrLabel = requireHmrReady ? (readiness.hmrOk ? "ok" : "fail") : "skip";
  return `HTTP ${readiness.httpOk ? "ok" : "fail"}, @vite/client ${readiness.viteClientOk ? "ok" : "fail"}, HMR ws ${hmrLabel}`;
}

async function waitForReadiness(label) {
  const startedAt = Date.now();
  let lastReadiness = {
    usable: false,
    httpOk: false,
    viteClientOk: false,
    hmrOk: false,
  };

  while (Date.now() - startedAt <= readinessTimeoutMs) {
    lastReadiness = await getReadiness();
    if (lastReadiness.usable) {
      log(`${label}: ${formatReadiness(lastReadiness)}`);
      return lastReadiness;
    }
    await new Promise((resolve) => setTimeout(resolve, readinessPollMs));
  }

  return lastReadiness;
}

function getSpawnCommand() {
  const safeEnv = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key, value]) => typeof key === "string" && key.length > 0 && typeof value === "string",
    ),
  );

  if (process.platform === "win32") {
    return spawn("cmd.exe", ["/d", "/s", "/c", "pnpm run vite:dev"], {
      stdio: "ignore",
      env: safeEnv,
      cwd: projectRoot,
      detached: true,
      windowsHide: true,
    });
  }

  return spawn("pnpm", ["run", "vite:dev"], {
    stdio: "ignore",
    env: safeEnv,
    cwd: projectRoot,
    detached: true,
  });
}

log(`Probe dev server at ${viteUrl}`);
if (requireHmrReady) {
  log(`Expecting Android HMR on ws://${hmrHost}:${hmrPort}`);
}

const readiness = await getReadiness();
log(`Probe result: ${formatReadiness(readiness)}`);

if (readiness.usable) {
  log(`Reuse ready dev server at ${viteUrl}`);
  process.exit(0);
}

if (requireExistingVite) {
  error(`Khong tim thay dev server san sang tai ${viteUrl}`);
  error(`Trang thai hien tai: ${formatReadiness(readiness)}`);
  process.exit(1);
}

if (readiness.httpOk && readiness.viteClientOk && requireHmrReady && !readiness.hmrOk) {
  error(`Frontend dang duoc serve nhung HMR chua san sang. Trang thai: ${formatReadiness(readiness)}`);
  error("Dang khoi dong lai Vite sach de khoi phuc hot-reload...");
}

log("Khong thay Vite san sang. Dang spawn background `pnpm run vite:dev`...");
const child = getSpawnCommand();
child.unref();
log(`Spawned vite pid ${child.pid ?? "unknown"}`);

const finalReadiness = await waitForReadiness("Wait ready");
if (!finalReadiness.usable) {
  error(`HMR/dev server chua san sang sau ${readinessTimeoutMs}ms. ${formatReadiness(finalReadiness)}`);
  if (finalReadiness.httpOk && !finalReadiness.hmrOk && requireHmrReady) {
    error("Frontend still served, HMR dead. Thu chay lai `pnpm run android:dev` de script don stale Vite va attach lai.");
  }
  process.exit(1);
}

log("frontend hot-reload enabled");
