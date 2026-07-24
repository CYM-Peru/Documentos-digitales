'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import gsap from 'gsap'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart as RPieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RTooltip,
  Legend,
  ComposedChart,
  Area,
} from 'recharts'
import {
  Filter,
  Calendar,
  TrendingUp,
  Wallet,
  Users,
  Clock,
  Activity,
  Award,
  PieChart,
  RefreshCw,
  ArrowDownToLine,
  Sparkles,
  UserCheck,
  ArrowLeft,
  AlertTriangle,
  Layers,
  TrendingDown,
  Eye,
  Sun,
  Moon,
  Share2,
  Search,
  Printer,
} from '@/lib/icons'
import { apiUrl } from '@/lib/api-url'
import { SearchableSelect } from './components/SearchableSelect'
import { Heatmap } from './components/Heatmap'

const PALETTE = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#84cc16']
const PALETTE_TIPO: Record<string, string> = {
  RENDICION: '#6366f1',
  CAJA_CHICA: '#10b981',
  SIN_ASIGNAR: '#94a3b8',
}

interface ReportData {
  aprobador: { id: string; name: string | null; email: string } | null
  filtros: { desde: string | null; hasta: string | null; estado: string; tipoOperacion: string; userId: string | null }
  kpis: {
    totalPlanillas: number
    totalMonto: number
    promedioMonto: number
    usuariosDistintos: number
    tiempoPromedioHoras: number
  }
  deltaMes: { planillas: number; monto: number; planillasPrev: number; montoPrev: number } | null
  proyeccionCierre: {
    mes: string
    actualPlanillas: number
    actualMonto: number
    proyectadoPlanillas: number
    proyectadoMonto: number
    diaActual: number
    ultimoDia: number
  } | null
  evolucionMensual: Array<{ mes: string; planillas: number; monto: number }>
  forecast: Array<{ mes: string; planillas: number; monto: number; isForecast: boolean }>
  topUsuarios: Array<{ userId: string; nombre: string; planillas: number; monto: number; sede: string | null }>
  distribucionTipo: Array<{ tipo: string; count: number; monto: number }>
  distribucionDia: Array<{ dia: string; diaIndex: number; planillas: number; monto: number }>
  heatmap: Array<{ date: string; count: number; monto: number; weekday: number }>
  anomalias: Array<{
    id: string
    nroPlanilla: string | null
    nombresApellidos: string
    monto: number
    zScore: number
    tiempoH: number
    motivos: string[]
    aprobadoEn: string | null
    userId: string
    userName: string
  }>
  funnel: Array<{ etapa: string; count: number; color: string }>
  planillas: Array<{
    id: string
    nroPlanilla: string | null
    periodo: string | null
    nombresApellidos: string
    dni: string
    cargo: string
    totalGeneral: number
    tipoOperacion: 'RENDICION' | 'CAJA_CHICA' | null
    nroRendicion: string | null
    nroCajaChica: string | null
    estadoAprobacion: string
    createdAt: string
    aprobadoEn: string | null
    usuario: { id: string; name: string | null; email: string; sede: string | null }
  }>
}

interface UsersActivityData {
  stats: { totalUsuarios: number; activosUlt30: number; inactivos90Plus: number; sumaDocs: number }
  users: Array<{
    id: string
    name: string | null
    email: string
    role: string
    active: boolean
    sede: string | null
    codLocal: string | null
    movilidades: number
    movilidadesMonto: number
    gastos: number
    gastosMonto: number
    invoices: number
    invoicesMonto: number
    totalDocs: number
    totalMonto: number
    lastActivity: string | null
    daysSince: number | null
    recientementeActivo: boolean
  }>
}

interface AprobadoresData {
  aprobadores: Array<{
    id: string
    name: string
    email: string
    aprobadas: number
    rechazadas: number
    total: number
    montoAprobado: number
    ticketPromedio: number
    tasaRechazo: number
    tiempoPromedioHoras: number
  }>
}

const today = () => new Date().toISOString().slice(0, 10)
const monthsAgo = (n: number) => {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toISOString().slice(0, 10)
}

const fmtMoney = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', minimumFractionDigits: 2 }).format(n)
const fmtNum = (n: number) => new Intl.NumberFormat('es-PE').format(n)
const fmtMesLabel = (yyyymm: string) => {
  const [y, m] = yyyymm.split('-')
  return new Date(Number(y), Number(m) - 1, 1)
    .toLocaleDateString('es-PE', { month: 'short', year: '2-digit' })
    .replace('.', '')
}
const fmtDate = (iso: string | null) => {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Lima',
  })
}

type Tab = 'resumen' | 'usuarios' | 'aprobadores' | 'anomalias' | 'funnel'

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Sparkles className="w-8 h-8 text-indigo-500 animate-pulse" />
        </div>
      }
    >
      <Dashboard />
    </Suspense>
  )
}

