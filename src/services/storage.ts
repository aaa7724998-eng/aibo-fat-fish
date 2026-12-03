import { DEFAULT_PERSONALITY } from '../config/presets'
import { DEFAULT_SETTINGS } from '../config/providers'
import type { AppPersistedState, AppSettings, MemoryItem, ProviderId } from '../types/fish'
import { createInitialVitals } from './fishEngine'
import { normalizeMemoryItem } from './hippocampusMemory'
import { createInitialHydrationState, ensureHydrationToday } from './hydrationService'
import { createInitialLifeState, DEFAULT_HOBBIES } from './lifeEngine'
import { createInitialPomodoroState, ensurePomodoroToday } from './pomodoroService'
import { createInitialWeatherState } from './weatherService'
import { createStarterWishes } from './wishEngine'

const DB_NAME = 'aibo_fat_fish_db'
const STORE_NAME = 'state'
const STATE_KEY = 'main_v1'
const FALLBACK_LS_KEY = 'aibo_fat_fish_state_v1'
const CURRENT_VERSION = 1

export function createInitialState(): AppPersistedState {
  const personality = structuredClone(DEFAULT_PERSONALITY)
  return {
    version: CURRENT_VERSION,
    settings: structuredClone(DEFAULT_SETTINGS),
    personality,
    snapshots: [],
    vitals: createInitialVitals(),
    sleep: {
      isSleeping: false,
      sleepStartedAt: null,
      lastSyncedAt: null,
      sessions: [],
    },
    life: createInitialLifeState(personality),
    weather: createInitialWeatherState(),
    hydration: createInitialHydrationState(),
    pomodoro: createInitialPomodoroState(),
    wishes: createStarterWishes(),
    memories: [],
    nicknames: [],
    messages: [],
    moments: [],
    activeExpression: 'default',
  }
}

