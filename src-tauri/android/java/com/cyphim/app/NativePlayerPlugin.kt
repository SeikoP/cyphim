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
import java.util.concurrent.atomic.AtomicBoolean

@TauriPlugin
class NativePlayerPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun launch(invoke: Invoke) {
    var sessionId: String? = null
    try {
      val args = invoke.parseArgs(NativePlayerLaunchArgs::class.java)
      if (!activeLaunch.compareAndSet(false, true)) {
        invoke.reject("Trình phát Android đang mở.")
        return
      }

      val activeSessionId = UUID.randomUUID().toString()
      sessionId = activeSessionId
      currentSessionId = activeSessionId
      val payload = args.toPayload(activeSessionId)
      NativePlayerBridge.openSession(activeSessionId, args.progressChannel)
      startActivityForResult(
        invoke,
        NativePlayerActivity.createIntent(activity, payload),
        "handleNativePlayerResult",
      )
    } catch (error: Exception) {
      sessionId?.let { NativePlayerBridge.closeSession(it) }
      if (currentSessionId == sessionId) {
        currentSessionId = null
      }
      activeLaunch.set(false)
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
    activeLaunch.set(false)
    val payload = NativePlayerActivity.readResultPayload(result.data)
    if (payload != null) {
      currentSessionId = null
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

    val fallbackSessionId = currentSessionId
    currentSessionId = null
    if (fallbackSessionId != null) {
      val checkpoint = NativePlayerBridge.readLastCheckpoint(fallbackSessionId)
      NativePlayerBridge.closeSession(fallbackSessionId)
      if (checkpoint != null) {
        invoke.resolveObject(
          NativePlayerExternalResult(
            status = if (checkpoint.ended) "ended" else "close",
            position = checkpoint.position,
            duration = checkpoint.duration,
            ended = checkpoint.ended,
            requestedAction = null,
            error = null,
          ),
        )
        return
      }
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

  companion object {
    private val activeLaunch = AtomicBoolean(false)
    private var currentSessionId: String? = null
  }
}
