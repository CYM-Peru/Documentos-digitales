import sql from 'mssql'
import { SqlServerBase } from './base'
import { createLogger } from '@/lib/logger'
import { COMPANY_INFO } from '@/lib/constants'
import { roundMoney } from '@/lib/money'

const log = createLogger('GastoReparableRepository')

/** RUC y razón social por defecto para gastos reparables */
const GR_DEFAULTS = {
  ruc: COMPANY_INFO.gastoReparable.ruc, // 90000000006
  razonSocial: COMPANY_INFO.gastoReparable.razonSocial,
  codLocal: '1', // Default: Arica
} as const

interface GastoReparableData {
  id: string
  nroPlanilla?: string
  razonSocial?: string
  ruc?: string
  periodo?: string
  fechaEmision?: Date
  nombresApellidos?: string
  cargo?: string
  dni?: string
  centroCosto?: string
  totalGeneral: number
  usuario: string
  nroRendicion?: string
  nroCajaChica?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  codLocal?: string
  moneda?: string
  items: Array<{
    fechaGasto?: Date
    dia?: number
    mes?: number
    anio?: number
    tipoDoc?: string
    concepto?: string
    tipoGasto?: string
    importe: number
  }>
}

/**
 * Repository for Gasto Reparable operations
 * Handles CntCtaGastoReparablePlanillas, CntCtaGastoReparableItems, and DocumentosIA tables
 */
export class GastoReparableRepository extends SqlServerBase {
  /**
   * Inserta una planilla de gastos reparables en SQL Server
   * Usa transacciones para garantizar consistencia
   */
  async insertGastoReparablePlanilla(data: GastoReparableData): Promise<void> {
    try {
      log.info('Insertando planilla de gastos reparables...', {
        id: data.id,
        nroPlanilla: data.nroPlanilla,
        totalGeneral: data.totalGeneral,
        itemsCount: data.items.length,
        tipoOperacion: data.tipoOperacion,
      })

      // Gate de validación: rechazar si totalGeneral <= 0
      if (!data.totalGeneral || data.totalGeneral <= 0) {
        log.warn(`Gasto reparable ${data.id} rechazado para SQL Server: totalGeneral inválido (${data.totalGeneral})`)
        return
      }

      const pool = await this.getPool()
      const transaction = new sql.Transaction(pool)

      await transaction.begin()

      try {
        // Defaults para evitar NULLs en SQL Server
        const now = new Date()
        const codLocalInt = parseInt(String(data.codLocal || GR_DEFAULTS.codLocal), 10)

        // Insertar planilla en CntCtaGastoReparablePlanillas - SIN NULLS
        await transaction
          .request()
          .input('ID', sql.NVarChar(255), data.id)
          .input('NroPlanilla', sql.NVarChar(50), data.nroPlanilla || 'S/N')
          .input('RazonSocial', sql.NVarChar(255), data.razonSocial || GR_DEFAULTS.razonSocial)
          .input('RUC', sql.NVarChar(11), data.ruc || GR_DEFAULTS.ruc)
          .input(
            'Periodo',
            sql.NVarChar(50),
            data.periodo || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
          )
          .input('FechaEmision', sql.DateTime, data.fechaEmision || now)
          .input('NombresApellidos', sql.NVarChar(255), data.nombresApellidos || 'SV')
          .input('Cargo', sql.NVarChar(100), data.cargo || 'SV')
          .input('DNI', sql.NVarChar(8), data.dni || '00000000')
          .input('CentroCosto', sql.NVarChar(100), data.centroCosto || 'SV')
          .input('TotalGeneral', sql.Decimal(18, 2), roundMoney(data.totalGeneral))
          .input('Usuario', sql.NVarChar(100), data.usuario || 'SV')
          .input('NroRendicion', sql.NVarChar(50), data.nroRendicion || '')
          .input('NroCajaChica', sql.NVarChar(50), data.nroCajaChica || '')
          .input('TipoOperacion', sql.NVarChar(20), data.tipoOperacion || 'CAJA_CHICA')
          .input('CodLocal', sql.Int, codLocalInt).query(`
            INSERT INTO [dbo].[CntCtaGastoReparablePlanillas]
            ([ID], [NroPlanilla], [RazonSocial], [RUC], [Periodo], [FechaEmision],
             [NombresApellidos], [Cargo], [DNI], [CentroCosto],
             [TotalGeneral], [Usuario], [FechaCreacion],
             [NroRendicion], [NroCajaChica], [TipoOperacion], [CodLocal])
            VALUES
            (@ID, @NroPlanilla, @RazonSocial, @RUC, @Periodo, @FechaEmision,
             @NombresApellidos, @Cargo, @DNI, @CentroCosto,
             @TotalGeneral, @Usuario, GETDATE(),
             @NroRendicion, @NroCajaChica, @TipoOperacion, @CodLocal)
          `)

        log.info('Planilla insertada en CntCtaGastoReparablePlanillas', {
          ruc: data.ruc || GR_DEFAULTS.ruc,
          codLocal: codLocalInt,
        })

        // Insertar items en CntCtaGastoReparableItems - SIN NULLS
        for (const item of data.items) {
          const fechaItem = item.fechaGasto || now
          await transaction
            .request()
            .input('PlanillaID', sql.NVarChar(255), data.id)
            .input('FechaGasto', sql.DateTime, fechaItem)
            .input('Dia', sql.Int, item.dia || fechaItem.getDate())
            .input('Mes', sql.Int, item.mes || fechaItem.getMonth() + 1)
            .input('Anio', sql.Int, item.anio || fechaItem.getFullYear())
            .input('TipoDoc', sql.NVarChar(50), item.tipoDoc || 'SV')
            .input('Concepto', sql.NVarChar(255), item.concepto || 'SV')
            .input('TipoGasto', sql.NVarChar(100), item.tipoGasto || 'SV')
            .input('Importe', sql.Decimal(18, 2), roundMoney(item.importe)).query(`
              INSERT INTO [dbo].[CntCtaGastoReparableItems]
              ([PlanillaID], [FechaGasto], [Dia], [Mes], [Anio],
               [TipoDoc], [Concepto], [TipoGasto], [Importe], [FechaCreacion])
              VALUES
              (@PlanillaID, @FechaGasto, @Dia, @Mes, @Anio,
               @TipoDoc, @Concepto, @TipoGasto, @Importe, GETDATE())
            `)
        }

        log.info(`${data.items.length} items insertados en CntCtaGastoReparableItems`)

        await transaction.commit()
        log.info('Transacción completada para gastos reparables')
      } catch (error) {
        await transaction.rollback()
        throw error
      }
    } catch (error: any) {
      log.error('Error al insertar planilla de gastos reparables', error)
      throw new Error(`Failed to insert gasto reparable planilla: ${error.message}`)
    }
  }

