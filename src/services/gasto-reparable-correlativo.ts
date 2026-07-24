import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'

const log = createLogger('GastoReparableCorrelativoService')

/**
 * Servicio para generar correlativos únicos de planillas de gastos reparables
 * Garantiza números únicos incluso con múltiples usuarios simultáneos
 * Formato: 100001, 100002, 100003, etc.
 */
export class GastoReparableCorrelativoService {
  /**
   * Obtiene el siguiente correlativo único
   * Usa transacciones atómicas para evitar duplicados
   * @returns Número de planilla único (ej: "100001")
   */
  static async obtenerSiguienteCorrelativo(): Promise<string> {
    const year = new Date().getFullYear().toString()

    // Usar transacción para garantizar atomicidad
    const result = await prisma.$transaction(async (tx) => {
      // Buscar el correlativo para el año actual
      let correlativo = await tx.gastoReparableCorrelativo.findUnique({
        where: { serie: year },
      })

      if (!correlativo) {
        // No existe correlativo para este año
        // Buscar el último número usado en la tabla de planillas para evitar duplicados
        const ultimaPlanilla = await tx.gastoReparablePlanilla.findFirst({
          orderBy: { nroPlanilla: 'desc' },
          select: { nroPlanilla: true },
        })

        // Determinar el número base
        let numeroBase = 100000 // Valor por defecto si no hay planillas

        if (ultimaPlanilla?.nroPlanilla) {
          const ultimoNumero = parseInt(ultimaPlanilla.nroPlanilla, 10)
          if (!isNaN(ultimoNumero) && ultimoNumero >= 100000) {
            numeroBase = ultimoNumero // Usar el último número real de la base de datos
          }
        }

        // Crear registro para el año actual con el número base correcto
        correlativo = await tx.gastoReparableCorrelativo.create({
          data: {
            serie: year,
            ultimoNumero: numeroBase,
          },
        })

        log.info(`Nuevo correlativo creado para ${year}, base: ${numeroBase}`)
      }

      // Incrementar el número atómicamente
      const actualizado = await tx.gastoReparableCorrelativo.update({
        where: { serie: year },
        data: {
          ultimoNumero: {
            increment: 1,
          },
        },
      })

      return actualizado.ultimoNumero
    })

    // Formatear como string de 6 dígitos: 100001, 100002, etc.
    const nroPlanilla = result.toString()

    log.info(`Correlativo generado: ${nroPlanilla}`)

    return nroPlanilla
  }

  /**
   * Obtiene el último correlativo usado (sin incrementar)
   * Útil para verificar el estado actual
   */
  static async obtenerUltimoCorrelativo(): Promise<string | null> {
    const year = new Date().getFullYear().toString()

    const correlativo = await prisma.gastoReparableCorrelativo.findUnique({
      where: { serie: year },
    })

    if (!correlativo) {
      return null
    }

    return correlativo.ultimoNumero.toString()
  }

  /**
   * Reinicia el correlativo del año actual (solo para testing o mantenimiento)
   * USAR CON PRECAUCIÓN
   */
  static async reiniciarCorrelativo(nuevoNumero: number = 100000): Promise<void> {
    const year = new Date().getFullYear().toString()

    await prisma.gastoReparableCorrelativo.upsert({
      where: { serie: year },
      update: {
        ultimoNumero: nuevoNumero,
      },
      create: {
        serie: year,
        ultimoNumero: nuevoNumero,
      },
    })

    log.info(`Correlativo reiniciado a: ${nuevoNumero}`)
  }
}
