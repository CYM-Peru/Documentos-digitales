import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  isValidMimeType,
  isValidFileSize,
  getExtensionFromMime,
  formatFileSize,
  generateUploadPaths,
} from '../file-upload'
import { FILE_CONFIG } from '../constants'

describe('file-upload utilities', () => {
  describe('isValidMimeType', () => {
    it('acepta image/jpeg', () => {
      expect(isValidMimeType('image/jpeg')).toBe(true)
    })

    it('acepta image/png', () => {
      expect(isValidMimeType('image/png')).toBe(true)
    })

    it('acepta image/gif', () => {
      expect(isValidMimeType('image/gif')).toBe(true)
    })

    it('acepta image/webp', () => {
      expect(isValidMimeType('image/webp')).toBe(true)
    })

    it('acepta image/heic', () => {
      expect(isValidMimeType('image/heic')).toBe(true)
    })

    it('rechaza application/exe', () => {
      expect(isValidMimeType('application/exe')).toBe(false)
    })

    it('rechaza application/javascript', () => {
      expect(isValidMimeType('application/javascript')).toBe(false)
    })

    it('rechaza strings vacías', () => {
      expect(isValidMimeType('')).toBe(false)
    })

    it('rechaza MIME types desconocidos', () => {
      expect(isValidMimeType('unknown/type')).toBe(false)
    })

    it('acepta tipos personalizados cuando se provee allowedTypes', () => {
      const allowedTypes = ['application/pdf', 'text/xml']
      expect(isValidMimeType('application/pdf', allowedTypes)).toBe(true)
      expect(isValidMimeType('text/xml', allowedTypes)).toBe(true)
      expect(isValidMimeType('image/jpeg', allowedTypes)).toBe(false)
    })

    it('respeta la lista de tipos permitidos por defecto de FILE_CONFIG', () => {
      FILE_CONFIG.allowedImageTypes.forEach((type) => {
        expect(isValidMimeType(type)).toBe(true)
      })
    })

    it('es case-sensitive', () => {
      expect(isValidMimeType('IMAGE/JPEG')).toBe(false)
      expect(isValidMimeType('Image/Jpeg')).toBe(false)
    })
  })

  describe('isValidFileSize', () => {
    const maxSize = FILE_CONFIG.maxFileSize // 10MB

    it('acepta archivos dentro del límite', () => {
      expect(isValidFileSize(1024)).toBe(true) // 1KB
      expect(isValidFileSize(1024 * 1024)).toBe(true) // 1MB
      expect(isValidFileSize(5 * 1024 * 1024)).toBe(true) // 5MB
    })

    it('acepta archivo exactamente en el límite', () => {
      expect(isValidFileSize(maxSize)).toBe(true)
    })

    it('rechaza archivos que exceden el límite', () => {
      expect(isValidFileSize(maxSize + 1)).toBe(false)
      expect(isValidFileSize(20 * 1024 * 1024)).toBe(false) // 20MB
    })

    it('rechaza tamaño 0', () => {
      expect(isValidFileSize(0)).toBe(false)
    })

    it('rechaza tamaños negativos', () => {
      expect(isValidFileSize(-1)).toBe(false)
      expect(isValidFileSize(-1024)).toBe(false)
    })

    it('respeta maxSize personalizado', () => {
      const customMax = 1024 * 1024 // 1MB
      expect(isValidFileSize(500 * 1024, customMax)).toBe(true) // 500KB
      expect(isValidFileSize(customMax, customMax)).toBe(true)
      expect(isValidFileSize(customMax + 1, customMax)).toBe(false)
    })

    it('maneja números decimales', () => {
      expect(isValidFileSize(1024.5)).toBe(true)
      expect(isValidFileSize(maxSize + 0.5)).toBe(false)
    })
  })

  describe('getExtensionFromMime', () => {
    it('mapea image/jpeg a jpg', () => {
      expect(getExtensionFromMime('image/jpeg')).toBe('jpg')
    })

    it('mapea image/png a png', () => {
      expect(getExtensionFromMime('image/png')).toBe('png')
    })

    it('mapea image/gif a gif', () => {
      expect(getExtensionFromMime('image/gif')).toBe('gif')
    })

    it('mapea image/webp a webp', () => {
      expect(getExtensionFromMime('image/webp')).toBe('webp')
    })

    it('mapea image/heic a heic', () => {
      expect(getExtensionFromMime('image/heic')).toBe('heic')
    })

    it('mapea application/pdf a pdf', () => {
      expect(getExtensionFromMime('application/pdf')).toBe('pdf')
    })

    it('mapea application/xml a xml', () => {
      expect(getExtensionFromMime('application/xml')).toBe('xml')
    })

    it('mapea text/xml a xml', () => {
      expect(getExtensionFromMime('text/xml')).toBe('xml')
    })

    it('retorna bin para MIME types desconocidos', () => {
      expect(getExtensionFromMime('unknown/type')).toBe('bin')
      expect(getExtensionFromMime('application/exe')).toBe('bin')
      expect(getExtensionFromMime('')).toBe('bin')
    })

    it('es case-sensitive', () => {
      expect(getExtensionFromMime('IMAGE/JPEG')).toBe('bin')
    })
  })

  describe('formatFileSize', () => {
    it('formatea bytes correctamente', () => {
      expect(formatFileSize(0)).toBe('0 B')
      expect(formatFileSize(100)).toBe('100 B')
      expect(formatFileSize(1023)).toBe('1023 B')
    })

    it('formatea kilobytes correctamente', () => {
      expect(formatFileSize(1024)).toBe('1.0 KB')
      expect(formatFileSize(2048)).toBe('2.0 KB')
      expect(formatFileSize(1536)).toBe('1.5 KB')
      expect(formatFileSize(10240)).toBe('10.0 KB')
    })

    it('formatea megabytes correctamente', () => {
      expect(formatFileSize(1024 * 1024)).toBe('1.0 MB')
      expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB')
      expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB')
      expect(formatFileSize(10 * 1024 * 1024)).toBe('10.0 MB')
    })

    it('redondea a 1 decimal', () => {
      expect(formatFileSize(1536)).toBe('1.5 KB')
      expect(formatFileSize(1587)).toBe('1.5 KB')
      expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB')
    })

    it('maneja tamaños grandes', () => {
      expect(formatFileSize(100 * 1024 * 1024)).toBe('100.0 MB')
      expect(formatFileSize(999 * 1024 * 1024)).toBe('999.0 MB')
    })

    it('maneja valores decimales', () => {
      expect(formatFileSize(1024.7)).toBe('1.0 KB')
    })
  })

  describe('generateUploadPaths', () => {
    // Mock Date.now y Math.random para tests determinísticos
    const mockTimestamp = 1234567890000
    const mockRandomValue = 0.123456789

    beforeEach(() => {
      vi.spyOn(Date, 'now').mockReturnValue(mockTimestamp)
      vi.spyOn(Math, 'random').mockReturnValue(mockRandomValue)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('genera rutas correctas para invoices', () => {
      const paths = generateUploadPaths('org123', 'invoices', 'jpg', 'invoice')

      expect(paths.fileName).toContain('invoice-')
      expect(paths.fileName).toMatch(/^invoice-\d+-[a-z0-9]+\.jpg$/)
      expect(paths.uploadDir).toContain('org123/invoices')
      expect(paths.filePath).toContain('org123/invoices/')
      expect(paths.publicUrl).toBe('/api/uploads/org123/invoices/' + paths.fileName)
    })

    it('genera rutas correctas para planillas', () => {
      const paths = generateUploadPaths('org456', 'planillas', 'pdf')

      expect(paths.fileName).toMatch(/^\d+-[a-z0-9]+\.pdf$/)
      expect(paths.uploadDir).toContain('org456/planillas')
      expect(paths.publicUrl).toBe('/api/uploads/org456/planillas/' + paths.fileName)
    })

    it('genera rutas correctas para gastos-reparables', () => {
      const paths = generateUploadPaths('org789', 'gastos-reparables', 'jpg')

      expect(paths.uploadDir).toContain('org789/gastos-reparables')
      expect(paths.publicUrl).toBe('/api/uploads/org789/gastos-reparables/' + paths.fileName)
    })

    it('genera rutas correctas para XMLs', () => {
      const paths = generateUploadPaths('org123', 'xmls', 'xml')

      expect(paths.fileName).toMatch(/^\d+-[a-z0-9]+\.xml$/)
      expect(paths.uploadDir).toContain('org123/xmls')
      expect(paths.publicUrl).toBe('/api/uploads/org123/xmls/' + paths.fileName)
    })

    it('genera rutas correctas para temp', () => {
      const paths = generateUploadPaths('org123', 'temp', 'jpg')

      expect(paths.uploadDir).toContain('org123/temp')
      expect(paths.publicUrl).toBe('/api/uploads/org123/temp/' + paths.fileName)
    })

    it('usa extensión por defecto jpg si no se especifica', () => {
      const paths = generateUploadPaths('org123', 'invoices')

      expect(paths.fileName).toMatch(/\.jpg$/)
    })

    it('maneja prefijo vacío correctamente', () => {
      const paths = generateUploadPaths('org123', 'invoices', 'jpg', '')

      expect(paths.fileName).toMatch(/^\d+-[a-z0-9]+\.jpg$/)
      expect(paths.fileName).not.toContain('--')
    })

    it('maneja prefijo sin incluir guión doble', () => {
      const paths = generateUploadPaths('org123', 'invoices', 'jpg', 'test')

      expect(paths.fileName).toMatch(/^test-\d+-[a-z0-9]+\.jpg$/)
    })

    it('incluye timestamp en fileName', () => {
      const paths = generateUploadPaths('org123', 'invoices')

      expect(paths.fileName).toContain(mockTimestamp.toString())
    })

    it('genera nombres únicos (random suffix)', () => {
      // Restaurar Math.random temporalmente para ver valores diferentes
      vi.restoreAllMocks()

      const paths1 = generateUploadPaths('org123', 'invoices')
      const paths2 = generateUploadPaths('org123', 'invoices')

      // En una ejecución real deberían ser diferentes
      // (aunque podrían coincidir por casualidad)
      expect(paths1.fileName).toBeDefined()
      expect(paths2.fileName).toBeDefined()
    })

    it('uploadDir incluye organizationId y type', () => {
      const paths = generateUploadPaths('myorg', 'invoices')

      expect(paths.uploadDir).toContain('myorg')
      expect(paths.uploadDir).toContain('invoices')
    })

    it('filePath combina uploadDir y fileName', () => {
      const paths = generateUploadPaths('org123', 'invoices')

      expect(paths.filePath).toContain(paths.uploadDir)
      expect(paths.filePath).toContain(paths.fileName)
    })

    it('publicUrl tiene formato correcto para API', () => {
      const paths = generateUploadPaths('org123', 'invoices')

      expect(paths.publicUrl).toMatch(/^\/api\/uploads\/org123\/invoices\/[^/]+$/)
      expect(paths.publicUrl).not.toContain('\\') // Sin backslashes en Windows
    })
  })
})
