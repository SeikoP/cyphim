package com.cyphim.app

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal object AndroidUpdateDownloader {
  const val MAX_APK_BYTES: Long = 250L * 1024L * 1024L
  private const val MAX_MANIFEST_BYTES = 1024 * 1024
  private const val MAX_REDIRECTS = 5

  private fun openHttps(sourceUrl: String): HttpsURLConnection {
    var current = URL(sourceUrl)
    repeat(MAX_REDIRECTS + 1) {
      require(current.protocol == "https") { "Updater chỉ chấp nhận URL HTTPS." }
      val connection = current.openConnection() as HttpsURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 20_000
      connection.readTimeout = 30_000
      connection.setRequestProperty("User-Agent", "CyPhim-Android-Updater")
      val status = connection.responseCode
      if (status !in 300..399) return connection
      val location = connection.getHeaderField("Location")
        ?: throw IllegalStateException("Updater redirect thiếu Location header.")
      current = URL(current, location)
      connection.disconnect()
    }
    throw IllegalStateException("Updater vượt quá số lần redirect cho phép.")
  }

  private fun requireSuccess(connection: HttpsURLConnection) {
    if (connection.responseCode !in 200..299) {
      throw IllegalStateException("Updater request thất bại: HTTP ${connection.responseCode}")
    }
  }

  private fun readLimited(input: InputStream, maxBytes: Int): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (true) {
      val count = input.read(buffer)
      if (count < 0) break
      if (output.size() + count > maxBytes) throw IllegalStateException("Updater response quá lớn.")
      output.write(buffer, 0, count)
    }
    return output.toByteArray()
  }

  fun fetchManifest(url: String): AndroidUpdateManifest {
    val connection = openHttps(url)
    try {
      requireSuccess(connection)
      val bytes = connection.inputStream.use { readLimited(it, MAX_MANIFEST_BYTES) }
      return parseManifest(JSONObject(bytes.toString(Charsets.UTF_8)))
    } finally {
      connection.disconnect()
    }
  }

  private fun field(value: JSONObject, camel: String, snake: String = camel): String {
    return value.optString(camel).ifBlank { value.optString(snake) }.trim()
  }

  private fun parseManifest(value: JSONObject): AndroidUpdateManifest {
    val manifest = AndroidUpdateManifest(
      version = field(value, "version"),
      notes = field(value, "notes"),
      pubDate = field(value, "pubDate", "pub_date"),
      releaseUrl = field(value, "releaseUrl", "release_url"),
      apkUrl = field(value, "apkUrl", "apk_url"),
      sha256 = field(value, "sha256").lowercase(),
    )
    require(manifest.version.isNotBlank()) { "Manifest thiếu version." }
    require(manifest.apkUrl.isNotBlank()) { "Manifest thiếu apkUrl." }
    require(Regex("^[a-f0-9]{64}$").matches(manifest.sha256)) { "Manifest SHA-256 không hợp lệ." }
    return manifest
  }

  fun downloadApk(
    url: String,
    destination: File,
    onProgress: (downloaded: Long, total: Long) -> Unit,
  ) {
    val connection = openHttps(url)
    val partial = File(destination.parentFile, "${destination.name}.part")
    try {
      requireSuccess(connection)
      val total = connection.contentLengthLong.coerceAtLeast(0)
      require(total == 0L || total <= MAX_APK_BYTES) { "APK vượt quá giới hạn dung lượng." }
      streamToFile(connection.inputStream, partial, total, onProgress)
      if (destination.exists()) destination.delete()
      require(partial.renameTo(destination)) { "Không hoàn tất được file APK." }
    } finally {
      connection.disconnect()
      if (partial.exists()) partial.delete()
    }
  }

  private fun streamToFile(
    input: InputStream,
    destination: File,
    total: Long,
    onProgress: (Long, Long) -> Unit,
  ) {
    var downloaded = 0L
    input.use { source ->
      FileOutputStream(destination).use { output ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val count = source.read(buffer)
          if (count < 0) break
          downloaded += count
          require(downloaded <= MAX_APK_BYTES) { "APK vượt quá giới hạn dung lượng." }
          output.write(buffer, 0, count)
          onProgress(downloaded, total)
        }
        output.fd.sync()
      }
    }
  }
}
