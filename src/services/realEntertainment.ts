import DOMPurify from 'dompurify'
import { hasActiveApiKey } from '../config/providers'
import type {
  AppSettings,
  ArtifactKind,
  FishHobby,
  FishVitals,
  HobbyArtifact,
  MemoryItem,
  NicknameRecord,
  PersonalityConfig,
} from '../types/fish'
import { uid } from '../utils/id'
import { generateSingleText } from './aiClient'
import { exportNativeOrWebTextFile } from './backgroundBridge'
import { buildPersonalityDirectives } from './promptBuilder'

export interface RealEntertainmentContext {
  settings: AppSettings
  personality: PersonalityConfig
  vitals: FishVitals
  memories: MemoryItem[]
  nicknames: NicknameRecord[]
  fishBestGameScore?: number
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10_000): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`)
    }
    return (await resp.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

async function writeFishCommentary(
  ctx: RealEntertainmentContext,
  topicInstruction: string,
  fallback: string
): Promise<string> {
  if (!hasActiveApiKey(ctx.settings)) return fallback
  try {
    const text = await generateSingleText({
      settings: ctx.settings,
      personality: ctx.personality,
      vitals: ctx.vitals,
      memories: ctx.memories,
      nicknames: ctx.nicknames,
      systemPrompt: `你是「${ctx.personality.fishName}」，請用 1～2 句自然、活潑的繁體中文寫出你真實體驗完這件事後的短評（不要加 [OS] 標籤、不要超過 75 字）。\n${buildPersonalityDirectives(ctx.personality)}`,
      userPrompt: topicInstruction,
    })
    const cleaned = text.replace(/\[OS\][\s\S]*?\[\/OS\]/gi, '').trim()
    return cleaned ? cleaned.slice(0, 110) : fallback
  } catch {
    return fallback
  }
}

/**
 * 1. Real Wikipedia Random Knowledge Explorer (Wikimedia REST API)
 */
interface WikiSummaryResponse {
  title?: string
  description?: string
  extract?: string
  thumbnail?: { source?: string }
  content_urls?: {
    desktop?: { page?: string }
    mobile?: { page?: string }
  }
}

export async function fetchRealWikiArtifact(
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  const data = await fetchJsonWithTimeout<WikiSummaryResponse>(
    'https://zh.wikipedia.org/api/rest_v1/page/random/summary'
  )

  const title = data.title?.trim() || '深海奇妙冷知識'
  const summary =
    data.extract?.trim().slice(0, 220) ||
    data.description?.trim() ||
    '在維基百科海裡打撈到一個超有趣的冷知識條目！'
  const sourceUrl =
    data.content_urls?.mobile?.page ||
    data.content_urls?.desktop?.page ||
    `https://zh.wikipedia.org/wiki/${encodeURIComponent(title)}`

  const callsign = ctx.personality.userCallsign.trim() || '你'
  const fallbackReview = `本鯨剛在維基百科逛到「${title}」，長知識了！等等一定要拿這個去考${callsign} 📚✨`
  const fishReview = await writeFishCommentary(
    ctx,
    `你剛剛真的在維基百科隨機逛到了條目「${title}」，內容摘要：「${summary}」。請用你的語氣寫一句有趣的讀後心得或想跟對方炫耀的話！`,
    fallbackReview
  )

  return {
    id: uid('art'),
    kind: 'wiki',
    hobbyId: 'hobby_reading',
    title,
    subtitle: data.description?.trim() || 'Wikipedia 真實條目',
    summary,
    fishReview,
    imageUrl: data.thumbnail?.source,
    sourceUrl,
    badge: '📚 維基百科實逛',
    createdAt: Date.now(),
  }
}

/**
 * 2. Real Seasonal / Top Anime Tracker (Jikan / MyAnimeList v4 API)
 */
interface JikanAnimeItem {
  mal_id?: number
  url?: string
  title?: string
  title_japanese?: string
  synopsis?: string
  score?: number | null
  episodes?: number | null
  images?: {
    jpg?: { image_url?: string; large_image_url?: string }
  }
  genres?: Array<{ name?: string }>
}

interface JikanResponse {
  data?: JikanAnimeItem[]
}

