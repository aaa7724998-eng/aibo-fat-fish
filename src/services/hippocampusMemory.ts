import type { AppSettings, MemoryCategory, MemoryItem, MemoryTier } from '../types/fish'
import { cosineSimilarity, embedText, getAvailableEmbeddingProvider } from './vectorMemory'

export interface HippocampusRecallHit {
  memory: MemoryItem
  matchPct: number
}

export interface HippocampusRecallResult {
  coreMemories: MemoryItem[]
  recalledMemories: MemoryItem[]
  recalledHits: HippocampusRecallHit[]
  recalledIds: string[]
  usedVectors: boolean
}

export function inferDefaultImportance(
  category: MemoryCategory,
  source: 'auto' | 'tool' | 'manual'
): number {
  if (source === 'manual') return 0.95
  switch (category) {
    case 'identity':
      return 0.9
    case 'dislike':
      return 0.86
    case 'preference':
    case 'habit':
      return 0.78
    case 'goal':
      return 0.74
    case 'event':
      return 0.62
    default:
      return 0.72
  }
}

export function inferDefaultMemoryTier(
  category: MemoryCategory,
  source: 'auto' | 'tool' | 'manual',
  existingCoreCount = 0
): MemoryTier {
  if (source === 'manual') return 'core'
  if ((category === 'identity' || category === 'dislike') && existingCoreCount < 12) {
    return 'core'
  }
  if (existingCoreCount < 5) return 'core'
  return 'archival'
}

export function normalizeMemoryItem(m: MemoryItem, index = 0): MemoryItem {
  const importance =
    typeof m.importance === 'number' && Number.isFinite(m.importance)
      ? Math.max(0.1, Math.min(1, m.importance))
      : inferDefaultImportance(m.category, m.source)

  const tier: MemoryTier =
    m.tier === 'core' || m.tier === 'archival'
      ? m.tier
      : m.source === 'manual' || m.category === 'identity' || m.category === 'dislike' || index < 6
        ? 'core'
        : 'archival'

  return {
    ...m,
    tier,
    importance,
    recallCount: typeof m.recallCount === 'number' ? Math.max(0, m.recallCount) : 0,
  }
}

const CJK_FILLER_BIGRAMS = new Set([
  '什麼',
  '怎麼',
  '這個',
  '那個',
  '一下',
  '可以',
  '現在',
  '真的',
  '沒有',
  '不是',
  '就是',
  '覺得',
  '今天',
  '剛剛',
  '已經',
  '東西',
  '我們',
  '你們',
  '自己',
  '時候',
  '這樣',
  '那樣',
  '好像',
  '應該',
  '其實',
  '然後',
  '因為',
  '所以',
  '但是',
  '還是',
  '如果',
  '一個',
  '一點',
  '一些',
  '知道',
  '看看',
  '起來',
  '出來',
  '下去',
  '過了',
  '好的',
  '好嗎',
  '對啊',
  '是啊',
  '多少',
  '好多',
  '如何',
  '效果',
])

/**
 * Extracts informative CJK character bigrams and lowercase Latin/number tokens.
 */
function extractTokens(text: string): Set<string> {
  const clean = text.toLowerCase().trim()
  const tokens = new Set<string>()
  if (!clean) return tokens

  const latinMatches = clean.match(/[a-z0-9]{2,}/g)
  if (latinMatches) {
    for (const w of latinMatches) tokens.add(w)
  }

  const cjkRuns = clean.match(/[\u4e00-\u9fff]+/g)
  if (cjkRuns) {
    for (const run of cjkRuns) {
      if (run.length === 1) {
        tokens.add(run)
      } else {
        for (let i = 0; i < run.length - 1; i++) {
          const bg = run.slice(i, i + 2)
          if (!CJK_FILLER_BIGRAMS.has(bg)) {
            tokens.add(bg)
          }
        }
      }
    }
  }

  return tokens
}

/**
 * Computes lexical + CJK bigram similarity in [0, 1].
 * Uses an overlap-weighted coefficient so short specific queries (e.g. "北港有什麼好吃的"
 * or "放假要幹嘛") match longer memories cleanly while unrelated queries score 0.
 */
