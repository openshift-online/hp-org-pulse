import { describe, it, expect } from 'vitest'

const { buildMetricsDocument, REQUIRED_COLUMNS } = require('../../server/normalize')
const csvProvider = require('../../server/providers/csv')

function rawRow(overrides = {}) {
  return {
    METRIC_ID: 'PCT_ITEMS_WITH_ATTACHED_CASES',
    SCOPE_TYPE: 'project',
    SCOPE_ID: 'RHEL',
    PERIOD_START: '2026-07-01',
    PERIOD_END: '2026-09-30',
    UNIT: 'bugs',
    NUMERATOR: '35',
    DENOMINATOR: '266',
    METRIC_VALUE: '0.131579',
    ...overrides
  }
}

describe('buildMetricsDocument', () => {
  it('normalizes the committed fixture', async () => {
    const raw = await csvProvider.fetchRaw()
    const doc = buildMetricsDocument(raw, { source: 'synthetic', fetchedAt: '2026-12-09T00:00:00.000Z' })

    expect(doc.source).toBe('synthetic')
    expect(doc.fetchedAt).toBe('2026-12-09T00:00:00.000Z')
    expect(doc.dataAsOf).toBe('2026-09-30')
    expect(doc.metrics).toHaveLength(17)

    for (const metric of doc.metrics) {
      expect(metric.metricId).toBe('PCT_ITEMS_WITH_ATTACHED_CASES')
      expect(metric.scopeType).toBe('project')
      expect(metric.unit).toBe('bugs')
      expect(Number.isInteger(metric.numerator)).toBe(true)
      expect(Number.isInteger(metric.denominator)).toBe(true)
      expect(metric.value).toBeCloseTo(metric.numerator / metric.denominator, 6)
    }

    // Sandbox-validation distributions: RHEL ~10-15%, OpenShift Request Tracker ~57%
    const rhel = doc.metrics.filter((m) => m.scopeId === 'RHEL')
    expect(rhel).toHaveLength(7)
    for (const m of rhel) expect(m.value).toBeGreaterThanOrEqual(0.10) && expect(m.value).toBeLessThanOrEqual(0.15)
    const osrt = doc.metrics.filter((m) => m.scopeId === 'OpenShift Request Tracker')
    expect(osrt).toHaveLength(7)
    for (const m of osrt) expect(m.value).toBeGreaterThanOrEqual(0.55) && expect(m.value).toBeLessThanOrEqual(0.59)
    // Short-history project exercising the missing-quarter path
    expect(doc.metrics.filter((m) => m.scopeId === 'Ansible')).toHaveLength(3)
  })

  it('requires a source provenance flag', () => {
    expect(() => buildMetricsDocument({ rows: [rawRow()] }, {}))
      .toThrow(/source provenance flag/)
  })

  it('rejects empty row sets', () => {
    expect(() => buildMetricsDocument({ rows: [] }, { source: 'synthetic' })).toThrow(/No metric rows/)
  })

  it('rejects rows with missing or extra columns', () => {
    const missing = rawRow()
    delete missing.UNIT
    expect(() => buildMetricsDocument({ rows: [missing] }, { source: 'synthetic' }))
      .toThrow(/expected columns/i)

    const extra = rawRow({ EXTRA: 'nope' })
    expect(() => buildMetricsDocument({ rows: [extra] }, { source: 'synthetic' }))
      .toThrow(/expected columns/i)
  })

  it('rejects non-project scope types and non-bug units', () => {
    expect(() => buildMetricsDocument({ rows: [rawRow({ SCOPE_TYPE: 'team' })] }, { source: 'synthetic' }))
      .toThrow(/SCOPE_TYPE/)
    expect(() => buildMetricsDocument({ rows: [rawRow({ UNIT: 'stories' })] }, { source: 'synthetic' }))
      .toThrow(/UNIT/)
  })

  it('rejects malformed dates and inverted periods', () => {
    expect(() => buildMetricsDocument({ rows: [rawRow({ PERIOD_START: '2026/07/01' })] }, { source: 'synthetic' }))
      .toThrow(/PERIOD_START/)
    expect(() => buildMetricsDocument({ rows: [rawRow({ PERIOD_END: '2026-06-30' })] }, { source: 'synthetic' }))
      .toThrow(/before PERIOD_START/)
  })

  it('rejects non-integer counts and zero denominators', () => {
    expect(() => buildMetricsDocument({ rows: [rawRow({ NUMERATOR: '3.5' })] }, { source: 'synthetic' }))
      .toThrow(/NUMERATOR/)
    expect(() => buildMetricsDocument({ rows: [rawRow({ DENOMINATOR: '0' })] }, { source: 'synthetic' }))
      .toThrow(/DENOMINATOR must be greater than zero/)
  })

  it('cross-checks METRIC_VALUE against NUMERATOR/DENOMINATOR', () => {
    expect(() => buildMetricsDocument({ rows: [rawRow({ METRIC_VALUE: '0.9' })] }, { source: 'synthetic' }))
      .toThrow(/does not match NUMERATOR\/DENOMINATOR/)
  })

  it('honors an explicit dataAsOf override', () => {
    const doc = buildMetricsDocument(
      { rows: [rawRow()], dataAsOf: '2026-12-01' },
      { source: 'preprod' }
    )
    expect(doc.dataAsOf).toBe('2026-12-01')
    expect(doc.source).toBe('preprod')
  })
})

describe('csv provider parser', () => {
  it('parses quoted fields with embedded commas and "" escapes', () => {
    const header = REQUIRED_COLUMNS.join(',')
    const text = `${header}\r\nPCT_ITEMS_WITH_ATTACHED_CASES,project,"A, B ""Team""",2026-07-01,2026-09-30,bugs,1,10,0.100000\r\n`
    const rows = csvProvider.parseCsv(text)
    expect(rows).toHaveLength(1)
    expect(rows[0].SCOPE_ID).toBe('A, B "Team"')
    expect(rows[0].NUMERATOR).toBe('1')
  })

  it('rejects a header that does not match the DDL columns', () => {
    expect(() => csvProvider.parseCsv('A,B,C\n1,2,3')).toThrow(/CSV fixture header/)
  })

  it('rejects rows with the wrong field count', () => {
    const header = REQUIRED_COLUMNS.join(',')
    expect(() => csvProvider.parseCsv(`${header}\nonly,three,fields`)).toThrow(/expected 9 fields/)
  })
})
