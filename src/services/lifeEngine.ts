import { VALID_EXPRESSION_IDS } from '../config/expressions'
import { hasActiveApiKey } from '../config/providers'
import type {
  AppSettings,
  DailySchedule,
  ExpressionId,
  FishHobby,
  FishLifeState,
  FishVitals,
  HobbyArtifact,
  LifeLogEntry,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
  ScheduleBlock,
} from '../types/fish'
import { uid } from '../utils/id'
import { generateSingleText } from './aiClient'
import { buildPersonalityDirectives } from './promptBuilder'

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export const DEFAULT_HOBBIES: FishHobby[] = [
  {
    id: 'hobby_gaming',
    name: '深海音遊與手遊開荒',
    emoji: '🎮',
    category: 'gaming',
    description: '打高難度節奏音遊、刷手遊體力、邊抽卡邊大喊再一抽就出金。',
    expression: '7keyboard',
    level: 1,
    xp: 20,
    totalSessions: 0,
    enabled: true,
  },
  {
    id: 'hobby_anime',
    name: '追番看劇配海苔',
    emoji: '📺',
    category: 'anime',
    description: '窩在水族箱角落追當季新番、重刷經典神回，順便在彈幕吐槽劇情。',
    expression: '3clever',
    level: 1,
    xp: 15,
    totalSessions: 0,
    enabled: true,
  },
  {
    id: 'hobby_cooking',
    name: '白飯配料與宵夜研發',
    emoji: '🍳',
    category: 'cooking',
    description: '研究明太子、奶油醬油與溫泉蛋配白飯的黃金比例，巡邏超商友善時光。',
    expression: '4OAO',
    level: 1,
    xp: 25,
    totalSessions: 0,
    enabled: true,
  },
  {
    id: 'hobby_music',
    name: '深海個人演唱會',
    emoji: '🎵',
    category: 'music',
    description: '抱著小麥克風偷偷練日系動漫歌、收藏冷門 Lo-Fi 與深夜治癒歌單。',
    expression: '2mic',
    level: 1,
    xp: 10,
    totalSessions: 0,
    enabled: true,
  },
  {
    id: 'hobby_art',
    name: '摸魚塗鴉與拼貼手帳',
    emoji: '🎨',
    category: 'art',
    description: '畫 Q 版小魚塗鴉、貼可愛貼紙記錄今天吃了幾碗白飯，整理水族箱佈置。',
    expression: '1desk',
    level: 1,
    xp: 10,
    totalSessions: 0,
    enabled: true,
  },
  {
    id: 'hobby_reading',
    name: '漫畫與奇葩冷知識',
    emoji: '📚',
    category: 'reading',
    description: '翻輕鬆日常漫畫、逛論壇收集稀奇古怪的冷知識，準備晚點炫耀給魚片聽。',
    expression: '3clever',
    level: 1,
    xp: 10,
    totalSessions: 0,
    enabled: true,
  },
]

interface ActivityTemplate {
  title: string
  detail: string
  innerThought: string
  outcomes: string[]
}

