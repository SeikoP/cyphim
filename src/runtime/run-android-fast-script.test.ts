import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("run-android-fast PowerShell compatibility", () => {
  it("uses basic parsing for the Vite client probe on Windows PowerShell 5.1", () => {
    const script = readFileSync(join(process.cwd(), "scripts/run-android-fast.ps1"), "utf8");

    expect(script).toMatch(
      /Invoke-WebRequest\s+-UseBasicParsing\s+-Uri\s+"http:\/\/127\.0\.0\.1:1420\/@vite\/client"/
    );
  });
});
