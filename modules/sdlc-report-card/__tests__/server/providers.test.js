import { describe, it, expect } from 'vitest'

const { getProvider } = require('../../server/providers')
const csvProvider = require('../../server/providers/csv')

describe('getProvider', () => {
  it('defaults to the csv provider when no source is configured', () => {
    expect(getProvider(undefined)).toBe(csvProvider)
    expect(getProvider('')).toBe(csvProvider)
    expect(getProvider('csv')).toBe(csvProvider)
  })

  it('gives a clear error for snowflake until ENGPROD-10509 lands', () => {
    expect(() => getProvider('snowflake')).toThrow(/ENGPROD-10509/)
  })

  it('lists valid options for unknown sources', () => {
    expect(() => getProvider('bogus')).toThrow(/Expected 'csv' or 'snowflake'/)
  })
})

describe('csv provider', () => {
  it('exposes the provider contract', () => {
    expect(csvProvider.id).toBe('csv')
    expect(csvProvider.source).toBe('synthetic')
    expect(typeof csvProvider.description).toBe('string')
    expect(typeof csvProvider.fetchRaw).toBe('function')
  })

  it('fetches raw rows keyed by the mart column names', async () => {
    const raw = await csvProvider.fetchRaw()
    expect(Array.isArray(raw.rows)).toBe(true)
    expect(raw.rows).toHaveLength(17)
    for (const row of raw.rows) {
      expect(row.METRIC_ID).toBe('PCT_ITEMS_WITH_ATTACHED_CASES')
      expect(typeof row.METRIC_VALUE).toBe('string')
    }
  })
})
