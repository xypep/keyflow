import React from 'react'
import ReactDOM from 'react-dom/client'
import { installBridge } from './services/bridge'
import { loadDocuments } from './services/storage'
import './styles/base.css'
import './styles/screens/loading.css'
import './styles/screens/dashboard.css'
import './styles/screens/macros.css'
import './styles/screens/insights.css'
import './styles/screens/history.css'
import './styles/screens/agent.css'
import './styles/screens/test.css'
import './styles/screens/recorder.css'
import './styles/screens/templates.css'
import './styles/screens/import.css'
import './styles/screens/settings.css'
import './styles/app.css'

async function start() {
  installBridge()
  // Without it the start animation begins in another font
  const font = document.fonts.load('14px Inter').catch(() => {})
  // The stores read their data when they are imported
  await loadDocuments()
  const { default: App } = await import('./App')
  const { startAppearance } = await import('./store/uiStore')
  startAppearance()
  await font
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

void start()
