import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'

// Two front ends share the same Firebase data:
//   /classic  -> the original interface, unchanged
//   anything else -> the Spentro redesign
const ClassicApp = lazy(() => import('./App'))
const SpentroApp = lazy(() => import('./v2/V2App'))

const path = window.location.pathname
const isClassic = path === '/classic' || path.startsWith('/classic/')

// Home-screen app. Chrome offers installing through this event (it can fire
// before the screens load), so keep it for the "Install app" guide.
window.addEventListener('beforeinstallprompt', (event) => {
  window.__spentroInstall = event
  window.dispatchEvent(new Event('spentro-install'))
})
window.addEventListener('appinstalled', () => {
  window.__spentroInstall = null
  window.__spentroInstalled = true
  window.dispatchEvent(new Event('spentro-install'))
})
// The service worker only runs in the built app, never on the dev server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Spentro: offline support unavailable', error))
  })
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {isClassic ? <ClassicApp /> : <SpentroApp />}
    </Suspense>
  </React.StrictMode>,
)
