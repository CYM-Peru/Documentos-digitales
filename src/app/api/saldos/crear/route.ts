import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PrismaClient, TipoMovimientoSaldo } from '@prisma/client'

const prisma = new PrismaClient()

// POST: Crear saldo inicial para un usuario de tienda (solo STAFF/ADMIN)
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo STAFF, SUPER_ADMIN y ORG_ADMIN pueden crear saldos
    const canCreate = ['SUPER_ADMIN', 'STAFF', 'ORG_ADMIN'].includes(session.user.role)

    if (!canCreate) {
      return NextResponse.json(
        { error: 'No tiene permisos para crear saldos' },
        { status: 403 }
      )
    }

    const body = await request.json()

    const { userId, montoInicial, nombreTienda, codLocal, descripcion } = body

    // Validar datos requeridos
    if (!userId) {
      return NextResponse.json(
        { error: 'El ID del usuario es requerido' },
        { status: 400 }
      )
    }

    if (!montoInicial || typeof montoInicial !== 'number' || montoInicial <= 0) {
      return NextResponse.json(
        { error: 'El monto inicial debe ser un número positivo' },
        { status: 400 }
      )
    }

    // Verificar que el usuario existe y es USER_L1_TIENDAS
    const usuario = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        sede: true,
        saldoCajaChica: true
      }
    })

    if (!usuario) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
    }

    if (usuario.role !== 'USER_L1_TIENDAS') {
      return NextResponse.json(
        { error: 'Solo usuarios de tipo USER_L1_TIENDAS pueden tener saldo de caja chica' },
        { status: 400 }
      )
    }

    // Verificar que el usuario no tenga ya un saldo asignado
    if (usuario.saldoCajaChica) {
      return NextResponse.json(
        { error: 'Este usuario ya tiene un saldo asignado' },
        { status: 400 }
      )
    }

    // Crear el saldo con su movimiento inicial en una transacción
    const resultado = await prisma.$transaction(async (tx) => {
      // 1. Crear el saldo
      const nuevoSaldo = await tx.saldoCajaChica.create({
        data: {
          userId,
          montoAsignado: montoInicial,
          saldoActual: montoInicial,
          nombreTienda: nombreTienda || usuario.name || `Tienda ${usuario.email}`,
          codLocal: codLocal || usuario.sede?.codLocal || null,
          asignadoPorId: session.user.id,
          fechaAsignacion: new Date(),
          activo: true
        },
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
          }
        }
      })

      // 2. Crear el movimiento de asignación inicial
      const movimiento = await tx.movimientoSaldo.create({
        data: {
          saldoId: nuevoSaldo.id,
          tipo: TipoMovimientoSaldo.ASIGNACION_INICIAL,
          monto: montoInicial,
          saldoAnterior: 0,
          saldoNuevo: montoInicial,
          descripcion: descripcion || `Asignación inicial de S/ ${montoInicial.toFixed(2)} para ${nuevoSaldo.nombreTienda}`,
          realizadoPorId: session.user.id
        }
      })

      return { saldo: nuevoSaldo, movimiento }
    })

    return NextResponse.json({
      success: true,
      message: 'Saldo creado exitosamente',
      data: resultado
    }, { status: 201 })
  } catch (error) {
    console.error('Error al crear saldo:', error)
    return NextResponse.json(
      { error: 'Error al crear saldo' },
      { status: 500 }
    )
  }
}
