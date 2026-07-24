import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { TipoMovimientoSaldo } from '@prisma/client'
import { validateBody, saldoCreateSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'

const log = createLogger('api/saldos/crear')

// POST: Crear saldo inicial para un usuario de tienda (solo STAFF/ADMIN)
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo STAFF, SUPER_ADMIN y ORG_ADMIN pueden crear saldos
    const canCreate = ['SUPER_ADMIN', 'STAFF', 'ORG_ADMIN', 'SUPERVISOR_TIENDAS'].includes(session.user.role)

    if (!canCreate) {
      return NextResponse.json({ error: 'No tiene permisos para crear saldos' }, { status: 403 })
    }

    const body = await request.json()

    const validation = validateBody(saldoCreateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { userId, montoInicial, nombreTienda, codLocal, descripcion } = validation.data

    // Verificar que el usuario existe y es USER_L1_TIENDAS
    const usuario = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        sede: true,
      },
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

    // Crear el saldo con su movimiento inicial en una transacción
    // La verificación de saldo existente se hace DENTRO de la transacción para evitar race conditions
    const resultado = await prisma.$transaction(async (tx) => {
      // Verificar dentro de la transacción que no tenga saldo asignado
      const saldoExistente = await tx.saldoCajaChica.findUnique({
        where: { userId },
      })
      if (saldoExistente) {
        throw new Error('SALDO_YA_EXISTE')
      }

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
          activo: true,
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
                  codLocal: true,
                },
              },
            },
          },
        },
      })

      // 2. Crear el movimiento de asignación inicial
      const movimiento = await tx.movimientoSaldo.create({
        data: {
          saldoId: nuevoSaldo.id,
          tipo: TipoMovimientoSaldo.ASIGNACION_INICIAL,
          monto: montoInicial,
          saldoAnterior: 0,
          saldoNuevo: montoInicial,
          descripcion:
            descripcion || `Asignación inicial de S/ ${montoInicial.toFixed(2)} para ${nuevoSaldo.nombreTienda}`,
          realizadoPorId: session.user.id,
        },
      })

      return { saldo: nuevoSaldo, movimiento }
    })

    return NextResponse.json(
      {
        success: true,
        message: 'Saldo creado exitosamente',
        data: resultado,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'SALDO_YA_EXISTE') {
      return NextResponse.json({ error: 'Este usuario ya tiene un saldo asignado' }, { status: 400 })
    }
    log.error('Error al crear saldo', error)
    return NextResponse.json({ error: 'Error al crear saldo' }, { status: 500 })
  }
}
