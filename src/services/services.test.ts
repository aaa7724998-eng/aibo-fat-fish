import { describe, expect, it, vi } from 'vitest'
import { streamFishReply } from './aiClient'
import { runBackgroundMemoryExtractor } from './memoryExtractor'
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

describe('memoryExtractor', () => {
  it('skips trivial greetings without calling the API', async () => {
    const state = createInitialState()
    state.settings.providers.gemini.apiKey = 'AIza-test'
    const fetchMock = vi.fn<typeof fetch>()
    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      const res = await runBackgroundMemoryExtractor({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        userMessage: '早安！',
        assistantMessage: '早安～',
        existingMemories: [],
        nicknames: [],
      })
      expect(res.newMemories).toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('extracts preferences, dislikes, goals, and nicknames in demo mode', async () => {
    const state = createInitialState()
    const res = await runBackgroundMemoryExtractor({
      settings: state.settings,
      personality: state.personality,
      vitals: state.vitals,
      userMessage: '我超喜歡吃拉麵，但我很討厭香菜，我最近想學日文，昨晚又熬夜了',
      assistantMessage: '收到啦！',
      existingMemories: [],
      nicknames: [],
    })
    expect(res.newMemories.some((m) => m.category === 'preference' && m.content.includes('吃拉麵'))).toBe(true)
    expect(res.newMemories.some((m) => m.category === 'dislike' && m.content.includes('香菜'))).toBe(true)
    expect(res.newMemories.some((m) => m.category === 'goal' && m.content.includes('學日文'))).toBe(true)
    expect(res.newNickname?.nickname).toBe('熬夜魚片')
  })

  it('parses fenced JSON from AI response, deduplicates memories, and sanitizes categories', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'openai'
    state.settings.providers.openai.apiKey = 'sk-test'

    const aiPayload = [
      '```json',
      JSON.stringify({
        memories: [
          { content: '已經存在的習慣', category: 'habit' },
          { content: '假日喜歡去海邊散步', category: 'unknown_cat' },
        ],
        nickname: { nickname: '海風魚片', reason: '喜歡去海邊' },
      }),
      '```',
    ].join('\n')

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeSseResponse([
        JSON.stringify({ choices: [{ delta: { content: aiPayload } }] }),
      ])
    )
    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      const res = await runBackgroundMemoryExtractor({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        userMessage: '我假日都很喜歡去海邊散步吹風',
        assistantMessage: '聽起來超舒服！',
        existingMemories: [
          {
            id: 'm1',
            content: '已經存在的習慣',
            category: 'habit',
            confidence: 1,
            source: 'auto',
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
        ],
        nicknames: [],
      })
      expect(res.newMemories).toEqual([
        { content: '假日喜歡去海邊散步', category: 'preference' },
      ])
      expect(res.newNickname).toEqual({ nickname: '海風魚片', reason: '喜歡去海邊' })
    } finally {
      globalThis.fetch = origFetch
    }
  })
})

describe('aiClient resilience & protocol edge cases', () => {
  it('preserves Gemini 3.x thoughtSignature parts across tool-call rounds', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'gemini'
    state.settings.providers.gemini.apiKey = 'AIza-test'

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: { id: 'fc_1', name: 'set_expression', args: { expression: '3clever' } },
                      thoughtSignature: 'sig_abc_123',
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
            candidates: [{ content: { parts: [{ text: '哼哼，本鯨超聰明！' }] } }],
          }),
        ])
      )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let text = ''
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '你好聰明', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          text += d
        },
      })
      expect(text).toBe('哼哼，本鯨超聰明！')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      const secondReqBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body))
      const modelTurn = secondReqBody.contents.find(
        (c: { role: string }) => c.role === 'model'
      )
      expect(modelTurn.parts[0].thoughtSignature).toBe('sig_abc_123')
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('retries OpenAI-compatible requests without tools/stream_options on HTTP 400 and reports usage', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'openai'
    state.settings.providers.openai.apiKey = 'sk-test'

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'unsupported' } }), { status: 400 }))
      .mockResolvedValueOnce(
        makeSseResponse([
          JSON.stringify({ choices: [{ delta: { content: '相容模式正常回覆！' } }] }),
          JSON.stringify({ usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }),
        ])
      )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let text = ''
      let totalTokens = 0
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '測試', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: (d) => {
          text += d
        },
        onUsage: (u) => {
          totalTokens += u.totalTokens
        },
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      const retryBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body))
      expect(retryBody.tools).toBeUndefined()
      expect(retryBody.stream_options).toBeUndefined()
      expect(text).toBe('相容模式正常回覆！')
      expect(totalTokens).toBe(120)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('reports real Claude token usage from message_start and message_delta events', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'claude'
    state.settings.providers.claude.apiKey = 'sk-ant-test'

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeSseResponse([
        JSON.stringify({
          type: 'message_start',
          message: { usage: { input_tokens: 210, output_tokens: 1 } },
        }),
        JSON.stringify({
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: '收到！' },
        }),
        JSON.stringify({
          type: 'message_delta',
          usage: { output_tokens: 34 },
        }),
      ])
    )

    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      let reported = 0
      await streamFishReply({
        settings: state.settings,
        personality: state.personality,
        vitals: state.vitals,
        memories: [],
        nicknames: [],
        messages: [{ id: 'u1', role: 'user', content: '哈囉', createdAt: Date.now() }],
        signal: new AbortController().signal,
        onChunk: () => {},
        onUsage: (u) => {
          reported += u.totalTokens
        },
      })
      expect(reported).toBe(244)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('throws friendly quota guidance on HTTP 429', async () => {
    const state = createInitialState()
    state.settings.activeProvider = 'gemini'
    state.settings.providers.gemini.apiKey = 'AIza-test'

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 429 }))
    const origFetch = globalThis.fetch
    globalThis.fetch = fetchMock
    try {
      await expect(
        streamFishReply({
          settings: state.settings,
          personality: state.personality,
          vitals: state.vitals,
          memories: [],
          nicknames: [],
          messages: [{ id: 'u1', role: 'user', content: 'hi', createdAt: Date.now() }],
          signal: new AbortController().signal,
          onChunk: () => {},
        })
      ).rejects.toThrow(/429/)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})

