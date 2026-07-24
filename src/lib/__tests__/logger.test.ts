import { describe, it, expect } from 'vitest'
import { getErrorMessage, formatError } from '../logger'

describe('logger utilities', () => {
  describe('getErrorMessage', () => {
    it('extrae mensaje de Error instance', () => {
      const error = new Error('Test error message')
      expect(getErrorMessage(error)).toBe('Test error message')
    })

    it('extrae mensaje de TypeError instance', () => {
      const error = new TypeError('Type error message')
      expect(getErrorMessage(error)).toBe('Type error message')
    })

    it('extrae mensaje de RangeError instance', () => {
      const error = new RangeError('Range error message')
      expect(getErrorMessage(error)).toBe('Range error message')
    })

    it('convierte string a mensaje', () => {
      expect(getErrorMessage('Simple error string')).toBe('Simple error string')
    })

    it('maneja null', () => {
      expect(getErrorMessage(null)).toBe('Unknown error occurred')
    })

    it('maneja undefined', () => {
      expect(getErrorMessage(undefined)).toBe('Unknown error occurred')
    })

    it('maneja objetos con message property', () => {
      const error = { message: 'Custom error message' }
      expect(getErrorMessage(error)).toBe('Custom error message')
    })

    it('maneja objetos con message numérico', () => {
      const error = { message: 404 }
      expect(getErrorMessage(error)).toBe('404')
    })

    it('maneja objetos con message null', () => {
      const error = { message: null }
      expect(getErrorMessage(error)).toBe('null')
    })

    it('maneja objetos con message undefined', () => {
      const error = { message: undefined }
      expect(getErrorMessage(error)).toBe('undefined')
    })

    it('maneja objetos sin message property', () => {
      const error = { code: 500, details: 'Server error' }
      expect(getErrorMessage(error)).toBe('Unknown error occurred')
    })

    it('maneja números', () => {
      expect(getErrorMessage(404)).toBe('Unknown error occurred')
    })

    it('maneja booleanos', () => {
      expect(getErrorMessage(false)).toBe('Unknown error occurred')
      expect(getErrorMessage(true)).toBe('Unknown error occurred')
    })

    it('maneja arrays', () => {
      expect(getErrorMessage([])).toBe('Unknown error occurred')
      expect(getErrorMessage(['error'])).toBe('Unknown error occurred')
    })

    it('maneja objetos vacíos', () => {
      expect(getErrorMessage({})).toBe('Unknown error occurred')
    })

    it('maneja Error sin mensaje', () => {
      const error = new Error()
      expect(getErrorMessage(error)).toBe('')
    })

    it('maneja strings vacías', () => {
      expect(getErrorMessage('')).toBe('')
    })

    it('preserva mensajes largos', () => {
      const longMessage = 'A'.repeat(1000)
      const error = new Error(longMessage)
      expect(getErrorMessage(error)).toBe(longMessage)
    })

    it('maneja mensajes con caracteres especiales', () => {
      const error = new Error('Error: \n\t Special chars @#$%')
      expect(getErrorMessage(error)).toBe('Error: \n\t Special chars @#$%')
    })

    it('maneja objetos con message como función (edge case)', () => {
      const error = { message: () => 'Function message' }
      expect(getErrorMessage(error)).toContain('Function')
    })

    it('maneja custom error classes', () => {
      class CustomError extends Error {
        constructor(message: string) {
          super(message)
          this.name = 'CustomError'
        }
      }
      const error = new CustomError('Custom error')
      expect(getErrorMessage(error)).toBe('Custom error')
    })
  })

  describe('formatError', () => {
    it('formatea Error con mensaje simple', () => {
      const error = new Error('Test error')
      expect(formatError(error)).toBe('Test error')
    })

    it('formatea string error', () => {
      expect(formatError('Simple error')).toBe('Simple error')
    })

    it('formatea objeto desconocido', () => {
      expect(formatError(null)).toBe('Unknown error occurred')
      expect(formatError(undefined)).toBe('Unknown error occurred')
      expect(formatError({})).toBe('Unknown error occurred')
    })

    it('añade contexto cuando se proporciona', () => {
      const error = new Error('Database connection failed')
      expect(formatError(error, 'DB Operation')).toBe('DB Operation: Database connection failed')
    })

    it('añade contexto a string error', () => {
      expect(formatError('Connection timeout', 'Network')).toBe('Network: Connection timeout')
    })

    it('añade contexto a unknown error', () => {
      expect(formatError(null, 'Processing')).toBe('Processing: Unknown error occurred')
    })

    it('maneja contexto vacío', () => {
      const error = new Error('Test error')
      expect(formatError(error, '')).toBe('Test error')
    })

    it('maneja contexto con espacios', () => {
      const error = new Error('Test error')
      expect(formatError(error, 'User Registration')).toBe('User Registration: Test error')
    })

    it('no añade separador si no hay contexto', () => {
      const error = new Error('Test error')
      expect(formatError(error)).toBe('Test error')
      expect(formatError(error)).not.toContain(':')
    })

    it('formatea objetos con message property', () => {
      const error = { message: 'Custom object error' }
      expect(formatError(error)).toBe('Custom object error')
    })

    it('formatea objetos con message property y contexto', () => {
      const error = { message: 'Custom object error' }
      expect(formatError(error, 'API')).toBe('API: Custom object error')
    })

    it('maneja errores anidados', () => {
      const innerError = new Error('Inner error')
      const outerError = new Error('Outer error')
      expect(formatError(outerError, 'Nested Operation')).toBe('Nested Operation: Outer error')
    })

    it('preserva mensajes con caracteres especiales', () => {
      const error = new Error('Error: Invalid input @#$%')
      expect(formatError(error, 'Validation')).toBe('Validation: Error: Invalid input @#$%')
    })

    it('maneja contexto con caracteres especiales', () => {
      const error = new Error('Test error')
      expect(formatError(error, 'Context [Special]')).toBe('Context [Special]: Test error')
    })

    it('maneja mensajes largos', () => {
      const longMessage = 'A'.repeat(1000)
      const error = new Error(longMessage)
      const result = formatError(error, 'Long Message')
      expect(result).toContain('Long Message:')
      expect(result).toContain(longMessage)
    })

    it('maneja TypeError', () => {
      const error = new TypeError('Cannot read property')
      expect(formatError(error)).toBe('Cannot read property')
      expect(formatError(error, 'Type Check')).toBe('Type Check: Cannot read property')
    })

    it('maneja RangeError', () => {
      const error = new RangeError('Index out of bounds')
      expect(formatError(error)).toBe('Index out of bounds')
      expect(formatError(error, 'Array Access')).toBe('Array Access: Index out of bounds')
    })

    it('maneja Error sin mensaje', () => {
      const error = new Error()
      expect(formatError(error)).toBe('')
      expect(formatError(error, 'Context')).toBe('Context: ')
    })

    it('maneja contextos múltiples (separación manual)', () => {
      const error = new Error('Database error')
      const level1 = formatError(error, 'Query')
      const level2 = formatError(level1 as any, 'Service')
      expect(level2).toBe('Service: Query: Database error')
    })
  })
})
