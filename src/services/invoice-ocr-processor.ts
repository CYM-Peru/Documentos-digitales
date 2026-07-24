import { VisionService } from '@/services/vision'
import { GeminiService } from '@/services/gemini'
import { ClaudeService } from '@/services/claude'
import { decrypt, decryptObject } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'
import { roundMoney } from '@/lib/money'
import { parseDateLocal, extractDateFromText } from '@/lib/dates'

const log = createLogger('services/invoice-ocr-processor')

// Mapa de normalización de tipos de documento
const DOCUMENT_TYPE_MAP: Record<string, string> = {
  '01': 'FACTURA ELECTRÓNICA',
  '03': 'BOLETA DE VENTA ELECTRÓNICA',
  '07': 'NOTA DE CRÉDITO ELECTRÓNICA',
  '08': 'NOTA DE DÉBITO ELECTRÓNICA',
  '09': 'GUÍA DE REMISIÓN ELECTRÓNICA',
  '12': 'RECIBO POR HONORARIOS ELECTRÓNICO',
  '20': 'COMPROBANTE DE RETENCIÓN ELECTRÓNICO',
  '40': 'COMPROBANTE DE PERCEPCIÓN ELECTRÓNICO',
  '99': 'TICKET/VALE',
  MOVILIDAD: 'PLANILLA DE MOVILIDAD',
  SP: 'RECIBO DE SERVICIOS PÚBLICOS',
}

/**
 * Normaliza el tipo de documento si viene como código
 */
function normalizeDocumentType(
  documentType: string | undefined,
  documentTypeCode: string | undefined
): string | undefined {
  if (!documentType) return undefined

  // Si el tipo de documento es solo un código (1-2 caracteres numéricos), normalizarlo
  if (/^[0-9]{1,2}$/.test(documentType)) {
    const padded = documentType.padStart(2, '0')
    return DOCUMENT_TYPE_MAP[padded] || documentType
  }

  // Si ya es un nombre completo, devolverlo tal cual
  return documentType
}

/**
 * Service for processing invoice OCR
 * Handles Google Cloud Vision OCR + Gemini reinforcement/fallback
 */
