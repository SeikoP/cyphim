package com.cyphim.app

import app.tauri.annotation.InvokeArg
import app.tauri.plugin.JSObject
import java.io.File

@InvokeArg
class AndroidManifestArgs {
  var manifestUrl: String = ""
}

@InvokeArg
class AndroidStartDownloadArgs {
  var apkUrl: String = ""
  var expectedSha256: String = ""
  var version: String = ""
}

@InvokeArg
class AndroidDownloadIdArgs {
  var downloadId: String = ""
}

internal data class AndroidUpdateManifest(
  val version: String,
  val notes: String,
  val pubDate: String,
  val releaseUrl: String,
  val apkUrl: String,
  val sha256: String,
) {
  fun toPayload(): JSObject = JSObject().apply {
    put("version", version)
    put("notes", notes)
    put("pubDate", pubDate)
    put("releaseUrl", releaseUrl)
    put("apkUrl", apkUrl)
    put("sha256", sha256)
  }
}

internal class AndroidUpdateRecord(
  val id: String,
  val expectedSha256: String,
  val version: String,
) {
  @Volatile var phase: String = "downloading"
  @Volatile var downloadedBytes: Long = 0
  @Volatile var totalBytes: Long = 0
  @Volatile var errorMessage: String = ""
  @Volatile var file: File? = null

  fun toPayload(): JSObject = JSObject().apply {
    put("id", id)
    put("phase", phase)
    put("downloadedBytes", downloadedBytes)
    put("totalBytes", totalBytes)
    put("errorMessage", errorMessage)
  }
}
