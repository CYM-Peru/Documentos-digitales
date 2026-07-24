import sql from 'mssql'
import { SqlServerBase, MovilidadPlanillaData } from './base'
import { createLogger } from '@/lib/logger'
import { roundMoney } from '@/lib/money'

const log = createLogger('MovilidadRepository')

/**
 * Repository for Mobility operations
 * Handles CntCtaMovilidadPlanillas, CntCtaMovilidadGastos, and DocumentosIA tables
 */
export class MovilidadRepository extends SqlServerBase {
  /**
   * Inserta una planilla de movilidad en las tablas CntCtaMovilidadPlanillas y CntCtaMovilidadGastos
   * Usa UPSERT: si ya existe la actualiza, si no la inserta
   * FIX: Ahora usa transacciones para garantizar consistencia
   */
  async insertMovilidadPlanilla(planilla: MovilidadPlanillaData): Promise<number> {
    try {
      log.info(`Insertando/actualizando planilla de movilidad: ${planilla.id}`)

      // Gate de validación: rechazar si totalGeneral <= 0
      if (!planilla.totalGeneral || planilla.totalGeneral <= 0) {
        log.warn(
          `Planilla movilidad ${planilla.id} rechazada para SQL Server: totalGeneral inválido (${planilla.totalGeneral})`
        )
        return 0
      }

      const pool = await this.getPool()
      const transaction = new sql.Transaction(pool)

      await transaction.begin()

      try {
        // Sanitizar campos - NO usar valores por defecto inventados
        const nroPlanilla = this.sanitizeRequired(planilla.nroPlanilla, 50)
        const razonSocial = this.sanitizeRequired(planilla.razonSocial, 255)
        const ruc = this.sanitizeRequired(planilla.ruc, 50)
        const periodo = this.sanitizeRequired(planilla.periodo, 100)
        const nombresApellidos = this.sanitizeRequired(planilla.nombresApellidos, 255)
        const cargo = this.sanitizeRequired(planilla.cargo, 255)
        const dni = this.sanitizeRequired(planilla.dni, 20)
        const centroCosto = this.sanitizeRequired(planilla.centroCosto, 100)
        const usuario = this.sanitizeRequired(planilla.usuario, 100)
        const estado = this.sanitizeRequired(planilla.estado, 255) || 'PENDIENTE' // Estado sí tiene default válido

        // Validar campos críticos y loguear advertencia si faltan
        const camposCriticos = { nombresApellidos, dni }
        const faltantes = this.validateCriticalFields(camposCriticos, ['nombresApellidos', 'dni'])
        if (faltantes.length > 0) {
          log.warn(
            `Campos vacíos en planilla movilidad ${planilla.id}: ${faltantes.join(', ')}. El documento requiere revisión manual para completar estos campos`
          )
        }
        const nroRend = planilla.nroRendicion ? parseInt(planilla.nroRendicion, 10) : 0
        const nroCajaChica = planilla.nroCajaChica ? parseInt(planilla.nroCajaChica, 10) : 0
        const imageUrl = this.sanitizeString(planilla.imageUrl, 500) // Este puede ser null

        // Verificar si ya existe
        const existsCheck = await transaction
          .request()
          .input('ID', sql.NVarChar(255), planilla.id)
          .query(`SELECT COUNT(*) as count FROM [dbo].[CntCtaMovilidadPlanillas] WHERE [ID] = @ID`)

        const exists = existsCheck.recordset[0].count > 0

        if (exists) {
          // UPDATE si ya existe
          log.info('Planilla ya existe, actualizando...')
          await transaction
            .request()
            .input('ID', sql.NVarChar(255), planilla.id)
            .input('NroPlanilla', sql.NVarChar(50), nroPlanilla)
            .input('RazonSocial', sql.NVarChar(255), razonSocial)
            .input('RUC', sql.NVarChar(50), ruc)
            .input('Periodo', sql.NVarChar(100), periodo)
            .input('FechaEmision', sql.DateTime, planilla.fechaEmision || new Date())
            .input('NombresApellidos', sql.NVarChar(255), nombresApellidos)
            .input('Cargo', sql.NVarChar(255), cargo)
            .input('DNI', sql.NVarChar(20), dni)
            .input('CentroCosto', sql.NVarChar(100), centroCosto)
            .input('TotalViaje', sql.Decimal(18, 2), roundMoney(planilla.totalViaje || 0))
            .input('TotalDia', sql.Decimal(18, 2), roundMoney(planilla.totalDia || 0))
            .input('TotalGeneral', sql.Decimal(18, 2), roundMoney(planilla.totalGeneral || 0))
            .input('Usuario', sql.VarChar(100), usuario)
            .input('NroRend', sql.Int, nroRend)
            .input('NroCajaChica', sql.Int, nroCajaChica)
            .input('TipoOperacion', sql.VarChar(20), planilla.tipoOperacion || 'CAJA_CHICA')
            .input('Estado', sql.NVarChar(255), estado)
            .input('OCRData', sql.NVarChar(sql.MAX), planilla.ocrData ? JSON.stringify(planilla.ocrData) : null)
            .input('ImageUrl', sql.NVarChar(500), imageUrl).query(`
              UPDATE [dbo].[CntCtaMovilidadPlanillas]
              SET [NroPlanilla] = @NroPlanilla,
                  [RazonSocial] = @RazonSocial,
                  [RUC] = @RUC,
                  [Periodo] = @Periodo,
                  [FechaEmision] = @FechaEmision,
                  [NombresApellidos] = @NombresApellidos,
                  [Cargo] = @Cargo,
                  [DNI] = @DNI,
                  [CentroCosto] = @CentroCosto,
                  [TotalViaje] = @TotalViaje,
                  [TotalDia] = @TotalDia,
                  [TotalGeneral] = @TotalGeneral,
                  [Usuario] = @Usuario,
                  [NroRend] = @NroRend,
                  [NroCajaChica] = @NroCajaChica,
                  [TipoOperacion] = @TipoOperacion,
                  [Estado] = @Estado,
                  [OCRData] = @OCRData,
                  [ImageUrl] = @ImageUrl
              WHERE [ID] = @ID
            `)
          log.info('Planilla actualizada en CntCtaMovilidadPlanillas')
        } else {
          // INSERT si no existe
          await transaction
            .request()
            .input('ID', sql.NVarChar(255), planilla.id)
            .input('NroPlanilla', sql.NVarChar(50), nroPlanilla)
            .input('RazonSocial', sql.NVarChar(255), razonSocial)
            .input('RUC', sql.NVarChar(50), ruc)
            .input('Periodo', sql.NVarChar(100), periodo)
            .input('FechaEmision', sql.DateTime, planilla.fechaEmision || new Date())
            .input('NombresApellidos', sql.NVarChar(255), nombresApellidos)
            .input('Cargo', sql.NVarChar(255), cargo)
            .input('DNI', sql.NVarChar(20), dni)
            .input('CentroCosto', sql.NVarChar(100), centroCosto)
            .input('TotalViaje', sql.Decimal(18, 2), roundMoney(planilla.totalViaje || 0))
            .input('TotalDia', sql.Decimal(18, 2), roundMoney(planilla.totalDia || 0))
            .input('TotalGeneral', sql.Decimal(18, 2), roundMoney(planilla.totalGeneral || 0))
            .input('Usuario', sql.VarChar(100), usuario)
            .input('NroRend', sql.Int, nroRend)
            .input('NroCajaChica', sql.Int, nroCajaChica)
            .input('TipoOperacion', sql.VarChar(20), planilla.tipoOperacion || 'CAJA_CHICA')
            .input('Estado', sql.NVarChar(255), estado)
            .input('OCRData', sql.NVarChar(sql.MAX), planilla.ocrData ? JSON.stringify(planilla.ocrData) : null)
            .input('ImageUrl', sql.NVarChar(500), imageUrl).query(`
              INSERT INTO [dbo].[CntCtaMovilidadPlanillas] (
                [ID], [NroPlanilla], [RazonSocial], [RUC], [Periodo], [FechaEmision],
                [NombresApellidos], [Cargo], [DNI], [CentroCosto],
                [TotalViaje], [TotalDia], [TotalGeneral],
                [Usuario], [NroRend], [NroCajaChica], [TipoOperacion], [Estado],
                [OCRData], [ImageUrl]
              ) VALUES (
                @ID, @NroPlanilla, @RazonSocial, @RUC, @Periodo, @FechaEmision,
                @NombresApellidos, @Cargo, @DNI, @CentroCosto,
                @TotalViaje, @TotalDia, @TotalGeneral,
                @Usuario, @NroRend, @NroCajaChica, @TipoOperacion, @Estado,
                @OCRData, @ImageUrl
              )
            `)
          log.info('Planilla insertada en CntCtaMovilidadPlanillas')
        }

        // Eliminar gastos anteriores si existen (para re-insertar los actualizados)
        if (exists) {
          await transaction
            .request()
            .input('PlanillaID', sql.NVarChar(255), planilla.id)
            .query(`DELETE FROM [dbo].[CntCtaMovilidadGastos] WHERE [PlanillaID] = @PlanillaID`)
          log.info('Gastos anteriores eliminados')
        }

        // Insertar gastos (detalles)
        if (planilla.gastos && planilla.gastos.length > 0) {
          log.info(`Insertando ${planilla.gastos.length} gastos...`)
          const now = new Date()

          for (const gasto of planilla.gastos) {
            const fechaGasto = gasto.fechaGasto || now
            const motivo = this.sanitizeString(gasto.motivo, 500) || 'SV'
            const origen = this.sanitizeString(gasto.origen, 255) || 'SV'
            const destino = this.sanitizeString(gasto.destino, 255) || 'SV'

            await transaction
              .request()
              .input('PlanillaID', sql.NVarChar(255), planilla.id)
              .input('FechaGasto', sql.DateTime, fechaGasto)
              .input('Dia', sql.Int, gasto.dia || fechaGasto.getDate())
              .input('Mes', sql.Int, gasto.mes || fechaGasto.getMonth() + 1)
              .input('Anio', sql.Int, gasto.anio || fechaGasto.getFullYear())
              .input('Motivo', sql.NVarChar(500), motivo)
              .input('Origen', sql.NVarChar(255), origen)
              .input('Destino', sql.NVarChar(255), destino)
              .input('MontoViaje', sql.Decimal(18, 2), roundMoney(gasto.montoViaje || 0))
              .input('MontoDia', sql.Decimal(18, 2), roundMoney(gasto.montoDia || 0)).query(`
                INSERT INTO [dbo].[CntCtaMovilidadGastos] (
                  [PlanillaID], [FechaGasto], [Dia], [Mes], [Anio],
                  [Motivo], [Origen], [Destino], [MontoViaje], [MontoDia]
                ) VALUES (
                  @PlanillaID, @FechaGasto, @Dia, @Mes, @Anio,
                  @Motivo, @Origen, @Destino, @MontoViaje, @MontoDia
                )
              `)
          }

          log.info(`${planilla.gastos.length} gastos insertados`)
        }

        await transaction.commit()
        log.info('Transacción completada exitosamente')

        return planilla.gastos?.length || 0
      } catch (error) {
        await transaction.rollback()
        throw error
      }
    } catch (error: any) {
      log.error('Error al insertar planilla de movilidad', error)
      throw new Error(`Failed to insert movilidad planilla into SQL Server: ${error.message}`)
    }
  }