export class InvoiceOcrProcessor {
  /**
   * Process OCR for an invoice image
   * Priority: Google Cloud Vision → Gemini reinforcement → Gemini fallback
   *
   * @param imageBuffer - Image buffer to process
   * @param settings - Organization settings with API credentials
   * @param invoiceId - Invoice ID for logging
   * @returns OCR data and metadata, or null if no provider configured
   */
  static async processOcr(
    imageBuffer: Buffer,
    settings: any,
    invoiceId: string,
    opts?: { isCreditNote?: boolean }
  ): Promise<{
    ocrData: any
    rawOcrResponse: any
    ocrProvider: 'vision' | 'gemini' | 'claude' | 'none'
  }> {
    let ocrData: any = {}
    let usedProvider: 'vision' | 'gemini' | 'claude' | 'none' = 'none'

    // ═══════════════════════════════════════════════════════════════════
    // A/B TEST: Claude Sonnet 4.6 (cuando ANTHROPIC_API_KEY presente y porcentaje cae)
    // ═══════════════════════════════════════════════════════════════════
    const anthropicKey = process.env.ANTHROPIC_API_KEY
    const claudePercent = parseInt(process.env.OCR_AB_CLAUDE_PERCENT || '0', 10)
    const claudeModel = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'
    const useClaude = anthropicKey && claudePercent > 0 && Math.random() * 100 < claudePercent

    if (useClaude) {
      log.info('A/B TEST: Usando Claude para este invoice', { model: claudeModel, claudePercent, invoiceId })
      try {
        const claudeService = new ClaudeService({
          apiKey: anthropicKey!,
          model: claudeModel,
        })
        const claudeData = await claudeService.analyzeInvoice(imageBuffer)
        usedProvider = 'claude'

        ocrData = {
          documentType: claudeData.documentType,
          documentTypeCode: claudeData.documentTypeCode,
          rucEmisor: claudeData.rucEmisor,
          razonSocialEmisor: claudeData.razonSocialEmisor,
          domicilioFiscalEmisor: claudeData.domicilioFiscalEmisor,
          vendorName: claudeData.vendorName || claudeData.razonSocialEmisor,
          rucReceptor: claudeData.rucReceptor,
          dniReceptor: claudeData.dniReceptor,
          razonSocialReceptor: claudeData.razonSocialReceptor,
          serieNumero: claudeData.serieNumero,
          invoiceNumber: claudeData.invoiceNumber || claudeData.serieNumero,
          invoiceDate: claudeData.invoiceDate,
          subtotal: claudeData.subtotal,
          igvTasa: claudeData.igvTasa ?? 18,
          igvMonto: claudeData.igvMonto,
          totalAmount: claudeData.totalAmount,
          taxAmount: claudeData.igvMonto ?? claudeData.taxAmount,
          currency: claudeData.currency || 'PEN',
          resumenItems: claudeData.resumenItems,
          qrCode: claudeData.qrCode,
          docRelacionado: claudeData.docRelacionado,
          codigoRetencionPercepcion: claudeData.codigoRetencionPercepcion,
          guiaRemitente: claudeData.guiaRemitente,
          guiaDestinatario: claudeData.guiaDestinatario,
          rawData: claudeData,
        }
        ocrData.documentType = normalizeDocumentType(ocrData.documentType, ocrData.documentTypeCode)
        log.info('Claude completed', {
          rucEmisor: ocrData.rucEmisor,
          totalAmount: ocrData.totalAmount,
          serieNumero: ocrData.serieNumero,
        })
      } catch (claudeError) {
        log.error('Claude falló — fallback a stack Gemini/Vision', claudeError)
        usedProvider = 'none'
        ocrData = {}
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // PRIORIDAD 1: Google Cloud Vision OCR (FREE TIER: 1000/mes)
    // Solo si no usamos Claude o si Claude falló
    // ═══════════════════════════════════════════════════════════════════
    if (usedProvider !== 'claude' && settings.googleServiceAccount) {
      log.info('Usando Google Cloud Vision OCR (PRIMARIO - FREE TIER)')
      const serviceAccount = decryptObject(settings.googleServiceAccount) as any

      const visionService = new VisionService({
        serviceAccount: serviceAccount,
      })

      log.info('Calling analyzeExpense...')
      ocrData = await visionService.analyzeExpense(imageBuffer)
      usedProvider = 'vision'
      log.info('analyzeExpense completed successfully')

      const SERIE_REGEX = /^[A-Z]{1,5}[0-9]{0,5}-[0-9]{1,10}$/
      const RUC_REGEX = /^[0-9]{11}$/
      const AZALEIA_RUC = '20374412524'
      const isInvalidVisionField = (field: string, val: any): boolean => {
        if (val === null || val === undefined || val === '') return true
        if (field === 'serieNumero' && typeof val === 'string' && !SERIE_REGEX.test(val.toUpperCase().trim()))
          return true
        if (field === 'rucEmisor' && typeof val === 'string' && !RUC_REGEX.test(val.trim())) return true
        return false
      }

      const rawTextCheck = this.extractRawText(ocrData) || ''
      const razonSocialUpper = (ocrData.razonSocialEmisor || '').toUpperCase()

      // Regla dura: Azaleia NUNCA emite facturas (es siempre receptor en este sistema).
      // Si Vision puso AZALEIA_RUC como emisor, es bug del OCR — invalidar sin condiciones.
      if (ocrData.rucEmisor === AZALEIA_RUC) {
        log.warn('Vision puso Azaleia (20374412524) como emisor — invalidando (Azaleia es siempre receptor)', {
          rucEmisor: ocrData.rucEmisor,
          razonSocial: ocrData.razonSocialEmisor,
        })
        ocrData.rucEmisor = null
        if (razonSocialUpper.includes('AZALEIA') || razonSocialUpper.includes('CALZADOS')) {
          ocrData.razonSocialEmisor = null
          ocrData.vendorName = null
        }
      }

      // Inconsistencia OCR: rucEmisor === rucReceptor es imposible (no se emite a sí mismo).
      if (ocrData.rucEmisor && ocrData.rucReceptor && ocrData.rucEmisor === ocrData.rucReceptor) {
        log.warn('Vision puso el mismo RUC como emisor y receptor — invalidando rucEmisor', {
          ruc: ocrData.rucEmisor,
        })
        ocrData.rucEmisor = null
        ocrData.razonSocialEmisor = null
        ocrData.vendorName = null
      }

      const camposCriticosVision = ['serieNumero', 'totalAmount', 'rucEmisor', 'invoiceDate', 'documentTypeCode']
      const invalidVisionFields = camposCriticosVision.filter((campo) => isInvalidVisionField(campo, ocrData[campo]))

      // Detección extra: si el rawText muestra un TOTAL/IMPORTE TOTAL explícito que no matchea
      // el totalAmount extraído por Vision, tratarlo como campo inválido.
      // Usar [\s\S]{0,200}? para atravesar saltos de línea + texto distractor (Vision multi-columna
      // suele meter la frase "Esta es una representación impresa…" entre el rótulo y el monto).
      // Match global → quedarnos con el último match (suele ser el monto final del doc).
      const totalReGlobal =
        /(?:importe\s+total|total\s+a\s+pagar|total\s+general|monto\s+total)\b[\s\S]{0,200}?s?\/?\.?\s*([\d]{1,3}(?:[.,]\d{3})*[.,]\d{1,2}|[\d]+[.,]\d{1,2})/gi
      const totalMatches = [...rawTextCheck.matchAll(totalReGlobal)]
      const totalMatch = totalMatches[totalMatches.length - 1]
      if (totalMatch) {
        const txtTotal = parseFloat(totalMatch[1].replace(/,/g, '.').replace(/\.(?=\d{3}(?:\.|$))/g, ''))
        const visionTotal = Number(ocrData.totalAmount || 0)
        if (!isNaN(txtTotal) && txtTotal > 0 && Math.abs(txtTotal - visionTotal) > 0.05) {
          log.warn('Vision totalAmount difiere del TOTAL explícito en el raw text — marcando inválido', {
            visionTotal,
            rawTextTotal: txtTotal,
          })
          if (!invalidVisionFields.includes('totalAmount')) invalidVisionFields.push('totalAmount')
          ocrData.totalAmount = null
        }
      }

      // Sanity check: si Vision tomó "Total valor venta gravado" como totalAmount (ignorando IGV/ICBPER),
      // corregirlo localmente sumando gravado + IGV + ICBPER del texto.
      const gravadoTxtMatch = rawTextCheck.match(/total\s+valor\s+venta\s+gravad\w*[\s:]*s?\/?\.?\s*([\d.,]+)/i)
      const igvTxtMatch = rawTextCheck.match(/(?:sumatoria\s+)?i\.?g\.?v\.?[ií]?\s*:?\s*s?\/?\.?\s*([\d.,]+)/i)
      const icbperTxtMatch = rawTextCheck.match(/(?:sumatoria\s+)?icbper\s*:?\s*s?\/?\.?\s*([\d.,]+)/i)
      if (ocrData.totalAmount && gravadoTxtMatch && igvTxtMatch) {
        const parseM = (s: string) => parseFloat(s.replace(/,/g, '.'))
        const gravado = parseM(gravadoTxtMatch[1])
        const igv = parseM(igvTxtMatch[1])
        const icbper = icbperTxtMatch ? parseM(icbperTxtMatch[1]) : 0
        if (!isNaN(gravado) && !isNaN(igv) && igv > 0) {
          const totalEsperado = roundMoney(gravado + igv + icbper)
          if (Math.abs(totalEsperado - ocrData.totalAmount) > 0.05 && Math.abs(gravado - ocrData.totalAmount) < 0.05) {
            log.warn('Vision tomó "Total valor venta gravado" en vez del importe total — corrigiendo', {
              visionTotal: ocrData.totalAmount,
              gravado,
              igv,
              icbper,
              totalCorregido: totalEsperado,
            })
            ocrData.totalAmount = totalEsperado
            ocrData.subtotal = gravado
            ocrData.igvMonto = igv
            // taxAmount lo sincronizará sanitizeMontos al final
          }
        }
      }

      if (invalidVisionFields.length > 0 && settings.geminiApiKey) {
        log.warn('Vision: campos faltantes o inválidos - Reforzando con Gemini...', {
          invalidFields: invalidVisionFields,
          visionValues: Object.fromEntries(invalidVisionFields.map((f) => [f, ocrData[f]])),
        })

        try {
          const geminiApiKey = decrypt(settings.geminiApiKey)
          const geminiService = new GeminiService({
            apiKey: geminiApiKey,
            model: settings.geminiModel || 'gemini-2.5-flash',
            customPrompt: settings.geminiPrompt || undefined,
          })

          const geminiData = await geminiService.analyzeInvoice(imageBuffer)

          // Si Vision se confundió en campos estructurales (serie o RUC emisor inválidos),
          // asumimos que también puede haber errado montos/fechas y preferimos Gemini
          // para esos campos si los provee.
          const visionUntrustworthy =
            invalidVisionFields.includes('serieNumero') || invalidVisionFields.includes('rucEmisor')

          // Sobrescribir cuando Vision devolvió inválido (no solo rellenar nulls).
          // Gemini retorna estructura plana (ver prompt OUTPUT_JSON).
          if (isInvalidVisionField('serieNumero', ocrData.serieNumero) && geminiData.serieNumero) {
            ocrData.serieNumero = geminiData.serieNumero
            ocrData.invoiceNumber = ocrData.serieNumero
          }
          if (!ocrData.totalAmount || (visionUntrustworthy && geminiData.totalAmount != null)) {
            if (visionUntrustworthy && ocrData.totalAmount !== geminiData.totalAmount) {
              log.warn('Vision desconfiable: sobrescribiendo totalAmount con Gemini', {
                visionTotal: ocrData.totalAmount,
                geminiTotal: geminiData.totalAmount,
              })
            }
            ocrData.totalAmount = geminiData.totalAmount
            // Al cambiar totalAmount, los subtotales / IGV de Vision ya no son coherentes
            ocrData.subtotal = geminiData.subtotal
            ocrData.igvMonto = geminiData.igvMonto
            ocrData.igvTasa = geminiData.igvTasa
          }
          if (isInvalidVisionField('rucEmisor', ocrData.rucEmisor) && geminiData.rucEmisor) {
            ocrData.rucEmisor = geminiData.rucEmisor
            // Si el RUC cambió, también el razón social del emisor debe provenir de Gemini
            if (geminiData.razonSocialEmisor) {
              ocrData.razonSocialEmisor = geminiData.razonSocialEmisor
            }
          } else if (!ocrData.razonSocialEmisor) {
            ocrData.razonSocialEmisor = geminiData.razonSocialEmisor
          }
          if (!ocrData.subtotal) {
            ocrData.subtotal = geminiData.subtotal
          }
          if (!ocrData.igvMonto) {
            ocrData.igvMonto = geminiData.igvMonto
          }
          if (!ocrData.documentType) {
            ocrData.documentType = geminiData.documentType
          }
          if (!ocrData.invoiceDate) {
            ocrData.invoiceDate = geminiData.invoiceDate
          }
          if (!ocrData.documentTypeCode) {
            ocrData.documentTypeCode = geminiData.documentTypeCode
          }
          if (!ocrData.vendorName) {
            ocrData.vendorName = geminiData.vendorName || geminiData.razonSocialEmisor
          }
          if (!ocrData.domicilioFiscalEmisor) {
            ocrData.domicilioFiscalEmisor = geminiData.domicilioFiscalEmisor
          }
          if (!ocrData.currency) {
            ocrData.currency = geminiData.currency || 'PEN'
          }
          if (!ocrData.qrCode) {
            ocrData.qrCode = geminiData.qrCode
          }
          if (!ocrData.rucReceptor) {
            ocrData.rucReceptor = geminiData.rucReceptor
          }
          if (!ocrData.dniReceptor) {
            ocrData.dniReceptor = geminiData.dniReceptor
          }
          if (!ocrData.razonSocialReceptor) {
            ocrData.razonSocialReceptor = geminiData.razonSocialReceptor
          }
          if (ocrData.igvTasa == null) {
            ocrData.igvTasa = geminiData.igvTasa
          }
          if (!ocrData.invoiceNumber) {
            ocrData.invoiceNumber = geminiData.invoiceNumber || geminiData.serieNumero
          }
          if (!ocrData.resumenItems && (geminiData as any).resumenItems) {
            ocrData.resumenItems = (geminiData as any).resumenItems
          }
          // Documento relacionado (NC/ND) — para validar la NDC contra su factura destino
          if (!ocrData.docRelacionado && (geminiData as any).docRelacionado) {
            ocrData.docRelacionado = (geminiData as any).docRelacionado
          }

          // Normalizar tipo de documento después del refuerzo
          ocrData.documentType = normalizeDocumentType(ocrData.documentType, ocrData.documentTypeCode)

          log.info('Gemini reforzó datos faltantes de Vision')
          usedProvider = 'vision' // Mantener como vision ya que es el primario
        } catch (geminiError) {
          log.error('Gemini refuerzo falló (continuando con Vision)', geminiError)
        }
      }
    }
    // ═══════════════════════════════════════════════════════════════════
    // PRIORIDAD 2: Gemini Vision AI (si no hay Vision configurado y Claude no se usó)
    // ═══════════════════════════════════════════════════════════════════
    else if (usedProvider !== 'claude' && settings.geminiApiKey) {
      log.info('Usando GEMINI VISION AI (Vision no configurado)')
      const geminiApiKey = decrypt(settings.geminiApiKey)

      const geminiService = new GeminiService({
        apiKey: geminiApiKey,
        model: settings.geminiModel || 'gemini-2.5-flash',
        customPrompt: settings.geminiPrompt || undefined,
      })

      log.info('Calling Gemini analyzeInvoice...')
      const geminiData = await geminiService.analyzeInvoice(imageBuffer)
      log.info('Gemini completed successfully')
      usedProvider = 'gemini'

      // Gemini retorna estructura plana (ver prompt OUTPUT_JSON)
      ocrData = {
        documentType: geminiData.documentType,
        documentTypeCode: geminiData.documentTypeCode,
        rucEmisor: geminiData.rucEmisor,
        razonSocialEmisor: geminiData.razonSocialEmisor,
        domicilioFiscalEmisor: geminiData.domicilioFiscalEmisor,
        vendorName: geminiData.vendorName || geminiData.razonSocialEmisor,
        rucReceptor: geminiData.rucReceptor,
        dniReceptor: geminiData.dniReceptor,
        razonSocialReceptor: geminiData.razonSocialReceptor,
        serieNumero: geminiData.serieNumero,
        invoiceNumber: geminiData.invoiceNumber || geminiData.serieNumero,
        invoiceDate: geminiData.invoiceDate,
        subtotal: geminiData.subtotal,
        igvTasa: geminiData.igvTasa ?? 18,
        igvMonto: geminiData.igvMonto,
        totalAmount: geminiData.totalAmount,
        taxAmount: geminiData.igvMonto ?? geminiData.taxAmount,
        currency: geminiData.currency || 'PEN',
        resumenItems: (geminiData as any).resumenItems,
        qrCode: geminiData.qrCode,
        // Documento relacionado (NC/ND) — necesario para validar la NDC contra su factura
        docRelacionado: (geminiData as any).docRelacionado,
        rawData: geminiData,
      }

      // Normalizar tipo de documento
      ocrData.documentType = normalizeDocumentType(ocrData.documentType, ocrData.documentTypeCode)

      log.info('Datos Gemini mapeados', {
        rucEmisor: ocrData.rucEmisor,
        serieNumero: ocrData.serieNumero,
        totalAmount: ocrData.totalAmount,
      })
    } else if (usedProvider === 'none') {
      log.error('No OCR provider configured')
    }

    // ═══════════════════════════════════════════════════════════════════
    // FALLBACK FINAL: Gemini 2.5 Pro (si Vision + Flash dejaron campos críticos vacíos)
    // Se gatilla solo cuando faltan rucEmisor, totalAmount o serieNumero (campos críticos del ERP).
    // Costo estimado: ~$0.005 por imagen, solo en docs problemáticos (~5-10% del total).
    // ═══════════════════════════════════════════════════════════════════
    const camposCriticosFinales: string[] = []
    if (!ocrData.rucEmisor && ocrData.documentType !== 'TICKET/VALE') camposCriticosFinales.push('rucEmisor')
    if (!ocrData.totalAmount) camposCriticosFinales.push('totalAmount')
    if (!ocrData.serieNumero && ocrData.documentTypeCode !== '99') camposCriticosFinales.push('serieNumero')
    if (!ocrData.razonSocialEmisor && !ocrData.vendorName && ocrData.rucEmisor)
      camposCriticosFinales.push('razonSocialEmisor')

    if (camposCriticosFinales.length > 0 && settings.geminiApiKey) {
      log.warn('Campos críticos siguen faltando - Activando FALLBACK Gemini 2.5 Pro', {
        faltantes: camposCriticosFinales,
        provider_actual: usedProvider,
      })

      try {
        const geminiApiKey = decrypt(settings.geminiApiKey)
        const geminiPro = new GeminiService({
          apiKey: geminiApiKey,
          model: 'gemini-2.5-pro',
          customPrompt: settings.geminiPrompt || undefined,
        })

        const proData = await geminiPro.analyzeInvoice(imageBuffer)
        let camposRescatados = 0

        // Solo rellenar campos que estaban vacíos (Pro no sobrescribe lo que ya hay correcto)
        if (camposCriticosFinales.includes('rucEmisor') && proData.rucEmisor) {
          ocrData.rucEmisor = proData.rucEmisor
          camposRescatados++
        }
        if (camposCriticosFinales.includes('totalAmount') && proData.totalAmount != null) {
          ocrData.totalAmount = proData.totalAmount
          if (!ocrData.subtotal && proData.subtotal != null) ocrData.subtotal = proData.subtotal
          if (!ocrData.igvMonto && proData.igvMonto != null) ocrData.igvMonto = proData.igvMonto
          camposRescatados++
        }
        if (camposCriticosFinales.includes('serieNumero') && proData.serieNumero) {
          ocrData.serieNumero = proData.serieNumero
          ocrData.invoiceNumber = ocrData.invoiceNumber || proData.serieNumero
          camposRescatados++
        }
        if (camposCriticosFinales.includes('razonSocialEmisor') && proData.razonSocialEmisor) {
          ocrData.razonSocialEmisor = proData.razonSocialEmisor
          if (!ocrData.vendorName) ocrData.vendorName = proData.vendorName || proData.razonSocialEmisor
          camposRescatados++
        }

        // Campos secundarios que Pro suele detectar mejor
        if (!ocrData.invoiceDate && proData.invoiceDate) ocrData.invoiceDate = proData.invoiceDate
        if (!ocrData.documentType && proData.documentType) ocrData.documentType = proData.documentType
        if (!ocrData.documentTypeCode && proData.documentTypeCode) ocrData.documentTypeCode = proData.documentTypeCode

        ocrData.documentType = normalizeDocumentType(ocrData.documentType, ocrData.documentTypeCode)

        log.info('FALLBACK Gemini 2.5 Pro completado', {
          camposRescatados,
          totalFaltantes: camposCriticosFinales.length,
        })
      } catch (proError) {
        log.error('FALLBACK Gemini 2.5 Pro falló (continuando con datos previos)', proError)
      }
    }

    log.info('Provider usado', { provider: usedProvider })

    // Red de seguridad final: aplica a TODOS los providers (Claude / Vision / Gemini)
    // Azaleia NUNCA es emisor; rucEmisor === rucReceptor es imposible.
    const AZALEIA_RUC_FINAL = '20374412524'
    if (ocrData.rucEmisor === AZALEIA_RUC_FINAL) {
      log.warn('[red de seguridad] rucEmisor === AZALEIA_RUC, invalidando', {
        provider: usedProvider,
      })
      ocrData.rucEmisor = null
      const rs = (ocrData.razonSocialEmisor || '').toUpperCase()
      if (rs.includes('AZALEIA') || rs.includes('CALZADOS')) {
        ocrData.razonSocialEmisor = null
        ocrData.vendorName = null
      }
    }
    if (ocrData.rucEmisor && ocrData.rucReceptor && ocrData.rucEmisor === ocrData.rucReceptor) {
      log.warn('[red de seguridad] rucEmisor === rucReceptor, invalidando rucEmisor', {
        ruc: ocrData.rucEmisor,
        provider: usedProvider,
      })
      ocrData.rucEmisor = null
      ocrData.razonSocialEmisor = null
      ocrData.vendorName = null
    }

    // Nota de Crédito: algunos proveedores (Gemini) devuelven los montos en NEGATIVO.
    // Para una NDC el cockpit guarda el monto en POSITIVO (resta su valor de la factura y
    // la tabla intermedia del ERP la coloca en el debe). Normalizar el signo ANTES de
    // sanitizeMontos (que descartaría un total negativo como inválido).
    if (opts?.isCreditNote) {
      for (const k of ['totalAmount', 'subtotal', 'igvMonto', 'taxAmount'] as const) {
        const v = ocrData[k]
        const n = typeof v === 'string' ? parseFloat(v) : Number(v)
        if (!isNaN(n) && n < 0) ocrData[k] = Math.abs(n)
      }
    }

    // Sanitizar y validar montos antes de retornar
    this.sanitizeMontos(ocrData)

    // Sanitizar y rescatar fecha si quedó null
    this.sanitizeFecha(ocrData)

    // Último recurso: si serieNumero sigue null, buscar en texto raw OCR
    if (!ocrData.serieNumero) {
      this.rescueSerieNumero(ocrData)
    }

    return {
      ocrData,
      rawOcrResponse: ocrData.rawData || ocrData,
      ocrProvider: usedProvider,
    }
  }

  /**
   * Fallback agresivo: busca serieNumero en el texto raw OCR cuando
   * tanto Vision como Gemini fallaron en detectarlo.
   */
  private static rescueSerieNumero(ocrData: any): void {
    const rawText = this.extractRawText(ocrData)
    if (!rawText) return

    log.warn('serieNumero null después de Vision+Gemini, intentando rescate del texto raw...')

    // Prioridad 1: Formato alfanumérico estándar (F001-XXXX, FO04-1741, FAC-XXXX, FTVI-XXXX, S810-XXXXX, etc.)
    const stdMatch = rawText.match(/\b([A-Z]{1,4}\d{0,4})[-\s]+(\d{1,13})\b/i)
    if (stdMatch) {
      ocrData.serieNumero = `${stdMatch[1]}-${stdMatch[2]}`.replace(/\s/g, '')
      ocrData.invoiceNumber = ocrData.serieNumero
      log.info('Rescate serieNumero (patrón alfanumérico):', ocrData.serieNumero)
      return
    }

    // Prioridad 2: "Nro. Recibo" / "N° de Recibo" seguido de número
    const reciboMatch = rawText.match(
      /(?:N[°º]?\s*(?:de\s+)?Recibo|Nro\.?\s*(?:de\s+)?Recibo)\s*:?\s*([A-Z0-9][\w-]{3,15})/i
    )
    if (reciboMatch) {
      ocrData.serieNumero = reciboMatch[1].replace(/\s/g, '')
      ocrData.invoiceNumber = ocrData.serieNumero
      log.info('Rescate serieNumero (Nro. Recibo):', ocrData.serieNumero)
      return
    }

    // Prioridad 3: Formato numérico puro XXXX-XXXXXXXX
    const numMatch = rawText.match(/\b(\d{4})[-](\d{4,13})\b/)
    if (numMatch) {
      ocrData.serieNumero = `${numMatch[1]}-${numMatch[2]}`
      ocrData.invoiceNumber = ocrData.serieNumero
      log.info('Rescate serieNumero (numérico):', ocrData.serieNumero)
      return
    }

    log.warn('Rescate serieNumero: no se encontró ningún patrón válido en texto raw')
  }

  /**
   * Sanitiza y rescata la fecha de emisión si quedó null.
   * Flujo:
   * 1. Si invoiceDate ya es un Date válido → normalizarlo con parseDateLocal
   * 2. Si invoiceDate es string → convertir con parseDateLocal
   * 3. Si invoiceDate es null → intentar extraer del texto raw OCR
   * 4. Si todo falla → log.warn (será rechazado por SQL Server)
   */
  private static sanitizeFecha(ocrData: any): void {
    // Caso 1: Ya es un Date válido → normalizar a mediodía UTC
    if (ocrData.invoiceDate instanceof Date && !isNaN(ocrData.invoiceDate.getTime())) {
      const isoStr = ocrData.invoiceDate.toISOString().split('T')[0]
      ocrData.invoiceDate = parseDateLocal(isoStr)
      return
    }

    // Caso 2: Es un string (Gemini retorna YYYY-MM-DD)
    if (typeof ocrData.invoiceDate === 'string') {
      const parsed = parseDateLocal(ocrData.invoiceDate)
      if (parsed) {
        ocrData.invoiceDate = parsed
        return
      }
    }

    // Caso 3: invoiceDate es null/undefined → extraer del texto raw
    if (!ocrData.invoiceDate) {
      // Intentar extraer del fullTextAnnotation o del texto raw
      const rawText = this.extractRawText(ocrData)
      if (rawText) {
        const extracted = extractDateFromText(rawText)
        if (extracted) {
          log.warn('invoiceDate rescatada del texto raw OCR', {
            extractedDate: extracted.toISOString().split('T')[0],
          })
          ocrData.invoiceDate = extracted
          return
        }
      }

      log.warn('invoiceDate es NULL y no se pudo extraer del texto raw - documento será rechazado por SQL Server')
    }
  }

  /**
   * Extrae el texto raw del OCR desde múltiples fuentes posibles
   */
  private static extractRawText(ocrData: any): string | null {
    // Fuente 1: textAnnotations[0].description (Google Vision - texto completo)
    if (ocrData.rawData?.textAnnotations?.[0]?.description) {
      return ocrData.rawData.textAnnotations[0].description
    }

    // Fuente 2: fullTextAnnotation.text (Google Vision)
    if (ocrData.rawData?.fullTextAnnotation?.text) {
      return ocrData.rawData.fullTextAnnotation.text
    }

    // Fuente 3: rawData.text (Gemini puede retornar texto)
    if (ocrData.rawData?.text) {
      return ocrData.rawData.text
    }

    // Fuente 4: Buscar en las claves del rawData cualquier texto largo
    if (ocrData.rawData && typeof ocrData.rawData === 'object') {
      for (const value of Object.values(ocrData.rawData)) {
        if (typeof value === 'string' && value.length > 100) {
          return value
        }
      }
    }

    return null
  }

  /**
   * Sanitiza y valida montos extraídos por OCR
   * - Redondea a 2 decimales
   * - Rechaza valores absurdos (> 10M soles)
   * - Recalcula subtotal/IGV si no cuadran con totalAmount
   */
  private static sanitizeMontos(ocrData: any): void {
    const MAX_MONTO = 10_000_000 // 10 millones de soles como límite razonable

    // Función para validar un monto
    const validMoney = (val: any): number | null => {
      if (val === null || val === undefined) return null
      const num = typeof val === 'string' ? parseFloat(val) : Number(val)
      if (isNaN(num) || !isFinite(num) || num < 0 || num > MAX_MONTO) return null
      return roundMoney(num)
    }

    // Validar y redondear cada monto
    ocrData.totalAmount = validMoney(ocrData.totalAmount)
    ocrData.subtotal = validMoney(ocrData.subtotal)
    ocrData.igvMonto = validMoney(ocrData.igvMonto)
    ocrData.taxAmount = validMoney(ocrData.taxAmount)

    // Si totalAmount es válido pero subtotal/IGV son inválidos, recalcular
    if (ocrData.totalAmount && ocrData.totalAmount > 0) {
      const total = ocrData.totalAmount

      // Solo calcular IGV 18% para facturas y boletas, no para tickets/servicios/honorarios
      // IMPORTANTE: si documentTypeCode es undefined, NO asumir IGV (más seguro)
      const tiposConIgv = ['01', '03'] // Factura y Boleta
      let tieneIgv = ocrData.documentTypeCode != null && tiposConIgv.includes(ocrData.documentTypeCode)

      if (ocrData.documentTypeCode == null) {
        log.warn('sanitizeMontos: documentTypeCode no detectado, NO se asumirá IGV 18%')
      }

      // Detectar operaciones exoneradas (Ley 27037 — Amazonía: Loreto, Ucayali, Madre de Dios,
      // San Martín, Amazonas; transporte interprovincial; etc.)
      // Si el OCR ya marcó igvMonto = 0 o detectó "OP. EXONERADA" > "OP. GRAVADA", no forzar IGV 18%.
      const rawText = this.extractRawText(ocrData) || ''
      const exoneradaMatch = rawText.match(/op[\.\s]*exonerad\w*\s*(?:s\/\.?)?\s*([\d.,]+)/i)
      const gravadaMatch = rawText.match(/op[\.\s]*gravad\w*\s*(?:s\/\.?)?\s*([\d.,]+)/i)
      const igvExplicito0 = /i\.?g\.?v\.?[\s:]*(?:18\s*%?)?\s*(?:s\/\.?)?\s*0[.,]?0*\b/i.test(rawText)
      const parseNum = (s?: string) => (s ? parseFloat(s.replace(/,/g, '.')) : 0)
      const exoneradaAmt = parseNum(exoneradaMatch?.[1])
      const gravadaAmt = parseNum(gravadaMatch?.[1])
      const esOperacionExonerada =
        (exoneradaAmt > 0 && gravadaAmt === 0) ||
        (igvExplicito0 && exoneradaAmt > 0) ||
        /ley\s*27037|amazon[íi]a|selva\s+para\s+ser\s+consumidos/i.test(rawText)

      if (tieneIgv && esOperacionExonerada) {
        log.info('sanitizeMontos: operación EXONERADA detectada, NO se forzará IGV 18%', {
          exoneradaAmt,
          gravadaAmt,
          igvExplicito0,
        })
        tieneIgv = false
      }

      // Verificar si subtotal + IGV cuadra con el total (tolerancia de 0.05)
      if (ocrData.subtotal && ocrData.igvMonto) {
        const suma = roundMoney(ocrData.subtotal + ocrData.igvMonto)
        const diff = Math.abs(suma - total)
        if (diff > 0.05) {
          log.warn('Montos OCR no cuadran, recalculando desde total', {
            subtotal: ocrData.subtotal,
            igvMonto: ocrData.igvMonto,
            totalAmount: total,
            diferencia: diff,
          })
          if (tieneIgv) {
            // Recalcular asumiendo IGV 18%
            ocrData.subtotal = roundMoney(total / 1.18)
            ocrData.igvMonto = roundMoney(total - ocrData.subtotal)
          } else {
            // Para tickets/recibos: total = subtotal, sin IGV
            ocrData.subtotal = total
            ocrData.igvMonto = 0
          }
        }
      } else if (!ocrData.subtotal && !ocrData.igvMonto && tieneIgv) {
        // Si no hay ni subtotal ni IGV, calcular desde total (IGV 18%)
        ocrData.subtotal = roundMoney(total / 1.18)
        ocrData.igvMonto = roundMoney(total - ocrData.subtotal)
      } else if (!ocrData.subtotal && !ocrData.igvMonto && !tieneIgv) {
        // Para tickets/recibos: total = subtotal, sin IGV
        ocrData.subtotal = total
        ocrData.igvMonto = 0
      } else if (ocrData.subtotal && !ocrData.igvMonto) {
        const igvCalc = roundMoney(total - ocrData.subtotal)
        if (igvCalc < 0) {
          log.warn('sanitizeMontos: subtotal > total (error OCR), recalculando', {
            subtotal: ocrData.subtotal,
            total,
          })
          // Si subtotal > total, el OCR leyó mal; recalcular desde total
          if (tieneIgv) {
            ocrData.subtotal = roundMoney(total / 1.18)
            ocrData.igvMonto = roundMoney(total - ocrData.subtotal)
          } else {
            ocrData.subtotal = total
            ocrData.igvMonto = 0
          }
        } else {
          ocrData.igvMonto = igvCalc
        }
      } else if (!ocrData.subtotal && ocrData.igvMonto) {
        const subCalc = roundMoney(total - ocrData.igvMonto)
        if (subCalc < 0) {
          log.warn('sanitizeMontos: igvMonto > total (error OCR), recalculando', {
            igvMonto: ocrData.igvMonto,
            total,
          })
          if (tieneIgv) {
            ocrData.subtotal = roundMoney(total / 1.18)
            ocrData.igvMonto = roundMoney(total - ocrData.subtotal)
          } else {
            ocrData.subtotal = total
            ocrData.igvMonto = 0
          }
        } else {
          ocrData.subtotal = subCalc
        }
      }

      // Sincronizar taxAmount con igvMonto
      if (!ocrData.taxAmount && ocrData.igvMonto) {
        ocrData.taxAmount = ocrData.igvMonto
      }
    }

    log.info('Montos sanitizados', {
      totalAmount: ocrData.totalAmount,
      subtotal: ocrData.subtotal,
      igvMonto: ocrData.igvMonto,
    })
  }
}
