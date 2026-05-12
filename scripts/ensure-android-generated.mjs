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
const androidGeneratedOverrideFiles = new Set([
  path.normalize(path.join("java", "com", "cyphim", "app", "RustWebViewClient.kt")),
]);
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
const tauriGeneratedRootFilesToDelete = tauriGeneratedKotlinFiles.filter(
  (fileName) => fileName !== "RustWebViewClient.kt"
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

  if (!patched.includes("applyCyphimAndroidSourceOverrides")) {
    patched = patched.replace(
      /(\s*}\.assertNormalExitValue\(\)\r?\n)/,
      `$1        applyCyphimAndroidSourceOverrides(rootDirRel)\n`
    );
    patched = patched.replace(
      /\r?\n}\s*$/,
      `

    private fun applyCyphimAndroidSourceOverrides(rootDirRel: String) {
        val tauriProjectDir = File(project.projectDir, rootDirRel).canonicalFile
        val source = File(tauriProjectDir, "android/java/com/cyphim/app/RustWebViewClient.kt")
        if (!source.exists()) {
            return
        }

        val target = File(project.projectDir, "src/main/java/com/cyphim/app/RustWebViewClient.kt")
        target.parentFile.mkdirs()
        source.copyTo(target, overwrite = true)
        File(project.projectDir, "src/main/java/com/cyphim/app/generated/RustWebViewClient.kt").delete()
        listOf(
            "Ipc.kt",
            "Logger.kt",
            "PermissionHelper.kt",
            "RustWebChromeClient.kt",
            "RustWebView.kt",
            "TauriActivity.kt",
            "WryActivity.kt",
        ).forEach { fileName ->
            File(project.projectDir, "src/main/java/com/cyphim/app/$fileName").delete()
        }
    }
}
`
    );
  }

  if (
    patched.includes("applyCyphimAndroidSourceOverrides") &&
    !patched.includes('"Ipc.kt",')
  ) {
    patched = patched.replace(
      /        source\.copyTo\(target, overwrite = true\)\r?\n(?:        File\(project\.projectDir, "src\/main\/java\/com\/cyphim\/app\/RustWebViewClient\.kt"\)\.delete\(\)\r?\n)?/,
      `        source.copyTo(target, overwrite = true)
        File(project.projectDir, "src/main/java/com/cyphim/app/generated/RustWebViewClient.kt").delete()
        listOf(
            "Ipc.kt",
            "Logger.kt",
            "PermissionHelper.kt",
            "RustWebChromeClient.kt",
            "RustWebView.kt",
            "TauriActivity.kt",
            "WryActivity.kt",
        ).forEach { fileName ->
            File(project.projectDir, "src/main/java/com/cyphim/app/$fileName").delete()
        }
`
    );
  }

  if (patched.includes("applyCyphimAndroidSourceOverrides")) {
    patched = patched.replace(
      'val target = File(project.projectDir, "src/main/java/com/cyphim/app/generated/RustWebViewClient.kt")',
      'val target = File(project.projectDir, "src/main/java/com/cyphim/app/RustWebViewClient.kt")'
    );

    if (!patched.includes('src/main/java/com/cyphim/app/generated/RustWebViewClient.kt").delete()')) {
      patched = patched.replace(
        "        source.copyTo(target, overwrite = true)\n",
        '        source.copyTo(target, overwrite = true)\n        File(project.projectDir, "src/main/java/com/cyphim/app/generated/RustWebViewClient.kt").delete()\n'
      );
    }

    patched = patched.replace(/\r?\n\s+"RustWebViewClient\.kt",(?=\r?\n\s+"TauriActivity\.kt",)/g, "");
  }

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
  ];

  for (const fileName of tauriGeneratedRootFilesToDelete) {
    fs.rmSync(path.join(packagePath, fileName), { force: true });
  }

  let changed = false;
  for (const [sourcePath, targetPath] of generatedTemplates) {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Không tìm thấy Android template: ${sourcePath}`);
    }
    const rendered = renderAndroidTemplate(fs.readFileSync(sourcePath, "utf8"), packageName, readRustLibraryName());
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

    if (androidGeneratedOverrideFiles.has(relativeSourcePath)) {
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
  fs.rmSync(path.join(androidMainRoot, "java", "com", "cyphim", "app", "generated", "RustWebViewClient.kt"), {
    force: true,
  });
  console.log("Đã đồng bộ Android source-of-truth vào generated app/src/main.");
}

function syncAndroidGeneratedOverrides() {
  const rustWebViewClientSource = path.join(
    androidOverlayRoot,
    "java",
    "com",
    "cyphim",
    "app",
    "RustWebViewClient.kt"
  );
  const rustWebViewClientTarget = path.join(
    androidMainRoot,
    "java",
    "com",
    "cyphim",
    "app",
    "RustWebViewClient.kt"
  );
  const generatedRustWebViewClientTarget = path.join(
    androidMainRoot,
    "java",
    "com",
    "cyphim",
    "app",
    "generated",
    "RustWebViewClient.kt"
  );

  if (!fs.existsSync(rustWebViewClientSource) || !fs.existsSync(path.dirname(rustWebViewClientTarget))) {
    return;
  }

  fs.copyFileSync(rustWebViewClientSource, rustWebViewClientTarget);
  fs.rmSync(generatedRustWebViewClientTarget, { force: true });
  const packageRoot = path.join(androidMainRoot, "java", "com", "cyphim", "app");
  for (const fileName of tauriGeneratedRootFilesToDelete) {
    fs.rmSync(path.join(packageRoot, fileName), { force: true });
  }
  console.log("Đã áp Android generated override cho RustWebViewClient.");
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

function ensureRustWebViewClientSourceExclusion() {
  if (!fs.existsSync(androidAppGradle)) {
    return;
  }

  const source = fs
    .readFileSync(androidAppGradle, "utf8")
    .replace(/\n    sourceSets\s*\{\s*getByName\("main"\)\s*\{\s*(?:java|kotlin)\.[^}]+RustWebViewClient\.kt[^}]+\}\s*\}\r?\n/s, "\n");
  if (
    source.includes("tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>()") &&
    source.includes('"**/com/cyphim/app/Ipc.kt"') &&
    source.includes('"**/com/cyphim/app/generated/RustWebViewClient.kt"')
  ) {
    fs.writeFileSync(androidAppGradle, source);
    return;
  }

  const match = source.match(/apply\(from = "tauri\.build\.gradle\.kts"\)\s*$/);
  if (!match) {
    throw new Error("Không tìm thấy vị trí để cấu hình KotlinCompile exclude trong app/build.gradle.kts.");
  }

  const kotlinCompileExcludeBlock = `
tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
    exclude(
        "**/com/cyphim/app/Ipc.kt",
        "**/com/cyphim/app/Logger.kt",
        "**/com/cyphim/app/PermissionHelper.kt",
        "**/com/cyphim/app/RustWebChromeClient.kt",
        "**/com/cyphim/app/RustWebView.kt",
        "**/com/cyphim/app/TauriActivity.kt",
        "**/com/cyphim/app/WryActivity.kt",
        "**/com/cyphim/app/generated/RustWebViewClient.kt",
    )
}
`;

  const withoutOldCompileExclude = source.replace(
    /\ntasks\.withType<org\.jetbrains\.kotlin\.gradle\.tasks\.KotlinCompile>\(\)\.configureEach\s*\{[\s\S]*?\n}\r?\n(?=apply\(from = "tauri\.build\.gradle\.kts"\))/,
    "\n"
  );

  fs.writeFileSync(androidAppGradle, withoutOldCompileExclude.replace(match[0], `${kotlinCompileExcludeBlock}${match[0]}`));
  console.log("Đã loại generated/RustWebViewClient.kt khỏi Android source set để tránh redeclaration.");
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
  syncAndroidGeneratedOverrides();
  ensureMedia3Dependencies();
  ensureDebugVariantIsolation();
  ensureRustWebViewClientSourceExclusion();
  ensureNativeLibExtraction();
  runOrThrow(process.execPath, [path.join(projectRoot, "scripts", "sync-android-icons.mjs")]);
}

main();
