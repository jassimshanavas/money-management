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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {isClassic ? <ClassicApp /> : <SpentroApp />}
    </Suspense>
  </React.StrictMode>,
)
