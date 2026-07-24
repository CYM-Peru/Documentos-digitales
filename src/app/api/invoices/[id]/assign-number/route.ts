import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { SqlServerService } from '@/services/sqlserver'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/invoices/[id]/assign-number')

/**
 * PATCH /api/invoices/[id]/assign-number
 * Asigna o actualiza el número de rendición/caja chica de una factura
 * Si la factura está COMPLETED, reenvía a SQL Server usando el repositorio completo (18 columnas)
 */
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { nroRendicion } = await request.json()

    if (!nroRendicion || typeof nroRendicion !== 'string') {
      return NextResponse.json({ error: 'Número de rendición requerido' }, { status: 400 })
    }
    const nroRendicionInt = parseInt(nroRendicion, 10)
    if (isNaN(nroRendicionInt)) {
      return NextResponse.json({ error: 'Número de rendición debe ser numérico' }, { status: 400 })
    }

    // Obtener la factura con sede del usuario
    const invoice = await prisma.invoice.findUnique({
      where: { id: params.id },
      include: {
        user: {
          select: {
            email: true,
            name: true,
            sede: { select: { codLocal: true } },
          },
        },
      },
    })

    if (!invoice) {
      return NextResponse.json({ error: 'Factura no encontrada' }, { status: 404 })
    }

    // Verificar que pertenece a la misma organización
    if (invoice.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    }

    // Anti-duplicado (Christian 2026-06-22): bloquear si ya existe OTRO documento con el mismo
    // comprobante (serie + RUC) en la MISMA rendición/caja. Evita que el mismo recibo se cargue
    // dos veces y termine duplicado en la contable del ERP.
    if (invoice.serieNumero) {
      const existente = await prisma.invoice.findFirst({
        where: {
          id: { not: params.id },
          organizationId: session.user.organizationId,
          tipoOperacion: invoice.tipoOperacion,
          nroRendicion,
          serieNumero: invoice.serieNumero,
          rucEmisor: invoice.rucEmisor,
          status: 'COMPLETED',
        },
        select: { id: true },
      })
      if (existente) {
        log.warn(
          `Bloqueado duplicado: ${invoice.serieNumero} (RUC ${invoice.rucEmisor ?? 's/RUC'}) ya está en ${invoice.tipoOperacion} ${nroRendicion} (invoice ${existente.id})`
        )
        return NextResponse.json(
          {
            error: `Este comprobante (${invoice.serieNumero}) ya está cargado en la rendición ${nroRendicion}. No se vuelve a agregar para evitar duplicados.`,
            code: 'DUPLICATE_DOC',
            existingInvoiceId: existente.id,
          },
          { status: 409 }
        )
      }
    }

    // Actualizar el número en PostgreSQL
    const updatedInvoice = await prisma.invoice.update({
      where: { id: params.id },
      data: { nroRendicion },
      include: {
        user: {
          select: {
            email: true,
            name: true,
            sede: { select: { codLocal: true } },
          },
        },
      },
    })

    // Si la factura está COMPLETED y tiene tipoOperacion, enviar a SQL Server
    if (
      updatedInvoice.status === 'COMPLETED' &&
      updatedInvoice.tipoOperacion &&
      (updatedInvoice.tipoOperacion === 'RENDICION' || updatedInvoice.tipoOperacion === 'CAJA_CHICA')
    ) {
      let sqlService: SqlServerService | null = null

      try {
        log.info(`Sincronizando factura ${params.id} a SQL Server con número ${nroRendicion}...`)

        const settings = await prisma.organizationSettings.findUnique({
          where: { organizationId: session.user.organizationId },
        })

        if (!settings?.sqlServerEnabled || !settings?.sqlServerHost || !settings?.sqlServerUser) {
          log.warn('SQL Server no configurado, solo se actualizó en PostgreSQL')
          return NextResponse.json({
            success: true,
            invoice: updatedInvoice,
            message: 'Número actualizado (SQL Server no configurado)',
          })
        }

        sqlService = new SqlServerService({
          server: decrypt(settings.sqlServerHost),
          database: settings.sqlServerDatabase || 'AzaleiaPeru',
          user: decrypt(settings.sqlServerUser),
          password: decrypt(settings.sqlServerPassword || ''),
          port: settings.sqlServerPort || 1433,
          encrypt: settings.sqlServerEncrypt ?? false,
          trustServerCertificate: settings.sqlServerTrustCert ?? true,
        })

        // Usar el repositorio completo con TODAS las columnas (no un INSERT ad-hoc de 7 columnas)
        const invoiceData = {
          id: updatedInvoice.id,
          status: updatedInvoice.status,
          invoiceDate: updatedInvoice.invoiceDate ?? undefined,
          rucEmisor: updatedInvoice.rucEmisor ?? undefined,
          razonSocialEmisor: updatedInvoice.razonSocialEmisor ?? undefined,
          serieNumero: updatedInvoice.serieNumero ?? undefined,
          documentType: updatedInvoice.documentType ?? undefined,
          documentTypeCode: updatedInvoice.documentTypeCode ?? undefined,
          subtotal: updatedInvoice.subtotal != null ? Number(updatedInvoice.subtotal) : undefined,
          igvMonto: updatedInvoice.igvMonto != null ? Number(updatedInvoice.igvMonto) : undefined,
          totalAmount: updatedInvoice.totalAmount != null ? Number(updatedInvoice.totalAmount) : undefined,
          currency: updatedInvoice.currency ?? undefined,
          sunatVerified: updatedInvoice.sunatVerified ?? undefined,
          sunatEstadoCp: updatedInvoice.sunatEstadoCp ?? undefined,
          nroRendicion: nroRendicion,
          codLocal: updatedInvoice.user?.sede?.codLocal ?? undefined,
          usuario: updatedInvoice.user?.email || undefined,
          resumenItems: updatedInvoice.resumenItems ?? undefined,
          glosaEditada: updatedInvoice.glosaEditada ?? undefined,
          conceptoGasto: updatedInvoice.conceptoGasto ?? undefined,
        }

        let rowsInserted: number

        // Primero eliminar registro anterior si existe (para re-insertar con datos completos)
        await sqlService.deleteInvoice(params.id)

        if (updatedInvoice.tipoOperacion === 'CAJA_CHICA') {
          rowsInserted = await sqlService.insertCajaChicaInvoice(invoiceData)
        } else {
          rowsInserted = await sqlService.insertInvoice(invoiceData)
        }

        log.info(`Factura ${params.id} sincronizada a SQL Server (${rowsInserted} filas)`)

        return NextResponse.json({
          success: true,
          message: 'Número asignado y factura sincronizada a SQL Server exitosamente',
          invoice: updatedInvoice,
          sqlServerInserted: rowsInserted > 0,
        })
      } catch (sqlError: any) {
        log.error('Error al enviar a SQL Server', sqlError)

        let errorMessage = 'Número asignado, pero hubo un error al enviar a SQL Server'
        if (sqlError.message?.includes('connect') || sqlError.message?.includes('timeout')) {
          errorMessage = 'Número asignado localmente. SQL Server no disponible (timeout de conexión)'
        }

        return NextResponse.json({
          success: true,
          message: errorMessage,
          invoice: updatedInvoice,
          sqlServerInserted: false,
          sqlServerError: 'Error al sincronizar con SQL Server',
        })
      } finally {
        if (sqlService) {
          try {
            await sqlService.close()
          } catch (closeError) {
            log.error('Error cerrando conexión SQL Server', closeError)
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Número asignado exitosamente',
      invoice: updatedInvoice,
    })
  } catch (error) {
    log.error('Error assigning number', error)
    return NextResponse.json({ error: 'Error al asignar número' }, { status: 500 })
  }
}
