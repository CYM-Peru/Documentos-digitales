import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/cajas-chicas')

/**
 * GET /api/cajas-chicas - Obtiene las cajas chicas del usuario logueado
 * Query params:
 *   - soloAbiertas: "true" o "false" - Filtra solo CodEstado='00' (abiertas) o '01' (cerradas)
 *   - Si no se pasa soloAbiertas, por defecto retorna solo abiertas (true)
 *
 * FILTRADO POR CODLOCAL:
 * - Cada usuario ve solo las cajas chicas de su CodLocal (sede)
 * - Solo SUPER_ADMIN y STAFF ven TODAS las cajas chicas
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
    const soloAbiertas: boolean | null =
      soloAbiertasParam === null ? true : soloAbiertasParam === 'null' ? null : soloAbiertasParam !== 'false'

    // Modo trabajo: filtrar solo las del usuario aunque sea admin
    const modoTrabajo = searchParams.get('modoTrabajo') === 'true'

    // Filtro por CodLocal específico (para admins que quieren ver de otro local)
    const filterByCodLocal = searchParams.get('filterByCodLocal') || ''

    // settings y user (con su sede) son consultas Prisma independientes -> en paralelo
    const [settings, user] = await Promise.all([
      prisma.organizationSettings.findFirst({
        where: {
          organizationId: session.user.organizationId,
          sqlServerEnabled: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          username: true,
          email: true,
          sede: {
            select: {
              codLocal: true,
              nombre: true,
            },
          },
        },
      }),
    ])

    if (!settings?.sqlServerHost) {
      return NextResponse.json({
        cajasChicas: [],
        message: 'SQL Server no configurado',
      })
    }

    // Solo SUPER_ADMIN, STAFF y SUPERVISOR_TIENDAS ven TODAS las cajas chicas.
    // Los demás (APROBADOR, VERIFICADOR, USER_L1, USER_L2, etc.) solo las de su CodLocal.
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'SUPERVISOR_TIENDAS'].includes(session.user.role)

    const userCodLocal = user?.sede?.codLocal || null

    log.info('[CAJAS-CHICAS API] ===== INICIO =====')
    log.info('User info', {
      email: user?.email,
      role: session.user.role,
      sede: user?.sede?.nombre,
      codLocal: userCodLocal,
      canViewAll,
      soloAbiertas,
      modoTrabajo,
    })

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

    // Determinar el filtro de CodLocal:
    // 1. Si hay filterByCodLocal específico (admin filtrando por otro local), usar ese
    // 2. Si está en modo trabajo, filtrar por CodLocal del usuario logueado
    // 3. Si puede ver todas y NO está en modo trabajo, no filtrar
    // 4. Si no puede ver todas, siempre filtrar por su CodLocal
    let filterCodLocal: string | null = null
    if (filterByCodLocal && canViewAll) {
      filterCodLocal = filterByCodLocal
    } else if (modoTrabajo && userCodLocal) {
      filterCodLocal = userCodLocal
    } else if (!canViewAll) {
      filterCodLocal = userCodLocal
      if (!filterCodLocal) {
        log.warn('Usuario sin CodLocal asignado, no puede ver cajas chicas')
        await sqlService.close()
        return NextResponse.json({
          success: true,
          cajasChicas: [],
          message: 'Usuario sin sede/CodLocal asignado',
        })
      }
    }
    log.info('Filtrando por CodLocal', { codLocal: filterCodLocal || 'TODAS (sin filtro)' })

    // Obtener cajas chicas filtradas por CodLocal
    const cajasChicas = await sqlService.getCajasChicasByCodLocal(filterCodLocal, soloAbiertas)

    log.info('Número de cajas chicas encontradas', { count: cajasChicas.length })

    // Cerrar conexión
    await sqlService.close()

    log.info('[CAJAS-CHICAS API] ===== FIN =====')

    return NextResponse.json({
      success: true,
      cajasChicas,
      codLocal: userCodLocal,
      sede: user?.sede?.nombre,
      soloAbiertas,
      modoTrabajo,
    })
  } catch (error) {
    log.error('Get cajas chicas error', error)
    return NextResponse.json({ error: 'Error al obtener cajas chicas' }, { status: 500 })
  }
}
