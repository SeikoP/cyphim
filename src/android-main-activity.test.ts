import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("MainActivity Android back handling", () => {
  it("routes predictive Back gestures through the activity dispatcher", () => {
    const manifest = readFileSync("src-tauri/android/AndroidManifest.xml", "utf8");

    expect(manifest).toContain('android:enableOnBackInvokedCallback="false"');
  });

  it.each([
    "src-tauri/android/java/com/cyphim/app/MainActivity.kt",
  ])("uses one native route to dispatch Android Back to the WebView in %s", (filePath) => {
    const source = readFileSync(
      filePath,
      "utf8",
    );

    const jsHandlerIndex = source.indexOf("window.__CP_HANDLE_ANDROID_BACK__");
    const webViewGoBackIndex = source.indexOf("webView.goBack()");

    expect(jsHandlerIndex).toBeGreaterThanOrEqual(0);
    expect(webViewGoBackIndex).toBeGreaterThanOrEqual(0);
    expect(jsHandlerIndex).toBeLessThan(webViewGoBackIndex);
    expect(source).toContain("override fun handleOnBackPressed()");
    expect(source).toContain("override fun dispatchKeyEvent(event: KeyEvent): Boolean");
    expect(source).toContain("consumeFullscreenBackKeyUp");
    expect(source).toContain("suppressNextBackDispatch");
    expect(source).toContain("KeyEvent.ACTION_DOWN");
    expect(source).toContain("KeyEvent.ACTION_UP");
    expect(source).toContain("handleFullscreenBack()");
    expect(source).toContain("playerOrientationMode != \"landscape\"");
    expect(source).toContain("cp:android-fullscreen-back");
    expect(source.indexOf("cp:android-fullscreen-back")).toBeLessThan(webViewGoBackIndex);
    expect(source).not.toContain("override fun onKeyUp(keyCode: Int, event: KeyEvent)");
    expect(source.match(/dispatchBackToWebView\(\)/g)).toHaveLength(2);
  });
});
