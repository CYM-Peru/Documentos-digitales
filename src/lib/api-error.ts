import { NextResponse } from 'next/server'
import { logger } from './logger'

/**
 * Clase de error tipada para API routes.
 * Permite lanzar errores con status code y generar respuestas consistentes.
 *
 * Uso en API routes:
 *   throw ApiError.badRequest('Campo requerido: email')
 *   throw ApiError.notFound('Factura no encontrada')
 *   throw ApiError.forbidden('Sin permisos para esta operación')
 *
 * En el catch block:
 *   return ApiError.handle(error, 'invoices')
 */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(statusCode: number, message: string, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code || statusCodeToCode(statusCode)
  }

  /**
   * Genera un NextResponse con el error formateado
   */
  toResponse(): NextResponse {
    return NextResponse.json({ error: this.message, code: this.code }, { status: this.statusCode })
  }

  // ---- Factory methods ----

  static badRequest(message = 'Solicitud inválida'): ApiError {
    return new ApiError(400, message, 'BAD_REQUEST')
  }

  static unauthorized(message = 'No autenticado'): ApiError {
    return new ApiError(401, message, 'UNAUTHORIZED')
  }

  static forbidden(message = 'Sin permisos para esta operación'): ApiError {
    return new ApiError(403, message, 'FORBIDDEN')
  }

  static notFound(message = 'Recurso no encontrado'): ApiError {
    return new ApiError(404, message, 'NOT_FOUND')
  }

  static conflict(message = 'Conflicto con el estado actual'): ApiError {
    return new ApiError(409, message, 'CONFLICT')
  }

  static internal(message = 'Error interno del servidor'): ApiError {
    return new ApiError(500, message, 'INTERNAL_ERROR')
  }

  /**
   * Handler centralizado para catch blocks en API routes.
   * - Si es ApiError, devuelve su respuesta directamente.
   * - Si es otro error, loguea y devuelve 500 genérico.
   *
   * @param error - El error capturado
   * @param module - Nombre del módulo para logging (ej: 'invoices', 'planillas')
   * @param fallbackMessage - Mensaje genérico para errores no controlados
   */
  static handle(error: unknown, module: string, fallbackMessage = 'Error interno del servidor'): NextResponse {
    if (error instanceof ApiError) {
      logger.warn(module, `ApiError ${error.statusCode}: ${error.message}`)
      return error.toResponse()
    }

    logger.error(module, 'Error no controlado', error)
    return NextResponse.json({ error: fallbackMessage, code: 'INTERNAL_ERROR' }, { status: 500 })
  }
}

function statusCodeToCode(status: number): string {
  const map: Record<number, string> = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    500: 'INTERNAL_ERROR',
  }
  return map[status] || 'UNKNOWN_ERROR'
}
