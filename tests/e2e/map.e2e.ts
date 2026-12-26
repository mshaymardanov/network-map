import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

test.use({ serviceWorkers: 'block' })

const sample = async (page: Page) => {
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await page.getByRole('button', { name: 'Later' }).click()
}
/** Taps where the ball is on screen, like a finger. */
const tap = async (page: Page, name: string | RegExp) => {
  const ball = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name }).first()
  await page.waitForTimeout(900) // people are still floating to their place
  const box = (await ball.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

test('sample map: circles are grouped, the bridge stands out, circle and person open', async ({ page }, info) => {
  await sample(page)
  const map = page.getByRole('group', { name: 'Map of your people' })
  await expect(map.getByRole('button', { name: /circle of/ })).toHaveCount(8)
  await expect(map.getByRole('button', { name: 'Lena Berg, Work' })).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('map.png') })

  await tap(page, /Old office, circle/)
  const card = page.getByRole('region', { name: 'Old office' })
  await expect(card).toContainText('10 people')
  await expect(map.getByRole('button', { name: 'Ben Okafor, Work' })).toBeVisible()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: info.outputPath('circle.png') })

  await tap(page, 'Lena Berg, Work')
  const lena = page.getByRole('region', { name: 'Lena Berg' })
  await expect(lena.locator('.goldline')).toHaveText(/^Your only recorded link between Old office and Harbour project\./)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: info.outputPath('person.png') })
  await lena.getByText('More about Lena').click()
  await page.getByLabel('Relationship').selectOption('friends')
  await expect(map.getByRole('button', { name: 'Lena Berg, Friends' })).toBeVisible()

  await page.getByRole('button', { name: 'Open full page' }).click()
  await expect(page.getByRole('heading', { name: 'Lena Berg' })).toBeVisible()
  await expect(page.locator('.entry').filter({ hasText: 'Spring open day' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'See all projects together' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', 'tel:+358000000000')
  await expect(page.getByRole('link', { name: 'Email', exact: true })).toHaveAttribute('href', 'mailto:lena@example.com')
  await page.getByText('More about Lena').click()
  await expect(page.getByRole('link', { name: /^Phone:/ })).toHaveAttribute('href', 'tel:+358000000000')
  await expect(page.getByRole('link', { name: /^Email:/ })).toHaveAttribute('href', 'mailto:lena@example.com')
  await expect(page.getByRole('link', { name: /LinkedIn/ })).toHaveAttribute('href', 'https://example.com/')
  await page.screenshot({ path: info.outputPath('profile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Anna Lund' }).click()
  await expect(page.getByText('Not in touch for a year or more')).toBeVisible()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Anna Lund' })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add a project' })).toBeVisible()
  await expect(map.getByRole('button', { name: 'Ben Okafor, Work' })).toBeVisible() // everyone stays drawn
  await expect(page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'Circles' })).toHaveAttribute('aria-pressed', 'true')
  await expect(map.locator('.dot3d.faded')).toHaveCount(0)
})

test('legend, dragging and zooming; zooming in switches to People', async ({ page }, info) => {
  await sample(page)
  if (!await page.getByRole('button', { name: 'What you see' }).isVisible()) await page.getByRole('button', { name: 'Menu' }).click() // a narrow screen keeps it in the menu
  await page.getByRole('button', { name: 'What you see' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Links two circles' })).toBeVisible()
  await page.waitForTimeout(600)
  await page.screenshot({ path: info.outputPath('legend.png') })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.waitForTimeout(900)
  const lena = page.getByRole('button', { name: 'Lena Berg, Work' }), before = (await lena.boundingBox())!
  const x = before.x + before.width / 2, y = before.y + before.height / 2
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 30, { steps: 6 })
  await page.waitForTimeout(300)
  const held = (await lena.boundingBox())!
  expect(Math.abs(held.x + held.width / 2 - x - 60)).toBeLessThan(12)
  await page.mouse.up()
  await expect(page.getByRole('region', { name: 'Lena Berg' })).toBeHidden() // a drag is not a tap
  const wide = (await lena.locator('circle.ball').boundingBox())!.width
  const people = page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'People' })
  await expect(people).toHaveAttribute('aria-pressed', 'false')
  if (info.project.name === 'mac') {
    await page.mouse.wheel(0, -300)
    await expect.poll(async () => (await lena.locator('circle.ball').boundingBox())!.width).toBeGreaterThan(wide * 1.1)
    await expect(people).toHaveAttribute('aria-pressed', 'true') // the switch follows the zoom
    await page.mouse.wheel(0, 300)
    await expect(people).toHaveAttribute('aria-pressed', 'false')
  }
})

