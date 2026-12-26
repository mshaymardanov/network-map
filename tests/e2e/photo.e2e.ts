import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
/** A made-up 900 x 600 picture, drawn in the browser. */
const picture = async (page: Page) => Buffer.from(await page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 600
  const g = c.getContext('2d')!; g.fillStyle = '#c33'; g.fillRect(0, 0, 900, 600); g.fillStyle = '#36c'; g.fillRect(300, 0, 300, 600)
  return c.toDataURL('image/png').split(',')[1]
}), 'base64')

test('add a photo: made small on the device, shown on the form, profile and map, kept in the backup, never sent to Claude', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key', lastBackup: '2099-01-01T00:00:00Z' })))
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) }) // the share sheet can't be driven in a test
  const sent: string[] = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    return route.fulfill({ status: 500, headers: { ...cors, 'content-type': 'application/json', 'x-should-retry': 'false' }, body: '{}' })
  })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await expect(page.getByText('never sent to Claude')).toBeVisible()
  await page.getByLabel('Add a photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: await picture(page) })
  const photo = page.getByRole('group', { name: 'Photo' }).locator('img')
  await expect(photo).toBeVisible()
  const src = (await photo.getAttribute('src'))!
  expect(src).toMatch(/^data:image\/jpeg;base64,/)
  expect(src.length).toBeLessThan(120_000)
  expect(await photo.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([256, 256])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('form.png'), fullPage: true })

  await page.getByLabel('What do people come to them for?').fill('Money things')
  await button(page, 'Suggest skills').click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).not.toContain('base64')

  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Olga Test' })).toBeVisible()
  await expect(page.locator('.profile .face img')).toHaveAttribute('src', src)

  await button(page, 'People').click(); await button(page, 'Map').click()
  const ball = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Olga Test/ })
  await expect(ball.locator('image.photo')).toHaveAttribute('href', src)
  await expect(ball.locator('text')).toHaveText('')
  await page.waitForTimeout(1200)
  await page.screenshot({ path: info.outputPath('map.png') })

  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  const download = page.waitForEvent('download')
  await button(page, 'Save a backup').click()
  const text = await (await (await download).createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString())
  expect(text).toContain(src)

  await button(page, 'Map').click(); await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, /^Olga Test/).click(); await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await button(page, 'Remove photo').click()
  await button(page, 'Save').click()
  await expect(page.locator('.profile .face img')).toHaveCount(0)
  await expect(page.locator('.profile .face')).toHaveText('OT')
})

test('a file that is not a picture gets a plain message', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Add a photo').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(page.getByText('This picture could not be used. Try another one.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Photo' }).locator('img')).toHaveCount(0)
})