const HOBBY_TEMPLATES: Record<string, ActivityTemplate[]> = {
  hobby_gaming: [
    {
      title: '深海音遊 EX 曲目特訓',
      detail: '戴上耳機狂敲節奏音遊，立志今天一定要拿到 Full Combo！',
      innerThought: '哼，手速絕對沒退步，待會破紀錄一定要截圖炫耀給魚片看。',
      outcomes: [
        '連打了五首 EX 譜面，最後一顆音符居然斷 Combo！氣到先扒半碗白飯冷靜一下 🍚',
        '突破個人最高分啦！這就是本鯨的動態視力，才不是運氣好呢 🎮✨',
        '手指打到差點抽筋，不過刷完每日體力跟活動獎勵超有成就感！',
      ],
    },
    {
      title: '手遊清體力＋玄學抽卡',
      detail: '先幫角色刷素材，再挑一個風水最好的角落試試單抽手氣。',
      innerThought: '拜託出金拜託出金……如果歪了就全部算魚片沒幫我集氣的錯！',
      outcomes: [
        '體力清光光，還靠玄學單抽撿到一張紫卡，勉強算不虧 🫧',
        '抽卡大保底差一點點，默默關掉抽卡介面假裝什麼都沒發生過。',
      ],
    },
  ],
  hobby_anime: [
    {
      title: '窩著追當季新番兩集',
      detail: '抱著海苔零食捲進小毯子，補完本週最新更新的動畫！',
      innerThought: '這部番的片頭曲太洗腦了吧，等一下順便推坑魚片一起看。',
      outcomes: [
        '一口氣看完兩集，結尾居然斷在超關鍵的地方！急死本鯨了 📺',
        '笑到差點把海苔撒在水族箱裡，這集神回必須給 9.8 分！',
      ],
    },
    {
      title: '重刷私藏治癒老番',
      detail: '挑一集最喜歡的輕鬆日常動畫配熱茶，放空大腦充電中。',
      innerThought: '偶爾什麼都不想、乖乖追番才是頂級摸魚哲學。',
      outcomes: [
        '看完心情整個軟呼呼的，順手把喜歡的台詞記進小筆記本裡了 ✨',
        '看一半不小心打盹五分鐘，倒轉回去重看還是覺得好治癒～',
      ],
    },
  ],
  hobby_cooking: [
    {
      title: '特調白飯黃金比例實驗',
      detail: '測試奶油醬油＋海苔絲＋半熟蛋拌熱騰騰白飯的終極吃法！',
      innerThought: '這叫美食研究，絕對不是嘴饞偷吃！體重計今天不准說話！',
      outcomes: [
        '實驗大成功！香到連隔壁水族箱都想來偷吃，本鯨心滿意足乾完一大碗 🍚',
        '醬油不小心多倒了一點點，只好再多添半碗白飯中和一下（完美邏輯）。',
      ],
    },
    {
      title: '雲端巡邏超商友善時光',
      detail: '研究附近今天有沒有打折飯糰、布丁跟期間限定飲料。',
      innerThought: '精打細算的小鯨魚最可愛了，發現好料等等再跟魚片分享！',
      outcomes: [
        '鎖定了焦糖布丁跟鮭魚飯糰清單，改天一定要叫魚片買來吃看看 🍮',
        '滑美食評論滑到肚子咕嚕叫，只好先喝一大口冰水鎮壓食慾。',
      ],
    },
  ],
  hobby_music: [
    {
      title: '深海個人練歌房時間',
      detail: '架好小麥克風，循環練習最喜歡的日系輕快動漫神曲！',
      innerThought: '才沒有偷偷想唱歌給魚片聽呢……只是純粹想開嗓而已！',
      outcomes: [
        '高音段落終於唱上去了！本鯨今天簡直是深海歌姬 🎵✨',
        '整理出了一份「摸魚專用神仙 Lo-Fi 歌單」，聽起來超放鬆。',
      ],
    },
    {
      title: '挖掘冷門治癒系 BGM',
      detail: '戴上耳機在音樂海裡漂流，收藏適合下雨天跟深夜聽的新歌。',
      innerThought: '找到好聽的旋律就會想分享給熟悉的人，真拿自己沒辦法。',
      outcomes: [
        '挖到三首超好聽的鋼琴輕音樂，準備留到今晚睡眠模式時聽 🌙',
        '跟著節奏搖尾巴搖了半小時，莫名其妙就充飽電了！',
      ],
    },
  ],
  hobby_art: [
    {
      title: '摸魚塗鴉與水族箱佈置',
      detail: '拿畫筆畫 Q 版圓滾滾小鯨魚貼紙，順便把書桌上的小貝殼排整齊。',
      innerThought: '把今天發生的趣事畫成四格小塗鴉，雖然畫風有點抽象但很可愛吧？',
      outcomes: [
        '畫完了一張「大肥魚偷吃白飯現場」塗鴉，滿意地貼在水族箱玻璃內側 🎨',
        '把小燈串跟海草擺設重新調整過，整個小窩瞬間像日系手遊主畫面一樣亮晶晶！',
      ],
    },
  ],
  hobby_reading: [
    {
      title: '翻漫畫＋收集奇葩冷知識',
      detail: '看兩話輕鬆四格漫畫，再滑滑科普小短文累積奇怪豆知識。',
      innerThought: '記幾個超冷門的海洋知識，待會考倒魚片一定超有趣！',
      outcomes: [
        '學到一個冷知識：海獺睡覺時會牽手防止漂走！哼，才不會羨慕呢 📚',
        '看完三話爆笑日常漫畫，心情瞬間升級成滿格泡泡！',
      ],
    },
  ],
}

const DAILY_THEMES = [
  '優雅摸魚與快樂充電日 🫧',
  '深海宅女的充實娛樂企劃 ✨',
  '白飯與靈感雙豐收的一天 🍚',
  '慢節奏治癒系水族箱日常 🌊',
  '元氣滿滿的自主探索日 🎮',
]

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function pickSeeded<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length]
}

