import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'
import { COMPANY_INFO } from '@/lib/constants'
import { MovilidadGasto } from '@prisma/client'
import { prisma } from '@/lib/prisma'

const log = createLogger('services/planilla-sql-sync')

/**
 * Service for syncing approved planillas to SQL Server
 * Handles auto-assignment of caja chica and dual insertion
 */
export class PlanillaSqlSync {
  /**
   * Sync an approved planilla to SQL Server
   * - Auto-assigns caja chica if no rendicion is assigned
   * - Inserts to main planilla table
   * - Inserts to CntCtaCajaChicaDocumentosIA if has caja/rendicion
   *
   * @param planilla - Approved planilla with relations
   * @param settings - Organization settings with SQL credentials
   * @param userCodLocal - CodLocal from user's sede (optional)
   * @param selectedNroCajaChica - Caja chica elegida por el aprobador (si aplica). Si se provee, no se auto-asigna.
   */
  static async syncApprovedPlanilla(
    planilla: any,
    settings: any,
    userCodLocal?: string,
    selectedNroCajaChica?: string
  ): Promise<void> {
    if (
      !settings.sqlServerEnabled ||
      !settings.sqlServerHost ||
      !settings.sqlServerDatabase ||
      !settings.sqlServerUser ||
      !settings.sqlServerPassword
    ) {
      log.info('SQL Server - Deshabilitado o no configurado')
      return
    }

    let sqlService: SqlServerService | null = null

    try {
      log.info('Conectando a SQL Server...')
      sqlService = new SqlServerService({
        server: decrypt(settings.sqlServerHost),
        database: settings.sqlServerDatabase,
        user: decrypt(settings.sqlServerUser),
        password: decrypt(settings.sqlServerPassword),
        port: settings.sqlServerPort || 1433,
        encrypt: settings.sqlServerEncrypt,
        trustServerCertificate: settings.sqlServerTrustCert,
      })

      // ASIGNAR CAJA CHICA: prioridad al valor elegido por el aprobador
      let nroCajaChicaFinal = planilla.nroCajaChica
      let tipoOperacionFinal = planilla.tipoOperacion

      if (!planilla.nroRendicion) {
        if (selectedNroCajaChica) {
          // El aprobador eligió una caja chica específica → usarla
          nroCajaChicaFinal = selectedNroCajaChica
          tipoOperacionFinal = 'CAJA_CHICA'
          log.info('Usando caja chica elegida por aprobador', {
            nroCajaChica: nroCajaChicaFinal,
          })

          await prisma.movilidadPlanilla.update({
            where: { id: planilla.id },
            data: {
              nroCajaChica: nroCajaChicaFinal,
              tipoOperacion: tipoOperacionFinal,
            },
          })
        } else if (userCodLocal) {
          // No eligió → auto-asignar por CodLocal (default: caja de José María para Arica)
          log.info('Buscando caja chica abierta para CodLocal (default)', { codLocal: userCodLocal })
          const cajaChica = await sqlService.getCajaChicaByCodLocal(userCodLocal)

          if (cajaChica) {
            nroCajaChicaFinal = cajaChica.NroRend.toString()
            tipoOperacionFinal = 'CAJA_CHICA'
            log.info('Auto-asignando caja chica por defecto', {
              nroCajaChica: nroCajaChicaFinal,
              codUserAsg: cajaChica.CodUserAsg,
            })

            await prisma.movilidadPlanilla.update({
              where: { id: planilla.id },
              data: {
                nroCajaChica: nroCajaChicaFinal,
                tipoOperacion: tipoOperacionFinal,
              },
            })
          } else {
            log.warn('No se encontró caja chica abierta para CodLocal', { codLocal: userCodLocal })
          }
        }
      }

      // Preparar datos para SQL Server - NUNCA enviar NULL
      const now = new Date()
      const sqlData = {
        id: planilla.id,
        nroPlanilla: planilla.nroPlanilla || 'S/N',
        razonSocial: planilla.razonSocial || COMPANY_INFO.movilidad.razonSocial,
        ruc: planilla.ruc || COMPANY_INFO.movilidad.ruc,
        periodo: planilla.periodo || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
        fechaEmision: planilla.fechaEmision || now,
        nombresApellidos: planilla.nombresApellidos || 'SV',
        cargo: planilla.cargo || 'SV',
        dni: planilla.dni || '00000000',
        centroCosto: planilla.centroCosto || 'SV',
        totalViaje: planilla.totalViaje,
        totalDia: planilla.totalDia,
        totalGeneral: planilla.totalGeneral,
        usuario: planilla.user?.email || 'SV',
        nroRendicion: planilla.nroRendicion || undefined,
        nroCajaChica: nroCajaChicaFinal || undefined,
        tipoOperacion:
          tipoOperacionFinal === 'RENDICION'
            ? ('RENDICION' as const)
            : tipoOperacionFinal === 'CAJA_CHICA'
              ? ('CAJA_CHICA' as const)
              : ('CAJA_CHICA' as const),
        codLocal: userCodLocal || '1', // Default codLocal 1 (Arica) si no tiene sede
        gastos: planilla.gastos.map((g: MovilidadGasto) => ({
          fechaGasto: g.fechaGasto || now,
          dia: g.dia || now.getDate(),
          mes: g.mes || now.getMonth() + 1,
          anio: g.anio || now.getFullYear(),
          motivo: g.motivo || 'SV',
          origen: g.origen || 'SV',
          destino: g.destino || 'SV',
          montoViaje: g.montoViaje,
          montoDia: g.montoDia,
        })),
      }

      // Insertar en tabla principal de planillas
      log.info('Insertando planilla en SQL Server...')
      await sqlService.insertMovilidadPlanilla(sqlData)

      // Siempre insertar en CntCtaCajaChicaDocumentosIA si tiene caja chica o rendición
      if (sqlData.nroCajaChica || sqlData.nroRendicion) {
        log.info('Insertando planilla en CntCtaCajaChicaDocumentosIA...')
        await sqlService.insertMovilidadEnDocumentosIA(sqlData)
      }

      log.info('SQL Server - Sincronización completada')
    } catch (error: any) {
      log.error('Error al sincronizar con SQL Server', { message: error.message })
      throw new Error('Error al sincronizar con SQL Server')
    } finally {
      // SIEMPRE cerrar conexión
      if (sqlService) {
        try {
          await sqlService.close()
        } catch (closeError) {
          log.error('Error cerrando conexión SQL Server', closeError)
        }
      }
    }
  }
}
