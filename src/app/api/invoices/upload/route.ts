import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { decrypt, decryptObject } from '@/lib/encryption'
import { VisionService } from '@/services/vision'
import { GeminiService } from '@/services/gemini'
import { GoogleSheetsService } from '@/services/google-sheets'
import { N8nService } from '@/services/n8n'
import { SunatService } from '@/services/sunat'
import { DuplicateDetectionService } from '@/services/duplicateDetection'
import { SqlServerService } from '@/services/sqlserver'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { existsSync } from 'fs'
import sharp from 'sharp'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'

// ═══════════════════════════════════════════════════════════════════════════════
// 🔒 CONFIGURACIÓN DE SEGURIDAD PARA UPLOADS
// ═══════════════════════════════════════════════════════════════════════════════
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB máximo

// MIME types permitidos
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]

// Magic bytes para validación de tipo de archivo real
const MAGIC_BYTES: Record<string, number[][]> = {
  'image/jpeg': [[0xFF, 0xD8, 0xFF]],
  'image/png': [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38, 0x37, 0x61], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]], // GIF87a, GIF89a
  'image/webp': [[0x52, 0x49, 0x46, 0x46]], // RIFF (WebP starts with RIFF)
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]], // %PDF
}

/**
 * Valida que los magic bytes del archivo coincidan con el MIME type declarado
 */
function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  const signatures = MAGIC_BYTES[mimeType]

  // HEIC/HEIF tienen firmas complejas, permitir si el MIME type es correcto
  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    // HEIC usa el formato ISO base media (ftyp box)
    // Verificar si contiene 'ftyp' en los primeros bytes
    const header = buffer.slice(0, 12).toString('ascii')
    return header.includes('ftyp')
  }

  if (!signatures) {
    // Si no tenemos firma definida, rechazar por seguridad
    return false
  }

  // Verificar si alguna firma coincide
  return signatures.some(signature => {
    if (buffer.length < signature.length) return false
    return signature.every((byte, index) => buffer[index] === byte)
  })
}

// ═══════════════════════════════════════════════════════════════════════════════
// 📋 MAPA DE NORMALIZACIÓN DE TIPOS DE DOCUMENTO
// ═══════════════════════════════════════════════════════════════════════════════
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
  'MOVILIDAD': 'PLANILLA DE MOVILIDAD',
  'SP': 'RECIBO DE SERVICIOS PÚBLICOS',
}

/**
 * Normaliza el tipo de documento si viene como código
 */
