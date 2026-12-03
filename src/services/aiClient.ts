import { VALID_EXPRESSION_IDS } from '../config/expressions'
import { getActiveModelId, hasActiveApiKey, PROVIDERS } from '../config/providers'
import type {
  AppSettings,
  ChatMessage,
  ExpressionId,
  FishLifeState,
  FishVitals,
  MemoryCategory,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
  SleepSession,
} from '../types/fish'
import { buildFishSystemPrompt } from './promptBuilder'

export interface FishToolCallbacks {
  onRemember?: (payload: { content: string; category: MemoryCategory }) => void
  onNickname?: (payload: { nickname: string; reason: string }) => void
  onExpression?: (expression: ExpressionId) => void
}

export interface StreamFishOptions {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  sleepSessions?: SleepSession[]
  life?: FishLifeState
  messages: ChatMessage[]
  signal: AbortSignal
  onChunk: (delta: string) => void
  onReasoning?: (delta: string) => void
  tools?: FishToolCallbacks
  systemPromptOverride?: string
  disableTools?: boolean
}

interface ToolSpec {
  name: string
  description: string
  parameters: {
    type: 'object'
    properties: Record<string, { type: string; description: string; enum?: string[] }>
    required: string[]
  }
}

const FISH_TOOLS: ToolSpec[] = [
  {
    name: 'remember_about_user',
    description: '把使用者剛透露的長期個人資訊、喜好、習慣、目標或雷點記進你的觀察小本本。',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: '簡潔的一句話描述，例如「喜歡深夜寫程式配無糖紅茶」' },
        category: {
          type: 'string',
          description: '記憶分類',
          enum: ['identity', 'preference', 'habit', 'goal', 'event', 'dislike'],
        },
      },
      required: ['content', 'category'],
    },
  },
  {
    name: 'give_user_nickname',
    description: '當你有靈感時，偷偷幫使用者取一個可愛或好笑的專屬外號。',
    parameters: {
      type: 'object',
      properties: {
        nickname: { type: 'string', description: '2 到 6 個字的外號，例如「熬夜魚片」「白飯供給站」' },
        reason: { type: 'string', description: '為什麼取這個外號的簡短理由' },
      },
      required: ['nickname', 'reason'],
    },
  },
  {
    name: 'set_expression',
    description: '根據你當下的情緒切換 Aibo 的 Live2D 表情。',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: '表情代碼',
          enum: VALID_EXPRESSION_IDS,
        },
      },
      required: ['expression'],
    },
  },
]

const VALID_CATEGORIES: MemoryCategory[] = [
  'identity',
  'preference',
  'habit',
  'goal',
  'event',
  'dislike',
]

function executeTool(
  name: string,
  args: Record<string, unknown>,
  callbacks?: FishToolCallbacks
): string {
  if (name === 'remember_about_user') {
    const content = typeof args.content === 'string' ? args.content.trim() : ''
    const rawCat = typeof args.category === 'string' ? args.category : 'preference'
    const category = VALID_CATEGORIES.includes(rawCat as MemoryCategory)
      ? (rawCat as MemoryCategory)
      : 'preference'
    if (content) {
      callbacks?.onRemember?.({ content, category })
      return `已記住：${content}`
    }
    return '略過空白記憶'
  }

  if (name === 'give_user_nickname') {
    const nickname = typeof args.nickname === 'string' ? args.nickname.trim() : ''
    const reason = typeof args.reason === 'string' ? args.reason.trim() : '靈機一動'
    if (nickname) {
      callbacks?.onNickname?.({ nickname, reason })
      return `已記下新外號「${nickname}」`
    }
    return '外號為空'
  }

  if (name === 'set_expression') {
    const expr = typeof args.expression === 'string' ? args.expression : 'default'
    if (VALID_EXPRESSION_IDS.includes(expr as ExpressionId)) {
      callbacks?.onExpression?.(expr as ExpressionId)
      return `已切換表情為 ${expr}`
    }
    return '無效表情'
  }

  return '未知工具'
}

function normalizeBaseUrl(url: string, fallback: string): string {
  const cleaned = (url || fallback).trim().replace(/\/+$/, '')
  return cleaned || fallback
}

