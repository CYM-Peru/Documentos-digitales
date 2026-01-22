import { NextRequest } from 'next/server'

/**
 * Valida que la request venga del mismo origen (protección CSRF básica)
 * Retorna true si es válida, false si es sospechosa
 */
export function validateOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')

  // En desarrollo, permitir localhost
  if (process.env.NODE_ENV === 'development') {
    return true
  }

  // Obtener el host permitido
  const allowedHost = process.env.NEXTAUTH_URL
    ? new URL(process.env.NEXTAUTH_URL).host
    : 'cockpit.azaleia.com.pe'

  // Validar origin si existe
  if (origin) {
    try {
      const originHost = new URL(origin).host
      if (originHost !== allowedHost) {
        console.warn(`⚠️ CSRF: Origin no válido - ${origin}`)
        return false
      }
    } catch {
      return false
    }
  }

  // Validar referer si existe y no hay origin
  if (!origin && referer) {
    try {
      const refererHost = new URL(referer).host
      if (refererHost !== allowedHost) {
        console.warn(`⚠️ CSRF: Referer no válido - ${referer}`)
        return false
      }
    } catch {
      return false
    }
  }

  // Si no hay ni origin ni referer, es sospechoso para requests de browser
  // Pero permitimos porque algunas requests legítimas (ej: desde Postman) no lo tienen
  return true
}

/**
 * Respuesta estándar para CSRF inválido
 */
export const CSRF_ERROR_RESPONSE = {
  error: 'Forbidden - Invalid origin',
  code: 'CSRF_ERROR'
}
