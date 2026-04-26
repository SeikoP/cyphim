import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const tauriCliEntrypoint = path.join(projectRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");

if (!fs.existsSync(tauriCliEntrypoint)) {
  throw new Error("Không tìm thấy Tauri CLI entrypoint tại node_modules/@tauri-apps/cli/tauri.js. Hãy chạy npm install trước.");
}

const result = spawnSync(process.execPath, [tauriCliEntrypoint, ...process.argv.slice(2)], {
  cwd: projectRoot,
  stdio: "inherit",
});

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
