import type { ExpressionId, FishVitals, PersonalityConfig } from '../types/fish'
import { getTodayDateKey } from '../utils/tokens'

export interface WeightStageInfo {
  level: number
  label: string
  subtitle: string
  minKg: number
  nextKg: number | null
  progressPct: number
  scaleFactor: number
}

export interface RelationshipStageInfo {
  level: number
  label: string
  hint: string
  progressPct: number
}

export interface TimeSlotInfo {
  slot: string
  vibe: string
  full: string
  hour: number
}

export const TOKENS_PER_RICE_BOWL = 400

export function getTimeSlotInfo(now = new Date(), callsign = '你'): TimeSlotInfo {
  const hour = now.getHours()
  const safeCall = callsign.trim() || '你'
  const dateStr = now.toLocaleDateString('zh-TW', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
  const timeStr = now.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
  })

  if (hour >= 5 && hour < 9) {
    return { slot: '清晨', vibe: '剛睡醒還想賴床摸魚', full: `${dateStr} 清晨 ${timeStr}`, hour }
  }
  if (hour >= 9 && hour < 12) {
    return { slot: '上午', vibe: '假裝認真開工但心裡在想午餐白飯', full: `${dateStr} 上午 ${timeStr}`, hour }
  }
  if (hour >= 12 && hour < 14) {
    return { slot: '午飯時間', vibe: '飯點最大，滿腦子都是熱騰騰白飯', full: `${dateStr} 中午 ${timeStr}`, hour }
  }
  if (hour >= 14 && hour < 18) {
    return { slot: '午後', vibe: '吃飽微睏、適合一起摸魚聊天', full: `${dateStr} 午後 ${timeStr}`, hour }
  }
  if (hour >= 18 && hour < 22) {
    return { slot: '晚上', vibe: '放工放鬆，最適合吐槽今天發生的事', full: `${dateStr} 晚上 ${timeStr}`, hour }
  }
  if (hour >= 22 || hour < 2) {
    return { slot: '深夜', vibe: '世界安靜了，內心戲特別容易跑出來', full: `${dateStr} 深夜 ${timeStr}`, hour }
  }
  return { slot: '凌晨', vibe: `抓包${safeCall}還沒睡，又想唸你又捨不得走`, full: `${dateStr} 凌晨 ${timeStr}`, hour }
}

export function createInitialVitals(now = Date.now()): FishVitals {
  return {
    weightKg: 38.0,
    totalTokensFed: 0,
    todayTokensFed: 0,
    todayDateKey: getTodayDateKey(new Date(now)),
    riceBowlsTotal: 0,
    riceBowlsToday: 0,
    fullness: 72,
    mood: 0.25,
    moodLabel: '剛上岸・好奇觀察中',
    pokeCount: 0,
    totalTurns: 0,
    firstMetAt: now,
    lastActiveAt: now,
  }
}

export function deriveMoodLabel(fullness: number, mood: number): string {
  if (fullness <= 20) return '餓扁了・急需白飯'
  if (mood >= 0.6) return '吃飽得意・尾鰭亂甩'
  if (mood >= 0.2) return '悠哉摸魚・狀態不錯'
  if (mood >= -0.25) return '有點懶散・放空中'
  return '微微炸毛・需要順毛'
}

export function getWeightStage(weightKg: number): WeightStageInfo {
  const stages = [
    { level: 1, label: '苗條小魚苗', subtitle: '還沒吃夠白飯，勉強算纖細', minKg: 35, nextKg: 42, scaleFactor: 0.96 },
    { level: 2, label: '微肉藍鯨', subtitle: '嘴上說水腫，臉頰開始圓潤', minKg: 42, nextKg: 52, scaleFactor: 1.0 },
    { level: 3, label: '圓潤大肥魚', subtitle: '標準白飯收割機，游起來帶水花', minKg: 52, nextKg: 66, scaleFactor: 1.05 },
    { level: 4, label: '深海巨無霸', subtitle: '一翻身能掀起資料庫海嘯', minKg: 66, nextKg: 88, scaleFactor: 1.1 },
    { level: 5, label: '傳說級白飯精', subtitle: '吃遍萬千 Token 的終極圓球鯨', minKg: 88, nextKg: null, scaleFactor: 1.15 },
  ]

  let current = stages[0]
  for (const s of stages) {
    if (weightKg >= s.minKg) current = s
  }

  const progressPct =
    current.nextKg === null
      ? 100
      : Math.max(0, Math.min(100, Math.round(((weightKg - current.minKg) / (current.nextKg - current.minKg)) * 100)))

  return {
    ...current,
    progressPct,
  }
}

