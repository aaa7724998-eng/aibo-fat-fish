package com.aibofatfish.app

import android.animation.ValueAnimator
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
import android.graphics.Outline
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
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
        const val ACTION_UPDATE_PREFS = "com.aibofatfish.app.OVERLAY_UPDATE_PREFS"
        const val EXTRA_BUBBLE_TEXT = "bubble_text"

        const val PREF_OVERLAY_MODE = "overlayMode"      // "live2d" | "orb"
        const val PREF_OVERLAY_SIZE = "overlaySize"      // "small" | "medium" | "large"
        const val PREF_OVERLAY_ALPHA = "overlayAlpha"    // 100 | 72
        const val PREF_PENDING_RICE = "pendingOverlayRiceBowls"
        const val PREF_PENDING_PETS = "pendingOverlayPetCount"

        private const val FG_CHANNEL_ID = "aibo_overlay_service_channel"
        private const val FG_NOTIF_ID = 8801
    }

    private lateinit var windowManager: WindowManager

    // Window 1: Pet only (never jumps or resizes when popups appear)
    private var petRoot: FrameLayout? = null
    private var live2dWebView: WebView? = null
    private var compactAvatar: ImageView? = null
    private var petLp: WindowManager.LayoutParams? = null
    private var snapAnimator: ValueAnimator? = null

    // Window 2: Floating anime speech bubble + 2x2 action popover card
    private var popupRoot: LinearLayout? = null
    private var popupLp: WindowManager.LayoutParams? = null
    private var popupAttached: Boolean = false
    private var popupTitleView: TextView? = null
    private var popupWeightView: TextView? = null
    private var bubbleTextView: TextView? = null
    private var actionsPanel: LinearLayout? = null
    private var modeBtn: TextView? = null
    private var sizeBtn: TextView? = null
    private var alphaBtn: TextView? = null
    private var peekBtn: TextView? = null

    // Persistent display state
    private var live2dMode: Boolean = true
    private var sizePreset: String = "medium"
    private var alphaPercent: Int = 100
    private var dockedOnRight: Boolean = true
    private var isDockedPeek: Boolean = false

    private val handler = Handler(Looper.getMainLooper())
    private val hidePopupRunnable = Runnable { hidePopup() }

    private val ambientQuipRunnable = object : Runnable {
        override fun run() {
            if (!isRunning) return
            if (!isDockedPeek) {
                showPopup(pickAmbientQuip(), showActions = false, autoHideMs = 5500)
                triggerLive2d("poke")
            }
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
        loadOverlayPrefs()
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
                    if (isDockedPeek) {
                        isDockedPeek = false
                        snapPetToEdge(animate = true)
                    }
                    showPopup(txt, showActions = true, autoHideMs = 8000)
                    triggerLive2d("poke")
                }
                return START_STICKY
            }
            ACTION_UPDATE_PREFS -> {
                loadOverlayPrefs()
                if (isRunning) {
                    applyPetVisualState(reposition = true)
                    refreshPopupControls()
                }
                return START_STICKY
            }
        }

        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        loadOverlayPrefs()
        startAsForeground()

        if (!isRunning) {
            isRunning = true
            attachPetWindow()
            buildPopupView()
            handler.postDelayed({
                if (isRunning) {
                    showPopup(
                        "本鯨上浮囉 ✨ 輕點開選單、長按摸頭、拖我搬家～點外面可關氣泡！",
                        showActions = false,
                        autoHideMs = 4600
                    )
                }
            }, 350L)
            handler.postDelayed(ambientQuipRunnable, 15 * 60 * 1000L)
        } else {
            applyPetVisualState(reposition = true)
        }

        return START_STICKY
    }

    private fun loadOverlayPrefs() {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        live2dMode = (prefs.getString(PREF_OVERLAY_MODE, "live2d") ?: "live2d") != "orb"
        sizePreset = prefs.getString(PREF_OVERLAY_SIZE, "medium") ?: "medium"
        if (sizePreset !in listOf("small", "medium", "large")) sizePreset = "medium"
        alphaPercent = prefs.getInt(PREF_OVERLAY_ALPHA, 100).coerceIn(55, 100)
    }

    private fun saveOverlayPrefs() {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(PREF_OVERLAY_MODE, if (live2dMode) "live2d" else "orb")
            .putString(PREF_OVERLAY_SIZE, sizePreset)
            .putInt(PREF_OVERLAY_ALPHA, alphaPercent)
            .apply()
    }

    private fun recordPendingOverlayAction(riceDelta: Int, petDelta: Int) {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val nextRice = prefs.getInt(PREF_PENDING_RICE, 0) + riceDelta
        val nextPets = prefs.getInt(PREF_PENDING_PETS, 0) + petDelta
        val editor = prefs.edit()
            .putInt(PREF_PENDING_RICE, nextRice)
            .putInt(PREF_PENDING_PETS, nextPets)
        if (riceDelta > 0) {
            val curWeight = prefs.getString("weightKg", "38.0")?.toDoubleOrNull() ?: 38.0
            val previewWeight = (curWeight + riceDelta * 0.25).coerceAtMost(140.0)
            editor.putString("weightKg", String.format(java.util.Locale.US, "%.1f", previewWeight))
        }
        editor.apply()
        refreshPopupControls()
    }

    private fun currentPetDimensionsPx(): Pair<Int, Int> {
        if (!live2dMode) {
            val orb = dp(58)
            return orb to orb
        }
        return when (sizePreset) {
            "small" -> dp(94) to dp(114)
            "large" -> dp(152) to dp(184)
            else -> dp(122) to dp(148)
        }
    }

    private fun statusBarHeightPx(): Int {
        val resId = resources.getIdentifier("status_bar_height", "dimen", "android")
        return if (resId > 0) resources.getDimensionPixelSize(resId) else dp(32)
    }

    private fun navBarHeightPx(): Int {
        val resId = resources.getIdentifier("navigation_bar_height", "dimen", "android")
        return if (resId > 0) resources.getDimensionPixelSize(resId) else dp(36)
    }

    private fun overlayWindowType(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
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
            .setContentTitle("✨ Aibo 大肥魚桌寵常駐中")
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

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    notifyLive2dSide()
                }
            }

            loadUrl("https://appassets.androidplatform.net/assets/public/overlay-pet.html")
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachPetWindow() {
        val (petW, petH) = currentPetDimensionsPx()

        val slot = FrameLayout(this).apply {
            clipChildren = false
            clipToPadding = false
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
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setPadding(dp(3), dp(3), dp(3), dp(3))
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#F5FAFF"))
                setStroke(dp(3), Color.parseColor("#38BDF8"))
            }
            outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) {
                    outline.setOval(0, 0, view.width, view.height)
                }
            }
            clipToOutline = true
            elevation = dp(8).toFloat()
        }

        // Transparent touch capture overlay for silky dragging, tap, and long-press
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

        val screenW = resources.displayMetrics.widthPixels
        val screenH = resources.displayMetrics.heightPixels

        val lp = WindowManager.LayoutParams(
            petW,
            petH,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = screenW - petW - dp(6)
            y = clampY((screenH * 0.44f).toInt(), petH)
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false
        var longPressed = false

        val longPressRunnable = Runnable {
            longPressed = true
            slot.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            if (isDockedPeek) {
                isDockedPeek = false
                snapPetToEdge(animate = true)
            }
            triggerLive2d("pet")
            recordPendingOverlayAction(riceDelta = 0, petDelta = 1)
            showPopup("呼嚕嚕～別在別的 App 上面一直摸本鯨的頭啦 💗", showActions = false, autoHideMs = 4200)
        }

        touchLayer.setOnTouchListener { v, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    snapAnimator?.cancel()
                    initialX = lp.x
                    initialY = lp.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    longPressed = false
                    handler.postDelayed(longPressRunnable, 440L)
                    slot.alpha = 1.0f
                    slot.animate().scaleX(0.94f).scaleY(0.94f).setDuration(85).start()
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > 12 || abs(dy) > 12) {
                        if (!moved) {
                            moved = true
                            isDockedPeek = false
                            handler.removeCallbacks(longPressRunnable)
                            hidePopup()
                        }
                    }
                    val (_, curH) = currentPetDimensionsPx()
                    lp.x = initialX + dx
                    lp.y = clampY(initialY + dy, curH)
                    safeUpdateLayout(slot, lp)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    handler.removeCallbacks(longPressRunnable)
                    slot.animate().scaleX(1f).scaleY(1f).setDuration(140).start()
                    slot.alpha = alphaPercent / 100f

                    if (!moved && !longPressed && event.action == MotionEvent.ACTION_UP) {
                        v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                        if (isDockedPeek) {
                            // Tap while tucked into screen bezel -> pop right back out!
                            isDockedPeek = false
                            snapPetToEdge(animate = true)
                            triggerLive2d("poke")
                            showPopup("本鯨回來啦！找我有事嗎 ✨", showActions = true, autoHideMs = 7000)
                        } else if (popupAttached) {
                            hidePopup()
                        } else {
                            triggerLive2d("poke")
                            showPopup(pickAmbientQuip(), showActions = true, autoHideMs = 8500)
                        }
                    } else if (moved) {
                        val curScreenW = resources.displayMetrics.widthPixels
                        val (curW, _) = currentPetDimensionsPx()
                        dockedOnRight = (lp.x + curW / 2) >= curScreenW / 2
                        // Drag far past bezel -> auto half-peek tuck
                        val overLeft = lp.x < -curW * 0.25f
                        val overRight = lp.x > curScreenW - curW * 0.75f
                        isDockedPeek = overLeft || overRight
                        snapPetToEdge(animate = true)
                        notifyLive2dSide()
                    }
                    true
                }
                else -> false
            }
        }

        petRoot = slot
        live2dWebView = webView
        compactAvatar = avatar
        petLp = lp

        applyPetVisualState(reposition = false)

        try {
            windowManager.addView(slot, lp)
        } catch (_: Exception) {
            stopSelf()
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun buildPopupView() {
        val cardW = dp(238)

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(11))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F8FBFF"))
                cornerRadius = dp(20).toFloat()
                setStroke(dp(2), Color.parseColor("#38BDF8"))
            }
            elevation = dp(12).toFloat()
            setOnTouchListener { _, event ->
                if (event.action == MotionEvent.ACTION_OUTSIDE) {
                    hidePopup()
                    true
                } else {
                    false
                }
            }
        }

        // Top badge header: whale name + weight tag + dismiss bubble X
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(6)
            }
        }

        val titleChip = TextView(this).apply {
            text = "🐋 Aibo 大肥魚"
            textSize = 11.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#0F4C81"))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }

        val weightBadge = TextView(this).apply {
            text = "38.0kg"
            textSize = 10.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#B45309"))
            setPadding(dp(7), dp(2), dp(7), dp(2))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FEF3C7"))
                cornerRadius = dp(10).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                marginEnd = dp(6)
            }
        }

        val dismissBtn = TextView(this).apply {
            text = "✕"
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#64748B"))
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#E2E8F0"))
            }
            layoutParams = LinearLayout.LayoutParams(dp(22), dp(22))
            setOnClickListener { hidePopup() }
        }

        headerRow.addView(titleChip)
        headerRow.addView(weightBadge)
        headerRow.addView(dismissBtn)

        // Speech bubble body
        val speechView = TextView(this).apply {
            setTextColor(Color.parseColor("#16243E"))
            textSize = 13f
            setLineSpacing(dp(3).toFloat(), 1f)
            maxLines = 4
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        // Structured 2x2 + utility action grid (shown on tap, hidden on ambient toast)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(9)
            }
            visibility = View.GONE
        }

        // Subtle divider line
        val divider = View(this).apply {
            setBackgroundColor(Color.parseColor("#DBEAFE"))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(1)
            ).apply {
                bottomMargin = dp(8)
            }
        }
        panel.addView(divider)

        // Row 1: Chat + Feed
        val row1 = makeGridRow(bottomGapDp = 6)
        row1.addView(makeActionButton("💬 開啟聊天", "#1B7EF2", "#FFFFFF", marginEndDp = 6) {
            hidePopup()
            openMainApp()
        })
        row1.addView(makeActionButton("🍚 隔空餵飯", "#F59E0B", "#FFFFFF") {
            triggerLive2d("feed")
            recordPendingOverlayAction(riceDelta = 1, petDelta = 0)
            showPopup("隔空啊姆啊姆 🍚 已記下 +1 碗白飯，打開 App 會自動同步入帳喔！", showActions = false, autoHideMs = 4200)
        })
        panel.addView(row1)

        // Row 2: Visual Mode + Size Cycle
        val row2 = makeGridRow(bottomGapDp = 6)
        val toggleModeBtn = makeActionButton("🫧 省電圓球", "#7C5CFA", "#FFFFFF", marginEndDp = 6) {
            live2dMode = !live2dMode
            saveOverlayPrefs()
            applyPetVisualState(reposition = true)
            refreshPopupControls()
            val msg = if (live2dMode) "變身回動態 Live2D 立繪 ✨" else "已切換成省電小圓球 🫧"
            showPopup(msg, showActions = false, autoHideMs = 2600)
        }
        val cycleSizeBtn = makeActionButton("📏 大小 M", "#0284C7", "#FFFFFF") {
            sizePreset = when (sizePreset) {
                "small" -> "medium"
                "medium" -> "large"
                else -> "small"
            }
            if (!live2dMode) live2dMode = true
            saveOverlayPrefs()
            applyPetVisualState(reposition = true)
            refreshPopupControls()
            repositionPopup()
        }
        modeBtn = toggleModeBtn
        sizeBtn = cycleSizeBtn
        row2.addView(toggleModeBtn)
        row2.addView(cycleSizeBtn)
        panel.addView(row2)

        // Row 3: Compact utility pills (Opacity, Edge Peek, Stop Pet)
        val row3 = makeGridRow(bottomGapDp = 0)
        val toggleAlphaBtn = makeUtilityButton("👁️ 微透", "#EFF6FF", "#1E40AF", marginEndDp = 5) {
            alphaPercent = if (alphaPercent >= 95) 72 else 100
            saveOverlayPrefs()
            petRoot?.alpha = alphaPercent / 100f
            refreshPopupControls()
        }
        val togglePeekBtn = makeUtilityButton("📌 貼邊", "#F1F5F9", "#334155", marginEndDp = 5) {
            isDockedPeek = !isDockedPeek
            hidePopup()
            snapPetToEdge(animate = true)
        }
        val stopPetBtn = makeUtilityButton("✖ 收起", "#FEE2E2", "#DC2626") {
            stopSelf()
        }
        alphaBtn = toggleAlphaBtn
        peekBtn = togglePeekBtn
        row3.addView(toggleAlphaBtn)
        row3.addView(togglePeekBtn)
        row3.addView(stopPetBtn)
        panel.addView(row3)

        card.addView(headerRow)
        card.addView(speechView)
        card.addView(panel)

        val lp = WindowManager.LayoutParams(
            cardW,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
        }

        popupRoot = card
        popupLp = lp
        popupTitleView = titleChip
        popupWeightView = weightBadge
        bubbleTextView = speechView
        actionsPanel = panel

        refreshPopupControls()
    }

    private fun makeGridRow(bottomGapDp: Int): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(bottomGapDp)
            }
        }
    }

    private fun makeActionButton(
        label: String,
        bgHex: String,
        textHex: String,
        marginEndDp: Int = 0,
        onClick: () -> Unit
    ): TextView {
        return TextView(this).apply {
            text = label
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor(textHex))
            gravity = Gravity.CENTER
            maxLines = 1
            setPadding(dp(8), dp(8), dp(8), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor(bgHex))
                cornerRadius = dp(12).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(marginEndDp)
            }
            setOnClickListener {
                performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                onClick()
            }
        }
    }

    private fun makeUtilityButton(
        label: String,
        bgHex: String,
        textHex: String,
        marginEndDp: Int = 0,
        onClick: () -> Unit
    ): TextView {
        return TextView(this).apply {
            text = label
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor(textHex))
            gravity = Gravity.CENTER
            maxLines = 1
            setPadding(dp(6), dp(6), dp(6), dp(6))
            background = GradientDrawable().apply {
                setColor(Color.parseColor(bgHex))
                cornerRadius = dp(10).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginEnd = dp(marginEndDp)
            }
            setOnClickListener {
                performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                onClick()
            }
        }
    }

    private fun refreshPopupControls() {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val fishName = prefs.getString("fishName", "Aibo 大肥魚") ?: "Aibo 大肥魚"
        val weightKg = prefs.getString("weightKg", "38.0") ?: "38.0"

        popupTitleView?.text = "🐋 $fishName"
        popupWeightView?.text = "${weightKg} kg"
        modeBtn?.text = if (live2dMode) "🫧 省電圓球" else "✨ 動態立繪"
        val sizeTag = when (sizePreset) {
            "small" -> "S"
            "large" -> "L"
            else -> "M"
        }
        sizeBtn?.text = "📏 大小 $sizeTag"
        alphaBtn?.text = if (alphaPercent >= 95) "👁️ 微透" else "👁️ 清晰"
        peekBtn?.text = if (isDockedPeek) "📌 展開" else "📌 貼邊"
    }

    private fun applyPetVisualState(reposition: Boolean) {
        val slot = petRoot ?: return
        val lp = petLp ?: return
        val (petW, petH) = currentPetDimensionsPx()

        lp.width = petW
        lp.height = petH
        slot.alpha = alphaPercent / 100f

        if (live2dMode) {
            live2dWebView?.visibility = View.VISIBLE
            compactAvatar?.visibility = View.GONE
            pauseLive2d(false)
        } else {
            live2dWebView?.visibility = View.GONE
            compactAvatar?.visibility = View.VISIBLE
            pauseLive2d(true)
        }

        if (reposition) {
            lp.y = clampY(lp.y, petH)
            lp.x = targetSnapX(petW)
            safeUpdateLayout(slot, lp)
            if (popupAttached) repositionPopup()
        }
    }

    private fun clampY(rawY: Int, petH: Int): Int {
        val screenH = resources.displayMetrics.heightPixels
        val minY = statusBarHeightPx() + dp(8)
        val maxY = (screenH - navBarHeightPx() - petH - dp(12)).coerceAtLeast(minY)
        return rawY.coerceIn(minY, maxY)
    }

    private fun targetSnapX(petW: Int): Int {
        val screenW = resources.displayMetrics.widthPixels
        val margin = dp(4)
        return if (isDockedPeek) {
            val tuckOffset = (petW * 0.44f).toInt()
            if (dockedOnRight) screenW - petW + tuckOffset else -tuckOffset
        } else {
            if (dockedOnRight) screenW - petW - margin else margin
        }
    }

    private fun snapPetToEdge(animate: Boolean) {
        val slot = petRoot ?: return
        val lp = petLp ?: return
        val (petW, petH) = currentPetDimensionsPx()
        val endX = targetSnapX(petW)
        lp.y = clampY(lp.y, petH)

        snapAnimator?.cancel()
        if (!animate) {
            lp.x = endX
            safeUpdateLayout(slot, lp)
            return
        }

        val startX = lp.x
        snapAnimator = ValueAnimator.ofInt(startX, endX).apply {
            duration = 230L
            interpolator = DecelerateInterpolator()
            addUpdateListener { anim ->
                lp.x = anim.animatedValue as Int
                safeUpdateLayout(slot, lp)
            }
            start()
        }
    }

    private fun showPopup(text: String, showActions: Boolean, autoHideMs: Long) {
        handler.post {
            val card = popupRoot ?: return@post
            val lp = popupLp ?: return@post
            refreshPopupControls()
            bubbleTextView?.text = text
            actionsPanel?.visibility = if (showActions) View.VISIBLE else View.GONE

            positionPopupParams(card, lp)

            if (!popupAttached) {
                card.alpha = 0f
                card.scaleX = 0.92f
                card.scaleY = 0.92f
                try {
                    windowManager.addView(card, lp)
                    popupAttached = true
                    card.animate()
                        .alpha(1f)
                        .scaleX(1f)
                        .scaleY(1f)
                        .setDuration(150L)
                        .setInterpolator(DecelerateInterpolator())
                        .start()
                } catch (_: Exception) {
                    popupAttached = false
                }
            } else {
                safeUpdateLayout(card, lp)
            }

            handler.removeCallbacks(hidePopupRunnable)
            handler.postDelayed(hidePopupRunnable, autoHideMs)
        }
    }

    private fun repositionPopup() {
        val card = popupRoot ?: return
        val lp = popupLp ?: return
        if (!popupAttached) return
        positionPopupParams(card, lp)
        safeUpdateLayout(card, lp)
    }

    private fun positionPopupParams(card: View, lp: WindowManager.LayoutParams) {
        val screenW = resources.displayMetrics.widthPixels
        val screenH = resources.displayMetrics.heightPixels
        val statusH = statusBarHeightPx()
        val navH = navBarHeightPx()

        val popupW = lp.width.takeIf { it > 0 } ?: dp(238)
        card.measure(
            View.MeasureSpec.makeMeasureSpec(popupW, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        )
        val popupH = card.measuredHeight.coerceAtLeast(dp(64))

        val pLp = petLp
        val (petW, petH) = currentPetDimensionsPx()
        val petX = pLp?.x ?: (screenW - petW - dp(6))
        val petY = pLp?.y ?: (screenH / 2)

        val edgeMargin = dp(10)
        val rawX = if (dockedOnRight) {
            petX + petW - popupW
        } else {
            petX
        }
        lp.x = rawX.coerceIn(edgeMargin, (screenW - popupW - edgeMargin).coerceAtLeast(edgeMargin))

        // Prefer above pet; flip cleanly below if near status bar
        val gap = dp(8)
        val aboveY = petY - popupH - gap
        val minTopY = statusH + dp(10)
        val maxBottomY = (screenH - navH - popupH - dp(12)).coerceAtLeast(minTopY)

        lp.y = if (aboveY >= minTopY) {
            aboveY
        } else {
            (petY + petH + gap).coerceIn(minTopY, maxBottomY)
        }
    }

    private fun hidePopup() {
        handler.removeCallbacks(hidePopupRunnable)
        val card = popupRoot ?: return
        if (!popupAttached) return
        try {
            windowManager.removeView(card)
        } catch (_: Exception) {
            // ignore
        }
        popupAttached = false
    }

    private fun safeUpdateLayout(view: View, lp: WindowManager.LayoutParams) {
        try {
            windowManager.updateViewLayout(view, lp)
        } catch (_: Exception) {
            // ignore
        }
    }

    private fun notifyLive2dSide() {
        if (!live2dMode) return
        val side = if (dockedOnRight) "right" else "left"
        handler.post {
            try {
                live2dWebView?.evaluateJavascript("window.setPetSide && window.setPetSide('$side')", null)
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    private fun triggerLive2d(kind: String) {
        if (!live2dMode) return
        handler.post {
            try {
                live2dWebView?.evaluateJavascript(
                    "window.triggerPetReaction && window.triggerPetReaction('$kind')",
                    null
                )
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

    private fun pickAmbientQuip(): String {
        val prefs = getSharedPreferences(FishBackgroundWorker.PREFS_NAME, Context.MODE_PRIVATE)
        val callsign = prefs.getString("userCallsign", "魚片") ?: "魚片"
        val weightKg = prefs.getString("weightKg", "38.0") ?: "38.0"
        val lastPush = prefs.getString("lastAiPushText", "") ?: ""
        val currentActivity = prefs.getString("currentActivity", "") ?: ""
        val weatherSummary = prefs.getString("weatherSummary", "") ?: ""
        val hydrationSummary = prefs.getString("hydrationSummary", "") ?: ""
        val pool = mutableListOf(
            "盯——${callsign}又在摸魚滑手機對吧 🫧",
            "提醒一下，本鯨現在 ${weightKg} kg 絕對不是胖，是水腫！",
            "肚子微微餓了，等一下記得進來餵本鯨吃白飯 🍚",
            "點「開啟聊天」就能馬上叫出我喔，別把我晾在螢幕旁邊啦～",
            "長按本鯨可以摸頭喔……才、才不是想被你摸！"
        )
        if (currentActivity.isNotBlank()) {
            pool.add("本鯨現在的自主行程是【${currentActivity}】喔！${callsign}要不要進來探班陪我玩？✨")
            pool.add("剛剛正在認真執行【${currentActivity}】，才不是在螢幕旁邊發呆呢 🫧")
        }
        if (weatherSummary.isNotBlank()) {
            if (weatherSummary.contains("雨") || weatherSummary.contains("☂️")) {
                pool.add("外面現在【${weatherSummary}】，本鯨都撐起透明小雨傘了，${callsign}出門記得帶傘喔！☔")
            } else {
                pool.add("看了一下外面天氣是【${weatherSummary}】！出門別忘了照顧好自己喔 ✨")
            }
        }
        if (hydrationSummary.isNotBlank() && !hydrationSummary.contains("(100%)")) {
            pool.add("💧 提醒喝水！【${hydrationSummary}】快去喝一口水，本鯨陪你吐泡泡乾杯 🫧")
        }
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
        snapAnimator?.cancel()
        snapAnimator = null
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
            // ignore
        }
        handler.removeCallbacksAndMessages(null)
        hidePopup()
        live2dWebView?.let { wv ->
            try {
                wv.onPause()
                wv.destroy()
            } catch (_: Exception) {
                // ignore
            }
        }
        petRoot?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
                // ignore
            }
        }
        live2dWebView = null
        compactAvatar = null
        petRoot = null
        petLp = null
        popupRoot = null
        popupLp = null
        popupTitleView = null
        popupWeightView = null
        bubbleTextView = null
        actionsPanel = null
        modeBtn = null
        sizeBtn = null
        alphaBtn = null
        peekBtn = null
        super.onDestroy()
    }
}
