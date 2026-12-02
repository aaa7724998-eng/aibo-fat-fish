import { ChevronDown, ChevronUp, Sparkles, Utensils } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { EXPRESSIONS, getExpressionMeta } from '../config/expressions'
import { getWeightStage } from '../services/fishEngine'
import type { ExpressionId, FishVitals } from '../types/fish'

interface FishStageProps {
  fishName: string
  live2dEnabled: boolean
  activeExpression: ExpressionId
  vitals: FishVitals
  bubbleText: string
  isSpeaking: boolean
  onClearBubble: () => void
  onSelectExpression: (expr: ExpressionId) => void
  onToggleLive2d: () => void
  onPoke: () => void
  onFeedRice: () => void
}

interface PixiGlobal {
  Application: new (opts: Record<string, unknown>) => {
    view: HTMLCanvasElement
    stage: { addChild: (child: unknown) => void }
    renderer: { resize: (w: number, h: number) => void }
    destroy: (removeView?: boolean, stageOptions?: boolean) => void
  }
  live2d?: {
    Live2DModel: {
      from: (
        url: string,
        opts?: Record<string, unknown>
      ) => Promise<{
        anchor: { set: (x: number, y: number) => void }
        scale: { set: (s: number, sy?: number) => void; x: number; y: number }
        x: number
        y: number
        width: number
        height: number
        expression: (name?: string) => void
        internalModel?: {
          originalWidth?: number
          originalHeight?: number
          coreModel?: {
            setParameterValueById: (id: string, val: number) => void
          }
        }
        destroy: () => void
      }>
    }
  }
}

type Live2DModelInstance = Awaited<
  ReturnType<NonNullable<PixiGlobal['live2d']>['Live2DModel']['from']>
>