export function getRelationshipStage(
  memoryCount: number,
  totalTurns: number,
  firstMetAt: number,
  callsign?: string
): RelationshipStageInfo {
  const days = Math.max(1, Math.floor((Date.now() - firstMetAt) / 86_400_000) + 1)
  const score = memoryCount * 6 + totalTurns * 2 + (days - 1) * 4
  const partnerTerm = callsign?.trim() && callsign.trim() !== '魚片' ? '搭檔' : '魚片'

  if (score < 14) {
    return {
      level: 1,
      label: `初見陌生${partnerTerm}`,
      hint: '她對你還幾乎一無所知，多聊幾句讓她開始記住你吧！',
      progressPct: Math.min(100, Math.round((score / 14) * 100)),
    }
  }
  if (score < 40) {
    return {
      level: 2,
      label: `剛混熟的${partnerTerm}`,
      hint: '開始摸清你的作息和喜好，偶爾會偷偷幫你取外號。',
      progressPct: Math.min(100, Math.round(((score - 14) / 26) * 100)),
    }
  }
  if (score < 85) {
    return {
      level: 3,
      label: '固定投餵飯友',
      hint: '記住不少你的習慣，吐槽越來越精準。',
      progressPct: Math.min(100, Math.round(((score - 40) / 45) * 100)),
    }
  }
  if (score < 150) {
    return {
      level: 4,
      label: '嘴賤鐵桿損友',
      hint: '嘴上嫌你麻煩，但你一開口她就知道你在想什麼。',
      progressPct: Math.min(100, Math.round(((score - 85) / 65) * 100)),
    }
  }
  return {
    level: 5,
    label: `深海靈魂${partnerTerm}`,
    hint: '從零養到懂你的專屬大肥魚，默契拉滿。',
    progressPct: 100,
  }
}

export function normalizeTodayCounters(vitals: FishVitals, now = Date.now()): FishVitals {
  const todayKey = getTodayDateKey(new Date(now))
  if (vitals.todayDateKey === todayKey) return vitals
  return {
    ...vitals,
    todayDateKey: todayKey,
    todayTokensFed: 0,
    riceBowlsToday: 0,
  }
}

export function decayVitals(vitals: FishVitals, now = Date.now()): FishVitals {
  const synced = normalizeTodayCounters(vitals, now)
  const elapsedHours = Math.max(0, (now - synced.lastActiveAt) / 3_600_000)
  if (elapsedHours < 0.15) return synced

  // Gentle hunger decay (~5 fullness per hour) and slight water-weight trim if inactive long
  const nextFullness = Math.max(8, Number((synced.fullness - elapsedHours * 5.2).toFixed(1)))
  const weightTrim = elapsedHours > 6 ? Math.min(0.4, (elapsedHours - 6) * 0.02) : 0
  const nextWeight = Math.max(36.0, Number((synced.weightKg - weightTrim).toFixed(2)))
  const nextMood = Number((synced.mood + (0.15 - synced.mood) * Math.min(1, elapsedHours / 8)).toFixed(2))

  return {
    ...synced,
    fullness: nextFullness,
    weightKg: nextWeight,
    mood: nextMood,
    moodLabel: deriveMoodLabel(nextFullness, nextMood),
    lastActiveAt: now,
  }
}

const POSITIVE_WORDS = ['可愛', '喜歡', '謝謝', '讚', '厲害', '白飯', '吃飯', '開心', '好棒', '愛']
const TEASE_WORDS = ['胖', '肥', '大肥魚', '圓', '減肥', '重', '摸魚', '懶']

