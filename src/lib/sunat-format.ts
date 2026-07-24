/**
 * Utilidades de formateo para datos SUNAT
 * Centraliza la lógica de decodificación de estados SUNAT
 * que se repite en google-sheets.ts (3 veces) y otros servicios
 */

/**
 * Decodifica el estado de verificación SUNAT a texto legible
 */
export function formatEstadoSunat(verified?: boolean | null): string {
  if (verified === true) return '✅ VÁLIDO'
  if (verified === false) return '❌ NO VÁLIDO'
  return '⏳ PENDIENTE'
}

/**
 * Decodifica el código Estado CP (Comprobante de Pago) según SUNAT
 */
export function formatEstadoCp(code?: string | null): string {
  switch (code) {
    case '1':
      return '1 - VÁLIDO'
    case '0':
      return '0 - NO EXISTE'
    case '2':
      return '2 - ANULADO'
    case '3':
      return '3 - RECHAZADO'
    default:
      return code || ''
  }
}

/**
 * Decodifica el Estado RUC según SUNAT
 */
export function formatEstadoRuc(code?: string | null): string {
  switch (code) {
    case '00':
      return '00 - ACTIVO'
    case '01':
      return '01 - BAJA PROVISIONAL'
    case '02':
      return '02 - BAJA DEFINITIVA'
    case '03':
      return '03 - BAJA DE OFICIO'
    default:
      return code || ''
  }
}

/**
 * Formatea las observaciones SUNAT como string
 */
export function formatObservaciones(observaciones?: unknown): string {
  if (observaciones && Array.isArray(observaciones)) {
    return observaciones.join('; ')
  }
  return ''
}

/**
 * Resultado completo del formateo SUNAT para Google Sheets
 */
export interface SunatFormatResult {
  estadoSunat: string
  estadoCpDescripcion: string
  estadoRucDescripcion: string
  observaciones: string
  fechaVerificacion: string
}

/**
 * Formatea todos los datos SUNAT de una factura para Google Sheets
 */
export function formatSunatData(
  data: {
    sunatVerified?: boolean | null
    sunatEstadoCp?: string | null
    sunatEstadoRuc?: string | null
    sunatObservaciones?: unknown
    sunatVerifiedAt?: Date | null
  },
  toPeruTime: (date: Date) => string
): SunatFormatResult {
  return {
    estadoSunat: formatEstadoSunat(data.sunatVerified),
    estadoCpDescripcion: formatEstadoCp(data.sunatEstadoCp),
    estadoRucDescripcion: formatEstadoRuc(data.sunatEstadoRuc),
    observaciones: formatObservaciones(data.sunatObservaciones),
    fechaVerificacion: data.sunatVerifiedAt ? toPeruTime(data.sunatVerifiedAt) : '',
  }
}
