/**
 * Rate Limiting - Protección contra abuso de APIs
 *
 * Implementación en memoria para desarrollo/producción básica.
 * Para alta escala, considerar usar Redis.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createLogger } from './logger'

const log = createLogger('rate-limit')

interface RateLimitEntry {
  count: number
  resetTime: number
}

// Almacenamiento en memoria (se reinicia con cada deploy)
const rateLimitStore = new Map<string, RateLimitEntry>()

// Limpieza periódica de entradas expiradas (cada 5 minutos)
// .unref() evita que el timer mantenga vivo el proceso de Node.js
setInterval(
  () => {
    const now = Date.now()
    for (const [key, entry] of rateLimitStore.entries()) {
      if (entry.resetTime < now) {
        rateLimitStore.delete(key)
      }
    }
  },
  5 * 60 * 1000
).unref()

export interface RateLimitConfig {
  /** Número máximo de requests permitidos en la ventana */
  maxRequests: number
  /** Duración de la ventana en milisegundos */
  windowMs: number
  /** Prefijo para identificar el tipo de rate limit */
  prefix?: string
}

// Configuraciones predefinidas para diferentes endpoints
export const RATE_LIMIT_CONFIGS = {
  // Login: 5 intentos por minuto (protege contra fuerza bruta)
  login: {
    maxRequests: 5,
    windowMs: 60 * 1000, // 1 minuto
    prefix: 'login',
  },
  // Password reset: 3 intentos por hora
  passwordReset: {
    maxRequests: 3,
    windowMs: 60 * 60 * 1000, // 1 hora
    prefix: 'pwd-reset',
  },
  // Upload: 5 uploads por minuto por usuario (reducido de 30 para prevenir OOM por OCR concurrente)
  upload: {
    maxRequests: 5,
    windowMs: 60 * 1000, // 1 minuto
    prefix: 'upload',
  },
  // Bulk actions: 10 por minuto
  bulkActions: {
    maxRequests: 10,
    windowMs: 60 * 1000, // 1 minuto
    prefix: 'bulk',
  },
  // OCR: 10 procesados por minuto (consume API externa costosa)
  ocr: {
    maxRequests: 10,
    windowMs: 60 * 1000, // 1 minuto
    prefix: 'ocr',
  },
  // API general: 100 requests por minuto
  api: {
    maxRequests: 100,
    windowMs: 60 * 1000, // 1 minuto
    prefix: 'api',
  },
} as const

/**
 * Obtiene el identificador del cliente (IP o userId)
 */
export function getClientIdentifier(request: NextRequest, userId?: string): string {
  // Preferir userId si está disponible (más preciso)
  if (userId) return userId

  // Usar IP como fallback
  const forwarded = request.headers.get('x-forwarded-for')
  const ip = forwarded ? forwarded.split(',')[0].trim() : request.headers.get('x-real-ip') || 'unknown'
  return ip
}

/**
 * Verifica el rate limit y retorna si la request está permitida
 */
export function checkRateLimit(
  identifier: string,
  config: RateLimitConfig
): { allowed: boolean; remaining: number; resetIn: number } {
  const key = `${config.prefix || 'default'}:${identifier}`
  const now = Date.now()

  let entry = rateLimitStore.get(key)

  // Si no existe entrada o ya expiró, crear nueva
  if (!entry || entry.resetTime < now) {
    entry = {
      count: 1,
      resetTime: now + config.windowMs,
    }
    rateLimitStore.set(key, entry)
    return {
      allowed: true,
      remaining: config.maxRequests - 1,
      resetIn: config.windowMs,
    }
  }

  // Incrementar contador
  entry.count++

  const allowed = entry.count <= config.maxRequests
  const remaining = Math.max(0, config.maxRequests - entry.count)
  const resetIn = entry.resetTime - now

  return { allowed, remaining, resetIn }
}

/**
 * Middleware de rate limiting para usar en API routes
 */
export function rateLimitMiddleware(
  request: NextRequest,
  config: RateLimitConfig,
  userId?: string
): NextResponse | null {
  const identifier = getClientIdentifier(request, userId)
  const result = checkRateLimit(identifier, config)

  if (!result.allowed) {
    log.warn(`Rate limit excedido: ${config.prefix || 'default'} - ${identifier}`)
    return NextResponse.json(
      {
        error: 'Demasiadas solicitudes. Por favor espera antes de intentar de nuevo.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: Math.ceil(result.resetIn / 1000),
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil(result.resetIn / 1000)),
          'X-RateLimit-Limit': String(config.maxRequests),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(Math.ceil(result.resetIn / 1000)),
        },
      }
    )
  }

  // Request permitida, retornar null para continuar
  return null
}

/**
 * Helper para agregar headers de rate limit a respuestas exitosas
 */
export function addRateLimitHeaders(response: NextResponse, config: RateLimitConfig, identifier: string): NextResponse {
  const key = `${config.prefix || 'default'}:${identifier}`
  const entry = rateLimitStore.get(key)

  if (entry) {
    const remaining = Math.max(0, config.maxRequests - entry.count)
    const resetIn = Math.ceil((entry.resetTime - Date.now()) / 1000)

    response.headers.set('X-RateLimit-Limit', String(config.maxRequests))
    response.headers.set('X-RateLimit-Remaining', String(remaining))
    response.headers.set('X-RateLimit-Reset', String(resetIn))
  }

  return response
}
