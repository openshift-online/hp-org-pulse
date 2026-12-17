const { test, expect } = require('@playwright/test')
const { setupErrorTracking, logCapturedErrors } = require('./helpers')

test.describe('Agentic Risk Assessment Module @hp-automation', () => {
  test.beforeEach(async ({ page }) => setupErrorTracking(page))
  test.afterEach(async ({ page }, testInfo) => logCapturedErrors(page, testInfo))

  test('shows Chai risk assessment shares grouped by repository', async ({ page }) => {
    await page.goto('/#/hp-automation/risk')
    await page.waitForLoadState('networkidle')

    const view = page.getByTestId('risk-assessment')
    await expect(view.getByRole('heading', { name: 'Agentic Risk Assessment', exact: true })).toBeVisible()

    const summary = view.getByTestId('risk-summary')
    await expect(summary.getByText('Assessed PRs', { exact: true })).toBeVisible()
    await expect(summary.getByText('Low', { exact: true })).toBeVisible()
    await expect(summary.getByText('Moderate', { exact: true })).toBeVisible()
    await expect(summary.getByText('Critical', { exact: true })).toBeVisible()

    // Fixture rows, most assessed PRs first.
    const rows = view.getByTestId('risk-repo-row')
    await expect(rows).toHaveCount(8)
    await expect(rows.first()).toContainText('openshift/hypershift')
    await expect(rows.first()).toContainText('78')
    await expect(rows.first()).toContainText('54%')
    await expect(rows.filter({ hasText: 'openshift/oc-mirror' }).getByRole('link', { name: '3', exact: true })).toBeVisible()
    await expect(rows.filter({ hasText: 'openshift-eng/hp-weekly-status' }).getByRole('link', { name: '24', exact: true })).toBeVisible()
    await expect(rows.filter({ hasText: 'openshift/cluster-baremetal-operator' }).getByRole('link', { name: '6', exact: true })).toBeVisible()
    await expect(rows.last()).toContainText('No assessed PRs')
    const totals = view.getByTestId('risk-totals-row')
    await expect(totals).toContainText('All repositories')
    await expect(totals.getByRole('cell', { name: '168', exact: true })).toBeVisible()

    expect(page.errors).toHaveLength(0)
  })
})
