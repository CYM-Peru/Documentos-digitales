'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import RechazoModal from '@/components/RechazoModal'
import { Printer } from '@/lib/icons'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'

interface MovilidadGasto {
  id: number
  dia?: number | null
  mes?: number | null
  anio?: number | null
  fechaGasto?: string | null
  motivo?: string | null
  origen?: string | null
  destino?: string | null
  montoViaje: number
  montoDia: number
}

interface MovilidadPlanilla {
  id: string
  nroPlanilla?: string | null
  razonSocial?: string | null
  ruc?: string | null
  periodo?: string | null
  fechaEmision?: string | null
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto?: string | null
  totalViaje: number
  totalDia: number
  totalGeneral: number
  tipoOperacion?: string | null
  nroRendicion?: string | null
  nroCajaChica?: string | null
  estadoAprobacion: string
  createdAt: string
  user: {
    name?: string | null
    email?: string | null
    sedeId?: string | null
    sede?: { id: string; nombre: string; codLocal?: string | null } | null
  }
  // ¿Este aprobador puede aprobar ESTA planilla? false = sede de solo-lectura (ej. Amanda viendo Chilca)
  canApprove?: boolean
  gastos: MovilidadGasto[]
}

interface GastoReparableItem {
  id: number
  dia?: number | null
  mes?: number | null
  anio?: number | null
  fechaGasto?: string | null
  tipoDoc?: string | null
  concepto?: string | null
  tipoGasto?: string | null
  importe: number
}

interface GastoReparablePlanilla {
  id: string
  nroPlanilla?: string | null
  razonSocial?: string | null
  ruc?: string | null
  periodo?: string | null
  fechaEmision?: string | null
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto?: string | null
  totalGeneral: number
  tipoOperacion?: string | null
  nroRendicion?: string | null
  nroCajaChica?: string | null
  estadoAprobacion: string
  createdAt: string
  user: {
    name?: string | null
    email?: string | null
    sedeId?: string | null
    sede?: { id: string; nombre: string; codLocal?: string | null } | null
  }
  canApprove?: boolean
  items: GastoReparableItem[]
}

interface SedeScope {
  multiSede: boolean
  viewMode: 'all' | 'sede' | 'own'
  sedes: Array<{ id: string; nombre: string; codLocal?: string | null; tipo: string; canApprove: boolean }>
}

/** Pestaña premium de una sede: nombre + badge de pendientes + candado si es solo-lectura. */
function SedeTab({
  sede,
  active,
  pendientes,
  onClick,
}: {
  sede: { id: string; nombre: string; codLocal?: string | null; canApprove: boolean }
  active: boolean
  pendientes: number
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      title={sede.canApprove ? `Ver y aprobar — ${sede.nombre}` : `${sede.nombre} — solo lectura (no apruebas aquí)`}
      className={`relative px-3 sm:px-4 py-2 rounded-lg font-semibold text-sm transition-all flex items-center gap-1.5 ${
        active
          ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md'
          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
      }`}
    >
      {!sede.canApprove && (
        <svg
          className={`w-3.5 h-3.5 ${active ? 'text-white/80' : 'text-amber-500'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
      )}
      <span>{sede.nombre}</span>
      {pendientes > 0 && (
        <span
          className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${active ? 'bg-white/20 text-white' : 'bg-yellow-500 text-white'}`}
        >
          {pendientes}
        </span>
      )}
    </button>
  )
}

