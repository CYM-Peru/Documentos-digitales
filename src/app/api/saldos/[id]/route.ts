import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { TipoMovimientoSaldo } from '@prisma/client'
import { validateBody, saldoUpdateSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'

const log = createLogger('api/saldos/[id]')

// GET: Obtener saldo específico con historial completo
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const saldoId = params.id

    // Buscar el saldo
    const saldo = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            username: true,
            dni: true,
            cargo: true,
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
        movimientos: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            tipo: true,
            monto: true,
            saldoAnterior: true,
            saldoNuevo: true,
            descripcion: true,
            createdAt: true,
            referenciaId: true,
            referenciaTipo: true,
            realizadoPorId: true,
          },
        },
      },
    })

    if (!saldo) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Verificar permisos: solo staff/admin o el propio usuario puede ver el detalle
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'APROBADOR', 'ORG_ADMIN', 'SUPERVISOR_TIENDAS'].includes(
      session.user.role
    )
    const isOwner = saldo.userId === session.user.id

    if (!canViewAll && !isOwner) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    return NextResponse.json(saldo)
  } catch (error) {
    return ApiError.handle(error, 'api/saldos/[id]', 'Error al obtener saldo')
  }
}

// PUT: Actualizar saldo (asignar monto inicial o recargar) - solo STAFF/ADMIN
export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo STAFF, SUPER_ADMIN y ORG_ADMIN pueden modificar saldos
    const canModify = ['SUPER_ADMIN', 'STAFF', 'ORG_ADMIN', 'SUPERVISOR_TIENDAS'].includes(session.user.role)

    if (!canModify) {
      return NextResponse.json({ error: 'No tiene permisos para modificar saldos' }, { status: 403 })
    }

    const saldoId = params.id
    const body = await request.json()

    const validation = validateBody(saldoUpdateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { accion, monto, descripcion } = validation.data

    // Buscar el saldo actual
    const saldoActual = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    })

    if (!saldoActual) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Determinar el tipo de movimiento y calcular nuevo saldo
    let tipoMovimiento: TipoMovimientoSaldo
    let nuevoSaldo: number
    let montoAsignado: number = Number(saldoActual.montoAsignado)

    switch (accion) {
      case 'ASIGNAR':
        // Asignacion inicial: establece el monto asignado y el saldo actual
        tipoMovimiento = TipoMovimientoSaldo.ASIGNACION_INICIAL
        nuevoSaldo = monto
        montoAsignado = monto
        break

      case 'RECARGAR':
        // Recarga: suma al saldo actual
        tipoMovimiento = TipoMovimientoSaldo.RECARGA
        nuevoSaldo = Number(saldoActual.saldoActual) + monto
        montoAsignado = Number(saldoActual.montoAsignado) + monto
        break

      case 'AJUSTAR':
        // Ajuste manual: puede ser positivo o negativo
        tipoMovimiento = TipoMovimientoSaldo.AJUSTE_MANUAL
        nuevoSaldo = Number(saldoActual.saldoActual) + monto
        break

      default:
        return NextResponse.json({ error: 'Acción no soportada' }, { status: 400 })
    }

    // Validar que el saldo no quede negativo
    if (nuevoSaldo < 0) {
      return NextResponse.json({ error: 'El ajuste resultaría en un saldo negativo' }, { status: 400 })
    }

    // Realizar la actualización en una transacción
    const resultado = await prisma.$transaction(async (tx) => {
      // 1. Actualizar el saldo
      const saldoActualizado = await tx.saldoCajaChica.update({
        where: { id: saldoId },
        data: {
          montoAsignado,
          saldoActual: nuevoSaldo,
          fechaAsignacion: accion === 'ASIGNAR' ? new Date() : saldoActual.fechaAsignacion,
          asignadoPorId: accion === 'ASIGNAR' ? session.user.id : saldoActual.asignadoPorId,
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

      // 2. Crear el movimiento
      const movimiento = await tx.movimientoSaldo.create({
        data: {
          saldoId,
          tipo: tipoMovimiento,
          monto,
          saldoAnterior: saldoActual.saldoActual,
          saldoNuevo: nuevoSaldo,
          descripcion: descripcion || `${accion} de S/ ${monto.toFixed(2)}`,
          realizadoPorId: session.user.id,
        },
      })

      return { saldo: saldoActualizado, movimiento }
    })

    return NextResponse.json({
      success: true,
      message: `Saldo ${accion.toLowerCase()} exitosamente`,
      data: resultado,
    })
  } catch (error) {
    return ApiError.handle(error, 'api/saldos/[id]', 'Error al actualizar saldo')
  }
}

// DELETE: Desactivar saldo (soft delete) - solo SUPER_ADMIN
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo SUPER_ADMIN puede desactivar saldos
    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Solo el Super Admin puede desactivar saldos' }, { status: 403 })
    }

    const saldoId = params.id

    // Verificar que el saldo existe
    const saldoExistente = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId },
    })

    if (!saldoExistente) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Desactivar el saldo (soft delete)
    const saldoDesactivado = await prisma.saldoCajaChica.update({
      where: { id: saldoId },
      data: { activo: false },
    })

    return NextResponse.json({
      success: true,
      message: 'Saldo desactivado exitosamente',
      data: saldoDesactivado,
    })
  } catch (error) {
    return ApiError.handle(error, 'api/saldos/[id]', 'Error al desactivar saldo')
  }
}
