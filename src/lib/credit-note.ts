/**
 * Lógica compartida de Notas de Crédito (NDC) — Gestión Documentos.
 *
 * Una NDC se sube por el mismo flujo de OCR que cualquier documento, pero queda
 * vinculada (`appliesToInvoiceId`) a la factura/documento de la MISMA rendición/caja
 * chica al que descuenta su monto. No requiere aprobación.
 *
 * En la tabla intermedia del ERP (`CntCtaRendicionDocumentosIA` / `CntCtaCajaChicaDocumentosIA`)
 * la NDC viaja con el TEXTO del tipo (columna `[Tipo Documento]`) y monto POSITIVO; el
 * procedimiento del contable la reconoce y la coloca sola en el DEBE.
 */

/**
 * Texto EXACTO del tipo de documento que debe llegar a la tabla intermedia MSSQL
 * en la columna `[Tipo Documento]` para una Nota de Crédito.
 *
 * Coincide con `DOCUMENT_TYPE_MAP['07']` de `invoice-ocr-processor.ts` (cómo el OCR
 * mapea el código SUNAT 07). El pipeline (`invoice-export-pipeline.ts`) pasa
 * `invoice.documentType` (texto) directo a `[Tipo Documento]`, así que cuando el OCR
 * detecta una NDC ya llega con este valor sin tocar el repositorio MSSQL.
 *
 * VERIFICAR con la PRIMERA NDC real que caiga en el debe del contable: si el ERP
 * espera el código "07" en vez de este texto, cambiar el valor de esta constante
 * (es el único punto a tocar; el resto del flujo la propaga).
 */
export const NDC_TIPO_DOCUMENTO = 'NOTA DE CRÉDITO ELECTRÓNICA'

/** Código SUNAT (Catálogo 1) de la Nota de Crédito. */
export const NDC_TIPO_CODIGO = '07'

/**
 * Normaliza un serie-número a una forma comparable: mayúsculas, sin espacios,
 * separador `-`. Ej: " f001 - 12345 " → "F001-12345".
 */
export function normalizeSerie(serie: string | null | undefined): string {
  if (!serie) return ''
  return serie
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-') // guiones tipográficos → guion normal
    .trim()
}

/**
 * Extrae la parte "serie-número" del `docRelacionado` que el OCR devuelve para una NDC.
 * El formato típico es "tipo-serie-numero" (ej "01-F001-12345"); algunos proveedores
 * omiten el tipo y devuelven solo "F001-12345".
 *
 * Estrategia: si hay 3+ segmentos separados por `-` y el primero parece un código de
 * tipo (1-2 dígitos), se descarta ese primer segmento. Si no, se devuelve normalizado.
 */
export function extractSerieFromDocRelacionado(docRelacionado: string | null | undefined): string {
  const norm = normalizeSerie(docRelacionado)
  if (!norm) return ''
  const parts = norm.split('-')
  if (parts.length >= 3 && /^[0-9]{1,2}$/.test(parts[0])) {
    return parts.slice(1).join('-')
  }
  return norm
}

/**
 * Decide si el `docRelacionado` de una NDC apunta a la factura destino elegida.
 * Comparación tolerante (normalizada). Devuelve `true` también cuando no hay
 * `docRelacionado` legible (no podemos contradecir al usuario sin evidencia) —
 * el caller decide si avisa por dato faltante.
 */
export function creditNoteMatchesInvoice(
  docRelacionado: string | null | undefined,
  targetSerieNumero: string | null | undefined
): { matches: boolean; hasRelated: boolean; relatedSerie: string } {
  const relatedSerie = extractSerieFromDocRelacionado(docRelacionado)
  const target = normalizeSerie(targetSerieNumero)
  const hasRelated = relatedSerie.length > 0

  if (!hasRelated || !target) {
    // Sin docRelacionado legible o sin serie destino: no afirmamos mismatch.
    return { matches: true, hasRelated, relatedSerie }
  }

  // Coincidencia exacta o por inclusión (cubre prefijos de serie ligeramente distintos).
  const matches = relatedSerie === target || relatedSerie.endsWith(target) || target.endsWith(relatedSerie)

  return { matches, hasRelated, relatedSerie }
}

/** Forma mínima de un invoice que necesitan los cálculos de NDC (sirve para BD y UI). */
export interface CreditNoteAware {
  id: string
  totalAmount?: number | string | null
  isCreditNote?: boolean | null
  appliesToInvoiceId?: string | null
}

export interface InvoiceNetInfo {
  /** Suma de los montos de las NDC aplicadas a esta factura (positivo). */
  ndcTotal: number
  /** Monto neto = total − ndcTotal (puede ser 0 o negativo si la NDC supera la factura). */
  neto: number
  /** Cuántas NDC apuntan a esta factura. */
  ndcCount: number
}

const toNum = (v: number | string | null | undefined): number => {
  if (v == null) return 0
  const n = typeof v === 'string' ? parseFloat(v) : Number(v)
  return isNaN(n) ? 0 : n
}

/**
 * Calcula, para un conjunto de documentos de una rendición/caja chica:
 *  - por cada factura (no-NDC): cuánto le restan las NDC que la referencian y su neto.
 *  - el total NETO del conjunto (suma de facturas − suma de NDC aplicadas).
 *
 * Es solo para la VISTA y los cálculos del cockpit; el ERP descuenta por su lado al
 * reconocer la NDC en el debe.
 */
export function computeNetForInvoices<T extends CreditNoteAware>(
  invoices: T[]
): {
  /** Mapa facturaId → info de neto. */
  byInvoiceId: Record<string, InvoiceNetInfo>
  /** Suma de totales de facturas (no-NDC). */
  totalBruto: number
  /** Suma de montos de NDC aplicadas. */
  totalNdc: number
  /** Total neto del conjunto. */
  totalNeto: number
} {
  const byInvoiceId: Record<string, InvoiceNetInfo> = {}

  // Inicializar info por cada factura no-NDC.
  let totalBruto = 0
  for (const inv of invoices) {
    if (inv.isCreditNote) continue
    const total = toNum(inv.totalAmount)
    totalBruto += total
    byInvoiceId[inv.id] = { ndcTotal: 0, neto: total, ndcCount: 0 }
  }

  // Acumular NDC sobre su factura destino. Solo cuentan al total las NDC que SÍ se aplican
  // a una factura presente en el conjunto (una NDC huérfana no debe alterar el total neto).
  let totalNdc = 0
  for (const inv of invoices) {
    if (!inv.isCreditNote) continue
    const monto = toNum(inv.totalAmount)
    const targetId = inv.appliesToInvoiceId
    if (targetId && byInvoiceId[targetId]) {
      byInvoiceId[targetId].ndcTotal += monto
      byInvoiceId[targetId].neto -= monto
      byInvoiceId[targetId].ndcCount += 1
      totalNdc += monto
    }
  }

  return {
    byInvoiceId,
    totalBruto,
    totalNdc,
    totalNeto: totalBruto - totalNdc,
  }
}
