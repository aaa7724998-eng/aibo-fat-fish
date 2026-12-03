import { Droplets, Flame, RotateCcw, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import {
  DRINK_PRESETS,
  getHydrationPercent,
  GOAL_PRESETS,
  mlToCups,
  playBubbleCheersSfx,
} from '../services/hydrationService'
import { hapticFeed } from '../services/nativeBridge'
import type { HydrationState } from '../types/fish'

interface HydrationModalProps {
  open: boolean
  fishName: string
  hydration: HydrationState
  onLogDrink: (opts: { ml: number; label: string; emoji: string }) => string
  onUndoDrink: () => void
  onChangeGoal: (goalMl: number) => void
  onClose: () => void
}

function formatClockTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function HydrationModal({
  open,
  fishName,
  hydration,
  onLogDrink,
  onUndoDrink,
  onChangeGoal,
  onClose,
}: HydrationModalProps) {
  const [cheersText, setCheersText] = useState('')
  const [burstKey, setBurstKey] = useState(0)

  if (!open) return null

  const pct = getHydrationPercent(hydration)
  const cups = mlToCups(hydration.todayMl)
  const goalCups = mlToCups(hydration.goalMl)
  const remainingMl = Math.max(0, hydration.goalMl - hydration.todayMl)

  const handleDrink = (preset: { ml: number; label: string; emoji: string }) => {
    void hapticFeed()
    playBubbleCheersSfx()
    setBurstKey((k) => k + 1)
    const cheers = onLogDrink(preset)
    setCheersText(cheers)
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>💧 水波紋喝水計數器</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉喝水計數器">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Animated Liquid Wave Sphere */}
          <div className="water-tank-stage">
            <div className={`water-sphere ${pct >= 100 ? 'is-full' : ''}`}>
              <div
                className="water-fill-level"
                style={{ height: `${Math.max(4, pct)}%` }}
              >
                <div className="water-wave wave-back" />
                <div className="water-wave wave-front" />
              </div>

              {burstKey > 0 && (
                <div key={burstKey} className="water-bubble-burst" aria-hidden="true">
                  <span style={{ left: '24%', animationDelay: '0s' }}>🫧</span>
                  <span style={{ left: '48%', animationDelay: '0.09s' }}>💧</span>
                  <span style={{ left: '68%', animationDelay: '0.16s' }}>🫧</span>
                  <span style={{ left: '36%', animationDelay: '0.22s' }}>✨</span>
                </div>
              )}

              <div className="water-sphere-readout">
                <div className="water-pct-big">{pct}%</div>
                <div className="water-ml-sub">
                  {hydration.todayMl} / {hydration.goalMl} ml
                </div>
                <div className="water-cups-tag">
                  🥤 {cups} / {goalCups} 杯
                </div>
              </div>
            </div>

            <div className="water-meta-pills">
              <span className="water-meta-chip">
                <Droplets size={12} />{' '}
                {remainingMl > 0 ? `還差 ${remainingMl} ml 達標` : '🎉 今日喝水已達標！'}
              </span>
              {hydration.streakDays > 0 && (
                <span className="water-meta-chip streak">
                  <Flame size={12} /> 連續 {hydration.streakDays} 天
                </span>
              )}
            </div>
          </div>

          {cheersText && (
            <div className="weather-fish-tip">
              🐋 <strong>{fishName}</strong>：{cheersText}
            </div>
          )}

          {/* Quick Drink Buttons */}
          <div className="field-group">
            <span className="field-label">
              <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              點一下喝水，{fishName} 會立刻跟著吐泡泡乾杯！
            </span>
            <div className="real-action-grid">
              {DRINK_PRESETS.map((p) => (
                <button
                  key={p.ml}
                  type="button"
                  className={`btn sm ${p.ml === 250 ? 'primary' : ''}`}
                  onClick={() => handleDrink(p)}
                >
                  <span>{p.emoji}</span>
                  <span>
                    {p.label} +{p.ml}ml
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Daily Goal Selector */}
          <div className="field-group">
            <span className="field-label">每日喝水目標</span>
            <div className="chip-row">
              {GOAL_PRESETS.map((goal) => (
                <button
                  key={goal}
                  type="button"
                  className={`btn sm ${hydration.goalMl === goal ? 'primary' : ''}`}
                  onClick={() => onChangeGoal(goal)}
                >
                  {goal} ml
                </button>
              ))}
            </div>
          </div>

          {/* Today's Drink Log */}
          <div className="field-group">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="field-label">
                今日乾杯紀錄（{hydration.logs.length} 次）
              </span>
              {hydration.logs.length > 0 && (
                <button type="button" className="btn sm" onClick={onUndoDrink}>
                  <RotateCcw size={12} /> 撤回上一杯
                </button>
              )}
            </div>

            {hydration.logs.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                今天還沒喝第一口水喔！快點上面「一杯開水 +250ml」跟本鯨吐泡泡乾杯吧 🫧
              </div>
            ) : (
              <div className="water-log-list">
                {hydration.logs.slice(0, 8).map((entry) => (
                  <div key={entry.id} className="water-log-item">
                    <span>
                      {entry.emoji} {entry.label}
                    </span>
                    <span className="water-log-right">
                      +{entry.ml} ml · {formatClockTime(entry.at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Days History */}
          {hydration.history.length > 0 && (
            <div className="field-group">
              <span className="field-label">近期達標紀錄</span>
              <div className="water-history-row">
                {hydration.history.slice(0, 7).map((day) => {
                  const dayPct = Math.min(100, Math.round((day.totalMl / Math.max(1, day.goalMl)) * 100))
                  return (
                    <div key={day.dateKey} className="water-hist-col">
                      <div className="water-hist-bar-track">
                        <div
                          className={`water-hist-bar-fill ${dayPct >= 100 ? 'met' : ''}`}
                          style={{ height: `${Math.max(10, dayPct)}%` }}
                        />
                      </div>
                      <span className="water-hist-day">{day.dateKey.slice(5)}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
