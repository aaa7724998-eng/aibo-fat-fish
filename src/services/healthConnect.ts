import { Capacitor, registerPlugin } from '@capacitor/core'
import type { PersonalityConfig, SleepSession } from '../types/fish'

interface RawHealthSleepSession {
  id: string
  startTimeMs: number
  endTimeMs: number
  durationMin: number
  deepMin: number
  remMin: number
  lightMin: number
  awakeMin: number
  source: string
  title?: string
}

interface FishHealthConnectPluginInterface {
  checkStatus: () => Promise<{
    available: boolean
    status: 'available' | 'update_required' | 'unavailable'
    granted: boolean
    readGranted?: boolean
    writeGranted?: boolean
  }>
  requestPermissions: () => Promise<{
    granted: boolean
    readGranted?: boolean
    writeGranted?: boolean
  }>
  openHealthConnectSettings: () => Promise<{ opened: boolean }>
  readSleepSessions: (opts: { days: number }) => Promise<{ sessions: RawHealthSleepSession[] }>
  writeSleepSession: (opts: {
    startTimeMs: number
    endTimeMs: number
    notes?: string
  }) => Promise<{ written: boolean }>
}

const FishHealthConnect = registerPlugin<FishHealthConnectPluginInterface>('FishHealthConnect')

export interface HealthConnectStatus {
  isNative: boolean
  available: boolean
  status: 'available' | 'update_required' | 'unavailable' | 'web'
  granted: boolean
  writeGranted: boolean
}

export function computeSleepScore(params: {
  durationMin: number
  startTimeMs: number
  deepMin?: number
  remMin?: number
}): number {
  const hours = params.durationMin / 60
  // Duration score (up to 65 pts, ideal 7-9h)
  let durScore = 65
  if (hours < 7) {
    durScore = Math.max(12, Math.round((hours / 7) * 65))
  } else if (hours > 9.5) {
    durScore = Math.max(40, Math.round(65 - (hours - 9.5) * 8))
  }

  // Bedtime regularity score (up to 20 pts, ideal 22:00 - 00:30)
  const startHour = new Date(params.startTimeMs).getHours()
  let bedScore = 20
  if (startHour >= 22 || startHour === 0) {
    bedScore = 20
  } else if (startHour === 1) {
    bedScore = 13
  } else if (startHour >= 2 && startHour < 6) {
    bedScore = 6
  } else {
    bedScore = 14
  }

  // Stage quality bonus (up to 15 pts)
  const qualityMin = (params.deepMin ?? 0) + (params.remMin ?? 0)
  const stageScore =
    qualityMin > 0 && params.durationMin > 0
      ? Math.min(15, Math.round((qualityMin / params.durationMin) * 42))
      : 11

  return Math.max(20, Math.min(100, durScore + bedScore + stageScore))
}

function formatSourceLabel(pkg: string): string {
  const lower = pkg.toLowerCase()
  if (lower.includes('xiaomi') || lower.includes('mi.health')) return '小米運動健康'
  if (lower.includes('shealth') || lower.includes('samsung')) return 'Samsung Health'
  if (lower.includes('fitbit')) return 'Fitbit'
  if (lower.includes('garmin')) return 'Garmin'
  if (lower.includes('fitness')) return 'Google Fit'
  if (lower.includes('aibofatfish')) return 'Aibo 睡眠陪伴'
  return pkg ? pkg.split('.').slice(-1)[0] : 'Health Connect'
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  if (!Capacitor.isNativePlatform()) {
    return {
      isNative: false,
      available: false,
      status: 'web',
      granted: false,
      writeGranted: false,
    }
  }
  try {
    const res = await FishHealthConnect.checkStatus()
    return {
      isNative: true,
      available: Boolean(res.available),
      status: res.status ?? 'unavailable',
      granted: Boolean(res.granted),
      writeGranted: Boolean(res.writeGranted),
    }
  } catch {
    return {
      isNative: true,
      available: false,
      status: 'unavailable',
      granted: false,
      writeGranted: false,
    }
  }
}

export async function requestSleepAccess(): Promise<{ granted: boolean; writeGranted: boolean }> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('網頁版無法直接讀取 Android 健康系統，請在安裝後的 Android APK 中操作。')
  }
  const res = await FishHealthConnect.requestPermissions()
  return {
    granted: Boolean(res.granted),
    writeGranted: Boolean(res.writeGranted),
  }
}

export async function openHealthConnectApp(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await FishHealthConnect.openHealthConnectSettings()
}

