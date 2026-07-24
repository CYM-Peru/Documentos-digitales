import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SunatService } from '@/services/sunat'
import { DuplicateDetectionService } from '@/services/duplicateDetection'
import { ImageProcessor } from '@/services/image-processor'
import { InvoiceOcrProcessor } from '@/services/invoice-ocr-processor'
import { InvoiceExportPipeline } from '@/services/invoice-export-pipeline'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { existsSync } from 'fs'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'
import { createLogger } from '@/lib/logger'
import { decrypt } from '@/lib/encryption'
import { NDC_TIPO_DOCUMENTO, NDC_TIPO_CODIGO, creditNoteMatchesInvoice } from '@/lib/credit-note'
import pLimit from 'p-limit'

const log = createLogger('api/invoices/upload')

// Semáforo global: máximo 3 procesos OCR concurrentes para prevenir OOM
const ocrConcurrencyLimit = pLimit(3)

// ═══════════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DE SEGURIDAD PARA UPLOADS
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
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/gif': [
    [0x47, 0x49, 0x46, 0x38, 0x37, 0x61],
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  ], // GIF87a, GIF89a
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
  return signatures.some((signature) => {
    if (buffer.length < signature.length) return false
    return signature.every((byte, index) => buffer[index] === byte)
  })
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
    // Aplicar NDC: id de la factura/documento destino al que la NDC descuenta su monto.
    const appliesToInvoiceId = (formData.get('appliesToInvoiceId') as string | null) || null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // ═══════════════════════════════════════════════════════════════════
    // VALIDACIONES DE SEGURIDAD DEL ARCHIVO
    // ═══════════════════════════════════════════════════════════════════

    // 1Validar tamaño máximo
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `El archivo excede el tamaño máximo permitido (${MAX_FILE_SIZE / 1024 / 1024}MB)` },
        { status: 400 }
      )
    }

    // 2Validar MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      log.warn('Upload rechazado - MIME type no permitido', { mimeType: file.type })
      return NextResponse.json(
        {
          error: 'Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, GIF, WebP, HEIC) y PDF.',
        },
        { status: 400 }
      )
    }

    // 3Validar magic bytes (contenido real del archivo)
    const fileBytes = await file.arrayBuffer()
    const fileBuffer = Buffer.from(fileBytes)

    if (!validateMagicBytes(fileBuffer, file.type)) {
      log.warn('Upload rechazado - Magic bytes no coinciden con MIME type', {
        mimeType: file.type,
      })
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
      return NextResponse.json({ error: 'Organization settings not configured' }, { status: 400 })
    }

    // ═══════════════════════════════════════════════════════════════════
    // APLICAR NDC — validar la factura destino
    // ═══════════════════════════════════════════════════════════════════
    // Si la subida es una NDC, debe apuntar a una factura/documento existente de la
    // MISMA organización, MISMA rendición/caja chica y MISMO tipo de operación.
    let creditNoteTarget: { id: string; serieNumero: string | null } | null = null
    if (appliesToInvoiceId) {
      const target = await prisma.invoice.findUnique({
        where: { id: appliesToInvoiceId },
        select: {
          id: true,
          organizationId: true,
          tipoOperacion: true,
          nroRendicion: true,
          serieNumero: true,
          isCreditNote: true,
        },
      })

      if (!target || target.organizationId !== session.user.organizationId) {
        return NextResponse.json({ error: 'La factura a la que aplicas la nota de crédito no existe' }, { status: 400 })
      }
      if (target.isCreditNote) {
        return NextResponse.json(
          { error: 'No puedes aplicar una nota de crédito sobre otra nota de crédito' },
          { status: 400 }
        )
      }
      if (nroRendicion && target.nroRendicion && String(target.nroRendicion) !== String(nroRendicion)) {
        return NextResponse.json(
          { error: 'La factura elegida pertenece a otra rendición / caja chica' },
          { status: 400 }
        )
      }
      if (target.tipoOperacion && tipoOperacion && target.tipoOperacion !== tipoOperacion) {
        return NextResponse.json({ error: 'La factura elegida es de otro tipo de operación' }, { status: 400 })
      }
      creditNoteTarget = { id: target.id, serieNumero: target.serieNumero }
    }

    // ═══════════════════════════════════════════════════════════════════
    // PROCESAMIENTO DE IMAGEN
    // ═══════════════════════════════════════════════════════════════════
    log.info('Preprocessing image and generating thumbnails...')

    const { optimizedBuffer, thumbnailBuffer } = await ImageProcessor.processImage(fileBuffer, file.type)

    // ═══════════════════════════════════════════════════════════════════
    // GUARDAR ARCHIVOS
    // ═══════════════════════════════════════════════════════════════════
    const uploadDir = join('/opt/invoice-system/data/uploads', session.user.organizationId)
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true })
    }

    const timestamp = Date.now()
    const baseName = file.name.replace(/\.[^/.]+$/, '') // Remove extension

    // Guardar imagen original optimizada
    const fileName = `${timestamp}-${baseName}.jpg`
    const filePath = join(uploadDir, fileName)
    await writeFile(filePath, optimizedBuffer)
    const imageUrl = `/api/uploads/${session.user.organizationId}/${fileName}`

    // Guardar thumbnail
    let thumbnailUrl: string | null = null
    if (thumbnailBuffer) {
      const thumbFileName = `${timestamp}-${baseName}-thumb.jpg`
      const thumbFilePath = join(uploadDir, thumbFileName)
      await writeFile(thumbFilePath, thumbnailBuffer)
      thumbnailUrl = `/api/uploads/${session.user.organizationId}/${thumbFileName}`

      log.info('Images saved', {
        original: `${(optimizedBuffer.length / 1024).toFixed(0)}KB`,
        thumbnail: `${(thumbnailBuffer.length / 1024).toFixed(0)}KB`,
        ratio: `${((thumbnailBuffer.length / optimizedBuffer.length) * 100).toFixed(0)}% size`,
      })
    }

    // ═══════════════════════════════════════════════════════════════════
    // CREAR INVOICE INICIAL
    // ═══════════════════════════════════════════════════════════════════

    // Obtener codLocal de la sede del usuario (para CAJA_CHICA)
    let codLocal: string | undefined
    if (tipoOperacion === 'CAJA_CHICA') {
      const userWithSede = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: { sede: true },
      })
      if (userWithSede?.sede?.codLocal) {
        codLocal = userWithSede.sede.codLocal
        log.info('CAJA_CHICA - Asignando codLocal de sede', {
          codLocal,
          sede: userWithSede.sede.nombre,
        })
      }
    }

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
        tipoOperacion: tipoOperacion as any,
        codLocal: codLocal,
        // Marca y vínculo de NDC (se aplica directo, sin aprobación)
        isCreditNote: !!creditNoteTarget,
        appliesToInvoiceId: creditNoteTarget?.id,
      },
    })

    // Process OCR in background con semáforo de concurrencia (máx 3 simultáneos)
    ocrConcurrencyLimit(() =>
      processInvoiceOCR(invoice.id, optimizedBuffer, settings, imageUrl, creditNoteTarget)
    ).catch(async (error) => {
      log.error('OCR processing error', error)
      try {
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: 'FAILED',
            errorMessage: error.message,
          },
        })
      } catch (updateError) {
        log.error('Failed to update invoice status after OCR error', updateError)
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
  } catch (error) {
    log.error('Upload error', error)
    return NextResponse.json({ error: 'Error al procesar el archivo' }, { status: 500 })
  }
}

