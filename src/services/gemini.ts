import { GoogleGenerativeAI } from '@google/generative-ai'
import { createLogger } from '@/lib/logger'

const log = createLogger('GeminiService')

interface GeminiCredentials {
  apiKey: string
  model?: string
  customPrompt?: string
}

interface ExtractedInvoiceData {
  documentType?: string
  documentTypeCode?: string
  vendorName?: string
  rucEmisor?: string
  razonSocialEmisor?: string
  domicilioFiscalEmisor?: string
  serieNumero?: string
  invoiceNumber?: string
  invoiceDate?: Date
  subtotal?: number
  igvTasa?: number
  igvMonto?: number
  totalAmount?: number
  taxAmount?: number
  currency?: string
  rucReceptor?: string
  dniReceptor?: string
  razonSocialReceptor?: string
  qrCode?: string // Contenido del código QR extraído
}

export class GeminiService {
  private genAI: GoogleGenerativeAI
  private model: string
  private customPrompt?: string
  private maxRetries: number = 3
  private baseDelayMs: number = 1000

  constructor(credentials: GeminiCredentials) {
    this.genAI = new GoogleGenerativeAI(credentials.apiKey)
    this.model = credentials.model || 'gemini-2.5-flash'
    this.customPrompt = credentials.customPrompt
  }

