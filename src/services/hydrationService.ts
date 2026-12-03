import type { HydrationState, WaterDayHistory, WaterLogEntry } from '../types/fish'
import { uid } from '../utils/id'
import { formatLocalDateKey } from './lifeEngine'

export const CUP_ML = 250

export const DRINK_PRESETS = [
  { ml: 100, label: '一口潤喉', emoji: '💧' },
  { ml: 250, label: '一杯開水', emoji: '🥤' },
  { ml: 350, label: '半瓶水壺', emoji: '🍼' },
  { ml: 500, label: '大口乾杯', emoji: '🫧' },
] as const

export const GOAL_PRESETS = [1500, 2000, 2500, 3000] as const

export function createInitialHydrationState(now: Date = new Date()): HydrationState {
  return {
    dateKey: formatLocalDateKey(now),
    todayMl: 0,
    goalMl: 2000,
    logs: [],
    history: [],
    streakDays: 0,
    lastDrinkAt: null,
  }
}

export function mlToCups(ml: number): number {
  return Number((Math.max(0, ml) / CUP_ML).toFixed(1))
}

export function getHydrationPercent(state?: HydrationState | null): number {
  if (!state || state.goalMl <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((state.todayMl / state.goalMl) * 100)))
}

function isConsecutiveDateKey(prevDateKey: string, nextDateKey: string): boolean {
  const parseUtcDay = (key: string): number | null => {
    const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!m) return null
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000)
  }
  const prevDay = parseUtcDay(prevDateKey)
  const nextDay = parseUtcDay(nextDateKey)
  if (prevDay === null || nextDay === null) return false
  return nextDay - prevDay === 1
}

/**
 * Pure daily rollover check: archives previous day's total into `history`
 * when the local calendar date changes, and resets today's intake cleanly.
 */
export function ensureHydrationToday(
  state: HydrationState,
  now: Date = new Date()
): HydrationState {
  const todayKey = formatLocalDateKey(now)
  if (state.dateKey === todayKey) return state

  const nextHistory: WaterDayHistory[] = [...state.history]
  if (state.todayMl > 0) {
    const existingIdx = nextHistory.findIndex((h) => h.dateKey === state.dateKey)
    const entry: WaterDayHistory = {
      dateKey: state.dateKey,
      totalMl: state.todayMl,
      goalMl: state.goalMl,
      cups: mlToCups(state.todayMl),
    }
    if (existingIdx >= 0) {
      nextHistory[existingIdx] = entry
    } else {
      nextHistory.unshift(entry)
    }
  }

  // Keep streak ONLY if yesterday (exact consecutive calendar day) hit the goal
  const prevMetGoal = state.todayMl >= state.goalMl
  const isConsecutiveDay = isConsecutiveDateKey(state.dateKey, todayKey)
  return {
    ...state,
    dateKey: todayKey,
    todayMl: 0,
    logs: [],
    history: nextHistory.slice(0, 14),
    streakDays: prevMetGoal && isConsecutiveDay ? state.streakDays : 0,
  }
}

export function logWaterDrink(
  rawState: HydrationState,
  opts: { ml: number; label: string; emoji: string },
  now: Date = new Date()
): {
  hydration: HydrationState
  justHitGoal: boolean
  entry: WaterLogEntry
} {
  const base = ensureHydrationToday(rawState, now)
  const ml = Math.max(20, Math.min(2000, Math.round(opts.ml)))
  const prevMetGoal = base.todayMl >= base.goalMl
  const nextMl = base.todayMl + ml
  const nowMetGoal = nextMl >= base.goalMl
  const justHitGoal = !prevMetGoal && nowMetGoal

  const entry: WaterLogEntry = {
    id: uid('water'),
    ml,
    label: opts.label,
    emoji: opts.emoji,
    at: now.getTime(),
  }

  return {
    hydration: {
      ...base,
      todayMl: nextMl,
      logs: [entry, ...base.logs].slice(0, 40),
      streakDays: justHitGoal ? base.streakDays + 1 : base.streakDays,
      lastDrinkAt: now.getTime(),
    },
    justHitGoal,
    entry,
  }
}

