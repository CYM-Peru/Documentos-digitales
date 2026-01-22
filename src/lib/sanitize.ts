/**
 * Sanitización de Inputs
 *
 * Previene XSS y otros ataques de inyección limpiando
 * datos de entrada antes de guardarlos en la base de datos.
 */

/**
 * Caracteres HTML peligrosos que pueden causar XSS
 */
const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#x60;',
  '=': '&#x3D;',
}

/**
 * Escapa caracteres HTML peligrosos
 */
export function escapeHtml(str: string): string {
  return str.replace(/[&<>"'`=/]/g, (char) => HTML_ESCAPE_MAP[char] || char)
}

/**
 * Elimina tags HTML completamente
 */
export function stripHtml(str: string): string {
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Remove scripts
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '') // Remove styles
    .replace(/<[^>]*>/g, '') // Remove all HTML tags
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+\s*=/gi, '') // Remove event handlers like onclick=
    .trim()
}

/**
 * Sanitiza una cadena de texto para uso seguro
 * - Elimina tags HTML
 * - Elimina scripts y event handlers
 * - Recorta espacios en blanco
 */
export function sanitizeText(input: string | null | undefined): string | null {
  if (input === null || input === undefined) return null
  if (typeof input !== 'string') return null

  return stripHtml(input).trim() || null
}

/**
 * Sanitiza un objeto completo, aplicando sanitización a todos los campos string
 */
export function sanitizeObject<T extends Record<string, any>>(
  obj: T,
  fieldsToSanitize?: string[]
): T {
  const result = { ...obj }

  for (const key in result) {
    if (typeof result[key] === 'string') {
      // Si se especifican campos, solo sanitizar esos
      if (!fieldsToSanitize || fieldsToSanitize.includes(key)) {
        result[key] = sanitizeText(result[key]) as any
      }
    }
  }

  return result
}

/**
 * Campos que típicamente necesitan sanitización en la aplicación
 */
export const FIELDS_TO_SANITIZE = [
  'observacion',
  'comentarios',
  'comentariosAprobacion',
  'conceptoGasto',
  'glosaEditada',
  'motivo',
  'descripcion',
  'anotacionManuscrita',
  'resumenItems',
]

/**
 * Sanitiza los campos comunes de una factura/planilla
 */
export function sanitizeInvoiceData<T extends Record<string, any>>(data: T): T {
  return sanitizeObject(data, FIELDS_TO_SANITIZE)
}

/**
 * Valida que un string no contenga patrones de inyección SQL básicos
 * NOTA: Esto es una capa adicional, no reemplaza el uso de parámetros en queries
 */
export function containsSqlInjection(str: string): boolean {
  const sqlPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|ALTER|CREATE|TRUNCATE)\b)/i,
    /(--|;|\/\*|\*\/)/,
    /(\bOR\b\s+\d+\s*=\s*\d+)/i, // OR 1=1
    /(\bAND\b\s+\d+\s*=\s*\d+)/i, // AND 1=1
  ]

  return sqlPatterns.some((pattern) => pattern.test(str))
}

/**
 * Sanitiza un valor para uso en SQL (capa adicional de seguridad)
 * NOTA: Siempre usar parámetros en queries, esto es solo backup
 */
export function sanitizeForSql(str: string | null | undefined): string | null {
  if (str === null || str === undefined) return null
  if (typeof str !== 'string') return null

  // Remover caracteres peligrosos para SQL
  return str
    .replace(/'/g, "''") // Escape single quotes
    .replace(/\\/g, '\\\\') // Escape backslashes
    .replace(/\x00/g, '') // Remove null bytes
    .trim()
}
