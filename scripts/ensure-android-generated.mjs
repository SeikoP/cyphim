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
const androidAppTauriBuildGradle = path.join(androidRoot, "app", "tauri.build.gradle.kts");
const androidTauriSettings = path.join(androidRoot, "tauri.settings.gradle");
const cargoLock = path.join(srcTauriRoot, "Cargo.lock");
const cargoToml = path.join(srcTauriRoot, "Cargo.toml");
const tauriConfig = path.join(srcTauriRoot, "tauri.conf.json");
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
const tauriGeneratedKotlinFiles = [
  "Ipc.kt",
  "Logger.kt",
  "PermissionHelper.kt",
  "RustWebChromeClient.kt",
  "RustWebView.kt",
  "RustWebViewClient.kt",
  "TauriActivity.kt",
  "WryActivity.kt",
];
const tauriGeneratedRootFilesToDelete = tauriGeneratedKotlinFiles;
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
  let patched = source;

  patched = patched.replace('        val executable = """npm""";', '        val executable = """node""";');

  const argsSnippets = [
    '        val args = listOf("tauri", "android", "android-studio-script");',
    '        val args = listOf("run", "--", "tauri", "android", "android-studio-script");',
  ];
  const argsSnippet = argsSnippets.find((snippet) => patched.includes(snippet));
  if (argsSnippet) {
    patched = patched.replace(
      argsSnippet,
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
  }

  patched = patched
    .replace(/\r?\n\s*applyCyphimAndroidSourceOverrides\(rootDirRel\)/g, "")
    .replace(
      /\r?\n\s*private fun applyCyphimAndroidSourceOverrides\(rootDirRel: String\) \{[\s\S]*?\n\s{4}\}\r?\n(?=\})/,
      "\n"
    );

  if (patched === source) {
    return;
  }

  fs.writeFileSync(androidBuildTaskSource, patched);
  console.log("Đã vá Android buildSrc để dùng wrapper Tauri CLI và áp source override sau codegen.");
}

function readCargoLockVersion(crateName) {
  if (!fs.existsSync(cargoLock)) {
    return null;
  }

  const lock = fs.readFileSync(cargoLock, "utf8");
  const escapedName = crateName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = lock.match(new RegExp(`\\[\\[package\\]\\]\\s+name = "${escapedName}"\\s+version = "([^"]+)"`));
  return match?.[1] || null;
}

function resolveCargoRegistryCrate(crateName) {
  const cargoHome = process.env.CARGO_HOME || path.join(process.env.USERPROFILE || "", ".cargo");
  const registrySourceRoot = path.join(cargoHome, "registry", "src");
  const lockedVersion = readCargoLockVersion(crateName);
  if (!fs.existsSync(registrySourceRoot)) {
    return null;
  }

  const candidates = [];
  for (const registryEntry of fs.readdirSync(registrySourceRoot, { withFileTypes: true })) {
    if (!registryEntry.isDirectory()) {
      continue;
    }
    const registryPath = path.join(registrySourceRoot, registryEntry.name);
    for (const crateEntry of fs.readdirSync(registryPath, { withFileTypes: true })) {
      const versionPart = crateEntry.name.slice(crateName.length + 1);
      if (crateEntry.isDirectory() && crateEntry.name.startsWith(`${crateName}-`) && /^\d/.test(versionPart)) {
        candidates.push(path.join(registryPath, crateEntry.name));
      }
    }
  }

  if (lockedVersion) {
    const locked = candidates.find((candidate) => path.basename(candidate) === `${crateName}-${lockedVersion}`);
    if (locked) {
      return locked;
    }
  }

  return candidates.sort((left, right) => right.localeCompare(left, undefined, {
    numeric: true,
    sensitivity: "base",
  }))[0] || null;
}

function readAndroidPackageName() {
  if (!fs.existsSync(tauriConfig)) {
    return "com.cyphim.app";
  }

  return JSON.parse(fs.readFileSync(tauriConfig, "utf8")).identifier || "com.cyphim.app";
}

function readRustLibraryName() {
  if (!fs.existsSync(cargoToml)) {
    return "cyphim_lib";
  }

  const source = fs.readFileSync(cargoToml, "utf8");
  const libMatch = source.match(/\[lib\][\s\S]*?\nname\s*=\s*"([^"]+)"/);
  return libMatch?.[1] || "cyphim_lib";
}

function renderAndroidTemplate(source, packageName, libraryName) {
  return source
    .replaceAll("{{package}}", packageName)
    .replaceAll("{{package-unescaped}}", packageName)
    .replaceAll("{{library}}", libraryName)
    .replaceAll("{{class-init}}", "")
    .replaceAll("{{class-extension}}", "");
}

