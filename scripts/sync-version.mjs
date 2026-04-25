import fs from "node:fs";
import path from "node:path";

const inputVersion = (process.argv[2] || process.env.APP_VERSION || "").trim();

if (!/^\d+\.\d+\.\d+$/.test(inputVersion)) {
  throw new Error(`Version không hợp lệ: "${inputVersion}". Dùng dạng x.y.z`);
}

const projectRoot = process.cwd();

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function updatePackageJson() {
  const packagePath = path.join(projectRoot, "package.json");
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  packageJson.version = inputVersion;
  writeJson(packagePath, packageJson);
}

function updatePackageLock() {
  const lockPath = path.join(projectRoot, "package-lock.json");
  const packageLock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  packageLock.version = inputVersion;
  if (packageLock.packages?.[""]) {
    packageLock.packages[""].version = inputVersion;
  }
  writeJson(lockPath, packageLock);
}

function updateCargoToml() {
  const cargoPath = path.join(projectRoot, "src-tauri", "Cargo.toml");
  const cargoText = fs.readFileSync(cargoPath, "utf8");
  const next = cargoText.replace(/^version = "[^"]+"$/m, `version = "${inputVersion}"`);
  if (next === cargoText) {
    throw new Error("Không cập nhật được version trong src-tauri/Cargo.toml");
  }
  fs.writeFileSync(cargoPath, next, "utf8");
}

function updateTauriConfig() {
  const tauriConfigPath = path.join(projectRoot, "src-tauri", "tauri.conf.json");
  const tauriConfig = JSON.parse(fs.readFileSync(tauriConfigPath, "utf8"));
  tauriConfig.version = inputVersion;
  writeJson(tauriConfigPath, tauriConfig);
}

updatePackageJson();
updatePackageLock();
updateCargoToml();
updateTauriConfig();

console.log(`Synchronized app version to ${inputVersion}`);
