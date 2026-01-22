import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { validateOrigin, CSRF_ERROR_RESPONSE } from '@/lib/csrf'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'
import { logBulk } from '@/services/audit'

type BulkAction = 'APROBAR' | 'RECHAZAR' | 'DELETE'

interface BulkActionRequest {
  planillaIds: string[]
  action: BulkAction
  comentarios?: string
}

// Límite máximo de items por operación bulk
const MAX_BULK_SIZE = 100

export async function POST(request: NextRequest) {
  try {
    // Validación CSRF
    if (!validateOrigin(request)) {
      return NextResponse.json(CSRF_ERROR_RESPONSE, { status: 403 })
    }

    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verificar que el usuario tiene permisos
    const allowedRoles = ['VERIFICADOR', 'SUPER_ADMIN', 'ORG_ADMIN', 'STAFF', 'APROBADOR']
    if (!allowedRoles.includes(session.user.role)) {
      return NextResponse.json(
        { error: 'No tienes permisos para realizar acciones masivas' },
        { status: 403 }
      )
    }

    // Rate limiting para operaciones bulk
    const rateLimitResponse = rateLimitMiddleware(request, RATE_LIMIT_CONFIGS.bulkActions, session.user.id)
    if (rateLimitResponse) return rateLimitResponse

    const body: BulkActionRequest = await request.json()
    const { planillaIds, action, comentarios } = body

    if (!planillaIds || !Array.isArray(planillaIds) || planillaIds.length === 0) {
      return NextResponse.json(
        { error: 'Se requiere al menos una planilla' },
        { status: 400 }
      )
    }

    // Límite de seguridad para operaciones bulk (previene DoS)
    if (planillaIds.length > MAX_BULK_SIZE) {
      return NextResponse.json(
        { error: `Máximo ${MAX_BULK_SIZE} planillas por operación` },
        { status: 400 }
      )
    }

    if (!action) {
      return NextResponse.json(
        { error: 'Se requiere una acción' },
        { status: 400 }
      )
    }

    // Verificar que todas las planillas pertenecen a la organización
    const planillas = await prisma.gastoReparablePlanilla.findMany({
      where: {
        id: { in: planillaIds },
        organizationId: session.user.organizationId,
      },
      include: {
        items: true,
        user: {
          select: { name: true, email: true },
        },
      },
    })

    if (planillas.length !== planillaIds.length) {
      return NextResponse.json(
        { error: 'Algunas planillas no existen o no pertenecen a tu organización' },
        { status: 400 }
      )
    }

    let result = { affected: 0, message: '', errors: [] as string[] }

    switch (action) {
      case 'APROBAR': {
        // Solo aprobar las que están pendientes
        const pendientes = planillas.filter(p => p.estadoAprobacion === 'PENDIENTE_APROBACION')

        if (pendientes.length === 0) {
          return NextResponse.json(
            { error: 'No hay gastos reparables pendientes para aprobar' },
            { status: 400 }
          )
        }

        for (const planilla of pendientes) {
          try {
            // Actualizar en PostgreSQL
            await prisma.gastoReparablePlanilla.update({
              where: { id: planilla.id },
              data: {
                estadoAprobacion: 'APROBADA',
                aprobadoPorId: session.user.id,
                aprobadoEn: new Date(),
                comentariosAprobacion: comentarios || null,
              },
            })

            result.affected++
          } catch (err: any) {
            result.errors.push(`Error aprobando ${planilla.nroPlanilla}: ${err.message}`)
          }
        }

        result.message = `${result.affected} gasto${result.affected > 1 ? 's' : ''} reparable${result.affected > 1 ? 's' : ''} aprobado${result.affected > 1 ? 's' : ''}`
        break
      }

      case 'RECHAZAR': {
        // Solo rechazar las que están pendientes
        const pendientes = planillas.filter(p => p.estadoAprobacion === 'PENDIENTE_APROBACION')

        if (pendientes.length === 0) {
          return NextResponse.json(
            { error: 'No hay gastos reparables pendientes para rechazar' },
            { status: 400 }
          )
        }

        const updateResult = await prisma.gastoReparablePlanilla.updateMany({
          where: {
            id: { in: pendientes.map(p => p.id) },
            organizationId: session.user.organizationId,
          },
          data: {
            estadoAprobacion: 'RECHAZADA',
            aprobadoPorId: session.user.id,
            aprobadoEn: new Date(),
            comentariosAprobacion: comentarios || 'Rechazado en acción masiva',
          },
        })

        result = {
          affected: updateResult.count,
          message: `${updateResult.count} gasto${updateResult.count > 1 ? 's' : ''} reparable${updateResult.count > 1 ? 's' : ''} rechazado${updateResult.count > 1 ? 's' : ''}`,
          errors: [],
        }
        break
      }

      case 'DELETE': {
        // SUPER_ADMIN, STAFF y APROBADOR pueden eliminar
        if (!['SUPER_ADMIN', 'STAFF', 'APROBADOR'].includes(session.user.role)) {
          return NextResponse.json(
            { error: 'No tienes permisos para eliminar gastos reparables' },
            { status: 403 }
          )
        }

        const deleteResult = await prisma.gastoReparablePlanilla.deleteMany({
          where: {
            id: { in: planillaIds },
            organizationId: session.user.organizationId,
          },
        })

        result = {
          affected: deleteResult.count,
          message: `${deleteResult.count} gasto${deleteResult.count > 1 ? 's' : ''} reparable${deleteResult.count > 1 ? 's' : ''} eliminado${deleteResult.count > 1 ? 's' : ''}`,
          errors: [],
        }
        break
      }

      default:
        return NextResponse.json(
          { error: 'Acción no reconocida' },
          { status: 400 }
        )
    }

    // Registrar auditoría de la acción bulk
    const auditAction = action === 'APROBAR' ? 'GASTO_BULK_APPROVE' :
                        action === 'RECHAZAR' ? 'GASTO_BULK_REJECT' :
                        'GASTO_BULK_DELETE'
    await logBulk(
      auditAction as any,
      session,
      'GastoReparablePlanilla',
      planillaIds,
      request,
      { action, affected: result.affected, comentarios }
    )

    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error: any) {
    console.error('Bulk gastos reparables action error:', error)
    return NextResponse.json(
      { error: error.message || 'Error al realizar la acción' },
      { status: 500 }
    )
  }
}
