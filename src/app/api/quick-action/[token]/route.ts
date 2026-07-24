import { NextRequest, NextResponse } from 'next/server'
import { validateQuickActionToken, markTokenUsed } from '@/lib/quick-action-tokens'
import { PlanillaApprovalService } from '@/services/planilla-approval'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { z } from 'zod'

const log = createLogger('api/quick-action')

const quickActionSchema = z.object({
  comentarios: z.string().nullish(),
  camposConError: z.array(z.string()).nullish(),
})

/**
 * GET /api/quick-action/[token]
 * Obtiene información de la planilla asociada al token (para renderizar en la página)
 */
export async function GET(_request: NextRequest, { params }: { params: { token: string } }) {
  try {
    const result = await validateQuickActionToken(params.token)

    if (!result.valid || !result.data) {
      return NextResponse.json({ error: result.error || 'Token inválido' }, { status: 400 })
    }

    const { planillaId, planillaType, action, approverId } = result.data

    // Obtener datos del aprobador (incluyendo org para verificación)
    const approver = await prisma.user.findUnique({
      where: { id: approverId },
      select: { name: true, email: true, organizationId: true },
    })

    // Obtener datos de la planilla según tipo
    if (planillaType === 'MOVILIDAD') {
      const planilla = await prisma.movilidadPlanilla.findUnique({
        where: { id: planillaId },
        include: {
          gastos: true,
          user: { select: { name: true, email: true } },
        },
      })

      if (!planilla) {
        return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
      }

      // Verificar que la planilla pertenece a la misma organización del aprobador
      if (approver?.organizationId && planilla.organizationId !== approver.organizationId) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
      }

      return NextResponse.json({
        planillaType,
        action,
        approverName: approver?.name || approver?.email || 'Aprobador',
        planilla: {
          id: planilla.id,
          nroPlanilla: planilla.nroPlanilla,
          nombresApellidos: planilla.nombresApellidos,
          cargo: planilla.cargo,
          dni: planilla.dni,
          totalGeneral: Number(planilla.totalGeneral),
          estadoAprobacion: planilla.estadoAprobacion,
          periodo: planilla.periodo,
          gastos: planilla.gastos.map((g) => ({
            motivo: g.motivo,
            origen: g.origen,
            destino: g.destino,
            montoViaje: Number(g.montoViaje),
          })),
          userName: planilla.user.name || planilla.user.email,
        },
      })
    } else {
      const planilla = await prisma.gastoReparablePlanilla.findUnique({
        where: { id: planillaId },
        include: {
          items: true,
          user: { select: { name: true, email: true } },
        },
      })

      if (!planilla) {
        return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
      }

      // Verificar que la planilla pertenece a la misma organización del aprobador
      if (approver?.organizationId && planilla.organizationId !== approver.organizationId) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
      }

      return NextResponse.json({
        planillaType,
        action,
        approverName: approver?.name || approver?.email || 'Aprobador',
        planilla: {
          id: planilla.id,
          nroPlanilla: planilla.nroPlanilla,
          nombresApellidos: planilla.nombresApellidos,
          cargo: planilla.cargo,
          dni: planilla.dni,
          totalGeneral: Number(planilla.totalGeneral),
          estadoAprobacion: planilla.estadoAprobacion,
          periodo: planilla.periodo,
          items: planilla.items.map((i) => ({
            concepto: i.concepto,
            tipoGasto: i.tipoGasto,
            importe: Number(i.importe),
          })),
          userName: planilla.user.name || planilla.user.email,
        },
      })
    }
  } catch (error) {
    log.error('Error en GET quick-action', error)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}

/**
 * POST /api/quick-action/[token]
 * Ejecuta la acción (aprobar o rechazar) usando el token
 */
export async function POST(request: NextRequest, { params }: { params: { token: string } }) {
  try {
    const result = await validateQuickActionToken(params.token)

    if (!result.valid || !result.data) {
      return NextResponse.json({ error: result.error || 'Token inválido' }, { status: 400 })
    }

    const { planillaId, planillaType, action, approverId } = result.data

    // Verificar que el aprobador existe y tiene permisos
    const approver = await prisma.user.findUnique({
      where: { id: approverId },
      select: { id: true, name: true, email: true, role: true, organizationId: true },
    })

    if (!approver || !['APROBADOR', 'SUPER_ADMIN'].includes(approver.role)) {
      return NextResponse.json({ error: 'Usuario no autorizado' }, { status: 403 })
    }

    const approverName = approver.name || approver.email

    // Parsear body
    let body = {}
    try {
      body = await request.json()
    } catch {
      // Body vacío es OK para aprobación
    }
    const parsed = quickActionSchema.safeParse(body)
    const comentarios = parsed.success ? (parsed.data.comentarios ?? undefined) : undefined
    const camposConError = parsed.success ? (parsed.data.camposConError ?? undefined) : undefined

    // Verificar que la planilla pertenece a la organización del aprobador
    if (approver.organizationId) {
      const planillaRecord =
        planillaType === 'MOVILIDAD'
          ? await prisma.movilidadPlanilla.findUnique({ where: { id: planillaId }, select: { organizationId: true } })
          : await prisma.gastoReparablePlanilla.findUnique({
              where: { id: planillaId },
              select: { organizationId: true },
            })

      if (!planillaRecord || planillaRecord.organizationId !== approver.organizationId) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
      }
    }

    if (planillaType === 'MOVILIDAD') {
      if (action === 'APROBAR') {
        await PlanillaApprovalService.approve(planillaId, approverId, approverName, comentarios)
      } else {
        await PlanillaApprovalService.reject(planillaId, approverId, approverName, comentarios, camposConError)
      }
    } else {
      // GASTO_REPARABLE
      if (action === 'APROBAR') {
        await prisma.gastoReparablePlanilla.update({
          where: { id: planillaId },
          data: {
            estadoAprobacion: 'APROBADA',
            aprobadoPorId: approverId,
            aprobadoEn: new Date(),
            comentariosAprobacion: comentarios || null,
          },
        })
      } else {
        await prisma.gastoReparablePlanilla.update({
          where: { id: planillaId },
          data: {
            estadoAprobacion: 'RECHAZADA',
            aprobadoPorId: approverId,
            aprobadoEn: new Date(),
            comentariosAprobacion: comentarios || null,
            camposConError: camposConError && camposConError.length > 0 ? camposConError : undefined,
          },
        })
      }
    }

    // Marcar token como usado
    await markTokenUsed(params.token)

    log.info('Acción rápida ejecutada', { planillaId, planillaType, action, approverId })

    return NextResponse.json({
      success: true,
      message: action === 'APROBAR' ? 'Planilla aprobada correctamente' : 'Planilla rechazada correctamente',
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Error desconocido'
    log.error('Error en POST quick-action', error)

    if (msg.includes('ya fue')) {
      return NextResponse.json({ error: msg }, { status: 400 })
    }

    return NextResponse.json({ error: 'Error al procesar la acción' }, { status: 500 })
  }
}
