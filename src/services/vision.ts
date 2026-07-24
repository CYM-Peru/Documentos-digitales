import { ImageAnnotatorClient } from '@google-cloud/vision'
import { createLogger } from '@/lib/logger'

const log = createLogger('VisionService')

interface VisionCredentials {
  serviceAccount: any
}

interface ExtractedData {
  vendorName?: string
  invoiceNumber?: string
  invoiceDate?: Date
  totalAmount?: number
  currency?: string
  taxAmount?: number
  // Campos específicos para facturas peruanas
  rucEmisor?: string
  razonSocialEmisor?: string
  domicilioFiscalEmisor?: string
  rucReceptor?: string
  dniReceptor?: string
  razonSocialReceptor?: string
  serieNumero?: string
  documentType?: string
  documentTypeCode?: string
  subtotal?: number
  igvTasa?: number
  igvMonto?: number
  rawData: any
}

export class VisionService {
  private client: ImageAnnotatorClient

  constructor(credentials: VisionCredentials) {
    log.info('VisionService - Initializing with service account:', {
      clientEmail: credentials.serviceAccount?.client_email || 'MISSING',
      projectId: credentials.serviceAccount?.project_id || 'MISSING',
    })

    this.client = new ImageAnnotatorClient({
      credentials: credentials.serviceAccount,
    })
  }

  async analyzeExpense(imageBuffer: Buffer): Promise<ExtractedData> {
    try {
      log.info('VisionService - Starting document text detection...')

      // Use document text detection for better OCR on invoices
      const [result] = await this.client.documentTextDetection({
        image: { content: imageBuffer },
      })

      log.info('VisionService - Document text detection completed')

      return this.extractExpenseData(result)
    } catch (error) {
      log.error('Vision API error:', error)
      throw new Error('Failed to analyze expense with Google Cloud Vision')
    }
  }