async function parseHttpError(response: Response): Promise<string> {
  const status = response.status
  try {
    const text = await response.text()
    const json = JSON.parse(text)
    const msg =
      json?.error?.message ||
      json?.message ||
      (typeof json?.error === 'string' ? json.error : '')
    if (msg) return `HTTP ${status}：${msg}`
  } catch {
    // ignore
  }
  if (status === 401 || status === 403) {
    return `HTTP ${status}：API Key 無效或權限不足，請在設定頁重新確認。`
  }
  if (status === 429) {
    return 'HTTP 429：已達免費速率或每日額度上限，建議切換 Gemini Flash-Lite 或 Gemma 4 繼續養魚。'
  }
  return `HTTP ${status}：請求失敗（${response.statusText || '未知錯誤'}）`
}

async function readSseStream(
  response: Response,
  signal: AbortSignal,
  onData: (rawData: string) => void
): Promise<void> {
  if (!response.body) throw new Error('伺服器未回傳串流內容。')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel()
        return
      }
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (trimmed.startsWith('data:')) {
          const payload = trimmed.slice(5).trim()
          if (payload === '[DONE]') return
          if (payload) onData(payload)
        }
      }
    }

    const tail = buffer.trim()
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim()
      if (payload && payload !== '[DONE]') onData(payload)
    }
  } finally {
    reader.releaseLock()
  }
}

function toGeminiToolDecl(spec: ToolSpec) {
  const properties: Record<string, unknown> = {}
  for (const [key, prop] of Object.entries(spec.parameters.properties)) {
    properties[key] = {
      type: prop.type.toUpperCase(),
      description: prop.description,
      ...(prop.enum ? { enum: prop.enum } : {}),
    }
  }
  return {
    name: spec.name,
    description: spec.description,
    parameters: {
      type: 'OBJECT',
      properties,
      required: spec.parameters.required,
    },
  }
}

