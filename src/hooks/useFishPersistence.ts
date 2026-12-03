import { type Dispatch, type MutableRefObject, type SetStateAction, useEffect, useRef, useState } from 'react'
import {
  consumePendingOverlayActions,
  syncNativeBackgroundConfig,
} from '../services/backgroundBridge'
import {
  decayVitals,
  deriveMoodLabel,
  feedTokensAndUpdateVitals,
} from '../services/fishEngine'
import { ensureHydrationToday } from '../services/hydrationService'
import { recordRealArtifact, tickFishLife } from '../services/lifeEngine'
import { syncNativeStatusBar } from '../services/nativeBridge'
import { ensurePomodoroToday } from '../services/pomodoroService'
import { runRealEntertainmentForHobby } from '../services/realEntertainment'
import {
  loadPersistedState,
  savePersistedState,
} from '../services/storage'
import { embedText, getAvailableEmbeddingProvider } from '../services/vectorMemory'
import type { AppPersistedState } from '../types/fish'

interface UseFishPersistenceParams {
  state: AppPersistedState
  setState: Dispatch<SetStateAction<AppPersistedState>>
  stateRef: MutableRefObject<AppPersistedState>
  isStreaming?: boolean
  showToast: (text: string) => void
}

export function useFishPersistence({
  state,
  setState,
  stateRef,
  isStreaming = false,
  showToast,
}: UseFishPersistenceParams) {
  const [hydrated, setHydrated] = useState(false)
  const isStreamingRef = useRef(isStreaming)

  useEffect(() => {
    isStreamingRef.current = isStreaming
  }, [isStreaming])

  useEffect(() => {
    stateRef.current = state
  }, [state, stateRef])

  // Load persisted IndexedDB/localStorage state on boot & catch up any completed offline hobby artifact
  useEffect(() => {
    let active = true
    void loadPersistedState().then((loaded) => {
      if (!active) return
      const now = new Date()
      const ticked = tickFishLife(loaded.life, loaded.personality, now)
      const nextState: AppPersistedState = {
        ...loaded,
        vitals: decayVitals(loaded.vitals),
        life: ticked.life,
        hydration: ensureHydrationToday(loaded.hydration, now),
        pomodoro: ensurePomodoroToday(loaded.pomodoro, now),
      }
      setState(nextState)
      setHydrated(true)

      // Bring home 1 real artifact if Aibo completed a hobby block while user was away (or today has none yet)
      const todayKey = ticked.life.schedule.dateKey
      const hasArtifactToday = (ticked.life.artifacts ?? []).some((a) => {
        const d = new Date(a.createdAt)
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`
        return key === todayKey
      })
      const completedHobbyBlock =
        ticked.newlyCompleted.find((b) => Boolean(b.hobbyId)) ??
        (!hasArtifactToday
          ? [...ticked.life.schedule.blocks]
              .reverse()
              .find((b) => b.status === 'done' && Boolean(b.hobbyId))
          : undefined)

      if (completedHobbyBlock?.hobbyId) {
        const hobby = ticked.life.hobbies.find((h) => h.id === completedHobbyBlock.hobbyId)
        if (hobby) {
          window.setTimeout(() => {
            if (!active) return
            const snap = stateRef.current
            void runRealEntertainmentForHobby(hobby, {
              settings: snap.settings,
              personality: snap.personality,
              vitals: snap.vitals,
              memories: snap.memories,
              nicknames: snap.nicknames,
              fishBestGameScore: snap.life.fishBestGameScore,
            })
              .then((artifact) => {
                if (!active) return
                setState((prev) => ({
                  ...prev,
                  life: recordRealArtifact(prev.life, artifact, new Date()).life,
                }))
                showToast(
                  `🎁 你不在時，${snap.personality.fishName} 完成了「${hobby.emoji} ${hobby.name}」並帶回收藏：${artifact.title}！`
                )
              })
              .catch(() => {
                // silent offline fallback
              })
          }, 1800)
        }
      }
    })
    return () => {
      active = false
    }
  }, [setState, showToast, stateRef])

  // Sync pending desktop pet overlay interactions (remote rice feeding & petting) back into vitals
  useEffect(() => {
    if (!hydrated) return
    const syncOverlayActions = () => {
      void consumePendingOverlayActions().then(({ riceBowls, petCount }) => {
        if (riceBowls <= 0 && petCount <= 0) return
        setState((prev) => {
          let nextVitals = prev.vitals
          if (riceBowls > 0) {
            nextVitals = feedTokensAndUpdateVitals(nextVitals, 0, {
              manualRiceBowls: riceBowls,
              userText: '桌寵隔空餵飯',
            })
          }
          if (petCount > 0) {
            const boostedMood = Number(Math.min(1, nextVitals.mood + petCount * 0.1).toFixed(2))
            nextVitals = {
              ...nextVitals,
              mood: boostedMood,
              moodLabel: deriveMoodLabel(nextVitals.fullness, boostedMood),
              lastActiveAt: Date.now(),
            }
          }
          return {
            ...prev,
            vitals: nextVitals,
          }
        })
        const parts: string[] = []
        if (riceBowls > 0) parts.push(`+${riceBowls} 碗白飯`)
        if (petCount > 0) parts.push(`摸頭 ${petCount} 次`)
        showToast(`🫧 已同步桌面桌寵互動：${parts.join('、')}！`)
      })
    }

    syncOverlayActions()
    const onVisible = () => {
      if (!document.hidden) syncOverlayActions()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', syncOverlayActions)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', syncOverlayActions)
    }
  }, [hydrated, setState, showToast])

  // Autonomous daily schedule & hobby clock ticker (runs every 60s)
  useEffect(() => {
    if (!hydrated) return
    const runTick = () => {
      const snap = stateRef.current
      const now = new Date()
      const res = tickFishLife(snap.life, snap.personality, now)
      const nextHydration = ensureHydrationToday(snap.hydration, now)
      const nextPomodoro = ensurePomodoroToday(snap.pomodoro, now)
      if (
        res.life !== snap.life ||
        nextHydration !== snap.hydration ||
        nextPomodoro !== snap.pomodoro
      ) {
        setState((prev) => ({
          ...prev,
          life: res.life,
          hydration: nextHydration,
          pomodoro: nextPomodoro,
        }))
        if (res.leveledUp.length > 0) {
          const h = res.leveledUp[0]
          showToast(`🎉 ${h.emoji} ${h.name} 熟練度升級到 Lv.${h.level} 啦！`)
        } else if (res.didRollover) {
          showToast(`📅 ${snap.personality.fishName} 已經排好今天的新行程表囉！`)
        }

        // Autonomously fetch a real-world artifact tailored to the newly completed hobby!
        const hobbyBlock = res.newlyCompleted.find((b) => Boolean(b.hobbyId))
        if (hobbyBlock) {
          const hobby = res.life.hobbies.find((h) => h.id === hobbyBlock.hobbyId)
          if (hobby) {
            void runRealEntertainmentForHobby(hobby, {
              settings: snap.settings,
              personality: snap.personality,
              vitals: snap.vitals,
              memories: snap.memories,
              nicknames: snap.nicknames,
              fishBestGameScore: res.life.fishBestGameScore,
            })
              .then((artifact) => {
                setState((prev) => ({
                  ...prev,
                  life: recordRealArtifact(prev.life, artifact, new Date()).life,
                }))
              })
              .catch(() => {
                // silent offline fallback
              })
          }
        }
      }
    }
    const timer = window.setInterval(runTick, 60_000)
    return () => window.clearInterval(timer)
  }, [hydrated, setState, showToast, stateRef])

  // Debounced auto-save after hydration (paused during SSE streaming to avoid main-thread stalls)
  useEffect(() => {
    if (!hydrated || isStreaming) return
    const timer = window.setTimeout(() => {
      void savePersistedState(state)
      void syncNativeBackgroundConfig(state)
    }, 320)
    return () => window.clearTimeout(timer)
  }, [state, hydrated, isStreaming])

  // Theme resolver + native Android StatusBar sync
  useEffect(() => {
    const mode = state.settings.theme
    const apply = () => {
      const dark =
        mode === 'dark' ||
        (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      void syncNativeStatusBar(dark)
    }
    apply()
    if (mode === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', apply)
      return () => mq.removeEventListener('change', apply)
    }
  }, [state.settings.theme])

  // Quiet background Hippocampus semantic vector backfill (runs gently after boot while idle)
  useEffect(() => {
    if (!hydrated) return
    let cancelled = false

    const timer = window.setTimeout(() => {
      void (async () => {
        const snap = stateRef.current
        if (!getAvailableEmbeddingProvider(snap.settings)) return
        const missing = snap.memories
          .filter((m) => !Array.isArray(m.embedding) || m.embedding.length === 0)
          .slice(0, 20)
        for (const mem of missing) {
          if (cancelled) return
          while (isStreamingRef.current && !cancelled) {
            await new Promise((r) => window.setTimeout(r, 800))
          }
          if (cancelled) return
          const emb = await embedText(mem.content, stateRef.current.settings, 'document')
          if (cancelled) return
          if (emb?.vector) {
            setState((prev) => ({
              ...prev,
              memories: prev.memories.map((item) =>
                item.id === mem.id
                  ? { ...item, embedding: emb.vector, embeddingModel: emb.model }
                  : item
              ),
            }))
          }
          await new Promise((r) => window.setTimeout(r, 850))
        }
      })()
    }, 3200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [hydrated, setState, stateRef])

  return {
    state,
    setState,
    stateRef,
    hydrated,
  }
}
