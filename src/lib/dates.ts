/**
 * Utilidades para manejo de fechas sin problemas de zona horaria
 *
 * PROBLEMA: Cuando se guarda "2026-01-14" como Date, JavaScript lo interpreta
 * como 2026-01-14T00:00:00Z (medianoche UTC). En Perú (UTC-5), esto se muestra
 * como 2026-01-13T19:00:00 (día anterior).
 *
 * SOLUCIÓN: Guardar fechas a mediodía UTC (12:00:00Z) para que nunca cambien
 * de día sin importar la zona horaria.
 */

/**
 * Convierte un string de fecha (YYYY-MM-DD) a Date a mediodía UTC
 * Esto evita que la fecha cambie de día al mostrarla en cualquier zona horaria
 */
export function parseDateLocal(dateString: string | null | undefined): Date | null {
  if (!dateString) return null

  // Si ya es una fecha ISO completa, extraer solo la parte de fecha
  const datePart = dateString.split('T')[0]

  // Crear fecha a mediodia UTC para evitar cambios de dia por zona horaria
  const d = new Date(`${datePart}T12:00:00.000Z`)
  if (isNaN(d.getTime())) return null
  return d
}

/**
 * Formatea una fecha para mostrar en inputs type="date" (YYYY-MM-DD)
 * Extrae correctamente el día sin importar la zona horaria
 */
export function formatDateForInput(date: Date | string | null | undefined): string {
  if (!date) return ''

  const d = typeof date === 'string' ? new Date(date) : date
  if (isNaN(d.getTime())) return ''

  // Usar UTC para evitar problemas de zona horaria
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

/**
 * Formatea una fecha para mostrar al usuario (DD/MM/YYYY)
 */
export function formatDateDisplay(date: Date | string | null | undefined): string {
  if (!date) return ''

  const d = typeof date === 'string' ? new Date(date) : date
  if (isNaN(d.getTime())) return ''

  const day = String(d.getUTCDate()).padStart(2, '0')
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const year = d.getUTCFullYear()

  return `${day}/${month}/${year}`
}

/**
 * Obtiene solo el día del mes de una fecha (usando UTC)
 */
export function getDayOfMonth(date: Date | string | null | undefined): number | null {
  if (!date) return null
  const d = typeof date === 'string' ? new Date(date) : date
  return d.getUTCDate()
}

/**
 * Obtiene la fecha de hoy en formato YYYY-MM-DD
 */
export function getTodayString(): string {
  const now = new Date()
  const peruNow = new Date(now.getTime() - 5 * 60 * 60 * 1000)
  const year = peruNow.getUTCFullYear()
  const month = String(peruNow.getUTCMonth() + 1).padStart(2, '0')
  const day = String(peruNow.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Convierte una fecha a hora de Perú (UTC-5) en formato "YYYY-MM-DD HH:MM:SS"
 */
export function toPeruTime(date: Date): string {
  const peruDate = new Date(date.getTime() - 5 * 60 * 60 * 1000)
  return peruDate.toISOString().replace('T', ' ').substring(0, 19)
}

/**
 * Extrae una fecha de emisión de texto OCR raw usando múltiples patrones.
 * Busca primero "Fecha de Emisión" y luego cualquier fecha válida.
 * Retorna Date a mediodía UTC o null si no encuentra nada.
 */
export function extractDateFromText(rawText: string | null | undefined): Date | null {
  if (!rawText) return null

  // Normalizar saltos de línea y espacios múltiples
  const text = rawText.replace(/\r\n/g, '\n').replace(/\s+/g, ' ')

  // PRIORIDAD 1: Buscar "FECHA DE EMISIÓN" o variantes seguido de una fecha
  const emisionPatterns = [
    // "FECHA DE EMISIÓN: 2026-03-19" o "FECHA DE EMISIÓN\n: 2026-03-19"
    /FECHA\s*(?:DE\s*)?EMISI[OÓ]N\s*[:\-]?\s*(\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2})/i,
    /FECHA\s*(?:DE\s*)?EMISI[OÓ]N\s*[:\-]?\s*(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4})/i,
    /F\.\s*EMISI[OÓ]N\s*[:\-]?\s*(\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2})/i,
    /F\.\s*EMISI[OÓ]N\s*[:\-]?\s*(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4})/i,
    // "FECHA EMISIÓN" + fecha en la misma línea o separada por : o espacio
    /EMISI[OÓ]N[^0-9]{0,20}(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4})/i,
    /EMISI[OÓ]N[^0-9]{0,20}(\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2})/i,
  ]

  for (const pattern of emisionPatterns) {
    const match = text.match(pattern)
    if (match) {
      const parsed = parseDateString(match[1])
      if (parsed) return parsed
    }
  }

  // PRIORIDAD 1B: Buscar en el texto raw sin normalizar (preservar \n)
  // Patrón especial para OCR que pone "FECHA DE EMISIÓN" en una línea y ": 2026-03-19" en otra
  const rawLines = (rawText || '').split('\n').map((l) => l.trim())
  for (let i = 0; i < rawLines.length; i++) {
    if (/FECHA\s*(?:DE\s*)?EMISI[OÓ]N/i.test(rawLines[i])) {
      // Buscar fecha en las siguientes 3 líneas
      for (let j = i; j <= Math.min(i + 3, rawLines.length - 1); j++) {
        const dateMatch =
          rawLines[j].match(/(\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2})/) ||
          rawLines[j].match(/(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4})/)
        if (dateMatch) {
          const parsed = parseDateString(dateMatch[1])
          if (parsed) return parsed
        }
      }
    }
  }

  // PRIORIDAD 2: Cualquier fecha en formato YYYY-MM-DD (formato ISO)
  const isoMatch = text.match(/\b(\d{4}[\-\/](0[1-9]|1[0-2])[\-\/](0[1-9]|[12]\d|3[01]))\b/)
  if (isoMatch) {
    const parsed = parseDateString(isoMatch[1])
    if (parsed) return parsed
  }

  // PRIORIDAD 3: Cualquier fecha en formato DD/MM/YYYY o DD-MM-YYYY
  const dmy4Match = text.match(/\b(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{4})\b/)
  if (dmy4Match) {
    const parsed = parseDateString(dmy4Match[1])
    if (parsed) return parsed
  }

  // PRIORIDAD 4: Fecha en formato DD/MM/YY (2 dígitos de año)
  const dmy2Match = text.match(/\b(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2})\b/)
  if (dmy2Match) {
    const parsed = parseDateString(dmy2Match[1])
    if (parsed) return parsed
  }

  return null
}

