'use client'

import { useEffect, useState, useCallback } from 'react'
import { useSession, signOut } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { apiUrl } from '@/lib/api-url'
import { toast } from '@/lib/toast'

type CampoRequestType = 'viaticos' | 'rendicion_er'

interface ViaticosAppRendicion {
  nroRend: number
  fchReg: string
  fchRend: string
  codUserAsg: string
  codEstado: string
  codRend: string
  desRend: string
  impMonto: number
  fchInicioViaje: string | null
  fchFinalViaje: string | null
  requestNumber: string | null
  requestType: CampoRequestType
  campoUrl: string | null
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—'
  const date = new Date(d)
  if (isNaN(date.getTime())) return '—'
  // Filtrar 1900-01-01 (sentinel sin fecha)
  if (date.getUTCFullYear() === 1900) return '—'
  return date.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Lima',
  })
}

function fmtMoney(n: number): string {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2,
  }).format(n)
}

function cleanDesRend(s: string): string {
  return s.replace(/\s*\[(?:VIATICOS-APP|ER-APP)\]\s*#VIA-\d{4}-\d+/, '').trim()
}

function TipoBadge({ tipo }: { tipo: CampoRequestType }) {
  const isVia = tipo === 'viaticos'
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ' +
        (isVia ? 'bg-blue-50 text-blue-700 ring-blue-200' : 'bg-violet-50 text-violet-700 ring-violet-200')
      }
      title={isVia ? 'Viáticos (viaje con itinerario)' : 'Solicitud de Rendición (ER administrativo)'}
    >
      {isVia ? 'VIA' : 'ER'}
    </span>
  )
}

function EstadoBadge({ estado }: { estado: string }) {
  const isOpen = estado === '00'
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ' +
        (isOpen ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200')
      }
      title={isOpen ? 'Abierta · pendiente de rendir' : 'Cerrada'}
    >
      <span className={'h-1.5 w-1.5 rounded-full ' + (isOpen ? 'bg-amber-500' : 'bg-emerald-500')} />
      {isOpen ? 'Abierta' : 'Cerrada'}
    </span>
  )
}

