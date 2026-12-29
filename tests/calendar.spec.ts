import { test, expect } from '@playwright/test'

// The team calendar end to end. The seeded staff session reads it; an admin (second browser context) adds a
// holiday, sees it on the calendar and removes it again. The title is unique so reruns never collide.
test('an admin adds a holiday, finds it on the calendar and removes it', async ({ browser, baseURL }) => {
  const title = `E2E holiday ${Date.now()}`
  const context = await browser.newContext({ baseURL, storageState: 'tests/.auth/admin.json' })
  const admin = await context.newPage()
  try {
    await admin.goto('/calendar?view=agenda&date=2031-03-12')
    await expect(admin.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible()

    await admin.getByRole('button', { name: 'New event' }).click()
    const dialog = admin.getByRole('dialog', { name: 'Add to calendar' })
    await dialog.getByLabel('Name').fill(title)
    await dialog.getByLabel('From').fill('2031-03-12')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(dialog).toBeHidden()

    await expect(admin.getByText(title).first()).toBeVisible()

    await admin.getByRole('button', { name: `Delete ${title}` }).click()
    await admin.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
    await expect(admin.getByText(title)).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('staff read the calendar but cannot change it', async ({ page }) => {
  await page.goto('/calendar')
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible()
  await expect(page.getByRole('grid')).toBeVisible()
  await expect(page.getByRole('button', { name: 'New event' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add event' })).toHaveCount(0)

  const res = await page.request.post('/api/calendar', {
    data: { kind: 'event', title: 'Staff should not add this', startDate: '2031-03-13' },
  })
  expect(res.status()).toBe(403)
})

test('the keyboard moves through the days and the heading follows the month', async ({ page }) => {
  await page.goto('/calendar?date=2031-03-31')
  const heading = page.getByRole('heading', { level: 2, name: 'March 2031' })
  await expect(heading).toBeVisible()
  await page.locator('[data-date="2031-03-31"]').focus()

  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { level: 2, name: 'April 2031' })).toBeVisible()
  await expect(page.locator('[data-date="2031-04-01"]')).toBeFocused()

  await page.keyboard.press('PageDown')
  await expect(page.locator('[data-date="2031-05-01"]')).toBeFocused()

  await page.keyboard.press('Shift+PageUp')
  await expect(page.getByRole('heading', { level: 2, name: 'May 2030' })).toBeVisible()
})

test('a five-week month fits a desktop screen, and the page is the only thing that scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/calendar?date=2031-05-14')
  await expect(page.getByRole('grid')).toBeVisible()

  await expect
    .poll(() => page.locator('#main-content').evaluate((main) => main.scrollHeight - main.clientHeight))
    .toBeLessThanOrEqual(1)

  // Nothing inside the calendar has a scrollbar of its own.
  const scrollers = await page
    .locator('.cal-root')
    .evaluate(
      (root) =>
        [...root.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).length,
    )
  expect(scrollers).toBe(0)
})

test('the week view moves a week at a time and the keyboard follows', async ({ page }) => {
  await page.goto('/calendar?view=week&date=2031-03-12')
  await expect(page.getByRole('heading', { level: 2, name: '10–16 Mar 2031' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Week of 10–16 Mar 2031' })).toBeVisible()

  await page.locator('[data-date="2031-03-12"]').focus()
  await page.keyboard.press('PageDown')
  await expect(page.getByRole('heading', { level: 2, name: '17–23 Mar 2031' })).toBeVisible()
  await expect(page.locator('[data-date="2031-03-19"]')).toBeFocused()

  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(page.getByRole('heading', { level: 2, name: '10–16 Mar 2031' })).toBeVisible()
})

test('the slash key opens the calendar search, which says so when nothing matches', async ({ page }) => {
  await page.goto('/calendar?date=2031-03-12')
  await expect(page.getByRole('grid')).toBeVisible()

  await page.keyboard.press('/')
  const search = page.getByRole('combobox', { name: 'Search the calendar' })
  await expect(search).toBeFocused()
  await search.fill('zzzz nothing like this')
  await expect(page.getByText('Nothing in 2031 matches')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(search).toBeHidden()
  await expect(page.getByRole('button', { name: 'Search the calendar' })).toBeFocused()
})