function Dashboard() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [data, setData] = useState<ReportData | null>(null)
  const [usersData, setUsersData] = useState<UsersActivityData | null>(null)
  const [aprobadoresData, setAprobadoresData] = useState<AprobadoresData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drillUserId, setDrillUserId] = useState<string | null>(null)
  const [usersSearch, setUsersSearch] = useState('')
  const [usersRoleFilter, setUsersRoleFilter] = useState('')
  const [usersActivityFilter, setUsersActivityFilter] = useState('')

  const [dark, setDark] = useState(false)
  const [tab, setTab] = useState<Tab>((searchParams.get('tab') as Tab) || 'resumen')
  const [desde, setDesde] = useState(searchParams.get('desde') || monthsAgo(6))
  const [hasta, setHasta] = useState(searchParams.get('hasta') || today())
  const [estado, setEstado] = useState<'APROBADA' | 'RECHAZADA' | 'TODAS'>(
    (searchParams.get('estado') as any) || 'APROBADA'
  )
  const [tipoOperacion, setTipoOperacion] = useState<'TODAS' | 'RENDICION' | 'CAJA_CHICA' | 'SIN_ASIGNAR'>(
    (searchParams.get('tipo') as any) || 'TODAS'
  )
  const [userIdFilter, setUserIdFilter] = useState<string>(searchParams.get('userId') || '')

  const headerRef = useRef<HTMLDivElement>(null)
  const kpisRef = useRef<HTMLDivElement>(null)
  const orbsRef = useRef<HTMLDivElement>(null)

  // Init dark mode from localStorage
  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('dash-dark') : null
    if (saved === '1') setDark(true)
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') localStorage.setItem('dash-dark', dark ? '1' : '0')
  }, [dark])

  // Auth gate
  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
      return
    }
    if (status === 'authenticated') {
      const role = session?.user?.role
      const allowed = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS', 'STAFF', 'VERIFICADOR']
      if (!allowed.includes(role)) router.push('/')
    }
  }, [status, session, router])

  // Sync URL with filters
  useEffect(() => {
    const p = new URLSearchParams()
    p.set('tab', tab)
    if (desde) p.set('desde', desde)
    if (hasta) p.set('hasta', hasta)
    if (estado !== 'APROBADA') p.set('estado', estado)
    if (tipoOperacion !== 'TODAS') p.set('tipo', tipoOperacion)
    if (userIdFilter) p.set('userId', userIdFilter)
    window.history.replaceState(null, '', `?${p.toString()}`)
  }, [tab, desde, hasta, estado, tipoOperacion, userIdFilter])

  const buildParams = () => {
    const p = new URLSearchParams()
    if (desde) p.set('desde', desde)
    if (hasta) p.set('hasta', hasta)
    p.set('estado', estado)
    p.set('tipoOperacion', tipoOperacion)
    if (userIdFilter) p.set('userId', userIdFilter)
    return p
  }

  const fetchAll = async () => {
    setLoading(true)
    setError(null)
    try {
      const p = buildParams()
      const [r1, r2, r3] = await Promise.all([
        fetch(apiUrl(`/api/reports/movilidades-aprobadas?${p}`)).then((r) => r.json()),
        fetch(
          apiUrl(`/api/reports/users-activity?${desde ? `desde=${desde}` : ''}${hasta ? `&hasta=${hasta}` : ''}`)
        ).then((r) => r.json()),
        fetch(
          apiUrl(
            `/api/reports/aprobadores-comparativa?${desde ? `desde=${desde}` : ''}${hasta ? `&hasta=${hasta}` : ''}`
          )
        ).then((r) => r.json()),
      ])
      if (r1.error) throw new Error(r1.error)
      setData(r1)
      if (r2.success) setUsersData(r2)
      if (r3.success) setAprobadoresData(r3)
    } catch (e: any) {
      setError(e.message || 'Error al cargar el reporte')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (status === 'authenticated') fetchAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  // Animaciones
  useEffect(() => {
    if (!data || !headerRef.current) return
    gsap.fromTo(headerRef.current, { opacity: 0, y: -16 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' })
  }, [data])

  useEffect(() => {
    if (!data || !kpisRef.current) return
    const cards = kpisRef.current.querySelectorAll('[data-kpi]')
    gsap.fromTo(
      cards,
      { opacity: 0, y: 20, scale: 0.96 },
      { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out', stagger: 0.08 }
    )
  }, [data, tab])

  useEffect(() => {
    if (!orbsRef.current) return
    const orbs = orbsRef.current.children
    Array.from(orbs).forEach((orb, i) => {
      gsap.to(orb, {
        x: `random(-40, 40)`,
        y: `random(-30, 30)`,
        duration: 8 + i * 2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
    })
  }, [])

  const usuariosUnicos = useMemo(() => {
    if (!data) return []
    const map = new Map<string, { id: string; nombre: string }>()
    for (const p of data.planillas) {
      if (!map.has(p.usuario.id)) map.set(p.usuario.id, { id: p.usuario.id, nombre: p.usuario.name || p.usuario.email })
    }
    return Array.from(map.values()).sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [data])

  const exportCSV = () => {
    if (!data) return
    const rows: string[] = []
    rows.push(
      [
        'Nro Planilla',
        'Periodo',
        'Solicitante',
        'DNI',
        'Cargo',
        'Total',
        'Tipo',
        'Nro Asignado',
        'Estado',
        'Aprobado en',
        'Sede',
      ].join(',')
    )
    for (const p of data.planillas) {
      const tipo = p.tipoOperacion || 'SIN ASIGNAR'
      const nro = p.nroRendicion || p.nroCajaChica || ''
      const safe = (s: any) => `"${String(s ?? '').replace(/"/g, '""')}"`
      rows.push(
        [
          safe(p.nroPlanilla),
          safe(p.periodo),
          safe(p.nombresApellidos),
          safe(p.dni),
          safe(p.cargo),
          p.totalGeneral.toFixed(2),
          safe(tipo),
          safe(nro),
          safe(p.estadoAprobacion),
          safe(fmtDate(p.aprobadoEn)),
          safe(p.usuario.sede),
        ].join(',')
      )
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `movilidades-${desde}_${hasta}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const setQuickRange = (months: number) => {
    setDesde(monthsAgo(months))
    setHasta(today())
  }

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      const el = document.getElementById('share-toast')
      if (el) {
        el.classList.remove('opacity-0')
        setTimeout(() => el.classList.add('opacity-0'), 1800)
      }
    } catch {}
  }

  // Tema
  const t = dark
    ? {
        bg: 'from-[#0b1020] via-[#0f1530] to-[#0b1020]',
        card: 'bg-slate-900/60 border-slate-800/80 backdrop-blur-xl',
        cardSolid: 'bg-slate-900/80 border-slate-800',
        text: 'text-slate-100',
        sub: 'text-slate-400',
        muted: 'text-slate-500',
        grid: '#1e293b',
        axis: '#64748b',
        label: '#94a3b8',
        tabActive: 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30',
        tabInactive: 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60',
        inputBg: 'bg-slate-900/60 border-slate-700 text-slate-100',
      }
    : {
        bg: 'from-slate-50 via-white to-indigo-50/40',
        card: 'bg-white/70 border-white backdrop-blur-xl',
        cardSolid: 'bg-white border-slate-200/60',
        text: 'text-slate-800',
        sub: 'text-slate-500',
        muted: 'text-slate-400',
        grid: '#f1f5f9',
        axis: '#94a3b8',
        label: '#64748b',
        tabActive: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/30',
        tabInactive: 'text-slate-500 hover:text-slate-700 hover:bg-white/60',
        inputBg: 'bg-white border-slate-200 text-slate-800',
      }

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Sparkles className="w-8 h-8 text-indigo-500 animate-pulse" />
      </div>
    )
  }

  return (
    <div className={`min-h-screen relative overflow-hidden bg-gradient-to-br ${t.bg} transition-colors duration-300`}>
      {/* Orbes de fondo */}
      <div ref={orbsRef} className="fixed inset-0 pointer-events-none print:hidden">
        <div
          className={`absolute -top-32 -left-32 w-[420px] h-[420px] rounded-full ${dark ? 'bg-indigo-500/20' : 'bg-indigo-300/30'} blur-3xl`}
        />
        <div
          className={`absolute top-1/3 -right-32 w-[480px] h-[480px] rounded-full ${dark ? 'bg-violet-500/15' : 'bg-violet-300/25'} blur-3xl`}
        />
        <div
          className={`absolute -bottom-32 left-1/3 w-[400px] h-[400px] rounded-full ${dark ? 'bg-pink-500/10' : 'bg-pink-200/30'} blur-3xl`}
        />
      </div>

      <div className="relative max-w-[1500px] mx-auto p-4 sm:p-6 space-y-6">
        {/* Header */}
        <div ref={headerRef} className={`${t.card} rounded-3xl border shadow-sm p-5 sm:p-6`}>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => router.push('/aprobacion-planillas')}
              title="Volver a Aprobación de planillas"
              className={`px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition ${dark ? 'bg-slate-800/60 text-slate-200 hover:bg-slate-800' : 'bg-white/80 text-slate-600 hover:bg-white'}`}
            >
              <ArrowLeft className="w-4 h-4" /> Volver
            </button>
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-[200px]">
              <h1 className={`text-xl sm:text-2xl font-bold tracking-tight ${t.text}`}>Inteligencia de Aprobaciones</h1>
              <p className={`text-xs ${t.sub} mt-0.5`}>
                {data?.aprobador ? (
                  <>
                    Aprobador:{' '}
                    <span className={`font-semibold ${dark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                      {data.aprobador.name}
                    </span>{' '}
                    · {data.aprobador.email}
                  </>
                ) : (
                  'Cargando...'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setDark((d) => !d)}
                title={dark ? 'Modo claro' : 'Modo oscuro'}
                className={`p-2 rounded-xl transition ${dark ? 'bg-slate-800/60 text-amber-300 hover:bg-slate-800' : 'bg-white/70 text-slate-600 hover:bg-white'}`}
              >
                {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={copyShareLink}
                title="Copiar link con filtros aplicados"
                className={`p-2 rounded-xl transition ${dark ? 'bg-slate-800/60 text-slate-200 hover:bg-slate-800' : 'bg-white/70 text-slate-600 hover:bg-white'}`}
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => window.print()}
                title="Exportar a PDF (Ctrl+P)"
                className={`p-2 rounded-xl transition ${dark ? 'bg-slate-800/60 text-slate-200 hover:bg-slate-800' : 'bg-white/70 text-slate-600 hover:bg-white'}`}
              >
                <Printer className="w-4 h-4" />
              </button>
              <button
                onClick={fetchAll}
                disabled={loading}
                title="Actualizar datos"
                className={`p-2 rounded-xl transition disabled:opacity-50 ${dark ? 'bg-slate-800/60 text-slate-200 hover:bg-slate-800' : 'bg-white/70 text-slate-600 hover:bg-white'}`}
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={exportCSV}
                disabled={!data || loading}
                className="px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-semibold shadow-lg shadow-indigo-500/30 flex items-center gap-2 disabled:opacity-50 hover:shadow-xl transition-shadow"
              >
                <ArrowDownToLine className="w-4 h-4" /> CSV
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="mt-5 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'resumen', label: 'Resumen', icon: TrendingUp },
                { id: 'usuarios', label: 'Usuarios activos', icon: Users },
                { id: 'aprobadores', label: 'Aprobadores', icon: Award },
                { id: 'anomalias', label: 'Anomalías', icon: AlertTriangle },
                { id: 'funnel', label: 'Funnel', icon: Layers },
              ] as Array<{ id: Tab; label: string; icon: any }>
            ).map((it) => (
              <button
                key={it.id}
                onClick={() => setTab(it.id)}
                className={`px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all ${tab === it.id ? t.tabActive : t.tabInactive}`}
              >
                <it.icon className="w-4 h-4" /> {it.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filtros */}
        <div className={`${t.card} rounded-3xl border shadow-sm p-5 print:hidden`}>
          <div className="flex items-center gap-2 mb-4">
            <Filter className={`w-4 h-4 ${dark ? 'text-indigo-400' : 'text-indigo-500'}`} />
            <h2 className={`text-xs font-bold uppercase tracking-[0.15em] ${t.sub}`}>Filtros avanzados</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label
                className={`text-[10px] font-semibold uppercase tracking-wider ${t.muted} mb-1 flex items-center gap-1`}
              >
                <Calendar className="w-3 h-3" /> Desde
              </label>
              <input
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 outline-none transition ${t.inputBg}`}
              />
            </div>
            <div>
              <label
                className={`text-[10px] font-semibold uppercase tracking-wider ${t.muted} mb-1 flex items-center gap-1`}
              >
                <Calendar className="w-3 h-3" /> Hasta
              </label>
              <input
                type="date"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 outline-none transition ${t.inputBg}`}
              />
            </div>
            <div>
              <label className={`text-[10px] font-semibold uppercase tracking-wider ${t.muted} mb-1`}>Estado</label>
              <SearchableSelect
                dark={dark}
                value={estado}
                onChange={(v) => setEstado((v as any) || 'APROBADA')}
                searchable={false}
                placeholder="Estado"
                options={[
                  { value: 'APROBADA', label: 'Aprobadas' },
                  { value: 'RECHAZADA', label: 'Rechazadas' },
                  { value: 'TODAS', label: 'Todas' },
                ]}
              />
            </div>
            <div>
              <label className={`text-[10px] font-semibold uppercase tracking-wider ${t.muted} mb-1`}>Tipo</label>
              <SearchableSelect
                dark={dark}
                value={tipoOperacion}
                onChange={(v) => setTipoOperacion((v as any) || 'TODAS')}
                searchable={false}
                placeholder="Tipo"
                options={[
                  { value: 'TODAS', label: 'Todos' },
                  { value: 'RENDICION', label: 'Rendición' },
                  { value: 'CAJA_CHICA', label: 'Caja chica' },
                  { value: 'SIN_ASIGNAR', label: 'Sin asignar' },
                ]}
              />
            </div>
            <div>
              <label
                className={`text-[10px] font-semibold uppercase tracking-wider ${t.muted} mb-1 flex items-center gap-1`}
              >
                <UserCheck className="w-3 h-3" /> Usuario
              </label>
              <SearchableSelect
                dark={dark}
                value={userIdFilter}
                onChange={setUserIdFilter}
                placeholder={`${usuariosUnicos.length} usuarios`}
                options={usuariosUnicos.map((u) => ({ value: u.id, label: u.nombre }))}
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={fetchAll}
                disabled={loading}
                className="w-full px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 text-white text-sm font-semibold shadow-lg shadow-indigo-500/30 hover:shadow-xl transition-shadow disabled:opacity-50"
              >
                {loading ? 'Cargando...' : 'Aplicar'}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-200/50 dark:border-slate-700/50">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${t.muted}`}>Rangos rápidos:</span>
            {[
              { l: 'Mes', m: 1 },
              { l: '3 meses', m: 3 },
              { l: '6 meses', m: 6 },
              { l: '12 meses', m: 12 },
            ].map((r) => (
              <button
                key={r.l}
                onClick={() => setQuickRange(r.m)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition ${dark ? 'bg-slate-800/60 hover:bg-indigo-500/20 text-slate-300 hover:text-indigo-200' : 'bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700'}`}
              >
                {r.l}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Tab Content */}
        {tab === 'resumen' && data && (
          <ResumenTab data={data} dark={dark} t={t} kpisRef={kpisRef} onUserClick={setDrillUserId} />
        )}
        {tab === 'usuarios' && (
          <UsuariosTab
            data={usersData}
            dark={dark}
            t={t}
            loading={loading}
            search={usersSearch}
            setSearch={setUsersSearch}
            roleFilter={usersRoleFilter}
            setRoleFilter={setUsersRoleFilter}
            activityFilter={usersActivityFilter}
            setActivityFilter={setUsersActivityFilter}
            onUserClick={setDrillUserId}
          />
        )}
        {tab === 'aprobadores' && <AprobadoresTab data={aprobadoresData} dark={dark} t={t} />}
        {tab === 'anomalias' && data && <AnomaliasTab data={data} dark={dark} t={t} />}
        {tab === 'funnel' && data && <FunnelTab data={data} dark={dark} t={t} />}

        {drillUserId && data && (
          <DrillDownModal
            data={data}
            usersData={usersData}
            userId={drillUserId}
            onClose={() => setDrillUserId(null)}
            dark={dark}
          />
        )}

        {/* Toast share */}
        <div
          id="share-toast"
          className="fixed bottom-6 right-6 px-4 py-2 bg-emerald-500 text-white rounded-lg shadow-lg text-sm opacity-0 transition-opacity print:hidden z-50"
        >
          Link copiado al portapapeles
        </div>
      </div>

      {/* Print styles */}
      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  )
}

// ===== TAB: Resumen =====

function ResumenTab({
  data,
  dark,
  t,
  kpisRef,
  onUserClick,
}: {
  data: ReportData
  dark: boolean
  t: any
  kpisRef: any
  onUserClick: (id: string) => void
}) {
  const evolucionConForecast = useMemo(() => {
    const real = data.evolucionMensual.map((m) => ({
      ...m,
      planillasReal: m.planillas,
      montoReal: m.monto,
      planillasFor: null as any,
      montoFor: null as any,
    }))
    const fcst = data.forecast.map((m) => ({
      ...m,
      planillasReal: null as any,
      montoReal: null as any,
      planillasFor: m.planillas,
      montoFor: m.monto,
    }))
    if (real.length > 0 && fcst.length > 0) {
      const last = real[real.length - 1]
      fcst[0].planillasFor = last.planillas
      fcst[0].montoFor = last.monto
    }
    return [...real, ...fcst]
  }, [data])

  return (
    <>
      {/* KPIs con deltas */}
      <div ref={kpisRef} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <KpiCard
          dark={dark}
          icon={TrendingUp}
          label="Planillas"
          value={fmtNum(data.kpis.totalPlanillas)}
          tooltip="Total de planillas que coinciden con los filtros"
          gradient="from-indigo-500 to-violet-600"
          delta={data.deltaMes?.planillas}
        />
        <KpiCard
          dark={dark}
          icon={Wallet}
          label="Monto total"
          value={fmtMoney(data.kpis.totalMonto)}
          tooltip="Suma del totalGeneral de todas las planillas filtradas"
          gradient="from-emerald-500 to-teal-600"
          delta={data.deltaMes?.monto}
        />
        <KpiCard
          dark={dark}
          icon={Activity}
          label="Ticket promedio"
          value={fmtMoney(data.kpis.promedioMonto)}
          tooltip="Monto promedio por planilla aprobada"
          gradient="from-amber-500 to-orange-600"
        />
        <KpiCard
          dark={dark}
          icon={Users}
          label="Solicitantes"
          value={fmtNum(data.kpis.usuariosDistintos)}
          tooltip="Usuarios distintos cuyas planillas fueron aprobadas"
          gradient="from-pink-500 to-rose-600"
        />
        <KpiCard
          dark={dark}
          icon={Clock}
          label="T. aprob."
          value={`${data.kpis.tiempoPromedioHoras} h`}
          tooltip="Promedio de horas entre creación y aprobación"
          gradient="from-sky-500 to-cyan-600"
        />
      </div>

      {/* Proyección cierre de mes */}
      {data.proyeccionCierre && (
        <div className={`${t.card} rounded-3xl border shadow-sm p-5`}>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500 to-pink-500 flex items-center justify-center shadow-lg shadow-fuchsia-500/30">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${t.text}`}>Proyección cierre de mes</h3>
              <p className={`text-xs ${t.sub}`}>
                Día {data.proyeccionCierre.diaActual} de {data.proyeccionCierre.ultimoDia} ·{' '}
                {fmtMesLabel(data.proyeccionCierre.mes)}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <ProjBox
              dark={dark}
              label="Hoy"
              value={`${data.proyeccionCierre.actualPlanillas} planillas`}
              sub={fmtMoney(data.proyeccionCierre.actualMonto)}
            />
            <ProjBox
              dark={dark}
              label="Proyectado fin de mes"
              highlight
              value={`${data.proyeccionCierre.proyectadoPlanillas} planillas`}
              sub={fmtMoney(data.proyeccionCierre.proyectadoMonto)}
            />
            <ProjBox
              dark={dark}
              label="Progreso"
              value={`${Math.round((data.proyeccionCierre.diaActual / data.proyeccionCierre.ultimoDia) * 100)}%`}
              sub="del mes transcurrido"
              progress={data.proyeccionCierre.diaActual / data.proyeccionCierre.ultimoDia}
            />
          </div>
        </div>
      )}

      {/* Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          dark={dark}
          t={t}
          title="Evolución mensual + Pronóstico"
          subtitle="Planillas y monto · forecast con regresión lineal"
          icon={TrendingUp}
          className="lg:col-span-2"
        >
          {evolucionConForecast.length === 0 ? (
            <Empty dark={dark} />
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <ComposedChart
                data={evolucionConForecast.map((m) => ({ ...m, mesLabel: fmtMesLabel(m.mes) }))}
                margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gMontoR" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={t.grid} />
                <XAxis dataKey="mesLabel" stroke={t.axis} tick={{ fontSize: 12 }} />
                <YAxis yAxisId="left" stroke="#6366f1" tick={{ fontSize: 12 }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#10b981"
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v) => `S/${v}`}
                />
                <RTooltip content={<RichTooltip dark={dark} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="montoReal"
                  name="Monto S/"
                  stroke="#10b981"
                  fill="url(#gMontoR)"
                  strokeWidth={2.5}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="planillasReal"
                  name="Planillas"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="planillasFor"
                  name="Pronóstico planillas"
                  stroke="#6366f1"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={{ r: 4 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="montoFor"
                  name="Pronóstico monto"
                  stroke="#10b981"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          dark={dark}
          t={t}
          title="Top 10 solicitantes"
          subtitle="Por monto · clic para ver detalle"
          icon={Award}
        >
          {data.topUsuarios.length === 0 ? (
            <Empty dark={dark} />
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(280, data.topUsuarios.length * 32)}>
              <BarChart layout="vertical" data={data.topUsuarios} margin={{ top: 5, right: 20, left: 80, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
                <XAxis type="number" stroke={t.axis} tick={{ fontSize: 12 }} tickFormatter={(v) => `S/${v}`} />
                <YAxis type="category" dataKey="nombre" stroke={t.label} tick={{ fontSize: 11 }} width={120} />
                <RTooltip content={<RichTooltip dark={dark} valueFormatter={(v: number) => fmtMoney(v)} />} />
                <Bar
                  dataKey="monto"
                  name="Monto S/"
                  radius={[0, 8, 8, 0]}
                  cursor="pointer"
                  onClick={(d: any) => onUserClick(d.userId)}
                >
                  {data.topUsuarios.map((_, i) => (
                    <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard dark={dark} t={t} title="Distribución por tipo" subtitle="Rendición vs Caja Chica" icon={PieChart}>
          {data.distribucionTipo.every((d) => d.count === 0) ? (
            <Empty dark={dark} />
          ) : (
            <ResponsiveContainer width="100%" height={290}>
              <RPieChart>
                <Pie
                  data={data.distribucionTipo.filter((d) => d.count > 0)}
                  dataKey="count"
                  nameKey="tipo"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={105}
                  paddingAngle={3}
                  label={(e: any) => `${e.tipo}: ${e.count}`}
                  labelLine={{ stroke: t.label }}
                >
                  {data.distribucionTipo
                    .filter((d) => d.count > 0)
                    .map((d, i) => (
                      <Cell
                        key={i}
                        fill={PALETTE_TIPO[d.tipo] || PALETTE[i]}
                        stroke={dark ? '#0b1020' : '#fff'}
                        strokeWidth={2}
                      />
                    ))}
                </Pie>
                <RTooltip content={<RichTooltip dark={dark} />} />
              </RPieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          dark={dark}
          t={t}
          title="Heatmap anual"
          subtitle="Aprobaciones por día · último año"
          icon={Calendar}
          className="lg:col-span-2"
        >
          <Heatmap data={data.heatmap} dark={dark} />
        </ChartCard>

        <ChartCard
          dark={dark}
          t={t}
          title="Día de la semana"
          subtitle="Cuándo aprueba más"
          icon={Calendar}
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.distribucionDia} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={t.grid} />
              <XAxis dataKey="dia" stroke={t.axis} tick={{ fontSize: 12 }} />
              <YAxis stroke={t.axis} tick={{ fontSize: 12 }} />
              <RTooltip content={<RichTooltip dark={dark} />} />
              <Bar dataKey="planillas" name="Planillas" radius={[8, 8, 0, 0]}>
                {data.distribucionDia.map((d, i) => (
                  <Cell
                    key={i}
                    fill={d.diaIndex === 0 || d.diaIndex === 6 ? (dark ? '#475569' : '#cbd5e1') : '#6366f1'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Tabla detalle */}
      <DataTable data={data} dark={dark} t={t} />
    </>
  )
}

// ===== TAB: Usuarios =====

function UsuariosTab({
  data,
  dark,
  t,
  loading,
  search,
  setSearch,
  roleFilter,
  setRoleFilter,
  activityFilter,
  setActivityFilter,
  onUserClick,
}: any) {
  const filtered = useMemo(() => {
    if (!data) return []
    return data.users.filter((u: any) => {
      if (search && !`${u.name || ''} ${u.email}`.toLowerCase().includes(search.toLowerCase())) return false
      if (roleFilter && u.role !== roleFilter) return false
      if (activityFilter === 'active' && !u.recientementeActivo) return false
      if (activityFilter === 'inactive' && (u.daysSince === null || u.daysSince <= 90)) return false
      return true
    })
  }, [data, search, roleFilter, activityFilter])

  const roles = useMemo(() => (data ? Array.from(new Set(data.users.map((u: any) => u.role))).sort() : []), [data])

  if (loading)
    return (
      <div className={`${t.card} rounded-3xl border p-8 text-center ${t.sub}`}>
        <Sparkles className="w-6 h-6 mx-auto animate-pulse mb-2" />
        Cargando usuarios...
      </div>
    )
  if (!data) return null

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          dark={dark}
          icon={Users}
          label="Total usuarios"
          value={fmtNum(data.stats.totalUsuarios)}
          tooltip="Usuarios con al menos 1 documento creado"
          gradient="from-indigo-500 to-violet-600"
        />
        <KpiCard
          dark={dark}
          icon={Activity}
          label="Activos (30d)"
          value={fmtNum(data.stats.activosUlt30)}
          tooltip="Usuarios con actividad en los últimos 30 días"
          gradient="from-emerald-500 to-teal-600"
        />
        <KpiCard
          dark={dark}
          icon={Clock}
          label="Inactivos (90d+)"
          value={fmtNum(data.stats.inactivos90Plus)}
          tooltip="Usuarios sin actividad hace más de 90 días"
          gradient="from-amber-500 to-orange-600"
        />
        <KpiCard
          dark={dark}
          icon={Layers}
          label="Total documentos"
          value={fmtNum(data.stats.sumaDocs)}
          tooltip="Suma total de movilidades + gastos + facturas"
          gradient="from-pink-500 to-rose-600"
        />
      </div>

      <div className={`${t.card} rounded-3xl border shadow-sm overflow-hidden`}>
        <div className="p-5 border-b border-slate-200/50 dark:border-slate-700/50 flex flex-wrap items-center gap-3">
          <h3 className={`text-sm font-bold ${t.text} flex-1 min-w-[180px]`}>
            Listado de usuarios activos del sistema
          </h3>
          <div className="flex flex-wrap gap-2">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border ${t.inputBg}`}>
              <Search className="w-3.5 h-3.5 opacity-50" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar usuario..."
                className="bg-transparent outline-none w-40"
              />
            </div>
            <div className="w-44">
              <SearchableSelect
                dark={dark}
                value={roleFilter}
                onChange={setRoleFilter}
                placeholder="Todos los roles"
                searchable={false}
                options={roles.map((r: any) => ({ value: r, label: r }))}
              />
            </div>
            <div className="w-44">
              <SearchableSelect
                dark={dark}
                value={activityFilter}
                onChange={setActivityFilter}
                placeholder="Toda actividad"
                searchable={false}
                options={[
                  { value: 'active', label: 'Activos (30 días)' },
                  { value: 'inactive', label: 'Inactivos (90+)' },
                ]}
              />
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead
              className={`${dark ? 'bg-slate-800/40' : 'bg-slate-50/70'} text-[11px] uppercase tracking-wider ${t.sub}`}
            >
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Usuario</th>
                <th className="px-4 py-3 text-left font-semibold">Rol</th>
                <th className="px-4 py-3 text-left font-semibold">Sede</th>
                <th className="px-4 py-3 text-right font-semibold">Movilidades</th>
                <th className="px-4 py-3 text-right font-semibold">Gastos</th>
                <th className="px-4 py-3 text-right font-semibold">Facturas</th>
                <th className="px-4 py-3 text-right font-semibold">Total docs</th>
                <th className="px-4 py-3 text-right font-semibold">Monto total</th>
                <th className="px-4 py-3 text-left font-semibold">Última actividad</th>
                <th className="px-4 py-3 text-left font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${dark ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {filtered.map((u: any) => (
                <tr
                  key={u.id}
                  className={`${dark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/70'} transition-colors cursor-pointer`}
                  onClick={() => onUserClick(u.id)}
                >
                  <td className="px-4 py-3">
                    <div className={`font-medium ${t.text}`}>{u.name || u.email}</div>
                    <div className={`text-xs ${t.muted}`}>{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${dark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-50 text-indigo-700'}`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className={`px-4 py-3 text-xs ${t.sub}`}>{u.sede || '—'}</td>
                  <td className={`px-4 py-3 text-right font-mono text-xs ${t.text}`}>{u.movilidades}</td>
                  <td className={`px-4 py-3 text-right font-mono text-xs ${t.text}`}>{u.gastos}</td>
                  <td className={`px-4 py-3 text-right font-mono text-xs ${t.text}`}>{u.invoices}</td>
                  <td className={`px-4 py-3 text-right font-bold ${t.text}`}>{u.totalDocs}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${t.text}`}>{fmtMoney(u.totalMonto)}</td>
                  <td className={`px-4 py-3 text-xs ${t.sub}`}>
                    {u.lastActivity ? (
                      <>
                        {fmtDate(u.lastActivity)} <span className={t.muted}>· hace {u.daysSince}d</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        u.recientementeActivo
                          ? dark
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-emerald-50 text-emerald-700'
                          : u.daysSince !== null && u.daysSince > 90
                            ? dark
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-red-50 text-red-700'
                            : dark
                              ? 'bg-slate-700 text-slate-300'
                              : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      {u.recientementeActivo
                        ? 'Activo'
                        : u.daysSince !== null && u.daysSince > 90
                          ? 'Inactivo'
                          : 'Bajo'}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className={`px-4 py-12 text-center ${t.muted}`}>
                    Sin usuarios con los filtros
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ===== TAB: Aprobadores =====

function AprobadoresTab({ data, dark, t }: any) {
  if (!data)
    return (
      <div className={`${t.card} rounded-3xl border p-8 text-center ${t.sub}`}>
        <Sparkles className="w-6 h-6 mx-auto animate-pulse mb-2" />
        Cargando comparativa...
      </div>
    )

  return (
    <>
      <div className={`${t.card} rounded-3xl border shadow-sm overflow-hidden`}>
        <div className="p-5 border-b border-slate-200/50 dark:border-slate-700/50">
          <h3 className={`text-sm font-bold ${t.text}`}>Comparativa entre aprobadores</h3>
          <p className={`text-xs ${t.sub} mt-0.5`}>Quién aprueba más, qué tan rápido, tasa de rechazo</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead
              className={`${dark ? 'bg-slate-800/40' : 'bg-slate-50/70'} text-[11px] uppercase tracking-wider ${t.sub}`}
            >
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Aprobador</th>
                <th className="px-4 py-3 text-right font-semibold">Aprobadas</th>
                <th className="px-4 py-3 text-right font-semibold">Rechazadas</th>
                <th className="px-4 py-3 text-right font-semibold">Tasa rechazo</th>
                <th className="px-4 py-3 text-right font-semibold">Monto aprobado</th>
                <th className="px-4 py-3 text-right font-semibold">Ticket promedio</th>
                <th className="px-4 py-3 text-right font-semibold">T. promedio</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${dark ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {data.aprobadores.map((a: any, i: number) => (
                <tr
                  key={a.id}
                  className={`${dark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/70'} transition-colors`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-md`}
                        style={{
                          background: `linear-gradient(135deg, ${PALETTE[i % PALETTE.length]}, ${PALETTE[(i + 2) % PALETTE.length]})`,
                        }}
                      >
                        {(a.name || a.email).slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className={`font-medium ${t.text}`}>{a.name}</div>
                        <div className={`text-xs ${t.muted}`}>{a.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className={`px-4 py-3 text-right font-bold ${dark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    {a.aprobadas}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold ${a.rechazadas > 0 ? (dark ? 'text-red-300' : 'text-red-700') : t.muted}`}
                  >
                    {a.rechazadas}
                  </td>
                  <td className={`px-4 py-3 text-right text-xs ${t.sub}`}>{a.tasaRechazo}%</td>
                  <td className={`px-4 py-3 text-right font-semibold ${t.text}`}>{fmtMoney(a.montoAprobado)}</td>
                  <td className={`px-4 py-3 text-right text-xs ${t.sub}`}>{fmtMoney(a.ticketPromedio)}</td>
                  <td className={`px-4 py-3 text-right text-xs ${t.sub}`}>{a.tiempoPromedioHoras}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ===== TAB: Anomalías =====

function AnomaliasTab({ data, dark, t }: { data: ReportData; dark: boolean; t: any }) {
  return (
    <>
      <div className={`${t.card} rounded-3xl border shadow-sm p-5`}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center shadow-lg shadow-red-500/30">
            <AlertTriangle className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className={`text-sm font-bold ${t.text}`}>Anomalías detectadas</h3>
            <p className={`text-xs ${t.sub} mt-0.5`}>
              Z-score sobre montos · tiempos atípicos · {data.anomalias.length} casos
            </p>
          </div>
        </div>
        {data.anomalias.length === 0 ? (
          <div className={`text-center py-12 ${t.muted}`}>
            <AlertTriangle className="w-12 h-12 mx-auto mb-2 opacity-30" />
            <p className="text-sm">Sin anomalías para los filtros seleccionados</p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.anomalias.map((a) => (
              <div
                key={a.id}
                className={`p-3 rounded-xl border ${dark ? 'bg-slate-900/40 border-slate-800' : 'bg-white/60 border-slate-200'} flex items-start gap-3`}
              >
                <div
                  className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${dark ? 'bg-red-500/20' : 'bg-red-50'}`}
                >
                  <AlertTriangle className={`w-4 h-4 ${dark ? 'text-red-300' : 'text-red-600'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className={`font-mono text-xs ${t.sub}`}>{a.nroPlanilla || '—'}</span>
                    <span className={`font-semibold ${t.text}`}>{a.nombresApellidos}</span>
                    <span className={`text-xs ${t.muted}`}>· {a.userName}</span>
                    <span className={`ml-auto font-bold ${t.text}`}>{fmtMoney(a.monto)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {a.motivos.map((m, i) => (
                      <span
                        key={i}
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${dark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-700'}`}
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                  <div className={`text-xs ${t.muted} mt-1`}>{fmtDate(a.aprobadoEn)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

// ===== TAB: Funnel =====

function FunnelTab({ data, dark, t }: { data: ReportData; dark: boolean; t: any }) {
  const max = Math.max(...data.funnel.map((f) => f.count), 1)
  return (
    <div className={`${t.card} rounded-3xl border shadow-sm p-5`}>
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-cyan-500/30">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div>
          <h3 className={`text-sm font-bold ${t.text}`}>Funnel de aprobación</h3>
          <p className={`text-xs ${t.sub} mt-0.5`}>De subidas a sincronización · todas las planillas en el rango</p>
        </div>
      </div>
      <div className="space-y-3">
        {data.funnel.map((f) => {
          const pct = (f.count / max) * 100
          return (
            <div key={f.etapa}>
              <div className="flex justify-between text-xs mb-1">
                <span className={`font-semibold ${t.text}`}>{f.etapa}</span>
                <span className={t.sub}>{fmtNum(f.count)}</span>
              </div>
              <div className={`h-9 rounded-xl overflow-hidden ${dark ? 'bg-slate-800/40' : 'bg-slate-100/80'}`}>
                <div
                  className="h-full rounded-xl flex items-center px-3 text-xs font-semibold text-white transition-all duration-700"
                  style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${f.color}, ${f.color}cc)` }}
                >
                  {pct.toFixed(0)}%
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ===== Drill-down modal =====

function DrillDownModal({
  data,
  usersData,
  userId,
  onClose,
  dark,
}: {
  data: ReportData
  usersData: UsersActivityData | null
  userId: string
  onClose: () => void
  dark: boolean
}) {
  const userPlanillas = data.planillas.filter((p) => p.usuario.id === userId)
  const userInfo = usersData?.users.find((u) => u.id === userId)
  const total = userPlanillas.reduce((a, p) => a + p.totalGeneral, 0)

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:hidden">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative w-full max-w-3xl max-h-[80vh] rounded-3xl border shadow-2xl overflow-hidden ${dark ? 'bg-slate-900/95 border-slate-700' : 'bg-white/95 border-slate-200'} backdrop-blur-xl`}
      >
        <div className={`p-5 border-b ${dark ? 'border-slate-800' : 'border-slate-200'} flex items-center gap-3`}>
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg">
            <UserCheck className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h3 className={`text-lg font-bold ${dark ? 'text-slate-100' : 'text-slate-800'}`}>
              {userPlanillas[0]?.usuario.name || userInfo?.name || 'Usuario'}
            </h3>
            <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {userPlanillas.length} planillas · {fmtMoney(total)}
              {userInfo && (
                <>
                  {' '}
                  · {userInfo.role} · {userInfo.sede || 'sin sede'}
                </>
              )}
            </p>
          </div>
          <button onClick={onClose} className={`p-2 rounded-lg ${dark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`}>
            ✕
          </button>
        </div>
        <div className="overflow-y-auto max-h-[calc(80vh-80px)] p-5">
          {userPlanillas.length === 0 ? (
            <p className={`text-center py-8 text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              Sin planillas para este usuario en el rango filtrado
            </p>
          ) : (
            <div className="space-y-2">
              {userPlanillas.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border ${dark ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50/60 border-slate-200'} flex items-center gap-3`}
                >
                  <div className={`font-mono text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {p.nroPlanilla || '—'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                      {p.tipoOperacion || 'Sin asignar'}{' '}
                      {p.nroRendicion || p.nroCajaChica ? `#${p.nroRendicion || p.nroCajaChica}` : ''}
                    </div>
                    <div className={`text-xs ${dark ? 'text-slate-500' : 'text-slate-400'}`}>
                      {fmtDate(p.aprobadoEn)} · {p.estadoAprobacion}
                    </div>
                  </div>
                  <div className={`font-bold ${dark ? 'text-slate-100' : 'text-slate-800'}`}>
                    {fmtMoney(p.totalGeneral)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ===== Componentes auxiliares =====

function KpiCard({ icon: Icon, label, value, tooltip, gradient, delta, dark }: any) {
  const showDelta = delta !== undefined && delta !== null && Math.abs(delta) > 0.1
  const positive = (delta ?? 0) >= 0
  return (
    <div
      data-kpi
      title={tooltip}
      className={`group relative rounded-2xl border shadow-sm p-4 overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-help ${dark ? 'bg-slate-900/60 border-slate-800/80 backdrop-blur-xl' : 'bg-white/70 border-white backdrop-blur-xl'}`}
    >
      <div
        className={`absolute -right-6 -top-6 w-24 h-24 rounded-full bg-gradient-to-br ${gradient} opacity-20 group-hover:opacity-30 group-hover:scale-110 transition-all duration-500`}
      />
      <div className="relative">
        <div
          className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center shadow-lg mb-3`}
        >
          <Icon className="w-4 h-4 text-white" />
        </div>
        <p
          className={`text-[11px] font-semibold uppercase tracking-wider ${dark ? 'text-slate-400' : 'text-slate-500'} mb-0.5`}
        >
          {label}
        </p>
        <p className={`text-xl font-bold truncate ${dark ? 'text-slate-100' : 'text-slate-800'}`}>{value}</p>
        {showDelta && (
          <p
            className={`text-[11px] font-semibold mt-1 flex items-center gap-1 ${positive ? 'text-emerald-500' : 'text-rose-500'}`}
          >
            {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {positive ? '+' : ''}
            {delta.toFixed(1)}% vs mes anterior
          </p>
        )}
      </div>
    </div>
  )
}

function ChartCard({ title, subtitle, icon: Icon, children, className = '', dark, t }: any) {
  return (
    <div className={`${t.card} rounded-3xl border shadow-sm p-5 h-full ${className}`}>
      <div className="flex items-start gap-3 mb-4">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${dark ? 'bg-slate-800/60' : 'bg-slate-100/80'}`}
        >
          <Icon className={`w-4 h-4 ${dark ? 'text-indigo-300' : 'text-indigo-600'}`} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className={`text-sm font-bold ${t.text}`}>{title}</h3>
          {subtitle && <p className={`text-xs ${t.sub} mt-0.5`}>{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}

function Empty({ dark }: { dark: boolean }) {
  return (
    <div
      className={`h-[260px] flex flex-col items-center justify-center ${dark ? 'text-slate-700' : 'text-slate-300'}`}
    >
      <PieChart className="w-12 h-12 mb-2 opacity-50" />
      <p className="text-sm">Sin datos para los filtros</p>
    </div>
  )
}

function RichTooltip({ active, payload, label, dark, valueFormatter }: any) {
  if (!active || !payload?.length) return null
  return (
    <div
      className={`rounded-xl shadow-2xl px-3 py-2.5 text-xs border ${dark ? 'bg-slate-900/95 text-slate-100 border-slate-700' : 'bg-white/95 text-slate-800 border-slate-200'} backdrop-blur-xl`}
    >
      {label !== undefined && (
        <p className={`font-bold mb-1.5 pb-1.5 border-b ${dark ? 'border-slate-700' : 'border-slate-200'}`}>{label}</p>
      )}
      {payload
        .filter((p: any) => p.value !== null && p.value !== undefined)
        .map((p: any, i: number) => (
          <p key={i} className="flex items-center gap-2 py-0.5">
            <span className="w-2 h-2 rounded-full" style={{ background: p.color || p.fill }} />
            <span className={dark ? 'text-slate-400' : 'text-slate-500'}>{p.name}:</span>
            <span className="font-bold ml-auto">
              {valueFormatter
                ? valueFormatter(p.value)
                : typeof p.value === 'number' && p.value > 100
                  ? fmtMoney(p.value)
                  : fmtNum(p.value)}
            </span>
          </p>
        ))}
    </div>
  )
}

function ProjBox({ label, value, sub, highlight, progress, dark }: any) {
  return (
    <div
      className={`p-4 rounded-2xl border ${
        highlight
          ? dark
            ? 'bg-fuchsia-500/15 border-fuchsia-500/40'
            : 'bg-gradient-to-br from-fuchsia-50 to-pink-50 border-fuchsia-200/60'
          : dark
            ? 'bg-slate-800/40 border-slate-700'
            : 'bg-slate-50/60 border-slate-200'
      }`}
    >
      <p
        className={`text-[10px] font-semibold uppercase tracking-wider ${dark ? 'text-slate-400' : 'text-slate-500'} mb-1`}
      >
        {label}
      </p>
      <p className={`text-lg font-bold ${dark ? 'text-slate-100' : 'text-slate-800'}`}>{value}</p>
      <p className={`text-xs ${dark ? 'text-slate-500' : 'text-slate-400'}`}>{sub}</p>
      {progress !== undefined && (
        <div className={`mt-2 h-1.5 rounded-full overflow-hidden ${dark ? 'bg-slate-700' : 'bg-slate-200'}`}>
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-700"
            style={{ width: `${Math.min(100, progress * 100)}%` }}
          />
        </div>
      )}
    </div>
  )
}

function DataTable({ data, dark, t }: { data: ReportData; dark: boolean; t: any }) {
  return (
    <div className={`${t.card} rounded-3xl border shadow-sm overflow-hidden`}>
      <div
        className={`p-5 border-b ${dark ? 'border-slate-800/50' : 'border-slate-200/50'} flex items-center justify-between`}
      >
        <div>
          <h3 className={`text-sm font-bold ${t.text}`}>Detalle de planillas</h3>
          <p className={`text-xs ${t.sub} mt-0.5`}>
            Mostrando {data.planillas.length} de {data.kpis.totalPlanillas}
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead
            className={`${dark ? 'bg-slate-800/40' : 'bg-slate-50/70'} text-[11px] uppercase tracking-wider ${t.sub}`}
          >
            <tr>
              <th className="px-4 py-3 text-left font-semibold">N° Planilla</th>
              <th className="px-4 py-3 text-left font-semibold">Solicitante</th>
              <th className="px-4 py-3 text-left font-semibold">Sede</th>
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-left font-semibold">Tipo</th>
              <th className="px-4 py-3 text-left font-semibold">Asignado</th>
              <th className="px-4 py-3 text-left font-semibold">Estado</th>
              <th className="px-4 py-3 text-left font-semibold">Aprobado</th>
            </tr>
          </thead>
          <tbody className={`divide-y ${dark ? 'divide-slate-800' : 'divide-slate-100'}`}>
            {data.planillas.map((p) => (
              <tr key={p.id} className={`${dark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/70'} transition-colors`}>
                <td className={`px-4 py-3 font-mono text-xs ${t.sub}`}>{p.nroPlanilla || '—'}</td>
                <td className="px-4 py-3">
                  <div className={`font-medium ${t.text}`}>{p.nombresApellidos || p.usuario.name}</div>
                  <div className={`text-xs ${t.muted}`}>{p.cargo || '—'}</div>
                </td>
                <td className={`px-4 py-3 text-xs ${t.sub}`}>{p.usuario.sede || '—'}</td>
                <td className={`px-4 py-3 text-right font-semibold ${t.text}`}>{fmtMoney(p.totalGeneral)}</td>
                <td className="px-4 py-3">
                  {p.tipoOperacion ? (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        p.tipoOperacion === 'RENDICION'
                          ? dark
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'bg-indigo-50 text-indigo-700'
                          : dark
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {p.tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
                    </span>
                  ) : (
                    <span className={`text-xs ${t.muted}`}>Sin asignar</span>
                  )}
                </td>
                <td className={`px-4 py-3 font-mono text-xs ${t.sub}`}>{p.nroRendicion || p.nroCajaChica || '—'}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      p.estadoAprobacion === 'APROBADA'
                        ? dark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-green-50 text-green-700'
                        : p.estadoAprobacion === 'RECHAZADA'
                          ? dark
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-red-50 text-red-700'
                          : dark
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {p.estadoAprobacion}
                  </span>
                </td>
                <td className={`px-4 py-3 text-xs ${t.sub}`}>{fmtDate(p.aprobadoEn)}</td>
              </tr>
            ))}
            {data.planillas.length === 0 && (
              <tr>
                <td colSpan={8} className={`px-4 py-12 text-center ${t.muted}`}>
                  Sin planillas para los filtros
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
