import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function readRepoFile(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

describe("native Android updater contract", () => {
  it("registers the Kotlin plugin through a dedicated Rust module", () => {
    const lib = readRepoFile("src-tauri/src/lib.rs");
    const plugin = readRepoFile("src-tauri/src/android_updater.rs");

    expect(lib).toContain("mod android_updater;");
    expect(lib).toContain(".plugin(android_updater::plugin())");
    expect(plugin).toContain('Builder::new("android-updater")');
    expect(plugin).toContain('register_android_plugin("com.cyphim.app", "AndroidUpdaterPlugin")');
  });

  it("grants the main webview access to every Android updater command", () => {
    const build = readRepoFile("src-tauri/build.rs");
    const capability = readRepoFile("src-tauri/capabilities/default.json");

    expect(build).toContain('"android-updater"');
    expect(build).toContain("ANDROID_UPDATER_COMMANDS");
    expect(build).toContain("DefaultPermissionRule::AllowAllCommands");
    expect(capability).toContain('"android-updater:default"');
  });

  it("exposes all commands expected by the TypeScript bridge", () => {
    const plugin = readRepoFile(
      "src-tauri/android/java/com/cyphim/app/AndroidUpdaterPlugin.kt",
    );

    for (const command of [
      "fetchManifest",
      "getCurrentVersion",
      "startDownload",
      "getDownloadStatus",
      "installDownloadedUpdate",
      "getInstallCapability",
      "openInstallPermissionSettings",
      "discardDownloadedUpdate",
    ]) {
      expect(plugin).toContain(`fun ${command}(invoke: Invoke)`);
    }
  });

  it("enforces transport, size, digest, and signing-certificate checks", () => {
    const downloader = readRepoFile(
      "src-tauri/android/java/com/cyphim/app/AndroidUpdateDownloader.kt",
    );
    const verifier = readRepoFile(
      "src-tauri/android/java/com/cyphim/app/AndroidUpdateVerifier.kt",
    );

    expect(downloader).toContain("MAX_APK_BYTES");
    expect(downloader).toContain('protocol == "https"');
    expect(verifier).toContain('getInstance("SHA-256")');
    expect(verifier).toContain("GET_SIGNING_CERTIFICATES");
  });

  it("declares install permissions and the PackageInstaller result receiver", () => {
    const manifest = readRepoFile("src-tauri/android/AndroidManifest.xml");

    expect(manifest).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(manifest).toContain("android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION");
    expect(manifest).toContain(".AndroidUpdateInstallReceiver");
  });
});