function normalizeDocumentType(documentType: string | undefined, documentTypeCode: string | undefined): string | undefined {
  if (!documentType) return undefined

  // Si el tipo de documento es solo un código (1-2 caracteres numéricos), normalizarlo
  if (/^[0-9]{1,2}$/.test(documentType)) {
    const padded = documentType.padStart(2, '0')
    return DOCUMENT_TYPE_MAP[padded] || documentType
  }

  // Si ya es un nombre completo, devolverlo tal cual
  return documentType
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Rate limiting por usuario
    const rateLimitResponse = rateLimitMiddleware(request, RATE_LIMIT_CONFIGS.upload, session.user.id)
    if (rateLimitResponse) return rateLimitResponse

    const formData = await request.formData()
    const file = formData.get('file') as File
    const nroRendicion = formData.get('nroRendicion') as string | null
    const tipoOperacion = (formData.get('tipoOperacion') as string) || 'RENDICION'

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // ═══════════════════════════════════════════════════════════════════
    // 🔒 VALIDACIONES DE SEGURIDAD DEL ARCHIVO
    // ═══════════════════════════════════════════════════════════════════

    // 1️⃣ Validar tamaño máximo
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `El archivo excede el tamaño máximo permitido (${MAX_FILE_SIZE / 1024 / 1024}MB)` },
        { status: 400 }
      )
    }

    // 2️⃣ Validar MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      console.warn(`⚠️ Upload rechazado - MIME type no permitido: ${file.type}`)
      return NextResponse.json(
        { error: 'Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, GIF, WebP, HEIC) y PDF.' },
        { status: 400 }
      )
    }

    // 3️⃣ Validar magic bytes (contenido real del archivo)
    const fileBytes = await file.arrayBuffer()
    const fileBuffer = Buffer.from(fileBytes)

    if (!validateMagicBytes(fileBuffer, file.type)) {
      console.warn(`⚠️ Upload rechazado - Magic bytes no coinciden con MIME type: ${file.type}`)
      return NextResponse.json(
        { error: 'El contenido del archivo no coincide con su tipo declarado.' },
        { status: 400 }
      )
    }

    // Get organization settings
    const settings = await prisma.organizationSettings.findUnique({
      where: { organizationId: session.user.organizationId },
    })

    if (!settings) {
      return NextResponse.json(
        { error: 'Organization settings not configured' },
        { status: 400 }
      )
    }

    // Save file with preprocessing (buffer ya creado en validación de magic bytes)
    let buffer = fileBuffer

    // Preprocesamiento y generación de thumbnails
    console.log('Preprocessing image and generating thumbnails...')

    // Usar directorio persistente fuera de .next/ para que no se pierdan con builds
    const uploadDir = join('/opt/invoice-system/data/uploads', session.user.organizationId)
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true })
    }

    const timestamp = Date.now()
    const baseName = file.name.replace(/\.[^/.]+$/, '') // Remove extension

    let originalBuffer = buffer
    let thumbnailBuffer: Buffer | null = null

    try {
      const image = sharp(buffer)
      const metadata = await image.metadata()

      console.log('📸 Original image:', {
        size: `${metadata.width}x${metadata.height}`,
        format: metadata.format,
        fileSize: `${(file.size / 1024).toFixed(0)}KB`
      })

      // 1️⃣ IMAGEN ORIGINAL optimizada (para Gemini + modal detalle)
      // Solo redimensionar si es MUY grande (> 4000px), mantener color
      if (metadata.width && metadata.width > 4000) {
        // @ts-ignore
        originalBuffer = await sharp(buffer)
          .resize(3000, 4000, {
            fit: 'inside',
            withoutEnlargement: true,
            kernel: 'lanczos3'
          })
          .jpeg({ quality: 85, progressive: true }) // Calidad 85, progressive para carga rápida
          .toBuffer()

        console.log('✓ Original optimized: 3000px max, quality 85')
      } else {
        // @ts-ignore
        originalBuffer = await sharp(buffer)
          .jpeg({ quality: 85, progressive: true })
          .toBuffer()

        console.log('✓ Original compressed: quality 85')
      }

      // 2️⃣ THUMBNAIL pequeño (para lista/grid) - RÁPIDO DE CARGAR
      // @ts-ignore
      thumbnailBuffer = await sharp(buffer)
        .resize(400, 600, {
          fit: 'inside',
          withoutEnlargement: true,
          kernel: 'lanczos3'
        })
        .jpeg({ quality: 75, progressive: true }) // Calidad menor, mucho más liviano
        .toBuffer()

      console.log('✓ Thumbnail generated: 400x600px, quality 75')

    } catch (error) {
      console.error('Image processing error, applying fallback compression:', error)
      // Fallback: comprimir al menos la imagen original para evitar usar buffers muy grandes
      try {
        // @ts-ignore
        originalBuffer = await sharp(buffer)
          .resize(2000, 3000, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 80 })
          .toBuffer()
        console.log('✓ Fallback compression applied')
      } catch (fallbackError) {
        console.error('Fallback compression also failed, image might be corrupted:', fallbackError)
        return NextResponse.json(
          { error: 'La imagen no pudo ser procesada. Por favor, intenta con otra imagen.' },
          { status: 400 }
        )
      }
    }

    // Guardar imagen original optimizada
    const fileName = `${timestamp}-${baseName}.jpg`
    const filePath = join(uploadDir, fileName)
    await writeFile(filePath, originalBuffer)
    const imageUrl = `/api/uploads/${session.user.organizationId}/${fileName}`

    // Guardar thumbnail
    let thumbnailUrl: string | null = null
    if (thumbnailBuffer) {
      const thumbFileName = `${timestamp}-${baseName}-thumb.jpg`
      const thumbFilePath = join(uploadDir, thumbFileName)
      await writeFile(thumbFilePath, thumbnailBuffer)
      thumbnailUrl = `/api/uploads/${session.user.organizationId}/${thumbFileName}`

      console.log('✅ Images saved:', {
        original: `${(originalBuffer.length / 1024).toFixed(0)}KB`,
        thumbnail: `${(thumbnailBuffer.length / 1024).toFixed(0)}KB`,
        ratio: `${((thumbnailBuffer.length / originalBuffer.length) * 100).toFixed(0)}% size`
      })

      // 🧹 Liberar memoria del thumbnail (ya no lo necesitamos)
      thumbnailBuffer = null
    }

    // 🧹 Liberar buffer original del form (ya tenemos originalBuffer procesado)
    buffer = null as any

    // Obtener codLocal de la sede del usuario (para CAJA_CHICA)
    let codLocal: string | undefined
    if (tipoOperacion === 'CAJA_CHICA') {
      const userWithSede = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: { sede: true },
      })
      if (userWithSede?.sede?.codLocal) {
        codLocal = userWithSede.sede.codLocal
        console.log(`💰 CAJA_CHICA - Asignando codLocal=${codLocal} de sede ${userWithSede.sede.nombre}`)
      }
    }

    // Create initial invoice record
    const invoice = await prisma.invoice.create({
      data: {
        organizationId: session.user.organizationId,
        userId: session.user.id,
        imageUrl,
        thumbnailUrl,
        imageName: file.name,
        imageSize: file.size,
        status: 'PROCESSING',
        nroRendicion: nroRendicion || undefined,
        tipoOperacion: tipoOperacion as any, // 'RENDICION' | 'CAJA_CHICA'
        codLocal: codLocal, // codLocal de la sede del usuario (para CAJA_CHICA)
      },
    })

    // Process OCR in background usando la imagen optimizada
    processInvoiceOCR(invoice.id, originalBuffer, settings, imageUrl).catch(async (error) => {
      console.error('OCR processing error:', error)
      try {
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: 'FAILED',
            errorMessage: error.message,
          },
        })
      } catch (updateError) {
        console.error('Failed to update invoice status after OCR error:', updateError)
      }
    })

    return NextResponse.json({
      success: true,
      invoice: {
        id: invoice.id,
        imageUrl: invoice.imageUrl,
        status: invoice.status,
      },
    })
  } catch (error: any) {
    console.error('Upload error:', error)
    return NextResponse.json(
      { error: error.message || 'Upload failed' },
      { status: 500 }
    )
  }
}

