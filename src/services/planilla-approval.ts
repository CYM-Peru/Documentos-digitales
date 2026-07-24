import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'

const log = createLogger('services/planilla-approval')

/**
 * Service for approving/rejecting planillas de movilidad
 * Handles atomic balance validation and updates for USER_L1_TIENDAS
 */
export class PlanillaApprovalService {
  /**
   * Approve a planilla de movilidad
   * For USER_L1_TIENDAS: validates balance and deducts amount in atomic transaction
   * For other users: simple approval without balance management
   *
   * @param planillaId - Planilla ID
   * @param aprobadorId - Approver user ID
   * @param aprobadorName - Approver name
   * @param comentarios - Optional comments
   * @returns Updated planilla with relations
   */
  static async approve(
    planillaId: string,
    aprobadorId: string,
    aprobadorName: string,
    comentarios?: string
  ): Promise<any> {
    // Buscar la planilla
    const planilla = await prisma.movilidadPlanilla.findUnique({
      where: { id: planillaId },
      include: {
        gastos: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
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
      throw new Error('Planilla no encontrada')
    }

    // Verificar estado
    if (planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
      throw new Error(`Planilla ya fue ${planilla.estadoAprobacion.toLowerCase()}`)
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TRANSACCIÓN ATÓMICA: Validar saldo + Aprobar + Descontar
    // Esto previene race conditions cuando dos aprobaciones ocurren simultáneamente
    // ═══════════════════════════════════════════════════════════════════════════

    if (planilla.user.role === 'USER_L1_TIENDAS') {
      // Para usuarios de tienda: TODO en una sola transacción
      try {
        const planillaAprobada = await prisma.$transaction(
          async (tx) => {
            // 1Obtener saldo con "lock" implícito (primera lectura en transacción)
            const saldoCajaChica = await tx.saldoCajaChica.findUnique({
              where: { userId: planilla.userId },
            })

            if (!saldoCajaChica) {
              throw new Error(
                `SALDO_NO_ENCONTRADO|${JSON.stringify({
                  usuarioNombre: planilla.user.name || planilla.user.email,
                  rol: planilla.user.role,
                })}`
              )
            }

            // 2 - Validar saldo suficiente DENTRO de la transaccion
            const montoRequerido = Number(planilla.totalGeneral)
            const saldoDisponible = Number(saldoCajaChica.saldoActual)

            if (saldoDisponible < montoRequerido) {
              throw new Error(
                `SALDO_INSUFICIENTE|${JSON.stringify({
                  saldoActual: saldoDisponible,
                  montoRequerido: montoRequerido,
                  faltante: Math.round((montoRequerido - saldoDisponible) * 100) / 100,
                  usuarioNombre: planilla.user.name || planilla.user.email,
                  nroPlanilla: planilla.nroPlanilla,
                })}`
              )
            }

            // 3Aprobar la planilla
            const planillaAprobada = await tx.movilidadPlanilla.update({
              where: { id: planillaId },
              data: {
                estadoAprobacion: 'APROBADA',
                aprobadoPorId: aprobadorId,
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

            // 4 - Descontar saldo
            const saldoAnterior = Number(saldoCajaChica.saldoActual)
            const montoDescuento = Number(planillaAprobada.totalGeneral)
            const saldoNuevo = Math.round((saldoAnterior - montoDescuento) * 100) / 100

            await tx.saldoCajaChica.update({
              where: { userId: planillaAprobada.userId },
              data: {
                saldoActual: saldoNuevo,
              },
            })

            // 5Crear movimiento de saldo
            await tx.movimientoSaldo.create({
              data: {
                tipo: 'DESCUENTO_PLANILLA',
                monto: -montoDescuento,
                saldoAnterior: saldoAnterior,
                saldoNuevo: saldoNuevo,
                referenciaId: planillaAprobada.id,
                referenciaTipo: 'PLANILLA_MOVILIDAD',
                descripcion: `Planilla ${planillaAprobada.nroPlanilla} aprobada`,
                saldoId: saldoCajaChica.id,
                realizadoPorId: aprobadorId,
              },
            })

            log.info('Saldo descontado atómicamente', {
              montoDescuento,
              saldoAnterior,
              saldoNuevo,
            })

            return planillaAprobada
          },
          {
            // Configuración de transacción para evitar race conditions
            isolationLevel: 'Serializable', // Máximo aislamiento
            timeout: 10000, // 10 segundos máximo
          }
        )

        return planillaAprobada
      } catch (error: any) {
        log.error('Error en transacción de aprobación', { message: error.message })

        // Parsear errores conocidos
        if (error.message.startsWith('SALDO_NO_ENCONTRADO|')) {
          const detalles = JSON.parse(error.message.split('|')[1])
          const err: any = new Error('El usuario no tiene un saldo de caja chica asignado')
          err.code = 'SALDO_NO_ENCONTRADO'
          err.detalles = detalles
          throw err
        }

        if (error.message.startsWith('SALDO_INSUFICIENTE|')) {
          const detalles = JSON.parse(error.message.split('|')[1])
          const err: any = new Error('Saldo insuficiente para aprobar esta planilla')
          err.code = 'SALDO_INSUFICIENTE'
          err.detalles = detalles
          throw err
        }

        // Error genérico de transacción
        throw new Error('Error al procesar la aprobación. Por favor intente nuevamente.')
      }
    } else {
      // Para otros usuarios: Aprobación sin manejo de saldo
      const planillaAprobada = await prisma.movilidadPlanilla.update({
        where: { id: planillaId },
        data: {
          estadoAprobacion: 'APROBADA',
          aprobadoPorId: aprobadorId,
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

      return planillaAprobada
    }
  }

  /**
   * Reject a planilla de movilidad
   *
   * @param planillaId - Planilla ID
   * @param aprobadorId - Approver user ID
   * @param aprobadorName - Approver name
   * @param comentarios - Optional rejection comments
   * @param camposConError - Optional fields with errors
   * @returns Updated planilla with relations
   */
  static async reject(
    planillaId: string,
    aprobadorId: string,
    aprobadorName: string,
    comentarios?: string,
    camposConError?: string[]
  ): Promise<any> {
    // Buscar la planilla
    const planilla = await prisma.movilidadPlanilla.findUnique({
      where: { id: planillaId },
    })

    if (!planilla) {
      throw new Error('Planilla no encontrada')
    }

    // Verificar estado
    if (planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
      throw new Error(`Planilla ya fue ${planilla.estadoAprobacion.toLowerCase()}`)
    }

    // Rechazar planilla
    const planillaRechazada = await prisma.movilidadPlanilla.update({
      where: { id: planillaId },
      data: {
        estadoAprobacion: 'RECHAZADA',
        aprobadoPorId: aprobadorId,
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

    return planillaRechazada
  }
}