function mergeWithDefaults(raw: Partial<AppPersistedState> | null | undefined): AppPersistedState {
  const base = createInitialState()
  if (!raw || typeof raw !== 'object') return base

  const mergedPersonality = {
    ...base.personality,
    ...(raw.personality ?? {}),
    traits: {
      ...base.personality.traits,
      ...(raw.personality?.traits ?? {}),
    },
  }

  const rawLife = raw.life
  const mergedLife =
    rawLife && typeof rawLife === 'object'
      ? {
          hobbies:
            Array.isArray(rawLife.hobbies) && rawLife.hobbies.length > 0
              ? rawLife.hobbies
              : structuredClone(DEFAULT_HOBBIES),
          schedule:
            rawLife.schedule && Array.isArray(rawLife.schedule.blocks)
              ? rawLife.schedule
              : createInitialLifeState(mergedPersonality).schedule,
          logs: Array.isArray(rawLife.logs) ? rawLife.logs : [],
          artifacts: Array.isArray(rawLife.artifacts) ? rawLife.artifacts : [],
          userBestGameScore:
            typeof rawLife.userBestGameScore === 'number' ? rawLife.userBestGameScore : 0,
          fishBestGameScore:
            typeof rawLife.fishBestGameScore === 'number' ? rawLife.fishBestGameScore : 220,
          totalCompletedActivities:
            typeof rawLife.totalCompletedActivities === 'number'
              ? rawLife.totalCompletedActivities
              : 0,
        }
      : createInitialLifeState(mergedPersonality)

  const rawWeather = raw.weather
  const mergedWeather =
    rawWeather && typeof rawWeather === 'object'
      ? {
          current: rawWeather.current ?? null,
          accessoryMode:
            rawWeather.accessoryMode === 'umbrella' ||
            rawWeather.accessoryMode === 'sunglasses' ||
            rawWeather.accessoryMode === 'none'
              ? rawWeather.accessoryMode
              : ('auto' as const),
          manualCity: typeof rawWeather.manualCity === 'string' ? rawWeather.manualCity : '',
        }
      : createInitialWeatherState()

  const rawHydration = raw.hydration
  const mergedHydration =
    rawHydration && typeof rawHydration === 'object'
      ? ensureHydrationToday({
          dateKey:
            typeof rawHydration.dateKey === 'string'
              ? rawHydration.dateKey
              : base.hydration.dateKey,
          todayMl: typeof rawHydration.todayMl === 'number' ? rawHydration.todayMl : 0,
          goalMl:
            typeof rawHydration.goalMl === 'number' && rawHydration.goalMl >= 500
              ? rawHydration.goalMl
              : 2000,
          logs: Array.isArray(rawHydration.logs) ? rawHydration.logs : [],
          history: Array.isArray(rawHydration.history) ? rawHydration.history : [],
          streakDays: typeof rawHydration.streakDays === 'number' ? rawHydration.streakDays : 0,
          lastDrinkAt:
            typeof rawHydration.lastDrinkAt === 'number' ? rawHydration.lastDrinkAt : null,
        })
      : createInitialHydrationState()

  const rawPomo = raw.pomodoro
  const mergedPomodoro =
    rawPomo && typeof rawPomo === 'object'
      ? ensurePomodoroToday({
          dateKey:
            typeof rawPomo.dateKey === 'string' ? rawPomo.dateKey : base.pomodoro.dateKey,
          todayMinutes: typeof rawPomo.todayMinutes === 'number' ? rawPomo.todayMinutes : 0,
          todaySessions: typeof rawPomo.todaySessions === 'number' ? rawPomo.todaySessions : 0,
          totalSessions: typeof rawPomo.totalSessions === 'number' ? rawPomo.totalSessions : 0,
          totalMinutes: typeof rawPomo.totalMinutes === 'number' ? rawPomo.totalMinutes : 0,
          streakDays: typeof rawPomo.streakDays === 'number' ? rawPomo.streakDays : 0,
          focusPresetMin:
            typeof rawPomo.focusPresetMin === 'number' && rawPomo.focusPresetMin >= 5
              ? rawPomo.focusPresetMin
              : 25,
          breakPresetMin:
            typeof rawPomo.breakPresetMin === 'number' && rawPomo.breakPresetMin >= 1
              ? rawPomo.breakPresetMin
              : 5,
          logs: Array.isArray(rawPomo.logs) ? rawPomo.logs : [],
          history: Array.isArray(rawPomo.history) ? rawPomo.history : [],
          lastCompletedAt:
            typeof rawPomo.lastCompletedAt === 'number' ? rawPomo.lastCompletedAt : null,
        })
      : createInitialPomodoroState()

  return {
    version: CURRENT_VERSION,
    settings: {
      ...base.settings,
      ...(raw.settings ?? {}),
      providers: {
        gemini: { ...base.settings.providers.gemini, ...(raw.settings?.providers?.gemini ?? {}) },
        deepseek: { ...base.settings.providers.deepseek, ...(raw.settings?.providers?.deepseek ?? {}) },
        openai: { ...base.settings.providers.openai, ...(raw.settings?.providers?.openai ?? {}) },
        claude: { ...base.settings.providers.claude, ...(raw.settings?.providers?.claude ?? {}) },
      },
    },
    personality: mergedPersonality,
    snapshots: Array.isArray(raw.snapshots) ? raw.snapshots : [],
    vitals: {
      ...base.vitals,
      ...(raw.vitals ?? {}),
    },
    sleep: {
      ...base.sleep,
      ...(raw.sleep ?? {}),
      sessions: Array.isArray(raw.sleep?.sessions) ? raw.sleep.sessions : [],
    },
    life: mergedLife,
    weather: mergedWeather,
    hydration: mergedHydration,
    pomodoro: mergedPomodoro,
    wishes: Array.isArray(raw.wishes) ? raw.wishes : createStarterWishes(),
    memories: Array.isArray(raw.memories)
      ? raw.memories.map((m, idx) => normalizeMemoryItem(m, idx))
      : [],
    nicknames: Array.isArray(raw.nicknames) ? raw.nicknames : [],
    messages: Array.isArray(raw.messages) ? raw.messages : [],
    moments: Array.isArray(raw.moments) ? raw.moments : [],
    activeExpression: raw.activeExpression ?? 'default',
    activeSnapshotId: typeof raw.activeSnapshotId === 'string' ? raw.activeSnapshotId : undefined,
  }
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function loadPersistedState(): Promise<AppPersistedState> {
  const db = await openDb()
  if (db) {
    const idbData = await new Promise<Partial<AppPersistedState> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const getReq = store.get(STATE_KEY)
        getReq.onsuccess = () => resolve((getReq.result as Partial<AppPersistedState>) ?? null)
        getReq.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
    db.close()
    if (idbData) return mergeWithDefaults(idbData)
  }

  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY)
    if (raw) {
      const migrated = mergeWithDefaults(JSON.parse(raw) as Partial<AppPersistedState>)
      // One-time seamless migration from legacy localStorage into high-capacity IndexedDB
      void savePersistedState(migrated)
      return migrated
    }
  } catch {
    // ignore corrupted localStorage
  }

  return createInitialState()
}

