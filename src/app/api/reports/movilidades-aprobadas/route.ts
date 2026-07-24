import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { createLogger } from '@/lib/logger'
import { resolveSedeScope, sedeWhereFragment } from '@/lib/sede-scope'

const log = createLogger('api/reports/movilidades-aprobadas')

const ALLOWED_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS', 'STAFF', 'VERIFICADOR']

const DIAS_NOMBRE = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

interface AggCtx {
  total: number
  monto: number
  porMes: Map<string, { mes: string; planillas: number; monto: number }>
  porUsuario: Map<string, { userId: string; nombre: string; planillas: number; monto: number; sede: string | null }>
  porTipo: Record<string, { count: number; monto: number }>
  porDia: Array<{ dia: string; diaIndex: number; planillas: number; monto: number }>
  porFecha: Map<string, { date: string; planillas: number; monto: number }>
}

function buildCtx(): AggCtx {
  return {
    total: 0,
    monto: 0,
    porMes: new Map(),
    porUsuario: new Map(),
    porTipo: {
      RENDICION: { count: 0, monto: 0 },
      CAJA_CHICA: { count: 0, monto: 0 },
      SIN_ASIGNAR: { count: 0, monto: 0 },
    },
    porDia: new Array(7).fill(0).map((_, i) => ({ dia: DIAS_NOMBRE[i], diaIndex: i, planillas: 0, monto: 0 })),
    porFecha: new Map(),
  }
}