async function processInvoiceOCR(
  invoiceId: string,
  imageBuffer: Buffer,
  settings: any,
  imageUrl: string,
  creditNoteTarget?: { id: string; serieNumero: string | null } | null
) {
  try {
    // ═══════════════════════════════════════════════════════════════════
    // PROCESAMIENTO OCR
    // ═══════════════════════════════════════════════════════════════════
    const { ocrData, rawOcrResponse } = await InvoiceOcrProcessor.processOcr(imageBuffer, settings, invoiceId, {
      isCreditNote: !!creditNoteTarget,
    })

    // ═══════════════════════════════════════════════════════════════════
    // NDC — garantizar tipo correcto + validar documento relacionado
    // ═══════════════════════════════════════════════════════════════════
    // Red de seguridad: si la subida es una NDC pero el OCR no reconoció el tipo 07
    // (imagen pobre), forzamos el tipo para que la tabla intermedia del ERP reciba
    // "NOTA DE CRÉDITO ELECTRÓNICA" y el contable la ubique en el debe.
    let ndcWarning: string | undefined
    let esNdcConfirmada = true
    if (creditNoteTarget) {
      const code = ocrData.documentTypeCode
      const texto = (typeof ocrData.documentType === 'string' ? ocrData.documentType : '').toUpperCase()
      const esNdc = code === NDC_TIPO_CODIGO || /NOTA\s+DE\s+CR[EÉ]DITO/.test(texto)
      // ¿El OCR detectó otro tipo CLARO que NO es Nota de Crédito? (Débito 08, Factura, Boleta, Recibo...)
      // Una Nota de Débito SUMA, no resta: nunca debe aplicarse por el flujo de NDC.
      const esOtroTipoClaro =
        !esNdc &&
        ((!!code && code !== NDC_TIPO_CODIGO && code !== '00') ||
          /NOTA\s+DE\s+D[EÉ]BITO|FACTURA|BOLETA|RECIBO/.test(texto))
      if (esOtroTipoClaro) {
        // El usuario escaneó algo que NO es Nota de Crédito → NO se aplica como NDC (no debe restar).
        esNdcConfirmada = false
        ndcWarning = `El documento escaneado parece "${ocrData.documentType}", no una Nota de Crédito. NO se aplicó como NDC; revísalo y vuelve a cargar la nota de crédito correcta.`
        log.warn('NDC: el documento escaneado no es Nota de Crédito — no se aplica como NDC', {
          invoiceId,
          detectado: ocrData.documentType,
          code,
        })
      } else if (!esNdc) {
        // Imagen pobre: el OCR no detectó el tipo → red de seguridad, forzamos Nota de Crédito.
        log.warn('NDC: el OCR no detectó tipo 07 — forzando tipo de Nota de Crédito', {
          invoiceId,
          detectado: ocrData.documentType,
        })
        ocrData.documentType = NDC_TIPO_DOCUMENTO
        ocrData.documentTypeCode = NDC_TIPO_CODIGO
      }

      // Validación NO bloqueante: ¿el documento relacionado apunta a la factura elegida?
      if (esNdcConfirmada) {
        const match = creditNoteMatchesInvoice(ocrData.docRelacionado, creditNoteTarget.serieNumero)
        if (match.hasRelated && !match.matches) {
          ndcWarning =
            `La nota de crédito menciona el documento ${match.relatedSerie}, ` +
            `pero se aplicó a ${creditNoteTarget.serieNumero || 'la factura elegida'}. Verifica que sea correcto.`
          log.warn('NDC: docRelacionado no coincide con la factura destino', {
            invoiceId,
            docRelacionado: ocrData.docRelacionado,
            relatedSerie: match.relatedSerie,
            targetSerie: creditNoteTarget.serieNumero,
          })
        }
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // VALIDACIÓN FINAL Y STATUS
    // ═══════════════════════════════════════════════════════════════════
    let qrCodeHash: string | null = null
    if (ocrData.qrCode) {
      qrCodeHash = DuplicateDetectionService.hashQrCode(ocrData.qrCode)
    }

    const camposFaltantes: string[] = []
    if (!ocrData.serieNumero) camposFaltantes.push('Número de documento')
    if (!ocrData.totalAmount) camposFaltantes.push('Monto total')
    if (!ocrData.rucEmisor) camposFaltantes.push('RUC emisor')

    let warningMessage: string | undefined
    if (camposFaltantes.length > 0) {
      warningMessage = `Campos no detectados: ${camposFaltantes.join(', ')}. Por favor revise y complete manualmente.`
      log.warn('Documento requiere revisión', { warningMessage })
    }
    // El aviso de la NDC se agrega a la observación (no bloquea el guardado).
    if (ndcWarning) {
      warningMessage = warningMessage ? `${warningMessage} ${ndcWarning}` : ndcWarning
    }

    // Primero: guardar datos OCR en DB (para que la detección de duplicados funcione correctamente)
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: 'COMPLETED',
        ocrData: ocrData,
        rawOcrResponse: rawOcrResponse,
        vendorName: ocrData.vendorName,
        invoiceNumber: ocrData.invoiceNumber,
        invoiceDate: ocrData.invoiceDate,
        totalAmount: ocrData.totalAmount,
        taxAmount: ocrData.taxAmount,
        currency: ocrData.currency,
        documentType: ocrData.documentType,
        documentTypeCode: ocrData.documentTypeCode,
        // Si el flujo era NDC pero el documento NO resultó ser Nota de Crédito, desmarcarlo (no debe restar).
        ...(creditNoteTarget && !esNdcConfirmada ? { isCreditNote: false, appliesToInvoiceId: null } : {}),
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
        resumenItems: ocrData.resumenItems || null,
        qrCode: ocrData.qrCode,
        qrCodeHash: qrCodeHash,
        observacion: warningMessage || null,
      },
    })

    // Fallback por RUC histórico: si OCR detectó RUC pero NO razón social,
    // copiar vendorName/razonSocialEmisor de otro invoice de la misma org con el mismo RUC.
    // Esto da auto-aprendizaje: una vez identificado un proveedor, los siguientes docs heredan el nombre.
    // Guarda: NUNCA copiar cuando el rucEmisor sea AZALEIA_RUC — propagaría confusión emisor/receptor.
    const AZALEIA_RUC_FB = '20374412524'
    if (ocrData.rucEmisor && !ocrData.vendorName && ocrData.rucEmisor !== AZALEIA_RUC_FB) {
      const invoiceForOrg = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: { organizationId: true },
      })
      if (invoiceForOrg) {
        const previo = await prisma.invoice.findFirst({
          where: {
            organizationId: invoiceForOrg.organizationId,
            rucEmisor: ocrData.rucEmisor,
            vendorName: { not: null },
            id: { not: invoiceId },
          },
          select: { vendorName: true, razonSocialEmisor: true, domicilioFiscalEmisor: true },
          orderBy: { createdAt: 'desc' },
        })
        if (previo?.vendorName) {
          await prisma.invoice.update({
            where: { id: invoiceId },
            data: {
              vendorName: previo.vendorName,
              razonSocialEmisor: previo.razonSocialEmisor || previo.vendorName,
              domicilioFiscalEmisor: ocrData.domicilioFiscalEmisor || previo.domicilioFiscalEmisor || null,
            },
          })
          log.info('Fallback por RUC histórico aplicado', {
            rucEmisor: ocrData.rucEmisor,
            vendorName: previo.vendorName,
          })
        }
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // VERIFICACIÓN DE DUPLICADOS (después de guardar OCR para evitar race conditions)
    // ═══════════════════════════════════════════════════════════════════
    const currentInvoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
    })

    if (currentInvoice) {
      const duplicateResult = await DuplicateDetectionService.checkDuplicate({
        qrCode: ocrData.qrCode,
        rucEmisor: ocrData.rucEmisor,
        serieNumero: ocrData.serieNumero,
        organizationId: currentInvoice.organizationId,
        excludeInvoiceId: invoiceId,
      })

      if (duplicateResult.isDuplicate && duplicateResult.duplicateInvoice) {
        log.warn('DUPLICADO DETECTADO', {
          duplicateOfId: duplicateResult.duplicateInvoice.id,
          detectionMethod: duplicateResult.detectionMethod,
          confidence: duplicateResult.confidence,
        })

        await prisma.invoice.update({
          where: { id: invoiceId },
          data: {
            isDuplicate: true,
            duplicateOfId: duplicateResult.duplicateInvoice.id,
            duplicateDetectionMethod: duplicateResult.detectionMethod || null,
          },
        })
      }
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { organization: true, user: true },
    })

    if (!invoice) return

    // ═══════════════════════════════════════════════════════════════════
    // VALIDACIÓN SUNAT
    // ═══════════════════════════════════════════════════════════════════
    if (
      !invoice.isDuplicate &&
      settings.sunatEnabled &&
      settings.sunatClientId &&
      settings.sunatClientSecret &&
      settings.sunatRuc
    ) {
      await validateWithSunat(invoice, settings, invoiceId)
    } else if (invoice.isDuplicate) {
      log.info('SUNAT - Omitiendo validación (factura duplicada)')
    }

    // ═══════════════════════════════════════════════════════════════════
    // CONSULTA RUC
    // ═══════════════════════════════════════════════════════════════════
    if (
      !invoice.isDuplicate &&
      settings.sunatEnabled &&
      settings.sunatClientId &&
      settings.sunatClientSecret &&
      settings.sunatRuc &&
      invoice.rucEmisor
    ) {
      await queryRucInfo(invoice, settings, invoiceId)
    }

    // Refrescar invoice con datos actualizados
    const updatedInvoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { organization: true, user: true },
    })

    if (!updatedInvoice) return

    // ═══════════════════════════════════════════════════════════════════
    // EXPORTAR A DESTINOS EXTERNOS
    // ═══════════════════════════════════════════════════════════════════
    await InvoiceExportPipeline.exportInvoice(updatedInvoice, settings, imageUrl)
  } catch (error) {
    log.error('OCR processing error', error)
    throw error
  }
}

