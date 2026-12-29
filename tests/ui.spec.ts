import { test, expect } from '@playwright/test'

test('signed-in staff reaches the dashboard and sees the ThoorigAI brand', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/ThoorigAI/)
  await expect(page.locator('body')).toContainText('THOORIGAI')
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/i })).toBeVisible()
})

test('staff can navigate to Students and Reports from the dashboard', async ({ page }) => {
  await page.goto('/students')
  await expect(page.getByRole('heading', { name: 'Students', exact: true })).toBeVisible()
  await page.goto('/reports')
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /Download CSV/i })).toBeVisible()
})

test.describe('sign-up on a short laptop screen', () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1366, height: 480 } })

  test('the end of the form can be scrolled to', async ({ page }) => {
    await page.route('**/api/auth/verify-invite**', (route) => route.fulfill({ json: { valid: true, role: 'staff' } }))
    await page.goto('/signup?code=STAFF-0000-TEST')
    await expect(page.getByText('Staff invite')).toBeVisible()
    // The wheel, not scrollIntoView: a script can scroll a locked page that a visitor cannot.
    await page.mouse.move(683, 240)
    await page.mouse.wheel(0, 5000)
    await expect(page.getByRole('button', { name: 'Create account' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeInViewport({ ratio: 1 })
  })
})
