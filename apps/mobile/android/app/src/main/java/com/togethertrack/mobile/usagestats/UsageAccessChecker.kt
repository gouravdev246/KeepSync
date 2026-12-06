package com.togethertrack.mobile.usagestats

import android.app.AppOpsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings

enum class UsageAccessPermissionStatus(val wireValue: String) {
  GRANTED("granted"),
  DENIED("denied"),
  UNAVAILABLE("unavailable"),
}

data class SettingsLaunchResult(
  val opened: Boolean,
  val usedPackageSpecificIntent: Boolean,
  val message: String,
)

object UsageAccessChecker {

  fun checkUsageAccess(context: Context): UsageAccessPermissionStatus {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
      ?: return UsageAccessPermissionStatus.UNAVAILABLE

    return try {
      val mode =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          appOps.unsafeCheckOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName,
          )
        } else {
          @Suppress("DEPRECATION")
          appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName,
          )
        }

      if (mode == AppOpsManager.MODE_ALLOWED) {
        UsageAccessPermissionStatus.GRANTED
      } else {
        UsageAccessPermissionStatus.DENIED
      }
    } catch (_: SecurityException) {
      UsageAccessPermissionStatus.DENIED
    } catch (_: RuntimeException) {
      UsageAccessPermissionStatus.UNAVAILABLE
    }
  }

  fun canOpenUsageAccessSettings(context: Context): Boolean {
    val pm = context.packageManager ?: return false
    val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
    return intent.resolveActivity(pm) != null
  }

  fun openUsageAccessSettings(context: Context): SettingsLaunchResult {
    val packageIntent =
      Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        data = Uri.fromParts("package", context.packageName, null)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }

    try {
      context.startActivity(packageIntent)
      return SettingsLaunchResult(
        opened = true,
        usedPackageSpecificIntent = true,
        message =
          "Opened Android Usage Access settings for TogetherTrack. Enable access there and return to refresh status.",
      )
    } catch (_: ActivityNotFoundException) {
      // Some OEM Android builds do not accept a package URI on ACTION_USAGE_ACCESS_SETTINGS.
    } catch (_: SecurityException) {
      // Fallback to generic Usage Access settings list below.
    }

    val genericIntent =
      Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }

    return try {
      context.startActivity(genericIntent)
      SettingsLaunchResult(
        opened = true,
        usedPackageSpecificIntent = false,
        message =
          "Opened Android Usage Access settings. Select TogetherTrack from the list to grant access, then return.",
      )
    } catch (_: ActivityNotFoundException) {
      SettingsLaunchResult(
        opened = false,
        usedPackageSpecificIntent = false,
        message =
          "This Android build does not expose Usage Access settings directly. Open Settings > Apps > Special app access > Usage access.",
      )
    } catch (_: SecurityException) {
      SettingsLaunchResult(
        opened = false,
        usedPackageSpecificIntent = false,
        message = "Unable to launch Android Settings automatically on this device.",
      )
    }
  }
}
