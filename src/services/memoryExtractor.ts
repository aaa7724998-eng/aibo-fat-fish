import { hasActiveApiKey } from '../config/providers'
import type {
  AppSettings,
  FishVitals,
  MemoryCategory,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
} from '../types/fish'
import { generateSingleText } from './aiClient'

export interface ExtractedMemoryPayload {
  content: string
  category: MemoryCategory
}

export interface BackgroundExtractionResult {
  newMemories: ExtractedMemoryPayload[]
  newNickname?: { nickname: string; reason: string }
}

const TRIVIAL_RE =
  /^(你好|嗨|哈囉|早安|晚安|謝謝|ok|okay|好|好的|嗯|對|哈哈|笑死|測試|test|hi|hello)[?？!！。~\s]*$/i

const VALID_CATEGORIES: MemoryCategory[] = [
  'identity',
  'preference',
  'habit',
  'goal',
  'event',
  'dislike',
]

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.trim()
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : cleaned
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function demoExtract(
  userText: string,
  existingMemories: MemoryItem[]
): BackgroundExtractionResult {
  const clean = userText.trim()
  const newMemories: ExtractedMemoryPayload[] = []
  const hasSimilar = (frag: string) =>
    existingMemories.some((m) => m.content.toLowerCase().includes(frag.toLowerCase()))

  const likeMatch = clean.match(/我(?:很|超|最)?喜歡([^，。！!？?]{2,18})/)
  if (likeMatch?.[1] && !hasSimilar(likeMatch[1])) {
    newMemories.push({ content: `喜歡${likeMatch[1].trim()}`, category: 'preference' })
  }

  const dislikeMatch = clean.match(/我(?:很|超|最)?討厭([^，。！!？?]{2,18})/)
  if (dislikeMatch?.[1] && !hasSimilar(dislikeMatch[1])) {
    newMemories.push({ content: `不喜歡${dislikeMatch[1].trim()}`, category: 'dislike' })
  }

  const goalMatch = clean.match(/我(?:最近)?想(?:要)?([^，。！!？?]{3,22})/)
  if (goalMatch?.[1] && !hasSimilar(goalMatch[1])) {
    newMemories.push({ content: `最近想${goalMatch[1].trim()}`, category: 'goal' })
  }

  let newNickname: { nickname: string; reason: string } | undefined
  if (/熬夜|半夜|凌晨|睡不著/.test(clean)) {
    newNickname = { nickname: '熬夜魚片', reason: '半夜還不睡覺抓包' }
  }

  return { newMemories, newNickname }
}

/**
 * Quiet background extractor inspired by mobile-ai-assistant.
 * Runs AFTER the main assistant reply finishes (zero added latency to chat),
 * steadily building a "from zero" notebook about the user.
 */
export async function runBackgroundMemoryExtractor(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  userMessage: string
  assistantMessage: string
  existingMemories: MemoryItem[]
  nicknames: NicknameRecord[]
}): Promise<BackgroundExtractionResult> {
  const { settings, personality, vitals, userMessage, assistantMessage, existingMemories, nicknames } =
    params

  const cleanUser = userMessage.trim()
  if (cleanUser.length < 5 || TRIVIAL_RE.test(cleanUser)) {
    return { newMemories: [] }
  }

  if (!hasActiveApiKey(settings)) {
    return demoExtract(cleanUser, existingMemories)
  }

  const existingList =
    existingMemories.length > 0
      ? existingMemories
          .slice(0, 25)
          .map((m) => `- [${m.category}] ${m.content}`)
          .join('\n')
      : '（目前完全空白）'

  const existingNicks = nicknames.map((n) => n.nickname).join('、') || '無'

  const prompt = `請分析剛剛使用者與「${personality.fishName}」的一輪對話，只輸出合法 JSON，不要其他文字：
{
  "memories": [
    { "content": "簡短一句關於使用者的長期事實", "category": "identity|preference|habit|goal|event|dislike" }
  ],
  "nickname": null 或 { "nickname": "2-6字可愛好笑的外號", "reason": "簡短理由" }
}

規則：
1. 只萃取「使用者親口透露」且值得長期記住的事實（姓名/暱稱、職業/專長、喜好、生活習慣、近期目標、發生的事、地雷）。
2. 不要重複下面已記住的內容；如果這輪只是閒聊沒新資訊，memories 請回傳空陣列 []。
3. nickname 只有在出現特別有梗的新特徵時才偶爾產生（大多數時候回傳 null，且勿與已有外號重複：${existingNicks}）。

【已知記憶】
${existingList}

【本輪對話】
使用者：${cleanUser}
大肥魚：${assistantMessage.slice(0, 260)}`

  try {
    const raw = await generateSingleText({
      settings,
      personality,
      vitals,
      memories: existingMemories,
      nicknames,
      systemPrompt: '你是精準的個人記憶萃取器，只回傳嚴格 JSON。',
      userPrompt: prompt,
    })

    const parsed = parseJsonObject(raw)
    if (!parsed) return { newMemories: [] }

    const rawMems = Array.isArray(parsed.memories) ? parsed.memories : []
    const newMemories: ExtractedMemoryPayload[] = []

    for (const item of rawMems) {
      if (!item || typeof item !== 'object') continue
      const obj = item as Record<string, unknown>
      const content = typeof obj.content === 'string' ? obj.content.trim() : ''
      const cat = typeof obj.category === 'string' ? obj.category : 'preference'
      if (!content || content.length < 3) continue
      const dup = existingMemories.some(
        (m) => m.content.includes(content) || content.includes(m.content)
      )
      if (dup) continue
      newMemories.push({
        content: content.slice(0, 80),
        category: VALID_CATEGORIES.includes(cat as MemoryCategory)
          ? (cat as MemoryCategory)
          : 'preference',
      })
    }

    let newNickname: { nickname: string; reason: string } | undefined
    if (parsed.nickname && typeof parsed.nickname === 'object') {
      const nickObj = parsed.nickname as Record<string, unknown>
      const nick = typeof nickObj.nickname === 'string' ? nickObj.nickname.trim() : ''
      const reason = typeof nickObj.reason === 'string' ? nickObj.reason.trim() : '偷偷取的'
      const dupNick = nicknames.some((n) => n.nickname === nick)
      if (nick && nick.length <= 10 && !dupNick) {
        newNickname = { nickname: nick, reason }
      }
    }

    return { newMemories: newMemories.slice(0, 3), newNickname }
  } catch {
    return { newMemories: [] }
  }
}
