import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const tauriCliEntrypoint = path.join(projectRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");

if (!fs.existsSync(tauriCliEntrypoint)) {
  throw new Error("Không tìm thấy Tauri CLI entrypoint tại node_modules/@tauri-apps/cli/tauri.js. Hãy chạy pnpm install trước.");
}

function resolveAndroidNdkRoot(env) {
  const explicitNdk = env.ANDROID_NDK_HOME || env.NDK_HOME;
  if (explicitNdk && fs.existsSync(explicitNdk)) {
    return explicitNdk;
  }

  const sdkRoot = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  if (!sdkRoot || !fs.existsSync(sdkRoot)) {
    return null;
  }

  const ndkVersionedRoot = path.join(sdkRoot, "ndk");
  if (fs.existsSync(ndkVersionedRoot)) {
    const versions = fs
      .readdirSync(ndkVersionedRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((left, right) => right.localeCompare(left, undefined, { numeric: true, sensitivity: "base" }));
    if (versions.length > 0) {
      return path.join(ndkVersionedRoot, versions[0]);
    }
  }

  const ndkBundle = path.join(sdkRoot, "ndk-bundle");
  return fs.existsSync(ndkBundle) ? ndkBundle : null;
}

function resolveNdkPrebuiltBinDir(ndkRoot) {
  const prebuiltRoot = path.join(ndkRoot, "toolchains", "llvm", "prebuilt");
  if (!fs.existsSync(prebuiltRoot)) {
    return null;
  }

  const candidates = {
    win32: ["windows-x86_64"],
    linux: ["linux-x86_64"],
    darwin: ["darwin-arm64", "darwin-x86_64"],
  }[process.platform] || [];

  for (const candidate of candidates) {
    const binDir = path.join(prebuiltRoot, candidate, "bin");
    if (fs.existsSync(binDir)) {
      return binDir;
    }
  }

  const fallback = fs
    .readdirSync(prebuiltRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(prebuiltRoot, entry.name, "bin"))
    .find((binDir) => fs.existsSync(binDir));

  return fallback || null;
}

function resolveExecutable(binDir, baseName) {
  const suffixes = process.platform === "win32" ? [".cmd", ".exe", ".bat"] : [""];
  for (const suffix of suffixes) {
    const candidate = path.join(binDir, `${baseName}${suffix}`);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function ensureRustToolchainOnPath(baseEnv) {
  const cargoBinDir = path.join(baseEnv.USERPROFILE || "", ".cargo", "bin");
  if (!cargoBinDir || !fs.existsSync(cargoBinDir)) {
    return baseEnv;
  }

  const currentPath = baseEnv.PATH || "";
  const normalizedEntries = currentPath
    .split(path.delimiter)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  if (normalizedEntries.includes(cargoBinDir.toLowerCase())) {
    return baseEnv;
  }

  return {
    ...baseEnv,
    PATH: `${cargoBinDir}${path.delimiter}${currentPath}`,
  };
}

function buildAndroidTauriEnv(baseEnv) {
  const envWithRust = ensureRustToolchainOnPath(baseEnv);
  const ndkRoot = resolveAndroidNdkRoot(envWithRust);
  if (!ndkRoot) {
    return envWithRust;
  }

  const binDir = resolveNdkPrebuiltBinDir(ndkRoot);
  if (!binDir) {
    return envWithRust;
  }

  const llvmAr = resolveExecutable(binDir, "llvm-ar");
  const targets = [
    ["aarch64-linux-android", "aarch64-linux-android24-clang"],
    ["armv7-linux-androideabi", "armv7a-linux-androideabi24-clang"],
    ["i686-linux-android", "i686-linux-android24-clang"],
    ["x86_64-linux-android", "x86_64-linux-android24-clang"],
  ];

  const nextEnv = {
    ...envWithRust,
    ANDROID_NDK_HOME: ndkRoot,
    NDK_HOME: ndkRoot,
    PATH: `${binDir}${path.delimiter}${envWithRust.PATH || ""}`,
  };

  for (const [target, compilerBaseName] of targets) {
    const compiler = resolveExecutable(binDir, compilerBaseName);
    if (!compiler) {
      continue;
    }

    const underscoredTarget = target.replaceAll("-", "_");
    const upperTarget = underscoredTarget.toUpperCase();

    nextEnv[`CC_${underscoredTarget}`] = compiler;
    nextEnv[`CC_${target}`] = compiler;
    nextEnv[`CARGO_TARGET_${upperTarget}_LINKER`] = compiler;

    if (llvmAr) {
      nextEnv[`AR_${underscoredTarget}`] = llvmAr;
      nextEnv[`AR_${target}`] = llvmAr;
    }
  }

  delete nextEnv.CC;
  delete nextEnv.CXX;

  return nextEnv;
}

const tauriArgs = process.argv.slice(2);
const tauriEnv = tauriArgs.includes("android")
  ? buildAndroidTauriEnv(process.env)
  : ensureRustToolchainOnPath(process.env);

const result = spawnSync(process.execPath, [tauriCliEntrypoint, ...tauriArgs], {
  cwd: projectRoot,
  stdio: "inherit",
  env: tauriEnv,
});

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
