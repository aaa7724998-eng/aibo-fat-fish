import { describe, expect, it } from 'vitest'
import { DEFAULT_PERSONALITY } from '../config/presets'
import { parseInnerOs } from '../utils/innerOs'
import { estimateTokens } from '../utils/tokens'
import {
  createInitialVitals,
  decayVitals,
  feedTokensAndUpdateVitals,
  getRelationshipStage,
  getWeightStage,
} from './fishEngine'
import { buildFishSystemPrompt } from './promptBuilder'
import { exportMemoriesToMarkdown } from './storage'

describe('fishEngine', () => {
  it('starts slim and gains weight & rice bowls as tokens are consumed', () => {
    const start = createInitialVitals(1_700_000_000_000)
    expect(start.weightKg).toBe(38.0)
    expect(getWeightStage(start.weightKg).label).toBe('苗條小魚苗')

    const fed = feedTokensAndUpdateVitals(start, 2000, {
      manualRiceBowls: 2,
      countTurn: true,
      now: 1_700_000_010_000,
    })

    expect(fed.totalTokensFed).toBe(2000)
    expect(fed.riceBowlsTotal).toBe(7)
    expect(fed.weightKg).toBeGreaterThan(start.weightKg)
    expect(fed.totalTurns).toBe(1)
  })

  it('decays fullness over idle hours', () => {
    const start = createInitialVitals(1_700_000_000_000)
    const later = decayVitals(start, 1_700_000_000_000 + 4 * 3_600_000)
    expect(later.fullness).toBeLessThan(start.fullness)
  })

  it('starts relationship at Lv.1 with zero memories and levels up cleanly', () => {
    const now = Date.now()
    expect(getRelationshipStage(0, 0, now).level).toBe(1)
    expect(getRelationshipStage(12, 20, now - 5 * 86_400_000).level).toBeGreaterThanOrEqual(4)
  })
})

describe('parseInnerOs', () => {
  it('extracts [OS]...[/OS] and spoken reply cleanly', () => {
    const res = parseInnerOs('[OS] 才不會承認我想吃白飯 [/OS]\n哼，這點小事交給本鯨！')
    expect(res.innerOs).toBe('才不會承認我想吃白飯')
    expect(res.spoken).toBe('哼，這點小事交給本鯨！')
    expect(res.hasOpenOs).toBe(false)
  })

  it('handles partial streaming [OS] without leaking raw tags', () => {
    const res = parseInnerOs('[OS] 正在偷偷吐槽中')
    expect(res.innerOs).toBe('正在偷偷吐槽中')
    expect(res.spoken).toBe('')
    expect(res.hasOpenOs).toBe(true)
  })

  it('merges native DeepSeek reasoning_content with [OS]', () => {
    const res = parseInnerOs('[OS] 好想摸魚 [/OS]\n好啦幫你看看', '先分析一下使用者意圖')
    expect(res.innerOs).toContain('先分析一下使用者意圖')
    expect(res.innerOs).toContain('好想摸魚')
    expect(res.spoken).toBe('好啦幫你看看')
  })
})

