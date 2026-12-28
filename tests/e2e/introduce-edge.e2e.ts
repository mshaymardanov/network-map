/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'
import { makeReal } from './real'

// Stage 2.4 edge cases: the weekly introduction card, Back, deleting, two introductions, keyboard, light theme. Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const someone = (id: number, name: string, circle: string) => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const LONG = 'Annabella-Maximiliana Supercalifragilistic Testperson'
const people = [someone(1, 'Ada Test', 'Alpha'), someone(2, 'Bo Test', 'Alpha'), someone(3, 'Cy Test', 'Beta'), someone(4, LONG, 'Beta')]
const open = (id: number, a: number, b: number, why: string) => ({ id, a, b, why, answerA: null, answerB: null, date: '2026-12-01', done: false })
const introductions = [open(1, 1, 3, 'Baking'), open(2, 1, 4, '')]

async function restore(page: Page, theme = 'dark') {
  await page.addInitScript((theme) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true, theme })) }, theme)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, introductions } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.reload()
}
const remove = async (page: Page) => { await page.getByText(/^More about /).click(); await button(page, 'Edit').click(); page.once('dialog', (d) => d.accept()); await button(page, 'Delete this person').click() }
const profile = async (page: Page, name: RegExp) => { await page.goto(''); await button(page, 'Menu').click(); await button(page, 'People').click(); await page.getByRole('button', { name }).click() }

async function introduceFromCard(page: Page) {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page)
  // Last week's card was a reconnect, so this week it is an introduction (they take turns).
  await page.evaluate(() => new Promise<void>((ok) => {
    const k = 'network-map-settings'
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), nudgeFrom: '2000-01-01', lastBackup: new Date().toISOString(), insightsOff: true }))
    const r = indexedDB.open('network-map')
    r.onsuccess = () => { const tx = r.result.transaction('nudges', 'readwrite'); tx.objectStore('nudges').put({ id: 900, type: 'reconnect', personIds: [1], reason: '', dateShown: '2000-01-01', actedOn: true }); tx.oncomplete = () => { r.result.close(); ok() } }
  }))
  await page.goto('')
  const card = page.getByRole('region', { name: 'Introduce Lena Berg and Sana Pohl?' })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Help me introduce them', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Introduce Lena Berg and Sana Pohl' })).toBeVisible()
  await expect(page.getByLabel('Message to Lena Berg')).toHaveValue(/^Hi Lena, I know Sana Pohl/)
  await expect(page.getByLabel('Message to Sana Pohl')).toHaveValue(/^Hi Sana, I know Lena Berg/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button(page, 'Map').click()
  await expect(card).toHaveCount(0) // acted on: the card does not come back this week
  await profile(page, /^Lena Berg/) // the introduction waits on the profile
  await button(page, 'Introduce Lena Berg and Sana Pohl').click()
  const count = () => page.evaluate(() => new Promise<number>((done) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const q = r.result.transaction('introductions').objectStore('introductions').count(); q.onsuccess = () => done(q.result) } }))
  expect(await count()).toBe(1) // the same introduction, not a second one
  for (const g of ['What did Lena say?', 'What did Sana say?']) await page.getByRole('group', { name: g }).getByRole('button', { name: 'Yes', exact: true }).click()
  await button(page, 'I sent the introduction').click()
  await expect(page.getByRole('status').filter({ hasText: 'Lena Berg and Sana Pohl now know each other on your map.' })).toBeVisible()
}

test('the weekly introduction card: Help me introduce them, Back to the map, Continue on the profile, then done', async ({ page }) => {
  test.slow()
  await introduceFromCard(page)
})

