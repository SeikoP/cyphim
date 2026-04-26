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
  runOrThrow(process.execPath, [path.join(projectRoot, "scripts", "sync-android-icons.mjs")]);
}

main();
