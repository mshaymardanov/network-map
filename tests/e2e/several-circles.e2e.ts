/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only: someone in 1, 2, 3 and 5 circles, in two circles of the same colour, and one not in touch for a year.
test.use({ serviceWorkers: 'block' })

const circles: [string, string][] = [['Work A', 'work'], ['Work B', 'work'], ['Family', 'family'], ['Friends', 'friends'], ['Club', 'community'], ['Town', 'other']]
const someone = (id: number, name: string, circle: string, relationshipType: string, more: object = {}) => ({ id, name, circle, relationshipType, contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const people = [
  ...circles.flatMap(([c, type], i) => [0, 1, 2].map((j) => someone(i * 3 + j + 1, `${c} Member${j}`, c, type))),
  someone(31, 'Uno One', 'Work A', 'work'),
  someone(32, 'Duo Two', 'Work A', 'work', { otherCircles: ['Family'] }),
  someone(33, 'Tria Three', 'Family', 'family', { otherCircles: ['Friends', 'Club'] }),
  someone(35, 'Penta Five', 'Club', 'community', { otherCircles: ['Work A', 'Family', 'Friends', 'Town'] }),
  someone(36, 'Same Colour', 'Work A', 'work', { otherCircles: ['Work B'] }),
  someone(37, 'Sleepy Ring', 'Friends', 'friends', { otherCircles: ['Family'], lastContact: '2020-01-01' }),
]
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function start(page: Page, theme: 'dark' | 'light') {
  await page.addInitScript((theme) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), theme })) }, theme)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(1300)
}
/** What a person's dot shows: its colours in order, the "+N", its size on screen and whether it is an outline. */
const dot = (page: Page, name: string) => page.evaluate((name) => {
  const g = [...document.querySelectorAll('svg.map .dot3d')].find((e) => e.getAttribute('aria-label')?.startsWith(name + ','))!
  const slices = [...g.querySelectorAll<SVGPathElement>('.slice')]
  return { colours: slices.map((s) => s.style.fill), gap: slices.map((s) => getComputedStyle(s).strokeWidth), more: g.querySelector('.plus')?.textContent ?? '', size: g.querySelector('.ball')!.getBoundingClientRect().width / ((document.querySelector('svg.map .dot3d[data-id=me] .ball')!.getBoundingClientRect().width) / 44),
    ring: !!g.querySelector('.hole'), gold: !!g.querySelector('.halo') }
}, name)

for (const theme of ['dark', 'light'] as const) test.describe(theme, () => {
  test('a dot shows the colours of all its circles, home first, at most three, "+N" for the rest; nobody is gold for being in two circles', async ({ page }) => {
    await start(page, theme)
    await expect(page.locator('.panel')).toContainText('24 people')
    await expect(page.locator('.panel .gold')).toContainText('0 bridges') // only who-knows-whom makes one
    const one = await dot(page, 'Uno One'), two = await dot(page, 'Duo Two'), three = await dot(page, 'Tria Three'), five = await dot(page, 'Penta Five'), same = await dot(page, 'Same Colour'), sleepy = await dot(page, 'Sleepy Ring')
    expect(one).toMatchObject({ colours: [], more: '', ring: false, gold: false })
    expect(two).toMatchObject({ colours: ['var(--work)', 'var(--family)'], more: '', gold: false })
    expect(three).toMatchObject({ colours: ['var(--family)', 'var(--friends)', 'var(--community)'], more: '' })
    expect(five).toMatchObject({ colours: ['var(--community)', 'var(--work)', 'var(--family)'], more: '+2', gold: false }) // Friends and Town do not fit
    expect(same).toMatchObject({ colours: [], more: '+1' }) // a second circle of the same colour
    expect(sleepy).toMatchObject({ colours: ['var(--friends)', 'var(--family)'], ring: true }) // not in touch: the same colours as a ring
    expect(two.gap.every((w) => parseFloat(w) > 0)).toBe(true) // a thin dark gap between the colours
    // About 22 px with two colours and 26 px with three, as big as you are 44 px
    expect(Math.round(two.size)).toBe(22); expect(Math.round(three.size)).toBe(26); expect(Math.round(five.size)).toBe(26)
    expect(one.size).toBeLessThan(21)
  })

  test('tapping a person lights up all their circles; tapping a circle shows everyone in it; a line between circles says who is in both', async ({ page }) => {
    await start(page, theme)
    await map(page).getByRole('button', { name: /^Penta Five,/ }).focus(); await page.keyboard.press('Enter')
    const profile = page.getByRole('region', { name: 'Penta Five' })
    await expect(profile).toContainText('Circles: Club, Work A, Family, Friends, Town')
    const lit = () => page.evaluate(() => [...document.querySelectorAll('svg.map .hull:not(.faded)')].map((h) => (h as SVGElement).dataset.circle).sort())
    await expect.poll(lit).toEqual(['club', 'family', 'friends', 'town', 'work a'])
    await expect(page.locator('svg.map .ghost.on')).toHaveCount(4) // a faint outline of them in each other circle
    await profile.getByRole('button', { name: 'Close', exact: true }).click()

    await map(page).getByRole('button', { name: /^Family, circle/ }).focus(); await page.keyboard.press('Enter')
    await expect(map(page).getByRole('button', { name: /^Family, circle of 7 people/ })).toHaveCount(1) // 4 at home there, 3 whose home is elsewhere
    const shown = () => page.evaluate(() => [...document.querySelectorAll('svg.map .dot3d:not(.faded)')].map((g) => g.getAttribute('aria-label')!.split(',')[0]).filter((n) => n !== 'You. Show your lines' && n !== '').sort())
    await expect.poll(shown).toEqual(['Duo Two', 'Family Member0', 'Family Member1', 'Family Member2', 'Penta Five', 'Sleepy Ring', 'Tria Three'])
    await page.getByRole('region', { name: 'Family' }).getByRole('button', { name: 'Close', exact: true }).click()

    const line = map(page).getByRole('button', { name: 'Family and Friends: 3 people are in both' })
    await expect(line).toHaveCount(1)
    await expect(map(page).getByRole('button', { name: /^Work A and Work B: 1 person is in both/ })).toHaveCount(1)
    expect(parseFloat(await line.evaluate((e) => getComputedStyle(e).strokeWidth))).toBeGreaterThanOrEqual(44) // a 44 px band to tap
    await line.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab') // back to it with the keyboard
    expect(await line.evaluate((e) => getComputedStyle(e).strokeOpacity)).not.toBe('1') // the keyboard focus shows (transparent stroke has opacity 1)
    await page.keyboard.press('Enter')
    const card = page.getByRole('region', { name: 'Family and Friends: 3 people are in both' })
    await expect(card).toContainText('Tria Three, Penta Five, Sleepy Ring')
  })
})