export default function AprobacionPlanillasPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  // Tab activo: 'movilidad' o 'reparables'
  const [activeTab, setActiveTab] = useState<'movilidad' | 'reparables'>('movilidad')

  // Estados para planillas de movilidad
  const [planillas, setPlanillas] = useState<MovilidadPlanilla[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedPlanilla, setSelectedPlanilla] = useState<MovilidadPlanilla | null>(null)
  const [showRechazoModal, setShowRechazoModal] = useState(false)
  const [comentarios, setComentarios] = useState('')
  const [processing, setProcessing] = useState(false)
  const [filter, setFilter] = useState<'PENDIENTE' | 'TODAS'>('PENDIENTE')

  // Segregación por sede (Arica / Chilca / …): pestañas premium "juntos pero no revueltos"
  const [scope, setScope] = useState<SedeScope | null>(null)
  const [selectedSede, setSelectedSede] = useState<string>('ALL') // 'ALL' o sedeId
  const [showTiendas, setShowTiendas] = useState(false) // expandir pestañas de tiendas (super admin)

  // Estados para gastos reparables
  const [gastosReparables, setGastosReparables] = useState<GastoReparablePlanilla[]>([])
  const [loadingReparables, setLoadingReparables] = useState(true)
  const [selectedGastoReparable, setSelectedGastoReparable] = useState<GastoReparablePlanilla | null>(null)
  const [showRechazoGastoModal, setShowRechazoGastoModal] = useState(false)

  // Estados para selección masiva
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [showBulkActionModal, setShowBulkActionModal] = useState(false)
  const [bulkAction, setBulkAction] = useState<'APROBAR' | 'RECHAZAR' | 'DELETE' | null>(null)
  const [bulkComentarios, setBulkComentarios] = useState('')
  const [processingBulk, setProcessingBulk] = useState(false)

  // Estados para modal de aprobación con selector de caja chica
  const [showApprovalModal, setShowApprovalModal] = useState(false)
  const [approvalTarget, setApprovalTarget] = useState<{
    id: string
    type: 'movilidad' | 'reparable'
    nombre: string
  } | null>(null)
  const [cajasChicas, setCajasChicas] = useState<
    Array<{ NroRend: number; CodUserAsg: string; CodLocal: string; DesEmpresa: string; CodEstado: string }>
  >([])
  const [selectedCajaChica, setSelectedCajaChica] = useState<string>('')
  const [loadingCajas, setLoadingCajas] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin')
    }
  }, [status, router])

  useEffect(() => {
    if (status === 'authenticated') {
      // APROBADOR, VERIFICADOR y SUPER_ADMIN pueden acceder a esta vista (VERIFICADOR habilitado 2026-06-01)
      const allowedRoles = ['APROBADOR', 'SUPER_ADMIN', 'VERIFICADOR']
      if (!allowedRoles.includes(session?.user?.role || '')) {
        toast.warning('No tienes permisos para acceder a esta página. Solo el rol APROBADOR puede aprobar planillas.')
        router.push('/')
        return
      }
      loadScope()
      loadPlanillas()
      loadGastosReparables()
    }
  }, [status, session, router])

  const loadScope = async () => {
    try {
      const response = await fetch(apiUrl('/api/me/scope'))
      const data = await response.json()
      if (data?.sedes) setScope(data)
    } catch (error) {
      console.error('Error loading scope:', error)
    }
  }

  const loadPlanillas = async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl('/api/planillas-movilidad/pendientes'))
      const data = await response.json()

      if (data.success) {
        setPlanillas(data.planillas || [])
      }
      setSelectedIds(new Set())
    } catch (error) {
      console.error('Error loading planillas:', error)
    } finally {
      setLoading(false)
    }
  }

  const loadGastosReparables = async () => {
    try {
      setLoadingReparables(true)
      const response = await fetch(apiUrl('/api/gastos-reparables'))
      const data = await response.json()

      if (data.success) {
        setGastosReparables(data.planillas || [])
      }
    } catch (error) {
      console.error('Error loading gastos reparables:', error)
    } finally {
      setLoadingReparables(false)
    }
  }

  // Funciones de selección
  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedIds(newSelected)
  }

  const toggleSelectAll = () => {
    if (activeTab === 'movilidad') {
      // Solo planillas pendientes que este usuario PUEDE aprobar (excluye sedes de solo-lectura)
      const pendientes = planillasFiltradas.filter(
        (p) => p.estadoAprobacion === 'PENDIENTE_APROBACION' && p.canApprove !== false
      )
      if (selectedIds.size === pendientes.length && pendientes.length > 0) {
        setSelectedIds(new Set())
      } else {
        setSelectedIds(new Set(pendientes.map((p) => p.id)))
      }
    } else {
      const pendientes = gastosReparablesFiltrados.filter(
        (g) => g.estadoAprobacion === 'PENDIENTE_APROBACION' && g.canApprove !== false
      )
      if (selectedIds.size === pendientes.length && pendientes.length > 0) {
        setSelectedIds(new Set())
      } else {
        setSelectedIds(new Set(pendientes.map((g) => g.id)))
      }
    }
  }

  const handleBulkAction = async () => {
    if (!bulkAction || selectedIds.size === 0) return

    const itemType = activeTab === 'movilidad' ? 'planilla(s)' : 'gasto(s) reparable(s)'
    if (bulkAction === 'DELETE' && !confirm(`¿Estás seguro de eliminar ${selectedIds.size} ${itemType}?`)) {
      return
    }

    setProcessingBulk(true)

    try {
      const bulkEndpoint =
        activeTab === 'movilidad'
          ? apiUrl('/api/planillas-movilidad/bulk-actions')
          : apiUrl('/api/gastos-reparables/bulk-actions')

      const response = await fetch(bulkEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planillaIds: Array.from(selectedIds),
          action: bulkAction,
          comentarios: bulkComentarios || undefined,
        }),
      })

      const result = await response.json()

      if (response.ok) {
        toast.info(result.message + (result.errors?.length > 0 ? ` Errores: ${result.errors.join(', ')}` : ''))
        setShowBulkActionModal(false)
        setBulkAction(null)
        setBulkComentarios('')
        setSelectedIds(new Set())
        if (activeTab === 'movilidad') {
          await loadPlanillas()
        } else {
          await loadGastosReparables()
        }
      } else {
        toast.error(result.error || 'Error al realizar la acción')
      }
    } catch (error) {
      console.error('Error bulk action:', error)
      toast.error('Error al realizar la acción')
    } finally {
      setProcessingBulk(false)
    }
  }

  const loadCajasChicasArica = async () => {
    try {
      setLoadingCajas(true)
      const response = await fetch(apiUrl('/api/cajas-chicas?filterByCodLocal=1'))
      const data = await response.json()
      if (data.success) {
        setCajasChicas(data.cajasChicas || [])
      }
    } catch (error) {
      console.error('Error loading cajas chicas:', error)
    } finally {
      setLoadingCajas(false)
    }
  }

  const openApprovalModal = (id: string, type: 'movilidad' | 'reparable', nombre: string) => {
    setApprovalTarget({ id, type, nombre })
    setSelectedCajaChica('')
    setShowApprovalModal(true)
    loadCajasChicasArica()
  }

  const confirmApproval = async () => {
    if (!approvalTarget) return

    try {
      setProcessing(true)
      const endpoint =
        approvalTarget.type === 'movilidad'
          ? `/api/planillas-movilidad/${approvalTarget.id}/aprobar`
          : `/api/gastos-reparables/${approvalTarget.id}/aprobar`

      const response = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'APROBAR',
          comentarios: comentarios || null,
          nroCajaChica: selectedCajaChica || undefined,
        }),
      })

      const data = await response.json()

      if (data.success) {
        const cajaMsg = selectedCajaChica ? ` → Caja Chica #${selectedCajaChica}` : ' → Caja Chica por defecto'
        toast.success(`${approvalTarget.type === 'movilidad' ? 'Planilla' : 'Gasto reparable'} aprobado${cajaMsg}`)
        setShowApprovalModal(false)
        setApprovalTarget(null)
        setComentarios('')
        setSelectedCajaChica('')
        setSelectedPlanilla(null)
        setSelectedGastoReparable(null)
        if (approvalTarget.type === 'movilidad') {
          loadPlanillas()
        } else {
          loadGastosReparables()
        }
      } else {
        toast.error(`Error: ${data.error}`)
      }
    } catch (error) {
      console.error('Error aprobando:', error)
      toast.error('Error al aprobar')
    } finally {
      setProcessing(false)
    }
  }

  const handleAprobar = (planillaId: string, nombre?: string) => {
    openApprovalModal(planillaId, 'movilidad', nombre || 'Planilla')
  }

  const handleRechazar = async (comentarios: string, camposConError: string[]) => {
    if (!selectedPlanilla) return

    try {
      setProcessing(true)
      const response = await fetch(apiUrl(`/api/planillas-movilidad/${selectedPlanilla.id}/aprobar`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'RECHAZAR',
          comentarios,
          camposConError,
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success('Planilla rechazada correctamente')
        setShowRechazoModal(false)
        setSelectedPlanilla(null)
        loadPlanillas()
      } else {
        toast.error(`Error: ${data.error}`)
      }
    } catch (error) {
      console.error('Error rechazando planilla:', error)
      toast.error('Error al rechazar planilla')
    } finally {
      setProcessing(false)
    }
  }

  // Handlers para Gastos Reparables
  const handleAprobarGastoReparable = (planillaId: string, nombre?: string) => {
    openApprovalModal(planillaId, 'reparable', nombre || 'Gasto Reparable')
  }

  const handleRechazarGastoReparable = async (comentarios: string, camposConError: string[]) => {
    if (!selectedGastoReparable) return

    try {
      setProcessing(true)
      const response = await fetch(apiUrl(`/api/gastos-reparables/${selectedGastoReparable.id}/aprobar`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'RECHAZAR',
          comentarios,
          camposConError,
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success('Gasto reparable rechazado correctamente')
        setShowRechazoGastoModal(false)
        setSelectedGastoReparable(null)
        loadGastosReparables()
      } else {
        toast.error(`Error: ${data.error}`)
      }
    } catch (error) {
      console.error('Error rechazando gasto reparable:', error)
      toast.error('Error al rechazar gasto reparable')
    } finally {
      setProcessing(false)
    }
  }

  const formatDate = (date?: string | null) => {
    if (!date) return 'N/A'
    return new Date(date).toLocaleDateString('es-PE')
  }

  const formatCurrency = (amount: number | string | null | undefined) => {
    return `S/ ${Number(amount || 0).toFixed(2)}`
  }

  // Coincidencia con la pestaña de sede activa (Arica / Chilca / …). 'ALL' = todas las visibles.
  const matchSede = (p: { user?: { sede?: { id: string } | null } | null }) =>
    selectedSede === 'ALL' || p.user?.sede?.id === selectedSede

  const planillasSede = planillas.filter(matchSede)
  const gastosSede = gastosReparables.filter(matchSede)

  const planillasFiltradas =
    filter === 'PENDIENTE' ? planillasSede.filter((p) => p.estadoAprobacion === 'PENDIENTE_APROBACION') : planillasSede

  const gastosReparablesFiltrados =
    filter === 'PENDIENTE' ? gastosSede.filter((g) => g.estadoAprobacion === 'PENDIENTE_APROBACION') : gastosSede

  const pendientesCount = planillasSede.filter((p) => p.estadoAprobacion === 'PENDIENTE_APROBACION').length
  const pendientesGastosCount = gastosSede.filter((g) => g.estadoAprobacion === 'PENDIENTE_APROBACION').length

  // Conteo de pendientes por sede (para los badges de las pestañas)
  const pendientesPorSede = (sedeId: string) => {
    const arr = activeTab === 'movilidad' ? planillas : gastosReparables
    return arr.filter((p) => p.user?.sede?.id === sedeId && p.estadoAprobacion === 'PENDIENTE_APROBACION').length
  }
  // ¿La pestaña de sede activa es de solo-lectura para este usuario?
  const sedeActivaReadOnly =
    selectedSede !== 'ALL' && scope?.sedes.find((s) => s.id === selectedSede)?.canApprove === false
  const sedesPrincipales = scope?.sedes.filter((s) => s.tipo === 'SEDE_PRINCIPAL') ?? []
  const sedesTiendas = scope?.sedes.filter((s) => s.tipo === 'TIENDA') ?? []
  const canDelete = ['SUPER_ADMIN', 'STAFF', 'APROBADOR'].includes(session?.user?.role || '')

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Cargando...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-3 sm:mb-4">
            <button
              onClick={() => router.push('/')}
              className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-white hover:bg-gray-50 text-gray-700 rounded-xl font-medium transition-colors shadow-sm border border-gray-200 min-h-[44px]"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Regresar
            </button>
            <button
              onClick={() => router.push('/aprobacion-planillas/dashboard')}
              title="Inteligencia de aprobaciones: KPIs, evolución, anomalías, usuarios y proyecciones"
              className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 hover:shadow-lg hover:shadow-indigo-500/40 text-white rounded-xl font-semibold transition-all shadow-md min-h-[44px]"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
              <span className="hidden sm:inline">Dashboard de </span>Reportes
            </button>
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-gray-900 mb-1 sm:mb-2">
            Aprobación de Planillas
          </h1>
          <p className="text-sm sm:text-base text-gray-600 truncate">
            Aprobador: {session?.user?.name || session?.user?.email}
          </p>
        </div>

        {/* Tabs para cambiar entre Movilidad y Gastos Reparables */}
        <div className="bg-white rounded-xl shadow-sm p-1.5 sm:p-2 mb-4 sm:mb-6">
          <div className="flex gap-1.5 sm:gap-2">
            <button
              onClick={() => {
                setActiveTab('movilidad')
                setSelectedIds(new Set())
              }}
              className={`flex-1 px-3 sm:px-6 py-2.5 sm:py-3 rounded-lg font-semibold transition-all text-sm sm:text-base ${
                activeTab === 'movilidad'
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <span className="flex items-center justify-center gap-1.5 sm:gap-2">
                <svg
                  className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span className="hidden sm:inline">Planillas </span>Movilidad
                {pendientesCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      activeTab === 'movilidad' ? 'bg-white/20 text-white' : 'bg-yellow-500 text-white'
                    }`}
                  >
                    {pendientesCount}
                  </span>
                )}
              </span>
            </button>
            <button
              onClick={() => {
                setActiveTab('reparables')
                setSelectedIds(new Set())
              }}
              className={`flex-1 px-3 sm:px-6 py-2.5 sm:py-3 rounded-lg font-semibold transition-all text-sm sm:text-base ${
                activeTab === 'reparables'
                  ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <span className="flex items-center justify-center gap-1.5 sm:gap-2">
                <svg
                  className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                  />
                </svg>
                <span className="hidden sm:inline">Gastos </span>Reparables
                {pendientesGastosCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      activeTab === 'reparables' ? 'bg-white/20 text-white' : 'bg-yellow-500 text-white'
                    }`}
                  >
                    {pendientesGastosCount}
                  </span>
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Pestañas de SEDE — "juntos pero no revueltos" (segregación Arica / Chilca / tiendas) */}
        {scope?.multiSede && (
          <div className="bg-white rounded-xl shadow-sm p-3 sm:p-4 mb-4 sm:mb-6">
            <div className="flex items-center gap-2 mb-2.5">
              <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Sede</span>
              {sedeActivaReadOnly && (
                <span
                  className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[11px] font-semibold"
                  title="Puedes ver los documentos de esta sede, pero no aprobarlos."
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                  solo lectura
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              <button
                onClick={() => {
                  setSelectedSede('ALL')
                  setSelectedIds(new Set())
                }}
                title="Ver todas las sedes a las que tienes acceso"
                className={`px-3 sm:px-4 py-2 rounded-lg font-semibold text-sm transition-all ${
                  selectedSede === 'ALL'
                    ? 'bg-gradient-to-r from-slate-700 to-slate-900 text-white shadow-md'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Todas
              </button>
              {sedesPrincipales.map((s) => (
                <SedeTab
                  key={s.id}
                  sede={s}
                  active={selectedSede === s.id}
                  pendientes={pendientesPorSede(s.id)}
                  onClick={() => {
                    setSelectedSede(s.id)
                    setSelectedIds(new Set())
                  }}
                />
              ))}
              {sedesTiendas.length > 0 && (
                <button
                  onClick={() => setShowTiendas((v) => !v)}
                  title="Mostrar u ocultar las tiendas"
                  className="px-3 sm:px-4 py-2 rounded-lg font-semibold text-sm transition-all bg-gray-100 text-gray-700 hover:bg-gray-200 flex items-center gap-1.5"
                >
                  Tiendas ({sedesTiendas.length})<span className="text-xs">{showTiendas ? '▴' : '▾'}</span>
                </button>
              )}
            </div>
            {showTiendas && sedesTiendas.length > 0 && (
              <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2 pt-2.5 border-t border-gray-100 animate-slideDown">
                {sedesTiendas.map((s) => (
                  <SedeTab
                    key={s.id}
                    sede={s}
                    active={selectedSede === s.id}
                    pendientes={pendientesPorSede(s.id)}
                    onClick={() => {
                      setSelectedSede(s.id)
                      setSelectedIds(new Set())
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-xl shadow-sm p-4 mb-6">
          <div className="flex gap-4 flex-wrap">
            <button
              onClick={() => setFilter('PENDIENTE')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                filter === 'PENDIENTE' ? 'bg-yellow-500 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              Pendientes ({activeTab === 'movilidad' ? pendientesCount : pendientesGastosCount})
            </button>
            <button
              onClick={() => setFilter('TODAS')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                filter === 'TODAS' ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              Todas ({activeTab === 'movilidad' ? planillas.length : gastosReparables.length})
            </button>
            <button
              onClick={() => (activeTab === 'movilidad' ? loadPlanillas() : loadGastosReparables())}
              className="ml-auto px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium text-gray-700 transition-colors"
            >
              Actualizar
            </button>
          </div>
        </div>

        {/* Barra de acciones masivas */}
        {selectedIds.size > 0 && (
          <div className="bg-blue-600 rounded-2xl p-3 sm:p-4 mb-4 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 animate-slideDown">
            <div className="flex items-center gap-2 sm:gap-3 text-white">
              <div className="bg-white/20 rounded-full p-1.5 sm:p-2">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <span className="font-semibold text-sm sm:text-base">
                {selectedIds.size} planilla{selectedIds.size > 1 ? 's' : ''} seleccionada
                {selectedIds.size > 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => {
                  setBulkAction('APROBAR')
                  setShowBulkActionModal(true)
                }}
                className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-xl font-medium transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Aprobar
              </button>
              <button
                onClick={() => {
                  setBulkAction('RECHAZAR')
                  setShowBulkActionModal(true)
                }}
                className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Rechazar
              </button>
              {canDelete && (
                <button
                  onClick={() => {
                    setBulkAction('DELETE')
                    setShowBulkActionModal(true)
                  }}
                  className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium transition-colors flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                  Eliminar
                </button>
              )}
              <button
                onClick={() => setSelectedIds(new Set())}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl font-medium transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Vista de Tabla - Planillas Movilidad */}
        {activeTab === 'movilidad' && planillasFiltradas.length === 0 && (
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <p className="text-gray-500 text-lg">
              {filter === 'PENDIENTE'
                ? 'No hay planillas de movilidad pendientes de aprobación'
                : 'No hay planillas de movilidad registradas'}
            </p>
          </div>
        )}

        {activeTab === 'movilidad' && planillasFiltradas.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden -mx-4 sm:mx-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead className="bg-gradient-to-r from-blue-600 to-purple-600 text-white">
                  <tr>
                    <th className="px-3 py-3 text-left">
                      {filter === 'PENDIENTE' && pendientesCount > 0 && (
                        <input
                          type="checkbox"
                          checked={selectedIds.size === pendientesCount && pendientesCount > 0}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 rounded border-2 border-white/50 text-blue-600 focus:ring-2 focus:ring-white/50 cursor-pointer"
                        />
                      )}
                    </th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Estado</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">N° Planilla</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Nombres y Apellidos</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Cargo</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">DNI</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Centro Costo</th>
                    <th className="px-3 py-3 text-right font-semibold whitespace-nowrap">Total General</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Creado por</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Fecha</th>
                    <th className="px-3 py-3 text-center font-semibold whitespace-nowrap sticky right-0 bg-gradient-to-r from-blue-600 to-purple-600">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {planillasFiltradas.map((planilla, index) => {
                    const isPendiente = planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                    const isSelected = selectedIds.has(planilla.id)

                    return (
                      <>
                        <tr
                          key={planilla.id}
                          className={`border-b hover:bg-blue-50 transition-colors ${
                            index % 2 === 0 ? 'bg-white' : 'bg-gray-50'
                          } ${isSelected ? 'bg-blue-100' : ''}`}
                        >
                          <td className="px-3 py-3">
                            {isPendiente && planilla.canApprove !== false && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(planilla.id)}
                                className="w-4 h-4 rounded border-2 border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                                planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                                  ? 'bg-yellow-100 text-yellow-800'
                                  : planilla.estadoAprobacion === 'APROBADA'
                                    ? 'bg-green-100 text-green-800'
                                    : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                                ? 'PENDIENTE'
                                : planilla.estadoAprobacion}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{planilla.nroPlanilla || '-'}</td>
                          <td className="px-3 py-3 text-gray-900 font-medium whitespace-nowrap">
                            {planilla.nombresApellidos}
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{planilla.cargo}</td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{planilla.dni}</td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{planilla.centroCosto || '-'}</td>
                          <td className="px-3 py-3 text-right text-gray-900 font-bold text-blue-600 whitespace-nowrap">
                            {formatCurrency(planilla.totalGeneral)}
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span>{planilla.user.name || planilla.user.email}</span>
                              {planilla.user.sede?.nombre && (
                                <span className="mt-0.5 inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase tracking-wide">
                                  {planilla.user.sede.nombre}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">
                            {formatDate(planilla.fechaEmision)}
                          </td>
                          <td className="px-3 py-3 sticky right-0 bg-white">
                            <div className="flex gap-1.5 justify-center">
                              <button
                                onClick={() =>
                                  setSelectedPlanilla(selectedPlanilla?.id === planilla.id ? null : planilla)
                                }
                                className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                                title="Ver detalle"
                              >
                                {selectedPlanilla?.id === planilla.id ? '▲' : '▼'}
                              </button>
                              {isPendiente && planilla.canApprove !== false && (
                                <>
                                  <button
                                    onClick={() => handleAprobar(planilla.id, planilla.nombresApellidos)}
                                    disabled={processing}
                                    className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center"
                                    title="Aprobar"
                                  >
                                    ✓
                                  </button>
                                  <button
                                    onClick={() => {
                                      setSelectedPlanilla(planilla)
                                      setShowRechazoModal(true)
                                    }}
                                    disabled={processing}
                                    className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center"
                                    title="Rechazar"
                                  >
                                    ✗
                                  </button>
                                </>
                              )}
                              {isPendiente && planilla.canApprove === false && (
                                <span
                                  className="min-h-[36px] px-2.5 py-1.5 bg-amber-50 text-amber-600 rounded-lg text-xs font-medium flex items-center gap-1"
                                  title="Solo lectura: esta planilla es de otra sede; puedes verla pero no aprobarla."
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                    />
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                    />
                                  </svg>
                                  Solo ver
                                </span>
                              )}
                              {planilla.estadoAprobacion === 'APROBADA' && (
                                <button
                                  onClick={() =>
                                    window.open(apiUrl(`/planillas-movilidad/${planilla.id}/print`), '_blank')
                                  }
                                  className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                                  title="Imprimir"
                                >
                                  <Printer className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {/* Fila expandible con detalle */}
                        {selectedPlanilla?.id === planilla.id && (
                          <tr key={`${planilla.id}-detail`}>
                            <td colSpan={11} className="px-6 py-4 bg-blue-50 border-b">
                              <div className="space-y-4">
                                <h4 className="font-semibold text-gray-900 text-base">
                                  Detalle de Gastos ({planilla.gastos.length})
                                </h4>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead className="bg-gray-100">
                                      <tr>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">#</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Fecha</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Motivo</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Origen</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Destino</th>
                                        <th className="px-3 py-2 text-right text-gray-900 font-semibold">Monto (S/)</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {planilla.gastos.map((gasto, idx) => (
                                        <tr key={gasto.id} className="border-t border-gray-200">
                                          <td className="px-3 py-2 text-gray-700">{idx + 1}</td>
                                          <td className="px-3 py-2 text-gray-900">
                                            {gasto.fechaGasto
                                              ? formatDate(gasto.fechaGasto)
                                              : gasto.dia && gasto.mes && gasto.anio
                                                ? `${gasto.dia}/${gasto.mes}/${gasto.anio}`
                                                : 'N/A'}
                                          </td>
                                          <td className="px-3 py-2 text-gray-900">{gasto.motivo || '-'}</td>
                                          <td className="px-3 py-2 text-gray-900">{gasto.origen || '-'}</td>
                                          <td className="px-3 py-2 text-gray-900">{gasto.destino || '-'}</td>
                                          <td className="px-3 py-2 text-right text-gray-900 font-medium">
                                            {formatCurrency(gasto.montoViaje)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                    <tfoot className="bg-gray-100 font-semibold">
                                      <tr>
                                        <td colSpan={5} className="px-3 py-2 text-right text-gray-900">
                                          Total:
                                        </td>
                                        <td className="px-3 py-2 text-right text-gray-900">
                                          {formatCurrency(planilla.totalViaje)}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Vista de Tabla - Gastos Reparables */}
        {activeTab === 'reparables' && gastosReparablesFiltrados.length === 0 && (
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <p className="text-gray-500 text-lg">
              {filter === 'PENDIENTE'
                ? 'No hay gastos reparables pendientes de aprobación'
                : 'No hay gastos reparables registrados'}
            </p>
          </div>
        )}

        {activeTab === 'reparables' && gastosReparablesFiltrados.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden -mx-4 sm:mx-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead className="bg-gradient-to-r from-orange-500 to-red-500 text-white">
                  <tr>
                    <th className="px-3 py-3 text-left">
                      {filter === 'PENDIENTE' && pendientesGastosCount > 0 && (
                        <input
                          type="checkbox"
                          checked={selectedIds.size === pendientesGastosCount && pendientesGastosCount > 0}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 rounded border-2 border-white/50 text-orange-600 focus:ring-2 focus:ring-white/50 cursor-pointer"
                        />
                      )}
                    </th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Estado</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">N° Planilla</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Nombres y Apellidos</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Cargo</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">DNI</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Centro Costo</th>
                    <th className="px-3 py-3 text-right font-semibold whitespace-nowrap">Total General</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Creado por</th>
                    <th className="px-3 py-3 text-left font-semibold whitespace-nowrap">Fecha</th>
                    <th className="px-3 py-3 text-center font-semibold whitespace-nowrap sticky right-0 bg-gradient-to-r from-orange-500 to-red-500">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {gastosReparablesFiltrados.map((gasto, index) => {
                    const isPendiente = gasto.estadoAprobacion === 'PENDIENTE_APROBACION'
                    const isSelected = selectedIds.has(gasto.id)

                    return (
                      <>
                        <tr
                          key={gasto.id}
                          className={`border-b hover:bg-orange-50 transition-colors ${
                            index % 2 === 0 ? 'bg-white' : 'bg-gray-50'
                          } ${isSelected ? 'bg-orange-100' : ''}`}
                        >
                          <td className="px-3 py-3">
                            {isPendiente && gasto.canApprove !== false && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(gasto.id)}
                                className="w-4 h-4 rounded border-2 border-gray-300 text-orange-600 focus:ring-2 focus:ring-orange-500 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                                gasto.estadoAprobacion === 'PENDIENTE_APROBACION'
                                  ? 'bg-yellow-100 text-yellow-800'
                                  : gasto.estadoAprobacion === 'APROBADA'
                                    ? 'bg-green-100 text-green-800'
                                    : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {gasto.estadoAprobacion === 'PENDIENTE_APROBACION' ? 'PENDIENTE' : gasto.estadoAprobacion}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{gasto.nroPlanilla || '-'}</td>
                          <td className="px-3 py-3 text-gray-900 font-medium whitespace-nowrap">
                            {gasto.nombresApellidos}
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{gasto.cargo}</td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{gasto.dni}</td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">{gasto.centroCosto || '-'}</td>
                          <td className="px-3 py-3 text-right text-gray-900 font-bold text-orange-600 whitespace-nowrap">
                            {formatCurrency(gasto.totalGeneral)}
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span>{gasto.user.name || gasto.user.email}</span>
                              {gasto.user.sede?.nombre && (
                                <span className="mt-0.5 inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase tracking-wide">
                                  {gasto.user.sede.nombre}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-gray-900 whitespace-nowrap">
                            {formatDate(gasto.fechaEmision)}
                          </td>
                          <td className="px-3 py-3 sticky right-0 bg-white">
                            <div className="flex gap-1.5 justify-center">
                              <button
                                onClick={() =>
                                  setSelectedGastoReparable(selectedGastoReparable?.id === gasto.id ? null : gasto)
                                }
                                className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-orange-100 hover:bg-orange-200 text-orange-700 rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                                title="Ver detalle"
                              >
                                {selectedGastoReparable?.id === gasto.id ? '▲' : '▼'}
                              </button>
                              {isPendiente && gasto.canApprove !== false && (
                                <>
                                  <button
                                    onClick={() => handleAprobarGastoReparable(gasto.id, gasto.nombresApellidos)}
                                    disabled={processing}
                                    className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center"
                                    title="Aprobar"
                                  >
                                    ✓
                                  </button>
                                  <button
                                    onClick={() => {
                                      setSelectedGastoReparable(gasto)
                                      setShowRechazoGastoModal(true)
                                    }}
                                    disabled={processing}
                                    className="min-w-[36px] min-h-[36px] px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center"
                                    title="Rechazar"
                                  >
                                    ✗
                                  </button>
                                </>
                              )}
                              {isPendiente && gasto.canApprove === false && (
                                <span
                                  className="min-h-[36px] px-2.5 py-1.5 bg-amber-50 text-amber-600 rounded-lg text-xs font-medium flex items-center gap-1"
                                  title="Solo lectura: este gasto es de otra sede; puedes verlo pero no aprobarlo."
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                    />
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                    />
                                  </svg>
                                  Solo ver
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                        {/* Fila expandible con detalle */}
                        {selectedGastoReparable?.id === gasto.id && (
                          <tr key={`${gasto.id}-detail`}>
                            <td colSpan={11} className="px-6 py-4 bg-orange-50 border-b">
                              <div className="space-y-4">
                                <h4 className="font-semibold text-gray-900 text-base">
                                  Detalle de Items ({gasto.items.length})
                                </h4>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead className="bg-gray-100">
                                      <tr>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">#</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Fecha</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Tipo Doc</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Concepto</th>
                                        <th className="px-3 py-2 text-left text-gray-900 font-semibold">Tipo Gasto</th>
                                        <th className="px-3 py-2 text-right text-gray-900 font-semibold">
                                          Importe (S/)
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {gasto.items.map((item, idx) => (
                                        <tr key={item.id} className="border-t border-gray-200">
                                          <td className="px-3 py-2 text-gray-700">{idx + 1}</td>
                                          <td className="px-3 py-2 text-gray-900">
                                            {item.fechaGasto
                                              ? formatDate(item.fechaGasto)
                                              : item.dia && item.mes && item.anio
                                                ? `${item.dia}/${item.mes}/${item.anio}`
                                                : 'N/A'}
                                          </td>
                                          <td className="px-3 py-2 text-gray-900">{item.tipoDoc || '-'}</td>
                                          <td className="px-3 py-2 text-gray-900">{item.concepto || '-'}</td>
                                          <td className="px-3 py-2 text-gray-900">{item.tipoGasto || '-'}</td>
                                          <td className="px-3 py-2 text-right text-gray-900 font-medium">
                                            {formatCurrency(item.importe)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                    <tfoot className="bg-gray-100 font-semibold">
                                      <tr>
                                        <td colSpan={5} className="px-3 py-2 text-right text-gray-900">
                                          Total:
                                        </td>
                                        <td className="px-3 py-2 text-right text-gray-900">
                                          {formatCurrency(gasto.totalGeneral)}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Acción Masiva */}
      {showBulkActionModal && bulkAction && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowBulkActionModal(false)
              setBulkAction(null)
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl">
            <div
              className={`p-6 rounded-t-3xl ${
                bulkAction === 'DELETE'
                  ? 'bg-gradient-to-r from-red-600 to-rose-600'
                  : bulkAction === 'RECHAZAR'
                    ? 'bg-gradient-to-r from-orange-600 to-red-600'
                    : 'bg-gradient-to-r from-green-600 to-emerald-600'
              } text-white`}
            >
              <h3 className="font-bold text-xl">
                {bulkAction === 'APROBAR' && 'Aprobar Planillas'}
                {bulkAction === 'RECHAZAR' && 'Rechazar Planillas'}
                {bulkAction === 'DELETE' && 'Eliminar Planillas'}
              </h3>
              <p className="text-white/80 text-sm mt-1">
                {selectedIds.size} planilla{selectedIds.size > 1 ? 's' : ''} seleccionada
                {selectedIds.size > 1 ? 's' : ''}
              </p>
            </div>
            <div className="p-6">
              {bulkAction === 'APROBAR' && (
                <div className="bg-green-50 p-4 rounded-xl mb-4">
                  <p className="text-green-800 font-medium">
                    Se aprobarán {selectedIds.size} planilla{selectedIds.size > 1 ? 's' : ''} y se enviarán al sistema
                    contable.
                  </p>
                </div>
              )}

              {bulkAction === 'RECHAZAR' && (
                <div className="space-y-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Motivo del rechazo (opcional)
                  </label>
                  <textarea
                    value={bulkComentarios}
                    onChange={(e) => setBulkComentarios(e.target.value)}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-gray-900 bg-white"
                    rows={3}
                    placeholder="Escriba el motivo del rechazo..."
                  />
                </div>
              )}

              {bulkAction === 'DELETE' && (
                <div className="bg-red-50 p-4 rounded-xl">
                  <p className="text-red-800 font-medium">
                    ¿Estás seguro de eliminar {selectedIds.size} planilla{selectedIds.size > 1 ? 's' : ''}?
                  </p>
                  <p className="text-red-600 text-sm mt-2">Esta acción no se puede deshacer.</p>
                </div>
              )}

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkActionModal(false)
                    setBulkAction(null)
                    setBulkComentarios('')
                  }}
                  className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleBulkAction}
                  disabled={processingBulk}
                  className={`flex-1 px-4 py-3 text-white rounded-xl font-semibold disabled:opacity-50 transition-all shadow-lg ${
                    bulkAction === 'DELETE'
                      ? 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700'
                      : bulkAction === 'RECHAZAR'
                        ? 'bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700'
                        : 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700'
                  }`}
                >
                  {processingBulk ? 'Procesando...' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Rechazo Individual - Planillas Movilidad */}
      {showRechazoModal && selectedPlanilla && (
        <RechazoModal
          planilla={selectedPlanilla}
          onClose={() => {
            setShowRechazoModal(false)
            setSelectedPlanilla(null)
          }}
          onConfirm={handleRechazar}
          processing={processing}
        />
      )}

      {/* Modal de Aprobación con selector de Caja Chica */}
      {showApprovalModal && approvalTarget && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowApprovalModal(false)
              setApprovalTarget(null)
              setSelectedCajaChica('')
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl">
            <div className="p-6 rounded-t-3xl bg-gradient-to-r from-green-600 to-emerald-600 text-white">
              <h3 className="font-bold text-xl">
                Aprobar {approvalTarget.type === 'movilidad' ? 'Planilla' : 'Gasto Reparable'}
              </h3>
              <p className="text-white/80 text-sm mt-1">{approvalTarget.nombre}</p>
            </div>
            <div className="p-6 space-y-4">
              {/* Selector de Caja Chica */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Destino Caja Chica (opcional)</label>
                <p className="text-xs text-gray-500 mb-3">
                  Si no selecciona ninguna, se asignará a la caja chica por defecto de la sede.
                </p>
                {loadingCajas ? (
                  <div className="flex items-center gap-2 text-gray-500 py-3">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-green-600"></div>
                    <span className="text-sm">Cargando cajas chicas...</span>
                  </div>
                ) : cajasChicas.length === 0 ? (
                  <p className="text-sm text-gray-500 py-2">No hay cajas chicas abiertas disponibles</p>
                ) : (
                  <select
                    value={selectedCajaChica}
                    onChange={(e) => setSelectedCajaChica(e.target.value)}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 text-gray-900 bg-white text-sm"
                  >
                    <option value="">Por defecto (auto-asignar)</option>
                    {cajasChicas.map((caja) => (
                      <option key={`${caja.CodLocal}-${caja.NroRend}`} value={String(caja.NroRend)}>
                        #{caja.NroRend} - {caja.CodUserAsg} {caja.DesEmpresa ? `(${caja.DesEmpresa})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Comentarios */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Comentarios (opcional)</label>
                <textarea
                  value={comentarios}
                  onChange={(e) => setComentarios(e.target.value)}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 text-gray-900 bg-white text-sm"
                  rows={2}
                  placeholder="Comentarios de aprobación..."
                />
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowApprovalModal(false)
                    setApprovalTarget(null)
                    setSelectedCajaChica('')
                    setComentarios('')
                  }}
                  className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmApproval}
                  disabled={processing}
                  className="flex-1 px-4 py-3 text-white rounded-xl font-semibold disabled:opacity-50 transition-all shadow-lg bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700"
                >
                  {processing ? 'Procesando...' : 'Aprobar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Rechazo Individual - Gastos Reparables */}
      {showRechazoGastoModal && selectedGastoReparable && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowRechazoGastoModal(false)
              setSelectedGastoReparable(null)
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl">
            <div className="p-6 rounded-t-3xl bg-gradient-to-r from-orange-600 to-red-600 text-white">
              <h3 className="font-bold text-xl">Rechazar Gasto Reparable</h3>
              <p className="text-white/80 text-sm mt-1">
                {selectedGastoReparable.nombresApellidos} - {selectedGastoReparable.nroPlanilla}
              </p>
            </div>
            <div className="p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-2">Motivo del rechazo</label>
              <textarea
                value={comentarios}
                onChange={(e) => setComentarios(e.target.value)}
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-gray-900 bg-white"
                rows={4}
                placeholder="Ingrese el motivo del rechazo..."
              />
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowRechazoGastoModal(false)
                    setSelectedGastoReparable(null)
                    setComentarios('')
                  }}
                  className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleRechazarGastoReparable(comentarios, [])}
                  disabled={processing || !comentarios.trim()}
                  className="flex-1 px-4 py-3 text-white rounded-xl font-semibold disabled:opacity-50 transition-all shadow-lg bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700"
                >
                  {processing ? 'Procesando...' : 'Rechazar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-slideDown {
          animation: slideDown 0.3s ease-out;
        }
      `}</style>
    </div>
  )
}
