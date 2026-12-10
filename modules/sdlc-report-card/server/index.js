/**
 * SDLC Report Card server (ENGPROD-10573).
 *
 * Fetch → normalize → cache → serve, with the fetch behind a provider interface
 * selected by SDLC_METRICS_SOURCE (non-secret config):
 *   - 'csv' (default): committed synthetic fixture matching the preprod table
 *     HPORGPULSE_DB.MARTS.PCT_ITEMS_WITH_ATTACHED_CASES column for column
 *   - 'snowflake': ENGPROD-10509, drops in behind the same interface
 *
 * The metrics.json OUTPUT goes through readFromStorage/writeToStorage (AGENTS.md
 * constraint 2). The CSV fixture is SOURCE that ships with the repo and is read
 * from the module directory — a different mechanism on purpose; see
 * server/providers/csv.js.
 */

const { getProvider } = require('./providers')
const { buildMetricsDocument } = require('./normalize')
const { enrichWithTiers } = require('./tiering')

const METRICS_FILE = 'sdlc-report-card/metrics.json'

/**
 * @param {import('express').Router} router
 * @param {import('@shared/server/module-context').ModuleContext} context
 */
module.exports = function registerRoutes(router, context) {
  const { storage: { readFromStorage, writeToStorage }, requireScope, requireAdmin } = context

  context.registerScopes([
    { key: 'sdlc-report-card:read', label: 'SDLC Report Card (Read)', description: 'View SDLC Report Card metrics and tiers', category: 'SDLC Report Card' },
    { key: 'sdlc-report-card:write', label: 'SDLC Report Card (Write)', description: 'Refresh SDLC Report Card metrics', category: 'SDLC Report Card' }
  ])

  let lastError = null

  /**
   * Shared refresh pipeline (provider-agnostic): fetch raw rows from the selected
   * provider, normalize into the metrics.json document, cache it.
   * @returns {Promise<Object>} the normalized document
   */
  async function fetchMetricFamily() {
    const provider = getProvider(process.env.SDLC_METRICS_SOURCE)
    const raw = await provider.fetchRaw()
    const doc = buildMetricsDocument(raw, {
      source: provider.source,
      fetchedAt: new Date().toISOString()
    })
    await writeToStorage(METRICS_FILE, doc)
    lastError = null
    return doc
  }

  /**
   * Serve the cached document, enriching each row with its rubric tier.
   * @param {Object} doc
   * @returns {Object}
   */
  function responseFrom(doc) {
    return enrichWithTiers(doc)
  }

  /**
   * @openapi
   * /api/modules/sdlc-report-card/data:
   *   get:
   *     tags: [SDLC Report Card]
   *     summary: Get SDLC Report Card metrics with rubric tiers and provenance
   *     responses:
   *       200:
   *         description: Normalized quarterly metrics per Jira project, tiered against the SDLC rubric
   */
  router.get('/data', requireScope('sdlc-report-card:read'), async function(req, res) {
    const cached = await readFromStorage(METRICS_FILE)
    if (cached && Array.isArray(cached.metrics)) {
      return res.json(responseFrom(cached))
    }

    try {
      return res.json(responseFrom(await fetchMetricFamily()))
    } catch (err) {
      lastError = err.message
      console.error('[sdlc-report-card] Initial metrics fetch failed:', err)
      return res.status(500).json({ error: err.message })
    }
  })

  /**
   * @openapi
   * /api/modules/sdlc-report-card/refresh:
   *   post:
   *     tags: [SDLC Report Card]
   *     summary: Refresh SDLC Report Card metrics from the configured provider
   *     responses:
   *       200:
   *         description: Refreshed metrics with tiers and provenance
   */
  router.post('/refresh', requireAdmin, requireScope('sdlc-report-card:write'), async function(req, res) {
    try {
      res.json(responseFrom(await fetchMetricFamily()))
    } catch (err) {
      lastError = err.message
      console.error('[sdlc-report-card] Refresh failed:', err)
      res.status(500).json({ error: err.message })
    }
  })

  if (context.registerRefresh) {
    context.registerRefresh('refresh', {
      order: 63,
      timeout: 60000,
      description: 'Refreshes SDLC Report Card metrics from the configured provider (SDLC_METRICS_SOURCE)',
      handler: fetchMetricFamily
    })
  }

  context.registerDiagnostics(async function() {
    const configuredSource = process.env.SDLC_METRICS_SOURCE || 'csv'
    const cached = await readFromStorage(METRICS_FILE)
    const hasMetrics = cached && Array.isArray(cached.metrics) && cached.metrics.length > 0
    return {
      status: lastError ? 'error' : (hasMetrics ? 'ok' : 'no-data'),
      provider: configuredSource,
      source: cached?.source || null,
      dataAsOf: cached?.dataAsOf || null,
      rowCount: cached?.metrics?.length || 0,
      fetchedAt: cached?.fetchedAt || null,
      lastError: lastError || null
    }
  })

  if (context.registerExport) {
    context.registerExport(require('./export'))
  }
}
