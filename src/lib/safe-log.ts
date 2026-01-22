/**
 * Safe Logging - Oculta datos sensibles en logs
 *
 * Previene que información confidencial aparezca en logs del servidor
 */

/**
 * Campos que deben ser ocultados en logs
 */
const SENSITIVE_FIELDS = [
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'apiKey',
  'privateKey',
  'credential',
  'authorization',
  'cookie',
  'session',
]

/**
 * Campos que deben ser parcialmente ocultos (mostrar solo parte)
 */
const PARTIAL_MASK_FIELDS = [
  'email',
  'ruc',
  'dni',
  'phone',
  'telefono',
]

/**
 * Máscara un string mostrando solo los primeros y últimos caracteres
 */
function maskString(str: string, showFirst = 3, showLast = 3): string {
  if (!str || str.length <= showFirst + showLast) {
    return '***'
  }
  return `${str.slice(0, showFirst)}***${str.slice(-showLast)}`
}

/**
 * Máscara un email mostrando solo parte del usuario y dominio
 */
function maskEmail(email: string): string {
  const parts = email.split('@')
  if (parts.length !== 2) return '***@***'

  const user = parts[0]
  const domain = parts[1]

  const maskedUser = user.length > 2 ? `${user[0]}***${user[user.length - 1]}` : '***'
  const domainParts = domain.split('.')
  const maskedDomain = domainParts.length > 1
    ? `***.${domainParts[domainParts.length - 1]}`
    : '***'

  return `${maskedUser}@${maskedDomain}`
}

/**
 * Sanitiza un objeto para logging seguro
 */
export function sanitizeForLog(obj: any, depth = 0): any {
  if (depth > 5) return '[NESTED_TOO_DEEP]'

  if (obj === null || obj === undefined) return obj

  if (typeof obj === 'string') return obj

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForLog(item, depth + 1))
  }

  if (typeof obj === 'object') {
    const sanitized: Record<string, any> = {}

    for (const key of Object.keys(obj)) {
      const lowerKey = key.toLowerCase()

      // Campos completamente sensibles - ocultar totalmente
      if (SENSITIVE_FIELDS.some((field) => lowerKey.includes(field.toLowerCase()))) {
        sanitized[key] = '[REDACTED]'
        continue
      }

      // Campos parcialmente sensibles - mostrar parcialmente
      if (PARTIAL_MASK_FIELDS.some((field) => lowerKey.includes(field.toLowerCase()))) {
        const value = obj[key]
        if (typeof value === 'string') {
          if (lowerKey.includes('email')) {
            sanitized[key] = maskEmail(value)
          } else {
            sanitized[key] = maskString(value)
          }
        } else {
          sanitized[key] = '[REDACTED]'
        }
        continue
      }

      // Otros campos - recursivamente sanitizar
      sanitized[key] = sanitizeForLog(obj[key], depth + 1)
    }

    return sanitized
  }

  return obj
}

/**
 * Logger seguro que automáticamente sanitiza datos
 */
export const safeLog = {
  info: (message: string, data?: any) => {
    if (data) {
      console.log(message, sanitizeForLog(data))
    } else {
      console.log(message)
    }
  },

  warn: (message: string, data?: any) => {
    if (data) {
      console.warn(message, sanitizeForLog(data))
    } else {
      console.warn(message)
    }
  },

  error: (message: string, error?: any) => {
    if (error) {
      // Para errores, solo mostrar mensaje, no el stack completo con datos
      const sanitizedError = {
        message: error.message || error,
        name: error.name,
        // No incluir stack en producción
        ...(process.env.NODE_ENV === 'development' && { stack: error.stack }),
      }
      console.error(message, sanitizedError)
    } else {
      console.error(message)
    }
  },

  debug: (message: string, data?: any) => {
    if (process.env.NODE_ENV === 'development') {
      if (data) {
        console.log(`[DEBUG] ${message}`, sanitizeForLog(data))
      } else {
        console.log(`[DEBUG] ${message}`)
      }
    }
  },
}

/**
 * Reemplaza console.log en producción con versión segura
 * Usar solo si se quiere aplicar globalmente
 */
export function enableSafeLogging(): void {
  if (process.env.NODE_ENV === 'production') {
    const originalLog = console.log
    const originalWarn = console.warn
    const originalError = console.error

    console.log = (...args: any[]) => {
      originalLog(...args.map((arg) => (typeof arg === 'object' ? sanitizeForLog(arg) : arg)))
    }

    console.warn = (...args: any[]) => {
      originalWarn(...args.map((arg) => (typeof arg === 'object' ? sanitizeForLog(arg) : arg)))
    }

    console.error = (...args: any[]) => {
      originalError(...args.map((arg) => (typeof arg === 'object' ? sanitizeForLog(arg) : arg)))
    }
  }
}
