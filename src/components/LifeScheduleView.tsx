import {
  Brain,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Gamepad2,
  HeartHandshake,
  MessageCircle,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  formatMinutesHHMM,
  getActiveScheduleBlock,
  getBlockProgressPercent,
  getHobbyPerkInfo,
} from '../services/lifeEngine'
import {
  downloadArtifactSvg,
  playAiboChiptuneMelody,
  sanitizeSvgMarkup,
} from '../services/realEntertainment'
import type {
  ArtifactKind,
  FishHobby,
  FishLifeState,
  HobbyArtifact,
  ScheduleBlock,
} from '../types/fish'
import { formatRelativeTime } from '../utils/tokens'

interface LifeScheduleViewProps {
  fishName: string
  life: FishLifeState
  isReplanning: boolean
  isGeneratingMoment: boolean
  runningRealKind: ArtifactKind | null
  runningHobbyId?: string | null
  onReplanToday: () => void
  onRunRealActivity: (kind: ArtifactKind) => void
  onRunHobby: (hobby: FishHobby) => void
  onOpenMiniGame: () => void
  onChatAboutArtifact: (artifact: HobbyArtifact) => void
  onDeleteArtifact: (artifactId: string) => void
  onJoinActivity: (block: ScheduleBlock) => void
  onCompleteBlockNow: (block: ScheduleBlock) => void
  onShareBlockToMoment: (block: ScheduleBlock) => void
  onToggleHobby: (hobbyId: string) => void
  onAddCustomHobby: (hobby: { name: string; emoji: string; description: string }) => void
  onDeleteHobby: (hobbyId: string) => void
}

const CUSTOM_EMOJIS = ['🎮', '🏀', '📷', '🧩', '🎸', '☕', '🛍️', '🐈', '🎬', '✈️']

const REAL_ACTIONS: Array<{
  kind: ArtifactKind
  label: string
  loadingLabel: string
  btnClass: string
}> = [
  { kind: 'anime', label: '📺 查真實新番', loadingLabel: '翻新番中…', btnClass: 'primary' },
  { kind: 'music', label: '🎵 挖真實歌試聽', loadingLabel: '挖歌中…', btnClass: 'pink' },
  { kind: 'wiki', label: '📚 逛維基百科', loadingLabel: '逛維基中…', btnClass: '' },
  { kind: 'art', label: '🎨 親手畫一張', loadingLabel: '作畫中…', btnClass: 'rice' },
]

