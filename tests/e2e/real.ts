import type { Page } from '@playwright/test'

/**
 * Turns the loaded sample people into "real" data by marking their projects as typed, so the app treats them
 * like the user's own: no sample bar, and the backup reminder (and what follows it) shows. Call it on the
 * Settings screen after "Load sample people", before going to the map, which reads this when it opens.
 */
export const makeReal = (page: Page) => page.evaluate(() => new Promise<void>((ok, fail) => {
  const r = indexedDB.open('network-map')
  r.onerror = () => fail(r.error)
  r.onsuccess = () => {
    const tx = r.result.transaction('projects', 'readwrite'), store = tx.objectStore('projects'), all = store.getAll()
    all.onsuccess = () => { for (const p of all.result) store.put({ ...p, source: 'typed' }) }
    tx.oncomplete = () => { r.result.close(); ok() }
    tx.onerror = () => fail(tx.error)
  }
}))
