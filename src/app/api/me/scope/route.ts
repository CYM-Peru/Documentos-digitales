import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resolveSedeScope, canApproveSede } from '@/lib/sede-scope'
import { ApiError } from '@/lib/api-error'

/**
 * GET /api/me/scope
 * Devuelve las sedes que el usuario actual puede VER (para las pestañas premium Arica/Chilca/…)
 * y en cuáles puede APROBAR. Pensado para el frontend: si `multiSede` es true se muestran pestañas.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

    // Sedes a las que tiene derecho según el modo.
    let sedeIdsEntitled: string[] | 'ALL'
    if (scope.viewMode === 'all') sedeIdsEntitled = 'ALL'
    else if (scope.viewMode === 'sede') sedeIdsEntitled = scope.viewSedeIds
    else sedeIdsEntitled = scope.sedeId ? [scope.sedeId] : []

    const sedesRaw = await prisma.sede.findMany({
      where: {
        activa: true,
        ...(sedeIdsEntitled === 'ALL' ? {} : { id: { in: sedeIdsEntitled } }),
      },
      select: { id: true, nombre: true, codLocal: true, tipo: true },
      orderBy: [{ tipo: 'asc' }, { codLocal: 'asc' }, { nombre: 'asc' }],
    })

    const sedes = sedesRaw.map((s) => ({
      ...s,
      canApprove: canApproveSede(scope, s.id),
    }))

    return NextResponse.json({
      viewMode: scope.viewMode,
      approveAll: scope.approveAll,
      // Solo tiene sentido mostrar pestañas si ve más de una sede.
      multiSede: scope.viewMode === 'all' || sedes.length > 1,
      sedes,
    })
  } catch (error) {
    return ApiError.handle(error, 'api/me/scope', 'Error al obtener el alcance del usuario')
  }
}
