/**
 * Normalization of raw SDLC metric-family rows into the cached metrics.json document.
 *
 * The input contract mirrors the mart column convention (ENGPROD-10433, drafted from row 24 /
 * HPORGPULSE_DB.MARTS.PCT_ITEMS_WITH_ATTACHED_CASES): rows keyed by the Snowflake column names,
 * as strings. The csv provider produces them by parsing the committed fixture; a future
 * snowflake provider will produce them straight from snowflake-sdk result rows. Normalization is
 * provider-agnostic.
 *
 * The output is the metrics.json cache document: pure normalized data plus provenance. Tiering
 * happens at serve time (server/tiering.js), never in the stored file.
 */

const REQUIRED_COLUMNS = [
  'METRIC_ID',
  'SCOPE_TYPE',
  'SCOPE_ID',
  'PERIOD_START',
  'PERIOD_END',
  'UNIT',
  'NUMERATOR',
  'DENOMINATOR',
  'METRIC_VALUE'
]

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const VALUE_TOLERANCE = 1e-6

/**
 * Round a ratio to 6 decimal places, matching NUMBER(24,6) precision.
 * @param {number} value
 * @returns {number}
 */
function roundTo6(value) {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Validate that a row carries exactly the required mart columns.
 * @param {Object} row
 * @param {number} index
 */
function assertColumns(row, index) {
  const keys = Object.keys(row).sort()
  const expected = [...REQUIRED_COLUMNS].sort()
  if (keys.length !== expected.length || keys.some((key, i) => key !== expected[i])) {
    throw new Error(`Row ${index}: expected columns [${expected.join(', ')}] but got [${keys.join(', ')}]`)
  }
}

/**
 * Parse an integer count column (NUMBER(18,0)).
 * @param {string} rawValue
 * @param {string} column
 * @param {number} index
 * @returns {number}
 */
function parseCount(rawValue, column, index) {
  const value = Number(rawValue)
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Row ${index}: ${column} must be a non-negative integer, got '${rawValue}'`)
  }
  return value
}

/**
 * Build the metrics.json document from raw provider rows.
 *
 * @param {Object} raw - Provider output: { rows: Array<Object>, dataAsOf?: string }
 * @param {Object} options
 * @param {string} options.source - Provenance flag: 'synthetic' | 'preprod' | 'prod'
 * @param {string} [options.fetchedAt] - ISO timestamp of the successful refresh
 * @returns {{ fetchedAt: string|null, source: string, dataAsOf: string, metrics: Array<Object> }}
 */
function buildMetricsDocument(raw, options = {}) {
  const { source, fetchedAt } = options
  if (!source) {
    throw new Error('buildMetricsDocument requires a source provenance flag')
  }
  const rows = Array.isArray(raw && raw.rows) ? raw.rows : null
  if (!rows || rows.length === 0) {
    throw new Error('No metric rows provided')
  }

  const metrics = rows.map((row, index) => {
    assertColumns(row, index)

    if (row.SCOPE_TYPE !== 'project') {
      throw new Error(`Row ${index}: SCOPE_TYPE must be 'project', got '${row.SCOPE_TYPE}'`)
    }
    if (row.UNIT !== 'bugs') {
      throw new Error(`Row ${index}: UNIT must be 'bugs', got '${row.UNIT}'`)
    }
    for (const column of ['PERIOD_START', 'PERIOD_END']) {
      if (!DATE_PATTERN.test(row[column])) {
        throw new Error(`Row ${index}: ${column} must be a YYYY-MM-DD date, got '${row[column]}'`)
      }
    }
    if (row.PERIOD_END < row.PERIOD_START) {
      throw new Error(`Row ${index}: PERIOD_END (${row.PERIOD_END}) is before PERIOD_START (${row.PERIOD_START})`)
    }

    const numerator = parseCount(row.NUMERATOR, 'NUMERATOR', index)
    const denominator = parseCount(row.DENOMINATOR, 'DENOMINATOR', index)
    if (denominator === 0) {
      throw new Error(`Row ${index}: DENOMINATOR must be greater than zero`)
    }

    const statedValue = Number(row.METRIC_VALUE)
    if (!Number.isFinite(statedValue)) {
      throw new Error(`Row ${index}: METRIC_VALUE must be a number, got '${row.METRIC_VALUE}'`)
    }
    const value = roundTo6(numerator / denominator)
    // Cross-check the upstream-computed ratio against the row's own METRIC_VALUE —
    // catches fixture typos now and malformed real exports after the Snowflake swap.
    if (Math.abs(value - statedValue) > VALUE_TOLERANCE) {
      throw new Error(
        `Row ${index}: METRIC_VALUE (${row.METRIC_VALUE}) does not match NUMERATOR/DENOMINATOR (${value})`
      )
    }

    return {
      metricId: row.METRIC_ID,
      scopeType: row.SCOPE_TYPE,
      scopeId: row.SCOPE_ID,
      periodStart: row.PERIOD_START,
      periodEnd: row.PERIOD_END,
      unit: row.UNIT,
      value,
      numerator,
      denominator
    }
  })

  let dataAsOf = raw.dataAsOf
  if (!dataAsOf || !DATE_PATTERN.test(dataAsOf)) {
    // Default: the latest period end across all rows — the most recent date the data describes.
    dataAsOf = metrics.reduce((max, m) => (m.periodEnd > max ? m.periodEnd : max), metrics[0].periodEnd)
  }

  return {
    fetchedAt: fetchedAt || null,
    source,
    dataAsOf,
    metrics
  }
}

module.exports = {
  REQUIRED_COLUMNS,
  buildMetricsDocument
}
