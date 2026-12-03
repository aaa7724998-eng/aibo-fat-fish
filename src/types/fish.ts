export type ProviderId = 'gemini' | 'deepseek' | 'openai' | 'claude'

export interface ModelOption {
  id: string
  label: string
  tagline: string
  freeRpd?: number
  freeRpm?: number
}

export interface ProviderMeta {
  id: ProviderId
  name: string
  shortName: string
  tier: 'primary' | 'advanced'
  description: string
  defaultBaseUrl: string
  keyPlaceholder: string
  docsUrl: string
  models: ModelOption[]
}

export interface ProviderConfig {
  apiKey: string
  baseUrl: string
  selectedModel: string
  customModel: string
}

export type ThemeMode = 'system' | 'light' | 'dark'

export interface AppSettings {
  activeProvider: ProviderId
  providers: Record<ProviderId, ProviderConfig>
  temperature: number
  theme: ThemeMode
  live2dEnabled: boolean
  showInnerOsByDefault: boolean
  notificationsEnabled: boolean
  backgroundMemoryExtraction: boolean
  ttsEnabled: boolean
  ttsAutoSpeak: boolean
  ttsRate: number
  ttsPitch: number
}

export type ExpressionId =
  | 'default'
  | '3clever'
  | '4OAO'
  | '5QAQ'
  | '6i gi a ri'
  | '7keyboard'
  | '1desk'
  | '2mic'

export interface PersonalityTraits {
  /** 傲嬌・口嫌體正直 (0-100) */
  tsundere: number
  /** 嘴賤・吐槽毒舌 (0-100) */
  roast: number
  /** 摸魚・懶散擺爛 (0-100) */
  laziness: number
  /** 白飯・吃貨 Token 執念 (0-100) */
  riceObsession: number
  /** 內心戲・話癆 OS 濃度 (0-100) */
  innerOs: number
  /** 溫柔・黏人撒嬌 (0-100) */
  affection: number
}

export interface PersonalityConfig {
  fishName: string
  userCallsign: string
  presetId: string
  traits: PersonalityTraits
  customPrompt: string
  catchphrases: string
  avoidWords: string
  enableInnerOs: boolean
}

export interface PersonalityPreset {
  id: string
  name: string
  badge: string
  tagline: string
  traits: PersonalityTraits
  catchphrases: string
  customPrompt: string
}

export interface PersonalitySnapshot {
  id: string
  name: string
  note: string
  createdAt: number
  config: PersonalityConfig
  goodCount: number
  badCount: number
}

export interface FishVitals {
  /** Current body weight in kg (starts at 38.0 kg, grows with tokens & rice bowls) */
  weightKg: number
  totalTokensFed: number
  todayTokensFed: number
  todayDateKey: string
  riceBowlsTotal: number
  riceBowlsToday: number
  /** 0 - 100 fullness */
  fullness: number
  /** -1 to +1 emotional valence */
  mood: number
  moodLabel: string
  pokeCount: number
  totalTurns: number
  firstMetAt: number
  lastActiveAt: number
}

export type MemoryCategory = 'identity' | 'preference' | 'habit' | 'goal' | 'event' | 'dislike'
export type MemoryTier = 'core' | 'archival'

export interface MemoryItem {
  id: string
  content: string
  category: MemoryCategory
  confidence: number
  source: 'auto' | 'tool' | 'manual'
  createdAt: number
  updatedAt: number
  /** Hippocampus memory tier: 'core' is always active; 'archival' is semantically awakened on demand */
  tier?: MemoryTier
  /** 0..1 salience weight */
  importance?: number
  /** Number of times this memory was recalled during conversation */
  recallCount?: number
  lastRecalledAt?: number
  /** Compact 256-dim L2-normalized semantic vector persisted in IndexedDB */
  embedding?: number[]
  embeddingModel?: string
}

export interface NicknameRecord {
  id: string
  nickname: string
  reason: string
  createdAt: number
  pinned?: boolean
}

export interface ChatImage {
  id: string
  mimeType: string
  base64: string
  previewUrl: string
}

export type FeedbackRating = 'up' | 'down'

export interface MessageFeedback {
  rating: FeedbackRating
  tag?: string
  at: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  innerOs?: string
  expression?: ExpressionId
  images?: ChatImage[]
  tokensUsed?: number
  /** Archival memory snippets genuinely awakened by Hippocampus on this turn */
  recalledMemories?: string[]
  /** Live web search labels actually executed by tools on this turn */
  webSearches?: string[]
  createdAt: number
  isError?: boolean
  isStreaming?: boolean
  feedback?: MessageFeedback
  presetSnapshotId?: string
}

export interface MomentComment {
  id: string
  author: 'user' | 'fish'
  authorName: string
  text: string
  createdAt: number
}

export interface MomentPost {
  id: string
  content: string
  innerOs?: string
  expression: ExpressionId
  moodTag: string
  stats: {
    riceBowlsToday: number
    tokensToday: number
    weightKg: number
    stageLabel: string
    relationshipLabel: string
  }
  liked: boolean
  comments: MomentComment[]
  createdAt: number
}

