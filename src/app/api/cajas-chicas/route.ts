import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'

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
      soloAbiertasParam === null ? true :
      soloAbiertasParam === 'null' ? null :
      soloAbiertasParam !== 'false'

    // Modo trabajo: filtrar solo las del usuario aunque sea admin
    const modoTrabajo = searchParams.get('modoTrabajo') === 'true'

    // Filtro por CodLocal específico (para admins que quieren ver de otro local)
    const filterByCodLocal = searchParams.get('filterByCodLocal') || ''

    // Obtener configuración de SQL Server
    const settings = await prisma.organizationSettings.findFirst({
      where: {
        organizationId: session.user.organizationId,
        sqlServerEnabled: true,
      },
    })

    if (!settings?.sqlServerHost) {
      return NextResponse.json({
        cajasChicas: [],
        message: 'SQL Server no configurado',
      })
    }

    // Solo SUPER_ADMIN y STAFF pueden ver TODAS las cajas chicas
    // Todos los demás (incluyendo APROBADOR, VERIFICADOR, USER_L1, USER_L2, etc.) ven solo las de su CodLocal
    const canViewAll = ['SUPER_ADMIN', 'STAFF'].includes(session.user.role)

    // Obtener el usuario con su sede para saber su CodLocal
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        username: true,
        email: true,
        sede: {
          select: {
            codLocal: true,
            nombre: true
          }
        }
      },
    })

    const userCodLocal = user?.sede?.codLocal || null

    console.log('💰💰💰 [CAJAS-CHICAS API] ===== INICIO =====')
    console.log('💰 User email:', user?.email)
    console.log('💰 User role:', session.user.role)
    console.log('💰 Sede:', user?.sede?.nombre)
    console.log('💰 CodLocal del usuario:', userCodLocal)
    console.log('💰 Can view all:', canViewAll)
    console.log('💰 Solo abiertas:', soloAbiertas)
    console.log('💰 Modo trabajo:', modoTrabajo)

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
        console.log('⚠️ Usuario sin CodLocal asignado, no puede ver cajas chicas')
        await sqlService.close()
        return NextResponse.json({
          success: true,
          cajasChicas: [],
          message: 'Usuario sin sede/CodLocal asignado',
        })
      }
    }
    console.log('💰 Filtrando por CodLocal:', filterCodLocal || 'TODAS (sin filtro)')

    // Obtener cajas chicas filtradas por CodLocal
    const cajasChicas = await sqlService.getCajasChicasByCodLocal(filterCodLocal, soloAbiertas)

    console.log('💰 Número de cajas chicas encontradas:', cajasChicas.length)

    // Cerrar conexión
    await sqlService.close()

    console.log('💰💰💰 [CAJAS-CHICAS API] ===== FIN =====')

    return NextResponse.json({
      success: true,
      cajasChicas,
      codLocal: userCodLocal,
      sede: user?.sede?.nombre,
      soloAbiertas,
      modoTrabajo,
    })
  } catch (error: any) {
    console.error('Get cajas chicas error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to get cajas chicas' },
      { status: 500 }
    )
  }
}