  /**
   * Inserta planilla de movilidad en la tabla correcta según el tipo de operación
   * - RENDICION: va a CntCtaRendicionDocumentosIA
   * - CAJA_CHICA: va a CntCtaCajaChicaDocumentosIA
   * Usa la lógica compartida upsertDocumentosIA del base
   */
  async insertMovilidadEnDocumentosIA(planilla: MovilidadPlanillaData): Promise<void> {
    try {
      // Determinar la tabla correcta según el tipo de operación
      const isRendicion = planilla.tipoOperacion === 'RENDICION'
      const tableName = isRendicion ? 'CntCtaRendicionDocumentosIA' : 'CntCtaCajaChicaDocumentosIA'

      log.info(`Insertando/actualizando planilla en ${tableName}: ${planilla.id}`, {
        tipoOperacion: planilla.tipoOperacion,
        nroRendicion: planilla.nroRendicion,
        nroCajaChica: planilla.nroCajaChica,
      })

      // RUC fijo para planillas de movilidad: 90000000004
      const rucEmisor = '90000000004'
      const razonSocialEmisor = this.sanitizeString(planilla.razonSocial, 255)
      const serieNumero = this.sanitizeString(planilla.nroPlanilla || 'MOVILIDAD', 255)
      const tipoDocumento = this.sanitizeString('PLANILLA MOVILIDAD', 255)
      const usuario = this.sanitizeString(planilla.usuario, 100)

      // Determinar el número de rendición o caja chica según el tipo
      const nroRend = isRendicion
        ? planilla.nroRendicion
          ? parseInt(planilla.nroRendicion, 10)
          : 0
        : planilla.nroCajaChica
          ? parseInt(planilla.nroCajaChica, 10)
          : 0

      // Calcular totales
      const cantidadItems = planilla.gastos?.length || 0
      const totalFactura = planilla.totalGeneral || 0

      // Generar descripción estandarizada: "Gastos de movilidad - {NombresApellidos}"
      const nombrePersona = planilla.nombresApellidos || 'Sin nombre'
      const descripcion = this.sanitizeString(`Gastos de movilidad - ${nombrePersona}`, 255) || 'Gastos de movilidad'

      // codLocal nunca debe ser null - default 1 (Arica)
      const codLocalInt = planilla.codLocal ? parseInt(String(planilla.codLocal), 10) : 1

      // Usar método compartido para UPSERT - SIN NULLS
      await this.upsertDocumentosIA({
        id: planilla.id,
        tableName,
        data: {
          fecha: planilla.fechaEmision || new Date(),
          estado: 'COMPLETED',
          rucEmisor: isRendicion ? rucEmisor : parseFloat(rucEmisor),
          razonSocialEmisor: razonSocialEmisor || 'SV',
          serieNumero: serieNumero || 'MOVILIDAD',
          tipoDocumento: tipoDocumento || 'PLANILLA MOVILIDAD',
          cantidadItems,
          descripcionProducto: descripcion,
          totalFactura,
          nroRend,
          usuario: usuario || 'SV',
          codLocal: codLocalInt,
        },
      })

      log.info(`Registro insertado/actualizado en ${tableName} con ${cantidadItems} items`)
    } catch (error: any) {
      log.error('Error al insertar planilla en DocumentosIA', error)
      throw new Error(`Failed to insert into DocumentosIA: ${error.message}`)
    }
  }

