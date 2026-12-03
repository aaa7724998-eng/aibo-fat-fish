package com.aibofatfish.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Duration
import java.time.LocalDateTime
import java.util.concurrent.TimeUnit

@CapacitorPlugin(name = "FishBackground")
class FishBackgroundPlugin : Plugin() {

    private val workMorning = "aibo_bg_ai_morning"
    private val workNight = "aibo_bg_ai_night"

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val prefs = context.getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val res = JSObject()
        res.put("canDrawOverlay", Settings.canDrawOverlays(context))
        res.put("overlayRunning", FishOverlayService.isRunning)
        res.put("bgAiEnabled", prefs.getBoolean("bgAiEnabled", false))
        res.put("lastAiPushText", prefs.getString("lastAiPushText", "") ?: "")
        res.put("overlayMode", prefs.getString(FishOverlayService.PREF_OVERLAY_MODE, "live2d") ?: "live2d")
        res.put("overlaySize", prefs.getString(FishOverlayService.PREF_OVERLAY_SIZE, "medium") ?: "medium")
        res.put("overlayAlpha", prefs.getInt(FishOverlayService.PREF_OVERLAY_ALPHA, 100))
        call.resolve(res)
    }

    @PluginMethod
    fun updateOverlayPrefs(call: PluginCall) {
        val prefs = context.getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val editor = prefs.edit()
        call.getString("overlayMode")?.let { mode ->
            if (mode == "live2d" || mode == "orb") {
                editor.putString(FishOverlayService.PREF_OVERLAY_MODE, mode)
            }
        }
        call.getString("overlaySize")?.let { size ->
            if (size == "small" || size == "medium" || size == "large") {
                editor.putString(FishOverlayService.PREF_OVERLAY_SIZE, size)
            }
        }
        call.getInt("overlayAlpha")?.let { alpha ->
            editor.putInt(FishOverlayService.PREF_OVERLAY_ALPHA, alpha.coerceIn(55, 100))
        }
        editor.apply()

        if (FishOverlayService.isRunning) {
            try {
                val intent = Intent(context, FishOverlayService::class.java).apply {
                    action = FishOverlayService.ACTION_UPDATE_PREFS
                }
                context.startService(intent)
            } catch (_: Exception) {
                // ignore
            }
        }

        val res = JSObject()
        res.put("overlayMode", prefs.getString(FishOverlayService.PREF_OVERLAY_MODE, "live2d") ?: "live2d")
        res.put("overlaySize", prefs.getString(FishOverlayService.PREF_OVERLAY_SIZE, "medium") ?: "medium")
        res.put("overlayAlpha", prefs.getInt(FishOverlayService.PREF_OVERLAY_ALPHA, 100))
        call.resolve(res)
    }

    @PluginMethod
    fun syncConfig(call: PluginCall) {
        val prefs = context.getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString("fishName", call.getString("fishName", "Aibo 大肥魚"))
            .putString("userCallsign", call.getString("userCallsign", "魚片"))
            .putString("provider", call.getString("provider", "gemini"))
            .putString("apiKey", call.getString("apiKey", ""))
            .putString("model", call.getString("model", "gemini-2.5-flash-lite"))
            .putString("baseUrl", call.getString("baseUrl", "https://generativelanguage.googleapis.com"))
            .putString("weightKg", call.getString("weightKg", "38.0"))
            .putString("personalitySummary", call.getString("personalitySummary", ""))
            .putString("lastSleepSummary", call.getString("lastSleepSummary", ""))
            .putString("currentActivity", call.getString("currentActivity", ""))
            .putString("weatherSummary", call.getString("weatherSummary", ""))
            .putString("hydrationSummary", call.getString("hydrationSummary", ""))
            .apply()
        call.resolve(JSObject().put("synced", true))
    }

    @PluginMethod
    fun consumePendingOverlayActions(call: PluginCall) {
        val prefs = context.getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val riceBowls = prefs.getInt(FishOverlayService.PREF_PENDING_RICE, 0)
        val petCount = prefs.getInt(FishOverlayService.PREF_PENDING_PETS, 0)
        if (riceBowls > 0 || petCount > 0) {
            prefs.edit()
                .putInt(FishOverlayService.PREF_PENDING_RICE, 0)
                .putInt(FishOverlayService.PREF_PENDING_PETS, 0)
                .apply()
        }
        call.resolve(
            JSObject()
                .put("riceBowls", riceBowls)
                .put("petCount", petCount)
        )
    }

    @PluginMethod
    fun requestOverlayPermission(call: PluginCall) {
        if (Settings.canDrawOverlays(context)) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("granted", false).put("openedSettings", true))
        } catch (e: Exception) {
            call.reject("無法開啟懸浮視窗設定：${e.message}")
        }
    }

    @PluginMethod
    fun startOverlay(call: PluginCall) {
        if (!Settings.canDrawOverlays(context)) {
            call.reject("尚未開啟「顯示在其他應用程式上層」權限，請先授權。")
            return
        }
        try {
            val intent = Intent(context, FishOverlayService::class.java).apply {
                action = FishOverlayService.ACTION_START
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
            call.resolve(JSObject().put("running", true))
        } catch (e: Exception) {
            call.reject("啟動懸浮球失敗：${e.message}")
        }
    }

    @PluginMethod
    fun stopOverlay(call: PluginCall) {
        try {
            val intent = Intent(context, FishOverlayService::class.java).apply {
                action = FishOverlayService.ACTION_STOP
            }
            context.startService(intent)
            call.resolve(JSObject().put("running", false))
        } catch (e: Exception) {
            call.reject("關閉懸浮球失敗：${e.message}")
        }
    }

    @PluginMethod
    fun scheduleBackgroundAi(call: PluginCall) {
        val enabled = call.getBoolean("enabled", true) ?: true
        val morningHour = call.getInt("morningHour", 8)?.coerceIn(5, 11) ?: 8
        val nightHour = call.getInt("nightHour", 22)?.coerceIn(20, 23) ?: 22

        val prefs = context.getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean("bgAiEnabled", enabled).apply()

        val wm = WorkManager.getInstance(context)
        if (!enabled) {
            wm.cancelUniqueWork(workMorning)
            wm.cancelUniqueWork(workNight)
            call.resolve(JSObject().put("enabled", false))
            return
        }

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val morningReq = PeriodicWorkRequestBuilder<FishBackgroundWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(millisUntilHour(morningHour, 30), TimeUnit.MILLISECONDS)
            .setConstraints(constraints)
            .setInputData(Data.Builder().putString("slot", "morning").build())
            .build()

        val nightReq = PeriodicWorkRequestBuilder<FishBackgroundWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(millisUntilHour(nightHour, 30), TimeUnit.MILLISECONDS)
            .setConstraints(constraints)
            .setInputData(Data.Builder().putString("slot", "night").build())
            .build()

        wm.enqueueUniquePeriodicWork(workMorning, ExistingPeriodicWorkPolicy.UPDATE, morningReq)
        wm.enqueueUniquePeriodicWork(workNight, ExistingPeriodicWorkPolicy.UPDATE, nightReq)

        call.resolve(JSObject().put("enabled", true))
    }

    @PluginMethod
    fun triggerTestBackgroundAi(call: PluginCall) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = OneTimeWorkRequestBuilder<FishBackgroundWorker>()
            .setInitialDelay(3, TimeUnit.SECONDS)
            .setConstraints(constraints)
            .setInputData(Data.Builder().putString("slot", "morning").build())
            .build()
        WorkManager.getInstance(context).enqueue(req)
        call.resolve(JSObject().put("queued", true))
    }

    private fun millisUntilHour(targetHour: Int, targetMinute: Int): Long {
        val now = LocalDateTime.now()
        var target = now.withHour(targetHour).withMinute(targetMinute).withSecond(0)
        if (!target.isAfter(now)) {
            target = target.plusDays(1)
        }
        return Duration.between(now, target).toMillis().coerceAtLeast(60_000L)
    }
}
