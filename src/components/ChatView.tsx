import {
  Brain,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  SendHorizontal,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChatImage, ChatMessage, FeedbackRating } from '../types/fish'
import { uid } from '../utils/id'
import { renderMarkdown } from '../utils/markdown'
import { formatRelativeTime } from '../utils/tokens'

interface ChatViewProps {
  fishName: string
  messages: ChatMessage[]
  isStreaming: boolean
  hasApiKey: boolean
  memoryCount: number
  showInnerOsByDefault: boolean
  ttsEnabled?: boolean
  speakingMessageId?: string | null
  stageMode: 'hero' | 'compact' | 'collapsed'
  onToggleDrawer: () => void
  onSend: (text: string, images: ChatImage[]) => void
  onStop: () => void
  onSpeakMessage?: (messageId: string, text: string) => void
  onStopSpeech?: () => void
  onFeedback: (messageId: string, rating: FeedbackRating, tag?: string) => void
  onClearChat: () => void
  onOpenSettings: () => void
}

const STARTER_PROMPTS = [
  '哈囉！我們從零開始認識吧，你想先知道我什麼？',
  '你這條藍色大肥魚，最近是不是又偷吃白飯變胖了？',
  '今天有點累，陪我一起摸魚聊五分鐘吧',
  '幫我取一個專屬外號！',
]

function MessageOsDrawer({
  innerOs,
  defaultOpen,
}: {
  innerOs: string
  defaultOpen: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="os-box">
      <button
        type="button"
        className="os-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="os-pulse-dot" />
          <Brain size={13} />
          {open ? '隱藏嘴硬內心戲 (OS)' : '偵測到內心戲…點擊偷看'}
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && <div className="os-body">{innerOs}</div>}
    </div>
  )
}

