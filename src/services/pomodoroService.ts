import type { PomodoroDayHistory, PomodoroLogEntry, PomodoroState } from '../types/fish'
import { uid } from '../utils/id'
import { formatLocalDateKey } from './lifeEngine'

export const FOCUS_PRESETS = [
  { minutes: 15, label: '15分 暖身', emoji: '⚡' },
  { minutes: 25, label: '25分 經典', emoji: '🍅' },
  { minutes: 45, label: '45分 心流', emoji: '🔥' },
  { minutes: 50, label: '50分 學霸', emoji: '🏆' },
] as const

export const BREAK_PRESETS = [5, 10] as const

export const FOCUS_TASK_SUGGESTIONS = [
  '專心工作',
  '寫程式',
  '讀書複習',
  '整理筆記',
  '畫畫創作',
  '處理雜事',
] as const

export function createInitialPomodoroState(now: Date = new Date()): PomodoroState {
  return {
    dateKey: formatLocalDateKey(now),
    todayMinutes: 0,
    todaySessions: 0,
    totalSessions: 0,
    totalMinutes: 0,
    streakDays: 0,
    focusPresetMin: 25,
    breakPresetMin: 5,
    logs: [],
    history: [],
    lastCompletedAt: null,
  }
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

export function ensurePomodoroToday(
  state: PomodoroState,
  now: Date = new Date()
): PomodoroState {
  const todayKey = formatLocalDateKey(now)
  if (state.dateKey === todayKey) return state

  const nextHistory: PomodoroDayHistory[] = [...state.history]
  if (state.todaySessions > 0) {
    const idx = nextHistory.findIndex((h) => h.dateKey === state.dateKey)
    const entry: PomodoroDayHistory = {
      dateKey: state.dateKey,
      sessions: state.todaySessions,
      minutes: state.todayMinutes,
    }
    if (idx >= 0) {
      nextHistory[idx] = entry
    } else {
      nextHistory.unshift(entry)
    }
  }

  const keptStreak = state.todaySessions > 0 && isConsecutiveDateKey(state.dateKey, todayKey)
  return {
    ...state,
    dateKey: todayKey,
    todayMinutes: 0,
    todaySessions: 0,
    logs: [],
    history: nextHistory.slice(0, 14),
    streakDays: keptStreak ? state.streakDays : 0,
  }
}

export function recordPomodoroSession(
  rawState: PomodoroState,
  opts: { minutes: number; taskLabel: string },
  now: Date = new Date()
): {
  pomodoro: PomodoroState
  entry: PomodoroLogEntry
  isFirstToday: boolean
} {
  const base = ensurePomodoroToday(rawState, now)
  const minutes = Math.max(1, Math.min(120, Math.round(opts.minutes)))
  const taskLabel = opts.taskLabel.trim().slice(0, 28) || '專注時間'
  const isFirstToday = base.todaySessions === 0

  const entry: PomodoroLogEntry = {
    id: uid('pomo'),
    taskLabel,
    minutes,
    completedAt: now.getTime(),
  }

  return {
    pomodoro: {
      ...base,
      todayMinutes: base.todayMinutes + minutes,
      todaySessions: base.todaySessions + 1,
      totalSessions: base.totalSessions + 1,
      totalMinutes: base.totalMinutes + minutes,
      streakDays: isFirstToday ? base.streakDays + 1 : base.streakDays,
      logs: [entry, ...base.logs].slice(0, 30),
      lastCompletedAt: now.getTime(),
    },
    entry,
    isFirstToday,
  }
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function getPomodoroFishComment(
  phase: 'start' | 'finish' | 'break_done',
  taskLabel: string,
  minutes: number,
  todaySessions: number
): string {
  const cleanTask = taskLabel.trim() || '專注任務'
  if (phase === 'start') {
    return `好！這 ${minutes} 分鐘本鯨乖乖趴在書桌旁陪你「${cleanTask}」，不准偷滑手機喔 🍅✨`
  }
  if (phase === 'finish') {
    return `🎉 叮咚！完成 ${minutes} 分鐘「${cleanTask}」（今天第 ${todaySessions} 顆番茄啦）！快起來伸個懶腰喝口水，本鯨先吃慶功白飯囉 🍚`
  }
  return `🫧 摸魚休息時間到囉！充飽電的話要不要再一起開下一顆番茄？`
}

export function summarizePomodoroForPrompt(state?: PomodoroState | null): string {
  if (!state) return ''
  if (state.todaySessions === 0 && state.totalSessions === 0) return ''
  const latest = state.logs[0]
  if (state.todaySessions === 0) {
    return `累計已一起完成 ${state.totalSessions} 顆番茄鐘（共 ${state.totalMinutes} 分鐘），今天還沒開工第一顆。`
  }
  return `今天已一起完成 ${state.todaySessions} 顆番茄鐘（專注 ${state.todayMinutes} 分鐘${
    state.streakDays >= 2 ? `，連續專注 ${state.streakDays} 天` : ''
  }${latest ? `，最近一次是「${latest.taskLabel}」${latest.minutes} 分鐘` : ''}）。`
}

export function playPomodoroChime(kind: 'finish' | 'break_done' = 'finish'): void {
  if (typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const freqs =
      kind === 'finish' ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 783.99, 659.25]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      const t = now + idx * 0.14
      osc.frequency.setValueAtTime(f, t)
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.38)
    })
    window.setTimeout(() => void ctx.close(), 1200)
  } catch {
    // ignore audio restrictions
  }
}
