import {
  BookHeart,
  Download,
  Fish,
  FlaskConical,
  Moon,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChatView } from './components/ChatView'
import { FishStage, type StageMode } from './components/FishStage'
import type { PomodoroPhase } from './components/PomodoroModal'
import { getActiveModelId, hasActiveApiKey, PROVIDERS } from './config/providers'
import { useAppUpdater } from './hooks/useAppUpdater'
import { useFishPersistence } from './hooks/useFishPersistence'
import { usePwaInstall } from './hooks/usePwaInstall'
import { generateSingleText, streamFishReply } from './services/aiClient'
import {
  deriveMoodLabel,
  feedTokensAndUpdateVitals,
  getPetReaction,
  getPokeReaction,
  getWeightStage,
} from './services/fishEngine'
import {
  computeSleepScore,
  formatDurationZh,
  getWakeupComment,
  mergeSleepSessions,
  syncHealthConnectSleep,
  writeSleepToHealthConnect,
} from './services/healthConnect'
import {
  getHydrationFishCheers,
  logWaterDrink,
  undoLastWaterDrink,
} from './services/hydrationService'
import {
  completeScheduleBlockNow,
  generateAiDailySchedule,
  getHobbyGameplayBonuses,
  getShortActivityLabel,
  joinScheduleActivity,
  recordRealArtifact,
  recordUserGameResult,
  tickFishLife,
} from './services/lifeEngine'
import { runBackgroundMemoryExtractor } from './services/memoryExtractor'
import { generateFishMoment, replyToMomentComment } from './services/momentsEngine'
import {
  cancelDailyFishNotifications,
  scheduleDailyFishNotifications,
  sendTestFishNotification,
} from './services/nativeBridge'
import { exportNativeOrWebTextFile } from './services/backgroundBridge'
import {
  inferDefaultImportance,
  inferDefaultMemoryTier,
  recallMemoriesForTurn,
  reinforceRecalledMemories,
  toggleMemoryTier,
} from './services/hippocampusMemory'
import {
  formatCountdownMMSS,
  getPomodoroFishComment,
  playPomodoroChime,
  recordPomodoroSession,
} from './services/pomodoroService'
import { buildFishSystemPrompt } from './services/promptBuilder'
import {
  runRealEntertainmentByKind,
  runRealEntertainmentForHobby,
} from './services/realEntertainment'
import {
  createInitialState,
  exportMemoriesToMarkdown,
  getStorageDiagnostics,
  parseImportedBackup,
  serializeBackupForExport,
} from './services/storage'
import {
  isTtsSupported,
  speakFishText,
  stopFishSpeech,
  subscribeLipSync,
} from './services/ttsService'
import { embedText, getAvailableEmbeddingProvider } from './services/vectorMemory'
import {
  fetchPhoneWeather,
  getWeatherFishReminder,
  resolveActiveAccessory,
} from './services/weatherService'
import { formatWishDevPrompt, generateFishWish } from './services/wishEngine'
import type {
  AppPersistedState,
  ArtifactKind,
  ChatImage,
  ChatMessage,
  ExpressionId,
  FeedbackRating,
  FishHobby,
  FishWish,
  HobbyArtifact,
  MemoryCategory,
  NavTab,
  PersonalitySnapshot,
  ScheduleBlock,
  SleepSession,
  WeatherAccessoryMode,
  WishCategory,
  WishStatus,
} from './types/fish'
import { uid } from './utils/id'
import { parseInnerOs } from './utils/innerOs'
import { estimateTokens } from './utils/tokens'

// Code-split secondary tabs and modals so cold-start JS stays lean on mobile
const SleepView = lazy(() =>
  import('./components/SleepView').then((m) => ({ default: m.SleepView }))
)
const LifeScheduleView = lazy(() =>
  import('./components/LifeScheduleView').then((m) => ({ default: m.LifeScheduleView }))
)
const MomentsView = lazy(() =>
  import('./components/MomentsView').then((m) => ({ default: m.MomentsView }))
)
const WishlistView = lazy(() =>
  import('./components/WishlistView').then((m) => ({ default: m.WishlistView }))
)
const MemoryView = lazy(() =>
  import('./components/MemoryView').then((m) => ({ default: m.MemoryView }))
)
const PersonalityLabView = lazy(() =>
  import('./components/PersonalityLabView').then((m) => ({ default: m.PersonalityLabView }))
)
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
)
const FishMiniGameModal = lazy(() =>
  import('./components/FishMiniGameModal').then((m) => ({ default: m.FishMiniGameModal }))
)
const WeatherModal = lazy(() =>
  import('./components/WeatherModal').then((m) => ({ default: m.WeatherModal }))
)
const HydrationModal = lazy(() =>
  import('./components/HydrationModal').then((m) => ({ default: m.HydrationModal }))
)
const PomodoroModal = lazy(() =>
  import('./components/PomodoroModal').then((m) => ({ default: m.PomodoroModal }))
)

