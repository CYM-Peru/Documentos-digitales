import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { PlanillaEmailService } from '@/services/planilla-email'

/**
 * POST /api/planillas-movilidad/[id]/aprobar
 * Aprueba o rechaza una planilla de movilidad
 * Solo usuarios con rol VERIFICADOR, SUPER_ADMIN, ORG_ADMIN o STAFF pueden usar este endpoint
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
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
    const { accion, comentarios, camposConError } = body // accion: 'APROBAR' | 'RECHAZAR'

    if (!accion || !['APROBAR', 'RECHAZAR'].includes(accion)) {
      return NextResponse.json(
        { error: 'Acción inválida. Debe ser APROBAR o RECHAZAR' },
        { status: 400 }
      )
    }

    // Buscar la planilla (incluyendo sede del usuario para obtener codLocal)
    const planilla = await prisma.movilidadPlanilla.findUnique({
      where: { id },
      include: {
        gastos: true,
        user: {
          select: {
            name: true,
            email: true,
            sede: {
              select: {
                codLocal: true,
                nombre: true,
              },
            },
          },
        },
      },
    })

    if (!planilla) {
      return NextResponse.json(
        { error: 'Planilla no encontrada' },
        { status: 404 }
      )
    }

    // Verificar que pertenece a la organización del aprobador
    if (planilla.organizationId !== session.user.organizationId) {
      return NextResponse.json(
        { error: 'No tiene permisos para aprobar esta planilla' },
        { status: 403 }
      )
    }

    // Verificar que está en estado pendiente
    if (planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
      return NextResponse.json(
        { error: `Planilla ya fue ${planilla.estadoAprobacion.toLowerCase()}` },
        { status: 400 }
      )
    }

    if (accion === 'RECHAZAR') {
      // Rechazar planilla
      const planillaActualizada = await prisma.movilidadPlanilla.update({
        where: { id },
        data: {
          estadoAprobacion: 'RECHAZADA',
          aprobadoPorId: session.user.id,
          aprobadoEn: new Date(),
          comentariosAprobacion: comentarios || null,
          camposConError: camposConError && camposConError.length > 0 ? camposConError : undefined,
        },
        include: {
          gastos: true,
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

      // 🔔 Enviar notificación por EMAIL al usuario
      try {
        const emailService = new PlanillaEmailService()
        await emailService.notifyRejected(
          {
            planillaId: planillaActualizada.id,
            nroPlanilla: planillaActualizada.nroPlanilla || '',
            userName: planillaActualizada.user.name || 'Usuario',
            userEmail: planillaActualizada.user.email || undefined,
            totalAmount: planillaActualizada.totalGeneral,
            gastoCount: planillaActualizada.gastos.length,
            createdAt: planillaActualizada.createdAt
          },
          planillaActualizada.aprobadoPor?.name || session.user.name || session.user.email,
          comentarios
        )
        console.log(`✅ Email de rechazo enviado al usuario`)
      } catch (error: any) {
        console.error('⚠️ Error enviando email de rechazo:', error.message)
      }

      return NextResponse.json({
        success: true,
        message: 'Planilla rechazada correctamente',
        planilla: planillaActualizada,
      })
    }

    // APROBAR - Verificar saldo si el usuario es USER_L1_TIENDAS
    // Primero obtenemos el rol del usuario creador
    const userCreador = await prisma.user.findUnique({
      where: { id: planilla.userId },
      select: { role: true, name: true, email: true },
    })

    if (!userCreador) {
      return NextResponse.json(
        { error: 'Usuario creador no encontrado' },
        { status: 404 }
      )
    }

    // Si el usuario es USER_L1_TIENDAS, verificar y descontar saldo
    if (userCreador.role === 'USER_L1_TIENDAS') {
      // Buscar el saldo de caja chica del usuario
      const saldoCajaChica = await prisma.saldoCajaChica.findUnique({
        where: { userId: planilla.userId },
      })

      if (!saldoCajaChica) {
        return NextResponse.json(
          {
            error: 'El usuario no tiene un saldo de caja chica asignado',
            detalles: {
              usuarioNombre: userCreador.name || userCreador.email,
              rol: userCreador.role,
            }
          },
          { status: 400 }
        )
      }

      // Verificar que hay saldo suficiente
      const montoRequerido = planilla.totalGeneral
      const saldoDisponible = saldoCajaChica.saldoActual

      if (saldoDisponible < montoRequerido) {
        return NextResponse.json(
          {
            error: 'Saldo insuficiente para aprobar esta planilla',
            detalles: {
              saldoActual: saldoDisponible,
              montoRequerido: montoRequerido,
              faltante: montoRequerido - saldoDisponible,
              usuarioNombre: userCreador.name || userCreador.email,
              nroPlanilla: planilla.nroPlanilla,
            }
          },
          { status: 400 }
        )
      }
    }

    // APROBAR - Actualizar PostgreSQL y enviar a SQL Server
    const planillaActualizada = await prisma.movilidadPlanilla.update({
      where: { id },
      data: {
        estadoAprobacion: 'APROBADA',
        aprobadoPorId: session.user.id,
        aprobadoEn: new Date(),
        comentariosAprobacion: comentarios || null,
      },
      include: {
        gastos: true,
        user: {
          select: {
            name: true,
            email: true,
            phone: true,
            role: true,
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

    // Si el usuario es USER_L1_TIENDAS, descontar el saldo
    if (planillaActualizada.user.role === 'USER_L1_TIENDAS') {
      try {
        // Obtener el saldo actual nuevamente dentro de una transacción
        await prisma.$transaction(async (tx) => {
          const saldoActual = await tx.saldoCajaChica.findUnique({
            where: { userId: planillaActualizada.userId },
          })

          if (!saldoActual) {
            throw new Error('Saldo de caja chica no encontrado')
          }

          const saldoAnterior = saldoActual.saldoActual
          const montoDescuento = planillaActualizada.totalGeneral
          const saldoNuevo = saldoAnterior - montoDescuento

          // Actualizar el saldo
          await tx.saldoCajaChica.update({
            where: { userId: planillaActualizada.userId },
            data: {
              saldoActual: saldoNuevo,
            },
          })

          // Crear el movimiento de saldo
          await tx.movimientoSaldo.create({
            data: {
              tipo: 'DESCUENTO_PLANILLA',
              monto: -montoDescuento,
              saldoAnterior: saldoAnterior,
              saldoNuevo: saldoNuevo,
              referenciaId: planillaActualizada.id,
              referenciaTipo: 'PLANILLA_MOVILIDAD',
              descripcion: `Planilla ${planillaActualizada.nroPlanilla} aprobada`,
              saldoId: saldoActual.id,
              realizadoPorId: session.user.id,
            },
          })

          console.log(`💰 Saldo descontado: ${montoDescuento} (Saldo anterior: ${saldoAnterior}, Saldo nuevo: ${saldoNuevo})`)
        })
      } catch (error: any) {
        console.error('Error al descontar saldo:', error)
        // Si falla el descuento, revertir la aprobación
        await prisma.movilidadPlanilla.update({
          where: { id },
          data: {
            estadoAprobacion: 'PENDIENTE_APROBACION',
            aprobadoPorId: null,
            aprobadoEn: null,
            comentariosAprobacion: null,
          },
        })
        return NextResponse.json(
          {
            error: 'Error al descontar el saldo de caja chica',
            detalles: error.message,
          },
          { status: 500 }
        )
      }
    }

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
        console.log(`📍 CodLocal de sede del usuario: ${userCodLocal} (${planillaActualizada.user.sede?.nombre || 'Sin sede'})`)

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

        // 🆕 AUTO-ASIGNAR CAJA CHICA si no tiene rendición asignada
        // Si el usuario (USER_L3) seleccionó RENDICION, se mantiene su selección
        // Si no, se auto-asigna la caja chica abierta del CodLocal del usuario
        let nroCajaChicaFinal = planillaActualizada.nroCajaChica
        let tipoOperacionFinal = planillaActualizada.tipoOperacion

        // Si no tiene rendición asignada (no es USER_L3 con RENDICION), buscar caja chica
        if (!planillaActualizada.nroRendicion && userCodLocal) {
          console.log(`🔍 Buscando caja chica abierta para CodLocal: ${userCodLocal}`)
          const cajaChica = await sqlService.getCajaChicaByCodLocal(userCodLocal)

          if (cajaChica) {
            nroCajaChicaFinal = cajaChica.NroRend.toString()
            tipoOperacionFinal = 'CAJA_CHICA'
            console.log(`✅ Auto-asignando caja chica: ${nroCajaChicaFinal} (${cajaChica.CodUserAsg})`)

            // Actualizar la planilla en PostgreSQL con la caja chica asignada
            await prisma.movilidadPlanilla.update({
              where: { id },
              data: {
                nroCajaChica: nroCajaChicaFinal,
                tipoOperacion: tipoOperacionFinal,
              },
            })
          } else {
            console.log(`⚠️ No se encontró caja chica abierta para CodLocal: ${userCodLocal}`)
          }
        }

        // Preparar datos para SQL Server (convertir null a undefined)
        const sqlData = {
          id: planillaActualizada.id,
          nroPlanilla: planillaActualizada.nroPlanilla || undefined,
          razonSocial: planillaActualizada.razonSocial || undefined,
          ruc: planillaActualizada.ruc || undefined,
          periodo: planillaActualizada.periodo || undefined,
          fechaEmision: planillaActualizada.fechaEmision || undefined,
          nombresApellidos: planillaActualizada.nombresApellidos || undefined,
          cargo: planillaActualizada.cargo || undefined,
          dni: planillaActualizada.dni || undefined,
          centroCosto: planillaActualizada.centroCosto || undefined,
          totalViaje: planillaActualizada.totalViaje,
          totalDia: planillaActualizada.totalDia,
          totalGeneral: planillaActualizada.totalGeneral,
          usuario: planillaActualizada.user.email || '',
          nroRendicion: planillaActualizada.nroRendicion || undefined,
          nroCajaChica: nroCajaChicaFinal || undefined,
          tipoOperacion:
            tipoOperacionFinal === 'RENDICION'
              ? ('RENDICION' as const)
              : tipoOperacionFinal === 'CAJA_CHICA'
              ? ('CAJA_CHICA' as const)
              : undefined,
          codLocal: userCodLocal, // CodLocal de la sede del usuario
          gastos: planillaActualizada.gastos.map((g) => ({
            fechaGasto: g.fechaGasto || undefined,
            dia: g.dia || undefined,
            mes: g.mes || undefined,
            anio: g.anio || undefined,
            motivo: g.motivo || undefined,
            origen: g.origen || undefined,
            destino: g.destino || undefined,
            montoViaje: g.montoViaje,
            montoDia: g.montoDia,
          })),
        }

        // Insertar en SQL Server
        await sqlService.insertMovilidadPlanilla(sqlData)

        // 🆕 Siempre insertar en CntCtaCajaChicaDocumentosIA si tiene caja chica o rendición
        if (sqlData.nroCajaChica || sqlData.nroRendicion) {
          console.log('📄 Insertando planilla en CntCtaCajaChicaDocumentosIA...')
          await sqlService.insertMovilidadEnDocumentosIA(sqlData)
        }

        await sqlService.close()

        sqlServerSaved = true
      } catch (error: any) {
        console.error('Error al guardar en SQL Server:', error)
        sqlServerError = error.message
        // No fallar la aprobación si SQL Server falla
        // La planilla queda aprobada en PostgreSQL
      }
    }

    // 🔔 Enviar notificación por EMAIL al usuario
    try {
      const emailService = new PlanillaEmailService()
      await emailService.notifyApproved(
        {
          planillaId: planillaActualizada.id,
          nroPlanilla: planillaActualizada.nroPlanilla || '',
          userName: planillaActualizada.user.name || 'Usuario',
          userEmail: planillaActualizada.user.email || undefined,
          totalAmount: planillaActualizada.totalGeneral,
          gastoCount: planillaActualizada.gastos.length,
          createdAt: planillaActualizada.createdAt
        },
        planillaActualizada.aprobadoPor?.name || session.user.name || session.user.email
      )
      console.log(`✅ Email de aprobación enviado al usuario`)
    } catch (error: any) {
      console.error('⚠️ Error enviando email de aprobación:', error.message)
    }

    return NextResponse.json({
      success: true,
      message: 'Planilla aprobada correctamente',
      planilla: planillaActualizada,
      sqlServerSaved,
      sqlServerError,
    })
  } catch (error: any) {
    console.error('Aprobar planilla error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to approve/reject planilla' },
      { status: 500 }
    )
  }
}
