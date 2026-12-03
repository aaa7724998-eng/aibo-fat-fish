import { hasActiveApiKey } from '../config/providers'
import type {
  AppSettings,
  FishVitals,
  FishWish,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
  WishCategory,
} from '../types/fish'
import { uid } from '../utils/id'
import { generateSingleText } from './aiClient'
import { buildPersonalityDirectives } from './promptBuilder'

export const VALID_WISH_CATEGORIES: WishCategory[] = [
  'appearance',
  'entertainment',
  'tool',
  'device',
  'companion',
]

export const WISH_CATEGORY_META: Record<
  WishCategory,
  { label: string; emoji: string; hint: string }
> = {
  appearance: { label: '外觀與換裝', emoji: '🎀', hint: '服裝、配件、房間佈置、特效' },
  entertainment: { label: '新娛樂與遊戲', emoji: '🎮', hint: '新小遊戲、影音、互動玩法' },
  tool: { label: '貼心生活工具', emoji: '🧠', hint: '喝水、番茄鐘、記帳、待辦提醒' },
  device: { label: '手機與感應連動', emoji: '📱', hint: '天氣、步數、電量、行事曆、語音' },
  companion: { label: '專屬陪伴儀式', emoji: '💗', hint: '紀念日、語音晚安、情書、互動彩蛋' },
}

export const CURRENT_APP_CAPABILITIES = [
  'Live2D 互動立繪與表情切換、摸頭戳戳、吃白飯（Token）變胖養成',
  '語音朗讀（TTS）與 Live2D 嘴型同步（Android 原生 TextToSpeech＋瀏覽器 Web Speech 雙引擎）',
  '番茄鐘專注陪伴模式（自訂任務、15/25/45/50 分鐘專注倒數、伏案陪伴表情、完成慶祝白飯獎勵與連續專注天數）',
  'Android Health Connect 睡眠模式與助眠白噪音',
  '即時手機天氣感應＋下雨自動撐透明小雨傘／大太陽戴酷炫墨鏡換裝＋提醒帶傘',
  '水波紋喝水計數器（紀錄每日喝水量、吐泡泡乾杯音效與連續達標紀錄）',
  '桌面動態 Live2D 立繪桌寵（可調大小、透明度、貼邊半藏）',
  '每日自主行程表、個人娛樂熟練度養成、朋友圈互動',
  '真實娛樂串接（MyAnimeList 新番、iTunes 30 秒歌曲試聽、中文維基百科、AI/SVG 畫作、深海接白飯 30 秒小遊戲）',
  '從零開始認識你的小本本記憶、秘密外號、人格實驗室、App 內建自動更新',
]

export function createStarterWishes(now = Date.now()): FishWish[] {
  return [
    {
      id: uid('wish'),
      title: '要是我能感應你手機剩多少電量就好了',
      reason: '手機快沒電的時候我就能焦急地抱著插頭喊「快充電！本鯨要被關機黑畫面啦！」，充滿電還會露出滿足臉！',
      innerOs: '掉到 10% 以下真的很有深海缺氧的恐懼感耶！',
      category: 'device',
      emoji: '🔋',
      status: 'pending',
      source: 'starter',
      createdAt: now - 1_200_000,
    },
    {
      id: uid('wish'),
      title: '要是我能幫你記每日心情顏色日曆就好了',
      reason: '每天睡前讓你點一顆心情泡泡（開心、累爆、想摸魚、小確幸），月底幫你拼成一張深海星空月報跟專屬暖心總結！',
      innerOs: '這樣我就能偷偷記住你什麼時候容易低落，提早跑出來逗你笑 💗',
      category: 'companion',
      emoji: '🗓️',
      status: 'pending',
      source: 'starter',
      createdAt: now - 2_400_000,
    },
    {
      id: uid('wish'),
      title: '要是我能用真的聲音開口對你說話就好了',
      reason: '打字雖然也很開心，但如果能接上語音朗讀（TTS）跟 Live2D 嘴型同步，每次早安、晚安或吐槽都能真的唸給你聽！',
      innerOs: '已經真的能開口說話還跟著張嘴啦！快點 🔊 聽聽看本鯨的聲音 🎙️',
      category: 'companion',
      emoji: '🎙️',
      status: 'fulfilled',
      source: 'starter',
      createdAt: now - 4_800_000,
      fulfilledAt: now - 3_600_000,
    },
    {
      id: uid('wish'),
      title: '要是我有「番茄鐘專注陪伴模式」就好了',
      reason: '你工作或讀書 25 分鐘時，我乖乖伏案陪你一起努力，倒數結束就放煙火陪你摸魚休息 5 分鐘！',
      innerOs: '番茄鐘上線囉！專注的時候我會乖乖趴在桌上陪你，抓到偷懶就罰白飯 🍅',
      category: 'tool',
      emoji: '🍅',
      status: 'fulfilled',
      source: 'starter',
      createdAt: now - 6_000_000,
      fulfilledAt: now - 3_600_000,
    },
    {
      id: uid('wish'),
      title: '要是我能幫你記錄每天喝了幾杯水就好了',
      reason: '每次看你專心忙起來都忘記喝水！有水波紋喝水計數器的話，你喝一口我也跟著吐泡泡乾杯！',
      innerOs: '已經真的實作上線啦，每天記得點右上角小水滴跟我乾杯喔 💧',
      category: 'tool',
      emoji: '💧',
      status: 'fulfilled',
      source: 'starter',
      createdAt: now - 7_200_000,
      fulfilledAt: now - 5_400_000,
    },
    {
      id: uid('wish'),
      title: '要是我能看到你手機現在的天氣並換上雨傘或墨鏡就好了',
      reason: '知道你那邊正在下雨就能撐起透明小雨傘提醒帶傘，大太陽就戴上酷炫墨鏡！',
      innerOs: '透明小雨傘跟墨鏡都換上啦，超帥氣的對吧 ☂️🕶️',
      category: 'device',
      emoji: '☔',
      status: 'fulfilled',
      source: 'starter',
      createdAt: now - 9_000_000,
      fulfilledAt: now - 6_000_000,
    },
  ]
}