  /**
   * Obtiene planillas de movilidad por usuario
   */
  async getMovilidadPlanillas(username: string, limit: number = 50): Promise<any[]> {
    try {
      log.info(`Consultando planillas de movilidad para: ${username}`)

      const pool = await this.getPool()
      const result = await pool.request().input('Usuario', sql.VarChar(100), username).input('Limit', sql.Int, limit)
        .query(`
          SELECT TOP (@Limit) *
          FROM [dbo].[CntCtaMovilidadPlanillas]
          WHERE [Usuario] = @Usuario
          ORDER BY [FechaCreacion] DESC
        `)

      log.info(`${result.recordset.length} planillas encontradas`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener planillas de movilidad', error)
      throw new Error(`Failed to get movilidad planillas: ${error.message}`)
    }
  }

  /**
   * Obtiene los gastos de una planilla de movilidad
   */
  async getMovilidadGastos(planillaId: string): Promise<any[]> {
    try {
      const pool = await this.getPool()
      const result = await pool.request().input('PlanillaID', sql.NVarChar(255), planillaId).query(`
          SELECT *
          FROM [dbo].[CntCtaMovilidadGastos]
          WHERE [PlanillaID] = @PlanillaID
          ORDER BY [FechaGasto] ASC, [ID] ASC
        `)

      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener gastos de movilidad', error)
      throw new Error(`Failed to get movilidad gastos: ${error.message}`)
    }
  }

  /**
   * Elimina una planilla de movilidad de SQL Server
   * Elimina de: CntCtaMovilidadPlanillas, CntCtaMovilidadGastos, y las tablas DocumentosIA
   */
  async deletePlanillaMovilidad(planillaId: string, tipoOperacion?: string): Promise<boolean> {
    try {
      log.info(`Eliminando planilla de movilidad: ${planillaId}`)
      const pool = await this.getPool()

      // 1. Eliminar gastos de movilidad
      await pool
        .request()
        .input('PlanillaID', sql.NVarChar(255), planillaId)
        .query(`DELETE FROM [dbo].[CntCtaMovilidadGastos] WHERE [PlanillaID] = @PlanillaID`)

      // 2. Eliminar la planilla principal
      const result = await pool
        .request()
        .input('PlanillaID', sql.NVarChar(255), planillaId)
        .query(`DELETE FROM [dbo].[CntCtaMovilidadPlanillas] WHERE [ID] = @PlanillaID`)

      // 3. Eliminar de DocumentosIA según el tipo de operación
      if (tipoOperacion === 'RENDICION') {
        await pool
          .request()
          .input('ID', sql.NVarChar(255), planillaId)
          .query(`DELETE FROM [dbo].[CntCtaRendicionDocumentosIA] WHERE [ID] = @ID`)
      } else if (tipoOperacion === 'CAJA_CHICA') {
        await pool
          .request()
          .input('ID', sql.NVarChar(255), planillaId)
          .query(`DELETE FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID] = @ID`)
      } else {
        // Si no se sabe el tipo, intentar eliminar de ambas tablas
        await pool
          .request()
          .input('ID', sql.NVarChar(255), planillaId)
          .query(`DELETE FROM [dbo].[CntCtaRendicionDocumentosIA] WHERE [ID] = @ID`)
        await pool
          .request()
          .input('ID', sql.NVarChar(255), planillaId)
          .query(`DELETE FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID] = @ID`)
      }

      const deleted = result.rowsAffected[0] > 0
      log.info(`Planilla ${deleted ? 'eliminada' : 'no encontrada'}`)
      return deleted
    } catch (error: any) {
      log.error('Error al eliminar planilla de movilidad', error)
      throw new Error(`Failed to delete movilidad planilla from SQL Server: ${error.message}`)
    }
  }
}
