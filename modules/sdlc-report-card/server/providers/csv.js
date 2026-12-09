/**
 * CSV metrics provider (ENGPROD-10573).
 *
 * Reads a committed synthetic fixture that matches the preprod table
 * HPORGPULSE_DB.MARTS.PCT_ITEMS_WITH_ATTACHED_CASES column for column, so a real
 * `SELECT *` export can replace the file later with no other change (ENGPROD-10509
 * adds the snowflake provider behind the same interface).
 *
 * The fixture is SOURCE, not data: it ships with the repo, nothing writes it, and it
 * is read from the module directory with plain fs. This is deliberately a different
 * mechanism from readFromStorage/writeToStorage, which govern the metrics.json OUTPUT
 * (AGENTS.md constraint 2 — the abstractions exist to protect application data on the
 * PVC, which this file is not).
 */

const fs = require('fs')
const path = require('path')
const { REQUIRED_COLUMNS } = require('../normalize')

const FIXTURE_PATH = path.join(__dirname, '..', '..', 'fixtures', 'pct_items_with_attached_cases.csv')

/**
 * Parse CSV text into an array of row objects keyed by the header column names.
 * Handles quoted fields (including embedded commas and "" escapes), since real
 * exports can carry commas inside SCOPE_ID (VARCHAR(1020)).
 *
 * @param {string} text
 * @returns {Array<Object>}
 */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  const pushField = () => { row.push(field); field = '' }
  const pushRow = () => { pushField(); rows.push(row); row = [] }

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
    } else if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      pushField()
    } else if (char === '\n') {
      pushRow()
    } else if (char !== '\r') {
      field += char
    }
  }
  if (field.length > 0 || row.length > 0) {
    pushRow()
  }

  // Drop trailing empty lines
  while (rows.length > 0 && rows[rows.length - 1].every((f) => f === '')) {
    rows.pop()
  }
  if (rows.length === 0) {
    throw new Error('CSV fixture is empty')
  }

  const header = rows[0]
  const expected = [...REQUIRED_COLUMNS].sort()
  const actual = [...header].sort()
  if (actual.length !== expected.length || actual.some((col, i) => col !== expected[i])) {
    throw new Error(`CSV fixture header must be [${REQUIRED_COLUMNS.join(', ')}] but was [${header.join(', ')}]`)
  }

  return rows.slice(1).map((values, index) => {
    if (values.length !== header.length) {
      throw new Error(`CSV row ${index + 1}: expected ${header.length} fields, got ${values.length}`)
    }
    const rowObject = {}
    header.forEach((column, i) => { rowObject[column] = values[i] })
    return rowObject
  })
}

module.exports = {
  id: 'csv',
  /** Provenance flag carried into the payload: this fixture is synthetic. */
  source: 'synthetic',
  description:
    'Committed synthetic CSV matching HPORGPULSE_DB.MARTS.PCT_ITEMS_WITH_ATTACHED_CASES (row 24, preprod DDL)',
  /** Exposed for unit tests. */
  parseCsv,

  /**
   * Fetch raw metric-family rows.
   * @returns {Promise<{rows: Array<Object>}>} rows keyed by the mart column names, as strings
   */
  async fetchRaw() {
    const text = await fs.promises.readFile(FIXTURE_PATH, 'utf8')
    return { rows: parseCsv(text) }
  }
}