test('keyboard: open a circle and a person', async ({ page }) => {
  await sample(page)
  const map = page.getByRole('group', { name: 'Map of your people' })
  await map.getByRole('button', { name: /Choir, circle/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Choir' })).toBeVisible()
  await map.getByRole('button', { name: 'Olga Reeve, Community' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Olga Reeve' })).toBeVisible()
})

test('renaming a circle moves everyone in it', async ({ page }) => {
  await sample(page)
  await tap(page, /Choir, circle/)
  page.once('dialog', (d) => d.accept('Singers'))
  await page.getByRole('button', { name: 'Rename circle' }).click()
  await expect(page.getByRole('region', { name: 'Singers' })).toContainText('7 people') // six with Choir as home, and Ned Forge, who is also in it
})

test('a small map shows everyone, also in dark mode', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('')
  await page.getByRole('button', { name: 'Add my first project' }).click()
  await page.getByRole('button', { name: 'Fill it in myself' }).click()
  await page.getByLabel('Project name').fill('Choir trip')
  for (const [i, name] of ['Olga Test', 'Milo Test', 'Vera Test', 'Stan Test'].entries()) {
    if (i) await page.getByRole('button', { name: 'Add a person' }).click()
    await page.getByLabel('Name', { exact: true }).nth(i).fill(name)
    await page.getByLabel('Where you know them from').nth(i).fill(i < 3 ? 'Choir' : '')
  }
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('4 people added from Choir trip')).toBeVisible() // saving goes back to the map
  await expect(page.getByRole('button', { name: /Test, Work/ })).toHaveCount(4)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('dark.png') })
  const { width, height } = page.viewportSize()!
  for (const b of await page.getByRole('button', { name: /Test, Work/ }).all()) {
    const box = (await b.boundingBox())!
    expect(box.x + box.width / 2 > 0 && box.x + box.width / 2 < width && box.y > 0 && box.y + box.height < height).toBe(true)
  }
})

test('add, edit and delete a person by hand', async ({ page }, info) => {
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'People' }).click()
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Give this person a name')).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await page.getByLabel('Where you know them from').fill('Choir')
  await page.getByLabel('How often').selectOption('weekly')
  await expect(page.getByRole('radio', { name: 'Time together: 5 of 5' })).toHaveAttribute('aria-checked', 'true') // how often suggests the time score
  await page.getByRole('radio', { name: 'Time together: 3 of 5' }).click()
  await page.getByLabel('How often').selectOption('monthly')
  await expect(page.getByRole('radio', { name: 'Time together: 3 of 5' })).toHaveAttribute('aria-checked', 'true') // the user's choice stays
  await page.getByRole('button', { name: '+ Add a skill' }).click()
  await page.getByLabel('Skill', { exact: true }).fill('Singing')
  await page.getByLabel('Example for Singing').fill('Winter concert')
  await page.getByRole('button', { name: '+ Add a phone, email or link' }).click()
  await page.getByLabel('Kind of contact detail').selectOption('link')
  await page.getByLabel('Link', { exact: true }).fill('javascript:alert(1)')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('form.png'), fullPage: true })
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Olga Test' })).toBeVisible()
  await expect(page.getByText('Winter concert')).toBeVisible()
  await page.getByText('More about Olga').click()
  await expect(page.getByText('Link: javascript:alert(1)')).toBeVisible()
  await expect(page.getByRole('link')).toHaveCount(0) // shown, but never opened

  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Olga Tester')
  page.once('dialog', (d) => d.dismiss())
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Olga Tester' })).toBeVisible()
  await page.getByText('More about Olga').click()
  await page.getByRole('button', { name: 'Edit' }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete this person' }).click()
  await expect(page.getByText('Person deleted.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
})

test('Claude suggests skills from the answer; the name is not sent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key' })))
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, sent: string[] = []
  const text = JSON.stringify({ skills: [{ label: 'Budgeting', level: 3, example: 'Gets budgets through' }] })
  const events = [
    ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }], ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
  ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: events })
  })
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'People' }).click()
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Secretname')
  await page.getByLabel('What do people come to them for?').fill('Money things')
  await expect(page.getByText('sent to Claude (Anthropic)')).toBeVisible()
  await page.getByRole('button', { name: 'Suggest skills' }).click()
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('Budgeting')
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('Money things')
  expect(sent[0]).not.toContain('Secretname')
})