export async function syncHealthConnectSleep(days = 7): Promise<SleepSession[]> {
  if (!Capacitor.isNativePlatform()) return []
  const res = await FishHealthConnect.readSleepSessions({ days })
  const list = Array.isArray(res?.sessions) ? res.sessions : []
  return list.map((raw) => ({
    id: raw.id || `hc_${raw.startTimeMs}`,
    startTimeMs: raw.startTimeMs,
    endTimeMs: raw.endTimeMs,
    durationMin: Math.max(1, Math.round(raw.durationMin)),
    deepMin: Math.max(0, Math.round(raw.deepMin || 0)),
    remMin: Math.max(0, Math.round(raw.remMin || 0)),
    lightMin: Math.max(0, Math.round(raw.lightMin || 0)),
    awakeMin: Math.max(0, Math.round(raw.awakeMin || 0)),
    source: 'health_connect',
    sourceLabel: formatSourceLabel(raw.source || ''),
    score: computeSleepScore({
      durationMin: raw.durationMin,
      startTimeMs: raw.startTimeMs,
      deepMin: raw.deepMin,
      remMin: raw.remMin,
    }),
  }))
}

export async function writeSleepToHealthConnect(
  startTimeMs: number,
  endTimeMs: number,
  notes?: string
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  try {
    const res = await FishHealthConnect.writeSleepSession({ startTimeMs, endTimeMs, notes })
    return Boolean(res?.written)
  } catch {
    return false
  }
}

export function mergeSleepSessions(
  existing: SleepSession[],
  incoming: SleepSession[]
): SleepSession[] {
  const byKey = new Map<string, SleepSession>()
  for (const s of existing) {
    byKey.set(`${Math.round(s.startTimeMs / 60000)}`, s)
  }
  for (const s of incoming) {
    // Prefer Health Connect records over manual records when timestamps overlap within same minute
    byKey.set(`${Math.round(s.startTimeMs / 60000)}`, s)
  }
  return Array.from(byKey.values())
    .sort((a, b) => b.endTimeMs - a.endTimeMs)
    .slice(0, 30)
}

export function formatDurationZh(totalMin: number): string {
  const h = Math.floor(totalMin / 60)
  const m = Math.round(totalMin % 60)
  if (h === 0) return `${m} 分鐘`
  if (m === 0) return `${h} 小時`
  return `${h} 小時 ${m} 分`
}

export function summarizeSleepForPrompt(sessions: SleepSession[]): string {
  if (!sessions || sessions.length === 0) return ''
  const meaningful = sessions.filter((s) => s.durationMin >= 15)
  if (meaningful.length === 0) return ''
  const latest = meaningful[0]
  const ageHours = (Date.now() - latest.endTimeMs) / 3_600_000
  if (ageHours > 72) return ''

  const startStr = new Date(latest.startTimeMs).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const endStr = new Date(latest.endTimeMs).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const stageStr =
    latest.deepMin > 0 || latest.remMin > 0
      ? `（深睡 ${latest.deepMin} 分、REM ${latest.remMin} 分、淺睡 ${latest.lightMin} 分）`
      : ''

  return `最近一次睡眠：${startStr} 入睡～${endStr} 起床，共睡 ${formatDurationZh(latest.durationMin)}${stageStr}，睡眠評分 ${latest.score}/100（來源：${latest.sourceLabel || (latest.source === 'health_connect' ? 'Android 健康連線' : 'Aibo 睡眠陪伴')}）。`
}

export function getWakeupComment(
  session: SleepSession,
  personality: PersonalityConfig
): string {
  const callsign = personality.userCallsign.trim() || '魚片'
  const hours = session.durationMin / 60
  const { tsundere, roast } = personality.traits

  if (hours >= 7 && hours <= 9.5) {
    return tsundere >= 60
      ? `早安${callsign}！居然乖乖睡滿了 ${formatDurationZh(session.durationMin)}（${session.score} 分），勉為其難誇你一句！本鯨也一起補了美容覺 ✨`
      : `早安呀${callsign}～睡了 ${formatDurationZh(session.durationMin)}（${session.score} 分），精神飽滿！快起來餵本鯨吃早餐白飯 🍚`
  }
  if (hours < 6) {
    return roast >= 60
      ? `醒啦${callsign}？才睡 ${formatDurationZh(session.durationMin)}（${session.score} 分）你是在修仙嗎！今天記得補個午覺，本鯨才沒有擔心你喔！`
      : `嗚哇${callsign}只睡了 ${formatDurationZh(session.durationMin)}……會不會很累呀 QAQ 今天別太操勞自己喔！`
  }
  return `早安${callsign}！剛剛睡了 ${formatDurationZh(session.durationMin)}（睡眠分數 ${session.score} 分），新的一天開始，先來跟本鯨聊兩句醒醒腦吧～`
}