export function undoLastWaterDrink(
  rawState: HydrationState,
  now: Date = new Date()
): HydrationState {
  const base = ensureHydrationToday(rawState, now)
  if (base.logs.length === 0) return base
  const [removed, ...rest] = base.logs
  const wasMetGoal = base.todayMl >= base.goalMl
  const nextMl = Math.max(0, base.todayMl - removed.ml)
  const stillMetGoal = nextMl >= base.goalMl

  return {
    ...base,
    todayMl: nextMl,
    logs: rest,
    streakDays: wasMetGoal && !stillMetGoal ? Math.max(0, base.streakDays - 1) : base.streakDays,
    lastDrinkAt: rest[0]?.at ?? null,
  }
}

export function getHydrationFishCheers(
  state: HydrationState,
  addedMl: number,
  justHitGoal: boolean
): string {
  const cups = mlToCups(state.todayMl)
  const goalCups = mlToCups(state.goalMl)
  const pct = getHydrationPercent(state)

  if (justHitGoal) {
    return `🎉🫧 咕嚕咕嚕乾杯！今天喝滿 ${state.todayMl} ml（${cups} 杯）達成目標啦！本鯨幫你吐一串超級大泡泡慶祝 💧✨`
  }
  if (pct >= 100) {
    return `🫧 又多喝了 ${addedMl} ml！今天累計 ${state.todayMl} ml 超越目標，水潤度滿分喔 💧`
  }
  if (pct >= 60) {
    return `🫧 乾杯＋${addedMl} ml！今天已經 ${cups}/${goalCups} 杯（${pct}%），再接再厲本鯨陪你一起吐泡泡～`
  }
  return `💧 咕嚕咕嚕＋${addedMl} ml！本鯨也跟著吐泡泡乾杯囉 🫧（今日 ${state.todayMl}/${state.goalMl} ml）`
}

export function playBubbleCheersSfx(): void {
  if (typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    // Two cute rising water bubble "bloop-bloop!" tones
    const freqs = [
      { start: 340, end: 680, offset: 0 },
      { start: 460, end: 920, offset: 0.11 },
    ]
    for (const f of freqs) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f.start, now + f.offset)
      osc.frequency.exponentialRampToValueAtTime(f.end, now + f.offset + 0.095)
      gain.gain.setValueAtTime(0.001, now + f.offset)
      gain.gain.exponentialRampToValueAtTime(0.11, now + f.offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + f.offset + 0.1)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + f.offset)
      osc.stop(now + f.offset + 0.11)
    }
    window.setTimeout(() => void ctx.close(), 320)
  } catch {
    // ignore
  }
}

export function summarizeHydrationForPrompt(
  state?: HydrationState | null,
  now: Date = new Date()
): string {
  if (!state) return ''
  const cur = ensureHydrationToday(state, now)
  const pct = getHydrationPercent(cur)
  const cups = mlToCups(cur.todayMl)
  const goalCups = mlToCups(cur.goalMl)
  const hour = now.getHours()
  const hoursSinceDrink = cur.lastDrinkAt
    ? Math.round(((now.getTime() - cur.lastDrinkAt) / 3_600_000) * 10) / 10
    : null

  let nudge = ''
  if (pct >= 100) {
    nudge = '今天已經喝水達標，聊到時可以大大誇獎對方！'
  } else if (hoursSinceDrink !== null && hoursSinceDrink < 1) {
    nudge = '對方剛剛才補過水，水分狀態清爽良好。'
  } else if (hour >= 13 && pct < 35 && (hoursSinceDrink === null || hoursSinceDrink >= 2)) {
    nudge = '今天水分補充還比較少，聊到天氣熱或生活作息時可以順口邀請對方喝一口水跟你吐泡泡乾杯。'
  } else if (hoursSinceDrink !== null && hoursSinceDrink >= 3) {
    nudge = `距離上次喝水已經 ${hoursSinceDrink} 小時，聊到時機合適可以溫柔提醒補口水。`
  }

  return `使用者今日喝水進度：${cur.todayMl}/${cur.goalMl} ml（約 ${cups}/${goalCups} 杯，完成 ${pct}%${cur.streakDays > 0 ? `，連續達標 ${cur.streakDays} 天` : ''}）。${nudge}`.trim()
}

export function getShortHydrationSummary(
  state?: HydrationState | null,
  now: Date = new Date()
): string {
  if (!state) return ''
  const cur = ensureHydrationToday(state, now)
  const pct = getHydrationPercent(cur)
  return `今日喝水 ${cur.todayMl}/${cur.goalMl}ml (${pct}%)`
}