export function FishStage({
  fishName,
  live2dEnabled,
  activeExpression,
  vitals,
  bubbleText,
  isSpeaking,
  onClearBubble,
  onSelectExpression,
  onToggleLive2d,
  onPoke,
  onFeedRice,
}: FishStageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef<Live2DModelInstance | null>(null)
  const gazeTargetRef = useRef({ x: 0, y: 0 })
  const gazeCurrentRef = useRef({ x: 0, y: 0 })

  const [modelStatus, setModelStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const [collapsed, setCollapsed] = useState(false)
  const [pokedAnim, setPokedAnim] = useState(false)
  const [ricePopKey, setRicePopKey] = useState(0)

  const weightStage = getWeightStage(vitals.weightKg)

  useEffect(() => {
    if (!bubbleText) return
    const timer = window.setTimeout(() => onClearBubble(), 5200)
    return () => window.clearTimeout(timer)
  }, [bubbleText, onClearBubble])

  useEffect(() => {
    if (!live2dEnabled || collapsed) return

    let cancelled = false
    let pixiApp: InstanceType<PixiGlobal['Application']> | null = null
    let rafId = 0
    let idleTimer = 0
    let resizeObserver: ResizeObserver | null = null

    const waitForRuntime = async (): Promise<PixiGlobal | null> => {
      for (let i = 0; i < 40; i++) {
        const w = window as unknown as { PIXI?: PixiGlobal }
        if (w.PIXI?.live2d?.Live2DModel) return w.PIXI
        await new Promise((r) => setTimeout(r, 120))
        if (cancelled) return null
      }
      return null
    }

    const init = async () => {
      const host = hostRef.current
      if (!host) return
      setModelStatus('loading')

      const PIXI = await waitForRuntime()
      if (!PIXI?.live2d || cancelled) {
        if (!cancelled) setModelStatus('fallback')
        return
      }

      try {
        const rect = host.getBoundingClientRect()
        const width = Math.max(200, Math.round(rect.width))
        const height = Math.max(150, Math.round(rect.height))

        pixiApp = new PIXI.Application({
          autoStart: true,
          backgroundAlpha: 0,
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
          width,
          height,
        })

        host.innerHTML = ''
        host.appendChild(pixiApp.view)

        const model = await PIXI.live2d.Live2DModel.from('./models/ug/ugofficial.model3.json', {
          autoInteract: false,
        })

        if (cancelled) {
          model.destroy()
          return
        }

        modelRef.current = model
        model.anchor.set(0.5, 0.5)
        pixiApp.stage.addChild(model)

        const baseW = model.internalModel?.originalWidth || model.width || 2048
        const baseH = model.internalModel?.originalHeight || model.height || 2048

        const fitModel = () => {
          if (!hostRef.current || !pixiApp || !modelRef.current) return
          const r = hostRef.current.getBoundingClientRect()
          if (r.width < 20 || r.height < 20) return
          const w = Math.round(r.width)
          const h = Math.round(r.height)
          pixiApp.renderer.resize(w, h)

          const isCompact = h < 270
          const scaleByH = (h * (isCompact ? 1.6 : 1.05)) / baseH
          const scaleByW = (w * (isCompact ? 0.96 : 0.96)) / baseW
          const scale = Math.max(0.05, Math.min(scaleByH, scaleByW))

          // Subtle plump horizontal scale hint as the fish gains weight!
          const plumpX = 1 + Math.min(0.09, Math.max(0, (vitals.weightKg - 38) * 0.0022))
          modelRef.current.scale.set(scale * plumpX, scale)
          modelRef.current.x = w * 0.5
          modelRef.current.y = isCompact ? h * 0.72 : h * 0.56
        }

        fitModel()
        resizeObserver = new ResizeObserver(fitModel)
        resizeObserver.observe(host)

        const tickGaze = () => {
          if (cancelled) return
          const core = modelRef.current?.internalModel?.coreModel
          if (core) {
            const cur = gazeCurrentRef.current
            const tgt = gazeTargetRef.current
            cur.x += (tgt.x - cur.x) * 0.09
            cur.y += (tgt.y - cur.y) * 0.09
            core.setParameterValueById('ParamEyeBallX', cur.x)
            core.setParameterValueById('ParamEyeBallY', cur.y)
            core.setParameterValueById('ParamAngleX', cur.x * 22)
            core.setParameterValueById('ParamAngleY', cur.y * 18)
          }
          rafId = requestAnimationFrame(tickGaze)
        }
        tickGaze()

        idleTimer = window.setInterval(() => {
          gazeTargetRef.current = {
            x: (Math.random() - 0.5) * 0.68,
            y: (Math.random() - 0.5) * 0.4,
          }
        }, 4000)

        setModelStatus('ready')
      } catch {
        if (!cancelled) setModelStatus('fallback')
      }
    }

    void init()

    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      window.clearInterval(idleTimer)
      resizeObserver?.disconnect()
      if (modelRef.current) {
        try {
          modelRef.current.destroy()
        } catch {
          // ignore
        }
        modelRef.current = null
      }
      if (pixiApp) {
        try {
          pixiApp.destroy(true, true)
        } catch {
          // ignore
        }
      }
    }
  }, [live2dEnabled, collapsed, vitals.weightKg])

  useEffect(() => {
    const model = modelRef.current
    if (!model) return
    const meta = getExpressionMeta(activeExpression)
    try {
      if (meta.live2dName) model.expression(meta.live2dName)
    } catch {
      // ignore
    }
  }, [activeExpression, modelStatus])

  useEffect(() => {
    if (!isSpeaking) return
    gazeTargetRef.current = { x: 0, y: 0.1 }
  }, [isSpeaking])

  const handlePoke = () => {
    setPokedAnim(true)
    gazeTargetRef.current = { x: (Math.random() - 0.5) * 0.8, y: 0.25 }
    onPoke()
    window.setTimeout(() => setPokedAnim(false), 260)
  }

  const handleFeed = () => {
    setRicePopKey((k) => k + 1)
    onFeedRice()
  }

  return (
    <section
      className={`fish-stage ${collapsed ? 'collapsed' : 'expanded'}`}
      aria-label="Aibo 大肥魚互動舞台"
    >
      {collapsed ? (
        <div className="collapsed-stage-bar">
          <div className="collapsed-left">
            <img
              src="./icons/aibo-icon.png"
              alt={fishName}
              className="collapsed-avatar"
              onClick={handlePoke}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{weightStage.label}</div>
              <div className="brand-sub">
                <span>{vitals.weightKg.toFixed(1)} kg</span>
                <span>·</span>
                <span>🍚 {vitals.riceBowlsToday.toFixed(1)} 碗</span>
                <span>·</span>
                <span>飽 {Math.round(vitals.fullness)}%</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="stage-chip-btn rice" onClick={handleFeed}>
              <Utensils size={13} /> 餵飯
            </button>
            <button
              type="button"
              className="stage-chip-btn"
              onClick={() => setCollapsed(false)}
              aria-label="展開舞台"
            >
              <ChevronDown size={14} /> 展開
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="stage-canvas-wrap">
            {bubbleText && (
              <div className="stage-bubble" role="status">
                {bubbleText}
              </div>
            )}

            {ricePopKey > 0 && (
              <div key={ricePopKey} className="floating-rice-pop">
                +1 碗白飯 🍚
              </div>
            )}

            <div className="stage-top-controls">
              <button
                type="button"
                className="stage-chip-btn rice"
                onClick={handleFeed}
                title="餵一碗白飯"
              >
                <Utensils size={12} /> 餵白飯
              </button>
              <button
                type="button"
                className="stage-chip-btn"
                onClick={onToggleLive2d}
                title="切換 Live2D / 輕量頭像"
              >
                <Sparkles size={12} /> {live2dEnabled ? 'Live2D' : '輕量圖'}
              </button>
              <button
                type="button"
                className="stage-chip-btn"
                onClick={() => setCollapsed(true)}
                aria-label="收合舞台"
              >
                <ChevronUp size={13} /> 收合
              </button>
            </div>

            {live2dEnabled && modelStatus !== 'fallback' ? (
              <div
                ref={hostRef}
                className="stage-canvas-host"
                onClick={handlePoke}
                title="點一下戳戳大肥魚！"
              />
            ) : (
              <div className="stage-fallback" onClick={handlePoke} title="點一下戳戳大肥魚！">
                <img
                  src="./icons/aibo-icon.png"
                  alt={fishName}
                  className={`stage-fallback-avatar ${pokedAnim ? 'poked' : ''}`}
                  style={{
                    transform: pokedAnim
                      ? 'scale(1.12, 0.92)'
                      : `scaleX(${weightStage.scaleFactor})`,
                  }}
                />
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  戳一下 {fishName} 互動
                </span>
              </div>
            )}

            <div className="stage-vitals-strip">
              <div className="vitals-badges">
                <span className="vital-tag whale">🐋 {weightStage.label}</span>
                <span className="vital-tag mono">{vitals.weightKg.toFixed(1)} kg</span>
                <span className="vital-tag rice mono">
                  🍚 今日 {vitals.riceBowlsToday.toFixed(1)} 碗
                </span>
              </div>
              <span className="vital-tag mono" style={{ color: 'var(--ink-secondary)' }}>
                飽 {Math.round(vitals.fullness)}%
              </span>
            </div>
          </div>

          <div className="stage-expr-row" aria-label="快速切換 Live2D 表情">
            {EXPRESSIONS.map((expr) => (
              <button
                key={expr.id}
                type="button"
                className={`expr-pill ${activeExpression === expr.id ? 'active' : ''}`}
                onClick={() => onSelectExpression(expr.id)}
                title={expr.hint}
              >
                {expr.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