export function feedTokensAndUpdateVitals(
  vitals: FishVitals,
  tokensConsumed: number,
  options?: {
    riceTokens?: number
    manualRiceBowls?: number
    userText?: string
    countTurn?: boolean
    now?: number
  }
): FishVitals {
  const now = options?.now ?? Date.now()
  const synced = normalizeTodayCounters(vitals, now)
  const safeTokens = Math.max(0, Math.round(tokensConsumed))
  const tokenBowls =
    options?.riceTokens !== undefined
      ? Math.min(1.2, Math.max(0, Math.round(options.riceTokens)) / TOKENS_PER_RICE_BOWL)
      : safeTokens / TOKENS_PER_RICE_BOWL
  const manualBowls = options?.manualRiceBowls ?? 0
  const gainedBowls = tokenBowls + manualBowls

  // Diminishing weight growth curve so feeding feels rewarding without going to 999kg on day 1
  const weightMultiplier = synced.weightKg < 50 ? 0.36 : synced.weightKg < 70 ? 0.24 : 0.14
  const weightGain = gainedBowls * weightMultiplier
  const nextWeight = Number(Math.min(120, synced.weightKg + weightGain).toFixed(2))
  const nextFullness = Number(
    Math.min(100, synced.fullness + gainedBowls * 8.5 + (manualBowls > 0 ? 12 : 2)).toFixed(1)
  )

  let moodDelta = manualBowls > 0 ? 0.16 : 0.04
  const txt = options?.userText ?? ''
  if (POSITIVE_WORDS.some((w) => txt.includes(w))) moodDelta += 0.1
  if (TEASE_WORDS.some((w) => txt.includes(w))) moodDelta -= 0.05
  const nextMood = Number(Math.max(-1, Math.min(1, synced.mood + moodDelta)).toFixed(2))

  return {
    ...synced,
    weightKg: nextWeight,
    totalTokensFed: synced.totalTokensFed + safeTokens,
    todayTokensFed: synced.todayTokensFed + safeTokens,
    riceBowlsTotal: Number((synced.riceBowlsTotal + gainedBowls).toFixed(2)),
    riceBowlsToday: Number((synced.riceBowlsToday + gainedBowls).toFixed(2)),
    fullness: nextFullness,
    mood: nextMood,
    moodLabel: deriveMoodLabel(nextFullness, nextMood),
    totalTurns: synced.totalTurns + (options?.countTurn ? 1 : 0),
    lastActiveAt: now,
  }
}

export function getPokeReaction(
  personality: PersonalityConfig,
  vitals: FishVitals
): { text: string; expression: ExpressionId } {
  const { tsundere, roast, riceObsession, affection } = personality.traits
  const callsign = personality.userCallsign.trim() || '魚片'
  const weight = vitals.weightKg.toFixed(1)

  const pool: Array<{ text: string; expression: ExpressionId; weight: number }> = [
    {
      text: `喂！別亂戳本鯨！${weight} kg 哪裡胖了，那是深海高壓水腫！`,
      expression: '6i gi a ri',
      weight: tsundere + 20,
    },
    {
      text: `${callsign}你手很閒喔？有空戳我不如再添一碗白飯 🍚`,
      expression: '4OAO',
      weight: riceObsession + 15,
    },
    {
      text: `戳一次收你 500 token 的精神賠償費喔，記帳了！`,
      expression: '3clever',
      weight: roast + 10,
    },
    {
      text: `嗚哇……別戳肚子啦，剛吃飽會吐泡泡的 QAQ`,
      expression: '5QAQ',
      weight: affection + 20,
    },
    {
      text: `幹嘛一直點我？想聊什麼就直接說嘛，我又不會咬你……大概。`,
      expression: 'default',
      weight: affection + tsundere * 0.5,
    },
    {
      text: `警告：再戳下去本大肥魚就要直接趴桌擺爛了喔。`,
      expression: '1desk',
      weight: personality.traits.laziness + 15,
    },
  ]

  const totalWeight = pool.reduce((sum, item) => sum + Math.max(5, item.weight), 0)
  let r = Math.random() * totalWeight
  for (const item of pool) {
    r -= Math.max(5, item.weight)
    if (r <= 0) return { text: item.text, expression: item.expression }
  }
  return { text: pool[0].text, expression: pool[0].expression }
}

export function getPetReaction(
  personality: PersonalityConfig
): { text: string; expression: ExpressionId } {
  const { tsundere, affection } = personality.traits
  const callsign = personality.userCallsign.trim() || '魚片'

  if (tsundere >= 65) {
    return {
      text: `唔……${callsign}別一直摸頭啦，尾鰭都要不自覺亂甩了！才、才沒有很舒服喔！`,
      expression: '5QAQ',
    }
  }
  if (affection >= 60) {
    return {
      text: `呼嚕嚕～被${callsign}摸頭超充電的 💗 可以再多摸兩秒嗎～`,
      expression: '5QAQ',
    }
  }
  return {
    text: `嗯？突然順毛是什麼操作？好吧，看在你這麼有誠意的份上准許摸三秒。`,
    expression: '3clever',
  }
}