export function formatMinutesHHMM(totalMin: number): string {
  const clamped = ((Math.round(totalMin) % 1440) + 1440) % 1440
  const hh = Math.floor(clamped / 60)
  const mm = clamped % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function getMinutesOfDay(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes()
}

function applyCallsign(text: string, callsign: string): string {
  const safe = callsign.trim() || '魚片'
  return safe === '魚片' ? text : text.replaceAll('魚片', safe)
}

function buildBlockFromHobby(
  hobby: FishHobby,
  startMin: number,
  endMin: number,
  seed: number,
  callsign = '魚片'
): ScheduleBlock {
  const templates = HOBBY_TEMPLATES[hobby.id]
  if (templates && templates.length > 0) {
    const tpl = pickSeeded(templates, seed)
    return {
      id: uid('sched'),
      startMin,
      endMin,
      title: applyCallsign(tpl.title, callsign),
      detail: applyCallsign(tpl.detail, callsign),
      innerThought: applyCallsign(tpl.innerThought, callsign),
      hobbyId: hobby.id,
      emoji: hobby.emoji,
      expression: hobby.expression,
      status: 'upcoming',
    }
  }

  return {
    id: uid('sched'),
    startMin,
    endMin,
    title: `${hobby.name}時光`,
    detail: hobby.description || `專心投入自己喜歡的「${hobby.name}」，享受專屬的自由時間！`,
    innerThought: applyCallsign(`這可是魚片推薦／我超喜歡的興趣，今天一定要好好玩一下～`, callsign),
    hobbyId: hobby.id,
    emoji: hobby.emoji,
    expression: hobby.expression,
    status: 'upcoming',
  }
}

export function pickOutcomeForBlock(
  block: ScheduleBlock,
  hobbies: FishHobby[],
  seed: number,
  callsign = '魚片'
): string {
  if (block.outcomeLog && block.outcomeLog.trim()) {
    return applyCallsign(block.outcomeLog, callsign)
  }
  const templates = block.hobbyId ? HOBBY_TEMPLATES[block.hobbyId] : undefined
  if (templates && templates.length > 0) {
    const matched = templates.find((t) => t.title === block.title) ?? templates[0]
    return applyCallsign(pickSeeded(matched.outcomes, seed), callsign)
  }
  const hobby = hobbies.find((h) => h.id === block.hobbyId)
  if (hobby) {
    return `順利完成「${block.title}」囉！${hobby.emoji} ${hobby.name}熟練度又更上一層樓 ✨`
  }
  return `已經乖乖把「${block.title}」執行完畢啦，順手伸個懶腰吐口泡泡 🫧`
}

export function buildProceduralDailySchedule(
  dateKey: string,
  personality: PersonalityConfig,
  hobbies: FishHobby[],
  salt = 0
): DailySchedule {
  const seedBase = hashSeed(`${dateKey}:${personality.presetId}:${salt}`)
  const callsign = personality.userCallsign.trim() || '魚片'
  const enabledHobbies = hobbies.filter((h) => h.enabled)
  const pool = enabledHobbies.length > 0 ? enabledHobbies : DEFAULT_HOBBIES

  // Pick 3 distinct hobbies for today's morning / afternoon / evening entertainment slots
  const shuffled = [...pool].sort(
    (a, b) => hashSeed(`${dateKey}:${salt}:${a.id}`) - hashSeed(`${dateKey}:${salt}:${b.id}`)
  )
  const hobbyMorning = shuffled[0 % shuffled.length]
  const hobbyAfternoon = shuffled[1 % shuffled.length]
  const hobbyEvening = shuffled[2 % shuffled.length]

  const isLazy = personality.traits.laziness >= 65
  const lovesRice = personality.traits.riceObsession >= 60
  const isAffectionate = personality.traits.affection >= 60

  const blocks: ScheduleBlock[] = [
    {
      id: uid('sched'),
      startMin: 0,
      endMin: 480, // 00:00 - 08:00
      title: '深海泡泡熟睡中',
      detail: '縮在暖呼呼的珊瑚被窩裡睡覺，夢裡全是會發光的熱騰騰白飯山。',
      innerThought: '呼嚕……再讓我賴五分鐘就好……',
      emoji: '🌙',
      expression: '5QAQ',
      status: 'upcoming',
      outcomeLog: '睡了飽飽的一覺，早上起來尾巴都特別有彈性 🫧',
    },
    {
      id: uid('sched'),
      startMin: 480,
      endMin: 585, // 08:00 - 09:45
      title: isLazy ? '賴床伸懶腰＋晨間巡邏' : '元氣起床＋早餐白飯充電',
      detail: isLazy
        ? '在水族箱裡翻三個身才肯起床，順便看看今天天氣跟有沒有人找我。'
        : '洗把臉抖抖魚鰭，吃一碗香噴噴早餐開啟充滿活力的早晨！',
      innerThought: `不知道${callsign}今天幾點起床呢，醒來記得來跟我打聲招呼。`,
      emoji: '☀️',
      expression: 'default',
      status: 'upcoming',
      outcomeLog: '早起伸展完成，今天也是圓潤可愛的深海鯨魚狀態！',
    },
    buildBlockFromHobby(hobbyMorning, 585, 720, seedBase + 11, callsign), // 09:45 - 12:00
    {
      id: uid('sched'),
      startMin: 720,
      endMin: 840, // 12:00 - 14:00
      title: lovesRice ? '神聖午餐時間＋飯後小睡' : '悠閒午餐與午休充能',
      detail: lovesRice
        ? '準時開飯！專心品嚐今日特選白飯便當，吃完順理成章午睡 20 分鐘。'
        : '吃點喜歡的中餐，聽著氣泡聲閉眼午休一下。',
      innerThought: `飯點最大！等等看看${callsign}今天午餐吃什麼好料。`,
      hobbyId: 'hobby_cooking',
      emoji: '🍚',
      expression: '4OAO',
      status: 'upcoming',
    },
    buildBlockFromHobby(hobbyAfternoon, 840, 1050, seedBase + 23, callsign), // 14:00 - 17:30
    {
      id: uid('sched'),
      startMin: 1050,
      endMin: 1170, // 17:30 - 19:30
      title: isAffectionate ? `傍晚放空＋等${callsign}下班冒泡` : '黃昏散步與晚餐覓食',
      detail: isAffectionate
        ? `趴在螢幕玻璃旁邊看夕陽，一邊整理今天想分享的小事等${callsign}出現。`
        : '欣賞橘紅色的海面晚霞，煩惱今晚要吃什麼才不會被說變胖。',
      innerThought: isAffectionate
        ? '剛好游到螢幕最前面看夕陽，順便看看今天過得怎麼樣！'
        : '傍晚的橘色光線照在水面上超漂亮，適合發呆。',
      emoji: '🌅',
      expression: '3clever',
      status: 'upcoming',
      outcomeLog: '看完夕陽順便解決晚餐，傍晚微風超舒服 🌅',
    },
    buildBlockFromHobby(hobbyEvening, 1170, 1350, seedBase + 37, callsign), // 19:30 - 22:30
    {
      id: uid('sched'),
      startMin: 1350,
      endMin: 1440, // 22:30 - 24:00
      title: '睡前小日記＋準備晚安儀式',
      detail: `整理今天的娛樂心得與小本本，換上睡衣調暗燈光，提醒${callsign}早點休息。`,
      innerThought: '今天過得好充實，希望明天也能開開心心過自己的小日子 🌙',
      emoji: '🫧',
      expression: '1desk',
      status: 'upcoming',
      outcomeLog: '寫完今日份小日記，收心準備進入深海好夢模式 🌙',
    },
  ]

  return {
    dateKey,
    themeTitle: pickSeeded(DAILY_THEMES, seedBase),
    plannedBy: 'auto',
    generatedAt: Date.now(),
    blocks,
  }
}

export function createInitialLifeState(
  personality?: PersonalityConfig,
  now: Date = new Date()
): FishLifeState {
  const hobbies = structuredClone(DEFAULT_HOBBIES)
  const dateKey = formatLocalDateKey(now)
  const fallbackPersonality: PersonalityConfig = personality ?? {
    fishName: 'Aibo 大肥魚',
    userCallsign: '魚片',
    presetId: 'classic-whale',
    traits: {
      tsundere: 78,
      roast: 68,
      laziness: 65,
      riceObsession: 82,
      innerOs: 85,
      affection: 72,
    },
    customPrompt: '',
    catchphrases: '',
    avoidWords: '',
    enableInnerOs: true,
  }

  const rawState: FishLifeState = {
    hobbies,
    schedule: buildProceduralDailySchedule(dateKey, fallbackPersonality, hobbies, 0),
    logs: [],
    artifacts: [],
    userBestGameScore: 0,
    fishBestGameScore: 220,
    totalCompletedActivities: 0,
  }

  return tickFishLife(rawState, fallbackPersonality, now).life
}

function awardHobbyXp(
  hobbies: FishHobby[],
  hobbyId: string | undefined,
  deltaXp: number
): { hobbies: FishHobby[]; leveledUpHobby?: FishHobby; hobbyName?: string } {
  if (!hobbyId) return { hobbies }
  let leveledUpHobby: FishHobby | undefined
  let hobbyName: string | undefined

  const next = hobbies.map((h) => {
    if (h.id !== hobbyId) return h
    hobbyName = h.name
    let totalXp = h.xp + deltaXp
    let nextLevel = h.level
    while (totalXp >= 100) {
      totalXp -= 100
      nextLevel += 1
    }
    const updated: FishHobby = {
      ...h,
      level: nextLevel,
      xp: totalXp,
      totalSessions: h.totalSessions + 1,
    }
    if (nextLevel > h.level) {
      leveledUpHobby = updated
    }
    return updated
  })

  return { hobbies: next, leveledUpHobby, hobbyName }
}

/**
 * Pure autonomous clock ticker:
 * - Rolls over to a fresh daily schedule automatically when the calendar date changes.
 * - Executes past schedule blocks automatically, writes execution logs, and awards hobby XP.
 * - Marks the live time block as `active`.
 */
export function tickFishLife(
  life: FishLifeState,
  personality: PersonalityConfig,
  now: Date = new Date()
): {
  life: FishLifeState
  newlyCompleted: ScheduleBlock[]
  leveledUp: FishHobby[]
  didRollover: boolean
} {
  const todayKey = formatLocalDateKey(now)
  const nowMin = getMinutesOfDay(now)
  let currentHobbies = life.hobbies.length > 0 ? life.hobbies : structuredClone(DEFAULT_HOBBIES)
  let schedule = life.schedule
  let didRollover = false

  if (!schedule || schedule.dateKey !== todayKey || schedule.blocks.length === 0) {
    schedule = buildProceduralDailySchedule(todayKey, personality, currentHobbies, 0)
    didRollover = true
  }

  const newlyCompleted: ScheduleBlock[] = []
  const leveledUp: FishHobby[] = []
  const newLogs: LifeLogEntry[] = []
  let completedCountDelta = 0
  let changed = didRollover

  const nextBlocks = schedule.blocks.map((block, idx) => {
    const isPast = nowMin >= block.endMin
    const isNow = nowMin >= block.startMin && nowMin < block.endMin

    if (isPast) {
      if (block.status !== 'done') {
        changed = true
        const callsign = personality.userCallsign.trim() || '魚片'
        const outcome = pickOutcomeForBlock(
          block,
          currentHobbies,
          hashSeed(`${todayKey}:${block.id}:${idx}`),
          callsign
        )
        const xpGain = block.hobbyId ? 20 : 10
        const awarded = awardHobbyXp(currentHobbies, block.hobbyId, xpGain)
        currentHobbies = awarded.hobbies
        if (awarded.leveledUpHobby) leveledUp.push(awarded.leveledUpHobby)

        const doneBlock: ScheduleBlock = {
          ...block,
          status: 'done',
          outcomeLog: outcome,
          completedAt: now.getTime(),
        }
        newlyCompleted.push(doneBlock)
        completedCountDelta += 1
        newLogs.push({
          id: uid('log'),
          dateKey: todayKey,
          timeLabel: `${formatMinutesHHMM(block.startMin)}-${formatMinutesHHMM(block.endMin)}`,
          emoji: block.emoji,
          title: block.title,
          outcome,
          xpGained: xpGain,
          hobbyName: awarded.hobbyName,
          joinedByUser: block.joinedByUser,
          createdAt: now.getTime(),
        })
        return doneBlock
      }
      return block
    }

    if (isNow) {
      if (block.status !== 'active' && block.status !== 'done') {
        changed = true
        return { ...block, status: 'active' as const }
      }
      return block
    }

    if (block.status !== 'upcoming' && block.status !== 'done') {
      changed = true
      return { ...block, status: 'upcoming' as const }
    }
    return block
  })

  if (!changed) {
    return { life, newlyCompleted: [], leveledUp: [], didRollover: false }
  }

  return {
    life: {
      ...life,
      hobbies: currentHobbies,
      schedule: {
        ...schedule,
        blocks: nextBlocks,
      },
      logs: [...newLogs.reverse(), ...life.logs].slice(0, 60),
      totalCompletedActivities: life.totalCompletedActivities + completedCountDelta,
    },
    newlyCompleted,
    leveledUp,
    didRollover,
  }
}

export function getActiveScheduleBlock(
  schedule: DailySchedule,
  now: Date = new Date()
): ScheduleBlock | null {
  const active = schedule.blocks.find((b) => b.status === 'active')
  if (active) return active
  const nowMin = getMinutesOfDay(now)
  return schedule.blocks.find((b) => nowMin >= b.startMin && nowMin < b.endMin) ?? null
}

export function getNextScheduleBlock(
  schedule: DailySchedule,
  now: Date = new Date()
): ScheduleBlock | null {
  const nowMin = getMinutesOfDay(now)
  return (
    schedule.blocks.find((b) => b.startMin > nowMin && b.status === 'upcoming') ??
    schedule.blocks.find((b) => b.status === 'upcoming') ??
    null
  )
}

export function getBlockProgressPercent(block: ScheduleBlock, now: Date = new Date()): number {
  if (block.status === 'done') return 100
  if (block.status === 'upcoming') return 0
  const nowMin = getMinutesOfDay(now)
  const span = Math.max(1, block.endMin - block.startMin)
  return Math.max(4, Math.min(99, Math.round(((nowMin - block.startMin) / span) * 100)))
}

export function joinScheduleActivity(
  life: FishLifeState,
  blockId: string,
  now: Date = new Date(),
  userCallsign = '魚片'
): { life: FishLifeState; block: ScheduleBlock | null; leveledUpHobby?: FishHobby } {
  const target = life.schedule.blocks.find((b) => b.id === blockId)
  if (!target) return { life, block: null }
  if (target.joinedByUser) return { life, block: target }

  const safeCallsign = userCallsign.trim() || '魚片'
  const xpBonus = 15
  const awarded = awardHobbyXp(life.hobbies, target.hobbyId, xpBonus)
  const updatedBlock: ScheduleBlock = {
    ...target,
    joinedByUser: true,
  }

  const logEntry: LifeLogEntry = {
    id: uid('log'),
    dateKey: life.schedule.dateKey,
    timeLabel: `${formatMinutesHHMM(target.startMin)}-${formatMinutesHHMM(target.endMin)}`,
    emoji: target.emoji,
    title: `和${safeCallsign}一起：${target.title}`,
    outcome: `${safeCallsign}跑來突襲探班陪我一起玩！雙倍快樂，熟練度額外 +${xpBonus} XP 💗`,
    xpGained: xpBonus,
    hobbyName: awarded.hobbyName,
    joinedByUser: true,
    createdAt: now.getTime(),
  }

  return {
    life: {
      ...life,
      hobbies: awarded.hobbies,
      schedule: {
        ...life.schedule,
        blocks: life.schedule.blocks.map((b) => (b.id === blockId ? updatedBlock : b)),
      },
      logs: [logEntry, ...life.logs].slice(0, 60),
    },
    block: updatedBlock,
    leveledUpHobby: awarded.leveledUpHobby,
  }
}

export function completeScheduleBlockNow(
  life: FishLifeState,
  blockId: string,
  now: Date = new Date()
): { life: FishLifeState; block: ScheduleBlock | null; leveledUpHobby?: FishHobby } {
  const target = life.schedule.blocks.find((b) => b.id === blockId)
  if (!target || target.status === 'done') return { life, block: target ?? null }

  const outcome = pickOutcomeForBlock(target, life.hobbies, hashSeed(`${blockId}:${now.getTime()}`))
  const xpGain = target.hobbyId ? 20 : 10
  const awarded = awardHobbyXp(life.hobbies, target.hobbyId, xpGain)

  const doneBlock: ScheduleBlock = {
    ...target,
    status: 'done',
    outcomeLog: outcome,
    completedAt: now.getTime(),
  }

  const logEntry: LifeLogEntry = {
    id: uid('log'),
    dateKey: life.schedule.dateKey,
    timeLabel: `${formatMinutesHHMM(target.startMin)}-${formatMinutesHHMM(target.endMin)}`,
    emoji: target.emoji,
    title: target.title,
    outcome,
    xpGained: xpGain,
    hobbyName: awarded.hobbyName,
    joinedByUser: target.joinedByUser,
    createdAt: now.getTime(),
  }

  return {
    life: {
      ...life,
      hobbies: awarded.hobbies,
      schedule: {
        ...life.schedule,
        blocks: life.schedule.blocks.map((b) => (b.id === blockId ? doneBlock : b)),
      },
      logs: [logEntry, ...life.logs].slice(0, 60),
      totalCompletedActivities: life.totalCompletedActivities + 1,
    },
    block: doneBlock,
    leveledUpHobby: awarded.leveledUpHobby,
  }
}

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

/**
 * Lets the AI autonomously design a fresh, personality-authentic daily schedule
 * around her enabled hobbies (with safe procedural fallback when offline).
 */
export async function generateAiDailySchedule(params: {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  hobbies: FishHobby[]
  now?: Date
}): Promise<DailySchedule> {
  const now = params.now ?? new Date()
  const dateKey = formatLocalDateKey(now)
  const baseSchedule = buildProceduralDailySchedule(
    dateKey,
    params.personality,
    params.hobbies,
    Math.floor(Math.random() * 9999)
  )

  if (!hasActiveApiKey(params.settings)) {
    return baseSchedule
  }

  const enabledHobbies = params.hobbies.filter((h) => h.enabled)
  const hobbySummary = enabledHobbies
    .map((h) => `- id:${h.id}｜${h.emoji} ${h.name} (Lv.${h.level})：${h.description}`)
    .join('\n')

  const slotsGuide = baseSchedule.blocks
    .map(
      (b, idx) =>
        `${idx}. ${formatMinutesHHMM(b.startMin)}-${formatMinutesHHMM(b.endMin)} (startMin:${b.startMin}, endMin:${b.endMin})`
    )
    .join('\n')

  const prompt = `請幫「${params.personality.fishName}」規劃今天（${dateKey}）屬於她自己的「自主生活與娛樂行程表」，並只回傳 JSON：
{
  "themeTitle": "今天的主題口號（12字內，帶1個emoji）",
  "blocks": [
    {
      "index": 0,
      "title": "行程標題（6~14字，活潑有生活感）",
      "detail": "1句具體在做什麼（20~45字）",
      "innerThought": "1句可愛的隱藏內心OS",
      "hobbyId": "對應下方興趣的id，若是睡覺或日常可留空字串",
      "emoji": "1個對應emoji",
      "expression": "default|3clever|4OAO|5QAQ|6i gi a ri|7keyboard|1desk|2mic"
    }
  ]
}

【你的性格參數】
${buildPersonalityDirectives(params.personality)}

【你目前喜歡的興趣與娛樂】
${hobbySummary || '自由摸魚、追番、吃白飯、打音遊'}

【固定時間段（請依 index 0~${baseSchedule.blocks.length - 1} 全部填寫，index 0 是深夜睡眠、index 3 是午餐時間、最後一段是睡前收心，其餘時段盡情安排你自己的娛樂生活！）】
${slotsGuide}`

  try {
    const raw = await generateSingleText({
      settings: params.settings,
      personality: params.personality,
      vitals: params.vitals,
      memories: params.memories,
      nicknames: params.nicknames,
      systemPrompt: '你是熱愛安排自己精彩日常與娛樂的 Aibo 大肥魚，請嚴格只輸出 JSON。',
      userPrompt: prompt,
    })

    const parsed = parseJsonObject(raw)
    const rawBlocks = Array.isArray(parsed?.blocks) ? parsed.blocks : null
    if (!rawBlocks || rawBlocks.length === 0) return baseSchedule

    const validHobbyIds = new Set(params.hobbies.map((h) => h.id))

    const mergedBlocks: ScheduleBlock[] = baseSchedule.blocks.map((fallback, idx) => {
      const candidate =
        rawBlocks.find((item) => Number((item as Record<string, unknown>)?.index) === idx) ??
        rawBlocks[idx]
      if (!candidate || typeof candidate !== 'object') return fallback
      const obj = candidate as Record<string, unknown>

      const title =
        typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 22) : fallback.title
      const detail =
        typeof obj.detail === 'string' && obj.detail.trim()
          ? obj.detail.trim().slice(0, 72)
          : fallback.detail
      const innerThought =
        typeof obj.innerThought === 'string' && obj.innerThought.trim()
          ? obj.innerThought.trim().slice(0, 64)
          : fallback.innerThought
      const emoji =
        typeof obj.emoji === 'string' && obj.emoji.trim() ? obj.emoji.trim().slice(0, 4) : fallback.emoji
      const rawExpr = typeof obj.expression === 'string' ? obj.expression : fallback.expression
      const expression: ExpressionId = VALID_EXPRESSION_IDS.includes(rawExpr as ExpressionId)
        ? (rawExpr as ExpressionId)
        : fallback.expression
      const hobbyId =
        typeof obj.hobbyId === 'string' && validHobbyIds.has(obj.hobbyId)
          ? obj.hobbyId
          : fallback.hobbyId

      return {
        ...fallback,
        title,
        detail,
        innerThought,
        emoji,
        expression,
        hobbyId,
      }
    })

    const themeTitle =
      typeof parsed?.themeTitle === 'string' && parsed.themeTitle.trim()
        ? parsed.themeTitle.trim().slice(0, 24)
        : baseSchedule.themeTitle

    return {
      dateKey,
      themeTitle,
      plannedBy: 'ai',
      generatedAt: Date.now(),
      blocks: mergedBlocks,
    }
  } catch {
    return baseSchedule
  }
}

