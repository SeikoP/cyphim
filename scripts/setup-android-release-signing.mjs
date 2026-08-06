import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const projectRoot = process.cwd();
const androidRoot = path.join(projectRoot, "src-tauri", "gen", "android");
const appGradlePath = path.join(androidRoot, "app", "build.gradle.kts");
const keystorePropertiesPath = path.join(androidRoot, "keystore.properties");

function ensureFileExists(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Không tìm thấy file cần patch: ${filePath}. Hãy chạy 'pnpm run android:init' trước.`);
  }
}

function ensureImport(content, statement) {
  if (content.includes(statement)) return content;
  return `${statement}\n${content}`;
}

function ensureRuntimeVars(content) {
  const marker = 'val androidVersionCode = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1';
  if (content.includes(marker)) return content;

  const insertion = [
    'val androidVersionCode = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1',
    'val androidVersionName = System.getenv("ANDROID_VERSION_NAME") ?: "1.0.0"',
    "",
  ].join("\n");

  const importEnd = content.lastIndexOf("\nimport ");
  if (importEnd >= 0) {
    const nextLineBreak = content.indexOf("\n", importEnd + 1);
    return `${content.slice(0, nextLineBreak + 1)}${insertion}${content.slice(nextLineBreak + 1)}`;
  }

  return `${insertion}${content}`;
}

function ensureSigningConfig(content) {
  if (content.includes('create("release")') && content.includes("keystore.properties")) {
    return content;
  }

  const signingBlock = [
    "    signingConfigs {",
    '        create("release") {',
    '            val keystorePropertiesFile = rootProject.file("keystore.properties")',
    "            val keystoreProperties = Properties()",
    "            if (keystorePropertiesFile.exists()) {",
    "                keystoreProperties.load(FileInputStream(keystorePropertiesFile))",
    "            }",
    "",
    '            keyAlias = keystoreProperties["keyAlias"] as String',
    '            keyPassword = keystoreProperties["password"] as String',
    '            storeFile = file(keystoreProperties["storeFile"] as String)',
    '            storePassword = keystoreProperties["password"] as String',
    "        }",
    "    }",
    "",
  ].join("\n");

  const buildTypesIndex = content.indexOf("    buildTypes {");
  if (buildTypesIndex === -1) {
    throw new Error("Không tìm thấy buildTypes block trong build.gradle.kts để thêm signingConfigs.");
  }

  return `${content.slice(0, buildTypesIndex)}${signingBlock}${content.slice(buildTypesIndex)}`;
}

function ensureReleaseSigning(content) {
  const releaseRegex = /getByName\("release"\)\s*\{([\s\S]*?)\n\s*\}/m;
  const match = content.match(releaseRegex);
  if (!match) {
    throw new Error('Không tìm thấy buildTypes.getByName("release") trong build.gradle.kts.');
  }

  if (match[1].includes("signingConfig = signingConfigs.getByName(\"release\")")) {
    return content;
  }

  const replacement = match[0].replace(
    '{',
    '{\n            signingConfig = signingConfigs.getByName("release")'
  );

  return content.replace(match[0], replacement);
}

function ensureVersioning(content) {
  const defaultConfigRegex = /defaultConfig\s*\{([\s\S]*?)\n\s*\}/m;
  const match = content.match(defaultConfigRegex);
  if (!match) {
    throw new Error("Không tìm thấy defaultConfig block trong build.gradle.kts.");
  }

  let block = match[0];
  if (/versionCode\s*=/.test(block)) {
    block = block.replace(/versionCode\s*=.*$/m, "        versionCode = androidVersionCode");
  } else {
    block = block.replace("{", "{\n        versionCode = androidVersionCode");
  }

  if (/versionName\s*=/.test(block)) {
    block = block.replace(/versionName\s*=.*$/m, '        versionName = androidVersionName');
  } else {
    block = block.replace("{", '{\n        versionName = androidVersionName');
  }

  return content.replace(match[0], block);
}

function writeKeystoreProperties() {
  const alias = process.env.ANDROID_KEY_ALIAS?.trim();
  const password = process.env.ANDROID_KEY_PASSWORD?.trim();
  const explicitStoreFile = process.env.ANDROID_KEYSTORE_PATH?.trim();
  const base64Keystore = process.env.ANDROID_KEYSTORE_BASE64?.trim();

  if (!alias || !password || (!explicitStoreFile && !base64Keystore)) {
    console.log("Android signing env chưa đủ. Bỏ qua bước tạo keystore.properties.");
    return;
  }

  let storeFile = explicitStoreFile || "";
  if (!storeFile && base64Keystore) {
    const tempDir = process.env.RUNNER_TEMP || os.tmpdir();
    storeFile = path.join(tempDir, "cyphim-release-upload.jks");
    fs.writeFileSync(storeFile, Buffer.from(base64Keystore, "base64"));
  }

  const lines = [
    `keyAlias=${alias}`,
    `password=${password}`,
    `storeFile=${storeFile}`,
  ];
  fs.writeFileSync(keystorePropertiesPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`Đã tạo ${keystorePropertiesPath}`);
}

function main() {
  ensureFileExists(appGradlePath);

  let content = fs.readFileSync(appGradlePath, "utf8");
  content = ensureImport(content, "import java.io.FileInputStream");
  content = ensureImport(content, "import java.util.Properties");
  content = ensureRuntimeVars(content);
  content = ensureSigningConfig(content);
  content = ensureReleaseSigning(content);
  content = ensureVersioning(content);
  fs.writeFileSync(appGradlePath, content, "utf8");

  writeKeystoreProperties();
  console.log(`Đã patch Android signing tại ${appGradlePath}`);
}

main();
