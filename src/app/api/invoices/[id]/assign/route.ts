import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { SqlServerService } from '@/services/sqlserver'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/invoices/[id]/assign')

/**
 * POST /api/invoices/[id]/assign
 * Asigna tipoOperacion (RENDICION | CAJA_CHICA) y número a una factura
 * desde el detalle del documento (cuando se subió sin asignación previa).
 * Si la factura está COMPLETED, sincroniza el documento al SQL Server.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { type, number } = await request.json()

    if (type !== 'RENDICION' && type !== 'CAJA_CHICA') {
      return NextResponse.json({ error: 'Tipo de asignación inválido (use RENDICION o CAJA_CHICA)' }, { status: 400 })
    }

    if (!number || typeof number !== 'string') {
      return NextResponse.json({ error: 'Número requerido' }, { status: 400 })
    }

    const numberInt = parseInt(number, 10)
    if (isNaN(numberInt)) {
      return NextResponse.json({ error: 'Número debe ser numérico' }, { status: 400 })
    }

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

    if (invoice.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    }

    const updatedInvoice = await prisma.invoice.update({
      where: { id: params.id },
      data: {
        tipoOperacion: type,
        nroRendicion: number,
      },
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

    if (updatedInvoice.status === 'COMPLETED') {
      let sqlService: SqlServerService | null = null

      try {
        log.info(`Sincronizando factura ${params.id} a SQL Server (${type} #${number})...`)

        const settings = await prisma.organizationSettings.findUnique({
          where: { organizationId: session.user.organizationId },
        })

        if (!settings?.sqlServerEnabled || !settings?.sqlServerHost || !settings?.sqlServerUser) {
          log.warn('SQL Server no configurado, solo se actualizó en PostgreSQL')
          return NextResponse.json({
            success: true,
            invoice: updatedInvoice,
            message: 'Asignación guardada (SQL Server no configurado)',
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
          nroRendicion: number,
          codLocal: updatedInvoice.user?.sede?.codLocal ?? undefined,
          usuario: updatedInvoice.user?.email || undefined,
          resumenItems: updatedInvoice.resumenItems ?? undefined,
          glosaEditada: updatedInvoice.glosaEditada ?? undefined,
          conceptoGasto: updatedInvoice.conceptoGasto ?? undefined,
        }

        await sqlService.deleteInvoice(params.id)

        const rowsInserted =
          type === 'CAJA_CHICA'
            ? await sqlService.insertCajaChicaInvoice(invoiceData)
            : await sqlService.insertInvoice(invoiceData)

        log.info(`Factura ${params.id} sincronizada a SQL Server (${rowsInserted} filas)`)

        return NextResponse.json({
          success: true,
          message: `Documento asignado a ${type === 'RENDICION' ? 'Rendición' : 'Caja Chica'} #${number} y sincronizado a SQL Server`,
          invoice: updatedInvoice,
          sqlServerInserted: rowsInserted > 0,
        })
      } catch (sqlError: any) {
        log.error('Error al enviar a SQL Server', sqlError)

        let errorMessage = 'Asignación guardada, pero hubo un error al enviar a SQL Server'
        if (sqlError.message?.includes('connect') || sqlError.message?.includes('timeout')) {
          errorMessage = 'Asignación guardada localmente. SQL Server no disponible (timeout de conexión)'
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
      message: `Documento asignado a ${type === 'RENDICION' ? 'Rendición' : 'Caja Chica'} #${number}`,
      invoice: updatedInvoice,
    })
  } catch (error) {
    log.error('Error assigning invoice', error)
    return NextResponse.json({ error: 'Error al asignar el documento' }, { status: 500 })
  }
}
