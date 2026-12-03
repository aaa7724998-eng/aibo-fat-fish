# 🐋 Aibo 大肥魚（Aibo Fat Fish）

以 **Aibo Live2D 形象** 與網路爆紅「藍色大肥魚／鯨魚娘」靈魂打造的 **手機優先 PWA ＋ 原生 Android APK 養成系 AI 伴侶**。純前端 **BYOK（Bring Your Own Key）** 本機隱私架構，從零開始認識你，還有自己的自主生活日程、真實世界娛樂、睡眠陪伴與透明動態桌面桌寵！

- **線上網頁版（GitHub Pages PWA）**：`https://aaa7724998-eng.github.io/aibo-fat-fish/`
- **最新簽章 Android APK 下載**：`https://github.com/aaa7724998-eng/aibo-fat-fish/releases/latest`

---

## 核心功能

1. **🐟 Aibo Live2D 互動舞台與「吃白飯養肥」系統**
   - 內建離線 UG Cubism 4 Live2D 動態模型（可一鍵切換輕量省電頭像），支援視線追蹤、短按戳戳、長按摸頭與「🍚 餵白飯」特效動畫。
   - 聊天消耗的 **API 真實 Token 用量**（自動讀取 Gemini `usageMetadata`、OpenAI／DeepSeek `usage`、Claude `usage`）換算成「🍚 白飯碗數」，讓她從「苗條小魚苗」一路進化到「圓潤大肥魚」「傳說級白飯精」，模型體型也會即時微幅變圓潤！
   - 切分頁或背景化時自動暫停渲染（`30 FPS` 節能上限），切回互動秒開不重載。

2. **🧠 偷看內心戲 OS 與多模型支援**
   - 每則回覆支援折疊式「偷看大肥魚內心戲 `[OS]`」雙層反差萌，並原生相容 DeepSeek Reasoner / Gemini Thinking / Claude Thinking 思考鏈。
   - 預設內建 **Google Gemini（免費額度優先）**（支援 Gemini 3.x `thoughtSignature` 與原生 Tool Calling），進階另支援 **DeepSeek**、**OpenAI／相容端點** 與 **Anthropic Claude**（皆支援多輪工具呼叫），也提供免金鑰體驗模式。

3. **📅 自主每日行程表 ＋ 5 大真實世界娛樂互動**
   - 她有自己的個人娛樂庫與每日 24 小時自主排程，會隨時間自動執行行程、累積興趣熟練度 XP 升級，並可讓你「突襲探班・一起玩」。
   - **真的串接真實世界**：
     - 📺 **MyAnimeList（Jikan API）**：真的去翻當季熱門新番並寫推坑短評。
     - 🎵 **iTunes Search API**：挖出真實日系／動漫歌曲，卡片內直接 **試聽 30 秒原曲**（另附離線 8-bit 合成旋律）。
     - 📚 **Wikipedia REST API**：隨機逛繁中維基百科冷知識並考你。
     - 🎨 **SVG 原創塗鴉畫室**：AI 或程序化親手畫出向量插畫（經 DOMPurify 嚴格安全淨化），支援直接下載收藏。
     - 🎮 **「深海接白飯」30 秒小遊戲**：跟大肥魚 PK 手速分數，戰績會自動寫入記憶與對話！

4. **🌙 深海睡眠陪伴與 Android Health Connect 串接**
   - 內建離線 Web Audio 助眠音景（海浪、雨聲、深海低頻白噪聲）與睡眠陪伴計時。
   - Android APK 原生串接 **Health Connect**，可讀取手錶／健康 App 的深睡、REM、淺睡紀錄並評分，也能將陪伴睡眠寫回系統健康資料，讓她依照你的真實作息唸你或關心你。

5. **📓 從零開始認識我（記憶本、外號與隱私備份）**
   - 初始記憶完全空白，透過對話內原生 Tool Calling 與可開關的背景記憶萃取（可於設定關閉以節省免費 API 配額），慢慢記住你的喜好、習慣、目標與雷點，並偷幫你取專屬「魚片外號」。
   - 支援匯出 Obsidian `MEMORY.md` 與安全去敏的完整 JSON 備份（預設自動移除 API Key，還原時自動保留本機既有金鑰）。

6. **🧪 人格實驗室與 📱 大肥魚朋友圈**
   - 內建 5 組起始 Preset、**6 維即時性格滑桿與雷達圖**、不污染主對話的「即時試戲沙盒」，以及支援 👍／👎 評分統計的「實驗快照與一鍵回滾」。
   - 根據當天真實聊天、吃掉的白飯與今日行程自動發朋友圈吐槽你，支援按讚與底下留言互嗆。

7. **📱 Android 原生 APK 專屬能力**
   - **透明動態 Live2D 桌面桌寵**：跨 App 常駐懸浮，支援大小／透明度／省電圓球切換、拖曳貼邊半隱藏、熄屏自動暫停，以及「🍚 隔空餵飯／長按摸頭」自動回寫同步主 App 體重與心情。
   - **WorkManager 背景 AI 主動推播**：早晚自動讀取 Health Connect 睡眠紀錄，現場呼叫模型（支援 Gemini／OpenAI／DeepSeek／Claude）發送真人感手機通知。
   - **App 內建一鍵自更新**：自動檢查 GitHub Releases 最新簽章 APK，支援即時進度條下載、HTTPS 官方網域白名單與 **SHA-256 完整性校驗**。

---

## 本地開發與測試

```bash
npm install
npm run dev
npm run lint
npm run test
npm run build
```

同步至 Android 專案（Capacitor 8）：

```bash
npm run build
npx cap sync android
```

## 安裝方式

### 方式一：Android 原生 APK（推薦，解鎖桌寵／睡眠健康連線／背景 AI 推播）
1. 前往 [GitHub Releases](https://github.com/aaa7724998-eng/aibo-fat-fish/releases/latest) 下載最新 `aibo-fat-fish.apk` 並安裝。
2. 後續有新版本時，開啟 App 會自動提示並支援一鍵下載更新。

### 方式二：手機 PWA（iOS / Android 免安裝檔）
1. 用手機瀏覽器開啟 `https://aaa7724998-eng.github.io/aibo-fat-fish/`。
2. **iOS Safari**：點底部分享按鈕 →「加入主畫面」。
3. **Android Chrome**：點右上角選單 →「安裝應用程式／加到主畫面」。
4. 點右上角齒輪，貼上 Google AI Studio 免費 Gemini API Key 即可開養！
