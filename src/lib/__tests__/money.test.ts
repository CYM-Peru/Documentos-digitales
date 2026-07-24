import { describe, it, expect } from 'vitest'
import {
  roundMoney,
  sumMoney,
  subtractMoney,
  multiplyMoney,
  calculateIGV,
  calculateSubtotalFromTotal,
  moneyEquals,
} from '../money'

describe('money utilities', () => {
  describe('roundMoney', () => {
    it('should round to 2 decimals', () => {
      expect(roundMoney(2.005)).toBe(2.01)
      expect(roundMoney(2.004)).toBe(2.0)
      expect(roundMoney(2.125)).toBe(2.13)
    })

    it('should handle negative numbers', () => {
      expect(roundMoney(-2.005)).toBe(-2)
      expect(roundMoney(-2.124)).toBe(-2.12)
    })

    it('should handle zero', () => {
      expect(roundMoney(0)).toBe(0)
      // Note: roundMoney(-0) returns -0, not 0 (Object.is distinguishes them)
      expect(roundMoney(-0)).toBe(-0)
    })

    it('should handle large numbers', () => {
      expect(roundMoney(999999.999)).toBe(1000000)
      expect(roundMoney(123456.789)).toBe(123456.79)
    })

    it('should handle already rounded numbers', () => {
      expect(roundMoney(10.5)).toBe(10.5)
      expect(roundMoney(100)).toBe(100)
    })
  })

  describe('sumMoney', () => {
    it('should sum multiple values', () => {
      expect(sumMoney(10.5, 20.3, 5.2)).toBe(36)
      expect(sumMoney(0.1, 0.2)).toBe(0.3)
    })

    it('should handle empty array', () => {
      expect(sumMoney()).toBe(0)
    })

    it('should handle single value', () => {
      expect(sumMoney(42.5)).toBe(42.5)
    })

    it('should handle negative values', () => {
      expect(sumMoney(10, -5, 3)).toBe(8)
    })

    it('should handle null/undefined as 0', () => {
      expect(sumMoney(10, null as any, 5)).toBe(15)
      expect(sumMoney(10, undefined as any, 5)).toBe(15)
    })

    it('should round result to 2 decimals', () => {
      expect(sumMoney(0.1, 0.1, 0.1)).toBe(0.3)
      expect(sumMoney(1.005, 1.005)).toBe(2.01)
    })
  })

  describe('subtractMoney', () => {
    it('should subtract two values', () => {
      expect(subtractMoney(10, 3)).toBe(7)
      expect(subtractMoney(100.5, 50.25)).toBe(50.25)
    })

    it('should handle negative results', () => {
      expect(subtractMoney(5, 10)).toBe(-5)
    })

    it('should handle zero', () => {
      expect(subtractMoney(10, 0)).toBe(10)
      expect(subtractMoney(0, 10)).toBe(-10)
      expect(subtractMoney(0, 0)).toBe(0)
    })

    it('should round result to 2 decimals', () => {
      expect(subtractMoney(10.125, 5.005)).toBe(5.12)
    })
  })

  describe('multiplyMoney', () => {
    it('should multiply value by multiplier', () => {
      expect(multiplyMoney(10, 2)).toBe(20)
      expect(multiplyMoney(5.5, 3)).toBe(16.5)
    })

    it('should handle decimal multipliers', () => {
      expect(multiplyMoney(10, 0.5)).toBe(5)
      expect(multiplyMoney(7.5, 1.5)).toBe(11.25)
    })

    it('should handle zero', () => {
      expect(multiplyMoney(10, 0)).toBe(0)
      expect(multiplyMoney(0, 10)).toBe(0)
    })

    it('should handle negative values', () => {
      expect(multiplyMoney(-10, 2)).toBe(-20)
      expect(multiplyMoney(10, -2)).toBe(-20)
      expect(multiplyMoney(-10, -2)).toBe(20)
    })

    it('should round result to 2 decimals', () => {
      expect(multiplyMoney(1.005, 2)).toBe(2.01)
      expect(multiplyMoney(3.333, 3)).toBe(10)
    })
  })

  describe('calculateIGV', () => {
    it('should calculate 18% IGV (standard Peru)', () => {
      expect(calculateIGV(100)).toBe(18)
      expect(calculateIGV(100, 18)).toBe(18)
      expect(calculateIGV(50)).toBe(9)
    })

    it('should calculate with custom tax rate', () => {
      expect(calculateIGV(100, 10)).toBe(10)
      expect(calculateIGV(200, 5)).toBe(10)
    })

    it('should handle zero tax rate', () => {
      expect(calculateIGV(100, 0)).toBe(0)
    })

    it('should handle zero subtotal', () => {
      expect(calculateIGV(0)).toBe(0)
      expect(calculateIGV(0, 18)).toBe(0)
    })

    it('should round result to 2 decimals', () => {
      expect(calculateIGV(33.33, 18)).toBe(6)
    })
  })

  describe('calculateSubtotalFromTotal', () => {
    it('should calculate subtotal from total with 18% IGV', () => {
      expect(calculateSubtotalFromTotal(118)).toBe(100)
      expect(calculateSubtotalFromTotal(118, 18)).toBe(100)
    })

    it('should calculate with custom tax rate', () => {
      expect(calculateSubtotalFromTotal(110, 10)).toBe(100)
    })

    it('should handle zero tax rate', () => {
      expect(calculateSubtotalFromTotal(100, 0)).toBe(100)
    })

    it('should handle zero total', () => {
      expect(calculateSubtotalFromTotal(0)).toBe(0)
      expect(calculateSubtotalFromTotal(0, 18)).toBe(0)
    })

    it('should verify roundtrip with calculateIGV', () => {
      const total = 118
      const subtotal = calculateSubtotalFromTotal(total, 18)
      const igv = calculateIGV(subtotal, 18)
      expect(sumMoney(subtotal, igv)).toBe(total)
    })

    it('should round result to 2 decimals', () => {
      expect(calculateSubtotalFromTotal(59, 18)).toBe(50)
    })
  })

  describe('moneyEquals', () => {
    it('should return true for equal values', () => {
      expect(moneyEquals(10, 10)).toBe(true)
      expect(moneyEquals(10.5, 10.5)).toBe(true)
    })

    it('should return true for values within default tolerance (0.01)', () => {
      expect(moneyEquals(10.001, 10.005)).toBe(true)
      expect(moneyEquals(10, 10.009)).toBe(true)
    })

    it('should return false for values outside default tolerance', () => {
      expect(moneyEquals(10, 10.02)).toBe(false)
      expect(moneyEquals(10, 10.05)).toBe(false)
    })

    it('should respect custom tolerance', () => {
      expect(moneyEquals(10, 10.04, 0.05)).toBe(true)
      expect(moneyEquals(10, 10.1, 0.05)).toBe(false)
    })

    it('should handle negative values', () => {
      expect(moneyEquals(-10, -10)).toBe(true)
      expect(moneyEquals(-10.005, -10.001)).toBe(true)
      expect(moneyEquals(-10, -10.02)).toBe(false)
    })

    it('should handle zero', () => {
      expect(moneyEquals(0, 0)).toBe(true)
      expect(moneyEquals(0, 0.005)).toBe(true)
      expect(moneyEquals(0, 0.02)).toBe(false)
    })

    it('should round values before comparison', () => {
      // Both round to same value should be equal
      expect(moneyEquals(10.004, 10.005)).toBe(true)
      // Values within tolerance
      expect(moneyEquals(10.0, 10.01)).toBe(true)
      // Values outside tolerance
      expect(moneyEquals(10.0, 10.02)).toBe(false)
    })
  })
})
