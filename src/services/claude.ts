import Anthropic from '@anthropic-ai/sdk'
import { createLogger } from '@/lib/logger'

const log = createLogger('ClaudeService')

interface ClaudeCredentials {
  apiKey: string
  model?: string
  customPrompt?: string
}

export interface ExtractedInvoiceDataClaude {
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
  qrCode?: string
  resumenItems?: string
  docRelacionado?: string
  codigoRetencionPercepcion?: string
  guiaRemitente?: string
  guiaDestinatario?: string
}

export class ClaudeService {
  private client: Anthropic
  private model: string
  private customPrompt?: string
  private maxRetries: number = 3
  private baseDelayMs: number = 1000

  constructor(credentials: ClaudeCredentials) {
    this.client = new Anthropic({ apiKey: credentials.apiKey })
    this.model = credentials.model || 'claude-sonnet-4-6'
    this.customPrompt = credentials.customPrompt
  }

  private async delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  private isRetryableError(error: any): boolean {
    const status = error?.status || error?.statusCode
    const message = error?.message?.toLowerCase() || ''
    if (status === 429 || (status >= 500 && status < 600)) return true
    if (
      message.includes('rate') ||
      message.includes('overload') ||
      message.includes('timeout') ||
      message.includes('temporarily')
    )
      return true
    return false
  }

