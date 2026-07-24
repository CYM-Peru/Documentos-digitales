import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma, InvoiceStatus, OperationType } from '@prisma/client'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger, getErrorMessage } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { resolveSedeScope, sedeWhereFragment } from '@/lib/sede-scope'

const log = createLogger('api/invoices')

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    // Validación de paginación (evita NaN y valores negativos)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(500, Math.max(1, parseInt(searchParams.get('limit') || '500', 10) || 500))
    const status = searchParams.get('status')
    const userId = searchParams.get('userId') // Filtro por usuario
    const tipoOperacion = searchParams.get('tipoOperacion') // Filtro por tipo de operación
    const nroRendicion = searchParams.get('nroRendicion') // Filtro por rendición/caja chica
    const requestedSedeId = searchParams.get('sedeId') // Pestaña de sede (Arica/Chilca/…)
    // Para el selector de factura destino de una NDC: excluir las propias NDC
    const excludeCreditNotes = searchParams.get('excludeCreditNotes') === 'true'

    const where: Prisma.InvoiceWhereInput = {
      organizationId: session.user.organizationId,
    }

    // Segregación por sede (Arica/Chilca/tiendas). APROBADOR queda acotado a su sede + sedes de
    // solo-lectura; HQ ve todo; el resto solo lo suyo. Ver src/lib/sede-scope.ts.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })
    Object.assign(where, sedeWhereFragment(scope, { requestedSedeId }))

    // El filtro admin por usuario específico solo aplica a quien ve toda la organización.
    if (scope.viewMode === 'all' && userId) {
      where.userId = userId
    }

    if (status) {
      where.status = status as InvoiceStatus
    }

    // Filtrar por tipo de operación
    if (tipoOperacion) {
      where.tipoOperacion = tipoOperacion as OperationType
    }

    // Filtrar por número de rendición / caja chica (para el modal "Aplicar NDC")
    if (nroRendicion) {
      where.nroRendicion = nroRendicion
    }

    // Excluir las NDC (cuando se listan facturas destino a las que aplicar una NDC)
    if (excludeCreditNotes) {
      where.isCreditNote = false
    }

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.invoice.count({ where }),
    ])

    return NextResponse.json({
      invoices,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    return ApiError.handle(error, 'api/invoices', 'Error al obtener facturas')
  }
}

/**
 * Helper function to delete invoices from SQL Server
 */
async function deleteFromSQLServer(invoiceIds: string[], organizationId: string) {
  try {
    // Get SQL Server settings
    const settings = await prisma.organizationSettings.findFirst({
      where: {
        organizationId,
        sqlServerEnabled: true,
      },
    })

    if (!settings?.sqlServerHost) {
      log.info('SQL Server not enabled, skipping deletion')
      return
    }

    const sqlService = new SqlServerService({
      server: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase!,
      user: decrypt(settings.sqlServerUser!),
      password: decrypt(settings.sqlServerPassword!),
      port: settings.sqlServerPort || 1433,
      encrypt: settings.sqlServerEncrypt,
      trustServerCertificate: settings.sqlServerTrustCert,
    })

    log.info('SQL Server - Deleting invoices', { count: invoiceIds.length })

    for (const id of invoiceIds) {
      await sqlService.deleteInvoice(id)
    }

    await sqlService.close()
    log.info('SQL Server - Invoices deleted', { count: invoiceIds.length })
  } catch (error) {
    log.error('SQL Server deletion error', { message: getErrorMessage(error) })
    // Don't throw - SQL Server deletion is optional
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const ids = searchParams.get('ids')

    // Bulk delete
    if (ids) {
      const invoiceIds = ids.split(',')

      // Delete from PostgreSQL
      const result = await prisma.invoice.deleteMany({
        where: {
          id: { in: invoiceIds },
          organizationId: session.user.organizationId,
        },
      })

      // Delete from SQL Server (esperar para mantener consistencia)
      try {
        await deleteFromSQLServer(invoiceIds, session.user.organizationId)
      } catch (sqlError) {
        log.error('SQL Server deletion error (non-critical)', sqlError)
        // No fallar la operación completa si SQL Server falla
      }

      return NextResponse.json({
        success: true,
        deletedCount: result.count,
      })
    }

    // Single delete
    if (id) {
      await prisma.invoice.delete({
        where: {
          id,
          organizationId: session.user.organizationId,
        },
      })

      // Delete from SQL Server (esperar para mantener consistencia)
      try {
        await deleteFromSQLServer([id], session.user.organizationId)
      } catch (sqlError) {
        log.error('SQL Server deletion error (non-critical)', sqlError)
        // No fallar la operación completa si SQL Server falla
      }

      return NextResponse.json({
        success: true,
      })
    }

    return NextResponse.json({ error: 'No invoice ID provided' }, { status: 400 })
  } catch (error) {
    return ApiError.handle(error, 'api/invoices', 'Error al eliminar factura')
  }
}
