import { Brain, Heart, MessageCircle, SendHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { getExpressionMeta } from '../config/expressions'
import type { FishVitals, MomentPost } from '../types/fish'
import { formatRelativeTime } from '../utils/tokens'

interface MomentsViewProps {
  fishName: string
  vitals: FishVitals
  moments: MomentPost[]
  isGenerating: boolean
  replyingPostId: string | null
  embedded?: boolean
  onGenerateMoment: () => void
  onToggleLike: (postId: string) => void
  onComment: (postId: string, text: string) => void
  onDeletePost: (postId: string) => void
}

const QUICK_ROASTS = [
  '你這條大肥魚最近是不是又胖了？',
  '才吃這麼點白飯就在叫喔！',
  '好啦等等再多餵你兩碗 🍚',
]

export function MomentsView({
  fishName,
  vitals,
  moments,
  isGenerating,
  replyingPostId,
  embedded = false,
  onGenerateMoment,
  onToggleLike,
  onComment,
  onDeletePost,
}: MomentsViewProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [openOsIds, setOpenOsIds] = useState<Record<string, boolean>>({})

  const submitComment = (postId: string) => {
    const text = (drafts[postId] ?? '').trim()
    if (!text) return
    onComment(postId, text)
    setDrafts((prev) => ({ ...prev, [postId]: '' }))
  }

  return (
    <div className={embedded ? 'life-embedded-stack' : 'page-scroll'}>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">📱 {fishName} 的朋友圈</h2>
          <button
            type="button"
            className="btn primary sm"
            onClick={onGenerateMoment}
            disabled={isGenerating}
          >
            <Sparkles size={14} /> {isGenerating ? '偷寫文案中…' : '讓她發一條動態'}
          </button>
        </div>
        <p className="card-desc">
          她會把今天真實的聊天內容、吃掉的 <strong>{vitals.riceBowlsToday.toFixed(1)} 碗白飯</strong>（
          {vitals.todayTokensFed} token）與體重變化 <strong>{vitals.weightKg.toFixed(1)} kg</strong>{' '}
          寫進動態裡吐槽你，你可以在底下留言互嗆！
        </p>
      </div>

      {moments.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <p style={{ margin: '0 0 12px', color: 'var(--ink-secondary)' }}>
            大肥魚還沒發過朋友圈，先跟她聊幾句，或直接點上面讓她冒泡發第一條動態吧 🫧
          </p>
          <button
            type="button"
            className="btn primary"
            onClick={onGenerateMoment}
            disabled={isGenerating}
          >
            <Sparkles size={15} /> {isGenerating ? '發文中…' : '立即生成第一條大肥魚動態'}
          </button>
        </div>
      ) : (
        moments.map((post) => {
          const exprMeta = getExpressionMeta(post.expression)
          const isReplying = replyingPostId === post.id
          return (
            <article key={post.id} className="moment-card">
              <div className="moment-author">
                <div className="moment-author-left">
                  <img src="./icons/aibo-icon.png" alt={fishName} className="moment-avatar" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{fishName}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {formatRelativeTime(post.createdAt)} · 表情：{exprMeta.label}
                    </div>
                  </div>
                </div>
                <span className="moment-mood-badge">{post.moodTag}</span>
              </div>

              <p className="moment-content">{post.content}</p>

              {post.innerOs && (
                <div className="os-box" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="os-toggle"
                    onClick={() =>
                      setOpenOsIds((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                    }
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Brain size={13} /> 偷看發文時的內心 OS
                    </span>
                    <span>{openOsIds[post.id] ? '收合' : '展開'}</span>
                  </button>
                  {openOsIds[post.id] && <div className="os-body">{post.innerOs}</div>}
                </div>
              )}

              <div className="moment-stat-card">
                <div className="moment-stat-cell">
                  <span className="moment-stat-label">今日白飯</span>
                  <span className="moment-stat-value" style={{ color: 'var(--rice)' }}>
                    🍚 {post.stats.riceBowlsToday} 碗
                  </span>
                </div>
                <div className="moment-stat-cell">
                  <span className="moment-stat-label">體重紀錄</span>
                  <span className="moment-stat-value">{post.stats.weightKg} kg</span>
                </div>
                <div className="moment-stat-cell">
                  <span className="moment-stat-label">體型階段</span>
                  <span className="moment-stat-value" style={{ fontSize: 12 }}>
                    {post.stats.stageLabel}
                  </span>
                </div>
              </div>

              <div className="moment-actions">
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onToggleLike(post.id)}
                    style={
                      post.liked
                        ? { color: 'var(--danger)', background: 'var(--danger-soft)' }
                        : undefined
                    }
                  >
                    <Heart
                      size={14}
                      className={post.liked ? 'heart-burst' : undefined}
                      fill={post.liked ? 'currentColor' : 'none'}
                    />
                    {post.liked ? '已按讚' : '按讚'}
                  </button>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 12.5,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    <MessageCircle size={14} /> {post.comments.length} 則留言
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => onDeletePost(post.id)}
                  aria-label="刪除動態"
                >
                  <Trash2 size={13} />
                </button>
              </div>

              {post.comments.length > 0 && (
                <div className="moment-comments">
                  {post.comments.map((c) => (
                    <div key={c.id} className="comment-line">
                      <span className="comment-author">{c.authorName}：</span>
                      <span>{c.text}</span>
                    </div>
                  ))}
                  {isReplying && (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {fishName} 正在氣噗噗打字回嗆…
                    </div>
                  )}
                </div>
              )}

              <div className="chip-row">
                {QUICK_ROASTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="starter-chip"
                    style={{ padding: '4px 9px', fontSize: 11.5 }}
                    disabled={isReplying}
                    onClick={() => onComment(post.id, q)}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                className="comment-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  submitComment(post.id)
                }}
              >
                <input
                  className="input-field"
                  placeholder="在底下留言吐槽她…"
                  value={drafts[post.id] ?? ''}
                  onChange={(e) =>
                    setDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                  }
                  disabled={isReplying}
                />
                <button
                  type="submit"
                  className="btn primary sm"
                  disabled={isReplying || !(drafts[post.id] ?? '').trim()}
                >
                  <SendHorizontal size={14} />
                </button>
              </form>
            </article>
          )
        })
      )}
    </div>
  )
}
