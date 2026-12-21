import { getSettings, relationshipTypes, type Mode } from '../data'

export const device = matchMedia('(prefers-color-scheme: dark)')

export function applyTheme() {
  const { theme, colours } = getSettings(), root = document.documentElement
  const mode: Mode = theme === 'auto' ? (device.matches ? 'dark' : 'light') : theme
  root.dataset.mode = mode
  for (const type of relationshipTypes) {
    root.style.removeProperty(`--${type}`)
    const own = colours[mode][type]
    if (own) root.style.setProperty(`--${type}`, own)
  }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg2').trim())
  return mode
}
device.addEventListener('change', applyTheme)