export function computeLexicalSimilarity(query: string, content: string): number {
  const qTokens = extractTokens(query)
  const cTokens = extractTokens(content)
  if (qTokens.size === 0 || cTokens.size === 0) return 0

  let overlap = 0
  for (const t of qTokens) {
    if (cTokens.has(t)) overlap++
  }
  if (overlap === 0) return 0

  const minSize = Math.min(qTokens.size, cTokens.size)
  const overlapCoeff = overlap / Math.max(1, minSize)
  const diceCoeff = (2 * overlap) / Math.max(1, qTokens.size + cTokens.size)
  return Math.min(1, overlapCoeff * 0.72 + diceCoeff * 0.28)
}

function recencyScore(timestampMs: number, nowMs: number): number {
  const ageDays = Math.max(0, (nowMs - timestampMs) / 86_400_000)
  return Math.exp(-ageDays / 30)
}

/**
 * Hippocampus hybrid memory retrieval:
 * - Always keeps high-priority 'core' memories active (up to coreLimit).
 * - Semantically awakens ONLY genuinely relevant 'archival' memories using a strict
 *   pure-relevance gate (256-dim cosine similarity and/or lexical overlap) before
 *   ranking by salience + recency.
 */
export async function recallMemoriesForTurn(
  rawMemories: MemoryItem[],
  queryText: string,
  settings: AppSettings,
  options?: {
    coreLimit?: number
    recalledLimit?: number
    nowMs?: number
    skipRemoteEmbedding?: boolean
  }
): Promise<HippocampusRecallResult> {
  if (!rawMemories || rawMemories.length === 0) {
    return {
      coreMemories: [],
      recalledMemories: [],
      recalledHits: [],
      recalledIds: [],
      usedVectors: false,
    }
  }

  const nowMs = options?.nowMs ?? Date.now()
  const coreLimit = options?.coreLimit ?? 10
  const recalledLimit = options?.recalledLimit ?? 8
  const normalized = rawMemories.map((m, idx) => normalizeMemoryItem(m, idx))

  const allCore = normalized
    .filter((m) => m.tier === 'core')
    .sort((a, b) => {
      const scoreA = (a.importance ?? 0.7) + Math.min(0.25, (a.recallCount ?? 0) * 0.04)
      const scoreB = (b.importance ?? 0.7) + Math.min(0.25, (b.recallCount ?? 0) * 0.04)
      return scoreB - scoreA || b.updatedAt - a.updatedAt
    })

  const coreMemories = allCore.slice(0, coreLimit)
  const coreIds = new Set(coreMemories.map((m) => m.id))
  const archivalCandidates = normalized.filter((m) => !coreIds.has(m.id))

  if (archivalCandidates.length === 0 || queryText.trim().length < 2) {
    return {
      coreMemories,
      recalledMemories: [],
      recalledHits: [],
      recalledIds: [],
      usedVectors: false,
    }
  }

  const hasAnyEmbeddings = archivalCandidates.some(
    (m) => Array.isArray(m.embedding) && m.embedding.length > 0
  )

  let queryVector: number[] | null = null
  let queryModel = ''
  if (
    !options?.skipRemoteEmbedding &&
    hasAnyEmbeddings &&
    queryText.trim().length >= 2 &&
    getAvailableEmbeddingProvider(settings)
  ) {
    const emb = await embedText(queryText, settings, 'query', 2200)
    if (emb?.vector) {
      queryVector = emb.vector
      queryModel = emb.model
    }
  }

  // Compute query-wide background baseline across all vectorized memories (core + archival)
  // so anisotropic models like gemini-embedding-001 (where unrelated texts cluster around 0.63-0.72)
  // only wake archival memories that genuinely stand out above background similarity.
  const allVectorCosines: number[] = []
  if (queryVector) {
    for (const m of normalized) {
      if (m.embedding && m.embedding.length === queryVector.length) {
        allVectorCosines.push(Math.max(0, cosineSimilarity(queryVector, m.embedding)))
      }
    }
  }
  const avgCosBaseline =
    allVectorCosines.length >= 3
      ? allVectorCosines.reduce((sum, v) => sum + v, 0) / allVectorCosines.length
      : null

  const scored = archivalCandidates.map((m) => {
    const lexical = computeLexicalSimilarity(queryText, m.content)
    const imp = m.importance ?? 0.7
    const rec = recencyScore(m.lastRecalledAt ?? m.updatedAt, nowMs)
    const recallBoost = Math.min(0.1, (m.recallCount ?? 0) * 0.025)

    const hasComparableVector = Boolean(
      queryVector && m.embedding && m.embedding.length === queryVector.length
    )
    const cos = hasComparableVector
      ? Math.max(0, cosineSimilarity(queryVector!, m.embedding!))
      : 0

    // Gemini embedding models (gemini-embedding-001 / 2) compress unrelated CJK pairs into ~0.63-0.72,
    // while genuinely related pairs score ~0.77-0.92. OpenAI embeddings span a wider range (~0.15-0.75).
    const isOpenAiVec = (m.embeddingModel || queryModel).startsWith('openai:')
    const pureStrong = isOpenAiVec ? 0.58 : 0.81
    const pureStandout = isOpenAiVec ? 0.5 : 0.76
    const hybridCosMin = isOpenAiVec ? 0.42 : 0.7

    let isRelevant = false
    if (hasComparableVector) {
      const standsOutAboveBaseline =
        avgCosBaseline === null ? true : cos >= avgCosBaseline + 0.035
      isRelevant =
        cos >= pureStrong ||
        (cos >= pureStandout && standsOutAboveBaseline) ||
        (cos >= hybridCosMin && lexical >= 0.08) ||
        lexical >= 0.16
    } else {
      isRelevant = lexical >= 0.08
    }

    const score = hasComparableVector
      ? cos * 0.62 + lexical * 0.22 + imp * 0.08 + rec * 0.05 + recallBoost
      : lexical * 0.78 + imp * 0.12 + rec * 0.06 + recallBoost

    const matchPct = hasComparableVector
      ? Math.round(Math.min(99, Math.max(cos, lexical) * 100))
      : Math.round(Math.min(99, Math.max(55, lexical * 100)))

    return { item: m, score, lexical, cos, isRelevant, matchPct }
  })

  const hits = scored
    .filter((s) => s.isRelevant)
    .sort((a, b) => b.score - a.score)
    .slice(0, recalledLimit)

  return {
    coreMemories,
    recalledMemories: hits.map((h) => h.item),
    recalledHits: hits.map((h) => ({ memory: h.item, matchPct: h.matchPct })),
    recalledIds: hits.map((h) => h.item.id),
    usedVectors: Boolean(queryVector),
  }
}

