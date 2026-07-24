'use client'

import { memo } from 'react'
import { Session } from 'next-auth'
import { useRouter } from 'next/navigation'
import gsap from 'gsap'
import { FadeIn } from '@/components/animations'
import { Planilla } from '@/types/dashboard'
import { ClipboardList, Wallet, PenLine, Car } from '@/lib/icons'
import { apiUrl } from '@/lib/api-url'

interface DashboardHeaderProps {
  session: Session | null
  operationType: string | null
  pendingPlanillasCount: number
  userPlanillasCount: { pendientes: number; aprobadas: number; rechazadas: number }
  mobileMenuOpen: boolean
  setMobileMenuOpen: (open: boolean) => void
  setUserPlanillas: (planillas: Planilla[]) => void
  setUserPlanillasCount: (counts: { pendientes: number; aprobadas: number; rechazadas: number }) => void
  setShowUserPlanillasModal: (show: boolean) => void
  onLogout: () => void
}

const getThemeColors = () => {
  return {
    bg: 'bg-gradient-to-br from-slate-50 via-gray-50 to-zinc-50',
    header: 'bg-white/95',
    headerBorder: 'border-slate-200/60',
    accent: 'from-indigo-600 to-purple-600',
    text: 'text-gray-900',
    textSecondary: 'text-gray-700',
    textMuted: 'text-gray-500',
    card: 'bg-white',
    cardBorder: 'border-slate-200',
    button: 'bg-white hover:bg-slate-50',
    buttonText: 'text-gray-700',
  }
}

