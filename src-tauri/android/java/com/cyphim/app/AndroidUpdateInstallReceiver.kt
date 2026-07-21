package com.cyphim.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.widget.Toast

class AndroidUpdateInstallReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> openConfirmation(context, intent)
      PackageInstaller.STATUS_SUCCESS -> Unit
      else -> showFailure(context, intent)
    }
  }

  @Suppress("DEPRECATION")
  private fun openConfirmation(context: Context, source: Intent) {
    val confirmation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      source.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
    } else {
      source.getParcelableExtra(Intent.EXTRA_INTENT)
    }
    confirmation?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (confirmation != null) context.startActivity(confirmation)
  }

  private fun showFailure(context: Context, intent: Intent) {
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
      ?: "Android không thể cài bản cập nhật CyPhim."
    Toast.makeText(context, message, Toast.LENGTH_LONG).show()
  }
}
