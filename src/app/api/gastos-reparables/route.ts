import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { GastoReparableCorrelativoService } from '@/services/gasto-reparable-correlativo'
import { NotificationDispatcher } from '@/services/notification-dispatcher'
import { parseDateLocal } from '@/lib/dates'
import { COMPANY_INFO } from '@/lib/constants'
import { validateBody, gastoReparableCreateSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { resolveSedeScope, sedeWhereFragment, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/gastos-reparables')

/**
 * GET /api/gastos-reparables - Obtiene las planillas de gastos reparables del usuario
 * Soporta filtro por userId para ver documentos de una tienda específica
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Obtener parámetros de filtro y paginación
    const { searchParams } = new URL(request.url)
    const filterUserId = searchParams.get('userId')
    const requestedSedeId = searchParams.get('sedeId') // Pestaña de sede (Arica/Chilca/…)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10))) // Máximo 100
    const skip = (page - 1) * limit

    // Segregación por sede (Arica/Chilca/tiendas). Ver src/lib/sede-scope.ts.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

    const whereClause: Prisma.GastoReparablePlanillaWhereInput = {
      organizationId: session.user.organizationId,
      ...sedeWhereFragment(scope, { requestedSedeId }),
    }

    // El filtro admin por usuario específico solo aplica a quien ve toda la organización.
    if (filterUserId && scope.viewMode === 'all') {
      whereClause.userId = filterUserId
    }

    // Obtener planillas con paginación
    const [planillas, total] = await Promise.all([
      prisma.gastoReparablePlanilla.findMany({
        where: whereClause,
        include: {
          items: true,
          user: {
            select: {
              name: true,
              email: true,
              sedeId: true,
              sede: { select: { id: true, nombre: true, codLocal: true } },
            },
          },
          aprobadoPor: {
            select: {
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),
      prisma.gastoReparablePlanilla.count({ where: whereClause }),
    ])

    return NextResponse.json({
      success: true,
      planillas: planillas.map((p) => ({ ...p, canApprove: canApproveSede(scope, p.user?.sedeId ?? null) })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: skip + planillas.length < total,
      },
    })
  } catch (error) {
    return ApiError.handle(error, 'gastos-reparables', 'Error al obtener gastos reparables')
  }
}

/**
 * POST /api/gastos-reparables - Crea una nueva planilla de gastos reparables
 * Guarda en PostgreSQL con estado PENDIENTE_APROBACION
 * Solo va a SQL Server después de que un APROBADOR la apruebe
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    const validation = validateBody(gastoReparableCreateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    // Generar correlativo único (formato: "100001", "100002", etc.)
    // Este proceso es atómico y garantiza números únicos incluso con usuarios simultáneos
    const correlativo = await GastoReparableCorrelativoService.obtenerSiguienteCorrelativo()
    log.info(`Correlativo asignado: ${correlativo}`)

    // Crear planilla en PostgreSQL con estado PENDIENTE_APROBACION
    const planilla = await prisma.gastoReparablePlanilla.create({
      data: {
        organizationId: session.user.organizationId,
        userId: session.user.id,

        // Datos de la planilla - Usar correlativo generado
        nroPlanilla: correlativo,
        razonSocial: validation.data.razonSocial || COMPANY_INFO.gastoReparable.razonSocial,
        ruc: validation.data.ruc || COMPANY_INFO.gastoReparable.ruc,
        periodo: validation.data.periodo || null,
        fechaEmision: parseDateLocal(validation.data.fechaEmision),

        // Datos del trabajador
        nombresApellidos: validation.data.nombresApellidos,
        cargo: validation.data.cargo,
        dni: validation.data.dni,
        centroCosto: validation.data.centroCosto || null,

        // Total
        totalGeneral: validation.data.totalGeneral || 0,

        // Tipo de operación
        tipoOperacion: validation.data.tipoOperacion || null,
        nroRendicion: validation.data.nroRendicion || null,
        nroCajaChica: validation.data.nroCajaChica || null,

        // Imagen escaneada (si existe)
        imageUrl: validation.data.imageUrl || null,

        // Estado inicial: PENDIENTE_APROBACION
        estadoAprobacion: 'PENDIENTE_APROBACION',

        // Crear items asociados
        items: {
          create: (validation.data.items || []).map((item) => ({
            dia: item.dia || null,
            mes: item.mes || null,
            anio: item.anio || null,
            fechaGasto: parseDateLocal(item.fechaGasto),
            tipoDoc: item.tipoDoc || null,
            concepto: item.concepto || null,
            tipoGasto: item.tipoGasto || null,
            importe: item.importe || 0,
          })),
        },
      },
      include: {
        items: true,
        user: {
          select: {
            name: true,
            email: true,
            sedeId: true,
          },
        },
      },
    })

    // Notificar a aprobadores (email + WhatsApp en paralelo)
    NotificationDispatcher.notifyNewGastoReparable({
      planillaId: planilla.id,
      nroPlanilla: correlativo,
      userName: planilla.user?.name || validation.data.nombresApellidos || 'Usuario',
      userEmail: planilla.user?.email || undefined,
      totalAmount: validation.data.totalGeneral || 0,
      itemCount: planilla.items.length,
      createdAt: planilla.createdAt,
      sedeId: planilla.user?.sedeId,
      items: planilla.items.map((i) => ({
        concepto: i.concepto,
        tipoGasto: i.tipoGasto,
        importe: Number(i.importe),
      })),
    })

    return NextResponse.json({
      success: true,
      message: `Planilla ${correlativo} guardada exitosamente. Pendiente de aprobación.`,
      planilla,
      correlativo,
      itemsCreados: planilla.items.length,
    })
  } catch (error) {
    return ApiError.handle(error, 'gastos-reparables', 'Error al guardar gasto reparable')
  }
}
