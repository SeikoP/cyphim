package com.cyphim.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import app.tauri.Logger
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import kotlin.math.roundToInt

@InvokeArg
class ImmersiveModeArgs {
  var enabled: Boolean = false
}

@InvokeArg
class PlayerOrientationArgs {
  var mode: String = "auto"
}

@InvokeArg
class SystemPercentArgs {
  var percent: Double = 0.0
}

@TauriPlugin
class ImmersiveModePlugin(private val activity: Activity) : Plugin(activity) {
  private val mediaAudioManager: AudioManager
    get() = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  private fun clampPercent(value: Double): Double = value.coerceIn(0.0, 100.0)

  private fun volumePayload(current: Int, max: Int): JSObject {
    val percent = if (max > 0) ((current.toDouble() / max.toDouble()) * 100.0).roundToInt() else 0
    return JSObject().apply {
      put("current", current)
      put("max", max)
      put("percent", percent)
    }
  }

  private fun brightnessPayload(current: Int, canWrite: Boolean): JSObject {
    val percent = ((current.coerceIn(0, 255).toDouble() / 255.0) * 100.0).roundToInt()
    return JSObject().apply {
      put("current", current.coerceIn(0, 255))
      put("max", 255)
      put("percent", percent)
      put("canWrite", canWrite)
    }
  }

  private fun canWriteSystemSettingsValue(): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.System.canWrite(activity)
  }

  private fun currentSystemBrightness(): Int {
    return Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 125)
  }

  private fun openWriteSettingsPanelOnUiThread() {
    val intent = Intent(
      Settings.ACTION_MANAGE_WRITE_SETTINGS,
      Uri.parse("package:${activity.packageName}")
    ).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    activity.startActivity(intent)
  }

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

  @Command
  fun getSystemMediaVolume(invoke: Invoke) {
    try {
      val audioManager = mediaAudioManager
      val current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
      val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      invoke.resolve(volumePayload(current, max))
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được âm lượng hệ thống.", error)
      invoke.reject(error.message ?: "Không đọc được âm lượng hệ thống.")
    }
  }

  @Command
  fun setSystemMediaVolume(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(SystemPercentArgs::class.java)
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được tham số âm lượng.", error)
      invoke.reject(error.message ?: "Không đọc được tham số âm lượng.")
      return
    }

    try {
      val audioManager = mediaAudioManager
      val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      val next = ((clampPercent(args.percent) / 100.0) * max.toDouble()).roundToInt().coerceIn(0, max)
      audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, next, 0)
      val current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
      invoke.resolve(volumePayload(current, max))
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không cập nhật được âm lượng hệ thống.", error)
      invoke.reject(error.message ?: "Không cập nhật được âm lượng hệ thống.")
    }
  }

  @Command
  fun getSystemBrightness(invoke: Invoke) {
    try {
      invoke.resolve(brightnessPayload(currentSystemBrightness(), canWriteSystemSettingsValue()))
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được độ sáng hệ thống.", error)
      invoke.reject(error.message ?: "Không đọc được độ sáng hệ thống.")
    }
  }

  @Command
  fun setSystemBrightness(invoke: Invoke) {
    val args = try {
      invoke.parseArgs(SystemPercentArgs::class.java)
    } catch (error: Exception) {
      Logger.error(getLogTag(), error.message ?: "Không đọc được tham số độ sáng.", error)
      invoke.reject(error.message ?: "Không đọc được tham số độ sáng.")
      return
    }

    activity.runOnUiThread {
      try {
        if (!canWriteSystemSettingsValue()) {
          openWriteSettingsPanelOnUiThread()
          invoke.reject("Ứng dụng cần quyền Modify system settings để đổi độ sáng hệ thống.")
          return@runOnUiThread
        }

        val next = ((clampPercent(args.percent) / 100.0) * 255.0).roundToInt().coerceIn(0, 255)
        Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, next)
        val layoutParams = activity.window.attributes
        layoutParams.screenBrightness = next / 255f
        activity.window.attributes = layoutParams
        invoke.resolve(brightnessPayload(next, true))
      } catch (error: Exception) {
        Logger.error(getLogTag(), error.message ?: "Không cập nhật được độ sáng hệ thống.", error)
        invoke.reject(error.message ?: "Không cập nhật được độ sáng hệ thống.")
      }
    }
  }

  @Command
  fun canWriteSystemSettings(invoke: Invoke) {
    invoke.resolve(JSObject().apply {
      put("value", canWriteSystemSettingsValue())
    })
  }

  @Command
  fun openWriteSettingsPanel(invoke: Invoke) {
    activity.runOnUiThread {
      try {
        openWriteSettingsPanelOnUiThread()
        invoke.resolve()
      } catch (error: Exception) {
        Logger.error(getLogTag(), error.message ?: "Không mở được màn hình cấp quyền hệ thống.", error)
        invoke.reject(error.message ?: "Không mở được màn hình cấp quyền hệ thống.")
      }
    }
  }
}
