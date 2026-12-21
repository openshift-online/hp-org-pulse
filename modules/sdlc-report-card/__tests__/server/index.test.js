import { describe, it, expect, vi } from 'vitest'

const { createTestContext } = require('../../../../shared/server/module-context')
const registerRoutes = require('../../server/index')

/**
 * Build a context whose storage is an in-memory map, capturing registrations.
 */
function buildHarness() {
  const files = {}
  const registrations = { scopes: null, refresh: null, diagnostics: null, export: null }
  const storage = {
    readFromStorage: async (key) => (Object.prototype.hasOwnProperty.call(files, key) ? files[key] : null),
    writeToStorage: async (key, value) => { files[key] = value }
  }
  const context = createTestContext({
    storage,
    registerScopes: (scopes) => { registrations.scopes = scopes },
    registerRefresh: (id, config) => { registrations.refresh = { id, config } },
    registerDiagnostics: (fn) => { registrations.diagnostics = fn },
    registerExport: (fn) => { registrations.export = fn }
  })

  const router = { get: vi.fn(), post: vi.fn() }
  registerRoutes(router, context)

  const getHandler = (method, path) => {
    const call = router[method].mock.calls.find((c) => c[0] === path)
    if (!call) throw new Error(`no ${method.toUpperCase()} ${path} route registered`)
    return call[call.length - 1]
  }

  const mockRes = () => {
    const res = {}
    res.json = vi.fn(() => res)
    res.status = vi.fn(() => res)
    return res
  }

  return { files, registrations, getHandler, mockRes }
}

describe('server routes', () => {
  it('registers read and write scopes', () => {
    const { registrations } = buildHarness()
    const keys = registrations.scopes.map((s) => s.key)
    expect(keys).toContain('sdlc-report-card:read')
    expect(keys).toContain('sdlc-report-card:write')
  })

  it('registers GET /data and POST /refresh', () => {
    const { getHandler } = buildHarness()
    expect(typeof getHandler('get', '/data')).toBe('function')
    expect(typeof getHandler('post', '/refresh')).toBe('function')
  })

  it('serves the cached document without touching the provider', async () => {
    const { files, getHandler, mockRes } = buildHarness()
    files['sdlc-report-card/metrics.json'] = {
      fetchedAt: '2026-12-09T00:00:00.000Z',
      source: 'preprod',
      dataAsOf: '2026-09-30',
      metrics: [{
        metricId: 'PCT_ITEMS_WITH_ATTACHED_CASES',
        scopeType: 'project',
        scopeId: 'RHEL',
        periodStart: '2026-07-01',
        periodEnd: '2026-09-30',
        unit: 'bugs',
        value: 0.131579,
        numerator: 35,
        denominator: 266
      }]
    }

    const res = mockRes()
    await getHandler('get', '/data')({}, res)
    expect(res.json).toHaveBeenCalledTimes(1)
    const body = res.json.mock.calls[0][0]
    expect(body.source).toBe('preprod')          // cache provenance preserved
    expect(body.metrics).toHaveLength(1)
    expect(body.metrics[0].tier).toBeDefined()    // serve-time enrichment applied
    expect(body.metrics[0].tier).toBe('Does Not Meet Expectations')
  })

  it('auto-refreshes from the committed fixture when the cache is empty', async () => {
    const { files, getHandler, mockRes } = buildHarness()
    const res = mockRes()
    await getHandler('get', '/data')({}, res)

    expect(res.status).not.toHaveBeenCalled()
    const body = res.json.mock.calls[0][0]
    expect(body.source).toBe('synthetic')
    expect(body.dataAsOf).toBe('2026-09-30')
    expect(body.metrics).toHaveLength(17)
    for (const metric of body.metrics) {
      expect(metric.tier).toBeDefined()
    }
    // The refresh pipeline persisted the normalized document via storage
    expect(files['sdlc-report-card/metrics.json'].metrics).toHaveLength(17)
  })

  it('POST /refresh rebuilds and returns the document', async () => {
    const { files, getHandler, mockRes } = buildHarness()
    const res = mockRes()
    await getHandler('post', '/refresh')({}, res)

    expect(res.status).not.toHaveBeenCalled()
    const body = res.json.mock.calls[0][0]
    expect(body.source).toBe('synthetic')
    expect(files['sdlc-report-card/metrics.json'].source).toBe('synthetic')
  })

  it('returns 500 with the provider error on bad SDLC_METRICS_SOURCE', async () => {
    const previous = process.env.SDLC_METRICS_SOURCE
    process.env.SDLC_METRICS_SOURCE = 'bogus'
    try {
      const { getHandler, mockRes } = buildHarness()
      const res = mockRes()
      await getHandler('get', '/data')({}, res)
      expect(res.status).toHaveBeenCalledWith(500)
      expect(res.json.mock.calls[0][0].error).toMatch(/Unknown SDLC_METRICS_SOURCE/)
    } finally {
      if (previous === undefined) delete process.env.SDLC_METRICS_SOURCE
      else process.env.SDLC_METRICS_SOURCE = previous
    }
  })

  it('registers the refresh handler with the scheduler', () => {
    const { registrations } = buildHarness()
    expect(registrations.refresh.id).toBe('refresh')
    expect(typeof registrations.refresh.config.handler).toBe('function')
  })

  it('reports cache state through diagnostics', async () => {
    const { registrations } = buildHarness()
    const empty = await registrations.diagnostics()
    expect(empty.status).toBe('no-data')
    expect(empty.provider).toBe('csv')

    const { registrations: filled, files } = buildHarness()
    files['sdlc-report-card/metrics.json'] = {
      source: 'synthetic', dataAsOf: '2026-09-30', fetchedAt: 'x',
      metrics: [{ metricId: 'PCT_ITEMS_WITH_ATTACHED_CASES' }]
    }
    const report = await filled.diagnostics()
    expect(report.status).toBe('ok')
    expect(report.source).toBe('synthetic')
    expect(report.dataAsOf).toBe('2026-09-30')
    expect(report.rowCount).toBe(1)
  })

  it('registers the export hook', () => {
    const { registrations } = buildHarness()
    expect(typeof registrations.export).toBe('function')
  })
})
