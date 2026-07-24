import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { NotificationDispatcher } from '@/services/notification-dispatcher'
import { validateBody, planillaApprovalSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { COMPANY_INFO } from '@/lib/constants'
import { getCurrentPeriodo } from '@/lib/dates'
import { resolveSedeScope, canApproveSede } from '@/lib/sede-scope'

const log = createLogger('api/gastos-reparables/[id]/aprobar')

/**
 * POST /api/gastos-reparables/[id]/aprobar
 * Aprueba o rechaza una planilla de gastos reparables
 * Solo usuarios con rol APROBADOR o SUPER_ADMIN pueden usar este endpoint
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verificar que el usuario tiene rol de aprobación
    // Solo APROBADOR y SUPER_ADMIN pueden aprobar planillas
    const canApprove = ['APROBADOR', 'SUPER_ADMIN'].includes(session.user.role)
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

    const { accion } = validation.data
    const comentarios = validation.data.comentarios ?? undefined
    const camposConError = validation.data.camposConError ?? undefined
    const selectedNroCajaChica = validation.data.nroCajaChica ?? undefined

    // Buscar la planilla (incluyendo sede del usuario para obtener codLocal)
    const planilla = await prisma.gastoReparablePlanilla.findUnique({
      where: { id },
      include: {
        items: true,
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

    // Candado por SEDE: APROBADOR solo aprueba su sede; sedes de solo-lectura no se aprueban.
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

    if (accion === 'RECHAZAR') {
      // Rechazar planilla
      const planillaActualizada = await prisma.gastoReparablePlanilla.update({
        where: { id },
        data: {
          estadoAprobacion: 'RECHAZADA',
          aprobadoPorId: session.user.id,
          aprobadoEn: new Date(),
          comentariosAprobacion: comentarios || null,
          camposConError: camposConError && camposConError.length > 0 ? camposConError : undefined,
        },
        include: {
          items: true,
          user: {
            select: {
              name: true,
              email: true,
              phone: true,
            },
          },
          aprobadoPor: {
            select: {
              name: true,
              email: true,
            },
          },
        },
      })

      // Notificar (email + WhatsApp en paralelo)
      NotificationDispatcher.notifyGastoReparableRejected(
        buildGastoNotifyData(planillaActualizada),
        planillaActualizada.aprobadoPor?.name || session.user.name || session.user.email,
        comentarios
      )

      return NextResponse.json({
        success: true,
        message: 'Planilla rechazada correctamente',
        planilla: planillaActualizada,
      })
    }

    // APROBAR - Actualizar PostgreSQL y enviar a SQL Server
    const planillaActualizada = await prisma.gastoReparablePlanilla.update({
      where: { id },
      data: {
        estadoAprobacion: 'APROBADA',
        aprobadoPorId: session.user.id,
        aprobadoEn: new Date(),
        comentariosAprobacion: comentarios || null,
      },
      include: {
        items: true,
        user: {
          select: {
            name: true,
            email: true,
            phone: true,
            sede: {
              select: {
                codLocal: true,
                nombre: true,
              },
            },
          },
        },
        aprobadoPor: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    })

    // Obtener configuración de SQL Server
    const settings = await prisma.organizationSettings.findFirst({
      where: {
        organizationId: session.user.organizationId,
        sqlServerEnabled: true,
      },
    })

    let sqlServerSaved = false
    let sqlServerError = null

    if (settings?.sqlServerHost) {
      try {
        // Obtener codLocal de la sede del usuario (1=Arica, 11=Lurín)
        const userCodLocal = planillaActualizada.user.sede?.codLocal || undefined
        log.info(
          `CodLocal de sede del usuario: ${userCodLocal} (${planillaActualizada.user.sede?.nombre || 'Sin sede'})`
        )

        // Conectar a SQL Server
        const sqlService = new SqlServerService({
          server: decrypt(settings.sqlServerHost),
          database: settings.sqlServerDatabase!,
          user: decrypt(settings.sqlServerUser!),
          password: decrypt(settings.sqlServerPassword!),
          port: settings.sqlServerPort || 1433,
          encrypt: settings.sqlServerEncrypt,
          trustServerCertificate: settings.sqlServerTrustCert,
        })

        // ASIGNAR CAJA CHICA: prioridad al valor elegido por el aprobador
        let nroCajaChicaFinal = planillaActualizada.nroCajaChica
        let tipoOperacionFinal = planillaActualizada.tipoOperacion

        if (!planillaActualizada.nroRendicion) {
          if (selectedNroCajaChica) {
            // El aprobador eligió una caja chica específica → usarla
            nroCajaChicaFinal = selectedNroCajaChica
            tipoOperacionFinal = 'CAJA_CHICA'
            log.info(`Usando caja chica elegida por aprobador: ${nroCajaChicaFinal}`)

            await prisma.gastoReparablePlanilla.update({
              where: { id },
              data: {
                nroCajaChica: nroCajaChicaFinal,
                tipoOperacion: tipoOperacionFinal,
              },
            })
          } else if (userCodLocal) {
            // No eligió → auto-asignar por CodLocal (default)
            log.info(`Buscando caja chica abierta para CodLocal: ${userCodLocal} (default)`)
            const cajaChica = await sqlService.getCajaChicaByCodLocal(userCodLocal)

            if (cajaChica) {
              nroCajaChicaFinal = cajaChica.NroRend.toString()
              tipoOperacionFinal = 'CAJA_CHICA'
              log.info(`Auto-asignando caja chica por defecto: ${nroCajaChicaFinal} (${cajaChica.CodUserAsg})`)

              await prisma.gastoReparablePlanilla.update({
                where: { id },
                data: {
                  nroCajaChica: nroCajaChicaFinal,
                  tipoOperacion: tipoOperacionFinal,
                },
              })
            } else {
              log.warn(`No se encontró caja chica abierta para CodLocal: ${userCodLocal}`)
            }
          }
        }

        // Preparar datos para SQL Server - NUNCA enviar NULL
        const now = new Date()
        const sqlData = {
          id: planillaActualizada.id,
          nroPlanilla: planillaActualizada.nroPlanilla || 'S/N',
          razonSocial: planillaActualizada.razonSocial || COMPANY_INFO.gastoReparable.razonSocial,
          ruc: planillaActualizada.ruc || COMPANY_INFO.gastoReparable.ruc,
          periodo: planillaActualizada.periodo || getCurrentPeriodo(),
          fechaEmision: planillaActualizada.fechaEmision || now,
          nombresApellidos: planillaActualizada.nombresApellidos || 'SV',
          cargo: planillaActualizada.cargo || 'SV',
          dni: planillaActualizada.dni || '00000000',
          centroCosto: planillaActualizada.centroCosto || 'SV',
          totalGeneral: Number(planillaActualizada.totalGeneral),
          usuario: planillaActualizada.user.email || 'SV',
          nroRendicion: planillaActualizada.nroRendicion || undefined,
          nroCajaChica: nroCajaChicaFinal || undefined,
          tipoOperacion:
            tipoOperacionFinal === 'RENDICION'
              ? ('RENDICION' as const)
              : tipoOperacionFinal === 'CAJA_CHICA'
                ? ('CAJA_CHICA' as const)
                : undefined,
          codLocal: userCodLocal || '1', // Default codLocal 1 (Arica) si no tiene sede
          items: planillaActualizada.items.map((item) => ({
            fechaGasto: item.fechaGasto || now,
            dia: item.dia || now.getDate(),
            mes: item.mes || now.getMonth() + 1,
            anio: item.anio || now.getFullYear(),
            tipoDoc: item.tipoDoc || 'SV',
            concepto: item.concepto || 'SV',
            tipoGasto: item.tipoGasto || 'SV',
            importe: Number(item.importe),
          })),
        }

        // Insertar en SQL Server
        await sqlService.insertGastoReparablePlanilla(sqlData)

        // Insertar en la tabla de documentos si tiene caja chica o rendición Y tipoOperacion está definido
        if ((sqlData.nroCajaChica || sqlData.nroRendicion) && sqlData.tipoOperacion) {
          log.info('Insertando planilla en DocumentosIA...')
          await sqlService.insertGastoReparableEnDocumentosIA(
            sqlData as Parameters<typeof sqlService.insertGastoReparableEnDocumentosIA>[0]
          )
        }

        await sqlService.close()

        sqlServerSaved = true
      } catch (error) {
        log.error('Error al guardar en SQL Server', error)
        sqlServerError = 'Error al sincronizar con SQL Server'
        // No fallar la aprobación si SQL Server falla
        // La planilla queda aprobada en PostgreSQL
      }
    }

    // Notificar (email + WhatsApp en paralelo)
    NotificationDispatcher.notifyGastoReparableApproved(
      buildGastoNotifyData(planillaActualizada),
      planillaActualizada.aprobadoPor?.name || session.user.name || session.user.email
    )

    return NextResponse.json({
      success: true,
      message: 'Planilla aprobada correctamente',
      planilla: planillaActualizada,
      sqlServerSaved,
      sqlServerError,
    })
  } catch (error) {
    return ApiError.handle(error, 'gastos-reparables/aprobar', 'Error al procesar la planilla')
  }
}

/**
 * Construye los datos de notificación a partir de una planilla de gasto reparable
 */
function buildGastoNotifyData(planilla: any) {
  return {
    planillaId: planilla.id,
    nroPlanilla: planilla.nroPlanilla || '',
    userName: planilla.user.name || 'Usuario',
    userEmail: planilla.user.email || undefined,
    userPhone: planilla.user.phone || undefined,
    userId: planilla.userId,
    totalAmount: planilla.totalGeneral,
    itemCount: planilla.items.length,
    createdAt: planilla.createdAt,
    items: planilla.items.map((i: { concepto: string | null; tipoGasto: string | null; importe: number }) => ({
      concepto: i.concepto,
      tipoGasto: i.tipoGasto,
      importe: i.importe,
    })),
  }
}