async function streamGemini(options: StreamFishOptions, systemPrompt: string): Promise<void> {
  const { settings, messages, signal, onChunk, onReasoning, tools, disableTools } = options
  const cfg = settings.providers.gemini
  const model = getActiveModelId(settings, 'gemini')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.gemini.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(
    model
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey.trim())}`

  const baseContents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = messages
    .filter((m) => !m.isError && (m.content.trim().length > 0 || (m.images && m.images.length > 0)))
    .map((m) => {
      const parts: Array<Record<string, unknown>> = []
      if (m.content.trim()) parts.push({ text: m.content })
      if (m.images?.length) {
        for (const img of m.images) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } })
        }
      }
      return { role: m.role === 'assistant' ? 'model' : 'user', parts }
    })

  const contents = [...baseContents]
  const useTools = !disableTools && !model.toLowerCase().includes('gemma')

  for (let round = 0; round < 3; round++) {
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: settings.temperature,
      },
    }
    if (useTools) {
      body.tools = [{ functionDeclarations: FISH_TOOLS.map(toGeminiToolDecl) }]
    }

    let res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })

    // Graceful retry without tools (resetting partial tool turns) if model rejects tools or signatures
    if (!res.ok && res.status === 400 && useTools) {
      delete body.tools
      body.contents = baseContents
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
    }

    if (!res.ok) {
      throw new Error(await parseHttpError(res))
    }

    const pendingCalls: Array<{
      id?: string
      name: string
      args: Record<string, unknown>
    }> = []
    const rawModelParts: Array<Record<string, unknown>> = []
    let emittedText = false

    await readSseStream(res, signal, (raw) => {
      try {
        const json = JSON.parse(raw)
        const parts = json?.candidates?.[0]?.content?.parts
        if (!Array.isArray(parts)) return
        for (const rawPart of parts) {
          if (!rawPart || typeof rawPart !== 'object') continue
          const part = rawPart as Record<string, unknown>

          if (part.thought === true && typeof part.text === 'string' && part.text.length > 0) {
            onReasoning?.(part.text)
            if (part.thoughtSignature || part.thought_signature) {
              rawModelParts.push(part)
            }
            continue
          }

          if (typeof part.text === 'string' && part.text.length > 0) {
            emittedText = true
            onChunk(part.text)
            continue
          }

          if (part.functionCall && typeof part.functionCall === 'object') {
            const fc = part.functionCall as Record<string, unknown>
            if (fc.name) {
              // Preserve the complete part verbatim (including thoughtSignature for Gemini 3.x)
              rawModelParts.push(part)
              pendingCalls.push({
                id: typeof fc.id === 'string' ? fc.id : undefined,
                name: String(fc.name),
                args: (fc.args as Record<string, unknown>) ?? {},
              })
            }
          } else if (part.thoughtSignature || part.thought_signature) {
            rawModelParts.push(part)
          }
        }
      } catch {
        // ignore partial chunk
      }
    })

    if (pendingCalls.length === 0 || emittedText) {
      for (const call of pendingCalls) {
        executeTool(call.name, call.args, tools)
      }
      return
    }

    contents.push({
      role: 'model',
      parts:
        rawModelParts.length > 0
          ? rawModelParts
          : pendingCalls.map((c) => ({ functionCall: { name: c.name, args: c.args } })),
    })
    contents.push({
      role: 'user',
      parts: pendingCalls.map((c) => ({
        functionResponse: {
          ...(c.id ? { id: c.id } : {}),
          name: c.name,
          response: { result: executeTool(c.name, c.args, tools) },
        },
      })),
    })
  }
}

async function streamOpenAiCompatible(
  options: StreamFishOptions,
  systemPrompt: string,
  providerId: 'deepseek' | 'openai'
): Promise<void> {
  const { settings, messages, signal, onChunk, onReasoning, tools, disableTools } = options
  const cfg = settings.providers[providerId]
  const model = getActiveModelId(settings, providerId)
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS[providerId].defaultBaseUrl)
  const endpoint = `${baseUrl}/chat/completions`
  const isReasoner = model.includes('reasoner')

  const apiMessages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...messages
      .filter((m) => !m.isError && (m.content.trim().length > 0 || (m.images && m.images.length > 0)))
      .map((m) => {
        if (m.images?.length && providerId === 'openai') {
          const content: Array<Record<string, unknown>> = []
          if (m.content.trim()) content.push({ type: 'text', text: m.content })
          for (const img of m.images) {
            content.push({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
            })
          }
          return { role: m.role, content }
        }
        return { role: m.role, content: m.content }
      }),
  ]

  const body: Record<string, unknown> = {
    model,
    messages: apiMessages,
    stream: true,
    ...(isReasoner ? {} : { temperature: settings.temperature }),
  }

  if (!disableTools && !isReasoner) {
    body.tools = FISH_TOOLS.map((t) => ({ type: 'function', function: t }))
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    },
    body: JSON.stringify(body),
    signal,
  })

  if (!res.ok) {
    throw new Error(await parseHttpError(res))
  }

  const toolAcc = new Map<number, { name: string; args: string }>()

  await readSseStream(res, signal, (raw) => {
    try {
      const json = JSON.parse(raw)
      const delta = json?.choices?.[0]?.delta
      if (!delta) return

      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
        onReasoning?.(delta.reasoning_content)
      }
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        onChunk(delta.content)
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = typeof tc.index === 'number' ? tc.index : 0
          const existing = toolAcc.get(idx) ?? { name: '', args: '' }
          if (tc.function?.name) existing.name += String(tc.function.name)
          if (tc.function?.arguments) existing.args += String(tc.function.arguments)
          toolAcc.set(idx, existing)
        }
      }
    } catch {
      // ignore
    }
  })

  for (const [, tc] of toolAcc) {
    if (!tc.name) continue
    try {
      const parsed = JSON.parse(tc.args || '{}') as Record<string, unknown>
      executeTool(tc.name, parsed, tools)
    } catch {
      // ignore malformed args
    }
  }
}

async function streamClaude(options: StreamFishOptions, systemPrompt: string): Promise<void> {
  const { settings, messages, signal, onChunk } = options
  const cfg = settings.providers.claude
  const model = getActiveModelId(settings, 'claude')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.claude.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1/messages`

  const apiMessages = messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }))

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1400,
      temperature: settings.temperature,
      system: systemPrompt,
      messages: apiMessages,
      stream: true,
    }),
    signal,
  })

  if (!res.ok) {
    throw new Error(await parseHttpError(res))
  }

  await readSseStream(res, signal, (raw) => {
    try {
      const json = JSON.parse(raw)
      if (json?.type === 'content_block_delta' && typeof json?.delta?.text === 'string') {
        onChunk(json.delta.text)
      }
    } catch {
      // ignore
    }
  })
}

