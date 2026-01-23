import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Obtener configuración de SQL Server
    const settings = await prisma.organizationSettings.findFirst({
      where: {
        organizationId: session.user.organizationId,
        sqlServerEnabled: true,
      },
    })

    // Crear función para obtener SQL Service con las credenciales correctas
    const getSqlService = () => {
      if (!settings?.sqlServerHost) return null
      return new SqlServerService({
        server: decrypt(settings.sqlServerHost),
        database: settings.sqlServerDatabase!,
        user: decrypt(settings.sqlServerUser!),
        password: decrypt(settings.sqlServerPassword!),
        port: settings.sqlServerPort || 1433,
        encrypt: settings.sqlServerEncrypt,
        trustServerCertificate: settings.sqlServerTrustCert,
      })
    }

    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'APROBADOR', 'ORG_ADMIN'].includes(session.user.role)

    if (canViewAll) {
      // Staff y administradores ven todos los saldos
      const saldos = await prisma.saldoCajaChica.findMany({
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              username: true,
              role: true,
              sede: {
                select: {
                  id: true,
                  nombre: true,
                  codigo: true,
                  codLocal: true
                }
              }
            }
          },
          movimientos: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              tipo: true,
              monto: true,
              saldoAnterior: true,
              saldoNuevo: true,
              descripcion: true,
              createdAt: true,
              referenciaId: true,
              referenciaTipo: true
            }
          }
        },
        orderBy: { nombreTienda: 'asc' }
      })

      // 🔧 OPTIMIZADO: Batch queries en lugar de N+1
      // Obtener todos los userIds de una vez
      const userIds = saldos.map(s => s.userId)

      // Una sola query agrupada para planillas de movilidad
      const totalesPlanillas = await prisma.movilidadPlanilla.groupBy({
        by: ['userId'],
        where: {
          userId: { in: userIds },
          estadoAprobacion: 'APROBADA'
        },
        _sum: { totalGeneral: true }
      })

      // Una sola query agrupada para gastos reparables
      const totalesGastos = await prisma.gastoReparablePlanilla.groupBy({
        by: ['userId'],
        where: {
          userId: { in: userIds },
          estadoAprobacion: 'APROBADA'
        },
        _sum: { totalGeneral: true }
      })

      // Crear mapas para lookup rápido O(1)
      const planillasMap = new Map(totalesPlanillas.map(t => [t.userId, t._sum.totalGeneral || 0]))
      const gastosMap = new Map(totalesGastos.map(t => [t.userId, t._sum.totalGeneral || 0]))

      // Obtener cajas chicas en batch desde SQL Server
      const cajasChicasMap = new Map<string, string>()
      const sqlService = getSqlService()
      if (sqlService) {
        try {
          // Recopilar todos los codLocals únicos (como strings)
          const codLocalStrings = [...new Set(
            saldos
              .map(s => s.user?.sede?.codLocal)
              .filter((cl): cl is string => cl != null && cl !== '')
          )]

          // Convertir a números para la query SQL
          const codLocalsNumeros = codLocalStrings.map(cl => parseInt(cl, 10)).filter(n => !isNaN(n))

          // Una sola query para todas las cajas chicas abiertas
          if (codLocalsNumeros.length > 0) {
            const todasLasCajas = await sqlService.getCajasChicasByCodLocals(codLocalsNumeros, true)
            // Agrupar por codLocal (guardamos como string para el lookup)
            for (const caja of todasLasCajas) {
              const codLocalKey = String(caja.CodLocal)
              const nroRend = String(caja.NroRend)
              const existing = cajasChicasMap.get(codLocalKey) || ''
              cajasChicasMap.set(
                codLocalKey,
                existing ? `${existing} - ${nroRend}` : nroRend
              )
            }
          }
        } catch (err) {
          console.error('Error obteniendo cajas chicas en batch:', err)
        } finally {
          // Siempre cerrar conexión
          try {
            await sqlService.close()
          } catch (e) {
            // Ignorar errores al cerrar
          }
        }
      }

      // Mapear resultados sin queries adicionales
      const saldosConTotal = saldos.map((saldo) => {
        const totalPlanillas = planillasMap.get(saldo.userId) || 0
        const totalGastosR = gastosMap.get(saldo.userId) || 0
        const totalAprobado = totalPlanillas + totalGastosR

        const codLocal = saldo.user?.sede?.codLocal
        const nroCajaChica = codLocal ? cajasChicasMap.get(codLocal) || null : null

        return {
          ...saldo,
          totalAprobado,
          nroCajaChica
        }
      })

      return NextResponse.json(saldosConTotal)
    } else if (session.user.role === 'USER_L1_TIENDAS') {
      // Usuario de tienda solo ve su propio saldo
      const saldo = await prisma.saldoCajaChica.findUnique({
        where: { userId: session.user.id },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              username: true,
              sede: {
                select: {
                  id: true,
                  nombre: true,
                  codigo: true,
                  codLocal: true
                }
              }
            }
          },
          movimientos: {
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: {
              id: true,
              tipo: true,
              monto: true,
              saldoAnterior: true,
              saldoNuevo: true,
              descripcion: true,
              createdAt: true,
              referenciaId: true,
              referenciaTipo: true
            }
          }
        }
      })

      return NextResponse.json(saldo ? [saldo] : [])
    }

    return NextResponse.json([])
  } catch (error) {
    console.error('Error al obtener saldos:', error)
    return NextResponse.json(
      { error: 'Error al obtener saldos' },
      { status: 500 }
    )
  }
}
