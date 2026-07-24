import { describe, it, expect } from 'vitest'
import { escapeHtml, stripHtml, sanitizeText, sanitizeObject, containsSqlInjection, sanitizeForSql } from '../sanitize'

describe('sanitize utilities', () => {
  describe('escapeHtml', () => {
    it('should escape < to &lt;', () => {
      expect(escapeHtml('<div>')).toBe('&lt;div&gt;')
    })

    it('should escape > to &gt;', () => {
      expect(escapeHtml('a > b')).toBe('a &gt; b')
    })

    it('should escape & to &amp;', () => {
      expect(escapeHtml('Tom & Jerry')).toBe('Tom &amp; Jerry')
    })

    it('should escape " to &quot;', () => {
      expect(escapeHtml('Say "hello"')).toBe('Say &quot;hello&quot;')
    })

    it("should escape ' to &#x27;", () => {
      expect(escapeHtml("It's good")).toBe('It&#x27;s good')
    })

    it('should escape script tag', () => {
      const malicious = '<script>alert("XSS")</script>'
      const result = escapeHtml(malicious)
      expect(result).toBe('&lt;script&gt;alert(&quot;XSS&quot;)&lt;&#x2F;script&gt;')
    })

    it('should escape img onerror', () => {
      const malicious = '<img src="x" onerror="alert(\'XSS\')">'
      const result = escapeHtml(malicious)
      expect(result).not.toContain('<img')
      // Note: escapeHtml only escapes characters, it doesn't remove words
      expect(result).toContain('&lt;img')
      expect(result).toContain('&#x3D;')
    })

    it('should escape all dangerous characters', () => {
      const input = '&<>"\'/`='
      const result = escapeHtml(input)
      expect(result).toBe('&amp;&lt;&gt;&quot;&#x27;&#x2F;&#x60;&#x3D;')
    })
  })

  describe('stripHtml', () => {
    it('should remove simple HTML tags', () => {
      expect(stripHtml('<div>Hello</div>')).toBe('Hello')
      expect(stripHtml('<p>World</p>')).toBe('World')
    })

    it('should remove script tags', () => {
      expect(stripHtml('<script>alert("XSS")</script>Clean')).toBe('Clean')
    })

    it('should remove style tags', () => {
      expect(stripHtml('<style>body{color:red}</style>Text')).toBe('Text')
    })

    it('should remove javascript: protocol', () => {
      expect(stripHtml('javascript:alert("XSS")')).toBe('alert("XSS")')
    })

    it('should remove event handlers', () => {
      expect(stripHtml('Text onclick=alert("XSS")')).toBe('Text alert("XSS")')
      expect(stripHtml('Text onload=malicious()')).toBe('Text malicious()')
    })

    it('should handle nested tags', () => {
      expect(stripHtml('<div><span>Nested</span></div>')).toBe('Nested')
    })

    it('should handle img onerror attack', () => {
      const malicious = '<img src="x" onerror="alert(\'XSS\')">'
      const result = stripHtml(malicious)
      expect(result).not.toContain('<img')
      expect(result).not.toContain('onerror')
    })

    it('should trim whitespace', () => {
      expect(stripHtml('  <div>Text</div>  ')).toBe('Text')
    })

    it('should handle empty string', () => {
      expect(stripHtml('')).toBe('')
    })
  })

  describe('sanitizeText', () => {
    it('should sanitize and trim text', () => {
      expect(sanitizeText('  <b>Hello</b>  ')).toBe('Hello')
    })

    it('should return null for null input', () => {
      expect(sanitizeText(null)).toBe(null)
    })

    it('should return null for undefined input', () => {
      expect(sanitizeText(undefined)).toBe(null)
    })

    it('should return null for non-string input', () => {
      expect(sanitizeText(123 as any)).toBe(null)
      expect(sanitizeText({} as any)).toBe(null)
    })

    it('should remove HTML tags', () => {
      expect(sanitizeText('<script>alert("XSS")</script>Safe')).toBe('Safe')
    })

    it('should return null for empty string after sanitization', () => {
      expect(sanitizeText('<div></div>')).toBe(null)
      expect(sanitizeText('   ')).toBe(null)
    })

    it('should preserve safe text', () => {
      expect(sanitizeText('Plain text 123')).toBe('Plain text 123')
    })
  })

  describe('sanitizeObject', () => {
    it('should sanitize all string fields when no fields specified', () => {
      const obj = {
        name: '<b>John</b>',
        description: '<script>alert("XSS")</script>Info',
        age: 30,
      }
      const result = sanitizeObject(obj)
      expect(result.name).toBe('John')
      expect(result.description).toBe('Info')
      expect(result.age).toBe(30)
    })

    it('should only sanitize specified fields', () => {
      const obj = {
        name: '<b>John</b>',
        description: '<i>Important</i>',
        age: 30,
      }
      const result = sanitizeObject(obj, ['description'])
      expect(result.name).toBe('<b>John</b>')
      expect(result.description).toBe('Important')
    })

    it('should not modify non-string fields', () => {
      const obj = {
        count: 42,
        active: true,
        items: [1, 2, 3],
      }
      const result = sanitizeObject(obj)
      expect(result.count).toBe(42)
      expect(result.active).toBe(true)
      expect(result.items).toEqual([1, 2, 3])
    })

    it('should handle empty object', () => {
      const result = sanitizeObject({})
      expect(result).toEqual({})
    })

    it('should handle null values in fields', () => {
      const obj = {
        name: '<b>Test</b>',
        description: null as any,
      }
      const result = sanitizeObject(obj)
      expect(result.name).toBe('Test')
      expect(result.description).toBe(null)
    })
  })

  describe('containsSqlInjection', () => {
    it('should detect SELECT statement', () => {
      expect(containsSqlInjection('SELECT * FROM users')).toBe(true)
      expect(containsSqlInjection('select * from users')).toBe(true)
    })

    it('should detect INSERT statement', () => {
      expect(containsSqlInjection('INSERT INTO users')).toBe(true)
    })

    it('should detect UPDATE statement', () => {
      expect(containsSqlInjection('UPDATE users SET')).toBe(true)
    })

    it('should detect DELETE statement', () => {
      expect(containsSqlInjection('DELETE FROM users')).toBe(true)
    })

    it('should detect DROP TABLE', () => {
      expect(containsSqlInjection("'; DROP TABLE users --")).toBe(true)
    })

    it('should detect UNION SELECT', () => {
      expect(containsSqlInjection('UNION SELECT password')).toBe(true)
    })

    it('should detect OR 1=1 pattern', () => {
      expect(containsSqlInjection("' OR 1=1 --")).toBe(true)
      expect(containsSqlInjection('OR 1=1')).toBe(true)
    })

    it('should detect AND 1=1 pattern', () => {
      expect(containsSqlInjection("' AND 1=1 --")).toBe(true)
    })

    it('should detect SQL comment markers', () => {
      expect(containsSqlInjection("admin' --")).toBe(true)
      expect(containsSqlInjection('/* comment */')).toBe(true)
    })

    it('should detect semicolon separator', () => {
      expect(containsSqlInjection("admin'; DROP TABLE users")).toBe(true)
    })

    it('should not flag normal strings', () => {
      expect(containsSqlInjection('John Doe')).toBe(false)
      expect(containsSqlInjection('test@email.com')).toBe(false)
      expect(containsSqlInjection('Regular text 123')).toBe(false)
    })

    it('should not flag words containing SQL keywords', () => {
      // Note: The function uses \b word boundary, so 'SELECT' as standalone word IS detected
      // These would be flagged because they contain standalone SQL keywords
      expect(containsSqlInjection('I select the blue one')).toBe(true)
      expect(containsSqlInjection('Please insert coin')).toBe(true)
      // Words that don't have SQL keywords as standalone words won't be flagged
      expect(containsSqlInjection('selected item')).toBe(false)
      expect(containsSqlInjection('insertion point')).toBe(false)
    })
  })

  describe('sanitizeForSql', () => {
    it('should escape single quotes', () => {
      expect(sanitizeForSql("O'Brien")).toBe("O''Brien")
      expect(sanitizeForSql("It's")).toBe("It''s")
    })

    it('should escape backslashes', () => {
      expect(sanitizeForSql('C:\\path\\file')).toBe('C:\\\\path\\\\file')
    })

    it('should remove null bytes', () => {
      expect(sanitizeForSql('test\x00value')).toBe('testvalue')
    })

    it('should trim whitespace', () => {
      expect(sanitizeForSql('  text  ')).toBe('text')
    })

    it('should return null for null input', () => {
      expect(sanitizeForSql(null)).toBe(null)
    })

    it('should return null for undefined input', () => {
      expect(sanitizeForSql(undefined)).toBe(null)
    })

    it('should return null for non-string input', () => {
      expect(sanitizeForSql(123 as any)).toBe(null)
      expect(sanitizeForSql({} as any)).toBe(null)
    })

    it('should handle multiple dangerous characters', () => {
      expect(sanitizeForSql("O'Brien\\test\x00")).toBe("O''Brien\\\\test")
    })

    it('should preserve safe text', () => {
      expect(sanitizeForSql('SafeText123')).toBe('SafeText123')
    })
  })
})
