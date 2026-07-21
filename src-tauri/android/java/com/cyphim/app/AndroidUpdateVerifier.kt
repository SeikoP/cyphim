package com.cyphim.app

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

internal object AndroidUpdateVerifier {
  private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        digest.update(buffer, 0, count)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  @Suppress("DEPRECATION")
  private fun packageInfo(context: Context): PackageInfo {
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      PackageManager.GET_SIGNING_CERTIFICATES
    } else {
      PackageManager.GET_SIGNATURES
    }
    return context.packageManager.getPackageInfo(context.packageName, flags)
  }

  @Suppress("DEPRECATION")
  private fun archiveInfo(context: Context, file: File): PackageInfo {
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      PackageManager.GET_SIGNING_CERTIFICATES
    } else {
      PackageManager.GET_SIGNATURES
    }
    return requireNotNull(context.packageManager.getPackageArchiveInfo(file.absolutePath, flags)) {
      "Không đọc được package metadata của APK."
    }
  }

  @Suppress("DEPRECATION")
  private fun signingDigests(info: PackageInfo): Set<String> {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val signingInfo = requireNotNull(info.signingInfo) { "APK không có signing info." }
      if (signingInfo.hasMultipleSigners()) {
        signingInfo.apkContentsSigners
      } else {
        signingInfo.signingCertificateHistory
      }
    } else {
      requireNotNull(info.signatures) { "APK không có chữ ký." }
    }
    return signatures.map { signature ->
      MessageDigest.getInstance("SHA-256").digest(signature.toByteArray())
        .joinToString("") { "%02x".format(it) }
    }.toSet()
  }

  @Suppress("DEPRECATION")
  private fun versionCode(info: PackageInfo): Long {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode
    else info.versionCode.toLong()
  }

  fun verify(context: Context, file: File, expectedSha256: String) {
    require(sha256(file).equals(expectedSha256, ignoreCase = true)) {
      "APK SHA-256 không khớp manifest."
    }
    val current = packageInfo(context)
    val candidate = archiveInfo(context, file)
    require(candidate.packageName == context.packageName) { "APK không thuộc package CyPhim hiện tại." }
    require(versionCode(candidate) > versionCode(current)) { "APK không mới hơn phiên bản đang cài." }
    require(signingDigests(current).intersect(signingDigests(candidate)).isNotEmpty()) {
      "Chữ ký APK không khớp ứng dụng đang cài."
    }
  }
}