export async function fetchRealAnimeArtifact(
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  let payload: JikanResponse
  try {
    payload = await fetchJsonWithTimeout<JikanResponse>(
      'https://api.jikan.moe/v4/seasons/now?limit=16&sfw=true'
    )
  } catch {
    payload = await fetchJsonWithTimeout<JikanResponse>(
      'https://api.jikan.moe/v4/top/anime?limit=16&sfw=true'
    )
  }

  const list = (payload.data ?? []).filter((a) => a.title && (a.images?.jpg?.image_url || a.synopsis))
  if (list.length === 0) {
    throw new Error('目前無法取得 MyAnimeList 新番清單，請稍後再試')
  }

  const picked = list[Math.floor(Math.random() * list.length)]
  const displayTitle = picked.title_japanese?.trim() || picked.title?.trim() || '當季熱門新番'
  const subtitleParts: string[] = []
  if (picked.title && picked.title !== displayTitle) subtitleParts.push(picked.title)
  if (picked.score) subtitleParts.push(`MAL ★ ${picked.score.toFixed(1)}`)
  if (picked.episodes) subtitleParts.push(`共 ${picked.episodes} 集`)
  const genres = (picked.genres ?? [])
    .map((g) => g.name)
    .filter(Boolean)
    .slice(0, 3)
    .join(' / ')
  if (genres) subtitleParts.push(genres)

  const summary =
    picked.synopsis?.replace(/\[Written by MAL Rewrite\]/gi, '').trim().slice(0, 220) ||
    '當季熱播動畫作品，正在 MyAnimeList 熱門榜上！'

  const fallbackReview = `剛補完《${displayTitle}》的情報${picked.score ? `（MAL ${picked.score.toFixed(1)} 分！）` : ''}，配海苔看這部也太下飯了吧 📺✨`
  const fishReview = await writeFishCommentary(
    ctx,
    `你剛剛真的去查了當季動畫《${displayTitle}》（英文名：${picked.title ?? ''}，評分：${picked.score ?? '熱播中'}，類型：${genres || '動畫'}），劇情簡介：「${summary}」。請寫 1-2 句你看完或想追這部番的真情實感吐槽或推坑感想！`,
    fallbackReview
  )

  return {
    id: uid('art'),
    kind: 'anime',
    hobbyId: 'hobby_anime',
    title: displayTitle,
    subtitle: subtitleParts.join(' · ') || 'MyAnimeList 當季新番',
    summary,
    fishReview,
    imageUrl: picked.images?.jpg?.large_image_url || picked.images?.jpg?.image_url,
    sourceUrl: picked.url,
    badge: picked.score ? `📺 MAL ★ ${picked.score.toFixed(1)}` : '📺 當季真實新番',
    score: picked.score ?? undefined,
    createdAt: Date.now(),
  }
}

/**
 * 3. Real J-Pop / Anime Song Discovery + 30s Audio Preview (iTunes Search API)
 */
const MUSIC_SEARCH_TERMS = [
  'YOASOBI',
  'Ado',
  'ヨルシカ',
  '米津玄師',
  'ずっと真夜中でいいのに',
  'Official髭男dism',
  'LiSA anime',
  'Vaundy',
  'RADWIMPS',
  '宇多田ヒカル',
  'anime lofi',
]

interface ItunesTrack {
  trackName?: string
  artistName?: string
  collectionName?: string
  artworkUrl100?: string
  previewUrl?: string
  trackViewUrl?: string
  primaryGenreName?: string
}

interface ItunesSearchResponse {
  results?: ItunesTrack[]
}

