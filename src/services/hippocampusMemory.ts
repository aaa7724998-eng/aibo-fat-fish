import type { AppSettings, MemoryCategory, MemoryItem, MemoryTier } from '../types/fish'
import { cosineSimilarity, embedText, getAvailableEmbeddingProvider } from './vectorMemory'

export interface HippocampusRecallResult {
  coreMemories: MemoryItem[]
  recalledMemories: MemoryItem[]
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

/**
 * Extracts CJK character bigrams and lowercase Latin/number tokens for zero-latency semantic overlap.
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
          tokens.add(run.slice(i, i + 2))
        }
      }
    }
  }

  return tokens
}

/**
 * Computes lexical + CJK bigram similarity in [0, 1].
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

  // Dice-like coefficient slightly favoring matching smaller query against concise memories
  const denom = Math.min(qTokens.size, cTokens.size) + 0.35 * Math.max(qTokens.size, cTokens.size)
  return Math.min(1, overlap / Math.max(1, denom))
}

function recencyScore(timestampMs: number, nowMs: number): number {
  const ageDays = Math.max(0, (nowMs - timestampMs) / 86_400_000)
  return Math.exp(-ageDays / 30)
}

/**
 * Hippocampus hybrid memory retrieval:
 * - Always keeps high-priority 'core' memories active (up to coreLimit).
 * - Semantically awakens relevant 'archival' memories using 256-dim cosine similarity
 *   + CJK bigram lexical overlap + salience + recency.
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
    return { coreMemories: [], recalledMemories: [], recalledIds: [], usedVectors: false }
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

  if (archivalCandidates.length === 0) {
    return {
      coreMemories,
      recalledMemories: [],
      recalledIds: [],
      usedVectors: false,
    }
  }

  const hasAnyEmbeddings = archivalCandidates.some(
    (m) => Array.isArray(m.embedding) && m.embedding.length > 0
  )

  let queryVector: number[] | null = null
  if (
    !options?.skipRemoteEmbedding &&
    hasAnyEmbeddings &&
    queryText.trim().length >= 2 &&
    getAvailableEmbeddingProvider(settings)
  ) {
    const emb = await embedText(queryText, settings, 'query', 2200)
    if (emb?.vector) queryVector = emb.vector
  }

  const scored = archivalCandidates.map((m) => {
    const lexical = computeLexicalSimilarity(queryText, m.content)
    const imp = m.importance ?? 0.7
    const rec = recencyScore(m.lastRecalledAt ?? m.updatedAt, nowMs)
    const recallBoost = Math.min(0.12, (m.recallCount ?? 0) * 0.03)

    let score: number
    if (queryVector && m.embedding && m.embedding.length === queryVector.length) {
      const cos = Math.max(0, cosineSimilarity(queryVector, m.embedding))
      score = cos * 0.58 + lexical * 0.22 + imp * 0.1 + rec * 0.06 + recallBoost
    } else {
      score = lexical * 0.65 + imp * 0.16 + rec * 0.12 + recallBoost
    }

    return { item: m, score, lexical }
  })

  scored.sort((a, b) => b.score - a.score)

  // If total memories are small (<= 18), include top archival memories naturally;
  // otherwise awaken only genuinely relevant ones above threshold
  const threshold = normalized.length <= 18 ? 0.05 : queryVector ? 0.24 : 0.18
  const awakened = scored
    .filter((s) => s.score >= threshold)
    .slice(0, recalledLimit)
    .map((s) => s.item)

  return {
    coreMemories,
    recalledMemories: awakened,
    recalledIds: awakened.map((m) => m.id),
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
      importance: nextTier === 'core' ? Math.max(0.88, m.importance ?? 0.88) : Math.min(0.75, m.importance ?? 0.7),
      updatedAt: Date.now(),
    }
  })
}
