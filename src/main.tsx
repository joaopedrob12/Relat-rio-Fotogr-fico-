import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import './estilo.css'

createRoot(document.getElementById('raiz')!).render(<StrictMode><HashRouter><App /></HashRouter></StrictMode>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => {
    const avisar = () => { if (r.waiting && navigator.serviceWorker.controller) window.dispatchEvent(new CustomEvent('nova-versao', { detail: r.waiting })) }
    avisar()
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', avisar))
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine) void r.update().catch(() => {}) })
  })
}
