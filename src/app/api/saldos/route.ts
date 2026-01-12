import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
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

      return NextResponse.json(saldos)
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
