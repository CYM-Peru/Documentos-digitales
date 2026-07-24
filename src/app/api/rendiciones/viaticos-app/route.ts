import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/rendiciones/viaticos-app')

// Regex acepta ambos tipos:
//   "[VIATICOS-APP] #VIA-2026-NN" -> tipo viaticos
//   "[ER-APP] #VIA-2026-NN"       -> tipo rendicion_er
const REQ_NUMBER_RE = /#(VIA-\d{4}-\d+)/
const MARKER_RE = /\[(VIATICOS-APP|ER-APP)\]/

type CampoRequestType = 'viaticos' | 'rendicion_er'

interface CampoAppRendicion {
  nroRend: number
  fchReg: string
  fchRend: string
  codUserAsg: string
  codEstado: string
  codRend: string
  desRend: string
  impMonto: number
  fchInicioViaje: string | null
  fchFinalViaje: string | null
  requestNumber: string | null
  requestType: CampoRequestType
  campoUrl: string | null
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const onlyMine = searchParams.get('onlyMine') === 'true'
    const limit = Math.min(parseInt(searchParams.get('limit') || '100', 10), 500)
    // Filtro opcional por tipo: ?type=viaticos | rendicion_er | all
    const typeParam = searchParams.get('type') || 'all'
    const typeFilter: 'all' | CampoRequestType =
      typeParam === 'viaticos' ? 'viaticos' : typeParam === 'rendicion_er' ? 'rendicion_er' : 'all'

    // Prisma en paralelo: settings y user son independientes entre sí.
    const [settings, user] = await Promise.all([
      prisma.organizationSettings.findFirst({
        where: { organizationId: session.user.organizationId, sqlServerEnabled: true },
      }),
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { username: true, email: true },
      }),
    ])

    if (!settings?.sqlServerHost) {
      return NextResponse.json({ rendiciones: [], message: 'SQL Server no configurado' })
    }

    const username = user?.username || user?.email?.split('@')[0] || ''
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'VERIFICADOR', 'APROBADOR'].includes(session.user.role)

    let codUser: string | null = null
    if (onlyMine || !canViewAll) {
      if (!username) {
        return NextResponse.json({ error: 'Usuario sin username' }, { status: 400 })
      }
      codUser = username.toUpperCase()
    }

    // Reusa el pool MSSQL cacheado globalmente (NO abre/cierra conexión por request).
    // close() del facade solo suelta la referencia local; jamás destruye el pool compartido.
    const sqlService = new SqlServerService({
      server: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase!,
      user: decrypt(settings.sqlServerUser!),
      password: decrypt(settings.sqlServerPassword!),
      port: settings.sqlServerPort || 1433,
      encrypt: settings.sqlServerEncrypt,
      trustServerCertificate: settings.sqlServerTrustCert,
    })

    const rows = await sqlService.getCampoAppRendiciones({ typeFilter, codUser, limit })
    await sqlService.close()

    const rendiciones: CampoAppRendicion[] = rows.map((r) => {
      const desRend = (r.DesRend || '').trim()
      const matchNum = REQ_NUMBER_RE.exec(desRend)
      const matchMk = MARKER_RE.exec(desRend)
      const reqNumber = matchNum ? matchNum[1] : null
      const requestType: CampoRequestType = matchMk && matchMk[1] === 'ER-APP' ? 'rendicion_er' : 'viaticos'
      return {
        nroRend: Number(r.NroRend),
        fchReg: r.FchReg,
        fchRend: r.FchRend,
        codUserAsg: (r.CodUserAsg || '').trim(),
        codEstado: (r.CodEstado || '').trim(),
        codRend: (r.CodRend || '').trim(),
        desRend,
        impMonto: Number(r.ImpMndOtro || 0),
        fchInicioViaje: r.FchInicioViaje,
        fchFinalViaje: r.FchFinalViaje,
        requestNumber: reqNumber,
        requestType,
        campoUrl: reqNumber ? `/campo/viaticos/solicitudes?q=${encodeURIComponent(reqNumber)}` : null,
      }
    })

    log.info('[CampoApp] rendiciones listadas', {
      count: rendiciones.length,
      typeFilter,
      onlyMine,
      canViewAll,
    })

    return NextResponse.json({
      success: true,
      rendiciones,
      meta: { typeFilter, onlyMine, canViewAll, total: rendiciones.length },
    })
  } catch (error: any) {
    log.error('Error listing campo-app rendiciones', error)
    return NextResponse.json({ error: 'Error al obtener rendiciones de campo' }, { status: 500 })
  }
}
