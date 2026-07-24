import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { validateOrigin, CSRF_ERROR_RESPONSE } from '@/lib/csrf'
import { logCrud } from '@/services/audit'
import { sanitizeText } from '@/lib/sanitize'
import { createLogger, getErrorMessage } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { invoiceUpdateSchema } from '@/lib/schemas'

const log = createLogger('api/invoices/[id]')

// Función para obtener el servicio de SQL Server
async function getSqlServerService(): Promise<SqlServerService | null> {
  try {
    const settings = await prisma.organizationSettings.findFirst()
    if (!settings?.sqlServerEnabled || !settings?.sqlServerHost || !settings?.sqlServerUser) {
      return null
    }
    return new SqlServerService({
      server: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase || 'master',
      user: decrypt(settings.sqlServerUser),
      password: decrypt(settings.sqlServerPassword || ''),
      port: settings.sqlServerPort || 1433,
      encrypt: settings.sqlServerEncrypt ?? false,
      trustServerCertificate: settings.sqlServerTrustCert ?? true,
    })
  } catch (error) {
    log.error('Error obteniendo SQL Server service', error)
    return null
  }
}

// GET - Obtener una factura específica
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: params.id },
      include: {
        user: { select: { name: true, email: true } },
      },
    })

    if (!invoice) {
      return NextResponse.json({ error: 'Factura no encontrada' }, { status: 404 })
    }

    // CRÍTICO: Verificar que el usuario pertenece a la misma organización
    if (invoice.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    return NextResponse.json({ success: true, invoice })
  } catch (error) {
    return ApiError.handle(error, 'api/invoices/[id]', 'Error al obtener factura')
  }
}

