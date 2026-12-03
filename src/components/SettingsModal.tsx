import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Layers,
  Plug,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ADVANCED_PROVIDERS, PROVIDERS } from '../config/providers'
import { testProviderConnection } from '../services/aiClient'
import {
  type BackgroundStatus,
  getBackgroundStatus,
  type OverlayMode,
  type OverlaySize,
  requestFloatingOverlayPermission,
  setBackgroundAiPush,
  startFloatingPet,
  stopFloatingPet,
  triggerTestBackgroundAiPush,
  updateFloatingPetPrefs,
} from '../services/backgroundBridge'
import { isNativeAndroid } from '../services/nativeBridge'
import { isTtsSupported, speakFishText, stopFishSpeech } from '../services/ttsService'
import {
  type DownloadProgressEvent,
  getInstalledAppVersion,
  type UpdateCheckResult,
} from '../services/updaterBridge'
import type { AppSettings, ProviderId, ThemeMode } from '../types/fish'

interface SettingsModalProps {
  open: boolean
  settings: AppSettings
  canNativeInstall: boolean
  isInstalledPwa: boolean
  updateInfo: UpdateCheckResult | null
  checkingUpdate: boolean
  downloadingUpdate: boolean
  downloadProgress: DownloadProgressEvent | null
  onCheckUpdate: () => void
  onInstallUpdate: () => void
  onTriggerInstall: () => void
  onToggleNotifications: (enabled: boolean) => void
  onTestNotification: () => void
  onToast: (msg: string) => void
  onClose: () => void
  onChangeSettings: (next: AppSettings) => void
  onResetAllData: () => void
}

