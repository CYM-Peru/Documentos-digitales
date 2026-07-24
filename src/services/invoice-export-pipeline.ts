import { GoogleSheetsService } from '@/services/google-sheets'
import { SqlServerService } from '@/services/sqlserver'
import { N8nService } from '@/services/n8n'
import { decryptObject, decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'

const log = createLogger('services/invoice-export-pipeline')

// Configuración de pestañas personalizadas por email de usuario
// Mapea email → nombre de pestaña en Google Sheets
const USER_SHEET_MAP: Record<string, string> = {
  'aarroyo@azaleia.com.pe': 'Amanda',
}

/**
 * Service for exporting invoices to multiple destinations
 * Orchestrates: Google Sheets + SQL Server + n8n webhook
 * Each export runs independently with its own error handling
 */
export class InvoiceExportPipeline {
  /**
   * Export an invoice to all configured destinations
   * @param invoice - Invoice with all relations (user, organization)
   * @param settings - Organization settings with credentials
   * @param imageUrl - Relative image URL (will be converted to absolute)
   */
  static async exportInvoice(invoice: any, settings: any, imageUrl: string): Promise<void> {
    const absoluteImageUrl = `${process.env.NEXTAUTH_URL}${imageUrl}`

    // ═══════════════════════════════════════════════════════════════════
    // GOOGLE SHEETS EXPORT
    // ═══════════════════════════════════════════════════════════════════
    await this.exportToGoogleSheets(invoice, settings, absoluteImageUrl)

    // ═══════════════════════════════════════════════════════════════════
    // SQL SERVER EXPORT
    // ═══════════════════════════════════════════════════════════════════
    await this.exportToSqlServer(invoice, settings)

    // ═══════════════════════════════════════════════════════════════════
    // N8N WEBHOOK EXPORT
    // ═══════════════════════════════════════════════════════════════════
    await this.exportToN8n(invoice, settings, absoluteImageUrl)
  }

  /**
   * Export to Google Sheets (main sheet + user-specific sheet if needed)
   */
  private static async exportToGoogleSheets(invoice: any, settings: any, imageUrl: string): Promise<void> {
    log.info('Verificando configuración Google Sheets...', {
      hasServiceAccount: !!settings.googleServiceAccount,
      sheetsId: settings.googleSheetsId,
    })

    if (!settings.googleServiceAccount || !settings.googleSheetsId) {
      log.info('Google Sheets - No configurado')
      return
    }

    try {
      log.info('Iniciando envío a Google Sheets...')

      const googleService = new GoogleSheetsService({
        serviceAccount: decryptObject(settings.googleServiceAccount),
        sheetsId: settings.googleSheetsId,
        driveFolderId: settings.googleDriveFolderId,
      })

      const invoiceData = {
        id: invoice.id,
        status: invoice.status,
        vendorName: invoice.vendorName ?? undefined,
        invoiceNumber: invoice.invoiceNumber ?? undefined,
        invoiceDate: invoice.invoiceDate ?? undefined,
        totalAmount: invoice.totalAmount != null ? Number(invoice.totalAmount) : undefined,
        currency: invoice.currency ?? undefined,
        taxAmount: invoice.taxAmount != null ? Number(invoice.taxAmount) : undefined,
        imageUrl,
        createdAt: invoice.createdAt,
        documentType: invoice.documentType ?? undefined,
        documentTypeCode: invoice.documentTypeCode ?? undefined,
        rucEmisor: invoice.rucEmisor ?? undefined,
        razonSocialEmisor: invoice.razonSocialEmisor ?? undefined,
        domicilioFiscalEmisor: invoice.domicilioFiscalEmisor ?? undefined,
        rucReceptor: invoice.rucReceptor ?? undefined,
        dniReceptor: invoice.dniReceptor ?? undefined,
        razonSocialReceptor: invoice.razonSocialReceptor ?? undefined,
        serieNumero: invoice.serieNumero ?? undefined,
        subtotal: invoice.subtotal != null ? Number(invoice.subtotal) : undefined,
        igvTasa: invoice.igvTasa != null ? Number(invoice.igvTasa) : undefined,
        igvMonto: invoice.igvMonto != null ? Number(invoice.igvMonto) : undefined,
        sunatVerified: invoice.sunatVerified ?? undefined,
        sunatEstadoCp: invoice.sunatEstadoCp ?? undefined,
        sunatEstadoRuc: invoice.sunatEstadoRuc ?? undefined,
        sunatObservaciones: invoice.sunatObservaciones ?? undefined,
        sunatVerifiedAt: invoice.sunatVerifiedAt ?? undefined,
        userName: invoice.user?.name ?? undefined,
        userEmail: invoice.user?.email ?? undefined,
      }

      // Append to main sheet
      log.info('Agregando factura a Google Sheets...')
      const rowId = await googleService.appendInvoice(invoiceData)
      log.info('Invoice agregado a Google Sheets', { rowId })

      // Pestaña personalizada si el usuario tiene una configurada
      const userSheet = invoice.user?.email ? USER_SHEET_MAP[invoice.user.email] : null
      if (userSheet) {
        log.info(`Usuario con pestaña personalizada: ${userSheet}`)
        try {
          await googleService.createUserSheet(userSheet)
          await googleService.appendInvoiceToUserSheet(invoiceData, userSheet)
          log.info(`Factura guardada en pestaña "${userSheet}"`)
        } catch (sheetError) {
          log.error(`Error guardando en pestaña ${userSheet} (no crítico)`, sheetError)
        }
      }

      // Update invoice with googleSheetsRowId
      const { prisma } = await import('@/lib/prisma')
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { googleSheetsRowId: rowId },
      })
      log.info('Invoice actualizado con googleSheetsRowId')
    } catch (error: any) {
      log.error('Google Sheets error', { message: error?.message, stack: error?.stack })
      // No fallar el proceso completo si Google Sheets falla
    }
  }

  /**
   * Export to SQL Server (CntCtaRendicionDocumentosIA or CntCtaCajaChicaDocumentosIA)
   */
  private static async exportToSqlServer(invoice: any, settings: any): Promise<void> {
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

    // Gate: solo exportar documentos con caja chica / rendición asignada.
    // Sin esta asignación el documento aún no tiene destino contable definido,
    // así que no debe ir a la tabla intermedia.
    const tipoOp = invoice.tipoOperacion
    const tieneAsignacion =
      (tipoOp === 'RENDICION' || tipoOp === 'CAJA_CHICA') &&
      invoice.nroRendicion != null &&
      String(invoice.nroRendicion).trim().length > 0
    if (!tieneAsignacion) {
      log.info('SQL Server - Documento sin asignación (rendición/caja chica) — NO se exporta a la tabla intermedia', {
        invoiceId: invoice.id,
        tipoOperacion: tipoOp,
        nroRendicion: invoice.nroRendicion,
      })
      return
    }

    log.info('Iniciando envío a SQL Server...')
    let sqlService: SqlServerService | null = null

    try {
      sqlService = new SqlServerService({
        server: decrypt(settings.sqlServerHost),
        database: settings.sqlServerDatabase,
        user: decrypt(settings.sqlServerUser),
        password: decrypt(settings.sqlServerPassword),
        port: settings.sqlServerPort || 1433,
        encrypt: settings.sqlServerEncrypt,
        trustServerCertificate: settings.sqlServerTrustCert,
      })

      // Extraer items de ocrData si existen
      let items:
        | Array<{
            itemNumber: number
            cantidad: number
            descripcion: string
            codigoProducto?: string
            precioUnitario: number
            totalItem: number
          }>
        | undefined

      if (invoice.ocrData && typeof invoice.ocrData === 'object') {
        const ocrData = invoice.ocrData as any
        if (ocrData.rawData?.items && Array.isArray(ocrData.rawData.items) && ocrData.rawData.items.length > 0) {
          items = ocrData.rawData.items.map((item: any, index: number) => {
            // Buscar precio unitario en múltiples campos
            const precioUnitario = item.precioVentaUnitario || item.valorUnitario || item.valorVenta || 0
            const cantidad = item.cantidad || 0
            // Calcular total del item si no está disponible
            const totalItem = item.totalItem || precioUnitario * cantidad

            return {
              itemNumber: item.numero || index + 1,
              cantidad: cantidad,
              descripcion: item.descripcion || '',
              codigoProducto: item.codigoProducto || undefined,
              precioUnitario: precioUnitario,
              totalItem: totalItem,
            }
          })

          if (items) {
            log.info('SQL Server - Enviando items', { count: items.length })
          }
        }
      }

      // Preparar datos para SQL Server
      const invoiceData = {
        id: invoice.id,
        status: invoice.status,
        invoiceDate: invoice.invoiceDate ?? undefined,
        rucEmisor: invoice.rucEmisor ?? undefined,
        razonSocialEmisor: invoice.razonSocialEmisor ?? undefined,
        serieNumero: invoice.serieNumero ?? undefined,
        documentType: invoice.documentType ?? undefined,
        documentTypeCode: invoice.documentTypeCode ?? undefined,
        subtotal: invoice.subtotal != null ? Number(invoice.subtotal) : undefined,
        igvMonto: invoice.igvMonto != null ? Number(invoice.igvMonto) : undefined,
        totalAmount: invoice.totalAmount != null ? Number(invoice.totalAmount) : undefined,
        currency: invoice.currency ?? undefined,
        sunatVerified: invoice.sunatVerified ?? undefined,
        sunatEstadoCp: invoice.sunatEstadoCp ?? undefined,
        nroRendicion: invoice.nroRendicion ?? undefined,
        codLocal: invoice.codLocal ?? undefined,
        usuario: invoice.user?.email || undefined,
        resumenItems: invoice.resumenItems ?? undefined,
        glosaEditada: invoice.glosaEditada ?? undefined,
        conceptoGasto: invoice.conceptoGasto ?? undefined,
        items: items,
      }

      let rowsInserted: number
      if (invoice.tipoOperacion === 'CAJA_CHICA') {
        log.info('SQL Server - Insertando en CntCtaCajaChicaDocumentosIA')
        rowsInserted = await sqlService.insertCajaChicaInvoice(invoiceData)
      } else {
        log.info('SQL Server - Insertando en CntCtaRendicionDocumentosIA')
        rowsInserted = await sqlService.insertInvoice(invoiceData)
      }

      if (rowsInserted === 0) {
        // La validación rechazó el documento — registrar en la BD para que el usuario lo vea
        log.warn('SQL Server - Documento rechazado por validación (0 filas insertadas)', {
          invoiceId: invoice.id,
        })
        await this.updateSyncStatus(
          invoice.id,
          'RECHAZADO: Campos faltantes para SQL Server (fecha, serie, monto o RUC)'
        )
      } else {
        log.info('SQL Server - Filas insertadas correctamente', { rowsInserted })
        await this.updateSyncStatus(invoice.id, null) // Limpiar observación de sync si existía
      }
    } catch (error: any) {
      log.error('SQL Server error', { message: error.message })
      await this.updateSyncStatus(invoice.id, `ERROR SQL Server: ${error.message?.substring(0, 200)}`)
      // No fallar el proceso completo si SQL Server falla
    } finally {
      // SIEMPRE cerrar conexión, haya o no error
      if (sqlService) {
        try {
          await sqlService.close()
        } catch (closeError) {
          log.error('Error cerrando conexión SQL Server', closeError)
        }
      }
    }
  }

  /**
   * Update sync status on the invoice observacion field
   * Appends SQL Server sync info so the user can see failures
   */
  private static async updateSyncStatus(invoiceId: string, syncError: string | null): Promise<void> {
    try {
      const { prisma } = await import('@/lib/prisma')
      const invoice = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        select: { observacion: true },
      })

      // Limpiar observaciones de sync previas
      let existingObs = invoice?.observacion || ''
      existingObs = existingObs.replace(/\s*\[SQL Server:.*?\]/g, '').trim()

      const newObs = syncError ? `${existingObs} [SQL Server: ${syncError}]`.trim() : existingObs || null

      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { observacion: newObs },
      })
    } catch (error) {
      log.error('Error actualizando sync status', error)
    }
  }

  /**
   * Export to n8n webhook
   */
  private static async exportToN8n(invoice: any, settings: any, imageUrl: string): Promise<void> {
    if (!settings.n8nWebhookUrl) {
      log.info('n8n - No configurado')
      return
    }

    try {
      const n8nService = new N8nService(settings.n8nWebhookUrl)

      const executionId = await n8nService.sendInvoiceProcessed({
        invoiceId: invoice.id,
        organizationId: invoice.organizationId,
        vendorName: invoice.vendorName ?? undefined,
        invoiceNumber: invoice.invoiceNumber ?? undefined,
        totalAmount: invoice.totalAmount != null ? Number(invoice.totalAmount) : undefined,
        status: 'COMPLETED',
        imageUrl,
      })

      if (executionId) {
        const { prisma } = await import('@/lib/prisma')
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: { n8nExecutionId: executionId },
        })
        log.info('n8n - Execution ID guardado', { executionId })
      }
    } catch (error) {
      log.error('n8n webhook error', error)
      // No fallar el proceso completo si n8n falla
    }
  }
}
