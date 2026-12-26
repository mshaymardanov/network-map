import { render } from 'preact'
import { App } from './ui/App'
import { applyTheme } from './ui/theme'
import './ui/styles.css'

applyTheme()

render(<App />, document.getElementById('app')!)