test('after the introduction from the weekly card is sent, the card does not come back', async ({ page }) => {
  test.slow()
  await introduceFromCard(page)
  await page.reload()
  await expect(page.getByRole('group', { name: 'Map of your people' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('region', { name: 'Introduce Lena Berg and Sana Pohl?' })).toHaveCount(0)
})

test('two introductions for one person, Back to the right person, keyboard, then deleting one of them', async ({ page }) => {
  await restore(page)
  await profile(page, /^Ada Test/)
  await expect(page.getByText('You are introducing Ada to Cy Test.')).toBeVisible()
  await expect(page.getByText(`You are introducing Ada to ${LONG}.`)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button(page, `Introduce Ada Test and ${LONG}`).click()
  await expect(page.getByRole('heading', { level: 1, name: `Introduce Ada Test and ${LONG}` })).toBeVisible()
  await expect(page.getByLabel('Message to Ada Test')).toHaveValue(`Hi Ada, I know ${LONG}. I think you would get on. Would you like me to introduce you? No problem at all if not.`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const b of await page.locator('main button').all()) { const box = (await b.boundingBox())!; expect(box.height).toBeGreaterThanOrEqual(43.9); expect(box.width).toBeGreaterThanOrEqual(43.9) }

  // Keyboard: Tab to "Yes" for Ada and press Space.
  const ada = page.getByRole('group', { name: 'What did Ada say?' })
  await expect(ada.getByRole('button', { name: 'No answer yet' })).toHaveAttribute('aria-pressed', 'true')
  await ada.getByRole('button', { name: 'No answer yet' }).focus()
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Space')
  await expect(ada.getByRole('button', { name: 'Yes', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(ada.getByRole('button', { name: 'No answer yet' })).toHaveAttribute('aria-pressed', 'false')
  await expect(ada.getByRole('button', { name: 'Yes', exact: true })).toBeFocused() // focus is not lost when the page reloads the answer
  const look = (name: string) => ada.getByRole('button', { name, exact: true }).evaluate((b) => { const s = getComputedStyle(b); return `${s.backgroundColor} ${s.outlineStyle} ${s.outlineColor}` })
  expect(await look('Yes')).not.toBe(await look('No'))

  // Back goes to Ada's page, not the map.
  await button(page, 'Person').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ada Test' })).toBeVisible()

  // Delete Cy: Ada's page keeps only the other introduction.
  await button(page, 'Introduce Ada Test and Cy Test').click()
  await button(page, 'Person').click()
  await profile(page, /^Cy Test/)
  await remove(page)
  await profile(page, /^Ada Test/)
  await expect(page.getByText('You are introducing Ada to Cy Test.')).toHaveCount(0)
  await expect(page.getByText(`You are introducing Ada to ${LONG}.`)).toBeVisible()
})

test('a person deleted in another tab while the introduction is open', async ({ page, context }) => {
  await restore(page)
  await profile(page, /^Ada Test/)
  await button(page, 'Introduce Ada Test and Cy Test').click()
  const other = await context.newPage()
  await other.goto('')
  await profile(other, /^Cy Test/)
  await remove(other)
  await expect(other.getByText(/deleted/i).first()).toBeVisible()
  await page.getByRole('group', { name: 'What did Ada say?' }).getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(page.getByText('This introduction is no longer in the app. One of the two people may have been deleted.')).toBeVisible()
  await button(page, 'Person').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ada Test' })).toBeVisible()
})

test('light theme: the pressed answer stands out and the page fits', async ({ page }, info) => {
  await restore(page, 'light')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light')
  await profile(page, /^Ada Test/)
  await button(page, 'Introduce Ada Test and Cy Test').click()
  const cy = page.getByRole('group', { name: 'What did Cy say?' })
  await cy.getByRole('button', { name: 'No', exact: true }).click()
  await expect(cy.getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const style = await cy.getByRole('button', { name: 'No', exact: true }).evaluate((b) => { const s = getComputedStyle(b); return [s.outlineStyle, s.outlineColor, s.backgroundColor] })
  expect(style[0]).toBe('solid')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('light.png'), fullPage: true })
  // After a no, is the introduction still "under way" on the profile?
  await button(page, 'Person').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ada Test' })).toBeVisible()
})

test('after a no, the introduction is no longer under way on the profiles', async ({ page }) => {
  await restore(page)
  await profile(page, /^Ada Test/)
  await button(page, 'Introduce Ada Test and Cy Test').click()
  await page.getByRole('group', { name: 'What did Cy say?' }).getByRole('button', { name: 'No', exact: true }).click()
  await expect(page.getByText('Cy said no, so there is no introduction.', { exact: false })).toBeVisible()
  await button(page, 'Person').click()
  await expect(page.getByText(`You are introducing Ada to ${LONG}.`)).toBeVisible()
  await expect(page.getByText('You are introducing Ada to Cy Test.')).toHaveCount(0)
})
