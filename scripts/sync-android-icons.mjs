import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const sourceRoot = path.join(projectRoot, "src-tauri", "icons", "android");
const targetRoot = path.join(projectRoot, "src-tauri", "gen", "android", "app", "src", "main", "res");
const staleGeneratedResources = [
  path.join(targetRoot, "drawable", "ic_launcher_background.xml"),
  path.join(targetRoot, "drawable-v24", "ic_launcher_foreground.xml")
];

function copyDirectory(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath);
      continue;
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourcePath, targetPath);
  }
}

function main() {
  if (!fs.existsSync(sourceRoot)) {
    throw new Error(`Không tìm thấy bộ icon Android nguồn: ${sourceRoot}`);
  }

  if (!fs.existsSync(targetRoot)) {
    throw new Error(`Không tìm thấy Android res dir: ${targetRoot}. Hãy chạy 'pnpm run android:init' trước.`);
  }

  copyDirectory(sourceRoot, targetRoot);
  for (const staleResourcePath of staleGeneratedResources) {
    if (fs.existsSync(staleResourcePath)) {
      fs.rmSync(staleResourcePath, { force: true });
    }
  }
  console.log(`Đã đồng bộ Android launcher icons từ ${sourceRoot} -> ${targetRoot}`);
}

main();
