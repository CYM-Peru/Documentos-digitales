import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PrismaClient } from '@prisma/client'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'

const prisma = new PrismaClient()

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

      // Calcular totalAprobado y obtener números de cajas chicas para cada tienda
      const sqlService = getSqlService()
      const saldosConTotal = await Promise.all(
        saldos.map(async (saldo) => {
          // Sumar planillas de movilidad aprobadas
          const totalPlanillas = await prisma.movilidadPlanilla.aggregate({
            where: {
              userId: saldo.userId,
              estadoAprobacion: 'APROBADA'
            },
            _sum: { totalGeneral: true }
          })

          // Sumar gastos reparables aprobados
          const totalGastos = await prisma.gastoReparablePlanilla.aggregate({
            where: {
              userId: saldo.userId,
              estadoAprobacion: 'APROBADA'
            },
            _sum: { totalGeneral: true }
          })

          const totalAprobado = (totalPlanillas._sum.totalGeneral || 0) + (totalGastos._sum.totalGeneral || 0)

          // Obtener números de cajas chicas abiertas de SQL Server
          let nrosCajasChicas: string | null = null
          const codLocal = saldo.user?.sede?.codLocal
          if (codLocal && sqlService) {
            try {
              const cajasChicas = await sqlService.getCajasChicasByCodLocal(codLocal, true)
              if (cajasChicas.length > 0) {
                // Si hay múltiples cajas, unirlas con " - "
                nrosCajasChicas = cajasChicas.map(cc => cc.NroRend).join(' - ')
              }
            } catch (err) {
              console.error(`Error obteniendo caja chica para CodLocal ${codLocal}:`, err)
            }
          }

          return {
            ...saldo,
            totalAprobado,
            nroCajaChica: nrosCajasChicas
          }
        })
      )

      // Cerrar conexión SQL Server si existe
      if (sqlService) {
        try {
          await sqlService.close()
        } catch (e) {
          // Ignorar errores al cerrar
        }
      }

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
