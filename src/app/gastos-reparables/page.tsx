'use client'

import { useEffect, useState, useCallback, useRef, lazy, Suspense } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { signOut } from 'next-auth/react'
import gsap from 'gsap'
import { User } from '@/lib/icons'
import { toast } from '@/lib/toast'
import { apiUrl, assetUrl } from '@/lib/api-url'

// Lazy load del formulario igual que MovilidadForm en page.tsx
const GastoReparableForm = lazy(() => import('@/components/GastoReparableForm'))

interface GastoItem {
  id?: number
  fechaGasto: string | null
  tipoDoc: string
  concepto: string
  tipoGasto: string
  importe: number
}

interface GastoReparable {
  id: string
  nroPlanilla: string | null
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto: string | null
  totalGeneral: number
  estadoAprobacion: 'PENDIENTE_APROBACION' | 'APROBADA' | 'RECHAZADA'
  aprobadoEn: string | null
  comentariosAprobacion: string | null
  fechaEmision: string | null
  createdAt: string
  imageUrl?: string | null
  // Campos de asignación a Caja Chica o Rendición
  tipoOperacion?: 'CAJA_CHICA' | 'RENDICION' | null
  nroRendicion?: string | null
  nroCajaChica?: string | null
  gastos: GastoItem[]
  user: {
    name: string
    email: string
    sede?: {
      nombre: string
      codigo: string
      codLocal?: string
    }
  }
  aprobadoPor: {
    name: string
    email: string
  } | null
}

interface RendicionOption {
  NroRend: number
  CodUserAsg: string
  CodLocal?: string
}

interface Sede {
  id: string
  nombre: string
  codigo: string
}