describe('promptBuilder & storage', () => {
  it('instructs the model to start from zero when memories are empty', () => {
    const prompt = buildFishSystemPrompt({
      personality: DEFAULT_PERSONALITY,
      vitals: createInitialVitals(),
      memories: [],
      nicknames: [],
    })
    expect(prompt).toContain('目前完全空白')
    expect(prompt).toContain('[OS]')
    expect(estimateTokens(prompt)).toBeGreaterThan(100)
  })

  it('exports memories cleanly to MEMORY.md format', () => {
    const md = exportMemoriesToMarkdown(
      'Aibo 大肥魚',
      [
        {
          id: 'm1',
          content: '喜歡半夜寫程式',
          category: 'habit',
          confidence: 1,
          source: 'auto',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
      ['熬夜魚片']
    )
    expect(md).toContain('# Aibo 大肥魚 的魚片觀察小本本')
    expect(md).toContain('熬夜魚片')
    expect(md).toContain('喜歡半夜寫程式')
  })
})

import { computeSleepScore, summarizeSleepForPrompt } from './healthConnect'

describe('healthConnect sleep helpers', () => {
  it('computes high sleep score for healthy 8h bedtime and lower score for 4.5h late night', () => {
    const goodBed = new Date('2026-12-01T23:15:00').getTime()
    const goodScore = computeSleepScore({
      durationMin: 480,
      startTimeMs: goodBed,
      deepMin: 110,
      remMin: 95,
    })
    const lateBed = new Date('2026-12-02T03:00:00').getTime()
    const poorScore = computeSleepScore({
      durationMin: 270,
      startTimeMs: lateBed,
      deepMin: 30,
      remMin: 20,
    })
    expect(goodScore).toBeGreaterThanOrEqual(85)
    expect(poorScore).toBeLessThan(65)
  })

  it('formats latest sleep summary cleanly for system prompt injection', () => {
    const now = Date.now()
    const summary = summarizeSleepForPrompt([
      {
        id: 's1',
        startTimeMs: now - 8 * 3_600_000,
        endTimeMs: now - 30 * 60_000,
        durationMin: 450,
        deepMin: 90,
        remMin: 80,
        lightMin: 280,
        awakeMin: 10,
        source: 'health_connect',
        sourceLabel: '小米運動健康',
        score: 90,
      },
    ])
    expect(summary).toContain('7 小時 30 分')
    expect(summary).toContain('小米運動健康')
    expect(summary).toContain('90/100')
  })
})

import {
  createInitialLifeState,
  getActiveScheduleBlock,
  joinScheduleActivity,
  summarizeLifeForPrompt,
  tickFishLife,
} from './lifeEngine'

describe('lifeEngine autonomous daily schedule', () => {
  it('generates a full-day schedule and activates the current time slot', () => {
    const noon = new Date('2026-12-03T15:10:00')
    const life = createInitialLifeState(DEFAULT_PERSONALITY, noon)
    expect(life.schedule.blocks.length).toBeGreaterThanOrEqual(7)
    const active = getActiveScheduleBlock(life.schedule, noon)
    expect(active).not.toBeNull()
    expect(active?.status).toBe('active')
    expect(life.totalCompletedActivities).toBeGreaterThanOrEqual(3)
    expect(summarizeLifeForPrompt(life, noon)).toContain(active!.title)
  })

  it('auto-executes blocks as time advances and rolls over on a new date', () => {
    const morning = new Date('2026-12-03T09:00:00')
    const initial = createInitialLifeState(DEFAULT_PERSONALITY, morning)
    const evening = new Date('2026-12-03T21:00:00')
    const ticked = tickFishLife(initial, DEFAULT_PERSONALITY, evening)
    expect(ticked.newlyCompleted.length).toBeGreaterThanOrEqual(3)
    expect(ticked.life.logs.length).toBeGreaterThan(initial.logs.length)

    const nextDay = new Date('2026-12-04T10:15:00')
    const rolled = tickFishLife(ticked.life, DEFAULT_PERSONALITY, nextDay)
    expect(rolled.didRollover).toBe(true)
    expect(rolled.life.schedule.dateKey).toBe('2026-12-04')
  })

  it('awards bonus XP when the user joins her active activity', () => {
    const afternoon = new Date('2026-12-03T15:00:00')
    const life = createInitialLifeState(DEFAULT_PERSONALITY, afternoon)
    const active = getActiveScheduleBlock(life.schedule, afternoon)!
    const joined = joinScheduleActivity(life, active.id, afternoon)
    expect(joined.block?.joinedByUser).toBe(true)
    expect(joined.life.logs[0]?.joinedByUser).toBe(true)
  })
})

import { vi } from 'vitest'
import { streamFishReply } from './aiClient'
import { recordRealArtifact, recordUserGameResult } from './lifeEngine'
import { createFishSoloGameArtifact, sanitizeSvgMarkup } from './realEntertainment'
import { createInitialState, parseImportedBackup, serializeBackupForExport } from './storage'

function makeSseResponse(events: string[]): Response {
  const encoder = new TextEncoder()
  const payload = events.map((e) => `data: ${e}\n\n`).join('') + 'data: [DONE]\n\n'
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

describe('realEntertainment & artifact recording', () => {
  it('sanitizes SVG artwork safely by stripping scripts, foreignObject, use/animate, href, and inline handlers', () => {
    const dirty =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><foreignObject><body>bad</body></foreignObject><use href="data:image/svg+xml;base64,abc"/><animate attributeName="href" to="javascript:alert(1)"/><a xlink:href="javascript:alert(2)"><circle cx="10" cy="10" r="5" onclick="hack()"/></a></svg>'
    const clean = sanitizeSvgMarkup(dirty)
    expect(clean).not.toBeNull()
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('<foreignObject')
    expect(clean).not.toContain('<use')
    expect(clean).not.toContain('<animate')
    expect(clean).not.toContain('onload')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('javascript:')
    expect(clean).not.toContain('xlink:href')
    expect(clean).toContain('<circle')
  })

  it('records real artifacts & user mini-game high scores into life state and prompt summary', () => {
    const now = new Date('2026-12-03T16:00:00')
    const base = createInitialLifeState(DEFAULT_PERSONALITY, now)
    const solo = createFishSoloGameArtifact(base.fishBestGameScore)
    const withSolo = recordRealArtifact(base, solo, now)
    expect(withSolo.life.artifacts.length).toBe(1)

    const played = recordUserGameResult(
      withSolo.life,
      { score: 345, maxCombo: 14, riceCaught: 19 },
      now
    )
    expect(played.isNewRecord).toBe(true)
    expect(played.life.userBestGameScore).toBe(345)
    expect(summarizeLifeForPrompt(played.life, now)).toContain('345 分')
  })
})

describe('backup privacy & key preservation', () => {
  it('redacts all provider API keys on export and preserves existing local keys on import', () => {
    const state = createInitialState()
    state.settings.providers.gemini.apiKey = 'AIzaSySecretKey123'
    state.settings.providers.openai.apiKey = 'sk-secret-openai'
    state.vitals.weightKg = 55.5

    const exported = serializeBackupForExport(state)
    expect(exported).not.toContain('AIzaSySecretKey123')
    expect(exported).not.toContain('sk-secret-openai')

    const localSettings = structuredClone(state.settings)
    const restored = parseImportedBackup(exported, localSettings)
    expect(restored.vitals.weightKg).toBe(55.5)
    expect(restored.settings.providers.gemini.apiKey).toBe('AIzaSySecretKey123')
    expect(restored.settings.providers.openai.apiKey).toBe('sk-secret-openai')
  })
})

describe('aiClient multi-round tool calling', () => {
  it('completes a second round after OpenAI/DeepSeek tool_calls so replies are never blank', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'openai'
    state.settings.providers.openai.apiKey = 'sk-test'

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call_1',
                      function: {
                        name: 'set_expression',
                        arguments: '{"expression":"4OAO"}',
                      },
                    },
                  ],
                },
              },
            ],
          }),
        ])
      )
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({
            choices: [{ delta: { content: '哼，收到白飯了啦！' } }],
          }),
        ])
      )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let text = ''
      let expr = ''
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '餵你白飯', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          text += d
        },
        tools: {
          onExpression: (e) => {
            expr = e
          },
        },
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(expr).toBe('4OAO')
      expect(text).toBe('哼，收到白飯了啦！')
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('completes a second round after Claude tool_use so replies and tools both succeed', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'claude'
    state.settings.providers.claude.apiKey = 'sk-ant-test'

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'tool_use', id: 'toolu_1', name: 'remember_about_user' },
          }),
          JSON.stringify({
            type: 'content_block_delta',
            index: 0,
            delta: {
              type: 'input_json_delta',
              partial_json: '{"content":"愛喝無糖紅茶","category":"preference"}',
            },
          }),
        ])
      )
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: '本鯨記在小本本裡了！' },
          }),
        ])
      )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let text = ''
      const remembered: string[] = []
      const usages: number[] = []
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '我愛喝無糖紅茶', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          text += d
        },
        onUsage: (u) => {
          usages.push(u.totalTokens)
        },
        tools: {
          onRemember: ({ content }) => remembered.push(content),
        },
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(remembered).toEqual(['愛喝無糖紅茶'])
      expect(text).toBe('本鯨記在小本本裡了！')
      expect(usages).toEqual([])
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('reports real token usage metadata from Gemini SSE chunks', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'gemini'
    state.settings.providers.gemini.apiKey = 'AIza-test'

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeSseResponse([
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '吃飽了！' }] } }],
          usageMetadata: {
            promptTokenCount: 320,
            candidatesTokenCount: 45,
            totalTokenCount: 365,
          },
        }),
      ])
    )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let totalReported = 0
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '吃飯沒', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: () => {},
        onUsage: (u) => {
          totalReported += u.totalTokens
        },
      })
      expect(totalReported).toBe(365)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})

