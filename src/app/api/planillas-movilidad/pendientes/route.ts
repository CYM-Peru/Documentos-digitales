import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { resolveSedeScope, sedeWhereFragment, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/planillas-movilidad/pendientes')

const toNumber = (value: unknown) => Number(value || 0)

/**
 * GET /api/planillas-movilidad/pendientes
 * Obtiene todas las planillas de movilidad de la organización
 * Solo accesible por usuarios con rol VERIFICADOR, SUPER_ADMIN, etc.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verificar que el usuario tiene permisos para ver planillas
    const allowedRoles = [
      'VERIFICADOR',
      'SUPER_ADMIN',
      'ORG_ADMIN',
      'ADMIN',
      'SUPERVISOR',
      'SUPERVISOR_TIENDAS',
      'STAFF',
      'APROBADOR',
    ]
    if (!allowedRoles.includes(session.user.role)) {
      return NextResponse.json({ error: 'No tienes permisos para ver esta información' }, { status: 403 })
    }

    // Segregación por sede + pestaña opcional (?sedeId)
    const { searchParams } = new URL(request.url)
    const requestedSedeId = searchParams.get('sedeId')
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

    // Obtener las planillas visibles para este usuario según su sede
    const planillas = await prisma.movilidadPlanilla.findMany({
      where: {
        organizationId: session.user.organizationId,
        ...sedeWhereFragment(scope, { requestedSedeId }),
      },
      include: {
        gastos: {
          orderBy: {
            fechaGasto: 'asc',
          },
        },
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
      orderBy: [
        {
          estadoAprobacion: 'asc', // Pendientes primero
        },
        {
          createdAt: 'desc',
        },
      ],
    })

    const normalizedPlanillas = planillas.map((planilla) => ({
      ...planilla,
      totalViaje: toNumber(planilla.totalViaje),
      totalDia: toNumber(planilla.totalDia),
      totalGeneral: toNumber(planilla.totalGeneral),
      // ¿Este usuario puede APROBAR esta planilla? (su sede, o aprobador global). Las de sedes de
      // solo-lectura (ej. Amanda viendo Chilca) llegan con canApprove=false → botón oculto en UI.
      canApprove: canApproveSede(scope, planilla.user?.sedeId ?? null),
      gastos: planilla.gastos.map((gasto) => ({
        ...gasto,
        montoViaje: toNumber(gasto.montoViaje),
        montoDia: toNumber(gasto.montoDia),
      })),
    }))

    return NextResponse.json({
      success: true,
      planillas: normalizedPlanillas,
      total: normalizedPlanillas.length,
      pendientes: normalizedPlanillas.filter((p) => p.estadoAprobacion === 'PENDIENTE_APROBACION').length,
      aprobadas: normalizedPlanillas.filter((p) => p.estadoAprobacion === 'APROBADA').length,
      rechazadas: normalizedPlanillas.filter((p) => p.estadoAprobacion === 'RECHAZADA').length,
    })
  } catch (error) {
    log.error('Get planillas pendientes error', error)
    return NextResponse.json({ error: 'Error al obtener planillas pendientes' }, { status: 500 })
  }
}
