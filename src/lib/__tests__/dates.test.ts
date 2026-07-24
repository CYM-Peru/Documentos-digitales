import { describe, it, expect } from 'vitest'
import {
  parseDateLocal,
  formatDateForInput,
  formatDateDisplay,
  getDayOfMonth,
  getTodayString,
  toPeruTime,
  getCurrentPeriodo,
  extractDateFromText,
} from '../dates'

describe('date utilities', () => {
  describe('parseDateLocal', () => {
    it('should return null for null input', () => {
      expect(parseDateLocal(null)).toBe(null)
    })

    it('should return null for undefined input', () => {
      expect(parseDateLocal(undefined)).toBe(null)
    })

    it('should parse YYYY-MM-DD format', () => {
      const result = parseDateLocal('2026-01-14')
      expect(result).toBeInstanceOf(Date)
      expect(result?.toISOString()).toBe('2026-01-14T12:00:00.000Z')
    })

    it('should set noon UTC to avoid timezone issues', () => {
      const result = parseDateLocal('2026-01-14')
      expect(result?.getUTCHours()).toBe(12)
      expect(result?.getUTCMinutes()).toBe(0)
      expect(result?.getUTCSeconds()).toBe(0)
    })

    it('should handle ISO string with T separator', () => {
      const result = parseDateLocal('2026-01-14T18:30:00.000Z')
      expect(result).toBeInstanceOf(Date)
      expect(result?.toISOString()).toBe('2026-01-14T12:00:00.000Z')
    })

    it('should extract date part from ISO string', () => {
      const result = parseDateLocal('2026-12-25T23:59:59.999Z')
      expect(result?.toISOString()).toBe('2026-12-25T12:00:00.000Z')
    })

    it('should keep date on 14th in Peru timezone (UTC-5)', () => {
      const result = parseDateLocal('2026-01-14')
      // At UTC-5, 12:00 UTC becomes 07:00 local time, still on the 14th
      expect(result?.getUTCDate()).toBe(14)
    })
  })

  describe('formatDateForInput', () => {
    it('should return empty string for null', () => {
      expect(formatDateForInput(null)).toBe('')
    })

    it('should return empty string for undefined', () => {
      expect(formatDateForInput(undefined)).toBe('')
    })

    it('should format Date object as YYYY-MM-DD', () => {
      const date = new Date('2026-01-14T12:00:00.000Z')
      expect(formatDateForInput(date)).toBe('2026-01-14')
    })

    it('should format string input as YYYY-MM-DD', () => {
      expect(formatDateForInput('2026-01-14T12:00:00.000Z')).toBe('2026-01-14')
    })

    it('should use UTC to avoid timezone issues', () => {
      const date = new Date('2026-12-31T23:59:59.999Z')
      expect(formatDateForInput(date)).toBe('2026-12-31')
    })

    it('should pad single-digit months and days', () => {
      const date = new Date('2026-03-05T12:00:00.000Z')
      expect(formatDateForInput(date)).toBe('2026-03-05')
    })
  })

  describe('formatDateDisplay', () => {
    it('should return empty string for null', () => {
      expect(formatDateDisplay(null)).toBe('')
    })

    it('should return empty string for undefined', () => {
      expect(formatDateDisplay(undefined)).toBe('')
    })

    it('should format Date object as DD/MM/YYYY', () => {
      const date = new Date('2026-01-14T12:00:00.000Z')
      expect(formatDateDisplay(date)).toBe('14/01/2026')
    })

    it('should format string input as DD/MM/YYYY', () => {
      expect(formatDateDisplay('2026-01-14T12:00:00.000Z')).toBe('14/01/2026')
    })

    it('should pad single-digit days and months', () => {
      const date = new Date('2026-03-05T12:00:00.000Z')
      expect(formatDateDisplay(date)).toBe('05/03/2026')
    })

    it('should use UTC to avoid timezone issues', () => {
      const date = new Date('2026-12-31T23:59:59.999Z')
      expect(formatDateDisplay(date)).toBe('31/12/2026')
    })
  })

  describe('getDayOfMonth', () => {
    it('should return null for null input', () => {
      expect(getDayOfMonth(null)).toBe(null)
    })

    it('should return null for undefined input', () => {
      expect(getDayOfMonth(undefined)).toBe(null)
    })

    it('should return day of month from Date object', () => {
      const date = new Date('2026-01-14T12:00:00.000Z')
      expect(getDayOfMonth(date)).toBe(14)
    })

    it('should return day of month from string', () => {
      expect(getDayOfMonth('2026-01-14T12:00:00.000Z')).toBe(14)
    })

    it('should use UTC to avoid timezone issues', () => {
      const date = new Date('2026-12-31T23:59:59.999Z')
      expect(getDayOfMonth(date)).toBe(31)
    })
  })

  describe('getTodayString', () => {
    it('should return YYYY-MM-DD format', () => {
      const result = getTodayString()
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })

    it('should return a valid date string', () => {
      const result = getTodayString()
      const date = new Date(result)
      expect(date).toBeInstanceOf(Date)
      expect(isNaN(date.getTime())).toBe(false)
    })

    it('should pad single-digit months and days', () => {
      const result = getTodayString()
      const parts = result.split('-')
      expect(parts[1].length).toBe(2) // month
      expect(parts[2].length).toBe(2) // day
    })
  })

  describe('toPeruTime', () => {
    it('should convert UTC to Peru time (UTC-5)', () => {
      const date = new Date('2026-01-14T12:00:00.000Z')
      const result = toPeruTime(date)
      expect(result).toBe('2026-01-14 07:00:00')
    })

    it('should format as YYYY-MM-DD HH:MM:SS', () => {
      const date = new Date('2026-01-14T18:30:45.000Z')
      const result = toPeruTime(date)
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    })

    it('should handle UTC-5 offset correctly', () => {
      const date = new Date('2026-01-15T04:00:00.000Z')
      const result = toPeruTime(date)
      // 04:00 UTC - 5 hours = 23:00 previous day
      expect(result).toBe('2026-01-14 23:00:00')
    })

    it('should handle midnight UTC', () => {
      const date = new Date('2026-01-15T00:00:00.000Z')
      const result = toPeruTime(date)
      expect(result).toBe('2026-01-14 19:00:00')
    })

    it('should pad single digits', () => {
      const date = new Date('2026-03-05T09:05:03.000Z')
      const result = toPeruTime(date)
      expect(result).toBe('2026-03-05 04:05:03')
    })
  })

  describe('getCurrentPeriodo', () => {
    it('should return "MES AÑO" format', () => {
      const result = getCurrentPeriodo()
      expect(result).toMatch(/^[A-Z]+ \d{4}$/)
    })

    it('should return a valid month name in Spanish', () => {
      const result = getCurrentPeriodo()
      const validMonths = [
        'ENERO',
        'FEBRERO',
        'MARZO',
        'ABRIL',
        'MAYO',
        'JUNIO',
        'JULIO',
        'AGOSTO',
        'SEPTIEMBRE',
        'OCTUBRE',
        'NOVIEMBRE',
        'DICIEMBRE',
      ]
      const month = result.split(' ')[0]
      expect(validMonths).toContain(month)
    })

    it('should return current year', () => {
      const result = getCurrentPeriodo()
      const year = parseInt(result.split(' ')[1])
      const currentYear = new Date().getFullYear()
      expect(year).toBe(currentYear)
    })
  })

  describe('extractDateFromText', () => {
    it('should return null for null/undefined/empty input', () => {
      expect(extractDateFromText(null)).toBe(null)
      expect(extractDateFromText(undefined)).toBe(null)
      expect(extractDateFromText('')).toBe(null)
    })

    it('should extract date after "FECHA DE EMISIÓN" with colon (YYYY-MM-DD)', () => {
      const text = 'FACTURA ELECTRÓNICA\nFECHA DE EMISIÓN: 2026-03-19\nCLIENTE: AZALEIA'
      const result = extractDateFromText(text)
      expect(result).toBeInstanceOf(Date)
      expect(result?.toISOString()).toBe('2026-03-19T12:00:00.000Z')
    })

    it('should extract date after "FECHA EMISIÓN" with DD/MM/YYYY format', () => {
      const text = 'FECHA EMISIÓN: 21/10/2025\nVENCIMIENTO: 21/11/2025'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2025-10-21T12:00:00.000Z')
    })

    it('should extract date when label and value are on separate lines', () => {
      // This is the exact Magic Center pattern
      const text =
        'FACTURA ELECTRÓNICA\nF001-00001798\nFECHA DE EMISIÓN\nFECHA DE\nVENCIMIENTO\nCLIENTE:\nRUC\n: 2026-03-19\n: 2026-03-19'
      const result = extractDateFromText(text)
      expect(result).toBeInstanceOf(Date)
      expect(result?.toISOString()).toBe('2026-03-19T12:00:00.000Z')
    })

    it('should extract date with DD/MM/YY format (2-digit year)', () => {
      const text = 'FECHA EMISIÓN: 21/10/25'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2025-10-21T12:00:00.000Z')
    })

    it('should extract date with "F. EMISIÓN" variant', () => {
      const text = 'F. EMISIÓN: 15/03/2026'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-03-15T12:00:00.000Z')
    })

    it('should prefer EMISIÓN date over other dates in text', () => {
      const text = 'VENCIMIENTO: 30/04/2026\nFECHA DE EMISIÓN: 15/03/2026\nFECHA REGISTRO: 16/03/2026'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-03-15T12:00:00.000Z')
    })

    it('should fallback to ISO date if no EMISIÓN label found', () => {
      const text = 'BOLETA 2026-05-20 MONTO S/100.00'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-05-20T12:00:00.000Z')
    })

    it('should fallback to DD/MM/YYYY if no EMISIÓN label and no ISO date', () => {
      const text = 'RECIBO Nº 12345\n10/06/2026\nTOTAL S/50.00'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-06-10T12:00:00.000Z')
    })

    it('should reject invalid dates (year out of range)', () => {
      const text = 'FECHA DE EMISIÓN: 01/01/1899'
      const result = extractDateFromText(text)
      expect(result).toBe(null)
    })

    it('should reject invalid dates (month > 12)', () => {
      const text = 'FECHA DE EMISIÓN: 01/15/2026'
      // 15 is not a valid month, but it parses as DD=01, MM=15 which is invalid
      const result = extractDateFromText(text)
      expect(result).toBe(null)
    })

    it('should set time to noon UTC to avoid timezone issues', () => {
      const text = 'FECHA EMISIÓN: 2026-03-19'
      const result = extractDateFromText(text)
      expect(result?.getUTCHours()).toBe(12)
      expect(result?.getUTCMinutes()).toBe(0)
    })

    it('should handle "EMISIÓN" with accent mark', () => {
      const text = 'FECHA DE EMISIÓN: 2026-01-14'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-01-14T12:00:00.000Z')
    })

    it('should handle "EMISION" without accent mark', () => {
      const text = 'FECHA DE EMISION: 2026-01-14'
      const result = extractDateFromText(text)
      expect(result?.toISOString()).toBe('2026-01-14T12:00:00.000Z')
    })
  })
})
