/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Milestones 12 and 13: night look, no lines from you by default, people in several circles and kinds. Made-up people only.
test.use({ serviceWorkers: 'block' })

type P = { name: string; circle?: string; [k: string]: unknown }
const people = (list: P[]) => list.map((p, i) => ({ id: i + 1, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...p }))
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const who = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) })
const note = (page: Page) => page.locator('.toast[role=status]')
/** A finger or mouse tap in the middle of something on the map, which floats gently, so no waiting for it to stand still. */
const tap = async (page: Page, where: ReturnType<Page['locator']>) => { const b = (await where.boundingBox())!; await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2) }

async function start(page: Page, data: Record<string, unknown[]>, wait = 1500) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, ...data } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await page.waitForTimeout(wait) // people float to their place
}
/** Centre of a dot. */
const centre = async (page: Page, name: string) => {
  const b = (await (name === 'You' ? page.locator('svg.map [data-id=me]') : who(page, name)).locator('circle.ball').boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
const cloud = async (page: Page, key: string) => {
  const b = (await page.locator(`svg.map circle.hull[data-circle="${key}"]`).boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await page.mouse.up()
}
const stored = (page: Page, id: number) => page.evaluate((id) => new Promise<{ circle: string; otherCircles?: string[] }>((ok) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => { const g = r.result.transaction('people').objectStore('people').get(id); g.onsuccess = () => { ok(g.result); r.result.close() } }
}), id)
/** People whose dot is off screen (unless `offScreenOk`) or under the counts, the switch or Menu. */
const hidden = (page: Page, offScreenOk = false) => page.evaluate((offScreenOk) => {
  const panels = [...document.querySelectorAll('.home .panel, .home .switch button, .home > button.corner')].map((p) => p.getBoundingClientRect()).filter((r) => r.width)
  return [...document.querySelectorAll('svg.map .dot3d[role=button]:not([data-id=me])')].filter((g) => {
    const r = g.querySelector('circle.ball')!.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
    return (!offScreenOk && (x < 0 || y < 0 || x > innerWidth || y > innerHeight)) || panels.some((p) => x > p.left && x < p.right && y > p.top && y < p.bottom)
  }).map((g) => g.getAttribute('aria-label'))
}, offScreenOk)
const mineOpacity = (page: Page) => page.evaluate(() => Math.max(...[...document.querySelectorAll('svg.map .wire.mine')].map((e) => Number(getComputedStyle(e).opacity))))

const small = () => people([
  { name: 'Ava Test', circle: 'Alpha', tie: 'strong' }, { name: 'Ben Test', circle: 'Alpha' }, { name: 'Cy Test', circle: 'Alpha', otherCircles: ['Beta'], otherTypes: ['friends'] },
  { name: 'Dee Test', circle: 'Beta' }, { name: 'Eli Test', circle: 'Beta', lastContact: '2020-01-01' }, { name: 'Fay Test', circle: 'Beta' },
])

test('your lines are hidden, show after Enter on You, and fade out again', async ({ page }) => {
  await start(page, { people: small() })
  const you = map(page).getByRole('button', { name: 'You. Show your lines' })
  await expect(you).toHaveCount(1)
  expect(await mineOpacity(page)).toBe(0)
  await you.focus(); await page.keyboard.press('Enter')
  await page.waitForTimeout(1000)
  expect(await mineOpacity(page)).toBeGreaterThan(.5)
  await page.waitForTimeout(2800)
  expect(await mineOpacity(page)).toBe(0)
  await page.keyboard.press(' ') // Space works too
  await page.waitForTimeout(1000)
  expect(await mineOpacity(page)).toBeGreaterThan(.5)
})

test('close ties sit nearer to you than weak ones in the same circle; not in touch for a year further out, outlined, not faded', async ({ page }) => {
  await start(page, { people: small() })
  const [mx, my] = await centre(page, 'You')
  const far = async (n: string) => { const [x, y] = await centre(page, n); return Math.hypot(x - mx, y - my) }
  expect(await far('Ava Test')).toBeLessThan(await far('Ben Test'))
  expect(await far('Eli Test')).toBeGreaterThan(await far('Dee Test'))
  await expect(who(page, 'Eli Test')).toHaveClass(/sleep/)
  await expect(who(page, 'Eli Test')).not.toHaveClass(/faded|dim/)
  const look = await who(page, 'Eli Test').evaluate((g) => { const b = getComputedStyle(g.querySelector('circle.ball')!); return { opacity: getComputedStyle(g).opacity, stroke: parseFloat(b.strokeWidth), fill: b.fill, slices: g.querySelectorAll('path.slice').length } })
  expect(look.opacity).toBe('1')
  expect(look.stroke).toBeGreaterThan(1) // an empty ring
  const dee = await who(page, 'Dee Test').locator('circle.ball').evaluate((b) => getComputedStyle(b).fill)
  expect(look.fill).not.toBe(dee) // the inside is the sky colour, not the kind's colour
})

test('several kinds and circles show as slices of the dot, a faint line joins the two circles, nobody turns gold for it, and it is read out', async ({ page }) => {
  await start(page, { people: small() })
  await expect(who(page, 'Cy Test')).toHaveAttribute('aria-label', 'Cy Test, Work and Friends, also in Beta')
  expect(await who(page, 'Cy Test').locator('path.slice').count()).toBeGreaterThan(1)
  await expect(who(page, 'Cy Test').locator('circle.spot, circle.kind')).toHaveCount(0)
  await expect(who(page, 'Cy Test').locator('circle.halo')).toHaveCount(0) // being in two circles is not a bridge (owner, 26 Dec)
  await expect(who(page, 'Ben Test').locator('path.slice')).toHaveCount(0)
  await expect(page.locator('svg.map path.wire.edge')).toHaveCount(0) // no gold line to a second circle any more
  const line = page.locator('svg.map path.wire.shared')
  await expect(line).toHaveCount(1)
  // It ends on Beta's edge.
  const [end, beta] = await Promise.all([line.evaluate((e: SVGPathElement) => { const p = e.getPointAtLength(e.getTotalLength()); return [p.x, p.y] }), page.locator('svg.map circle.hull[data-circle="beta"]').evaluate((c) => [+c.getAttribute('cx')!, +c.getAttribute('cy')!, +c.getAttribute('r')!])])
  expect(Math.abs(Math.hypot(end[0] - beta[0], end[1] - beta[1]) - beta[2])).toBeLessThan(2)
})

test('three kinds: three slices', async ({ page }) => {
  await start(page, { people: people([{ name: 'Gia Test', circle: 'Alpha', otherTypes: ['friends', 'family'] }, { name: 'Hal Test', circle: 'Alpha' }]) })
  await expect(who(page, 'Gia Test').locator('path.slice')).toHaveCount(3)
  await expect(who(page, 'Gia Test')).toHaveAttribute('aria-label', /^Gia Test, Work, Friends and Family/)
})

test('a backup where the other kinds repeat the main kind does not show it twice', async ({ page }) => {
  await start(page, { people: people([{ name: 'Gia Test', circle: 'Alpha', relationshipType: 'friends', otherTypes: ['friends'] }, { name: 'Hal Test', circle: 'Alpha', otherCircles: ['Alpha', 'alpha '] }]) })
  await expect(who(page, 'Hal Test')).toHaveAttribute('aria-label', 'Hal Test, Work')
  await expect(who(page, 'Gia Test')).toHaveAttribute('aria-label', 'Gia Test, Friends')
  await expect(who(page, 'Gia Test').locator('path.slice')).toHaveCount(0)
})

test('tapping a circle lights up people who are also in it; its card counts them', async ({ page }) => {
  await start(page, { people: small() })
  await tap(page, page.locator('svg.map text.circlename[data-circle="beta"]'))
  await expect(page.getByRole('region', { name: 'Beta' })).toContainText('4 people')
  await expect(who(page, 'Cy Test')).not.toHaveClass(/faded/)
  await expect(who(page, 'Ava Test')).toHaveClass(/faded/)
})

test('someone in two circles: the profile names both circles, and no gold bridge sentence', async ({ page }) => {
  await start(page, { people: small() })
  await tap(page, who(page, 'Cy Test'))
  await expect(page.getByRole('region', { name: 'Cy Test' })).toContainText('Circles: Alpha, Beta')
  await expect(page.getByRole('region', { name: 'Cy Test' }).locator('.goldline')).toHaveCount(0) // a member of both circles, no recorded link
})

test('dragging someone into one of their other circles, then Undo, gives back both circles', async ({ page }) => {
  test.slow()
  await start(page, { people: small() })
  await drag(page, await centre(page, 'Cy Test'), await cloud(page, 'beta'))
  await expect(note(page)).toContainText('Moved Cy Test to Beta')
  expect(await stored(page, 3)).toMatchObject({ circle: 'Beta', otherCircles: [] })
  await note(page).getByRole('button', { name: 'Undo' }).click()
  await expect(note(page)).toHaveCount(0)
  expect(await stored(page, 3)).toMatchObject({ circle: 'Alpha', otherCircles: ['Beta'] })
})

test('names: a small map shows everyone\'s first name in Circles too, a full name on focus; People shows everyone\'s first name', async ({ page }) => {
  await start(page, { people: small() })
  const shown = () => page.evaluate(() => [...document.querySelectorAll('svg.map text.name')].filter((t) => getComputedStyle(t).opacity !== '0' && t.getAttribute('visibility') !== 'hidden' && t.textContent).map((t) => t.textContent))
  await page.waitForTimeout(600)
  expect((await shown()).sort()).toEqual(['Ava', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']) // a dozen people or fewer: every name fits
  await who(page, 'Ben Test').focus()
  await page.waitForTimeout(600)
  expect(await shown()).toContain('Ben Test')
  await who(page, 'Ben Test').blur()
  await page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'People' }).click()
  await page.waitForTimeout(1200)
  expect((await shown()).sort()).toEqual(['Ava', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'])
  await expect(page.locator('svg.map text.name.sleep')).toHaveText('Eli') // in the quieter colour
})

test('bridges show initials, same initials without a photo get a small number; ordinary people show none', async ({ page }) => {
  // Ann is the only one who knows people in Beta, Al the only one who knows people in Gamma: both bridges
  await start(page, { people: people([{ name: 'Ann Lee', circle: 'Alpha' }, { name: 'Al Lam', circle: 'Alpha' }, { name: 'Bo Test', circle: 'Alpha' }, { name: 'Abe Lund', circle: 'Beta' }, { name: 'Dee Test', circle: 'Beta' }, { name: 'Gus Test', circle: 'Gamma' }, { name: 'Hal Test', circle: 'Gamma' }]),
    connections: [[1, 4], [1, 5], [2, 6], [2, 7]].map(([personA, personB], i) => ({ id: i + 1, personA, personB })) })
  await expect(who(page, 'Ann Lee').locator('text.initial')).toHaveText('AL1')
  await expect(who(page, 'Al Lam').locator('text.initial')).toHaveText('AL2')
  await expect(who(page, 'Abe Lund').locator('text.initial')).toHaveText('') // same initials, but not a bridge
  await expect(who(page, 'Bo Test').locator('text.initial')).toHaveText('')
})

test('person form: kind tags are toggle buttons for keyboard and screen reader; other circles can become home', async ({ page }) => {
  await start(page, { people: small() })
  await tap(page, who(page, 'Ben Test'))
  await page.getByText('More about Ben').click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const tags = page.getByRole('group', { name: 'Also' })
  await expect(tags.getByRole('button')).toHaveCount(4) // every kind but the main one
  const family = tags.getByRole('button', { name: 'Family' })
  await expect(family).toHaveAttribute('aria-pressed', 'false')
  await family.focus(); await page.keyboard.press('Space')
  await expect(family).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Another circle').fill('Beta')
  await page.getByRole('button', { name: 'Add circle' }).click()
  await page.getByLabel('Another circle').fill(' alpha ') // the home circle is not added again
  await page.getByRole('button', { name: 'Add circle' }).click()
  await expect(page.getByRole('button', { name: /^Remove (Beta|alpha)/ })).toHaveCount(1)
  await page.getByRole('button', { name: 'Make Beta the home circle' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(() => stored(page, 2)).toMatchObject({ circle: 'Beta', otherCircles: ['Alpha'], otherTypes: ['family'] })
})

test('an other circle that is nobody\'s home: no gold ring for a circle that is not on the map', async ({ page }) => {
  // Kai and Lia both sing in Choir, but nobody has Choir as their home circle, so Choir is not drawn.
  await start(page, { people: people([
    { name: 'Ava Test', circle: 'Alpha' }, { name: 'Kai Test', circle: 'Alpha', otherCircles: ['Choir'] },
    { name: 'Dee Test', circle: 'Beta' }, { name: 'Lia Test', circle: 'Beta', otherCircles: ['Choir'] },
  ]) })
  await expect(page.locator('svg.map [data-circle="choir"]')).toHaveCount(0) // Choir is nowhere to tap
  await expect(who(page, 'Kai Test').locator('circle.halo')).toHaveCount(0)
  await expect(page.locator('.home .panel .gold b')).toHaveText('0')
  await expect(page.locator('svg.map path.wire.edge')).toHaveCount(0)
})

test('320 px wide: the counts stay on screen, clear of the switch, Menu and the people', async ({ page }, info) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page, { people: people(Array.from({ length: 30 }, (_, i) => ({ name: `Test${i} Person${i}`, circle: `Group ${i % 4}`, otherCircles: i % 5 ? [] : [`Group ${(i + 1) % 4}`], otherTypes: i % 3 ? [] : ['family'] }))) }, 2200)
  await page.screenshot({ path: info.outputPath('320.png') })
  const problems = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect()
    const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    const parts = [...document.querySelectorAll('.home .panel > span')]
    const bad: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) bad.push('page scrolls sideways')
    if (!parts.length) bad.push('no counts')
    const things = [...document.querySelectorAll('.home > button, .corner button, svg.map .dot3d circle.ball, svg.map text.circlename, svg.map text.name:not(.gone)')]
    for (const p of parts) {
      const a = box(p)
      if (a.left < 0 || a.right > innerWidth) bad.push(`counts off screen: ${p.textContent}`)
      for (const o of things) if (getComputedStyle(o).opacity !== '0' && (o.tagName === 'circle' || o.textContent !== '') && hit(a, box(o))) bad.push(`${p.textContent} over ${o.closest('[aria-label]')?.getAttribute('aria-label') || o.textContent}`)
    }
    const [first, last] = [parts[0], parts.at(-1)!].map(box)
    if (Math.abs(first.top - last.top) > 2) bad.push('the counts are not on one line')
    return bad
  })
  expect(problems).toEqual([])
})

test('60 people with other circles: tapping a circle lights its members from other circles', async ({ page }, info) => {
  test.slow()
  // 60 people in 6 circles; every tenth is also in the next circle.
  await start(page, { people: people(Array.from({ length: 60 }, (_, i) => ({ name: `Test${i} Person${i}`, circle: `Group ${i % 6}`, otherCircles: i % 10 ? [] : [`Group ${(i + 1) % 6}`] }))) }, 2200)
  await page.screenshot({ path: info.outputPath('crowded.png') })
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60) // everyone is drawn, at any size
  await tap(page, map(page).getByRole('button', { name: /^Group 1, circle/ }).first())
  await expect(page.getByRole('region', { name: 'Group 1' })).toContainText('12 people') // 10 at home + Test0 and Test30
  await expect(who(page, 'Test0 Person0')).not.toHaveClass(/faded/)
  await expect(who(page, 'Test30 Person30')).not.toHaveClass(/faded/)
  await expect(who(page, 'Test6 Person6')).toHaveClass(/faded/) // at home in Group 0 only
})

