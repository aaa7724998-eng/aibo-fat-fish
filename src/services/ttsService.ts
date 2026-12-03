import { Capacitor } from '@capacitor/core'
import { speakNativeTts, stopNativeTts, subscribeNativeTtsState } from './backgroundBridge'

export interface SpeakOptions {
  rate?: number
  pitch?: number
  messageId?: string
}

type LipSyncListener = (mouthOpen: number, speaking: boolean, messageId: string | null) => void

const listeners = new Set<LipSyncListener>()
let activeSpeaking = false
let activeMessageId: string | null = null
let lipTimer: number | null = null
let nativeFallbackTimer: number | null = null
let syllableBoost = 0
let phase = 0
let nativeListenerAttached = false

/**
 * Strips [OS] blocks, markdown syntax, code fences, URLs, and raw emojis so TTS sounds natural.
 */
export function prepareTextForSpeech(raw: string): string {
  if (!raw) return ''
  return raw
    .replace(/\[OS\][\s\S]*?\[\/OS\]/gi, ' ')
    .replace(/```[\s\S]*?```/g, '（程式碼片段）')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[*_~#>|]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320)
}

function notifyListeners(mouthOpen: number) {
  for (const fn of listeners) {
    fn(mouthOpen, activeSpeaking, activeMessageId)
  }
}

function startLipSyncLoop() {
  if (typeof window === 'undefined') return
  stopLipSyncLoop(false)
  phase = 0
  lipTimer = window.setInterval(() => {
    if (!activeSpeaking) {
      stopLipSyncLoop(true)
      return
    }
    phase += 0.42
    // Natural multi-harmonic speech envelope combined with syllable boundary pulses
    const baseWave =
      0.32 +
      0.26 * Math.sin(phase) +
      0.16 * Math.sin(phase * 2.3 + 0.7) +
      0.1 * Math.sin(phase * 0.65)
    syllableBoost *= 0.72
    const mouth = Math.max(0.06, Math.min(0.95, baseWave + syllableBoost))
    notifyListeners(mouth)
  }, 55)
}

function stopLipSyncLoop(emitZero = true) {
  if (lipTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(lipTimer)
    lipTimer = null
  }
  if (nativeFallbackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(nativeFallbackTimer)
    nativeFallbackTimer = null
  }
  syllableBoost = 0
  if (emitZero) {
    notifyListeners(0)
  }
}

function finishSpeaking() {
  activeSpeaking = false
  activeMessageId = null
  stopLipSyncLoop(true)
}

function ensureNativeListener() {
  if (nativeListenerAttached || !Capacitor.isNativePlatform()) return
  nativeListenerAttached = true
  void subscribeNativeTtsState((speaking) => {
    if (!speaking && activeSpeaking) {
      finishSpeaking()
    }
  })
}

function pickBestZhVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices || voices.length === 0) return null

  const zhTw = voices.filter((v) => /zh[-_]tw/i.test(v.lang))
  if (zhTw.length > 0) {
    return (
      zhTw.find((v) => /hsiaochen|meijia|google|yating|female|自然|台灣/i.test(v.name)) ?? zhTw[0]
    )
  }

  const zhAny = voices.filter((v) => /^zh/i.test(v.lang))
  if (zhAny.length > 0) {
    return zhAny.find((v) => /xiaoxiao|google|female/i.test(v.name)) ?? zhAny[0]
  }
  return null
}

export function isTtsSupported(): boolean {
  if (Capacitor.isNativePlatform()) return true
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function getTtsState(): { speaking: boolean; messageId: string | null } {
  return { speaking: activeSpeaking, messageId: activeMessageId }
}

export function subscribeLipSync(listener: LipSyncListener): () => void {
  listeners.add(listener)
  listener(activeSpeaking ? 0.35 : 0, activeSpeaking, activeMessageId)
  return () => {
    listeners.delete(listener)
  }
}

export function stopFishSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // ignore
    }
  }
  if (Capacitor.isNativePlatform()) {
    void stopNativeTts()
  }
  finishSpeaking()
}

export async function speakFishText(rawText: string, options: SpeakOptions = {}): Promise<boolean> {
  const clean = prepareTextForSpeech(rawText)
  if (!clean) return false

  stopFishSpeech()

  const rate = Math.max(0.75, Math.min(1.5, options.rate ?? 1.06))
  const pitch = Math.max(0.75, Math.min(1.5, options.pitch ?? 1.12))
  activeSpeaking = true
  activeMessageId = options.messageId ?? null
  startLipSyncLoop()

  // Prefer Android native TextToSpeech on Capacitor APK (WebView speechSynthesis is often missing)
  if (Capacitor.isNativePlatform()) {
    ensureNativeListener()
    const ok = await speakNativeTts(clean, rate, pitch)
    if (ok) {
      // Safety ceiling timer in case OEM TTS engine drops onDone callback
      const estimatedMs = Math.max(2500, Math.round((clean.length / (4.4 * rate)) * 1000) + 2500)
      nativeFallbackTimer = window.setTimeout(() => {
        if (activeSpeaking) finishSpeaking()
      }, estimatedMs)
      return true
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    finishSpeaking()
    return false
  }

  try {
    const utter = new SpeechSynthesisUtterance(clean)
    utter.lang = 'zh-TW'
    utter.rate = rate
    utter.pitch = pitch
    const voice = pickBestZhVoice()
    if (voice) utter.voice = voice

    utter.onboundary = () => {
      syllableBoost = 0.42
    }
    utter.onend = () => {
      finishSpeaking()
    }
    utter.onerror = () => {
      finishSpeaking()
    }

    window.speechSynthesis.speak(utter)
    return true
  } catch {
    finishSpeaking()
    return false
  }
}
