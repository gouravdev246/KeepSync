package com.togethertrack.mobile.sync

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import kotlin.math.roundToInt

data class BatterySnapshot(
  val batteryLevel: Int,
  val batteryCharging: Boolean,
)

/**
 * Reads current battery percentage and charging status from Android's sticky ACTION_BATTERY_CHANGED
 * broadcast without requiring any extra permissions.
 */
object BatteryStatusReader {

  fun readCurrentStatus(context: Context): BatterySnapshot? {
    val intent =
      try {
        context.applicationContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      } catch (_: RuntimeException) {
        null
      } ?: return null

    val rawLevel = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
    val rawScale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
    if (rawLevel < 0 || rawScale <= 0) {
      return null
    }

    val percentage = ((rawLevel * 100f) / rawScale.toFloat()).roundToInt().coerceIn(0, 100)
    val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
    val isCharging =
      status == BatteryManager.BATTERY_STATUS_CHARGING ||
        status == BatteryManager.BATTERY_STATUS_FULL

    return BatterySnapshot(
      batteryLevel = percentage,
      batteryCharging = isCharging,
    )
  }
}
