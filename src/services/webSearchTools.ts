import { getActiveModelId, PROVIDERS } from '../config/providers'
import type { AppSettings } from '../types/fish'

/**
 * Live web search & real-time news tools for Aibo chat function calling.
 * - Primary (when Gemini API Key is present): Real Google Search Grounding via Gemini API
 *   so local food, stores, reviews, Taiwan news, and current events work accurately!
 * - Fallback (free/no-key/non-Gemini): CORS-safe Wikipedia + DuckDuckGo Instant Answer.
 */

export interface WebSearchResultItem {
  title: string
  snippet: string
  url: string
  source: string
}

function stripHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeBaseUrl(raw: string, fallback: string): string {
  const clean = (raw || fallback).trim().replace(/\/+$/, '')
  return clean || fallback
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 6500,
  init?: RequestInit
): Promise<T | null> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/**
 * Real Google Search via Gemini Native Google Search Grounding (`{ google_search: {} }`).
 * Finds real local restaurants, reviews, stores, breaking news, and live facts!
 */
async function searchViaGeminiGoogleSearch(
  query: string,
  settings?: AppSettings
): Promise<string | null> {
  const apiKey = settings?.providers.gemini?.apiKey?.trim()
  if (!apiKey) return null

  const baseUrl = normalizeBaseUrl(
    settings?.providers.gemini.baseUrl || '',
    PROVIDERS.gemini.defaultBaseUrl
  )
  const configuredModel = settings ? getActiveModelId(settings, 'gemini') : 'gemini-2.5-flash'
  const candidateModels = Array.from(
    new Set([configuredModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])
  ).filter((m) => !m.toLowerCase().includes('gemma'))

  for (const model of candidateModels) {
    const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`

    const json = await fetchJsonWithTimeout<{
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> }
        groundingMetadata?: {
          webSearchQueries?: string[]
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>
        }
      }>
    }>(endpoint, 11000, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `請使用 Google 搜尋「${query}」，用繁體中文精簡整理最新、具體且實用的重點結果（若是美食／景點請列出實際知名店名與特色；若是新聞／作品請列出最新具體資訊，控制在 280 字以內）。`,
              },
            ],
          },
        ],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.3,
        },
      }),
    })

    const cand = json?.candidates?.[0]
    const parts = cand?.content?.parts ?? []
    const answerText = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text!.trim())
      .filter(Boolean)
      .join('\n')
      .trim()

    if (!answerText) continue

    const chunks = cand?.groundingMetadata?.groundingChunks ?? []
    const sources = chunks
      .map((c) => c.web)
      .filter((w): w is { uri?: string; title?: string } => Boolean(w?.title || w?.uri))
      .slice(0, 4)
      .map((w) => `- ${w.title || '網頁來源'}${w.uri ? ` (${w.uri})` : ''}`)
      .join('\n')

    return `Google 即時搜尋「${query}」結果：\n${answerText}${
      sources ? `\n\n參考來源：\n${sources}` : ''
    }`
  }

  return null
}

async function searchWikipediaAndExtract(query: string): Promise<WebSearchResultItem[]> {
  const clean = query.trim()
  if (!clean) return []
  const isLatin = /^[a-zA-Z0-9\s,.:?_-]+$/.test(clean)
  const domain = isLatin ? 'en.wikipedia.org' : 'zh.wikipedia.org'
  const searchUrl = `https://${domain}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=3&format=json&utf8=1&origin=*`

  const searchJson = await fetchJsonWithTimeout<{
    query?: { search?: Array<{ title: string; snippet: string }> }
  }>(searchUrl, 6000)

  const hits = searchJson?.query?.search ?? []
  if (hits.length === 0) return []

  const results: WebSearchResultItem[] = hits.map((h) => ({
    title: h.title,
    snippet: stripHtml(h.snippet),
    url: `https://${domain}/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
    source: isLatin ? 'Wikipedia' : '維基百科',
  }))

  // Enrich the top hit with a rich plain-text extract
  const topTitle = hits[0].title
  const extractUrl = `https://${domain}/w/api.php?action=query&titles=${encodeURIComponent(
    topTitle
  )}&prop=extracts&explaintext=1&exchars=650&redirects=1&format=json&origin=*`
  const extJson = await fetchJsonWithTimeout<{
    query?: { pages?: Record<string, { extract?: string }> }
  }>(extractUrl, 5000)

  const pages = extJson?.query?.pages
  const firstExtract = pages ? Object.values(pages)[0]?.extract?.trim() : ''
  if (firstExtract) {
    results[0].snippet = firstExtract.slice(0, 650)
  }

  return results
}

async function searchDuckDuckGoInstant(query: string): Promise<WebSearchResultItem[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    query.trim()
  )}&format=json&no_html=1&skip_disambig=1`

  const json = await fetchJsonWithTimeout<{
    Heading?: string
    AbstractText?: string
    AbstractURL?: string
    AbstractSource?: string
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>
  }>(url, 5000)

  if (!json) return []
  const items: WebSearchResultItem[] = []

  if (json.AbstractText?.trim()) {
    items.push({
      title: json.Heading?.trim() || query,
      snippet: json.AbstractText.trim().slice(0, 480),
      url: json.AbstractURL || '',
      source: json.AbstractSource || 'DuckDuckGo',
    })
  }

  if (Array.isArray(json.RelatedTopics)) {
    for (const topic of json.RelatedTopics.slice(0, 2)) {
      if (topic?.Text?.trim()) {
        items.push({
          title: topic.Text.split(' - ')[0]?.slice(0, 48) || query,
          snippet: topic.Text.trim().slice(0, 260),
          url: topic.FirstURL || '',
          source: 'DuckDuckGo',
        })
      }
    }
  }

  return items
}

/**
 * Live web search:
 * 1) Real Google Search Grounding via Gemini API when a Gemini key is configured.
 * 2) Graceful fallback to Wikipedia (with rich extract) + DuckDuckGo Instant Answer.
 */
export async function searchWebLive(query: string, settings?: AppSettings): Promise<string> {
  const clean = query.trim()
  if (!clean) return '搜尋關鍵字為空，請提供具體想查的主題。'

  const googleResult = await searchViaGeminiGoogleSearch(clean, settings)
  if (googleResult) return googleResult

  const [wikiHits, ddgHits] = await Promise.all([
    searchWikipediaAndExtract(clean),
    searchDuckDuckGoInstant(clean),
  ])

  const combined = [...wikiHits, ...ddgHits].slice(0, 4)
  if (combined.length === 0) {
    return `即時上網查了「${clean}」，目前沒有找到直接相符的公開條目，可以換個較短的關鍵字或用既有知識回答。`
  }

  const formatted = combined
    .map(
      (item, idx) =>
        `${idx + 1}. 【${item.title}】（來源：${item.source}）\n${item.snippet}${
          item.url ? `\n連結：${item.url}` : ''
        }`
    )
    .join('\n\n')

  return `即時網路搜尋「${clean}」結果：\n\n${formatted}`
}

/**
 * Fetches live world & tech news headlines (Wikipedia Featured News + Hacker News).
 */
export async function fetchLiveWorldNewsForChat(topic: 'world' | 'tech' = 'world'): Promise<string> {
  const items: string[] = []

  if (topic === 'world') {
    const now = new Date()
    const yyyy = now.getUTCFullYear()
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0')
    const dd = String(now.getUTCDate()).padStart(2, '0')

    const wikiFeed = await fetchJsonWithTimeout<{
      news?: Array<{
        story?: string
        links?: Array<{ titles?: { normalized?: string } }>
      }>
    }>(`https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`, 6500)

    if (wikiFeed?.news?.length) {
      for (const entry of wikiFeed.news.slice(0, 4)) {
        const story = stripHtml(entry.story || '')
        const headline = entry.links?.[0]?.titles?.normalized || ''
        if (story.length > 15) {
          items.push(`• ${headline ? `[${headline}] ` : ''}${story.slice(0, 220)}`)
        }
      }
    }
  }

  if (topic === 'tech' || items.length < 2) {
    const topIds = await fetchJsonWithTimeout<number[]>(
      'https://hacker-news.firebaseio.com/v0/topstories.json',
      5500
    )
    if (topIds?.length) {
      const stories = await Promise.all(
        topIds.slice(0, 5).map((id) =>
          fetchJsonWithTimeout<{ title?: string; score?: number; descendants?: number }>(
            `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
            4000
          )
        )
      )
      for (const s of stories) {
        if (s?.title) {
          items.push(`• [Tech] ${s.title}（熱度 ${s.score ?? 0}，${s.descendants ?? 0} 則討論）`)
        }
      }
    }
  }

  if (items.length === 0) {
    return '目前無法連上即時新聞來源，請稍後再試或改聊其他日常話題。'
  }

  return `今日即時焦點動態（請用你自然的繁體中文口語消化後聊給對方聽）：\n${items.slice(0, 5).join('\n')}`
}
