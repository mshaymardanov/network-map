import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const sample = async (page: Page) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await button(page, 'Map').click(); await button(page, 'Later').click()
}
const tap = async (page: Page, name: string | RegExp) => {
  const ball = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name }).first()
  await page.waitForTimeout(900)
  const box = (await ball.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

test('several circles open at once; Open all, Close all and Close circle', async ({ page }, info) => {
  await sample(page)
  const map = page.getByRole('group', { name: 'Map of your people' }), person = (name: string) => map.getByRole('button', { name: new RegExp(`^${name}, `) })
  await expect(map.getByRole('button', { name: /circle of/ })).toHaveCount(8)
  await expect(person('Milo Harp')).toHaveCount(0)
  await expect(button(page, 'Close all')).toHaveCount(0)

  await tap(page, /Choir, circle/)
  await button(page, 'Close').click()
  await tap(page, /Family, circle/)
  await button(page, 'Close').click()
  await expect(person('Milo Harp')).toBeVisible() // both stay open
  await expect(person('Leo Hill')).toBeVisible()
  await expect(person('Gus Thorn')).toHaveCount(0)

  await button(page, 'Open all').click()
  await expect(map.getByRole('button', { name: /, (Work|Family|Friends|Community|Other)\b/ })).toHaveCount(60)
  await expect(button(page, 'Open all')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('all.png') })

  await map.getByRole('button', { name: /Choir, circle/ }).focus()
  await page.keyboard.press('Enter') // the circle's name opens its card
  const card = page.getByRole('region', { name: 'Choir' })
  await card.getByRole('button', { name: 'Close circle' }).click()
  await expect(card).toHaveCount(0)
  await expect(person('Milo Harp')).toHaveCount(0)
  await expect(person('Leo Hill')).toBeVisible()
  await expect(button(page, 'Open all')).toBeVisible()

  await button(page, 'Close all').click()
  await expect(person('Leo Hill')).toHaveCount(0)
  await expect(button(page, 'Close all')).toHaveCount(0)
})

test('a small map shows everyone and has no Open all button', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await button(page, 'Save').click()
  await button(page, 'People').click(); await button(page, 'Map').click()
  await expect(page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /Olga Test/ })).toBeVisible()
  await expect(button(page, 'Open all')).toHaveCount(0)
})
