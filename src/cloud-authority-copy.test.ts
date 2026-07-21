import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const uiFiles = [
  "src/components/Header.tsx",
  "src/pages/AccountHubPage.tsx",
  "src/pages/HistoryPage.tsx",
  "src/pages/SettingsPage.tsx",
];

describe("cloud status copy", () => {
  it("does not describe cloud as the primary source anywhere in the UI", () => {
    const source = uiFiles.map((file) => readFileSync(join(process.cwd(), file), "utf8")).join("\n");

    expect(source).not.toMatch(/Cloud là nguồn chính|Cloud chính|cloud làm nguồn chính/i);
  });
});
