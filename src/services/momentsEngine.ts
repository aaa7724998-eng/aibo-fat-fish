import { VALID_EXPRESSION_IDS } from '../config/expressions'
import { hasActiveApiKey } from '../config/providers'
import type {
  AppSettings,
  ChatMessage,
  ExpressionId,
  FishLifeState,
  FishVitals,
  MemoryItem,
  MomentPost,
  NicknameRecord,
  PersonalityConfig,
  ScheduleBlock,
} from '../types/fish'
import { uid } from '../utils/id'
import { generateSingleText } from './aiClient'
import { getRelationshipStage, getTimeSlotInfo, getWeightStage } from './fishEngine'
import { formatMinutesHHMM, summarizeLifeForPrompt } from './lifeEngine'
import { buildPersonalityDirectives } from './promptBuilder'

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.trim()
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : cleaned
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function generateFishMoment(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  recentMessages: ChatMessage[]
  life?: FishLifeState
  focusBlock?: ScheduleBlock
}): Promise<MomentPost> {
  const {
    settings,
    personality,
    vitals,
    memories,
    nicknames,
    recentMessages,
    life,
    focusBlock,
  } = params
  const weightStage = getWeightStage(vitals.weightKg)
  const rel = getRelationshipStage(memories.length, vitals.totalTurns, vitals.firstMetAt)
  const time = getTimeSlotInfo()
  const callsign =
    nicknames.find((n) => n.pinned)?.nickname || personality.userCallsign.trim() || '魚片'

  const stats = {
    riceBowlsToday: Number(vitals.riceBowlsToday.toFixed(1)),
    tokensToday: vitals.todayTokensFed,
    weightKg: Number(vitals.weightKg.toFixed(1)),
    stageLabel: weightStage.label,
    relationshipLabel: rel.label,
  }

  if (!hasActiveApiKey(settings)) {
    if (focusBlock) {
      const outcomeHint = focusBlock.outcomeLog || focusBlock.detail
      return {
        id: uid('moment'),
        content: `今日自主行程打卡 ${focusBlock.emoji}【${focusBlock.title}】（${formatMinutesHHMM(focusBlock.startMin)}-${formatMinutesHHMM(focusBlock.endMin)}）\n${outcomeHint}\n順帶一提今天已經吃了 ${stats.riceBowlsToday} 碗白飯，${callsign}有空記得來誇獎我！`,
        innerOs: focusBlock.innerThought,
        expression: focusBlock.expression,
        moodTag: `${focusBlock.emoji} 充實生活`,
        stats,
        liked: false,
        comments: [],
        createdAt: Date.now(),
      }
    }

    const lastUser = [...recentMessages].reverse().find((m) => m.role === 'user')?.content
    const topicHint = lastUser ? `剛剛跟${callsign}聊到「${lastUser.slice(0, 16)}」` : `今天在手機水族箱裡照行程表過自己的小日子`
    const t = personality.traits
    const content =
      t.roast >= 60
        ? `${topicHint}，結果今天才只餵了本鯨 ${stats.riceBowlsToday} 碗白飯（${stats.tokensToday} token），這點熱量連塞牙縫都不夠吧？先說好，${stats.weightKg} kg 絕對不是胖，是深海水腫！`
        : `${time.slot}冒泡日記 🫧 ${topicHint}，今天吃了 ${stats.riceBowlsToday} 碗白飯，目前 ${stats.weightKg} kg（${stats.stageLabel}）！猜猜${callsign}等一下會不會跑來留言吐槽我～`

    return {
      id: uid('moment'),
      content,
      innerOs: `發完這條動態先偷偷刷新看${callsign}會不會來按讚。`,
      expression: t.roast >= 60 ? '6i gi a ri' : '2mic',
      moodTag: stats.riceBowlsToday >= 2 ? '吃飽炫耀中' : '討飯摸魚中',
      stats,
      liked: false,
      comments: [],
      createdAt: Date.now(),
    }
  }

  const chatSnippet = recentMessages
    .slice(-8)
    .map((m) => `${m.role === 'user' ? callsign : personality.fishName}：${m.content.slice(0, 90)}`)
    .join('\n')

  const memSnippet = memories
    .slice(0, 8)
    .map((m) => `- ${m.content}`)
    .join('\n')

  const lifeSnippet = summarizeLifeForPrompt(life)
  const focusHint = focusBlock
    ? `\n【特別指定本次動態主題】\n請重點分享你剛剛／正在執行的這項自主行程：${focusBlock.emoji}「${focusBlock.title}」—— ${focusBlock.outcomeLog || focusBlock.detail}`
    : ''

  const userPrompt = `請以「${personality.fishName}」的身份，發一條像微信朋友圈／Threads 一樣有活人感的短動態，並只回傳 JSON：
{
  "content": "60~140字的動態文案，融入今天真實生活行程、娛樂心得或互動吐槽",
  "innerOs": "1句藏起來的內心小劇場",
  "moodTag": "3~6字狀態標籤，例如：音遊破紀錄、吃飽摸魚中",
  "expression": "default|3clever|4OAO|5QAQ|6i gi a ri|7keyboard|1desk|2mic"
}

【你的性格參數】
${buildPersonalityDirectives(personality)}

【今日真實數據】
- 時間：${time.full}
- 體重：${stats.weightKg} kg（${stats.stageLabel}）
- 今日白飯：${stats.riceBowlsToday} 碗（${stats.tokensToday} token）
- 關係階段：${stats.relationshipLabel}（稱呼對方：${callsign}）

【你的自主生活與娛樂行程】
${lifeSnippet || '今天在深海小窩自由摸魚'}${focusHint}

【你記得關於對方的事】
${memSnippet || '剛認識還一片空白'}

【最近聊天片段】
${chatSnippet || '今天還沒什麼聊天紀錄，剛上線冒泡'}`

  const raw = await generateSingleText({
    settings,
    personality,
    vitals,
    memories,
    nicknames,
    systemPrompt: '你是熱愛發朋友圈吐槽日常的 Aibo 大肥魚，請嚴格只輸出 JSON。',
    userPrompt,
  })

  const parsed = parseJsonObject(raw)
  const rawExpr = typeof parsed?.expression === 'string' ? parsed.expression : '2mic'
  const expression: ExpressionId = VALID_EXPRESSION_IDS.includes(rawExpr as ExpressionId)
    ? (rawExpr as ExpressionId)
    : '2mic'

  return {
    id: uid('moment'),
    content:
      typeof parsed?.content === 'string' && parsed.content.trim()
        ? parsed.content.trim()
        : raw.slice(0, 180) || `今天吃了 ${stats.riceBowlsToday} 碗白飯，${stats.weightKg} kg 依舊是深海最輕盈的鯨！`,
    innerOs: typeof parsed?.innerOs === 'string' ? parsed.innerOs.trim() : undefined,
    expression,
    moodTag:
      typeof parsed?.moodTag === 'string' && parsed.moodTag.trim()
        ? parsed.moodTag.trim().slice(0, 12)
        : '深海冒泡中',
    stats,
    liked: false,
    comments: [],
    createdAt: Date.now(),
  }
}