test('200 people with other circles and several kinds: on screen and smooth', async ({ page }, info) => {
  test.slow()
  await start(page, {
    people: people(Array.from({ length: 200 }, (_, i) => ({ name: `Test${i} Person${i}`, circle: `Group ${i % 25}`, otherCircles: i % 7 ? [] : [`Group ${(i + 3) % 25}`, `Group ${(i + 5) % 25}`], otherTypes: i % 4 ? [] : ['friends', 'family'], tie: i % 3 ? 'weak' : 'strong' }))),
    connections: Array.from({ length: 150 }, (_, i) => ({ id: i + 1, personA: i + 1, personB: ((i * 7) % 200) + 1 })).filter((c) => c.personA !== c.personB),
  }, 2500)
  await page.screenshot({ path: info.outputPath('200.png') })
  // A laptop shows everyone; a phone or tablet pans instead of shrinking past half size: then nobody is under the top bar at first.
  expect(await hidden(page, info.project.name !== 'mac')).toEqual([])
  const t0 = Date.now()
  await tap(page, map(page).getByRole('button', { name: 'You. Show your lines' }))
  const fps = await page.evaluate(() => new Promise<number>((done) => { let c = 0; const t0 = performance.now(); const f = (t: number) => { c++; t - t0 > 1500 ? done(c / 1.5) : requestAnimationFrame(f) }; requestAnimationFrame(f) }))
  expect(Date.now() - t0).toBeLessThan(10_000)
  if (info.project.name === 'mac' && process.env.SPEED) expect(fps).toBeGreaterThan(25)
})

test('phone on its side (844x390): everyone on screen and clear of the buttons', async ({ page }, info) => {
  test.slow()
  await page.setViewportSize({ width: 844, height: 390 })
  await start(page, { people: people(Array.from({ length: 30 }, (_, i) => ({ name: `Test${i} Person${i}`, circle: `Group ${i % 4}`, otherCircles: i % 5 ? [] : [`Group ${(i + 1) % 4}`] }))) }, 2200)
  await page.screenshot({ path: info.outputPath('side.png') })
  expect(await hidden(page)).toEqual([])
  // The map uses the height it has between the switch at the top and the main buttons at the bottom.
  const used = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('svg.map circle.hull, svg.map text.circlename')].map((c) => c.getBoundingClientRect())
    const free = document.querySelector('.home .actions')!.getBoundingClientRect().top - document.querySelector('.home .switch')!.getBoundingClientRect().bottom
    return (Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top))) / free
  })
  expect(used).toBeGreaterThan(.8)
})
