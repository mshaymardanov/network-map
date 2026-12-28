/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Stage 2.4: introduce two people. Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const someone = (id: number, name: string, circle: string) => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const people = [someone(1, 'Ada Test', 'Alpha'), someone(2, 'Bo Test', 'Alpha'), someone(3, 'Cy Test', 'Beta'), someone(4, 'Di Test', 'Beta')]
const skills = [{ id: 1, label: 'Baking', taxonomyRef: '', parentId: null }]
const personSkills = [1, 3].map((personId, i) => ({ id: i + 1, personId, skillId: 1, level: 3, example: '', confirmedByUser: true }))

async function restore(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, skills, personSkills } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.reload()
}

test('from the insight: ask each first, the introduction only after both say yes, then they know each other', async ({ page }, info) => {
  await restore(page)
  const line = page.getByRole('region', { name: 'Something you recorded' })
  await expect(line).toContainText('Ada Test and Cy Test both have the skill Baking. Do they know each other?')
  await line.getByRole('button').first().click()
  await button(page, 'No: introduce them').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Introduce Ada Test and Cy Test' })).toBeVisible()
  await expect(page.getByLabel('Message to Ada Test')).toHaveValue('Hi Ada, I know Cy Test and thought of you two because of Baking. I think you would get on. Would you like me to introduce you? No problem at all if not.')
  await expect(page.getByLabel('Message to Cy Test')).toHaveValue(/^Hi Cy, I know Ada Test/)
  await page.getByRole('button', { name: 'Copy message' }).first().click()
  await expect(page.getByRole('status').filter({ hasText: /Copied|could not be copied/ }).first()).toBeVisible()
  const ada = page.getByRole('group', { name: 'What did Ada say?' }), cy = page.getByRole('group', { name: 'What did Cy say?' })
  await ada.getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(ada.getByRole('button', { name: 'Yes', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'I sent the introduction')).toHaveCount(0) // one yes is not enough
  for (const b of await page.locator('main button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.9)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Later, when Cy answers: the introduction waits on both profiles.
  await button(page, 'Map').click()
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByRole('button', { name: /^Cy Test/ }).click()
  await expect(page.getByText('You are introducing Cy to Ada Test.')).toBeVisible()
  await button(page, 'Introduce Cy Test and Ada Test').click()
  await cy.getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(page.getByLabel('The introduction')).toHaveValue('Ada, meet Cy. Cy, meet Ada. I thought of you two because of Baking, and I think you would enjoy talking. I will leave it to you two from here.')
  await page.screenshot({ path: info.outputPath('introduce.png'), fullPage: true })
  await button(page, 'I sent the introduction').click()
  await expect(page.getByRole('status').filter({ hasText: 'Ada Test and Cy Test now know each other on your map.' })).toBeVisible()
  await expect(page.locator('svg.map path.wire')).not.toHaveCount(0)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByRole('button', { name: /^Ada Test/ }).click()
  await expect(page.getByText('You are introducing')).toHaveCount(0)
})

test('a no ends it: nothing more to send', async ({ page }) => {
  await restore(page)
  await page.getByRole('region', { name: 'Something you recorded' }).getByRole('button').first().click()
  await button(page, 'No: introduce them').click()
  await page.getByRole('group', { name: 'What did Cy say?' }).getByRole('button', { name: 'No', exact: true }).click()
  await expect(page.getByText('Cy said no, so there is no introduction. Nothing more needs sending.')).toBeVisible()
  await page.getByRole('group', { name: 'What did Ada say?' }).getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(button(page, 'I sent the introduction')).toHaveCount(0)
  const no = await page.evaluate(() => new Promise<number>((done) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const q = r.result.transaction('pairAnswers').objectStore('pairAnswers').count(); q.onsuccess = () => done(q.result) } }))
  expect(no).toBe(1) // "No: introduce them" is also a no to "Do they know each other?"
})