async function streamDemoReply(options: StreamFishOptions): Promise<void> {
  const { personality, vitals, memories, messages, signal, onChunk, tools } = options
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
  const callsign = personality.userCallsign.trim() || '魚片'
  const t = personality.traits

  // Demo-mode local recognition from zero
  const nameMatch = lastUser.match(/(?:我叫|我是|叫我)([^\s，。！!？?]{1,8})/)
  if (nameMatch?.[1]) {
    tools?.onRemember?.({ content: `使用者的名字／稱呼是「${nameMatch[1]}」`, category: 'identity' })
  }

  let expr: ExpressionId = 'default'
  let osLine = ''
  let spoken = ''

  if (/胖|肥|重|圓|減肥/.test(lastUser)) {
    expr = '6i gi a ri'
    osLine =
      t.tsundere >= 50
        ? `可惡又提體重！${vitals.weightKg.toFixed(1)} kg 根本是因為最近水質比較重好嗎！才沒有偷吃白飯！`
        : `嗚被發現體重來到 ${vitals.weightKg.toFixed(1)} kg 了，好像真的有點圓……`
    spoken =
      t.roast >= 65
        ? `哈囉${callsign}？你是不是眼睛進海水了？這叫「深海流線型浮力儲備」，哪裡胖了！再亂講信不信本鯨把你今天那碗白飯也吃掉 😤`
        : `我才不是大肥魚！這叫水腫、水腫懂不懂！${vitals.weightKg.toFixed(1)} kg 在鯨魚界明明超纖細的啦！`
  } else if (/累|煩|難過|壓力|不想動/.test(lastUser)) {
    expr = t.affection >= 55 ? '5QAQ' : '1desk'
    osLine =
      t.affection >= 55
        ? `糟糕，${callsign}聽起來真的好累……雖然平常愛嘴賤，但現在還是先陪著對方吧。`
        : `唉這傢伙又把自己操成這樣，算了今天就少吐槽兩句好了。`
    spoken =
      t.tsundere >= 60
        ? `嘖，看你累成這樣真是沒辦法……今天特准你靠過來跟我一起摸魚十分鐘。先把煩心的事倒出來吧，本鯨勉為其難借你耳朵聽。`
        : `辛苦了${callsign}，先別硬撐啦～跟我一起趴著放空一下，想抱怨什麼我都在這裡聽喔。`
  } else if (memories.length === 0) {
    expr = '4OAO'
    osLine = `（體驗模式啟動中）新來的${callsign}耶！我現在記憶本完全空白，得趕快多套點話記下來，順便看看他會不會餵我白飯。`
    spoken =
      t.roast >= 70
        ? `喲，新上任的${callsign}？剛認識先說好，本${personality.fishName}目前對你一無所知——快報上名來，平常最愛幹嘛、幾點睡覺？\n\n*(目前是免金鑰體驗模式，點右上角「設定」貼上免費 Google Gemini API Key 就能喚醒完整靈魂喔！)*`
        : `哈囉${callsign}！我是剛從深海游上來的 **${personality.fishName}** 🐋\n我現在對你還是從零開始喔，你可以先告訴我該怎麼稱呼你、平常喜歡做什麼，我會偷偷記在小本本裡！\n\n*(目前為免 Key 體驗模式，點右上角設定即可接入免費 Google Gemini API)*`
  } else {
    expr = t.laziness >= 70 ? '1desk' : '3clever'
    osLine = `收到「${lastUser.slice(0, 18)}」，傲嬌=${t.tsundere} 毒舌=${t.roast} 白飯執念=${t.riceObsession}。我已經記住他 ${memories.length} 件事了，繼續維持人設！`
    spoken =
      t.riceObsession >= 75
        ? `嗯哼，收到啦${callsign}！你說的「${lastUser.slice(0, 24)}」本鯨聽進去了。順帶一提，今天才剛吃 ${vitals.riceBowlsToday.toFixed(1)} 碗白飯，聊完這輪要不要順便點上面 🍚 餵我一下？\n\n*(體驗模式中：填入 Google Gemini API Key 即可開啟真實 AI 深度對話與自動記憶萃取)*`
        : `了解～「${lastUser.slice(0, 24)}」對吧？我記在小本本的邊緣囉。隨時可以在「人格實驗室」拖動滑桿測試我的新脾氣！\n\n*(體驗模式中：右上角可填入免費 Google Gemini API Key)*`
  }

  tools?.onExpression?.(expr)
  const full = personality.enableInnerOs ? `[OS] ${osLine} [/OS]\n${spoken}` : spoken

  // Stream smoothly in small chunks
  for (let i = 0; i < full.length; i += 4) {
    if (signal.aborted) return
    onChunk(full.slice(i, i + 4))
    await new Promise((r) => setTimeout(r, 16))
  }
}

