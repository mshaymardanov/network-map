import { expect, test, type Page } from '@playwright/test'

// "Read as a list (no AI)" when adding a project. Made-up names only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const six = 'Green Skills, 2021-2023\nAna Costa, Porto, budget and final report\nBen Ozols, Riga, external evaluation, ben.ozols@example.org\nCy Madeup; Hill College; venue\nDi Test, Lake Studio, mentoring\nEd Fiction, River Lab, +371 2000 0000\nFlo Sample, Coast Office, www.example.lv, video'

async function start(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: '', lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01' })) })
  await page.goto('')
}
async function addList(page: Page, text: string) {
  await button(page, /^Add (my first|a) project$/).click()
  await page.getByLabel(/Tell it like you would tell a friend/).fill(text)
  await button(page, 'Read as a list (no AI)').click()
}

test('six people are checked and saved without opening any of them; no email, phone or link is saved', async ({ page }) => {
  await start(page)
  await addList(page, six)
  await expect(page.locator('.person.folded')).toHaveCount(6)
  await expect(page.locator('fieldset.person')).toHaveCount(0) // nothing is open
  await expect(page.locator('.person.folded').nth(1)).toContainText('Ben Ozols')
  await expect(page.locator('.person.folded').nth(1)).toContainText('Riga · external evaluation')
  await expect(page.locator('.person.folded').nth(3)).toContainText('Lake Studio · mentoring')
  await expect(page.getByLabel('Project name')).toHaveValue('Green Skills')
  for (const b of await page.getByRole('button', { name: /^Change / }).all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('folded.png'), fullPage: true })
  await button(page, 'Save').click()
  await expect(page.getByText('6 people saved.', { exact: false })).toBeVisible()
  const saved = await page.evaluate(() => new Promise<string>((done) => {
    const open = indexedDB.open('network-map')
    open.onsuccess = () => { const db = open.result, out: unknown[] = [], names = [...db.objectStoreNames], tx = db.transaction(names); names.forEach((n) => { const r = tx.objectStore(n).getAll(); r.onsuccess = () => out.push(r.result) }); tx.oncomplete = () => done(JSON.stringify(out)) }
  }))
  expect(saved).not.toMatch(/@|example\.|2000 0000/)
  expect(saved).toContain('external evaluation')
})

test('Change opens one person; what cannot be read keeps the text and explains the format', async ({ page }) => {
  await start(page)
  await addList(page, 'Only one line here')
  await expect(page.getByText('This could not be read as a list. Your text is still here.', { exact: false })).toBeVisible()
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue('Only one line here')
  await page.getByLabel(/Tell it like you would tell a friend/).fill(six)
  await button(page, 'Read as a list (no AI)').click()
  await button(page, 'Change Cy Madeup').click()
  await expect(page.locator('fieldset.person')).toHaveCount(1)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Cy Madeup')
})

test('"Dr. Piotr Zielny" and "Piotr Zielny" become one person across two projects, kept as typed; the first name has no title', async ({ page }) => {
  await start(page)
  await addList(page, 'One, 2020\nDr. Piotr Zielny, Hill College, evaluation\nAna Costa, Porto, budget')
  await button(page, 'Save').click()
  await expect(page.getByText('2 people saved.', { exact: false })).toBeVisible()
  await addList(page, 'Two, 2022\nPiotr Zielny, Hill College, budget')
  const same = page.locator('fieldset.person') // open: you say whether it is the same person
  await expect(same).toHaveCount(1)
  await expect(same.getByLabel(/Same person as Dr\. Piotr Zielny/)).toBeChecked()
  await button(page, 'Save').click()
  await expect(page.getByText('1 person added from Two')).toBeVisible()
  await expect(page.locator('svg.map g[data-id^="p"]')).toHaveCount(2)
  await expect(page.locator('svg.map g[aria-label^="Dr. Piotr Zielny"]')).toHaveCount(1)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, /^Dr\. Piotr Zielny/).click()
  await expect(button(page, 'Ask Piotr')).toBeVisible()
})
