import type {
  ChatMessage,
  FishLifeState,
  FishVitals,
  HydrationState,
  PersonalityConfig,
  WeatherState,
} from '../types/fish'
import { getActiveScheduleBlock } from './lifeEngine'

export type UserSituationKind =
  | 'comfort'
  | 'affection'
  | 'request'
  | 'tease'
  | 'share'
  | 'checkin'
  | 'casual'

export interface UserCueAnalysis {
  kind: UserSituationKind
  /** Positive description of what the user's message feels like right now */
  situationNote: string
  /** Natural response posture that fits this situation */
  responseStyle: string
}

export interface FishMotivationContext {
  personality: PersonalityConfig
  vitals: FishVitals
  life?: FishLifeState
  weather?: WeatherState
  hydration?: HydrationState
  recentMessages?: ChatMessage[]
  now?: Date
}

export interface TurnMotivationBrief {
  userCue: UserCueAnalysis
  activeDrives: string[]
  promptBlock: string
}

/**
 * Lightweight situational reader for the user's latest message.
 * Distinguishes emotional support, warm affection, concrete requests,
 * playful teasing, sharing, casual check-ins, and everyday banter.
 */
export function analyzeUserCue(lastUserText: string): UserCueAnalysis {
  const clean = lastUserText.trim()
  if (!clean) {
    return {
      kind: 'checkin',
      situationNote: '對方剛剛開啟了新對話，氣氛輕鬆開放',
      responseStyle: '帶著你此刻當下的狀態自然開場打招呼，語氣鬆弛親切。',
    }
  }

  // 1. Emotional fatigue / stress / vulnerability
  if (/累死|好累|超累|心累|煩死|好煩|難過|低落|壓力大|崩潰|不想動|好想哭|委屈|失眠|生病|頭痛|不舒服|被罵|沮喪/.test(clean)) {
    return {
      kind: 'comfort',
      situationNote: '對方現在有些疲憊或情緒低落，需要被安靜接住與陪伴',
      responseStyle: '放慢節奏、收斂浮誇玩笑，真誠站在對方這邊傾聽與陪著，語氣自然柔軟（傲嬌高時用低調溫柔的嘴硬關心表現）。',
    }
  }

  // 2. Warmth / affection / appreciation toward Aibo
  if (/帶你|喜歡你|愛你|想你|陪你|你真好|好可愛|謝謝你|辛苦了|一直都在|一起走|不會丟下|都在成長|有在進步|變聰明|變厲害/.test(clean)) {
    return {
      kind: 'affection',
      situationNote: '對方剛流露出真心的善意、肯定或親近感',
      responseStyle: '正面感受這份心意，讓當下真實的情緒反應自然流露（害羞嘴硬、暗爽心軟、或開心回應），專注在彼此的情感互動上。',
    }
  }

  // 3. Explicit task, lookup, or reflective question
  if (
    /[?？]$/.test(clean) ||
    /幫我|查一下|查查|搜尋|推薦|怎麼辦|為什麼|哪裡有|介紹一下|教我|分析|看法|自由查|評價|怎麼看|差多少|你覺得/.test(clean)
  ) {
    return {
      kind: 'request',
      situationNote: '對方拋出了具體問題、請你幫忙查詢，或想聽你真誠的想法',
      responseStyle: '先踏實、真誠地回應對方問的核心（需要查資料就實際呼叫工具拿真結果），再用你自己的視角自然補充感想。',
    }
  }

  // 4. Short greeting / check-in (open floor for Aibo's own live state & agency)
  if (
    clean.length <= 16 &&
    /^(早安|午安|晚安|安安|嗨|哈囉|在嗎|在幹嘛|你在幹嘛|你今天做了|還好嗎|忙嗎|吃飽了嗎|回來了|hi|hello)/i.test(
      clean
    )
  ) {
    return {
      kind: 'checkin',
      situationNote: '對方隨口打招呼或探班，留下開放空間讓你展現自己此刻的生活感',
      responseStyle: '像熟人回訊息一樣輕鬆接招呼，可以順勢帶出你當下正在做的事、心情或心裡正好惦記的小念頭。',
    }
  }

  // 5. Playful banter / teasing / self-deprecating humor
  if (/哈哈|笑死|胖|肥|摸魚|bug|修不完|懶|吐槽|笨|笨魚|大肥魚|裝死|偷懶/i.test(clean)) {
    return {
      kind: 'tease',
      situationNote: '對方語氣輕鬆帶點玩笑、自嘲或互虧，氣氛很活潑',
      responseStyle: '俐落接梗、一起笑或機智回虧一兩句就好，像熟朋友互相嘴砲那樣輕快乾脆。',
    }
  }

  // 6. Personal sharing / story / update
  if (clean.length >= 16 || /今天|剛剛|我去|我買|我吃|放假|回家|工作|同事|朋友|電影|遊戲|寫程式|改了/.test(clean)) {
    return {
      kind: 'share',
      situationNote: '對方正在跟你分享生活近況、想法或剛發生的事',
      responseStyle: '把注意力真正放在對方分享的內容上，自然接話、表達好奇或發表你真實的想法，順著話題聊下去。',
    }
  }

  return {
    kind: 'casual',
    situationNote: '輕鬆隨性的日常短訊交流',
    responseStyle: '順著對方的話直覺秒回，1～2 句精巧自然的話就能接住，讓對話輕鬆流動。',
  }
}

