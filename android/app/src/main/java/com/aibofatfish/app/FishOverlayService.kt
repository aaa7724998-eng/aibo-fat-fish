package com.aibofatfish.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import kotlin.math.abs

class FishOverlayService : Service() {

    companion object {
        @Volatile
        var isRunning: Boolean = false

        const val ACTION_START = "com.aibofatfish.app.OVERLAY_START"
        const val ACTION_STOP = "com.aibofatfish.app.OVERLAY_STOP"
        const val ACTION_SHOW_BUBBLE = "com.aibofatfish.app.OVERLAY_BUBBLE"
        const val EXTRA_BUBBLE_TEXT = "bubble_text"

        private const val FG_CHANNEL_ID = "aibo_overlay_service_channel"
        private const val FG_NOTIF_ID = 8801
    }

    private lateinit var windowManager: WindowManager
    private var rootView: LinearLayout? = null
    private var bubbleView: TextView? = null
    private var quickRow: LinearLayout? = null
    private var petSlot: FrameLayout? = null
    private var live2dWebView: WebView? = null
    private var compactAvatar: ImageView? = null
    private var modeChip: TextView? = null
    private var params: WindowManager.LayoutParams? = null
    private var live2dMode: Boolean = true

    private val handler = Handler(Looper.getMainLooper())
    private val hideBubbleRunnable = Runnable {
        bubbleView?.visibility = View.GONE
        quickRow?.visibility = View.GONE
    }

    private val ambientQuipRunnable = object : Runnable {
        override fun run() {
            if (!isRunning) return
            showBubble(pickAmbientQuip(), showActions = false, autoHideMs = 6000)
            triggerLive2d("poke")
            handler.postDelayed(this, 18 * 60 * 1000L)
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> pauseLive2d(true)
                Intent.ACTION_SCREEN_ON -> pauseLive2d(false)
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SHOW_BUBBLE -> {
                val txt = intent.getStringExtra(EXTRA_BUBBLE_TEXT)
                if (isRunning && !txt.isNullOrBlank()) {
                    showBubble(txt, showActions = true, autoHideMs = 8000)
                    triggerLive2d("poke")
                }
                return START_STICKY
            }
        }

        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        startAsForeground()

        if (!isRunning) {
            isRunning = true
            attachFloatingPet()
            showBubble("本鯨動態立繪上浮囉！輕點冒泡、長按摸頭、拖我搬家 ✨", showActions = false, autoHideMs = 4800)
            handler.postDelayed(ambientQuipRunnable, 15 * 60 * 1000L)
        }

        return START_STICKY
    }