/**
 * Biologically reinforces recalled archival memories (incrementing recallCount and
 * naturally promoting frequently awakened archival memories to 'core').
 */
export function reinforceRecalledMemories(
  memories: MemoryItem[],
  recalledIds: string[],
  nowMs = Date.now()
): MemoryItem[] {
  if (recalledIds.length === 0) return memories
  const idSet = new Set(recalledIds)
  return memories.map((raw, idx) => {
    if (!idSet.has(raw.id)) return raw
    const m = normalizeMemoryItem(raw, idx)
    const nextCount = (m.recallCount ?? 0) + 1
    const nextImportance = Number(Math.min(1, (m.importance ?? 0.72) + 0.04).toFixed(2))
    const nextTier: MemoryTier = nextCount >= 3 ? 'core' : (m.tier ?? 'archival')
    return {
      ...m,
      tier: nextTier,
      importance: nextImportance,
      recallCount: nextCount,
      lastRecalledAt: nowMs,
    }
  })
}

export function toggleMemoryTier(memories: MemoryItem[], id: string): MemoryItem[] {
  return memories.map((raw, idx) => {
    if (raw.id !== id) return raw
    const m = normalizeMemoryItem(raw, idx)
    const nextTier: MemoryTier = m.tier === 'core' ? 'archival' : 'core'
    return {
      ...m,
      tier: nextTier,
      // Reset recall counter when manually archiving so promotion requires 3 genuine new recalls
      recallCount: nextTier === 'archival' ? 0 : m.recallCount,
      lastRecalledAt: nextTier === 'archival' ? undefined : m.lastRecalledAt,
      importance:
        nextTier === 'core'
          ? Math.max(0.88, m.importance ?? 0.88)
          : Math.min(0.75, m.importance ?? 0.7),
      updatedAt: Date.now(),
    }
  })
}