async function processInvoiceOCR(
  invoiceId: string,
  imageBuffer: Buffer,
  settings: any,
  imageUrl: string
) {
  try {
    let ocrData: any = {}
    let usedProvider: 'vision' | 'gemini' | 'none' = 'none'

    // ═══════════════════════════════════════════════════════════════════
    // PRIORIDAD 1: Google Cloud Vision OCR (FREE TIER: 1000/mes)
    // ═══════════════════════════════════════════════════════════════════
    if (settings.googleServiceAccount) {
      console.log('📄 processInvoiceOCR - Usando Google Cloud Vision OCR (PRIMARIO - FREE TIER)')
      const serviceAccount = decryptObject(settings.googleServiceAccount) as any

      const visionService = new VisionService({
        serviceAccount: serviceAccount,
      })

      console.log('📄 processInvoiceOCR - Calling analyzeExpense...')
      ocrData = await visionService.analyzeExpense(imageBuffer)
      usedProvider = 'vision'
      console.log('📄 processInvoiceOCR - analyzeExpense completed successfully')

      // Verificar si faltan campos críticos para decidir si usar Gemini como refuerzo
      const camposCriticosVision = ['serieNumero', 'totalAmount', 'rucEmisor', 'invoiceDate']
      const missingFromVision = camposCriticosVision.filter(campo => !ocrData[campo])

      if (missingFromVision.length > 0 && settings.geminiApiKey) {
        console.log(`⚠️ Vision: Campos faltantes: ${missingFromVision.join(', ')} - Reforzando con Gemini...`)

        try {
          const geminiApiKey = decrypt(settings.geminiApiKey)
          const geminiService = new GeminiService({
            apiKey: geminiApiKey,
            model: settings.geminiModel || 'gemini-2.5-flash',
            customPrompt: settings.geminiPrompt || undefined,
          })

          const geminiData = await geminiService.analyzeInvoice(imageBuffer)
          const rawData = (geminiData as any).rawData || geminiData
          const emisor = rawData.emisor || {}
          const comprobante = rawData.comprobante || {}
          const montos = rawData.montos || {}

          // Solo completar campos faltantes (no sobrescribir los de Vision)
          if (!ocrData.serieNumero) {
            ocrData.serieNumero = comprobante.serieNumero || geminiData.serieNumero
            ocrData.invoiceNumber = ocrData.serieNumero
          }
          if (!ocrData.totalAmount) {
            ocrData.totalAmount = montos.importeTotal || geminiData.totalAmount
          }
          if (!ocrData.rucEmisor) {
            ocrData.rucEmisor = emisor.ruc || geminiData.rucEmisor
          }
          if (!ocrData.razonSocialEmisor) {
            ocrData.razonSocialEmisor = emisor.razonSocial || geminiData.razonSocialEmisor
          }
          if (!ocrData.subtotal) {
            ocrData.subtotal = montos.subtotal || geminiData.subtotal
          }
          if (!ocrData.igvMonto) {
            ocrData.igvMonto = montos.igv?.monto || geminiData.igvMonto
          }
          if (!ocrData.documentType) {
            ocrData.documentType = geminiData.documentType || rawData.documentType
          }
          if (!ocrData.invoiceDate) {
            ocrData.invoiceDate = comprobante.fechaEmision ? new Date(comprobante.fechaEmision) : geminiData.invoiceDate
          }

          console.log('🤖 Gemini reforzó datos faltantes de Vision')
          usedProvider = 'vision'  // Mantener como vision ya que es el primario
        } catch (geminiError) {
          console.error('⚠️ Gemini refuerzo falló (continuando con Vision):', geminiError)
        }
      }
    }
    // ═══════════════════════════════════════════════════════════════════
    // PRIORIDAD 2: Gemini Vision AI (si no hay Vision configurado)
    // ═══════════════════════════════════════════════════════════════════
    else if (settings.geminiApiKey) {
      console.log('🤖 processInvoiceOCR - Usando GEMINI VISION AI (Vision no configurado)')
      const geminiApiKey = decrypt(settings.geminiApiKey)

      const geminiService = new GeminiService({
        apiKey: geminiApiKey,
        model: settings.geminiModel || 'gemini-2.5-flash',
        customPrompt: settings.geminiPrompt || undefined,
      })

      console.log('🤖 processInvoiceOCR - Calling Gemini analyzeInvoice...')
      const geminiData = await geminiService.analyzeInvoice(imageBuffer)
      console.log('🤖 processInvoiceOCR - Gemini completed successfully')
      usedProvider = 'gemini'

      // Convertir datos de Gemini al formato esperado
      const rawData = (geminiData as any).rawData || geminiData
      const emisor = rawData.emisor || {}
      const receptor = rawData.receptor || {}
      const montos = rawData.montos || {}
      const comprobante = rawData.comprobante || {}

      ocrData = {
        documentType: geminiData.documentType || rawData.documentType,
        documentTypeCode: geminiData.documentTypeCode || rawData.documentTypeCode,
        rucEmisor: emisor.ruc || geminiData.rucEmisor,
        razonSocialEmisor: emisor.razonSocial || geminiData.razonSocialEmisor,
        domicilioFiscalEmisor: emisor.domicilioFiscal || geminiData.domicilioFiscalEmisor,
        vendorName: emisor.nombreComercial || emisor.razonSocial || geminiData.vendorName || geminiData.razonSocialEmisor,
        rucReceptor: receptor.numeroDocumento || geminiData.rucReceptor,
        dniReceptor: geminiData.dniReceptor,
        razonSocialReceptor: receptor.razonSocial || geminiData.razonSocialReceptor,
        serieNumero: comprobante.serieNumero || geminiData.serieNumero,
        invoiceNumber: comprobante.serieNumero || geminiData.invoiceNumber || geminiData.serieNumero,
        invoiceDate: geminiData.invoiceDate || (comprobante.fechaEmision ? new Date(comprobante.fechaEmision) : undefined),
        subtotal: montos.subtotal || geminiData.subtotal,
        igvTasa: montos.igv?.tasa ?? geminiData.igvTasa ?? 18,
        igvMonto: montos.igv?.monto ?? geminiData.igvMonto,
        totalAmount: montos.importeTotal ?? geminiData.totalAmount,
        taxAmount: montos.igv?.monto ?? geminiData.igvMonto ?? geminiData.taxAmount,
        currency: montos.moneda || geminiData.currency || 'PEN',
        qrCode: geminiData.qrCode || rawData.qrCode,
        rawData: geminiData,
      }

      // Normalizar tipo de documento
      ocrData.documentType = normalizeDocumentType(ocrData.documentType, ocrData.documentTypeCode)

      console.log('✅ Datos Gemini mapeados:', {
        rucEmisor: ocrData.rucEmisor,
        serieNumero: ocrData.serieNumero,
        totalAmount: ocrData.totalAmount,
      })
    } else {
      console.log('❌ processInvoiceOCR - No OCR provider configured')
    }

    // 🧹 OCR completado - el imageBuffer ya no se necesita
    // El garbage collector lo liberará cuando esta función termine
    console.log(`📊 Provider usado: ${usedProvider}`)

    // ═══════════════════════════════════════════════════════════════════
    // 🔍 VERIFICACIÓN DE DUPLICADOS (HÍBRIDO: QR + RUC+Serie+Número)
    // ═══════════════════════════════════════════════════════════════════
    let duplicateInfo: any = null
    let qrCodeHash: string | null = null

    // Generar hash del QR code si existe
    if (ocrData.qrCode) {
      qrCodeHash = DuplicateDetectionService.hashQrCode(ocrData.qrCode)
    }

    // Obtener factura actual con organizationId
    const currentInvoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
    })

    if (currentInvoice) {
      const duplicateResult = await DuplicateDetectionService.checkDuplicate({
        qrCode: ocrData.qrCode,
        rucEmisor: ocrData.rucEmisor,
        serieNumero: ocrData.serieNumero,
        organizationId: currentInvoice.organizationId,
      })

      if (duplicateResult.isDuplicate && duplicateResult.duplicateInvoice) {
        duplicateInfo = {
          isDuplicate: true,
          duplicateOfId: duplicateResult.duplicateInvoice.id,
          detectionMethod: duplicateResult.detectionMethod,
          confidence: duplicateResult.confidence,
          originalInvoice: {
            id: duplicateResult.duplicateInvoice.id,
            serieNumero: duplicateResult.duplicateInvoice.serieNumero,
            fecha: duplicateResult.duplicateInvoice.createdAt,
          },
        }

        console.log('⚠️ DUPLICADO DETECTADO:', duplicateInfo)
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // ⚠️ VALIDACIÓN FINAL Y STATUS
    // ═══════════════════════════════════════════════════════════════════
    const camposFaltantes: string[] = []
    if (!ocrData.serieNumero) camposFaltantes.push('Número de documento')
    if (!ocrData.totalAmount) camposFaltantes.push('Monto total')
    if (!ocrData.rucEmisor) camposFaltantes.push('RUC emisor')

    let finalStatus: 'COMPLETED' = 'COMPLETED'
    let warningMessage: string | undefined

    if (camposFaltantes.length > 0) {
      // Nota: Siempre COMPLETED, pero guardamos la advertencia en observacion
      warningMessage = `Campos no detectados: ${camposFaltantes.join(', ')}. Por favor revise y complete manualmente.`
      console.log(`⚠️ Documento requiere revisión: ${warningMessage}`)
    }

    // Update invoice with OCR data + duplicate detection + QR code
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: finalStatus as any,
        ocrData: ocrData,
        rawOcrResponse: ocrData.rawData,
        vendorName: ocrData.vendorName,
        invoiceNumber: ocrData.invoiceNumber,
        invoiceDate: ocrData.invoiceDate,
        totalAmount: ocrData.totalAmount,
        taxAmount: ocrData.taxAmount,
        currency: ocrData.currency,
        // Campos específicos para facturas peruanas
        documentType: ocrData.documentType,
        documentTypeCode: ocrData.documentTypeCode,
        rucEmisor: ocrData.rucEmisor,
        razonSocialEmisor: ocrData.razonSocialEmisor,
        domicilioFiscalEmisor: ocrData.domicilioFiscalEmisor,
        rucReceptor: ocrData.rucReceptor,
        dniReceptor: ocrData.dniReceptor,
        razonSocialReceptor: ocrData.razonSocialReceptor,
        serieNumero: ocrData.serieNumero,
        subtotal: ocrData.subtotal,
        igvTasa: ocrData.igvTasa,
        igvMonto: ocrData.igvMonto,
        // QR Code y detección de duplicados
        qrCode: ocrData.qrCode,
        qrCodeHash: qrCodeHash,
        isDuplicate: duplicateInfo?.isDuplicate || false,
        duplicateOfId: duplicateInfo?.duplicateOfId || null,
        duplicateDetectionMethod: duplicateInfo?.detectionMethod || null,
        // Guardar advertencia de campos faltantes
        observacion: warningMessage || null,
      },
    })

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { organization: true, user: true },
    })

    if (!invoice) return

    // ═══════════════════════════════════════════════════════════════════
    // 🧠 VALIDACIÓN INTELIGENTE SUNAT (con reintentos automáticos)
    // ═══════════════════════════════════════════════════════════════════
    // Solo validar si NO es duplicado (ahorrar llamadas API)
    if (
      !duplicateInfo?.isDuplicate &&
      settings.sunatEnabled &&
      settings.sunatClientId &&
      settings.sunatClientSecret &&
      settings.sunatRuc
    ) {
      try {
        console.log('🧠 Validando comprobante con SUNAT (modo inteligente)...')

        const sunatService = new SunatService({
          clientId: decrypt(settings.sunatClientId),
          clientSecret: decrypt(settings.sunatClientSecret),
          rucEmpresa: settings.sunatRuc,
        })

        // Convertir datos extraídos por IA al formato SUNAT
        const datosParaSunat = SunatService.convertirDatosParaSunat({
          rucEmisor: invoice.rucEmisor ?? undefined,
          documentTypeCode: invoice.documentTypeCode ?? undefined,
          serieNumero: invoice.serieNumero ?? undefined,
          invoiceDate: invoice.invoiceDate ?? undefined,
          totalAmount: invoice.totalAmount ?? undefined,
        })

        if (datosParaSunat) {
          // 🚀 Usar validación inteligente con reintentos
          const { resultado, intentos, variacionUsada } =
            await sunatService.validarComprobanteConReintentos(datosParaSunat)

          const interpretacion = SunatService.interpretarEstado(resultado.estadoCp)

          // Actualizar factura con resultado de verificación SUNAT
          await prisma.invoice.update({
            where: { id: invoiceId },
            data: {
              sunatVerified: interpretacion.valido,
              sunatEstadoCp: resultado.estadoCp,
              sunatEstadoRuc: resultado.estadoRuc,
              sunatObservaciones: resultado.observaciones || [],
              sunatVerifiedAt: new Date(),
              sunatRetries: intentos,
            },
          })

          if (variacionUsada) {
            console.log(
              `✅ SUNAT - Verificación completada con ${variacionUsada}: ${interpretacion.mensaje} (${intentos} intentos)`
            )
          } else {
            console.log(
              `✅ SUNAT - Verificación completada: ${interpretacion.mensaje} (${intentos} intentos)`
            )
          }
        } else {
          console.log('⚠️ SUNAT - Datos insuficientes para validar')
        }
      } catch (error) {
        console.error('❌ SUNAT - Error en validación:', error)
        // No fallar el proceso si SUNAT falla, solo registrar
      }
    } else if (duplicateInfo?.isDuplicate) {
      console.log('⏭️ SUNAT - Omitiendo validación (factura duplicada)')
    }

    // ═══════════════════════════════════════════════════════════════════
    // 🏢 CONSULTA AUTOMÁTICA DE RUC (información del emisor)
    // ═══════════════════════════════════════════════════════════════════
    if (
      !duplicateInfo?.isDuplicate &&
      settings.sunatEnabled &&
      settings.sunatClientId &&
      settings.sunatClientSecret &&
      settings.sunatRuc &&
      invoice.rucEmisor
    ) {
      try {
        console.log('🏢 Consultando información del RUC emisor:', invoice.rucEmisor)

        const sunatService = new SunatService({
          clientId: decrypt(settings.sunatClientId),
          clientSecret: decrypt(settings.sunatClientSecret),
          rucEmpresa: settings.sunatRuc,
        })

        const rucData = await sunatService.consultarRuc(invoice.rucEmisor)
        const estadoInterpretado = SunatService.interpretarEstadoRuc(rucData.descEstado)

        // Construir dirección completa desde domicilio fiscal
        let direccionCompleta = ''
        if (rucData.domicilioFiscal) {
          const df = rucData.domicilioFiscal
          if (df.descTipvia && df.descNomvia) {
            direccionCompleta = `${df.descTipvia} ${df.descNomvia}`
            if (df.descNumer) direccionCompleta += ` ${df.descNumer}`
            if (df.descInterior) direccionCompleta += ` Int. ${df.descInterior}`
            if (df.descDpto) direccionCompleta += ` Dpto. ${df.descDpto}`
            if (df.descDist) direccionCompleta += `, ${df.descDist}`
            if (df.descProv) direccionCompleta += `, ${df.descProv}`
            if (df.descDep) direccionCompleta += `, ${df.descDep}`
          }
        }

        // Actualizar factura con información oficial de SUNAT
        await prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            razonSocialEmisor: rucData.ddpNombre,
            vendorName: rucData.ddpNombre, // ✅ También actualizar vendorName
            domicilioFiscalEmisor: direccionCompleta || invoice.domicilioFiscalEmisor,
          },
        })

        // ✅ IMPORTANTE: Actualizar el objeto invoice en memoria con los datos corregidos
        // para que Google Sheets reciba los datos oficiales de SUNAT, no los de la IA
        invoice.razonSocialEmisor = rucData.ddpNombre
        invoice.vendorName = rucData.ddpNombre // ✅ También en memoria
        invoice.domicilioFiscalEmisor = direccionCompleta || invoice.domicilioFiscalEmisor

        console.log(`✅ RUC - Información oficial actualizada: ${rucData.ddpNombre} (${estadoInterpretado.mensaje})`)
        console.log(`   📝 Datos corregidos que se exportarán a Sheets:`)
        console.log(`      Razón Social: ${invoice.razonSocialEmisor}`)
        console.log(`      Domicilio: ${invoice.domicilioFiscalEmisor}`)

        // Alerta si el RUC no está activo
        if (!estadoInterpretado.activo) {
          console.warn(`⚠️ RUC - ALERTA: El RUC ${invoice.rucEmisor} NO está activo: ${estadoInterpretado.mensaje}`)
        }
      } catch (error) {
        console.error('❌ RUC - Error en consulta:', error)
        // No fallar el proceso si la consulta RUC falla, solo registrar
      }
    }

    // Send to Google Sheets
    console.log('📊 Verificando configuración Google Sheets...', {
      hasServiceAccount: !!settings.googleServiceAccount,
      sheetsId: settings.googleSheetsId,
    })

    if (settings.googleServiceAccount && settings.googleSheetsId) {
      console.log('📊 Iniciando envío a Google Sheets...')
      try {
        const googleService = new GoogleSheetsService({
          serviceAccount: decryptObject(settings.googleServiceAccount),
          sheetsId: settings.googleSheetsId,
          driveFolderId: settings.googleDriveFolderId,
        })

        console.log('📊 Agregando factura a Google Sheets...')
        let rowId: number = 0
        console.log('📊 ANTES de await appendInvoice')
        rowId = await googleService.appendInvoice({
          id: invoice.id,
          status: invoice.status,
          vendorName: invoice.vendorName ?? undefined,
          invoiceNumber: invoice.invoiceNumber ?? undefined,
          invoiceDate: invoice.invoiceDate ?? undefined,
          totalAmount: invoice.totalAmount ?? undefined,
          currency: invoice.currency ?? undefined,
          taxAmount: invoice.taxAmount ?? undefined,
          imageUrl: `${process.env.NEXTAUTH_URL}${imageUrl}`,
          createdAt: invoice.createdAt,
          // Campos específicos para facturas peruanas
          documentType: invoice.documentType ?? undefined,
          documentTypeCode: invoice.documentTypeCode ?? undefined,
          rucEmisor: invoice.rucEmisor ?? undefined,
          razonSocialEmisor: invoice.razonSocialEmisor ?? undefined,
          domicilioFiscalEmisor: invoice.domicilioFiscalEmisor ?? undefined,
          rucReceptor: invoice.rucReceptor ?? undefined,
          dniReceptor: invoice.dniReceptor ?? undefined,
          razonSocialReceptor: invoice.razonSocialReceptor ?? undefined,
          serieNumero: invoice.serieNumero ?? undefined,
          subtotal: invoice.subtotal ?? undefined,
          igvTasa: invoice.igvTasa ?? undefined,
          igvMonto: invoice.igvMonto ?? undefined,
          // Verificación SUNAT
          sunatVerified: invoice.sunatVerified ?? undefined,
          sunatEstadoCp: invoice.sunatEstadoCp ?? undefined,
          sunatEstadoRuc: invoice.sunatEstadoRuc ?? undefined,
          sunatObservaciones: invoice.sunatObservaciones ?? undefined,
          sunatVerifiedAt: invoice.sunatVerifiedAt ?? undefined,
          // Usuario
          userName: invoice.user?.name ?? undefined,
          userEmail: invoice.user?.email ?? undefined,
        })
        console.log('📊 DESPUÉS de await appendInvoice')
        console.log('✅ appendInvoice returned, rowId:', rowId)
        console.log('📊 Tipo de rowId:', typeof rowId, 'Valor:', rowId)

        // ═══════════════════════════════════════════════════════════════════
        // 📋 PESTAÑA PERSONALIZADA PARA AMANDA
        // ═══════════════════════════════════════════════════════════════════
        console.log('📋 Verificando usuario para pestaña personalizada:', {
          userEmail: invoice.user?.email,
          isAmanda: invoice.user?.email === 'aarroyo@azaleia.com.pe'
        })

        if (invoice.user?.email === 'aarroyo@azaleia.com.pe') {
          console.log('📋 Usuario especial detectado: Amanda - Guardando en pestaña "Amanda"')
          try {
            // Crear pestaña si no existe
            await googleService.createUserSheet('Amanda')

            // Agregar factura a la pestaña personalizada
            await googleService.appendInvoiceToUserSheet({
              id: invoice.id,
              status: invoice.status,
              vendorName: invoice.vendorName ?? undefined,
              invoiceNumber: invoice.invoiceNumber ?? undefined,
              invoiceDate: invoice.invoiceDate ?? undefined,
              totalAmount: invoice.totalAmount ?? undefined,
              currency: invoice.currency ?? undefined,
              taxAmount: invoice.taxAmount ?? undefined,
              imageUrl: `${process.env.NEXTAUTH_URL}${imageUrl}`,
              createdAt: invoice.createdAt,
              documentType: invoice.documentType ?? undefined,
              documentTypeCode: invoice.documentTypeCode ?? undefined,
              rucEmisor: invoice.rucEmisor ?? undefined,
              razonSocialEmisor: invoice.razonSocialEmisor ?? undefined,
              domicilioFiscalEmisor: invoice.domicilioFiscalEmisor ?? undefined,
              rucReceptor: invoice.rucReceptor ?? undefined,
              dniReceptor: invoice.dniReceptor ?? undefined,
              razonSocialReceptor: invoice.razonSocialReceptor ?? undefined,
              serieNumero: invoice.serieNumero ?? undefined,
              subtotal: invoice.subtotal ?? undefined,
              igvTasa: invoice.igvTasa ?? undefined,
              igvMonto: invoice.igvMonto ?? undefined,
              sunatVerified: invoice.sunatVerified ?? undefined,
              sunatEstadoCp: invoice.sunatEstadoCp ?? undefined,
              sunatEstadoRuc: invoice.sunatEstadoRuc ?? undefined,
              sunatObservaciones: invoice.sunatObservaciones ?? undefined,
              sunatVerifiedAt: invoice.sunatVerifiedAt ?? undefined,
              userName: invoice.user?.name ?? undefined,
              userEmail: invoice.user?.email ?? undefined,
            }, 'Amanda')

            console.log('✅ Factura guardada en pestaña "Amanda"')
          } catch (amandaError) {
            console.error('❌ Error guardando en pestaña Amanda (no crítico):', amandaError)
            // No fallar el proceso completo si falla la pestaña personalizada
          }
        }

        // Actualizar invoice con googleSheetsRowId
        console.log('📊 Actualizando invoice con googleSheetsRowId:', rowId)
        await prisma.invoice.update({
          where: { id: invoiceId },
          data: { googleSheetsRowId: rowId },
        })
        console.log('✅ Invoice actualizado correctamente')
      } catch (error: any) {
        console.error('❌ Google Sheets error:', error)
        console.error('❌ Error message:', error?.message)
        console.error('❌ Error stack:', error?.stack)
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // 🗄️ ENVIAR A SQL SERVER (CntCtaRendicionDocumentosIA)
    // ═══════════════════════════════════════════════════════════════════
    if (
      settings.sqlServerEnabled &&
      settings.sqlServerHost &&
      settings.sqlServerDatabase &&
      settings.sqlServerUser &&
      settings.sqlServerPassword
    ) {
      console.log('🗄️ Iniciando envío a SQL Server...')
      let sqlService: SqlServerService | null = null
      try {
        sqlService = new SqlServerService({
          server: decrypt(settings.sqlServerHost),
          database: settings.sqlServerDatabase,
          user: decrypt(settings.sqlServerUser),
          password: decrypt(settings.sqlServerPassword),
          port: settings.sqlServerPort || 1433,
          encrypt: settings.sqlServerEncrypt,
          trustServerCertificate: settings.sqlServerTrustCert,
        })

        // Extraer items de ocrData si existen
        let items: Array<{
          itemNumber: number
          cantidad: number
          descripcion: string
          codigoProducto?: string
          precioUnitario: number
          totalItem: number
        }> | undefined

        if (invoice.ocrData && typeof invoice.ocrData === 'object') {
          const ocrData = invoice.ocrData as any
          if (ocrData.rawData?.items && Array.isArray(ocrData.rawData.items) && ocrData.rawData.items.length > 0) {
            items = ocrData.rawData.items.map((item: any, index: number) => {
              // Buscar precio unitario en múltiples campos
              const precioUnitario = item.precioVentaUnitario || item.valorUnitario || item.valorVenta || 0
              const cantidad = item.cantidad || 0
              // Calcular total del item si no está disponible
              const totalItem = item.totalItem || (precioUnitario * cantidad)

              return {
                itemNumber: item.numero || index + 1,
                cantidad: cantidad,
                descripcion: item.descripcion || '',
                codigoProducto: item.codigoProducto || undefined,
                precioUnitario: precioUnitario,
                totalItem: totalItem,
              }
            })
            if (items) {
              console.log(`📦 SQL Server - Enviando ${items.length} items`)
            }
          }
        }

        // Insertar factura en SQL Server (tabla correspondiente según tipo de operación)
        const invoiceData = {
          id: invoice.id,
          status: invoice.status,
          invoiceDate: invoice.invoiceDate ?? undefined,
          rucEmisor: invoice.rucEmisor ?? undefined,
          razonSocialEmisor: invoice.razonSocialEmisor ?? undefined,
          serieNumero: invoice.serieNumero ?? undefined,
          documentType: invoice.documentType ?? undefined,
          documentTypeCode: invoice.documentTypeCode ?? undefined,
          subtotal: invoice.subtotal ?? undefined,
          igvMonto: invoice.igvMonto ?? undefined,
          totalAmount: invoice.totalAmount ?? undefined,
          currency: invoice.currency ?? undefined,
          sunatVerified: invoice.sunatVerified ?? undefined,
          sunatEstadoCp: invoice.sunatEstadoCp ?? undefined,
          nroRendicion: invoice.nroRendicion ?? undefined,
          codLocal: invoice.codLocal ?? undefined,
          usuario: invoice.user?.email || undefined,
          items: items,
        }

        let rowsInserted: number
        if (invoice.tipoOperacion === 'CAJA_CHICA') {
          console.log('💰 SQL Server - Insertando en CntCtaCajaChicaDocumentosIA')
          rowsInserted = await sqlService.insertCajaChicaInvoice(invoiceData)
        } else {
          console.log('📋 SQL Server - Insertando en CntCtaRendicionDocumentosIA')
          rowsInserted = await sqlService.insertInvoice(invoiceData)
        }

        console.log(`✅ SQL Server - ${rowsInserted} fila(s) insertada(s) correctamente`)
      } catch (error: any) {
        console.error('❌ SQL Server error:', error.message)
        // No fallar el proceso completo si SQL Server falla
      } finally {
        // 🔒 SIEMPRE cerrar conexión, haya o no error
        if (sqlService) {
          try {
            await sqlService.close()
          } catch (closeError) {
            console.error('Error cerrando conexión SQL Server:', closeError)
          }
        }
      }
    } else {
      console.log('⏭️ SQL Server - Deshabilitado o no configurado')
    }

    // Send to n8n webhook
    if (settings.n8nWebhookUrl) {
      try {
        const n8nService = new N8nService(settings.n8nWebhookUrl)

        const executionId = await n8nService.sendInvoiceProcessed({
          invoiceId: invoice.id,
          organizationId: invoice.organizationId,
          vendorName: invoice.vendorName ?? undefined,
          invoiceNumber: invoice.invoiceNumber ?? undefined,
          totalAmount: invoice.totalAmount ?? undefined,
          status: 'COMPLETED',
          imageUrl: `${process.env.NEXTAUTH_URL}${imageUrl}`,
        })

        if (executionId) {
          await prisma.invoice.update({
            where: { id: invoiceId },
            data: { n8nExecutionId: executionId },
          })
        }
      } catch (error) {
        console.error('n8n webhook error:', error)
      }
    }
  } catch (error) {
    console.error('OCR processing error:', error)
    throw error
  }
}
