package com.cyphim.app

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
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

  fun canAttemptSilentInstall(activity: Activity): Boolean {
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
      && activity.checkSelfPermission(Manifest.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION) ==
        PackageManager.PERMISSION_GRANTED
  }

  fun openPermissionSettings(activity: Activity) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val intent = Intent(
      Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
      Uri.parse("package:${activity.packageName}"),
    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    activity.startActivity(intent)
  }

  fun install(activity: Activity, apk: File) {
    val installer = activity.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(activity.packageName)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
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