    private fun startAsForeground() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                FG_CHANNEL_ID,
                "大肥魚桌面立繪桌寵",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "維持 Aibo 大肥魚動態立繪桌寵常駐"
            }
            nm.createNotificationChannel(ch)
        }

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(
            this, 881, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, FishOverlayService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            this, 882, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif: Notification = NotificationCompat.Builder(this, FG_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("✨ Aibo 大肥魚動態立繪桌寵運行中")
            .setContentText("點擊開啟聊天，或點下方按鈕收起桌寵")
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(0, "收起桌寵", stopPi)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(FG_NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(FG_NOTIF_ID, notif)
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun createLive2dWebView(): WebView {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        return WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }

            loadUrl("https://appassets.androidplatform.net/assets/public/overlay-pet.html")
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachFloatingPet() {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
        }

        val bubble = TextView(this).apply {
            setTextColor(Color.parseColor("#172742"))
            textSize = 12.5f
            maxWidth = dp(215)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F5FAFF"))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(2), Color.parseColor("#1B7EF2"))
            }
            elevation = dp(6).toFloat()
            visibility = View.GONE
        }

        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END
            setPadding(0, dp(4), 0, dp(4))
            visibility = View.GONE
        }

        actionsRow.addView(makeMiniChip("💬 聊天", "#1B7EF2") {
            openMainApp()
            hideAllBubbles()
        })
        actionsRow.addView(makeMiniChip("🍚 餵飯", "#F59E0B") {
            triggerLive2d("feed")
            showBubble("隔空啊姆啊姆 🍚 才沒有變胖啦！記得點進 App 記帳喔～", showActions = false, autoHideMs = 4200)
        })
        val toggleModeBtn = makeMiniChip("🫧 圓球", "#8B5CF6") {
            togglePetVisualMode()
        }
        modeChip = toggleModeBtn
        actionsRow.addView(toggleModeBtn)
        actionsRow.addView(makeMiniChip("✖", "#E54857") {
            stopSelf()
        })

        val slot = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(dp(124), dp(144))
        }

        val webView = createLive2dWebView().apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val avatar = ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher_round)
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = FrameLayout.LayoutParams(dp(64), dp(64)).apply {
                gravity = Gravity.END or Gravity.BOTTOM
            }
            setPadding(dp(3), dp(3), dp(3), dp(3))
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.WHITE)
                setStroke(dp(3), Color.parseColor("#FF6B9A"))
            }
            elevation = dp(8).toFloat()
            visibility = View.GONE
        }

        // Transparent touch capture view over Live2D/avatar so dragging & edge-snapping stay silky smooth
        val touchLayer = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.TRANSPARENT)
        }

        slot.addView(webView)
        slot.addView(avatar)
        slot.addView(touchLayer)

        container.addView(bubble)
        container.addView(actionsRow)
        container.addView(slot)

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = resources.displayMetrics.widthPixels - dp(128)
            y = (resources.displayMetrics.heightPixels * 0.42).toInt()
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false
        var longPressed = false

        val longPressRunnable = Runnable {
            longPressed = true
            triggerLive2d("pet")
            showBubble("呼嚕嚕～別在別的 App 上面一直摸本鯨的頭啦 💗", showActions = false, autoHideMs = 4200)
        }

        touchLayer.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    longPressed = false
                    handler.postDelayed(longPressRunnable, 460L)
                    slot.animate().scaleX(0.95f).scaleY(0.95f).setDuration(90).start()
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > 12 || abs(dy) > 12) {
                        moved = true
                        handler.removeCallbacks(longPressRunnable)
                    }
                    lp.x = initialX + dx
                    lp.y = initialY + dy
                    try {
                        windowManager.updateViewLayout(container, lp)
                    } catch (_: Exception) {
                        // ignore
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    handler.removeCallbacks(longPressRunnable)
                    slot.animate().scaleX(1f).scaleY(1f).setDuration(140).start()
                    if (!moved && !longPressed && event.action == MotionEvent.ACTION_UP) {
                        if (quickRow?.visibility == View.VISIBLE) {
                            hideAllBubbles()
                        } else {
                            triggerLive2d("poke")
                            showBubble(pickAmbientQuip(), showActions = true, autoHideMs = 7500)
                        }
                    } else if (moved) {
                        val screenW = resources.displayMetrics.widthPixels
                        val petW = if (live2dMode) dp(124) else dp(68)
                        lp.x = if (lp.x + petW / 2 < screenW / 2) {
                            dp(4)
                        } else {
                            screenW - petW - dp(4)
                        }
                        try {
                            windowManager.updateViewLayout(container, lp)
                        } catch (_: Exception) {
                            // ignore
                        }
                    }
                    true
                }
                else -> false
            }
        }

        rootView = container
        bubbleView = bubble
        quickRow = actionsRow
        petSlot = slot
        live2dWebView = webView
        compactAvatar = avatar
        params = lp

        try {
            windowManager.addView(container, lp)
        } catch (_: Exception) {
            stopSelf()
        }
    }

    private fun togglePetVisualMode() {
        live2dMode = !live2dMode
        val slot = petSlot ?: return
        if (live2dMode) {
            slot.layoutParams = LinearLayout.LayoutParams(dp(124), dp(144))
            live2dWebView?.visibility = View.VISIBLE
            compactAvatar?.visibility = View.GONE
            pauseLive2d(false)
            modeChip?.text = "🫧 圓球"
            showBubble("變身回動態 Live2D 立繪模式 ✨", showActions = false, autoHideMs = 3000)
        } else {
            slot.layoutParams = LinearLayout.LayoutParams(dp(68), dp(68))
            live2dWebView?.visibility = View.GONE
            compactAvatar?.visibility = View.VISIBLE
            pauseLive2d(true)
            modeChip?.text = "✨ 立繪"
            showBubble("切換成省電小圓球模式 🫧", showActions = false, autoHideMs = 3000)
        }
        rootView?.let { rv ->
            params?.let { lp ->
                try {
                    windowManager.updateViewLayout(rv, lp)
                } catch (_: Exception) {
                    // ignore
                }
            }
        }
    }

    private fun triggerLive2d(kind: String) {
        if (!live2dMode) return
        handler.post {
            try {
                live2dWebView?.evaluateJavascript("window.triggerPetReaction && window.triggerPetReaction('$kind')", null)
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    private fun pauseLive2d(paused: Boolean) {
        handler.post {
            try {
                if (paused) {
                    live2dWebView?.evaluateJavascript("window.setPetPaused && window.setPetPaused(true)", null)
                    live2dWebView?.onPause()
                } else if (live2dMode) {
                    live2dWebView?.onResume()
                    live2dWebView?.evaluateJavascript("window.setPetPaused && window.setPetPaused(false)", null)
                }
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    private fun makeMiniChip(label: String, hexBg: String, onClick: () -> Unit): TextView {
        return TextView(this).apply {
            text = label
            textSize = 11f
            setTextColor(Color.WHITE)
            setPadding(dp(8), dp(5), dp(8), dp(5))
            background = GradientDrawable().apply {
                setColor(Color.parseColor(hexBg))
                cornerRadius = dp(12).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                marginStart = dp(4)
            }
            setOnClickListener { onClick() }
        }
    }

    private fun showBubble(text: String, showActions: Boolean, autoHideMs: Long) {
        handler.post {
            bubbleView?.text = text
            bubbleView?.visibility = View.VISIBLE
            quickRow?.visibility = if (showActions) View.VISIBLE else View.GONE
            handler.removeCallbacks(hideBubbleRunnable)
            handler.postDelayed(hideBubbleRunnable, autoHideMs)
        }
    }

    private fun hideAllBubbles() {
        handler.removeCallbacks(hideBubbleRunnable)
        bubbleView?.visibility = View.GONE
        quickRow?.visibility = View.GONE
    }

    private fun pickAmbientQuip(): String {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val callsign = prefs.getString("userCallsign", "魚片") ?: "魚片"
        val weightKg = prefs.getString("weightKg", "38.0") ?: "38.0"
        val lastPush = prefs.getString("lastAiPushText", "") ?: ""
        val pool = mutableListOf(
            "盯——${callsign}又在摸魚滑手機對吧 🫧",
            "提醒一下，本鯨現在 ${weightKg} kg 絕對不是胖，是水腫！",
            "肚子微微餓了，等一下記得進來餵本鯨吃白飯 🍚",
            "點「聊天」就能馬上叫出我喔，別把我晾在螢幕旁邊啦～",
            "長按本鯨可以摸頭喔……才、才不是想被你摸！"
        )
        if (lastPush.isNotBlank()) pool.add(lastPush)
        return pool.random()
    }

    private fun openMainApp() {
        val i = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        startActivity(i)
    }

    override fun onDestroy() {
        isRunning = false
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
            // ignore
        }
        handler.removeCallbacksAndMessages(null)
        live2dWebView?.let { wv ->
            try {
                wv.onPause()
                wv.destroy()
            } catch (_: Exception) {
                // ignore
            }
        }
        rootView?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
                // ignore
            }
        }
        live2dWebView = null
        compactAvatar = null
        petSlot = null
        rootView = null
        bubbleView = null
        quickRow = null
        params = null
        super.onDestroy()
    }
}
