import { parseDateLocal } from "@/lib/dates"
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SqlServerService } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'

/**
 * GET /api/gastos-reparables/[id] - Obtener detalle de una planilla de gasto reparable
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const planilla = await prisma.gastoReparablePlanilla.findUnique({
      where: { id: params.id },
      include: {
        items: true,
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        aprobadoPor: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    })

    if (!planilla) {
      return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
    }

    // CRÍTICO: Verificar que el usuario pertenece a la misma organización
    if (planilla.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    return NextResponse.json({
      success: true,
      planilla,
    })
  } catch (error: any) {
    console.error('Get gasto reparable error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to get gasto reparable' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/gastos-reparables/[id] - Actualizar una planilla de gasto reparable
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    const updateData: Record<string, unknown> = {}

    // Campos actualizables
    if (body.tipoOperacion !== undefined) updateData.tipoOperacion = body.tipoOperacion
    if (body.nroRendicion !== undefined) updateData.nroRendicion = body.nroRendicion
    if (body.nroCajaChica !== undefined) updateData.nroCajaChica = body.nroCajaChica
    if (body.comentariosAprobacion !== undefined) updateData.comentariosAprobacion = body.comentariosAprobacion

    const planilla = await prisma.gastoReparablePlanilla.update({
      where: { id: params.id },
      data: updateData,
      include: {
        items: true,
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      planilla,
      message: 'Planilla actualizada correctamente',
    })
  } catch (error: any) {
    console.error('Patch gasto reparable error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to update gasto reparable' },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/gastos-reparables/[id] - Actualizar completamente una planilla (para edicion)
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    // Verificar que la planilla existe
    const planillaExistente = await prisma.gastoReparablePlanilla.findUnique({
      where: { id: params.id },
      include: { items: true }
    })

    if (!planillaExistente) {
      return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
    }

    // Verificar permisos
    const adminRoles = ['SUPER_ADMIN', 'VERIFICADOR', 'ORG_ADMIN', 'STAFF']
    const isAdmin = adminRoles.includes(session.user.role)
    const isCreator = planillaExistente.userId === session.user.id

    if (!isAdmin && !isCreator) {
      return NextResponse.json({ error: 'No tienes permisos para editar esta planilla' }, { status: 403 })
    }

    // Verificar estado editable
    const editableStates = isAdmin
      ? ['RECHAZADA', 'PENDIENTE_APROBACION']
      : ['RECHAZADA']

    if (!editableStates.includes(planillaExistente.estadoAprobacion)) {
      return NextResponse.json({ error: 'Esta planilla no puede ser editada' }, { status: 400 })
    }

    // Eliminar items existentes
    await prisma.gastoReparableItem.deleteMany({
      where: { planillaId: params.id }
    })

    // Actualizar planilla y crear nuevos items
    const planilla = await prisma.gastoReparablePlanilla.update({
      where: { id: params.id },
      data: {
        razonSocial: body.razonSocial,
        ruc: body.ruc,
        periodo: body.periodo || null,
        fechaEmision: parseDateLocal(body.fechaEmision),
        nombresApellidos: body.nombresApellidos,
        cargo: body.cargo,
        dni: body.dni,
        centroCosto: body.centroCosto || null,
        totalGeneral: body.totalGeneral || 0,
        // Resetear a pendiente de aprobacion
        estadoAprobacion: 'PENDIENTE_APROBACION',
        aprobadoPorId: null,
        aprobadoEn: null,
        comentariosAprobacion: null,
        camposConError: [],
        // Crear nuevos items
        items: {
          create: (body.items || []).map((item: any) => ({
            dia: item.dia || null,
            mes: item.mes || null,
            anio: item.anio || null,
            fechaGasto: parseDateLocal(item.fechaGasto),
            tipoDoc: item.tipoDoc || null,
            concepto: item.concepto || null,
            tipoGasto: item.tipoGasto || null,
            importe: item.importe || 0,
          })),
        },
      },
      include: {
        items: true,
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      planilla,
      message: 'Planilla actualizada correctamente. Pendiente de aprobacion.',
    })
  } catch (error: any) {
    console.error('Put gasto reparable error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to update gasto reparable' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/gastos-reparables/[id] - Eliminar una planilla de gasto reparable
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Solo admins pueden eliminar
    if (!['SUPER_ADMIN', 'ORG_ADMIN', 'ADMIN', 'STAFF'].includes(session.user.role)) {
      return NextResponse.json({ error: 'No tienes permisos para eliminar' }, { status: 403 })
    }

    const { id } = params

    // Verificar que la planilla existe
    const planilla = await prisma.gastoReparablePlanilla.findUnique({
      where: { id },
    })

    if (!planilla) {
      return NextResponse.json({ error: 'Planilla no encontrada' }, { status: 404 })
    }

    if (planilla.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    // 🔧 Si la planilla estaba APROBADA, también eliminar de SQL Server
    if (planilla.estadoAprobacion === 'APROBADA') {
      try {
        const settings = await prisma.organizationSettings.findFirst({
          where: {
            organizationId: session.user.organizationId,
            sqlServerEnabled: true,
          },
        })

        if (settings?.sqlServerHost) {
          const sqlService = new SqlServerService({
            server: decrypt(settings.sqlServerHost),
            database: settings.sqlServerDatabase!,
            user: decrypt(settings.sqlServerUser!),
            password: decrypt(settings.sqlServerPassword!),
            port: settings.sqlServerPort || 1433,
            encrypt: settings.sqlServerEncrypt,
            trustServerCertificate: settings.sqlServerTrustCert,
          })

          try {
            await sqlService.deleteGastoReparable(id, planilla.tipoOperacion || undefined)
            console.log(`🗑️ Gasto reparable ${id} eliminado de SQL Server`)
          } finally {
            await sqlService.close()
          }
        }
      } catch (sqlError: any) {
        console.error('⚠️ Error eliminando de SQL Server (continuando):', sqlError.message)
      }
    }

    // Eliminar de PostgreSQL (los items se eliminan en cascada)
    await prisma.gastoReparablePlanilla.delete({
      where: { id },
    })

    console.log(`🗑️ Gasto reparable ${planilla.nroPlanilla || id} eliminado por ${session.user.email}`)

    return NextResponse.json({
      success: true,
      message: `Planilla ${planilla.nroPlanilla || ''} eliminada correctamente`,
    })
  } catch (error: any) {
    console.error('Delete gasto reparable error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to delete gasto reparable' },
      { status: 500 }
    )
  }
}