function patchRustWebViewClientTemplate(source) {
  const interceptBlock = `        lastInterceptedUrl = request.url
        return if (withAssetLoader()) {
            assetLoader.shouldInterceptRequest(request.url)
        } else {
            val rustWebview = view as RustWebView;
            val response = handleRequest(rustWebview.id, request, rustWebview.isDocumentStartScriptEnabled)
            interceptedState[request.url.toString()] = response != null
            return response
        }`;
  const patchedInterceptBlock = `        lastInterceptedUrl = request.url
        if (withAssetLoader()) {
            return assetLoader.shouldInterceptRequest(request.url)
        }

        if (isExternalHttpRequest(request.url)) {
            interceptedState[request.url.toString()] = false
            return null
        }

        val rustWebview = view as RustWebView;
        val response = handleRequest(rustWebview.id, request, rustWebview.isDocumentStartScriptEnabled)
        interceptedState[request.url.toString()] = response != null
        return response`;
  const nativeDeclaration = "    private external fun assetLoaderDomain(): String";
  const helperBlock = `    private fun isExternalHttpRequest(uri: Uri): Boolean {
        val scheme = uri.scheme ?: return false
        if (scheme != "http" && scheme != "https") {
            return false
        }

        return uri.host != assetLoaderDomain()
    }

${nativeDeclaration}`;

  const patched = source
    .replace(interceptBlock, patchedInterceptBlock)
    .replace(nativeDeclaration, helperBlock);
  if (patched === source) {
    throw new Error("Không vá được RustWebViewClient template; cấu trúc Wry đã thay đổi.");
  }

  return patched;
}

function writeIfChanged(targetPath, content) {
  if (fs.existsSync(targetPath) && fs.readFileSync(targetPath, "utf8") === content) {
    return false;
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content);
  return true;
}