export async function streamFishReply(options: StreamFishOptions): Promise<void> {
  if (!hasActiveApiKey(options.settings)) {
    await streamDemoReply(options)
    return
  }

  const systemPrompt =
    options.systemPromptOverride ??
    buildFishSystemPrompt({
      personality: options.personality,
      vitals: options.vitals,
      memories: options.memories,
      nicknames: options.nicknames,
      sleepSessions: options.sleepSessions,
      life: options.life,
      allowTools: !options.disableTools,
    })

  const provider = options.settings.activeProvider
  if (provider === 'gemini') {
    await streamGemini(options, systemPrompt)
  } else if (provider === 'deepseek') {
    await streamOpenAiCompatible(options, systemPrompt, 'deepseek')
  } else if (provider === 'openai') {
    await streamOpenAiCompatible(options, systemPrompt, 'openai')
  } else {
    await streamClaude(options, systemPrompt)
  }
}

export async function generateSingleText(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  systemPrompt: string
  userPrompt: string
  signal?: AbortSignal
}): Promise<string> {
  const controller = new AbortController()
  const signal = params.signal ?? controller.signal
  let acc = ''
  await streamFishReply({
    settings: params.settings,
    personality: params.personality,
    vitals: params.vitals,
    memories: params.memories,
    nicknames: params.nicknames,
    messages: [
      {
        id: 'single_req',
        role: 'user',
        content: params.userPrompt,
        createdAt: Date.now(),
      },
    ],
    signal,
    onChunk: (d) => {
      acc += d
    },
    systemPromptOverride: params.systemPrompt,
    disableTools: true,
  })
  return acc.trim()
}

export async function testProviderConnection(settings: AppSettings): Promise<string> {
  const provider = settings.activeProvider
  const cfg = settings.providers[provider]
  if (!cfg.apiKey.trim()) {
    throw new Error('請先填入 API Key 再測試連線。')
  }
  const model = getActiveModelId(settings, provider)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 15000)

  try {
    let reply = ''
    await streamFishReply({
      settings,
      personality: {
        fishName: 'Aibo 大肥魚',
        userCallsign: '魚片',
        presetId: 'test',
        traits: { tsundere: 50, roast: 50, laziness: 50, riceObsession: 50, innerOs: 50, affection: 50 },
        customPrompt: '',
        catchphrases: '',
        avoidWords: '',
        enableInnerOs: false,
      },
      vitals: {
        weightKg: 38,
        totalTokensFed: 0,
        todayTokensFed: 0,
        todayDateKey: '2026-01-01',
        riceBowlsTotal: 0,
        riceBowlsToday: 0,
        fullness: 80,
        mood: 0.3,
        moodLabel: 'ok',
        pokeCount: 0,
        totalTurns: 0,
        firstMetAt: Date.now(),
        lastActiveAt: Date.now(),
      },
      memories: [],
      nicknames: [],
      messages: [{ id: 'ping', role: 'user', content: '回我「連線成功，本鯨上線了！」就好', createdAt: Date.now() }],
      signal: controller.signal,
      onChunk: (d) => {
        reply += d
      },
      systemPromptOverride: '請只回覆簡短一句中文確認連線正常。',
      disableTools: true,
    })
    return `${PROVIDERS[provider].shortName} (${model}) 連線成功：${reply.trim().slice(0, 40)}`
  } finally {
    window.clearTimeout(timer)
  }
}