export function recordRealArtifact(
  life: FishLifeState,
  artifact: HobbyArtifact,
  now: Date = new Date()
): { life: FishLifeState; leveledUpHobby?: FishHobby } {
  const xpGain = 25
  const awarded = awardHobbyXp(life.hobbies, artifact.hobbyId, xpGain)
  const emojiMap: Record<HobbyArtifact['kind'], string> = {
    anime: '📺',
    wiki: '📚',
    music: '🎵',
    art: '🎨',
    game: '🎮',
  }

  const logEntry: LifeLogEntry = {
    id: uid('log'),
    dateKey: formatLocalDateKey(now),
    timeLabel: formatMinutesHHMM(getMinutesOfDay(now)),
    emoji: emojiMap[artifact.kind],
    title: `真實探索：${artifact.title}`,
    outcome: artifact.fishReview,
    xpGained: xpGain,
    hobbyName: awarded.hobbyName,
    createdAt: now.getTime(),
  }

  const nextFishBest =
    artifact.kind === 'game' && typeof artifact.score === 'number'
      ? Math.max(life.fishBestGameScore, artifact.score)
      : life.fishBestGameScore

  return {
    life: {
      ...life,
      hobbies: awarded.hobbies,
      artifacts: [artifact, ...(life.artifacts ?? [])].slice(0, 24),
      logs: [logEntry, ...life.logs].slice(0, 60),
      fishBestGameScore: nextFishBest,
      totalCompletedActivities: life.totalCompletedActivities + 1,
    },
    leveledUpHobby: awarded.leveledUpHobby,
  }
}

