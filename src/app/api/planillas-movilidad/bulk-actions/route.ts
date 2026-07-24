import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { validateOrigin, CSRF_ERROR_RESPONSE } from '@/lib/csrf'
import { rateLimitMiddleware, RATE_LIMIT_CONFIGS } from '@/lib/rate-limit'
import { logBulk } from '@/services/audit'
import { validateBody, bulkActionSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { resolveSedeScope, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/planillas-movilidad/bulk-actions')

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
      return NextResponse.json({ error: 'No tienes permisos para realizar acciones masivas' }, { status: 403 })
    }

    // Rate limiting para operaciones bulk
    const rateLimitResponse = rateLimitMiddleware(request, RATE_LIMIT_CONFIGS.bulkActions, session.user.id)
    if (rateLimitResponse) return rateLimitResponse

    const body: BulkActionRequest = await request.json()

    const validation = validateBody(bulkActionSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { planillaIds, action, comentarios } = validation.data

    // Verificar que todas las planillas pertenecen a la organización
    const planillasRaw = await prisma.movilidadPlanilla.findMany({
      where: {
        id: { in: planillaIds },
        organizationId: session.user.organizationId,
      },
      include: {
        gastos: true,
        user: {
          select: { name: true, email: true, sedeId: true, sede: { select: { nombre: true } } },
        },
      },
    })

    if (planillasRaw.length !== planillaIds.length) {
      return NextResponse.json(
        { error: 'Algunas planillas no existen o no pertenecen a tu organización' },
        { status: 400 }
      )
    }

    // Candado por SEDE: en masa, un APROBADOR solo actúa sobre planillas de su sede.
    // (HQ actúa en todo). Si pidió alguna de otra sede, se rechaza para evitar acciones cruzadas.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })
    const planillas = planillasRaw.filter((p) => canApproveSede(scope, p.user?.sedeId ?? null))
    if (planillas.length !== planillasRaw.length) {
      const ajenas = planillasRaw.find((p) => !canApproveSede(scope, p.user?.sedeId ?? null))
      return NextResponse.json(
        {
          error: `Hay planillas de una sede que no puedes gestionar (${ajenas?.user?.sede?.nombre ?? 'otra sede'}). Solo puedes actuar en tu sede.`,
        },
        { status: 403 }
      )
    }

    let result = { affected: 0, message: '', errors: [] as string[] }

    switch (action) {
      case 'APROBAR': {
        // Solo aprobar las que están pendientes
        const pendientes = planillas.filter((p) => p.estadoAprobacion === 'PENDIENTE_APROBACION')

        if (pendientes.length === 0) {
          return NextResponse.json({ error: 'No hay planillas pendientes para aprobar' }, { status: 400 })
        }

        // Obtener configuración de SQL Server
        const settings = await prisma.organizationSettings.findFirst({
          where: {
            organizationId: session.user.organizationId,
            sqlServerEnabled: true,
          },
        })

        let sqlService: SqlServerService | null = null
        if (settings?.sqlServerHost) {
          try {
            sqlService = new SqlServerService({
              server: decrypt(settings.sqlServerHost),
              database: settings.sqlServerDatabase!,
              user: decrypt(settings.sqlServerUser!),
              password: decrypt(settings.sqlServerPassword!),
              port: settings.sqlServerPort || 1433,
              encrypt: settings.sqlServerEncrypt,
              trustServerCertificate: settings.sqlServerTrustCert,
            })
          } catch (err) {
            log.error('Error conectando a SQL Server', err)
          }
        }

        for (const planilla of pendientes) {
          try {
            // Actualizar en PostgreSQL
            await prisma.movilidadPlanilla.update({
              where: { id: planilla.id },
              data: {
                estadoAprobacion: 'APROBADA',
                aprobadoPorId: session.user.id,
                aprobadoEn: new Date(),
                comentariosAprobacion: comentarios || null,
              },
            })

            // Insertar en SQL Server si está configurado
            if (sqlService) {
              try {
                const sqlData = {
                  id: planilla.id,
                  nroPlanilla: planilla.nroPlanilla || undefined,
                  razonSocial: planilla.razonSocial || undefined,
                  ruc: planilla.ruc || undefined,
                  periodo: planilla.periodo || undefined,
                  fechaEmision: planilla.fechaEmision || undefined,
                  nombresApellidos: planilla.nombresApellidos || undefined,
                  cargo: planilla.cargo || undefined,
                  dni: planilla.dni || undefined,
                  centroCosto: planilla.centroCosto || undefined,
                  totalViaje: Number(planilla.totalViaje),
                  totalDia: Number(planilla.totalDia),
                  totalGeneral: Number(planilla.totalGeneral),
                  usuario: planilla.user.email || '',
                  nroRendicion: planilla.nroRendicion || undefined,
                  nroCajaChica: planilla.nroCajaChica || undefined,
                  tipoOperacion:
                    planilla.tipoOperacion === 'RENDICION'
                      ? ('RENDICION' as const)
                      : planilla.tipoOperacion === 'CAJA_CHICA'
                        ? ('CAJA_CHICA' as const)
                        : undefined,
                  gastos: planilla.gastos.map((g) => ({
                    fechaGasto: g.fechaGasto || undefined,
                    dia: g.dia || undefined,
                    mes: g.mes || undefined,
                    anio: g.anio || undefined,
                    motivo: g.motivo || undefined,
                    origen: g.origen || undefined,
                    destino: g.destino || undefined,
                    montoViaje: Number(g.montoViaje),
                    montoDia: Number(g.montoDia),
                  })),
                }

                await sqlService.insertMovilidadPlanilla(sqlData)

                if (sqlData.nroCajaChica || sqlData.nroRendicion) {
                  await sqlService.insertMovilidadEnDocumentosIA(sqlData)
                }
              } catch (err) {
                log.error('Error sincronizando a SQL Server', err)
                result.errors.push(`Error SQL Server (${planilla.nroPlanilla}): Error al sincronizar con SQL Server`)
              }
            }

            result.affected++
          } catch (err) {
            log.error('Error aprobando planilla', err)
            result.errors.push(`Error aprobando ${planilla.nroPlanilla}: Error al procesar la acción`)
          }
        }

        if (sqlService) {
          await sqlService.close()
        }

        result.message = `${result.affected} planilla${result.affected > 1 ? 's' : ''} aprobada${result.affected > 1 ? 's' : ''}`
        break
      }

      case 'RECHAZAR': {
        // Solo rechazar las que están pendientes
        const pendientes = planillas.filter((p) => p.estadoAprobacion === 'PENDIENTE_APROBACION')

        if (pendientes.length === 0) {
          return NextResponse.json({ error: 'No hay planillas pendientes para rechazar' }, { status: 400 })
        }

        const updateResult = await prisma.movilidadPlanilla.updateMany({
          where: {
            id: { in: pendientes.map((p) => p.id) },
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
          message: `${updateResult.count} planilla${updateResult.count > 1 ? 's' : ''} rechazada${updateResult.count > 1 ? 's' : ''}`,
          errors: [],
        }
        break
      }

      case 'DELETE': {
        // SUPER_ADMIN, STAFF y APROBADOR pueden eliminar
        if (!['SUPER_ADMIN', 'STAFF', 'APROBADOR'].includes(session.user.role)) {
          return NextResponse.json({ error: 'No tienes permisos para eliminar planillas' }, { status: 403 })
        }

        const deleteResult = await prisma.movilidadPlanilla.deleteMany({
          where: {
            id: { in: planillaIds },
            organizationId: session.user.organizationId,
          },
        })

        result = {
          affected: deleteResult.count,
          message: `${deleteResult.count} planilla${deleteResult.count > 1 ? 's' : ''} eliminada${deleteResult.count > 1 ? 's' : ''}`,
          errors: [],
        }
        break
      }

      default:
        return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 })
    }

    // Registrar auditoría de la acción bulk
    const auditAction =
      action === 'APROBAR'
        ? 'PLANILLA_BULK_APPROVE'
        : action === 'RECHAZAR'
          ? 'PLANILLA_BULK_REJECT'
          : 'PLANILLA_BULK_DELETE'
    await logBulk(auditAction as any, session, 'MovilidadPlanilla', planillaIds, request, {
      action,
      affected: result.affected,
      comentarios,
    })

    return NextResponse.json({
      success: true,
      ...result,
    })
  } catch (error) {
    return ApiError.handle(error, 'planillas-movilidad/bulk-actions', 'Error al realizar la acción')
  }
}