export default function RendicionesViaticosPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [rendiciones, setRendiciones] = useState<ViaticosAppRendicion[]>([])
  const [loading, setLoading] = useState(true)
  const [onlyMine, setOnlyMine] = useState(false)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | CampoRequestType>('all')

  const canViewAll = session?.user?.role
    ? ['SUPER_ADMIN', 'STAFF', 'VERIFICADOR', 'APROBADOR'].includes(session.user.role)
    : false

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ onlyMine: String(onlyMine), type: typeFilter })
      const r = await fetch(apiUrl(`/api/rendiciones/viaticos-app?${params}`))
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Error')
      setRendiciones(j.rendiciones || [])
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar rendiciones')
    } finally {
      setLoading(false)
    }
  }, [onlyMine, typeFilter])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
    else if (status === 'authenticated') load()
  }, [status, router, load])

  const filtered = search.trim()
    ? rendiciones.filter(
        (r) =>
          r.desRend.toLowerCase().includes(search.toLowerCase()) ||
          String(r.nroRend).includes(search) ||
          (r.requestNumber || '').toLowerCase().includes(search.toLowerCase()) ||
          r.codUserAsg.toLowerCase().includes(search.toLowerCase())
      )
    : rendiciones

  const totalAbiertas = filtered.filter((r) => r.codEstado === '00').length
  const sumAbiertas = filtered.filter((r) => r.codEstado === '00').reduce((s, r) => s + r.impMonto, 0)

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
        <div className="animate-pulse text-slate-400">Cargando…</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/40">
      {/* Header */}
      <header className="sticky top-0 z-10 backdrop-blur bg-white/80 border-b border-slate-200/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push('/select-operation')}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"
              title="Volver"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Rendiciones desde Campo</h1>
              <p className="text-xs text-slate-500">
                Viáticos y Solicitudes de Rendición generadas desde el App de Campo
              </p>
            </div>
          </div>
          <button
            onClick={async () => {
              try {
                sessionStorage.setItem('logout_pending', '1')
              } catch (_) {}
              await signOut({ redirect: false })
              window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')
            }}
            className="text-xs text-slate-500 hover:text-slate-900 transition-colors"
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="N° rendición, solicitud o vendedor…"
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-all w-full sm:w-72"
              />
            </div>
            {canViewAll && (
              <label className="flex items-center gap-2 text-sm text-slate-700 bg-white ring-1 ring-slate-200 rounded-xl px-3 py-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyMine}
                  onChange={(e) => setOnlyMine(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-500 focus:ring-indigo-300"
                />
                Solo mías
              </label>
            )}
            {/* Filtro de tipo de solicitud */}
            <div className="flex bg-white ring-1 ring-slate-200 rounded-xl p-0.5 text-xs font-semibold">
              {(
                [
                  { v: 'all', label: 'Todas' },
                  { v: 'viaticos', label: 'Viáticos' },
                  { v: 'rendicion_er', label: 'Rendiciones ER' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  onClick={() => setTypeFilter(opt.v)}
                  className={
                    'px-3 py-1.5 rounded-lg transition-colors ' +
                    (typeFilter === opt.v
                      ? opt.v === 'rendicion_er'
                        ? 'bg-violet-100 text-violet-700'
                        : opt.v === 'viaticos'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-slate-200 text-slate-800'
                      : 'text-slate-500 hover:text-slate-800')
                  }
                  title={
                    opt.v === 'rendicion_er'
                      ? 'ER administrativos'
                      : opt.v === 'viaticos'
                        ? 'Viajes con itinerario'
                        : 'Todos los tipos'
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              onClick={load}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white ring-1 ring-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              title="Refrescar"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
              Actualizar
            </button>
          </div>

          {/* KPI chips */}
          <div className="flex gap-2 flex-wrap">
            <div className="bg-white rounded-xl ring-1 ring-slate-200 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Total</p>
              <p className="text-sm font-bold text-slate-900 leading-none">{filtered.length}</p>
            </div>
            <div className="bg-white rounded-xl ring-1 ring-amber-100 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-amber-600 font-bold">Abiertas</p>
              <p className="text-sm font-bold text-amber-700 leading-none">{totalAbiertas}</p>
            </div>
            <div className="bg-gradient-to-br from-indigo-500 to-indigo-600 text-white rounded-xl px-3 py-2 shadow-sm shadow-indigo-200">
              <p className="text-[10px] uppercase tracking-wider text-indigo-100 font-bold">Monto abierto</p>
              <p className="text-sm font-bold leading-none">{fmtMoney(sumAbiertas)}</p>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl ring-1 ring-slate-200 overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-16 text-center text-slate-400 animate-pulse">Cargando rendiciones…</div>
          ) : filtered.length === 0 ? (
            <div className="p-16 text-center">
              <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-indigo-50 flex items-center justify-center">
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-indigo-400"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-800">Sin rendiciones aún</p>
              <p className="text-xs text-slate-400 mt-1">
                {onlyMine
                  ? 'No tienes rendiciones de viáticos generadas desde el App.'
                  : 'Todavía no se han generado rendiciones desde el App de Campo.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      N° Rend.
                    </th>
                    <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Tipo
                    </th>
                    <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Solicitante
                    </th>
                    <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Glosa
                    </th>
                    <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Período
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Monto
                    </th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Estado
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Solicitud
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => (
                    <tr key={r.nroRend} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-mono text-sm font-bold text-indigo-600">{r.nroRend}</span>
                      </td>
                      <td className="px-4 py-3">
                        <TipoBadge tipo={r.requestType} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-slate-700 bg-slate-100 rounded px-1.5 py-0.5">
                          {r.codUserAsg}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        <p className="text-slate-800 truncate">{cleanDesRend(r.desRend)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {fmtDate(r.fchInicioViaje)} <span className="text-slate-300">→</span> {fmtDate(r.fchFinalViaje)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmtMoney(r.impMonto)}</td>
                      <td className="px-4 py-3 text-center">
                        <EstadoBadge estado={r.codEstado} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.requestNumber ? (
                          <a
                            href={r.campoUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-mono text-xs font-semibold transition-colors"
                            title="Ver solicitud en App de Campo"
                          >
                            {r.requestNumber}
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M7 7h10v10" />
                              <path d="M7 17 17 7" />
                            </svg>
                          </a>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-[11px] text-slate-400 text-center mt-4">
          Listadas las rendiciones de AzaleiaPeru con marcador <code className="font-mono">[VIATICOS-APP]</code> o{' '}
          <code className="font-mono">[ER-APP]</code>.
        </p>
      </main>
    </div>
  )
}