export function ChatView({
  fishName,
  messages,
  isStreaming,
  hasApiKey,
  memoryCount,
  showInnerOsByDefault,
  ttsEnabled = true,
  speakingMessageId = null,
  stageMode,
  onToggleDrawer,
  onSend,
  onStop,
  onSpeakMessage,
  onStopSpeech,
  onFeedback,
  onClearChat,
  onOpenSettings,
}: ChatViewProps) {
  const [input, setInput] = useState('')
  const [pendingImages, setPendingImages] = useState<ChatImage[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  const readFileAsImage = (file: File) => {
    if (!file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = dataUrl.indexOf(',')
      if (commaIdx === -1) return
      const base64 = dataUrl.slice(commaIdx + 1)
      setPendingImages((prev) => [
        ...prev.slice(-2),
        {
          id: uid('img'),
          mimeType: file.type,
          base64,
          previewUrl: dataUrl,
        },
      ])
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = () => {
    const clean = input.trim()
    if ((!clean && pendingImages.length === 0) || isStreaming) return
    onSend(clean, pendingImages)
    setInput('')
    setPendingImages([])
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  return (
    <div className="chat-column">
      <button
        type="button"
        className="drawer-handle-bar"
        onClick={onToggleDrawer}
        aria-label="切換對話抽屜與寵物主畫面"
      >
        <span className="drawer-pill" />
        <span>
          {stageMode === 'hero' ? '💬 展開完整聊天室' : '🏠 收起聊天・回到大隻寵物水族箱'}
        </span>
      </button>

      <div ref={scrollRef} className="chat-scroll">
        {messages.length === 0 ? (
          <div className="welcome-card">
            <h2>🐋 {fishName} 剛游進你的手機裡</h2>
            <p>
              目前她對你的認識是 <strong>0 條記憶</strong>（從零開始認識你）。每多聊幾句，消耗的
              Token 會變成她的白飯讓她長胖，她也會悄悄把你的習慣記進小本本裡！
            </p>
            {!hasApiKey && (
              <p style={{ color: 'var(--whale)', fontWeight: 600 }}>
                目前為免金鑰體驗模式 — 可直接試玩，或{' '}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--whale)',
                    textDecoration: 'underline',
                    padding: 0,
                    fontWeight: 700,
                  }}
                >
                  貼上免費 Google Gemini API Key
                </button>{' '}
                解鎖真實對話。
              </p>
            )}
            <div className="starter-chips">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="starter-chip"
                  onClick={() => onSend(prompt, [])}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'var(--ink-muted)',
                padding: '0 4px',
              }}
            >
              <span>小本本已記住 {memoryCount} 條關於你的事</span>
              <button
                type="button"
                className="fb-btn"
                onClick={onClearChat}
                title="清空目前聊天紀錄（保留記憶與體重）"
              >
                <Trash2 size={12} /> 清空對話
              </button>
            </div>

            {messages.map((msg) => (
              <div key={msg.id} className={`msg-row ${msg.role}`}>
                {msg.role === 'assistant' &&
                  ((msg.recalledMemories && msg.recalledMemories.length > 0) ||
                    (msg.webSearches && msg.webSearches.length > 0)) && (
                    <div className="msg-meta-badges">
                      {msg.webSearches?.map((label) => (
                        <span key={label} className="msg-meta-pill web">
                          🌐 已{label}
                        </span>
                      ))}
                      {msg.recalledMemories && msg.recalledMemories.length > 0 && (
                        <span
                          className="msg-meta-pill recall"
                          title={msg.recalledMemories.join('\n')}
                        >
                          🧠 喚醒記憶：{msg.recalledMemories[0]}
                          {msg.recalledMemories.length > 1
                            ? ` 等 ${msg.recalledMemories.length} 條`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}

                {msg.role === 'assistant' && msg.innerOs && (
                  <MessageOsDrawer innerOs={msg.innerOs} defaultOpen={showInnerOsByDefault} />
                )}

                {msg.images && msg.images.length > 0 && (
                  <div className="msg-images">
                    {msg.images.map((img) => (
                      <img key={img.id} src={img.previewUrl} alt="附圖" />
                    ))}
                  </div>
                )}

                <div className={`msg-bubble ${msg.isError ? 'error' : ''}`}>
                  {msg.role === 'assistant' ? (
                    msg.content ? (
                      <div
                        className="msg-markdown"
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                      />
                    ) : msg.isStreaming ? (
                      <div className="typing-bubbles" aria-label="大肥魚思考中">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : (
                      <span style={{ color: 'var(--ink-muted)' }}>（空白回覆）</span>
                    )
                  ) : (
                    <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                  )}
                </div>

                <div className="msg-footer">
                  <span>{formatRelativeTime(msg.createdAt)}</span>
                  {msg.tokensUsed ? <span>🍚 +{msg.tokensUsed} tok</span> : null}
                  {msg.role === 'assistant' && !msg.isStreaming && !msg.isError && (
                    <>
                      {ttsEnabled && msg.content.trim() && onSpeakMessage && (
                        <button
                          type="button"
                          className={`fb-btn ${speakingMessageId === msg.id ? 'active-up' : ''}`}
                          onClick={() => {
                            if (speakingMessageId === msg.id) {
                              onStopSpeech?.()
                            } else {
                              onSpeakMessage(msg.id, msg.content)
                            }
                          }}
                          title={speakingMessageId === msg.id ? '停止語音朗讀' : '讓大肥魚開口唸這句'}
                        >
                          {speakingMessageId === msg.id ? (
                            <>
                              <VolumeX size={11} /> 停止
                            </>
                          ) : (
                            <>
                              <Volume2 size={11} /> 朗讀
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`fb-btn ${msg.feedback?.rating === 'up' ? 'active-up' : ''}`}
                        onClick={() => onFeedback(msg.id, 'up', '這語氣很棒')}
                        title="喜歡這個人格表現"
                      >
                        <ThumbsUp size={11} /> 對味
                      </button>
                      <button
                        type="button"
                        className={`fb-btn ${msg.feedback?.rating === 'down' ? 'active-down' : ''}`}
                        onClick={() => onFeedback(msg.id, 'down', '需要調教')}
                        title="不太對味，待實驗調整"
                      >
                        <ThumbsDown size={11} /> 怪怪的
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="composer-wrap">
        {pendingImages.length > 0 && (
          <div className="pending-images">
            {pendingImages.map((img) => (
              <div key={img.id} className="pending-img-item">
                <img src={img.previewUrl} alt="預覽圖片" />
                <button
                  type="button"
                  className="pending-img-remove"
                  onClick={() => setPendingImages((prev) => prev.filter((p) => p.id !== img.id))}
                  aria-label="移除圖片"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="composer-bar">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) readFileAsImage(f)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="icon-btn"
            style={{ border: 'none', background: 'transparent' }}
            onClick={() => fileRef.current?.click()}
            title="上傳圖片給大肥魚看"
            aria-label="上傳圖片"
          >
            <ImagePlus size={18} />
          </button>

          <textarea
            ref={textareaRef}
            className="composer-textarea"
            rows={1}
            placeholder={`跟 ${fishName} 聊兩句，順便餵她白飯…`}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.min(112, e.target.scrollHeight)}px`
            }}
            onPaste={(e) => {
              const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'))
              const file = item?.getAsFile()
              if (file) {
                e.preventDefault()
                readFileAsImage(file)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                handleSubmit()
              }
            }}
          />

          {isStreaming ? (
            <button
              type="button"
              className="send-btn stop"
              onClick={onStop}
              aria-label="停止生成"
            >
              <Square size={15} />
            </button>
          ) : (
            <button
              type="button"
              className="send-btn"
              onClick={handleSubmit}
              disabled={!input.trim() && pendingImages.length === 0}
              aria-label="傳送訊息"
            >
              <SendHorizontal size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
