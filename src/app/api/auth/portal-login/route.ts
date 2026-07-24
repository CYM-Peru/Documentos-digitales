import { NextRequest, NextResponse } from 'next/server'
import jwt from 'jsonwebtoken'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'

function getPortalJwtSecret(): string {
  const secret = process.env.PORTAL_JWT_SECRET
  if (!secret) {
    throw new Error('PORTAL_JWT_SECRET environment variable is required')
  }
  return secret
}

// Host público FIJO (no usar request.url porque puede dar 0.0.0.0:3010 detrás de nginx)
const PUBLIC_BASE = 'https://aplicaciones.azaleia.com.pe'

function sanitizeReturnUrl(raw: string | null): string {
  const fallback = `${PUBLIC_BASE}/gestiondocumentos`
  if (!raw) return fallback
  try {
    const u = new URL(raw, PUBLIC_BASE)
    // Solo permitir host de aplicaciones.azaleia.com.pe y path bajo /gestiondocumentos
    if (u.host === 'aplicaciones.azaleia.com.pe' && u.pathname.startsWith('/gestiondocumentos')) {
      // Defensa anti-loop: nunca redirigir a /login después de setear la cookie.
      // La página /login ejecuta SSO bouncing al portal y volvería a entrar acá.
      const path = u.pathname.replace(/\/+$/, '')
      if (path === '/gestiondocumentos/login') {
        return fallback
      }
      return u.toString()
    }
  } catch {
    /* ignore */
  }
  return fallback
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const token = searchParams.get('token')
    const returnUrl = sanitizeReturnUrl(searchParams.get('return'))

    if (!token) {
      return NextResponse.redirect(`${PUBLIC_BASE}/gestiondocumentos/login`)
    }

    // Verificar el token de auto-login (firmado por portal-service, 30s de vida)
    let payload: any
    try {
      payload = jwt.verify(token, getPortalJwtSecret())
    } catch {
      return NextResponse.redirect(`${PUBLIC_BASE}/gestiondocumentos/login?error=token_expired`)
    }

    if (payload.purpose !== 'auto_login' || payload.targetApp !== 'gestion-documentos') {
      return NextResponse.redirect(`${PUBLIC_BASE}/gestiondocumentos/login?error=invalid_token`)
    }

    // Buscar usuario de Gestión Documentos por ID
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { organization: true },
    })

    if (!user || !user.active) {
      return NextResponse.redirect(`${PUBLIC_BASE}/gestiondocumentos/login?error=user_not_found`)
    }

    // Generar token de sesión NextAuth
    const sessionToken = await encode({
      token: {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: user.organization.name,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
      },
      secret: process.env.NEXTAUTH_SECRET!,
    })

    // Redirect a la URL solicitada (URL absoluta con host público, no request.url)
    const response = NextResponse.redirect(returnUrl)

    response.cookies.set('__Secure-next-auth.session-token', sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/gestiondocumentos',
      maxAge: 8 * 60 * 60,
    })

    return response
  } catch (error) {
    console.error('[Portal Login] Error:', error)
    // Diferenciar fallos de infraestructura/BD (Prisma P1xxx = conexión/auth,
    // P2024 = pool agotado) de errores de aplicación. La página /login frena el
    // rebote SSO ante CUALQUIER ?error= (ver login/page.tsx, defensa anti-loop),
    // pero distinguir el motivo da un mensaje preciso al usuario.
    const code = (error as { code?: string } | null)?.code
    const dbDown = typeof code === 'string' && (/^P1\d{3}$/.test(code) || code === 'P2024')
    const reason = dbDown ? 'service_unavailable' : 'internal'
    return NextResponse.redirect(`${PUBLIC_BASE}/gestiondocumentos/login?error=${reason}`)
  }
}