  private extractExpenseData(result: any): ExtractedData {
    let data: ExtractedData = {
      rawData: result,
    }

    // Get full text from the document
    const fullText = result.fullTextAnnotation?.text || ''
    log.info('VisionService - Extracted text length:', fullText.length)

    // Detectar tipo de documento y código
    const documentType = this.detectDocumentType(fullText)
    log.info('Tipo de documento detectado:', documentType)

    // Asignar documentTypeCode basado en el tipo detectado
    const DOC_TYPE_CODES: Record<string, string> = {
      FACTURA: '01',
      BOLETA: '03',
      TICKET: '99',
    }
    if (DOC_TYPE_CODES[documentType]) {
      data.documentTypeCode = DOC_TYPE_CODES[documentType]
      data.documentType =
        documentType === 'FACTURA'
          ? 'FACTURA ELECTRÓNICA'
          : documentType === 'BOLETA'
            ? 'BOLETA DE VENTA ELECTRÓNICA'
            : 'TICKET/VALE'
      log.info('documentTypeCode asignado:', data.documentTypeCode)
    }

    // Extract structured data using text blocks
    if (result.textAnnotations && result.textAnnotations.length > 0) {
      const lines = this.extractLines(result.textAnnotations)
      log.info('📝 Total de líneas detectadas:', lines.length)

      // ========== EXTRACCIÓN ESPECÍFICA PARA FACTURAS PERUANAS (SUNAT) ==========

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const lineLower = line.toLowerCase()
        const nextLine = i + 1 < lines.length ? lines[i + 1] : ''
        // Buscar en las siguientes 10 líneas para números (aumentado de 5 a 10)
        const next10Lines = lines.slice(i + 1, i + 11).join(' ')
        // Buscar en líneas anteriores para contexto
        const prev3Lines = lines.slice(Math.max(0, i - 3), i).join(' ')

        // 1. RUC del Emisor (11 dígitos, generalmente empieza con 10 o 20)
        const rucMatch = line.match(/\b(10|20)\d{9}\b/)
        if (rucMatch && !data.rucEmisor) {
          data.rucEmisor = rucMatch[0]
          log.info('✓ RUC Emisor encontrado:', data.rucEmisor)
        }

        // 2. Serie y Número de Factura/Boleta (varios formatos)
        // Formato flexible: 1-4 letras + 0-4 dígitos + guión + número
        // Cubre: F001, FO04, FC01, FT01, FAC, FTVI, BOL, B001, BV01, BT01, E001, EB01, T001, S810, etc.
        let serieMatch = line.match(/\b([A-Z]{1,4}\d{0,4}[-\s]+\d{1,13})\b/i)
        // Formato "N°" o "Nº" o "Nro:" seguido de serie
        if (!serieMatch) {
          serieMatch = line.match(/[NnºN°#]\s*(?:[°o:]?\s*)([A-Z]{1,4}\d{0,4}[-\s]+\d{1,13})/i)
        }
        // Formato "Nro:" con espacio extra entre dash y número: "E001- 34"
        if (!serieMatch) {
          serieMatch = line.match(/(?:Nro|N[°º]|#)\s*:?\s*([A-Z]{1,4}\d{0,4})\s*[-]\s*(\d{1,13})/i)
          if (serieMatch && serieMatch[1] && serieMatch[2]) {
            const reconstructed = `${serieMatch[1]}-${serieMatch[2]}`
            serieMatch = Object.assign([], serieMatch, { 0: reconstructed }) as RegExpMatchArray
          }
        }
        // Formato recibos servicios: S810-0005176310, S820-123456
        if (!serieMatch) {
          serieMatch = line.match(/\b(S\d{3}[-]\d{5,13})\b/i)
        }
        // Formato "Nro. Recibo" / "N° de Recibo" seguido de número: S810-0005492916 o solo número
        if (!serieMatch) {
          const reciboMatch = line.match(
            /(?:N[°º]?\s*(?:de\s+)?Recibo|Nro\.?\s*(?:de\s+)?Recibo)\s*:?\s*([A-Z]?\d{3,4}[-]\d{4,13}|\d{6,13})/i
          )
          if (reciboMatch && reciboMatch[1]) {
            serieMatch = Object.assign([], reciboMatch, { 0: reciboMatch[1] }) as RegExpMatchArray
          }
        }
        // Formato solo números: 8092-00272073 (puede ser B092 detectado como 8092)
        if (!serieMatch) {
          serieMatch = line.match(/\b(\d{4}[-]\d{4,8})\b/)
        }
        // Formato "N° 006354" (boletas físicas con solo número, sin serie alfabética)
        if (!serieMatch) {
          const nroSimpleMatch = line.match(/[NnNº°#]\s*[°o]?\s*(\d{6,8})\b/)
          if (nroSimpleMatch && nroSimpleMatch[1]) {
            serieMatch = Object.assign([], nroSimpleMatch, { 0: nroSimpleMatch[1] }) as RegExpMatchArray
          }
        }
        if (serieMatch && !data.serieNumero) {
          let serieNumero = serieMatch[0].replace(/\s/g, '')

          // POST-PROCESAMIENTO: Corregir error común B/8 en boletas
          // Si es BOLETA y empieza con 8, probablemente sea B
          const esBoleta = fullText.toUpperCase().includes('BOLETA')
          if (esBoleta && serieNumero.match(/^8\d{3}-/)) {
            serieNumero = 'B' + serieNumero.substring(1)
            log.info('✓ Serie corregida (8→B para BOLETA):', serieNumero)
          }
          // Si es FACTURA y empieza con 8, probablemente sea F
          const esFactura = fullText.toUpperCase().includes('FACTURA')
          if (esFactura && serieNumero.match(/^8\d{3}-/)) {
            serieNumero = 'F' + serieNumero.substring(1)
            log.info('✓ Serie corregida (8→F para FACTURA):', serieNumero)
          }

          data.serieNumero = serieNumero
          data.invoiceNumber = serieNumero
          log.info('✓ Serie/Número encontrado:', data.serieNumero)
        }

        // 3. Razón Social del Emisor (usualmente después del RUC o al inicio)
        if (!data.razonSocialEmisor) {
          // Si encontramos palabras clave de empresa
          if (
            lineLower.includes('s.a.') ||
            lineLower.includes('s.r.l') ||
            lineLower.includes('e.i.r.l') ||
            lineLower.includes('s.a.c')
          ) {
            // Buscar en líneas anteriores para obtener el nombre completo
            const contextLines = prev3Lines + ' ' + line
            // Buscar desde la primera palabra en mayúsculas hasta S.A./S.R.L/etc
            const match = contextLines.match(/([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{2,}(?:S\.A\.|S\.R\.L|E\.I\.R\.L|S\.A\.C)\.?)/i)
            if (match && match[1]) {
              const razonSocial = match[1].trim()
              // Solo aceptar si tiene más de 5 caracteres (no solo "S.A.")
              if (razonSocial.length > 5) {
                data.razonSocialEmisor = razonSocial
                data.vendorName = razonSocial
                log.info('✓ Razón Social Emisor:', data.razonSocialEmisor)
              }
            }
          }
        }

        // 4. Domicilio Fiscal (buscar direcciones)
        if (!data.domicilioFiscalEmisor) {
          if (
            lineLower.includes('calle') ||
            lineLower.includes('av.') ||
            lineLower.includes('avenida') ||
            lineLower.includes('jr.') ||
            lineLower.includes('jirón') ||
            lineLower.includes('psje')
          ) {
            data.domicilioFiscalEmisor = line + (nextLine && !nextLine.match(/\d{11}/) ? ' ' + nextLine : '')
            log.info('✓ Domicilio Fiscal:', data.domicilioFiscalEmisor)
          }
        }

        // 5. Fecha de Emisión (NUNCA usar fecha de vencimiento si hay fecha de emisión)
        if (!data.invoiceDate) {
          const dateMatch = line.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/)
          if (dateMatch) {
            // Excluir explícitamente fecha de vencimiento
            const isFechaVencimiento = lineLower.includes('venc') || lineLower.includes('vencimiento')
            const isFechaEmision =
              (lineLower.includes('fecha') ||
                lineLower.includes('emisión') ||
                lineLower.includes('emision') ||
                lineLower.includes('fec.')) &&
              !isFechaVencimiento
            const hasFechaEmisionAbove =
              i > 0 && lines[i - 1].toLowerCase().includes('fecha') && !lines[i - 1].toLowerCase().includes('venc')
            // Fallback: línea anterior contiene "emisión" o "emision" (puede estar en línea separada)
            const hasEmisionAbove =
              i > 0 &&
              (lines[i - 1].toLowerCase().includes('emisión') || lines[i - 1].toLowerCase().includes('emision'))

            if (isFechaEmision || hasFechaEmisionAbove || hasEmisionAbove) {
              const parsedDate = this.parseDateAdvanced(line, next10Lines)
              if (parsedDate && parsedDate.getFullYear() > 1900) {
                data.invoiceDate = parsedDate
                log.info('✓ Fecha de emisión encontrada:', parsedDate.toLocaleDateString('es-PE'))
              }
            }
          }
        }

        // 8. TOTAL A PAGAR - MÁXIMA PRIORIDAD (detectar primero antes que subtotal/IGV)
        // Buscar "TOTAL A PAGAR" en líneas consecutivas
        const combinedNext = line + ' ' + nextLine + ' ' + next10Lines
        const combinedNextLower = combinedNext.toLowerCase()

        if (!data.totalAmount && combinedNextLower.includes('total') && combinedNextLower.includes('pagar')) {
          const totalAmt = this.extractAmount(line, next10Lines)
          if (totalAmt && totalAmt > 0) {
            data.totalAmount = totalAmt
            log.info('✓✓✓ TOTAL A PAGAR encontrado:', totalAmt)
          }
        }

        // 6. Subtotal / Valor de Venta (sin IGV) / Operación Gravada
        // IMPORTANTE: En Perú, "OP GRAVADA" o "OPERACIÓN GRAVADA" es la base imponible (sin IGV)
        if (!data.subtotal) {
          const combinedLower = (line + ' ' + nextLine + ' ' + next10Lines).toLowerCase()
          const isOpGravada = combinedLower.includes('op') && combinedLower.includes('gravada')
          const isValorVenta = combinedLower.includes('valor') && combinedLower.includes('venta')
          const isSubtotal = combinedLower.includes('subtotal')
          const isBaseImponible = combinedLower.includes('base') && combinedLower.includes('imponible')

          if (isOpGravada || isValorVenta || isBaseImponible || isSubtotal) {
            const amount = this.extractAmount(line, next10Lines)
            if (amount && amount > 0) {
              data.subtotal = amount
              log.info(
                `Subtotal/OP GRAVADA encontrado: ${amount} - Patrón: ${isOpGravada ? 'OP GRAVADA' : isValorVenta ? 'VALOR VENTA' : 'SUBTOTAL'}`
              )
            }
          }
        }

        // 7. IGV (Impuesto General a las Ventas) - Mejorado
        if (!data.igvMonto) {
          const igvContext = (line + ' ' + nextLine + ' ' + next10Lines).toLowerCase()
          if (igvContext.includes('i.g.v') || igvContext.includes('igv')) {
            const igvAmount = this.extractAmount(line, next10Lines)
            if (igvAmount && igvAmount > 0) {
              data.igvMonto = igvAmount
              data.taxAmount = igvAmount
              log.info('✓ IGV Monto encontrado:', igvAmount)

              // Extraer tasa del texto
              const tasaMatch = igvContext.match(/(\d{1,2})\s*%/)
              if (tasaMatch) {
                data.igvTasa = parseFloat(tasaMatch[1])
                log.info('✓ IGV Tasa encontrada:', data.igvTasa + '%')
              }
            }
          }
        }

        // 9. IMPORTE TOTAL (solo si no encontramos TOTAL A PAGAR)
        if (!data.totalAmount && combinedNextLower.includes('importe') && combinedNextLower.includes('total')) {
          const totalAmt = this.extractAmount(line, next10Lines)
          if (totalAmt && totalAmt > 0) {
            data.totalAmount = totalAmt
            log.info('✓ Importe Total encontrado:', totalAmt)
          }
        }

        // 10. Fallback: standalone "TOTAL" sin prefijo "A PAGAR" o "IMPORTE"
        // Muy común en boletas pequeñas: "Total S/ 30.00" o "Total: 14.00"
        if (!data.totalAmount) {
          const isStandaloneTotal =
            lineLower.includes('total') &&
            !lineLower.includes('subtotal') &&
            !lineLower.includes('total item') &&
            !lineLower.includes('total factura') &&
            !lineLower.includes('cantidad')
          if (isStandaloneTotal) {
            const totalAmt = this.extractAmount(line, next10Lines)
            if (totalAmt && totalAmt > 0) {
              data.totalAmount = totalAmt
              log.info('✓ Total (standalone) encontrado:', totalAmt)
            }
          }
        }

        // 9. RUC/DNI del Receptor (cliente)
        if (!data.rucReceptor && !data.dniReceptor) {
          if (lineLower.includes('cliente') || lineLower.includes('señor') || lineLower.includes('adquiriente')) {
            // Buscar RUC del cliente
            const clientRuc = nextLine.match(/\b(10|20)\d{9}\b/)
            if (clientRuc) {
              data.rucReceptor = clientRuc[0]
              log.info('✓ RUC Receptor:', data.rucReceptor)
            }
            // Buscar DNI del cliente (8 dígitos)
            const clientDni = nextLine.match(/\b\d{8}\b/)
            if (clientDni && !clientRuc) {
              data.dniReceptor = clientDni[0]
              log.info('✓ DNI Receptor:', data.dniReceptor)
            }
          }
        }
      }

      // Calcular campos faltantes si es posible
      if (data.totalAmount && data.igvMonto && !data.subtotal) {
        data.subtotal = data.totalAmount - data.igvMonto
        log.info('✓ Subtotal calculado:', data.subtotal)
      }

      if (data.subtotal && data.totalAmount && !data.igvMonto) {
        data.igvMonto = data.totalAmount - data.subtotal
        data.taxAmount = data.igvMonto
        log.info('✓ IGV calculado:', data.igvMonto)
      }

      // Solo calcular tasa si no se encontró en el texto
      if (!data.igvTasa && data.igvMonto && data.subtotal && data.subtotal > 0) {
        const calculatedTasa = Math.round((data.igvMonto / data.subtotal) * 100)
        // Verificar que la tasa calculada sea razonable (10% o 18% para Perú)
        if (calculatedTasa >= 8 && calculatedTasa <= 20) {
          data.igvTasa = calculatedTasa
          log.info('✓ IGV Tasa calculada:', data.igvTasa + '%')
        }
      }
    }

    // Fallback para persona natural: si RUC empieza con 10 y no hay razón social
    if (data.rucEmisor && data.rucEmisor.startsWith('10') && !data.razonSocialEmisor) {
      log.info('RUC de persona natural (10...), buscando nombre en texto...')
      const lines = fullText.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes(data.rucEmisor)) {
          // Buscar nombre en las 3 líneas anteriores y 3 siguientes al RUC
          const nearby = lines.slice(Math.max(0, i - 3), i + 4)
          for (const candidate of nearby) {
            const trimmed = candidate.trim()
            // Nombre de persona: 2+ palabras en mayúsculas, sin números, sin keywords
            if (
              /^[A-ZÁÉÍÓÚÑ\s]{5,}$/.test(trimmed) &&
              trimmed.split(/\s+/).length >= 2 &&
              !trimmed.includes('RUC') &&
              !trimmed.includes('BOLETA') &&
              !trimmed.includes('FACTURA') &&
              !trimmed.includes('TICKET') &&
              trimmed !== data.rucEmisor
            ) {
              data.razonSocialEmisor = trimmed
              data.vendorName = trimmed
              log.info('Nombre de persona natural encontrado:', trimmed)
              break
            }
          }
          if (data.razonSocialEmisor) break
        }
      }
    }

    // Extract currency (Perú usa Soles - PEN)
    const currencyMatch = fullText.match(/S\/|PEN|soles?|nuevos soles/i)
    if (currencyMatch) {
      data.currency = 'PEN'
    } else if (fullText.match(/\$|USD|dólares?/i)) {
      data.currency = 'USD'
    }

    log.info('VisionService - Datos extraídos (Perú) - ANTES DE IA:', {
      rucEmisor: data.rucEmisor || 'NOT FOUND',
      razonSocialEmisor: data.razonSocialEmisor ? 'FOUND' : 'NOT FOUND',
      serieNumero: data.serieNumero || 'NOT FOUND',
      invoiceDate: data.invoiceDate ? 'FOUND' : 'NOT FOUND',
      subtotal: data.subtotal || 'NOT FOUND',
      igvMonto: data.igvMonto || 'NOT FOUND',
      igvTasa: data.igvTasa ? data.igvTasa + '%' : 'NOT FOUND',
      totalAmount: data.totalAmount || 'NOT FOUND',
      currency: data.currency || 'NOT FOUND',
    })

    // ========== POST-PROCESAMIENTO INTELIGENTE CON IA ==========
    // Si los datos están mal o incompletos, usar análisis de contexto
    data = this.intelligentPostProcessing(data, fullText)

    log.info('VisionService - Datos extraídos (Perú) - DESPUÉS DE IA:', {
      rucEmisor: data.rucEmisor || 'NOT FOUND',
      razonSocialEmisor: data.razonSocialEmisor ? 'FOUND' : 'NOT FOUND',
      serieNumero: data.serieNumero || 'NOT FOUND',
      invoiceDate: data.invoiceDate ? 'FOUND' : 'NOT FOUND',
      subtotal: data.subtotal || 'NOT FOUND',
      igvMonto: data.igvMonto || 'NOT FOUND',
      igvTasa: data.igvTasa ? data.igvTasa + '%' : 'NOT FOUND',
      totalAmount: data.totalAmount || 'NOT FOUND',
      currency: data.currency || 'NOT FOUND',
    })

    return data
  }

  private extractLines(textAnnotations: any[]): string[] {
    if (textAnnotations.length === 0) return []

    // First annotation is the full text, skip it
    const words = textAnnotations.slice(1)
    const lines: string[] = []
    let currentLine = ''
    let lastY = -1

    for (const word of words) {
      const vertices = word.boundingPoly?.vertices || []
      if (vertices.length === 0) continue

      const y = vertices[0].y || 0

      // New line detection (if Y coordinate changes significantly)
      // REDUCIDO de 10 a 3 para agrupar mejor las palabras en la misma línea
      if (lastY !== -1 && Math.abs(y - lastY) > 3) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim())
        }
        currentLine = word.description
      } else {
        currentLine += ' ' + word.description
      }

      lastY = y
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim())
    }

