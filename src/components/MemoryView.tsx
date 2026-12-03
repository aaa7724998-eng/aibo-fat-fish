import { Brain, Copy, Database, Download, Pin, Plus, Sparkles, Star, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { getRelationshipStage, getWeightStage } from '../services/fishEngine'
import type { StorageDiagnostics } from '../services/storage'
import type { FishVitals, MemoryCategory, MemoryItem, NicknameRecord } from '../types/fish'
import { formatRelativeTime } from '../utils/tokens'

interface MemoryViewProps {
  fishName: string
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  storageStats: StorageDiagnostics
  isBackfillingVectors?: boolean
  onAddMemory: (content: string, category: MemoryCategory) => void
  onDeleteMemory: (id: string) => void
  onToggleMemoryTier: (id: string) => void
  onBackfillVectors: () => void
  onPinNickname: (id: string) => void
  onDeleteNickname: (id: string) => void
  onAddNickname: (nickname: string, reason: string) => void
  onExportMarkdown: () => void
  onExportJson: () => void
  onCopyJson: () => void
  onImportJson: (raw: string) => void
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  identity: '基本認識',
  preference: '喜好口味',
  habit: '生活習慣',
  goal: '目標計畫',
  event: '最近的事',
  dislike: '雷點地雷',
}

export function MemoryView({
  fishName,
  vitals,
  memories,
  nicknames,
  storageStats,
  isBackfillingVectors = false,
  onAddMemory,
  onDeleteMemory,
  onToggleMemoryTier,
  onBackfillVectors,
  onPinNickname,
  onDeleteNickname,
  onAddNickname,
  onExportMarkdown,
  onExportJson,
  onCopyJson,
  onImportJson,
}: MemoryViewProps) {
  const [newMemText, setNewMemText] = useState('')
  const [newMemCat, setNewMemCat] = useState<MemoryCategory>('preference')
  const [filterCat, setFilterCat] = useState<MemoryCategory | 'all' | 'core' | 'archival'>('all')
  const [newNick, setNewNick] = useState('')
  const [mountNow] = useState(() => Date.now())
  const importRef = useRef<HTMLInputElement>(null)

  const rel = getRelationshipStage(memories.length, vitals.totalTurns, vitals.firstMetAt)
  const weightStage = getWeightStage(vitals.weightKg)
  const daysTogether = Math.max(1, Math.floor((mountNow - vitals.firstMetAt) / 86_400_000) + 1)

  const filteredMemories =
    filterCat === 'all'
      ? memories
      : filterCat === 'core'
        ? memories.filter((m) => (m.tier ?? 'core') === 'core')
        : filterCat === 'archival'
          ? memories.filter((m) => m.tier === 'archival')
          : memories.filter((m) => m.category === filterCat)

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMemText.trim()) return
    onAddMemory(newMemText.trim(), newMemCat)
    setNewMemText('')
  }

  const handleAddNick = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newNick.trim()) return
    onAddNickname(newNick.trim(), '你親手教她叫的外號')
    setNewNick('')
  }

  return (
    <div className="page-scroll">
      <div className="card">
        <div className="rel-hero-row">
          <div className="rel-ring-wrap" aria-label={`關係進度 ${rel.progressPct}%`}>
            <svg viewBox="0 0 80 80" width="78" height="78">
              <circle
                cx="40"
                cy="40"
                r="33"
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="7"
              />
              <circle
                cx="40"
                cy="40"
                r="33"
                fill="none"
                stroke="var(--whale)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${Math.round((rel.progressPct / 100) * 207)} 207`}
                transform="rotate(-90 40 40)"
                style={{ transition: 'stroke-dasharray 0.45s ease' }}
              />
            </svg>
            <div className="rel-ring-label">
              <span>Lv.{rel.level}</span>
            </div>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="card-header" style={{ marginBottom: 4 }}>
              <h2 className="card-title">{rel.label}</h2>
              <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--pink)', fontWeight: 700 }}>
                第 {daysTogether} 天
              </span>
            </div>
            <p className="card-desc" style={{ marginBottom: 0 }}>
              {rel.hint}
            </p>
          </div>
        </div>

        <div className="moment-stat-card">
          <div className="moment-stat-cell">
            <span className="moment-stat-label">累計記憶</span>
            <span className="moment-stat-value">{memories.length} 條</span>
          </div>
          <div className="moment-stat-cell">
            <span className="moment-stat-label">累計白飯</span>
            <span className="moment-stat-value" style={{ color: 'var(--rice)' }}>
              🍚 {vitals.riceBowlsTotal.toFixed(1)} 碗
            </span>
          </div>
          <div className="moment-stat-cell">
            <span className="moment-stat-label">目前體型</span>
            <span className="moment-stat-value" style={{ fontSize: 12 }}>
              {weightStage.label}
            </span>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">🏷️ 她幫你取的秘密外號</h2>
        </div>
        <p className="card-desc">
          聊天時 {fishName} 會偶爾靈機一動幫你取外號；點一下圖釘就能指定她優先用哪個稱呼叫你。
        </p>

        {nicknames.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 10 }}>
            還沒被她取過外號，多跟她聊聊看她會叫你什麼奇怪名字～
          </div>
        ) : (
          <div className="chip-row" style={{ marginBottom: 12 }}>
            {nicknames.map((n) => (
              <div key={n.id} className={`nick-chip ${n.pinned ? 'pinned' : ''}`}>
                <button
                  type="button"
                  onClick={() => onPinNickname(n.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                  title={`理由：${n.reason}（點擊設為常用稱呼）`}
                >
                  <Pin size={12} />
                  <span>{n.nickname}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteNickname(n.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    color: 'var(--ink-muted)',
                    display: 'inline-flex',
                  }}
                  aria-label="刪除外號"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <form className="comment-form" onSubmit={handleAddNick}>
          <input
            className="input-field"
            placeholder="手動新增一個你想被叫的外號…"
            value={newNick}
            onChange={(e) => setNewNick(e.target.value)}
            maxLength={12}
          />
          <button type="submit" className="btn sm" disabled={!newNick.trim()}>
            <Plus size={14} /> 加入
          </button>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Brain size={16} /> 海馬體記憶庫（語義聯想＋分層）
          </h2>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            {filteredMemories.length} / {memories.length}
          </span>
        </div>
        <p className="card-desc">
          <strong>⭐ 核心記憶</strong>會常駐在腦中；<strong>📦 封存記憶</strong>
          會在聊到相關話題時靠海馬體語義向量即時喚醒（常被喚醒還會自動升格成核心記憶！）。
        </p>

        <div className="chip-row" style={{ marginBottom: 10 }}>
          <span className="nick-chip" style={{ fontSize: 11.5 }}>
            <Database size={12} /> {storageStats.engine}（{storageStats.approxKb} KB）
          </span>
          <span className="nick-chip" style={{ fontSize: 11.5 }}>
            ⭐ 核心 {storageStats.coreCount} · 📦 封存 {storageStats.archivalCount}
          </span>
          <span className="nick-chip" style={{ fontSize: 11.5 }}>
            <Sparkles size={12} /> 語義向量 {storageStats.vectorizedCount}/{storageStats.memoryCount}
          </span>
          {storageStats.vectorizedCount < storageStats.memoryCount && (
            <button
              type="button"
              className="btn sm"
              disabled={isBackfillingVectors}
              onClick={onBackfillVectors}
            >
              {isBackfillingVectors ? '建立語義索引中…' : '⚡ 補齊語義索引'}
            </button>
          )}
        </div>

        <div className="chip-row" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`expr-pill ${filterCat === 'all' ? 'active' : ''}`}
            onClick={() => setFilterCat('all')}
          >
            全部
          </button>
          <button
            type="button"
            className={`expr-pill ${filterCat === 'core' ? 'active' : ''}`}
            onClick={() => setFilterCat('core')}
          >
            ⭐ 核心 ({storageStats.coreCount})
          </button>
          <button
            type="button"
            className={`expr-pill ${filterCat === 'archival' ? 'active' : ''}`}
            onClick={() => setFilterCat('archival')}
          >
            📦 封存 ({storageStats.archivalCount})
          </button>
          {(Object.keys(CATEGORY_LABELS) as MemoryCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`expr-pill ${filterCat === cat ? 'active' : ''}`}
              onClick={() => setFilterCat(cat)}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleAddMemory}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="select-field"
              style={{ width: 118, flexShrink: 0 }}
              value={newMemCat}
              onChange={(e) => setNewMemCat(e.target.value as MemoryCategory)}
            >
              {(Object.keys(CATEGORY_LABELS) as MemoryCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <input
              className="input-field"
              placeholder="也可以手動教她記住一件事…"
              value={newMemText}
              onChange={(e) => setNewMemText(e.target.value)}
            />
            <button type="submit" className="btn primary sm" disabled={!newMemText.trim()}>
              <Plus size={14} />
            </button>
          </div>
        </form>

        {filteredMemories.length === 0 ? (
          <div
            style={{
              padding: '18px 12px',
              textAlign: 'center',
              color: 'var(--ink-muted)',
              fontSize: 13.5,
              background: 'var(--bg-subtle)',
              borderRadius: 12,
            }}
          >
            目前這個分類還是空白的一頁 ✨ 回去「寵物」跟她隨便聊幾句，看她怎麼從零開始記住你！
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filteredMemories.map((m) => {
              const isCore = (m.tier ?? 'core') === 'core'
              const hasVec = Array.isArray(m.embedding) && m.embedding.length > 0
              return (
                <div key={m.id} className="memory-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 3 }}>
                      <span className="memory-cat-tag">{CATEGORY_LABELS[m.category]}</span>
                      <span
                        className="memory-cat-tag"
                        style={{
                          background: isCore ? 'rgba(245, 158, 11, 0.16)' : 'var(--bg-surface)',
                          color: isCore ? 'var(--rice)' : 'var(--ink-muted)',
                        }}
                      >
                        {isCore ? '⭐ 核心' : '📦 封存'}
                      </span>
                      {hasVec && (
                        <span
                          className="memory-cat-tag"
                          style={{ background: 'var(--whale-soft)', color: 'var(--whale)' }}
                          title={m.embeddingModel ? `向量模型：${m.embeddingModel}` : '已建立 256 維語義向量'}
                        >
                          🧬 語義
                        </span>
                      )}
                      {(m.recallCount ?? 0) > 0 && (
                        <span style={{ fontSize: 10.5, color: 'var(--pink)', fontWeight: 700 }}>
                          喚醒 {m.recallCount} 次
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13.5 }}>{m.content}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                      {m.source === 'manual' ? '手動寫入' : '聊天悄悄記下'} ·{' '}
                      {formatRelativeTime(m.createdAt)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{
                        width: 28,
                        height: 28,
                        color: isCore ? 'var(--rice)' : 'var(--ink-muted)',
                      }}
                      onClick={() => onToggleMemoryTier(m.id)}
                      title={isCore ? '改為封存（聊到相關話題再喚醒）' : '釘選為核心記憶（常駐腦中）'}
                      aria-label="切換核心或封存層級"
                    >
                      <Star size={13} fill={isCore ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => onDeleteMemory(m.id)}
                      aria-label="刪除記憶"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">💾 匯出與跨裝置備份（{storageStats.engine}）</h2>
        </div>
        <p className="card-desc">
          已升級 <strong>IndexedDB 大容量本機儲存</strong>（可保存 {storageStats.messageCount}/600
          則含圖對話與全量語義向量）。匯出時會存至手機「下載／AiboFatFish」並彈出分享選單（自動移除
          API Key 保護隱私）。
        </p>
        <div className="chip-row">
          <button type="button" className="btn sm" onClick={onExportMarkdown}>
            <Download size={14} /> 匯出 MEMORY.md
          </button>
          <button type="button" className="btn primary sm" onClick={onExportJson}>
            <Download size={14} /> 匯出備份 JSON
          </button>
          <button type="button" className="btn sm" onClick={onCopyJson}>
            <Copy size={14} /> 複製 JSON
          </button>
          <button type="button" className="btn sm" onClick={() => importRef.current?.click()}>
            <Upload size={14} /> 匯入還原 JSON
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (!f) return
              const reader = new FileReader()
              reader.onload = () => {
                if (typeof reader.result === 'string') onImportJson(reader.result)
              }
              reader.readAsText(f)
              e.target.value = ''
            }}
          />
        </div>
      </div>
    </div>
  )
}