describe('storage backup migration & validation', () => {
  it('merges partial legacy backups cleanly with defaults', () => {
    const legacyJson = JSON.stringify({
      vitals: { weightKg: 48.2 },
      personality: { fishName: '小藍鯨' },
    })
    const restored = parseImportedBackup(legacyJson)
    expect(restored.vitals.weightKg).toBe(48.2)
    expect(restored.personality.fishName).toBe('小藍鯨')
    expect(restored.settings.backgroundMemoryExtraction).toBe(true)
    expect(restored.life.hobbies.length).toBeGreaterThanOrEqual(6)
  })

  it('supports optional includeApiKeys flag when explicitly requested', () => {
    const state = createInitialState()
    state.settings.providers.gemini.apiKey = 'AIzaExplicit'
    expect(serializeBackupForExport(state)).not.toContain('AIzaExplicit')
    expect(serializeBackupForExport(state, { includeApiKeys: true })).toContain('AIzaExplicit')
  })

  it('rejects non-object JSON backups cleanly', () => {
    expect(() => parseImportedBackup('"not-an-object"')).toThrow(/格式不正確/)
  })
})

import { ensureHydrationToday, logWaterDrink } from './hydrationService'
import { buildFishSystemPrompt } from './promptBuilder'
import { createStarterWishes } from './wishEngine'

describe('hydration streak rollover, starter wishes, and dynamic context gating', () => {
  it('resets hydration streakDays when skipping more than one calendar day', () => {
    const day1 = new Date('2026-12-01T18:00:00')
    const state = createInitialState()
    const goalHit = logWaterDrink(
      { ...state.hydration, dateKey: '2026-12-01', goalMl: 1000 },
      { ml: 1000, label: '達標', emoji: '💧' },
      day1
    )
    expect(goalHit.hydration.streakDays).toBe(1)

    // Consecutive day preserves streak
    const day2 = ensureHydrationToday(goalHit.hydration, new Date('2026-12-02T09:00:00'))
    expect(day2.streakDays).toBe(1)

    // Skipping 2 days resets streak to 0
    const day4 = ensureHydrationToday(goalHit.hydration, new Date('2026-12-04T09:00:00'))
    expect(day4.streakDays).toBe(0)
  })

  it('marks already-implemented hydration and weather wishes as fulfilled and keeps unbuilt wishes pending', () => {
    const starter = createStarterWishes(1_700_000_000_000)
    const pending = starter.filter((w) => w.status === 'pending')
    const fulfilled = starter.filter((w) => w.status === 'fulfilled')
    expect(pending.length).toBeGreaterThanOrEqual(2)
    expect(fulfilled.some((w) => w.title.includes('喝了幾杯水'))).toBe(true)
    expect(fulfilled.some((w) => w.title.includes('雨傘或墨鏡'))).toBe(true)
  })

  it('dynamically gates weather context when the user mentions their live detected city', () => {
    const state = createInitialState()
    state.weather.current = {
      city: '新竹',
      latitude: 24.81,
      longitude: 120.96,
      temperatureC: 22,
      apparentC: 21,
      weatherCode: 3,
      condition: 'cloudy',
      conditionLabel: '陰天',
      emoji: '☁️',
      isDay: true,
      precipProbPct: 20,
      windKmh: 18,
      updatedAt: Date.now(),
      source: 'manual',
    }
    const promptWithCity = buildFishSystemPrompt({
      personality: state.personality,
      vitals: state.vitals,
      memories: [],
      nicknames: [],
      weather: state.weather,
      recentMessages: [{ id: 'm1', role: 'user', content: '等等要去新竹辦事', createdAt: Date.now() }],
    })
    expect(promptWithCity).toContain('新竹')
    expect(promptWithCity).toContain('即時天氣')
  })
})
