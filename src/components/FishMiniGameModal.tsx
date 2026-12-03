import { Flame, Play, RotateCcw, Trophy, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { hapticFeed, hapticTap } from '../services/nativeBridge'

interface FishMiniGameModalProps {
  open: boolean
  fishName: string
  userBestScore: number
  fishBestScore: number
  scoreMultiplier?: number
  onFinishRound: (result: { score: number; maxCombo: number; riceCaught: number }) => void
  onShareResult: (result: { score: number; maxCombo: number; riceCaught: number }) => void
  onClose: () => void
}

interface FallingItem {
  id: number
  kind: 'rice' | 'sushi' | 'note' | 'scale'
  emoji: string
  x: number
  y: number
  speed: number
  radius: number
  points: number
}

interface FloatingFx {
  id: number
  text: string
  x: number
  y: number
  color: string
  alpha: number
}

const ROUND_SECONDS = 30

function playArcadeTone(kind: 'good' | 'super' | 'bad', combo = 1) {
  if (typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const now = ctx.currentTime

    if (kind === 'bad') {
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(190, now)
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.16)
      gain.gain.setValueAtTime(0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
    } else {
      const baseFreq = kind === 'super' ? 784 : 523.25
      const pitchBoost = Math.min(260, combo * 16)
      osc.type = kind === 'super' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(baseFreq + pitchBoost, now)
      osc.frequency.exponentialRampToValueAtTime(baseFreq + pitchBoost + 140, now + 0.09)
      gain.gain.setValueAtTime(0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
    }

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.18)
    window.setTimeout(() => void ctx.close(), 240)
  } catch {
    // ignore audio restrictions
  }
}

export function FishMiniGameModal({
  open,
  fishName,
  userBestScore,
  fishBestScore,
  scoreMultiplier = 1,
  onFinishRound,
  onShareResult,
  onClose,
}: FishMiniGameModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rafRef = useRef<number>(0)

  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS)
  const [fishComment, setFishComment] = useState('左右滑動幫本鯨接白飯和星光音符，千萬別碰到體重計 ⚖️！')
  const [lastResult, setLastResult] = useState<{
    score: number
    maxCombo: number
    riceCaught: number
  } | null>(null)

  const gameRef = useRef({
    playerX: 160,
    targetX: 160,
    score: 0,
    combo: 0,
    maxCombo: 0,
    riceCaught: 0,
    items: [] as FallingItem[],
    fx: [] as FloatingFx[],
    nextId: 1,
    spawnAcc: 0,
    startMs: 0,
    lastFrameMs: 0,
    finished: false,
  })

  const startRound = useCallback(() => {
    const g = gameRef.current
    g.playerX = 160
    g.targetX = 160
    g.score = 0
    g.combo = 0
    g.maxCombo = 0
    g.riceCaught = 0
    g.items = []
    g.fx = []
    g.spawnAcc = 0
    g.startMs = performance.now()
    g.lastFrameMs = performance.now()
    g.finished = false

    setScore(0)
    setCombo(0)
    setTimeLeft(ROUND_SECONDS)
    setLastResult(null)
    setFishComment(`開局啦！本鯨紀錄是 ${Math.max(180, fishBestScore)} 分，看你能不能贏我 🔥`)
    setPhase('playing')
  }, [fishBestScore])

  useEffect(() => {
    if (!open || phase !== 'playing') return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = 320
    const H = 380
    canvas.width = W
    canvas.height = H

    const loop = (now: number) => {
      const g = gameRef.current
      const dt = Math.min(0.05, (now - g.lastFrameMs) / 1000)
      g.lastFrameMs = now

      const elapsedSec = (now - g.startMs) / 1000
      const remain = Math.max(0, ROUND_SECONDS - elapsedSec)
      setTimeLeft(Math.ceil(remain))

      if (remain <= 0 && !g.finished) {
        g.finished = true
        const result = {
          score: g.score,
          maxCombo: g.maxCombo,
          riceCaught: g.riceCaught,
        }
        setLastResult(result)
        setPhase('finished')
        const beatFish = result.score > Math.max(180, fishBestScore)
        setFishComment(
          beatFish
            ? `居然拿到 ${result.score} 分贏過本鯨了？！可、可惡，下次一定把你打回來 💗`
            : `才 ${result.score} 分還差本鯨一點點啦～再來一局練練手吧 🫧`
        )
        onFinishRound(result)
        return
      }

      // Smoothly follow pointer
      g.playerX += (g.targetX - g.playerX) * Math.min(1, dt * 16)
      g.playerX = Math.max(28, Math.min(W - 28, g.playerX))

      // Spawn falling items faster as time progresses
      const spawnInterval = Math.max(0.28, 0.54 - elapsedSec * 0.007)
      g.spawnAcc += dt
      if (g.spawnAcc >= spawnInterval) {
        g.spawnAcc = 0
        const roll = Math.random()
        let kind: FallingItem['kind'] = 'rice'
        let emoji = '🍚'
        let points = 10
        let speed = 135 + Math.random() * 65 + elapsedSec * 2.2

        if (roll < 0.22) {
          kind = 'scale'
          emoji = '⚖️'
          points = -15
          speed += 25
        } else if (roll < 0.44) {
          kind = 'note'
          emoji = '⭐'
          points = 15
          speed += 18
        } else if (roll < 0.58) {
          kind = 'sushi'
          emoji = '🍣'
          points = 25
          speed += 30
        }

        g.items.push({
          id: g.nextId++,
          kind,
          emoji,
          x: 24 + Math.random() * (W - 48),
          y: -20,
          speed,
          radius: 18,
          points,
        })
      }

      // Draw deep sea arcade background
      const grad = ctx.createLinearGradient(0, 0, 0, H)
      grad.addColorStop(0, '#0c1f4a')
      grad.addColorStop(0.6, '#15428a')
      grad.addColorStop(1, '#0d2b5c')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)

      // Subtle rhythm lanes
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)'
      ctx.lineWidth = 1
      for (let lx = 80; lx < W; lx += 80) {
        ctx.beginPath()
        ctx.moveTo(lx, 0)
        ctx.lineTo(lx, H)
        ctx.stroke()
      }

      // Catch line
      const playerY = H - 46
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.35)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, playerY + 14)
      ctx.lineTo(W, playerY + 14)
      ctx.stroke()

      // Update & draw falling items
      const nextItems: FallingItem[] = []
      for (const item of g.items) {
        item.y += item.speed * dt
        const dx = item.x - g.playerX
        const dy = item.y - playerY
        const hit = Math.hypot(dx, dy) < 34

        if (hit) {
          if (item.kind === 'scale') {
            g.score = Math.max(0, g.score + item.points)
            g.combo = 0
            setScore(g.score)
            setCombo(0)
            setFishComment('呀！！不要把體重計丟到本鯨頭上啦！(-15分) 💢')
            playArcadeTone('bad')
            void hapticTap()
            g.fx.push({
              id: g.nextId++,
              text: '-15 ⚖️',
              x: item.x,
              y: playerY - 20,
              color: '#fb7185',
              alpha: 1,
            })
          } else {
            g.combo += 1
            if (g.combo > g.maxCombo) g.maxCombo = g.combo
            const comboBonus = g.combo >= 8 ? 5 : 0
            const gained = Math.round((item.points + comboBonus) * scoreMultiplier)
            g.score += gained
            if (item.kind === 'rice' || item.kind === 'sushi') {
              g.riceCaught += 1
            }
            setScore(g.score)
            setCombo(g.combo)
            if (g.combo === 5) setFishComment('5 COMBO！手速不錯嘛魚片 ✨')
            if (g.combo === 10) setFishComment('10 COMBO 大爆發！白飯通通進本鯨肚子裡 🍚🔥')
            if (item.kind === 'sushi') setFishComment('接到黃金壽司 +25 分！超香 🍣✨')
            playArcadeTone(item.kind === 'sushi' ? 'super' : 'good', g.combo)
            if (item.kind === 'sushi') void hapticFeed()
            g.fx.push({
              id: g.nextId++,
              text: `+${gained}`,
              x: item.x,
              y: playerY - 22,
              color: item.kind === 'sushi' ? '#fde047' : '#7dd3fc',
              alpha: 1,
            })
          }
          continue
        }

        if (item.y < H + 30) {
          nextItems.push(item)
          ctx.font = '26px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(item.emoji, item.x, item.y)
        }
      }
      g.items = nextItems

      // Draw cute Aibo whale catcher
      ctx.save()
      ctx.translate(g.playerX, playerY)
      // Glow halo
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)'
      ctx.beginPath()
      ctx.arc(0, 0, 29, 0, Math.PI * 2)
      ctx.fill()
      // Round whale body
      ctx.fillStyle = '#38bdf8'
      ctx.beginPath()
      ctx.ellipse(0, 2, 26, 19, 0, 0, Math.PI * 2)
      ctx.fill()
      // Belly
      ctx.fillStyle = '#f0f9ff'
      ctx.beginPath()
      ctx.ellipse(0, 8, 19, 9, 0, 0, Math.PI * 2)
      ctx.fill()
      // Cute eyes
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(-8, -2, 3, 0, Math.PI * 2)
      ctx.arc(8, -2, 3, 0, Math.PI * 2)
      ctx.fill()
      // Blush
      ctx.fillStyle = 'rgba(244, 114, 182, 0.72)'
      ctx.beginPath()
      ctx.ellipse(-14, 3, 4, 2.2, 0, 0, Math.PI * 2)
      ctx.ellipse(14, 3, 4, 2.2, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // Draw floating score popups
      const nextFx: FloatingFx[] = []
      for (const f of g.fx) {
        f.y -= 48 * dt
        f.alpha -= 1.6 * dt
        if (f.alpha > 0) {
          nextFx.push(f)
          ctx.save()
          ctx.globalAlpha = Math.max(0, f.alpha)
          ctx.font = 'bold 16px monospace'
          ctx.textAlign = 'center'
          ctx.fillStyle = f.color
          ctx.fillText(f.text, f.x, f.y)
          ctx.restore()
        }
      }
      g.fx = nextFx

      rafRef.current = requestAnimationFrame(loop)
    }

    rafRef.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafRef.current)
  }, [open, phase, fishBestScore, scoreMultiplier, onFinishRound])

  if (!open) return null

  const updatePointerX = (clientX: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * 320
    gameRef.current.targetX = Math.max(24, Math.min(296, relX))
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🎮 深海接白飯 × 音遊挑戰</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉遊戲">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 10 }}>
          <div className="game-hud-bar">
            <div className="game-hud-pill">
              <span className="game-hud-label">分數</span>
              <strong>{score}</strong>
            </div>
            <div className="game-hud-pill">
              <span className="game-hud-label">
                <Flame size={11} /> 連擊
              </span>
              <strong style={{ color: 'var(--pink)' }}>{combo}x</strong>
            </div>
            <div className="game-hud-pill">
              <span className="game-hud-label">倒數</span>
              <strong style={{ color: timeLeft <= 5 ? 'var(--danger)' : 'var(--whale)' }}>
                {timeLeft}s
              </strong>
            </div>
            <div className="game-hud-pill">
              <span className="game-hud-label">
                <Trophy size={11} /> 最高
              </span>
              <strong>{Math.max(userBestScore, score)}</strong>
            </div>
          </div>

          {scoreMultiplier > 1 && (
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                color: 'var(--whale)',
                background: 'var(--whale-soft)',
                padding: '4px 10px',
                borderRadius: 10,
                textAlign: 'center',
              }}
            >
              🌟 深海音遊熟練度加成啟動中：本次得分 ×{scoreMultiplier.toFixed(2)}（+
              {Math.round((scoreMultiplier - 1) * 100)}%）
            </div>
          )}

          <div className="game-fish-banner">
            🐋 <strong>{fishName}</strong>：{fishComment}
          </div>

          <div className="game-canvas-shell">
            <canvas
              ref={canvasRef}
              className="game-canvas"
              onPointerDown={(e) => {
                if (phase === 'playing') updatePointerX(e.clientX)
              }}
              onPointerMove={(e) => {
                if (phase === 'playing' && e.buttons > 0) updatePointerX(e.clientX)
              }}
              onTouchMove={(e) => {
                if (phase === 'playing' && e.touches[0]) {
                  updatePointerX(e.touches[0].clientX)
                }
              }}
            />

            {phase === 'ready' && (
              <div className="game-overlay-panel">
                <div style={{ fontSize: 34 }}>🐋🍚⭐</div>
                <h3>30 秒深海接白飯 PK！</h3>
                <p>
                  滑動手指控制大肥魚接住 <strong>🍚 白飯 (+10)</strong>、
                  <strong>⭐ 星光 (+15)</strong>、<strong>🍣 壽司 (+25)</strong>，避開{' '}
                  <strong>⚖️ 體重計 (-15)</strong>！
                </p>
                <div className="game-vs-chip">
                  你的紀錄：{userBestScore} 分 ｜ {fishName} 紀錄：{Math.max(180, fishBestScore)} 分
                </div>
                <button type="button" className="btn primary" onClick={startRound}>
                  <Play size={15} /> 開始挑戰！
                </button>
              </div>
            )}

            {phase === 'finished' && lastResult && (
              <div className="game-overlay-panel">
                <div style={{ fontSize: 32 }}>
                  {lastResult.score > Math.max(180, fishBestScore) ? '🏆✨' : '🫧🎮'}
                </div>
                <h3>本局得分：{lastResult.score} 分！</h3>
                <p>
                  最大連擊 <strong>{lastResult.maxCombo}x</strong> · 共接住{' '}
                  <strong>{lastResult.riceCaught} 碗料理</strong>（已自動幫大肥魚加餐並獲得 +25 遊戲 XP！）
                </p>
                <div className="chip-row" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn primary sm" onClick={startRound}>
                    <RotateCcw size={13} /> 再來一局
                  </button>
                  <button
                    type="button"
                    className="btn pink sm"
                    onClick={() => onShareResult(lastResult)}
                  >
                    💬 去聊天室嗆她
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