function toLima(d: Date): Date {
  return new Date(d.toLocaleString('en-US', { timeZone: 'America/Lima' }))
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function ym(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Linear regression forecast
function linearForecast(points: Array<{ x: number; y: number }>, futureX: number[]): number[] {
  const n = points.length
  if (n < 2) return futureX.map(() => points[0]?.y ?? 0)
  const sumX = points.reduce((a, p) => a + p.x, 0)
  const sumY = points.reduce((a, p) => a + p.y, 0)
  const sumXY = points.reduce((a, p) => a + p.x * p.y, 0)
  const sumX2 = points.reduce((a, p) => a + p.x * p.x, 0)
  const denom = n * sumX2 - sumX * sumX
  if (denom === 0) return futureX.map(() => sumY / n)
  const slope = (n * sumXY - sumX * sumY) / denom
  const intercept = (sumY - slope * sumX) / n
  return futureX.map((x) => Math.max(0, slope * x + intercept))
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!ALLOWED_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    // Reporte acotado por sede: un APROBADOR solo ve analítica de su(s) sede(s). HQ ve todo.
    const scope = await resolveSedeScope({ id: session.user.id, role: session.user.role })

    const { searchParams } = new URL(request.url)
    const aprobadorIdParam = searchParams.get('aprobadorId')
    const aprobadorEmail = searchParams.get('aprobadorEmail') || 'aarroyo@azaleia.com.pe'
    const desde = searchParams.get('desde')
    const hasta = searchParams.get('hasta')
    const estado = searchParams.get('estado') || 'APROBADA'
    const tipoOperacion = searchParams.get('tipoOperacion') || 'TODAS'
    const userIdFilter = searchParams.get('userId')

    let aprobadorId = aprobadorIdParam
    let aprobadorInfo: { id: string; name: string | null; email: string } | null = null

    if (!aprobadorId) {
      const a = await prisma.user.findUnique({
        where: { email: aprobadorEmail },
        select: { id: true, name: true, email: true },
      })
      if (!a) return NextResponse.json({ error: `Aprobador no encontrado: ${aprobadorEmail}` }, { status: 404 })
      aprobadorId = a.id
      aprobadorInfo = a
    } else {
      const a = await prisma.user.findUnique({
        where: { id: aprobadorId },
        select: { id: true, name: true, email: true },
      })
      if (a) aprobadorInfo = a
    }

    const where: Prisma.MovilidadPlanillaWhereInput = {
      aprobadoPorId: aprobadorId,
      organizationId: session.user.organizationId,
      ...sedeWhereFragment(scope),
    }
    if (estado !== 'TODAS') where.estadoAprobacion = estado as 'APROBADA' | 'RECHAZADA' | 'PENDIENTE_APROBACION'
    if (tipoOperacion === 'SIN_ASIGNAR') where.tipoOperacion = null
    else if (tipoOperacion === 'RENDICION' || tipoOperacion === 'CAJA_CHICA') where.tipoOperacion = tipoOperacion
    if (userIdFilter) where.userId = userIdFilter
    if (desde || hasta) {
      const dateFilter: Prisma.DateTimeFilter = {}
      if (desde) dateFilter.gte = new Date(`${desde}T00:00:00-05:00`)
      if (hasta) dateFilter.lte = new Date(`${hasta}T23:59:59-05:00`)
      where.aprobadoEn = dateFilter
    }

    // Cargar planillas filtradas
    const planillas = await prisma.movilidadPlanilla.findMany({
      where,
      orderBy: { aprobadoEn: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            sede: { select: { codLocal: true, nombre: true } },
          },
        },
      },
    })

    const ctx = buildCtx()
    const tiempos: number[] = []
    const montos: number[] = []

    for (const p of planillas) {
      ctx.total += 1
      const monto = Number(p.totalGeneral)
      ctx.monto += monto
      montos.push(monto)

      // tiempo aprobación
      if (p.aprobadoEn && p.createdAt) {
        const h = (new Date(p.aprobadoEn).getTime() - new Date(p.createdAt).getTime()) / 3600000
        if (h >= 0) tiempos.push(h)
      }

      // por mes
      if (p.aprobadoEn) {
        const lima = toLima(new Date(p.aprobadoEn))
        const ymKey = ym(lima)
        const m = ctx.porMes.get(ymKey) || { mes: ymKey, planillas: 0, monto: 0 }
        m.planillas += 1
        m.monto += monto
        ctx.porMes.set(ymKey, m)

        const ymdKey = ymd(lima)
        const f = ctx.porFecha.get(ymdKey) || { date: ymdKey, planillas: 0, monto: 0 }
        f.planillas += 1
        f.monto += monto
        ctx.porFecha.set(ymdKey, f)

        ctx.porDia[lima.getDay()].planillas += 1
        ctx.porDia[lima.getDay()].monto += monto
      }

      // por usuario
      const u = ctx.porUsuario.get(p.userId) || {
        userId: p.userId,
        nombre: p.user.name || p.user.email,
        planillas: 0,
        monto: 0,
        sede: p.user.sede?.nombre ?? null,
      }
      u.planillas += 1
      u.monto += monto
      ctx.porUsuario.set(p.userId, u)

      // por tipo
      const k = p.tipoOperacion || 'SIN_ASIGNAR'
      ctx.porTipo[k].count += 1
      ctx.porTipo[k].monto += monto
    }

    // Datos derivados
    const promedioMonto = ctx.total > 0 ? ctx.monto / ctx.total : 0
    const tiempoPromedioHoras = tiempos.length > 0 ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : 0
    const usuariosDistintos = ctx.porUsuario.size

    const evolucionMensual = Array.from(ctx.porMes.values())
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((m) => ({ ...m, monto: Math.round(m.monto * 100) / 100 }))

    // Forecast para próximos 2 meses sobre evolucionMensual
    let forecast: Array<{ mes: string; planillas: number; monto: number; isForecast: boolean }> = []
    if (evolucionMensual.length >= 2) {
      const ptsP = evolucionMensual.map((m, i) => ({ x: i, y: m.planillas }))
      const ptsM = evolucionMensual.map((m, i) => ({ x: i, y: m.monto }))
      const futureXs = [evolucionMensual.length, evolucionMensual.length + 1]
      const fp = linearForecast(ptsP, futureXs)
      const fm = linearForecast(ptsM, futureXs)
      const lastMes = evolucionMensual[evolucionMensual.length - 1].mes
      const [ly, lm] = lastMes.split('-').map(Number)
      forecast = futureXs.map((_, i) => {
        const d = new Date(ly, lm - 1 + i + 1, 1)
        return {
          mes: ym(d),
          planillas: Math.round(fp[i]),
          monto: Math.round(fm[i] * 100) / 100,
          isForecast: true,
        }
      })
    }

    // Proyección cierre de mes actual
    const now = toLima(new Date())
    const currentYM = ym(now)
    const currentMonth = evolucionMensual.find((m) => m.mes === currentYM)
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const dayOfMonth = now.getDate()
    let proyeccionCierre: {
      mes: string
      actualPlanillas: number
      actualMonto: number
      proyectadoPlanillas: number
      proyectadoMonto: number
      diaActual: number
      ultimoDia: number
    } | null = null
    if (currentMonth) {
      const factor = lastDay / Math.max(1, dayOfMonth)
      proyeccionCierre = {
        mes: currentYM,
        actualPlanillas: currentMonth.planillas,
        actualMonto: currentMonth.monto,
        proyectadoPlanillas: Math.round(currentMonth.planillas * factor),
        proyectadoMonto: Math.round(currentMonth.monto * factor * 100) / 100,
        diaActual: dayOfMonth,
        ultimoDia: lastDay,
      }
    }

    // Comparativa vs mes anterior
    let deltaMes: { planillas: number; monto: number; planillasPrev: number; montoPrev: number } | null = null
    if (evolucionMensual.length >= 2) {
      const cur = evolucionMensual[evolucionMensual.length - 1]
      const prev = evolucionMensual[evolucionMensual.length - 2]
      deltaMes = {
        planillas: prev.planillas > 0 ? ((cur.planillas - prev.planillas) / prev.planillas) * 100 : 0,
        monto: prev.monto > 0 ? ((cur.monto - prev.monto) / prev.monto) * 100 : 0,
        planillasPrev: prev.planillas,
        montoPrev: prev.monto,
      }
    }

    // Top usuarios
    const topUsuarios = Array.from(ctx.porUsuario.values())
      .sort((a, b) => b.monto - a.monto)
      .slice(0, 10)
      .map((u) => ({ ...u, monto: Math.round(u.monto * 100) / 100 }))

    // Distribución tipo
    const distribucionTipo = Object.entries(ctx.porTipo).map(([tipo, v]) => ({
      tipo,
      count: v.count,
      monto: Math.round(v.monto * 100) / 100,
    }))

    // Heatmap calendario: 365 días desde hoy hacia atrás
    const heatmapStart = new Date(now)
    heatmapStart.setDate(heatmapStart.getDate() - 364)
    heatmapStart.setHours(0, 0, 0, 0)
    const heatmap: Array<{ date: string; count: number; monto: number; weekday: number }> = []
    const cur = new Date(heatmapStart)
    while (cur <= now) {
      const key = ymd(cur)
      const f = ctx.porFecha.get(key)
      heatmap.push({ date: key, count: f?.planillas ?? 0, monto: f?.monto ?? 0, weekday: cur.getDay() })
      cur.setDate(cur.getDate() + 1)
    }

    // Anomalías: z-score sobre los montos
    const meanMonto = montos.length > 0 ? montos.reduce((a, b) => a + b, 0) / montos.length : 0
    const variance = montos.length > 0 ? montos.reduce((a, b) => a + (b - meanMonto) ** 2, 0) / montos.length : 0
    const stdMonto = Math.sqrt(variance)
    const anomalias = planillas
      .map((p) => {
        const monto = Number(p.totalGeneral)
        const z = stdMonto > 0 ? (monto - meanMonto) / stdMonto : 0
        const tiempoH =
          p.aprobadoEn && p.createdAt
            ? (new Date(p.aprobadoEn).getTime() - new Date(p.createdAt).getTime()) / 3600000
            : 0
        const motivos: string[] = []
        if (Math.abs(z) >= 2) motivos.push(`monto fuera de 2σ (z=${z.toFixed(2)})`)
        if (tiempoH > 96) motivos.push(`aprobación demoró ${Math.round(tiempoH)}h (> 4 días)`)
        if (tiempoH < 0.1 && tiempoH > 0) motivos.push('aprobación instantánea (< 6 min)')
        return motivos.length > 0
          ? {
              id: p.id,
              nroPlanilla: p.nroPlanilla,
              nombresApellidos: p.nombresApellidos,
              monto,
              zScore: Math.round(z * 100) / 100,
              tiempoH: Math.round(tiempoH * 10) / 10,
              motivos,
              aprobadoEn: p.aprobadoEn,
              userId: p.userId,
              userName: p.user.name || p.user.email,
            }
          : null
      })
      .filter(Boolean)
      .slice(0, 30)

    // Funnel de aprobación: pendientes / aprobadas / rechazadas / asignadas
    const funnelWhere: Prisma.MovilidadPlanillaWhereInput = {
      organizationId: session.user.organizationId,
      ...sedeWhereFragment(scope),
    }
    if (desde || hasta) {
      const f: Prisma.DateTimeFilter = {}
      if (desde) f.gte = new Date(`${desde}T00:00:00-05:00`)
      if (hasta) f.lte = new Date(`${hasta}T23:59:59-05:00`)
      funnelWhere.createdAt = f
    }
    const [pendientes, aprobadasAll, rechazadasAll, asignadas] = await Promise.all([
      prisma.movilidadPlanilla.count({ where: { ...funnelWhere, estadoAprobacion: 'PENDIENTE_APROBACION' } }),
      prisma.movilidadPlanilla.count({ where: { ...funnelWhere, estadoAprobacion: 'APROBADA' } }),
      prisma.movilidadPlanilla.count({ where: { ...funnelWhere, estadoAprobacion: 'RECHAZADA' } }),
      prisma.movilidadPlanilla.count({
        where: {
          ...funnelWhere,
          estadoAprobacion: 'APROBADA',
          OR: [{ nroRendicion: { not: null } }, { nroCajaChica: { not: null } }],
        },
      }),
    ])
    const total = pendientes + aprobadasAll + rechazadasAll
    const funnel = [
      { etapa: 'Subidas', count: total, color: '#94a3b8' },
      { etapa: 'Pendientes', count: pendientes, color: '#f59e0b' },
      { etapa: 'Aprobadas', count: aprobadasAll, color: '#10b981' },
      { etapa: 'Asignadas a CC/Rend', count: asignadas, color: '#6366f1' },
      { etapa: 'Rechazadas', count: rechazadasAll, color: '#ef4444' },
    ]

    // Tabla detalle (limitada)
    const planillasResponse = planillas.slice(0, 200).map((p) => ({
      id: p.id,
      nroPlanilla: p.nroPlanilla,
      periodo: p.periodo,
      nombresApellidos: p.nombresApellidos,
      dni: p.dni,
      cargo: p.cargo,
      totalGeneral: Number(p.totalGeneral),
      tipoOperacion: p.tipoOperacion,
      nroRendicion: p.nroRendicion,
      nroCajaChica: p.nroCajaChica,
      estadoAprobacion: p.estadoAprobacion,
      createdAt: p.createdAt,
      aprobadoEn: p.aprobadoEn,
      usuario: {
        id: p.user.id,
        name: p.user.name,
        email: p.user.email,
        sede: p.user.sede?.nombre || null,
      },
    }))

    return NextResponse.json({
      success: true,
      aprobador: aprobadorInfo,
      filtros: { desde, hasta, estado, tipoOperacion, userId: userIdFilter },
      kpis: {
        totalPlanillas: ctx.total,
        totalMonto: Math.round(ctx.monto * 100) / 100,
        promedioMonto: Math.round(promedioMonto * 100) / 100,
        usuariosDistintos,
        tiempoPromedioHoras: Math.round(tiempoPromedioHoras * 10) / 10,
      },
      deltaMes,
      proyeccionCierre,
      evolucionMensual,
      forecast,
      topUsuarios,
      distribucionTipo,
      distribucionDia: ctx.porDia.map((d) => ({ ...d, monto: Math.round(d.monto * 100) / 100 })),
      heatmap,
      anomalias,
      funnel,
      planillas: planillasResponse,
    })
  } catch (error: any) {
    log.error('Error generating movilidades-aprobadas report', error)
    return NextResponse.json({ error: 'Error al generar el reporte' }, { status: 500 })
  }
}
