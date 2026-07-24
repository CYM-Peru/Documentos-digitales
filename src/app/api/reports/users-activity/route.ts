import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/reports/users-activity')

const ALLOWED_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS', 'STAFF', 'VERIFICADOR']

/**
 * GET /api/reports/users-activity
 * Listado de usuarios con stats agregadas: facturas, planillas, gastos, última actividad.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!ALLOWED_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(request.url)
    const desde = searchParams.get('desde')
    const hasta = searchParams.get('hasta')

    const dateFilter =
      desde || hasta
        ? {
            gte: desde ? new Date(`${desde}T00:00:00-05:00`) : undefined,
            lte: hasta ? new Date(`${hasta}T23:59:59-05:00`) : undefined,
          }
        : undefined

    const orgId = session.user.organizationId

    const users = await prisma.user.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
        sede: { select: { nombre: true, codLocal: true } },
      },
    })

    const [movilidades, gastos, invoices] = await Promise.all([
      prisma.movilidadPlanilla.groupBy({
        by: ['userId'],
        where: { organizationId: orgId, ...(dateFilter ? { createdAt: dateFilter } : {}) },
        _count: { _all: true },
        _sum: { totalGeneral: true },
        _max: { createdAt: true },
      }),
      prisma.gastoReparablePlanilla.groupBy({
        by: ['userId'],
        where: { organizationId: orgId, ...(dateFilter ? { createdAt: dateFilter } : {}) },
        _count: { _all: true },
        _sum: { totalGeneral: true },
        _max: { createdAt: true },
      }),
      prisma.invoice.groupBy({
        by: ['userId'],
        where: { organizationId: orgId, ...(dateFilter ? { createdAt: dateFilter } : {}) },
        _count: { _all: true },
        _sum: { totalAmount: true },
        _max: { createdAt: true },
      }),
    ])

    const movMap = new Map(movilidades.map((m) => [m.userId, m]))
    const gasMap = new Map(gastos.map((g) => [g.userId, g]))
    const invMap = new Map(invoices.map((i) => [i.userId, i]))

    const now = Date.now()
    const THIRTY_DAYS = 30 * 24 * 3600 * 1000

    const enriched = users
      .map((u) => {
        const m = movMap.get(u.id)
        const g = gasMap.get(u.id)
        const i = invMap.get(u.id)

        const totalDocs = (m?._count._all ?? 0) + (g?._count._all ?? 0) + (i?._count._all ?? 0)
        const totalMonto =
          Number(m?._sum.totalGeneral ?? 0) + Number(g?._sum.totalGeneral ?? 0) + Number(i?._sum.totalAmount ?? 0)

        const lastDates = [m?._max.createdAt, g?._max.createdAt, i?._max.createdAt]
          .filter(Boolean)
          .map((d) => new Date(d as Date).getTime())
        const lastActivity = lastDates.length > 0 ? new Date(Math.max(...lastDates)) : null

        const daysSince = lastActivity ? (now - lastActivity.getTime()) / (24 * 3600 * 1000) : null
        const recientementeActivo = daysSince !== null && daysSince <= 30

        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          active: u.active,
          createdAt: u.createdAt,
          sede: u.sede?.nombre || null,
          codLocal: u.sede?.codLocal || null,
          movilidades: m?._count._all ?? 0,
          movilidadesMonto: Math.round(Number(m?._sum.totalGeneral ?? 0) * 100) / 100,
          gastos: g?._count._all ?? 0,
          gastosMonto: Math.round(Number(g?._sum.totalGeneral ?? 0) * 100) / 100,
          invoices: i?._count._all ?? 0,
          invoicesMonto: Math.round(Number(i?._sum.totalAmount ?? 0) * 100) / 100,
          totalDocs,
          totalMonto: Math.round(totalMonto * 100) / 100,
          lastActivity,
          daysSince: daysSince !== null ? Math.floor(daysSince) : null,
          recientementeActivo,
        }
      })
      .filter((u) => u.totalDocs > 0)
      .sort((a, b) => b.totalDocs - a.totalDocs)

    const stats = {
      totalUsuarios: enriched.length,
      activosUlt30: enriched.filter((u) => u.recientementeActivo).length,
      inactivos90Plus: enriched.filter((u) => u.daysSince !== null && u.daysSince > 90).length,
      sumaDocs: enriched.reduce((a, u) => a + u.totalDocs, 0),
    }

    return NextResponse.json({ success: true, stats, users: enriched })
  } catch (error: any) {
    log.error('Error generating users-activity report', error)
    return NextResponse.json({ error: 'Error al generar el reporte' }, { status: 500 })
  }
}
