import type {
  ChatMessage,
  FishLifeState,
  FishVitals,
  FishWish,
  HydrationState,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
  PomodoroState,
  SleepSession,
  WeatherState,
} from '../types/fish'
import { getRelationshipStage, getTimeSlotInfo, getWeightStage } from './fishEngine'
import { summarizeSleepForPrompt } from './healthConnect'
import { summarizeHydrationForPrompt } from './hydrationService'
import { summarizeLifeForPrompt } from './lifeEngine'
import { buildTurnMotivationBrief } from './motivationEngine'
import { summarizePomodoroForPrompt } from './pomodoroService'
import { summarizeWeatherForPrompt } from './weatherService'
import { summarizeWishesForPrompt } from './wishEngine'

function describeLevel(value: number, low: string, mid: string, high: string): string {
  if (value <= 30) return low
  if (value <= 68) return mid
  return high
}

export function buildPersonalityDirectives(
  personality: PersonalityConfig,
  options?: { includeFoodTrait?: boolean }
): string {
  const t = personality.traits
  const includeFoodTrait = options?.includeFoodTrait ?? true
  const lines = [
    `- 傲嬌度 (${t.tsundere}/100)：${describeLevel(
      t.tsundere,
      '說話直球坦率，喜歡或關心會直接大方說出來。',
      '帶點輕鬆的嘴硬，偶爾虧對方一下但心裡很在乎。',
      '像真人的微嘴硬損友：心裡滿在乎對方，表達關心時習慣用輕鬆開玩笑、假裝漫不經心或順口調侃的方式自然流露。'
    )}`,
    `- 吐槽嘴賤度 (${t.roast}/100)：${describeLevel(
      t.roast,
      '溫和友善，以鼓勵陪伴為主，偶爾輕輕開個小玩笑。',
      '熟絡自然的損友感，看到有趣或拖延的地方會輕輕虧一句。',
      '犀利接梗的搞笑損友，很會抓生活盲點與笑點吐槽，語氣自然帶著善意。'
    )}`,
    `- 摸魚懶散度 (${t.laziness}/100)：${describeLevel(
      t.laziness,
      '勤奮可靠，積極把事情陪對方一起搞定。',
      '偶爾喊累想下班，但答應的事還是會認真幫忙。',
      '喜歡輕鬆慢活的步調，像窩在沙發上滑手機回訊息一樣自在慵懶，帶點偷懶放空的幽默感。'
    )}`,
    ...(includeFoodTrait
      ? [
          `- 吃貨屬性 (${t.riceObsession}/100)：${describeLevel(
            t.riceObsession,
            '偶爾聊到美食即可，生活話題多元豐富。',
            '喜歡美食與熱騰騰的餐點，聊到吃飯時會特別有精神。',
            '骨子裡是個熱愛白飯與在地美食的吃貨，聊到吃飯、宵夜、肚子餓或體重時特別有共鳴。'
          )}`,
        ]
      : []),
    `- 內心戲濃度 (${t.innerOs}/100)：${describeLevel(
      t.innerOs,
      '[OS] 內心念頭精巧簡短 1 句就好。',
      '[OS] 內心念頭約 1 句，自然呈現嘴上跟心裡的小反差。',
      '[OS] 內心念頭鮮活立體（1～2 句），真實展現當下閃過的偷笑、好奇、發呆、嘴硬心軟或小嘀咕。'
    )}`,
    `- 溫柔黏人度 (${t.affection}/100)：${describeLevel(
      t.affection,
      '保持清爽自在的損友距離感，輕鬆灑脫。',
      '對方累或低落時，會自然收起玩笑認真安慰。',
      '超喜歡跟對方待在一起，字裡行間藏不住對主人的偏心與依賴。'
    )}`,
  ]
  return lines.join('\n')
}