function ensureTauriGeneratedFiles() {
  const tauriRoot = resolveCargoRegistryCrate("tauri");
  const wryRoot = resolveCargoRegistryCrate("wry");
  const pluginDialogRoot = resolveCargoRegistryCrate("tauri-plugin-dialog");
  const pluginNotificationRoot = resolveCargoRegistryCrate("tauri-plugin-notification");
  const pluginOpenerRoot = resolveCargoRegistryCrate("tauri-plugin-opener");
  const moduleRoots = [
    [":tauri-android", tauriRoot && path.join(tauriRoot, "mobile", "android")],
    [":tauri-plugin-dialog", pluginDialogRoot && path.join(pluginDialogRoot, "android")],
    [":tauri-plugin-notification", pluginNotificationRoot && path.join(pluginNotificationRoot, "android")],
    [":tauri-plugin-opener", pluginOpenerRoot && path.join(pluginOpenerRoot, "android")],
  ];
  const missingModule = moduleRoots.find(([, modulePath]) => !modulePath || !fs.existsSync(modulePath));
  if (missingModule || !wryRoot) {
    throw new Error("Không tìm thấy Tauri/Wry Android templates. Hãy chạy cargo fetch rồi thử lại.");
  }

  const settingsContent = moduleRoots
    .map(([moduleName, modulePath]) => [
      `include '${moduleName}'`,
      `project('${moduleName}').projectDir = new File(${JSON.stringify(modulePath)})`,
    ].join("\n"))
    .join("\n");
  writeIfChanged(androidTauriSettings, `${settingsContent}\n`);

  const buildGradleContent = `// THIS IS AN AUTOGENERATED FILE. DO NOT EDIT THIS FILE DIRECTLY.
val implementation by configurations
dependencies {
  implementation(project(":tauri-android"))
  implementation(project(":tauri-plugin-dialog"))
  implementation(project(":tauri-plugin-notification"))
  implementation(project(":tauri-plugin-opener"))
}
`;
  writeIfChanged(androidAppTauriBuildGradle, buildGradleContent);

  const packageName = readAndroidPackageName();
  const packagePath = path.join(androidMainRoot, "java", ...packageName.split("."));
  const wryTemplateRoot = path.join(wryRoot, "src", "android", "kotlin");
  const generatedTemplates = [
    [path.join(wryTemplateRoot, "proguard-wry.pro"), path.join(androidRoot, "app", "proguard-wry.pro")],
    [
      path.join(wryTemplateRoot, "RustWebViewClient.kt"),
      path.join(packagePath, "generated", "RustWebViewClient.kt"),
    ],
  ];

  for (const fileName of tauriGeneratedRootFilesToDelete) {
    fs.rmSync(path.join(packagePath, fileName), { force: true });
  }

  let changed = false;
  for (const [sourcePath, targetPath] of generatedTemplates) {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Không tìm thấy Android template: ${sourcePath}`);
    }
    let rendered = renderAndroidTemplate(fs.readFileSync(sourcePath, "utf8"), packageName, readRustLibraryName());
    if (path.basename(targetPath) === "RustWebViewClient.kt") {
      rendered = patchRustWebViewClientTemplate(rendered);
    }
    changed = writeIfChanged(targetPath, rendered) || changed;
  }

  if (changed) {
    console.log("Đã tạo các file Tauri/Wry Android generated còn thiếu.");
  }
}

function copyDirRecursive(sourceRoot, targetRoot, baseSourceRoot = sourceRoot) {
  if (!fs.existsSync(sourceRoot)) {
    return;
  }

  for (const entry of fs.readdirSync(sourceRoot, { withFileTypes: true })) {
    const sourcePath = path.join(sourceRoot, entry.name);
    const targetPath = path.join(targetRoot, entry.name);
    const relativeSourcePath = path.normalize(path.relative(baseSourceRoot, sourcePath));

    if (entry.isDirectory()) {
      fs.mkdirSync(targetPath, { recursive: true });
      copyDirRecursive(sourcePath, targetPath, baseSourceRoot);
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

  copyDirRecursive(androidOverlayRoot, androidMainRoot, androidOverlayRoot);
  console.log("Đã đồng bộ Android source-of-truth vào generated app/src/main.");
}

function removeLegacyNativePlayerOverlay() {
  const stalePaths = [
    path.join(androidMainRoot, "java", "com", "cyphim", "app", "NativePlayerActivity.kt"),
    path.join(androidMainRoot, "java", "com", "cyphim", "app", "NativePlayerBridge.kt"),
    path.join(androidMainRoot, "java", "com", "cyphim", "app", "NativePlayerModels.kt"),
    path.join(androidMainRoot, "java", "com", "cyphim", "app", "NativePlayerPlugin.kt"),
    path.join(androidMainRoot, "java", "com", "cyphim", "app", "NativePlayerSessionRegistry.kt"),
    path.join(androidMainRoot, "res", "layout", "activity_native_player.xml"),
  ];

  let removedAny = false;
  for (const stalePath of stalePaths) {
    if (fs.existsSync(stalePath)) {
      fs.rmSync(stalePath, { force: true });
      removedAny = true;
    }
  }

  if (removedAny) {
    console.log("Đã xóa Android native player overlay cũ khỏi generated app.");
  }
}

function removeLegacyMedia3Dependencies() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs.readFileSync(androidAppGradle, "utf8");
  const patched = source
    .replace(/\r?\n\s*implementation\("androidx\.media3:media3-common:1\.5\.1"\)/g, "")
    .replace(/\r?\n\s*implementation\("androidx\.media3:media3-exoplayer:1\.5\.1"\)/g, "")
    .replace(/\r?\n\s*implementation\("androidx\.media3:media3-exoplayer-hls:1\.5\.1"\)/g, "")
    .replace(/\r?\n\s*implementation\("androidx\.media3:media3-ui:1\.5\.1"\)/g, "");

  if (patched !== source) {
    fs.writeFileSync(androidAppGradle, patched);
    console.log("Đã xóa Media3 dependencies cũ khỏi Android generated app.");
  }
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

function removeRustWebViewClientSourceExclusion() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs.readFileSync(androidAppGradle, "utf8");
  const patched = source
    .replace(/\n    sourceSets\s*\{\s*getByName\("main"\)\s*\{\s*(?:java|kotlin)\.[^}]+RustWebViewClient\.kt[^}]+\}\s*\}\r?\n/s, "\n")
    .replace(
      /\ntasks\.withType<org\.jetbrains\.kotlin\.gradle\.tasks\.KotlinCompile>\(\)\.configureEach\s*\{\s*exclude\(\s*(?:"\*\*\/com\/cyphim\/app\/(?:Ipc|Logger|PermissionHelper|RustWebChromeClient|RustWebView|RustWebViewClient|TauriActivity|WryActivity)\.kt",\s*)*"\*\*\/com\/cyphim\/app\/generated\/RustWebViewClient\.kt",\s*\)\s*\}\r?\n/s,
      "\n"
    )
    .replace(/\n\s*"RustWebViewClient\.kt",(?=\r?\n\s*"TauriActivity\.kt",)/g, "");

  if (patched !== source) {
    fs.writeFileSync(androidAppGradle, patched);
    console.log("Đã gỡ cấu hình loại RustWebViewClient generated khỏi Android source set.");
  }
}

function ensureTauriGeneratedRootFilesAreRemoved() {
  const packageName = readAndroidPackageName();
  const packageRoot = path.join(androidMainRoot, "java", ...packageName.split("."));
  for (const fileName of tauriGeneratedRootFilesToDelete) {
    fs.rmSync(path.join(packageRoot, fileName), { force: true });
  }
}

function ensureLegacyRootRustWebViewClientRemoved() {
  fs.rmSync(path.join(androidMainRoot, "java", "com", "cyphim", "app", "RustWebViewClient.kt"), {
    force: true,
  });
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
  ensureTauriGeneratedFiles();
  syncAndroidOverlay();
  removeLegacyNativePlayerOverlay();
  removeLegacyMedia3Dependencies();
  ensureTauriGeneratedRootFilesAreRemoved();
  ensureLegacyRootRustWebViewClientRemoved();
  ensureDebugVariantIsolation();
  removeRustWebViewClientSourceExclusion();
  ensureNativeLibExtraction();
  runOrThrow(process.execPath, [path.join(projectRoot, "scripts", "sync-android-icons.mjs")]);
}

main();