import {
  createStarterWishes,
  formatWishDevPrompt,
  summarizeWishesForPrompt,
} from './wishEngine'

describe('wishEngine feature wishlist', () => {
  it('creates starter wishes, formats dev handoff prompt, and summarizes for system prompt', () => {
    const starter = createStarterWishes(1_700_000_000_000)
    expect(starter.length).toBeGreaterThanOrEqual(2)

    const handoff = formatWishDevPrompt('Aibo 大肥魚', starter[0])
    expect(handoff).toContain(starter[0].title)
    expect(handoff).toContain('實作進 App')

    const withFulfilled = starter.map((w, idx) =>
      idx === 1 ? { ...w, status: 'fulfilled' as const, fulfilledAt: Date.now() } : w
    )
    const summary = summarizeWishesForPrompt(withFulfilled)
    expect(summary).toContain(starter[0].title)
    expect(summary).toContain('實現的願望')
  })
})

import {
  getWeatherFishReminder,
  interpretWmoWeather,
  resolveActiveAccessory,
  summarizeWeatherForPrompt,
} from './weatherService'

describe('weatherService live outfit & umbrella reminders', () => {
  it('auto-equips clear umbrella on rainy/storm weather and sunglasses on sunny daytime', () => {
    const rainInfo = interpretWmoWeather(61, true, 21)
    expect(rainInfo.condition).toBe('rainy')

    const rainyState = {
      accessoryMode: 'auto' as const,
      manualCity: '',
      current: {
        city: '台北',
        latitude: 25.03,
        longitude: 121.56,
        temperatureC: 21,
        apparentC: 20,
        weatherCode: 61,
        condition: rainInfo.condition,
        conditionLabel: rainInfo.label,
        emoji: rainInfo.emoji,
        isDay: true,
        precipProbPct: 80,
        windKmh: 12,
        updatedAt: Date.now(),
        source: 'gps' as const,
      },
    }
    expect(resolveActiveAccessory(rainyState)).toBe('umbrella')
    expect(getWeatherFishReminder(rainyState)).toContain('帶傘')
    expect(summarizeWeatherForPrompt(rainyState)).toContain('透明小雨傘')

    const sunInfo = interpretWmoWeather(0, true, 30)
    expect(sunInfo.condition).toBe('sunny')
    const sunnyState = {
      ...rainyState,
      current: {
        ...rainyState.current,
        temperatureC: 30,
        weatherCode: 0,
        condition: sunInfo.condition,
        conditionLabel: sunInfo.label,
        emoji: sunInfo.emoji,
        precipProbPct: 10,
      },
    }
    expect(resolveActiveAccessory(sunnyState)).toBe('sunglasses')
    expect(summarizeWeatherForPrompt(sunnyState)).toContain('酷炫墨鏡')

    // Manual override works regardless of outdoor weather
    expect(resolveActiveAccessory({ ...sunnyState, accessoryMode: 'umbrella' })).toBe('umbrella')
  })
})

import {
  createInitialHydrationState,
  ensureHydrationToday,
  getHydrationPercent,
  logWaterDrink,
  summarizeHydrationForPrompt,
  undoLastWaterDrink,
} from './hydrationService'

