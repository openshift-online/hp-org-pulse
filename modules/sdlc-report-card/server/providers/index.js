/**
 * SDLC metrics provider selection.
 *
 * The provider is chosen by SDLC_METRICS_SOURCE (non-secret config, like DEMO_MODE):
 *   - 'csv' (default): the committed synthetic fixture (ENGPROD-10573)
 *   - 'snowflake': direct Snowflake connection (ENGPROD-10509, not yet implemented)
 *
 * Selection happens inside fetchMetricFamily() at refresh time — never at module
 * registration — so a bad value surfaces as a refresh error and a diagnostics red
 * flag rather than a server-startup crash.
 */

const csvProvider = require('./csv')

const PROVIDERS = { csv: csvProvider }

/**
 * Resolve a provider by source name.
 * @param {string|undefined} name - value of SDLC_METRICS_SOURCE; undefined/'' defaults to 'csv'
 * @returns {{ id: string, source: string, description: string, fetchRaw: Function }}
 */
function getProvider(name) {
  const key = name || 'csv'
  if (key === 'snowflake') {
    throw new Error(
      "SDLC_METRICS_SOURCE='snowflake' is not implemented yet (ENGPROD-10509); 'csv' is the only supported source"
    )
  }
  const provider = PROVIDERS[key]
  if (!provider) {
    throw new Error(`Unknown SDLC_METRICS_SOURCE '${key}'. Expected 'csv' or 'snowflake'.`)
  }
  return provider
}

module.exports = { getProvider }
