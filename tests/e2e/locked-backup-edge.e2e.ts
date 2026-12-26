/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

let answer = true // what the next confirm dialog gets
let dialogs: string[] = []

async function settings(page: Page) {
  answer = true
  dialogs = []
  page.on('dialog', (d) => { dialogs.push(d.message()); answer ? d.accept() : d.dismiss() })
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
}

async function saveLocked(page: Page, password: string, path: string) {
  await page.getByLabel('Password for the backup (optional)').fill(password)
  await page.getByLabel('The same password again').fill(password)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()])
  await download.saveAs(path)
  await expect(page.getByText('Locked backup file created')).toBeVisible()
}

const clear = async (page: Page) => {
  await page.getByRole('button', { name: 'Delete all people and projects' }).click(); await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByText('0 people, 0 projects, 0 skills')).toBeVisible()
}
const unlockField = (page: Page) => page.getByLabel('Password of the backup')
const openButton = (page: Page) => page.getByRole('button', { name: 'Open backup' })

test('password checks: repeat empty, cleared password, only spaces', async ({ page }) => {
  await settings(page)
  const save = page.getByRole('button', { name: 'Save a backup' })
  await expect(page.getByLabel('The same password again')).toHaveCount(0)
  await page.getByLabel('Password for the backup (optional)').fill('garden gate 7')
  await save.click()
  await expect(page.getByText('not the same')).toBeVisible()
  // Clearing the password hides the repeat field and saves a plain file again.
  await page.getByLabel('Password for the backup (optional)').fill('')
  await expect(page.getByLabel('The same password again')).toHaveCount(0)
  const [plain] = await Promise.all([page.waitForEvent('download'), save.click()])
  expect(plain.suggestedFilename()).not.toMatch(/locked/)
  await expect(page.getByText('Backup file created.')).toBeVisible()
  // Eight spaces are accepted as a password (counted, not trimmed).
  const [spaces] = await Promise.all([page.waitForEvent('download'), saveLocked(page, '        ', test.info().outputPath('spaces.json'))])
  expect(spaces.suggestedFilename()).toMatch(/-locked\.json$/)
})

test('Cancel, a plain file while the form is open, the same locked file twice, and declining the confirm', async ({ page }, info) => {
  await settings(page)
  const locked = info.outputPath('locked.json'), plain = info.outputPath('plain.json')
  await saveLocked(page, 'river stone 3', locked)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()])
  await download.saveAs(plain)
  await clear(page)
  const input = page.getByLabel('Restore a backup')

  // Open is off until a password is typed; Cancel closes the form and changes nothing.
  await input.setInputFiles(locked)
  await expect(openButton(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(unlockField(page)).toHaveCount(0)
  await expect(page.getByText('0 people, 0 projects, 0 skills')).toBeVisible()

  // The same file again right after: the input was reset, so the form comes back.
  await input.setInputFiles(locked)
  await expect(unlockField(page)).toBeVisible()
  await expect(unlockField(page)).toHaveValue('')

  // Right password, but the user says no to replacing: nothing changes.
  answer = false
  await unlockField(page).fill('river stone 3')
  await openButton(page).click()
  await expect.poll(() => dialogs.length).toBe(1) // only this one: delete-all now asks inside the app
  await expect(page.getByText('0 people, 0 projects, 0 skills')).toBeVisible()
  await expect(page.getByText('Everything from the backup is back.')).toHaveCount(0)
  answer = true

  // A plain file picked while the locked form is open replaces the form and restores.
  await input.setInputFiles(locked)
  await expect(unlockField(page)).toBeVisible()
  await input.setInputFiles(plain)
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await expect(unlockField(page)).toHaveCount(0)

  // The same locked file twice in a row restores both times.
  for (let i = 0; i < 2; i++) {
    await clear(page)
    await input.setInputFiles(locked)
    await unlockField(page).fill('river stone 3')
    await unlockField(page).press('Enter')
    await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  }
})

