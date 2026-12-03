/**
 * CORS-safe live web search & real-time news tools for Aibo chat function calling.
 * Works directly inside Android WebView & browser with zero extra API keys.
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    globalThis.clearTimeout(timer)
  }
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
 * Live web knowledge search combining Wikipedia (with rich extract) + DuckDuckGo Instant Answer.
 * Returns a clean text summary ready to return as a tool response to the LLM.
 */
export async function searchWebLive(query: string): Promise<string> {
  const clean = query.trim()
  if (!clean) return '搜尋關鍵字為空，請提供具體想查的主題。'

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
