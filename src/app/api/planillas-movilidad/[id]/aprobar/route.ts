import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { NotificationDispatcher } from '@/services/notification-dispatcher'
import { PlanillaApprovalService } from '@/services/planilla-approval'
import { PlanillaSqlSync } from '@/services/planilla-sql-sync'
import { validateBody, planillaApprovalSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { resolveSedeScope, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/planillas-movilidad/[id]/aprobar')

/**
 * POST /api/planillas-movilidad/[id]/aprobar
 * Aprueba o rechaza una planilla de movilidad
 * Solo usuarios con rol APROBADOR o SUPER_ADMIN pueden usar este endpoint
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verificar que el usuario tiene rol de aprobación
    // VERIFICADOR habilitado 2026-06-01 (Jorge Robles / Chilca) — coherente con ROLES_CAN_APPROVE
    const canApprove = ['APROBADOR', 'SUPER_ADMIN', 'VERIFICADOR'].includes(session.user.role)
    if (!canApprove) {
      return NextResponse.json(
        { error: 'No tienes permisos para aprobar planillas. Solo el rol APROBADOR puede hacerlo.' },
        { status: 403 }
      )
    }

    const { id } = params
    const body = await request.json()

    const validation = validateBody(planillaApprovalSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { accion } = validation.data // accion: 'APROBAR' | 'RECHAZAR'
    const comentarios = validation.data.comentarios ?? undefined
    const camposConError = validation.data.camposConError ?? undefined
    const nroCajaChica = validation.data.nroCajaChica ?? undefined

    // Buscar la planilla
    const planilla = await prisma.movilidadPlanilla.findUnique({
      where: { id },
      include: {
        gastos: true,
        user: {
          select: {
            name: true,
            email: true,
            sedeId: true,
            sede: {
              select: {
                id: true,
                codLocal: true,
                nombre: true,
              },
            },
          },
        },
      },
    })

    if (!planilla) {
      return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
    }

    // Verificar que pertenece a la organización del aprobador
    if (planilla.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'No tiene permisos para aprobar esta planilla' }, { status: 403 })
    }

    // Candado por SEDE: un APROBADOR solo aprueba en su propia sede. Las sedes de solo-lectura
    // (ej. Amanda/Nathalia viendo Chilca) se ven pero NO se aprueban. SUPER_ADMIN/VERIFICADOR: todo.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })
    if (!canApproveSede(scope, planilla.user?.sedeId ?? null)) {
      return NextResponse.json(
        {
          error: `No puedes aprobar planillas de la sede ${planilla.user?.sede?.nombre ?? 'de otra sede'}. Solo puedes aprobar en tu sede.`,
        },
        { status: 403 }
      )
    }

    // Verificar que está en estado pendiente
    if (planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
      return NextResponse.json({ error: `Planilla ya fue ${planilla.estadoAprobacion.toLowerCase()}` }, { status: 400 })
    }

    // ═══════════════════════════════════════════════════════════════════
    // RECHAZAR PLANILLA
    // ═══════════════════════════════════════════════════════════════════
    if (accion === 'RECHAZAR') {
      try {
        const planillaRechazada = await PlanillaApprovalService.reject(
          id,
          session.user.id,
          session.user.name || session.user.email,
          comentarios,
          camposConError
        )

        // Notificar (email + WhatsApp en paralelo)
        NotificationDispatcher.notifyPlanillaRejected(
          buildNotifyData(planillaRechazada),
          session.user.name || session.user.email,
          comentarios
        )

        return NextResponse.json({
          success: true,
          message: 'Planilla rechazada correctamente',
          planilla: planillaRechazada,
        })
      } catch (error) {
        return ApiError.handle(error, 'planillas-movilidad/aprobar', 'Error rechazando planilla')
      }
    }

    // ═══════════════════════════════════════════════════════════════════
    // APROBAR PLANILLA
    // ═══════════════════════════════════════════════════════════════════
    try {
      const planillaAprobada = await PlanillaApprovalService.approve(
        id,
        session.user.id,
        session.user.name || session.user.email,
        comentarios
      )

      // Obtener configuración de SQL Server
      const settings = await prisma.organizationSettings.findFirst({
        where: {
          organizationId: session.user.organizationId,
          sqlServerEnabled: true,
        },
      })

      let sqlServerSaved = false
      let sqlServerError = null

      // Sincronizar con SQL Server
      if (settings?.sqlServerHost) {
        try {
          const userCodLocal = planillaAprobada.user.sede?.codLocal || undefined
          log.info('CodLocal de sede del usuario', {
            codLocal: userCodLocal,
            sede: planillaAprobada.user.sede?.nombre || 'Sin sede',
          })

          await PlanillaSqlSync.syncApprovedPlanilla(planillaAprobada, settings, userCodLocal, nroCajaChica)
          sqlServerSaved = true
        } catch (sqlError) {
          log.error('Error al sincronizar con SQL Server', sqlError)
          sqlServerError = 'Error al sincronizar con SQL Server'
          // No fallar la aprobación si SQL Server falla
        }
      }

      // Notificar (email + WhatsApp en paralelo)
      NotificationDispatcher.notifyPlanillaApproved(
        buildNotifyData(planillaAprobada),
        session.user.name || session.user.email
      )

      return NextResponse.json({
        success: true,
        message: 'Planilla aprobada correctamente',
        planilla: planillaAprobada,
        sqlServerSaved,
        sqlServerError,
      })
    } catch (error) {
      return ApiError.handle(error, 'planillas-movilidad/aprobar', 'Error aprobando planilla')
    }
  } catch (error) {
    return ApiError.handle(error, 'planillas-movilidad/aprobar', 'Error al procesar la planilla')
  }
}

/**
 * Construye los datos de notificación a partir de una planilla con relaciones
 */
function buildNotifyData(planilla: any) {
  return {
    planillaId: planilla.id,
    nroPlanilla: planilla.nroPlanilla || '',
    userName: planilla.user.name || 'Usuario',
    userEmail: planilla.user.email || undefined,
    userPhone: planilla.user.phone || undefined,
    userId: planilla.userId,
    totalAmount: planilla.totalGeneral,
    gastoCount: planilla.gastos.length,
    createdAt: planilla.createdAt,
    items: planilla.gastos.map(
      (g: { motivo: string | null; origen: string | null; destino: string | null; montoViaje: number }) => ({
        motivo: g.motivo,
        origen: g.origen,
        destino: g.destino,
        montoViaje: g.montoViaje,
      })
    ),
  }
}