test('a locked file with something else inside, or a broken locked file, changes nothing', async ({ page }) => {
  await settings(page)
  // Made-up content locked the same way the app does it.
  const lockedText = (inner: string, password: string) => page.evaluate(async ([inner, password]) => {
    const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(inner)))
    return JSON.stringify({ app: 'network-map', locked: 1, salt: b64(salt), iv: b64(iv), data: b64(data) })
  }, [inner, password])
  const input = page.getByLabel('Restore a backup')
  const pick = async (text: string) => input.setInputFiles({ name: 'odd.json', mimeType: 'application/json', buffer: Buffer.from(text) })

  await pick(await lockedText('just some words', 'secret pass'))
  await unlockField(page).fill('secret pass')
  await openButton(page).click()
  await expect(page.getByText('This file is not a Network Map backup. Nothing was changed.')).toBeVisible()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  await pick(await lockedText(JSON.stringify({ app: 'network-map', version: 1, data: { people: 'x' } }), 'secret pass'))
  await unlockField(page).fill('secret pass')
  await openButton(page).click()
  await expect(page.getByText('This backup is damaged')).toBeVisible()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  await pick(JSON.stringify({ app: 'network-map', locked: 1, salt: 'AAAA', iv: 'AAAA', data: 'AAAA' }))
  await unlockField(page).fill('secret pass')
  await openButton(page).click()
  await expect(page.getByText('This backup is damaged')).toBeVisible()

  // A future lock format is not taken for a plain backup.
  await pick(JSON.stringify({ app: 'network-map', locked: 2, salt: 'AAAA', iv: 'AAAA', data: 'AAAA' }))
  await expect(page.getByText('This file is not a Network Map backup. Nothing was changed.')).toBeVisible()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  expect(dialogs).toEqual([])
})

test('the password is never kept in storage or the file, and the form is usable by keyboard and screen reader', async ({ page }, info) => {
  await settings(page)
  const password = 'Sekret phrase 🌲 42'
  const file = info.outputPath('locked.json')
  await saveLocked(page, password, file)
  expect(readFileSync(file, 'utf8')).not.toContain('Sekret')
  await expect(page.getByLabel('Password for the backup (optional)')).toHaveAttribute('type', 'password')
  await clear(page)
  await page.getByLabel('Restore a backup').setInputFiles(file)
  // Both fields are password inputs with real labels.
  await expect(unlockField(page)).toHaveAttribute('type', 'password')
  await expect(page.getByRole('status')).toBeAttached()
  await unlockField(page).focus()
  await page.keyboard.type(password)
  await page.keyboard.press('Tab')
  await expect(openButton(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  // Buttons are big enough to tap.
  for (const b of [openButton(page), page.getByRole('button', { name: 'Cancel' })]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('locked-form.png'), fullPage: true })
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  const stored = await page.evaluate(async () => {
    const out: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })]
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result) })
      for (const store of Array.from(db.objectStoreNames)) {
        out.push(JSON.stringify(await new Promise((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result) })))
      }
      db.close()
    }
    return out.join('\n')
  })
  expect(stored).toContain('Lena') // the read worked
  expect(stored).not.toContain('Sekret')
  expect(stored).not.toContain('42"')
})

// Open backup is blocked while the key is worked out (600,000 rounds, about a second on a phone),
// so a second tap or Enter cannot start a second unlock and ask "replaces everything" twice.
test('a double tap on Open backup asks only once', async ({ page }, info) => {
  await settings(page)
  const file = info.outputPath('locked.json')
  await saveLocked(page, 'double tap 9', file)
  await clear(page)
  dialogs = []
  await page.getByLabel('Restore a backup').setInputFiles(file)
  await unlockField(page).fill('double tap 9')
  await openButton(page).click()
  await openButton(page).click({ timeout: 500 }).catch(() => {}) // a disabled or gone button is the right behaviour
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await page.waitForTimeout(3000)
  expect(dialogs).toHaveLength(1)
})

// Cancel is blocked while unlocking, so the form cannot close and then ask "replaces everything" anyway.
test('Cancel cannot be pressed halfway through unlocking', async ({ page }, info) => {
  await settings(page)
  const file = info.outputPath('locked.json')
  await saveLocked(page, 'cancel me 9', file)
  await clear(page)
  dialogs = []
  await page.getByLabel('Restore a backup').setInputFiles(file)
  await unlockField(page).fill('cancel me 9')
  await openButton(page).click()
  await page.getByRole('button', { name: 'Cancel' }).click({ timeout: 500 }).catch(() => {}) // disabled or already gone
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await page.waitForTimeout(1000)
  expect(dialogs).toHaveLength(1)
  await expect(page.getByLabel('Password of the backup')).toHaveCount(0)
})