export function SettingsModal({
  open,
  settings,
  canNativeInstall,
  isInstalledPwa,
  updateInfo,
  checkingUpdate,
  downloadingUpdate,
  downloadProgress,
  onCheckUpdate,
  onInstallUpdate,
  onTriggerInstall,
  onToggleNotifications,
  onTestNotification,
  onToast,
  onClose,
  onChangeSettings,
  onResetAllData,
}: SettingsModalProps) {
  const [showAdvancedProviders, setShowAdvancedProviders] = useState(
    settings.activeProvider !== 'gemini'
  )
  const [testing, setTesting] = useState(false)
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [bgStatus, setBgStatus] = useState<BackgroundStatus>({
    isNative: false,
    canDrawOverlay: false,
    overlayRunning: false,
    bgAiEnabled: false,
    lastAiPushText: '',
    overlayMode: 'live2d',
    overlaySize: 'medium',
    overlayAlpha: 100,
  })

  const [appVer, setAppVer] = useState<{ isNative: boolean; versionCode: number; versionName: string }>({
    isNative: false,
    versionCode: 0,
    versionName: 'Web PWA',
  })

  useEffect(() => {
    if (!open) return
    void getBackgroundStatus().then(setBgStatus)
    void getInstalledAppVersion().then(setAppVer)
  }, [open])

  if (!open) return null

  const activeMeta = PROVIDERS[settings.activeProvider]
  const activeCfg = settings.providers[settings.activeProvider]

  const selectProvider = (id: ProviderId) => {
    setTestMsg(null)
    onChangeSettings({
      ...settings,
      activeProvider: id,
    })
  }

  const updateActiveProviderCfg = (patch: Partial<typeof activeCfg>) => {
    onChangeSettings({
      ...settings,
      providers: {
        ...settings.providers,
        [settings.activeProvider]: {
          ...activeCfg,
          ...patch,
        },
      },
    })
  }

  const handleTest = async () => {
    setTesting(true)
    setTestMsg(null)
    try {
      const msg = await testProviderConnection(settings)
      setTestMsg({ ok: true, text: msg })
    } catch (err) {
      setTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : '連線測試失敗',
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>⚙️ AI 大腦與顯示設定</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉設定">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {appVer.isNative ? (
            <div
              style={{
                padding: 12,
                borderRadius: 14,
                background: 'var(--whale-soft)',
                border: '1.5px solid var(--whale-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Download size={15} /> App 自動更新（免開瀏覽器）
                </strong>
                <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--whale)', fontWeight: 700 }}>
                  v{appVer.versionName}
                </span>
              </div>

              {updateInfo?.hasUpdate ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-primary)', fontWeight: 600 }}>
                  ✨ 發現新版 <strong>v{updateInfo.latestVersionName}</strong>
                  {updateInfo.notes ? `：${updateInfo.notes.slice(0, 60)}` : ''}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  點下方按鈕直接檢查 GitHub 最新版，有新版會直接在 App 裡下載並跳出系統更新視窗。
                </div>
              )}

              {downloadingUpdate && (
                <div>
                  <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', marginBottom: 4 }}>
                    正在下載更新…{' '}
                    {downloadProgress && downloadProgress.percent >= 0
                      ? `${downloadProgress.percent}% (${downloadProgress.downloadedMb}/${downloadProgress.totalMb} MB)`
                      : '準備中'}
                  </div>
                  <div className="rank-bar-track">
                    <div
                      className="rank-bar-fill"
                      style={{ width: `${Math.max(8, downloadProgress?.percent ?? 10)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="chip-row">
                <button
                  type="button"
                  className="btn sm"
                  disabled={checkingUpdate || downloadingUpdate}
                  onClick={onCheckUpdate}
                >
                  <RefreshCw size={13} /> {checkingUpdate ? '檢查中…' : '檢查最新版本'}
                </button>
                {updateInfo?.hasUpdate && (
                  <button
                    type="button"
                    className="btn primary sm"
                    disabled={downloadingUpdate}
                    onClick={onInstallUpdate}
                  >
                    <Download size={13} /> {downloadingUpdate ? '下載中…' : '一鍵下載並更新'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: 12,
                borderRadius: 14,
                background: 'var(--whale-soft)',
                border: '1px solid var(--whale-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Smartphone size={15} /> 安裝到手機主畫面（PWA）
                </strong>
                {isInstalledPwa && (
                  <span style={{ fontSize: 11.5, color: 'var(--success)', fontWeight: 700 }}>
                    已安裝完成
                  </span>
                )}
              </div>
              {!isInstalledPwa && canNativeInstall ? (
                <button type="button" className="btn primary sm" onClick={onTriggerInstall}>
                  <Smartphone size={14} /> 一鍵安裝為手機 App
                </button>
              ) : !isInstalledPwa ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                  <div>
                    <strong>Android Chrome</strong>：點瀏覽器右上角「⋮」→「安裝應用程式」或「加到主畫面」
                  </div>
                  <div>
                    <strong>iPhone Safari</strong>：點底部「分享」圖示 →「加入主畫面」→「新增」
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  你現在已經是用手機獨立 App 模式開啟大肥魚囉！
                </div>
              )}
            </div>
          )}

          <div className="field-group">
            <span className="field-label">主力推薦（免費額度優先）</span>
            <button
              type="button"
              className={`preset-card ${settings.activeProvider === 'gemini' ? 'active' : ''}`}
              onClick={() => selectProvider('gemini')}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="preset-name">✨ Google Gemini</span>
                <span className="preset-badge">預設首選</span>
              </div>
              <span className="preset-tagline">{PROVIDERS.gemini.description}</span>
            </button>
          </div>

          <div className="field-group">
            <button
              type="button"
              className="btn sm"
              style={{ justifyContent: 'space-between' }}
              onClick={() => setShowAdvancedProviders((v) => !v)}
            >
              <span>進階模型端點（DeepSeek / OpenAI / Claude）</span>
              {showAdvancedProviders ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showAdvancedProviders && (
              <div className="chip-row" style={{ marginTop: 4 }}>
                {ADVANCED_PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`btn sm ${settings.activeProvider === p.id ? 'primary' : ''}`}
                    onClick={() => selectProvider(p.id)}
                  >
                    {p.shortName}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'var(--bg-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>{activeMeta.name}</strong>
              <a
                href={activeMeta.docsUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  fontSize: 12,
                  color: 'var(--whale)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                取得 API Key <ExternalLink size={12} />
              </a>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="api-key-input">
                API Key（只存在你的手機瀏覽器本機）
              </label>
              <input
                id="api-key-input"
                type="password"
                className="input-field"
                style={{ background: 'var(--bg-surface)' }}
                placeholder={activeMeta.keyPlaceholder}
                value={activeCfg.apiKey}
                onChange={(e) => updateActiveProviderCfg({ apiKey: e.target.value })}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="model-select">
                選擇模型
              </label>
              <select
                id="model-select"
                className="select-field"
                style={{ background: 'var(--bg-surface)' }}
                value={activeCfg.selectedModel}
                onChange={(e) => updateActiveProviderCfg({ selectedModel: e.target.value })}
              >
                {activeMeta.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.tagline}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="custom-model-input">
                自訂模型 ID（選填，留空則用上方選項）
              </label>
              <input
                id="custom-model-input"
                className="input-field"
                style={{ background: 'var(--bg-surface)' }}
                placeholder="例如：gemini-2.5-flash-lite"
                value={activeCfg.customModel}
                onChange={(e) => updateActiveProviderCfg({ customModel: e.target.value })}
              />
            </div>

            {settings.activeProvider !== 'gemini' && (
              <div className="field-group">
                <label className="field-label" htmlFor="base-url-input">
                  自訂 Base URL（可接 OpenRouter / 代理）
                </label>
                <input
                  id="base-url-input"
                  className="input-field"
                  style={{ background: 'var(--bg-surface)' }}
                  value={activeCfg.baseUrl}
                  onChange={(e) => updateActiveProviderCfg({ baseUrl: e.target.value })}
                />
              </div>
            )}

            <button
              type="button"
              className="btn primary sm"
              onClick={() => void handleTest()}
              disabled={testing}
            >
              <Plug size={14} /> {testing ? '測試連線中…' : '一鍵測試連線'}
            </button>

            {testMsg && (
              <div
                style={{
                  fontSize: 12.5,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: testMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                  color: testMsg.ok ? 'var(--success)' : 'var(--danger)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {testMsg.ok && <CheckCircle2 size={14} />}
                <span>{testMsg.text}</span>
              </div>
            )}
          </div>

          <div className="slider-row">
            <div className="slider-top">
              <span>創意溫度 (Temperature)</span>
              <span className="slider-val">{settings.temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.3}
              step={0.05}
              value={settings.temperature}
              className="slider-input"
              onChange={(e) =>
                onChangeSettings({ ...settings, temperature: Number(e.target.value) })
              }
            />
            <div className="slider-ends">
              <span>沉穩精準</span>
              <span>活潑跳脫</span>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">外觀主題</span>
            <div className="chip-row">
              {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn sm ${settings.theme === mode ? 'primary' : ''}`}
                  onClick={() => onChangeSettings({ ...settings, theme: mode })}
                >
                  {mode === 'system' ? '跟隨系統' : mode === 'light' ? '海藍日間' : '深海夜間'}
                </button>
              ))}
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>開啟 Aibo Live2D 動態模型（手機省電可關閉）</span>
            <input
              type="checkbox"
              checked={settings.live2dEnabled}
              onChange={(e) =>
                onChangeSettings({ ...settings, live2dEnabled: e.target.checked })
              }
            />
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>預設自動展開「偷看內心戲 OS」</span>
            <input
              type="checkbox"
              checked={settings.showInnerOsByDefault}
              onChange={(e) =>
                onChangeSettings({ ...settings, showInnerOsByDefault: e.target.checked })
              }
            />
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 13.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>
              背景自動記憶萃取
              <span style={{ display: 'block', fontSize: 11.5, fontWeight: 400, color: 'var(--ink-muted)' }}>
                關閉可省一半免費 API 呼叫次數（仍保留對話內原生工具記記憶）
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.backgroundMemoryExtraction}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  backgroundMemoryExtraction: e.target.checked,
                })
              }
            />
          </label>

          {/* TTS Voice & Live2D Lip-Sync Settings */}
          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'var(--bg-subtle)',
              border: '1.5px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Volume2 size={15} /> 🎙️ 語音朗讀與 Live2D 嘴型同步
              </span>
              <input
                type="checkbox"
                checked={settings.ttsEnabled}
                onChange={(e) => {
                  if (!e.target.checked) stopFishSpeech()
                  onChangeSettings({
                    ...settings,
                    ttsEnabled: e.target.checked,
                  })
                }}
              />
            </label>

            {settings.ttsEnabled && (
              <>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    每次回覆完自動開口唸出來
                    <span
                      style={{
                        display: 'block',
                        fontSize: 11,
                        fontWeight: 400,
                        color: 'var(--ink-muted)',
                      }}
                    >
                      關閉時仍可點擊對話泡泡上的 🔊 朗讀按鈕隨時收聽
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.ttsAutoSpeak}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        ttsAutoSpeak: e.target.checked,
                      })
                    }
                  />
                </label>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    <span>語速</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                      {settings.ttsRate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.35}
                    step={0.02}
                    value={settings.ttsRate}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        ttsRate: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    <span>音調</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                      {settings.ttsPitch.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.35}
                    step={0.02}
                    value={settings.ttsPitch}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        ttsPitch: Number(e.target.value),
                      })
                    }
                  />
                </div>

                <div className="chip-row">
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => {
                      if (!isTtsSupported()) {
                        onToast('此瀏覽器暫不支援語音朗讀，安裝 Android APK 即可使用原生語音！')
                        return
                      }
                      void speakFishText(
                        '哈囉！我終於能用真的聲音開口跟你說話啦，快看我的嘴巴有跟著動喔！',
                        {
                          rate: settings.ttsRate,
                          pitch: settings.ttsPitch,
                        }
                      ).then((ok) => {
                        if (!ok) {
                          onToast('暫時無法播放語音，請確認裝置已安裝中文語音引擎。')
                        }
                      })
                    }}
                  >
                    <Volume2 size={13} /> 試聽 Aibo 聲音
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => stopFishSpeech()}
                  >
                    ⏹ 停止試聽
                  </button>
                </div>
              </>
            )}
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'var(--bg-subtle)',
              border: '1.5px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Bell size={15} /> 每日大肥魚主動通知（12:15 / 21:30 / 23:45）
              </span>
              <input
                type="checkbox"
                checked={settings.notificationsEnabled}
                onChange={(e) => onToggleNotifications(e.target.checked)}
              />
            </label>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {isNativeAndroid()
                ? '已偵測到 Android 原生 App！開啟後大肥魚會在飯點與深夜主動發手機通知密你。'
                : '安裝 Android APK 後即可在沒開 App 時收到大肥魚主動通知。'}
            </div>
            <button type="button" className="btn pink sm" onClick={onTestNotification}>
              <Bell size={14} /> 測試 5 秒後彈出大肥魚通知
            </button>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'var(--whale-soft)',
              border: '1.5px solid var(--whale-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Layers size={15} /> 背景模式：動態立繪桌寵 ＋ AI 早晚安推播
            </strong>

            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
              <strong>✨ 獨立雙視窗桌寵</strong>：點立繪開氣泡不跳位、不切邊，支援拖曳貼邊半隱藏、點擊外面自動收氣泡，並可即時切換大小與透明度！
            </div>

            <div className="chip-row">
              {!bgStatus.canDrawOverlay && bgStatus.isNative && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    try {
                      const r = await requestFloatingOverlayPermission()
                      if (r.granted) {
                        setBgStatus(await getBackgroundStatus())
                        onToast('✅ 已有懸浮視窗權限，現在可以啟動桌寵！')
                      } else {
                        onToast('請在系統頁面打開「允許顯示在其他應用程式上層」再返回')
                      }
                    } catch (e) {
                      onToast(e instanceof Error ? e.message : '開啟權限失敗')
                    }
                  }}
                >
                  🔐 1. 開啟懸浮視窗權限
                </button>
              )}

              <button
                type="button"
                className={`btn sm ${bgStatus.overlayRunning ? 'danger' : 'primary'}`}
                onClick={async () => {
                  try {
                    if (bgStatus.overlayRunning) {
                      await stopFloatingPet()
                      onToast('已收起桌面桌寵')
                    } else {
                      await startFloatingPet()
                      onToast('✨ 大肥魚立繪桌寵已上浮！按 Home 鍵看看～')
                    }
                    setBgStatus(await getBackgroundStatus())
                  } catch (e) {
                    onToast(e instanceof Error ? e.message : '桌寵操作失敗')
                  }
                }}
              >
                <Layers size={13} /> {bgStatus.overlayRunning ? '收起桌面桌寵' : '開啟桌面桌寵'}
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                padding: '9px 10px',
                borderRadius: 12,
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)' }}>顯示樣式</span>
                <div className="chip-row">
                  {(['live2d', 'orb'] as OverlayMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`btn sm ${bgStatus.overlayMode === mode ? 'primary' : ''}`}
                      onClick={async () => {
                        const updated = await updateFloatingPetPrefs({ overlayMode: mode })
                        setBgStatus((prev) => ({ ...prev, ...updated }))
                      }}
                    >
                      {mode === 'live2d' ? '✨ 動態立繪' : '🫧 省電圓球'}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)' }}>立繪大小</span>
                <div className="chip-row">
                  {(
                    [
                      { id: 'small', label: '小 S' },
                      { id: 'medium', label: '中 M' },
                      { id: 'large', label: '大 L' },
                    ] as { id: OverlaySize; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`btn sm ${bgStatus.overlaySize === item.id ? 'primary' : ''}`}
                      onClick={async () => {
                        const updated = await updateFloatingPetPrefs({
                          overlayMode: 'live2d',
                          overlaySize: item.id,
                        })
                        setBgStatus((prev) => ({ ...prev, ...updated }))
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)' }}>防遮擋透度</span>
                <div className="chip-row">
                  {[
                    { val: 100, label: '清晰 100%' },
                    { val: 72, label: '微透 72%' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      className={`btn sm ${(bgStatus.overlayAlpha >= 95 ? 100 : 72) === opt.val ? 'primary' : ''}`}
                      onClick={async () => {
                        const updated = await updateFloatingPetPrefs({ overlayAlpha: opt.val })
                        setBgStatus((prev) => ({ ...prev, ...updated }))
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span>🧠 背景自動讀睡眠 ＋ AI 現場寫推播（08:30 / 22:30）</span>
                <input
                  type="checkbox"
                  checked={bgStatus.bgAiEnabled}
                  onChange={async (e) => {
                    try {
                      const nextVal = await setBackgroundAiPush(e.target.checked)
                      setBgStatus((prev) => ({ ...prev, bgAiEnabled: nextVal }))
                      onToast(
                        nextVal
                          ? '✅ 已開啟背景 AI 早晚安推播（會自動讀取昨晚睡眠！）'
                          : '已關閉背景 AI 推播'
                      )
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : '設定失敗')
                    }
                  }}
                />
              </label>

              <button
                type="button"
                className="btn rice sm"
                onClick={async () => {
                  try {
                    await triggerTestBackgroundAiPush()
                    onToast('⚡ 已觸發背景 AI 任務！請按 Home 鍵，約 5 秒後會跳出 Gemini 現寫的通知！')
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : '測試失敗')
                  }
                }}
              >
                <Zap size={14} /> 立即測試背景 AI 現場寫推播（讀睡眠＋呼叫模型）
              </button>
            </div>
          </div>

          <div style={{ paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
            <button
              type="button"
              className="btn danger sm"
              style={{ width: '100%' }}
              onClick={() => {
                if (
                  window.confirm(
                    '確定要重置所有資料（包含記憶小本本、朋友圈、體重與對話）重新從零開始嗎？'
                  )
                ) {
                  onResetAllData()
                  onClose()
                }
              }}
            >
              <RotateCcw size={14} /> 重置所有養成資料（重新從零認識我）
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
