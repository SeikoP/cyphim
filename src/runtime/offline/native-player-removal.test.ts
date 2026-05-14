import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

describe("Android native player removal", () => {
  it("does not register a dedicated Android native player activity", () => {
    const manifest = readFileSync(join(repoRoot, "src-tauri/android/AndroidManifest.xml"), "utf8");

    expect(manifest).not.toContain("NativePlayerActivity");
    expect(manifest).not.toContain("Theme.cyphim.NativePlayer");
  });

  it("does not ship native player Android source or layout overlays", () => {
    expect(existsSync(join(repoRoot, "src-tauri/android/java/com/cyphim/app/NativePlayerActivity.kt"))).toBe(false);
    expect(existsSync(join(repoRoot, "src-tauri/android/java/com/cyphim/app/NativePlayerPlugin.kt"))).toBe(false);
    expect(existsSync(join(repoRoot, "src-tauri/android/res/layout/activity_native_player.xml"))).toBe(false);
  });

  it("does not expose a native player launch command from web runtime or Tauri", () => {
    const downloadManager = readFileSync(join(repoRoot, "src/runtime/offline/download-manager.ts"), "utf8");
    const tauriLib = readFileSync(join(repoRoot, "src-tauri/src/lib.rs"), "utf8");

    expect(downloadManager).not.toContain("launchRuntimeNativePlayer");
    expect(downloadManager).not.toContain("plugin:native-player|launch");
    expect(tauriLib).not.toContain("native_player_plugin");
    expect(tauriLib).not.toContain("plugin:native-player");
  });

  it("does not reinsert Media3 native player dependencies during Android prepare", () => {
    const prepareScript = readFileSync(join(repoRoot, "scripts/ensure-android-generated.mjs"), "utf8");

    expect(prepareScript).not.toContain("ensureMedia3Dependencies");
    expect(prepareScript).not.toContain("Đã thêm Media3 dependencies");
  });
});
