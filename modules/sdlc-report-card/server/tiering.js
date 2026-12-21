/**
 * Serve-time tier enrichment for the SDLC Report Card.
 *
 * Takes the pure normalized metrics.json document (the ENGPROD-10433 contract) and
 * returns the same document with a rubric-evaluated tier on each row, so the view
 * (ENGPROD-10436) can render value + tier + provenance without wiring the evaluator
 * itself. Tiers are computed on every GET — they are never baked into the stored
 * file, which stays swappable with a future snowflake provider's output.
 *
 * Thresholds are expressed in 0-100 percent units (matching thresholds.js
 * convention); the 0-1 ratio from metrics.json is converted here, rounded to 2dp
 * to kill floating-point noise at band boundaries (0.05 * 100 === 5.000000000000001).
 */

const { evaluateMetric, TIERS, thresholds } = require('./rubric')

/** Map of metric ids (as they appear in metrics.json) to threshold keys. */
const METRIC_THRESHOLD_KEYS = {
  PCT_ITEMS_WITH_ATTACHED_CASES: 'pct-items-with-attached-cases'
}

/**
 * Convert a 0-1 ratio to a 0-100 percent value rounded to 2 decimal places.
 * @param {number} ratio
 * @returns {number}
 */
function toPercent(ratio) {
  return Math.round(ratio * 10000) / 100
}

/**
 * Derive a YYYY-QN quarter label from a YYYY-MM-DD period start.
 * @param {string} periodStart
 * @returns {string}
 */
function quarterOf(periodStart) {
  const month = Number(periodStart.slice(5, 7))
  return `${periodStart.slice(0, 4)}-Q${Math.ceil(month / 3)}`
}

/**
 * Enrich a metrics.json document with rubric tiers.
 *
 * @param {Object} doc - { fetchedAt, source, dataAsOf, metrics: [...] }
 * @returns {Object} the document with tier/tierReason/tierWarnings on each metric row
 */
function enrichWithTiers(doc) {
  if (!doc || !Array.isArray(doc.metrics)) {
    return doc
  }

  // History per (metricId, scopeId), in percent units — checkSustainedQuarters
  // applies the band to history values, so they must share the threshold's units.
  const histories = {}
  for (const metric of doc.metrics) {
    const key = `${metric.metricId}|${metric.scopeId}`
    if (!histories[key]) histories[key] = []
    histories[key].push({ quarter: quarterOf(metric.periodStart), value: toPercent(metric.value) })
  }

  const metrics = doc.metrics.map((metric) => {
    const thresholdKey = METRIC_THRESHOLD_KEYS[metric.metricId]
    if (!thresholdKey || !thresholds[thresholdKey]) {
      return { ...metric, tier: TIERS.NOT_INSTRUMENTED }
    }

    const currentQuarter = quarterOf(metric.periodStart)
    const result = evaluateMetric(toPercent(metric.value), thresholds[thresholdKey], {
      history: histories[`${metric.metricId}|${metric.scopeId}`] || [],
      currentQuarter
    })

    const enriched = { ...metric, tier: result.tier }
    if (result.reason) enriched.tierReason = result.reason
    if (result.warnings) enriched.tierWarnings = result.warnings
    return enriched
  })

  return { ...doc, metrics }
}

module.exports = {
  METRIC_THRESHOLD_KEYS,
  toPercent,
  quarterOf,
  enrichWithTiers
}