/**
 * Valida el comprobante con SUNAT
 */
async function validateWithSunat(invoice: any, settings: any, invoiceId: string) {
  try {
    log.info('Validando comprobante con SUNAT (modo inteligente)...')

    const sunatService = new SunatService({
      clientId: decrypt(settings.sunatClientId),
      clientSecret: decrypt(settings.sunatClientSecret),
      rucEmpresa: settings.sunatRuc,
    })

    const datosParaSunat = SunatService.convertirDatosParaSunat({
      rucEmisor: invoice.rucEmisor ?? undefined,
      documentTypeCode: invoice.documentTypeCode ?? undefined,
      serieNumero: invoice.serieNumero ?? undefined,
      invoiceDate: invoice.invoiceDate ?? undefined,
      totalAmount: invoice.totalAmount != null ? Number(invoice.totalAmount) : undefined,
    })

    if (datosParaSunat) {
      const { resultado, intentos, variacionUsada } = await sunatService.validarComprobanteConReintentos(datosParaSunat)

      const interpretacion = SunatService.interpretarEstado(resultado.estadoCp)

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
        log.info('SUNAT - Verificación completada con variación', {
          variacion: variacionUsada,
          mensaje: interpretacion.mensaje,
          intentos,
        })
      } else {
        log.info('SUNAT - Verificación completada', { mensaje: interpretacion.mensaje, intentos })
      }
    } else {
      log.warn('SUNAT - Datos insuficientes para validar')
    }
  } catch (error) {
    log.error('SUNAT - Error en validación', error)
  }
}

