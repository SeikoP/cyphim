import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("MainActivity Android back handling", () => {
  it.each([
    "src-tauri/android/java/com/cyphim/app/MainActivity.kt",
    "src-tauri/gen/android/app/src/main/java/com/cyphim/app/MainActivity.kt",
  ])("asks the WebView JS handler before falling back to browser history in %s", (filePath) => {
    const source = readFileSync(
      filePath,
      "utf8",
    );

    const jsHandlerIndex = source.indexOf("window.__CP_HANDLE_ANDROID_BACK__");
    const webViewGoBackIndex = source.indexOf("webView.goBack()");

    expect(jsHandlerIndex).toBeGreaterThanOrEqual(0);
    expect(webViewGoBackIndex).toBeGreaterThanOrEqual(0);
    expect(jsHandlerIndex).toBeLessThan(webViewGoBackIndex);
  });
});