export default function GastosReparablesPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  // Estados
  const [planillas, setPlanillas] = useState<GastoReparable[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [sedes, setSedes] = useState<Sede[]>([])
  const [sedeFilter, setSedeFilter] = useState<string>('all')
  const [showUserPlanillasModal, setShowUserPlanillasModal] = useState(false)
  const [userPlanillasCount, setUserPlanillasCount] = useState({ pendientes: 0, aprobadas: 0, rechazadas: 0 })
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedPlanilla, setSelectedPlanilla] = useState<GastoReparable | null>(null)
  const [showPlanillaDetailModal, setShowPlanillaDetailModal] = useState(false)

  // Estados para selección en bloque
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false)
  const [bulkProcessing, setBulkProcessing] = useState(false)

  // Estados para asignación a Caja Chica / Rendición
  const [cajasChicas, setCajasChicas] = useState<RendicionOption[]>([])
  const [rendiciones, setRendiciones] = useState<RendicionOption[]>([])
  const [tipoAsignacion, setTipoAsignacion] = useState<'CAJA_CHICA' | 'RENDICION'>('RENDICION')
  const [numeroAsignacion, setNumeroAsignacion] = useState('')
  const [asignando, setAsignando] = useState(false)

  const userRole = session?.user?.role || 'USER_L1'
  const canApprove = ['APROBADOR', 'VERIFICADOR', 'STAFF', 'SUPER_ADMIN', 'ORG_ADMIN'].includes(userRole)
  const canFilterBySede = ['APROBADOR', 'STAFF', 'SUPER_ADMIN', 'ORG_ADMIN'].includes(userRole)

  // Ref para animaciones GSAP
  const headerAnimated = useRef(false)

  // Tema - igual que page.tsx
  const theme = {
    bg: 'bg-gradient-to-br from-slate-50 via-gray-50 to-zinc-50',
    header: 'bg-white/95',
    headerBorder: 'border-slate-200/60',
    accent: 'from-purple-600 to-indigo-600',
    text: 'text-gray-900',
    textSecondary: 'text-gray-700',
    textMuted: 'text-gray-500',
    card: 'bg-white',
    cardBorder: 'border-slate-200',
    button: 'bg-white hover:bg-slate-50',
    buttonText: 'text-gray-700',
  }

  // Cargar planillas
  const loadPlanillas = useCallback(async () => {
    try {
      setLoading(true)
      const url =
        sedeFilter !== 'all' && canFilterBySede
          ? apiUrl(`/api/gastos-reparables?sede=${sedeFilter}`)
          : apiUrl('/api/gastos-reparables')

      const response = await fetch(url)
      const data = await response.json()
      if (data.success) {
        setPlanillas(data.planillas)
        const pendientes = data.planillas.filter(
          (p: GastoReparable) => p.estadoAprobacion === 'PENDIENTE_APROBACION'
        ).length
        const aprobadas = data.planillas.filter((p: GastoReparable) => p.estadoAprobacion === 'APROBADA').length
        const rechazadas = data.planillas.filter((p: GastoReparable) => p.estadoAprobacion === 'RECHAZADA').length
        setUserPlanillasCount({ pendientes, aprobadas, rechazadas })
      }
    } catch (error) {
      console.error('Error loading planillas:', error)
    } finally {
      setLoading(false)
    }
  }, [sedeFilter, canFilterBySede])

  // Cargar sedes
  const loadSedes = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/sedes'))
      const data = await response.json()
      if (data.sedes) {
        setSedes(data.sedes)
      }
    } catch (error) {
      console.error('Error loading sedes:', error)
    }
  }, [])

  // Cargar cajas chicas disponibles
  const loadCajasChicas = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/cajas-chicas?soloAbiertas=true'))
      const data = await response.json()
      if (data.cajasChicas) {
        setCajasChicas(data.cajasChicas)
      }
    } catch (error) {
      console.error('Error loading cajas chicas:', error)
    }
  }, [])

  // Cargar rendiciones disponibles
  const loadRendiciones = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/rendiciones?soloAbiertas=true'))
      const data = await response.json()
      if (data.rendiciones) {
        setRendiciones(data.rendiciones)
      }
    } catch (error) {
      console.error('Error loading rendiciones:', error)
    }
  }, [])

  // Función para asignar planilla a caja/rendición
  const handleAsignarDestino = async () => {
    if (!selectedPlanilla || !numeroAsignacion) return

    try {
      setAsignando(true)
      const response = await fetch(apiUrl(`/api/gastos-reparables/${selectedPlanilla.id}/asignar-destino`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoOperacion: tipoAsignacion,
          nroRendicion: tipoAsignacion === 'RENDICION' ? numeroAsignacion : null,
          nroCajaChica: tipoAsignacion === 'CAJA_CHICA' ? numeroAsignacion : null,
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success(data.message + (data.sqlServerSaved ? ' (Sincronizado con sistema contable)' : ''))
        setSelectedPlanilla({
          ...selectedPlanilla,
          tipoOperacion: tipoAsignacion,
          nroRendicion: tipoAsignacion === 'RENDICION' ? numeroAsignacion : null,
          nroCajaChica: tipoAsignacion === 'CAJA_CHICA' ? numeroAsignacion : null,
        })
        setNumeroAsignacion('')
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al asignar')
      }
    } catch (error: any) {
      console.error('Error:', error)
      toast.error('Error al asignar destino')
    } finally {
      setAsignando(false)
    }
  }

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    } else if (status === 'authenticated') {
      const savedType = sessionStorage.getItem('operationType')
      if (savedType !== 'GASTO_REPARABLE') {
        router.push('/select-operation')
        return
      }

      loadPlanillas()
      loadCajasChicas()
      loadRendiciones()
      if (canFilterBySede) {
        loadSedes()
      }
    }
  }, [status, router, loadPlanillas, loadSedes, loadCajasChicas, loadRendiciones, canFilterBySede])

  // GSAP Animations para el header
  useEffect(() => {
    if (status === 'loading' || loading || !session) return
    if (headerAnimated.current) return
    headerAnimated.current = true

    const isMobileDevice = window.innerWidth < 768
    if (isMobileDevice) return

    requestAnimationFrame(() => {
      const logoIcon = document.querySelector('.logo-icon') as HTMLElement
      const logoText = document.querySelector('.logo-text') as HTMLElement
      const userAvatar = document.querySelector('.user-avatar') as HTMLElement
      const navButtons = document.querySelectorAll('.nav-btn')

      const duration = 0.5
      const stagger = 0.08
      const gpuProps = { force3D: true }

      if (logoIcon) {
        gsap.fromTo(
          logoIcon,
          { scale: 0.5, opacity: 0, ...gpuProps },
          { scale: 1, opacity: 1, duration, ease: 'power2.out', ...gpuProps }
        )
      }

      if (logoText) {
        gsap.fromTo(
          logoText,
          { x: -15, opacity: 0, ...gpuProps },
          { x: 0, opacity: 1, duration, delay: duration * 0.3, ease: 'power2.out', ...gpuProps }
        )
      }

      if (userAvatar) {
        gsap.fromTo(
          userAvatar,
          { scale: 0.5, opacity: 0, ...gpuProps },
          { scale: 1, opacity: 1, duration, delay: duration * 0.5, ease: 'power2.out', ...gpuProps }
        )
      }

      if (navButtons.length > 0) {
        navButtons.forEach((btn, i) => {
          gsap.fromTo(
            btn,
            { y: -10, opacity: 0, ...gpuProps },
            { y: 0, opacity: 1, duration: 0.3, delay: 0.3 + i * stagger, ease: 'power2.out', ...gpuProps }
          )
        })
      }
    })
  }, [status, loading, session])

  // GSAP Animation para menu hamburguesa
  useEffect(() => {
    if (!mobileMenuOpen) return

    const timer = setTimeout(() => {
      const menuItems = document.querySelectorAll('.mobile-menu-item')
      const menuHeader = document.querySelector('.mobile-menu-header') as HTMLElement
      const menuAvatar = document.querySelector('.mobile-menu-avatar') as HTMLElement
      const closeBtn = document.querySelector('.mobile-menu-close') as HTMLElement

      const gpuProps = { force3D: true }

      if (menuHeader) {
        gsap.fromTo(
          menuHeader,
          { y: -20, opacity: 0, ...gpuProps },
          { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out', ...gpuProps }
        )
      }

      if (menuAvatar) {
        gsap.fromTo(
          menuAvatar,
          { scale: 0, rotation: -180, ...gpuProps },
          { scale: 1, rotation: 0, duration: 0.5, delay: 0.1, ease: 'back.out(1.7)', ...gpuProps }
        )
      }

      if (closeBtn) {
        gsap.fromTo(
          closeBtn,
          { scale: 0, rotation: 90, ...gpuProps },
          { scale: 1, rotation: 0, duration: 0.3, delay: 0.2, ease: 'back.out(2)', ...gpuProps }
        )
      }

      if (menuItems.length > 0) {
        gsap.fromTo(
          menuItems,
          { x: -40, opacity: 0, ...gpuProps },
          {
            x: 0,
            opacity: 1,
            duration: 0.4,
            stagger: 0.08,
            delay: 0.15,
            ease: 'power3.out',
            ...gpuProps,
          }
        )
      }
    }, 50)

    return () => clearTimeout(timer)
  }, [mobileMenuOpen])

  // Bloquear scroll cuando hay modal
  useEffect(() => {
    const hasModal = showForm || showPlanillaDetailModal || showUserPlanillasModal

    if (hasModal) {
      const originalOverflow = document.body.style.overflow
      const originalPosition = document.body.style.position
      const originalWidth = document.body.style.width

      document.body.style.overflow = 'hidden'
      document.body.style.position = 'fixed'
      document.body.style.width = '100%'

      return () => {
        document.body.style.overflow = originalOverflow
        document.body.style.position = originalPosition
        document.body.style.width = originalWidth
      }
    }
  }, [showForm, showPlanillaDetailModal, showUserPlanillasModal])

  // Aprobar/Rechazar planilla
  const handleApproval = async (planillaId: string, accion: 'APROBAR' | 'RECHAZAR', comentarios?: string) => {
    try {
      const response = await fetch(apiUrl(`/api/gastos-reparables/${planillaId}/aprobar`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, comentarios }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success(accion === 'APROBAR' ? 'Planilla aprobada' : 'Planilla rechazada')
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al procesar')
      }
    } catch (error) {
      console.error('Error:', error)
      toast.error('Error al procesar')
    }
  }

  // Eliminar planilla
  const handleDelete = async (planillaId: string) => {
    if (!confirm('¿Estas seguro de eliminar esta planilla?')) return

    try {
      const response = await fetch(apiUrl(`/api/gastos-reparables/${planillaId}`), {
        method: 'DELETE',
      })

      const data = await response.json()

      if (data.success) {
        toast.success('Planilla eliminada')
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al eliminar')
      }
    } catch (error) {
      console.error('Error:', error)
      toast.error('Error al eliminar')
    }
  }

  // === FUNCIONES PARA OPERACIONES EN BLOQUE ===
  const toggleSelectAll = () => {
    if (selectedIds.size === planillas.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(planillas.map((p) => p.id)))
    }
  }

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const newSet = new Set(selectedIds)
    if (newSet.has(id)) {
      newSet.delete(id)
    } else {
      newSet.add(id)
    }
    setSelectedIds(newSet)
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return

    if (!confirm(`¿Eliminar ${selectedIds.size} planilla(s) seleccionada(s)?`)) return

    try {
      setBulkProcessing(true)
      const response = await fetch(apiUrl('/api/gastos-reparables/bulk'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          ids: Array.from(selectedIds),
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success(data.message)
        setSelectedIds(new Set())
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al eliminar')
      }
    } catch (error) {
      console.error('Error:', error)
      toast.error('Error al eliminar en bloque')
    } finally {
      setBulkProcessing(false)
    }
  }

  const handleBulkAssign = async () => {
    if (selectedIds.size === 0 || !numeroAsignacion) return

    try {
      setBulkProcessing(true)
      const response = await fetch(apiUrl('/api/gastos-reparables/bulk'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign',
          ids: Array.from(selectedIds),
          tipoOperacion: tipoAsignacion,
          nroRendicion: tipoAsignacion === 'RENDICION' ? numeroAsignacion : null,
          nroCajaChica: tipoAsignacion === 'CAJA_CHICA' ? numeroAsignacion : null,
        }),
      })

      const data = await response.json()

      if (data.success) {
        let msg = data.message
        if (data.skippedCount > 0) {
          msg += ` (${data.skippedCount} omitida(s) - solo se asignan aprobadas sin asignar)`
        }
        if (data.sqlServerSaved > 0) {
          msg += ` | ${data.sqlServerSaved} sincronizada(s) con sistema contable`
        }
        toast.success(msg)
        setSelectedIds(new Set())
        setShowBulkAssignModal(false)
        setNumeroAsignacion('')
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al asignar')
      }
    } catch (error) {
      console.error('Error:', error)
      toast.error('Error al asignar en bloque')
    } finally {
      setBulkProcessing(false)
    }
  }

  const clearSelection = () => {
    setSelectedIds(new Set())
  }

  // Logout
  const handleLogout = () => {
    sessionStorage.removeItem('operationType')
    try {
      sessionStorage.setItem('logout_pending', '1')
    } catch (_) {}
    signOut({ redirect: false }).then(() => {
      window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')
    })
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-'
    return new Date(dateString).toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

  // Loading state
  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50">
        <div className="bg-white/80 backdrop-blur-sm border-b border-gray-200 px-4 py-3">
          <div className="flex items-center justify-between max-w-7xl mx-auto">
            <div className="animate-pulse bg-gray-200 h-8 w-32 rounded-lg" />
            <div className="flex gap-2">
              <div className="animate-pulse bg-gray-200 h-8 w-24 rounded-lg" />
              <div className="animate-pulse bg-gray-200 h-8 w-8 rounded-full" />
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto p-4 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-xl p-4 shadow-lg">
                <div className="animate-pulse space-y-2">
                  <div className="bg-gray-200 h-4 w-20 rounded" />
                  <div className="bg-gray-200 h-8 w-16 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!session) {
    return null
  }

  return (
    <div className={`min-h-screen relative ${theme.bg}`}>
      {/* Header - Igual que page.tsx */}
      <header
        className={`${theme.header} backdrop-blur-lg border-b ${theme.headerBorder} sticky top-0 z-40 shadow-sm relative header-animated`}
      >
        <div className="max-w-7xl mx-auto px-3 md:px-4 py-2 md:py-4">
          <div className="flex items-center justify-between">
            {/* Logo y Hamburguesa */}
            <div className="flex items-center gap-2 md:gap-3 logo-container">
              {/* Boton Hamburguesa - Solo Movil */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden min-w-[44px] min-h-[44px] p-2 hover:bg-purple-50 rounded-lg transition-all duration-300 hover:scale-110 active:scale-95 hamburger-btn"
                aria-label="Menu"
              >
                {mobileMenuOpen ? (
                  <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>

              {/* Logo */}
              <div
                className={`w-8 h-8 md:w-10 md:h-10 bg-gradient-to-br ${theme.accent} rounded-lg md:rounded-xl flex items-center justify-center shadow-lg logo-icon hover:shadow-xl hover:scale-110 transition-all duration-300 cursor-pointer`}
              >
                <svg className="w-5 h-5 md:w-6 md:h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
              </div>
              <div className="logo-text">
                <h1
                  className={`text-sm md:text-lg font-bold bg-gradient-to-r ${theme.accent} bg-clip-text text-transparent`}
                >
                  Azaleia Invoice
                </h1>
                <p className={`text-xs ${theme.textMuted} hidden md:block`}>{session.user.organizationName}</p>
              </div>
            </div>

            {/* Usuario */}
            <div className="flex items-center gap-2 user-info">
              <div className="w-8 h-8 md:w-10 md:h-10 bg-gradient-to-br from-purple-500 to-indigo-500 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-md hover:shadow-lg hover:scale-110 transition-all duration-300 cursor-pointer user-avatar">
                {session.user.name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <span className="hidden md:block text-sm font-semibold text-gray-700 user-name">
                {session.user.name || session.user.email}
              </span>
            </div>

            {/* Botones - Solo Desktop */}
            <div className="hidden md:flex items-center gap-2 nav-buttons">
              {/* Boton tipo operacion */}
              <button
                onClick={() => router.push('/select-operation')}
                className="px-4 py-2 text-xs font-semibold rounded-lg transition-all duration-300 hover:scale-105 hover:shadow-md active:scale-95 nav-btn bg-gradient-to-r from-purple-100 to-indigo-200 text-purple-700 hover:from-purple-200 hover:to-indigo-300"
              >
                Gasto Reparable
              </button>

              {/* Boton Mis Planillas */}
              <button
                onClick={() => setShowUserPlanillasModal(true)}
                className={`relative p-2.5 ${theme.buttonText} ${theme.button} rounded-lg hover:bg-purple-50 transition-all duration-300 hover:scale-110 hover:shadow-md active:scale-95 nav-btn`}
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
                  <span className="absolute -top-1 -right-1 bg-purple-500 text-white text-xs font-bold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center shadow-lg">
                    {userPlanillasCount.aprobadas + userPlanillasCount.rechazadas}
                  </span>
                )}
              </button>

              {/* Filtro por sede */}
              {canFilterBySede && sedes.length > 0 && (
                <select
                  value={sedeFilter}
                  onChange={(e) => setSedeFilter(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white text-gray-900 focus:ring-2 focus:ring-purple-500 focus:border-purple-500 nav-btn"
                >
                  <option value="all" className="text-gray-900">
                    Todas las sedes
                  </option>
                  {sedes.map((sede) => (
                    <option key={sede.id} value={sede.codigo} className="text-gray-900">
                      {sede.nombre}
                    </option>
                  ))}
                </select>
              )}

              {/* Boton Admin */}
              {(session.user.role === 'ORG_ADMIN' || session.user.role === 'SUPER_ADMIN') && (
                <button
                  onClick={() => router.push('/admin')}
                  className={`p-2.5 ${theme.buttonText} hover:text-purple-600 ${theme.button} rounded-lg transition-all duration-300 hover:bg-purple-50 hover:scale-110 hover:shadow-md active:scale-95 nav-btn`}
                  title="Configuracion"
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

              {/* Boton Logout */}
              <button
                onClick={(e) => {
                  e.preventDefault()
                  if (confirm('¿Cerrar sesion?')) {
                    handleLogout()
                  }
                }}
                className="p-2.5 bg-gradient-to-r from-red-50 to-red-100 hover:from-red-100 hover:to-red-200 text-red-600 rounded-lg transition-all duration-300 hover:scale-110 hover:shadow-md active:scale-95 nav-btn"
                title="Cerrar sesion"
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

      {/* Menu Lateral Movil */}
      {mobileMenuOpen && (
        <>
          <div
            ref={(el) => {
              if (el) gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' })
            }}
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div
            ref={(el) => {
              if (el) gsap.fromTo(el, { x: '-100%' }, { x: 0, duration: 0.5, ease: 'back.out(1.4)' })
            }}
            className="fixed left-0 top-0 h-auto max-h-[90vh] w-72 bg-white/95 backdrop-blur-xl z-50 md:hidden shadow-2xl rounded-r-3xl overflow-hidden border-r border-gray-200/50"
          >
            {/* Header del menu */}
            <div className="mobile-menu-header bg-gradient-to-br from-purple-600 to-indigo-600 p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="mobile-menu-avatar w-14 h-14 bg-white/20 rounded-full flex items-center justify-center text-white font-bold text-xl shadow-lg backdrop-blur-sm">
                  {session?.user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="mobile-menu-close p-2 hover:bg-white/20 rounded-full transition-colors"
                >
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <p className="text-white font-semibold text-lg">{session?.user?.name}</p>
              <p className="text-white/70 text-sm">{session?.user?.email}</p>
              <p className="text-white/60 text-xs mt-1">
                {userPlanillasCount.pendientes} pendientes, {userPlanillasCount.aprobadas} aprobadas
              </p>
            </div>

            {/* Items del menu */}
            <div className="p-4 space-y-2">
              <button
                onClick={() => {
                  setMobileMenuOpen(false)
                  setShowUserPlanillasModal(true)
                }}
                className="mobile-menu-item w-full flex items-center gap-3 px-4 py-3 hover:bg-purple-50 rounded-xl transition-all text-left group"
              >
                <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center group-hover:bg-purple-200 transition-colors">
                  <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <span className="font-medium text-gray-700">Mis Planillas</span>
              </button>

              <button
                onClick={() => {
                  setMobileMenuOpen(false)
                  router.push('/select-operation')
                }}
                className="mobile-menu-item w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 rounded-xl transition-all text-left group"
              >
                <div className="w-10 h-10 bg-gray-100 rounded-xl flex items-center justify-center group-hover:bg-gray-200 transition-colors">
                  <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                    />
                  </svg>
                </div>
                <span className="font-medium text-gray-700">Cambiar Operacion</span>
              </button>

              {(session?.user?.role === 'ORG_ADMIN' || session?.user?.role === 'SUPER_ADMIN') && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false)
                    router.push('/admin')
                  }}
                  className="mobile-menu-item w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 rounded-xl transition-all text-left group"
                >
                  <div className="w-10 h-10 bg-gray-100 rounded-xl flex items-center justify-center group-hover:bg-gray-200 transition-colors">
                    <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                  <span className="font-medium text-gray-700">Configuracion</span>
                </button>
              )}

              <div className="border-t border-gray-200 my-3"></div>

              <button
                onClick={() => {
                  setMobileMenuOpen(false)
                  if (confirm('¿Cerrar sesion?')) {
                    handleLogout()
                  }
                }}
                className="mobile-menu-item w-full flex items-center gap-3 px-4 py-3 hover:bg-red-50 rounded-xl transition-all text-left group"
              >
                <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center group-hover:bg-red-200 transition-colors">
                  <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                </div>
                <span className="font-medium text-red-600">Cerrar Sesion</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-3 md:px-4 py-4 md:py-6 pb-24">
        {/* Stats - Igual que page.tsx */}
        <div className="flex items-center gap-4 mb-3 px-1 text-sm">
          <span className="flex items-center gap-1.5 text-yellow-700 font-semibold">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            {userPlanillasCount.pendientes}
          </span>
          <span className="flex items-center gap-1.5 text-green-700 font-semibold">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            {userPlanillasCount.aprobadas}
          </span>
          <span className="flex items-center gap-1.5 text-red-600 font-semibold">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            {userPlanillasCount.rechazadas}
          </span>
        </div>

        {/* Titulo seccion */}
        <div className="flex items-center justify-between mb-3 gap-2">
          <h2 className="text-sm md:text-lg font-bold text-gray-900 flex items-center gap-1.5 min-w-0">
            <svg
              className="w-4 h-4 md:w-5 md:h-5 text-purple-600 flex-shrink-0"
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
            <span className="truncate">Planillas de Gastos Reparables</span>
            <span className="text-xs md:text-sm text-gray-500 flex-shrink-0">({planillas.length})</span>
          </h2>

          {/* Checkbox seleccionar todo */}
          {planillas.length > 0 && (
            <button
              onClick={toggleSelectAll}
              className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition-colors"
            >
              <input
                type="checkbox"
                checked={selectedIds.size === planillas.length && planillas.length > 0}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded border-purple-300 text-purple-600 focus:ring-purple-500"
              />
              {selectedIds.size === planillas.length ? 'Deseleccionar todo' : 'Seleccionar todo'}
            </button>
          )}
        </div>

        {/* Barra de acciones en bloque */}
        {selectedIds.size > 0 && (
          <div className="mb-4 p-3 bg-gradient-to-r from-purple-600 to-indigo-600 rounded-xl shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 text-white">
              <span className="bg-white/20 px-3 py-1 rounded-full font-bold text-sm">
                {selectedIds.size} seleccionado(s)
              </span>
              <button onClick={clearSelection} className="text-white/80 hover:text-white text-sm underline">
                Limpiar
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Botón Asignar en bloque */}
              <button
                onClick={() => setShowBulkAssignModal(true)}
                disabled={bulkProcessing}
                className="px-4 py-2 bg-white text-purple-700 rounded-lg font-semibold text-sm hover:bg-purple-50 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                  />
                </svg>
                Asignar
              </button>

              {/* Botón Eliminar en bloque */}
              <button
                onClick={handleBulkDelete}
                disabled={bulkProcessing}
                className="px-4 py-2 bg-red-500 text-white rounded-lg font-semibold text-sm hover:bg-red-600 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                {bulkProcessing ? (
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                )}
                Eliminar
              </button>
            </div>
          </div>
        )}

        {/* Cards de Planillas - Igual que movilidad */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {planillas.map((planilla) => (
            <div
              key={planilla.id}
              className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm relative cursor-pointer hover:shadow-lg transition-all duration-300 ${selectedIds.has(planilla.id) ? 'ring-2 ring-purple-500 ring-offset-2' : ''}`}
              onClick={async () => {
                try {
                  const response = await fetch(apiUrl(`/api/gastos-reparables/${planilla.id}`))
                  const data = await response.json()
                  if (data.success) {
                    setSelectedPlanilla(data.planilla)
                    setShowPlanillaDetailModal(true)
                  }
                } catch (error) {
                  console.error('Error cargando planilla:', error)
                }
              }}
            >
              {/* Imagen o icono */}
              <div className="relative h-48 bg-gradient-to-br from-purple-100 to-indigo-200 flex items-center justify-center">
                {/* Checkbox de selección */}
                <div className="absolute top-3 left-3 z-10" onClick={(e) => toggleSelect(planilla.id, e)}>
                  <div
                    className={`w-6 h-6 rounded-md border-2 flex items-center justify-center transition-all cursor-pointer ${selectedIds.has(planilla.id) ? 'bg-purple-600 border-purple-600' : 'bg-white/90 border-gray-300 hover:border-purple-400'}`}
                  >
                    {selectedIds.has(planilla.id) && (
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                </div>

                {planilla.imageUrl ? (
                  <img
                    src={assetUrl(planilla.imageUrl)}
                    alt="Comprobante"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-purple-400">
                    <svg className="w-20 h-20 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    <p className="text-sm font-semibold">Gasto Reparable</p>
                  </div>
                )}

                {/* Badge de estado */}
                <div className="absolute top-3 right-3 flex flex-col gap-2 items-end">
                  <span
                    className={`text-xs font-bold px-3 py-2 rounded-full backdrop-blur-sm shadow-lg flex items-center gap-1.5 ${
                      planilla.estadoAprobacion === 'APROBADA'
                        ? 'bg-green-500/90 text-white'
                        : planilla.estadoAprobacion === 'RECHAZADA'
                          ? 'bg-red-500/90 text-white'
                          : 'bg-yellow-500/90 text-white animate-pulse'
                    }`}
                  >
                    {planilla.estadoAprobacion === 'APROBADA' ? (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Aprobado
                      </>
                    ) : planilla.estadoAprobacion === 'RECHAZADA' ? (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Rechazado
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                            clipRule="evenodd"
                          />
                        </svg>
                        En espera
                      </>
                    )}
                  </span>

                  {/* Badge de asignación - Solo para aprobadas */}
                  {planilla.estadoAprobacion === 'APROBADA' && (
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-full backdrop-blur-sm shadow ${
                        planilla.nroRendicion || planilla.nroCajaChica
                          ? 'bg-indigo-500/90 text-white'
                          : 'bg-orange-500/90 text-white'
                      }`}
                    >
                      {planilla.nroRendicion || planilla.nroCajaChica
                        ? planilla.tipoOperacion === 'CAJA_CHICA'
                          ? `CC #${planilla.nroCajaChica}`
                          : `R #${planilla.nroRendicion}`
                        : 'Sin asignar'}
                    </span>
                  )}
                </div>
              </div>

              {/* Info */}
              <div className="p-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-purple-700 font-bold text-sm">N° {planilla.nroPlanilla}</span>
                  {planilla.user?.sede && (
                    <span className="px-2 py-0.5 bg-gray-200 text-gray-700 rounded text-xs font-medium">
                      {planilla.user.sede.nombre}
                    </span>
                  )}
                </div>
                <h3 className={`font-bold ${theme.text} text-base mb-1 truncate`}>{planilla.nombresApellidos}</h3>
                <p className={`text-xs ${theme.textMuted} mb-1`}>{planilla.cargo || 'Sin cargo'}</p>
                <p className={`text-xs ${theme.textMuted} mb-2`}>DNI: {planilla.dni}</p>
                {/* Usuario que subió */}
                <p className={`text-xs ${theme.textMuted} mb-3 truncate flex items-center gap-1`}>
                  <User className="w-3 h-3" />
                  {planilla.user?.name?.split(' ')[0] || planilla.user?.email?.split('@')[0] || '-'}
                </p>
                <div className="flex items-center justify-between">
                  <span className={`text-xs ${theme.textMuted}`}>
                    {planilla.fechaEmision
                      ? new Date(planilla.fechaEmision).toLocaleDateString('es-PE', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Sin fecha'}
                  </span>
                  <span className="font-bold text-purple-600">S/ {Number(planilla.totalGeneral).toFixed(2)}</span>
                </div>
              </div>
            </div>
          ))}

          {planillas.length === 0 && (
            <div className="col-span-full text-center py-12">
              <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
              </div>
              <p className="text-gray-600 font-medium">No hay planillas de gastos reparables</p>
              <p className="text-sm text-gray-400 mt-1">Crea tu primera planilla para comenzar</p>
            </div>
          )}
        </div>
      </main>

      {/* Floating Action Button - Igual que movilidad */}
      <div className="fixed bottom-6 left-0 right-0 px-4 z-30 md:bottom-8">
        <div className="max-w-7xl mx-auto flex gap-2 md:gap-3">
          <button
            onClick={() => setShowForm(true)}
            className="flex-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white py-3 md:py-4 rounded-xl md:rounded-2xl text-sm md:text-base font-semibold shadow-2xl flex items-center justify-center gap-1 md:gap-2 transform hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"
              />
            </svg>
            <span className="hidden sm:inline">Nueva Planilla</span>
          </button>
        </div>
      </div>

      {/* Modal Formulario - usando el componente GastoReparableForm igual que MovilidadForm */}
      {showForm && (
        <Suspense
          fallback={
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
              <div className="bg-white rounded-2xl p-8">
                <div className="animate-spin h-12 w-12 border-4 border-purple-600 border-t-transparent rounded-full mx-auto"></div>
                <p className="text-gray-600 mt-4">Cargando formulario...</p>
              </div>
            </div>
          }
        >
          <GastoReparableForm
            onCancel={() => setShowForm(false)}
            onSuccess={() => {
              setShowForm(false)
              loadPlanillas()
            }}
          />
        </Suspense>
      )}

      {/* Modal Mis Planillas */}
      {showUserPlanillasModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-start md:items-center justify-center p-2 md:p-4 overflow-y-auto overscroll-contain"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowUserPlanillasModal(false)
            }
          }}
        >
          <div className="bg-white rounded-2xl md:rounded-3xl max-w-md w-full shadow-2xl max-h-[95vh] md:max-h-[80vh] overflow-hidden flex flex-col my-2 md:my-0">
            <div className="flex-shrink-0 bg-gradient-to-r from-purple-600 to-indigo-600 text-white p-4 md:p-6 rounded-t-2xl md:rounded-t-3xl">
              <h3 className="font-bold text-xl">Mis Planillas de Gastos Reparables</h3>
              <p className="text-white/80 text-sm mt-1">Estado de tus planillas</p>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <div className="space-y-3">
                {!planillas || planillas.length === 0 ? (
                  <div className="text-center py-8">
                    <svg
                      className="w-16 h-16 text-gray-300 mx-auto mb-4"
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
                    <p className="text-gray-500 font-medium">No tienes planillas registradas</p>
                    <p className="text-gray-400 text-sm mt-2">Crea tu primera planilla de gasto reparable</p>
                  </div>
                ) : (
                  planillas.map((planilla) => (
                    <div
                      key={planilla.id}
                      className={`rounded-xl p-4 border-2 ${
                        planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                          ? 'bg-yellow-50 border-yellow-200'
                          : planilla.estadoAprobacion === 'APROBADA'
                            ? 'bg-green-50 border-green-200'
                            : 'bg-red-50 border-red-200'
                      }`}
                    >
                      <div className="flex items-start gap-3 mb-3">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                            planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                              ? 'bg-yellow-500'
                              : planilla.estadoAprobacion === 'APROBADA'
                                ? 'bg-green-500'
                                : 'bg-red-500'
                          }`}
                        >
                          <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' ? (
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                              />
                            ) : planilla.estadoAprobacion === 'APROBADA' ? (
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                              />
                            ) : (
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
                              />
                            )}
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p
                            className={`font-bold text-sm ${
                              planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                                ? 'text-yellow-900'
                                : planilla.estadoAprobacion === 'APROBADA'
                                  ? 'text-green-900'
                                  : 'text-red-900'
                            }`}
                          >
                            N° {planilla.nroPlanilla} - {planilla.nombresApellidos}
                          </p>
                          <p
                            className={`text-xs ${
                              planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                                ? 'text-yellow-700'
                                : planilla.estadoAprobacion === 'APROBADA'
                                  ? 'text-green-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {formatDate(planilla.fechaEmision)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p
                            className={`font-bold text-sm ${
                              planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                                ? 'text-yellow-900'
                                : planilla.estadoAprobacion === 'APROBADA'
                                  ? 'text-green-900'
                                  : 'text-red-900'
                            }`}
                          >
                            S/ {Number(planilla.totalGeneral).toFixed(2)}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`text-xs px-3 py-1.5 rounded-lg font-medium inline-block ${
                          planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                            ? 'bg-yellow-100 text-yellow-800'
                            : planilla.estadoAprobacion === 'APROBADA'
                              ? 'bg-green-100 text-green-800'
                              : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                          ? 'Pendiente de aprobacion'
                          : planilla.estadoAprobacion === 'APROBADA'
                            ? `Aprobada${planilla.aprobadoPor?.name ? ` por ${planilla.aprobadoPor.name}` : ''}`
                            : 'Rechazada'}
                      </div>

                      {planilla.comentariosAprobacion && (
                        <div
                          className={`mt-3 p-2 rounded-lg text-xs ${
                            planilla.estadoAprobacion === 'APROBADA'
                              ? 'bg-green-100/50 text-green-800'
                              : 'bg-red-100/50 text-red-800'
                          }`}
                        >
                          <p className="font-semibold mb-1">Comentarios:</p>
                          <p>{planilla.comentariosAprobacion}</p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-6 border-t border-gray-200">
              <button
                onClick={() => setShowUserPlanillasModal(false)}
                className="w-full py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalle Planilla */}
      {showPlanillaDetailModal && selectedPlanilla && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-start md:items-center justify-center p-2 md:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowPlanillaDetailModal(false)
              setSelectedPlanilla(null)
            }
          }}
        >
          <div className="bg-white rounded-2xl md:rounded-3xl w-full max-w-4xl shadow-2xl max-h-[95vh] overflow-hidden flex flex-col my-2 md:my-0">
            <div className="flex-shrink-0 bg-gradient-to-r from-purple-600 to-indigo-600 text-white p-4 md:p-6">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-bold">Planilla N° {selectedPlanilla.nroPlanilla}</h2>
                  <p className="text-purple-200 text-sm mt-1">{selectedPlanilla.nombresApellidos}</p>
                </div>
                <button
                  onClick={() => {
                    setShowPlanillaDetailModal(false)
                    setSelectedPlanilla(null)
                  }}
                  className="p-2 hover:bg-white/20 rounded-lg transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {/* Info del trabajador */}
              <div className="bg-gray-100 rounded-xl p-4 mb-4 border border-gray-200">
                <h4 className="text-sm font-bold text-gray-700 mb-3 uppercase tracking-wide">Datos del Trabajador</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-gray-500 text-xs">Nombre Completo</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.nombresApellidos}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs">Cargo</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.cargo || '-'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs">DNI</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.dni || '-'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs">Centro de Costo</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.centroCosto || '-'}</p>
                  </div>
                </div>
              </div>

              {/* Info adicional */}
              <div className="bg-blue-50 rounded-xl p-4 mb-4 border border-blue-200">
                <h4 className="text-sm font-bold text-blue-700 mb-3 uppercase tracking-wide">
                  Información de la Planilla
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-blue-600 text-xs">Creado por</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.user?.name || '-'}</p>
                    <p className="text-gray-600 text-xs">{selectedPlanilla.user?.email || ''}</p>
                  </div>
                  <div>
                    <p className="text-blue-600 text-xs">Sede</p>
                    <p className="font-semibold text-gray-900">{selectedPlanilla.user?.sede?.nombre || '-'}</p>
                  </div>
                  <div>
                    <p className="text-blue-600 text-xs">Fecha de Emisión</p>
                    <p className="font-semibold text-gray-900">{formatDate(selectedPlanilla.fechaEmision)}</p>
                  </div>
                  <div>
                    <p className="text-blue-600 text-xs">Total Gastos</p>
                    <p className="font-bold text-purple-700 text-lg">
                      S/ {Number(selectedPlanilla.totalGeneral).toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Tabla de gastos */}
              <div className="overflow-x-auto border border-gray-200 rounded-xl mb-4">
                <table className="w-full">
                  <thead>
                    <tr className="bg-purple-700 text-white">
                      <th className="px-3 py-2 text-left text-xs font-bold">Fecha</th>
                      <th className="px-3 py-2 text-left text-xs font-bold">Tipo Doc</th>
                      <th className="px-3 py-2 text-left text-xs font-bold">Concepto</th>
                      <th className="px-3 py-2 text-left text-xs font-bold">Tipo Gasto</th>
                      <th className="px-3 py-2 text-right text-xs font-bold">Importe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 bg-white">
                    {selectedPlanilla.gastos.map((gasto: GastoItem, idx: number) => (
                      <tr key={idx} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-sm text-gray-900">
                          {gasto.fechaGasto ? formatDate(gasto.fechaGasto) : '-'}
                        </td>
                        <td className="px-3 py-2 text-sm text-gray-900">{gasto.tipoDoc || '-'}</td>
                        <td className="px-3 py-2 text-sm text-gray-900 font-medium">{gasto.concepto || '-'}</td>
                        <td className="px-3 py-2 text-sm text-gray-900">{gasto.tipoGasto || '-'}</td>
                        <td className="px-3 py-2 text-sm text-right font-semibold text-gray-900">
                          S/ {Number(gasto.importe).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-purple-700 text-white font-bold">
                      <td colSpan={4} className="px-3 py-2 text-right">
                        Total:
                      </td>
                      <td className="px-3 py-2 text-right">S/ {Number(selectedPlanilla.totalGeneral).toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Estado de aprobacion */}
              <div
                className={`rounded-xl p-4 ${
                  selectedPlanilla.estadoAprobacion === 'APROBADA'
                    ? 'bg-green-50 border border-green-200'
                    : selectedPlanilla.estadoAprobacion === 'RECHAZADA'
                      ? 'bg-red-50 border border-red-200'
                      : 'bg-yellow-50 border border-yellow-200'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className={`font-bold ${
                      selectedPlanilla.estadoAprobacion === 'APROBADA'
                        ? 'text-green-800'
                        : selectedPlanilla.estadoAprobacion === 'RECHAZADA'
                          ? 'text-red-800'
                          : 'text-yellow-800'
                    }`}
                  >
                    {selectedPlanilla.estadoAprobacion === 'APROBADA'
                      ? 'Aprobada'
                      : selectedPlanilla.estadoAprobacion === 'RECHAZADA'
                        ? 'Rechazada'
                        : 'Pendiente de Aprobacion'}
                  </span>
                </div>
                {selectedPlanilla.aprobadoPor && (
                  <p className="text-sm text-gray-600">
                    Por: {selectedPlanilla.aprobadoPor.name} | {formatDate(selectedPlanilla.aprobadoEn)}
                  </p>
                )}
                {selectedPlanilla.comentariosAprobacion && (
                  <p className="text-sm mt-2">{selectedPlanilla.comentariosAprobacion}</p>
                )}
              </div>

              {/* Asignación a Caja Chica / Rendición - Solo para planillas aprobadas */}
              {selectedPlanilla.estadoAprobacion === 'APROBADA' && (
                <div className="mt-4 rounded-xl p-4 bg-indigo-50 border border-indigo-200">
                  <h4 className="font-bold text-indigo-800 mb-3 flex items-center gap-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                    Asignación a Caja Chica / Rendición
                  </h4>

                  {/* Si ya está asignada, mostrar la asignación */}
                  {selectedPlanilla.nroRendicion || selectedPlanilla.nroCajaChica ? (
                    <div className="bg-white rounded-lg p-3 border border-indigo-100">
                      <p className="text-sm text-gray-700">
                        <span className="font-semibold">Asignada a:</span>{' '}
                        <span className="text-indigo-700 font-bold">
                          {selectedPlanilla.tipoOperacion === 'CAJA_CHICA'
                            ? `Caja Chica #${selectedPlanilla.nroCajaChica}`
                            : `Rendición #${selectedPlanilla.nroRendicion}`}
                        </span>
                      </p>
                    </div>
                  ) : (
                    /* Formulario de asignación */
                    <div className="space-y-3">
                      {/* Selector de tipo */}
                      <div className="flex gap-2">
                        <button
                          onClick={() => setTipoAsignacion('RENDICION')}
                          className={`flex-1 py-2 px-3 rounded-lg font-semibold text-sm transition-colors ${
                            tipoAsignacion === 'RENDICION'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-indigo-600 border border-indigo-300 hover:bg-indigo-50'
                          }`}
                        >
                          Rendición
                        </button>
                        <button
                          onClick={() => setTipoAsignacion('CAJA_CHICA')}
                          className={`flex-1 py-2 px-3 rounded-lg font-semibold text-sm transition-colors ${
                            tipoAsignacion === 'CAJA_CHICA'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-indigo-600 border border-indigo-300 hover:bg-indigo-50'
                          }`}
                        >
                          Caja Chica
                        </button>
                      </div>

                      {/* Selector de número */}
                      <div className="flex gap-2">
                        <select
                          value={numeroAsignacion}
                          onChange={(e) => setNumeroAsignacion(e.target.value)}
                          className="flex-1 px-3 py-2 border border-indigo-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm text-gray-900 bg-white font-semibold"
                        >
                          <option value="">
                            Seleccionar {tipoAsignacion === 'CAJA_CHICA' ? 'Caja Chica' : 'Rendición'}...
                          </option>
                          {(tipoAsignacion === 'CAJA_CHICA' ? cajasChicas : rendiciones).map((r) => (
                            <option key={r.NroRend} value={r.NroRend.toString()}>
                              #{r.NroRend} - {r.CodUserAsg} ({r.CodLocal || 'Sin local'})
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={handleAsignarDestino}
                          disabled={!numeroAsignacion || asignando}
                          className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
                        >
                          {asignando ? (
                            <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                              <circle
                                className="opacity-25"
                                cx="12"
                                cy="12"
                                r="10"
                                stroke="currentColor"
                                strokeWidth="4"
                              ></circle>
                              <path
                                className="opacity-75"
                                fill="currentColor"
                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                              ></path>
                            </svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                          Asignar
                        </button>
                      </div>

                      {(tipoAsignacion === 'CAJA_CHICA' ? cajasChicas : rendiciones).length === 0 && (
                        <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded">
                          No hay {tipoAsignacion === 'CAJA_CHICA' ? 'cajas chicas' : 'rendiciones'} disponibles.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 flex gap-2 justify-end">
              {selectedPlanilla.estadoAprobacion === 'APROBADA' && (
                <button
                  onClick={() => window.open(apiUrl(`/gastos-reparables/${selectedPlanilla.id}/print`), '_blank')}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg font-semibold hover:bg-purple-700 transition-colors flex items-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                    />
                  </svg>
                  Imprimir
                </button>
              )}

              {canApprove && selectedPlanilla.estadoAprobacion === 'PENDIENTE_APROBACION' && (
                <>
                  <button
                    onClick={() => {
                      handleApproval(selectedPlanilla.id, 'APROBAR')
                      setShowPlanillaDetailModal(false)
                      setSelectedPlanilla(null)
                    }}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg font-semibold hover:bg-green-700 transition-colors"
                  >
                    Aprobar
                  </button>
                  <button
                    onClick={() => {
                      const motivo = prompt('Motivo del rechazo:')
                      if (motivo) {
                        handleApproval(selectedPlanilla.id, 'RECHAZAR', motivo)
                        setShowPlanillaDetailModal(false)
                        setSelectedPlanilla(null)
                      }
                    }}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg font-semibold hover:bg-red-700 transition-colors"
                  >
                    Rechazar
                  </button>
                </>
              )}

              {selectedPlanilla.estadoAprobacion !== 'APROBADA' && (
                <button
                  onClick={() => {
                    handleDelete(selectedPlanilla.id)
                    setShowPlanillaDetailModal(false)
                    setSelectedPlanilla(null)
                  }}
                  className="px-4 py-2 bg-gray-600 text-white rounded-lg font-semibold hover:bg-gray-700 transition-colors"
                >
                  Eliminar
                </button>
              )}

              <button
                onClick={() => {
                  setShowPlanillaDetailModal(false)
                  setSelectedPlanilla(null)
                }}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-semibold hover:bg-gray-200 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Asignación en Bloque */}
      {showBulkAssignModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowBulkAssignModal(false)
            }
          }}
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white p-6">
              <h3 className="font-bold text-xl">Asignar en Bloque</h3>
              <p className="text-white/80 text-sm mt-1">{selectedIds.size} planilla(s) seleccionada(s)</p>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-gray-600">
                Solo se asignarán las planillas <strong>aprobadas</strong> y <strong>sin asignar</strong>.
              </p>

              {/* Selector de tipo */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Tipo de Asignación</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setTipoAsignacion('RENDICION')}
                    className={`flex-1 py-2 px-3 rounded-lg font-semibold text-sm transition-colors ${
                      tipoAsignacion === 'RENDICION'
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    Rendición
                  </button>
                  <button
                    onClick={() => setTipoAsignacion('CAJA_CHICA')}
                    className={`flex-1 py-2 px-3 rounded-lg font-semibold text-sm transition-colors ${
                      tipoAsignacion === 'CAJA_CHICA'
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    Caja Chica
                  </button>
                </div>
              </div>

              {/* Selector de número */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  {tipoAsignacion === 'CAJA_CHICA' ? 'Caja Chica' : 'Rendición'}
                </label>
                <select
                  value={numeroAsignacion}
                  onChange={(e) => setNumeroAsignacion(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 text-gray-900 bg-white"
                >
                  <option value="">Seleccionar...</option>
                  {(tipoAsignacion === 'CAJA_CHICA' ? cajasChicas : rendiciones).map((r) => (
                    <option key={r.NroRend} value={r.NroRend.toString()}>
                      #{r.NroRend} - {r.CodUserAsg} ({r.CodLocal || 'Sin local'})
                    </option>
                  ))}
                </select>

                {(tipoAsignacion === 'CAJA_CHICA' ? cajasChicas : rendiciones).length === 0 && (
                  <p className="text-xs text-amber-600 mt-2">
                    No hay {tipoAsignacion === 'CAJA_CHICA' ? 'cajas chicas' : 'rendiciones'} disponibles.
                  </p>
                )}
              </div>
            </div>

            <div className="p-6 border-t border-gray-200 flex gap-3 justify-end">
              <button
                onClick={() => {
                  setShowBulkAssignModal(false)
                  setNumeroAsignacion('')
                }}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-semibold hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleBulkAssign}
                disabled={!numeroAsignacion || bulkProcessing}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                {bulkProcessing ? (
                  <>
                    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    Procesando...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Asignar {selectedIds.size} planilla(s)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
