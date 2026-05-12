package com.cyphim.app

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

class RustWebViewClient(context: Context) : WebViewClient() {
  private val interceptedState = mutableMapOf<String, Boolean>()
  var currentUrl: String = "about:blank"
  private var lastInterceptedUrl: Uri? = null
  private var pendingUrlRedirect: String? = null

  private val assetLoader = WebViewAssetLoader.Builder()
    .setDomain(assetLoaderDomain())
    .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(context))
    .build()

  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
    pendingUrlRedirect?.let {
      Handler(Looper.getMainLooper()).post {
        view.loadUrl(it)
      }
      pendingUrlRedirect = null
      return null
    }

    lastInterceptedUrl = request.url
    if (withAssetLoader()) {
      return assetLoader.shouldInterceptRequest(request.url)
    }

    if (isExternalHttpRequest(request.url)) {
      interceptedState[request.url.toString()] = false
      return null
    }

    val rustWebView = view as RustWebView
    val response = handleRequest(rustWebView.id, request, rustWebView.isDocumentStartScriptEnabled)
    interceptedState[request.url.toString()] = response != null
    return response
  }

  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    return shouldOverride(request.url.toString())
  }

  override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
    currentUrl = url
    if (interceptedState[url] == false) {
      val webView = view as RustWebView
      for (script in webView.initScripts) {
        view.evaluateJavascript(script, null)
      }
    }
    return onPageLoading(url)
  }

  override fun onPageFinished(view: WebView, url: String) {
    onPageLoaded(url)
  }

  override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
    if (error.errorCode == ERROR_CONNECT && request.isForMainFrame && request.url != lastInterceptedUrl) {
      view.stopLoading()
      view.loadUrl(request.url.toString())
      pendingUrlRedirect = request.url.toString()
    } else {
      super.onReceivedError(view, request, error)
    }
  }

  companion object {
    init {
      System.loadLibrary("cyphim_lib")
    }
  }

  private fun isExternalHttpRequest(uri: Uri): Boolean {
    val scheme = uri.scheme ?: return false
    if (scheme != "http" && scheme != "https") {
      return false
    }

    return uri.host != assetLoaderDomain()
  }

  private external fun assetLoaderDomain(): String
  private external fun withAssetLoader(): Boolean
  private external fun handleRequest(
    webviewId: String,
    request: WebResourceRequest,
    isDocumentStartScriptEnabled: Boolean,
  ): WebResourceResponse?
  private external fun shouldOverride(url: String): Boolean
  private external fun onPageLoading(url: String)
  private external fun onPageLoaded(url: String)
}
