import { hasActiveApiKey, PROVIDERS } from '../config/providers'
import type { AppSettings } from '../types/fish'

export const VECTOR_DIMENSIONS = 256

export interface EmbeddingResult {
  vector: number[]
  model: string
}

function normalizeBaseUrl(raw: string, fallback: string): string {
  const clean = (raw || fallback).trim().replace(/\/+$/, '')
  return clean || fallback
}

/**
 * L2-normalizes a vector and rounds to 4 decimals (~1 KB per 256-dim vector).
 */
export function normalizeVector(raw: number[]): number[] {
  let normSq = 0
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i]
    if (Number.isFinite(v)) normSq += v * v
  }
  const norm = Math.sqrt(normSq)
  if (norm === 0) return raw.map(() => 0)
  return raw.map((v) => Math.round((v / norm) * 10_000) / 10_000)
}

/**
 * Exact cosine similarity between two equal-length vectors (-1..1).
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let magA = 0
  let magB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    magA += a[i] * a[i]
    magB += b[i] * b[i]
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB)
  return denom > 0 ? dot / denom : 0
}

/**
 * Resolves an embedding-capable provider (Gemini or OpenAI) if an API key is configured.
 */
export function getAvailableEmbeddingProvider(settings: AppSettings): 'gemini' | 'openai' | null {
  if (!hasActiveApiKey(settings)) return null
  if (settings.activeProvider === 'gemini' && settings.providers.gemini.apiKey.trim()) {
    return 'gemini'
  }
  if (settings.activeProvider === 'openai' && settings.providers.openai.apiKey.trim()) {
    return 'openai'
  }
  if (settings.providers.gemini.apiKey.trim()) return 'gemini'
  if (settings.providers.openai.apiKey.trim()) return 'openai'
  return null
}

async function fetchGeminiEmbedding(
  text: string,
  apiKey: string,
  baseUrl: string,
  taskType: 'query' | 'document',
  signal: AbortSignal
): Promise<EmbeddingResult | null> {
  const models: Array<{ id: string; supportsTaskType: boolean }> = [
    { id: 'gemini-embedding-001', supportsTaskType: true },
    { id: 'gemini-embedding-2', supportsTaskType: false },
  ]
  for (const { id: model, supportsTaskType } of models) {
    try {
      const endpoint = `${baseUrl}/v1beta/models/${model}:embedContent?key=${encodeURIComponent(
        apiKey
      )}`
      const payload: Record<string, unknown> = {
        model: `models/${model}`,
        content: { parts: [{ text }] },
        outputDimensionality: VECTOR_DIMENSIONS,
      }
      if (supportsTaskType) {
        payload.taskType = taskType === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT'
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        if (res.status === 404 || res.status === 400) continue
        return null
      }
      const json = (await res.json()) as { embedding?: { values?: number[] } }
      const values = json?.embedding?.values
      if (Array.isArray(values) && values.length > 0) {
        return {
          vector: normalizeVector(values),
          model: `gemini:${model}`,
        }
      }
    } catch {
      // try fallback model or return null
    }
  }
  return null
}

async function fetchOpenAiEmbedding(
  text: string,
  apiKey: string,
  baseUrl: string,
  signal: AbortSignal
): Promise<EmbeddingResult | null> {
  const model = 'text-embedding-3-small'
  try {
    const res = await fetch(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
      body: JSON.stringify({
        model,
        input: text,
        dimensions: VECTOR_DIMENSIONS,
      }),
    })
    if (!res.ok) return null
    const json = (await res.json()) as { data?: Array<{ embedding?: number[] }> }
    const values = json?.data?.[0]?.embedding
    if (Array.isArray(values) && values.length > 0) {
      return {
        vector: normalizeVector(values),
        model: `openai:${model}`,
      }
    }
    return null
  } catch {
    return null
  }
}

/**
 * Generates a compact 256-dim semantic vector using Gemini or OpenAI embeddings.
 * Gracefully returns null when offline, in demo mode, or on timeout.
 */
export async function embedText(
  text: string,
  settings: AppSettings,
  taskType: 'query' | 'document' = 'document',
  timeoutMs = taskType === 'query' ? 2200 : 7500
): Promise<EmbeddingResult | null> {
  const clean = text.trim().slice(0, 1000)
  if (!clean) return null

  const provider = getAvailableEmbeddingProvider(settings)
  if (!provider) return null

  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs)

  try {
    if (provider === 'gemini') {
      const cfg = settings.providers.gemini
      const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.gemini.defaultBaseUrl)
      return await fetchGeminiEmbedding(
        clean,
        cfg.apiKey.trim(),
        baseUrl,
        taskType,
        controller.signal
      )
    }

    const cfg = settings.providers.openai
    const baseUrl = normalizeBaseUrl(cfg.baseUrl, PROVIDERS.openai.defaultBaseUrl)
    return await fetchOpenAiEmbedding(clean, cfg.apiKey.trim(), baseUrl, controller.signal)
  } finally {
    globalThis.clearTimeout(timer)
  }
}