const DashboardHeader = memo(function DashboardHeader({
  session,
  operationType,
  pendingPlanillasCount,
  userPlanillasCount,
  mobileMenuOpen,
  setMobileMenuOpen,
  setUserPlanillas,
  setUserPlanillasCount,
  setShowUserPlanillasModal,
  onLogout,
}: DashboardHeaderProps) {
  const router = useRouter()
  const theme = getThemeColors()

  const handleShowPlanillas = async () => {
    try {
      const response = await fetch(apiUrl('/api/planillas-movilidad/mis-planillas'))
      const data = await response.json()
      if (data.success) {
        setUserPlanillas(data.planillas || [])
        setUserPlanillasCount(data.contadores)
        setShowUserPlanillasModal(true)
      }
    } catch (error) {
      console.error('Error cargando planillas:', error)
    }
  }

  const handleShowPlanillasMobile = async () => {
    try {
      const response = await fetch(apiUrl('/api/planillas-movilidad/mis-planillas'))
      const data = await response.json()
      if (data.success) {
        setUserPlanillas(data.planillas || [])
        setUserPlanillasCount(data.contadores)
        setMobileMenuOpen(false)
        setShowUserPlanillasModal(true)
      }
    } catch (error) {
      console.error('Error:', error)
    }
  }

  return (
    <>
      {/* Header - Responsive con menú hamburguesa en móvil */}
      <FadeIn duration={1} delay={0}>
        <header
          className={`${theme.header} backdrop-blur-lg border-b ${theme.headerBorder} sticky top-0 z-40 shadow-sm relative`}
        >
          <div className="max-w-[1920px] mx-auto px-3 md:px-4 lg:px-6 py-2 md:py-4">
            <div className="flex items-center justify-between">
              {/* Logo y Hamburguesa (Móvil) / Logo normal (Desktop) */}
              <div className="flex items-center gap-2 md:gap-3">
                {/* Botón Hamburguesa - Solo Móvil */}
                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="md:hidden min-w-[44px] min-h-[44px] p-2 hover:bg-gray-100 rounded-lg transition-colors"
                  aria-label="Menú"
                >
                  {mobileMenuOpen ? (
                    <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  ) : (
                    <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                  )}
                </button>

                {/* Logo */}
                <div
                  className={`w-8 h-8 md:w-10 md:h-10 bg-gradient-to-br ${theme.accent} rounded-lg md:rounded-xl flex items-center justify-center shadow-lg`}
                >
                  <svg
                    className="w-5 h-5 md:w-6 md:h-6 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <div>
                  <h1
                    className={`text-sm md:text-lg font-bold bg-gradient-to-r ${theme.accent} bg-clip-text text-transparent`}
                  >
                    Azaleia Invoice
                  </h1>
                  <p className={`text-xs ${theme.textMuted} hidden md:block`}>{session?.user?.organizationName}</p>
                </div>
              </div>

              {/* Usuario - Solo mostrar inicial en móvil */}
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 md:w-10 md:h-10 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-sm">
                  {session?.user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <span className="hidden md:block text-sm font-semibold text-gray-700">
                  {session?.user?.name || session?.user?.email}
                </span>
              </div>

              {/* Botones - Solo Desktop */}
              <div className="hidden md:flex items-center gap-2">
                {operationType && (
                  <button
                    onClick={() => router.push('/select-operation')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                      operationType === 'RENDICION'
                        ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                        : operationType === 'CAJA_CHICA'
                          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                          : operationType === 'GASTO_REPARABLE'
                            ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                            : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                    }`}
                  >
                    {operationType === 'RENDICION' ? (
                      <>
                        <ClipboardList className="w-4 h-4 inline mr-1" />
                        Rendicion
                      </>
                    ) : operationType === 'CAJA_CHICA' ? (
                      <>
                        <Wallet className="w-4 h-4 inline mr-1" />
                        Caja Chica
                      </>
                    ) : operationType === 'GASTO_REPARABLE' ? (
                      <>
                        <PenLine className="w-4 h-4 inline mr-1" />
                        Gasto Rep.
                      </>
                    ) : (
                      <>
                        <Car className="w-4 h-4 inline mr-1" />
                        Planilla
                      </>
                    )}
                  </button>
                )}
                {(session?.user?.role === 'APROBADOR' || session?.user?.role === 'VERIFICADOR') && (
                  <button
                    onClick={() => router.push('/aprobacion-planillas')}
                    className={`relative p-2 ${theme.buttonText} hover:text-blue-600 ${theme.button} rounded-lg transition-colors`}
                    title={`Aprobación de Planillas (${pendingPlanillasCount} pendientes)`}
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    {pendingPlanillasCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center animate-pulse">
                        {pendingPlanillasCount}
                      </span>
                    )}
                  </button>
                )}
                {session?.user?.role !== 'APROBADOR' && (
                  <button
                    onClick={handleShowPlanillas}
                    className={`relative p-2 ${theme.buttonText} ${theme.button} rounded-lg hover:bg-blue-50 transition-colors`}
                    title="Mis Planillas"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    {userPlanillasCount.aprobadas + userPlanillasCount.rechazadas > 0 && (
                      <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-xs font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center">
                        {userPlanillasCount.aprobadas + userPlanillasCount.rechazadas}
                      </span>
                    )}
                  </button>
                )}
                {(session?.user?.role === 'ORG_ADMIN' || session?.user?.role === 'SUPER_ADMIN') && (
                  <button
                    onClick={() => router.push('/admin')}
                    className={`p-2 ${theme.buttonText} hover:text-indigo-600 ${theme.button} rounded-lg transition-colors`}
                    title="Configuración"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                  </button>
                )}
                <a
                  href="https://aplicaciones.azaleia.com.pe"
                  className={`p-2 ${theme.buttonText} hover:text-blue-600 ${theme.button} rounded-lg transition-colors`}
                  title="Volver al Portal"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10 19l-7-7m0 0l7-7m-7 7h18"
                    />
                  </svg>
                </a>
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    if (confirm('¿Cerrar sesión?')) {
                      onLogout()
                    }
                  }}
                  className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition-colors"
                  title="Cerrar sesión"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Menú Lateral Móvil */}
        {mobileMenuOpen && (
          <>
            {/* Backdrop */}
            <div
              ref={(el) => {
                if (el) gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' })
              }}
              className="fixed inset-0 bg-black/50 z-40 md:hidden"
              onClick={() => setMobileMenuOpen(false)}
            />

            {/* Panel Lateral */}
            <div
              ref={(el) => {
                if (el) gsap.fromTo(el, { x: -320 }, { x: 0, duration: 0.5, ease: 'back.out(1.4)' })
              }}
              className="fixed top-0 left-0 h-full w-80 bg-white shadow-2xl z-50 md:hidden overflow-y-auto"
            >
              <div className="p-6">
                {/* Header del menú */}
                <div className="flex items-center justify-between mb-6 pb-4 border-b">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-full flex items-center justify-center text-white font-bold text-lg shadow-sm">
                      {session?.user?.name?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div>
                      <p className="font-bold text-gray-900">{session?.user?.name}</p>
                      <p className="text-xs text-gray-500">{session?.user?.email}</p>
                    </div>
                  </div>
                  <button onClick={() => setMobileMenuOpen(false)} className="p-2 hover:bg-gray-100 rounded-lg">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Opciones del menú */}
                <div className="space-y-2">
                  {/* Cambiar operacion */}
                  {operationType && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false)
                        router.push('/select-operation')
                      }}
                      className="w-full flex items-center gap-3 p-4 hover:bg-gray-50 rounded-xl transition-colors text-left"
                    >
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          operationType === 'RENDICION'
                            ? 'bg-indigo-100'
                            : operationType === 'CAJA_CHICA'
                              ? 'bg-emerald-100'
                              : operationType === 'GASTO_REPARABLE'
                                ? 'bg-rose-100'
                                : 'bg-amber-100'
                        }`}
                      >
                        {operationType === 'RENDICION' ? (
                          <ClipboardList className="w-6 h-6 text-indigo-600" />
                        ) : operationType === 'CAJA_CHICA' ? (
                          <Wallet className="w-6 h-6 text-emerald-600" />
                        ) : operationType === 'GASTO_REPARABLE' ? (
                          <PenLine className="w-6 h-6 text-rose-600" />
                        ) : (
                          <Car className="w-6 h-6 text-amber-600" />
                        )}
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-900">Cambiar Operacion</p>
                        <p className="text-xs text-gray-500">
                          {operationType === 'RENDICION'
                            ? 'Rendicion'
                            : operationType === 'CAJA_CHICA'
                              ? 'Caja Chica'
                              : operationType === 'GASTO_REPARABLE'
                                ? 'Gasto Reparable'
                                : 'Planilla Movilidad'}
                        </p>
                      </div>
                    </button>
                  )}

                  {/* Mis Planillas */}
                  {session?.user?.role !== 'APROBADOR' && (
                    <button
                      onClick={handleShowPlanillasMobile}
                      className="w-full flex items-center gap-3 p-4 hover:bg-gray-50 rounded-xl transition-colors text-left relative"
                    >
                      <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                        <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                          />
                        </svg>
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-900">Mis Planillas</p>
                        <p className="text-xs text-gray-500">
                          {userPlanillasCount.pendientes} pendientes, {userPlanillasCount.aprobadas} aprobadas
                        </p>
                      </div>
                      {userPlanillasCount.aprobadas + userPlanillasCount.rechazadas > 0 && (
                        <span className="bg-blue-500 text-white text-xs font-bold rounded-full min-w-[24px] h-6 px-2 flex items-center justify-center">
                          {userPlanillasCount.aprobadas + userPlanillasCount.rechazadas}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Aprobación de Planillas */}
                  {(session?.user?.role === 'APROBADOR' || session?.user?.role === 'VERIFICADOR') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false)
                        router.push('/aprobacion-planillas')
                      }}
                      className="w-full flex items-center gap-3 p-4 hover:bg-gray-50 rounded-xl transition-colors text-left relative"
                    >
                      <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                        <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        </svg>
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-900">Aprobación</p>
                        <p className="text-xs text-gray-500">Planillas pendientes</p>
                      </div>
                      {pendingPlanillasCount > 0 && (
                        <span className="bg-red-500 text-white text-xs font-bold rounded-full min-w-[24px] h-6 px-2 flex items-center justify-center animate-pulse">
                          {pendingPlanillasCount}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Configuración */}
                  {(session?.user?.role === 'ORG_ADMIN' || session?.user?.role === 'SUPER_ADMIN') && (
                    <button
                      onClick={() => {
                        setMobileMenuOpen(false)
                        router.push('/admin')
                      }}
                      className="w-full flex items-center gap-3 p-4 hover:bg-gray-50 rounded-xl transition-colors text-left"
                    >
                      <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                        <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                          />
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                          />
                        </svg>
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-gray-900">Configuración</p>
                        <p className="text-xs text-gray-500">Ajustes del sistema</p>
                      </div>
                    </button>
                  )}

                  {/* Volver al Portal */}
                  <a
                    href="https://aplicaciones.azaleia.com.pe"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full flex items-center gap-3 p-4 hover:bg-blue-50 rounded-xl transition-colors text-left"
                  >
                    <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M10 19l-7-7m0 0l7-7m-7 7h18"
                        />
                      </svg>
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-gray-900">Volver al Portal</p>
                      <p className="text-xs text-gray-500">Ir a aplicaciones Azaleia</p>
                    </div>
                  </a>

                  {/* Cerrar Sesión */}
                  <button
                    onClick={() => {
                      if (confirm('¿Cerrar sesión?')) {
                        setMobileMenuOpen(false)
                        onLogout()
                      }
                    }}
                    className="w-full flex items-center gap-3 p-4 hover:bg-red-50 rounded-xl transition-colors text-left mt-4"
                  >
                    <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
                      <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                        />
                      </svg>
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-red-600">Cerrar Sesión</p>
                      <p className="text-xs text-red-400">Salir del sistema</p>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </FadeIn>
    </>
  )
})

export default DashboardHeader
