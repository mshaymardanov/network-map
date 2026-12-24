import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { createBackup, emptyData, isLocked, parseBackup, readAll, replaceAll, sampleData, unlockBackup } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))

// Re-creates the app's lock format so tests can lock any text, including text that is not a backup.
async function lockText(text: string, password: string) {
  const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)))
  let s = ''
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return JSON.stringify({ app: 'network-map', locked: 1, salt: b64(salt), iv: b64(iv), data: btoa(s) })
}

test.each([
  ['unicode and emoji', 'Päivää 🌲🔑 ñandú 東京'],
  ['very long', 'long sample phrase '.repeat(600)],
  ['only spaces', '        '],
  ['quotes and backslashes', `"\\'{}\n\t</script>`],
])('a %s password locks and unlocks', async (_, password) => {
  await replaceAll(sampleData())
  const text = await (await createBackup(new Date(), password)).text()
  expect(text).not.toContain(password)
  expect(isLocked(text)).toBe(true)
  await expect(unlockBackup(text, password + 'x')).rejects.toThrow('wrong-password')
  expect(parseBackup(await unlockBackup(text, password)).people).toHaveLength(60)
}, 20_000)

test('a password that differs only in case or a trailing space does not open the file', async () => {
  const text = await (await createBackup(new Date(), 'Garden Gate')).text()
  await expect(unlockBackup(text, 'garden gate')).rejects.toThrow('wrong-password')
  await expect(unlockBackup(text, 'Garden Gate ')).rejects.toThrow('wrong-password')
})

test('photos survive a locked round trip (base64 in chunks)', async () => {
  const data = sampleData()
  // Made-up photos near the size limit, so the encrypted data spans many 32 KB chunks.
  const photo = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(119_000)
  data.people.slice(0, 20).forEach((p) => { p.photo = photo })
  await replaceAll(data)
  const before = await readAll()
  const text = await (await createBackup(new Date(), 'photo album 1')).text()
  expect(text.length).toBeGreaterThan(20 * 119_000)
  await replaceAll(emptyData())
  await replaceAll(parseBackup(await unlockBackup(text, 'photo album 1')))
  expect(await readAll()).toEqual(before)
}, 20_000)

test('an empty database locks and unlocks', async () => {
  const text = await (await createBackup(new Date(), 'nothing here')).text()
  expect(parseBackup(await unlockBackup(text, 'nothing here'))).toEqual(emptyData())
})

test('only locked: 1 from this app counts as locked', async () => {
  const file = JSON.parse(await (await createBackup(new Date(), 'secret12')).text())
  expect(isLocked(JSON.stringify({ ...file, locked: 2 }))).toBe(false)
  expect(isLocked(JSON.stringify({ ...file, locked: '1' }))).toBe(false)
  expect(isLocked(JSON.stringify({ ...file, locked: true }))).toBe(false)
  expect(isLocked(JSON.stringify({ ...file, app: 'other' }))).toBe(false)
  expect(isLocked(JSON.stringify([file]))).toBe(false)
  expect(isLocked('null')).toBe(false)
  expect(isLocked('')).toBe(false)
  // A future format is not a plain backup either, so restoring it changes nothing.
  expect(() => parseBackup(JSON.stringify({ ...file, locked: 2 }))).toThrow('not-a-backup')
})

test('locked files with missing or broken parts are refused as damaged or wrong', async () => {
  const file = JSON.parse(await (await createBackup(new Date(), 'secret12')).text())
  const without = (k: string) => { const f = { ...file }; delete f[k]; return JSON.stringify(f) }
  for (const k of ['salt', 'iv', 'data']) await expect(unlockBackup(without(k), 'secret12')).rejects.toThrow(/damaged|wrong-password/)
  await expect(unlockBackup(JSON.stringify({ ...file, salt: 'not base64 !!' }), 'secret12')).rejects.toThrow('damaged')
  await expect(unlockBackup(JSON.stringify({ ...file, iv: null }), 'secret12')).rejects.toThrow('damaged')
  await expect(unlockBackup(JSON.stringify({ ...file, data: '' }), 'secret12')).rejects.toThrow(/damaged|wrong-password/)
  await expect(unlockBackup(JSON.stringify({ ...file, data: file.data.slice(0, -8) }), 'secret12')).rejects.toThrow(/damaged|wrong-password/)
  await expect(unlockBackup('null', 'secret12')).rejects.toThrow('damaged')
})

test('a locked file whose content is not a backup is refused after unlocking', async () => {
  const notJson = await lockText('hello there', 'secret12')
  expect(parseBackup.bind(null, await unlockBackup(notJson, 'secret12'))).toThrow('not-a-backup')
  const broken = await lockText(JSON.stringify({ app: 'network-map', version: 1, data: { people: 'x' } }), 'secret12')
  expect(parseBackup.bind(null, await unlockBackup(broken, 'secret12'))).toThrow('damaged')
  const newer = await lockText(JSON.stringify({ app: 'network-map', version: 99, data: {} }), 'secret12')
  expect(parseBackup.bind(null, await unlockBackup(newer, 'secret12'))).toThrow('newer-version')
})

test('unlocking the same file twice gives the same result', async () => {
  await replaceAll(sampleData())
  const text = await (await createBackup(new Date(), 'twice over')).text()
  expect(await unlockBackup(text, 'twice over')).toBe(await unlockBackup(text, 'twice over'))
})

test('unlocking takes a noticeable but short time (600,000 rounds)', async () => {
  const text = await (await createBackup(new Date(), 'timing test')).text()
  const start = performance.now()
  await unlockBackup(text, 'timing test')
  const ms = performance.now() - start
  // Too fast means the rounds were lowered; too slow would freeze a phone.
  expect(ms).toBeGreaterThan(20)
  expect(ms).toBeLessThan(5_000)
})
