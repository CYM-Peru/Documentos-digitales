import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { GeminiService } from '@/services/gemini'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { existsSync } from 'fs'
import sharp from 'sharp'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/gastos-reparables/ocr')

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

/**
 * POST /api/gastos-reparables/ocr
 * Procesa una imagen de planilla de gastos reparables con OCR (Gemini Vision)
 * Retorna los datos extraídos para poblar el formulario
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Rate limiting - OCR consume API externa costosa
    const rateLimitResponse = rateLimitMiddleware(request, RATE_LIMIT_CONFIGS.ocr, session.user.id)
    if (rateLimitResponse) return rateLimitResponse

    const formData = await request.formData()
    const file = formData.get('file') as File

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Validar tamaño
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'El archivo excede el tamaño máximo de 10MB' }, { status: 400 })
    }

    // Validar tipo MIME
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return NextResponse.json({ error: 'Tipo de archivo no permitido. Use JPEG, PNG o WebP.' }, { status: 400 })
    }

    log.info(`[GASTO REPARABLE OCR] Procesando imagen: ${file.name} (${(file.size / 1024).toFixed(0)}KB)`)

    // Obtener configuración de la organización
    const settings = await prisma.organizationSettings.findUnique({
      where: { organizationId: session.user.organizationId },
    })

    if (!settings?.geminiApiKey) {
      return NextResponse.json({ error: 'Gemini API no configurada. Contacta al administrador.' }, { status: 400 })
    }

    // Procesar imagen
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    // Optimizar imagen para OCR
    let processedBuffer: Buffer
    try {
      const image = sharp(buffer)
      const metadata = await image.metadata()

      // Validar dimensiones mínimas para OCR
      if (metadata.width && metadata.height && (metadata.width < 100 || metadata.height < 100)) {
        return NextResponse.json({ error: 'La imagen es demasiado pequeña. Mínimo 100x100 píxeles.' }, { status: 400 })
      }

      // Redimensionar si es muy grande (mantener buena calidad para OCR)
      if (metadata.width && metadata.width > 3000) {
        processedBuffer = await sharp(buffer)
          .resize(3000, 4000, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 90 })
          .toBuffer()
      } else {
        processedBuffer = await sharp(buffer).jpeg({ quality: 90 }).toBuffer()
      }

      log.info(`Imagen procesada: ${(processedBuffer.length / 1024).toFixed(0)}KB`)
    } catch (error) {
      log.error('Error procesando imagen', error)
      processedBuffer = buffer
    }

    // Guardar imagen temporalmente
    const uploadDir = join('/opt/invoice-system/data/uploads', session.user.organizationId, 'gastos-reparables')
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true })
    }

    const timestamp = Date.now()
    const fileName = `${timestamp}-gasto-reparable.jpg`
    const filePath = join(uploadDir, fileName)
    await writeFile(filePath, processedBuffer)
    const imageUrl = `/api/uploads/${session.user.organizationId}/gastos-reparables/${fileName}`

    log.info(`Imagen guardada: ${imageUrl}`)

    // Procesar con Gemini Vision
    const geminiService = new GeminiService({
      apiKey: decrypt(settings.geminiApiKey),
      model: settings.geminiModel || 'gemini-2.0-flash-exp',
    })

    log.info('Enviando a Gemini Vision...')
    const extractedData = await geminiService.analyzePlanillaGastoReparable(processedBuffer)

    log.info('Datos extraídos', {
      nombresApellidos: extractedData.nombresApellidos,
      itemsCount: extractedData.items?.length || 0,
      totalGeneral: extractedData.totalGeneral,
    })

    return NextResponse.json({
      success: true,
      message: 'Planilla procesada correctamente',
      imageUrl,
      data: extractedData,
    })
  } catch (error) {
    log.error('Gasto Reparable OCR error', error)
    return NextResponse.json({ error: 'Error procesando la planilla' }, { status: 500 })
  }
}
