import sql from 'mssql'
import { SqlServerBase, InvoiceData } from './base'
import { createLogger } from '@/lib/logger'
import { roundMoney } from '@/lib/money'

const log = createLogger('InvoiceRepository')

/**
 * Repository for Invoice CRUD operations
 * Handles CntCtaRendicionDocumentosIA and CntCtaCajaChicaDocumentosIA tables
 */
export class InvoiceRepository extends SqlServerBase {
  /**
   * Inserta una factura procesada en la tabla CntCtaRendicionDocumentosIA
   *
   * IMPORTANTE: Si la factura tiene items individuales, se insertarán múltiples filas.
   * Si no tiene items, se inserta 1 fila con los datos generales.
   */
  async insertInvoice(invoice: InvoiceData): Promise<number> {
    try {
      log.info(`Insertando factura: ${invoice.id}`)

      // Gate de validación: rechazar datos basura antes de insertar
      const validation = this.validateForSqlInsert({
        totalAmount: invoice.totalAmount,
        invoiceDate: invoice.invoiceDate,
        serieNumero: invoice.serieNumero,
        rucEmisor: invoice.rucEmisor,
        documentTypeCode: invoice.documentTypeCode,
      })
      if (!validation.valid) {
        log.error(`FACTURA RECHAZADA para SQL Server: ${invoice.id}`, {
          errors: validation.errors,
          serieNumero: invoice.serieNumero,
          rucEmisor: invoice.rucEmisor,
          invoiceDate: invoice.invoiceDate,
          totalAmount: invoice.totalAmount,
        })
        return 0
      }

      const pool = await this.getPool()

      // Mapear estado SUNAT
      const sunatVerificado = this.mapSunatVerified(invoice.sunatVerified)
      const estadoSunat = this.mapSunatEstado(invoice.sunatEstadoCp)

      // NUEVA LÓGICA: Solo insertar UNA fila por factura (no una por item)
      log.info('Insertando 1 fila por factura (cabecera con totales)')

      // Determinar descripción: glosa manual del usuario > primer item > resumen OCR > fallback
      let descripcionProducto = 'SIN DETALLE DE ITEMS'
      let cantidadItems = 0

      const glosaManual = (invoice.glosaEditada || invoice.conceptoGasto || '').trim()
      if (glosaManual.length > 0) {
        descripcionProducto = glosaManual
        cantidadItems = invoice.items?.length || 1
      } else if (invoice.items && invoice.items.length > 0) {
        // Si hay items, usar la descripción del primer item
        const primerItem = invoice.items[0]
        descripcionProducto = primerItem.descripcion || 'ITEM SIN DESCRIPCIÓN'
        cantidadItems = invoice.items.length
      } else if (invoice.resumenItems && invoice.resumenItems.trim().length > 0) {
        // Resumen extraído por Gemini: usar como descripción si existe
        descripcionProducto = invoice.resumenItems.trim()
        cantidadItems = 1
      } else if (invoice.documentType?.includes('RECIBO') || invoice.documentType?.includes('HONORARIOS')) {
        descripcionProducto = 'SERVICIO PROFESIONAL'
      }

      // Sanitizar campos - NO usar valores por defecto inventados
      const descripcion = this.sanitizeRequired(descripcionProducto, 255)
      const razonSocial = this.sanitizeRequired(invoice.razonSocialEmisor, 255)
      const tipoDoc = this.sanitizeRequired(invoice.documentType, 255)
      const serieNum = this.sanitizeRequired(invoice.serieNumero, 255)
      const estado = this.sanitizeRequired(invoice.status, 255) || 'PENDIENTE' // Estado sí tiene default válido
      const moneda = this.sanitizeRequired(invoice.currency, 255) || 'PEN' // Moneda sí tiene default válido
      const usuario = this.sanitizeRequired(invoice.usuario, 100)
      const nroRend = invoice.nroRendicion ? parseInt(invoice.nroRendicion, 10) : null
      // RUC debe mantenerse como string para preservar ceros iniciales
      const rucEmisor = this.sanitizeRequired(invoice.rucEmisor, 50)

      // Validar campos críticos y loguear advertencia si faltan
      const camposCriticos = { rucEmisor, razonSocial, serieNum }
      const faltantes = this.validateCriticalFields(camposCriticos, ['rucEmisor', 'razonSocial', 'serieNum'])
      if (faltantes.length > 0) {
        log.warn(
          `Campos vacíos en factura ${invoice.id}: ${faltantes.join(', ')}. El documento requiere revisión manual para completar estos campos`
        )
      }

      // También verificar campos con valor placeholder 'SV'
      const camposSV = Object.entries(camposCriticos)
        .filter(([, val]) => val === 'SV')
        .map(([key]) => key)
      if (camposSV.length > 0) {
        log.warn(`Campos con valor placeholder SV: ${camposSV.join(', ')}`, { invoiceId: invoice.id })
      }

      await pool
        .request()
        .input('ID', sql.NVarChar(255), invoice.id)
        .input('Fecha', sql.DateTime, invoice.invoiceDate)
        .input('Estado', sql.NVarChar(255), estado)
        .input('RUCEmisor', sql.NVarChar(50), this.rucForFloatColumn(invoice.rucEmisor))
        .input('RazonSocialEmisor', sql.NVarChar(255), razonSocial)
        .input('SerieNumero', sql.NVarChar(255), serieNum)
        .input('TipoDocumento', sql.NVarChar(255), tipoDoc)
        .input('CantidadItems', sql.Int, cantidadItems)
        .input('DescripcionProducto', sql.NVarChar(255), descripcion)
        .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(invoice.subtotal || 0))
        .input('IGV', sql.Decimal(18, 2), roundMoney(invoice.igvMonto || 0))
        .input('TotalFactura', sql.Decimal(18, 2), roundMoney(invoice.totalAmount || 0))
        .input('Moneda', sql.NVarChar(255), moneda)
        .input('CodMon', sql.VarChar(5), moneda === 'USD' ? 'USD' : 'PEN')
        .input('SUNATVerificado', sql.NVarChar(255), sunatVerificado)
        .input('EstadoSUNAT', sql.NVarChar(255), estadoSunat)
        .input('NroRend', sql.Int, nroRend)
        .input('Usuario', sql.VarChar(100), usuario).query(`
          SET XACT_ABORT ON;
          BEGIN TRANSACTION;
          -- Idempotente: si el documento ya estaba en el ERP (reenvío/edición/reintento) se reemplaza → no duplica.
          DELETE FROM [dbo].[CntCtaRendicionDocumentosIA] WHERE [ID] = @ID;
          INSERT INTO [dbo].[CntCtaRendicionDocumentosIA] (
            [ID],
            [Fecha],
            [Estado],
            [RUC Emisor],
            [Razón Social Emisor],
            [Serie-Número],
            [Tipo Documento],
            [Cantidad Items],
            [Descripción Producto],
            [Subtotal Factura],
            [IGV],
            [Total Factura],
            [Moneda],
            [CodMon],
            [SUNAT Verificado],
            [Estado SUNAT],
            [NroRend],
            [Usuario]
          ) VALUES (
            @ID,
            @Fecha,
            @Estado,
            @RUCEmisor,
            @RazonSocialEmisor,
            @SerieNumero,
            @TipoDocumento,
            @CantidadItems,
            @DescripcionProducto,
            @SubtotalFactura,
            @IGV,
            @TotalFactura,
            @Moneda,
            @CodMon,
            @SUNATVerificado,
            @EstadoSUNAT,
            @NroRend,
            @Usuario
          );
          COMMIT TRANSACTION;
        `)

      log.info('1 fila insertada correctamente')
      return 1
    } catch (error: any) {
      log.error('Error al insertar factura', error)
      throw new Error(`Failed to insert invoice into SQL Server: ${error.message}`)
    }
  }

  /**
   * Inserta una factura procesada en la tabla CntCtaCajaChicaDocumentosIA
   */
  async insertCajaChicaInvoice(invoice: InvoiceData): Promise<number> {
    try {
      log.info(`Insertando factura de caja chica: ${invoice.id}`)

      // Gate de validación: rechazar datos basura antes de insertar
      const validation = this.validateForSqlInsert({
        totalAmount: invoice.totalAmount,
        invoiceDate: invoice.invoiceDate,
        serieNumero: invoice.serieNumero,
        rucEmisor: invoice.rucEmisor,
        documentTypeCode: invoice.documentTypeCode,
      })
      if (!validation.valid) {
        log.error(`CAJA CHICA RECHAZADA para SQL Server: ${invoice.id}`, {
          errors: validation.errors,
          serieNumero: invoice.serieNumero,
          rucEmisor: invoice.rucEmisor,
          invoiceDate: invoice.invoiceDate,
          totalAmount: invoice.totalAmount,
        })
        return 0
      }

      const pool = await this.getPool()

      // Mapear estado SUNAT
      const sunatVerificado = this.mapSunatVerified(invoice.sunatVerified)
      const estadoSunat = this.mapSunatEstado(invoice.sunatEstadoCp)

      log.info('Insertando 1 fila por factura (cabecera con totales)')

      // Determinar descripción: glosa manual del usuario > items > resumen OCR > fallback inteligente
      let descripcionProducto = 'GASTO DE CAJA CHICA'
      let cantidadItems = 0

      const glosaManualCC = (invoice.glosaEditada || invoice.conceptoGasto || '').trim()
      if (glosaManualCC.length > 0) {
        descripcionProducto = glosaManualCC
        cantidadItems = invoice.items?.length || 1
      } else if (invoice.items && invoice.items.length > 0) {
        // Si hay items, usar el primer item
        const primerItem = invoice.items[0]
        descripcionProducto = primerItem.descripcion || 'VARIOS'
        cantidadItems = invoice.items.length

        // Si hay múltiples items, agregar indicador
        if (cantidadItems > 1) {
          descripcionProducto = `${descripcionProducto} (${cantidadItems} items)`
        }
      } else if (invoice.resumenItems && invoice.resumenItems.trim().length > 0) {
        // Resumen extraído por Gemini
        descripcionProducto = invoice.resumenItems.trim()
        cantidadItems = 1
      } else {
        // Si no hay items, generar descripción inteligente basada en tipo de documento y emisor
        const tipoDoc = invoice.documentType || ''
        const emisor = invoice.razonSocialEmisor || ''

        if (tipoDoc.includes('RECIBO') || tipoDoc.includes('HONORARIOS')) {
          descripcionProducto = 'SERVICIO PROFESIONAL'
          if (emisor) {
            descripcionProducto = `SERVICIO - ${emisor}`
          }
        } else if (tipoDoc.includes('FACTURA')) {
          if (emisor) {
            // Tomar primeras palabras significativas del emisor
            const palabras = emisor.split(' ').slice(0, 3).join(' ')
            descripcionProducto = `COMPRA - ${palabras}`
          } else {
            descripcionProducto = 'COMPRA DE BIENES/SERVICIOS'
          }
        } else if (tipoDoc.includes('BOLETA')) {
          if (emisor) {
            const palabras = emisor.split(' ').slice(0, 3).join(' ')
            descripcionProducto = `COMPRA - ${palabras}`
          } else {
            descripcionProducto = 'COMPRA MENOR'
          }
        } else if (tipoDoc.includes('NOTA')) {
          descripcionProducto = 'NOTA DE CRÉDITO/DÉBITO'
        } else {
          // Fallback: usar razón social del emisor
          if (emisor) {
            const palabras = emisor.split(' ').slice(0, 4).join(' ')
            descripcionProducto = palabras
          }
        }
      }

      // Sanitizar campos - NO usar valores por defecto inventados
      const descripcion = this.sanitizeRequired(descripcionProducto, 255)
      const razonSocial = this.sanitizeRequired(invoice.razonSocialEmisor, 255)
      const tipoDoc = this.sanitizeRequired(invoice.documentType, 255)
      const serieNum = this.sanitizeRequired(invoice.serieNumero, 50)
      const estado = this.sanitizeRequired(invoice.status, 50) || 'PENDIENTE' // Estado sí tiene default válido
      const moneda = this.sanitizeRequired(invoice.currency, 10) || 'PEN' // Moneda sí tiene default válido
      const usuario = this.sanitizeRequired(invoice.usuario, 100)
      const nroCajaChica = invoice.nroRendicion ? parseInt(invoice.nroRendicion, 10) : null
      const rucEmisor = this.sanitizeRequired(invoice.rucEmisor, 20)
      // codLocal es INT en SQL Server, default 1 (Arica) si no tiene sede
      const codLocal = invoice.codLocal ? parseInt(invoice.codLocal, 10) : 1

      // Validar campos críticos y loguear advertencia si faltan
      const camposCriticos = { rucEmisor, razonSocial, serieNum }
      const faltantes = this.validateCriticalFields(camposCriticos, ['rucEmisor', 'razonSocial', 'serieNum'])
      if (faltantes.length > 0) {
        log.warn(
          `Campos vacíos en caja chica ${invoice.id}: ${faltantes.join(', ')}. El documento requiere revisión manual para completar estos campos`
        )
      }

      // También verificar campos con valor placeholder 'SV'
      const camposSV = Object.entries(camposCriticos)
        .filter(([, val]) => val === 'SV')
        .map(([key]) => key)
      if (camposSV.length > 0) {
        log.warn(`Campos con valor placeholder SV: ${camposSV.join(', ')}`, { invoiceId: invoice.id })
      }

      await pool
        .request()
        .input('ID', sql.NVarChar(255), invoice.id)
        .input('Fecha', sql.DateTime, invoice.invoiceDate)
        .input('Estado', sql.NVarChar(255), estado)
        .input('RUCEmisor', sql.NVarChar(50), this.rucForFloatColumn(invoice.rucEmisor))
        .input('RazonSocialEmisor', sql.NVarChar(255), razonSocial)
        .input('SerieNumero', sql.NVarChar(255), serieNum)
        .input('TipoDocumento', sql.NVarChar(255), tipoDoc)
        .input('CantidadItems', sql.Int, cantidadItems)
        .input('DescripcionProducto', sql.NVarChar(255), descripcion)
        .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(invoice.subtotal || 0))
        .input('IGV', sql.Decimal(18, 2), roundMoney(invoice.igvMonto || 0))
        .input('TotalFactura', sql.Decimal(18, 2), roundMoney(invoice.totalAmount || 0))
        .input('Moneda', sql.NVarChar(255), moneda)
        .input('CodMon', sql.VarChar(5), moneda === 'USD' ? 'USD' : 'PEN')
        .input('SUNATVerificado', sql.NVarChar(255), sunatVerificado)
        .input('EstadoSUNAT', sql.NVarChar(255), estadoSunat)
        .input('Usuario', sql.VarChar(100), usuario)
        .input('NroRend', sql.Int, nroCajaChica)
        .input('CodLocal', sql.Int, codLocal).query(`
          SET XACT_ABORT ON;
          BEGIN TRANSACTION;
          -- Idempotente: si el documento ya estaba en el ERP (reenvío/edición/reintento) se reemplaza → no duplica.
          DELETE FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID] = @ID;
          INSERT INTO [dbo].[CntCtaCajaChicaDocumentosIA] (
            [ID],
            [Fecha],
            [Estado],
            [RUC Emisor],
            [Razón Social Emisor],
            [Serie-Número],
            [Tipo Documento],
            [Cantidad Items],
            [Descripción Producto],
            [Subtotal Factura],
            [IGV],
            [Total Factura],
            [Moneda],
            [CodMon],
            [SUNAT Verificado],
            [Estado SUNAT],
            [Usuario],
            [NroRend],
            [CodLocal]
          ) VALUES (
            @ID,
            @Fecha,
            @Estado,
            @RUCEmisor,
            @RazonSocialEmisor,
            @SerieNumero,
            @TipoDocumento,
            @CantidadItems,
            @DescripcionProducto,
            @SubtotalFactura,
            @IGV,
            @TotalFactura,
            @Moneda,
            @CodMon,
            @SUNATVerificado,
            @EstadoSUNAT,
            @Usuario,
            @NroRend,
            @CodLocal
          );
          COMMIT TRANSACTION;
        `)

      log.info('1 fila insertada correctamente en CntCtaCajaChicaDocumentosIA')

      // Actualizar CntCtaCajaChica con el usuario asignado
      if (nroCajaChica && codLocal && usuario) {
        try {
          // Usar email truncado a 50 chars (límite del campo CodUserAsg en SQL Server)
          const usernameForCaja = usuario.toUpperCase().substring(0, 50)

          log.info(
            `Actualizando CntCtaCajaChica: NroRend=${nroCajaChica}, CodLocal=${codLocal}, CodUserAsg=${usernameForCaja}`
          )

          await pool
            .request()
            .input('CodUserAsg', sql.VarChar(50), usernameForCaja)
            .input('NroRend', sql.Int, nroCajaChica)
            .input('CodLocal', sql.Int, codLocal ? parseInt(String(codLocal), 10) : 1).query(`
              UPDATE [dbo].[CntCtaCajaChica]
              SET CodUserAsg = @CodUserAsg
              WHERE NroRend = @NroRend AND CodLocal = @CodLocal
            `)

          log.info('CntCtaCajaChica actualizado con CodUserAsg')
        } catch (updateError: any) {
          // No fallar si la actualización falla, solo loguear el error
          log.error('Error al actualizar CntCtaCajaChica', updateError)
        }
      }

      return 1
    } catch (error: any) {
      log.error('Error al insertar factura de caja chica', error)
      throw new Error(`Failed to insert caja chica invoice into SQL Server: ${error.message}`)
    }
  }

  /**
   * Actualiza una factura existente
   */
  async updateInvoice(invoiceId: string, updates: Partial<InvoiceData>): Promise<void> {
    try {
      log.info(`Actualizando factura: ${invoiceId}`)

      const pool = await this.getPool()

      const setClauses: string[] = []
      const request = pool.request()
      request.input('ID', sql.NVarChar(50), invoiceId)

      if (updates.status) {
        setClauses.push('[Estado] = @Estado')
        request.input('Estado', sql.NVarChar(50), updates.status)
      }

      if (updates.sunatVerified !== undefined) {
        setClauses.push('[SUNAT Verificado] = @SUNATVerificado')
        request.input('SUNATVerificado', sql.NVarChar(20), this.mapSunatVerified(updates.sunatVerified))
      }

      if (updates.sunatEstadoCp) {
        setClauses.push('[Estado SUNAT] = @EstadoSUNAT')
        request.input('EstadoSUNAT', sql.NVarChar(50), this.mapSunatEstado(updates.sunatEstadoCp))
      }

      if (setClauses.length === 0) {
        log.warn('No hay campos para actualizar')
        return
      }

      await request.query(`
        UPDATE [dbo].[CntCtaRendicionDocumentosIA]
        SET ${setClauses.join(', ')}
        WHERE [ID] = @ID
      `)

      log.info('Factura actualizada correctamente')
    } catch (error: any) {
      log.error('Error al actualizar factura', error)
      throw new Error(`Failed to update invoice in SQL Server: ${error.message}`)
    }
  }

  /**
   * Elimina una factura por ID de AMBAS tablas (Rendiciones y Caja Chica)
   */
  async deleteInvoice(invoiceId: string): Promise<number> {
    try {
      log.info(`Eliminando factura de AMBAS tablas: ${invoiceId}`)

      const pool = await this.getPool()

      // Eliminar de CntCtaRendicionDocumentosIA
      const result1 = await pool
        .request()
        .input('ID', sql.NVarChar(255), invoiceId)
        .query('DELETE FROM [dbo].[CntCtaRendicionDocumentosIA] WHERE [ID] = @ID')

      const deletedRendicion = result1.rowsAffected[0] || 0

      // Eliminar de CntCtaCajaChicaDocumentosIA
      const result2 = await pool
        .request()
        .input('ID', sql.NVarChar(255), invoiceId)
        .query('DELETE FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID] = @ID')

      const deletedCajaChica = result2.rowsAffected[0] || 0

      const totalDeleted = deletedRendicion + deletedCajaChica
      log.info(`Factura eliminada: ${deletedRendicion} de Rendiciones, ${deletedCajaChica} de CajaChica`)
      return totalDeleted
    } catch (error: any) {
      log.error('Error al eliminar factura', error)
      throw new Error(`Failed to delete invoice from SQL Server: ${error.message}`)
    }
  }

  /**
   * Verifica si una factura ya existe en AMBAS tablas
   * FIX: Ahora verifica tanto CntCtaRendicionDocumentosIA como CntCtaCajaChicaDocumentosIA
   */
  async invoiceExists(invoiceId: string): Promise<boolean> {
    try {
      const pool = await this.getPool()

      // Verificar en tabla de Rendiciones
      const result1 = await pool
        .request()
        .input('ID', sql.NVarChar(50), invoiceId)
        .query('SELECT COUNT(*) as count FROM [dbo].[CntCtaRendicionDocumentosIA] WHERE [ID] = @ID')

      if (result1.recordset[0].count > 0) {
        return true
      }

      // Verificar en tabla de Caja Chica
      const result2 = await pool
        .request()
        .input('ID', sql.NVarChar(50), invoiceId)
        .query('SELECT COUNT(*) as count FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID] = @ID')

      return result2.recordset[0].count > 0
    } catch (error: any) {
      log.error('Error al verificar existencia', error)
      return false
    }
  }

  /**
   * Obtiene estadísticas de facturas en SQL Server
   */
  async getStats(): Promise<any> {
    try {
      const pool = await this.getPool()
      const result = await pool.request().query(`
        SELECT
          COUNT(DISTINCT [ID]) as totalFacturas,
          COUNT(*) as totalItems,
          SUM(CAST([Total Factura] as DECIMAL(18,2))) as totalMonto,
          COUNT(CASE WHEN [SUNAT Verificado] = 'SI' THEN 1 END) as verificadasSUNAT,
          COUNT(CASE WHEN [Estado SUNAT] = 'VÁLIDO' THEN 1 END) as validasCompleto
        FROM [dbo].[CntCtaRendicionDocumentosIA]
      `)

      return result.recordset[0]
    } catch (error: any) {
      log.error('Error al obtener estadísticas', error)
      throw error
    }
  }
}