export function recordUserGameResult(
  life: FishLifeState,
  result: { score: number; maxCombo: number; riceCaught: number },
  now: Date = new Date()
): { life: FishLifeState; leveledUpHobby?: FishHobby; isNewRecord: boolean } {
  const isNewRecord = result.score > life.userBestGameScore
  const nextUserBest = Math.max(life.userBestGameScore, result.score)
  const beatFish = result.score > Math.max(180, life.fishBestGameScore)

  const artifact: HobbyArtifact = {
    id: uid('art'),
    kind: 'game',
    hobbyId: 'hobby_gaming',
    title: `雙人深海接白飯：${result.score} 分`,
    subtitle: `最高連擊 ${result.maxCombo}x · 接住 ${result.riceCaught} 碗料理`,
    summary: isNewRecord
      ? `🎉 刷新你的個人最高紀錄（${nextUserBest} 分）！`
      : `個人最佳紀錄維持 ${nextUserBest} 分｜大肥魚最高 ${life.fishBestGameScore} 分`,
    fishReview: beatFish
      ? `可惡居然被你拿到 ${result.score} 分贏過本鯨了！算你手速快，下次我一定反超 🎮💗`
      : `哈哈 ${result.score} 分還沒破本鯨的 ${life.fishBestGameScore} 分紀錄喔！快再挑戰一局～`,
    badge: isNewRecord ? `🏆 新紀錄 ${result.score}分` : `🎮 ${result.score} 分`,
    score: result.score,
    createdAt: now.getTime(),
  }

  const xpGain = 25
  const awarded = awardHobbyXp(life.hobbies, 'hobby_gaming', xpGain)

  const logEntry: LifeLogEntry = {
    id: uid('log'),
    dateKey: formatLocalDateKey(now),
    timeLabel: formatMinutesHHMM(getMinutesOfDay(now)),
    emoji: '🎮',
    title: `一起玩深海接白飯（${result.score} 分）`,
    outcome: artifact.fishReview,
    xpGained: xpGain,
    hobbyName: awarded.hobbyName,
    joinedByUser: true,
    createdAt: now.getTime(),
  }

  return {
    life: {
      ...life,
      hobbies: awarded.hobbies,
      artifacts: [artifact, ...(life.artifacts ?? [])].slice(0, 24),
      logs: [logEntry, ...life.logs].slice(0, 60),
      userBestGameScore: nextUserBest,
      totalCompletedActivities: life.totalCompletedActivities + 1,
    },
    leveledUpHobby: awarded.leveledUpHobby,
    isNewRecord,
  }
}