export async function fetchRealMusicArtifact(
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  const term = MUSIC_SEARCH_TERMS[Math.floor(Math.random() * MUSIC_SEARCH_TERMS.length)]
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&country=TW&limit=15`
  const data = await fetchJsonWithTimeout<ItunesSearchResponse>(url)

  const tracks = (data.results ?? []).filter((t) => t.trackName && t.previewUrl)
  if (tracks.length === 0) {
    throw new Error('暫時找不到可試聽的歌曲，請再按一次試試！')
  }

  const picked = tracks[Math.floor(Math.random() * tracks.length)]
  const title = picked.trackName || '深海精選歌曲'
  const artist = picked.artistName || term
  const album = picked.collectionName || ''
  const cover = picked.artworkUrl100?.replace('100x100bb', '300x300bb')

  const fallbackReview = `本鯨剛在歌海挖到 ${artist} 的〈${title}〉🎵 旋律超洗腦，點試聽跟本鯨一起搖尾巴！`
  const fishReview = await writeFishCommentary(
    ctx,
    `你剛剛真的在音樂庫挖到一首歌：${artist} 的〈${title}〉（專輯：${album || '單曲'}）。請用你的風格寫 1-2 句推歌感想，順便叫對方點試聽按鈕聽聽看！`,
    fallbackReview
  )

  return {
    id: uid('art'),
    kind: 'music',
    hobbyId: 'hobby_music',
    title: `〈${title}〉`,
    subtitle: `${artist}${album ? ` · ${album}` : ''}`,
    summary: `類型：${picked.primaryGenreName || 'J-Pop / Anime'} · 支援直接在卡片內試聽 30 秒原曲！`,
    fishReview,
    imageUrl: cover,
    sourceUrl: picked.trackViewUrl,
    audioPreviewUrl: picked.previewUrl,
    badge: '🎵 30 秒原曲試聽',
    createdAt: Date.now(),
  }
}

/**
 * Bonus: Offline / Original 8-bit Web Audio Melody Synth (Aibo composes a cute melody!)
 */
export function playAiboChiptuneMelody(): void {
  if (typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return

  const ctx = new AudioCtx()
  // Cute pentatonic anime melody frequencies (Hz)
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
  const notes = [0, 2, 3, 4, 3, 2, 1, 2, 3, 5, 4, 3, 2, 0]
  const now = ctx.currentTime

  notes.forEach((step, idx) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = idx % 3 === 0 ? 'triangle' : 'sine'
    const freq = scale[(step + Math.floor(Math.random() * 2)) % scale.length]
    osc.frequency.setValueAtTime(freq, now + idx * 0.16)
    gain.gain.setValueAtTime(0.001, now + idx * 0.16)
    gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.16 + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.15)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + idx * 0.16)
    osc.stop(now + idx * 0.16 + 0.16)
  })

  window.setTimeout(() => {
    void ctx.close()
  }, notes.length * 165 + 300)
}

/**
 * 4. Real Autonomous Artwork Studio (Safe SVG Painting Generator — AI + Rich Procedural)
 */
export function sanitizeSvgMarkup(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i)
  if (!match) return null

  // Pre-strip obviously dangerous tags/schemes even before DOMPurify or in non-DOM test runtimes
  const preCleaned = match[0]
    .replace(/<(script|foreignObject|iframe|object|embed|use|set|animate|animateTransform|animateMotion)\b[\s\S]*?(?:\/>|<\/\1>)/gi, '')
    .replace(/\son[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/data\s*:\s*(?:text\/html|image\/svg)/gi, '')

  let sanitized = preCleaned
  if (typeof window !== 'undefined' && DOMPurify.isSupported) {
    sanitized = DOMPurify.sanitize(preCleaned, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        'script',
        'foreignObject',
        'iframe',
        'object',
        'embed',
        'use',
        'set',
        'animate',
        'animateTransform',
        'animateMotion',
      ],
      FORBID_ATTR: ['xlink:href', 'href'],
    })
  }

  const trimmed = sanitized.trim()
  if (!trimmed.toLowerCase().startsWith('<svg') || !trimmed.toLowerCase().includes('</svg>')) {
    return null
  }
  return trimmed
}

interface ProceduralArtPreset {
  title: string
  subtitle: string
  review: string
  buildSvg: (seed: number) => string
}

const PROCEDURAL_ART_PRESETS: ProceduralArtPreset[] = [
  {
    title: '《深夜白飯星海大肥魚》',
    subtitle: 'Aibo 手繪向量插畫 · 星空水彩風',
    review: '畫了一隻在星空海裡抱著熱騰騰白飯碗漂浮的本鯨！才沒有把自己畫得太圓喔 🎨✨',
    buildSvg: (seed) => {
      const starShift = (seed % 25) - 12
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
  <defs>
    <linearGradient id="bg_${seed}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f204b"/>
      <stop offset="55%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
  </defs>
  <rect width="320" height="200" rx="18" fill="url(#bg_${seed})"/>
  <circle cx="${265 + starShift}" cy="42" r="24" fill="#fef08a" opacity="0.92"/>
  <circle cx="${255 + starShift}" cy="36" r="20" fill="#173475"/>
  <circle cx="48" cy="34" r="2.2" fill="#fff"/>
  <circle cx="96" cy="24" r="1.8" fill="#fde68a"/>
  <circle cx="152" cy="40" r="2.5" fill="#fff"/>
  <circle cx="204" cy="26" r="2" fill="#bae6fd"/>
  <path d="M0 158 Q80 142 160 158 T320 158 L320 200 L0 200 Z" fill="#0ea5e9" opacity="0.45"/>
  <ellipse cx="145" cy="118" rx="68" ry="44" fill="#60a5fa"/>
  <ellipse cx="145" cy="134" rx="54" ry="24" fill="#eff6ff"/>
  <path d="M206 116 Q234 90 242 104 Q226 118 242 132 Q232 146 206 122 Z" fill="#3b82f6"/>
  <circle cx="110" cy="108" r="6" fill="#0f172a"/>
  <circle cx="108" cy="106" r="2.2" fill="#fff"/>
  <ellipse cx="96" cy="118" rx="7" ry="4" fill="#f472b6" opacity="0.65"/>
  <path d="M116 120 Q124 127 132 120" stroke="#0f172a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M148 76 Q142 52 130 58 M148 76 Q154 50 166 56" stroke="#bae6fd" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="238" cy="156" rx="34" ry="18" fill="#ffffff"/>
  <path d="M204 156 Q208 184 238 184 Q268 184 272 156 Z" fill="#f59e0b"/>
  <path d="M214 154 Q224 140 238 144 Q252 139 262 154 Z" fill="#ffffff"/>
  <circle cx="232" cy="149" r="1.8" fill="#1e293b"/>
  <circle cx="244" cy="148" r="1.8" fill="#1e293b"/>
</svg>`
    },
  },
  {
    title: '《夕陽水族箱與泡泡旋律》',
    subtitle: 'Aibo 手繪向量插畫 · 橘子汽水黃昏',
    review: '畫了傍晚放空時看到的海面夕陽，泡泡裡面全是音符喔！想掛在房間牆上 🌅🎵',
    buildSvg: (seed) => {
      const sunY = 82 + (seed % 14)
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
  <defs>
    <linearGradient id="sun_${seed}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fb7185"/>
      <stop offset="52%" stop-color="#fdba74"/>
      <stop offset="100%" stop-color="#fef08a"/>
    </linearGradient>
  </defs>
  <rect width="320" height="200" rx="18" fill="url(#sun_${seed})"/>
  <circle cx="160" cy="${sunY}" r="42" fill="#fff7ed" opacity="0.88"/>
  <path d="M0 124 Q80 112 160 124 T320 124 L320 200 L0 200 Z" fill="#0284c7" opacity="0.82"/>
  <path d="M0 148 Q90 138 180 150 T320 146 L320 200 L0 200 Z" fill="#0369a1" opacity="0.72"/>
  <circle cx="62" cy="64" r="14" fill="#ffffff" opacity="0.32" stroke="#fff" stroke-width="1.5"/>
  <circle cx="252" cy="52" r="18" fill="#ffffff" opacity="0.28" stroke="#fff" stroke-width="1.5"/>
  <circle cx="222" cy="88" r="9" fill="#ffffff" opacity="0.35"/>
  <ellipse cx="158" cy="144" rx="52" ry="30" fill="#38bdf8"/>
  <ellipse cx="158" cy="154" rx="40" ry="15" fill="#f0f9ff"/>
  <path d="M204 142 Q228 122 232 134 Q220 145 232 156 Q226 166 204 148 Z" fill="#0ea5e9"/>
  <circle cx="132" cy="138" r="4.8" fill="#0f172a"/>
  <circle cx="130.5" cy="136.5" r="1.8" fill="#fff"/>
  <ellipse cx="122" cy="146" rx="5.5" ry="3" fill="#fb7185" opacity="0.7"/>
  <text x="56" y="70" font-size="16" fill="#fff">♪</text>
  <text x="246" y="58" font-size="18" fill="#fff">♫</text>
</svg>`
    },
  },
  {
    title: '《深海布丁與粉紅櫻花祭》',
    subtitle: 'Aibo 手繪向量插畫 · 甜點治癒風',
    review: '超想吃焦糖布丁就乾脆畫了一個比本鯨還大的巨無霸布丁！光看就流口水了 🍮💗',
    buildSvg: (seed) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
  <defs>
    <linearGradient id="pk_${seed}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fdf2f8"/>
      <stop offset="55%" stop-color="#fce7f3"/>
      <stop offset="100%" stop-color="#dbeafe"/>
    </linearGradient>
  </defs>
  <rect width="320" height="200" rx="18" fill="url(#pk_${seed})"/>
  <circle cx="48" cy="40" r="9" fill="#f9a8d4" opacity="0.6"/>
  <circle cx="272" cy="46" r="12" fill="#93c5fd" opacity="0.55"/>
  <circle cx="242" cy="30" r="6" fill="#f472b6" opacity="0.5"/>
  <ellipse cx="160" cy="164" rx="92" ry="18" fill="#ffffff" stroke="#fbcfe8" stroke-width="3"/>
  <path d="M108 156 L124 88 Q160 76 196 88 L212 156 Q160 172 108 156 Z" fill="#fde047"/>
  <path d="M122 92 Q160 72 198 92 Q188 108 174 100 Q160 114 146 100 Q132 108 122 92 Z" fill="#92400e"/>
  <circle cx="160" cy="74" r="11" fill="#ef4444"/>
  <path d="M160 63 Q168 48 178 52" stroke="#15803d" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="144" cy="128" r="4.5" fill="#451a03"/>
  <circle cx="176" cy="128" r="4.5" fill="#451a03"/>
  <path d="M153 136 Q160 142 167 136" stroke="#451a03" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="132" cy="134" rx="6" ry="3.5" fill="#fb7185" opacity="0.6"/>
  <ellipse cx="188" cy="134" rx="6" ry="3.5" fill="#fb7185" opacity="0.6"/>
</svg>`,
  },
  {
    title: '《午夜音遊霓虹主舞台》',
    subtitle: 'Aibo 手繪向量插畫 · 電音賽博風',
    review: '剛打完 EX 曲目靈感爆發，把霓虹軌道跟滿天星光音符畫下來了！這張超帥吧 🎮⚡',
    buildSvg: (seed) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
  <defs>
    <linearGradient id="cy_${seed}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e1b4b"/>
      <stop offset="60%" stop-color="#312e81"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="320" height="200" rx="18" fill="url(#cy_${seed})"/>
  <polygon points="118,54 202,54 282,200 38,200" fill="#1e293b" opacity="0.9"/>
  <line x1="146" y1="54" x2="112" y2="200" stroke="#38bdf8" stroke-width="2" opacity="0.6"/>
  <line x1="174" y1="54" x2="208" y2="200" stroke="#38bdf8" stroke-width="2" opacity="0.6"/>
  <line x1="50" y1="168" x2="270" y2="168" stroke="#f472b6" stroke-width="4"/>
  <rect x="122" y="96" width="34" height="10" rx="5" fill="#38bdf8"/>
  <rect x="164" y="128" width="42" height="10" rx="5" fill="#f472b6"/>
  <rect x="92" y="156" width="48" height="12" rx="6" fill="#fde047"/>
  <text x="160" y="36" text-anchor="middle" font-size="16" font-weight="bold" fill="#7dd3fc">FULL COMBO ★</text>
  <circle cx="52" cy="48" r="14" fill="#38bdf8" opacity="0.22"/>
  <circle cx="268" cy="64" r="18" fill="#f472b6" opacity="0.22"/>
</svg>`,
  },
]

export async function createRealArtworkArtifact(
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  const seed = Math.floor(Math.random() * 10000)
  const preset = PROCEDURAL_ART_PRESETS[seed % PROCEDURAL_ART_PRESETS.length]

  if (hasActiveApiKey(ctx.settings)) {
    try {
      const prompt = `請為「${ctx.personality.fishName}」親手畫一張可愛的日系插畫 SVG，並嚴格只回傳 JSON：
{
  "title": "《作品名稱》",
  "review": "1句她畫完後的得意或害羞感想（45字內）",
  "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 200'>...</svg>"
}
要求：SVG 必須色彩鮮明、有漸層背景與可愛的藍鯨／白飯／海洋／星空／食物等元素，不含 script 或外部圖片，總字元數在 1800 字元以內。`

      const raw = await generateSingleText({
        settings: ctx.settings,
        personality: ctx.personality,
        vitals: ctx.vitals,
        memories: ctx.memories,
        nicknames: ctx.nicknames,
        systemPrompt: '你是熱愛畫可愛向量塗鴉的二次元繪師大肥魚，請嚴格輸出 JSON。',
        userPrompt: prompt,
      })

      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
      const candidate = fenced ? fenced[1].trim() : raw.trim()
      const s = candidate.indexOf('{')
      const e = candidate.lastIndexOf('}')
      if (s !== -1 && e > s) {
        const parsed = JSON.parse(candidate.slice(s, e + 1)) as Record<string, unknown>
        const safeSvg = typeof parsed.svg === 'string' ? sanitizeSvgMarkup(parsed.svg) : null
        if (safeSvg) {
          return {
            id: uid('art'),
            kind: 'art',
            hobbyId: 'hobby_art',
            title:
              typeof parsed.title === 'string' && parsed.title.trim()
                ? parsed.title.trim().slice(0, 26)
                : '《Aibo 今日即興塗鴉》',
            subtitle: 'AI 親手繪製 SVG 原創插畫',
            summary: '她剛拿起畫筆即興創作的實體向量作品，可隨時下載收藏！',
            fishReview:
              typeof parsed.review === 'string' && parsed.review.trim()
                ? parsed.review.trim().slice(0, 90)
                : '這張可是本鯨親手一筆一畫寫出來的！不准說畫風抽象喔 🎨',
            svgMarkup: safeSvg,
            badge: '🎨 AI 原創畫作',
            createdAt: Date.now(),
          }
        }
      }
    } catch {
      // Fallback cleanly to bespoke procedural SVG studio
    }
  }

  return {
    id: uid('art'),
    kind: 'art',
    hobbyId: 'hobby_art',
    title: preset.title,
    subtitle: preset.subtitle,
    summary: '實體向量塗鴉作品已收入相簿，支援直接下載保存！',
    fishReview: preset.review,
    svgMarkup: preset.buildSvg(seed),
    badge: '🎨 親手塗鴉作品',
    createdAt: Date.now(),
  }
}

export function downloadArtifactSvg(title: string, svgMarkup: string): void {
  const safeName = title.replace(/[《》\s/\\:*?"<>|]/g, '') || 'aibo-art'
  const filename = `${safeName}-${Date.now().toString().slice(-4)}.svg`
  void exportNativeOrWebTextFile(filename, svgMarkup, 'image/svg+xml;charset=utf-8', true)
}

/**
 * 5. Fish Solo Arcade Game Result (Real score for the user to beat!)
 */
export function createFishSoloGameArtifact(prevFishBest: number, callsign = '你'): HobbyArtifact {
  const safeCall = callsign.trim() || '你'
  const score = 165 + Math.floor(Math.random() * 195) // 165 ~ 359
  const isNewRecord = score > prevFishBest
  return {
    id: uid('art'),
    kind: 'game',
    hobbyId: 'hobby_gaming',
    title: `深海接白飯大挑戰：${score} 分`,
    subtitle: isNewRecord ? '🏆 刷新大肥魚個人最高紀錄！' : '🎮 大肥魚自主特訓戰績',
    summary: `本鯨剛剛自己開了一局 30 秒接白飯音遊，成功閃過體重計拿下 ${score} 分！`,
    fishReview: isNewRecord
      ? `哼哼～本鯨剛剛衝出 ${score} 分新紀錄！${safeCall}敢不敢點「跟她一起玩」來挑戰我？🎮🔥`
      : `剛熱身打了一局 ${score} 分，差一點就破紀錄了！${safeCall}快來跟本鯨 PK 一把！`,
    badge: `🎮 ${score} 分`,
    score,
    createdAt: Date.now(),
  }
}

export function mapHobbyToArtifactKind(hobby?: FishHobby): ArtifactKind {
  if (!hobby) return 'wiki'
  switch (hobby.category) {
    case 'anime':
      return 'anime'
    case 'music':
      return 'music'
    case 'art':
      return 'art'
    case 'gaming':
      return 'game'
    case 'reading':
    case 'cooking':
    default:
      return 'wiki'
  }
}

const COOKING_GOURMET_TOPICS = [
  '明太子',
  '溫泉蛋',
  '滷肉飯',
  '玉子燒',
  '茶碗蒸',
  '鮭魚飯糰',
  '親子丼',
  '日式拉麵',
  '鯛魚燒',
  '焦糖布丁',
]

/**
 * Real topic-specific web study for custom hobbies (or cooking hobby) using Wikipedia API!
 */
export async function fetchRealTopicHobbyArtifact(
  hobby: FishHobby,
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  const query =
    hobby.category === 'cooking'
      ? COOKING_GOURMET_TOPICS[Math.floor(Math.random() * COOKING_GOURMET_TOPICS.length)]
      : hobby.name.trim()

  const isLatin = /^[a-zA-Z0-9\s,.:?_-]+$/.test(query)
  const domain = isLatin ? 'en.wikipedia.org' : 'zh.wikipedia.org'

  try {
    const searchRes = await fetchJsonWithTimeout<{
      query?: { search?: Array<{ title: string; snippet: string }> }
    }>(
      `https://${domain}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query
      )}&srlimit=4&format=json&utf8=1&origin=*`,
      7000
    )
    const hits = searchRes?.query?.search ?? []
    if (hits.length > 0) {
      const picked = hits[Math.floor(Math.random() * Math.min(3, hits.length))]
      const extRes = await fetchJsonWithTimeout<{
        query?: {
          pages?: Record<
            string,
            { title?: string; extract?: string; thumbnail?: { source?: string } }
          >
        }
      }>(
        `https://${domain}/w/api.php?action=query&titles=${encodeURIComponent(
          picked.title
        )}&prop=extracts|pageimages&explaintext=1&exchars=420&pithumbsize=320&redirects=1&format=json&origin=*`,
        6500
      )
      const firstPage = extRes?.query?.pages ? Object.values(extRes.query.pages)[0] : undefined
      const resolvedTitle = firstPage?.title || picked.title
      const summary =
        firstPage?.extract?.trim() ||
        picked.snippet.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      const url = `https://${domain}/wiki/${encodeURIComponent(resolvedTitle.replace(/\s+/g, '_'))}`
      const depthHint = hobby.level >= 3 ? '（請以資深同好的達人視角分享獨到觀點！）' : ''
      const fishReview = await writeFishCommentary(
        ctx,
        `你剛為了你的興趣「${hobby.emoji} ${hobby.name}（Lv.${hobby.level}）」主動上網專研了「${resolvedTitle}」，內容摘要：${summary.slice(0, 220)}。${depthHint}用1-2句可愛又帶點得意口吻分享你學到的新心得！`,
        `${hobby.emoji} 剛幫「${hobby.name}」做了功課查到「${resolvedTitle}」！本鯨現在對這塊越來越內行囉，等等聊天考考你 ✨`
      )

      return {
        id: uid('art'),
        kind: 'wiki',
        hobbyId: hobby.id,
        title: resolvedTitle,
        subtitle: `${hobby.emoji} ${hobby.name} · Lv.${hobby.level} 專研筆記`,
        summary: summary.slice(0, 260),
        imageUrl: firstPage?.thumbnail?.source,
        sourceUrl: url,
        fishReview,
        badge: `${hobby.emoji} ${hobby.name}`,
        createdAt: Date.now(),
      }
    }
  } catch {
    // fallback below
  }

  return {
    id: uid('art'),
    kind: 'wiki',
    hobbyId: hobby.id,
    title: `${hobby.name} 靈感筆記`,
    subtitle: `${hobby.emoji} ${hobby.name} · Lv.${hobby.level}`,
    summary: hobby.description || `整理關於「${hobby.name}」的練習重點與下一次想探索的小目標。`,
    fishReview: `${hobby.emoji} 剛專心練了一回合「${hobby.name}」，感覺手感又進步了一點！下次帶你一起看我的成果 ✨`,
    badge: `${hobby.emoji} ${hobby.name}`,
    createdAt: Date.now(),
  }
}

export async function runRealEntertainmentByKind(
  kind: ArtifactKind,
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  switch (kind) {
    case 'anime':
      return fetchRealAnimeArtifact(ctx)
    case 'music':
      return fetchRealMusicArtifact(ctx)
    case 'art':
      return createRealArtworkArtifact(ctx)
    case 'game':
      return createFishSoloGameArtifact(ctx.fishBestGameScore ?? 0, ctx.personality.userCallsign)
    case 'wiki':
    default:
      return fetchRealWikiArtifact(ctx)
  }
}

/**
 * Runs real external exploration specifically tailored to ANY built-in or custom hobby,
 * attributing XP and collection badges directly to that hobby.
 */
export async function runRealEntertainmentForHobby(
  hobby: FishHobby,
  ctx: RealEntertainmentContext
): Promise<HobbyArtifact> {
  if (hobby.category === 'custom' || hobby.isCustom || hobby.category === 'cooking') {
    return fetchRealTopicHobbyArtifact(hobby, ctx)
  }
  const kind = mapHobbyToArtifactKind(hobby)
  const art = await runRealEntertainmentByKind(kind, ctx)
  return {
    ...art,
    hobbyId: hobby.id,
  }
}
