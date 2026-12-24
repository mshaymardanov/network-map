import { createBackup, saveSettings } from '../data'

/** Returns false if the user closed the share sheet without saving. */
export async function saveBackup(password = ''): Promise<boolean> {
  const file = await createBackup(new Date(), password)
  // On iPhone and iPad the share sheet ("Save to Files") is the reliable way out of a pinned app.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }) } catch (e) {
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
  } else {
    const url = URL.createObjectURL(file)
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  try { saveSettings({ lastBackup: new Date().toISOString() }) } catch { /* the backup itself worked; only its date is lost */ }
  return true
}
