import { describe, it, expect } from 'vitest'
import {
  formatEstadoSunat,
  formatEstadoCp,
  formatEstadoRuc,
  formatObservaciones,
  formatSunatData,
} from '../sunat-format'

describe('sunat-format utilities', () => {
  describe('formatEstadoSunat', () => {
    it('should return ✅ VÁLIDO for true', () => {
      expect(formatEstadoSunat(true)).toBe('✅ VÁLIDO')
    })

    it('should return ❌ NO VÁLIDO for false', () => {
      expect(formatEstadoSunat(false)).toBe('❌ NO VÁLIDO')
    })

    it('should return ⏳ PENDIENTE for null', () => {
      expect(formatEstadoSunat(null)).toBe('⏳ PENDIENTE')
    })

    it('should return ⏳ PENDIENTE for undefined', () => {
      expect(formatEstadoSunat(undefined)).toBe('⏳ PENDIENTE')
    })

    it('should return ⏳ PENDIENTE when no argument', () => {
      expect(formatEstadoSunat()).toBe('⏳ PENDIENTE')
    })
  })

  describe('formatEstadoCp', () => {
    it('should format code 1 as VÁLIDO', () => {
      expect(formatEstadoCp('1')).toBe('1 - VÁLIDO')
    })

    it('should format code 0 as NO EXISTE', () => {
      expect(formatEstadoCp('0')).toBe('0 - NO EXISTE')
    })

    it('should format code 2 as ANULADO', () => {
      expect(formatEstadoCp('2')).toBe('2 - ANULADO')
    })

    it('should format code 3 as RECHAZADO', () => {
      expect(formatEstadoCp('3')).toBe('3 - RECHAZADO')
    })

    it('should return empty string for null', () => {
      expect(formatEstadoCp(null)).toBe('')
    })

    it('should return empty string for undefined', () => {
      expect(formatEstadoCp(undefined)).toBe('')
    })

    it('should return empty string when no argument', () => {
      expect(formatEstadoCp()).toBe('')
    })

    it('should return unknown code as-is', () => {
      expect(formatEstadoCp('99')).toBe('99')
    })
  })

  describe('formatEstadoRuc', () => {
    it('should format code 00 as ACTIVO', () => {
      expect(formatEstadoRuc('00')).toBe('00 - ACTIVO')
    })

    it('should format code 01 as BAJA PROVISIONAL', () => {
      expect(formatEstadoRuc('01')).toBe('01 - BAJA PROVISIONAL')
    })

    it('should format code 02 as BAJA DEFINITIVA', () => {
      expect(formatEstadoRuc('02')).toBe('02 - BAJA DEFINITIVA')
    })

    it('should format code 03 as BAJA DE OFICIO', () => {
      expect(formatEstadoRuc('03')).toBe('03 - BAJA DE OFICIO')
    })

    it('should return empty string for null', () => {
      expect(formatEstadoRuc(null)).toBe('')
    })

    it('should return empty string for undefined', () => {
      expect(formatEstadoRuc(undefined)).toBe('')
    })

    it('should return empty string when no argument', () => {
      expect(formatEstadoRuc()).toBe('')
    })

    it('should return unknown code as-is', () => {
      expect(formatEstadoRuc('99')).toBe('99')
    })
  })

  describe('formatObservaciones', () => {
    it('should join array with semicolon separator', () => {
      expect(formatObservaciones(['obs1', 'obs2', 'obs3'])).toBe('obs1; obs2; obs3')
    })

    it('should handle single-item array', () => {
      expect(formatObservaciones(['single'])).toBe('single')
    })

    it('should handle empty array', () => {
      expect(formatObservaciones([])).toBe('')
    })

    it('should return empty string for null', () => {
      expect(formatObservaciones(null)).toBe('')
    })

    it('should return empty string for undefined', () => {
      expect(formatObservaciones(undefined)).toBe('')
    })

    it('should return empty string when no argument', () => {
      expect(formatObservaciones()).toBe('')
    })

    it('should return empty string for non-array', () => {
      expect(formatObservaciones('not an array')).toBe('')
      expect(formatObservaciones(123)).toBe('')
      expect(formatObservaciones({ key: 'value' })).toBe('')
    })
  })

  describe('formatSunatData', () => {
    const mockToPeruTime = (date: Date): string => {
      return '2026-01-14 10:30:00'
    }

    it('should format all SUNAT data with valid values', () => {
      const data = {
        sunatVerified: true,
        sunatEstadoCp: '1',
        sunatEstadoRuc: '00',
        sunatObservaciones: ['obs1', 'obs2'],
        sunatVerifiedAt: new Date('2026-01-14T15:30:00.000Z'),
      }

      const result = formatSunatData(data, mockToPeruTime)

      expect(result.estadoSunat).toBe('✅ VÁLIDO')
      expect(result.estadoCpDescripcion).toBe('1 - VÁLIDO')
      expect(result.estadoRucDescripcion).toBe('00 - ACTIVO')
      expect(result.observaciones).toBe('obs1; obs2')
      expect(result.fechaVerificacion).toBe('2026-01-14 10:30:00')
    })

    it('should handle null/undefined values', () => {
      const data = {
        sunatVerified: null,
        sunatEstadoCp: null,
        sunatEstadoRuc: undefined,
        sunatObservaciones: null,
        sunatVerifiedAt: null,
      }

      const result = formatSunatData(data, mockToPeruTime)

      expect(result.estadoSunat).toBe('⏳ PENDIENTE')
      expect(result.estadoCpDescripcion).toBe('')
      expect(result.estadoRucDescripcion).toBe('')
      expect(result.observaciones).toBe('')
      expect(result.fechaVerificacion).toBe('')
    })

    it('should handle false sunatVerified', () => {
      const data = {
        sunatVerified: false,
        sunatEstadoCp: '0',
        sunatEstadoRuc: '02',
        sunatObservaciones: ['Comprobante no existe'],
        sunatVerifiedAt: new Date(),
      }

      const result = formatSunatData(data, mockToPeruTime)

      expect(result.estadoSunat).toBe('❌ NO VÁLIDO')
      expect(result.estadoCpDescripcion).toBe('0 - NO EXISTE')
      expect(result.estadoRucDescripcion).toBe('02 - BAJA DEFINITIVA')
    })

    it('should return empty fechaVerificacion when date is null', () => {
      const data = {
        sunatVerified: true,
        sunatEstadoCp: '1',
        sunatEstadoRuc: '00',
        sunatObservaciones: [],
        sunatVerifiedAt: null,
      }

      const result = formatSunatData(data, mockToPeruTime)

      expect(result.fechaVerificacion).toBe('')
    })

    it('should use provided toPeruTime function', () => {
      const customToPeruTime = (date: Date): string => {
        return 'CUSTOM_TIME_FORMAT'
      }

      const data = {
        sunatVerified: true,
        sunatEstadoCp: '1',
        sunatEstadoRuc: '00',
        sunatObservaciones: [],
        sunatVerifiedAt: new Date(),
      }

      const result = formatSunatData(data, customToPeruTime)

      expect(result.fechaVerificacion).toBe('CUSTOM_TIME_FORMAT')
    })
  })
})
