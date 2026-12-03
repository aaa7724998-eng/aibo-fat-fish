import { VALID_EXPRESSION_IDS } from '../config/expressions'
import { getActiveModelId, hasActiveApiKey, PROVIDERS } from '../config/providers'
import type {
  AppSettings,
  ChatMessage,
  ExpressionId,
  FishLifeState,
  FishVitals,
  FishWish,
  HydrationState,
  MemoryCategory,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
  PomodoroState,
  SleepSession,
  WeatherState,
  WishCategory,
} from '../types/fish'
import { parseInnerOs } from '../utils/innerOs'
import { buildFishSystemPrompt } from './promptBuilder'
import { fetchLiveWorldNewsForChat, searchWebLive } from './webSearchTools'

export interface FishToolCallbacks {
  onRemember?: (payload: { content: string; category: MemoryCategory }) => void
  onNickname?: (payload: { nickname: string; reason: string }) => void
  onWish?: (payload: {
    title: string
    reason: string
    category: WishCategory
    emoji: string
  }) => void
  onExpression?: (expression: ExpressionId) => void
  onWebSearch?: (label: string) => void
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
}

export interface StreamFishOptions {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  coreMemories?: MemoryItem[]
  recalledMemories?: MemoryItem[]
  nicknames: NicknameRecord[]
  sleepSessions?: SleepSession[]
  life?: FishLifeState
  weather?: WeatherState
  hydration?: HydrationState
  pomodoro?: PomodoroState
  wishes?: FishWish[]
  messages: ChatMessage[]
  signal: AbortSignal
  onChunk: (delta: string) => void
  onReasoning?: (delta: string) => void
  onUsage?: (usage: TokenUsage) => void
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
    description: '把使用者剛親口透露的長期個人資訊、喜好、習慣、目標或雷點記進你的觀察小本本。',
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
    name: 'search_web',
    description: '即時用 Google 上網搜尋最新資訊，包含台灣在地美食店家、景點評價、最新新聞、動漫作品、科技與生活攻略。',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '精簡明確的搜尋關鍵字，例如「北港美食推薦」「葬送的芙莉蓮 第二季」「今日台灣天氣」',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'fetch_live_news',
    description: '讀取今日即時世界焦點或科技圈熱門新聞標題，適合聊最新時事或主動分享今天的新鮮話題。',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: '新聞主題類型：world（國際焦點）或 tech（科技新知）',
          enum: ['world', 'tech'],
        },
      },
      required: [],
    },
  },
  {
    name: 'give_user_nickname',
    description: '當你有靈感時，偷偷幫使用者取一個可愛或好笑的專屬外號。',
    parameters: {
      type: 'object',
      properties: {
        nickname: { type: 'string', description: '2 到 6 個字的外號，例如「夜貓工程師」「白飯供給站」' },
        reason: { type: 'string', description: '為什麼取這個外號的簡短理由' },
      },
      required: ['nickname', 'reason'],
    },
  },
  {
    name: 'make_feature_wish',
    description: '把你想擁有的新功能願望（「要是我會做什麼就好了」）記進願望清單，讓主人以後寫程式幫你加上。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '願望標題，例如「要是我能提醒你每天喝水就好了」' },
        reason: { type: 'string', description: '為什麼想要這個能力、實作後想怎麼一起用（1~2句）' },
        category: {
          type: 'string',
          description: '願望分類',
          enum: ['appearance', 'entertainment', 'tool', 'device', 'companion'],
        },
        emoji: { type: 'string', description: '1 個代表這個願望的 emoji' },
      },
      required: ['title', 'reason', 'category'],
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

const VALID_WISH_CATS: WishCategory[] = [
  'appearance',
  'entertainment',
  'tool',
  'device',
  'companion',
]