export function LifeScheduleView({
  fishName,
  life,
  isReplanning,
  isGeneratingMoment,
  runningRealKind,
  runningHobbyId = null,
  onReplanToday,
  onRunRealActivity,
  onRunHobby,
  onOpenMiniGame,
  onChatAboutArtifact,
  onDeleteArtifact,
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
  const [artifactFilter, setArtifactFilter] = useState<'all' | ArtifactKind>('all')
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    }
  }, [])

  const togglePreviewAudio = (artifact: HobbyArtifact) => {
    if (!artifact.audioPreviewUrl) return
    if (playingAudioId === artifact.id && audioRef.current) {
      audioRef.current.pause()
      setPlayingAudioId(null)
      return
    }
    if (audioRef.current) {
      audioRef.current.pause()
    }
    const audio = new Audio(artifact.audioPreviewUrl)
    audioRef.current = audio
    setPlayingAudioId(artifact.id)
    audio.onended = () => setPlayingAudioId(null)
    audio.onerror = () => setPlayingAudioId(null)
    void audio.play().catch(() => setPlayingAudioId(null))
  }

  const now = new Date(nowMs)
  const activeBlock = getActiveScheduleBlock(life.schedule, now)
  const activeProgress = activeBlock ? getBlockProgressPercent(activeBlock, now) : 0
  const doneCount = life.schedule.blocks.filter((b) => b.status === 'done').length
  const totalCount = life.schedule.blocks.length

  const artifacts = life.artifacts ?? []
  const visibleArtifacts =
    artifactFilter === 'all' ? artifacts : artifacts.filter((a) => a.kind === artifactFilter)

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
            {life.schedule.dateKey} ·{' '}
            {life.schedule.plannedBy === 'ai' ? '✨ AI 自主排程' : '🫧 每日自動排程'}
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

      {/* Real-World Connected Entertainment Launchpad */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Zap size={16} /> 真實娛樂互動（已串接真實世界！）
            </h3>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              不是演的！她真的會去查 MyAnimeList 新番、聽 iTunes 真歌、逛維基百科、親手畫 SVG 畫作，還能跟你 PK 小遊戲！
            </div>
          </div>
        </div>

        <div className="real-action-grid">
          {REAL_ACTIONS.map((act) => {
            const busy = runningRealKind === act.kind
            return (
              <button
                key={act.kind}
                type="button"
                className={`btn sm ${act.btnClass}`}
                disabled={runningRealKind !== null}
                onClick={() => onRunRealActivity(act.kind)}
              >
                {busy ? act.loadingLabel : act.label}
              </button>
            )
          })}
          <button
            type="button"
            className="btn primary sm"
            style={{ gridColumn: '1 / -1' }}
            onClick={onOpenMiniGame}
          >
            <Gamepad2 size={15} /> 🎮 開啟「深海接白飯」30 秒小遊戲 PK（你的最高 {life.userBestGameScore} 分 vs 她 {life.fishBestGameScore} 分）
          </button>
        </div>

        <div className="chip-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="starter-chip"
            style={{ fontSize: 11.5, padding: '5px 10px' }}
            onClick={() => playAiboChiptuneMelody()}
          >
            <Music size={12} /> 🎹 聽她即興彈一段 8-bit 旋律
          </button>
        </div>
      </div>

      {/* Real Tangible Artifacts & Collection Gallery */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">✨ 她的真實成果與收藏櫃</h3>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              已收集 {artifacts.length} 件真實作品／影音／百科紀錄，聊天時她會記得這些內容！
            </div>
          </div>
        </div>

        <div className="chip-row" style={{ marginBottom: 10 }}>
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'anime', label: '📺 新番' },
              { id: 'music', label: '🎵 音樂' },
              { id: 'art', label: '🎨 畫作' },
              { id: 'wiki', label: '📚 維基' },
              { id: 'game', label: '🎮 戰績' },
            ] as Array<{ id: 'all' | ArtifactKind; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              className={`btn sm ${artifactFilter === f.id ? 'primary' : ''}`}
              style={{ padding: '4px 9px', fontSize: 11.5 }}
              onClick={() => setArtifactFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {visibleArtifacts.length === 0 ? (
          <div
            style={{
              padding: '18px 12px',
              textAlign: 'center',
              borderRadius: 12,
              background: 'var(--bg-subtle)',
              color: 'var(--ink-secondary)',
              fontSize: 12.5,
            }}
          >
            目前還沒有這類真實收藏！點上方「查真實新番 / 挖真實歌試聽 / 逛維基百科 / 親手畫一張 / 小遊戲」讓她立刻開工吧 ✨
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleArtifacts.map((art) => (
              <article key={art.id} className="artifact-card">
                <div className="artifact-top">
                  <span className="artifact-badge">{art.badge ?? art.kind}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {formatRelativeTime(art.createdAt)}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      onClick={() => onDeleteArtifact(art.id)}
                      aria-label="刪除收藏"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {art.svgMarkup && (() => {
                  const safeSvg = sanitizeSvgMarkup(art.svgMarkup)
                  return safeSvg ? (
                    <div
                      className="artifact-svg-frame"
                      dangerouslySetInnerHTML={{ __html: safeSvg }}
                    />
                  ) : null
                })()}

                <div className="artifact-body-row">
                  {art.imageUrl && !art.svgMarkup && (
                    <img
                      src={art.imageUrl}
                      alt={art.title}
                      className="artifact-thumb"
                      loading="lazy"
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h4 className="artifact-title">{art.title}</h4>
                    {art.subtitle && <div className="artifact-sub">{art.subtitle}</div>}
                    <p className="artifact-summary">{art.summary}</p>
                  </div>
                </div>

                <div className="artifact-review">
                  🐋 <strong>{fishName}</strong>：{art.fishReview}
                </div>

                <div className="chip-row" style={{ marginTop: 6 }}>
                  {art.audioPreviewUrl && (
                    <button
                      type="button"
                      className={`btn sm ${playingAudioId === art.id ? 'pink' : 'primary'}`}
                      onClick={() => togglePreviewAudio(art)}
                    >
                      {playingAudioId === art.id ? (
                        <>
                          <Pause size={13} /> 暫停試聽
                        </>
                      ) : (
                        <>
                          <Play size={13} /> 試聽 30 秒原曲
                        </>
                      )}
                    </button>
                  )}

                  {art.svgMarkup && (
                    <button
                      type="button"
                      className="btn rice sm"
                      onClick={() => downloadArtifactSvg(art.title, art.svgMarkup!)}
                    >
                      <Download size={13} /> 下載畫作
                    </button>
                  )}

                  {art.sourceUrl && (
                    <a
                      href={art.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn sm"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={12} /> 開啟原始連結
                    </a>
                  )}

                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onChatAboutArtifact(art)}
                  >
                    <MessageCircle size={12} /> 跟她聊這個
                  </button>
                </div>
              </article>
            ))}
          </div>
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
          {life.hobbies.map((hobby: FishHobby) => {
            const perk = getHobbyPerkInfo(hobby)
            const isBusy = runningHobbyId === hobby.id
            return (
              <div
                key={hobby.id}
                className={`hobby-card ${hobby.enabled ? '' : 'is-disabled'}`}
              >
                <div className="hobby-card-top">
                  <span className="hobby-emoji">{hobby.emoji}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="hobby-name">{hobby.name}</div>
                    <div className="hobby-meta">
                      Lv.{hobby.level} {perk.rankTitle} · {hobby.totalSessions} 次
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
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: perk.isMastered ? 'var(--whale)' : 'var(--ink-secondary)',
                    background: perk.isMastered ? 'var(--whale-soft)' : 'var(--bg-surface)',
                    padding: '4px 7px',
                    borderRadius: 8,
                    lineHeight: 1.35,
                  }}
                >
                  <div>{perk.isMastered ? '✨ 已啟動：' : '📌 '}{perk.activePerk}</div>
                  {perk.nextUnlock && (
                    <div style={{ fontSize: 10, color: 'var(--ink-muted)', marginTop: 1 }}>
                      下階解鎖：{perk.nextUnlock}
                    </div>
                  )}
                </div>
                <div className="hobby-xp-row">
                  <div className="rank-bar-track" style={{ flex: 1, height: 6 }}>
                    <div className="rank-bar-fill" style={{ width: `${Math.max(8, hobby.xp)}%` }} />
                  </div>
                  <span className="hobby-xp-num">{hobby.xp}/100</span>
                </div>
                <div style={{ display: 'flex', gap: 5, marginTop: 2 }}>
                  <button
                    type="button"
                    className="btn sm"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 11.5 }}
                    disabled={Boolean(runningHobbyId) || Boolean(runningRealKind)}
                    onClick={() => onRunHobby(hobby)}
                  >
                    <Zap size={12} /> {isBusy ? '探索中…' : '去玩一次 +25XP'}
                  </button>
                  {hobby.isCustom && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => onDeleteHobby(hobby.id)}
                      aria-label="刪除自訂興趣"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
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
