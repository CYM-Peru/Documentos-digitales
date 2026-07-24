import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ErpSyncRepository } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { logAudit, getClientInfo } from '@/services/audit'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/admin/erp-sync')

const JOB_TARGET = 'POS - TareaCada2minutos'

/** Crea el repositorio del ERP con las credenciales (cifradas) de la organización. */
async function getRepo(organizationId: string): Promise<ErpSyncRepository | null> {
  const settings = await prisma.organizationSettings.findFirst({
    where: { organizationId, sqlServerEnabled: true },
  })
  if (!settings?.sqlServerHost) return null
  return new ErpSyncRepository({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase!,
    user: decrypt(settings.sqlServerUser!),
    password: decrypt(settings.sqlServerPassword!),
    port: settings.sqlServerPort || 1433,
    encrypt: settings.sqlServerEncrypt,
    trustServerCertificate: settings.sqlServerTrustCert,
  })
}

/** Última vez que se liberó la sincronización (de la auditoría). */
async function getLastRelease() {
  const last = await prisma.auditLog.findFirst({
    where: { action: 'SETTINGS_UPDATE', targetType: 'ERP_SYNC', success: true },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true, userEmail: true },
  })
  return last ? { at: last.createdAt, by: last.userEmail } : null
}

/**
 * GET /api/admin/erp-sync — Estado de la sincronización con el contable.
 * Solo SUPER_ADMIN.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const repo = await getRepo(session.user.organizationId)
    if (!repo) return NextResponse.json({ error: 'SQL Server no configurado' }, { status: 400 })

    const [status, lastRelease] = await Promise.all([repo.getStatus(), getLastRelease()])
    await repo.close()

    return NextResponse.json({ success: true, status, lastRelease })
  } catch (error: any) {
    log.error('GET erp-sync status error', error)
    return NextResponse.json({ error: 'Error al obtener el estado de la sincronización' }, { status: 500 })
  }
}

/**
 * POST /api/admin/erp-sync — Libera (destraba) la sincronización: reinicia el job del ERP.
 * Acción sensible (toca el SQL Agent productivo del ERP): solo SUPER_ADMIN, auditada.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.user.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const repo = await getRepo(session.user.organizationId)
  if (!repo) return NextResponse.json({ error: 'SQL Server no configurado' }, { status: 400 })

  const clientInfo = getClientInfo(request)
  const auditBase = {
    action: 'SETTINGS_UPDATE' as const,
    userId: session.user.id,
    userEmail: session.user.email ?? undefined,
    userRole: session.user.role,
    organizationId: session.user.organizationId,
    targetType: 'ERP_SYNC',
    targetId: JOB_TARGET,
    ...clientInfo,
  }

  try {
    const result = await repo.release()
    await repo.close()

    await logAudit({ ...auditBase, details: { operation: 'ERP_SYNC_RELEASE', ...result } })
    log.info('ERP sync liberada', { by: session.user.email, ...result })

    return NextResponse.json({
      success: true,
      ...result,
      message: 'Sincronización liberada. En 1-2 minutos los documentos pendientes pasarán al contable.',
    })
  } catch (error: any) {
    await repo.close().catch(() => {})
    await logAudit({
      ...auditBase,
      success: false,
      errorMessage: error.message,
      details: { operation: 'ERP_SYNC_RELEASE' },
    })
    log.error('POST erp-sync release error', error)
    return NextResponse.json({ error: error.message || 'Error al liberar la sincronización' }, { status: 500 })
  }
}
