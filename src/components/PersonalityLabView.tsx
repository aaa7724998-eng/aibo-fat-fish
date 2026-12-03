import { FlaskConical, History, Play, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PERSONALITY_PRESETS, TRAIT_DESCRIPTORS } from '../config/presets'
import { buildPersonalityDirectives } from '../services/promptBuilder'
import type { PersonalityConfig, PersonalitySnapshot, PersonalityTraits } from '../types/fish'
import { parseInnerOs } from '../utils/innerOs'
import { formatRelativeTime } from '../utils/tokens'
import { TraitRadarChart } from './TraitRadarChart'

interface PersonalityLabViewProps {
  personality: PersonalityConfig
  snapshots: PersonalitySnapshot[]
  activeSnapshotId?: string
  onChangePersonality: (next: PersonalityConfig) => void
  onSaveSnapshot: (name: string, note: string) => void
  onRestoreSnapshot: (snapshot: PersonalitySnapshot) => void
  onDeleteSnapshot: (id: string) => void
  onAuditionPrompt: (testInput: string) => Promise<string>
}

const AUDITION_TESTS = [
  '你這條藍色大肥魚，最近是不是又吃胖了？',
  '今天好累喔，完全不想做事…',
  '我剛剛想到一個超酷的新點子！',
]

export function PersonalityLabView({
  personality,
  snapshots,
  activeSnapshotId,
  onChangePersonality,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onAuditionPrompt,
}: PersonalityLabViewProps) {
  const [snapName, setSnapName] = useState('')
  const [snapNote, setSnapNote] = useState('')
  const [auditionResult, setAuditionResult] = useState<{
    prompt: string
    os: string
    spoken: string
  } | null>(null)
  const [auditioning, setAuditioning] = useState(false)
  const [showPromptPreview, setShowPromptPreview] = useState(false)

  const updateTrait = (key: keyof PersonalityTraits, val: number) => {
    onChangePersonality({
      ...personality,
      presetId: 'custom',
      traits: {
        ...personality.traits,
        [key]: val,
      },
    })
  }

  const applyPreset = (presetId: string) => {
    const found = PERSONALITY_PRESETS.find((p) => p.id === presetId)
    if (!found) return
    onChangePersonality({
      ...personality,
      presetId: found.id,
      traits: { ...found.traits },
      catchphrases: found.catchphrases,
      customPrompt: found.customPrompt,
    })
  }

  const runAudition = async (prompt: string) => {
    setAuditioning(true)
    try {
      const raw = await onAuditionPrompt(prompt)
      const parsed = parseInnerOs(raw)
      setAuditionResult({
        prompt,
        os: parsed.innerOs,
        spoken: parsed.spoken || raw,
      })
    } finally {
      setAuditioning(false)
    }
  }

  const handleSaveSnap = (e: React.FormEvent) => {
    e.preventDefault()
    const label = snapName.trim() || `實驗版本 v${snapshots.length + 1}`
    onSaveSnapshot(label, snapNote.trim())
    setSnapName('')
    setSnapNote('')
  }

  return (
    <div className="page-scroll">
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <FlaskConical size={17} /> 人格實驗室 — 快速 Preset
          </h2>
        </div>
        <p className="card-desc">
          挑一個起始人格當基底，再微調下面的六維滑桿，調到最合你胃口就存成快照！
        </p>
        <div className="preset-grid">
          {PERSONALITY_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-card ${personality.presetId === p.id ? 'active' : ''}`}
              onClick={() => applyPreset(p.id)}
            >
              <span className="preset-badge">{p.badge}</span>
              <span className="preset-name">{p.name}</span>
              <span className="preset-tagline">{p.tagline}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">🎛️ 六維性格滑桿（即時生效）</h2>
          <button
            type="button"
            className="btn sm"
            onClick={() => setShowPromptPreview((v) => !v)}
          >
            {showPromptPreview ? '隱藏提示詞' : '看生成指令'}
          </button>
        </div>

        <TraitRadarChart traits={personality.traits} />

        <div className="slider-list">
          {TRAIT_DESCRIPTORS.map((desc) => {
            const val = personality.traits[desc.key]
            return (
              <div key={desc.key} className="slider-row">
                <div className="slider-top">
                  <span>{desc.label}</span>
                  <span className="slider-val">{val}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={val}
                  className="slider-input"
                  onChange={(e) => updateTrait(desc.key, Number(e.target.value))}
                />
                <div className="slider-ends">
                  <span>{desc.lowLabel}</span>
                  <span>{desc.highLabel}</span>
                </div>
              </div>
            )
          })}
        </div>

        {showPromptPreview && (
          <pre
            style={{
              marginTop: 14,
              padding: 10,
              borderRadius: 10,
              background: 'var(--bg-subtle)',
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              color: 'var(--ink-secondary)',
            }}
          >
            {buildPersonalityDirectives(personality)}
          </pre>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">🎤 即時試戲沙盒（不污染主對話）</h2>
        </div>
        <p className="card-desc">
          剛調完滑桿？點一句測試台詞，馬上聽聽她現在的語氣跟內心 OS 夠不夠對味：
        </p>
        <div className="chip-row" style={{ marginBottom: 10 }}>
          {AUDITION_TESTS.map((t) => (
            <button
              key={t}
              type="button"
              className="btn sm"
              disabled={auditioning}
              onClick={() => void runAudition(t)}
            >
              <Play size={12} /> {t}
            </button>
          ))}
        </div>

        {auditioning && (
          <div className="sandbox-box" style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
            正在讓新版本的大肥魚試唸台詞…
          </div>
        )}

        {!auditioning && auditionResult && (
          <div className="sandbox-box">
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              測試輸入：{auditionResult.prompt}
            </div>
            {auditionResult.os && (
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--whale)',
                  background: 'var(--bg-os)',
                  padding: '6px 9px',
                  borderRadius: 8,
                }}
              >
                🧠 內心 OS：{auditionResult.os}
              </div>
            )}
            <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {auditionResult.spoken}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">✍️ 稱呼、口頭禪與自訂實驗規則</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="fish-name-input">
                大肥魚的名字
              </label>
              <input
                id="fish-name-input"
                className="input-field"
                value={personality.fishName}
                onChange={(e) =>
                  onChangePersonality({ ...personality, fishName: e.target.value })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="user-callsign-input">
                預設怎麼叫你
              </label>
              <input
                id="user-callsign-input"
                className="input-field"
                value={personality.userCallsign}
                onChange={(e) =>
                  onChangePersonality({ ...personality, userCallsign: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="catchphrases-input">
              招牌口頭禪（頓號分隔）
            </label>
            <input
              id="catchphrases-input"
              className="input-field"
              value={personality.catchphrases}
              onChange={(e) =>
                onChangePersonality({ ...personality, catchphrases: e.target.value })
              }
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="avoid-words-input">
              禁用 AI 味台詞
            </label>
            <input
              id="avoid-words-input"
              className="input-field"
              value={personality.avoidWords}
              onChange={(e) =>
                onChangePersonality({ ...personality, avoidWords: e.target.value })
              }
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="custom-prompt-input">
              額外自訂人格實驗指令（System Prompt 覆寫補充）
            </label>
            <textarea
              id="custom-prompt-input"
              className="textarea-field"
              rows={3}
              placeholder="例如：講話簡短有力像 LINE 聊天、偶爾會關心我有沒有喝水、不要用太多表情符號…"
              value={personality.customPrompt}
              onChange={(e) =>
                onChangePersonality({ ...personality, customPrompt: e.target.value })
              }
            />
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
            <span>開啟「偷看內心戲 [OS]」雙層回覆</span>
            <input
              type="checkbox"
              checked={personality.enableInnerOs}
              onChange={(e) =>
                onChangePersonality({ ...personality, enableInnerOs: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <History size={16} /> 實驗快照與一鍵回滾
          </h2>
        </div>
        <p className="card-desc">
          把目前這組個性存成版本快照，之後放心大膽做各種極端性格實驗，隨時一鍵切回來。
        </p>

        <form
          onSubmit={handleSaveSnap}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input-field"
              placeholder="版本名稱（例如：v1 傲嬌剛剛好）"
              value={snapName}
              onChange={(e) => setSnapName(e.target.value)}
            />
            <button type="submit" className="btn primary sm" style={{ flexShrink: 0 }}>
              <Save size={14} /> 存快照
            </button>
          </div>
          <input
            className="input-field"
            placeholder="實驗筆記（選填，例如：嘴賤 70 很自然，再高會太嗆）"
            value={snapNote}
            onChange={(e) => setSnapNote(e.target.value)}
          />
        </form>

        {snapshots.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            還沒有儲存過實驗快照。
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {snapshots.map((snap) => {
              const isActive = snap.id === activeSnapshotId
              const totalVotes = snap.goodCount + snap.badCount
              return (
                <div
                  key={snap.id}
                  className="memory-item"
                  style={
                    isActive
                      ? {
                          borderColor: 'var(--whale-border)',
                          background: 'var(--whale-soft)',
                        }
                      : undefined
                  }
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>{snap.name}</span>
                      {isActive && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: 999,
                            background: 'var(--whale)',
                            color: '#fff',
                          }}
                        >
                          目前使用中
                        </span>
                      )}
                      {totalVotes > 0 && (
                        <span
                          style={{
                            fontSize: 11,
                            fontFamily: 'var(--font-mono)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          👍 {snap.goodCount} · 👎 {snap.badCount}
                        </span>
                      )}
                    </div>
                    {snap.note && (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        {snap.note}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--ink-muted)',
                        fontFamily: 'var(--font-mono)',
                        marginTop: 3,
                      }}
                    >
                      傲嬌{snap.config.traits.tsundere} · 嘴賤{snap.config.traits.roast} · 白飯
                      {snap.config.traits.riceObsession} · {formatRelativeTime(snap.createdAt)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => onRestoreSnapshot(snap)}
                      title="套用這個快照"
                    >
                      <RotateCcw size={12} /> 載入
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => onDeleteSnapshot(snap.id)}
                      aria-label="刪除快照"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