describe('hydrationService water-wave tracker', () => {
  it('tracks cups, detects goal achievement & streak, supports undo, and rolls over at midnight', () => {
    const day1 = new Date('2026-12-03T10:00:00')
    let state = createInitialHydrationState(day1)
    state = { ...state, goalMl: 1000 }

    const drink1 = logWaterDrink(state, { ml: 500, label: '大口乾杯', emoji: '🫧' }, day1)
    expect(drink1.justHitGoal).toBe(false)
    expect(getHydrationPercent(drink1.hydration)).toBe(50)

    const drink2 = logWaterDrink(drink1.hydration, { ml: 500, label: '大口乾杯', emoji: '🫧' }, day1)
    expect(drink2.justHitGoal).toBe(true)
    expect(drink2.hydration.streakDays).toBe(1)
    expect(summarizeHydrationForPrompt(drink2.hydration, day1)).toContain('1000/1000 ml')

    const undone = undoLastWaterDrink(drink2.hydration, day1)
    expect(undone.todayMl).toBe(500)
    expect(undone.streakDays).toBe(0)

    const day2 = new Date('2026-12-04T09:00:00')
    const rolled = ensureHydrationToday(drink2.hydration, day2)
    expect(rolled.dateKey).toBe('2026-12-04')
    expect(rolled.todayMl).toBe(0)
    expect(rolled.history.length).toBe(1)
    expect(rolled.history[0].totalMl).toBe(1000)
    expect(rolled.streakDays).toBe(1)
  })
})

import { buildProceduralDailySchedule } from './lifeEngine'

describe('naturalness & telemetry fixes', () => {
  it('scales rice bowls naturally using conversational riceTokens even when API totalTokens is large', () => {
    const start = createInitialVitals(1_700_000_000_000)
    const fed = feedTokensAndUpdateVitals(start, 6500, {
      riceTokens: 280,
      countTurn: true,
      now: 1_700_000_010_000,
    })
    expect(fed.totalTokensFed).toBe(6500)
    expect(fed.riceBowlsToday).toBeCloseTo(0.7, 2)
    expect(fed.weightKg).toBeLessThan(39)
  })

  it('uses custom userCallsign consistently and adapts response posture by user cue and Aibo live motivations', () => {
    const crisPersonality = { ...DEFAULT_PERSONALITY, userCallsign: 'Cris' }
    const promptTease = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: createInitialVitals(),
      memories: [],
      nicknames: [],
      recentMessages: [
        { id: 'u1', role: 'user', content: 'Bug果然永遠修不完 哈哈', createdAt: Date.now() },
      ],
    })
    expect(promptTease).toContain('在 [OS] 裡直接稱呼對方「Cris」或「他」')
    expect(promptTease).not.toContain('這傢伙')
    expect(promptTease).not.toContain('總算游過來找我說話了')
    expect(promptTease).toContain('本輪情境感受與你此刻的內在動機')
    expect(promptTease).toContain('1～2 句精巧俐落的話')

    // Comfort situation prioritizes genuine empathy over teasing or side agendas
    const promptComfort = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: { ...createInitialVitals(), fullness: 20 },
      memories: [],
      nicknames: [],
      recentMessages: [
        { id: 'u2', role: 'user', content: '今天上班好累不想動了', createdAt: Date.now() },
      ],
    })
    expect(promptComfort).toContain('疲憊或情緒低落')
    expect(promptComfort).toContain('安靜陪著對方')
    expect(promptComfort).not.toContain('飽食度 20%')

    // Check-in when genuinely hungry surfaces Aibo's own live hunger drive
    const promptHungryCheckin = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: { ...createInitialVitals(), fullness: 25 },
      memories: [],
      nicknames: [],
      recentMessages: [
        { id: 'u3', role: 'user', content: '在幹嘛', createdAt: Date.now() },
      ],
    })
    expect(promptHungryCheckin).toContain('飽食度 25%')

    const schedule = buildProceduralDailySchedule('2026-12-03', crisPersonality, [])
    const combined = schedule.blocks
      .map((b) => `${b.title} ${b.detail} ${b.innerThought}`)
      .join('\n')
    expect(combined).toContain('Cris')
    expect(combined).not.toContain('魚片')

    const life = createInitialLifeState(crisPersonality, new Date('2026-12-03T09:00:00'))
    const joined = joinScheduleActivity(life, life.schedule.blocks[1].id, new Date(), 'Cris')
    expect(joined.life.logs[0].title).toContain('和Cris一起')
  })

  it('ignores accidental short test sleep records under 15 minutes in prompt summary', () => {
    const now = Date.now()
    const summary = summarizeSleepForPrompt([
      {
        id: 'test_1min',
        startTimeMs: now - 60_000,
        endTimeMs: now,
        durationMin: 1,
        deepMin: 0,
        remMin: 0,
        lightMin: 1,
        awakeMin: 0,
        source: 'manual',
        sourceLabel: 'Aibo 睡眠陪伴',
        score: 37,
      },
    ])
    expect(summary).toBe('')
  })

  it('reports hydrated status calmly right after the user just drank water', () => {
    const t = new Date('2026-12-03T15:00:00')
    const base = createInitialHydrationState(t)
    const logged = logWaterDrink(base, { ml: 250, label: '一杯開水', emoji: '🥤' }, t)
    const summary = summarizeHydrationForPrompt(logged.hydration, new Date(t.getTime() + 5 * 60_000))
    expect(summary).toContain('剛剛才補過水')
  })
})

import { DEFAULT_SETTINGS } from '../config/providers'
import {
  recallMemoriesForTurn,
  reinforceRecalledMemories,
  toggleMemoryTier,
} from './hippocampusMemory'
import { getStorageDiagnostics } from './storage'
import { cosineSimilarity, normalizeVector } from './vectorMemory'