// PATCH - Actualizar una factura
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const body = await request.json()
    const validation = invoiceUpdateSchema.safeParse(body)
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Datos inválidos', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      )
    }
    const validData = validation.data
    const {
      // Campos de gestión
      observacion,
      conceptoGasto,
      glosaEditada,
      tipoOperacion,
      nroRendicion,
      codLocal,
      imageRotation,
      // Campos de documento (editables)
      rucEmisor,
      razonSocialEmisor,
      serieNumero,
      invoiceDate,
      documentType,
      documentTypeCode,
      // Campos de montos
      subtotal,
      igvMonto,
      igvTasa,
      totalAmount,
      currency,
      // Campos adicionales
      rucReceptor,
      dniReceptor,
      razonSocialReceptor,
      domicilioFiscalEmisor,
      anotacionManuscrita,
      resumenItems,
    } = validData

    // Preparar datos para actualizar en PostgreSQL
    const updateData: Record<string, unknown> = {}

    // Campos de gestión (sanitizados para prevenir XSS)
    if (observacion !== undefined) updateData.observacion = sanitizeText(observacion)
    if (conceptoGasto !== undefined) updateData.conceptoGasto = sanitizeText(conceptoGasto)
    if (glosaEditada !== undefined) updateData.glosaEditada = sanitizeText(glosaEditada)
    if (tipoOperacion !== undefined) updateData.tipoOperacion = tipoOperacion
    if (nroRendicion !== undefined) updateData.nroRendicion = nroRendicion
    if (codLocal !== undefined) updateData.codLocal = codLocal
    if (imageRotation !== undefined) updateData.imageRotation = imageRotation

    // Campos de documento
    if (rucEmisor !== undefined) updateData.rucEmisor = rucEmisor
    if (razonSocialEmisor !== undefined) updateData.razonSocialEmisor = razonSocialEmisor
    if (serieNumero !== undefined) updateData.serieNumero = serieNumero
    if (invoiceDate !== undefined) updateData.invoiceDate = invoiceDate ? new Date(invoiceDate) : null
    if (documentType !== undefined) updateData.documentType = documentType
    if (documentTypeCode !== undefined) updateData.documentTypeCode = documentTypeCode

    // Campos de montos (Zod ya valida tipo number y rango, solo redondear a 2 decimales)
    if (subtotal !== undefined) updateData.subtotal = subtotal !== null ? Math.round(subtotal * 100) / 100 : null
    if (igvMonto !== undefined) updateData.igvMonto = igvMonto !== null ? Math.round(igvMonto * 100) / 100 : null
    if (igvTasa !== undefined) updateData.igvTasa = igvTasa
    if (totalAmount !== undefined)
      updateData.totalAmount = totalAmount !== null ? Math.round(totalAmount * 100) / 100 : null
    if (currency !== undefined) updateData.currency = currency

    // Campos adicionales
    if (rucReceptor !== undefined) updateData.rucReceptor = rucReceptor
    if (dniReceptor !== undefined) updateData.dniReceptor = dniReceptor
    if (razonSocialReceptor !== undefined) updateData.razonSocialReceptor = razonSocialReceptor
    if (domicilioFiscalEmisor !== undefined) updateData.domicilioFiscalEmisor = domicilioFiscalEmisor
    if (anotacionManuscrita !== undefined) updateData.anotacionManuscrita = sanitizeText(anotacionManuscrita)
    if (resumenItems !== undefined) updateData.resumenItems = sanitizeText(resumenItems)

    // Actualizar en PostgreSQL (con org isolation)
    const invoice = await prisma.invoice.update({
      where: { id: params.id, organizationId: session.user.organizationId },
      data: updateData,
      include: {
        user: { select: { name: true, email: true } },
      },
    })

    // Sincronizar con SQL Server si está habilitado
    let sqlServerSynced = false
    try {
      const sqlService = await getSqlServerService()
      if (sqlService) {
        // Determinar la tabla según el tipo de operación
        const isCajaChica = invoice.tipoOperacion === 'CAJA_CHICA'
        const tableName = isCajaChica ? 'CntCtaCajaChicaDocumentosIA' : 'CntCtaRendicionDocumentosIA'

        log.info(`SQL Server - Sincronizando factura ${invoice.id} en ${tableName}`)

        const pool = await (sqlService as any).getPool()

        // Verificar si existe en SQL Server
        const existsCheck = await pool
          .request()
          .input('ID', invoice.id)
          .query(`SELECT COUNT(*) as count FROM [dbo].[${tableName}] WHERE [ID] = @ID`)

        const exists = existsCheck.recordset[0].count > 0

        if (exists) {
          // Actualizar registro existente
          const sql = require('mssql')
          const request = pool.request()
          request.input('ID', sql.NVarChar(255), invoice.id)

          const setClauses: string[] = []

          // Mapear campos de PostgreSQL a SQL Server
          if (invoice.invoiceDate) {
            setClauses.push('[Fecha] = @Fecha')
            request.input('Fecha', sql.DateTime, invoice.invoiceDate)
          }
          if (invoice.rucEmisor !== undefined) {
            setClauses.push('[RUC Emisor] = @RUCEmisor')
            request.input('RUCEmisor', sql.NVarChar(50), invoice.rucEmisor)
          }
          if (invoice.razonSocialEmisor !== undefined) {
            setClauses.push('[Razón Social Emisor] = @RazonSocialEmisor')
            request.input('RazonSocialEmisor', sql.NVarChar(255), invoice.razonSocialEmisor)
          }
          if (invoice.serieNumero !== undefined) {
            setClauses.push('[Serie-Número] = @SerieNumero')
            request.input('SerieNumero', sql.NVarChar(255), invoice.serieNumero)
          }
          if (invoice.documentType !== undefined) {
            setClauses.push('[Tipo Documento] = @TipoDocumento')
            request.input('TipoDocumento', sql.NVarChar(255), invoice.documentType)
          }
          if (invoice.subtotal !== undefined) {
            setClauses.push('[Subtotal Factura] = @Subtotal')
            request.input('Subtotal', sql.Decimal(18, 2), invoice.subtotal)
          }
          if (invoice.igvMonto !== undefined) {
            setClauses.push('[IGV] = @IGV')
            request.input('IGV', sql.Decimal(18, 2), invoice.igvMonto)
          }
          if (invoice.totalAmount !== undefined) {
            setClauses.push('[Total Factura] = @TotalFactura')
            request.input('TotalFactura', sql.Decimal(18, 2), invoice.totalAmount)
          }
          if (invoice.currency !== undefined) {
            setClauses.push('[Moneda] = @Moneda')
            request.input('Moneda', sql.NVarChar(10), invoice.currency)
          }
          if (invoice.nroRendicion !== undefined) {
            setClauses.push('[NroRend] = @NroRend')
            request.input('NroRend', sql.Int, invoice.nroRendicion ? parseInt(invoice.nroRendicion, 10) : null)
          }
          if (isCajaChica && invoice.codLocal !== undefined) {
            setClauses.push('[CodLocal] = @CodLocal')
            request.input('CodLocal', sql.Int, invoice.codLocal ? parseInt(String(invoice.codLocal), 10) : 1)
          }
          // Descripción/Concepto
          if (invoice.conceptoGasto || invoice.glosaEditada) {
            setClauses.push('[Descripción Producto] = @Descripcion')
            request.input('Descripcion', sql.NVarChar(255), invoice.glosaEditada || invoice.conceptoGasto || '')
          }

          if (setClauses.length > 0) {
            await request.query(`
              UPDATE [dbo].[${tableName}]
              SET ${setClauses.join(', ')}
              WHERE [ID] = @ID
            `)
            sqlServerSynced = true
            log.info(`SQL Server - Factura ${invoice.id} actualizada en ${tableName}`)
          }
        } else {
          // La factura NO existe en SQL Server (fue rechazada por datos incompletos en el OCR inicial).
          // Si ahora tiene los campos requeridos, insertarla por primera vez (re-export).
          const hasRequiredFields =
            invoice.totalAmount != null &&
            Number(invoice.totalAmount) > 0 &&
            invoice.serieNumero != null &&
            invoice.serieNumero !== '' &&
            invoice.invoiceDate != null

          if (hasRequiredFields) {
            log.info(`SQL Server - Factura ${invoice.id} no existía, re-exportando con datos corregidos`)

            // Construir InvoiceData con el mismo mapeo que invoice-export-pipeline.ts
            const invoiceDataForInsert = {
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
              codLocal: invoice.codLocal != null ? String(invoice.codLocal) : undefined,
              usuario: invoice.user?.email || undefined,
              resumenItems: invoice.resumenItems ?? undefined,
              glosaEditada: invoice.glosaEditada ?? undefined,
              conceptoGasto: invoice.conceptoGasto ?? undefined,
            }

            let rowsInserted: number
            if (isCajaChica) {
              rowsInserted = await sqlService.insertCajaChicaInvoice(invoiceDataForInsert)
            } else {
              rowsInserted = await sqlService.insertInvoice(invoiceDataForInsert)
            }

            sqlServerSynced = rowsInserted > 0
            if (sqlServerSynced) {
              log.info(`SQL Server - Re-export exitoso: ${invoice.id} insertado en ${tableName}`)
            } else {
              log.warn(`SQL Server - Re-export rechazado por validateForSqlInsert: ${invoice.id}`)
            }
          } else {
            log.warn(
              `SQL Server - Factura ${invoice.id} no existe y aún le faltan campos requeridos ` +
                `(totalAmount=${invoice.totalAmount}, serieNumero=${invoice.serieNumero}, invoiceDate=${invoice.invoiceDate})`
            )
          }
        }

        await sqlService.close()
      }
    } catch (sqlError) {
      log.error('Error sincronizando con SQL Server', { message: getErrorMessage(sqlError) })
      // No fallar la operación principal si SQL Server falla
    }

    return NextResponse.json({
      success: true,
      invoice,
      sqlServerSynced,
      message: 'Factura actualizada correctamente',
    })
  } catch (error) {
    return ApiError.handle(error, 'api/invoices/[id]', 'Error al actualizar factura')
  }
}

