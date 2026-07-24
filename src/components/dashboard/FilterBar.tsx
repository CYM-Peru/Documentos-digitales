'use client'

import { memo, useRef, useEffect } from 'react'
import gsap from 'gsap'
import { Session } from 'next-auth'
import { Rendicion } from '@/types/dashboard'
import { XCircle, CheckCircle2, Lock, Unlock, FolderOpen, Store, User } from '@/lib/icons'

interface FilterBarProps {
  searchQuery: string
  setSearchQuery: (q: string) => void
  filter: string
  setFilter: (f: string) => void
  selectionMode: boolean
  setSelectionMode: (mode: boolean) => void
  setSelectedIds: (ids: string[]) => void
  userFilter: string
  setUserFilter: (filter: string) => void
  users: Array<{ id: string; name: string; email: string }>
  userDocumentCountsById: Record<string, number>
  invoicesLength: number
  session: Session | null
  operationType: string | null
  estadoCierre: 'todas' | 'abiertas' | 'cerradas'
  setEstadoCierre: (estado: 'todas' | 'abiertas' | 'cerradas') => void
  showSaldosPanel: boolean
  setShowSaldosPanel: (show: boolean) => void
  modoTrabajo: boolean
  setModoTrabajo: (modo: boolean) => void
  filtroUsuarioRend: string
  setFiltroUsuarioRend: (filtro: string) => void
  rendiciones: Rendicion[]
}

