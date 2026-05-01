import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const srcTauriRoot = path.join(projectRoot, "src-tauri");
const androidRoot = path.join(projectRoot, "src-tauri", "gen", "android");
const androidResRoot = path.join(androidRoot, "app", "src", "main", "res");
const androidMainRoot = path.join(androidRoot, "app", "src", "main");
const androidOverlayRoot = path.join(srcTauriRoot, "android");
const androidGradleWrapper = path.join(androidRoot, "gradlew");
const androidAppGradle = path.join(androidRoot, "app", "build.gradle.kts");
const androidBuildTaskSource = path.join(
  androidRoot,
  "buildSrc",
  "src",
  "main",
  "java",
  "com",
  "cyphim",
  "app",
  "kotlin",
  "BuildTask.kt"
);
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
  const candidate = path.join(projectRoot, "scripts", "run-tauri-cli.mjs");
  if (!fs.existsSync(candidate)) {
    throw new Error("Không tìm thấy scripts/run-tauri-cli.mjs. Repo đang thiếu wrapper cho Tauri CLI.");
  }

  return candidate;
}

function shouldGenerateAndroidProject() {
  return !fs.existsSync(androidResRoot) || !fs.existsSync(androidGradleWrapper);
}

function patchAndroidBuildTask() {
  if (!fs.existsSync(androidBuildTaskSource)) {
    return;
  }

  const source = fs.readFileSync(androidBuildTaskSource, "utf8");
  const legacySnippet = '        val args = listOf("tauri", "android", "android-studio-script");';
  if (!source.includes(legacySnippet)) {
    return;
  }

  const patched = source.replace(
    legacySnippet,
    `        val tauriProjectDir = File(project.projectDir, rootDirRel).canonicalFile
        val tauriCliWrapper = File(tauriProjectDir.parentFile, "scripts/run-tauri-cli.mjs")
        if (!tauriCliWrapper.exists()) {
            throw GradleException("Không tìm thấy Tauri CLI wrapper tại \${tauriCliWrapper.absolutePath}")
        }
        val args = listOf(
            tauriCliWrapper.absolutePath,
            "android",
            "android-studio-script",
        );`
  );

  fs.writeFileSync(androidBuildTaskSource, patched);
  console.log("Đã vá Android buildSrc để dùng wrapper Tauri CLI tuyệt đối.");
}

function copyDirRecursive(sourceRoot, targetRoot) {
  if (!fs.existsSync(sourceRoot)) {
    return;
  }

  for (const entry of fs.readdirSync(sourceRoot, { withFileTypes: true })) {
    const sourcePath = path.join(sourceRoot, entry.name);
    const targetPath = path.join(targetRoot, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(targetPath, { recursive: true });
      copyDirRecursive(sourcePath, targetPath);
      continue;
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourcePath, targetPath);
  }
}

function syncAndroidOverlay() {
  if (!fs.existsSync(androidOverlayRoot)) {
    return;
  }

  copyDirRecursive(androidOverlayRoot, androidMainRoot);
  console.log("Đã đồng bộ Android source-of-truth vào generated app/src/main.");
}

function ensureMedia3Dependencies() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs.readFileSync(androidAppGradle, "utf8");
  if (source.includes("androidx.media3:media3-exoplayer")) {
    return;
  }

  const match = source.match(/dependencies\s*\{\r?\n/);
  if (!match) {
    throw new Error("Không tìm thấy khối dependencies trong app/build.gradle.kts để chèn Media3.");
  }

  const lineBreak = match[0].includes("\r\n") ? "\r\n" : "\n";
  const dependencyBlock = `dependencies {${lineBreak}    implementation("androidx.media3:media3-common:1.5.1")${lineBreak}    implementation("androidx.media3:media3-exoplayer:1.5.1")${lineBreak}    implementation("androidx.media3:media3-exoplayer-hls:1.5.1")${lineBreak}    implementation("androidx.media3:media3-ui:1.5.1")${lineBreak}`;

  fs.writeFileSync(androidAppGradle, source.replace(match[0], dependencyBlock));
  console.log("Đã thêm Media3 dependencies vào Android app build.gradle.kts.");
}

function ensureDebugVariantIsolation() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs.readFileSync(androidAppGradle, "utf8");
  let patched = source;

  if (!patched.includes('manifestPlaceholders["appLabel"] = "CyPhim"')) {
    patched = patched.replace(
      '        manifestPlaceholders["usesCleartextTraffic"] = "false"',
      '        manifestPlaceholders["usesCleartextTraffic"] = "false"\n        manifestPlaceholders["appLabel"] = "CyPhim"'
    );
  }

  if (!patched.includes('manifestPlaceholders["appLabel"] = "CyPhim Dev"')) {
    const debugConfigBlock =
      '            manifestPlaceholders["usesCleartextTraffic"] = "true"\n            manifestPlaceholders["appLabel"] = "CyPhim Dev"\n            applicationIdSuffix = ".dev"\n            versionNameSuffix = "-dev"';
    patched = patched.replace(
      '            manifestPlaceholders["usesCleartextTraffic"] = "true"',
      debugConfigBlock
    );
  }

  if (!patched.includes('applicationIdSuffix = ".dev"')) {
    patched = patched.replace(
      '            versionNameSuffix = "-dev"',
      '            applicationIdSuffix = ".dev"\n            versionNameSuffix = "-dev"'
    );
  }

  if (patched === source) {
    return;
  }

  fs.writeFileSync(androidAppGradle, patched);
  console.log("Đã cấu hình debug Android dùng applicationId riêng để cài song song với release.");
}

function ensureNativeLibExtraction() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs.readFileSync(androidAppGradle, "utf8");
  if (source.includes("useLegacyPackaging = true")) {
    return;
  }

  const match = source.match(/\n    kotlinOptions\s*\{/);
  if (!match) {
    throw new Error("Không tìm thấy vị trí để chèn cấu hình JNI packaging trong app/build.gradle.kts.");
  }

  const nativeLibPackagingBlock = `
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
`;

  fs.writeFileSync(androidAppGradle, source.replace(match[0], `${nativeLibPackagingBlock}${match[0]}`));
  console.log("Đã cấu hình Android extract native libs để chạy ffmpeg đóng gói sẵn.");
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
    runOrThrow(process.execPath, [resolveTauriCommand(), "android", "init"]);
  } else {
    console.log("Android generated project đã sẵn sàng.");
  }

  patchAndroidBuildTask();
  syncAndroidOverlay();
  ensureMedia3Dependencies();
  ensureDebugVariantIsolation();
  ensureNativeLibExtraction();
  runOrThrow(process.execPath, [path.join(projectRoot, "scripts", "sync-android-icons.mjs")]);
}

main();
