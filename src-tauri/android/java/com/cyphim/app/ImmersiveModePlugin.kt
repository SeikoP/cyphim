package com.cyphim.app

import android.app.Activity
import android.content.pm.ActivityInfo
import app.tauri.Logger
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class ImmersiveModeArgs {
  var enabled: Boolean = false
}

@InvokeArg
class PlayerOrientationArgs {
  var mode: String = "auto"
}

@TauriPlugin
class ImmersiveModePlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun setEnabled(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(ImmersiveModeArgs::class.java)
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được tham số immersive mode.", error)
      invoke.reject(error.message ?: "Không đọc được tham số immersive mode.")
      return
    }

    activity.runOnUiThread {
      try {
        if (activity is MainActivity) {
          activity.setPlayerImmersiveModeEnabled(args.enabled)
        } else {
          applyPlayerImmersiveSystemBars(activity, args.enabled)
        }
        invoke.resolve()
      } catch (error: Exception) {
        Logger.error(getLogTag(), error.message ?: "Không thể cập nhật immersive mode.", error)
        invoke.reject(error.message ?: "Không thể cập nhật immersive mode.")
      }
    }
  }

  @Command
  fun setOrientation(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(PlayerOrientationArgs::class.java)
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được tham số orientation.", error)
      invoke.reject(error.message ?: "Không đọc được tham số orientation.")
      return
    }

    activity.runOnUiThread {
      try {
        val requestedOrientation = when (args.mode.lowercase()) {
          "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
          "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
          else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }

        if (activity is MainActivity) {
          activity.setPlayerOrientationMode(args.mode)
        } else {
          activity.requestedOrientation = requestedOrientation
        }

        invoke.resolve()
      } catch (error: Exception) {
        Logger.error(getLogTag(), error.message ?: "Không thể cập nhật orientation.", error)
        invoke.reject(error.message ?: "Không thể cập nhật orientation.")
      }
    }
  }
}
