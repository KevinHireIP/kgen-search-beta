import { Component, StrictMode } from 'react'
import type { ReactNode, ErrorInfo } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// ── Dev Error Boundary — shows crash details instead of blank page ─────────────
class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info)
  }
  override render() {
    if (this.state.error) {
      return (
        <div style={{ fontFamily: 'monospace', padding: 32, background: '#fff1f0', color: '#a00', minHeight: '100vh' }}>
          <h2 style={{ marginBottom: 16 }}>⚠️ Runtime Error (dev only)</h2>
          <pre style={{ background: '#fff', padding: 16, borderRadius: 8, whiteSpace: 'pre-wrap', wordBreak: 'break-all', border: '1px solid #fca5a5' }}>
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack}
          </pre>
        </div>
      )
    }
    return this.props.children
  }
}

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Root element #root not found in index.html')

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
