import {
  Brain,
  ChevronDown,
  ChevronUp,
  Droplets,
  Gamepad2,
  Heart,
  MessageCircle,
  Moon,
  Settings,
  Smile,
  Sparkles,
  Sun,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { EXPRESSIONS, getExpressionMeta } from '../config/expressions'
import { getWeightStage } from '../services/fishEngine'
import { getHydrationPercent, mlToCups } from '../services/hydrationService'
import { hapticFeed, hapticPet, hapticTap } from '../services/nativeBridge'
import { subscribeLipSync } from '../services/ttsService'
import { resolveActiveAccessory } from '../services/weatherService'
import type { ExpressionId, FishVitals, HydrationState, WeatherState } from '../types/fish'

export type StageMode = 'hero' | 'compact' | 'collapsed'

interface TapParticle {
  id: number
  emoji: string
  x: number
  y: number
  dx: number
  dy: number
}

interface LatestAssistantPreview {
  content: string
  innerOs?: string
  isStreaming?: boolean
}

interface FishStageProps {
  fishName: string
  live2dEnabled: boolean
  activeExpression: ExpressionId
  vitals: FishVitals
  weather?: WeatherState
  hydration?: HydrationState
  waterCheersKey?: number
  pomodoroLabel?: string
  pomodoroRunning?: boolean
  ttsEnabled?: boolean
  ttsSpeaking?: boolean
  bubbleText: string
  latestAssistantMessage?: LatestAssistantPreview | null
  isSpeaking: boolean
  paused?: boolean
  isDark?: boolean
  isConnected?: boolean
  stageMode: StageMode
  currentActivityLabel?: string
  onOpenLifeSchedule?: () => void
  onOpenWeather?: () => void
  onOpenHydration?: () => void
  onOpenPomodoro?: () => void
  onSpeakText?: (text: string) => void
  onStopSpeech?: () => void
  onOpenMiniGame?: () => void
  onOpenChatDrawer?: () => void
  onOpenSettings?: () => void
  onToggleTheme?: () => void
  onChangeStageMode: (mode: StageMode) => void
  onClearBubble: () => void
  onSelectExpression: (expr: ExpressionId) => void
  onToggleLive2d: () => void
  onPoke: () => void
  onPet: () => void
  onFeedRice: () => void
}

interface PixiGlobal {
  Application: new (opts: Record<string, unknown>) => {
    view: HTMLCanvasElement
    stage: { addChild: (child: unknown) => void }
    renderer: { resize: (w: number, h: number) => void }
    ticker?: { maxFPS: number; stop: () => void; start: () => void }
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

function computePlumpX(weightKg: number): number {
  return 1 + Math.min(0.1, Math.max(0, (weightKg - 38) * 0.0024))
}

function getBackdropTimeKey(): 'day' | 'sunset' | 'night' {
  const h = new Date().getHours()
  if (h >= 16 && h < 19) return 'sunset'
  if (h >= 21 || h < 5) return 'night'
  return 'day'
}

export function FishStage({
  fishName,
  live2dEnabled,
  activeExpression,
  vitals,
  weather,
  hydration,
  waterCheersKey = 0,
  pomodoroLabel,
  pomodoroRunning = false,
  ttsEnabled = true,
  ttsSpeaking = false,
  bubbleText,
  latestAssistantMessage,
  isSpeaking,
  paused = false,
  isDark = false,
  isConnected = false,
  stageMode,
  currentActivityLabel,
  onOpenLifeSchedule,
  onOpenWeather,
  onOpenHydration,
  onOpenPomodoro,
  onSpeakText,
  onStopSpeech,
  onOpenMiniGame,
  onOpenChatDrawer,
  onOpenSettings,
  onToggleTheme,
  onChangeStageMode,
  onClearBubble,
  onSelectExpression,
  onToggleLive2d,
  onPoke,
  onPet,
  onFeedRice,
}: FishStageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef<Live2DModelInstance | null>(null)
  const pixiAppRef = useRef<InstanceType<PixiGlobal['Application']> | null>(null)
  const baseScaleRef = useRef<number>(0)
  const weightKgRef = useRef<number>(vitals.weightKg)
  const pausedRef = useRef<boolean>(paused)
  const gazeTargetRef = useRef({ x: 0, y: 0 })
  const gazeCurrentRef = useRef({ x: 0, y: 0 })
  const mouthTargetRef = useRef<number>(0)
  const mouthCurrentRef = useRef<number>(0)
  const longPressTimerRef = useRef<number | null>(null)
  const didLongPressRef = useRef(false)
  const particleIdRef = useRef(1)

  const [modelStatus, setModelStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const [jellyAnim, setJellyAnim] = useState(false)
  const [ricePopKey, setRicePopKey] = useState(0)
  const [particles, setParticles] = useState<TapParticle[]>([])
  const [showExprTray, setShowExprTray] = useState(false)
  const [vnOsOpen, setVnOsOpen] = useState(false)
  const [timeKey] = useState<'day' | 'sunset' | 'night'>(() => getBackdropTimeKey())

  const weightStage = getWeightStage(vitals.weightKg)
  const collapsed = stageMode === 'collapsed'

  // Subscribe to real-time TTS Lip-Sync envelope so Live2D ParamMouthOpenY follows speech
  useEffect(() => {
    return subscribeLipSync((mouthOpen) => {
      mouthTargetRef.current = mouthOpen
    })
  }, [])

  useEffect(() => {
    pausedRef.current = paused
    const ticker = pixiAppRef.current?.ticker
    if (!ticker) return
    if (paused || document.hidden) {
      ticker.stop()
    } else {
      ticker.start()
    }
  }, [paused, modelStatus])

  useEffect(() => {
    weightKgRef.current = vitals.weightKg
    const model = modelRef.current
    const baseScale = baseScaleRef.current
    if (!model || baseScale <= 0) return
    model.scale.set(baseScale * computePlumpX(vitals.weightKg), baseScale)
  }, [vitals.weightKg, modelStatus])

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

    const handleVisibility = () => {
      if (!pixiApp?.ticker) return
      if (document.hidden || pausedRef.current) {
        pixiApp.ticker.stop()
      } else {
        pixiApp.ticker.start()
      }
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
        const height = Math.max(140, Math.round(rect.height))

        pixiApp = new PIXI.Application({
          autoStart: true,
          backgroundAlpha: 0,
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
          width,
          height,
        })
        pixiAppRef.current = pixiApp
        if (pixiApp.ticker) {
          pixiApp.ticker.maxFPS = 30
          if (pausedRef.current || document.hidden) {
            pixiApp.ticker.stop()
          }
        }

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

          const isCompact = h < 230
          const isTallHome = h >= 360
          const scaleByH = (h * (isCompact ? 1.72 : isTallHome ? 1.02 : 1.18)) / baseH
          const scaleByW = (w * (isTallHome ? 1.28 : 0.96)) / baseW
          const scale = Math.max(0.05, Math.min(scaleByH, scaleByW))
          baseScaleRef.current = scale

          const plumpX = computePlumpX(weightKgRef.current)
          modelRef.current.scale.set(scale * plumpX, scale)
          modelRef.current.x = w * 0.5
          modelRef.current.y = isCompact ? h * 0.74 : isTallHome ? h * 0.49 : h * 0.58
        }

        fitModel()
        resizeObserver = new ResizeObserver(fitModel)
        resizeObserver.observe(host)
        document.addEventListener('visibilitychange', handleVisibility)

        const tickGaze = () => {
          if (cancelled) return
          if (!document.hidden && !pausedRef.current) {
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

              const mTarget = mouthTargetRef.current
              let mCur = mouthCurrentRef.current
              if (mTarget > 0.005 || mCur > 0.005) {
                mCur += (mTarget - mCur) * 0.34
                if (mTarget <= 0.005 && mCur < 0.01) mCur = 0
                mouthCurrentRef.current = mCur
                core.setParameterValueById('ParamMouthOpenY', mCur)
              }
            }
          }
          rafId = requestAnimationFrame(tickGaze)
        }
        tickGaze()

        idleTimer = window.setInterval(() => {
          if (document.hidden || pausedRef.current) return
          gazeTargetRef.current = {
            x: (Math.random() - 0.5) * 0.7,
            y: (Math.random() - 0.5) * 0.4,
          }
        }, 3800)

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
      document.removeEventListener('visibilitychange', handleVisibility)
      resizeObserver?.disconnect()
      baseScaleRef.current = 0
      pixiAppRef.current = null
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
  }, [live2dEnabled, collapsed])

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

  const spawnParticles = (emojis: string[], clientX?: number, clientY?: number) => {
    const rect = stageWrapRef.current?.getBoundingClientRect()
    const baseX = rect && clientX ? clientX - rect.left : (rect?.width ?? 300) * 0.5
    const baseY = rect && clientY ? clientY - rect.top : (rect?.height ?? 220) * 0.45

    const created: TapParticle[] = emojis.map((emoji) => ({
      id: particleIdRef.current++,
      emoji,
      x: baseX + (Math.random() - 0.5) * 28,
      y: baseY + (Math.random() - 0.5) * 16,
      dx: (Math.random() - 0.5) * 86,
      dy: -(42 + Math.random() * 56),
    }))

    setParticles((prev) => [...prev.slice(-10), ...created])
    window.setTimeout(() => {
      const ids = new Set(created.map((p) => p.id))
      setParticles((prev) => prev.filter((p) => !ids.has(p.id)))
    }, 920)
  }

  const triggerJelly = () => {
    setJellyAnim(false)
    window.requestAnimationFrame(() => setJellyAnim(true))
    window.setTimeout(() => setJellyAnim(false), 450)
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    didLongPressRef.current = false
    const x = e.clientX
    const y = e.clientY
    longPressTimerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true
      void hapticPet()
      triggerJelly()
      spawnParticles(['💗', '🌸', '✨', '💗'], x, y)
      gazeTargetRef.current = { x: 0, y: 0.25 }
      onPet()
    }, 440)
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    if (didLongPressRef.current) return

    void hapticTap()
    triggerJelly()
    spawnParticles(['🫧', '💢', '✨'], e.clientX, e.clientY)
    gazeTargetRef.current = { x: (Math.random() - 0.5) * 0.8, y: 0.2 }
    onPoke()
  }

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  const handleFeed = () => {
    void hapticFeed()
    setRicePopKey((k) => k + 1)
    triggerJelly()
    spawnParticles(['🍚', '✨', '🫧'])
    onFeedRice()
  }

  const handlePetAction = () => {
    void hapticPet()
    triggerJelly()
    spawnParticles(['💗', '🌸', '✨', '💗'])
    gazeTargetRef.current = { x: 0, y: 0.25 }
    onPet()
  }

  const isHero = stageMode === 'hero'
  const fullnessPct = Math.max(0, Math.min(100, Math.round(vitals.fullness)))
  const moodPct = Math.max(0, Math.min(100, Math.round((vitals.mood + 1) * 50)))

  const vnSpokenText = bubbleText
    ? bubbleText
    : latestAssistantMessage?.content?.trim()
      ? latestAssistantMessage.content.trim()
      : latestAssistantMessage?.isStreaming
        ? ''
        : '唔…盯著本鯨看幹嘛？按下面餵我吃白飯、摸摸頭，或點「聊天」跟我說話啦！'

  const vnInnerOs = !bubbleText ? latestAssistantMessage?.innerOs?.trim() : undefined

  return (
    <section
      className={`fish-stage ${stageMode}`}
      data-time={timeKey}
      aria-label="Aibo 大肥魚互動舞台"
    >
      <div className="aquarium-fx" aria-hidden="true">
        <div className="aq-glow" />
        {isHero && <div className="aq-rays" />}
        <span className="aq-bubble b1" />
        <span className="aq-bubble b2" />
        <span className="aq-bubble b3" />
        <span className="aq-bubble b4" />
        <span className="aq-bubble b5" />
        {isHero && (
          <svg
            className="aq-scenery"
            viewBox="0 0 420 150"
            preserveAspectRatio="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Soft sunlit ocean hills / seabed */}
            <path
              d="M0 118 Q90 88 188 106 T420 98 L420 150 L0 150 Z"
              fill="currentColor"
              fillOpacity="0.16"
            />
            <path
              d="M0 130 Q125 106 245 122 T420 114 L420 150 L0 150 Z"
              fill="currentColor"
              fillOpacity="0.24"
            />
            {/* Swaying sea kelp left */}
            <path
              className="aq-kelp"
              d="M36 146 C26 122 44 102 32 76 C27 64 38 52 34 40"
              stroke="#38bdf8"
              strokeOpacity="0.42"
              strokeWidth="7"
              strokeLinecap="round"
              fill="none"
            />
            <path
              className="aq-kelp slow"
              d="M58 148 C66 126 50 110 60 88"
              stroke="#2dd4bf"
              strokeOpacity="0.38"
              strokeWidth="5.5"
              strokeLinecap="round"
              fill="none"
            />
            {/* Coral branch right */}
            <path
              className="aq-kelp slow"
              d="M376 146 C384 122 366 102 378 78 M375 110 C364 102 356 96 352 88 M376 96 C388 90 394 84 398 74"
              stroke="#fb7185"
              strokeOpacity="0.34"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
            />
            {/* Cute seabed pebbles & shell */}
            <ellipse cx="96" cy="136" rx="14" ry="5" fill="#ffffff" fillOpacity="0.24" />
            <ellipse cx="322" cy="138" rx="18" ry="5.5" fill="#ffffff" fillOpacity="0.2" />
            <circle cx="116" cy="134" r="3.5" fill="#fef08a" fillOpacity="0.45" />
          </svg>
        )}
      </div>

      {collapsed ? (
        <div className="collapsed-stage-bar">
          <div className="collapsed-left">
            <img
              src="./icons/aibo-icon.png"
              alt={fishName}
              className="collapsed-avatar"
              onClick={() => {
                void hapticTap()
                onPoke()
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>
                Lv.{weightStage.level} {weightStage.label}
              </div>
              <div className="brand-sub">
                <span>{vitals.weightKg.toFixed(1)} kg</span>
                <span>·</span>
                <span>🍚 {vitals.riceBowlsToday.toFixed(1)} 碗</span>
                <span>·</span>
                <span>飽 {fullnessPct}%</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="game-chip-btn rice" onClick={handleFeed}>
              <Utensils size={12} /> 餵飯
            </button>
            <button
              type="button"
              className="game-chip-btn"
              onClick={() => onChangeStageMode('hero')}
              aria-label="展開舞台"
            >
              <ChevronDown size={14} /> 展開
            </button>
          </div>
        </div>
      ) : (
        <>
          {(() => {
            const activeAccessory = resolveActiveAccessory(weather)
            const cond = weather?.current?.condition
            const showRain =
              cond === 'rainy' || cond === 'storm' || weather?.accessoryMode === 'umbrella'
            const showSun =
              (cond === 'sunny' && weather?.current?.isDay) ||
              weather?.accessoryMode === 'sunglasses'
            const showSnow = cond === 'snowy'

            return (
              <div
                ref={stageWrapRef}
                className={`stage-canvas-wrap ${showRain ? 'wx-rainy' : ''} ${
                  isHero ? 'stage-hero' : 'stage-compact'
                }`}
              >
                {/* Real Weather Atmosphere Layer (pointer-events: none) */}
                {showRain && (
                  <div className="wx-rain-layer" aria-hidden="true">
                    {Array.from({ length: 18 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="wx-raindrop"
                        style={{
                          left: `${(idx * 17 + 5) % 98}%`,
                          animationDelay: `${(idx % 6) * 0.22}s`,
                          animationDuration: `${0.75 + (idx % 4) * 0.16}s`,
                        }}
                      />
                    ))}
                  </div>
                )}

                {showSun && <div className="wx-sunbeam-layer" aria-hidden="true" />}

                {showSnow && (
                  <div className="wx-snow-layer" aria-hidden="true">
                    {Array.from({ length: 12 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="wx-snowflake"
                        style={{
                          left: `${(idx * 19 + 4) % 94}%`,
                          animationDelay: `${(idx % 5) * 0.45}s`,
                        }}
                      >
                        ❄
                      </span>
                    ))}
                  </div>
                )}

                {/* Top-Left HUD: Full RPG Pet HUD in Hero mode, Compact Rank/Bubble in Compact mode */}
                {isHero ? (
                  <div className="stage-left-hud hero-hud">
                    <div className="pet-rpg-hud">
                      <div className="pet-hud-header">
                        <span className="rank-lv-badge">Lv.{weightStage.level}</span>
                        <span className="pet-hud-name">{fishName}</span>
                        <span className="pet-hud-weight">{vitals.weightKg.toFixed(1)}kg</span>
                      </div>
                      <div className="pet-bars-grid">
                        <div className="pet-meter" title={`飽食度 ${fullnessPct}%`}>
                          <span className="pet-meter-icon">🍚</span>
                          <div className="pet-meter-track">
                            <div
                              className="pet-meter-fill fullness"
                              style={{ width: `${fullnessPct}%` }}
                            />
                          </div>
                          <span className="pet-meter-num">{fullnessPct}</span>
                        </div>
                        <div className="pet-meter" title={`心情值 ${moodPct}%`}>
                          <span className="pet-meter-icon">💗</span>
                          <div className="pet-meter-track">
                            <div className="pet-meter-fill mood" style={{ width: `${moodPct}%` }} />
                          </div>
                          <span className="pet-meter-num">{moodPct}</span>
                        </div>
                      </div>
                    </div>

                    <div className="stage-mini-pills-row">
                      {onOpenWeather && (
                        <button
                          type="button"
                          className="weather-stage-pill"
                          onClick={onOpenWeather}
                          title="查看即時天氣與切換透明雨傘／墨鏡"
                        >
                          {weather?.current ? (
                            <>
                              <span>{weather.current.emoji}</span>
                              <span>
                                {weather.current.city} {weather.current.temperatureC}°C
                              </span>
                              {activeAccessory === 'umbrella' && <span>☂️</span>}
                              {activeAccessory === 'sunglasses' && <span>🕶️</span>}
                            </>
                          ) : (
                            <span>🌦️ 天氣</span>
                          )}
                        </button>
                      )}

                      {onOpenHydration && (
                        <button
                          type="button"
                          className="water-stage-pill"
                          onClick={onOpenHydration}
                          title="水波紋喝水計數器：喝一口跟大肥魚吐泡泡乾杯！"
                        >
                          <span
                            className="water-pill-fill"
                            style={{ width: `${getHydrationPercent(hydration)}%` }}
                            aria-hidden="true"
                          />
                          <span className="water-pill-content">
                            💧{' '}
                            {hydration
                              ? `${mlToCups(hydration.todayMl)}/${mlToCups(hydration.goalMl)}杯`
                              : '喝水'}
                          </span>
                        </button>
                      )}

                      {onOpenPomodoro && (
                        <button
                          type="button"
                          className={`pomo-stage-pill ${pomodoroRunning ? 'running' : ''}`}
                          onClick={onOpenPomodoro}
                          title="番茄鐘專注陪伴模式：讓大肥魚陪你一起專注！"
                        >
                          <span>🍅 {pomodoroLabel || '專注'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : bubbleText ? (
                  <div className="stage-bubble" role="status">
                    {bubbleText}
                  </div>
                ) : (
                  <div className="stage-left-hud">
                    <div className="stage-rank-hud">
                      <div className="rank-top-line">
                        <span className="rank-lv-badge">Lv.{weightStage.level}</span>
                        <span>{weightStage.label}</span>
                      </div>
                      <div className="rank-bar-track">
                        <div
                          className="rank-bar-fill"
                          style={{ width: `${weightStage.progressPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="stage-mini-pills-row">
                      {onOpenWeather && (
                        <button
                          type="button"
                          className="weather-stage-pill"
                          onClick={onOpenWeather}
                          title="查看即時天氣與切換透明雨傘／墨鏡"
                        >
                          {weather?.current ? (
                            <>
                              <span>{weather.current.emoji}</span>
                              <span>
                                {weather.current.city} {weather.current.temperatureC}°C
                              </span>
                              {activeAccessory === 'umbrella' && <span>☂️</span>}
                              {activeAccessory === 'sunglasses' && <span>🕶️</span>}
                            </>
                          ) : (
                            <span>🌦️ 天氣</span>
                          )}
                        </button>
                      )}

                      {onOpenHydration && (
                        <button
                          type="button"
                          className="water-stage-pill"
                          onClick={onOpenHydration}
                          title="水波紋喝水計數器：喝一口跟大肥魚吐泡泡乾杯！"
                        >
                          <span
                            className="water-pill-fill"
                            style={{ width: `${getHydrationPercent(hydration)}%` }}
                            aria-hidden="true"
                          />
                          <span className="water-pill-content">
                            💧{' '}
                            {hydration
                              ? `${mlToCups(hydration.todayMl)}/${mlToCups(hydration.goalMl)}杯`
                              : '喝水'}
                          </span>
                        </button>
                      )}

                      {onOpenPomodoro && (
                        <button
                          type="button"
                          className={`pomo-stage-pill ${pomodoroRunning ? 'running' : ''}`}
                          onClick={onOpenPomodoro}
                          title="番茄鐘專注陪伴模式：讓大肥魚陪你一起專注！"
                        >
                          <span>🍅 {pomodoroLabel || '專注'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {waterCheersKey > 0 && (
                  <div
                    key={`cheers_${waterCheersKey}`}
                    className="stage-cheers-bubbles"
                    aria-hidden="true"
                  >
                    <span style={{ left: '22%', animationDelay: '0s' }}>🫧</span>
                    <span style={{ left: '38%', animationDelay: '0.08s' }}>💧</span>
                    <span style={{ left: '52%', animationDelay: '0.14s' }}>🫧</span>
                    <span style={{ left: '66%', animationDelay: '0.2s' }}>✨</span>
                    <span style={{ left: '78%', animationDelay: '0.26s' }}>🫧</span>
                  </div>
                )}

                {ricePopKey > 0 && (
                  <>
                    <div key={`arc_${ricePopKey}`} className="rice-throw-arc">
                      🍚
                    </div>
                    <div key={`pop_${ricePopKey}`} className="floating-rice-pop">
                      +1 碗白飯 🍚
                    </div>
                  </>
                )}

                {particles.map((p) => (
                  <span
                    key={p.id}
                    className="tap-particle"
                    style={
                      {
                        left: `${p.x}px`,
                        top: `${p.y}px`,
                        '--dx': `${p.dx}px`,
                        '--dy': `${p.dy}px`,
                      } as React.CSSProperties
                    }
                  >
                    {p.emoji}
                  </span>
                ))}

                {/* Top-Right Controls: Floating Round Game Icon Rail in Hero, Compact chips in Compact */}
                {isHero ? (
                  <div className="pet-icon-rail">
                    {onOpenSettings && (
                      <button
                        type="button"
                        className="pet-round-btn"
                        onClick={onOpenSettings}
                        aria-label="開啟設定"
                        title="API 與寵物設定"
                      >
                        <Settings size={17} />
                        <span className={`pet-round-dot ${isConnected ? 'connected' : ''}`} />
                      </button>
                    )}
                    {onToggleTheme && (
                      <button
                        type="button"
                        className="pet-round-btn"
                        onClick={onToggleTheme}
                        aria-label="切換深淺主題"
                        title="切換日夜水族箱主題"
                      >
                        {isDark ? <Sun size={17} /> : <Moon size={17} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`pet-round-btn ${showExprTray ? 'active' : ''}`}
                      onClick={() => setShowExprTray((v) => !v)}
                      aria-label="切換大肥魚表情"
                      title="切換 Live2D 表情"
                    >
                      <Smile size={17} />
                    </button>
                    <button
                      type="button"
                      className={`pet-round-btn ${live2dEnabled ? 'active-soft' : ''}`}
                      onClick={onToggleLive2d}
                      aria-label="切換 Live2D / 輕量頭像"
                      title={live2dEnabled ? '目前：Live2D 動態立繪' : '目前：輕量圓頭像'}
                    >
                      <Sparkles size={17} />
                    </button>
                  </div>
                ) : (
                  <div className="stage-top-controls">
                    <button
                      type="button"
                      className="game-chip-btn rice"
                      onClick={handleFeed}
                      title="投餵一碗白飯"
                    >
                      <Utensils size={12} /> 餵白飯
                    </button>
                    <button
                      type="button"
                      className="game-chip-btn"
                      onClick={onToggleLive2d}
                      title="切換 Live2D / 輕量頭像"
                    >
                      <Sparkles size={12} /> {live2dEnabled ? 'Live2D' : '輕量圖'}
                    </button>
                    <button
                      type="button"
                      className="game-chip-btn"
                      onClick={() => onChangeStageMode('collapsed')}
                      aria-label="收合舞台"
                    >
                      <ChevronUp size={13} /> 收合
                    </button>
                  </div>
                )}

                {isHero && showExprTray && (
                  <div className="pet-expr-popover" role="region" aria-label="快速切換表情">
                    {EXPRESSIONS.map((expr) => (
                      <button
                        key={expr.id}
                        type="button"
                        className={`expr-pill ${activeExpression === expr.id ? 'active' : ''}`}
                        onClick={() => {
                          onSelectExpression(expr.id)
                          void hapticTap()
                        }}
                        title={expr.hint}
                      >
                        {expr.label}
                      </button>
                    ))}
                  </div>
                )}

                {live2dEnabled && modelStatus !== 'fallback' ? (
                  <div
                    ref={hostRef}
                    className={`stage-canvas-host ${jellyAnim ? 'jelly' : ''}`}
                    onPointerDown={handlePointerDown}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    title="短按戳戳・長按摸頭！"
                  />
                ) : (
                  <div
                    className="stage-fallback"
                    onPointerDown={handlePointerDown}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                  >
                    <img
                      src="./icons/aibo-icon.png"
                      alt={fishName}
                      className={`stage-fallback-avatar ${jellyAnim ? 'jelly' : ''}`}
                      style={{
                        transform: jellyAnim ? undefined : `scaleX(${weightStage.scaleFactor})`,
                      }}
                    />
                  </div>
                )}

                {/* Translucent Clear Japanese Umbrella Accessory */}
                {activeAccessory === 'umbrella' && (
                  <div className="wx-accessory-umbrella" aria-hidden="true">
                    <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <defs>
                        <linearGradient id="clearDome" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
                          <stop offset="48%" stopColor="#bae6fd" stopOpacity="0.44" />
                          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.34" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M90 12 L90 24"
                        stroke="#e2e8f0"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                      />
                      <path
                        d="M18 82 C22 36 52 20 90 20 C128 20 158 36 162 82 C142 74 126 75 112 83 C98 74 82 74 68 83 C54 75 38 74 18 82 Z"
                        fill="url(#clearDome)"
                        stroke="#e0f2fe"
                        strokeWidth="2.4"
                      />
                      <path
                        d="M90 21 C74 36 68 58 68 82"
                        stroke="#ffffff"
                        strokeOpacity="0.65"
                        strokeWidth="1.6"
                      />
                      <path
                        d="M90 21 C106 36 112 58 112 82"
                        stroke="#ffffff"
                        strokeOpacity="0.65"
                        strokeWidth="1.6"
                      />
                      <path
                        d="M44 50 C52 36 66 29 79 27"
                        stroke="#ffffff"
                        strokeOpacity="0.82"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                      <circle cx="48" cy="64" r="2.6" fill="#ffffff" fillOpacity="0.88" />
                      <circle cx="132" cy="58" r="2.3" fill="#ffffff" fillOpacity="0.82" />
                      <circle cx="118" cy="44" r="1.9" fill="#e0f2fe" fillOpacity="0.9" />
                      <path
                        d="M90 79 L90 124 C90 136 105 136 105 125"
                        stroke="#f8fafc"
                        strokeWidth="3.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                )}

                {/* Cool Anime Sunglasses Accessory */}
                {activeAccessory === 'sunglasses' && (
                  <div className="wx-accessory-sunglasses" aria-hidden="true">
                    <svg viewBox="0 0 140 54" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <defs>
                        <linearGradient id="lensGrad" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#0f172a" />
                          <stop offset="55%" stopColor="#1e3a8a" />
                          <stop offset="100%" stopColor="#0284c7" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M60 22 Q70 16 80 22"
                        stroke="#38bdf8"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                      <rect
                        x="10"
                        y="10"
                        width="52"
                        height="34"
                        rx="14"
                        fill="url(#lensGrad)"
                        stroke="#7dd3fc"
                        strokeWidth="3.2"
                      />
                      <rect
                        x="78"
                        y="10"
                        width="52"
                        height="34"
                        rx="14"
                        fill="url(#lensGrad)"
                        stroke="#7dd3fc"
                        strokeWidth="3.2"
                      />
                      <path
                        d="M22 36 L38 16"
                        stroke="#ffffff"
                        strokeOpacity="0.68"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M32 36 L44 21"
                        stroke="#ffffff"
                        strokeOpacity="0.4"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M90 36 L106 16"
                        stroke="#ffffff"
                        strokeOpacity="0.68"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M100 36 L112 21"
                        stroke="#ffffff"
                        strokeOpacity="0.4"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M126 6 L128 12 L134 14 L128 16 L126 22 L124 16 L118 14 L124 12 Z"
                        fill="#fef08a"
                      />
                    </svg>
                  </div>
                )}

                {/* Bottom Overlay: Visual Novel Dialogue + Tamagotchi 5-Button Care Dock in Hero Mode */}
                {isHero ? (
                  <div className="pet-bottom-overlay">
                    <div className="pet-live-row">
                      {currentActivityLabel ? (
                        <button
                          type="button"
                          className="pet-live-pill"
                          onClick={onOpenLifeSchedule}
                          title="查看大肥魚今日自主行程表"
                        >
                          <span className="life-live-dot" />
                          <span>正在：{currentActivityLabel} ▸</span>
                        </button>
                      ) : (
                        <div className="pet-live-pill passive">👆 輕戳互動 · 長按摸頭 💗</div>
                      )}
                      <span className="pet-rice-pill">
                        🍚 今日 {vitals.riceBowlsToday.toFixed(1)} 碗
                      </span>
                    </div>

                    <div className={`pet-vn-card ${bubbleText ? 'is-reaction' : ''}`}>
                      <div className="pet-vn-head">
                        <span className="pet-vn-nameplate">
                          🐋 {fishName}
                          <small>{weightStage.label}</small>
                        </span>
                        <div className="pet-vn-head-actions">
                          {ttsEnabled && vnSpokenText && onSpeakText && (
                            <button
                              type="button"
                              className={`pet-vn-tts-btn ${ttsSpeaking ? 'speaking' : ''}`}
                              onClick={() => {
                                if (ttsSpeaking) {
                                  onStopSpeech?.()
                                } else {
                                  onSpeakText(vnSpokenText)
                                }
                              }}
                              title={ttsSpeaking ? '停止語音朗讀' : '讓大肥魚開口唸出來'}
                            >
                              {ttsSpeaking ? <VolumeX size={11} /> : <Volume2 size={11} />}
                              {ttsSpeaking ? '停止' : '朗讀'}
                            </button>
                          )}
                          {vnInnerOs && (
                            <button
                              type="button"
                              className={`pet-vn-os-btn ${vnOsOpen ? 'open' : ''}`}
                              onClick={() => setVnOsOpen((v) => !v)}
                            >
                              <Brain size={11} />
                              {vnOsOpen ? '收起 OS' : '偷看 OS'}
                            </button>
                          )}
                          {onOpenChatDrawer && (
                            <button
                              type="button"
                              className="pet-vn-chat-btn"
                              onClick={onOpenChatDrawer}
                            >
                              完整對話 ▸
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className="pet-vn-text"
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenChatDrawer?.()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onOpenChatDrawer?.()
                          }
                        }}
                      >
                        {vnSpokenText ? (
                          <span>{vnSpokenText}</span>
                        ) : (
                          <span className="typing-dots">
                            <span />
                            <span />
                            <span />
                          </span>
                        )}
                      </div>

                      {vnInnerOs && vnOsOpen && (
                        <div className="pet-vn-os-body">💭 內心戲：{vnInnerOs}</div>
                      )}
                    </div>

                    <div className="pet-care-dock" role="toolbar" aria-label="寵物照護互動按鈕">
                      <button type="button" className="care-btn rice" onClick={handleFeed}>
                        <span className="care-btn-icon">
                          <Utensils size={18} />
                        </span>
                        <span>餵白飯</span>
                      </button>

                      <button type="button" className="care-btn heart" onClick={handlePetAction}>
                        <span className="care-btn-icon">
                          <Heart size={18} />
                        </span>
                        <span>摸摸頭</span>
                      </button>

                      <button
                        type="button"
                        className="care-btn water"
                        onClick={() => onOpenHydration?.()}
                      >
                        <span className="care-btn-icon">
                          <Droplets size={18} />
                        </span>
                        <span>喝水</span>
                      </button>

                      <button
                        type="button"
                        className="care-btn game"
                        onClick={() => onOpenMiniGame?.()}
                      >
                        <span className="care-btn-icon">
                          <Gamepad2 size={18} />
                        </span>
                        <span>小遊戲</span>
                      </button>

                      <button
                        type="button"
                        className="care-btn chat"
                        onClick={() => onOpenChatDrawer?.()}
                      >
                        <span className="care-btn-icon">
                          <MessageCircle size={18} />
                        </span>
                        <span>聊天</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="stage-vitals-strip">
                    <div className="vitals-badges">
                      <span className="vital-tag mono">{vitals.weightKg.toFixed(1)} kg</span>
                      <span className="vital-tag rice mono">
                        🍚 今日 {vitals.riceBowlsToday.toFixed(1)} 碗
                      </span>
                      <span className="vital-tag pink">♥ {vitals.moodLabel.split('・')[0]}</span>
                    </div>
                    <span className="vital-tag mono" style={{ color: 'var(--whale)' }}>
                      飽 {fullnessPct}%
                    </span>
                  </div>
                )}
              </div>
            )
          })()}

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
