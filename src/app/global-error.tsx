'use client'

import { AlertTriangle } from '@/lib/icons'

/**
 * Global Error Boundary - Captura errores en el root layout
 * Solo se muestra cuando hay errores críticos que afectan todo el layout
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html>
      <body>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#fef2f2',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ textAlign: 'center', padding: '2rem', maxWidth: '400px' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                backgroundColor: '#ef4444',
                borderRadius: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
                color: 'white',
              }}
            >
              <AlertTriangle style={{ width: '32px', height: '32px' }} />
            </div>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1f2937', marginBottom: '0.5rem' }}>
              Error del Sistema
            </h2>
            <p style={{ color: '#6b7280', marginBottom: '1.5rem' }}>
              Ocurrió un error crítico. Por favor recarga la página.
            </p>
            <button
              onClick={reset}
              style={{
                padding: '12px 24px',
                backgroundColor: '#f59e0b',
                color: 'white',
                border: 'none',
                borderRadius: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                marginRight: '8px',
              }}
            >
              Recargar
            </button>
            <a
              href="/gestiondocumentos"
              style={{
                padding: '12px 24px',
                backgroundColor: 'white',
                color: '#374151',
                border: '2px solid #e5e7eb',
                borderRadius: '12px',
                fontWeight: '600',
                textDecoration: 'none',
                display: 'inline-block',
              }}
            >
              Ir al inicio
            </a>
          </div>
        </div>
      </body>
    </html>
  )
}