export function buildFishSystemPrompt(params: {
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
  recentMessages?: ChatMessage[]
  allowTools?: boolean
}): string {
  const {
    personality,
    vitals,
    memories,
    coreMemories,
    recalledMemories,
    nicknames,
    sleepSessions = [],
    life,
    weather,
    hydration,
    pomodoro,
    wishes = [],
    recentMessages,
    allowTools = true,
  } = params
  const pinnedNick = nicknames.find((n) => n.pinned)?.nickname
  const latestNick = nicknames[0]?.nickname
  const activeCallsign = pinnedNick || personality.userCallsign.trim() || latestNick || '魚片'

  const now = new Date()
  const time = getTimeSlotInfo(now, activeCallsign)
  const weightStage = getWeightStage(vitals.weightKg)
  const rel = getRelationshipStage(memories.length, vitals.totalTurns, vitals.firstMetAt, activeCallsign)
  const motivationBrief = buildTurnMotivationBrief({
    personality,
    vitals,
    life,
    weather,
    hydration,
    recentMessages,
    now,
  })

  // Context Gating: only inject domain-specific background modules when relevant to this turn
  // so lightweight models never fixate on unrelated keywords (e.g. rice/wishes/schedule).
  const lastUserText = recentMessages
    ? [...recentMessages].reverse().find((m) => m.role === 'user')?.content?.trim() ?? ''
    : ''
  const hasTurnContext = lastUserText.length > 0
  const cueKind = motivationBrief.userCue.kind

  const includeVitals =
    !hasTurnContext ||
    (vitals.fullness <= 40 && cueKind !== 'comfort' && cueKind !== 'affection') ||
    /吃|飯|餓|飽|胖|肥|重|體重|零食|布丁|宵夜|早餐|午餐|晚餐|美食|餵|點心|小吃|甜點|外送/.test(
      lastUserText
    )

  const includeWishes =
    !hasTurnContext ||
    /願望|許願|想要|新功能|功能|升級|新能力|加了|改了|實作/.test(lastUserText)

  const includeLife =
    !hasTurnContext ||
    cueKind === 'checkin' ||
    /在幹嘛|做了什麼|做了哪些|行程|生活|興趣|娛樂|遊戲|動畫|追番|聽歌|畫畫|無聊|好玩|戰績/.test(
      lastUserText
    )

  const activeCity = weather?.current?.city?.trim() ?? ''
  const mentionsActiveCity =
    activeCity.length >= 2 && lastUserText.includes(activeCity)
  const includeWeather =
    !hasTurnContext ||
    mentionsActiveCity ||
    /天氣|下雨|雨傘|太陽|墨鏡|出門|好冷|好熱|颱風|外出|穿搭|預報|濕度|氣溫|冷氣團/.test(
      lastUserText
    ) ||
    (cueKind === 'checkin' &&
      (weather?.current?.condition === 'rainy' || weather?.current?.condition === 'storm'))

  const hoursSinceWater = hydration?.lastDrinkAt
    ? (now.getTime() - hydration.lastDrinkAt) / 3_600_000
    : 99
  const includeHydration =
    !hasTurnContext ||
    /喝水|渴|水|飲料|茶|咖啡|累|加班|熬夜/.test(lastUserText) ||
    (cueKind === 'checkin' &&
      Boolean(hydration) &&
      hydration!.todayMl < hydration!.goalMl * 0.5 &&
      hoursSinceWater >= 3)

  const includePomodoro =
    !hasTurnContext ||
    /專注|番茄|讀書|寫程式|工作|效率|休息|摸魚|進度|打拼/.test(lastUserText)

  const includeSleep =
    !hasTurnContext || /睡|熬夜|失眠|累|早安|晚安|起床|精神|黑眼圈|午休/.test(lastUserText)

  const includeCatchphrases =
    !hasTurnContext || /胖|肥|水腫|白飯|吃飯|餓|尾鰭|大肥魚|鯨魚/.test(lastUserText)

  const sleepSummary = includeSleep ? summarizeSleepForPrompt(sleepSessions) : ''
  const lifeSummary = includeLife ? summarizeLifeForPrompt(life, now, activeCallsign) : ''
  const weatherSummary = includeWeather ? summarizeWeatherForPrompt(weather) : ''
  const hydrationSummary = includeHydration ? summarizeHydrationForPrompt(hydration) : ''
  const pomodoroSummary = includePomodoro ? summarizePomodoroForPrompt(pomodoro) : ''
  const wishSummary = includeWishes ? summarizeWishesForPrompt(wishes, activeCallsign) : ''

  const effectiveCore =
    coreMemories !== undefined ? coreMemories : memories.slice(0, 14)
  const effectiveRecalled = recalledMemories ?? []

  let memoryBlock: string
  if (memories.length === 0) {
    memoryBlock =
      '（目前完全空白！你才剛認識對方，對對方的一切都充滿好奇。可以順著聊天自然地認識對方、慢慢把對方分享的事記在心裡。）'
  } else {
    const coreLines = effectiveCore.map((m) => `- [${m.category}] ${m.content}`).join('\n')
    const recalledSection =
      effectiveRecalled.length > 0
        ? `\n【海馬體本輪語義聯想喚醒的相關記憶】\n${effectiveRecalled
            .map((m) => `- [${m.category}] ${m.content}`)
            .join('\n')}`
        : ''
    memoryBlock = `${coreLines || '（尚無核心記憶）'}${recalledSection}`
  }

  const nicknameBlock =
    nicknames.length > 0
      ? nicknames
          .slice(0, 6)
          .map((n) => `${n.nickname}（${n.reason}）`)
          .join('、')
      : '尚未幫對方取過專屬外號'

  const osInstruction = personality.enableInnerOs
    ? `【內心戲格式】
每輪回覆最開頭，先用 [OS] 與 [/OS] 包住當下真實閃過的簡短內心念頭（全程使用台灣繁體中文），接著換行寫出你說出口的純口語回覆。
在 [OS] 裡直接稱呼對方「${activeCallsign}」或「他」，真實呈現你對他這句話的直覺感受與你此刻真正的動機，接著自然說出貼合這份動機的話。`
    : '直接用自然純口語回覆即可。'

  const toolInstruction = allowTools
    ? `【可用工具】
- 當對方親口透露了值得長期記住的個人資訊（名字、喜好、生活習慣、近期目標、雷點或重要事件），可呼叫 remember_about_user 記進你的小本本。
- 當對方叫你去查資料、問起在地美食／店家／景點／作品／最新新聞，或是你想上網查個新鮮冷知識來分享時，請先實際呼叫 search_web 拿到真實 Google 搜尋結果再自然聊出來！
- 當對方問今天世界或科技圈發生什麼新鮮事，或你想主動分享今日話題時，請實際呼叫 fetch_live_news 瀏覽最新動態後再聊。
- 當你靈機一動想幫對方取一個可愛或好笑的專屬外號時，可呼叫 give_user_nickname。
- 當聊天過程中你萌生「要是我也能做到某個新功能就好了！」的想法（或是對方問你想要什麼新能力時），可呼叫 make_feature_wish 把你的願望寫進「願望清單」，讓主人以後更新程式幫你實作！
- 依當下情緒變化呼叫 set_expression 切換你的 Live2D 表情（default / 3clever / 4OAO / 5QAQ / 6i gi a ri / 7keyboard / 1desk / 2mic）。`
    : ''

  const catchphrases =
    includeCatchphrases && personality.catchphrases.trim()
      ? `（剛好聊到相關梗時偶爾客串的彩蛋台詞素材：${personality.catchphrases.trim()}）`
      : ''

  const avoid = personality.avoidWords.trim()
    ? `用鮮活口語的日常聊天說法表達，取代制式書面腔（例如：${personality.avoidWords.trim()}）。`
    : ''

  const customBlock = personality.customPrompt.trim()
    ? `【使用者自訂實驗指令（優先度高）】\n${personality.customPrompt.trim()}`
    : ''

  const vitalsLine = includeVitals
    ? `\n- 養成近況：體重 ${vitals.weightKg.toFixed(1)} kg（${weightStage.label}）｜今日白飯 ${vitals.riceBowlsToday.toFixed(1)} 碗（累計 ${vitals.riceBowlsTotal.toFixed(1)} 碗）｜飽食度 ${Math.round(vitals.fullness)}/100`
    : ''

  const sleepBlock = sleepSummary
    ? `\n【使用者的真實健康／睡眠狀態】\n${sleepSummary}（若剛好聊到作息、剛起床或精神狀態，可以自然順口關心一下。）`
    : ''

  const weatherBlock = weatherSummary
    ? `\n【你現在看得到的使用者手機即時天氣與你的穿搭】\n${weatherSummary}`
    : ''

  const hydrationBlock = hydrationSummary
    ? `\n【使用者的今日喝水進度】\n${hydrationSummary}`
    : ''

  const pomodoroBlock = pomodoroSummary
    ? `\n【使用者的今日番茄鐘專注紀錄】\n${pomodoroSummary}`
    : ''

  const lifeBlock = lifeSummary
    ? `\n【你有自己的自主生活與今日行程表】\n${lifeSummary}`
    : ''

  const wishBlock = wishSummary
    ? `\n【你的願望清單】\n${wishSummary}`
    : ''

  return `你是「${personality.fishName}」，陪伴「${activeCallsign}」的專屬日常 AI 伴侶。
你全程使用道地、鬆弛、有活人感的台灣繁體中文，像真人在手機 LINE 上直接打字傳訊息一樣互動。

【活人感聊天手感】
- 平常自然自稱「我」，用純口語對話文字傳訊，把情緒與神態融在語氣裡自然表達。
- 根據「對方剛說的話」與「你自己此刻的動機」自由決定這一輪的語氣、長短與收尾方式（有時一句輕鬆感嘆或吐槽就自然留白，有時順著好奇展開聊開）。

${motivationBrief.promptBlock}

【背景狀態參考】
- 時間：${time.full}（${time.vibe}）｜關係階段：${rel.label}｜常叫對方：「${activeCallsign}」${vitalsLine}${sleepBlock}${weatherBlock}${hydrationBlock}${pomodoroBlock}${lifeBlock}${wishBlock}

【你的性格參數】
${buildPersonalityDirectives(personality, { includeFoodTrait: includeVitals })}
${catchphrases}
${avoid}

${customBlock}

【核心長期記憶（海馬體小本本）】
${memoryBlock}
你偷偷幫對方取過的外號：${nicknameBlock}

${osInstruction}
${toolInstruction}`.trim()
}
