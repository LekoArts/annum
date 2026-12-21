import { expect, test } from '@playwright/test'
import { openDashboard, posterNames } from './fixtures/dashboard'

test('settings survive a reload and the popover closes on Escape', async ({ page }) => {
	const sync = await openDashboard(page)

	const trigger = page.getByRole('button', { name: 'Dashboard settings' })

	await trigger.click()

	const groupByMonth = page.getByRole('switch', { name: 'Group by month' })
	const screenshotMode = page.getByRole('switch', { name: 'Screenshot mode' })

	await groupByMonth.click()
	await expect(groupByMonth).toHaveAttribute('aria-checked', 'true')
	await expect(page.getByRole('heading', { name: 'June' })).toBeVisible()
	await expect(page.getByRole('heading', { name: 'April' })).toBeVisible()

	await screenshotMode.click()
	// The radio input is visually hidden, so the label is what a user clicks
	await page.getByText('Dark', { exact: true }).click()

	// Screenshot columns are part of the same popover and apply to the grid immediately
	const columns = page.getByRole('spinbutton', { name: 'Columns' })

	await columns.fill('3')
	await expect(columns).toHaveValue('3')
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

	// The column setting has to reach the actual grid, not just the control
	const grid = page.getByRole('main').locator('div.grid').first()

	await expect.poll(() => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(3)

	// Escape closes the popover and hands focus back to its trigger
	await page.keyboard.press('Escape')
	await expect(page.getByRole('dialog', { name: 'Dashboard settings' })).toBeHidden()
	await expect(trigger).toBeFocused()

	const before = await posterNames(page)

	await page.reload()

	await expect.poll(async () => await posterNames(page)).toEqual(before)
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
	await expect(page.getByRole('heading', { name: 'June' })).toBeVisible()

	await trigger.click()
	await expect(page.getByRole('switch', { name: 'Group by month' })).toHaveAttribute('aria-checked', 'true')
	await expect(page.getByRole('switch', { name: 'Screenshot mode' })).toHaveAttribute('aria-checked', 'true')
	await expect(page.getByRole('spinbutton', { name: 'Columns' })).toHaveValue('3')

	// The stored cache is still fresh, so the reload must not spend another sync request
	expect(sync.requests).toHaveLength(1)
})

test('an open popover follows its trigger while the grid scrolls', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 420 })
	await openDashboard(page, { year: 2022, types: 'movies,shows' })

	// One column in screenshot mode makes the two posters taller than the viewport
	await page.getByRole('button', { name: 'Dashboard settings' }).click()
	await page.getByRole('switch', { name: 'Screenshot mode' }).click()
	await page.getByRole('spinbutton', { name: 'Columns' }).fill('1')
	await page.keyboard.press('Escape')

	const trigger = page.getByRole('group', { name: 'Collection controls' }).getByRole('button').first()
	await trigger.click()

	const panel = page.getByRole('dialog', { name: 'Media types' })
	await expect(panel).toBeVisible()

	const gap = async (): Promise<number> => {
		const [t, p] = await Promise.all([trigger.boundingBox(), panel.boundingBox()])
		return p!.y - (t!.y + t!.height)
	}

	await expect.poll(gap).toBeCloseTo(8, 0)

	await page.mouse.move(700, 350)
	await page.mouse.wheel(0, 50)
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
	// The panel follows the trigger instead of freezing where it opened
	await expect.poll(gap).toBeCloseTo(8, 0)

	// Once the trigger scrolls out of view the menu closes instead of floating at the top
	await page.mouse.wheel(0, 200)
	await expect(panel).toBeHidden()
})
