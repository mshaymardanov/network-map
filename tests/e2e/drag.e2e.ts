import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })
test.slow() // full maps, settling and several trips to the profile: about 11 s alone, much longer next to other map tests

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const middle = async (page: Page, where: { box: () => Promise<{ x: number; y: number; width: number; height: number } | null> }) => {
  const b = (await where.box())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
const ballOf = (page: Page, name: string) => ({ box: () => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first().locator('circle').last().boundingBox() })
const cloudOf = (page: Page, key: string) => ({ box: () => page.locator(`svg.map circle.hull[data-circle="${key}"]`).boundingBox() })
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await page.mouse.up()
}
async function sample(page: Page) {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await button(page, 'Map').click(); await button(page, 'Later').click()
}
/** Reads someone's circle from their profile, then goes back to the map. */
const circleOf = async (page: Page, name: string) => {
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, new RegExp(`^${name}`)).click()
  const text = await page.locator('.profile p.soft').first().textContent()
  await button(page, 'People').click(); await button(page, 'Map').click()
  await page.waitForTimeout(1800) // everyone settles again
  return text
}

test('drag a person into another circle: moved, with Undo; let go elsewhere and nothing changes', async ({ page }, info) => {
  await sample(page)
  await button(page, 'Open all').click()
  await page.waitForTimeout(1800) // everyone settles

  await drag(page, await middle(page, ballOf(page, 'Milo Harp')), [40, 300]) // empty space: only where they float changes
  await page.waitForTimeout(500)
  await expect(page.getByRole('status').filter({ hasText: 'Moved' })).toHaveCount(0)
  expect(await circleOf(page, 'Milo Harp')).toMatch(/Choir/)

  await drag(page, await middle(page, ballOf(page, 'Milo Harp')), await middle(page, cloudOf(page, 'family')))
  const note = page.getByRole('status').filter({ hasText: 'Moved Milo Harp to Family' })
  await expect(note).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('moved.png') })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('settled.png') })
  await note.getByRole('button', { name: 'Undo' }).click()
  await expect(note).toHaveCount(0) // gone once they are back
  expect(await circleOf(page, 'Milo Harp')).toMatch(/Choir/)

  await drag(page, await middle(page, ballOf(page, 'Milo Harp')), await middle(page, cloudOf(page, 'family')))
  await expect(page.getByRole('status').filter({ hasText: 'Moved Milo Harp to Family' })).toBeVisible()
  expect(await circleOf(page, 'Milo Harp')).toMatch(/Family/)
})

test('drop a person on a closed circle', async ({ page }) => {
  await sample(page)
  await map(page).getByRole('button', { name: /Choir, circle/ }).focus(); await page.keyboard.press('Enter')
  await button(page, 'Close').click()
  await page.waitForTimeout(1800)
  await drag(page, await middle(page, ballOf(page, 'Milo Harp')), await middle(page, ballOf(page, 'Climbing club')))
  await expect(page.getByRole('status').filter({ hasText: 'Moved Milo Harp to Climbing club' })).toBeVisible()
  expect(await circleOf(page, 'Milo Harp')).toMatch(/Climbing club/)
})
