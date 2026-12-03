import {
  Activity,
  ExternalLink,
  MessageCircle,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  formatDurationZh,
  getHealthConnectStatus,
  type HealthConnectStatus,
  openHealthConnectApp,
  requestSleepAccess,
} from '../services/healthConnect'
import { hapticFeed, hapticTap } from '../services/nativeBridge'
import { type SoundscapeId, sleepSoundscape } from '../services/sleepAudio'
import type { SleepSession, SleepState } from '../types/fish'

interface SleepViewProps {
  fishName: string
  sleep: SleepState
  isSyncing: boolean
  onSyncHealthConnect: () => Promise<void>
  onStartSleep: () => void
  onWakeUp: (writeToHealth: boolean) => Promise<void>
  onAskFishAboutSleep: (session: SleepSession) => void
  onDeleteSession?: (sessionId: string) => void
  onToast: (msg: string) => void
}

const SOUNDSCAPES: Array<{ id: SoundscapeId; label: string; emoji: string }> = [
  { id: 'off', label: '靜音', emoji: '🔇' },
  { id: 'ocean', label: '深海潮汐', emoji: '🌊' },
  { id: 'rain', label: '窗外微雨', emoji: '🌧️' },
  { id: 'deep', label: '水下白噪', emoji: '🫧' },
]

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function formatDayLabel(ms: number): string {
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function SleepView({
  fishName,
  sleep,
  isSyncing,
  onSyncHealthConnect,
  onStartSleep,
  onWakeUp,
  onAskFishAboutSleep,
  onDeleteSession,
  onToast,
}: SleepViewProps) {
  const [hcStatus, setHcStatus] = useState<HealthConnectStatus>({
    isNative: false,
    available: false,
    status: 'web',
    granted: false,
    writeGranted: false,
  })
  const [soundId, setSoundId] = useState<SoundscapeId>(() => sleepSoundscape.getActive())
  const [volume, setVolume] = useState(0.4)
  const [timerMin, setTimerMin] = useState<number>(30)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    void getHealthConnectStatus().then(setHcStatus)
  }, [])

  // Tick live clock while in Sleep Sanctuary
  useEffect(() => {
    if (!sleep.isSleeping) return
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [sleep.isSleeping])

  // Auto fade-out soundscape timer
  useEffect(() => {
    if (!sleep.isSleeping || soundId === 'off' || timerMin <= 0) return
    const timer = window.setTimeout(() => {
      sleepSoundscape.stop()
      setSoundId('off')
    }, timerMin * 60_000)
    return () => window.clearTimeout(timer)
  }, [sleep.isSleeping, soundId, timerMin])

  const selectSound = (id: SoundscapeId) => {
    void hapticTap()
    setSoundId(id)
    sleepSoundscape.play(id, volume)
  }

  const handleRequestHc = async () => {
    void hapticTap()
    try {
      const res = await requestSleepAccess()
      const next = await getHealthConnectStatus()
      setHcStatus(next)
      if (res.granted) {
        onToast('✅ 已連結 Android 健康系統！正在同步睡眠…')
        await onSyncHealthConnect()
      } else {
        onToast('尚未勾選睡眠權限，可再試一次或到健康連線設定開啟。')
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法授權 Health Connect')
    }
  }

  const handleEnterSleep = () => {
    void hapticFeed()
    onStartSleep()
  }

  const handleWake = async () => {
    void hapticFeed()
    sleepSoundscape.stop()
    setSoundId('off')
    await onWakeUp(hcStatus.writeGranted)
  }

  const recent7 = sleep.sessions.slice(0, 7).reverse()
  const latest = sleep.sessions[0] ?? null
  const avgMin =
    sleep.sessions.length > 0
      ? Math.round(
          sleep.sessions.slice(0, 7).reduce((sum, s) => sum + s.durationMin, 0) /
            Math.min(7, sleep.sessions.length)
        )
      : 0

  // Fullscreen Deep-Sea Starry Sanctuary Overlay while Sleeping!
  if (sleep.isSleeping && sleep.sleepStartedAt) {
    const elapsedMs = Math.max(0, nowMs - sleep.sleepStartedAt)
    return (
      <div className="sleep-sanctuary" role="dialog" aria-label="大肥魚睡眠陪伴模式">
        <div className="sanctuary-stars" aria-hidden="true">
          <span className="s-star st1" />
          <span className="s-star st2" />
          <span className="s-star st3" />
          <span className="s-star st4" />
          <span className="s-star st5" />
          <span className="s-star st6" />
        </div>

        <div className="sanctuary-top">
          <span className="sanctuary-pill">🌙 深海睡眠模式運行中</span>
          <div className="sanctuary-clock">{formatClock(nowMs)}</div>
          <div className="sanctuary-elapsed">
            已陪伴入睡 {formatElapsed(elapsedMs)}
          </div>
        </div>

        <div className="sanctuary-avatar-zone">
          <div className="sanctuary-halo" />
          <img
            src="./icons/aibo-icon.png"
            alt={fishName}
            className="sanctuary-avatar"
          />
          <span className="zzz z1">Z</span>
          <span className="zzz z2">z</span>
          <span className="zzz z3">z</span>
          <p className="sanctuary-whisper">
            {fishName} 已經把尾鰭捲好了，安心睡吧，醒來再告訴我昨晚夢到什麼…
          </p>
        </div>

        <div className="sanctuary-controls">
          <div className="sanctuary-sound-row">
            {SOUNDSCAPES.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`sanctuary-chip ${soundId === sc.id ? 'active' : ''}`}
                onClick={() => selectSound(sc.id)}
              >
                {sc.emoji} {sc.label}
              </button>
            ))}
          </div>

          {soundId !== 'off' && (
            <div className="sanctuary-vol-row">
              {volume <= 0.05 ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={volume}
                className="slider-input"
                onChange={(e) => {
                  const v = Number(e.target.value)
                  setVolume(v)
                  sleepSoundscape.setVolume(v)
                }}
              />
              <select
                className="sanctuary-timer-select"
                value={timerMin}
                onChange={(e) => setTimerMin(Number(e.target.value))}
                aria-label="助眠音自動關閉定時"
              >
                <option value={15}>15分關</option>
                <option value={30}>30分關</option>
                <option value={60}>60分關</option>
                <option value={0}>不自動關</option>
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn rice"
            style={{ width: '100%', padding: '13px 16px', fontSize: 15 }}
            onClick={() => void handleWake()}
          >
            <Sun size={18} /> 早安起床・喚醒 {fishName}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="page-scroll">
      {/* Hero Sleep Sanctuary Launcher */}
      <div className="sleep-hero-card">
        <div className="sleep-hero-top">
          <div>
            <span className="sleep-badge">🌙 睡眠陪伴模式</span>
            <h2 style={{ margin: '6px 0 4px', fontSize: 18, fontWeight: 800 }}>
              今晚跟 {fishName} 一起睡吧
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, opacity: 0.88 }}>
              內建深海潮汐／微雨助眠白噪音，起床自動紀錄睡眠並觸發她的早安點評！
            </p>
          </div>
          <img src="./icons/aibo-icon.png" alt={fishName} className="sleep-hero-avatar" />
        </div>

        <button
          type="button"
          className="btn primary"
          style={{ width: '100%', marginTop: 14, padding: '12px 16px', fontSize: 14.5 }}
          onClick={handleEnterSleep}
        >
          <Moon size={16} /> 開始睡眠模式（進入星夜畫面）
        </button>
      </div>

      {/* Android Health Connect Bridge Card */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Activity size={17} /> Android 健康連線 (Health Connect)
          </h2>
          <span
            className="preset-badge"
            style={
              hcStatus.granted
                ? { background: 'var(--success-soft)', color: 'var(--success)' }
                : undefined
            }
          >
            {hcStatus.granted
              ? '已授權連線'
              : hcStatus.isNative
                ? '尚未授權'
                : 'APK 專屬功能'}
          </span>
        </div>

        <p className="card-desc">
          支援同步 <strong>小米運動健康 / Samsung Health / Google Fit / Pixel Watch / Fitbit</strong>{' '}
          寫入系統「健康連線」的真實睡眠與深睡／REM 階段，讓大肥魚真正知道你昨晚有沒有熬夜！
        </p>

        <div className="chip-row">
          {hcStatus.isNative ? (
            <>
              {!hcStatus.granted ? (
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={() => void handleRequestHc()}
                >
                  <ShieldCheck size={14} /> 連結並授權讀取睡眠
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary sm"
                  disabled={isSyncing}
                  onClick={() => void onSyncHealthConnect()}
                >
                  <RefreshCw size={14} /> {isSyncing ? '同步中…' : '立即同步昨晚睡眠'}
                </button>
              )}
              <button
                type="button"
                className="btn sm"
                onClick={() => void openHealthConnectApp()}
              >
                <ExternalLink size={13} /> 開啟健康連線設定
              </button>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              目前在瀏覽器中開啟，可直接點上方「開始睡眠模式」使用助眠白噪音與手動睡眠紀錄；安裝最新 Android
              APK 後即可一鍵串接系統健康連線！
            </div>
          )}
        </div>
      </div>

      {/* Latest Sleep Summary & Ask Fish */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">📊 最近睡眠紀錄</h2>
          {avgMin > 0 && (
            <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--whale)', fontWeight: 700 }}>
              7日均 {formatDurationZh(avgMin)}
            </span>
          )}
        </div>

        {!latest ? (
          <div
            style={{
              padding: '18px 12px',
              textAlign: 'center',
              color: 'var(--ink-muted)',
              fontSize: 13,
              background: 'var(--bg-subtle)',
              borderRadius: 14,
            }}
          >
            還沒有睡眠紀錄 🫧 授權健康連線同步手錶資料，或今晚開睡眠模式跟大肥魚一起睡就會出現！
          </div>
        ) : (
          <>
            <div className="moment-stat-card" style={{ marginBottom: 12 }}>
              <div className="moment-stat-cell">
                <span className="moment-stat-label">最近時長</span>
                <span className="moment-stat-value">{formatDurationZh(latest.durationMin)}</span>
              </div>
              <div className="moment-stat-cell">
                <span className="moment-stat-label">入睡 → 起床</span>
                <span className="moment-stat-value" style={{ fontSize: 12 }}>
                  {formatClock(latest.startTimeMs)}-{formatClock(latest.endTimeMs)}
                </span>
              </div>
              <div className="moment-stat-cell">
                <span className="moment-stat-label">睡眠評分</span>
                <span className="moment-stat-value" style={{ color: 'var(--whale)' }}>
                  {latest.score} 分
                </span>
              </div>
            </div>

            {(latest.deepMin > 0 || latest.remMin > 0 || latest.lightMin > 0) && (
              <div className="chip-row" style={{ marginBottom: 12, fontSize: 12 }}>
                <span className="nick-chip">🌊 深睡 {latest.deepMin} 分</span>
                <span className="nick-chip">✨ REM {latest.remMin} 分</span>
                <span className="nick-chip">🫧 淺睡 {latest.lightMin} 分</span>
              </div>
            )}

            {/* 7-Day Bar Chart */}
            <div className="sleep-bars" aria-label="近 7 次睡眠時長長條圖">
              {recent7.map((s) => {
                const hours = s.durationMin / 60
                const heightPct = Math.max(12, Math.min(100, Math.round((hours / 10) * 100)))
                return (
                  <div key={s.id} className="sleep-bar-col">
                    <span className="sleep-bar-val">{hours.toFixed(1)}h</span>
                    <div className="sleep-bar-track">
                      <div
                        className={`sleep-bar-fill ${hours < 6 ? 'low' : ''}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="sleep-bar-day">{formatDayLabel(s.endTimeMs)}</span>
                  </div>
                )
              })}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="btn pink sm"
                style={{ flex: 1 }}
                onClick={() => onAskFishAboutSleep(latest)}
              >
                <MessageCircle size={14} /> 讓 {fishName} 點評最近這次睡眠！
              </button>
              {onDeleteSession && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onDeleteSession(latest.id)}
                  title="刪除這筆睡眠紀錄"
                  aria-label="刪除這筆睡眠紀錄"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
