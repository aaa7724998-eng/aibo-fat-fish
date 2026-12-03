import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core'
import { getActiveModelId } from '../config/providers'
import type { AppPersistedState } from '../types/fish'
import { summarizeSleepForPrompt } from './healthConnect'
import { getShortHydrationSummary } from './hydrationService'
import { getShortActivityLabel } from './lifeEngine'
import { getShortWeatherSummary } from './weatherService'

export type OverlayMode = 'live2d' | 'orb'
export type OverlaySize = 'small' | 'medium' | 'large'

interface FishBackgroundPluginInterface {
  getStatus: () => Promise<{
    canDrawOverlay: boolean
    overlayRunning: boolean
    bgAiEnabled: boolean
    lastAiPushText: string
    overlayMode?: OverlayMode
    overlaySize?: OverlaySize
    overlayAlpha?: number
  }>
  updateOverlayPrefs: (opts: {
    overlayMode?: OverlayMode
    overlaySize?: OverlaySize
    overlayAlpha?: number
  }) => Promise<{
    overlayMode: OverlayMode
    overlaySize: OverlaySize
    overlayAlpha: number
  }>
  syncConfig: (opts: {
    fishName: string
    userCallsign: string
    provider: string
    apiKey: string
    model: string
    baseUrl: string
    weightKg: string
    personalitySummary: string
    lastSleepSummary: string
    currentActivity: string
    weatherSummary: string
    hydrationSummary: string
  }) => Promise<{ synced: boolean }>
  requestOverlayPermission: () => Promise<{ granted: boolean; openedSettings?: boolean }>
  startOverlay: () => Promise<{ running: boolean }>
  stopOverlay: () => Promise<{ running: boolean }>
  scheduleBackgroundAi: (opts: {
    enabled: boolean
    morningHour?: number
    nightHour?: number
  }) => Promise<{ enabled: boolean }>
  triggerTestBackgroundAi: () => Promise<{ queued: boolean }>
  consumePendingOverlayActions: () => Promise<{ riceBowls: number; petCount: number }>
  exportTextFile: (opts: {
    filename: string
    content: string
    mimeType?: string
    share?: boolean
  }) => Promise<{ savedPath: string; shared: boolean }>
  speakTts: (opts: { text: string; rate?: number; pitch?: number }) => Promise<{ ok: boolean }>
  stopTts: () => Promise<{ stopped: boolean }>
  addListener: (
    eventName: 'ttsState',
    listenerFunc: (event: { speaking: boolean }) => void
  ) => Promise<PluginListenerHandle>
}

const FishBackground = registerPlugin<FishBackgroundPluginInterface>('FishBackground')

export interface BackgroundStatus {
  isNative: boolean
  canDrawOverlay: boolean
  overlayRunning: boolean
  bgAiEnabled: boolean
  lastAiPushText: string
  overlayMode: OverlayMode
  overlaySize: OverlaySize
  overlayAlpha: number
}

export async function getBackgroundStatus(): Promise<BackgroundStatus> {
  if (!Capacitor.isNativePlatform()) {
    return {
      isNative: false,
      canDrawOverlay: false,
      overlayRunning: false,
      bgAiEnabled: false,
      lastAiPushText: '',
      overlayMode: 'live2d',
      overlaySize: 'medium',
      overlayAlpha: 100,
    }
  }
  try {
    const res = await FishBackground.getStatus()
    return {
      isNative: true,
      canDrawOverlay: Boolean(res.canDrawOverlay),
      overlayRunning: Boolean(res.overlayRunning),
      bgAiEnabled: Boolean(res.bgAiEnabled),
      lastAiPushText: res.lastAiPushText || '',
      overlayMode: res.overlayMode === 'orb' ? 'orb' : 'live2d',
      overlaySize:
        res.overlaySize === 'small' || res.overlaySize === 'large' ? res.overlaySize : 'medium',
      overlayAlpha: typeof res.overlayAlpha === 'number' ? res.overlayAlpha : 100,
    }
  } catch {
    return {
      isNative: true,
      canDrawOverlay: false,
      overlayRunning: false,
      bgAiEnabled: false,
      lastAiPushText: '',
      overlayMode: 'live2d',
      overlaySize: 'medium',
      overlayAlpha: 100,
    }
  }
}