async function copyTextWithFallback(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

export default function App() {
  const [state, setState] = useState<AppPersistedState>(() => createInitialState())
  const [activeTab, setActiveTab] = useState<NavTab>('chat')
  const [lifeSubTab, setLifeSubTab] = useState<'schedule' | 'wishes' | 'moments'>('schedule')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [weatherModalOpen, setWeatherModalOpen] = useState(false)
  const [hydrationModalOpen, setHydrationModalOpen] = useState(false)
  const [pomoModalOpen, setPomoModalOpen] = useState(false)
  const [pomoPhase, setPomoPhase] = useState<PomodoroPhase>('idle')
  const [pomoSecondsLeft, setPomoSecondsLeft] = useState(25 * 60)
  const [pomoTotalSeconds, setPomoTotalSeconds] = useState(25 * 60)
  const [pomoTask, setPomoTask] = useState('專心工作')
  const [pomoNote, setPomoNote] = useState('')
  const [ttsSpeaking, setTtsSpeaking] = useState(false)
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)
  const [waterCheersKey, setWaterCheersKey] = useState(0)
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false)
  const [miniGameOpen, setMiniGameOpen] = useState(false)
  const [runningRealKind, setRunningRealKind] = useState<ArtifactKind | null>(null)
  const [runningHobbyId, setRunningHobbyId] = useState<string | null>(null)
  const [isStreaming, setIsStreaming] = useState(false)
  const [isGeneratingMoment, setIsGeneratingMoment] = useState(false)
  const [isReplanningLife, setIsReplanningLife] = useState(false)
  const [isGeneratingWish, setIsGeneratingWish] = useState(false)
  const [isBackfillingVectors, setIsBackfillingVectors] = useState(false)
  const [isSyncingSleep, setIsSyncingSleep] = useState(false)
  const [replyingPostId, setReplyingPostId] = useState<string | null>(null)
  const [stageBubble, setStageBubble] = useState('')
  const [stageMode, setStageMode] = useState<StageMode>('hero')
  const [toast, setToast] = useState('')

  const abortRef = useRef<AbortController | null>(null)
  const stateRef = useRef(state)
  const pomoEndAtRef = useRef<number>(0)
  const pomoTaskRef = useRef<string>(pomoTask)
  const pomoTotalSecondsRef = useRef<number>(pomoTotalSeconds)

  useEffect(() => {
    pomoTaskRef.current = pomoTask
  }, [pomoTask])

  useEffect(() => {
    pomoTotalSecondsRef.current = pomoTotalSeconds
  }, [pomoTotalSeconds])

  // Track global TTS speaking state and active message ID
  useEffect(() => {
    return subscribeLipSync((_mouth, speaking, msgId) => {
      setTtsSpeaking(speaking)
      setSpeakingMessageId(speaking ? msgId : null)
    })
  }, [])

  const showToast = useCallback((text: string) => {
    setToast(text)
  }, [])

  const openSettings = useCallback(() => {
    setSettingsOpen(true)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2800)
    return () => window.clearTimeout(timer)
  }, [toast])

  useFishPersistence({ state, setState, stateRef, isStreaming, showToast })
  const storageStats = useMemo(
    () => (activeTab === 'memory' ? getStorageDiagnostics(state) : null),
    [activeTab, state]
  )
  const { installPrompt, isInstalledPwa, handleTriggerInstall } = usePwaInstall(
    showToast,
    openSettings
  )
  const {
    updateInfo,
    updateBannerDismissed,
    setUpdateBannerDismissed,
    checkingUpdate,
    downloadingUpdate,
    downloadProgress,
    handleCheckUpdate,
    handleInstallUpdate,
  } = useAppUpdater(showToast)

  // Auto-sense live phone weather on boot (if missing or >30min stale) and pop umbrella warning if raining
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cur = stateRef.current.weather?.current
      const manualCity = stateRef.current.weather?.manualCity || ''
      const isFresh = cur && Date.now() - cur.updatedAt < 30 * 60_000
      if (isFresh) return
      void fetchPhoneWeather({ manualCity, preferGps: !manualCity })
        .then((snap) => {
          setState((prev) => ({
            ...prev,
            weather: {
              ...prev.weather,
              current: snap,
            },
          }))
          if (snap.condition === 'rainy' || snap.condition === 'storm' || snap.precipProbPct >= 65) {
            const reminder = getWeatherFishReminder({
              ...stateRef.current.weather,
              current: snap,
            })
            if (reminder) setStageBubble(reminder)
          }
        })
        .catch(() => {
          // silent offline fail
        })
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [])

  const handleRefreshWeatherAuto = useCallback(async () => {
    if (isRefreshingWeather) return
    setIsRefreshingWeather(true)
    try {
      const snap = await fetchPhoneWeather({ preferGps: true })
      const nextWeather = {
        ...stateRef.current.weather,
        manualCity: '',
        current: snap,
      }
      setState((prev) => ({
        ...prev,
        weather: nextWeather,
      }))
      const reminder = getWeatherFishReminder(nextWeather)
      if (reminder) setStageBubble(reminder)
      showToast(`${snap.emoji} 已感應 ${snap.city} 即時天氣：${snap.temperatureC}°C ${snap.conditionLabel}`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '天氣感應失敗')
    } finally {
      setIsRefreshingWeather(false)
    }
  }, [isRefreshingWeather, showToast])

  const handleSelectWeatherCity = useCallback(
    async (city: string) => {
      if (isRefreshingWeather) return
      setIsRefreshingWeather(true)
      try {
        const snap = await fetchPhoneWeather({ manualCity: city, preferGps: false })
        const nextWeather = {
          ...stateRef.current.weather,
          manualCity: snap.city,
          current: snap,
        }
        setState((prev) => ({
          ...prev,
          weather: nextWeather,
        }))
        const reminder = getWeatherFishReminder(nextWeather)
        if (reminder) setStageBubble(reminder)
        showToast(`${snap.emoji} 已切換至 ${snap.city}：${snap.temperatureC}°C ${snap.conditionLabel}`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : '查詢城市天氣失敗')
      } finally {
        setIsRefreshingWeather(false)
      }
    },
    [isRefreshingWeather, showToast]
  )

  const handleChangeAccessoryMode = useCallback(
    (mode: WeatherAccessoryMode) => {
      const nextWeather = {
        ...stateRef.current.weather,
        accessoryMode: mode,
      }
      setState((prev) => ({
        ...prev,
        activeExpression: mode === 'sunglasses' ? '3clever' : mode === 'umbrella' ? '4OAO' : prev.activeExpression,
        weather: nextWeather,
      }))
      const acc = resolveActiveAccessory(nextWeather)
      if (mode === 'umbrella') {
        setStageBubble('☂️ 透明小雨傘打開囉！下雨天有本鯨陪你撐傘就不怕淋濕啦～')
      } else if (mode === 'sunglasses') {
        setStageBubble('🕶️ 墨鏡一戴誰都不愛！這就是深海最酷炫的大肥魚 ✨')
      } else if (mode === 'auto') {
        setStageBubble(
          acc === 'umbrella'
            ? '✨ 已切換自動跟天氣換裝：現在有雨，透明小雨傘自動開啟 ☂️'
            : acc === 'sunglasses'
              ? '✨ 已切換自動跟天氣換裝：太陽好大，酷炫墨鏡自動戴上 🕶️'
              : '✨ 已切換自動跟天氣換裝！下雨時會自動撐傘、出太陽會戴墨鏡喔～'
        )
      }
      showToast(
        mode === 'auto'
          ? '✨ 已設為自動跟隨即時天氣換裝'
          : mode === 'umbrella'
            ? '☂️ 已換上透明小雨傘！'
            : mode === 'sunglasses'
              ? '🕶️ 已戴上酷炫墨鏡！'
              : '🫧 已先卸下配件'
      )
    },
    [showToast]
  )

  const handleLogWater = useCallback(
    (opts: { ml: number; label: string; emoji: string }): string => {
      const snap = stateRef.current
      const res = logWaterDrink(snap.hydration, opts, new Date())
      const cheers = getHydrationFishCheers(res.hydration, opts.ml, res.justHitGoal)
      setState((prev) => ({
        ...prev,
        activeExpression: res.justHitGoal ? '4OAO' : '3clever',
        hydration: res.hydration,
      }))
      setWaterCheersKey((k) => k + 1)
      setStageBubble(cheers)
      if (res.justHitGoal) {
        showToast(`🎉💧 今日喝水達標（${res.hydration.todayMl} ml）！連續 ${res.hydration.streakDays} 天`)
      } else {
        showToast(`🫧 吐泡泡乾杯 +${opts.ml} ml！今日累計 ${res.hydration.todayMl} ml`)
      }
      return cheers
    },
    [showToast]
  )

  const handleUndoWater = useCallback(() => {
    setState((prev) => ({
      ...prev,
      hydration: undoLastWaterDrink(prev.hydration, new Date()),
    }))
    showToast('↩ 已撤回上一杯喝水紀錄')
  }, [showToast])

  const handleChangeWaterGoal = useCallback(
    (goalMl: number) => {
      setState((prev) => ({
        ...prev,
        hydration: {
          ...prev.hydration,
          goalMl,
        },
      }))
      showToast(`💧 每日喝水目標已設為 ${goalMl} ml`)
    },
    [showToast]
  )

  const handleSpeakText = useCallback(
    (text: string, messageId?: string) => {
      const snap = stateRef.current
      if (!snap.settings.ttsEnabled) return
      if (!isTtsSupported()) {
        showToast('此瀏覽器暫不支援語音朗讀，安裝 Android APK 可使用原生語音！')
        return
      }
      void speakFishText(text, {
        rate: snap.settings.ttsRate,
        pitch: snap.settings.ttsPitch,
        messageId,
      }).then((ok) => {
        if (!ok) {
          showToast('暫時無法朗讀語音，請確認裝置已啟用中文語音引擎。')
        }
      })
    },
    [showToast]
  )

  const handleStopSpeech = useCallback(() => {
    stopFishSpeech()
  }, [])

  const completePomodoroFocus = useCallback(
    (completedMinutes: number) => {
      const snap = stateRef.current
      const safeMinutes = Math.max(1, Math.min(120, Math.round(completedMinutes)))
      const res = recordPomodoroSession(
        snap.pomodoro,
        { minutes: safeMinutes, taskLabel: pomoTaskRef.current },
        new Date()
      )
      playPomodoroChime('finish')

      const comment = getPomodoroFishComment(
        'finish',
        res.entry.taskLabel,
        safeMinutes,
        res.pomodoro.todaySessions
      )

      setState((prev) => {
        const fedVitals = feedTokensAndUpdateVitals(prev.vitals, 0, {
          manualRiceBowls: 1,
          userText: '番茄鐘專注完工慶祝白飯',
        })
        const boostedMood = Number(Math.min(1, fedVitals.mood + 0.14).toFixed(2))
        return {
          ...prev,
          activeExpression: '4OAO',
          vitals: {
            ...fedVitals,
            mood: boostedMood,
            moodLabel: deriveMoodLabel(fedVitals.fullness, boostedMood),
          },
          pomodoro: res.pomodoro,
        }
      })

      setPomoNote(comment)
      setStageBubble(comment)
      showToast(
        `🎉🍅 完成「${res.entry.taskLabel}」${safeMinutes} 分鐘！獎勵 +1 碗慶功白飯（今日第 ${res.pomodoro.todaySessions} 顆）`
      )
      if (snap.settings.ttsEnabled && snap.settings.ttsAutoSpeak) {
        void speakFishText(comment, {
          rate: snap.settings.ttsRate,
          pitch: snap.settings.ttsPitch,
        })
      }

      const breakSec = res.pomodoro.breakPresetMin * 60
      pomoEndAtRef.current = Date.now() + breakSec * 1000
      setPomoTotalSeconds(breakSec)
      setPomoSecondsLeft(breakSec)
      setPomoPhase('break')
    },
    [showToast]
  )

  // Wall-clock accurate Pomodoro countdown ticker (keeps running even if modal closes or screen sleeps)
  useEffect(() => {
    if (pomoPhase !== 'focus' && pomoPhase !== 'break') return

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((pomoEndAtRef.current - Date.now()) / 1000))
      if (remaining > 0) {
        setPomoSecondsLeft(remaining)
        return
      }
      if (pomoPhase === 'focus') {
        const mins = Math.max(1, Math.round(pomoTotalSecondsRef.current / 60))
        completePomodoroFocus(mins)
      } else {
        playPomodoroChime('break_done')
        const snap = stateRef.current
        const note = getPomodoroFishComment(
          'break_done',
          pomoTaskRef.current,
          snap.pomodoro.breakPresetMin,
          snap.pomodoro.todaySessions
        )
        setPomoNote(note)
        setStageBubble(note)
        showToast('🫧 休息時間到囉！準備好就能再開下一顆番茄 🍅')
        setState((prev) => ({ ...prev, activeExpression: 'default' }))
        const nextSec = snap.pomodoro.focusPresetMin * 60
        setPomoTotalSeconds(nextSec)
        setPomoSecondsLeft(nextSec)
        setPomoPhase('idle')
      }
    }

    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [completePomodoroFocus, pomoPhase, showToast])

  const handleStartPomodoroFocus = useCallback(() => {
    const snap = stateRef.current
    const focusMin = snap.pomodoro.focusPresetMin
    const totalSec = focusMin * 60
    pomoEndAtRef.current = Date.now() + totalSec * 1000
    setPomoTotalSeconds(totalSec)
    setPomoSecondsLeft(totalSec)
    setPomoPhase('focus')

    const note = getPomodoroFishComment(
      'start',
      pomoTaskRef.current,
      focusMin,
      snap.pomodoro.todaySessions
    )
    setPomoNote(note)
    setStageBubble(note)
    setState((prev) => ({ ...prev, activeExpression: '1desk' }))
    showToast(`🍅 開始 ${focusMin} 分鐘專注陪伴！${snap.personality.fishName} 已乖乖伏案就位`)
  }, [showToast])

  const handlePauseTogglePomodoro = useCallback(() => {
    if (pomoPhase === 'focus') {
      const remaining = Math.max(1, Math.ceil((pomoEndAtRef.current - Date.now()) / 1000))
      setPomoSecondsLeft(remaining)
      setPomoPhase('paused')
    } else if (pomoPhase === 'paused') {
      pomoEndAtRef.current = Date.now() + pomoSecondsLeft * 1000
      setPomoPhase('focus')
      setState((prev) => ({ ...prev, activeExpression: '1desk' }))
    }
  }, [pomoPhase, pomoSecondsLeft])

  const handleResetPomodoro = useCallback(() => {
    const sec = stateRef.current.pomodoro.focusPresetMin * 60
    pomoEndAtRef.current = 0
    setPomoTotalSeconds(sec)
    setPomoSecondsLeft(sec)
    setPomoPhase('idle')
    setPomoNote('')
    setState((prev) => ({ ...prev, activeExpression: 'default' }))
  }, [])

  const handleCompletePomodoroEarly = useCallback(() => {
    const elapsedSec = Math.max(0, pomoTotalSecondsRef.current - pomoSecondsLeft)
    const elapsedMin = Math.max(1, Math.round(elapsedSec / 60))
    completePomodoroFocus(elapsedMin)
  }, [completePomodoroFocus, pomoSecondsLeft])

  const handleStartPomodoroBreak = useCallback(() => {
    const breakSec = stateRef.current.pomodoro.breakPresetMin * 60
    pomoEndAtRef.current = Date.now() + breakSec * 1000
    setPomoTotalSeconds(breakSec)
    setPomoSecondsLeft(breakSec)
    setPomoPhase('break')
    setPomoNote('☕ 先摸魚休息一下吧～伸個懶腰喝口水！')
    setState((prev) => ({ ...prev, activeExpression: '3clever' }))
  }, [])

  const handleChangePomodoroFocusMin = useCallback((minutes: number) => {
    setState((prev) => ({
      ...prev,
      pomodoro: {
        ...prev.pomodoro,
        focusPresetMin: minutes,
      },
    }))
  }, [])

  const handleChangePomodoroBreakMin = useCallback((minutes: number) => {
    setState((prev) => ({
      ...prev,
      pomodoro: {
        ...prev.pomodoro,
        breakPresetMin: minutes,
      },
    }))
  }, [])

  const addMemoryItem = useCallback(
    (content: string, category: MemoryCategory, source: 'auto' | 'tool' | 'manual') => {
      const clean = content.trim()
      if (!clean) return
      const newId = uid('mem')
      let created = false

      setState((prev) => {
        const dup = prev.memories.some(
          (m) => m.content.includes(clean) || clean.includes(m.content)
        )
        if (dup) return prev
        created = true
        const now = Date.now()
        const coreCount = prev.memories.filter((m) => (m.tier ?? 'core') === 'core').length
        return {
          ...prev,
          memories: [
            {
              id: newId,
              content: clean,
              category,
              confidence: source === 'manual' ? 1 : 0.85,
              source,
              tier: inferDefaultMemoryTier(category, source, coreCount),
              importance: inferDefaultImportance(category, source),
              recallCount: 0,
              createdAt: now,
              updatedAt: now,
            },
            ...prev.memories,
          ],
        }
      })

      // Quietly compute 256-dim semantic vector in the background for Hippocampus recall
      window.setTimeout(() => {
        if (!created) return
        const snap = stateRef.current
        if (!getAvailableEmbeddingProvider(snap.settings)) return
        void embedText(clean, snap.settings, 'document').then((emb) => {
          if (!emb?.vector) return
          setState((prev) => ({
            ...prev,
            memories: prev.memories.map((m) =>
              m.id === newId ? { ...m, embedding: emb.vector, embeddingModel: emb.model } : m
            ),
          }))
        })
      }, 150)
    },
    []
  )

  const handleToggleMemoryTier = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        memories: toggleMemoryTier(prev.memories, id),
      }))
      showToast('🧠 已切換該記憶的「核心／封存」分層')
    },
    [showToast]
  )

  const handleBackfillVectors = useCallback(async () => {
    if (isBackfillingVectors) return
    const snap = stateRef.current
    if (!getAvailableEmbeddingProvider(snap.settings)) {
      showToast('請先在設定頁填入 Gemini 或 OpenAI API Key 即可建立 256 維語義索引！')
      return
    }
    const missing = snap.memories.filter(
      (m) => !Array.isArray(m.embedding) || m.embedding.length === 0
    )
    if (missing.length === 0) {
      showToast('🧬 所有記憶都已建立海馬體語義向量囉！')
      return
    }
    setIsBackfillingVectors(true)
    let okCount = 0
    try {
      for (const mem of missing) {
        const emb = await embedText(mem.content, stateRef.current.settings, 'document')
        if (emb?.vector) {
          okCount++
          setState((prev) => ({
            ...prev,
            memories: prev.memories.map((item) =>
              item.id === mem.id
                ? { ...item, embedding: emb.vector, embeddingModel: emb.model }
                : item
            ),
          }))
        }
      }
      showToast(
        okCount > 0
          ? `🧬 已為 ${okCount} 條記憶建立海馬體語義向量並存進 IndexedDB！`
          : '暫時無法連線建立向量，海馬體仍會自動使用本地語義檢索。'
      )
    } finally {
      setIsBackfillingVectors(false)
    }
  }, [isBackfillingVectors, showToast])

  const addNicknameItem = useCallback((nickname: string, reason: string, pin = false) => {
    const clean = nickname.trim()
    if (!clean) return
    setState((prev) => {
      const exists = prev.nicknames.some((n) => n.nickname === clean)
      if (exists) return prev
      const base = pin ? prev.nicknames.map((n) => ({ ...n, pinned: false })) : prev.nicknames
      return {
        ...prev,
        nicknames: [
          {
            id: uid('nick'),
            nickname: clean,
            reason: reason.trim() || '靈機一動',
            createdAt: Date.now(),
            pinned: pin,
          },
          ...base,
        ],
      }
    })
  }, [])

  const handlePoke = useCallback(() => {
    const current = stateRef.current
    const reaction = getPokeReaction(current.personality, current.vitals)
    setStageBubble(reaction.text)
    setState((prev) => ({
      ...prev,
      activeExpression: reaction.expression,
      vitals: {
        ...prev.vitals,
        pokeCount: prev.vitals.pokeCount + 1,
        lastActiveAt: Date.now(),
      },
    }))
  }, [])

  const handlePet = useCallback(() => {
    const current = stateRef.current
    const reaction = getPetReaction(current.personality)
    setStageBubble(reaction.text)
    setState((prev) => {
      const nextMood = Number(Math.min(1, prev.vitals.mood + 0.14).toFixed(2))
      return {
        ...prev,
        activeExpression: reaction.expression,
        vitals: {
          ...prev.vitals,
          mood: nextMood,
          moodLabel: deriveMoodLabel(prev.vitals.fullness, nextMood),
          lastActiveAt: Date.now(),
        },
      }
    })
  }, [])

  const handleToggleNotifications = useCallback(
    async (enabled: boolean) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, notificationsEnabled: enabled },
      }))
      const snap = stateRef.current
      if (enabled) {
        const res = await scheduleDailyFishNotifications(
          snap.personality.fishName,
          snap.personality.userCallsign
        )
        showToast(res.message)
      } else {
        await cancelDailyFishNotifications()
        showToast('已關閉每日大肥魚主動通知')
      }
    },
    [showToast]
  )

  const handleTestNotification = useCallback(async () => {
    const snap = stateRef.current
    const res = await sendTestFishNotification(
      snap.personality.fishName,
      snap.personality.userCallsign
    )
    showToast(res.message)
  }, [showToast])

  const handleSyncSleep = useCallback(async () => {
    setIsSyncingSleep(true)
    try {
      const incoming = await syncHealthConnectSleep(7)
      setState((prev) => ({
        ...prev,
        sleep: {
          ...prev.sleep,
          lastSyncedAt: Date.now(),
          sessions: mergeSleepSessions(prev.sleep.sessions, incoming),
        },
      }))
      if (incoming.length > 0) {
        const top = incoming[0]
        showToast(
          `🌙 已同步 ${incoming.length} 筆睡眠！最近睡了 ${formatDurationZh(top.durationMin)}（${top.score} 分）`
        )
      } else {
        showToast('已連線健康系統，目前最近 7 天尚無手錶／健康 App 寫入的睡眠紀錄。')
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '同步睡眠資料失敗')
    } finally {
      setIsSyncingSleep(false)
    }
  }, [showToast])

  const handleStartSleep = useCallback(() => {
    const now = Date.now()
    setState((prev) => ({
      ...prev,
      activeExpression: '1desk',
      sleep: {
        ...prev.sleep,
        isSleeping: true,
        sleepStartedAt: now,
      },
    }))
    showToast('🌙 晚安～大肥魚進入深海睡眠陪伴模式')
  }, [showToast])

  const handleWakeUp = useCallback(
    async (writeToHealth: boolean) => {
      const snap = stateRef.current
      const startMs = snap.sleep.sleepStartedAt ?? Date.now() - 60_000
      const endMs = Date.now()
      const durationMin = Math.max(0, Math.round((endMs - startMs) / 60_000))

      if (durationMin < 10) {
        setState((prev) => ({
          ...prev,
          activeExpression: 'default',
          sleep: {
            ...prev.sleep,
            isSleeping: false,
            sleepStartedAt: null,
          },
        }))
        showToast('☀️ 已結束小憩陪伴（滿 10 分鐘才會寫入正式睡眠紀錄喔～）')
        return
      }

      const session: SleepSession = {
        id: uid('sleep'),
        startTimeMs: startMs,
        endTimeMs: endMs,
        durationMin,
        deepMin: 0,
        remMin: 0,
        lightMin: durationMin,
        awakeMin: 0,
        source: 'manual',
        sourceLabel: 'Aibo 睡眠陪伴',
        score: computeSleepScore({ durationMin, startTimeMs: startMs }),
      }

      let wroteHc = false
      if (writeToHealth && durationMin >= 10) {
        wroteHc = await writeSleepToHealthConnect(startMs, endMs, '與 Aibo 大肥魚一起睡眠')
      }

      const wakeComment = getWakeupComment(session, snap.personality)
      const bonusMood = durationMin >= 360 ? 0.24 : 0.08

      setState((prev) => {
        const nextMood = Number(Math.min(1, prev.vitals.mood + bonusMood).toFixed(2))
        return {
          ...prev,
          activeExpression: durationMin >= 360 ? '4OAO' : '5QAQ',
          vitals: {
            ...prev.vitals,
            mood: nextMood,
            moodLabel: deriveMoodLabel(prev.vitals.fullness, nextMood),
            lastActiveAt: endMs,
          },
          sleep: {
            ...prev.sleep,
            isSleeping: false,
            sleepStartedAt: null,
            sessions: mergeSleepSessions(prev.sleep.sessions, [session]),
          },
        }
      })

      setStageBubble(wakeComment)
      setActiveTab('chat')
      showToast(
        wroteHc
          ? `☀️ 早安！已紀錄 ${formatDurationZh(durationMin)} 並寫入 Android 健康系統`
          : `☀️ 早安！本次睡眠陪伴 ${formatDurationZh(durationMin)}`
      )
    },
    [showToast]
  )

  const handleFeedRice = useCallback(() => {
    const current = stateRef.current
    const prevStage = getWeightStage(current.vitals.weightKg)
    const bonuses = getHobbyGameplayBonuses(current.life.hobbies)
    const baseVitals = feedTokensAndUpdateVitals(current.vitals, 0, {
      manualRiceBowls: 1,
      userText: '吃白飯',
    })
    const boostedMood =
      bonuses.feedMoodBonus > 0
        ? Number(Math.min(1, baseVitals.mood + bonuses.feedMoodBonus).toFixed(2))
        : baseVitals.mood
    const nextVitals =
      bonuses.feedMoodBonus > 0
        ? {
            ...baseVitals,
            mood: boostedMood,
            moodLabel: deriveMoodLabel(baseVitals.fullness, boostedMood),
          }
        : baseVitals
    const nextStage = getWeightStage(nextVitals.weightKg)

    setState((prev) => ({
      ...prev,
      activeExpression: '4OAO',
      vitals: nextVitals,
    }))

    if (nextStage.level > prevStage.level) {
      const msg = `唔喔！體型進化成「${nextStage.label}」（${nextVitals.weightKg.toFixed(1)} kg）了！才不是吃太多白飯！`
      setStageBubble(msg)
      showToast(`🐋 體型進化：${nextStage.label}！`)
    } else if (bonuses.feedBonusPct > 0) {
      setStageBubble(
        `啊姆啊姆 🍚✨ 加上本大廚的私房配料，心情加成 +${bonuses.feedBonusPct}%！目前 ${nextVitals.weightKg.toFixed(1)} kg～`
      )
    } else {
      setStageBubble(
        `啊姆啊姆 🍚 才、才不是因為喜歡白飯才吃的！目前 ${nextVitals.weightKg.toFixed(1)} kg（絕不是胖！）`
      )
    }
  }, [showToast])

  const handleSend = useCallback(
    async (text: string, images: ChatImage[]) => {
      const snap = stateRef.current
      const userMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        content: text || '（傳了一張圖片給你看看）',
        images: images.length > 0 ? images : undefined,
        createdAt: Date.now(),
      }
      const assistantId = uid('msg')
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        innerOs: '',
        createdAt: Date.now(),
        isStreaming: true,
        presetSnapshotId: snap.activeSnapshotId,
      }

      // Keep short-term model context crisp (last 12 msgs) & sanitize any legacy [OS] tags;
      // long-term context is handled by Hippocampus memory so old style inertia never locks in.
      const cleanRecentHistory = snap.messages
        .slice(-12)
        .map((m) =>
          m.role === 'assistant' && /\[OS\]/i.test(m.content)
            ? { ...m, content: parseInnerOs(m.content).spoken }
            : m
        )
        .filter((m) => m.content.trim().length > 0 || (m.images && m.images.length > 0))
      const historyForModel = [...cleanRecentHistory, userMsg]

      if (typeof window !== 'undefined' && window.innerWidth < 900) {
        setStageMode((m) => (m === 'hero' ? 'compact' : m))
      }

      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, userMsg, assistantPlaceholder],
      }))
      setIsStreaming(true)

      const controller = new AbortController()
      abortRef.current = controller

      let rawText = ''
      let nativeReasoning = ''
      let toolMemoriesAdded = 0
      let toolNicknameAdded = ''
      let apiTokensTotal = 0
      let toolWishAdded = ''
      const executedWebSearches: string[] = []

      try {
        const recall = await recallMemoriesForTurn(snap.memories, userMsg.content, snap.settings)
        const recalledSnippets = recall.recalledHits.map(({ memory: m, matchPct }) => {
          const short = m.content.length > 22 ? `${m.content.slice(0, 22)}…` : m.content
          return `${short} (${matchPct}%)`
        })
        if (recalledSnippets.length > 0) {
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === assistantId ? { ...m, recalledMemories: recalledSnippets } : m
            ),
          }))
        }

        await streamFishReply({
          settings: snap.settings,
          personality: snap.personality,
          vitals: snap.vitals,
          memories: snap.memories,
          coreMemories: recall.coreMemories,
          recalledMemories: recall.recalledMemories,
          nicknames: snap.nicknames,
          sleepSessions: snap.sleep.sessions,
          life: snap.life,
          weather: snap.weather,
          hydration: snap.hydration,
          pomodoro: snap.pomodoro,
          wishes: snap.wishes,
          messages: historyForModel,
          signal: controller.signal,
          onReasoning: (delta) => {
            nativeReasoning += delta
            const parsed = parseInnerOs(rawText, nativeReasoning)
            setState((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === assistantId
                  ? { ...m, innerOs: parsed.innerOs, content: parsed.spoken }
                  : m
              ),
            }))
          },
          onChunk: (delta) => {
            rawText += delta
            const parsed = parseInnerOs(rawText, nativeReasoning)
            setState((prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === assistantId
                  ? { ...m, innerOs: parsed.innerOs, content: parsed.spoken }
                  : m
              ),
            }))
          },
          onUsage: (usage) => {
            apiTokensTotal += usage.totalTokens
          },
          tools: {
            onRemember: ({ content, category }) => {
              toolMemoriesAdded++
              addMemoryItem(content, category, 'tool')
            },
            onNickname: ({ nickname, reason }) => {
              toolNicknameAdded = nickname
              addNicknameItem(nickname, reason)
            },
            onWish: ({ title, reason, category, emoji }) => {
              toolWishAdded = title
              setState((prev) => {
                if (prev.wishes.some((w) => w.title.trim() === title.trim())) return prev
                const nextWish: FishWish = {
                  id: uid('wish'),
                  title,
                  reason,
                  category,
                  emoji,
                  status: 'pending',
                  source: 'chat',
                  createdAt: Date.now(),
                }
                return {
                  ...prev,
                  wishes: [nextWish, ...prev.wishes],
                }
              })
            },
            onExpression: (expr) => {
              setState((prev) => ({ ...prev, activeExpression: expr }))
            },
            onWebSearch: (label) => {
              if (!executedWebSearches.includes(label)) {
                executedWebSearches.push(label)
              }
              setState((prev) => ({
                ...prev,
                messages: prev.messages.map((m) =>
                  m.id === assistantId ? { ...m, webSearches: [...executedWebSearches] } : m
                ),
              }))
              showToast(`🌐 ${snap.personality.fishName} 正在${label}…`)
            },
          },
        })

        const finalParsed = parseInnerOs(rawText, nativeReasoning)
        const estimatedTokens =
          estimateTokens(userMsg.content) +
          estimateTokens(finalParsed.spoken) +
          estimateTokens(finalParsed.innerOs) +
          (images.length > 0 ? 260 : 0)
        const tokensUsed = apiTokensTotal > 0 ? apiTokensTotal : estimatedTokens

        setState((prev) => {
          const prevStage = getWeightStage(prev.vitals.weightKg)
          const nextVitals = feedTokensAndUpdateVitals(prev.vitals, tokensUsed, {
            riceTokens: estimatedTokens,
            userText: userMsg.content,
            countTurn: true,
          })
          const nextStage = getWeightStage(nextVitals.weightKg)
          if (nextStage.level > prevStage.level) {
            showToast(`🐋 吃白飯進化成「${nextStage.label}」啦！`)
          }
          return {
            ...prev,
            vitals: nextVitals,
            memories:
              recall.recalledIds.length > 0
                ? reinforceRecalledMemories(prev.memories, recall.recalledIds)
                : prev.memories,
            messages: prev.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: finalParsed.spoken || rawText.trim(),
                    innerOs: finalParsed.innerOs || undefined,
                    tokensUsed,
                    recalledMemories: recalledSnippets.length > 0 ? recalledSnippets : undefined,
                    webSearches: executedWebSearches.length > 0 ? executedWebSearches : undefined,
                    isStreaming: false,
                  }
                : m
            ),
          }
        })

        if (toolWishAdded) {
          showToast(`🌠 她偷偷寫進願望清單：「${toolWishAdded}」`)
        } else if (toolNicknameAdded) {
          showToast(`🏷️ 她偷幫你取了新外號「${toolNicknameAdded}」`)
        } else if (toolMemoriesAdded > 0) {
          showToast(`📓 小本本悄悄新增了 ${toolMemoriesAdded} 條記憶`)
        }

        const latest = stateRef.current
        const spokenForTts = (finalParsed.spoken || rawText.trim()).trim()
        if (latest.settings.ttsEnabled && latest.settings.ttsAutoSpeak && spokenForTts) {
          void speakFishText(spokenForTts, {
            rate: latest.settings.ttsRate,
            pitch: latest.settings.ttsPitch,
            messageId: assistantId,
          })
        }

        // Quiet zero-latency background memory extraction (skipped if disabled or native tool already remembered)
        if (latest.settings.backgroundMemoryExtraction && toolMemoriesAdded === 0) {
          void runBackgroundMemoryExtractor({
            settings: latest.settings,
            personality: latest.personality,
            vitals: latest.vitals,
            userMessage: userMsg.content,
            assistantMessage: finalParsed.spoken || rawText,
            existingMemories: latest.memories,
            nicknames: latest.nicknames,
          }).then((res) => {
            for (const item of res.newMemories) {
              addMemoryItem(item.content, item.category, 'auto')
            }
            if (res.newNickname) {
              addNicknameItem(res.newNickname.nickname, res.newNickname.reason)
              showToast(`🏷️ 她偷幫你取了新外號「${res.newNickname.nickname}」`)
            } else if (res.newMemories.length > 0) {
              showToast(`📓 她悄悄記住了你 ${res.newMemories.length} 件事`)
            }
          })
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === assistantId ? { ...m, isStreaming: false } : m
            ),
          }))
        } else {
          const msg = err instanceof Error ? err.message : '發生未知錯誤'
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === assistantId
                ? { ...m, content: msg, isError: true, isStreaming: false }
                : m
            ),
          }))
        }
      } finally {
        abortRef.current = null
        setIsStreaming(false)
      }
    },
    [addMemoryItem, addNicknameItem, showToast]
  )

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const handleFeedback = useCallback(
    (messageId: string, rating: FeedbackRating, tag?: string) => {
      setState((prev) => {
        const target = prev.messages.find((m) => m.id === messageId)
        if (!target) return prev
        const prevRating = target.feedback?.rating
        const snapId = target.presetSnapshotId ?? prev.activeSnapshotId

        const nextSnapshots =
          snapId && prevRating !== rating
            ? prev.snapshots.map((s) => {
                if (s.id !== snapId) return s
                let good = s.goodCount
                let bad = s.badCount
                if (prevRating === 'up') good = Math.max(0, good - 1)
                if (prevRating === 'down') bad = Math.max(0, bad - 1)
                if (rating === 'up') good += 1
                if (rating === 'down') bad += 1
                return { ...s, goodCount: good, badCount: bad }
              })
            : prev.snapshots

        return {
          ...prev,
          snapshots: nextSnapshots,
          messages: prev.messages.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  presetSnapshotId: snapId,
                  feedback: { rating, tag, at: Date.now() },
                }
              : m
          ),
        }
      })
      showToast(rating === 'up' ? '已標記：這組人格對味 👍' : '已標記：待去人格實驗室微調 🧪')
    },
    [showToast]
  )

  const handleGenerateMoment = useCallback(
    async (focusBlock?: ScheduleBlock) => {
      if (isGeneratingMoment) return
      setIsGeneratingMoment(true)
      try {
        const snap = stateRef.current
        const post = await generateFishMoment({
          settings: snap.settings,
          personality: snap.personality,
          vitals: snap.vitals,
          memories: snap.memories,
          nicknames: snap.nicknames,
          recentMessages: snap.messages,
          life: snap.life,
          focusBlock,
        })
        setState((prev) => ({
          ...prev,
          activeExpression: post.expression,
          moments: [post, ...prev.moments],
        }))
        if (focusBlock) {
          setLifeSubTab('moments')
        }
        showToast(`📱 ${snap.personality.fishName} 發了一條新朋友圈！`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : '動態生成失敗')
      } finally {
        setIsGeneratingMoment(false)
      }
    },
    [isGeneratingMoment, showToast]
  )

  const handleReplanLifeToday = useCallback(async () => {
    if (isReplanningLife) return
    setIsReplanningLife(true)
    try {
      const snap = stateRef.current
      const freshSchedule = await generateAiDailySchedule({
        settings: snap.settings,
        personality: snap.personality,
        vitals: snap.vitals,
        memories: snap.memories,
        nicknames: snap.nicknames,
        hobbies: snap.life.hobbies,
      })
      const ticked = tickFishLife(
        {
          ...snap.life,
          schedule: freshSchedule,
        },
        snap.personality,
        new Date()
      )
      setState((prev) => ({
        ...prev,
        life: ticked.life,
      }))
      showToast(
        freshSchedule.plannedBy === 'ai'
          ? `✨ ${snap.personality.fishName} 用 AI 幫自己排好今天的新行程表囉！`
          : `📅 已幫 ${snap.personality.fishName} 換了一套今天的新娛樂行程！`
      )
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重排行程失敗')
    } finally {
      setIsReplanningLife(false)
    }
  }, [isReplanningLife, showToast])

  const handleJoinActivity = useCallback(
    (block: ScheduleBlock) => {
      const snap = stateRef.current
      const activeCallsign =
        snap.nicknames.find((n) => n.pinned)?.nickname ||
        snap.personality.userCallsign.trim() ||
        '魚片'
      const res = joinScheduleActivity(snap.life, block.id, new Date(), activeCallsign)
      setState((prev) => ({
        ...prev,
        activeExpression: block.expression,
        life: res.life,
      }))
      if (res.leveledUpHobby) {
        showToast(
          `🎉 一起玩加乘！${res.leveledUpHobby.emoji} ${res.leveledUpHobby.name} 升級到 Lv.${res.leveledUpHobby.level}！`
        )
      } else if (!block.joinedByUser) {
        showToast(`💗 突襲探班成功！熟練度 +15 XP`)
      }
      setActiveTab('chat')
      void handleSend(
        `突襲探班！我看你行程表上現在正在【${block.emoji} ${block.title}】，帶我一個一起玩嘛～`,
        []
      )
    },
    [handleSend, showToast]
  )

  const handleCompleteBlockNow = useCallback(
    (block: ScheduleBlock) => {
      const snap = stateRef.current
      const res = completeScheduleBlockNow(snap.life, block.id, new Date())
      setState((prev) => ({
        ...prev,
        life: res.life,
      }))
      if (res.leveledUpHobby) {
        showToast(
          `🎉 打卡升級！${res.leveledUpHobby.emoji} ${res.leveledUpHobby.name} 升到 Lv.${res.leveledUpHobby.level}！`
        )
      } else {
        showToast(`✅ 已打卡完成「${block.title}」並收成經驗值！`)
      }
    },
    [showToast]
  )

  const handleToggleHobby = useCallback((hobbyId: string) => {
    setState((prev) => ({
      ...prev,
      life: {
        ...prev.life,
        hobbies: prev.life.hobbies.map((h) =>
          h.id === hobbyId ? { ...h, enabled: !h.enabled } : h
        ),
      },
    }))
  }, [])

  const handleAddCustomHobby = useCallback(
    (hobby: { name: string; emoji: string; description: string }) => {
      setState((prev) => ({
        ...prev,
        life: {
          ...prev.life,
          hobbies: [
            {
              id: uid('hobby'),
              name: hobby.name,
              emoji: hobby.emoji,
              category: 'custom',
              description: hobby.description,
              expression: '3clever',
              level: 1,
              xp: 0,
              totalSessions: 0,
              enabled: true,
              isCustom: true,
            },
            ...prev.life.hobbies,
          ],
        },
      }))
      showToast(`✨ 已將「${hobby.emoji} ${hobby.name}」加入她的個人娛樂庫！`)
    },
    [showToast]
  )

  const handleDeleteHobby = useCallback((hobbyId: string) => {
    setState((prev) => ({
      ...prev,
      life: {
        ...prev.life,
        hobbies: prev.life.hobbies.filter((h) => h.id !== hobbyId),
      },
    }))
  }, [])

  const handleRunRealActivity = useCallback(
    async (kind: ArtifactKind) => {
      if (runningRealKind) return
      setRunningRealKind(kind)
      try {
        const snap = stateRef.current
        const artifact = await runRealEntertainmentByKind(kind, {
          settings: snap.settings,
          personality: snap.personality,
          vitals: snap.vitals,
          memories: snap.memories,
          nicknames: snap.nicknames,
          fishBestGameScore: snap.life.fishBestGameScore,
        })
        const res = recordRealArtifact(snap.life, artifact, new Date())
        const exprByKind: Record<ArtifactKind, ExpressionId> = {
          anime: '3clever',
          music: '2mic',
          wiki: '3clever',
          art: '1desk',
          game: '7keyboard',
        }
        setState((prev) => ({
          ...prev,
          activeExpression: exprByKind[kind],
          life: res.life,
        }))
        if (res.leveledUpHobby) {
          showToast(
            `🎉 ${res.leveledUpHobby.emoji} ${res.leveledUpHobby.name} 升到 Lv.${res.leveledUpHobby.level}！已收入收藏櫃`
          )
        } else {
          showToast(`✨ ${artifact.badge ?? '探索完成'}：${artifact.title}（+25 XP）`)
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '真實娛樂連線失敗，請檢查網路')
      } finally {
        setRunningRealKind(null)
      }
    },
    [runningRealKind, showToast]
  )

  const handleRunHobby = useCallback(
    async (hobby: FishHobby) => {
      if (runningHobbyId || runningRealKind) return
      if (hobby.category === 'gaming') {
        setMiniGameOpen(true)
        return
      }
      setRunningHobbyId(hobby.id)
      try {
        const snap = stateRef.current
        const artifact = await runRealEntertainmentForHobby(hobby, {
          settings: snap.settings,
          personality: snap.personality,
          vitals: snap.vitals,
          memories: snap.memories,
          nicknames: snap.nicknames,
          fishBestGameScore: snap.life.fishBestGameScore,
        })
        const res = recordRealArtifact(snap.life, artifact, new Date())
        setState((prev) => ({
          ...prev,
          activeExpression: hobby.expression,
          life: res.life,
        }))
        if (res.leveledUpHobby) {
          showToast(
            `🎉 ${res.leveledUpHobby.emoji} ${res.leveledUpHobby.name} 升到 Lv.${res.leveledUpHobby.level}！新收藏已收入櫃子`
          )
        } else {
          showToast(`✨ ${hobby.emoji} ${hobby.name}探索完成：${artifact.title}（+25 XP）`)
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '探索失敗，請檢查網路連線')
      } finally {
        setRunningHobbyId(null)
      }
    },
    [runningHobbyId, runningRealKind, showToast]
  )

  const handleFinishMiniGame = useCallback(
    (result: { score: number; maxCombo: number; riceCaught: number }) => {
      const snap = stateRef.current
      const res = recordUserGameResult(snap.life, result, new Date())
      const bonusRice = Number(Math.min(3, Math.max(0.5, result.riceCaught * 0.1)).toFixed(1))
      setState((prev) => ({
        ...prev,
        activeExpression: result.score > prev.life.fishBestGameScore ? '4OAO' : '7keyboard',
        vitals: feedTokensAndUpdateVitals(prev.vitals, 0, {
          manualRiceBowls: bonusRice,
        }),
        life: res.life,
      }))
      if (res.leveledUpHobby) {
        showToast(
          `🏆 ${result.score} 分！🎮 遊戲等級升到 Lv.${res.leveledUpHobby.level}，加餐 ${bonusRice} 碗白飯！`
        )
      } else if (res.isNewRecord) {
        showToast(`🏆 破個人新紀錄 ${result.score} 分！大肥魚加餐 ${bonusRice} 碗白飯 🍚`)
      } else {
        showToast(`🎮 獲得 ${result.score} 分（+25 XP，加餐 ${bonusRice} 碗白飯）`)
      }
    },
    [showToast]
  )

  const handleShareGameResult = useCallback(
    (result: { score: number; maxCombo: number; riceCaught: number }) => {
      setMiniGameOpen(false)
      setActiveTab('chat')
      void handleSend(
        `我剛剛玩了「深海接白飯」30 秒小遊戲，拿到 ${result.score} 分、最大連擊 ${result.maxCombo}x、餵了你 ${result.riceCaught} 碗料理！快點評一下我的手速！`,
        []
      )
    },
    [handleSend]
  )

  const handleChatAboutArtifact = useCallback(
    (artifact: HobbyArtifact) => {
      setActiveTab('chat')
      const promptMap: Record<ArtifactKind, string> = {
        anime: `我看你剛去查了真實新番《${artifact.title}》！這部好看嗎？快推坑我一下～`,
        music: `我剛試聽了你挖到的歌 ${artifact.title}（${artifact.subtitle ?? ''}）！你為什麼喜歡這首？`,
        wiki: `你在維基百科逛到的「${artifact.title}」也太酷了吧，快用你的話考考我！`,
        art: `我看到你親手畫的 ${artifact.title} 了！快介紹一下你的創作靈感 🎨`,
        game: `看到你的遊戲戰績「${artifact.title}」了！要不要再來跟我 PK 一局？`,
      }
      void handleSend(promptMap[artifact.kind], [])
    },
    [handleSend]
  )

  const handleDeleteArtifact = useCallback((artifactId: string) => {
    setState((prev) => ({
      ...prev,
      life: {
        ...prev.life,
        artifacts: (prev.life.artifacts ?? []).filter((a) => a.id !== artifactId),
      },
    }))
  }, [])

  const handleGenerateWish = useCallback(async () => {
    if (isGeneratingWish) return
    setIsGeneratingWish(true)
    try {
      const snap = stateRef.current
      const wish = await generateFishWish({
        settings: snap.settings,
        personality: snap.personality,
        vitals: snap.vitals,
        memories: snap.memories,
        nicknames: snap.nicknames,
        existingWishes: snap.wishes,
      })
      setState((prev) => ({
        ...prev,
        activeExpression: '3clever',
        wishes: [wish, ...prev.wishes],
      }))
      showToast(`🌠 她許了一個新願望：「${wish.title}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '許願失敗，請稍後再試')
    } finally {
      setIsGeneratingWish(false)
    }
  }, [isGeneratingWish, showToast])

  const handleChangeWishStatus = useCallback(
    (wishId: string, status: WishStatus) => {
      setState((prev) => ({
        ...prev,
        activeExpression: status === 'fulfilled' ? '4OAO' : prev.activeExpression,
        wishes: prev.wishes.map((w) =>
          w.id === wishId
            ? {
                ...w,
                status,
                fulfilledAt: status === 'fulfilled' ? Date.now() : undefined,
              }
            : w
        ),
      }))
      if (status === 'fulfilled') {
        showToast('🎉 太棒了！已標記為實現，快去聊天室接受大肥魚的崇拜吧！')
      } else if (status === 'building') {
        showToast('🛠️ 已標記為「開發中」，大肥魚正在期待你的更新！')
      }
    },
    [showToast]
  )

  const handleCopyWishForDev = useCallback(
    async (wish: FishWish) => {
      const text = formatWishDevPrompt(stateRef.current.personality.fishName, wish)
      try {
        await navigator.clipboard.writeText(text)
        showToast('📋 已複製開發需求！直接貼到對話框叫我幫她實作就行～')
      } catch {
        // Fallback copy for older WebViews
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
        showToast('📋 已複製開發需求！直接貼給我就能幫她實作～')
      }
    },
    [showToast]
  )

  const handleChatAboutWish = useCallback(
    (wish: FishWish) => {
      setActiveTab('chat')
      const msg =
        wish.status === 'fulfilled'
          ? `欸大肥魚！你願望清單上的「${wish.title}」我已經幫你寫進程式實現囉，快誇獎我！`
          : `我看到你願望清單裡寫了「${wish.title}」！你希望這個功能長什麼樣子、怎麼運作？跟我細講一下，我好幫你寫進程式！`
      void handleSend(msg, [])
    },
    [handleSend]
  )

  const handleAddManualWish = useCallback(
    (payload: { title: string; reason: string; category: WishCategory; emoji: string }) => {
      const wish: FishWish = {
        id: uid('wish'),
        title: payload.title,
        reason: payload.reason,
        category: payload.category,
        emoji: payload.emoji,
        status: 'pending',
        source: 'manual',
        createdAt: Date.now(),
      }
      setState((prev) => ({
        ...prev,
        wishes: [wish, ...prev.wishes],
      }))
      showToast(`🌠 已把「${payload.title}」收進她的願望清單！`)
    },
    [showToast]
  )

  const handleDeleteWish = useCallback((wishId: string) => {
    setState((prev) => ({
      ...prev,
      wishes: prev.wishes.filter((w) => w.id !== wishId),
    }))
  }, [])

  const handleMomentComment = useCallback(
    async (postId: string, text: string) => {
      const snap = stateRef.current
      const post = snap.moments.find((p) => p.id === postId)
      if (!post) return

      const userComment = {
        id: uid('cmt'),
        author: 'user' as const,
        authorName: snap.personality.userCallsign.trim() || '我',
        text,
        createdAt: Date.now(),
      }

      setState((prev) => ({
        ...prev,
        moments: prev.moments.map((p) =>
          p.id === postId ? { ...p, comments: [...p.comments, userComment] } : p
        ),
      }))

      setReplyingPostId(postId)
      try {
        const reply = await replyToMomentComment({
          settings: snap.settings,
          personality: snap.personality,
          vitals: snap.vitals,
          memories: snap.memories,
          nicknames: snap.nicknames,
          post,
          userComment: text,
        })

        const fishComment = {
          id: uid('cmt'),
          author: 'fish' as const,
          authorName: snap.personality.fishName,
          text: reply,
          createdAt: Date.now(),
        }
        setState((prev) => ({
          ...prev,
          moments: prev.moments.map((p) =>
            p.id === postId ? { ...p, comments: [...p.comments, fishComment] } : p
          ),
        }))
      } catch (err) {
        showToast(err instanceof Error ? err.message : '大肥魚回留言失敗')
      } finally {
        setReplyingPostId(null)
      }
    },
    [showToast]
  )

  const handleAuditionPrompt = useCallback(async (testInput: string): Promise<string> => {
    const snap = stateRef.current
    const systemPrompt = buildFishSystemPrompt({
      personality: snap.personality,
      vitals: snap.vitals,
      memories: snap.memories,
      nicknames: snap.nicknames,
      allowTools: false,
    })
    return generateSingleText({
      settings: snap.settings,
      personality: snap.personality,
      vitals: snap.vitals,
      memories: snap.memories,
      nicknames: snap.nicknames,
      systemPrompt,
      userPrompt: testInput,
    })
  }, [])

  const handleSaveSnapshot = useCallback(
    (name: string, note: string) => {
      setState((prev) => {
        const snap: PersonalitySnapshot = {
          id: uid('snap'),
          name,
          note,
          createdAt: Date.now(),
          config: structuredClone(prev.personality),
          goodCount: 0,
          badCount: 0,
        }
        return {
          ...prev,
          activeSnapshotId: snap.id,
          snapshots: [snap, ...prev.snapshots],
        }
      })
      showToast(`🧪 已儲存人格快照「${name}」`)
    },
    [showToast]
  )

  const handleRestoreSnapshot = useCallback(
    (snap: PersonalitySnapshot) => {
      setState((prev) => ({
        ...prev,
        activeSnapshotId: snap.id,
        personality: structuredClone(snap.config),
      }))
      showToast(`已切回快照「${snap.name}」`)
    },
    [showToast]
  )

  const activeProviderMeta = PROVIDERS[state.settings.activeProvider]
  const activeModel = getActiveModelId(state.settings)
  const connected = hasActiveApiKey(state.settings)
  const isDark =
    state.settings.theme === 'dark' ||
    (state.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)

  const handleToggleTheme = () => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: isDark ? 'light' : 'dark',
      },
    }))
  }

  let latestAssistantMessage: {
    content: string
    innerOs?: string
    isStreaming?: boolean
  } | null = null
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const m = state.messages[i]
    if (m.role === 'assistant') {
      latestAssistantMessage = {
        content: m.content,
        innerOs: m.innerOs,
        isStreaming: m.isStreaming,
      }
      break
    }
  }

  const isPetHomeMode = activeTab === 'chat' && stageMode === 'hero'

  return (
    <div className={`app-shell ${isPetHomeMode ? 'pet-immersive' : ''}`}>
      {toast && (
        <div className="toast-banner" role="status">
          {toast}
        </div>
      )}

      <header className="top-bar">
        <div className="brand-group">
          <img src="./icons/aibo-icon.png" alt={state.personality.fishName} className="brand-avatar" />
          <div className="brand-meta">
            <h1 className="brand-title">{state.personality.fishName}</h1>
            <div className="brand-sub">
              <span>{state.vitals.weightKg.toFixed(1)} kg</span>
              <span>·</span>
              <span>🍚 {state.vitals.riceBowlsToday.toFixed(1)} 碗</span>
            </div>
          </div>
        </div>

        <div className="top-actions">
          {!isInstalledPwa && installPrompt && (
            <button
              type="button"
              className="icon-btn"
              style={{ color: 'var(--whale)', borderColor: 'var(--whale-border)' }}
              onClick={() => void handleTriggerInstall()}
              aria-label="安裝為手機 App"
              title="一鍵安裝為手機 App"
            >
              <Download size={16} />
            </button>
          )}

          <button
            type="button"
            className="model-pill"
            onClick={() => setSettingsOpen(true)}
            title={`目前模型：${activeProviderMeta.shortName} / ${activeModel}`}
          >
            <span className={`status-dot ${connected ? 'connected' : ''}`} />
            <span>{connected ? activeModel.replace('gemini-', 'G-') : '體驗模式'}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleTheme}
            aria-label="切換深淺主題"
            title="切換深淺主題"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSettingsOpen(true)}
            aria-label="開啟設定"
            title="API 與設定"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {updateInfo?.hasUpdate && !updateBannerDismissed && (
        <div className="update-banner" role="status">
          <div className="update-banner-row">
            <span>
              ✨ 發現新版 v{updateInfo.latestVersionName}！
              {downloadingUpdate && downloadProgress && downloadProgress.percent >= 0
                ? ` 下載中 ${downloadProgress.percent}%`
                : ''}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="update-banner-btn"
                disabled={downloadingUpdate}
                onClick={() => void handleInstallUpdate()}
              >
                {downloadingUpdate ? '下載中…' : '一鍵更新'}
              </button>
              {!downloadingUpdate && (
                <button
                  type="button"
                  onClick={() => setUpdateBannerDismissed(true)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#fff',
                    fontSize: 15,
                    padding: '0 4px',
                  }}
                  aria-label="暫時關閉更新提示"
                >
                  ×
                </button>
              )}
            </div>
          </div>
          {downloadingUpdate && (
            <div className="update-progress-track">
              <div
                className="update-progress-fill"
                style={{ width: `${Math.max(8, downloadProgress?.percent ?? 10)}%` }}
              />
            </div>
          )}
        </div>
      )}

      <main className="main-body">
        <div
          className="chat-workspace"
          style={activeTab === 'chat' ? undefined : { display: 'none' }}
          aria-hidden={activeTab !== 'chat'}
        >
          <FishStage
            fishName={state.personality.fishName}
            live2dEnabled={state.settings.live2dEnabled}
            activeExpression={state.activeExpression}
            vitals={state.vitals}
            weather={state.weather}
            hydration={state.hydration}
            waterCheersKey={waterCheersKey}
            pomodoroLabel={
              pomoPhase === 'focus'
                ? formatCountdownMMSS(pomoSecondsLeft)
                : pomoPhase === 'paused'
                  ? `⏸ ${formatCountdownMMSS(pomoSecondsLeft)}`
                  : pomoPhase === 'break'
                    ? `休 ${formatCountdownMMSS(pomoSecondsLeft)}`
                    : state.pomodoro.todaySessions > 0
                      ? `${state.pomodoro.todaySessions}顆`
                      : '專注'
            }
            pomodoroRunning={pomoPhase === 'focus' || pomoPhase === 'break'}
            ttsEnabled={state.settings.ttsEnabled}
            ttsSpeaking={ttsSpeaking}
            bubbleText={stageBubble}
            latestAssistantMessage={latestAssistantMessage}
            isSpeaking={isStreaming}
            paused={activeTab !== 'chat'}
            isDark={isDark}
            isConnected={connected}
            stageMode={stageMode}
            currentActivityLabel={getShortActivityLabel(state.life)}
            onOpenLifeSchedule={() => {
              setLifeSubTab('schedule')
              setActiveTab('moments')
            }}
            onOpenWeather={() => setWeatherModalOpen(true)}
            onOpenHydration={() => setHydrationModalOpen(true)}
            onOpenPomodoro={() => setPomoModalOpen(true)}
            onSpeakText={(txt) => handleSpeakText(txt)}
            onStopSpeech={handleStopSpeech}
            onOpenMiniGame={() => setMiniGameOpen(true)}
            onOpenChatDrawer={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 900) {
                document.querySelector<HTMLTextAreaElement>('.composer-textarea')?.focus()
              } else {
                setStageMode('compact')
              }
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleTheme={handleToggleTheme}
            onChangeStageMode={setStageMode}
            onClearBubble={() => setStageBubble('')}
            onSelectExpression={(expr: ExpressionId) =>
              setState((prev) => ({ ...prev, activeExpression: expr }))
            }
            onToggleLive2d={() =>
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, live2dEnabled: !prev.settings.live2dEnabled },
              }))
            }
            onPoke={handlePoke}
            onPet={handlePet}
            onFeedRice={handleFeedRice}
          />

          <ChatView
            fishName={state.personality.fishName}
            messages={state.messages}
            isStreaming={isStreaming}
            hasApiKey={connected}
            memoryCount={state.memories.length}
            showInnerOsByDefault={state.settings.showInnerOsByDefault}
            ttsEnabled={state.settings.ttsEnabled}
            speakingMessageId={speakingMessageId}
            stageMode={stageMode}
            onToggleDrawer={() =>
              setStageMode((m) => (m === 'hero' ? 'compact' : 'hero'))
            }
            onSend={(t, imgs) => void handleSend(t, imgs)}
            onStop={handleStop}
            onSpeakMessage={(msgId, txt) => handleSpeakText(txt, msgId)}
            onStopSpeech={handleStopSpeech}
            onFeedback={handleFeedback}
            onClearChat={() => {
              if (window.confirm('確定清空目前聊天紀錄嗎？（小本本記憶與體重會保留）')) {
                setState((prev) => ({ ...prev, messages: [] }))
              }
            }}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </div>

        <Suspense
          fallback={
            <div
              className="page-scroll"
              style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}
            >
              載入畫面中…
            </div>
          }
        >
          {activeTab === 'sleep' && (
            <SleepView
              fishName={state.personality.fishName}
              sleep={state.sleep}
              isSyncing={isSyncingSleep}
              onSyncHealthConnect={handleSyncSleep}
              onStartSleep={handleStartSleep}
              onWakeUp={handleWakeUp}
              onAskFishAboutSleep={(session) => {
                setActiveTab('chat')
                void handleSend(
                  `剛同步完我的睡眠紀錄：我睡了 ${formatDurationZh(session.durationMin)}（評分 ${session.score} 分），快點評一下我的作息！`,
                  []
                )
              }}
              onDeleteSession={(sessionId) => {
                setState((prev) => ({
                  ...prev,
                  sleep: {
                    ...prev.sleep,
                    sessions: prev.sleep.sessions.filter((s) => s.id !== sessionId),
                  },
                }))
                showToast('🗑️ 已移除該筆睡眠紀錄')
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'moments' && (
            <div className="page-scroll">
              <div className="life-subtabs life-subtabs-3" role="tablist" aria-label="大肥魚生活切換">
                <button
                  type="button"
                  role="tab"
                  aria-selected={lifeSubTab === 'schedule'}
                  className={`life-subtab-btn ${lifeSubTab === 'schedule' ? 'active' : ''}`}
                  onClick={() => setLifeSubTab('schedule')}
                >
                  📅 行程與娛樂
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={lifeSubTab === 'wishes'}
                  className={`life-subtab-btn ${lifeSubTab === 'wishes' ? 'active' : ''}`}
                  onClick={() => setLifeSubTab('wishes')}
                >
                  🌠 願望{' '}
                  {state.wishes.filter((w) => w.status !== 'fulfilled').length > 0
                    ? `(${state.wishes.filter((w) => w.status !== 'fulfilled').length})`
                    : ''}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={lifeSubTab === 'moments'}
                  className={`life-subtab-btn ${lifeSubTab === 'moments' ? 'active' : ''}`}
                  onClick={() => setLifeSubTab('moments')}
                >
                  📱 朋友圈 {state.moments.length > 0 ? `(${state.moments.length})` : ''}
                </button>
              </div>

              {lifeSubTab === 'schedule' ? (
                <LifeScheduleView
                  fishName={state.personality.fishName}
                  life={state.life}
                  isReplanning={isReplanningLife}
                  isGeneratingMoment={isGeneratingMoment}
                  runningRealKind={runningRealKind}
                  runningHobbyId={runningHobbyId}
                  onReplanToday={() => void handleReplanLifeToday()}
                  onRunRealActivity={(kind) => void handleRunRealActivity(kind)}
                  onRunHobby={(hobby) => void handleRunHobby(hobby)}
                  onOpenMiniGame={() => setMiniGameOpen(true)}
                  onChatAboutArtifact={handleChatAboutArtifact}
                  onDeleteArtifact={handleDeleteArtifact}
                  onJoinActivity={handleJoinActivity}
                  onCompleteBlockNow={handleCompleteBlockNow}
                  onShareBlockToMoment={(block) => void handleGenerateMoment(block)}
                  onToggleHobby={handleToggleHobby}
                  onAddCustomHobby={handleAddCustomHobby}
                  onDeleteHobby={handleDeleteHobby}
                />
              ) : lifeSubTab === 'wishes' ? (
                <WishlistView
                  fishName={state.personality.fishName}
                  wishes={state.wishes}
                  isGeneratingWish={isGeneratingWish}
                  onGenerateWish={() => void handleGenerateWish()}
                  onCopyWishForDev={(w) => void handleCopyWishForDev(w)}
                  onChangeWishStatus={handleChangeWishStatus}
                  onChatAboutWish={handleChatAboutWish}
                  onAddManualWish={handleAddManualWish}
                  onDeleteWish={handleDeleteWish}
                />
              ) : (
                <MomentsView
                  fishName={state.personality.fishName}
                  vitals={state.vitals}
                  moments={state.moments}
                  isGenerating={isGeneratingMoment}
                  replyingPostId={replyingPostId}
                  embedded
                  onGenerateMoment={() => void handleGenerateMoment()}
                  onToggleLike={(postId) =>
                    setState((prev) => ({
                      ...prev,
                      moments: prev.moments.map((p) =>
                        p.id === postId ? { ...p, liked: !p.liked } : p
                      ),
                    }))
                  }
                  onComment={(postId, text) => void handleMomentComment(postId, text)}
                  onDeletePost={(postId) =>
                    setState((prev) => ({
                      ...prev,
                      moments: prev.moments.filter((p) => p.id !== postId),
                    }))
                  }
                />
              )}
            </div>
          )}

          {activeTab === 'memory' && storageStats && (
            <MemoryView
              fishName={state.personality.fishName}
              vitals={state.vitals}
              memories={state.memories}
              nicknames={state.nicknames}
              storageStats={storageStats}
              isBackfillingVectors={isBackfillingVectors}
              onAddMemory={(content, cat) => {
                addMemoryItem(content, cat, 'manual')
                showToast('📓 已寫入海馬體小本本')
              }}
              onDeleteMemory={(id) =>
                setState((prev) => ({
                  ...prev,
                  memories: prev.memories.filter((m) => m.id !== id),
                }))
              }
              onToggleMemoryTier={handleToggleMemoryTier}
              onBackfillVectors={() => void handleBackfillVectors()}
              onPinNickname={(id) =>
                setState((prev) => ({
                  ...prev,
                  nicknames: prev.nicknames.map((n) => ({
                    ...n,
                    pinned: n.id === id ? !n.pinned : false,
                  })),
                }))
              }
              onDeleteNickname={(id) =>
                setState((prev) => ({
                  ...prev,
                  nicknames: prev.nicknames.filter((n) => n.id !== id),
                }))
              }
              onAddNickname={(nick, reason) => {
                addNicknameItem(nick, reason, true)
                showToast(`🏷️ 已設定外號「${nick}」`)
              }}
              onExportMarkdown={() => {
                const md = exportMemoriesToMarkdown(
                  state.personality.fishName,
                  state.memories,
                  state.nicknames.map((n) => n.nickname)
                )
                void exportNativeOrWebTextFile('MEMORY.md', md, 'text/markdown;charset=utf-8', true)
                  .then((res) => {
                    showToast(`✅ 已匯出至 ${res.savedPath}`)
                  })
                  .catch((err) => {
                    showToast(err instanceof Error ? err.message : '匯出 MEMORY.md 失敗')
                  })
              }}
              onExportJson={() => {
                const filename = `aibo-fat-fish-backup-${new Date().toISOString().slice(0, 10)}.json`
                const payload = serializeBackupForExport(state)
                void exportNativeOrWebTextFile(filename, payload, 'application/json;charset=utf-8', true)
                  .then((res) => {
                    showToast(`✅ 已存至 ${res.savedPath}（已移除 API Key）`)
                  })
                  .catch((err) => {
                    showToast(err instanceof Error ? err.message : '匯出備份 JSON 失敗')
                  })
              }}
              onCopyJson={() => {
                const payload = serializeBackupForExport(state)
                void copyTextWithFallback(payload).then(() => {
                  showToast('📋 已複製完整備份 JSON（已移除 API Key），可直接貼上分享！')
                })
              }}
              onImportJson={(raw) => {
                try {
                  const imported = parseImportedBackup(raw, stateRef.current.settings)
                  setState(imported)
                  showToast('✅ 已還原備份資料（已保留原本的 API Key）！')
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '匯入失敗')
                }
              }}
            />
          )}

          {activeTab === 'lab' && (
            <PersonalityLabView
              personality={state.personality}
              snapshots={state.snapshots}
              activeSnapshotId={state.activeSnapshotId}
              onChangePersonality={(next) =>
                setState((prev) => ({ ...prev, personality: next }))
              }
              onSaveSnapshot={handleSaveSnapshot}
              onRestoreSnapshot={handleRestoreSnapshot}
              onDeleteSnapshot={(id) =>
                setState((prev) => ({
                  ...prev,
                  activeSnapshotId: prev.activeSnapshotId === id ? undefined : prev.activeSnapshotId,
                  snapshots: prev.snapshots.filter((s) => s.id !== id),
                }))
              }
              onAuditionPrompt={handleAuditionPrompt}
            />
          )}
        </Suspense>
      </main>

      <div className="bottom-dock-wrap">
        <nav className="bottom-nav" aria-label="主要導覽">
          <button
            type="button"
            className={`nav-item ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => {
              if (activeTab === 'chat' && stageMode !== 'hero') {
                setStageMode('hero')
              } else {
                setActiveTab('chat')
              }
            }}
          >
            <Fish size={18} />
            <span>寵物</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'sleep' ? 'active' : ''}`}
            onClick={() => setActiveTab('sleep')}
          >
            <Moon size={18} />
            <span>睡眠</span>
            {state.sleep.isSleeping && <span className="nav-badge">Z</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'moments' ? 'active' : ''}`}
            onClick={() => setActiveTab('moments')}
          >
            <Sparkles size={18} />
            <span>生活</span>
            {state.moments.length > 0 && <span className="nav-badge">{state.moments.length}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'memory' ? 'active' : ''}`}
            onClick={() => setActiveTab('memory')}
          >
            <BookHeart size={18} />
            <span>認識我</span>
            {state.memories.length > 0 && <span className="nav-badge">{state.memories.length}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'lab' ? 'active' : ''}`}
            onClick={() => setActiveTab('lab')}
          >
            <FlaskConical size={18} />
            <span>實驗室</span>
          </button>
        </nav>
      </div>

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            settings={state.settings}
            canNativeInstall={Boolean(installPrompt)}
            isInstalledPwa={isInstalledPwa}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            downloadingUpdate={downloadingUpdate}
            downloadProgress={downloadProgress}
            onCheckUpdate={() => void handleCheckUpdate()}
            onInstallUpdate={() => void handleInstallUpdate()}
            onTriggerInstall={() => void handleTriggerInstall()}
            onToggleNotifications={(en) => void handleToggleNotifications(en)}
            onTestNotification={() => void handleTestNotification()}
            onToast={showToast}
            onClose={() => setSettingsOpen(false)}
            onChangeSettings={(next) => setState((prev) => ({ ...prev, settings: next }))}
            onResetAllData={() => {
              const fresh = createInitialState()
              // Preserve user's API keys so they don't have to re-paste them after reset
              fresh.settings = structuredClone(stateRef.current.settings)
              setState(fresh)
              showToast('已重置為初始狀態，重新從零認識你！')
            }}
          />
        )}

        {miniGameOpen && (
          <FishMiniGameModal
            open={miniGameOpen}
            fishName={state.personality.fishName}
            userBestScore={state.life.userBestGameScore}
            fishBestScore={state.life.fishBestGameScore}
            scoreMultiplier={getHobbyGameplayBonuses(state.life.hobbies).gameScoreMultiplier}
            onFinishRound={handleFinishMiniGame}
            onShareResult={handleShareGameResult}
            onClose={() => setMiniGameOpen(false)}
          />
        )}

        {weatherModalOpen && (
          <WeatherModal
            open={weatherModalOpen}
            fishName={state.personality.fishName}
            weather={state.weather}
            isRefreshing={isRefreshingWeather}
            onRefreshAuto={() => void handleRefreshWeatherAuto()}
            onSelectCity={(city) => void handleSelectWeatherCity(city)}
            onChangeAccessoryMode={handleChangeAccessoryMode}
            onClose={() => setWeatherModalOpen(false)}
          />
        )}

        {hydrationModalOpen && (
          <HydrationModal
            open={hydrationModalOpen}
            fishName={state.personality.fishName}
            hydration={state.hydration}
            onLogDrink={handleLogWater}
            onUndoDrink={handleUndoWater}
            onChangeGoal={handleChangeWaterGoal}
            onClose={() => setHydrationModalOpen(false)}
          />
        )}

        {pomoModalOpen && (
          <PomodoroModal
            open={pomoModalOpen}
            fishName={state.personality.fishName}
            pomodoro={state.pomodoro}
            phase={pomoPhase}
            secondsLeft={
              pomoPhase === 'idle' ? state.pomodoro.focusPresetMin * 60 : pomoSecondsLeft
            }
            totalSeconds={
              pomoPhase === 'idle' ? state.pomodoro.focusPresetMin * 60 : pomoTotalSeconds
            }
            taskLabel={pomoTask}
            fishNote={pomoNote}
            onChangeTask={setPomoTask}
            onChangeFocusMin={handleChangePomodoroFocusMin}
            onChangeBreakMin={handleChangePomodoroBreakMin}
            onStartFocus={handleStartPomodoroFocus}
            onPauseToggle={handlePauseTogglePomodoro}
            onReset={handleResetPomodoro}
            onCompleteEarly={handleCompletePomodoroEarly}
            onStartBreak={handleStartPomodoroBreak}
            onSkipBreak={handleStartPomodoroFocus}
            onChatAboutFocus={() => {
              const latest = state.pomodoro.logs[0]
              setPomoModalOpen(false)
              setActiveTab('chat')
              void handleSend(
                latest
                  ? `剛跟你一起完成番茄鐘「${latest.taskLabel}」（${latest.minutes} 分鐘），今天已經累計 ${state.pomodoro.todaySessions} 顆共 ${state.pomodoro.todayMinutes} 分鐘啦！誇我一下～`
                  : `今天已經跟你一起專注 ${state.pomodoro.todaySessions} 顆番茄鐘共 ${state.pomodoro.todayMinutes} 分鐘啦！`,
                []
              )
            }}
            onClose={() => setPomoModalOpen(false)}
          />
        )}
      </Suspense>
    </div>
  )
}
