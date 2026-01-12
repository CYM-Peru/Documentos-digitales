import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PrismaClient, TipoMovimientoSaldo } from '@prisma/client'

const prisma = new PrismaClient()

// GET: Obtener saldo específico con historial completo
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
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
                codLocal: true
              }
            }
          }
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
            realizadoPorId: true
          }
        }
      }
    })

    if (!saldo) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Verificar permisos: solo staff/admin o el propio usuario puede ver el detalle
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'APROBADOR', 'ORG_ADMIN'].includes(session.user.role)
    const isOwner = saldo.userId === session.user.id

    if (!canViewAll && !isOwner) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    return NextResponse.json(saldo)
  } catch (error) {
    console.error('Error al obtener saldo:', error)
    return NextResponse.json(
      { error: 'Error al obtener saldo' },
      { status: 500 }
    )
  }
}

// PUT: Actualizar saldo (asignar monto inicial o recargar) - solo STAFF/ADMIN
export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo STAFF, SUPER_ADMIN y ORG_ADMIN pueden modificar saldos
    const canModify = ['SUPER_ADMIN', 'STAFF', 'ORG_ADMIN'].includes(session.user.role)

    if (!canModify) {
      return NextResponse.json(
        { error: 'No tiene permisos para modificar saldos' },
        { status: 403 }
      )
    }

    const saldoId = params.id
    const body = await request.json()

    const { accion, monto, descripcion } = body

    // Validar datos de entrada
    if (!accion || !['ASIGNAR', 'RECARGAR', 'AJUSTAR'].includes(accion)) {
      return NextResponse.json(
        { error: 'Acción inválida. Debe ser ASIGNAR, RECARGAR o AJUSTAR' },
        { status: 400 }
      )
    }

    if (!monto || typeof monto !== 'number' || monto <= 0) {
      return NextResponse.json(
        { error: 'Monto inválido. Debe ser un número positivo' },
        { status: 400 }
      )
    }

    // Buscar el saldo actual
    const saldoActual = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    })

    if (!saldoActual) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Determinar el tipo de movimiento y calcular nuevo saldo
    let tipoMovimiento: TipoMovimientoSaldo
    let nuevoSaldo: number
    let montoAsignado: number = saldoActual.montoAsignado

    switch (accion) {
      case 'ASIGNAR':
        // Asignación inicial: establece el monto asignado y el saldo actual
        tipoMovimiento = TipoMovimientoSaldo.ASIGNACION_INICIAL
        nuevoSaldo = monto
        montoAsignado = monto
        break

      case 'RECARGAR':
        // Recarga: suma al saldo actual
        tipoMovimiento = TipoMovimientoSaldo.RECARGA
        nuevoSaldo = saldoActual.saldoActual + monto
        montoAsignado = saldoActual.montoAsignado + monto
        break

      case 'AJUSTAR':
        // Ajuste manual: puede ser positivo o negativo
        tipoMovimiento = TipoMovimientoSaldo.AJUSTE_MANUAL
        nuevoSaldo = saldoActual.saldoActual + monto
        break

      default:
        return NextResponse.json(
          { error: 'Acción no soportada' },
          { status: 400 }
        )
    }

    // Validar que el saldo no quede negativo
    if (nuevoSaldo < 0) {
      return NextResponse.json(
        { error: 'El ajuste resultaría en un saldo negativo' },
        { status: 400 }
      )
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
          asignadoPorId: accion === 'ASIGNAR' ? session.user.id : saldoActual.asignadoPorId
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

      // 2. Crear el movimiento
      const movimiento = await tx.movimientoSaldo.create({
        data: {
          saldoId,
          tipo: tipoMovimiento,
          monto,
          saldoAnterior: saldoActual.saldoActual,
          saldoNuevo: nuevoSaldo,
          descripcion: descripcion || `${accion} de S/ ${monto.toFixed(2)}`,
          realizadoPorId: session.user.id
        }
      })

      return { saldo: saldoActualizado, movimiento }
    })

    return NextResponse.json({
      success: true,
      message: `Saldo ${accion.toLowerCase()} exitosamente`,
      data: resultado
    })
  } catch (error) {
    console.error('Error al actualizar saldo:', error)
    return NextResponse.json(
      { error: 'Error al actualizar saldo' },
      { status: 500 }
    )
  }
}

// DELETE: Desactivar saldo (soft delete) - solo SUPER_ADMIN
export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo SUPER_ADMIN puede desactivar saldos
    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Solo el Super Admin puede desactivar saldos' },
        { status: 403 }
      )
    }

    const saldoId = params.id

    // Verificar que el saldo existe
    const saldoExistente = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId }
    })

    if (!saldoExistente) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Desactivar el saldo (soft delete)
    const saldoDesactivado = await prisma.saldoCajaChica.update({
      where: { id: saldoId },
      data: { activo: false }
    })

    return NextResponse.json({
      success: true,
      message: 'Saldo desactivado exitosamente',
      data: saldoDesactivado
    })
  } catch (error) {
    console.error('Error al desactivar saldo:', error)
    return NextResponse.json(
      { error: 'Error al desactivar saldo' },
      { status: 500 }
    )
  }
}
