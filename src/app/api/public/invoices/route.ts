import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma, InvoiceStatus } from '@prisma/client'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/public/invoices')

/**
 * API PÚBLICA - Listar Facturas
 * Autenticación: API Key en header X-API-Key
 *
 * Uso:
 * GET /api/public/invoices?page=1&limit=50&status=COMPLETED
 * Headers: X-API-Key: tu-api-key-aqui
 */
export async function GET(request: NextRequest) {
  try {
    // Rate limiting por API key o IP
    const apiKeyHeader = request.headers.get('X-API-Key') || request.headers.get('x-api-key')
    const rateLimitResponse = rateLimitMiddleware(request, RATE_LIMIT_CONFIGS.api, apiKeyHeader || undefined)
    if (rateLimitResponse) return rateLimitResponse

    // Validar API Key
    const apiKey = apiKeyHeader

    if (!apiKey) {
      return NextResponse.json({ error: 'API Key requerida. Usa el header: X-API-Key' }, { status: 401 })
    }

    // Buscar API Key en la base de datos
    const validKey = await prisma.apiKey.findUnique({
      where: { key: apiKey, active: true },
    })

    if (!validKey) {
      return NextResponse.json({ error: 'API Key inválida o inactiva' }, { status: 401 })
    }

    // Verificar si la key expiró
    if (validKey.expiresAt && validKey.expiresAt < new Date()) {
      return NextResponse.json({ error: 'API Key expirada' }, { status: 401 })
    }

    // Parsear parámetros de consulta con validación
    const { searchParams } = new URL(request.url)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50))
    const status = searchParams.get('status') // COMPLETED, PROCESSING, FAILED
    const startDate = searchParams.get('startDate') // YYYY-MM-DD
    const endDate = searchParams.get('endDate') // YYYY-MM-DD

    // Construir filtros
    const where: Prisma.InvoiceWhereInput = {
      organizationId: validKey.orgId,
    }

    if (status) {
      where.status = status as InvoiceStatus
    }

    if (startDate || endDate) {
      where.createdAt = {}
      if (startDate) {
        const startDateParsed = new Date(startDate)
        if (isNaN(startDateParsed.getTime())) {
          return NextResponse.json({ error: 'startDate inválido. Formato esperado: YYYY-MM-DD' }, { status: 400 })
        }
        where.createdAt.gte = startDateParsed
      }
      if (endDate) {
        const endDateParsed = new Date(endDate + 'T23:59:59')
        if (isNaN(endDateParsed.getTime())) {
          return NextResponse.json({ error: 'endDate inválido. Formato esperado: YYYY-MM-DD' }, { status: 400 })
        }
        where.createdAt.lte = endDateParsed
      }
    }

    // Consultar facturas
    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        select: {
          id: true,
          imageUrl: true,
          imageName: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          // Datos extraídos
          documentType: true,
          documentTypeCode: true,
          vendorName: true,
          invoiceNumber: true,
          invoiceDate: true,
          totalAmount: true,
          currency: true,
          taxAmount: true,
          // Datos SUNAT
          rucEmisor: true,
          razonSocialEmisor: true,
          domicilioFiscalEmisor: true,
          rucReceptor: true,
          dniReceptor: true,
          razonSocialReceptor: true,
          serieNumero: true,
          subtotal: true,
          igvTasa: true,
          igvMonto: true,
          // Verificación SUNAT
          sunatVerified: true,
          sunatEstadoCp: true,
          sunatEstadoRuc: true,
          sunatObservaciones: true,
          sunatVerifiedAt: true,
          // Integraciones
          googleSheetsRowId: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.invoice.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: invoices,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      _meta: {
        timestamp: new Date().toISOString(),
        apiVersion: '1.0',
      },
    })
  } catch (error) {
    log.error('Public API error', error)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