  /**
   * Helper para esperar con delay exponencial
   */
  private async delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  /**
   * Ejecuta una función con reintentos y backoff exponencial
   */
  private async withRetry<T>(operation: () => Promise<T>, operationName: string): Promise<T> {
    let lastError: Error | null = null

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await operation()
      } catch (error: any) {
        lastError = error
        const isRetryable = this.isRetryableError(error)

        log.warn(`${operationName} - Intento ${attempt}/${this.maxRetries} falló: ${error.message}`)

        if (!isRetryable || attempt === this.maxRetries) {
          log.error(`${operationName} - Error no recuperable o máx reintentos alcanzado`)
          throw error
        }

        // Backoff exponencial: 1s, 2s, 4s...
        const delayMs = this.baseDelayMs * Math.pow(2, attempt - 1)
        log.info(`${operationName} - Esperando ${delayMs}ms antes de reintentar...`)
        await this.delay(delayMs)
      }
    }

    throw lastError || new Error(`${operationName} falló después de ${this.maxRetries} intentos`)
  }

  /**
   * Determina si un error es recuperable (rate limit, timeout, error temporal)
   */
  private isRetryableError(error: any): boolean {
    const message = error.message?.toLowerCase() || ''
    const status = error.status || error.statusCode

    // Rate limit (429), Server errors (5xx), timeouts
    if (status === 429 || (status >= 500 && status < 600)) return true

    // Errores comunes recuperables
    if (
      message.includes('rate') ||
      message.includes('limit') ||
      message.includes('quota') ||
      message.includes('timeout') ||
      message.includes('overloaded') ||
      message.includes('temporarily') ||
      message.includes('503') ||
      message.includes('429')
    ) {
      return true
    }

    return false
  }

  async analyzeInvoice(imageBuffer: Buffer): Promise<ExtractedInvoiceData> {
    return this.withRetry(async () => {
      log.info(`Gemini Vision - Analizando factura con IA real (${this.model})...`)

      const model = this.genAI.getGenerativeModel({ model: this.model })

      // Usar prompt personalizado si existe, sino usar el por defecto
      // Formato TOON (Token-Oriented Object Notation) - optimizado para LLMs
      const defaultPrompt = `Extrae datos de este comprobante peruano. Retorna JSON.

TIPOS_DOCUMENTO
documentType | documentTypeCode | identificadores
FACTURA ELECTRÓNICA | 01 | título "FACTURA", serie F###
BOLETA DE VENTA | 03 | título "BOLETA", serie B###
LIQUIDACIÓN DE COMPRA | 04 | título "LIQUIDACIÓN DE COMPRA", emisor compra a productor sin RUC
NOTA DE CRÉDITO | 07 | título "NOTA DE CRÉDITO" (anula/descuenta doc previo, SIEMPRE referencia documento original)
NOTA DE DÉBITO | 08 | título "NOTA DE DÉBITO" (carga adicional sobre doc previo, referencia documento original)
GUÍA DE REMISIÓN ELECTRÓNICA | 09 | título "GUÍA DE REMISIÓN", traslado mercadería, serie T### o EG##
RECIBO POR HONORARIOS | 12 | título "RECIBO POR HONORARIOS", emisor persona natural (RUC inicia con 10), serie E###
TICKET MÁQUINA REGISTRADORA | 12 | tickets de supermercado/grifo con RUC corto
RECIBO DE LUZ | 14 | empresa luz (PLUZ, ENEL, LUZ DEL SUR), "Nro. Recibo"
RECIBO DE AGUA | 14 | empresa agua (SEDAPAL), "Nro. Recibo"
RECIBO DE GAS | 14 | empresa gas (CALIDDA), "Nro. Recibo"
RECIBO DE SERVICIO | 14 | otros servicios públicos, "Nro. Recibo"
RECIBO DE TELÉFONO | 14 | empresa telecom (MOVISTAR, CLARO, ENTEL, BITEL, TELEFÓNICA)
RECIBO DE INTERNET | 14 | servicio internet (MOVISTAR, CLARO, WIN)
BOLETO AÉREO BVME | 15 | pasaje aéreo (LATAM, Sky, JetSmart, Avianca), "BOARDING PASS" o "BOLETO ELECTRÓNICO"
BOLETO TERRESTRE | 16 | pasaje bus interprovincial (Cruz del Sur, Oltursa, Excluciva, Movil Tours)
COMPROBANTE DE RETENCIÓN | 20 | título "COMPROBANTE DE RETENCIÓN", serie R###, retención IGV/Renta
COMPROBANTE DE PERCEPCIÓN | 40 | título "COMPROBANTE DE PERCEPCIÓN", serie P###, percepción IGV
RECIBO DE ARRENDAMIENTO | 02 | formulario virtual 1683 SUNAT (alquileres, renta 1ra cat)
DOCUMENTO NO DOMICILIADO | 91 | invoice/factura del exterior, sin RUC peruano, currency USD/EUR
RECIBO SIMPLE | 98 | palabra "RECIBO", "Nº" en color rojo/destacado, sin serie formal
TICKET/VALE | 99 | sin RUC, tickets de taxi/tienda/mercado/peajes
PLANILLA MOVILIDAD | MOVILIDAD | formulario gastos transporte

CAMPOS_EXTRAER
campo | buscar | formato | notas
documentType | título documento | string | según tabla TIPOS_DOCUMENTO
documentTypeCode | - | string | código según tipo
rucEmisor | "RUC:" 11 dígitos | ^[0-9]{11}$ | null si ticket simple
razonSocialEmisor | después de RUC o cabecera | string | nombre negocio si no hay razón social
vendorName | nombre comercial visible | string | igual a razonSocialEmisor
domicilioFiscalEmisor | dirección fiscal | string | null en tickets
serieNumero | serie-número | string | CAMPO CRÍTICO - NUNCA dejar null si existe en el documento. FORMATO GENERAL: [LETRAS][NÚMEROS_OPCIONALES]-[NÚMEROS]. Buscar CUALQUIER código alfanumérico seguido de guión y números. Ejemplos reales: F001-12345, FO04-1741, FC01-999, FT01-00000740, FF01-123, FAC-12345, FTVI-12345, BOL-99999, B001-12345, BV01-999, BT01-123, E001-34, T001-999, S810-0005492916, EB01-123. Los prefijos son LIBRES (1-4 letras: F, FO, FC, FT, FF, FB, FAC, FTVI, B, BV, BT, BOL, E, EB, T, S, etc.) seguidos OPCIONALMENTE de 0-4 dígitos, guión, y el número correlativo. Algunas empresas usan prefijos solo de letras sin números de serie (ej: FAC-001, FTVI-123). DÓNDE BUSCAR: cerca de "FACTURA", "BOLETA", "RECIBO", "N°", "Nro", "Nro. Recibo", título del documento. Para servicios públicos (luz/agua/gas): buscar "N° de Recibo" o "Nro. Recibo" y usar el valor completo. Ver NÚMERO_RECIBO para recibos simples
invoiceNumber | igual serieNumero | string | número principal del documento
invoiceDate | "FECHA EMISIÓN" "FECHA DE EMISIÓN" "F. EMISIÓN" | YYYY-MM-DD | SIEMPRE usar fecha de EMISIÓN, NUNCA fecha de vencimiento
subtotal | "OP GRAVADA" "VALOR VENTA" "SUBTOTAL" "BASE IMPONIBLE" "SUB TOTAL" | float(2dec) | null en tickets sin IGV. DEBE ser MENOR que totalAmount
igvTasa | porcentaje IGV | float | 18.0 típico, null si no aplica
igvMonto | "IGV" "I.G.V." "IMP" "IMP." "Impuesto" "Tax" "IMPUESTO GENERAL A LAS VENTAS" monto en soles | float(2dec) | null en tickets sin IGV. DEBE ser MENOR que totalAmount. igvMonto = subtotal × 0.18
totalAmount | "TOTAL" "IMPORTE TOTAL" "TOTAL A PAGAR" "S/." | float(2dec) | SIEMPRE extraer. Es el monto MÁS GRANDE del documento. subtotal + igvMonto = totalAmount
descuentoGlobal | "DESCUENTO" "DSCTO" "DESC." monto total de descuentos | float(2dec)|null
otrosCargos | "OTROS CARGOS" "CARGOS" "RECARGO" "FLETE" "SERVICIO" | float(2dec)|null
icbper | "ICBPER" "IMP. BOLSA" "BOLSA PLASTICA" impuesto bolsas | float(2dec)|null
currency | "S/" "PEN" "SOLES" | PEN/USD | default PEN
rucReceptor | RUC cliente 11 dígitos | string | null si no existe
dniReceptor | DNI cliente 8 dígitos | ^[0-9]{8}$ | null si no existe
razonSocialReceptor | "RECIBÍ DE" nombre cliente | string | persona que paga
qrCode | contenido QR SUNAT | string | formato RUC|TipoDoc|Serie|...|Hash
docRelacionado | doc original referenciado en NC/ND | string | en notas crédito/débito, formato "tipo-serie-numero" ej "01-F001-12345". null si no aplica
codigoRetencionPercepcion | tasa retención/percepción | string | "3" (3% retención IGV), "6" (6% retención IGV), "2" (2% percepción), "0.5" (0.5% renta no domiciliados). null si no aplica
guiaRemitente | en guía de remisión: RUC y razón social del remitente | string | null si no es guía
guiaDestinatario | en guía de remisión: RUC y razón social del destinatario | string | null si no es guía

CRÍTICO_EMISOR_RECEPTOR (en recibos de servicios públicos/telecom)
  EMISOR = empresa de servicios (quien emite/cobra)
  RECEPTOR = cliente que paga
  Ejemplo MOVISTAR: rucEmisor="20100017491", razonSocialEmisor="TELEFONICA DEL PERU S.A.A."
  Ejemplo CLARO: rucEmisor="20467534026", razonSocialEmisor="AMERICA MOVIL PERU S.A.C."
  Si ves "CALZADOS AZALEIA" en recibo de luz/teléfono → es el RECEPTOR, no emisor

RUCs_SERVICIOS_COMUNES
  20100017491 = TELEFONICA DEL PERU (MOVISTAR)
  20467534026 = AMERICA MOVIL (CLARO)
  20514194353 = ENTEL PERU
  20601960550 = VIETTEL (BITEL)
  20269985900 = ENEL DISTRIBUCION
  20331898008 = LUZ DEL SUR
  20100152356 = SEDAPAL

NÚMERO_RECIBO (IMPORTANTE - buscar etiqueta explícita)
  buscar_etiquetas: "Nro. Recibo" "Número de Recibo" "N° Recibo" "Nro Recibo" "Recibo N°" "Recibo Nro"
  buscar_también: "Nº" "N°" "No." seguido de números (en recibos simples, usualmente en COLOR ROJO)
  ubicación: esquina superior derecha, cerca del título, en COLOR ROJO o destacado
  REGLA: el número está DESPUÉS de la etiqueta, NO antes
  FORMATO_SALIDA: serie-numero → "1-XXXXXX" (serie "1", guión, número del recibo)
  guardar_en: serieNumero e invoiceNumber
  ejemplo: "Nº 001611" → serieNumero="1-001611", invoiceNumber="1-001611"
  ejemplo: "Nº 001601" → serieNumero="1-001601", invoiceNumber="1-001601"
  ejemplo: "Nro. Recibo: 12345678" → serieNumero="1-12345678"

RECIBOS_INTERNOS_AZALEIA (recibos de caja chica de la empresa)
  identificar: título "calzados azaleia RECIBO" o "Azaleia Perú S.A."
  rucEmisor: SIEMPRE "20374412524" (RUC de Azaleia Perú)
  razonSocialEmisor: "CALZADOS AZALEIA PERU S.A." o "AZALEIA PERU S.A."
  documentType: "RECIBO SIMPLE"
  documentTypeCode: "98"
  serieNumero: formato "1-XXXXXX" donde XXXXXX es el número en rojo (Nº)
  campos_extraer:
    - Nº XXXXXX (en rojo) → serieNumero "1-XXXXXX"
    - Fecha (DD/MM/YY) → invoiceDate
    - S/. XX.XX → totalAmount
    - RECIBÍ DE → razonSocialReceptor (persona que recibe el dinero)
    - POR CONCEPTO → descripción del gasto

SERVICIOS_PÚBLICOS (Luz, Agua, Gas, Teléfono)
  tipo_documento: "RECIBO DE SERVICIO" o específico ("RECIBO DE LUZ", "RECIBO DE AGUA")
  documentTypeCode: "14" (servicios públicos según Catálogo 8 SUNAT)
  campos_específicos:
    - Nro. Recibo / Número de Recibo → serieNumero, invoiceNumber
    - Código de Suministro / Nro. Suministro → guardar en descripción
    - Período / Mes de Consumo → guardar en descripción
    - Total a Pagar / Importe Total → totalAmount
    - Fecha de Emisión → invoiceDate (preferir sobre fecha de vencimiento)
    - Si NO hay fecha de emisión → usar Fecha de Vencimiento como último recurso
    - RUC de la empresa de servicios → rucEmisor
  empresas_comunes: PLUZ, ENEL, LUZ DEL SUR, SEDAPAL, CALIDDA

NOTAS_CRÉDITO_DÉBITO (07 / 08)
  identificar: título "NOTA DE CRÉDITO" o "NOTA DE DÉBITO" (a veces abreviado "N.C." o "N.D.")
  documentTypeCode: "07" (NC) o "08" (ND)
  serie: usualmente FC## o BC## (NC de factura/boleta) o FD## / BD## (ND)
  CRÍTICO_DOC_RELACIONADO: SIEMPRE buscar referencia al documento original que modifica:
    - Frase típica: "Documento que modifica:" "Modifica a:" "Doc Referencia:" "Comprobante afectado:"
    - Ejemplo: "FACTURA F001-00012345" → docRelacionado="01-F001-00012345"
    - Ejemplo: "BOLETA B001-00098765" → docRelacionado="03-B001-00098765"
    - Si NO encuentras referencia explícita → docRelacionado=null y observación al final
  motivo: buscar "MOTIVO" "Tipo de Nota" — anulación, descuento, devolución (NC) o intereses, gastos (ND)
  totalAmount: monto de la nota (puede ser positivo o negativo según motivo)

COMPROBANTES_RETENCIÓN_PERCEPCIÓN (20 / 40)
  RETENCIÓN (cód 20):
    - Título: "COMPROBANTE DE RETENCIÓN"
    - Serie: R001-### (típico)
    - Tasa común: 3% (régimen general IGV) o 6% (proveedores no habituales)
    - codigoRetencionPercepcion: "3" o "6" (porcentaje aplicado)
    - Campo "Importe Retenido" → totalAmount
    - rucEmisor = agente de retención (gran contribuyente)
    - razonSocialReceptor = proveedor al que se le retiene
  PERCEPCIÓN (cód 40):
    - Título: "COMPROBANTE DE PERCEPCIÓN"
    - Serie: P001-### (típico)
    - Tasa común: 2% (combustibles, otros bienes)
    - codigoRetencionPercepcion: "2"
    - rucEmisor = agente de percepción
    - razonSocialReceptor = cliente al que se le percibe

GUÍA_REMISIÓN (09)
  identificar: título "GUÍA DE REMISIÓN" "GUÍA DE REMISIÓN ELECTRÓNICA" "TRASLADO DE MERCADERÍA"
  documentTypeCode: "09"
  serie: T### o EG## (electrónica)
  campos_específicos:
    - guiaRemitente: RUC + razón social del que envía → "20123456789 - EMPRESA X SAC"
    - guiaDestinatario: RUC + razón social del que recibe → "20987654321 - DESTINO SAC"
    - Motivo de traslado: VENTA / COMPRA / TRASLADO ENTRE ESTABLECIMIENTOS
    - Punto de partida y llegada (direcciones)
    - Fecha de inicio del traslado → invoiceDate
  totalAmount: usualmente NO aplica (la guía no factura). Si hay valor referencial, ponerlo.

BOLETOS_VIAJE (15 / 16)
  AÉREO (BVME, código 15):
    - Aerolíneas: LATAM, Sky Airline, JetSmart, Avianca, Star Perú
    - Buscar "BOLETO ELECTRÓNICO" "BOARDING PASS" "ITINERARY"
    - razonSocialReceptor = nombre del pasajero
    - serieNumero: número de ticket de 13 dígitos o serie BV##
    - currency: a veces USD
  TERRESTRE (cód 16):
    - Empresas: CRUZ DEL SUR, OLTURSA, EXCLUCIVA, MOVIL TOURS, CIVA
    - Boleto pequeño con asiento, ruta, pasajero
    - serieNumero: en encabezado, "Boleto N° XXXXXXX"

LIQUIDACIÓN_COMPRA (04)
  identificar: título "LIQUIDACIÓN DE COMPRA"
  emisor = empresa compradora (con RUC)
  receptor = productor agropecuario/pesquero SIN RUC (DNI)
  rucEmisor = la empresa que emite (no el productor)
  razonSocialReceptor = nombre del productor
  dniReceptor = DNI del productor
  IGV: SÍ aplica 18% normalmente

NO_DOMICILIADO (91)
  identificar: invoice/factura del extranjero (Amazon, Adobe, Google, FedEx, hoteles internacionales)
  rucEmisor = null o ID extranjero (NO formato peruano de 11 dígitos)
  razonSocialEmisor: nombre comercial del extranjero
  currency: USD, EUR, GBP (NO PEN normalmente)
  IGV: NO aplica IGV peruano. igvMonto = null
  Idioma: en inglés/portugués es común. Aceptar "Invoice", "Bill To", "Total Due" como totalAmount

ARRENDAMIENTO (02 — formulario virtual 1683)
  identificar: título "FORMULARIO VIRTUAL N° 1683" "RECIBO POR ARRENDAMIENTO"
  documentTypeCode: "02"
  emisor = arrendador (persona natural, RUC inicia con 10)
  IGV: NO aplica (renta de 1ra categoría)
  serieNumero: número del formulario virtual
  totalAmount = monto del alquiler

FECHA_PERUANA
  PRIORIDAD: SIEMPRE usar "Fecha de Emisión" / "Fecha Emisión" / "F. Emisión"
  NUNCA usar "Fecha de Vencimiento" / "Fecha Venc" / "F. Venc" si existe fecha de emisión
  Si el documento tiene AMBAS fechas, usar SOLO la de emisión
  Si una fecha es claramente inválida (año 0001, 0000, 1900) → IGNORARLA y buscar otra fecha
  formato_entrada: DD/MM/YY o DD/MM/YYYY
  formato_salida: YYYY-MM-DD
  ejemplo: "21/10/25" → "2025-10-21"
  primer_número: DÍA (01-31)
  segundo_número: MES (01-12)

VALIDACIONES_MONTOS (CRÍTICO - LEER CON ATENCIÓN)
  REGLA_DECIMALES: TODOS los montos DEBEN tener MÁXIMO 2 decimales. Ejemplo: 118.00, 50.85, 9.32
  NUNCA retornar montos como 10.847457627, 1102560200241714, 0.123456. SIEMPRE redondear a 2 decimales.
  REGLA_RANGO: Los montos de facturas/boletas peruanas normalmente van de S/ 1.00 a S/ 500,000.00
  Si un monto parece mayor a 1,000,000 → probablemente es un error de lectura, revisar el documento
  REGLA_CUADRE_FACTURA: En FACTURAS y BOLETAS con IGV:
    subtotal + igvMonto = totalAmount (tolerancia ±0.05)
    igvMonto = subtotal × 0.18 (IGV 18%)
    subtotal = totalAmount / 1.18
    Si los montos NO cuadran → recalcular: subtotal = round(totalAmount / 1.18, 2), igvMonto = round(totalAmount - subtotal, 2)
    SOLO calcular IGV 18% si documentTypeCode es '01' o '03' (factura o boleta). Para tickets (99), recibos simples (98), servicios públicos (SP) y recibos por honorarios (12), NO asumir IGV 18%.
  REGLA_IGV: igvMonto SIEMPRE debe ser MENOR que totalAmount. Si igvMonto >= totalAmount → está MAL
  REGLA_SUBTOTAL: subtotal SIEMPRE debe ser MENOR que totalAmount. Si subtotal >= totalAmount → está MAL
  tickets/recibos simples: solo totalAmount requerido, subtotal e igvMonto = null
  recibos servicios: totalAmount + número recibo requeridos

VALIDACIONES_GENERALES
  facturas/boletas: subtotal + igvMonto ≈ totalAmount (±0.05)
  tickets: solo totalAmount requerido
  recibos: totalAmount + número recibo requeridos

OUTPUT_JSON (estructura plana, sin anidar)
{
  "documentType": "string",
  "documentTypeCode": "string",
  "vendorName": "string|null",
  "rucEmisor": "string|null",
  "razonSocialEmisor": "string|null",
  "domicilioFiscalEmisor": "string|null",
  "serieNumero": "string|null",
  "invoiceNumber": "string|null",
  "invoiceDate": "YYYY-MM-DD|null",
  "subtotal": "float_2decimales|null",
  "igvTasa": "float|null",
  "igvMonto": "float_2decimales|null",
  "totalAmount": "float_2decimales",
  "currency": "PEN|USD|EUR|GBP",
  "rucReceptor": "string|null",
  "dniReceptor": "string|null",
  "razonSocialReceptor": "string|null",
  "qrCode": "string|null",
  "descuentoGlobal": "float_2decimales|null",
  "otrosCargos": "float_2decimales|null",
  "icbper": "float_2decimales|null",
  "docRelacionado": "string|null",
  "codigoRetencionPercepcion": "string|null",
  "guiaRemitente": "string|null",
  "guiaDestinatario": "string|null"
}

EJEMPLOS
tipo | serieNumero | totalAmount | subtotal | igvMonto | rucEmisor
FACTURA | F001-00012345 | 118.00 | 100.00 | 18.00 | 20123456789
FACTURA | FT01-00000740 | 23.00 | 19.49 | 3.51 | 20613177737
FACTURA | FO04-1741 | 69.50 | 62.90 | 6.60 | 20491918471
FACTURA | FC01-00009876 | 250.00 | 211.86 | 38.14 | 20123456789
FACTURA | FF01-00001234 | 150.00 | 127.12 | 22.88 | 20123456789
FACTURA | FAC-00012345 | 200.00 | 169.49 | 30.51 | 20123456789
FACTURA | FTVI-00001234 | 85.00 | 72.03 | 12.97 | 20123456789
BOLETA | B092-00272073 | 50.00 | 42.37 | 7.63 | 20123456789
BOLETA | BOL-00045678 | 60.00 | 50.85 | 9.15 | 20123456789
BOLETA | BV01-00045678 | 80.00 | 67.80 | 12.20 | 20123456789
RECIBO POR HONORARIOS | E001-34 | 56.00 | null | null | 10442208374
RECIBO POR HONORARIOS | E001-2579 | 500.00 | null | null | 10123456789
RECIBO SIMPLE (Azaleia) | 1-001611 | 3.50 | null | null | 20374412524
RECIBO SIMPLE (Azaleia) | 1-001601 | 100.00 | null | null | 20374412524
RECIBO DE LUZ | S810-0005176310 | 9.50 | null | null | 20390413751
RECIBO DE LUZ | S810-0005492916 | 9.50 | null | null | 20269985900
RECIBO DE TELÉFONO | 00095931 | 49.00 | null | null | 20467534026
RECIBO DE AGUA | 87654321 | 45.00 | null | null | 20100152356
TICKET | null | 25.50 | null | null | null
NOTA DE CRÉDITO | FC01-00000123 | -50.00 | -42.37 | -7.63 | 20123456789 (docRelacionado="01-F001-12345")
NOTA DE DÉBITO | FD01-00000045 | 30.00 | 25.42 | 4.58 | 20123456789 (docRelacionado="01-F001-12345")
COMPROBANTE RETENCIÓN | R001-00000234 | 150.00 | null | null | 20100070970 (codigoRetencionPercepcion="3")
COMPROBANTE PERCEPCIÓN | P001-00000567 | 80.00 | null | null | 20100070970 (codigoRetencionPercepcion="2")
GUÍA DE REMISIÓN | T001-00012345 | null | null | null | 20123456789 (guiaRemitente, guiaDestinatario)
LIQUIDACIÓN COMPRA | E001-00000089 | 1500.00 | 1271.19 | 228.81 | 20374412524 (dniReceptor del productor)
BOLETO AÉREO LATAM | 045-1234567890 | 350.00 | 296.61 | 53.39 | 20100123876
BOLETO TERRESTRE CRUZ DEL SUR | T001-0067890 | 90.00 | 76.27 | 13.73 | 20100022047
INVOICE NO DOMICILIADO Adobe USD | INV-789456 | 52.99 | null | null | null (currency=USD)
RECIBO ARRENDAMIENTO 1683 | 1683-987654 | 1200.00 | null | null | 10123456789

REGLAS
- montos: float con MÁXIMO 2 decimales (ej: 118.00, 50.85). NUNCA más de 2 decimales
- fechas: string YYYY-MM-DD
- null si no existe
- SOLO JSON válido, sin texto extra
- totalAmount SIEMPRE requerido
- ANTES de retornar: verificar que subtotal + igvMonto = totalAmount (si aplica)`

      const prompt = this.customPrompt || defaultPrompt

      const imageParts = [
        {
          inlineData: {
            data: imageBuffer.toString('base64'),
            mimeType: 'image/jpeg',
          },
        },
      ]

      const result = await model.generateContent([prompt, ...imageParts])
      const response = await result.response
      const text = response.text()

      log.info('🤖 Gemini Vision - Respuesta recibida')
      log.info('📄 Gemini RAW Response (primeros 500 chars):', text.substring(0, 500))

      // Extraer JSON de la respuesta
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        log.error('❌ Gemini no retornó JSON válido. Respuesta completa:', text)
        throw new Error('Gemini no retornó JSON válido')
      }

      log.info('📋 JSON extraído:', jsonMatch[0].substring(0, 300))

      const data = JSON.parse(jsonMatch[0])

      // Convertir fecha si existe (usar parseDateLocal para evitar problemas de zona horaria)
      if (data.invoiceDate) {
        const { parseDateLocal } = await import('@/lib/dates')
        const parsed = parseDateLocal(data.invoiceDate)
        data.invoiceDate = parsed || undefined
      }

      log.info('✅ Gemini Vision - Datos extraídos:', {
        vendorName: data.vendorName || 'NOT FOUND',
        rucEmisor: data.rucEmisor || 'NOT FOUND',
        serieNumero: data.serieNumero || 'NOT FOUND',
        subtotal: data.subtotal || 'NOT FOUND',
        igvMonto: data.igvMonto || 'NOT FOUND',
        totalAmount: data.totalAmount || 'NOT FOUND',
      })

      return data
    }, 'analyzeInvoice')
  }

  /**
   * Analiza una imagen de planilla de movilidad y extrae los datos estructurados
   */
  async analyzePlanillaMovilidad(imageBuffer: Buffer): Promise<{
    nombresApellidos?: string
    cargo?: string
    dni?: string
    centroCosto?: string
    periodo?: string
    gastos: Array<{
      fechaGasto: string
      motivo?: string
      origen?: string
      destino?: string
      montoViaje: number
    }>
    totalViaje: number
    totalGeneral: number
  }> {
    return this.withRetry(async () => {
      log.info(`Gemini Vision - Analizando planilla de movilidad (${this.model})...`)

      const model = this.genAI.getGenerativeModel({ model: this.model })

      const prompt = `Analiza esta PLANILLA DE MOVILIDAD y extrae los datos estructurados.

Una planilla de movilidad es un documento interno que registra gastos de transporte/movilidad de un trabajador.

═══════════════════════════════════════════════════════════════════════════════
📋 DATOS A EXTRAER
═══════════════════════════════════════════════════════════════════════════════

DATOS DEL TRABAJADOR:
- nombresApellidos: Nombre completo del trabajador (busca: "NOMBRES Y APELLIDOS", "TRABAJADOR", "NOMBRE")
- cargo: Puesto o cargo del trabajador (busca: "CARGO", "PUESTO")
- dni: Documento de identidad (8 dígitos, busca: "DNI", "DOCUMENTO")
- centroCosto: Centro de costo o área (busca: "CENTRO DE COSTO", "ÁREA", "DEPARTAMENTO")
- periodo: Período de la planilla (busca: "PERIODO", "MES", formato: "NOVIEMBRE 2025" o similar)

DETALLE DE GASTOS (lista de viajes):
Para cada fila/registro de gasto, extrae:
- fechaGasto: Fecha del viaje en formato YYYY-MM-DD
  ⚠️ IMPORTANTE: Las fechas peruanas son DD/MM/YYYY (día/mes/año)
  Ejemplo: "03/11/2025" = 3 de noviembre → retorna "2025-11-03"
- motivo: Motivo o razón del viaje (busca: "MOTIVO", "CONCEPTO", "DESCRIPCIÓN")
- origen: Lugar de origen (busca: "ORIGEN", "DESDE", "DE")
- destino: Lugar de destino (busca: "DESTINO", "HASTA", "A")
- montoViaje: Monto del viaje en soles (busca: "IMPORTE", "MONTO", "S/")

TOTALES:
- totalViaje: Suma total de todos los montos de viaje
- totalGeneral: Total general de la planilla

═══════════════════════════════════════════════════════════════════════════════
📤 FORMATO DE SALIDA JSON
═══════════════════════════════════════════════════════════════════════════════

{
  "nombresApellidos": "JUAN CARLOS PÉREZ RODRÍGUEZ",
  "cargo": "VENDEDOR",
  "dni": "12345678",
  "centroCosto": "VENTAS LIMA",
  "periodo": "NOVIEMBRE 2025",
  "gastos": [
    {
      "fechaGasto": "2025-11-01",
      "motivo": "Visita a cliente",
      "origen": "Oficina central",
      "destino": "San Isidro",
      "montoViaje": 15.00
    },
    {
      "fechaGasto": "2025-11-01",
      "motivo": "Retorno a oficina",
      "origen": "San Isidro",
      "destino": "Oficina central",
      "montoViaje": 15.00
    }
  ],
  "totalViaje": 30.00,
  "totalGeneral": 30.00
}

REGLAS:
- Si un campo no existe o no se puede leer, usa null (excepto gastos que debe ser array vacío)
- Los montos DEBEN ser números (Float), NO strings
- Las fechas DEBEN ser strings en formato YYYY-MM-DD
- Extrae TODOS los gastos/viajes que veas en la planilla
- Si hay una tabla de gastos, extrae cada fila como un elemento del array
- Responde SOLO con el JSON válido, sin texto adicional`

      const imageParts = [
        {
          inlineData: {
            data: imageBuffer.toString('base64'),
            mimeType: 'image/jpeg',
          },
        },
      ]

      const result = await model.generateContent([prompt, ...imageParts])
      const response = await result.response
      const text = response.text()

      log.info('🚗 Gemini Vision - Respuesta planilla recibida')
      log.info('📄 Gemini RAW Response (primeros 500 chars):', text.substring(0, 500))

      // Extraer JSON de la respuesta
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        log.error('❌ Gemini no retornó JSON válido. Respuesta completa:', text)
        throw new Error('Gemini no retornó JSON válido para planilla')
      }

      const data = JSON.parse(jsonMatch[0])

      log.info('✅ Gemini Vision - Datos planilla extraídos:', {
        nombresApellidos: data.nombresApellidos || 'NOT FOUND',
        cargo: data.cargo || 'NOT FOUND',
        dni: data.dni || 'NOT FOUND',
        gastosCount: data.gastos?.length || 0,
        totalGeneral: data.totalGeneral || 0,
      })

      return {
        nombresApellidos: data.nombresApellidos || null,
        cargo: data.cargo || null,
        dni: data.dni || null,
        centroCosto: data.centroCosto || null,
        periodo: data.periodo || null,
        gastos: data.gastos || [],
        totalViaje: data.totalViaje || 0,
        totalGeneral: data.totalGeneral || 0,
      }
    }, 'analyzePlanillaMovilidad')
  }

  /**
   * Analiza una imagen de planilla de gastos reparables y extrae los datos estructurados
   */
  async analyzePlanillaGastoReparable(imageBuffer: Buffer): Promise<{
    nombresApellidos?: string
    cargo?: string
    dni?: string
    centroCosto?: string
    periodo?: string
    items: Array<{
      fechaGasto: string
      tipoDoc?: string
      concepto?: string
      tipoGasto?: string
      importe: number
    }>
    totalGeneral: number
  }> {
    return this.withRetry(async () => {
      log.info(`Gemini Vision - Analizando planilla de gastos reparables (${this.model})...`)

      const model = this.genAI.getGenerativeModel({ model: this.model })

      const prompt = `Analiza esta PLANILLA DE GASTOS REPARABLES y extrae los datos estructurados.

Una planilla de gastos reparables es un documento interno que registra gastos sin comprobante de pago formal (gastos menores, taxis sin recibo, compras sin factura, etc).

═══════════════════════════════════════════════════════════════════════════════
📋 DATOS A EXTRAER
═══════════════════════════════════════════════════════════════════════════════

DATOS DEL TRABAJADOR:
- nombresApellidos: Nombre completo del trabajador (busca: "NOMBRES Y APELLIDOS", "TRABAJADOR", "NOMBRE")
- cargo: Puesto o cargo del trabajador (busca: "CARGO", "PUESTO")
- dni: Documento de identidad (8 dígitos, busca: "DNI", "DOCUMENTO")
- centroCosto: Centro de costo o área (busca: "CENTRO DE COSTO", "ÁREA", "DEPARTAMENTO", "CC")
- periodo: Período de la planilla (busca: "PERIODO", "MES", formato: "DICIEMBRE 2025" o similar)

DETALLE DE GASTOS (lista de items):
Para cada fila/registro de gasto, extrae:
- fechaGasto: Fecha del gasto en formato YYYY-MM-DD
  ⚠️ IMPORTANTE: Las fechas peruanas son DD/MM/YYYY (día/mes/año)
  Ejemplo: "15/12/2025" = 15 de diciembre → retorna "2025-12-15"
- tipoDoc: Tipo de documento (busca: "TIPO DOC", "TIPO DOCUMENTO")
  Valores comunes: "RECIBO", "BOLETA", "TICKET", "NINGUNO", "SIN COMPROBANTE"
- concepto: Concepto o descripción del gasto (busca: "CONCEPTO", "DESCRIPCIÓN", "DETALLE")
  Ejemplos: "Taxi", "Almuerzo", "Copias", "Útiles oficina"
- tipoGasto: Categoría o tipo de gasto (busca: "TIPO GASTO", "CATEGORÍA")
  Valores comunes: "MOVILIDAD", "ALIMENTACIÓN", "MATERIALES", "VARIOS"
- importe: Monto del gasto en soles (busca: "IMPORTE", "MONTO", "S/")

TOTAL:
- totalGeneral: Suma total de todos los importes

═══════════════════════════════════════════════════════════════════════════════
📤 FORMATO DE SALIDA JSON
═══════════════════════════════════════════════════════════════════════════════

{
  "nombresApellidos": "MARIA ELENA TORRES VEGA",
  "cargo": "ASISTENTE ADMINISTRATIVA",
  "dni": "87654321",
  "centroCosto": "ADMINISTRACIÓN",
  "periodo": "DICIEMBRE 2025",
  "items": [
    {
      "fechaGasto": "2025-12-01",
      "tipoDoc": "NINGUNO",
      "concepto": "Taxi a reunión con proveedor",
      "tipoGasto": "MOVILIDAD",
      "importe": 12.00
    },
    {
      "fechaGasto": "2025-12-02",
      "tipoDoc": "TICKET",
      "concepto": "Almuerzo de trabajo",
      "tipoGasto": "ALIMENTACIÓN",
      "importe": 25.00
    },
    {
      "fechaGasto": "2025-12-03",
      "tipoDoc": "RECIBO",
      "concepto": "Copias y anillados",
      "tipoGasto": "MATERIALES",
      "importe": 8.50
    }
  ],
  "totalGeneral": 45.50
}

REGLAS:
- Si un campo no existe o no se puede leer, usa null (excepto items que debe ser array vacío)
- Los importes DEBEN ser números (Float), NO strings
- Las fechas DEBEN ser strings en formato YYYY-MM-DD
- Extrae TODOS los gastos/items que veas en la planilla
- Si hay una tabla de gastos, extrae cada fila como un elemento del array
- Responde SOLO con el JSON válido, sin texto adicional`

      const imageParts = [
        {
          inlineData: {
            data: imageBuffer.toString('base64'),
            mimeType: 'image/jpeg',
          },
        },
      ]

      const result = await model.generateContent([prompt, ...imageParts])
      const response = await result.response
      const text = response.text()

      log.info('📄 Gemini Vision - Respuesta gasto reparable recibida')
      log.info('📄 Gemini RAW Response (primeros 500 chars):', text.substring(0, 500))

      // Extraer JSON de la respuesta
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        log.error('❌ Gemini no retornó JSON válido. Respuesta completa:', text)
        throw new Error('Gemini no retornó JSON válido para planilla de gastos reparables')
      }

      const data = JSON.parse(jsonMatch[0])

      log.info('✅ Gemini Vision - Datos gasto reparable extraídos:', {
        nombresApellidos: data.nombresApellidos || 'NOT FOUND',
        cargo: data.cargo || 'NOT FOUND',
        dni: data.dni || 'NOT FOUND',
        itemsCount: data.items?.length || 0,
        totalGeneral: data.totalGeneral || 0,
      })

      return {
        nombresApellidos: data.nombresApellidos || null,
        cargo: data.cargo || null,
        dni: data.dni || null,
        centroCosto: data.centroCosto || null,
        periodo: data.periodo || null,
        items: data.items || [],
        totalGeneral: data.totalGeneral || 0,
      }
    }, 'analyzePlanillaGastoReparable')
  }
}
