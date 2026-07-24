import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock logger antes de importar rate-limit
vi.mock('../logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}))

import { checkRateLimit, type RateLimitConfig } from '../rate-limit'

const testConfig: RateLimitConfig = {
  maxRequests: 3,
  windowMs: 60000,
  prefix: 'test',
}

describe('checkRateLimit', () => {
  beforeEach(() => {
    // Limpiar estado entre tests usando un prefix único
  })

  it('permite la primera request', () => {
    const id = `user-${Date.now()}-first`
    const result = checkRateLimit(id, testConfig)
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(2)
  })

  it('decrementa remaining con cada request', () => {
    const id = `user-${Date.now()}-decrement`
    checkRateLimit(id, testConfig)
    const result = checkRateLimit(id, testConfig)
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(1)
  })

  it('bloquea después del límite', () => {
    const id = `user-${Date.now()}-block`
    checkRateLimit(id, testConfig)
    checkRateLimit(id, testConfig)
    checkRateLimit(id, testConfig)
    const result = checkRateLimit(id, testConfig)
    expect(result.allowed).toBe(false)
    expect(result.remaining).toBe(0)
  })

  it('diferentes usuarios tienen límites separados', () => {
    const id1 = `user-${Date.now()}-a`
    const id2 = `user-${Date.now()}-b`

    checkRateLimit(id1, testConfig)
    checkRateLimit(id1, testConfig)
    checkRateLimit(id1, testConfig)

    const result1 = checkRateLimit(id1, testConfig)
    const result2 = checkRateLimit(id2, testConfig)

    expect(result1.allowed).toBe(false)
    expect(result2.allowed).toBe(true)
  })

  it('diferentes prefixes tienen límites separados', () => {
    const id = `user-${Date.now()}-prefix`
    const config1: RateLimitConfig = { maxRequests: 1, windowMs: 60000, prefix: `a-${Date.now()}` }
    const config2: RateLimitConfig = { maxRequests: 1, windowMs: 60000, prefix: `b-${Date.now()}` }

    checkRateLimit(id, config1)
    const result1 = checkRateLimit(id, config1)
    const result2 = checkRateLimit(id, config2)

    expect(result1.allowed).toBe(false)
    expect(result2.allowed).toBe(true)
  })

  it('retorna resetIn positivo', () => {
    const id = `user-${Date.now()}-reset`
    const result = checkRateLimit(id, testConfig)
    expect(result.resetIn).toBeGreaterThan(0)
    expect(result.resetIn).toBeLessThanOrEqual(60000)
  })
})