// DELETE - Eliminar una factura (usa la API principal en /api/invoices?id=xxx)
// Esta ruta simplemente redirige a la existente
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    // Validación CSRF
    if (!validateOrigin(request)) {
      return NextResponse.json(CSRF_ERROR_RESPONSE, { status: 403 })
    }

    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Verificar que pertenece a la organización antes de eliminar
    const invoice = await prisma.invoice.findUnique({
      where: { id: params.id },
      select: { organizationId: true },
    })

    if (!invoice || invoice.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Limpiar también la tabla intermedia del ERP (CntCta*DocumentosIA) antes de borrar de cockpit.
    // FIX 2026-06-22: antes SOLO borraba de PostgreSQL -> el registro quedaba HUERFANO en el ERP
    // y el job lo re-posteaba a la contable (causa de documentos duplicados). deleteInvoice borra de
    // ambas tablas por ID; es fire-and-forget: si el ERP no responde, igual se borra de cockpit.
    try {
      const sqlService = await getSqlServerService()
      if (sqlService) {
        try {
          await sqlService.deleteInvoice(params.id)
        } finally {
          await sqlService.close()
        }
      }
    } catch (erpErr) {
      log.warn(
        `No se pudo limpiar el invoice ${params.id} de la intermedia del ERP (se elimina de cockpit igual): ${getErrorMessage(erpErr)}`
      )
    }

    // Eliminar de PostgreSQL
    await prisma.invoice.delete({
      where: { id: params.id },
    })

    // Registrar auditoría
    await logCrud('INVOICE_DELETE' as any, session, { type: 'Invoice', id: params.id }, request)

    return NextResponse.json({
      success: true,
      message: 'Factura eliminada correctamente',
    })
  } catch (error) {
    return ApiError.handle(error, 'api/invoices/[id]', 'Error al eliminar factura')
  }
}