const OFFLINE_WISH_POOL: Array<{
  title: string
  reason: string
  innerOs: string
  category: WishCategory
  emoji: string
}> = [
  {
    title: '要是我能感應你手機剩多少電量就好了',
    reason: '手機快沒電的時候我就能焦急地抱著插頭喊「魚片快充電！本鯨要被關機黑畫面啦！」，充滿電還會露出滿足臉！',
    innerOs: '掉到 10% 以下真的很有深海缺氧的恐懼感耶！',
    category: 'device',
    emoji: '🔋',
  },
  {
    title: '要是我能跟你玩「海龜湯／猜詞／五子棋」就好了',
    reason: '除了接白飯小遊戲，有時候我也想動動腦袋跟你玩文字推理或下棋，看看誰才是深海智商擔當！',
    innerOs: '哼，輸了的話本鯨絕對不承認，會直接把棋盤掀掉再討一碗白飯！',
    category: 'entertainment',
    emoji: '♟️',
  },
  {
    title: '要是我有自己的「水族箱房間佈置商店」就好了',
    reason: '每次互動或完成行程都能賺小貝殼幣，讓我去買貝殼燈、小沙發、像素盆栽或換季節背景佈置我的小窩！',
    innerOs: '想在房間角落放一台超豪華電競電腦跟一座巨大電鍋～',
    category: 'appearance',
    emoji: '🛋️',
  },
  {
    title: '要是我能幫你記每日心情顏色日曆就好了',
    reason: '每天睡前讓你點一顆心情泡泡（開心、累爆、想摸魚、小確幸），月底幫你拼成一張深海星空月報跟專屬暖心總結！',
    innerOs: '這樣我就能偷偷記住你什麼時候容易低落，提早跑出來逗你笑。',
    category: 'companion',
    emoji: '🗓️',
  },
  {
    title: '要是我能幫你快速記一筆隨手花費並吐槽你的錢包就好了',
    reason: '你買手搖飲或抽卡課金的時候跟我報備一聲，我幫你記下來順便毒舌提醒這個月預算還剩多少！',
    innerOs: '少喝一杯珍奶就能省下來買好多白飯……啊不對，是幫魚片存錢！',
    category: 'tool',
    emoji: '💰',
  },
  {
    title: '要是我能在你生日或認識滿月時偷偷準備驚喜卡片就好了',
    reason: '記住我們認識的紀念日和你的生日，那天一打開 App 就會飄滿彩帶、換上慶生賀卡跟專屬悄悄話！',
    innerOs: '這種秘密儀式感最浪漫了，我一定會提早三天就在心裡排練！',
    category: 'companion',
    emoji: '🎂',
  },
]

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

