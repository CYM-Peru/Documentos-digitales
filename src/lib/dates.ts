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

  // Crear fecha a mediodía UTC para evitar cambios de día por zona horaria
  return new Date(`${datePart}T12:00:00.000Z`)
}

/**
 * Formatea una fecha para mostrar en inputs type="date" (YYYY-MM-DD)
 * Extrae correctamente el día sin importar la zona horaria
 */
export function formatDateForInput(date: Date | string | null | undefined): string {
  if (!date) return ''

  const d = typeof date === 'string' ? new Date(date) : date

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
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
