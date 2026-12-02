# 🐋 Aibo 大肥魚（Aibo Fat Fish）

以 **Aibo Live2D 形象** 與網路爆紅「藍色大肥魚／鯨魚娘」靈魂打造的 **手機優先 PWA 養成系 AI 伴侶**。純前端 **BYOK（Bring Your Own Key）** 本機隱私架構，支援 **GitHub Pages** 一鍵上線、手機「加入主畫面」全螢幕體驗，並從零開始認識你。

- **線上網址（GitHub Pages）**：`https://aaa7724998-eng.github.io/aibo-fat-fish/`

## 核心功能

1. **🐟 Aibo Live2D 大肥魚舞台與「吃白飯養肥」系統**
   - 直接沿用 Aibo 的 UG Cubism 4 Live2D 動態模型（可一鍵切換輕量省電頭像）。
   - 聊天消耗的真實 Token 會自動換算成「🍚 白飯碗數」，搭配手動餵飯按鈕，讓她從「苗條小魚苗」一路進化到「圓潤大肥魚」「傳說級白飯精」，連模型視覺比例也會微幅變圓潤！
   - 戳戳 Aibo 會觸發即時 Live2D 表情與性格化抗議台詞（例如「這不是胖，是深海壓力水腫！」）。
2. **🧠 偷看內心戲 OS（雙層反差萌）**
   - 每則回覆支援折疊式「偷看大肥魚內心戲 (OS)」區塊，也原生相容 DeepSeek Reasoner 的 `reasoning_content`。
3. **📓 從零開始認識我（背景記憶本＋秘密外號）**
   - 初始記憶完全空白，每輪聊天後在背景零延遲悄悄萃取你的喜好、生活習慣、目標與雷點，並支援原生 Tool Calling 主動幫你取專屬「魚片外號」，關係從 Lv.1「初見陌生魚片」逐步升級。
   - 支援匯出 Obsidian `MEMORY.md` 與完整 JSON 備份／還原。
4. **🧪 人格實驗室（盡情調教你的專屬脾氣）**
   - 內建 5 組起始 Preset 與 **6 維即時性格滑桿**（傲嬌、嘴賤、摸魚、白飯執念、內心戲、溫柔黏人）。
   - 內建「即時試戲沙盒」（不污染主對話）與「實驗版本快照＋一鍵回滾」。
5. **📱 大肥魚的朋友圈**
   - 根據你當天的真實聊天、吃掉的白飯碗數與體重自動發朋友圈吐槽你，支援按讚與底下留言互嗆！
6. **✨ Google Gemini 免費額度優先（附進階多模型）**
   - 預設內建 **Google Gemini**（`gemini-2.5-flash-lite`、`gemini-2.5-flash`、`gemini-3.5-flash-lite`、`gemma-4-26b-a4b-it`），進階選項另支援 **DeepSeek**、**OpenAI / 相容端點** 與 **Anthropic Claude**，並提供免金鑰體驗模式。

## 本地開發與測試

```bash
npm install
npm run dev
npm run lint
npm run test
npm run build
```

## 手機安裝方式（PWA）

1. 開啟 GitHub Pages 網址。
2. **iOS Safari**：點底部分享按鈕 →「加入主畫面」。
3. **Android Chrome**：點右上角選單 →「安裝應用程式 / 加到主畫面」。
4. 點右上角齒輪，貼上 Google AI Studio 免費 Gemini API Key 即可開養！
