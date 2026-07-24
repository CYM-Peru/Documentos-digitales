import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/rendiciones')

/**
 * GET /api/rendiciones - Obtiene las rendiciones del usuario logueado
 * Query params:
 *   - soloAbiertas: "true" o "false" - Filtra solo CodEstado='00' (abiertas) o '01' (cerradas)
 *   - Si no se pasa soloAbiertas, por defecto retorna solo abiertas (true)
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Obtener parámetro de query
    const { searchParams } = new URL(request.url)
    const soloAbiertasParam = searchParams.get('soloAbiertas')
    // Si no se pasa el parámetro, por defecto es true (solo abiertas)
    // Si se pasa 'true', retorna true (solo abiertas)
    // Si se pasa 'false', retorna false (solo cerradas)
    // Si se pasa 'null', retorna null (todas)
    const soloAbiertas: boolean | null =
      soloAbiertasParam === null ? true : soloAbiertasParam === 'null' ? null : soloAbiertasParam !== 'false'

    // Modo trabajo: filtrar solo las del usuario aunque sea admin
    const modoTrabajo = searchParams.get('modoTrabajo') === 'true'

    // Filtro por usuario específico (para admins que quieren ver de otro usuario)
    const filterByUser = searchParams.get('filterByUser') || ''

    // settings y user son consultas Prisma independientes -> en paralelo (ahorra 1 round-trip PG)
    const [settings, user] = await Promise.all([
      prisma.organizationSettings.findFirst({
        where: {
          organizationId: session.user.organizationId,
          sqlServerEnabled: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { username: true, email: true },
      }),
    ])

    if (!settings?.sqlServerHost) {
      return NextResponse.json({
        rendiciones: [],
        message: 'SQL Server no configurado',
      })
    }

    // STAFF, SUPER_ADMIN, VERIFICADOR y APROBADOR ven todas; los demás solo las suyas
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'VERIFICADOR', 'APROBADOR'].includes(session.user.role)
    // Username del usuario, o extraído del email como fallback
    const username = user?.username || user?.email?.split('@')[0] || ''

    if (!canViewAll && !username) {
      log.error('Username vacío y no puede ver todas!')
      return NextResponse.json({ error: 'Usuario sin username asignado' }, { status: 400 })
    }

    // Conectar a SQL Server
    const sqlService = new SqlServerService({
      server: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase!,
      user: decrypt(settings.sqlServerUser!),
      password: decrypt(settings.sqlServerPassword!),
      port: settings.sqlServerPort || 1433,
      encrypt: settings.sqlServerEncrypt,
      trustServerCertificate: settings.sqlServerTrustCert,
    })

    // Determinar el filtro de usuario:
    // 1. Si hay filterByUser específico (admin filtrando por otro usuario), usar ese
    // 2. Si está en modo trabajo, filtrar por username del usuario logueado
    // 3. Si puede ver todas y NO está en modo trabajo, no filtrar
    // 4. Si no puede ver todas, siempre filtrar por su username
    let filterUsername: string | null = null
    if (filterByUser && canViewAll) {
      filterUsername = filterByUser
    } else if (modoTrabajo) {
      filterUsername = username
    } else if (!canViewAll) {
      filterUsername = username
    }
    // Obtener rendiciones (con filtro de estado)
    const rendiciones = await sqlService.getRendicionesPendientes(filterUsername, soloAbiertas)

    log.info('Rendiciones encontradas', { count: rendiciones.length })

    // Cerrar conexión (no-op sobre el pool cacheado; solo suelta la referencia)
    await sqlService.close()

    return NextResponse.json({
      success: true,
      rendiciones,
      username,
      soloAbiertas,
      modoTrabajo,
    })
  } catch (error) {
    log.error('Get rendiciones error', error)
    return NextResponse.json({ error: 'Error al obtener rendiciones' }, { status: 500 })
  }
}