/**
 * Consulta información del RUC emisor
 */
async function queryRucInfo(invoice: any, settings: any, invoiceId: string) {
  try {
    log.info('Consultando información del RUC emisor', { rucEmisor: invoice.rucEmisor })

    const sunatService = new SunatService({
      clientId: decrypt(settings.sunatClientId),
      clientSecret: decrypt(settings.sunatClientSecret),
      rucEmpresa: settings.sunatRuc,
    })

    const rucData = await sunatService.consultarRuc(invoice.rucEmisor)
    const estadoInterpretado = SunatService.interpretarEstadoRuc(rucData.descEstado)

    // Construir dirección completa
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

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        razonSocialEmisor: rucData.ddpNombre,
        vendorName: rucData.ddpNombre,
        domicilioFiscalEmisor: direccionCompleta || invoice.domicilioFiscalEmisor,
      },
    })

    log.info('RUC - Información oficial actualizada', {
      nombre: rucData.ddpNombre,
      estado: estadoInterpretado.mensaje,
    })

    if (!estadoInterpretado.activo) {
      log.warn('RUC - ALERTA: El RUC NO está activo', {
        ruc: invoice.rucEmisor,
        mensaje: estadoInterpretado.mensaje,
      })
    }
  } catch (error) {
    log.error('RUC - Error en consulta', error)
  }
}
