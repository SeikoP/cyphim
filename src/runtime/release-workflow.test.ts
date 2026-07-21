import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function readRepoFile(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

describe("release workflow", () => {
  it("pins Rust and builds only the NSIS desktop bundle", () => {
    const action = readRepoFile(".github/actions/build-desktop/action.yml");

    expect(action).toContain('toolchain: "1.97.1"');
    expect(action).toContain("id: rust-cache");
    expect(action).toContain("--bundles nsis");
    expect(action).not.toContain('Rust cache hit: `');
    expect(action).not.toContain("bundle/msi");
    expect(action).not.toContain("*.msi");
  });

  it("builds one ARM64 APK with Rust and Gradle caches", () => {
    const action = readRepoFile(".github/actions/build-android/action.yml");

    expect(action).toContain('toolchain: "1.97.1"');
    expect(action).toContain("id: rust-cache");
    expect(action).toContain("gradle/actions/setup-gradle@v6");
    expect(action).toContain("--target aarch64");
    expect(action).toContain("aarch64-linux-android");
    expect(action).not.toContain("armv7-linux-androideabi");
    expect(action).not.toContain("--target armv7");
  });

  it("publishes no MSI release metadata", () => {
    const workflow = readRepoFile(".github/workflows/release.yml");

    expect(workflow).not.toContain("*.msi");
    expect(workflow).not.toContain("msi_url");
    expect(workflow).not.toContain("msi_file");
    expect(workflow).not.toContain("Windows MSI");
  });
});
