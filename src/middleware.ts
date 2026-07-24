import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Middleware centralizado de Next.js
 * Aplica validación CSRF a todos los requests mutantes (POST, PUT, PATCH, DELETE) a /api/
 */
export function middleware(request: NextRequest) {
  const { method, nextUrl } = request
  const isApiRoute = nextUrl.pathname.startsWith('/api/')
  const isMutatingMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)

  // Solo validar CSRF en requests mutantes a API routes
  if (isApiRoute && isMutatingMethod) {
    // Excluir NextAuth routes (manejan su propio CSRF)
    if (nextUrl.pathname.startsWith('/api/auth/')) {
      return NextResponse.next()
    }

    // Excluir API pública (usa API key, no cookies)
    if (nextUrl.pathname.startsWith('/api/public/')) {
      return NextResponse.next()
    }

    // Excluir quick-action (usa tokens de un solo uso, no cookies)
    if (nextUrl.pathname.startsWith('/api/quick-action/')) {
      return NextResponse.next()
    }

    // Excluir webhook de Evolution API (valida por API key en header)
    if (nextUrl.pathname.startsWith('/api/webhooks/')) {
      return NextResponse.next()
    }

    // En desarrollo, permitir todas las requests
    if (process.env.NODE_ENV === 'development') {
      return NextResponse.next()
    }

    // Validar Origin o Referer
    const origin = request.headers.get('origin')
    const referer = request.headers.get('referer')

    let allowedHost = 'aplicaciones.azaleia.com.pe'
    try {
      if (process.env.NEXTAUTH_URL) {
        allowedHost = new URL(process.env.NEXTAUTH_URL).host
      }
    } catch {
      // Si NEXTAUTH_URL es malformado, usar fallback
    }

    let isValid = false

    if (origin) {
      try {
        isValid = new URL(origin).host === allowedHost
      } catch {
        isValid = false
      }
    } else if (referer) {
      try {
        isValid = new URL(referer).host === allowedHost
      } catch {
        isValid = false
      }
    }
    // Si no hay Origin ni Referer, rechazar en producción para requests mutantes
    // (browsers siempre envían Origin en requests cross-origin POST)

    if (!isValid) {
      return NextResponse.json({ error: 'Forbidden - Invalid origin', code: 'CSRF_ERROR' }, { status: 403 })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: '/api/:path*',
}