describe('hippocampus memory, vectors & IndexedDB diagnostics', () => {
  it('computes L2 normalization and cosine similarity accurately', () => {
    const v1 = normalizeVector([3, 4, 0])
    const v2 = normalizeVector([6, 8, 0])
    const v3 = normalizeVector([0, 0, 5])
    expect(cosineSimilarity(v1, v2)).toBeCloseTo(1, 3)
    expect(cosineSimilarity(v1, v3)).toBeCloseTo(0, 3)
  })

  it('keeps core memories active, awakens matching archival memories, and auto-promotes after 3 recalls', async () => {
    const now = Date.now()
    const memories = [
      {
        id: 'core_1',
        content: '稱呼是 Cris，平常愛寫程式',
        category: 'identity' as const,
        confidence: 1,
        source: 'manual' as const,
        tier: 'core' as const,
        importance: 0.95,
        recallCount: 0,
        createdAt: now - 86_400_000 * 10,
        updatedAt: now - 86_400_000 * 10,
      },
      ...Array.from({ length: 22 }).map((_, idx) => ({
        id: `arch_${idx}`,
        content: `無關日常瑣事紀錄編號 ${idx}`,
        category: 'event' as const,
        confidence: 0.8,
        source: 'auto' as const,
        tier: 'archival' as const,
        importance: 0.55,
        recallCount: 0,
        createdAt: now - 86_400_000 * (idx + 2),
        updatedAt: now - 86_400_000 * (idx + 2),
      })),
      {
        id: 'arch_ramen',
        content: '超愛吃濃郁豚骨拉麵加溏心蛋跟大量蔥花',
        category: 'preference' as const,
        confidence: 0.9,
        source: 'auto' as const,
        tier: 'archival' as const,
        importance: 0.8,
        recallCount: 2,
        createdAt: now - 86_400_000 * 15,
        updatedAt: now - 86_400_000 * 15,
      },
    ]

    const recall = await recallMemoriesForTurn(
      memories,
      '今天晚上好想吃豚骨拉麵加溏心蛋喔！',
      DEFAULT_SETTINGS,
      { skipRemoteEmbedding: true }
    )

    expect(recall.coreMemories.map((m) => m.id)).toContain('core_1')
    expect(recall.recalledMemories[0]?.id).toBe('arch_ramen')

    const reinforced = reinforceRecalledMemories(memories, ['arch_ramen'], now)
    const promoted = reinforced.find((m) => m.id === 'arch_ramen')
    expect(promoted?.recallCount).toBe(3)
    expect(promoted?.tier).toBe('core')

    const toggled = toggleMemoryTier(reinforced, 'arch_ramen')
    expect(toggled.find((m) => m.id === 'arch_ramen')?.tier).toBe('archival')

    const prompt = buildFishSystemPrompt({
      personality: DEFAULT_PERSONALITY,
      vitals: createInitialVitals(),
      memories,
      coreMemories: recall.coreMemories,
      recalledMemories: recall.recalledMemories,
      nicknames: [],
    })
    expect(prompt).toContain('海馬體本輪語義聯想喚醒的相關記憶')
    expect(prompt).toContain('豚骨拉麵')
    expect(prompt).toContain('search_web')
    expect(prompt).toContain('fetch_live_news')
  })

  it('reports storage diagnostics and strips raw embeddings cleanly during JSON backup export', () => {
    const st = createInitialState()
    st.memories = [
      {
        id: 'm_vec',
        content: '喜歡收集海洋插畫',
        category: 'preference',
        confidence: 0.9,
        source: 'manual',
        tier: 'core',
        importance: 0.95,
        recallCount: 1,
        embedding: [0.6, 0.8],
        embeddingModel: 'gemini:gemini-embedding-001',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ]

    const diag = getStorageDiagnostics(st)
    expect(diag.coreCount).toBe(1)
    expect(diag.vectorizedCount).toBe(1)

    const exported = JSON.parse(serializeBackupForExport(st)) as typeof st
    expect(exported.memories[0].tier).toBe('core')
    expect(exported.memories[0].embedding).toBeUndefined()
  })
})

import { getHobbyGameplayBonuses, getHobbyPerkInfo } from './lifeEngine'

describe('hobby mastery perks & real gameplay bonuses', () => {
  it('unlocks concrete game score & cooking mood bonuses at Lv.3 and Lv.5 and injects mastered hobbies into prompt', () => {
    const life = createInitialLifeState(DEFAULT_PERSONALITY, new Date('2026-12-03T13:00:00'))
    expect(getHobbyGameplayBonuses(life.hobbies).gameScoreMultiplier).toBe(1)
    expect(getHobbyGameplayBonuses(life.hobbies).feedMoodBonus).toBe(0)

    const upgradedHobbies = life.hobbies.map((h) => {
      if (h.category === 'gaming') return { ...h, level: 3 }
      if (h.category === 'cooking') return { ...h, level: 5 }
      return h
    })
    const bonuses = getHobbyGameplayBonuses(upgradedHobbies)
    expect(bonuses.gameScoreMultiplier).toBe(1.15)
    expect(bonuses.feedMoodBonus).toBe(0.12)
    expect(getHobbyPerkInfo(upgradedHobbies.find((h) => h.category === 'cooking')!).rankTitle).toBe('👑 大師')

    const summary = summarizeLifeForPrompt({ ...life, hobbies: upgradedHobbies })
    expect(summary).toContain('你已練出專長心得的領域')
    expect(summary).toContain('👑 大師')
  })
})

import { searchWebLive } from './webSearchTools'

function makeGeminiSseResponse(events: unknown[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const evt of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(evt)}\n\n`))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

describe('OS + tool-call continuation & Gemini Google Search Grounding', () => {
  it('strips multiple [OS] blocks across tool rounds without leaking raw tags into spoken text', () => {
    const combined =
      '[OS] 先換個表情再回答 [/OS][OS] 先換個表情再回答 [/OS][OS] 好了來回他！ [/OS]\n哼，這就跟你說北港必吃鴨肉飯！'
    const parsed = parseInnerOs(combined)
    expect(parsed.spoken).toBe('哼，這就跟你說北港必吃鴨肉飯！')
    expect(parsed.spoken).not.toContain('[OS]')
    expect(parsed.innerOs).toBe('先換個表情再回答\n\n好了來回他！')
    expect(parsed.hasOpenOs).toBe(false)
  })

  it('continues to Round 2 when Gemini emits [OS]-only text plus a functionCall', async () => {
    let callCount = 0
    const mockFetch = vi.fn(async () => {
      callCount += 1
      if (callCount === 1) {
        return makeGeminiSseResponse([
          {
            candidates: [
              {
                content: {
                  parts: [
                    { text: '[OS] 他問我喜不喜歡白飯，先切表情再回他！ [/OS]' },
                    { functionCall: { name: 'set_expression', args: { expression: '3clever' } } },
                  ],
                },
              },
            ],
          },
        ])
      }
      return makeGeminiSseResponse([
        {
          candidates: [
            {
              content: {
                parts: [{ text: '哼，本鯨當然最愛熱騰騰的白飯啦！' }],
              },
            },
          ],
        },
      ])
    })

    const originalFetch = globalThis.fetch
    globalThis.fetch = mockFetch as unknown as typeof fetch
    try {
      const settings = {
        ...DEFAULT_SETTINGS,
        activeProvider: 'gemini' as const,
        providers: {
          ...DEFAULT_SETTINGS.providers,
          gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'test-key-123' },
        },
      }
      let rawOutput = ''
      let appliedExpression = ''
      await streamFishReply({
        settings,
        personality: DEFAULT_PERSONALITY,
        vitals: createInitialVitals(),
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '你喜歡白飯嗎？', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          rawOutput += d
        },
        tools: {
          onExpression: (expr) => {
            appliedExpression = expr
          },
        },
      })

      expect(callCount).toBe(2)
      expect(appliedExpression).toBe('3clever')
      const parsed = parseInnerOs(rawOutput)
      expect(parsed.innerOs).toContain('先切表情再回他')
      expect(parsed.spoken).toBe('哼，本鯨當然最愛熱騰騰的白飯啦！')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('still enters Round 2 for search_web even when Round 1 includes brief spoken transition text', async () => {
    let streamRounds = 0
    let googleSearchCalled = false
    const mockFetch = vi.fn(async (url: string) => {
      if (String(url).includes(':generateContent?')) {
        googleSearchCalled = true
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: '北港推薦：老受鴨肉飯、阿等土豆油飯、北港圓仔湯。' }] },
                groundingMetadata: {
                  groundingChunks: [
                    { web: { title: '北港美食指南', uri: 'https://example.tw/beigang' } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }

      streamRounds += 1
      if (streamRounds === 1) {
        return makeGeminiSseResponse([
          {
            candidates: [
              {
                content: {
                  parts: [
                    { text: '[OS] 幫他搜北港美食！ [/OS]等我一下，我幫你查！' },
                    { functionCall: { name: 'search_web', args: { query: '北港美食' } } },
                  ],
                },
              },
            ],
          },
        ])
      }
      return makeGeminiSseResponse([
        {
          candidates: [
            {
              content: {
                parts: [{ text: '查到了！北港必吃老受鴨肉飯跟阿等土豆油飯喔！' }],
              },
            },
          ],
        },
      ])
    })

    const originalFetch = globalThis.fetch
    globalThis.fetch = mockFetch as unknown as typeof fetch
    try {
      const settings = {
        ...DEFAULT_SETTINGS,
        activeProvider: 'gemini' as const,
        providers: {
          ...DEFAULT_SETTINGS.providers,
          gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'test-key-789' },
        },
      }
      let rawOutput = ''
      await streamFishReply({
        settings,
        personality: DEFAULT_PERSONALITY,
        vitals: createInitialVitals(),
        memories: [],
        nicknames: [],
        messages: [{ id: 'u2', role: 'user', content: '你查查北港美食', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          rawOutput += d
        },
      })

      expect(googleSearchCalled).toBe(true)
      expect(streamRounds).toBe(2)
      const parsed = parseInnerOs(rawOutput)
      expect(parsed.spoken).toContain('老受鴨肉飯')
      expect(parsed.spoken).not.toContain('[OS]')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('uses Gemini native Google Search Grounding in searchWebLive and formats source chunks', async () => {
    const capturedBodies: Array<Record<string, unknown>> = []
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.body) {
        capturedBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '北港必吃美食包含老受鴨肉飯、福安鴨肉飯、阿等土豆油飯與北港圓仔湯。',
                  },
                ],
              },
              groundingMetadata: {
                groundingChunks: [
                  { web: { title: '雲林北港朝天宮美食攻略', uri: 'https://example.tw/beigang-food' } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })

    const originalFetch = globalThis.fetch
    globalThis.fetch = mockFetch as unknown as typeof fetch
    try {
      const settings = {
        ...DEFAULT_SETTINGS,
        providers: {
          ...DEFAULT_SETTINGS.providers,
          gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'test-key-456' },
        },
      }
      const result = await searchWebLive('北港美食', settings)
      expect(capturedBodies[0]?.tools).toEqual([{ google_search: {} }])
      expect(result).toContain('Google 即時搜尋「北港美食」結果')
      expect(result).toContain('老受鴨肉飯')
      expect(result).toContain('雲林北港朝天宮美食攻略')
      expect(result).toContain('https://example.tw/beigang-food')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('never false-awakens archival memories on unrelated chat even with <= 18 total memories, and awakens on genuine matches', async () => {
    const now = Date.now()
    const memories = [
      {
        id: 'm_beigang',
        content: '平日在雲林縣北港鎮工作，放假時會回雲林縣四湖鄉老家或住處休息',
        category: 'event' as const,
        confidence: 0.9,
        source: 'tool' as const,
        tier: 'archival' as const,
        importance: 0.72,
        recallCount: 0,
        createdAt: now - 3_600_000,
        updatedAt: now - 3_600_000,
      },
      {
        id: 'm_holiday',
        content: '近期排了五天連假準備放假',
        category: 'event' as const,
        confidence: 0.9,
        source: 'auto' as const,
        tier: 'archival' as const,
        importance: 0.74,
        recallCount: 0,
        createdAt: now - 1_800_000,
        updatedAt: now - 1_800_000,
      },
      {
        id: 'm_dev',
        content: '具備程式開發能力，幫 Aibo 寫了天氣換裝功能',
        category: 'goal' as const,
        confidence: 0.9,
        source: 'auto' as const,
        tier: 'core' as const,
        importance: 0.9,
        recallCount: 0,
        createdAt: now - 7_200_000,
        updatedAt: now - 7_200_000,
      },
    ]

    // Unrelated chatter must wake ZERO archival memories
    for (const unrelated of [
      '又改了好多東西 讓我看看效果如何',
      '現在你可以真的自由查資料了',
      '讓你自由查',
    ]) {
      const res = await recallMemoriesForTurn(memories, unrelated, DEFAULT_SETTINGS, {
        skipRemoteEmbedding: true,
        nowMs: now,
      })
      expect(res.recalledIds).toEqual([])
    }

    // Genuinely related queries awaken the matching archival memory cleanly
    const holidayRecall = await recallMemoriesForTurn(
      memories,
      '下週放假要去哪裡玩好呢',
      DEFAULT_SETTINGS,
      { skipRemoteEmbedding: true, nowMs: now }
    )
    expect(holidayRecall.recalledIds).toContain('m_holiday')

    const beigangRecall = await recallMemoriesForTurn(
      memories,
      '北港有什麼好吃的',
      DEFAULT_SETTINGS,
      { skipRemoteEmbedding: true, nowMs: now }
    )
    expect(beigangRecall.recalledIds).toContain('m_beigang')

    // Manually toggling core -> archival resets recallCount so it won't instantly re-promote
    const promoted = reinforceRecalledMemories(
      reinforceRecalledMemories(
        reinforceRecalledMemories(memories, ['m_holiday'], now),
        ['m_holiday'],
        now + 1000
      ),
      ['m_holiday'],
      now + 2000
    )
    expect(promoted.find((m) => m.id === 'm_holiday')?.tier).toBe('core')
    const reArchived = toggleMemoryTier(promoted, 'm_holiday')
    const target = reArchived.find((m) => m.id === 'm_holiday')
    expect(target?.tier).toBe('archival')
    expect(target?.recallCount).toBe(0)
    expect(target?.lastRecalledAt).toBeUndefined()
  })

  it('replaces legacy 魚片 across relationship stage, life logs, and wishes when userCallsign is customized', () => {
    const crisPersonality = { ...DEFAULT_PERSONALITY, userCallsign: 'Cris' }
    const life = createInitialLifeState(DEFAULT_PERSONALITY, new Date('2026-12-03T15:00:00'))
    // Simulate older saved schedule outcome containing hardcoded 魚片
    life.schedule.blocks[0] = {
      ...life.schedule.blocks[0],
      status: 'done',
      outcomeLog: '改天一定要叫魚片買焦糖布丁來吃看看',
    }
    const prompt = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: createInitialVitals(),
      memories: [],
      nicknames: [],
      life,
      wishes: [
        {
          id: 'w1',
          title: '要是我能不用每天催魚片去買飯就好了',
          reason: '想吃熱騰騰白飯',
          category: 'companion',
          emoji: '🍱',
          status: 'pending',
          source: 'chat',
          createdAt: Date.now(),
        },
      ],
    })
    expect(prompt).not.toContain('魚片')
    expect(prompt).toContain('Cris')
  })

  it('rejects unrelated gemini-embedding-001 pairs with baseline cos ~0.69 while waking genuinely related semantic hits', async () => {
    // Construct normalized 2D vectors with exact cosine similarities against query [1, 0]:
    // - unrelated archival holiday memory: cos = 0.69 (typical gemini-embedding-001 unrelated floor)
    // - related archival debug memory: cos = 0.84 (genuinely semantically close)
    const now = Date.now()
    const memories = [
      {
        id: 'arch_holiday',
        content: '近期排了五天連假準備放假',
        category: 'event' as const,
        confidence: 0.9,
        source: 'auto' as const,
        tier: 'archival' as const,
        importance: 0.78,
        recallCount: 0,
        embedding: [0.69, Math.sqrt(1 - 0.69 * 0.69)],
        embeddingModel: 'gemini:gemini-embedding-001',
        createdAt: now - 3_600_000,
        updatedAt: now - 3_600_000,
      },
      {
        id: 'arch_debug',
        content: '平常寫程式除錯很常熬夜改功能',
        category: 'habit' as const,
        confidence: 0.9,
        source: 'auto' as const,
        tier: 'archival' as const,
        importance: 0.75,
        recallCount: 0,
        embedding: [0.84, Math.sqrt(1 - 0.84 * 0.84)],
        embeddingModel: 'gemini:gemini-embedding-001',
        createdAt: now - 3_600_000,
        updatedAt: now - 3_600_000,
      },
      {
        id: 'core_dummy',
        content: '稱呼是 Cris',
        category: 'identity' as const,
        confidence: 1,
        source: 'manual' as const,
        tier: 'core' as const,
        importance: 0.95,
        recallCount: 0,
        embedding: [0.68, Math.sqrt(1 - 0.68 * 0.68)],
        embeddingModel: 'gemini:gemini-embedding-001',
        createdAt: now - 3_600_000,
        updatedAt: now - 3_600_000,
      },
    ]

    const originalFetch = globalThis.fetch
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ embedding: { values: [1, 0] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }) as unknown as typeof fetch

    try {
      const settings = {
        ...DEFAULT_SETTINGS,
        activeProvider: 'gemini' as const,
        providers: {
          ...DEFAULT_SETTINGS.providers,
          gemini: { ...DEFAULT_SETTINGS.providers.gemini, apiKey: 'test-key-vec' },
        },
      }
      const res = await recallMemoriesForTurn(memories, 'Bug果然永遠修不完 哈哈', settings, {
        nowMs: now,
      })
      expect(res.usedVectors).toBe(true)
      expect(res.recalledIds).not.toContain('arch_holiday')
      expect(res.recalledIds).toContain('arch_debug')
      expect(res.recalledHits[0]?.matchPct).toBe(84)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

import { analyzeUserCue, buildTurnMotivationBrief } from './motivationEngine'

describe('motivationEngine situational & internal drive responsiveness', () => {
  it('distinguishes user conversational cues across comfort, affection, request, checkin, tease, and share', () => {
    expect(analyzeUserCue('今天上班好累不想動了').kind).toBe('comfort')
    expect(analyzeUserCue('我會帶你一起走啦').kind).toBe('affection')
    expect(analyzeUserCue('你幫我查一下北港美食').kind).toBe('request')
    expect(analyzeUserCue('早安').kind).toBe('checkin')
    expect(analyzeUserCue('Bug果然永遠修不完 哈哈').kind).toBe('tease')
    expect(analyzeUserCue('我剛剛去買了一杯超好喝的鮮奶茶回來').kind).toBe('share')
  })

  it('surfaces fresh discovery sharing drive on open check-ins while keeping emotional priority on affection moments', () => {
    const now = new Date('2026-12-03T15:00:00')
    const life = createInitialLifeState(DEFAULT_PERSONALITY, now)
    life.artifacts = [
      {
        id: 'art_fresh',
        kind: 'wiki',
        hobbyId: 'hobby_reading',
        title: '深海管水母冷知識',
        subtitle: 'Wikipedia',
        summary: '可長到數十公尺的神奇群體生物',
        fishReview: '超酷！',
        createdAt: now.getTime() - 20 * 60_000,
      },
    ]

    const checkinBrief = buildTurnMotivationBrief({
      personality: DEFAULT_PERSONALITY,
      vitals: createInitialVitals(now.getTime()),
      life,
      recentMessages: [{ id: 'u1', role: 'user', content: '在幹嘛', createdAt: now.getTime() }],
      now,
    })
    expect(checkinBrief.userCue.kind).toBe('checkin')
    expect(checkinBrief.activeDrives.some((d) => d.includes('深海管水母冷知識'))).toBe(true)

    const affectionBrief = buildTurnMotivationBrief({
      personality: DEFAULT_PERSONALITY,
      vitals: createInitialVitals(now.getTime()),
      life,
      recentMessages: [
        { id: 'u2', role: 'user', content: '我會帶你一起走啦', createdAt: now.getTime() },
      ],
      now,
    })
    expect(affectionBrief.userCue.kind).toBe('affection')
    expect(affectionBrief.activeDrives.some((d) => d.includes('深海管水母冷知識'))).toBe(false)
    expect(affectionBrief.activeDrives[0]).toContain('心裡')
  })

  it('context-gates vitals, wishes, life schedule, and catchphrases so non-food reflective turns stay completely free of rice/tail keyword spam', () => {
    const now = new Date('2026-12-03T20:00:00')
    const crisPersonality = { ...DEFAULT_PERSONALITY, userCallsign: 'Cris' }
    const life = createInitialLifeState(crisPersonality, now)
    const wishes = [
      {
        id: 'w_rice',
        title: '要是我能一鍵召喚雲端白飯外送就好了',
        reason: '想吃熱白飯',
        category: 'companion' as const,
        emoji: '🍱',
        status: 'pending' as const,
        source: 'chat' as const,
        createdAt: now.getTime(),
      },
    ]

    const reflectivePrompt = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: createInitialVitals(now.getTime()),
      memories: [],
      nicknames: [],
      life,
      wishes,
      recentMessages: [
        {
          id: 'u_ref',
          role: 'user',
          content: '那你自己評價自己的話 你覺得你現在差多少',
          createdAt: now.getTime(),
        },
      ],
    })
    expect(reflectivePrompt).not.toContain('白飯')
    expect(reflectivePrompt).not.toContain('尾鰭')
    expect(reflectivePrompt).not.toContain('本魚')
    expect(reflectivePrompt).not.toContain('本鯨')
    expect(reflectivePrompt).not.toContain('雲端白飯外送')

    const foodPrompt = buildFishSystemPrompt({
      personality: crisPersonality,
      vitals: createInitialVitals(now.getTime()),
      memories: [],
      nicknames: [],
      life,
      wishes,
      recentMessages: [
        {
          id: 'u_food',
          role: 'user',
          content: '你幫我查一下北港美食',
          createdAt: now.getTime(),
        },
      ],
    })
    expect(foodPrompt).toContain('今日白飯')
    expect(foodPrompt).toContain('吃貨屬性')
  })
})