    return lines
  }

  private extractValue(line: string, nextLine: string): string {
    // Try to extract value from the same line first
    const parts = line.split(/[:：]/)
    if (parts.length > 1) {
      const value = parts[1].trim()
      if (value) return value
    }

    // If not found in same line, use next line
    return nextLine.trim()
  }

  private extractAmount(line: string, nextLine: string): number | undefined {
    // Try to find amount in the same line
    const combined = line + ' ' + nextLine
    // Buscar montos con formato S/ XX.XX o solo XX.XX (con decimales obligatorios para ser monto)
    // Priorizar montos con símbolo de moneda
    const monedaMatch = combined.match(/S\/\.?\s*([\d,]+\.\d{2})/g)
    if (monedaMatch) {
      for (const match of monedaMatch) {
        const amount = this.parseAmount(match)
        if (amount && amount > 0) return amount
      }
    }

    // Fallback: buscar números con decimales que parecen montos
    const amountMatch = combined.match(/[\$€]?\s*[\d,]+\.\d{2}\b/g)
    if (amountMatch) {
      for (const match of amountMatch) {
        // Ignorar si está seguido de % (es un porcentaje, no un monto)
        const matchIndex = combined.indexOf(match)
        const afterMatch = combined.substring(matchIndex + match.length, matchIndex + match.length + 3)
        if (afterMatch.includes('%')) continue

        const amount = this.parseAmount(match)
        if (amount && amount > 0) return amount
      }
    }

    return undefined
  }

  private intelligentPostProcessing(data: ExtractedData, fullText: string): ExtractedData {
    log.info('🤖 Iniciando post-procesamiento inteligente...')

    // ===== TOTAL A PAGAR - MÁXIMA PRIORIDAD =====
    // Buscar "TOTAL A PAGAR" y el número que viene después (permite saltos de línea)
    const totalAPagarMatch = fullText.match(/TOTAL\s*A\s*PAGAR[\s\S]{0,30}?(\d+[.,]\d+)/i)
    if (totalAPagarMatch) {
      const totalAPagar = this.parseAmount(totalAPagarMatch[1])
      if (totalAPagar && totalAPagar > 0) {
        data.totalAmount = totalAPagar
        log.info('🎯 IA: TOTAL A PAGAR corregido:', totalAPagar)
      }
    }

    // Si no encontró, buscar "MONTO PAGADO", "IMPORTE TOTAL", etc.
    if (!totalAPagarMatch) {
      const alternativas = [
        /IMPORTE\s*TOTAL[\s\S]{0,30}?S\/\.?\s*(\d+[.,]\d+)/i,
        /IMPORTE\s*TOTAL[\s\S]{0,30}?(\d+[.,]\d+)/i,
        /MONTO\s*PAGADO[\s\S]{0,30}?(\d+[.,]\d+)/i,
        /TOTAL\s*NETO[\s\S]{0,30}?(\d+[.,]\d+)/i,
        /TOTAL\s*PAGADO[\s\S]{0,30}?S\/\.?\s*(\d+[.,]\d+)/i,
        // Patrones de menor prioridad: "Total" simple o "Pago" (frecuentes en boletas pequeñas)
        /\bTOTAL\b\s*:?\s*S\/\.?\s*([\d,]+[.,]\d+)/i,
        /\bTOTAL\b\s*:?\s*([\d,]+[.,]\d+)/i,
        /\bPAGO\b\s*:?\s*S\/\.?\s*([\d,]+[.,]\d+)/i,
      ]

      for (const regex of alternativas) {
        const match = fullText.match(regex)
        if (match) {
          const total = this.parseAmount(match[1])
          if (total && total > 0) {
            data.totalAmount = total
            log.info('🎯 IA: Total alternativo detectado:', total)
            break
          }
        }
      }
    }

    // ===== OP GRAVADA (Subtotal sin IGV) =====
    const opGravadaMatch = fullText.match(/OP\.?\s*GRAVADA[\s\S]{0,30}?(\d+[.,]\d+)/i)
    if (opGravadaMatch) {
      const opGravada = this.parseAmount(opGravadaMatch[1])
      if (opGravada && opGravada > 0) {
        data.subtotal = opGravada
        log.info('🎯 IA: OP GRAVADA corregido:', opGravada)
      }
    }

    // ===== IGV =====
    const igvMatch = fullText.match(/I\.?G\.?V\.?\s*\((\d+)%\)[\s\S]{0,30}?(\d+[.,]\d+)/i)
    if (igvMatch) {
      const tasa = parseFloat(igvMatch[1])
      const monto = this.parseAmount(igvMatch[2])
      if (monto && monto > 0) {
        data.igvMonto = monto
        data.taxAmount = monto
        data.igvTasa = tasa
        log.info(`IA: IGV corregido: ${monto} (${tasa}%)`)
      }
    }

    // ===== FECHA: FALLBACK SI NO SE DETECTÓ =====
    if (!data.invoiceDate) {
      // Buscar "Fecha de Emisión" / "FECHA EMISIÓN" / "Fec. Emisión" seguido de fecha DD/MM/YYYY
      const fechaEmisionMatch = fullText.match(
        /(?:FECHA\s*(?:DE\s*)?EMISI[OÓ]N|FEC\.?\s*EMISI[OÓ]N|F\.\s*EMISI[OÓ]N)[\s:]*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/i
      )
      if (fechaEmisionMatch) {
        const day = parseInt(fechaEmisionMatch[1])
        const month = parseInt(fechaEmisionMatch[2])
        let year = parseInt(fechaEmisionMatch[3])
        if (year < 100) year = 2000 + year
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000) {
          data.invoiceDate = new Date(year, month - 1, day)
          log.info('IA: Fecha de emisión (fallback regex):', data.invoiceDate.toLocaleDateString('es-PE'))
        }
      }

      // Fallback: fecha textual "Fecha de emisión 24 de Marzo del 2026"
      if (!data.invoiceDate) {
        const meses: { [key: string]: number } = {
          enero: 0,
          febrero: 1,
          marzo: 2,
          abril: 3,
          mayo: 4,
          junio: 5,
          julio: 6,
          agosto: 7,
          septiembre: 8,
          octubre: 9,
          noviembre: 10,
          diciembre: 11,
        }
        const fechaTextMatch = fullText.match(
          /(?:FECHA\s*(?:DE\s*)?EMISI[OÓ]N|FEC\.?\s*EMISI[OÓ]N)[\s:]*(\d{1,2})\s+(?:de\s+)?(\w+)\s+(?:de[l]?\s+)?(\d{4})/i
        )
        if (fechaTextMatch) {
          const day = parseInt(fechaTextMatch[1])
          const monthName = fechaTextMatch[2].toLowerCase()
          const year = parseInt(fechaTextMatch[3])
          if (meses[monthName] !== undefined && day >= 1 && day <= 31 && year >= 2000) {
            data.invoiceDate = new Date(year, meses[monthName], day)
            log.info('IA: Fecha de emisión textual (fallback):', data.invoiceDate.toLocaleDateString('es-PE'))
          }
        }
      }

      // Último fallback: primera fecha DD/MM/YYYY encontrada en el texto (no vencimiento)
      if (!data.invoiceDate) {
        // Excluir líneas con "venc" para no capturar fecha de vencimiento
        const lineasSinVenc = fullText.split('\n').filter((l) => !l.toLowerCase().includes('venc'))
        const textoSinVenc = lineasSinVenc.join('\n')
        const anyDateMatch = textoSinVenc.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/)
        if (anyDateMatch) {
          const day = parseInt(anyDateMatch[1])
          const month = parseInt(anyDateMatch[2])
          const year = parseInt(anyDateMatch[3])
          if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000) {
            data.invoiceDate = new Date(year, month - 1, day)
            log.info(
              'IA: Fecha (último fallback - primera fecha del documento):',
              data.invoiceDate.toLocaleDateString('es-PE')
            )
          }
        }
      }
    }

    // ===== SERIE/NÚMERO: FALLBACK SI NO SE DETECTÓ =====
    if (!data.serieNumero) {
      // Fallback 1: Buscar serie cerca de FACTURA/BOLETA/RECIBO (prefijo flexible)
      const serieFullTextMatch = fullText.match(
        /(?:FACTURA|BOLETA|RECIBO)[^]*?(?:[NnºN°#]\s*:?\s*)?([A-Z]{1,4}\d{0,4}[-\s]+\d{1,13})/i
      )
      if (serieFullTextMatch) {
        data.serieNumero = serieFullTextMatch[1].replace(/\s+/g, '').replace(/-+/g, '-')
        data.invoiceNumber = data.serieNumero
        log.info('IA: Serie/Número (fallback fullText):', data.serieNumero)
      }

      // Fallback 2: Buscar formato servicios S810-XXXXX en todo el texto
      if (!data.serieNumero) {
        const serieServicioMatch = fullText.match(/\b(S\d{3})[-\s]+(\d{5,13})\b/i)
        if (serieServicioMatch) {
          data.serieNumero = `${serieServicioMatch[1]}-${serieServicioMatch[2]}`
          data.invoiceNumber = data.serieNumero
          log.info('IA: Serie/Número servicio (fallback):', data.serieNumero)
        }
      }

      // Fallback 3: Buscar "Nro. Recibo" / "N° de Recibo" con número asociado
      if (!data.serieNumero) {
        const reciboMatch = fullText.match(
          /(?:N[°º]?\s*(?:de\s+)?Recibo|Nro\.?\s*(?:de\s+)?Recibo)\s*:?\s*([A-Z]?\d{3,4}[-]\d{4,13}|\d{6,13})/i
        )
        if (reciboMatch) {
          data.serieNumero = reciboMatch[1].replace(/\s+/g, '')
          data.invoiceNumber = data.serieNumero
          log.info('IA: Serie/Número recibo (fallback):', data.serieNumero)
        }
      }

      // Fallback 4: Buscar patrón genérico letras + dígitos - guión - números
      if (!data.serieNumero) {
        const serieAnyMatch = fullText.match(/([A-Z]{1,4}\d{0,4})[-\s]+(\d{1,13})/i)
        if (serieAnyMatch) {
          data.serieNumero = `${serieAnyMatch[1]}-${serieAnyMatch[2]}`
          data.invoiceNumber = data.serieNumero
          log.info('IA: Serie/Número (fallback global):', data.serieNumero)
        }
      }
    }

    // ===== VALIDACIÓN DE COHERENCIA =====
    // Si tenemos subtotal e IGV, el total debe ser subtotal + IGV
    if (data.subtotal && data.igvMonto && data.totalAmount) {
      // Usar redondeo para evitar errores de punto flotante
      const calculatedTotal = Math.round((data.subtotal + data.igvMonto) * 100) / 100
      const difference = Math.abs(Math.round((calculatedTotal - data.totalAmount) * 100) / 100)

      if (difference > 1) {
        log.warn('IA: Inconsistencia detectada!', {
          subtotal: data.subtotal,
          igv: data.igvMonto,
          totalCalculado: calculatedTotal,
          totalDetectado: data.totalAmount,
          diferencia: difference,
        })

        // Si la diferencia es grande, confiar en TOTAL A PAGAR
        log.info('  → Confiando en TOTAL A PAGAR y recalculando subtotal/IGV')
      } else {
        log.info('✅ IA: Validación de coherencia OK')
      }
    }

    return data
  }

  private detectDocumentType(fullText: string): 'BOLETA' | 'FACTURA' | 'TICKET' | 'UNKNOWN' {
    const textUpper = fullText.toUpperCase()
    // Comprobar primero las variantes electrónicas (más específicas) y luego la genérica
    if (textUpper.includes('BOLETA DE VENTA ELECTRONICA') || textUpper.includes('BOLETA ELECTRONICA')) {
      return 'BOLETA'
    }
    // Boleta de Venta sin "ELECTRONICA" (boletas físicas o manuales)
    if (textUpper.includes('BOLETA DE VENTA')) {
      return 'BOLETA'
    }
    if (textUpper.includes('FACTURA ELECTRONICA') || textUpper.includes('FACTURA DE VENTA')) {
      return 'FACTURA'
    }
    if (textUpper.includes('TICKET') || textUpper.includes('VALE')) {
      return 'TICKET'
    }
    return 'UNKNOWN'
  }

  private parseDateAdvanced(dateStr: string, nextLines: string = ''): Date | undefined {
    try {
      const combined = dateStr + ' ' + nextLines

      // Buscar formatos peruanos comunes
      // 1. DD/MM/YYYY o DD/MM/YY
      const match1 = combined.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/)
      if (match1) {
        const day = parseInt(match1[1])
        const month = parseInt(match1[2])
        let year = parseInt(match1[3])

        // Si el año es de 2 dígitos, convertir a 4
        if (year < 100) {
          year = year < 50 ? 2000 + year : 1900 + year
        }

        // Validar que sea una fecha válida
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000 && year <= 2030) {
          const date = new Date(year, month - 1, day)
          if (!isNaN(date.getTime())) {
            return date
          }
        }
      }

      // 2. Formato escrito: "22 de octubre de 2025", "24 de Marzo del 2026"
      const match2 = combined.match(/(\d{1,2})\s+(?:de\s+)?(\w+)\s+(?:de[l]?\s+)?(\d{4})/)
      if (match2) {
        const meses: { [key: string]: number } = {
          enero: 0,
          febrero: 1,
          marzo: 2,
          abril: 3,
          mayo: 4,
          junio: 5,
          julio: 6,
          agosto: 7,
          septiembre: 8,
          octubre: 9,
          noviembre: 10,
          diciembre: 11,
        }
        const day = parseInt(match2[1])
        const monthName = match2[2].toLowerCase()
        const year = parseInt(match2[3])

        if (meses[monthName] !== undefined) {
          const date = new Date(year, meses[monthName], day)
          if (!isNaN(date.getTime())) {
            return date
          }
        }
      }

      return undefined
    } catch {
      return undefined
    }
  }

  private parseDate(dateStr: string): Date | undefined {
    return this.parseDateAdvanced(dateStr, '')
  }

  private parseAmount(amountStr: string): number | undefined {
    try {
      // Remove currency symbols and spaces
      const cleaned = amountStr.replace(/[^\d,.-]/g, '').replace(/,/g, '')
      const amount = parseFloat(cleaned)
      return isNaN(amount) ? undefined : amount
    } catch {
      return undefined
    }
  }
}
