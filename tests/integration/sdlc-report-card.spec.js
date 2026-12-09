const { test, expect } = require('@playwright/test')
const { setupErrorTracking, logCapturedErrors } = require('./helpers')

test.describe('SDLC Report Card Module @sdlc-report-card', () => {
  test.beforeEach(async ({ page }) => setupErrorTracking(page))
  test.afterEach(async ({ page }, testInfo) => logCapturedErrors(page, testInfo))

  test('loads the module view', async ({ page }) => {
    await page.goto('/#/sdlc-report-card/main')
    await page.waitForLoadState('networkidle')

    // The view itself is ENGPROD-10436; here we verify the module mounts and
    // renders its placeholder without errors.
    await expect(page.getByRole('main')).toBeVisible()
    expect(page.errors).toHaveLength(0)
  })

  test('serves tiered, provenance-tagged metrics from the committed fixture', async ({ request }) => {
    const response = await request.get('/api/modules/sdlc-report-card/data')
    expect(response.ok()).toBeTruthy()

    const body = await response.json()

    // Provenance is structural, not verbal: a synthetic number cannot be
    // presented as a live one by accident.
    expect(body.source).toBe('synthetic')
    expect(body.dataAsOf).toBe('2026-09-30')
    expect(body.fetchedAt).toBeTruthy()

    // Deterministic fixture: 17 rows across three projects
    expect(Array.isArray(body.metrics)).toBe(true)
    expect(body.metrics).toHaveLength(17)

    const rowFields = [
      'metricId', 'scopeType', 'scopeId', 'periodStart', 'periodEnd',
      'unit', 'value', 'numerator', 'denominator', 'tier'
    ]
    for (const metric of body.metrics) {
      for (const field of rowFields) {
        expect(metric[field], `${metric.scopeId} ${metric.periodStart}: ${field}`).toBeDefined()
      }
      expect(metric.metricId).toBe('PCT_ITEMS_WITH_ATTACHED_CASES')
      expect(metric.value).toBeCloseTo(metric.numerator / metric.denominator, 6)
    }

    // Distributions mirror the 2026-10-29 sandbox validation
    const rhel = body.metrics.find((m) => m.scopeId === 'RHEL' && m.periodEnd === '2026-09-30')
    expect(rhel.value).toBeGreaterThanOrEqual(0.10)
    expect(rhel.value).toBeLessThanOrEqual(0.15)
    const osrt = body.metrics.find((m) => m.scopeId === 'OpenShift Request Tracker' && m.periodEnd === '2026-09-30')
    expect(osrt.value).toBeGreaterThanOrEqual(0.55)
    expect(osrt.value).toBeLessThanOrEqual(0.59)
  })
})
