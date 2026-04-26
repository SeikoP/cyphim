import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const androidRoot = path.join(projectRoot, "src-tauri", "gen", "android");
const androidResRoot = path.join(androidRoot, "app", "src", "main", "res");
const androidGradleWrapper = path.join(androidRoot, "gradlew");
const force = process.argv.includes("--force");

function runOrThrow(command, args, options = {}) {
  const useShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: "inherit",
    shell: useShell,
    ...options,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} thất bại với exit code ${result.status ?? "unknown"}.`);
  }
}

function resolveTauriCommand() {
  const candidate = path.join(
    projectRoot,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "tauri.cmd" : "tauri"
  );

  if (!fs.existsSync(candidate)) {
    throw new Error("Không tìm thấy Tauri CLI trong node_modules/.bin. Hãy chạy npm install trước.");
  }

  return candidate;
}

function shouldGenerateAndroidProject() {
  return !fs.existsSync(androidResRoot) || !fs.existsSync(androidGradleWrapper);
}

function main() {
  if (force && fs.existsSync(androidRoot)) {
    fs.rmSync(androidRoot, { recursive: true, force: true });
  }

  if (shouldGenerateAndroidProject()) {
    if (fs.existsSync(androidRoot)) {
      fs.rmSync(androidRoot, { recursive: true, force: true });
    }
    console.log("Đang khởi tạo lại Android generated project...");
    runOrThrow(resolveTauriCommand(), ["android", "init"]);
  } else {
    console.log("Android generated project đã sẵn sàng.");
  }

  runOrThrow(process.execPath, [path.join(projectRoot, "scripts", "sync-android-icons.mjs")]);
}

main();
