import { Bell, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Plug, RotateCcw, Smartphone, X } from 'lucide-react'
import { useState } from 'react'
import { ADVANCED_PROVIDERS, PROVIDERS } from '../config/providers'
import { testProviderConnection } from '../services/aiClient'
import { isNativeAndroid } from '../services/nativeBridge'
import type { AppSettings, ProviderId, ThemeMode } from '../types/fish'

interface SettingsModalProps {
  open: boolean
  settings: AppSettings
  canNativeInstall: boolean
  isInstalledPwa: boolean
  onTriggerInstall: () => void
  onToggleNotifications: (enabled: boolean) => void
  onTestNotification: () => void
  onClose: () => void
  onChangeSettings: (next: AppSettings) => void
  onResetAllData: () => void
}

export function SettingsModal({
  open,
  settings,
  canNativeInstall,
  isInstalledPwa,
  onTriggerInstall,
  onToggleNotifications,
  onTestNotification,
  onClose,
  onChangeSettings,
  onResetAllData,
}: SettingsModalProps) {
  const [showAdvancedProviders, setShowAdvancedProviders] = useState(
    settings.activeProvider !== 'gemini'
  )
  const [testing, setTesting] = useState(false)
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null)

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
