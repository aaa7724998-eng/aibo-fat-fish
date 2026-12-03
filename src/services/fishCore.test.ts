import { describe, expect, it } from 'vitest'
import { DEFAULT_PERSONALITY } from '../config/presets'
import { parseInnerOs } from '../utils/innerOs'
import { estimateTokens } from '../utils/tokens'
import {
  createInitialVitals,
  decayVitals,
  feedTokensAndUpdateVitals,
  getRelationshipStage,
  getWeightStage,
} from './fishEngine'
import { buildFishSystemPrompt } from './promptBuilder'
import { exportMemoriesToMarkdown } from './storage'

describe('fishEngine', () => {
  it('starts slim and gains weight & rice bowls as tokens are consumed', () => {
    const start = createInitialVitals(1_700_000_000_000)
    expect(start.weightKg).toBe(38.0)
    expect(getWeightStage(start.weightKg).label).toBe('苗條小魚苗')

    const fed = feedTokensAndUpdateVitals(start, 2000, {
      manualRiceBowls: 2,
      countTurn: true,
      now: 1_700_000_010_000,
    })

    expect(fed.totalTokensFed).toBe(2000)
    expect(fed.riceBowlsTotal).toBe(7)
    expect(fed.weightKg).toBeGreaterThan(start.weightKg)
    expect(fed.totalTurns).toBe(1)
  })

  it('decays fullness over idle hours', () => {
    const start = createInitialVitals(1_700_000_000_000)
    const later = decayVitals(start, 1_700_000_000_000 + 4 * 3_600_000)
    expect(later.fullness).toBeLessThan(start.fullness)
  })

  it('starts relationship at Lv.1 with zero memories and levels up cleanly', () => {
    const now = Date.now()
    expect(getRelationshipStage(0, 0, now).level).toBe(1)
    expect(getRelationshipStage(12, 20, now - 5 * 86_400_000).level).toBeGreaterThanOrEqual(4)
  })
})

describe('parseInnerOs', () => {
  it('extracts [OS]...[/OS] and spoken reply cleanly', () => {
    const res = parseInnerOs('[OS] 才不會承認我想吃白飯 [/OS]\n哼，這點小事交給本鯨！')
    expect(res.innerOs).toBe('才不會承認我想吃白飯')
    expect(res.spoken).toBe('哼，這點小事交給本鯨！')
    expect(res.hasOpenOs).toBe(false)
  })

  it('handles partial streaming [OS] without leaking raw tags', () => {
    const res = parseInnerOs('[OS] 正在偷偷吐槽中')
    expect(res.innerOs).toBe('正在偷偷吐槽中')
    expect(res.spoken).toBe('')
    expect(res.hasOpenOs).toBe(true)
  })

  it('merges native DeepSeek reasoning_content with [OS]', () => {
    const res = parseInnerOs('[OS] 好想摸魚 [/OS]\n好啦幫你看看', '先分析一下使用者意圖')
    expect(res.innerOs).toContain('先分析一下使用者意圖')
    expect(res.innerOs).toContain('好想摸魚')
    expect(res.spoken).toBe('好啦幫你看看')
  })
})

