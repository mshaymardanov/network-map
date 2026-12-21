import { render } from 'preact'
import { App } from './ui/App'
import { applyTheme } from './ui/theme'
import './ui/styles.css'

applyTheme()
navigator.storage?.persist?.() // asks the browser not to clear the data by itself

render(<App />, document.getElementById('app')!)
