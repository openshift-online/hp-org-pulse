import { describe, it, expect } from 'vitest'

const { enrichWithTiers, toPercent, quarterOf } = require('../../server/tiering')
const { TIERS } = require('../../server/rubric/evaluator')

function row(overrides = {}) {
  return {
    metricId: 'PCT_ITEMS_WITH_ATTACHED_CASES',
    scopeType: 'project',
    scopeId: 'RHEL',
    periodStart: '2026-07-01',
    periodEnd: '2026-09-30',
    unit: 'bugs',
    value: 0.12,
    numerator: 30,
    denominator: 250,
    ...overrides
  }
}

function doc(metrics) {
  return { fetchedAt: '2026-12-09T00:00:00.000Z', source: 'synthetic', dataAsOf: '2026-09-30', metrics }
}

describe('unit helpers', () => {
  it('converts ratios to 2dp percent without floating-point noise', () => {
    expect(toPercent(0.05)).toBe(5)          // 0.05 * 100 === 5.000000000000001 raw
    expect(toPercent(0.03)).toBe(3)          // 0.03 * 100 === 3.0000000000000004 raw
    expect(toPercent(0.01)).toBe(1)
    expect(toPercent(0.120332)).toBe(12.03)
  })

  it('derives quarter labels from period starts', () => {
    expect(quarterOf('2026-01-01')).toBe('2026-Q1')
    expect(quarterOf('2026-07-01')).toBe('2026-Q3')
    expect(quarterOf('2025-10-01')).toBe('2025-Q4')
  })
})

describe('enrichWithTiers', () => {
  it('marks a ~12% row as Does Not Meet Expectations', () => {
    const enriched = enrichWithTiers(doc([row()]))
    expect(enriched.metrics[0].tier).toBe(TIERS.DOES_NOT_MEET)
    expect(enriched.metrics[0].tierReason).toBeDefined()
  })

  it('tiers exact band boundaries per the rubric', () => {
    const enriched = enrichWithTiers(doc([
      row({ value: 0.05, numerator: 5, denominator: 100 }),   // exactly 5% → Meets Some
      row({ value: 0.03, numerator: 3, denominator: 100 }),   // exactly 3% → Meets Some
      row({ value: 0.01, numerator: 1, denominator: 100 }),   // exactly 1% → Meets
      row({ value: 0.06, numerator: 6, denominator: 100 })    // above 5% → Does Not Meet
    ]))
    const tiers = enriched.metrics.map((m) => m.tier)
    expect(tiers).toEqual([
      TIERS.MEETS_SOME,
      TIERS.MEETS_SOME,
      TIERS.MEETS,
      TIERS.DOES_NOT_MEET
    ])
  })

  it('does not emit spurious multi-band warnings on Surpasses values', () => {
    const enriched = enrichWithTiers(doc([row({ value: 0.005, numerator: 5, denominator: 1000 })]))
    expect(enriched.metrics[0].tierWarnings).toBeUndefined()
  })

  it('upgrades to Surpasses only when the sub-1% level is sustained for 3 quarters', () => {
    const quarters = [
      { periodStart: '2026-01-01', periodEnd: '2026-03-31' },
      { periodStart: '2026-04-01', periodEnd: '2026-06-30' },
      { periodStart: '2026-07-01', periodEnd: '2026-09-30' }
    ]
    const sustained = enrichWithTiers(doc(quarters.map((q, i) => row({
      ...q,
      value: 0.005,
      numerator: 5,
      denominator: 1000 + i
    }))))
    expect(sustained.metrics[2].tier).toBe(TIERS.SURPASSES)

    // Only two observed quarters: not sustained, downgraded to Meets with a reason
    const notSustained = enrichWithTiers(doc(quarters.slice(1).map((q, i) => row({
      ...q,
      value: 0.005,
      numerator: 5,
      denominator: 1000 + i
    }))))
    expect(notSustained.metrics[1].tier).toBe(TIERS.MEETS)
    expect(notSustained.metrics[1].tierReason).toMatch(/Not sustained/)
  })

  it('evaluates each row against its own quarter, not the wall clock', () => {
    // Newest row is 2026-Q3; evaluating it must not double-count against a
    // wall-clock 2026-Q4 (the pre-passthrough bug).
    const history = enrichWithTiers(doc([
      row({ periodStart: '2025-07-01', periodEnd: '2025-09-30' }),
      row({ periodStart: '2025-10-01', periodEnd: '2025-12-31' }),
      row({ periodStart: '2026-01-01', periodEnd: '2026-03-31' }),
      row()
    ]))
    // 12% values: every row Does Not Meet regardless of quarter
    for (const metric of history.metrics) {
      expect(metric.tier).toBe(TIERS.DOES_NOT_MEET)
    }
  })

  it('marks unknown metric ids as not yet instrumented', () => {
    const enriched = enrichWithTiers(doc([row({ metricId: 'SOME_FUTURE_METRIC' })]))
    expect(enriched.metrics[0].tier).toBe(TIERS.NOT_INSTRUMENTED)
  })

  it('leaves malformed documents untouched', () => {
    expect(enrichWithTiers(null)).toBeNull()
    expect(enrichWithTiers({})).toEqual({})
  })
})
