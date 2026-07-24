import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { TipoMovimientoSaldo, Prisma } from '@prisma/client'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'

const log = createLogger('api/saldos/[id]/movimientos')

// GET: Historial de movimientos del saldo con filtros
export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const saldoId = params.id
    const { searchParams } = new URL(request.url)

    // Parámetros de filtrado
    const tipo = searchParams.get('tipo') as TipoMovimientoSaldo | null
    const fechaDesde = searchParams.get('fechaDesde')
    const fechaHasta = searchParams.get('fechaHasta')
    const limit = searchParams.get('limit')
    const offset = searchParams.get('offset')

    // Verificar que el saldo existe
    const saldo = await prisma.saldoCajaChica.findUnique({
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

    if (!saldo) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Verificar permisos: solo staff/admin o el propio usuario puede ver los movimientos
    const canViewAll = ['SUPER_ADMIN', 'STAFF', 'APROBADOR', 'ORG_ADMIN', 'SUPERVISOR_TIENDAS'].includes(
      session.user.role
    )
    const isOwner = saldo.userId === session.user.id

    if (!canViewAll && !isOwner) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    // Construir filtros dinámicos
    const where: Prisma.MovimientoSaldoWhereInput = {
      saldoId,
    }

    // Filtro por tipo de movimiento
    if (tipo && Object.values(TipoMovimientoSaldo).includes(tipo)) {
      where.tipo = tipo
    }

    // Filtro por rango de fechas
    if (fechaDesde || fechaHasta) {
      where.createdAt = {}

      if (fechaDesde) {
        where.createdAt.gte = new Date(fechaDesde)
      }

      if (fechaHasta) {
        // Agregar 1 día para incluir todo el día hasta
        const fechaHastaDate = new Date(fechaHasta)
        fechaHastaDate.setDate(fechaHastaDate.getDate() + 1)
        where.createdAt.lt = fechaHastaDate
      }
    }

    // Configurar paginación con validación
    const take = limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 50)) : 50
    const skip = offset ? Math.max(0, parseInt(offset, 10) || 0) : 0

    // Obtener movimientos con filtros
    const [movimientos, total] = await Promise.all([
      prisma.movimientoSaldo.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        select: {
          id: true,
          tipo: true,
          monto: true,
          saldoAnterior: true,
          saldoNuevo: true,
          descripcion: true,
          referenciaId: true,
          referenciaTipo: true,
          realizadoPorId: true,
          createdAt: true,
        },
      }),
      prisma.movimientoSaldo.count({ where }),
    ])

    // Obtener información de usuarios que realizaron los movimientos
    const realizadoPorIds = movimientos
      .map((m) => m.realizadoPorId)
      .filter((id): id is string => id !== null)
      .filter((id, index, self) => self.indexOf(id) === index) // únicos

    const usuarios = await prisma.user.findMany({
      where: { id: { in: realizadoPorIds } },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
      },
    })

    const usuariosMap = new Map(usuarios.map((u) => [u.id, u]))

    // Enriquecer movimientos con información del usuario
    const movimientosEnriquecidos = movimientos.map((m) => ({
      ...m,
      realizadoPor: m.realizadoPorId ? usuariosMap.get(m.realizadoPorId) : null,
    }))

    // Calcular estadísticas
    const estadisticas = await prisma.movimientoSaldo.aggregate({
      where,
      _sum: {
        monto: true,
      },
      _count: {
        id: true,
      },
    })

    // Agrupar por tipo de movimiento
    const porTipo = await prisma.movimientoSaldo.groupBy({
      by: ['tipo'],
      where,
      _sum: {
        monto: true,
      },
      _count: {
        id: true,
      },
    })

    return NextResponse.json({
      data: movimientosEnriquecidos,
      total,
      limit: take,
      offset: skip,
      saldo: {
        id: saldo.id,
        nombreTienda: saldo.nombreTienda,
        saldoActual: saldo.saldoActual,
        montoAsignado: saldo.montoAsignado,
        usuario: saldo.user,
      },
      estadisticas: {
        totalMovimientos: estadisticas._count.id,
        sumaTotal: estadisticas._sum.monto || 0,
        porTipo: porTipo.map((t) => ({
          tipo: t.tipo,
          cantidad: t._count.id,
          monto: t._sum.monto || 0,
        })),
      },
      filtros: {
        tipo,
        fechaDesde,
        fechaHasta,
      },
    })
  } catch (error) {
    return ApiError.handle(error, 'api/saldos/[id]/movimientos', 'Error al obtener movimientos')
  }
}

// POST: Crear movimiento manual (solo para ajustes por STAFF/ADMIN)
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Solo STAFF, SUPER_ADMIN y ORG_ADMIN pueden crear movimientos manuales
    const canCreate = ['SUPER_ADMIN', 'STAFF', 'ORG_ADMIN', 'SUPERVISOR_TIENDAS'].includes(session.user.role)

    if (!canCreate) {
      return NextResponse.json({ error: 'No tiene permisos para crear movimientos manuales' }, { status: 403 })
    }

    const saldoId = params.id
    const body = await request.json()

    const { monto, descripcion, referenciaId, referenciaTipo } = body

    // Validar datos
    if (!monto || typeof monto !== 'number' || monto === 0) {
      return NextResponse.json({ error: 'Monto inválido. Debe ser un número diferente de cero' }, { status: 400 })
    }

    if (!descripcion || descripcion.trim() === '') {
      return NextResponse.json({ error: 'La descripción es requerida' }, { status: 400 })
    }

    // Buscar el saldo actual
    const saldoActual = await prisma.saldoCajaChica.findUnique({
      where: { id: saldoId },
    })

    if (!saldoActual) {
      return NextResponse.json({ error: 'Saldo no encontrado' }, { status: 404 })
    }

    // Calcular nuevo saldo
    const nuevoSaldo = Number(saldoActual.saldoActual) + monto

    // Validar que el saldo no quede negativo
    if (nuevoSaldo < 0) {
      return NextResponse.json({ error: 'El movimiento resultaría en un saldo negativo' }, { status: 400 })
    }

    // Crear movimiento en transacción
    const resultado = await prisma.$transaction(async (tx) => {
      // 1. Actualizar saldo
      const saldoActualizado = await tx.saldoCajaChica.update({
        where: { id: saldoId },
        data: {
          saldoActual: nuevoSaldo,
        },
      })

      // 2. Crear movimiento
      const movimiento = await tx.movimientoSaldo.create({
        data: {
          saldoId,
          tipo: TipoMovimientoSaldo.AJUSTE_MANUAL,
          monto,
          saldoAnterior: saldoActual.saldoActual,
          saldoNuevo: nuevoSaldo,
          descripcion: descripcion.trim(),
          referenciaId: referenciaId || null,
          referenciaTipo: referenciaTipo || null,
          realizadoPorId: session.user.id,
        },
        include: {
          saldo: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
      })

      return { saldo: saldoActualizado, movimiento }
    })

    return NextResponse.json({
      success: true,
      message: 'Movimiento creado exitosamente',
      data: resultado,
    })
  } catch (error) {
    return ApiError.handle(error, 'api/saldos/[id]/movimientos', 'Error al crear movimiento')
  }
}