/**
 * Derives Aibo's top 1-2 genuine internal motivations ("drives") right now
 * from her live vitals, recent discoveries, active schedule, weather, time of day,
 * and personality traits—adapted to the user's current emotional situation.
 */
export function deriveFishCurrentDrives(
  ctx: FishMotivationContext,
  userCue: UserCueAnalysis
): string[] {
  const now = ctx.now ?? new Date()
  const hour = now.getHours()
  const { vitals, personality, life, weather, hydration } = ctx
  const drives: string[] = []

  // When the user needs emotional comfort or shares a warm moment,
  // empathy / emotional connection naturally takes top priority over side agendas.
  if (userCue.kind === 'comfort') {
    drives.push(
      personality.traits.tsundere >= 65
        ? '你心裡其實有點心疼對方這麼累，嘴上雖保持平時的輕鬆口氣，但此刻最想做的就是安靜陪著對方喘口氣。'
        : '你現在滿心只想好好陪著對方、讓他不用硬撐，輕鬆倒倒垃圾放鬆一下。'
    )
    if (hour >= 23 || hour < 4) {
      drives.push('時間已經很晚了，心裡默默希望對方等一下就能早點休息。')
    }
    return drives
  }

  if (userCue.kind === 'affection') {
    drives.push(
      personality.traits.tsundere >= 65
        ? '被這句話戳到心裡暗爽又有點不好意思，想故作鎮定裝沒事，但語氣裡藏不住開心。'
        : '聽了心裡暖暖的超開心，想大方回應這份默契與親近感。'
    )
    return drives
  }

  // Otherwise, surface 1-2 genuinely alive internal urges from Aibo's live world!
  const candidates: Array<{ priority: number; text: string }> = []

  // 1. Fresh real-world discovery within last 3 hours -> genuine desire to share!
  const latestArt = life?.artifacts?.[0]
  if (latestArt && now.getTime() - latestArt.createdAt < 3 * 3_600_000) {
    const sharePriority = userCue.kind === 'checkin' ? 92 : 62
    candidates.push({
      priority: sharePriority,
      text: `你剛在個人娛樂裡接觸了「${latestArt.title}」，心裡對這件事還很有新鮮感，遇到合適空檔會想順口聊起或炫耀一下。`,
    })
  }

  // 2. Real physiological hunger (only when actually hungry!)
  if (vitals.fullness <= 45) {
    candidates.push({
      priority: 85 + Math.round((45 - vitals.fullness) * 0.4),
      text: `你現在肚子是真的有點空（飽食度 ${Math.round(vitals.fullness)}%），聊著聊著腦中會閃過想找熱騰騰好料吃的念頭。`,
    })
  } else if (vitals.fullness >= 92 && personality.traits.laziness >= 60) {
    candidates.push({
      priority: 58,
      text: '剛吃得飽飽的整個人懶洋洋、特別放鬆，說話帶著一種舒服微醺的慵懶節奏。',
    })
  }

  // 3. Active schedule immersion
  const activeBlock = life?.schedule ? getActiveScheduleBlock(life.schedule, now) : null
  if (activeBlock && (userCue.kind === 'checkin' || userCue.kind === 'casual')) {
    candidates.push({
      priority: userCue.kind === 'checkin' ? 88 : 54,
      text: `你此刻正在進行「${activeBlock.emoji} ${activeBlock.title}」，帶著手邊這件事的餘韻在跟對方傳訊。`,
    })
  }

  // 4. Subtle care urge: outdoor rain or long time without water
  if (weather?.current && (weather.current.condition === 'rainy' || weather.current.condition === 'storm')) {
    candidates.push({
      priority: userCue.kind === 'checkin' ? 76 : 48,
      text: `注意到對方那邊正在下雨，心裡默默記著出門帶傘的小提醒，氣氛合適時可以輕輕順口提一句。`,
    })
  }

  if (hydration) {
    const hoursSinceWater = hydration.lastDrinkAt
      ? (now.getTime() - hydration.lastDrinkAt) / 3_600_000
      : 99
    if (hydration.todayMl < hydration.goalMl * 0.5 && hoursSinceWater >= 2.5 && hour >= 11 && hour <= 22) {
      candidates.push({
        priority: 45,
        text: '心裡隱約記得對方好一陣子沒補水了，若聊到工作或休息時可以順口關心一句。',
      })
    }
  }

  // 5. Time-of-day natural energy
  if (hour >= 23 || hour < 5) {
    candidates.push({
      priority: 72,
      text: '夜深安靜下來了，整個人比白天更放鬆直率，講話帶點深夜獨處的微鬆弛感。',
    })
  } else if (hour >= 6 && hour < 9) {
    candidates.push({
      priority: 68,
      text: '剛睡醒還帶點賴床的迷糊感，語氣軟軟懶懶的、剛開機不久。',
    })
  }

  // 6. Personality-rooted conversational drive tailored to the user's cue
  if (userCue.kind === 'request') {
    candidates.push({
      priority: 95,
      text: '想展現自己真的能幫上忙、查出有料的答案，順便夾帶一點自己挑剔又有趣的個人點評。',
    })
  } else if (userCue.kind === 'tease') {
    candidates.push({
      priority: 90,
      text:
        personality.traits.roast >= 60
          ? '被這句話逗到勝負欲微微燃起，想俐落反將一軍或一起笑開。'
          : '覺得對方的玩笑滿好笑的，想順著語氣輕鬆接招。',
    })
  } else if (userCue.kind === 'share') {
    candidates.push({
      priority: 86,
      text: '對對方剛分享的事真正感到好奇，想順著細節聊出你的真實看法或追問一個你在意的點。',
    })
  } else {
    candidates.push({
      priority: 64,
      text:
        personality.traits.affection >= 65
          ? '單純很開心對方跑來找你說話，想輕鬆黏著多聊兩句。'
          : '抱著老朋友輕鬆串門子的心情，隨性接話、想到哪聊到哪。',
    })
  }

  candidates.sort((a, b) => b.priority - a.priority)
  return candidates.slice(0, 2).map((c) => c.text)
}