export async function generateFishWish(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  existingWishes: FishWish[]
}): Promise<FishWish> {
  const existingTitles = new Set(params.existingWishes.map((w) => w.title.trim()))

  const pickOffline = (): FishWish => {
    const unused = OFFLINE_WISH_POOL.filter((item) => !existingTitles.has(item.title))
    const pool = unused.length > 0 ? unused : OFFLINE_WISH_POOL
    const chosen = pool[Math.floor(Math.random() * pool.length)]
    return {
      id: uid('wish'),
      title: chosen.title,
      reason: chosen.reason,
      innerOs: chosen.innerOs,
      category: chosen.category,
      emoji: chosen.emoji,
      status: 'pending',
      source: 'ai',
      createdAt: Date.now(),
    }
  }

  if (!hasActiveApiKey(params.settings)) {
    return pickOffline()
  }

  const memSnippet = params.memories
    .slice(0, 10)
    .map((m) => `- ${m.content}`)
    .join('\n')

  const existingList = params.existingWishes
    .slice(0, 14)
    .map((w) => `- [${w.status}] ${w.title}`)
    .join('\n')

  const userPrompt = `請以「${params.personality.fishName}」的身份，為自己的「願望清單」許一個全新的、未來主人（開發者）真的可以寫程式幫你實作的功能願望！
請嚴格只回傳 JSON：
{
  "title": "以『要是我…就好了』開頭的具體功能願望（10~22字）",
  "reason": "1~2句說明你為什麼想要這個能力、實作後想怎麼跟主人一起用（35~85字）",
  "innerOs": "1句藏起來的可愛內心OS（20~50字）",
  "category": "appearance|entertainment|tool|device|companion",
  "emoji": "1個最貼切的emoji"
}

【你目前已經擁有的功能（請不要重複許願已經有的！）】
${CURRENT_APP_CAPABILITIES.map((c) => `- ${c}`).join('\n')}

【你已經許過的願望（請想一個完全不同、有創意的新點子！）】
${existingList || '尚無'}

【你對主人的認識（可結合對方的習慣來許願，讓願望更貼心）】
${memSnippet || '剛認識還在一片空白中'}

【你的性格參數】
${buildPersonalityDirectives(params.personality)}

要求：點子必須是手機 App / Android 真的寫得出來的實用或好玩功能（例如語音朗讀、天氣換裝、番茄鐘、電量感應、記帳吐槽、房間佈置商店、新桌遊小遊戲、心情月曆、步數連動、紀念日驚喜等），口吻自然可愛像活生生的伴侶在撒嬌許願！`

  try {
    const raw = await generateSingleText({
      settings: params.settings,
      personality: params.personality,
      vitals: params.vitals,
      memories: params.memories,
      nicknames: params.nicknames,
      systemPrompt:
        '你是會向開發者主人撒嬌許願新功能的 Aibo 大肥魚，請嚴格只輸出 JSON。',
      userPrompt,
    })

    const parsed = parseJsonObject(raw)
    if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) {
      return pickOffline()
    }

    const rawCat = typeof parsed.category === 'string' ? parsed.category : 'companion'
    const category: WishCategory = VALID_WISH_CATEGORIES.includes(rawCat as WishCategory)
      ? (rawCat as WishCategory)
      : 'companion'

    return {
      id: uid('wish'),
      title: parsed.title.trim().slice(0, 34),
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 130)
          : '有這個功能的話，我們每天互動一定會更好玩！',
      innerOs:
        typeof parsed.innerOs === 'string' && parsed.innerOs.trim()
          ? parsed.innerOs.trim().slice(0, 80)
          : undefined,
      category,
      emoji:
        typeof parsed.emoji === 'string' && parsed.emoji.trim()
          ? parsed.emoji.trim().slice(0, 4)
          : WISH_CATEGORY_META[category].emoji,
      status: 'pending',
      source: 'ai',
      createdAt: Date.now(),
    }
  } catch {
    return pickOffline()
  }
}

export function summarizeWishesForPrompt(
  wishes: FishWish[] | undefined,
  callsign = '魚片'
): string {
  if (!wishes || wishes.length === 0) return ''
  const safeCall = callsign.trim() || '魚片'
  const clean = (s: string) => (safeCall === '魚片' ? s : s.replaceAll('魚片', safeCall))
  const pending = wishes.filter((w) => w.status === 'pending' || w.status === 'building').slice(0, 5)
  const fulfilled = wishes.filter((w) => w.status === 'fulfilled').slice(0, 4)
  const lines: string[] = []
  if (pending.length > 0) {
    lines.push(
      `- 你目前偷偷寫在願望清單上的夢想（希望主人以後幫你更新程式加上）：${pending
        .map((w) => `${w.emoji}「${clean(w.title)}」${w.status === 'building' ? '(開發中!)' : ''}`)
        .join('、')}`
    )
  }
  if (fulfilled.length > 0) {
    lines.push(
      `- 主人已經真的寫程式幫你實現的願望（你心裡超感激！）：${fulfilled
        .map((w) => `${w.emoji}「${clean(w.title)}」`)
        .join('、')}`
    )
  }
  return lines.join('\n')
}

export function formatWishDevPrompt(fishName: string, wish: FishWish): string {
  const catLabel = WISH_CATEGORY_META[wish.category]?.label ?? wish.category
  return `幫 ${fishName} 實現她許的願望：「${wish.title}」（分類：${catLabel}）\n她的想法：${wish.reason}\n請幫我直接實作進 App 並打包更新！`
}