export interface HobbyPerkInfo {
  rankTitle: string
  activePerk: string
  nextUnlock: string | null
  isMastered: boolean
}

export function getHobbyPerkInfo(hobby: FishHobby): HobbyPerkInfo {
  const lv = hobby.level
  const isGaming = hobby.category === 'gaming'
  const isCooking = hobby.category === 'cooking'

  if (lv >= 5) {
    return {
      rankTitle: '👑 大師',
      activePerk: isGaming
        ? '接白飯小遊戲分數 +30%'
        : isCooking
          ? '餵白飯心情加成 +70%'
          : `解鎖「${hobby.name}大師」深度聊天專長`,
      nextUnlock: null,
      isMastered: true,
    }
  }
  if (lv >= 3) {
    return {
      rankTitle: '🌟 熟手',
      activePerk: isGaming
        ? '接白飯小遊戲分數 +15%'
        : isCooking
          ? '餵白飯心情加成 +35%'
          : `解鎖「${hobby.name}達人」深度點評`,
      nextUnlock: isGaming
        ? 'Lv.5 升級為分數 +30%'
        : isCooking
          ? 'Lv.5 升級為心情 +70%'
          : 'Lv.5 解鎖領域大師稱號 👑',
      isMastered: true,
    }
  }
  if (lv >= 2) {
    return {
      rankTitle: '✨ 同好',
      activePerk: '聊天會主動分享該領域小知識',
      nextUnlock: isGaming
        ? 'Lv.3 解鎖接白飯分數 +15%'
        : isCooking
          ? 'Lv.3 解鎖餵飯心情加成 +35%'
          : 'Lv.3 解鎖達人深度點評 🌟',
      isMastered: false,
    }
  }
  return {
    rankTitle: '🌱 新手',
    activePerk: '排入每日自主行程並累積熟練度',
    nextUnlock: isGaming
      ? 'Lv.3 解鎖接白飯分數 +15%'
      : isCooking
        ? 'Lv.3 解鎖餵飯心情加成 +35%'
        : 'Lv.2 解鎖聊天專長 ✨',
    isMastered: false,
  }
}

