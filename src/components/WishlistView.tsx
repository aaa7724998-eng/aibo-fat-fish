import {
  Brain,
  CheckCircle2,
  ClipboardCopy,
  MessageCircle,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { VALID_WISH_CATEGORIES, WISH_CATEGORY_META } from '../services/wishEngine'
import type { FishWish, WishCategory, WishStatus } from '../types/fish'
import { formatRelativeTime } from '../utils/tokens'

interface WishlistViewProps {
  fishName: string
  wishes: FishWish[]
  isGeneratingWish: boolean
  onGenerateWish: () => void
  onCopyWishForDev: (wish: FishWish) => void
  onChangeWishStatus: (wishId: string, status: WishStatus) => void
  onChatAboutWish: (wish: FishWish) => void
  onAddManualWish: (payload: {
    title: string
    reason: string
    category: WishCategory
    emoji: string
  }) => void
  onDeleteWish: (wishId: string) => void
}

export function WishlistView({
  fishName,
  wishes,
  isGeneratingWish,
  onGenerateWish,
  onCopyWishForDev,
  onChangeWishStatus,
  onChatAboutWish,
  onAddManualWish,
  onDeleteWish,
}: WishlistViewProps) {
  const [filter, setFilter] = useState<'open' | 'fulfilled' | 'all'>('open')
  const [openOsIds, setOpenOsIds] = useState<Record<string, boolean>>({})
  const [showAddForm, setShowAddForm] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [reasonDraft, setReasonDraft] = useState('')
  const [catDraft, setCatDraft] = useState<WishCategory>('tool')

  const pendingCount = wishes.filter((w) => w.status === 'pending').length
  const buildingCount = wishes.filter((w) => w.status === 'building').length
  const fulfilledCount = wishes.filter((w) => w.status === 'fulfilled').length

  const visibleWishes = wishes.filter((w) => {
    if (filter === 'open') return w.status !== 'fulfilled'
    if (filter === 'fulfilled') return w.status === 'fulfilled'
    return true
  })

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanTitle = titleDraft.trim()
    if (!cleanTitle) return
    onAddManualWish({
      title: cleanTitle.slice(0, 34),
      reason:
        reasonDraft.trim().slice(0, 130) ||
        '如果之後更新加上這個功能，我們互動一定會更有趣！',
      category: catDraft,
      emoji: WISH_CATEGORY_META[catDraft].emoji,
    })
    setTitleDraft('')
    setReasonDraft('')
    setShowAddForm(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Hero Starlight Wishlist Header */}
      <div className="wish-hero-card">
        <div className="card-header" style={{ marginBottom: 6 }}>
          <div>
            <h2 className="card-title">🌠 {fishName} 的願望清單</h2>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
              「要是我會做什麼就好了…」— 她聊天靈機一動或主動許的願望會收集在這裡，方便你隨時幫她寫進程式！
            </div>
          </div>
        </div>

        <div className="wish-stats-row">
          <div className="wish-stat-pill">
            <span>🌠 許願中</span>
            <strong>{pendingCount}</strong>
          </div>
          <div className="wish-stat-pill">
            <span>🛠️ 開發中</span>
            <strong>{buildingCount}</strong>
          </div>
          <div className="wish-stat-pill done">
            <span>🎉 已實現</span>
            <strong>{fulfilledCount}</strong>
          </div>
        </div>

        <div className="chip-row" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn primary sm"
            disabled={isGeneratingWish}
            onClick={onGenerateWish}
          >
            <Sparkles size={14} /> {isGeneratingWish ? '閉眼許願中…' : '讓她許一個新願望'}
          </button>
          <button
            type="button"
            className="btn sm"
            onClick={() => setShowAddForm((v) => !v)}
          >
            <Plus size={14} /> 幫她補記一個願望
          </button>
        </div>

        {showAddForm && (
          <form className="hobby-add-form" style={{ marginTop: 10, marginBottom: 0 }} onSubmit={handleManualSubmit}>
            <div className="chip-row">
              {VALID_WISH_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`btn sm ${catDraft === c ? 'primary' : ''}`}
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                  onClick={() => setCatDraft(c)}
                >
                  {WISH_CATEGORY_META[c].emoji} {WISH_CATEGORY_META[c].label}
                </button>
              ))}
            </div>
            <input
              className="input-field"
              placeholder="例如：要是我能提醒你每天喝水就好了"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
            />
            <input
              className="input-field"
              placeholder="為什麼想要這個功能／想怎麼玩？（選填）"
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
            />
            <div className="chip-row">
              <button type="submit" className="btn primary sm" disabled={!titleDraft.trim()}>
                <Plus size={13} /> 寫進願望瓶
              </button>
              <button type="button" className="btn sm" onClick={() => setShowAddForm(false)}>
                取消
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filter Bar */}
      <div className="chip-row">
        {(
          [
            { id: 'open', label: `🌠 待實現 (${pendingCount + buildingCount})` },
            { id: 'fulfilled', label: `🎉 已實現 (${fulfilledCount})` },
            { id: 'all', label: `全部 (${wishes.length})` },
          ] as Array<{ id: 'open' | 'fulfilled' | 'all'; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`btn sm ${filter === tab.id ? 'primary' : ''}`}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Wishes List */}
      {visibleWishes.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '24px 16px' }}>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--ink-secondary)' }}>
            {filter === 'fulfilled'
              ? '還沒標記已實現的願望喔！幫她把新功能寫進 App 後，點「幫她實現了！」她會超開心 🎉'
              : '願望瓶現在空空的～點上方「讓她許一個新願望」，或在聊天時問她「你還想學會做什麼？」！'}
          </p>
          {filter !== 'fulfilled' && (
            <button
              type="button"
              className="btn primary sm"
              disabled={isGeneratingWish}
              onClick={onGenerateWish}
            >
              <Sparkles size={14} /> 讓她許一個新願望
            </button>
          )}
        </div>
      ) : (
        visibleWishes.map((wish) => {
          const cat = WISH_CATEGORY_META[wish.category] ?? WISH_CATEGORY_META.companion
          const isFulfilled = wish.status === 'fulfilled'
          const isBuilding = wish.status === 'building'
          return (
            <article
              key={wish.id}
              className={`wish-card ${isFulfilled ? 'is-fulfilled' : ''} ${isBuilding ? 'is-building' : ''}`}
            >
              <div className="wish-card-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="wish-cat-badge">
                    {cat.emoji} {cat.label}
                  </span>
                  <span className={`wish-status-pill ${wish.status}`}>
                    {isFulfilled ? '🎉 已實現' : isBuilding ? '🛠️ 開發中' : '🌠 許願中'}
                  </span>
                  {wish.source === 'chat' && (
                    <span style={{ fontSize: 10.5, color: 'var(--pink)', fontWeight: 700 }}>
                      💬 聊天許的願
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    {formatRelativeTime(wish.createdAt)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => onDeleteWish(wish.id)}
                    aria-label="刪除願望"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              <div className="wish-title-row">
                <span className="wish-emoji-box">{wish.emoji}</span>
                <h3 className="wish-title">{wish.title}</h3>
              </div>

              <p className="wish-reason">{wish.reason}</p>

              {wish.innerOs && (
                <div className="os-box" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="os-toggle"
                    onClick={() =>
                      setOpenOsIds((prev) => ({ ...prev, [wish.id]: !prev[wish.id] }))
                    }
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Brain size={13} /> 偷看她許願時的內心 OS
                    </span>
                    <span>{openOsIds[wish.id] ? '收合' : '展開'}</span>
                  </button>
                  {openOsIds[wish.id] && <div className="os-body">{wish.innerOs}</div>}
                </div>
              )}

              <div className="chip-row" style={{ marginTop: 4 }}>
                {!isFulfilled && (
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => onCopyWishForDev(wish)}
                  >
                    <ClipboardCopy size={13} /> 複製開發需求
                  </button>
                )}

                {!isFulfilled && (
                  <button
                    type="button"
                    className="btn pink sm"
                    onClick={() => onChangeWishStatus(wish.id, 'fulfilled')}
                  >
                    <CheckCircle2 size={13} /> 幫她實現了！
                  </button>
                )}

                {wish.status === 'pending' && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onChangeWishStatus(wish.id, 'building')}
                  >
                    <Wrench size={12} /> 標記開發中
                  </button>
                )}

                {isFulfilled && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onChangeWishStatus(wish.id, 'pending')}
                  >
                    重新放回許願中
                  </button>
                )}

                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onChatAboutWish(wish)}
                >
                  <MessageCircle size={12} /> {isFulfilled ? '去向她邀功' : '問她細節'}
                </button>
              </div>
            </article>
          )
        })
      )}
    </div>
  )
}
