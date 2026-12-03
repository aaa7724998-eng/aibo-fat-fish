# 🐋 Aibo 大肥魚（Aibo Fat Fish）

以 **Aibo Live2D 形象** 與網路爆紅「藍色大肥魚／鯨魚娘」靈魂打造的 **手機優先 PWA ＋ 原生 Android APK 全螢幕虛擬寵物 AI 伴侶**。純前端 **BYOK（Bring Your Own Key）** 本機隱私架構，結合 **語音朗讀與 Live2D 嘴型同步、番茄鐘專注陪伴、海馬體 256 維語義記憶、即時 Google 聯網搜尋、情境動機引擎、許願清單共創、即時手機天氣換裝、水波紋喝水計數器** 與 **透明動態 Live2D 桌面桌寵**！

- **線上網頁版（GitHub Pages PWA）**：`https://aaa7724998-eng.github.io/aibo-fat-fish/`
- **最新簽章 Android APK 下載**：`https://github.com/aaa7724998-eng/aibo-fat-fish/releases/latest`

---

## 核心功能

1. **🐟 全螢幕水族箱遊戲化 Live2D 舞台、🎙️ 語音朗讀嘴型同步與「吃白飯養肥」系統**
   - 內建離線 UG Cubism 4 Live2D 動態模型（可切換輕量頭像），搭配日夜光影水族箱佈景、視線追蹤、短按戳戳、長按摸頭、即時對話視覺小說氣泡與「🍚 餵白飯」特效動畫。
   - **🎙️ 跨平台 TTS 語音朗讀 ＋ Live2D 嘴型同步（`ParamMouthOpenY`）**：Android APK 走原生 `TextToSpeech`、瀏覽器走 Web Speech API，自動過濾 `[OS]`／Markdown／程式碼區塊，可調語速／音調／自動朗讀，說話時 Live2D 嘴巴即時同步開合。
   - 讀取 **API 真實 Token 用量** 並搭配平衡成長曲線換算白飯與體重進化，模型視覺比例即時微幅變圓潤，且切分頁／背景化自動暫停（`30 FPS` 節能上限）。

2. **🧠 活人感對話引擎（情境動機 ＋ Context-Gated 精簡 Prompt ＋ 內心戲 OS）**
   - 內建 **情境與內在動機引擎**：會辨識你當下是需要安慰、撒嬌、查資料、互虧還是隨口問候，並結合她此刻的飽食度、天氣、剛完成的娛樂探索產生自然活潑的 LINE 聊天節奏。
   - **Context Gating 按需注入**：只在話題相關時才帶入天氣／喝水／番茄鐘／願望／白飯模組，並自動清理短記憶歷史格式慣性，避免輕量模型鎖死在固定模板。
   - 預設內建 **Google Gemini（免費額度優先）**（支援 Gemini 3.x `thoughtSignature`、多輪 Tool Calling 與 `[OS]`-only 續接），進階另支援 **DeepSeek**、**OpenAI／相容端點** 與 **Anthropic Claude**，並提供免金鑰體驗模式。

3. **🧬 海馬體 256 維語義記憶 ＋ 🌐 即時 Google 聯網搜尋**
   - **高容量 IndexedDB 儲存**（最高保留 600 則含圖對話與全部 256 維語義向量），採 **Core 核心記憶 ＋ Archival 歸檔記憶** 雙層架構。
   - 針對 `gemini-embedding-001` 校準餘弦基線與顯著突出門檻（混合詞法＋語義檢索），只喚醒真正相關的長期記憶，被喚醒 3 次自動晉升為核心記憶，並在聊天氣泡顯示喚醒與聯網徽章。
   - 內建 `search_web`（優先走 **Gemini Google Search Grounding**，無 Key 自動退回 Wikipedia + DuckDuckGo）與 `fetch_live_news` 即時新聞工具。

