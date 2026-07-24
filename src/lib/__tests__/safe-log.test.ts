import { describe, it, expect } from 'vitest'
import { sanitizeForLog } from '../safe-log'

describe('safe-log utilities', () => {
  describe('sanitizeForLog', () => {
    describe('redacting sensitive fields', () => {
      it('should redact password field', () => {
        const obj = { password: 'secret123', name: 'John' }
        const result = sanitizeForLog(obj)
        expect(result.password).toBe('[REDACTED]')
        expect(result.name).toBe('John')
      })

      it('should redact passwordHash field', () => {
        const obj = { passwordHash: 'abc123hash', user: 'admin' }
        const result = sanitizeForLog(obj)
        expect(result.passwordHash).toBe('[REDACTED]')
      })

      it('should redact token field', () => {
        const obj = { token: 'jwt.token.here', id: '123' }
        const result = sanitizeForLog(obj)
        expect(result.token).toBe('[REDACTED]')
        expect(result.id).toBe('123')
      })

      it('should redact accessToken field', () => {
        const obj = { accessToken: 'access123' }
        const result = sanitizeForLog(obj)
        expect(result.accessToken).toBe('[REDACTED]')
      })

      it('should redact refreshToken field', () => {
        const obj = { refreshToken: 'refresh123' }
        const result = sanitizeForLog(obj)
        expect(result.refreshToken).toBe('[REDACTED]')
      })

      it('should redact secret field', () => {
        const obj = { secret: 'topsecret', data: 'public' }
        const result = sanitizeForLog(obj)
        expect(result.secret).toBe('[REDACTED]')
        expect(result.data).toBe('public')
      })

      it('should redact apiKey field', () => {
        const obj = { apiKey: 'api-key-123' }
        const result = sanitizeForLog(obj)
        expect(result.apiKey).toBe('[REDACTED]')
      })

      it('should redact privateKey field', () => {
        const obj = { privateKey: 'private-key-data' }
        const result = sanitizeForLog(obj)
        expect(result.privateKey).toBe('[REDACTED]')
      })

      it('should redact credential field', () => {
        const obj = { credential: 'cred123' }
        const result = sanitizeForLog(obj)
        expect(result.credential).toBe('[REDACTED]')
      })

      it('should redact authorization field', () => {
        const obj = { authorization: 'Bearer token123' }
        const result = sanitizeForLog(obj)
        expect(result.authorization).toBe('[REDACTED]')
      })

      it('should redact cookie field', () => {
        const obj = { cookie: 'session=abc123' }
        const result = sanitizeForLog(obj)
        expect(result.cookie).toBe('[REDACTED]')
      })

      it('should redact session field', () => {
        const obj = { session: 'session-id-123' }
        const result = sanitizeForLog(obj)
        expect(result.session).toBe('[REDACTED]')
      })

      it('should be case-insensitive for sensitive fields', () => {
        const obj = { Password: 'secret', TOKEN: 'abc', ApiKey: 'key' }
        const result = sanitizeForLog(obj)
        expect(result.Password).toBe('[REDACTED]')
        expect(result.TOKEN).toBe('[REDACTED]')
        expect(result.ApiKey).toBe('[REDACTED]')
      })

      it('should redact fields containing sensitive keywords', () => {
        const obj = { userPassword: 'secret', authToken: 'abc' }
        const result = sanitizeForLog(obj)
        expect(result.userPassword).toBe('[REDACTED]')
        expect(result.authToken).toBe('[REDACTED]')
      })
    })

    describe('masking email addresses', () => {
      it('should mask email field', () => {
        const obj = { email: 'john.doe@example.com' }
        const result = sanitizeForLog(obj)
        expect(result.email).toBe('j***e@***.com')
      })

      it('should mask short email username', () => {
        const obj = { email: 'ab@example.com' }
        const result = sanitizeForLog(obj)
        expect(result.email).toBe('***@***.com')
      })

      it('should mask email with subdomain', () => {
        const obj = { email: 'user@mail.example.com' }
        const result = sanitizeForLog(obj)
        expect(result.email).toBe('u***r@***.com')
      })

      it('should handle invalid email format', () => {
        const obj = { email: 'not-an-email' }
        const result = sanitizeForLog(obj)
        expect(result.email).toBe('***@***')
      })

      it('should be case-insensitive for email field', () => {
        const obj = { Email: 'test@test.com', EMAIL: 'user@user.com' }
        const result = sanitizeForLog(obj)
        expect(result.Email).toBe('t***t@***.com')
        expect(result.EMAIL).toBe('u***r@***.com')
      })
    })

    describe('masking partial fields', () => {
      it('should mask ruc field', () => {
        const obj = { ruc: '12345678901' }
        const result = sanitizeForLog(obj)
        expect(result.ruc).toBe('123***901')
      })

      it('should mask dni field', () => {
        const obj = { dni: '12345678' }
        const result = sanitizeForLog(obj)
        expect(result.dni).toBe('123***678')
      })

      it('should mask phone field', () => {
        const obj = { phone: '987654321' }
        const result = sanitizeForLog(obj)
        expect(result.phone).toBe('987***321')
      })

      it('should mask telefono field', () => {
        const obj = { telefono: '123456789' }
        const result = sanitizeForLog(obj)
        expect(result.telefono).toBe('123***789')
      })

      it('should mask short values as ***', () => {
        const obj = { dni: '12345' }
        const result = sanitizeForLog(obj)
        expect(result.dni).toBe('***')
      })

      it('should redact non-string partial mask fields', () => {
        const obj = { ruc: 12345 as any }
        const result = sanitizeForLog(obj)
        expect(result.ruc).toBe('[REDACTED]')
      })
    })

    describe('handling nested objects', () => {
      it('should sanitize nested objects', () => {
        const obj = {
          user: {
            name: 'John',
            password: 'secret',
            email: 'john@example.com',
          },
        }
        const result = sanitizeForLog(obj)
        expect(result.user.name).toBe('John')
        expect(result.user.password).toBe('[REDACTED]')
        expect(result.user.email).toBe('j***n@***.com')
      })

      it('should sanitize deeply nested objects', () => {
        const obj = {
          level1: {
            level2: {
              level3: {
                secret: 'hidden',
                public: 'visible',
              },
            },
          },
        }
        const result = sanitizeForLog(obj)
        expect(result.level1.level2.level3.secret).toBe('[REDACTED]')
        expect(result.level1.level2.level3.public).toBe('visible')
      })

      it('should stop at max depth to prevent infinite loops', () => {
        const obj = {
          a: { b: { c: { d: { e: { f: { g: 'deep' } } } } } },
        }
        const result = sanitizeForLog(obj)
        expect(result.a.b.c.d.e.f).toBe('[NESTED_TOO_DEEP]')
      })
    })

    describe('handling arrays', () => {
      it('should sanitize arrays of objects', () => {
        const obj = {
          users: [
            { name: 'Alice', password: 'secret1' },
            { name: 'Bob', password: 'secret2' },
          ],
        }
        const result = sanitizeForLog(obj)
        expect(result.users[0].name).toBe('Alice')
        expect(result.users[0].password).toBe('[REDACTED]')
        expect(result.users[1].name).toBe('Bob')
        expect(result.users[1].password).toBe('[REDACTED]')
      })

      it('should handle arrays of primitives', () => {
        const obj = { numbers: [1, 2, 3], strings: ['a', 'b', 'c'] }
        const result = sanitizeForLog(obj)
        expect(result.numbers).toEqual([1, 2, 3])
        expect(result.strings).toEqual(['a', 'b', 'c'])
      })

      it('should handle nested arrays', () => {
        const obj = {
          data: [[{ password: 'secret' }]],
        }
        const result = sanitizeForLog(obj)
        expect(result.data[0][0].password).toBe('[REDACTED]')
      })
    })

    describe('handling edge cases', () => {
      it('should return null for null input', () => {
        expect(sanitizeForLog(null)).toBe(null)
      })

      it('should return undefined for undefined input', () => {
        expect(sanitizeForLog(undefined)).toBe(undefined)
      })

      it('should return string as-is', () => {
        expect(sanitizeForLog('plain string')).toBe('plain string')
      })

      it('should return number as-is', () => {
        expect(sanitizeForLog(123)).toBe(123)
      })

      it('should return boolean as-is', () => {
        expect(sanitizeForLog(true)).toBe(true)
        expect(sanitizeForLog(false)).toBe(false)
      })

      it('should handle empty object', () => {
        const result = sanitizeForLog({})
        expect(result).toEqual({})
      })

      it('should handle empty array', () => {
        const result = sanitizeForLog([])
        expect(result).toEqual([])
      })

      it('should preserve non-sensitive fields', () => {
        const obj = {
          id: '123',
          name: 'John Doe',
          age: 30,
          active: true,
          tags: ['admin', 'user'],
        }
        const result = sanitizeForLog(obj)
        expect(result).toEqual(obj)
      })
    })

    describe('mixed scenarios', () => {
      it('should handle complex real-world object', () => {
        const obj = {
          id: 'user-123',
          name: 'John Doe',
          email: 'john@example.com',
          password: 'supersecret',
          profile: {
            phone: '987654321',
            dni: '12345678',
          },
          // Note: 'tokens' key itself contains 'token', so entire object is redacted
          tokens: {
            accessToken: 'access-abc',
            refreshToken: 'refresh-xyz',
          },
          metadata: {
            lastLogin: '2026-01-14',
            preferences: { theme: 'dark' },
          },
        }
        const result = sanitizeForLog(obj)

        expect(result.id).toBe('user-123')
        expect(result.name).toBe('John Doe')
        expect(result.email).toBe('j***n@***.com')
        expect(result.password).toBe('[REDACTED]')
        expect(result.profile.phone).toBe('987***321')
        expect(result.profile.dni).toBe('123***678')
        // The 'tokens' key itself triggers redaction
        expect(result.tokens).toBe('[REDACTED]')
        expect(result.metadata.lastLogin).toBe('2026-01-14')
        expect(result.metadata.preferences.theme).toBe('dark')
      })

      it('should redact nested sensitive fields within safe parent keys', () => {
        const obj = {
          user: {
            id: '123',
            accessToken: 'token-abc',
            refreshToken: 'token-xyz',
          },
          auth: {
            apiKey: 'key-123',
            publicInfo: 'visible',
          },
        }
        const result = sanitizeForLog(obj)

        expect(result.user.id).toBe('123')
        expect(result.user.accessToken).toBe('[REDACTED]')
        expect(result.user.refreshToken).toBe('[REDACTED]')
        expect(result.auth.apiKey).toBe('[REDACTED]')
        expect(result.auth.publicInfo).toBe('visible')
      })

      it('should handle array of mixed types with sensitive data', () => {
        const obj = {
          items: ['string', 123, { password: 'secret', name: 'test' }, ['nested', { token: 'abc' }]],
        }
        const result = sanitizeForLog(obj)

        expect(result.items[0]).toBe('string')
        expect(result.items[1]).toBe(123)
        expect(result.items[2].password).toBe('[REDACTED]')
        expect(result.items[2].name).toBe('test')
        expect(result.items[3][0]).toBe('nested')
        expect(result.items[3][1].token).toBe('[REDACTED]')
      })
    })
  })
})