export async function savePersistedState(state: AppPersistedState): Promise<void> {
  // High-capacity IndexedDB keeps up to 600 messages (with full images) & all 256-dim semantic vectors
  const clean: AppPersistedState = {
    ...state,
    messages: state.messages.slice(-600).map((m) => ({ ...m, isStreaming: false })),
  }

  let savedToIdb = false
  const db = await openDb()
  if (db) {
    savedToIdb = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(clean, STATE_KEY)
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
    db.close()
  }

  // Keep a compact emergency backup in localStorage (stripped of heavy images, SVGs & float vectors)
  // so localStorage never hits the ~5MB browser quota ceiling even with hundreds of photos & vectors
  try {
    const lite: AppPersistedState = {
      ...clean,
      memories: clean.memories.map((m) => ({
        ...m,
        embedding: undefined,
      })),
      life: {
        ...clean.life,
        artifacts: (clean.life.artifacts ?? []).slice(0, 12).map((a) => ({
          ...a,
          svgMarkup: undefined,
        })),
      },
      messages: clean.messages.slice(savedToIdb ? -30 : -60).map((m) => ({
        ...m,
        images: undefined,
      })),
    }
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(lite))
  } catch {
    // ignore quota errors when IndexedDB is primary
  }
}

export interface StorageDiagnostics {
  engine: 'IndexedDB' | 'localStorage'
  memoryCount: number
  coreCount: number
  archivalCount: number
  vectorizedCount: number
  messageCount: number
  approxKb: number
}

export function getStorageDiagnostics(state: AppPersistedState): StorageDiagnostics {
  const normalized = state.memories.map((m, idx) => normalizeMemoryItem(m, idx))
  const coreCount = normalized.filter((m) => m.tier === 'core').length
  const archivalCount = normalized.length - coreCount
  const vectorizedCount = normalized.filter(
    (m) => Array.isArray(m.embedding) && m.embedding.length > 0
  ).length

  let approxBytes = 0
  try {
    approxBytes = JSON.stringify(state).length
  } catch {
    approxBytes = 0
  }

  return {
    engine: isIndexedDbAvailable() ? 'IndexedDB' : 'localStorage',
    memoryCount: normalized.length,
    coreCount,
    archivalCount,
    vectorizedCount,
    messageCount: state.messages.length,
    approxKb: Math.max(1, Math.round(approxBytes / 1024)),
  }
}

export function exportMemoriesToMarkdown(
  fishName: string,
  memories: MemoryItem[],
  nicknames: string[]
): string {
  const grouped: Record<string, MemoryItem[]> = {}
  for (const m of memories) {
    if (!grouped[m.category]) grouped[m.category] = []
    grouped[m.category].push(m)
  }

  const categoryTitles: Record<string, string> = {
    identity: '基本認識',
    preference: '喜好與口味',
    habit: '日常習慣',
    goal: '目標與計畫',
    event: '近期發生的事',
    dislike: '地雷與不喜歡',
  }

  const lines: string[] = [
    `# ${fishName} 的魚片觀察小本本 (MEMORY.md)`,
    '',
    `> 匯出時間：${new Date().toLocaleString('zh-TW')}`,
    `> 秘密外號清單：${nicknames.length > 0 ? nicknames.join('、') : '尚無'}`,
    '',
  ]

  for (const [cat, label] of Object.entries(categoryTitles)) {
    const list = grouped[cat]
    if (!list || list.length === 0) continue
    lines.push(`## ${label}`)
    for (const item of list) {
      const tierTag = item.tier === 'core' ? '⭐ ' : ''
      lines.push(`- ${tierTag}${item.content}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

const PROVIDER_IDS: ProviderId[] = ['gemini', 'deepseek', 'openai', 'claude']

export function serializeBackupForExport(
  state: AppPersistedState,
  options: { includeApiKeys?: boolean } = {}
): string {
  const cloned = structuredClone(state)
  // Keep backup JSON crisp & human-readable; 256-dim semantic vectors auto-rebuild after import
  cloned.memories = cloned.memories.map((m) => ({
    ...m,
    embedding: undefined,
    embeddingModel: undefined,
  }))
  if (!options.includeApiKeys) {
    for (const pid of PROVIDER_IDS) {
      if (cloned.settings.providers[pid]) {
        cloned.settings.providers[pid].apiKey = ''
      }
    }
  }
  return JSON.stringify(cloned, null, 2)
}

export function parseImportedBackup(
  rawJson: string,
  existingSettings?: AppSettings
): AppPersistedState {
  const parsed = JSON.parse(rawJson) as Partial<AppPersistedState>
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('備份檔格式不正確')
  }
  const merged = mergeWithDefaults(parsed)
  if (existingSettings) {
    for (const pid of PROVIDER_IDS) {
      if (!merged.settings.providers[pid].apiKey.trim()) {
        merged.settings.providers[pid].apiKey = existingSettings.providers[pid]?.apiKey ?? ''
      }
    }
  }
  return merged
}