  private async withRetry<T>(operation: () => Promise<T>, name: string): Promise<T> {
    let lastError: Error | null = null
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await operation()
      } catch (error: any) {
        lastError = error
        log.warn(`${name} - intento ${attempt}/${this.maxRetries} falló: ${error.message}`)
        if (!this.isRetryableError(error) || attempt === this.maxRetries) throw error
        const delayMs = this.baseDelayMs * Math.pow(2, attempt - 1)
        await this.delay(delayMs)
      }
    }
    throw lastError || new Error(`${name} falló`)
  }

  async analyzeInvoice(imageBuffer: Buffer): Promise<ExtractedInvoiceDataClaude> {
    return this.withRetry(async () => {
      log.info(`Claude Vision - Analizando con ${this.model}`)

      const defaultPrompt = `Extrae datos de este comprobante peruano. Responde SOLO con JSON válido, sin texto adicional.

TIPOS_DOCUMENTO_PERUANOS (Catálogo 8 SUNAT)
01 FACTURA ELECTRÓNICA — serie F### / FT## / FAC- / FO##
03 BOLETA DE VENTA — serie B### / BV##
04 LIQUIDACIÓN DE COMPRA — productor sin RUC
07 NOTA DE CRÉDITO — anula/descuenta doc previo, SIEMPRE referenciar doc original (docRelacionado)
08 NOTA DE DÉBITO — carga adicional sobre doc previo (docRelacionado)
09 GUÍA DE REMISIÓN — traslado mercadería, serie T### o EG##
12 RECIBO POR HONORARIOS — serie E###, RUC inicia con 10
14 RECIBO SERVICIO PÚBLICO — luz/agua/gas/teléfono/internet
15 BVME BOLETO AÉREO — LATAM, Sky, JetSmart, Avianca
16 BOLETO TERRESTRE — Cruz del Sur, Oltursa, Movil Tours
20 COMPROBANTE RETENCIÓN — serie R001-### (3% o 6% IGV)
40 COMPROBANTE PERCEPCIÓN — serie P001-### (2% IGV)
02 ARRENDAMIENTO — formulario virtual 1683 SUNAT
91 NO DOMICILIADO — invoice extranjero (Amazon, Adobe, FedEx), USD/EUR
98 RECIBO SIMPLE — sin serie formal, "Nº" en rojo
99 TICKET/VALE — sin RUC

CAMPOS_CRÍTICOS_OBLIGATORIOS
- rucEmisor: 11 dígitos (excepto en tickets sin RUC)
- razonSocialEmisor: nombre del que EMITE (no del receptor "AZALEIA")
- serieNumero: formato [LETRAS][NÚMEROS_OPCIONALES]-[NÚMEROS]. Ejemplos: F001-12345, FT01-00000740, BV01-999, E001-2579, R001-00000234, T001-0067890
- totalAmount: monto MÁS GRANDE del documento, máx 2 decimales
- invoiceDate: SIEMPRE "Fecha Emisión", NUNCA "Fecha Vencimiento". Formato YYYY-MM-DD (input DD/MM/YY o DD/MM/YYYY)
- documentType + documentTypeCode según tabla arriba

CRÍTICO_AZALEIA_RECEPTOR
- RUC AZALEIA = 20374412524. Si lo ves como rucEmisor pero el documento dice "Cliente: AZALEIA" o similar → es RECEPTOR, invalidar rucEmisor.
- EXCEPCIÓN: recibos internos "calzados azaleia RECIBO" → ahí Azaleia SÍ es emisor, documentType="RECIBO SIMPLE" (98), serie "1-XXXXXX".

VALIDACIONES_MONTOS
- Facturas/boletas (01/03): subtotal + igvMonto = totalAmount (±0.05). igvMonto = subtotal × 0.18 (IGV 18%)
- Si no cuadra: subtotal = round(totalAmount/1.18, 2), igvMonto = round(totalAmount-subtotal, 2)
- Tickets (99), recibos honorarios (12), servicios públicos (14), recibos simples (98): NO asumir IGV 18%, igvMonto = null
- Liquidación compra (04): SÍ aplica IGV 18%
- No domiciliado (91): NO aplica IGV peruano, currency = USD/EUR

NOTAS_CRÉDITO_DÉBITO (07/08)
- SIEMPRE buscar referencia al documento original: "Documento que modifica:", "Modifica a:", "Doc Referencia:"
- docRelacionado formato: "tipo-serie-numero" → ej "01-F001-12345"

RETENCIÓN_PERCEPCIÓN (20/40)
- codigoRetencionPercepcion = porcentaje aplicado: "3" o "6" (retención), "2" (percepción)
- razonSocialReceptor = al que se le retiene/percibe

GUÍA_REMISIÓN (09)
- guiaRemitente = "RUC - razón social" del que envía
- guiaDestinatario = "RUC - razón social" del que recibe
- totalAmount usualmente null (la guía no factura)

OUTPUT_JSON_ESTRICTO (sin anidar, sin texto extra antes ni después)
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
  "subtotal": "number|null",
  "igvTasa": "number|null",
  "igvMonto": "number|null",
  "totalAmount": "number",
  "currency": "PEN|USD|EUR",
  "rucReceptor": "string|null",
  "dniReceptor": "string|null",
  "razonSocialReceptor": "string|null",
  "qrCode": "string|null",
  "resumenItems": "string|null",
  "docRelacionado": "string|null",
  "codigoRetencionPercepcion": "string|null",
  "guiaRemitente": "string|null",
  "guiaDestinatario": "string|null"
}

REGLAS_DE_SALIDA
- Montos: número JSON, máximo 2 decimales (118.00, 50.85). NUNCA más decimales.
- Fechas: string "YYYY-MM-DD"
- null cuando no exista o no aplique
- SOLO el objeto JSON, sin markdown, sin "json:", sin explicación`

      const prompt = this.customPrompt || defaultPrompt

      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 2048,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: 'image/jpeg',
                  data: imageBuffer.toString('base64'),
                },
              },
              { type: 'text', text: prompt },
            ],
          },
        ],
      })

      const text = response.content
        .filter((block: any) => block.type === 'text')
        .map((block: any) => block.text)
        .join('\n')

      log.info('Claude raw (primeros 300 chars)', { preview: text.substring(0, 300) })

      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        log.error('Claude no retornó JSON válido', { rawPreview: text.substring(0, 500) })
        throw new Error('Claude no retornó JSON válido')
      }

      const data = JSON.parse(jsonMatch[0])

      if (data.invoiceDate) {
        const { parseDateLocal } = await import('@/lib/dates')
        const parsed = parseDateLocal(data.invoiceDate)
        data.invoiceDate = parsed || undefined
      }

      log.info('Claude extraído', {
        rucEmisor: data.rucEmisor || 'null',
        serieNumero: data.serieNumero || 'null',
        totalAmount: data.totalAmount ?? 'null',
        documentType: data.documentType || 'null',
        usage: { input_tokens: response.usage?.input_tokens, output_tokens: response.usage?.output_tokens },
      })

      return data
    }, 'analyzeInvoice')
  }
}