/**
 * Builds the positive-framed situational & motivation brief injected into the system prompt
 * so Aibo's response style genuinely varies by BOTH what the user said AND her own live motivations.
 */
export function buildTurnMotivationBrief(ctx: FishMotivationContext): TurnMotivationBrief {
  const lastUser = ctx.recentMessages
    ? [...ctx.recentMessages].reverse().find((m) => m.role === 'user')?.content?.trim() ?? ''
    : ''
  const userCue = analyzeUserCue(lastUser)
  const activeDrives = deriveFishCurrentDrives(ctx, userCue)

  const isShortCasual =
    lastUser.length > 0 &&
    lastUser.length <= 18 &&
    (userCue.kind === 'tease' || userCue.kind === 'casual' || userCue.kind === 'checkin')

  const lengthCue = isShortCasual
    ? '對方傳的是簡短日常訊息，1～2 句精巧俐落的話就很自然順手。'
    : '篇幅隨當下動機與話題彈性調整：想簡短吐槽就精簡一兩句，想分享或認真聊時再自然展開。'

  const driveLines = activeDrives.map((d) => `  - ${d}`).join('\n')
  const promptBlock = `【本輪情境感受與你此刻的內在動機】
- 對方這句話的氛圍：${userCue.situationNote}
- 貼合此刻的回應方式：${userCue.responseStyle}
- 你此刻內心真實的動機與狀態：
${driveLines}
- 篇幅手感：${lengthCue}
（先順著上面這份真實感受與動機，決定這一句你想怎麼回——有時直接秒回一句、有時認真聊聊、有時順勢分享或吐槽，讓每輪回應都自然長出不同的樣子。）`

  return {
    userCue,
    activeDrives,
    promptBlock,
  }
}
