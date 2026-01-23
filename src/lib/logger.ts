/**
 * Logger con niveles para controlar verbosidad en producción
 *
 * Niveles:
 * - error: Siempre se muestra (errores críticos)
 * - warn: Advertencias importantes
 * - info: Información general (deshabilitado en producción)
 * - debug: Información detallada de debugging (solo desarrollo)
 *
 * En producción, solo se muestran error y warn.
 * En desarrollo, se muestran todos los niveles.
 */

const isProduction = process.env.NODE_ENV === 'production'
const LOG_LEVEL = process.env.LOG_LEVEL || (isProduction ? 'warn' : 'debug')

const levels: Record<string, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
}

const currentLevel = levels[LOG_LEVEL] ?? levels.info

function shouldLog(level: string): boolean {
  return levels[level] <= currentLevel
}

function formatMessage(level: string, module: string, message: string, data?: any): string {
  const timestamp = new Date().toISOString()
  const prefix = `[${timestamp}] [${level.toUpperCase()}] [${module}]`
  return data ? `${prefix} ${message}` : `${prefix} ${message}`
}

export const logger = {
  /**
   * Log de error - siempre se muestra
   */
  error: (module: string, message: string, data?: any) => {
    if (shouldLog('error')) {
      console.error(formatMessage('error', module, message), data ?? '')
    }
  },

  /**
   * Log de advertencia
   */
  warn: (module: string, message: string, data?: any) => {
    if (shouldLog('warn')) {
      console.warn(formatMessage('warn', module, message), data ?? '')
    }
  },

  /**
   * Log informativo - deshabilitado en producción por defecto
   */
  info: (module: string, message: string, data?: any) => {
    if (shouldLog('info')) {
      console.log(formatMessage('info', module, message), data ?? '')
    }
  },

  /**
   * Log de debug - solo en desarrollo
   */
  debug: (module: string, message: string, data?: any) => {
    if (shouldLog('debug')) {
      console.log(formatMessage('debug', module, message), data ?? '')
    }
  },
}

/**
 * Crea un logger específico para un módulo
 * @param module - Nombre del módulo
 * @returns Logger con el módulo preconfigurado
 */
export function createLogger(module: string) {
  return {
    error: (message: string, data?: any) => logger.error(module, message, data),
    warn: (message: string, data?: any) => logger.warn(module, message, data),
    info: (message: string, data?: any) => logger.info(module, message, data),
    debug: (message: string, data?: any) => logger.debug(module, message, data),
  }
}

/**
 * Extrae el mensaje de error de forma segura
 * Útil para manejar errores en catch blocks sin usar `any`
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  return 'Unknown error occurred'
}

/**
 * Formatea un error para logging/response
 */
export function formatError(error: unknown, context?: string): string {
  const message = getErrorMessage(error)
  return context ? `${context}: ${message}` : message
}

export default logger
