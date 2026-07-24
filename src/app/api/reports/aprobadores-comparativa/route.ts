import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { resolveSedeScope, sedeWhereFragment } from '@/lib/sede-scope'

const log = createLogger('api/reports/aprobadores-comparativa')

const ALLOWED_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS', 'STAFF', 'VERIFICADOR']

/**
 * GET /api/reports/aprobadores-comparativa
 * Comparativa entre todos los aprobadores que han aprobado planillas de movilidad.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!ALLOWED_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    // Comparativa acotada por sede: un APROBADOR solo ve la analítica de su(s) sede(s). HQ ve todo.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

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

    const planillas = await prisma.movilidadPlanilla.findMany({
      where: {
        organizationId: session.user.organizationId,
        aprobadoPorId: { not: null },
        ...(dateFilter ? { aprobadoEn: dateFilter } : {}),
        ...sedeWhereFragment(scope),
      },
      select: {
        aprobadoPorId: true,
        estadoAprobacion: true,
        totalGeneral: true,
        createdAt: true,
        aprobadoEn: true,
        aprobadoPor: { select: { id: true, name: true, email: true } },
      },
    })

    const map = new Map<
      string,
      {
        id: string
        name: string
        email: string
        aprobadas: number
        rechazadas: number
        montoAprobado: number
        tiempos: number[]
      }
    >()

    for (const p of planillas) {
      if (!p.aprobadoPorId || !p.aprobadoPor) continue
      const cur = map.get(p.aprobadoPorId) || {
        id: p.aprobadoPorId,
        name: p.aprobadoPor.name || p.aprobadoPor.email,
        email: p.aprobadoPor.email,
        aprobadas: 0,
        rechazadas: 0,
        montoAprobado: 0,
        tiempos: [],
      }
      if (p.estadoAprobacion === 'APROBADA') {
        cur.aprobadas += 1
        cur.montoAprobado += Number(p.totalGeneral)
      } else if (p.estadoAprobacion === 'RECHAZADA') {
        cur.rechazadas += 1
      }
      if (p.aprobadoEn && p.createdAt) {
        const h = (new Date(p.aprobadoEn).getTime() - new Date(p.createdAt).getTime()) / 3600000
        if (h >= 0) cur.tiempos.push(h)
      }
      map.set(p.aprobadoPorId, cur)
    }

    const aprobadores = Array.from(map.values())
      .map((a) => {
        const total = a.aprobadas + a.rechazadas
        const tasaRechazo = total > 0 ? (a.rechazadas / total) * 100 : 0
        const tiempoPromedio = a.tiempos.length > 0 ? a.tiempos.reduce((x, y) => x + y, 0) / a.tiempos.length : 0
        return {
          id: a.id,
          name: a.name,
          email: a.email,
          aprobadas: a.aprobadas,
          rechazadas: a.rechazadas,
          total,
          montoAprobado: Math.round(a.montoAprobado * 100) / 100,
          ticketPromedio: a.aprobadas > 0 ? Math.round((a.montoAprobado / a.aprobadas) * 100) / 100 : 0,
          tasaRechazo: Math.round(tasaRechazo * 10) / 10,
          tiempoPromedioHoras: Math.round(tiempoPromedio * 10) / 10,
        }
      })
      .sort((a, b) => b.aprobadas - a.aprobadas)

    return NextResponse.json({ success: true, aprobadores })
  } catch (error: any) {
    log.error('Error generating aprobadores-comparativa', error)
    return NextResponse.json({ error: 'Error al generar comparativa' }, { status: 500 })
  }
}
