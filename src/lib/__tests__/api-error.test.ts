import { describe, it, expect, vi } from 'vitest'

// Mock logger
vi.mock('../logger', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
  },
}))

import { ApiError } from '../api-error'

describe('ApiError', () => {
  describe('factory methods', () => {
    it('badRequest crea error 400', () => {
      const error = ApiError.badRequest('Campo faltante')
      expect(error.statusCode).toBe(400)
      expect(error.message).toBe('Campo faltante')
      expect(error.code).toBe('BAD_REQUEST')
    })

    it('unauthorized crea error 401', () => {
      const error = ApiError.unauthorized()
      expect(error.statusCode).toBe(401)
      expect(error.code).toBe('UNAUTHORIZED')
    })

    it('forbidden crea error 403', () => {
      const error = ApiError.forbidden()
      expect(error.statusCode).toBe(403)
      expect(error.code).toBe('FORBIDDEN')
    })

    it('notFound crea error 404', () => {
      const error = ApiError.notFound('Factura no encontrada')
      expect(error.statusCode).toBe(404)
      expect(error.message).toBe('Factura no encontrada')
      expect(error.code).toBe('NOT_FOUND')
    })

    it('conflict crea error 409', () => {
      const error = ApiError.conflict()
      expect(error.statusCode).toBe(409)
      expect(error.code).toBe('CONFLICT')
    })

    it('internal crea error 500', () => {
      const error = ApiError.internal()
      expect(error.statusCode).toBe(500)
      expect(error.code).toBe('INTERNAL_ERROR')
    })
  })

  describe('toResponse', () => {
    it('genera NextResponse con status correcto', async () => {
      const error = ApiError.notFound('No existe')
      const response = error.toResponse()
      expect(response.status).toBe(404)
      const body = await response.json()
      expect(body.error).toBe('No existe')
      expect(body.code).toBe('NOT_FOUND')
    })
  })

  describe('handle', () => {
    it('maneja ApiError directamente', async () => {
      const apiError = ApiError.badRequest('Campo inválido')
      const response = ApiError.handle(apiError, 'test')
      expect(response.status).toBe(400)
      const body = await response.json()
      expect(body.error).toBe('Campo inválido')
    })

    it('maneja errores genéricos con 500', async () => {
      const genericError = new Error('DB connection failed')
      const response = ApiError.handle(genericError, 'test')
      expect(response.status).toBe(500)
      const body = await response.json()
      expect(body.error).toBe('Error interno del servidor')
      expect(body.code).toBe('INTERNAL_ERROR')
    })

    it('usa fallbackMessage personalizado', async () => {
      const error = new Error('fail')
      const response = ApiError.handle(error, 'test', 'Error al procesar facturas')
      const body = await response.json()
      expect(body.error).toBe('Error al procesar facturas')
    })

    it('maneja errores no-Error (strings, objetos)', async () => {
      const response = ApiError.handle('string error', 'test')
      expect(response.status).toBe(500)
    })
  })

  describe('es instanceof Error', () => {
    it('extiende Error correctamente', () => {
      const error = ApiError.badRequest()
      expect(error).toBeInstanceOf(Error)
      expect(error).toBeInstanceOf(ApiError)
      expect(error.name).toBe('ApiError')
    })
  })
})