const FilterBar = memo(function FilterBar({
  searchQuery,
  setSearchQuery,
  filter,
  setFilter,
  selectionMode,
  setSelectionMode,
  setSelectedIds,
  userFilter,
  setUserFilter,
  users,
  userDocumentCountsById,
  invoicesLength,
  session,
  operationType,
  estadoCierre,
  setEstadoCierre,
  showSaldosPanel,
  setShowSaldosPanel,
  modoTrabajo,
  setModoTrabajo,
  filtroUsuarioRend,
  setFiltroUsuarioRend,
  rendiciones,
}: FilterBarProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const animatedRef = useRef(false)

  useEffect(() => {
    if (containerRef.current && !animatedRef.current) {
      animatedRef.current = true
      gsap.fromTo(containerRef.current, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' })
    }
  }, [])

  return (
    <div
      ref={containerRef}
      className="bg-white/80 backdrop-blur-sm rounded-xl border border-gray-200 shadow-sm p-3 mb-3"
    >
      {/* FILA 1: Búsqueda + Filtros de estado + Selección */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Búsqueda */}
        <div className="relative flex-1 min-w-[140px]">
          <svg
            className="absolute left-2.5 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <input
            type="text"
            placeholder="Buscar..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm text-slate-800 placeholder-slate-400 transition-all"
          />
        </div>

        {/* Filtros de estado - Pills compactos */}
        <div className="flex gap-1">
          {[
            { id: 'all', label: 'Todas', color: 'bg-slate-600' },
            { id: 'completed', label: 'OK', color: 'bg-emerald-600' },
            { id: 'processing', label: 'Proc', color: 'bg-amber-500' },
            { id: 'failed', label: 'Error', color: 'bg-red-500' },
          ].map((f, idx) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 hover:scale-105 active:scale-95 ${
                filter === f.id ? `${f.color} text-white shadow-md` : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
          {/* Botón selección */}
          <button
            onClick={() => {
              setSelectionMode(!selectionMode)
              setSelectedIds([])
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all hover:scale-105 active:scale-95 ${
              selectionMode ? 'bg-rose-500 text-white shadow-md' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {selectionMode ? <XCircle className="w-3 h-3 inline" /> : <CheckCircle2 className="w-3 h-3 inline" />}
          </button>
        </div>

        {/* Filtro usuario docs - Solo admins */}
        {!['USER_L1', 'USER_L2'].includes(session?.user?.role || '') && users.length > 0 && (
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all cursor-pointer"
          >
            <option value="all">Todos ({invoicesLength})</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name || user.email.split('@')[0]} ({userDocumentCountsById[user.id] || 0})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* FILA 2: Solo para Rendiciones/Cajas - Filtros estado + Usuario + Toggle */}
      {(operationType === 'RENDICION' || operationType === 'CAJA_CHICA') && (
        <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-slate-200">
          {/* Estado Abiertas/Cerradas */}
          <div className="flex gap-1">
            {[
              { id: 'abiertas', label: 'Abiertas', color: 'bg-emerald-600' },
              { id: 'cerradas', label: 'Cerradas', color: 'bg-slate-500' },
              { id: 'todas', label: 'Todas', color: 'bg-blue-600' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setEstadoCierre(f.id as 'todas' | 'abiertas' | 'cerradas')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 hover:scale-105 active:scale-95 ${
                  estadoCierre === f.id
                    ? `${f.color} text-white shadow-md`
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.id === 'abiertas' ? (
                  <Unlock className="w-3 h-3 inline mr-1" />
                ) : f.id === 'cerradas' ? (
                  <Lock className="w-3 h-3 inline mr-1" />
                ) : (
                  <FolderOpen className="w-3 h-3 inline mr-1" />
                )}{' '}
                {f.label}
              </button>
            ))}
          </div>

          {/* Botón Tiendas - Solo para CAJA_CHICA y roles con permisos */}
          {operationType === 'CAJA_CHICA' &&
            ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS', 'STAFF'].includes(
              session?.user?.role || ''
            ) && (
              <>
                <div className="hidden sm:block w-px h-6 bg-slate-300" />
                <button
                  onClick={() => setShowSaldosPanel(!showSaldosPanel)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 hover:scale-105 active:scale-95 ${
                    showSaldosPanel
                      ? 'bg-purple-600 text-white shadow-md'
                      : 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                  }`}
                >
                  <Store className="w-3 h-3 inline mr-1" /> Tiendas
                </button>
              </>
            )}

          {/* Solo para roles superiores: Toggle + Filtro usuario */}
          {['SUPER_ADMIN', 'STAFF', 'VERIFICADOR', 'APROBADOR', 'SUPERVISOR_TIENDAS'].includes(
            session?.user?.role || ''
          ) && (
            <>
              {/* Separador visual */}
              <div className="hidden sm:block w-px h-6 bg-slate-300" />

              {/* Toggle Solo mías */}
              <button
                onClick={() => {
                  setModoTrabajo(!modoTrabajo)
                  if (!modoTrabajo) setFiltroUsuarioRend('')
                }}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] ${
                  modoTrabajo ? 'bg-amber-500 text-white shadow-md' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>Solo mías</span>
                <span
                  className={`w-8 h-4 rounded-full relative transition-colors ${modoTrabajo ? 'bg-amber-300' : 'bg-slate-300'}`}
                >
                  <span
                    className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${modoTrabajo ? 'translate-x-4' : 'translate-x-0.5'}`}
                  />
                </span>
              </button>

              {/* Filtro por usuario - Solo si NO está en modo trabajo */}
              {!modoTrabajo && (
                <div className="flex items-center gap-2">
                  <select
                    value={filtroUsuarioRend}
                    onChange={(e) => setFiltroUsuarioRend(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all cursor-pointer min-w-[160px]"
                  >
                    <option value="">Todos los usuarios</option>
                    {/* Usuarios únicos de rendiciones con nombres completos */}
                    {Array.from(new Set(rendiciones.map((r) => r.CodUserAsg)))
                      .filter(Boolean)
                      .sort()
                      .map((username) => {
                        // Buscar nombre completo en la lista de usuarios
                        const userInfo = users.find(
                          (u) =>
                            u.name?.toUpperCase().includes(username) || u.email.split('@')[0].toUpperCase() === username
                        )
                        return (
                          <option key={username} value={username}>
                            {userInfo?.name || username}
                          </option>
                        )
                      })}
                  </select>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
})

export default FilterBar