describe('promptBuilder & storage', () => {
  it('instructs the model to start from zero when memories are empty', () => {
    const prompt = buildFishSystemPrompt({
      personality: DEFAULT_PERSONALITY,
      vitals: createInitialVitals(),
      memories: [],
      nicknames: [],
    })
    expect(prompt).toContain('目前完全空白')
    expect(prompt).toContain('[OS]')
    expect(estimateTokens(prompt)).toBeGreaterThan(100)
  })

  it('exports memories cleanly to MEMORY.md format', () => {
    const md = exportMemoriesToMarkdown(
      'Aibo 大肥魚',
      [
        {
          id: 'm1',
          content: '喜歡半夜寫程式',
          category: 'habit',
          confidence: 1,
          source: 'auto',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
      ['熬夜魚片']
    )
    expect(md).toContain('# Aibo 大肥魚 的魚片觀察小本本')
    expect(md).toContain('熬夜魚片')
    expect(md).toContain('喜歡半夜寫程式')
  })
})

import { computeSleepScore, summarizeSleepForPrompt } from './healthConnect'

describe('healthConnect sleep helpers', () => {
  it('computes high sleep score for healthy 8h bedtime and lower score for 4.5h late night', () => {
    const goodBed = new Date('2026-12-01T23:15:00').getTime()
    const goodScore = computeSleepScore({
      durationMin: 480,
      startTimeMs: goodBed,
      deepMin: 110,
      remMin: 95,
    })
    const lateBed = new Date('2026-12-02T03:00:00').getTime()
    const poorScore = computeSleepScore({
      durationMin: 270,
      startTimeMs: lateBed,
      deepMin: 30,
      remMin: 20,
    })
    expect(goodScore).toBeGreaterThanOrEqual(85)
    expect(poorScore).toBeLessThan(65)
  })

  it('formats latest sleep summary cleanly for system prompt injection', () => {
    const now = Date.now()
    const summary = summarizeSleepForPrompt([
      {
        id: 's1',
        startTimeMs: now - 8 * 3_600_000,
        endTimeMs: now - 30 * 60_000,
        durationMin: 450,
        deepMin: 90,
        remMin: 80,
        lightMin: 280,
        awakeMin: 10,
        source: 'health_connect',
        sourceLabel: '小米運動健康',
        score: 90,
      },
    ])
    expect(summary).toContain('7 小時 30 分')
    expect(summary).toContain('小米運動健康')
    expect(summary).toContain('90/100')
  })
})

import {
  createInitialLifeState,
  getActiveScheduleBlock,
  joinScheduleActivity,
  summarizeLifeForPrompt,
  tickFishLife,
} from './lifeEngine'

describe('lifeEngine autonomous daily schedule', () => {
  it('generates a full-day schedule and activates the current time slot', () => {
    const noon = new Date('2026-12-03T15:10:00')
    const life = createInitialLifeState(DEFAULT_PERSONALITY, noon)
    expect(life.schedule.blocks.length).toBeGreaterThanOrEqual(7)
    const active = getActiveScheduleBlock(life.schedule, noon)
    expect(active).not.toBeNull()
    expect(active?.status).toBe('active')
    expect(life.totalCompletedActivities).toBeGreaterThanOrEqual(3)
    expect(summarizeLifeForPrompt(life, noon)).toContain(active!.title)
  })

  it('auto-executes blocks as time advances and rolls over on a new date', () => {
    const morning = new Date('2026-12-03T09:00:00')
    const initial = createInitialLifeState(DEFAULT_PERSONALITY, morning)
    const evening = new Date('2026-12-03T21:00:00')
    const ticked = tickFishLife(initial, DEFAULT_PERSONALITY, evening)
    expect(ticked.newlyCompleted.length).toBeGreaterThanOrEqual(3)
    expect(ticked.life.logs.length).toBeGreaterThan(initial.logs.length)

    const nextDay = new Date('2026-12-04T10:15:00')
    const rolled = tickFishLife(ticked.life, DEFAULT_PERSONALITY, nextDay)
    expect(rolled.didRollover).toBe(true)
    expect(rolled.life.schedule.dateKey).toBe('2026-12-04')
  })

  it('awards bonus XP when the user joins her active activity', () => {
    const afternoon = new Date('2026-12-03T15:00:00')
    const life = createInitialLifeState(DEFAULT_PERSONALITY, afternoon)
    const active = getActiveScheduleBlock(life.schedule, afternoon)!
    const joined = joinScheduleActivity(life, active.id, afternoon)
    expect(joined.block?.joinedByUser).toBe(true)
    expect(joined.life.logs[0]?.joinedByUser).toBe(true)
  })
})

import { recordRealArtifact, recordUserGameResult } from './lifeEngine'
import { createFishSoloGameArtifact, sanitizeSvgMarkup } from './realEntertainment'

describe('realEntertainment & artifact recording', () => {
  it('sanitizes SVG artwork safely by stripping scripts and inline handlers', () => {
    const dirty =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><circle cx="10" cy="10" r="5" onclick="hack()"/></svg>'
    const clean = sanitizeSvgMarkup(dirty)
    expect(clean).not.toBeNull()
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('onload')
    expect(clean).not.toContain('onclick')
    expect(clean).toContain('<circle')
  })

  it('records real artifacts & user mini-game high scores into life state and prompt summary', () => {
    const now = new Date('2026-12-03T16:00:00')
    const base = createInitialLifeState(DEFAULT_PERSONALITY, now)
    const solo = createFishSoloGameArtifact(base.fishBestGameScore)
    const withSolo = recordRealArtifact(base, solo, now)
    expect(withSolo.life.artifacts.length).toBe(1)

    const played = recordUserGameResult(
      withSolo.life,
      { score: 345, maxCombo: 14, riceCaught: 19 },
      now
    )
    expect(played.isNewRecord).toBe(true)
    expect(played.life.userBestGameScore).toBe(345)
    expect(summarizeLifeForPrompt(played.life, now)).toContain('345 分')
  })
})
