import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const sample = async (page: Page) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
}
/** Where everyone sits, measured from you and scaled by the distance from you to Lena: the same in both views even when the phone zooms in. */
const shape = (page: Page) => page.evaluate(() => {
  const at = (g: Element) => { const r = g.querySelector('circle.ball')!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const all = [...document.querySelectorAll('svg.map .dot3d[role=button]')], [mx, my] = at(all.find((g) => g.getAttribute('data-id') === 'me')!)
  const [lx, ly] = at(all.find((g) => g.getAttribute('aria-label')!.startsWith('Lena Berg'))!), unit = Math.hypot(lx - mx, ly - my)
  return all.map((g) => { const [x, y] = at(g); return [(x - mx) / unit, (y - my) / unit] })
})
/** How far the furthest dot moved, in the same units (1 = from you to Lena). */
const moved = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])))

test('everyone is always drawn; the Circles / People switch shows names, keeps positions and the circle card', async ({ page }, info) => {
  await sample(page)
  const map = page.getByRole('group', { name: 'Map of your people' }), person = (name: string) => map.getByRole('button', { name: new RegExp(`^${name}, `) })
  const views = page.getByRole('group', { name: 'Show on the map' })
  await expect(map.getByRole('button', { name: /circle of/ })).toHaveCount(8)
  await expect(map.getByRole('button', { name: /, (Work|Family|Friends|Community|Other)\b/ })).toHaveCount(60) // nobody is hidden in a closed circle
  await expect(person('Milo Harp')).toBeVisible()
  for (const old of ['Open all', 'Close all', 'Close circle']) await expect(button(page, old)).toHaveCount(0)
  await expect(views.getByRole('button', { name: 'Circles' })).toHaveAttribute('aria-pressed', 'true')
  await expect(views.getByRole('button', { name: 'People' })).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.waitForTimeout(1500)
  const named = () => page.locator('svg.map text.name:not(.gone)').count()
  const before = await shape(page), few = await named()

  await views.getByRole('button', { name: 'People' }).click()
  await expect(views.getByRole('button', { name: 'People' })).toHaveAttribute('aria-pressed', 'true')
  await expect(map).toHaveClass(/people/)
  await page.waitForTimeout(1500)
  await expect.poll(named).toBeGreaterThan(few) // everyone's first name where it fits
  await page.screenshot({ path: info.outputPath('people.png') })
  expect(moved(await shape(page), before)).toBeLessThan(.03) // nobody moves between the views

  await views.getByRole('button', { name: 'Circles' }).click()
  await expect(map).not.toHaveClass(/people/)
  await page.waitForTimeout(1500)
  expect(moved(await shape(page), before)).toBeLessThan(.03)

  await map.getByRole('button', { name: /Choir, circle/ }).focus()
  await page.keyboard.press('Enter') // the circle's name opens its card
  const card = page.getByRole('region', { name: 'Choir' })
  await expect(card).toBeVisible()
  await expect(card.getByRole('button', { name: 'Close circle' })).toHaveCount(0)
  await card.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(person('Milo Harp')).toBeVisible()
})

test('a small map shows everyone and has the switch but no Open all button', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await button(page, 'Save').click()
  await button(page, 'People').click(); await button(page, 'Map').click()
  await expect(page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /Olga Test/ })).toBeVisible()
  await expect(button(page, 'Open all')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Show on the map' }).getByRole('button')).toHaveCount(3) // Circles · Projects · People
})