export async function updateFloatingPetPrefs(opts: {
  overlayMode?: OverlayMode
  overlaySize?: OverlaySize
  overlayAlpha?: number
}): Promise<{ overlayMode: OverlayMode; overlaySize: OverlaySize; overlayAlpha: number }> {
  if (!Capacitor.isNativePlatform()) {
    return {
      overlayMode: opts.overlayMode ?? 'live2d',
      overlaySize: opts.overlaySize ?? 'medium',
      overlayAlpha: opts.overlayAlpha ?? 100,
    }
  }
  return FishBackground.updateOverlayPrefs(opts)
}

export async function syncNativeBackgroundConfig(state: AppPersistedState): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const provider = state.settings.activeProvider
  const cfg = state.settings.providers[provider]
  const t = state.personality.traits
  const personalitySummary = `傲嬌${t.tsundere}/100、嘴賤${t.roast}/100、摸魚${t.laziness}/100、白飯執念${t.riceObsession}/100、黏人${t.affection}/100`
  const callsign =
    state.nicknames.find((n) => n.pinned)?.nickname ||
    state.personality.userCallsign.trim() ||
    '魚片'

  try {
    await FishBackground.syncConfig({
      fishName: state.personality.fishName,
      userCallsign: callsign,
      provider,
      apiKey: cfg.apiKey.trim(),
      model: getActiveModelId(state.settings, provider),
      baseUrl: cfg.baseUrl,
      weightKg: state.vitals.weightKg.toFixed(1),
      personalitySummary,
      lastSleepSummary: summarizeSleepForPrompt(state.sleep.sessions),
      currentActivity: getShortActivityLabel(state.life),
      weatherSummary: getShortWeatherSummary(state.weather),
      hydrationSummary: getShortHydrationSummary(state.hydration),
    })
  } catch {
    // ignore
  }
}

export async function requestFloatingOverlayPermission(): Promise<{
  granted: boolean
  openedSettings?: boolean
}> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('懸浮球桌寵需在安裝後的 Android APK 中開啟。')
  }
  return FishBackground.requestOverlayPermission()
}

export async function startFloatingPet(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('懸浮球桌寵需在安裝後的 Android APK 中開啟。')
  }
  const res = await FishBackground.startOverlay()
  return Boolean(res.running)
}

export async function stopFloatingPet(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  const res = await FishBackground.stopOverlay()
  return Boolean(res.running)
}

export async function setBackgroundAiPush(enabled: boolean): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('背景 AI 主動推播需在安裝後的 Android APK 中啟用。')
  }
  const res = await FishBackground.scheduleBackgroundAi({
    enabled,
    morningHour: 8,
    nightHour: 22,
  })
  return Boolean(res.enabled)
}

export async function triggerTestBackgroundAiPush(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('背景 AI 測試推播需在安裝後的 Android APK 中執行。')
  }
  const res = await FishBackground.triggerTestBackgroundAi()
  return Boolean(res.queued)
}

export async function consumePendingOverlayActions(): Promise<{
  riceBowls: number
  petCount: number
}> {
  if (!Capacitor.isNativePlatform()) {
    return { riceBowls: 0, petCount: 0 }
  }
  try {
    const res = await FishBackground.consumePendingOverlayActions()
    return {
      riceBowls: Math.max(0, Number(res.riceBowls) || 0),
      petCount: Math.max(0, Number(res.petCount) || 0),
    }
  } catch {
    return { riceBowls: 0, petCount: 0 }
  }
}

export async function exportNativeOrWebTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
  share = true
): Promise<{ savedPath: string; shared: boolean; isNative: boolean }> {
  if (Capacitor.isNativePlatform()) {
    const res = await FishBackground.exportTextFile({
      filename,
      content,
      mimeType,
      share,
    })
    return {
      savedPath: res.savedPath || filename,
      shared: Boolean(res.shared),
      isNative: true,
    }
  }

  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  return {
    savedPath: `下載資料夾 / ${filename}`,
    shared: false,
    isNative: false,
  }
}

export async function speakNativeTts(
  text: string,
  rate = 1.06,
  pitch = 1.12
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  try {
    const res = await FishBackground.speakTts({ text, rate, pitch })
    return Boolean(res.ok)
  } catch {
    return false
  }
}

export async function stopNativeTts(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await FishBackground.stopTts()
  } catch {
    // ignore
  }
}

export async function subscribeNativeTtsState(
  cb: (speaking: boolean) => void
): Promise<(() => void) | null> {
  if (!Capacitor.isNativePlatform()) return null
  try {
    const handle = await FishBackground.addListener('ttsState', (ev) => {
      cb(Boolean(ev?.speaking))
    })
    return () => {
      void handle.remove()
    }
  } catch {
    return null
  }
}
