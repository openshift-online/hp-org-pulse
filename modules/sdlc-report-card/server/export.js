/**
 * SDLC Report Card export hook.
 *
 * Exports the cached metrics.json for anonymized test-data bundles. The document
 * contains Jira project names and integer counts only — no PII — so no
 * anonymization is applied.
 */

const PREFIX = 'sdlc-report-card'

module.exports = async function sdlcReportCardExport(addFile, storage) {
  const { readFromStorage } = storage
  const data = await readFromStorage(`${PREFIX}/metrics.json`)
  if (!data) return
  addFile(`${PREFIX}/metrics.json`, data)
}
