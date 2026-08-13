package com.cyphim.app

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.io.File
import java.io.FileInputStream

internal object AndroidUpdateInstaller {
  fun canRequestPackageInstalls(activity: Activity): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.O
      || activity.packageManager.canRequestPackageInstalls()
  }

  private fun permissionSettingsCandidates(activity: Activity): List<Pair<String, Intent>> {
    val appDetails = "app-details" to Intent(
      Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
      Uri.parse("package:${activity.packageName}"),
    )
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return listOf(appDetails)
    return listOf(
      "app-source" to Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${activity.packageName}"),
      ),
      "unknown-sources" to Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES),
      appDetails,
    )
  }

  private fun resolvePermissionSettings(activity: Activity): Pair<String, Intent> {
    return permissionSettingsCandidates(activity).firstOrNull { (_, intent) ->
      intent.resolveActivity(activity.packageManager) != null
    } ?: throw IllegalStateException("Thiết bị không có màn hình cài đặt quyền cài APK.")
  }

  fun permissionSettingsTarget(activity: Activity): String {
    return resolvePermissionSettings(activity).first
  }

  fun openPermissionSettings(activity: Activity): String {
    val (target, intent) = resolvePermissionSettings(activity)
    activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    return target
  }

  fun install(activity: Activity, apk: File) {
    val installer = activity.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(activity.packageName)
    val sessionId = installer.createSession(params)
    try {
      installer.openSession(sessionId).use { session ->
        copyApk(session, apk)
        session.commit(resultIntent(activity, sessionId).intentSender)
      }
    } catch (error: Exception) {
      installer.abandonSession(sessionId)
      throw error
    }
  }

  private fun copyApk(session: PackageInstaller.Session, apk: File) {
    FileInputStream(apk).use { input ->
      session.openWrite("CyPhim-update.apk", 0, apk.length()).use { output ->
        input.copyTo(output, 64 * 1024)
        session.fsync(output)
      }
    }
  }

  private fun resultIntent(activity: Activity, sessionId: Int): PendingIntent {
    val intent = Intent(activity, AndroidUpdateInstallReceiver::class.java).apply {
      action = "${activity.packageName}.ANDROID_UPDATE_INSTALL_STATUS"
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      PendingIntent.FLAG_MUTABLE
    } else {
      0
    }
    return PendingIntent.getBroadcast(activity, sessionId, intent, flags)
  }
}