  /**
   * Inserta una planilla de gastos reparables en CntCtaRendicionDocumentosIA o CntCtaCajaChicaDocumentosIA
   * Usa la lógica compartida upsertDocumentosIA del base
   */
  async insertGastoReparableEnDocumentosIA(data: GastoReparableData): Promise<void> {
    try {
      log.info('Insertando gasto reparable en DocumentosIA...')

      // Determinar tabla según tipo de operación
      const isRendicion = data.tipoOperacion === 'RENDICION'
      const tableName = isRendicion ? 'CntCtaRendicionDocumentosIA' : 'CntCtaCajaChicaDocumentosIA'
      const nroRend = isRendicion ? data.nroRendicion : data.nroCajaChica

      log.info('Gasto reparable en DocumentosIA', {
        tipoOperacion: data.tipoOperacion,
        tableName,
        nroRend,
      })

      if (!nroRend) {
        log.warn('Sin número de rendición/caja chica, no se inserta en DocumentosIA')
        return
      }

      // Construir descripción con items
      let descripcion = `GASTOS REPARABLES - ${data.nombresApellidos || 'N/A'}`
      if (data.items.length > 0) {
        const conceptos = data.items
          .map((item) => item.concepto)
          .filter((c) => c)
          .slice(0, 3)
        if (conceptos.length > 0) {
          descripcion += ` (${conceptos.join(', ')}${data.items.length > 3 ? '...' : ''})`
        }
      }

      // Serie-Número para gastos reparables (ej: GR-001)
      const serieNumero = data.nroPlanilla ? `GR-${data.nroPlanilla}` : 'GR-SN'
      const tipoDocumento = 'GASTO REPARABLE'
      const cantidadItems = data.items.length
      const totalFactura = data.totalGeneral
      const usuario = data.usuario.substring(0, 100)

      // codLocal nunca debe ser null
      const codLocalInt = parseInt(String(data.codLocal || GR_DEFAULTS.codLocal), 10)

      // Usar método compartido para UPSERT - SIN NULLS
      await this.upsertDocumentosIA({
        id: data.id,
        tableName,
        data: {
          fecha: data.fechaEmision || new Date(),
          estado: 'COMPLETED',
          rucEmisor: isRendicion ? data.dni || '00000000' : data.dni ? parseFloat(data.dni) : 0,
          razonSocialEmisor: data.nombresApellidos || 'SV',
          serieNumero,
          tipoDocumento,
          cantidadItems,
          descripcionProducto: descripcion.substring(0, 255),
          totalFactura,
          nroRend: parseInt(nroRend),
          usuario,
          codLocal: codLocalInt,
          moneda: data.moneda, // Propaga USD/PEN si viene seteado
        },
      })

      log.info(`Registro insertado/actualizado en ${tableName} con ${data.items.length} items`)
    } catch (error: any) {
      log.error('Error al insertar gasto reparable en DocumentosIA', error)
      throw new Error(`Failed to insert gasto reparable into DocumentosIA: ${error.message}`)
    }
  }

  /**
   * Elimina una planilla de gastos reparables de SQL Server
   */
  async deleteGastoReparable(planillaId: string, tipoOperacion?: string): Promise<boolean> {
    try {
      log.info(`Eliminando gasto reparable: ${planillaId}`)
      const pool = await this.getPool()

      // 1. Eliminar items de gastos reparables
      await pool
        .request()
        .input('PlanillaID', sql.NVarChar(255), planillaId)
        .query(`DELETE FROM [dbo].[CntCtaGastoReparableItems] WHERE [PlanillaID] = @PlanillaID`)

      // 2. Eliminar la planilla principal
      const result = await pool
        .request()
        .input('PlanillaID', sql.NVarChar(255), planillaId)
        .query(`DELETE FROM [dbo].[CntCtaGastoReparablePlanillas] WHERE [ID] = @PlanillaID`)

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
      log.info(`Gasto reparable ${deleted ? 'eliminado' : 'no encontrado'}`)
      return deleted
    } catch (error: any) {
      log.error('Error al eliminar gasto reparable', error)
      throw new Error(`Failed to delete gasto reparable from SQL Server: ${error.message}`)
    }
  }
}