export interface SleepSession {
  id: string
  startTimeMs: number
  endTimeMs: number
  durationMin: number
  deepMin: number
  remMin: number
  lightMin: number
  awakeMin: number
  source: 'health_connect' | 'manual'
  sourceLabel?: string
  score: number
}

export interface SleepState {
  isSleeping: boolean
  sleepStartedAt: number | null
  lastSyncedAt: number | null
  sessions: SleepSession[]
}

export type HobbyCategory =
  | 'gaming'
  | 'anime'
  | 'cooking'
  | 'music'
  | 'art'
  | 'reading'
  | 'custom'

export interface FishHobby {
  id: string
  name: string
  emoji: string
  category: HobbyCategory
  description: string
  expression: ExpressionId
  level: number
  xp: number
  totalSessions: number
  enabled: boolean
  isCustom?: boolean
}

export type ScheduleBlockStatus = 'upcoming' | 'active' | 'done'

export interface ScheduleBlock {
  id: string
  startMin: number
  endMin: number
  title: string
  detail: string
  innerThought: string
  hobbyId?: string
  emoji: string
  expression: ExpressionId
  status: ScheduleBlockStatus
  outcomeLog?: string
  joinedByUser?: boolean
  completedAt?: number
}

export interface DailySchedule {
  dateKey: string
  themeTitle: string
  plannedBy: 'auto' | 'ai'
  generatedAt: number
  blocks: ScheduleBlock[]
}

export interface LifeLogEntry {
  id: string
  dateKey: string
  timeLabel: string
  emoji: string
  title: string
  outcome: string
  xpGained: number
  hobbyName?: string
  joinedByUser?: boolean
  createdAt: number
}

export type ArtifactKind = 'anime' | 'wiki' | 'music' | 'art' | 'game'

export interface HobbyArtifact {
  id: string
  kind: ArtifactKind
  hobbyId?: string
  title: string
  subtitle?: string
  summary: string
  fishReview: string
  imageUrl?: string
  sourceUrl?: string
  audioPreviewUrl?: string
  svgMarkup?: string
  badge?: string
  score?: number
  createdAt: number
}

export interface FishLifeState {
  hobbies: FishHobby[]
  schedule: DailySchedule
  logs: LifeLogEntry[]
  artifacts: HobbyArtifact[]
  userBestGameScore: number
  fishBestGameScore: number
  totalCompletedActivities: number
}

export type WishCategory = 'appearance' | 'entertainment' | 'tool' | 'device' | 'companion'

export type WishStatus = 'pending' | 'building' | 'fulfilled'

export interface FishWish {
  id: string
  title: string
  reason: string
  innerOs?: string
  category: WishCategory
  emoji: string
  status: WishStatus
  source: 'chat' | 'ai' | 'starter' | 'manual'
  createdAt: number
  fulfilledAt?: number
}

export type WeatherCondition =
  | 'sunny'
  | 'cloudy'
  | 'rainy'
  | 'storm'
  | 'snowy'
  | 'clear_night'

export type WeatherAccessoryMode = 'auto' | 'umbrella' | 'sunglasses' | 'none'

export interface WeatherSnapshot {
  city: string
  latitude: number
  longitude: number
  temperatureC: number
  apparentC: number
  weatherCode: number
  condition: WeatherCondition
  conditionLabel: string
  emoji: string
  isDay: boolean
  precipProbPct: number
  windKmh: number
  updatedAt: number
  source: 'gps' | 'ip' | 'manual'
}

export interface WeatherState {
  current: WeatherSnapshot | null
  accessoryMode: WeatherAccessoryMode
  manualCity: string
}

export interface WaterLogEntry {
  id: string
  ml: number
  label: string
  emoji: string
  at: number
}

export interface WaterDayHistory {
  dateKey: string
  totalMl: number
  goalMl: number
  cups: number
}

export interface HydrationState {
  dateKey: string
  todayMl: number
  goalMl: number
  logs: WaterLogEntry[]
  history: WaterDayHistory[]
  streakDays: number
  lastDrinkAt: number | null
}

export interface PomodoroLogEntry {
  id: string
  taskLabel: string
  minutes: number
  completedAt: number
}

export interface PomodoroDayHistory {
  dateKey: string
  sessions: number
  minutes: number
}

export interface PomodoroState {
  dateKey: string
  todayMinutes: number
  todaySessions: number
  totalSessions: number
  totalMinutes: number
  streakDays: number
  focusPresetMin: number
  breakPresetMin: number
  logs: PomodoroLogEntry[]
  history: PomodoroDayHistory[]
  lastCompletedAt: number | null
}

export type NavTab = 'chat' | 'sleep' | 'moments' | 'memory' | 'lab'

export interface AppPersistedState {
  version: number
  settings: AppSettings
  personality: PersonalityConfig
  snapshots: PersonalitySnapshot[]
  vitals: FishVitals
  sleep: SleepState
  life: FishLifeState
  weather: WeatherState
  hydration: HydrationState
  pomodoro: PomodoroState
  wishes: FishWish[]
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  messages: ChatMessage[]
  moments: MomentPost[]
  activeExpression: ExpressionId
  activeSnapshotId?: string
}