/**
 * Parsea un string de fecha en múltiples formatos al formato Date mediodía UTC.
 * Soporta: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY
 */
function parseDateString(dateStr: string): Date | null {
  if (!dateStr) return null

  const sep = dateStr.includes('/') ? '/' : '-'
  const parts = dateStr.split(sep).map((p) => parseInt(p, 10))

  if (parts.length !== 3 || parts.some(isNaN)) return null

  let year: number, month: number, day: number

  if (parts[0] > 31) {
    // Formato YYYY-MM-DD
    year = parts[0]
    month = parts[1]
    day = parts[2]
  } else {
    // Formato DD/MM/YYYY o DD/MM/YY
    day = parts[0]
    month = parts[1]
    year = parts[2]
  }

  // Año de 2 dígitos → 20XX
  if (year < 100) {
    year += 2000
  }

  // Validar rangos
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  // Crear fecha a mediodía UTC para evitar cambios de día por zona horaria
  const d = new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00.000Z`)
  if (isNaN(d.getTime())) return null

  return d
}

const MESES = [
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
] as const

/**
 * Obtiene el periodo actual en formato "MES AÑO" (ej: "FEBRERO 2026")
 */
export function getCurrentPeriodo(): string {
  const now = new Date()
  const peruNow = new Date(now.getTime() - 5 * 60 * 60 * 1000)
  return `${MESES[peruNow.getUTCMonth()]} ${peruNow.getUTCFullYear()}`
}
