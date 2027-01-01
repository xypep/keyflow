import React from 'react'
import ReactDOM from 'react-dom/client'
import { installBridge } from './services/bridge'
import { loadDocuments } from './services/storage'
import './styles/global.css'

async function start() {
  installBridge()
  // The stores read their data when they are imported
  await loadDocuments()
  const { default: App } = await import('./App')
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

void start()
