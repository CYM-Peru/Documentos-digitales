import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { CorrelativoService } from '@/services/correlativo'
import { NotificationDispatcher } from '@/services/notification-dispatcher'
import { parseDateLocal } from '@/lib/dates'
import { COMPANY_INFO, MOVILIDAD_CONFIG } from '@/lib/constants'
import { validateBody, planillaMovilidadCreateSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { resolveSedeScope, sedeWhereFragment } from '@/lib/sede-scope'

const log = createLogger('api/planillas-movilidad')

/**
 * GET /api/planillas-movilidad - Obtiene las planillas de movilidad del usuario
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
    const requestedSedeId = searchParams.get('sedeId') // Pestaña de sede
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10))) // Máximo 100
    const skip = (page - 1) * limit

    // Segregación por sede (Arica/Chilca/tiendas). APROBADOR queda acotado a su sede + sedes
    // de solo-lectura; HQ ve todo; el resto solo lo suyo. Ver src/lib/sede-scope.ts.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

    const whereClause: Prisma.MovilidadPlanillaWhereInput = {
      organizationId: session.user.organizationId,
      ...sedeWhereFragment(scope, { requestedSedeId }),
    }

    // El filtro admin por usuario específico solo aplica a quien ve toda la organización.
    if (filterUserId && scope.viewMode === 'all') {
      whereClause.userId = filterUserId
    }

    // Obtener planillas con paginación
    const [planillas, total] = await Promise.all([
      prisma.movilidadPlanilla.findMany({
        where: whereClause,
        include: {
          gastos: true,
          user: {
            select: {
              name: true,
              email: true,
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
      prisma.movilidadPlanilla.count({ where: whereClause }),
    ])

    return NextResponse.json({
      success: true,
      planillas,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: skip + planillas.length < total,
      },
    })
  } catch (error) {
    return ApiError.handle(error, 'planillas-movilidad', 'Error al obtener planillas de movilidad')
  }
}

/**
 * POST /api/planillas-movilidad - Crea una nueva planilla de movilidad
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

    const validation = validateBody(planillaMovilidadCreateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { gastos, totalGeneral, totalViaje, totalDia, nombresApellidos, ...restData } = validation.data

    // Límite diario de movilidad (S/ 45.20 sugerido por día) — SOLO AVISO, no bloqueante.
    // Christian 2026-06-22: dejó de ser restrictivo. Se registra el aviso pero la planilla se crea igual.
    if (gastos && gastos.length > 0) {
      const totalesPorDia: Record<string, number> = {}

      for (const gasto of gastos) {
        if (gasto.fechaGasto && gasto.montoViaje) {
          const fecha = gasto.fechaGasto.split('T')[0] // Normalizar fecha
          totalesPorDia[fecha] = (totalesPorDia[fecha] || 0) + (gasto.montoViaje || 0)
        }
      }

      const diasExcedidos = Object.entries(totalesPorDia)
        .filter(([, total]) => total > MOVILIDAD_CONFIG.maxMontoDiario)
        .map(([fecha, total]) => ({ fecha, total }))

      if (diasExcedidos.length > 0) {
        const detalles = diasExcedidos.map((d) => `${d.fecha}: S/ ${d.total.toFixed(2)}`).join(', ')
        log.info(
          `Planilla movilidad sobre el límite sugerido (S/ ${MOVILIDAD_CONFIG.maxMontoDiario.toFixed(2)}/día) — solo aviso, se permite. Días: ${detalles}`
        )
      }
    }

    // Generar correlativo único (formato: "2025-001")
    // Este proceso es atómico y garantiza números únicos incluso con usuarios simultáneos
    const correlativo = await CorrelativoService.obtenerSiguienteCorrelativo()
    log.info(`Correlativo asignado: ${correlativo}`)

    // Crear planilla en PostgreSQL con estado PENDIENTE_APROBACION
    const planilla = await prisma.movilidadPlanilla.create({
      data: {
        organizationId: session.user.organizationId,
        userId: session.user.id,

        // Datos de la planilla - Usar correlativo generado
        nroPlanilla: correlativo,
        razonSocial: validation.data.razonSocial || COMPANY_INFO.movilidad.razonSocial,
        ruc: COMPANY_INFO.movilidad.ruc, // RUC fijo para planillas de movilidad
        periodo: validation.data.periodo || null,
        fechaEmision: parseDateLocal(validation.data.fechaEmision),

        // Datos del trabajador
        nombresApellidos: validation.data.nombresApellidos,
        cargo: validation.data.cargo,
        dni: validation.data.dni,
        centroCosto: validation.data.centroCosto || null,

        // Totales
        totalViaje: validation.data.totalViaje || 0,
        totalDia: validation.data.totalDia || 0,
        totalGeneral: validation.data.totalGeneral || 0,

        // Tipo de operación
        tipoOperacion: validation.data.tipoOperacion || null,
        nroRendicion: validation.data.nroRendicion || null,
        nroCajaChica: validation.data.nroCajaChica || null,

        // Imagen escaneada (si existe)
        imageUrl: validation.data.imageUrl || null,

        // Estado inicial: PENDIENTE_APROBACION
        estadoAprobacion: 'PENDIENTE_APROBACION',

        // Crear gastos asociados
        gastos: {
          create: (validation.data.gastos || []).map((gasto) => ({
            dia: gasto.dia || null,
            mes: gasto.mes || null,
            anio: gasto.anio || null,
            fechaGasto: parseDateLocal(gasto.fechaGasto),
            motivo: gasto.motivo || null,
            origen: gasto.origen || null,
            destino: gasto.destino || null,
            montoViaje: gasto.montoViaje || 0,
            montoDia: gasto.montoDia || 0,
          })),
        },
      },
      include: {
        gastos: true,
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
    NotificationDispatcher.notifyNewPlanilla({
      planillaId: planilla.id,
      nroPlanilla: correlativo,
      userName: planilla.user?.name || validation.data.nombresApellidos || 'Usuario',
      userEmail: planilla.user?.email || undefined,
      totalAmount: validation.data.totalGeneral || 0,
      gastoCount: planilla.gastos.length,
      createdAt: planilla.createdAt,
      sedeId: planilla.user?.sedeId,
      items: planilla.gastos.map((g) => ({
        motivo: g.motivo,
        origen: g.origen,
        destino: g.destino,
        montoViaje: Number(g.montoViaje),
      })),
    })

    return NextResponse.json({
      success: true,
      message: `Planilla ${correlativo} guardada exitosamente. Pendiente de aprobación.`,
      planilla,
      correlativo,
      gastosCreados: planilla.gastos.length,
    })
  } catch (error) {
    return ApiError.handle(error, 'planillas-movilidad', 'Error al guardar planilla de movilidad')
  }
}
