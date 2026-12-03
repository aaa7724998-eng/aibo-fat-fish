import {
  CheckCircle2,
  Coffee,
  Flame,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  X,
} from 'lucide-react'
import {
  BREAK_PRESETS,
  FOCUS_PRESETS,
  FOCUS_TASK_SUGGESTIONS,
  formatCountdownMMSS,
} from '../services/pomodoroService'
import type { PomodoroState } from '../types/fish'

export type PomodoroPhase = 'idle' | 'focus' | 'paused' | 'break'

interface PomodoroModalProps {
  open: boolean
  fishName: string
  pomodoro: PomodoroState
  phase: PomodoroPhase
  secondsLeft: number
  totalSeconds: number
  taskLabel: string
  fishNote: string
  onChangeTask: (task: string) => void
  onChangeFocusMin: (minutes: number) => void
  onChangeBreakMin: (minutes: number) => void
  onStartFocus: () => void
  onPauseToggle: () => void
  onReset: () => void
  onCompleteEarly: () => void
  onStartBreak: () => void
  onSkipBreak: () => void
  onChatAboutFocus: () => void
  onClose: () => void
}

function formatClockTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function PomodoroModal({
  open,
  fishName,
  pomodoro,
  phase,
  secondsLeft,
  totalSeconds,
  taskLabel,
  fishNote,
  onChangeTask,
  onChangeFocusMin,
  onChangeBreakMin,
  onStartFocus,
  onPauseToggle,
  onReset,
  onCompleteEarly,
  onStartBreak,
  onSkipBreak,
  onChatAboutFocus,
  onClose,
}: PomodoroModalProps) {
  if (!open) return null

  const radius = 78
  const circumference = 2 * Math.PI * radius
  const progress =
    totalSeconds > 0 ? Math.max(0, Math.min(1, (totalSeconds - secondsLeft) / totalSeconds)) : 0
  const dashOffset = circumference * (1 - progress)
  const elapsedSeconds = Math.max(0, totalSeconds - secondsLeft)
  const canCompleteEarly = (phase === 'focus' || phase === 'paused') && elapsedSeconds >= 60

  const phaseBadge =
    phase === 'focus'
      ? '🍅 伏案專注陪伴中'
      : phase === 'paused'
        ? '⏸ 暫停一下'
        : phase === 'break'
          ? '☕ 摸魚休息時間'
          : '✨ 準備開始專注'

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🍅 番茄鐘專注陪伴</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉番茄鐘">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Circular SVG Countdown Ring */}
          <div className="pomo-ring-stage">
            <div className={`pomo-ring-wrap phase-${phase}`}>
              <svg className="pomo-ring-svg" viewBox="0 0 184 184" aria-hidden="true">
                <circle className="pomo-ring-track" cx="92" cy="92" r={radius} />
                <circle
                  className="pomo-ring-progress"
                  cx="92"
                  cy="92"
                  r={radius}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>

              <div className="pomo-ring-readout">
                <span className="pomo-phase-pill">{phaseBadge}</span>
                <div className="pomo-time-big">{formatCountdownMMSS(secondsLeft)}</div>
                <div className="pomo-task-sub">
                  {phase === 'break'
                    ? '伸個懶腰喝口水吧 🫧'
                    : taskLabel.trim() || '專心打拼中'}
                </div>
              </div>
            </div>

            <div className="water-meta-pills">
              <span className="water-meta-chip">
                <Timer size={12} /> 今日 {pomodoro.todaySessions} 顆 · {pomodoro.todayMinutes} 分
              </span>
              {pomodoro.streakDays > 0 && (
                <span className="water-meta-chip streak">
                  <Flame size={12} /> 連續 {pomodoro.streakDays} 天
                </span>
              )}
            </div>
          </div>

          {/* Fish Companion Note */}
          {fishNote && (
            <div className="weather-fish-tip">
              🐋 <strong>{fishName}</strong>：{fishNote}
            </div>
          )}

          {/* Main Timer Controls */}
          <div className="pomo-controls-row">
            {phase === 'idle' && (
              <>
                <button type="button" className="btn primary" onClick={onStartFocus}>
                  <Play size={15} /> 開始專注 {pomodoro.focusPresetMin} 分鐘
                </button>
                <button type="button" className="btn" onClick={onStartBreak}>
                  <Coffee size={15} /> 休息 {pomodoro.breakPresetMin}m
                </button>
              </>
            )}

            {(phase === 'focus' || phase === 'paused') && (
              <>
                <button type="button" className="btn primary" onClick={onPauseToggle}>
                  {phase === 'focus' ? (
                    <>
                      <Pause size={15} /> 暫停
                    </>
                  ) : (
                    <>
                      <Play size={15} /> 繼續專注
                    </>
                  )}
                </button>
                {canCompleteEarly && (
                  <button type="button" className="btn rice" onClick={onCompleteEarly}>
                    <CheckCircle2 size={15} /> 提早完工
                  </button>
                )}
                <button type="button" className="btn" onClick={onReset} title="重置計時">
                  <RotateCcw size={15} /> 重置
                </button>
              </>
            )}

            {phase === 'break' && (
              <>
                <button type="button" className="btn primary" onClick={onSkipBreak}>
                  <Play size={15} /> 結束休息・開下一顆
                </button>
                <button type="button" className="btn" onClick={onReset}>
                  <RotateCcw size={15} /> 返回待機
                </button>
              </>
            )}
          </div>

          {phase === 'focus' && (
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', textAlign: 'center' }}>
              💡 關掉視窗也能繼續在背景倒數，主畫面左上角會顯示即時 🍅 倒數計時喔！
            </div>
          )}

          {/* Task Input & Presets (editable when idle) */}
          <div className="field-group">
            <label className="field-label" htmlFor="pomo-task-input">
              <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              這次想專心做什麼？
            </label>
            <input
              id="pomo-task-input"
              type="text"
              className="text-input"
              placeholder="例如：寫程式、讀英文、整理簡報…"
              maxLength={28}
              value={taskLabel}
              onChange={(e) => onChangeTask(e.target.value)}
            />
            <div className="chip-row">
              {FOCUS_TASK_SUGGESTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`btn sm ${taskLabel === tag ? 'primary' : ''}`}
                  onClick={() => onChangeTask(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {phase === 'idle' && (
            <>
              <div className="field-group">
                <span className="field-label">專注時長</span>
                <div className="real-action-grid">
                  {FOCUS_PRESETS.map((p) => (
                    <button
                      key={p.minutes}
                      type="button"
                      className={`btn sm ${pomodoro.focusPresetMin === p.minutes ? 'primary' : ''}`}
                      onClick={() => onChangeFocusMin(p.minutes)}
                    >
                      <span>{p.emoji}</span>
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">休息時長</span>
                <div className="chip-row">
                  {BREAK_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`btn sm ${pomodoro.breakPresetMin === m ? 'primary' : ''}`}
                      onClick={() => onChangeBreakMin(m)}
                    >
                      ☕ 摸魚 {m} 分鐘
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Chat about focus button */}
          {pomodoro.todaySessions > 0 && (
            <button type="button" className="btn rice sm" onClick={onChatAboutFocus}>
              <MessageCircle size={14} /> 找 {fishName} 聊聊今天的專注成果（{pomodoro.todaySessions} 顆）
            </button>
          )}

          {/* Today's Focus Log */}
          <div className="field-group">
            <span className="field-label">
              今日專注戰績（{pomodoro.todaySessions} 顆 · 累計 {pomodoro.totalSessions} 顆）
            </span>
            {pomodoro.logs.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                今天還沒開工第一顆番茄喔！點上面開始專注，完工會獎勵 {fishName} +1 碗慶功白飯 🍚
              </div>
            ) : (
              <div className="water-log-list">
                {pomodoro.logs.slice(0, 8).map((entry) => (
                  <div key={entry.id} className="water-log-item">
                    <span>🍅 {entry.taskLabel}</span>
                    <span className="water-log-right">
                      {entry.minutes} 分鐘 · {formatClockTime(entry.completedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
