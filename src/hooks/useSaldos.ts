import { useState, useCallback, useEffect } from 'react'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'
import { Saldo, SaldoWithMovimientos, Planilla } from '@/types/dashboard'

interface UseSaldosProps {
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  status: string
  showSaldosPanel: boolean
}

export function useSaldos({ operationType, status, showSaldosPanel }: UseSaldosProps) {
  const [saldos, setSaldos] = useState<Saldo[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedSaldo, setSelectedSaldo] = useState<Saldo | null>(null)

  // Saldo modal state
  const [showSaldoModal, setShowSaldoModal] = useState(false)
  const [saldoModalMode, setSaldoModalMode] = useState<'ASIGNAR' | 'RECARGAR' | 'AJUSTAR'>('ASIGNAR')
  const [saldoModalMonto, setSaldoModalMonto] = useState('')
  const [saldoModalDescripcion, setSaldoModalDescripcion] = useState('')
  const [savingSaldo, setSavingSaldo] = useState(false)

  // Historial modal state
  const [showHistorialModal, setShowHistorialModal] = useState(false)
  const [historialSaldo, setHistorialSaldo] = useState<SaldoWithMovimientos | null>(null)
  const [loadingHistorial, setLoadingHistorial] = useState(false)

  // Documentos tienda modal state
  const [showDocumentosTiendaModal, setShowDocumentosTiendaModal] = useState(false)
  const [documentosTienda, setDocumentosTienda] = useState<(Planilla & { tipo: string })[]>([])
  const [loadingDocumentosTienda, setLoadingDocumentosTienda] = useState(false)
  const [tiendaSeleccionada, setTiendaSeleccionada] = useState<Saldo | null>(null)

  // Filters and sorting
  const [filtroCajaChica, setFiltroCajaChica] = useState('')
  const [filtroTienda, setFiltroTienda] = useState('')
  const [filtroSede, setFiltroSede] = useState<'todas' | 'lima' | 'provincia'>('todas')
  const [sortColumn, setSortColumn] = useState<string>('nombreTienda')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  // Load saldos from API
  const loadSaldos = useCallback(async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl('/api/saldos'))
      const data = await response.json()
      if (Array.isArray(data)) {
        setSaldos(data)
      } else {
        console.error('❌ API no retornó un array')
      }
    } catch (error) {
      console.error('❌ Error loading saldos:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  // Open saldo modal
  const openSaldoModal = useCallback((saldo: Saldo, mode: 'ASIGNAR' | 'RECARGAR' | 'AJUSTAR') => {
    setSelectedSaldo(saldo)
    setSaldoModalMode(mode)
    setSaldoModalMonto('')
    setSaldoModalDescripcion('')
    setShowSaldoModal(true)
  }, [])

  // Handle save saldo
  const handleSaveSaldo = useCallback(async () => {
    if (!selectedSaldo || !saldoModalMonto) return

    const monto = parseFloat(saldoModalMonto)
    if (isNaN(monto) || monto <= 0) {
      toast.error('Por favor ingresa un monto valido mayor a 0')
      return
    }

    try {
      setSavingSaldo(true)
      const response = await fetch(apiUrl(`/api/saldos/${selectedSaldo.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: saldoModalMode,
          monto,
          descripcion:
            saldoModalDescripcion ||
            `${saldoModalMode === 'ASIGNAR' ? 'Asignación inicial' : saldoModalMode === 'RECARGAR' ? 'Recarga' : 'Ajuste manual'} de S/ ${monto.toFixed(2)}`,
        }),
      })

      const data = await response.json()
      if (data.success) {
        toast.success(
          `${saldoModalMode === 'ASIGNAR' ? 'Asignacion' : saldoModalMode === 'RECARGAR' ? 'Recarga' : 'Ajuste'} realizado exitosamente`
        )
        setShowSaldoModal(false)
        loadSaldos()
      } else {
        toast.error(data.error || 'Error al actualizar saldo')
      }
    } catch (error) {
      toast.error('Error al guardar cambios')
    } finally {
      setSavingSaldo(false)
    }
  }, [selectedSaldo, saldoModalMonto, saldoModalMode, saldoModalDescripcion, loadSaldos])

  // Load historial saldo
  const loadHistorialSaldo = useCallback(async (saldo: Saldo) => {
    try {
      setHistorialSaldo(null)
      setShowHistorialModal(true)
      setLoadingHistorial(true)

      const response = await fetch(apiUrl(`/api/saldos/${saldo.id}`))
      const data = await response.json()

      if (data && data.movimientos) {
        setHistorialSaldo(data)
      }
    } catch (error) {
      console.error('Error cargando historial:', error)
    } finally {
      setLoadingHistorial(false)
    }
  }, [])

  // Load documentos tienda
  const loadDocumentosTienda = useCallback(async (saldo: Saldo) => {
    try {
      setTiendaSeleccionada(saldo)
      setDocumentosTienda([])
      setShowDocumentosTiendaModal(true)
      setLoadingDocumentosTienda(true)

      const [planillasRes, gastosRes] = await Promise.all([
        fetch(apiUrl(`/api/planillas-movilidad?userId=${saldo.userId}`)),
        fetch(apiUrl(`/api/gastos-reparables?userId=${saldo.userId}`)),
      ])

      const planillasData = await planillasRes.json()
      const gastosData = await gastosRes.json()

      const documentos: (Planilla & { tipo: string })[] = []

      if (planillasData.planillas && Array.isArray(planillasData.planillas)) {
        planillasData.planillas.forEach((p: Planilla) => {
          documentos.push({ ...p, tipo: 'PLANILLA_MOVILIDAD' })
        })
      }

      if (gastosData.planillas && Array.isArray(gastosData.planillas)) {
        gastosData.planillas.forEach((g: Planilla) => {
          documentos.push({ ...g, tipo: 'GASTO_REPARABLE' })
        })
      }

      documentos.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

      setDocumentosTienda(documentos)
    } catch (error) {
      console.error('Error cargando documentos de tienda:', error)
    } finally {
      setLoadingDocumentosTienda(false)
    }
  }, [])

  // Load saldos when panel is shown
  useEffect(() => {
    if (status === 'authenticated' && showSaldosPanel && operationType === 'CAJA_CHICA') {
      loadSaldos()
    }
  }, [status, showSaldosPanel, operationType, loadSaldos])

  return {
    // State
    saldos,
    loading,
    selectedSaldo,
    setSelectedSaldo,

    // Modal state
    showSaldoModal,
    setShowSaldoModal,
    saldoModalMode,
    setSaldoModalMode,
    saldoModalMonto,
    setSaldoModalMonto,
    saldoModalDescripcion,
    setSaldoModalDescripcion,
    savingSaldo,

    // Historial modal
    showHistorialModal,
    setShowHistorialModal,
    historialSaldo,
    setHistorialSaldo,
    loadingHistorial,

    // Documentos tienda modal
    showDocumentosTiendaModal,
    setShowDocumentosTiendaModal,
    documentosTienda,
    setDocumentosTienda,
    loadingDocumentosTienda,
    tiendaSeleccionada,
    setTiendaSeleccionada,

    // Filters
    filtroCajaChica,
    setFiltroCajaChica,
    filtroTienda,
    setFiltroTienda,
    filtroSede,
    setFiltroSede,
    sortColumn,
    setSortColumn,
    sortDirection,
    setSortDirection,

    // Functions
    loadSaldos,
    openSaldoModal,
    handleSaveSaldo,
    loadHistorialSaldo,
    loadDocumentosTienda,
  }
}
