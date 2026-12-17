import { describe, it, expect } from 'vitest'

/**
 * First end-to-end run of the ENGPROD-10435 rubric against real normalized data:
 * the committed CSV fixture flows through the csv provider and the normalizer,
 * then the evaluator tiers it.
 */

const { getProvider } = require('../../server/providers')
const { buildMetricsDocument } = require('../../server/normalize')
const { evaluateMetric, TIERS, thresholds } = require('../../server/rubric')
const { checkSustainedQuarters } = require('../../server/rubric/sustained-checker')
const { toPercent, quarterOf } = require('../../server/tiering')

const THRESHOLD_KEY = 'pct-items-with-attached-cases'

async function loadFixtureDocument() {
  const raw = await getProvider('csv').fetchRaw()
  return buildMetricsDocument(raw, { source: 'synthetic', fetchedAt: '2026-12-09T00:00:00.000Z' })
}

describe('rubric evaluator over the committed fixture', () => {
  it('evaluates every normalized row without throwing', async () => {
    const doc = await loadFixtureDocument()
    const threshold = thresholds[THRESHOLD_KEY]

    for (const metric of doc.metrics) {
      const result = evaluateMetric(toPercent(metric.value), threshold, {
        history: [],
        currentQuarter: quarterOf(metric.periodStart)
      })
      // All fixture values sit above 5% — the sandbox-validated distributions are
      // honestly in the worst tier. This is plumbing, not a flattering demo.
      expect(result.tier).toBe(TIERS.DOES_NOT_MEET)
    }
  })

  it('evaluates a historical row against its own quarter', async () => {
    const doc = await loadFixtureDocument()
    const rhel = doc.metrics
      .filter((m) => m.scopeId === 'RHEL')
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
    const threshold = thresholds[THRESHOLD_KEY]

    // RHEL 2025-Q1 is the oldest row: pinning its own quarter must make the
    // evaluation meaningful (no wall-clock quarter injected into the history).
    const result = evaluateMetric(toPercent(rhel[0].value), threshold, {
      history: rhel.map((m) => ({ quarter: quarterOf(m.periodStart), value: toPercent(m.value) })),
      currentQuarter: quarterOf(rhel[0].periodStart)
    })
    expect(result.tier).toBe(TIERS.DOES_NOT_MEET)
  })

  it('counts exactly the observed quarters — no wall-clock double-count', async () => {
    const doc = await loadFixtureDocument()
    const rhel = doc.metrics
      .filter((m) => m.scopeId === 'RHEL')
      .map((m) => ({ quarter: quarterOf(m.periodStart), value: toPercent(m.value) }))

    // With the current quarter pinned to the newest observation (2026-Q3), a
    // band covering RHEL's 11-14% range is sustained. The checker returns at
    // the required count; the assertion that matters is the negative case:
    const sustained = checkSustainedQuarters(
      toPercent(0.131579),
      { min: 10, max: 15 },
      rhel,
      3,
      '2026-Q3'
    )
    expect(sustained.isSustained).toBe(true)

    // Two real observations must NOT count as three. With a wall-clock
    // "current" quarter (2026-Q4) the current value would be re-added on top
    // of the 2026-Q3 observation and this would wrongly pass.
    const notSustained = checkSustainedQuarters(
      toPercent(0.131579),
      { min: 10, max: 15 },
      rhel.slice(-2),   // 2026-Q2 and 2026-Q3 only
      3,
      '2026-Q3'
    )
    expect(notSustained.isSustained).toBe(false)
    expect(notSustained.consecutiveQuarters).toBe(2)
  })

  it('downgrades a sub-1% value to Meets without 3 sustained quarters', async () => {
    const threshold = thresholds[THRESHOLD_KEY]
    const result = evaluateMetric(0.5, threshold, {
      history: [{ quarter: '2026-Q2', value: 0.5 }],
      currentQuarter: '2026-Q3'
    })
    expect(result.tier).toBe(TIERS.MEETS)
    expect(result.reason).toMatch(/Not sustained/)
  })

  it('reaches Surpasses with 3 sustained sub-1% quarters', async () => {
    const threshold = thresholds[THRESHOLD_KEY]
    const result = evaluateMetric(0.5, threshold, {
      history: [
        { quarter: '2026-Q1', value: 0.5 },
        { quarter: '2026-Q2', value: 0.4 }
      ],
      currentQuarter: '2026-Q3'
    })
    expect(result.tier).toBe(TIERS.SURPASSES)
  })
})
