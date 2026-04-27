package com.cyphim.app

import android.app.Activity
import androidx.activity.result.ActivityResult
import app.tauri.Logger
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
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
