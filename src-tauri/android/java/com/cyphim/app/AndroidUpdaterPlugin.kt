package com.cyphim.app

import android.app.Activity
import app.tauri.Logger
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

@TauriPlugin
class AndroidUpdaterPlugin(private val activity: Activity) : Plugin(activity) {
  private val executor = Executors.newSingleThreadExecutor()
  private val downloads = ConcurrentHashMap<String, AndroidUpdateRecord>()

  private fun reject(invoke: Invoke, error: Exception, fallback: String) {
    val message = error.message ?: fallback
    Logger.error(getLogTag(), message, error)
    invoke.reject(message)
  }

  private fun updateDirectory(): File {
    return File(activity.noBackupFilesDir, "updates").apply {
      require(exists() || mkdirs()) { "Không tạo được thư mục updater." }
    }
  }

  @Command
  fun fetchManifest(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(AndroidManifestArgs::class.java)
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được manifest URL.")
      return
    }
    executor.execute {
      try {
        invoke.resolve(AndroidUpdateDownloader.fetchManifest(args.manifestUrl).toPayload())
      } catch (error: Exception) {
        reject(invoke, error, "Không tải được Android update manifest.")
      }
    }
  }

  @Command
  @Suppress("DEPRECATION")
  fun getCurrentVersion(invoke: Invoke) {
    try {
      val packageInfo = activity.packageManager.getPackageInfo(activity.packageName, 0)
      val versionName = packageInfo.versionName.orEmpty().trim()
      require(versionName.isNotEmpty()) { "Không đọc được phiên bản Android đang cài." }
      invoke.resolve(JSObject().apply { put("version", versionName) })
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được phiên bản Android đang cài.")
    }
  }

  @Command
  fun startDownload(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(AndroidStartDownloadArgs::class.java)
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được tham số tải APK.")
      return
    }
    val record = AndroidUpdateRecord(
      id = UUID.randomUUID().toString(),
      expectedSha256 = args.expectedSha256,
      version = args.version,
    )
    downloads[record.id] = record
    invoke.resolve(JSObject().apply { put("downloadId", record.id) })
    executor.execute { runDownload(record, args.apkUrl) }
  }

  private fun runDownload(record: AndroidUpdateRecord, apkUrl: String) {
    val destination = File(updateDirectory(), "${record.id}.apk")
    try {
      AndroidUpdateDownloader.downloadApk(apkUrl, destination) { downloaded, total ->
        record.downloadedBytes = downloaded
        record.totalBytes = total
      }
      record.phase = "verifying"
      AndroidUpdateVerifier.verify(activity, destination, record.expectedSha256)
      record.file = destination
      record.phase = "ready"
    } catch (error: Exception) {
      destination.delete()
      record.errorMessage = error.message ?: "Không tải hoặc xác minh được APK."
      record.phase = "error"
      Logger.error(getLogTag(), record.errorMessage, error)
    }
  }

  @Command
  fun getDownloadStatus(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(AndroidDownloadIdArgs::class.java)
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được download ID.")
      return
    }
    val record = downloads[args.downloadId]
    if (record == null) {
      invoke.reject("Không tìm thấy Android update download.")
      return
    }
    invoke.resolve(record.toPayload())
  }

  @Command
  fun installDownloadedUpdate(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(AndroidDownloadIdArgs::class.java)
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được download ID.")
      return
    }
    val file = downloads[args.downloadId]?.file
    if (file == null || !file.isFile) {
      invoke.reject("APK chưa sẵn sàng để cài.")
      return
    }
    if (!AndroidUpdateInstaller.canRequestPackageInstalls(activity)) {
      invoke.reject("CyPhim chưa được phép cài ứng dụng không rõ nguồn gốc.")
      return
    }
    executor.execute {
      try {
        AndroidUpdateInstaller.install(activity, file)
        invoke.resolve()
      } catch (error: Exception) {
        reject(invoke, error, "Không bắt đầu được phiên cài APK.")
      }
    }
  }

  @Command
  fun getInstallCapability(invoke: Invoke) {
    invoke.resolve(JSObject().apply {
      put("canRequestPackageInstalls", AndroidUpdateInstaller.canRequestPackageInstalls(activity))
      put("permissionSettingsTarget", AndroidUpdateInstaller.permissionSettingsTarget(activity))
    })
  }

  @Command
  fun openInstallPermissionSettings(invoke: Invoke) {
    activity.runOnUiThread {
      try {
        val target = AndroidUpdateInstaller.openPermissionSettings(activity)
        invoke.resolve(JSObject().apply { put("target", target) })
      } catch (error: Exception) {
        reject(invoke, error, "Không mở được màn hình cấp quyền cài đặt.")
      }
    }
  }

  @Command
  fun discardDownloadedUpdate(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(AndroidDownloadIdArgs::class.java)
    } catch (error: Exception) {
      reject(invoke, error, "Không đọc được download ID.")
      return
    }
    val record = downloads[args.downloadId]
    if (record?.phase in setOf("downloading", "verifying")) {
      invoke.reject("Không thể xóa APK khi updater đang xử lý.")
      return
    }
    downloads.remove(args.downloadId)?.file?.delete()
    invoke.resolve()
  }
}
