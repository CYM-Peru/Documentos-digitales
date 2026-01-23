import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { CorrelativoService } from '@/services/correlativo'
import { PlanillaEmailService } from '@/services/planilla-email'
import { parseDateLocal } from '@/lib/dates'
import { COMPANY_INFO, ROLES_VIEW_ALL } from '@/lib/constants'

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
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10))) // Máximo 100
    const skip = (page - 1) * limit

    // Determinar qué planillas mostrar según el rol
    // Roles en ROLES_VIEW_ALL ven TODAS las planillas de la organización
    // USER_L1, USER_L1_TIENDAS y USER_L2 solo ven sus propias planillas
    const canViewAll = (ROLES_VIEW_ALL as readonly string[]).includes(session.user.role)

    const whereClause: Prisma.MovilidadPlanillaWhereInput = {
      organizationId: session.user.organizationId,
    }

    // Si se pasa un userId específico Y el usuario puede ver todas, filtrar por ese userId
    if (filterUserId && canViewAll) {
      whereClause.userId = filterUserId
    } else if (!canViewAll) {
      // Si NO puede ver todas, filtrar solo sus planillas
      whereClause.userId = session.user.id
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
  } catch (error: any) {
    console.error('Get planillas movilidad error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to get planillas movilidad' },
      { status: 500 }
    )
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

    // Validar datos requeridos del trabajador
    if (!body.nombresApellidos || !body.cargo || !body.dni) {
      return NextResponse.json(
        { error: 'Datos del trabajador requeridos (nombre, cargo, DNI)' },
        { status: 400 }
      )
    }

    // Generar correlativo único (formato: "2025-001")
    // Este proceso es atómico y garantiza números únicos incluso con usuarios simultáneos
    const correlativo = await CorrelativoService.obtenerSiguienteCorrelativo()
    console.log(`📋 Correlativo asignado: ${correlativo}`)

    // Crear planilla en PostgreSQL con estado PENDIENTE_APROBACION
    const planilla = await prisma.movilidadPlanilla.create({
      data: {
        organizationId: session.user.organizationId,
        userId: session.user.id,

        // Datos de la planilla - Usar correlativo generado
        nroPlanilla: correlativo,
        razonSocial: body.razonSocial || COMPANY_INFO.movilidad.razonSocial,
        ruc: COMPANY_INFO.movilidad.ruc, // RUC fijo para planillas de movilidad
        periodo: body.periodo || null,
        fechaEmision: parseDateLocal(body.fechaEmision),

        // Datos del trabajador
        nombresApellidos: body.nombresApellidos,
        cargo: body.cargo,
        dni: body.dni,
        centroCosto: body.centroCosto || null,

        // Totales
        totalViaje: body.totalViaje || 0,
        totalDia: body.totalDia || 0,
        totalGeneral: body.totalGeneral || 0,

        // Tipo de operación
        tipoOperacion: body.tipoOperacion || null,
        nroRendicion: body.nroRendicion || null,
        nroCajaChica: body.nroCajaChica || null,

        // Imagen escaneada (si existe)
        imageUrl: body.imageUrl || null,

        // Estado inicial: PENDIENTE_APROBACION
        estadoAprobacion: 'PENDIENTE_APROBACION',

        // Crear gastos asociados
        gastos: {
          create: (body.gastos || []).map((gasto: any) => ({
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
          },
        },
      },
    })

    // 🔔 Enviar notificación por EMAIL a los aprobadores
    try {
      const emailService = new PlanillaEmailService()

      await emailService.notifyNewPlanilla({
        planillaId: planilla.id,
        nroPlanilla: correlativo,
        userName: planilla.user?.name || body.nombresApellidos || 'Usuario',
        userEmail: planilla.user?.email || undefined,
        totalAmount: body.totalGeneral || 0,
        gastoCount: planilla.gastos.length,
        createdAt: planilla.createdAt
      })

      console.log(`✅ Notificación por email enviada a aprobadores`)
    } catch (notifyError: any) {
      // No fallar si la notificación falla, solo loguear
      console.error('⚠️ Error enviando notificación por email:', notifyError.message)
    }

    return NextResponse.json({
      success: true,
      message: `Planilla ${correlativo} guardada exitosamente. Pendiente de aprobación.`,
      planilla,
      correlativo,
      gastosCreados: planilla.gastos.length,
    })
  } catch (error: any) {
    console.error('Post planilla movilidad error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to save planilla movilidad' },
      { status: 500 }
    )
  }
}
