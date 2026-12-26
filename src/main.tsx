import { render } from 'preact'
import { App } from './ui/App'
import { applyTheme } from './ui/theme'
import './ui/styles.css'

applyTheme()

render(<App />, document.getElementById('app')!)

// A new version: look for one each time the app comes back into view (iPhone keeps a pinned app running for days).
// It is switched to only on the map with nothing open, so nothing typed is ever lost; otherwise at the next return.
const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined
const had = !!sw?.controller // the very first install is not an update
let fresh = false
const calm = () => !!document.querySelector('.home') && !document.querySelector('.home .sheet, .home .toast, input:focus, textarea:focus')
const apply = () => { if (fresh && calm()) location.reload() }
sw?.addEventListener('controllerchange', () => { fresh = had; apply() })
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  apply()
  sw?.getRegistration().then((r) => r?.update()).catch(() => {}) // offline: try again next time
})
