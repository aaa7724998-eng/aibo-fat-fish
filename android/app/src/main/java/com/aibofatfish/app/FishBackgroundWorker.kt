package com.aibofatfish.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.Duration
import java.time.Instant
import java.time.LocalTime

class FishBackgroundWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        const val PREFS_NAME = "aibo_bg_prefs"
        const val CHANNEL_ID = "aibo_ai_push_channel"
    }

    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val fishName = prefs.getString("fishName", "Aibo 大肥魚") ?: "Aibo 大肥魚"
        val callsign = prefs.getString("userCallsign", "魚片") ?: "魚片"
        val provider = prefs.getString("provider", "gemini") ?: "gemini"
        val apiKey = prefs.getString("apiKey", "")?.trim() ?: ""
        val model = prefs.getString("model", "gemini-2.5-flash-lite") ?: "gemini-2.5-flash-lite"
        val baseUrl = prefs.getString("baseUrl", "https://generativelanguage.googleapis.com")
            ?: "https://generativelanguage.googleapis.com"
        val weightKg = prefs.getString("weightKg", "38.0") ?: "38.0"
        val personalitySummary = prefs.getString("personalitySummary", "傲嬌、貪吃白飯、嘴硬心軟") ?: ""
        val cachedSleepSummary = prefs.getString("lastSleepSummary", "") ?: ""
        val currentActivity = prefs.getString("currentActivity", "") ?: ""
        val weatherSummary = prefs.getString("weatherSummary", "") ?: ""
        val hydrationSummary = prefs.getString("hydrationSummary", "") ?: ""
        val slot = inputData.getString("slot") ?: detectSlot()

        // Try reading fresh sleep data directly from Android Health Connect (last 36h)
        val liveSleepSummary = readLatestSleepSafe() ?: cachedSleepSummary

        val aiText = if (apiKey.isNotEmpty()) {
            callAiForPush(
                provider = provider,
                apiKey = apiKey,
                model = model,
                baseUrl = baseUrl,
                fishName = fishName,
                callsign = callsign,
                weightKg = weightKg,
                personalitySummary = personalitySummary,
                sleepSummary = liveSleepSummary,
                currentActivity = currentActivity,
                weatherSummary = weatherSummary,
                hydrationSummary = hydrationSummary,
                slot = slot,
            )
        } else {
            null
        }

        val finalMessage = aiText?.takeIf { it.isNotBlank() } ?: buildFallbackMessage(
            callsign = callsign,
            weightKg = weightKg,
            sleepSummary = liveSleepSummary,
            slot = slot,
        )

        // Save last push so the floating desktop pet bubble can also show it
        prefs.edit()
            .putString("lastAiPushText", finalMessage)
            .putLong("lastAiPushAt", System.currentTimeMillis())
            .apply()

        val title = when (slot) {
            "morning" -> "☀️ $fishName 來看你起床沒"
            "night" -> "🌙 $fishName 深夜巡邏中"
            else -> "🐋 $fishName 戳了你一下"
        }

        postNotification(title, finalMessage)

        // If overlay pet is currently running, pop the live AI speech bubble too!
        if (FishOverlayService.isRunning) {
            val bubbleIntent = Intent(applicationContext, FishOverlayService::class.java).apply {
                action = FishOverlayService.ACTION_SHOW_BUBBLE
                putExtra(FishOverlayService.EXTRA_BUBBLE_TEXT, finalMessage)
            }
            try {
                applicationContext.startService(bubbleIntent)
            } catch (_: Exception) {
                // ignore if background start restricted
            }
        }

        return Result.success()
    }

    private fun detectSlot(): String {
        val h = LocalTime.now().hour
        return when {
            h in 5..11 -> "morning"
            h >= 21 || h < 4 -> "night"
            else -> "day"
        }
    }

    private suspend fun readLatestSleepSafe(): String? {
        return try {
            if (HealthConnectClient.getSdkStatus(applicationContext) != HealthConnectClient.SDK_AVAILABLE) {
                return null
            }
            val client = HealthConnectClient.getOrCreate(applicationContext)
            val now = Instant.now()
            val start = now.minus(Duration.ofHours(36))
            val res = client.readRecords(
                ReadRecordsRequest(
                    recordType = SleepSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start, now),
                )
            )
            val latest = res.records.maxByOrNull { it.endTime } ?: return null
            val mins = Duration.between(latest.startTime, latest.endTime).toMinutes().coerceAtLeast(1)
            val h = mins / 60
            val m = mins % 60
            "昨晚實際睡了 ${h} 小時 ${m} 分鐘"
        } catch (_: Exception) {
            null
        }
    }

    private fun callAiForPush(
        provider: String,
        apiKey: String,
        model: String,
        baseUrl: String,
        fishName: String,
        callsign: String,
        weightKg: String,
        personalitySummary: String,
        sleepSummary: String,
        currentActivity: String,
        weatherSummary: String,
        hydrationSummary: String,
        slot: String,
    ): String? {
        val timeDesc = when (slot) {
            "morning" -> "剛睡醒的早晨早安問候"
            "night" -> "深夜提醒別熬夜或睡前互動"
            else -> "白天的日常摸魚討白飯冒泡"
        }
        val sleepInfo = if (sleepSummary.isNotBlank()) "使用者的真實睡眠狀態：$sleepSummary。" else ""
        val activityInfo = if (currentActivity.isNotBlank()) "你現在自己的生活行程是：$currentActivity。" else ""
        val weatherInfo = if (weatherSummary.isNotBlank()) "對方所在地即時天氣：$weatherSummary（下雨記得提醒帶傘！）。" else ""
        val waterInfo = if (hydrationSummary.isNotBlank()) "對方今日喝水進度：$hydrationSummary。" else ""
        val prompt =
            "你是「$fishName」，稱呼對方「$callsign」，目前體重 $weightKg kg。性格：$personalitySummary。$sleepInfo $activityInfo $weatherInfo $waterInfo " +
                "現在請寫一則要跳在對方手機通知欄的「$timeDesc」推播訊息。要求：繁體中文、像真人即時傳訊息、35～55字以內、不要加引號、不要加 [OS] 標籤，直接輸出通知正文。"

        return try {
            if (provider == "gemini") {
                val cleanBase = baseUrl.trimEnd('/')
                val endpoint =
                    "$cleanBase/v1beta/models/${URLEncoder.encode(model, "UTF-8")}:generateContent?key=${URLEncoder.encode(apiKey, "UTF-8")}"
                val payload = JSONObject().apply {
                    put("contents", JSONArray().put(JSONObject().apply {
                        put("role", "user")
                        put("parts", JSONArray().put(JSONObject().put("text", prompt)))
                    }))
                    put("generationConfig", JSONObject().apply {
                        put("temperature", 0.88)
                        put("maxOutputTokens", 140)
                    })
                }
                val respText = httpPostJson(endpoint, payload.toString()) ?: return null
                val json = JSONObject(respText)
                val parts = json.optJSONArray("candidates")
                    ?.optJSONObject(0)
                    ?.optJSONObject("content")
                    ?.optJSONArray("parts") ?: return null
                for (i in 0 until parts.length()) {
                    val p = parts.optJSONObject(i) ?: continue
                    if (p.optBoolean("thought", false)) continue
                    val t = p.optString("text", "").trim()
                    if (t.isNotEmpty()) return cleanNotificationText(t)
                }
                null
            } else if (provider == "openai" || provider == "deepseek") {
                val cleanBase = baseUrl.trimEnd('/')
                val endpoint = "$cleanBase/chat/completions"
                val payload = JSONObject().apply {
                    put("model", model)
                    put("messages", JSONArray().put(JSONObject().apply {
                        put("role", "user")
                        put("content", prompt)
                    }))
                    put("max_tokens", 140)
                }
                val respText = httpPostJson(endpoint, payload.toString(), mapOf("Authorization" to "Bearer $apiKey"))
                    ?: return null
                val json = JSONObject(respText)
                val content = json.optJSONArray("choices")
                    ?.optJSONObject(0)
                    ?.optJSONObject("message")
                    ?.optString("content", "")
                    ?.trim() ?: return null
                cleanNotificationText(content)
            } else if (provider == "claude") {
                val cleanBase = baseUrl.trimEnd('/')
                val endpoint = "$cleanBase/v1/messages"
                val payload = JSONObject().apply {
                    put("model", model)
                    put("max_tokens", 140)
                    put("messages", JSONArray().put(JSONObject().apply {
                        put("role", "user")
                        put("content", prompt)
                    }))
                }
                val respText = httpPostJson(
                    endpoint,
                    payload.toString(),
                    mapOf(
                        "x-api-key" to apiKey,
                        "anthropic-version" to "2023-06-01",
                    )
                ) ?: return null
                val json = JSONObject(respText)
                val blocks = json.optJSONArray("content") ?: return null
                for (i in 0 until blocks.length()) {
                    val b = blocks.optJSONObject(i) ?: continue
                    if (b.optString("type") == "text") {
                        val t = b.optString("text", "").trim()
                        if (t.isNotEmpty()) return cleanNotificationText(t)
                    }
                }
                null
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun cleanNotificationText(raw: String): String {
        return raw
            .replace(Regex("\\[OS][\\s\\S]*?\\[/OS]", RegexOption.IGNORE_CASE), "")
            .replace("\n", " ")
            .trim()
            .trim('"', '「', '」')
            .take(90)
    }

    private fun httpPostJson(
        urlStr: String,
        body: String,
        extraHeaders: Map<String, String> = emptyMap(),
    ): String? {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 20000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            for ((k, v) in extraHeaders) {
                if (v.isNotBlank()) setRequestProperty(k, v)
            }
        }
        return try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body) }
            if (conn.responseCode !in 200..299) return null
            BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun buildFallbackMessage(
        callsign: String,
        weightKg: String,
        sleepSummary: String,
        slot: String,
    ): String {
        if (sleepSummary.isNotBlank() && slot == "morning") {
            return "早安${callsign}！本鯨偷看到你${sleepSummary}，快起來報到順便餵我白飯 🍚"
        }
        return when (slot) {
            "morning" -> "早安${callsign}！睡醒了嗎？本鯨今天依舊維持輕盈的 ${weightKg} kg 喔！"
            "night" -> "喂${callsign}，都幾點了還在滑手機？再不去睡本鯨要生氣了（才不是擔心你！）"
            else -> "${callsign}有空嗎？水族箱好無聊，快點進來餵本鯨吃白飯 🍚"
        }
    }

    private fun postNotification(title: String, body: String) {
        val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "大肥魚 AI 主動推播",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "大肥魚依據你的作息與睡眠，在背景現場生成的主動問候與吐槽"
            }
            nm.createNotificationChannel(channel)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                applicationContext,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val launchIntent = Intent(applicationContext, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            applicationContext,
            9001,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        NotificationManagerCompat.from(applicationContext).notify(
            (System.currentTimeMillis() % 100000).toInt(),
            notif
        )
    }
}
