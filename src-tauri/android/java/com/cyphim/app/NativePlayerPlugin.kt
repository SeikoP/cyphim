package com.cyphim.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.activity.result.ActivityResult
import app.tauri.Logger
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File
import java.util.UUID

@TauriPlugin
class NativePlayerPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun launch(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(NativePlayerLaunchArgs::class.java)
      val sessionId = UUID.randomUUID().toString()
      val payload = args.toPayload(sessionId)
      NativePlayerBridge.openSession(sessionId, args.progressChannel)
      startActivityForResult(
        invoke,
        NativePlayerActivity.createIntent(activity, payload),
        "handleNativePlayerResult",
      )
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không thể mở Android native player.", error)
      invoke.reject(error.message ?: "Không thể mở Android native player.")
    }
  }

  @Command
  fun openExternal(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(NativeExternalOpenArgs::class.java)
      val file = File(args.path)
      if (!file.exists() || !file.isFile) {
        invoke.reject("Không tìm thấy file media đã tải.")
        return
      }

      val uri = FileProvider.getUriForFile(
        activity,
        "${activity.packageName}.fileprovider",
        file,
      )
      val mimeType = args.mimeType?.takeIf { it.isNotBlank() } ?: "video/*"
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, mimeType)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivity(Intent.createChooser(intent, "Mở bằng ứng dụng khác"))
      invoke.resolve()
    } catch (error: ActivityNotFoundException) {
      invoke.reject("Thiết bị chưa có ứng dụng ngoài phù hợp để mở video.")
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không thể mở file bằng ứng dụng ngoài.", error)
      invoke.reject(error.message ?: "Không thể mở file bằng ứng dụng ngoài.")
    }
  }

  @ActivityCallback
  fun handleNativePlayerResult(invoke: Invoke, result: ActivityResult) {
    val payload = NativePlayerActivity.readResultPayload(result.data)
    if (payload != null) {
      NativePlayerBridge.closeSession(payload.sessionId)
      invoke.resolveObject(
        NativePlayerExternalResult(
          status = payload.status,
          position = payload.position,
          duration = payload.duration,
          ended = payload.ended,
          requestedAction = payload.requestedAction,
          error = payload.error,
        ),
      )
      return
    }

    invoke.resolveObject(
      NativePlayerExternalResult(
        status = "close",
        position = 0.0,
        duration = 0.0,
        ended = false,
        requestedAction = null,
        error = null,
      ),
    )
  }
}
