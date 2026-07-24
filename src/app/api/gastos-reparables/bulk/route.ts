import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'
import { resolveSedeScope, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/gastos-reparables/bulk')

/**
 * POST /api/gastos-reparables/bulk
 * Operaciones en bloque: eliminar o asignar múltiples planillas
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { action, ids, tipoOperacion, nroRendicion, nroCajaChica } = body

    if (!action || !ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'Se requiere action e ids (array)' }, { status: 400 })
    }

    const userRole = session.user.role
    const canBulkAction = [
      'SUPER_ADMIN',
      'ORG_ADMIN',
      'ADMIN',
      'SUPERVISOR',
      'SUPERVISOR_TIENDAS',
      'APROBADOR',
      'STAFF',
      'VERIFICADOR',
    ].includes(userRole)

    if (!canBulkAction) {
      return NextResponse.json({ error: 'No tiene permisos para realizar operaciones en bloque' }, { status: 403 })
    }

    // Verificar que todas las planillas pertenecen a la organización
    const planillas = await prisma.gastoReparablePlanilla.findMany({
      where: {
        id: { in: ids },
        organizationId: session.user.organizationId,
      },
      include: {
        items: true,
        user: { select: { email: true, name: true, sedeId: true, sede: { select: { nombre: true } } } },
      },
    })

    if (planillas.length !== ids.length) {
      return NextResponse.json({ error: 'Algunas planillas no existen o no tiene permisos' }, { status: 404 })
    }

    // Candado por SEDE: en masa, un APROBADOR solo actúa sobre planillas de su sede (HQ: todas).
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })
    const ajena = planillas.find((p) => !canApproveSede(scope, p.user?.sedeId ?? null))
    if (ajena) {
      return NextResponse.json(
        {
          error: `Hay planillas de una sede que no puedes gestionar (${ajena.user?.sede?.nombre ?? 'otra sede'}). Solo puedes actuar en tu sede.`,
        },
        { status: 403 }
      )
    }

    // === ELIMINAR EN BLOQUE ===
    if (action === 'delete') {
      // Solo permitir eliminar planillas no aprobadas (o admin puede todo)
      const canDeleteApproved = ['SUPER_ADMIN', 'ORG_ADMIN'].includes(userRole)

      const toDelete = planillas.filter((p) => canDeleteApproved || p.estadoAprobacion !== 'APROBADA')

      if (toDelete.length === 0) {
        return NextResponse.json({ error: 'No se pueden eliminar planillas aprobadas' }, { status: 400 })
      }

      // Primero eliminar items, luego planillas
      await prisma.gastoReparableItem.deleteMany({
        where: { planillaId: { in: toDelete.map((p) => p.id) } },
      })

      const deleted = await prisma.gastoReparablePlanilla.deleteMany({
        where: { id: { in: toDelete.map((p) => p.id) } },
      })

      return NextResponse.json({
        success: true,
        message: `${deleted.count} planilla(s) eliminada(s)`,
        deletedCount: deleted.count,
        skippedCount: ids.length - deleted.count,
      })
    }

    // === ASIGNAR EN BLOQUE ===
    if (action === 'assign') {
      if (!tipoOperacion || !['RENDICION', 'CAJA_CHICA'].includes(tipoOperacion)) {
        return NextResponse.json({ error: 'Debe especificar RENDICION o CAJA_CHICA' }, { status: 400 })
      }

      const nro = tipoOperacion === 'RENDICION' ? nroRendicion : nroCajaChica
      if (!nro) {
        return NextResponse.json(
          { error: `Debe especificar el número de ${tipoOperacion === 'RENDICION' ? 'rendición' : 'caja chica'}` },
          { status: 400 }
        )
      }

      // Solo asignar planillas aprobadas y no asignadas
      const toAssign = planillas.filter((p) => p.estadoAprobacion === 'APROBADA' && !p.nroRendicion && !p.nroCajaChica)

      if (toAssign.length === 0) {
        return NextResponse.json({ error: 'No hay planillas aprobadas sin asignar' }, { status: 400 })
      }

      // Actualizar en PostgreSQL
      await prisma.gastoReparablePlanilla.updateMany({
        where: { id: { in: toAssign.map((p) => p.id) } },
        data: {
          tipoOperacion: tipoOperacion as 'RENDICION' | 'CAJA_CHICA',
          nroRendicion: tipoOperacion === 'RENDICION' ? nro : null,
          nroCajaChica: tipoOperacion === 'CAJA_CHICA' ? nro : null,
        },
      })

      // Sincronizar con SQL Server
      const settings = await prisma.organizationSettings.findFirst({
        where: {
          organizationId: session.user.organizationId,
          sqlServerEnabled: true,
        },
      })

      let sqlServerSaved = 0
      const sqlServerErrors: string[] = []

      if (settings?.sqlServerHost) {
        try {
          const sqlService = new SqlServerService({
            server: decrypt(settings.sqlServerHost),
            database: settings.sqlServerDatabase!,
            user: decrypt(settings.sqlServerUser!),
            password: decrypt(settings.sqlServerPassword!),
            port: settings.sqlServerPort || 1433,
            encrypt: settings.sqlServerEncrypt,
            trustServerCertificate: settings.sqlServerTrustCert,
          })

          for (const planilla of toAssign) {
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
                totalGeneral: Number(planilla.totalGeneral),
                usuario: planilla.user?.email || '',
                nroRendicion: tipoOperacion === 'RENDICION' ? nro : undefined,
                nroCajaChica: tipoOperacion === 'CAJA_CHICA' ? nro : undefined,
                tipoOperacion: tipoOperacion as 'RENDICION' | 'CAJA_CHICA',
                items: planilla.items.map((item) => ({
                  fechaGasto: item.fechaGasto || undefined,
                  concepto: item.concepto || undefined,
                  importe: Number(item.importe),
                })),
              }

              await sqlService.insertGastoReparableEnDocumentosIA(sqlData)
              sqlServerSaved++
            } catch (err: any) {
              log.error('Error sincronizando planilla', err)
              sqlServerErrors.push(`${planilla.nroPlanilla}: Error al sincronizar con SQL Server`)
            }
          }

          await sqlService.close()
        } catch (error) {
          log.error('Error conectando a SQL Server', error)
        }
      }

      return NextResponse.json({
        success: true,
        message: `${toAssign.length} planilla(s) asignada(s) a ${tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'} #${nro}`,
        assignedCount: toAssign.length,
        skippedCount: ids.length - toAssign.length,
        sqlServerSaved,
        sqlServerErrors: sqlServerErrors.length > 0 ? sqlServerErrors : undefined,
      })
    }

    return NextResponse.json({ error: 'Acción no válida. Use "delete" o "assign"' }, { status: 400 })
  } catch (error) {
    log.error('Bulk operation error', error)
    return NextResponse.json({ error: 'Error en operación en bloque' }, { status: 500 })
  }
}