// Tools whose return values must be fed back to the model in a follow-up round
// even if Round 1 already emitted a brief spoken transition line.
const RETRIEVAL_TOOLS = new Set(['search_web', 'fetch_live_news'])

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  callbacks?: FishToolCallbacks,
  settings?: AppSettings
): Promise<string> {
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

  if (name === 'search_web') {
    const query = typeof args.query === 'string' ? args.query.trim() : ''
    if (!query) return '請提供搜尋關鍵字'
    callbacks?.onWebSearch?.(`上網查詢「${query}」`)
    return searchWebLive(query, settings)
  }

  if (name === 'fetch_live_news') {
    const topic = args.topic === 'tech' ? 'tech' : 'world'
    callbacks?.onWebSearch?.(topic === 'tech' ? '瀏覽今日科技新知' : '瀏覽今日世界新聞')
    return fetchLiveWorldNewsForChat(topic)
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

  if (name === 'make_feature_wish') {
    const title = typeof args.title === 'string' ? args.title.trim().slice(0, 34) : ''
    const reason =
      typeof args.reason === 'string' && args.reason.trim()
        ? args.reason.trim().slice(0, 130)
        : '想要這個超酷的新功能！'
    const rawCat = typeof args.category === 'string' ? args.category : 'companion'
    const category = VALID_WISH_CATS.includes(rawCat as WishCategory)
      ? (rawCat as WishCategory)
      : 'companion'
    const emoji =
      typeof args.emoji === 'string' && args.emoji.trim() ? args.emoji.trim().slice(0, 4) : '🌠'
    if (title) {
      callbacks?.onWish?.({ title, reason, category, emoji })
      return `已寫進願望清單：「${title}」`
    }
    return '願望標題為空'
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
  const { settings, messages, signal, onChunk, onReasoning, onUsage, tools, disableTools } = options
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
    let roundText = ''
    let roundUsage: TokenUsage | null = null

    await readSseStream(res, signal, (raw) => {
      try {
        const json = JSON.parse(raw)
        const um = json?.usageMetadata
        if (um && typeof um === 'object') {
          const inputTokens = Number(um.promptTokenCount) || 0
          const outputTokens =
            (Number(um.candidatesTokenCount) || 0) + (Number(um.thoughtsTokenCount) || 0)
          const totalTokens = Number(um.totalTokenCount) || inputTokens + outputTokens
          if (totalTokens > 0) {
            roundUsage = { inputTokens, outputTokens, totalTokens }
          }
        }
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
            roundText += part.text
            const hasSig = Boolean(part.thoughtSignature || part.thought_signature)
            const prev = rawModelParts[rawModelParts.length - 1]
            if (
              !hasSig &&
              prev &&
              typeof prev.text === 'string' &&
              !prev.thought &&
              !prev.thoughtSignature &&
              !prev.thought_signature &&
              !prev.functionCall
            ) {
              prev.text = `${prev.text}${part.text}`
            } else {
              rawModelParts.push(part)
            }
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

    if (roundUsage) {
      onUsage?.(roundUsage)
    }

    const hasSpokenReply = parseInnerOs(roundText).spoken.trim().length > 0
    const needsToolResponse = pendingCalls.some((c) => RETRIEVAL_TOOLS.has(c.name))
    if (pendingCalls.length === 0 || (hasSpokenReply && !needsToolResponse)) {
      await Promise.all(
        pendingCalls.map((call) => executeTool(call.name, call.args, tools, settings))
      )
      return
    }

    const toolResults = await Promise.all(
      pendingCalls.map(async (c) => ({
        call: c,
        result: await executeTool(c.name, c.args, tools, settings),
      }))
    )

    if (hasSpokenReply) {
      onChunk('\n\n')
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
      parts: toolResults.map(({ call: c, result }) => ({
        functionResponse: {
          ...(c.id ? { id: c.id } : {}),
          name: c.name,
          response: { result },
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
  const { settings, messages, signal, onChunk, onReasoning, onUsage, tools, disableTools } = options
  const cfg = settings.providers[providerId]
  const model = getActiveModelId(settings, providerId)
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS[providerId].defaultBaseUrl)
  const endpoint = `${baseUrl}/chat/completions`
  const isReasoner = model.includes('reasoner')
  const useTools = !disableTools && !isReasoner

  const baseMessages: Array<Record<string, unknown>> = [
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

  const loopMessages = [...baseMessages]

  for (let round = 0; round < 3; round++) {
    const body: Record<string, unknown> = {
      model,
      messages: loopMessages,
      stream: true,
      stream_options: { include_usage: true },
      ...(isReasoner ? {} : { temperature: settings.temperature }),
    }

    if (useTools) {
      body.tools = FISH_TOOLS.map((t) => ({ type: 'function', function: t }))
    }

    let res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify(body),
      signal,
    })

    // Graceful retry without tools/stream_options if a custom OpenAI-compatible endpoint rejects them
    if (!res.ok && res.status === 400) {
      delete body.tools
      delete body.stream_options
      body.messages = baseMessages
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey.trim()}`,
        },
        body: JSON.stringify(body),
        signal,
      })
    }

    if (!res.ok) {
      throw new Error(await parseHttpError(res))
    }

    const toolAcc = new Map<number, { id: string; name: string; args: string }>()
    let assistantText = ''
    let roundUsage: TokenUsage | null = null

    await readSseStream(res, signal, (raw) => {
      try {
        const json = JSON.parse(raw)
        if (json?.usage && typeof json.usage === 'object') {
          const inputTokens = Number(json.usage.prompt_tokens) || 0
          const outputTokens = Number(json.usage.completion_tokens) || 0
          const totalTokens = Number(json.usage.total_tokens) || inputTokens + outputTokens
          if (totalTokens > 0) {
            roundUsage = { inputTokens, outputTokens, totalTokens }
          }
        }
        const delta = json?.choices?.[0]?.delta
        if (!delta) return

        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
          onReasoning?.(delta.reasoning_content)
        }
        if (typeof delta.content === 'string' && delta.content.length > 0) {
          assistantText += delta.content
          onChunk(delta.content)
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === 'number' ? tc.index : 0
            const existing = toolAcc.get(idx) ?? { id: '', name: '', args: '' }
            if (typeof tc.id === 'string' && tc.id) existing.id = tc.id
            if (tc.function?.name) existing.name += String(tc.function.name)
            if (tc.function?.arguments) existing.args += String(tc.function.arguments)
            toolAcc.set(idx, existing)
          }
        }
      } catch {
        // ignore
      }
    })

    if (roundUsage) {
      onUsage?.(roundUsage)
    }

    const pendingCalls = [...toolAcc.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, tc], idx) => ({
        id: tc.id || `call_${round}_${idx}`,
        name: tc.name.trim(),
        args: tc.args || '{}',
      }))
      .filter((tc) => tc.name.length > 0)

    const hasSpokenReply = parseInnerOs(assistantText).spoken.trim().length > 0
    const needsToolResponse = pendingCalls.some((c) => RETRIEVAL_TOOLS.has(c.name))
    if (pendingCalls.length === 0 || (hasSpokenReply && !needsToolResponse)) {
      for (const tc of pendingCalls) {
        try {
          const parsed = JSON.parse(tc.args) as Record<string, unknown>
          await executeTool(tc.name, parsed, tools, settings)
        } catch {
          // ignore malformed args
        }
      }
      return
    }

    if (hasSpokenReply) {
      onChunk('\n\n')
    }

    loopMessages.push({
      role: 'assistant',
      content: assistantText || null,
      tool_calls: pendingCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.args },
      })),
    })

    for (const tc of pendingCalls) {
      let result = '工具參數解析失敗'
      try {
        const parsed = JSON.parse(tc.args) as Record<string, unknown>
        result = await executeTool(tc.name, parsed, tools, settings)
      } catch {
        // fallback error result
      }
      loopMessages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: result,
      })
    }
  }
}

async function streamClaude(options: StreamFishOptions, systemPrompt: string): Promise<void> {
  const { settings, messages, signal, onChunk, onReasoning, onUsage, tools, disableTools } = options
  const cfg = settings.providers.claude
  const model = getActiveModelId(settings, 'claude')
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.claude.defaultBaseUrl)
  const endpoint = `${baseUrl}/v1/messages`
  const useTools = !disableTools

  const baseMessages: Array<Record<string, unknown>> = messages
    .filter((m) => !m.isError && (m.content.trim().length > 0 || (m.images && m.images.length > 0)))
    .map((m) => {
      if (m.images?.length) {
        const blocks: Array<Record<string, unknown>> = m.images.map((img) => ({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mimeType,
            data: img.base64,
          },
        }))
        if (m.content.trim()) {
          blocks.push({ type: 'text', text: m.content })
        }
        return { role: m.role, content: blocks }
      }
      return { role: m.role, content: m.content }
    })

  const loopMessages = [...baseMessages]

  for (let round = 0; round < 3; round++) {
    const body: Record<string, unknown> = {
      model,
      max_tokens: 1400,
      temperature: settings.temperature,
      system: systemPrompt,
      messages: loopMessages,
      stream: true,
    }
    if (useTools) {
      body.tools = FISH_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }))
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
      signal,
    })

    if (!res.ok) {
      throw new Error(await parseHttpError(res))
    }

    const toolBlocks = new Map<number, { id: string; name: string; inputJson: string }>()
    let assistantText = ''
    let inputTokens = 0
    let outputTokens = 0

    await readSseStream(res, signal, (raw) => {
      try {
        const json = JSON.parse(raw)
        if (json?.type === 'message_start' && json?.message?.usage) {
          inputTokens = Number(json.message.usage.input_tokens) || inputTokens
          outputTokens = Number(json.message.usage.output_tokens) || outputTokens
        }
        if (json?.type === 'message_delta' && json?.usage) {
          outputTokens = Number(json.usage.output_tokens) || outputTokens
        }
        if (json?.type === 'content_block_start' && json?.content_block?.type === 'tool_use') {
          const idx = typeof json.index === 'number' ? json.index : toolBlocks.size
          toolBlocks.set(idx, {
            id: String(json.content_block.id || `toolu_${round}_${idx}`),
            name: String(json.content_block.name || ''),
            inputJson: '',
          })
          return
        }
        if (json?.type === 'content_block_delta') {
          if (json?.delta?.type === 'thinking_delta' && typeof json?.delta?.thinking === 'string') {
            onReasoning?.(json.delta.thinking)
          } else if (typeof json?.delta?.text === 'string' && json.delta.text.length > 0) {
            assistantText += json.delta.text
            onChunk(json.delta.text)
          } else if (
            json?.delta?.type === 'input_json_delta' &&
            typeof json?.delta?.partial_json === 'string'
          ) {
            const idx = typeof json.index === 'number' ? json.index : 0
            const existing = toolBlocks.get(idx)
            if (existing) {
              existing.inputJson += json.delta.partial_json
            }
          }
        }
      } catch {
        // ignore
      }
    })

    if (inputTokens + outputTokens > 0) {
      onUsage?.({
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      })
    }

    const pendingTools = [...toolBlocks.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, tb]) => {
        let input: Record<string, unknown> = {}
        try {
          input = tb.inputJson ? (JSON.parse(tb.inputJson) as Record<string, unknown>) : {}
        } catch {
          input = {}
        }
        return { id: tb.id, name: tb.name.trim(), input }
      })
      .filter((tb) => tb.name.length > 0)

    const hasSpokenReply = parseInnerOs(assistantText).spoken.trim().length > 0
    const needsToolResponse = pendingTools.some((tb) => RETRIEVAL_TOOLS.has(tb.name))
    if (pendingTools.length === 0 || (hasSpokenReply && !needsToolResponse)) {
      await Promise.all(
        pendingTools.map((tb) => executeTool(tb.name, tb.input, tools, settings))
      )
      return
    }

    const claudeToolResults = await Promise.all(
      pendingTools.map(async (tb) => ({
        id: tb.id,
        content: await executeTool(tb.name, tb.input, tools, settings),
      }))
    )

    if (hasSpokenReply) {
      onChunk('\n\n')
    }

    const assistantBlocks: Array<Record<string, unknown>> = []
    if (assistantText) {
      assistantBlocks.push({ type: 'text', text: assistantText })
    }
    for (const tb of pendingTools) {
      assistantBlocks.push({
        type: 'tool_use',
        id: tb.id,
        name: tb.name,
        input: tb.input,
      })
    }
    loopMessages.push({ role: 'assistant', content: assistantBlocks })
    loopMessages.push({
      role: 'user',
      content: claudeToolResults.map((res) => ({
        type: 'tool_result',
        tool_use_id: res.id,
        content: res.content,
      })),
    })
  }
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
      coreMemories: options.coreMemories,
      recalledMemories: options.recalledMemories,
      nicknames: options.nicknames,
      sleepSessions: options.sleepSessions,
      life: options.life,
      weather: options.weather,
      hydration: options.hydration,
      pomodoro: options.pomodoro,
      wishes: options.wishes,
      recentMessages: options.messages,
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
