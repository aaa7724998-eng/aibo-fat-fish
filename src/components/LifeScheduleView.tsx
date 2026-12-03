import {
  Brain,
  CalendarClock,
  CheckCircle2,
  Clock,
  Gamepad2,
  HeartHandshake,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  formatMinutesHHMM,
  getActiveScheduleBlock,
  getBlockProgressPercent,
} from '../services/lifeEngine'
import type { FishHobby, FishLifeState, ScheduleBlock } from '../types/fish'

interface LifeScheduleViewProps {
  fishName: string
  life: FishLifeState
  isReplanning: boolean
  isGeneratingMoment: boolean
  onReplanToday: () => void
  onJoinActivity: (block: ScheduleBlock) => void
  onCompleteBlockNow: (block: ScheduleBlock) => void
  onShareBlockToMoment: (block: ScheduleBlock) => void
  onToggleHobby: (hobbyId: string) => void
  onAddCustomHobby: (hobby: { name: string; emoji: string; description: string }) => void
  onDeleteHobby: (hobbyId: string) => void
}

const CUSTOM_EMOJIS = ['🎮', '🏀', '📷', '🧩', '🎸', '☕', '🛍️', '🐈', '🎬', '✈️']

export function LifeScheduleView({
  fishName,
  life,
  isReplanning,
  isGeneratingMoment,
  onReplanToday,
  onJoinActivity,
  onCompleteBlockNow,
  onShareBlockToMoment,
  onToggleHobby,
  onAddCustomHobby,
  onDeleteHobby,
}: LifeScheduleViewProps) {
  const [showAddHobby, setShowAddHobby] = useState(false)
  const [newHobbyName, setNewHobbyName] = useState('')
  const [newHobbyEmoji, setNewHobbyEmoji] = useState('🎮')
  const [newHobbyDesc, setNewHobbyDesc] = useState('')
  const [showNowOs, setShowNowOs] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const now = new Date(nowMs)
  const activeBlock = getActiveScheduleBlock(life.schedule, now)
  const activeProgress = activeBlock ? getBlockProgressPercent(activeBlock, now) : 0
  const doneCount = life.schedule.blocks.filter((b) => b.status === 'done').length
  const totalCount = life.schedule.blocks.length

  const handleSubmitHobby = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newHobbyName.trim()
    if (!trimmed) return
    onAddCustomHobby({
      name: trimmed.slice(0, 18),
      emoji: newHobbyEmoji,
      description: newHobbyDesc.trim().slice(0, 60) || `專心享受「${trimmed}」的自由快樂時光！`,
    })
    setNewHobbyName('')
    setNewHobbyDesc('')
    setShowAddHobby(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* LIVE Now Doing Hero Card */}
      <div className="life-hero-card">
        <div className="life-hero-top">
          <span className="life-live-pill">
            <span className="life-live-dot" />
            LIVE 正在執行行程
          </span>
          <span className="life-date-chip">
            {life.schedule.dateKey} · {life.schedule.plannedBy === 'ai' ? '✨ AI 自主排程' : '🫧 每日自動排程'}
          </span>
        </div>

        {activeBlock ? (
          <>
            <div className="life-now-main">
              <div className="life-now-emoji">{activeBlock.emoji}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="life-now-time">
                  <Clock size={12} /> {formatMinutesHHMM(activeBlock.startMin)} –{' '}
                  {formatMinutesHHMM(activeBlock.endMin)} · 進度 {activeProgress}%
                </div>
                <h2 className="life-now-title">{activeBlock.title}</h2>
                <p className="life-now-detail">{activeBlock.detail}</p>
              </div>
            </div>

            <div className="rank-bar-track" style={{ marginTop: 4 }}>
              <div className="rank-bar-fill" style={{ width: `${activeProgress}%` }} />
            </div>

            {activeBlock.innerThought && (
              <div className="os-box" style={{ marginTop: 8, marginBottom: 0 }}>
                <button
                  type="button"
                  className="os-toggle"
                  onClick={() => setShowNowOs((v) => !v)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Brain size={13} /> 偷聽她此刻的內心 OS
                  </span>
                  <span>{showNowOs ? '收合' : '展開'}</span>
                </button>
                {showNowOs && <div className="os-body">{activeBlock.innerThought}</div>}
              </div>
            )}

            <div className="chip-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn pink sm"
                onClick={() => onJoinActivity(activeBlock)}
              >
                <HeartHandshake size={14} />{' '}
                {activeBlock.joinedByUser ? '已探班！再找她聊' : '突襲探班・一起玩'}
              </button>
              <button
                type="button"
                className="btn primary sm"
                disabled={isGeneratingMoment}
                onClick={() => onShareBlockToMoment(activeBlock)}
              >
                <Share2 size={13} /> {isGeneratingMoment ? '發文中…' : '發到朋友圈'}
              </button>
            </div>
          </>
        ) : (
          <p className="card-desc" style={{ marginBottom: 0 }}>
            {fishName} 正在自由伸懶腰中，點下方重新排今天的行程表吧！
          </p>
        )}
      </div>

      {/* Today's Full Autonomous Schedule */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <CalendarClock size={16} /> 今日自主行程表
            </h3>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              {life.schedule.themeTitle}（已自動執行 {doneCount}/{totalCount}）
            </div>
          </div>
          <button
            type="button"
            className="btn primary sm"
            disabled={isReplanning}
            onClick={onReplanToday}
          >
            <RefreshCw size={13} /> {isReplanning ? '排程中…' : '重排今日行程'}
          </button>
        </div>

        <div className="schedule-timeline">
          {life.schedule.blocks.map((block) => {
            const isActive = block.status === 'active'
            const isDone = block.status === 'done'
            return (
              <div
                key={block.id}
                className={`schedule-item ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
              >
                <div className="schedule-rail">
                  <span className="schedule-node">{isDone ? '✓' : block.emoji}</span>
                </div>

                <div className="schedule-body">
                  <div className="schedule-row-top">
                    <span className="schedule-time">
                      {formatMinutesHHMM(block.startMin)} – {formatMinutesHHMM(block.endMin)}
                    </span>
                    <span className={`schedule-status-badge ${block.status}`}>
                      {isDone ? '已執行' : isActive ? '進行中' : '排程中'}
                    </span>
                  </div>

                  <div className="schedule-title">
                    <span>{block.emoji}</span>
                    <span>{block.title}</span>
                    {block.joinedByUser && <span className="schedule-joined-tag">💗 一起玩過</span>}
                  </div>

                  <p className="schedule-detail">{block.detail}</p>

                  {isDone && block.outcomeLog && (
                    <div className="schedule-outcome">
                      <CheckCircle2 size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{block.outcomeLog}</span>
                    </div>
                  )}

                  {(isActive || isDone) && (
                    <div className="chip-row" style={{ marginTop: 6 }}>
                      {isActive && (
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => onCompleteBlockNow(block)}
                        >
                          <CheckCircle2 size={13} /> 立即打卡收成 XP
                        </button>
                      )}
                      {isDone && (
                        <button
                          type="button"
                          className="btn sm"
                          disabled={isGeneratingMoment}
                          onClick={() => onShareBlockToMoment(block)}
                        >
                          <Sparkles size={12} /> 寫進朋友圈
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Hobbies & Entertainment Deck */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Gamepad2 size={16} /> {fishName} 的個人娛樂庫
            </h3>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              每天固定從啟用的娛樂中挑選排進日程，執行完會自動累積熟練度升級！
            </div>
          </div>
          <button
            type="button"
            className="btn sm"
            onClick={() => setShowAddHobby((v) => !v)}
          >
            <Plus size={14} /> 推薦新興趣
          </button>
        </div>

        {showAddHobby && (
          <form className="hobby-add-form" onSubmit={handleSubmitHobby}>
            <div className="chip-row">
              {CUSTOM_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className={`btn sm ${newHobbyEmoji === em ? 'primary' : ''}`}
                  style={{ padding: '4px 8px' }}
                  onClick={() => setNewHobbyEmoji(em)}
                >
                  {em}
                </button>
              ))}
            </div>
            <input
              className="input-field"
              placeholder="興趣名稱（例：看 NBA 球賽、拼樂高、拍夕陽）"
              value={newHobbyName}
              onChange={(e) => setNewHobbyName(e.target.value)}
            />
            <input
              className="input-field"
              placeholder="一句描述她在做這件事時的樣子（選填）"
              value={newHobbyDesc}
              onChange={(e) => setNewHobbyDesc(e.target.value)}
            />
            <div className="chip-row">
              <button type="submit" className="btn primary sm" disabled={!newHobbyName.trim()}>
                <Plus size={13} /> 加入她的娛樂庫
              </button>
              <button type="button" className="btn sm" onClick={() => setShowAddHobby(false)}>
                取消
              </button>
            </div>
          </form>
        )}

        <div className="hobby-grid">
          {life.hobbies.map((hobby: FishHobby) => (
            <div
              key={hobby.id}
              className={`hobby-card ${hobby.enabled ? '' : 'is-disabled'}`}
            >
              <div className="hobby-card-top">
                <span className="hobby-emoji">{hobby.emoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="hobby-name">{hobby.name}</div>
                  <div className="hobby-meta">
                    Lv.{hobby.level} · 已玩 {hobby.totalSessions} 次
                  </div>
                </div>
                <label className="hobby-toggle" title="是否排進每日行程">
                  <input
                    type="checkbox"
                    checked={hobby.enabled}
                    onChange={() => onToggleHobby(hobby.id)}
                  />
                </label>
              </div>
              <p className="hobby-desc">{hobby.description}</p>
              <div className="hobby-xp-row">
                <div className="rank-bar-track" style={{ flex: 1, height: 6 }}>
                  <div className="rank-bar-fill" style={{ width: `${Math.max(8, hobby.xp)}%` }} />
                </div>
                <span className="hobby-xp-num">{hobby.xp}/100</span>
                {hobby.isCustom && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => onDeleteHobby(hobby.id)}
                    aria-label="刪除自訂興趣"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Execution Diary */}
      {life.logs.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">📖 最近自動生活執行日記</h3>
            <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--whale)' }}>
              累計完成 {life.totalCompletedActivities} 項
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {life.logs.slice(0, 8).map((log) => (
              <div key={log.id} className="life-log-row">
                <div className="life-log-head">
                  <strong>
                    {log.emoji} {log.title}
                  </strong>
                  <span className="life-log-xp">+{log.xpGained} XP</span>
                </div>
                <div className="life-log-outcome">{log.outcome}</div>
                <div className="life-log-meta">
                  {log.dateKey} · {log.timeLabel}
                  {log.hobbyName ? ` · ${log.hobbyName}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