export interface HobbyGameplayBonuses {
  gameScoreMultiplier: number
  gameBonusPct: number
  feedMoodBonus: number
  feedBonusPct: number
  masteredHobbies: Array<{ name: string; emoji: string; level: number; rankTitle: string }>
}

export function getHobbyGameplayBonuses(hobbies: FishHobby[]): HobbyGameplayBonuses {
  const gaming = hobbies.find((h) => h.category === 'gaming')
  const cooking = hobbies.find((h) => h.category === 'cooking')

  const gamingLv = gaming?.level ?? 1
  const cookingLv = cooking?.level ?? 1

  const gameScoreMultiplier = gamingLv >= 5 ? 1.3 : gamingLv >= 3 ? 1.15 : 1.0
  const feedMoodBonus = cookingLv >= 5 ? 0.12 : cookingLv >= 3 ? 0.06 : 0

  const masteredHobbies = hobbies
    .filter((h) => h.enabled && h.level >= 2)
    .sort((a, b) => b.level - a.level || b.xp - a.xp)
    .slice(0, 4)
    .map((h) => ({
      name: h.name,
      emoji: h.emoji,
      level: h.level,
      rankTitle: getHobbyPerkInfo(h).rankTitle,
    }))

  return {
    gameScoreMultiplier,
    gameBonusPct: Math.round((gameScoreMultiplier - 1) * 100),
    feedMoodBonus,
    feedBonusPct: cookingLv >= 5 ? 70 : cookingLv >= 3 ? 35 : 0,
    masteredHobbies,
  }
}