export async function replyToMomentComment(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  post: MomentPost
  userComment: string
}): Promise<string> {
  const { settings, personality, vitals, memories, nicknames, post, userComment } = params
  const callsign =
    nicknames.find((n) => n.pinned)?.nickname || personality.userCallsign.trim() || '魚片'

  if (!hasActiveApiKey(settings)) {
    if (/胖|肥|重/.test(userComment)) {
      return `都說了不是大肥魚！是鯨！而且胖也是你這${callsign}拿 token 餵出來的！`
    }
    return `哼，${callsign}居然真的跑來留言了，看在你捧場的份上今晚多聽你講兩句話吧～`
  }

  const prompt = `你剛剛發了這條朋友圈動態：
「${post.content}」

${callsign} 在底下留言說：
「${userComment}」

請完全依照你的性格設定，用 1~2 句簡短、有活人感的朋友圈回覆嗆回去或互動（不要加 [OS]，直接回留言文字即可）。`

  const reply = await generateSingleText({
    settings,
    personality,
    vitals,
    memories,
    nicknames,
    systemPrompt: `你是「${personality.fishName}」，正在回覆自己朋友圈貼文底下的留言。\n${buildPersonalityDirectives(personality)}`,
    userPrompt: prompt,
  })

  return reply.replace(/\[OS\][\s\S]*?\[\/OS\]/gi, '').trim() || '哼，記在小本本上了！'
}
