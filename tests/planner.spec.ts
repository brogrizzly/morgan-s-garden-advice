import { expect, test } from '@playwright/test'

test('planner is linked from the garden site and preserves a planting after offline reload', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('link', { name: 'RootDown', exact: true }).click()
  await expect(page).toHaveURL(/\/garden-planner\/$/)
  await expect(page).toHaveTitle('RootDown')
  await expect(page.getByText('RootDown', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Make room/ })).toBeVisible()
  const manifest = await (await page.request.get('/garden-planner/garden-planner.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'RootDown', short_name: 'RootDown', id: './', start_url: './', scope: './' })
  const species = page.getByLabel('Choose species')
  await species.selectOption({ label: 'Calendula · illustrative' })
  const grid = page.getByRole('group', { name: /Bed drawing/ })
  await grid.focus()
  await page.keyboard.press('Enter')
  const planting = page.getByRole('button', { name: /Edit Calendula/ })
  await expect(planting).toBeVisible()
  await page.reload()
  await expect(planting).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15000 }).toBe(true)
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(new URL(scope).pathname).toBe('/garden-planner/')
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(planting).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await context.setOffline(false)
  }
})
