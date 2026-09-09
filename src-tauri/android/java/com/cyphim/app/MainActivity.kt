package com.cyphim.app

import android.app.Activity
import android.os.Bundle
import android.os.Build
import android.content.pm.ActivityInfo
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat

internal fun applyPlayerImmersiveSystemBars(activity: Activity, enabled: Boolean) {
  val window = activity.window
  val decorView = window.decorView
  WindowCompat.setDecorFitsSystemWindows(window, !enabled)

  val controller = WindowInsetsControllerCompat(window, decorView)

  if (enabled) {
    @Suppress("DEPRECATION")
    window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
    @Suppress("DEPRECATION")
    decorView.systemUiVisibility =
      View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
        View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
        View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
        View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
        View.SYSTEM_UI_FLAG_FULLSCREEN or
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.insetsController?.systemBarsBehavior =
        android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      window.insetsController?.hide(WindowInsets.Type.systemBars())
    }
  } else {
    @Suppress("DEPRECATION")
    window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
    @Suppress("DEPRECATION")
    decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
    controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.insetsController?.show(WindowInsets.Type.systemBars())
      controller.show(WindowInsetsCompat.Type.systemBars())
    }
  }
}

class MainActivity : TauriActivity() {
  private val keepAppImmersiveModeEnabled = true
  private var isPlayerImmersiveModeEnabled = false
  private var playerOrientationMode: String = "auto"
  private var consumeFullscreenBackKeyUp = false
  private var suppressNextBackDispatch = false
  private var appWebView: WebView? = null
  private val reapplyImmersiveModeRunnable = Runnable {
    applyPlayerImmersiveMode()
  }
  private val webViewBackCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      if (suppressNextBackDispatch) {
        suppressNextBackDispatch = false
        return
      }
      if (handleFullscreenBack() || dispatchBackToWebView()) {
        return
      }

      this.isEnabled = false
      onBackPressedDispatcher.onBackPressed()
      this.isEnabled = true
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    onBackPressedDispatcher.addCallback(this, webViewBackCallback)
    observeSystemBars()
    window.decorView.post { applyPlayerImmersiveMode() }
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode != KeyEvent.KEYCODE_BACK) {
      return super.dispatchKeyEvent(event)
    }

    if (event.action == KeyEvent.ACTION_DOWN) {
      if (consumeFullscreenBackKeyUp) return true
      suppressNextBackDispatch = false
      if (event.repeatCount == 0 && handleFullscreenBack()) {
        consumeFullscreenBackKeyUp = true
        suppressNextBackDispatch = true
        return true
      }
    }

    if (event.action == KeyEvent.ACTION_UP && consumeFullscreenBackKeyUp) {
      consumeFullscreenBackKeyUp = false
      return true
    }

    return super.dispatchKeyEvent(event)
  }

  override fun onResume() {
    super.onResume()
    applyPlayerImmersiveMode()
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    appWebView = webView
    webView.settings.setSupportZoom(false)
    webView.settings.builtInZoomControls = false
    webView.settings.displayZoomControls = false
    webView.post { applyPlayerImmersiveMode() }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      applyPlayerImmersiveMode()
    }
  }

  override fun onDestroy() {
    window.decorView.removeCallbacks(reapplyImmersiveModeRunnable)
    super.onDestroy()
  }

  fun setPlayerImmersiveModeEnabled(enabled: Boolean) {
    isPlayerImmersiveModeEnabled = enabled
    applyPlayerImmersiveMode()
  }

  fun setPlayerOrientationMode(mode: String) {
    playerOrientationMode = mode.lowercase()
    requestedOrientation = when (playerOrientationMode) {
      "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
      "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
      else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
  }

  private fun applyPlayerImmersiveMode() {
    applyPlayerImmersiveSystemBars(this, shouldHideSystemBars())
  }

  private fun handleFullscreenBack(): Boolean {
    val webView = appWebView ?: return false
    if (!isPlayerImmersiveModeEnabled && playerOrientationMode != "landscape") return false

    isPlayerImmersiveModeEnabled = false
    setPlayerOrientationMode("portrait")
    webView.evaluateJavascript(
      "(function(){try{window.dispatchEvent(new Event('cp:android-fullscreen-back'));return 'handled';}catch(_){return 'handled';}})();"
    ) { }
    return true
  }

  private fun dispatchBackToWebView(): Boolean {
    val webView = appWebView ?: return false
    webView.evaluateJavascript(
      "(function(){try{return window.__CP_HANDLE_ANDROID_BACK__ ? (window.__CP_HANDLE_ANDROID_BACK__() ? 'handled' : 'unhandled') : 'unhandled';}catch(_){return 'unhandled';}})();"
    ) { result ->
      if (result?.trim('"') == "handled") {
        return@evaluateJavascript
      }
      if (webView.canGoBack()) {
        webView.goBack()
        return@evaluateJavascript
      }
      webViewBackCallback.isEnabled = false
      onBackPressedDispatcher.onBackPressed()
      webViewBackCallback.isEnabled = true
    }
    return true
  }

  private fun shouldHideSystemBars(): Boolean {
    return keepAppImmersiveModeEnabled || isPlayerImmersiveModeEnabled
  }

  private fun observeSystemBars() {
    val decorView = window.decorView

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      decorView.setOnApplyWindowInsetsListener { view, insets ->
        if (
          shouldHideSystemBars() &&
            (
              insets.isVisible(WindowInsets.Type.statusBars()) ||
                insets.isVisible(WindowInsets.Type.navigationBars())
              )
        ) {
          scheduleImmersiveReapply()
        }
        view.onApplyWindowInsets(insets)
      }
    }

    @Suppress("DEPRECATION")
    decorView.setOnSystemUiVisibilityChangeListener { visibility ->
      val navigationBarVisible = visibility and View.SYSTEM_UI_FLAG_HIDE_NAVIGATION == 0
      val statusBarVisible = visibility and View.SYSTEM_UI_FLAG_FULLSCREEN == 0
      if (shouldHideSystemBars() && (navigationBarVisible || statusBarVisible)) {
        scheduleImmersiveReapply()
      }
    }
  }

  private fun scheduleImmersiveReapply() {
    val decorView = window.decorView
    decorView.removeCallbacks(reapplyImmersiveModeRunnable)
    decorView.postDelayed(reapplyImmersiveModeRunnable, 180L)
  }
}