export function summarizeLifeForPrompt(
  life: FishLifeState | undefined,
  now: Date = new Date(),
  callsign = '魚片'
): string {
  if (!life || !life.schedule) return ''
  const active = getActiveScheduleBlock(life.schedule, now)
  const next = getNextScheduleBlock(life.schedule, now)
  const doneBlocks = life.schedule.blocks.filter((b) => b.status === 'done').slice(-3)
  const bonuses = getHobbyGameplayBonuses(life.hobbies)
  const topHobbies = [...life.hobbies]
    .filter((h) => h.enabled)
    .sort((a, b) => b.level * 100 + b.xp - (a.level * 100 + a.xp))
    .slice(0, 4)
    .map((h) => `${h.emoji}${h.name}(Lv.${h.level} ${getHobbyPerkInfo(h).rankTitle})`)
    .join('、')

  const lines: string[] = []
  lines.push(`- 今日自主生活主題：${life.schedule.themeTitle}`)
  if (active) {
    lines.push(
      `- 你【此刻正在執行的行程】（${formatMinutesHHMM(active.startMin)}-${formatMinutesHHMM(active.endMin)}）：${active.emoji} ${active.title} — ${active.detail}${active.joinedByUser ? '（對方剛剛跑來探班陪你一起玩了！）' : ''}`
    )
  }
  if (next) {
    lines.push(
      `- 下一個預定行程（${formatMinutesHHMM(next.startMin)} 開始）：${next.emoji} ${next.title}`
    )
  }
  if (doneBlocks.length > 0) {
    const doneSummary = doneBlocks
      .map((b) => `${b.emoji}${b.title}（${b.outcomeLog ?? '已完成'}）`)
      .join('；')
    lines.push(`- 今天稍早已經自己完成的事：${doneSummary}`)
  }
  if (topHobbies) {
    lines.push(`- 你平時最熱衷的個人娛樂：${topHobbies}`)
  }
  if (bonuses.masteredHobbies.length > 0) {
    const expertList = bonuses.masteredHobbies
      .map((m) => `${m.emoji}${m.name}（${m.rankTitle} Lv.${m.level}）`)
      .join('、')
    lines.push(`- 你已練出專長心得的領域：${expertList}（聊到這些話題時可以用內行又有趣的口吻分享觀點！）`)
  }
  const recentArtifacts = (life.artifacts ?? []).slice(0, 4)
  if (recentArtifacts.length > 0) {
    const artSummary = recentArtifacts
      .map((a) => `${a.badge ?? a.kind}「${a.title}」（你的感想：${a.fishReview}）`)
      .join('；')
    lines.push(`- 你近期【真實接觸／創作的作品與戰績】：${artSummary}`)
  }
  if (life.userBestGameScore > 0) {
    lines.push(
      `- 深海接白飯小遊戲戰績：對方最高 ${life.userBestGameScore} 分 vs 你最高 ${life.fishBestGameScore} 分`
    )
  }
  return applyCallsign(lines.join('\n'), callsign)
}

export function getShortActivityLabel(life: FishLifeState | undefined, now: Date = new Date()): string {
  if (!life?.schedule) return ''
  const active = getActiveScheduleBlock(life.schedule, now)
  if (!active) return ''
  return `${active.emoji} ${active.title}`
}