4. **🍅 番茄鐘專注陪伴 ＋ 🌠 願望清單共創 ＋ ☔ 即時天氣換裝 ＋ 💧 水波紋喝水計數器**
   - **🍅 番茄鐘專注陪伴模式**：自訂專注任務與 15/25/45/50 分鐘倒數環（關閉視窗仍持續倒數並顯示在舞台左上角 `🍅` 膠囊），專注時大肥魚會自動切換伏案陪伴表情，完工自動播放和弦提示音、獎勵 `+1` 碗慶功白飯與連續專注天數（`streakDays`），還能一鍵找她聊聊專注成果。
   - **許願清單（Wishlist）**：AI 聊天時可透過 `make_feature_wish` 工具主動許下想獲得的新能力，支援一鍵複製開發交接 Prompt 與願望實現慶祝儀式。
   - **即時手機天氣感應**：自動偵測定位／城市天氣，下雨自動撐起透明小雨傘並提醒帶傘、艷陽高照戴上酷炫墨鏡，搭配舞台雨滴／陽光／雪花特效。
   - **水波紋喝水計數器**：記錄每日喝水杯數、吐泡泡乾杯音效與連續達標紀錄（`streakDays`），並同步至桌寵與 AI 對話關心。

5. **📅 自主每日行程表 ＋ 5 大真實世界娛樂 ＋ 熟練度加成**
   - 她有自己的每日 24 小時自主排程與個人娛樂庫（含自訂興趣上網學習與離線帶回收藏），升級熟練度可解鎖真實遊戲倍率與餵飯心情加成。
   - **真實串接 5 大娛樂**：MyAnimeList 當季新番、iTunes 30 秒原曲試聽（含 8-bit 合成旋律）、中文維基百科實逛、DOMPurify 安全淨化 SVG 畫室、30 秒「深海接白飯」小遊戲 PK。

6. **🌙 深海睡眠陪伴、Health Connect、🧪 人格實驗室與 📱 朋友圈**
   - 離線 Web Audio 助眠音景（海浪／雨聲／深海低頻）與 Android **Health Connect** 睡眠階段讀寫。
   - 6 維性格滑桿與雷達圖、即時試戲沙盒、支援 👍／👎 評分統計的快照回滾，以及根據當日生活自動發佈的大肥魚朋友圈。

7. **📱 Android 原生 APK 專屬能力與隱私備份**
   - **透明動態 Live2D 桌面桌寵**：支援大小／透明度／省電圓球／貼邊半藏、熄屏暫停，以及「隔空餵飯／長按摸頭」自動回寫同步主 App。
   - **WorkManager 背景 AI 主動推播**：早晚自動讀取 Health Connect 睡眠、天氣與喝水進度，現場呼叫模型發送手機通知。
   - **原生 MediaStore 匯出與隱私去敏**：備份 JSON 預設自動移除 API Key（還原時保留本機既有金鑰），Android 端直接存進 `Downloads/AiboFatFish` 並彈出系統分享面板，另支援一鍵複製 JSON 與 Obsidian `MEMORY.md`。
   - **App 內建一鍵自更新**：支援即時進度條下載、HTTPS 官方網域白名單與 **SHA-256 完整性校驗**。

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

### 方式一：Android 原生 APK（推薦，解鎖桌寵／睡眠健康連線／背景 AI 推播／原生匯出）
1. 前往 [GitHub Releases](https://github.com/aaa7724998-eng/aibo-fat-fish/releases/latest) 下載最新 `aibo-fat-fish.apk` 並安裝。
2. 後續有新版本時，開啟 App 會自動提示並支援一鍵下載更新（含 SHA-256 校驗）。

### 方式二：手機 PWA（iOS / Android 免安裝檔）
1. 用手機瀏覽器開啟 `https://aaa7724998-eng.github.io/aibo-fat-fish/`。
2. **iOS Safari**：點底部分享按鈕 →「加入主畫面」。
3. **Android Chrome**：點右上角選單 →「安裝應用程式／加到主畫面」。
4. 點右上角齒輪，貼上 Google AI Studio 免費 Gemini API Key 即可開養！
