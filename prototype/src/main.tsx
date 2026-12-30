import { createRoot } from 'react-dom/client'
import '@fontsource-variable/source-serif-4/opsz.css'
import '@fontsource-variable/source-serif-4/opsz-italic.css'
import '@fontsource-variable/newsreader/opsz.css'
import '@fontsource-variable/newsreader/opsz-italic.css'
import '@fontsource-variable/literata/opsz.css'
import '@fontsource-variable/literata/opsz-italic.css'
import '@fontsource-variable/geist'
import './styles/tokens.css'
import './styles/rulers.css'
import './styles/base.css'
import { App } from './app/App'

createRoot(document.getElementById('root')!).render(<App />)
