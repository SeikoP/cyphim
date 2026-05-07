import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(__filename), "..");
const tauriConfigPath = path.join(projectRoot, "src-tauri", "tauri.conf.json");

const pubkey = (process.env.CYPHIM_UPDATER_PUBLIC_KEY || "").trim();
const endpoint = (process.env.CYPHIM_UPDATER_ENDPOINT || "").trim();

if (!pubkey) {
  throw new Error("Missing CYPHIM_UPDATER_PUBLIC_KEY.");
}

if (!endpoint) {
  throw new Error("Missing CYPHIM_UPDATER_ENDPOINT.");
}

const config = JSON.parse(fs.readFileSync(tauriConfigPath, "utf8"));
config.bundle = {
  ...config.bundle,
  createUpdaterArtifacts: true,
};
config.plugins = {
  ...(config.plugins || {}),
  updater: {
    ...((config.plugins && config.plugins.updater) || {}),
    pubkey,
    endpoints: [endpoint],
    windows: {
      ...(((config.plugins && config.plugins.updater) || {}).windows || {}),
      installMode: "passive",
    },
  },
};

fs.writeFileSync(`${tauriConfigPath}.tmp`, `${JSON.stringify(config, null, 2)}\n`, "utf8");
fs.renameSync(`${tauriConfigPath}.tmp`, tauriConfigPath);

console.log(`Configured Tauri updater endpoint: ${endpoint}`);
