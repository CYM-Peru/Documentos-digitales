import { useState, useCallback, useEffect, useMemo } from 'react'
import { apiUrl } from '@/lib/api-url'
import { Planilla } from '@/types/dashboard'

interface UsePlanillasProps {
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  status: string
  filter: string
  searchQuery: string
}

export function usePlanillas({ operationType, status, filter, searchQuery }: UsePlanillasProps) {
  const [planillas, setPlanillas] = useState<Planilla[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedPlanilla, setSelectedPlanilla] = useState<Planilla | null>(null)
  const [showPlanillaDetailModal, setShowPlanillaDetailModal] = useState(false)
  const [pendingPlanillasCount, setPendingPlanillasCount] = useState(0)
  const [sortColumn, setSortColumn] = useState<string>('')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  // Load planillas from API
  const loadPlanillas = useCallback(async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl('/api/planillas-movilidad'))
      const data = await response.json()
      if (data.success) {
        setPlanillas(data.planillas || [])
      } else {
        console.error('❌ API retornó success: false')
      }
    } catch (error) {
      console.error('❌ Error loading planillas:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  // Load pending planillas count
  const loadPendingPlanillasCount = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/planillas-movilidad/pendientes'))
      const data = await response.json()
      if (data.success) {
        const newCount = data.pendientes || 0
        setPendingPlanillasCount(newCount)
      }
    } catch (error) {
      console.error('Error loading pending planillas count:', error)
    }
  }, [])

  // Get column value for sorting
  const getColumnValue = useCallback((planilla: Planilla, column: string): string | number => {
    switch (column) {
      case 'estado':
        return planilla.estadoAprobacion || ''
      case 'nroPlanilla':
        return planilla.nroPlanilla || ''
      case 'razonSocial':
        return planilla.razonSocial || ''
      case 'ruc':
        return planilla.ruc || ''
      case 'periodo':
        return planilla.periodo || ''
      case 'fechaEmision':
        return planilla.fechaEmision ? new Date(planilla.fechaEmision).getTime() : 0
      case 'nombresApellidos':
        return planilla.nombresApellidos || ''
      case 'cargo':
        return planilla.cargo || ''
      case 'dni':
        return planilla.dni || ''
      case 'centroCosto':
        return planilla.centroCosto || ''
      case 'tipoOperacion':
        return planilla.tipoOperacion || ''
      case 'nroDestino':
        return planilla.tipoOperacion === 'RENDICION' ? planilla.nroRendicion || '' : planilla.nroCajaChica || ''
      case 'totalViaje':
        return planilla.totalViaje || 0
      case 'totalDia':
        return planilla.totalDia || 0
      case 'totalGeneral':
        return planilla.totalGeneral || 0
      case 'creadoPor':
        return planilla.user?.name || planilla.user?.email || ''
      case 'fechaCreacion':
        return planilla.createdAt ? new Date(planilla.createdAt).getTime() : 0
      default:
        return ''
    }
  }, [])

  // Handle sort
  const handleSort = useCallback(
    (column: string) => {
      if (sortColumn === column) {
        setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
      } else {
        setSortColumn(column)
        setSortDirection('asc')
      }
    },
    [sortColumn, sortDirection]
  )

  // Filter planillas
  const filteredPlanillas = useMemo(() => {
    return planillas
      .filter((planilla) => {
        // Filter by approval status
        if (filter === 'completed') return planilla.estadoAprobacion === 'APROBADA'
        if (filter === 'processing') return planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
        if (filter === 'failed') return planilla.estadoAprobacion === 'RECHAZADA'
        return true
      })
      .filter((planilla) => {
        // Filter by search query
        if (!searchQuery) return true
        const search = searchQuery.toLowerCase()

        return (
          planilla.nroPlanilla?.toLowerCase().includes(search) ||
          planilla.nombresApellidos?.toLowerCase().includes(search) ||
          planilla.dni?.includes(search) ||
          planilla.cargo?.toLowerCase().includes(search) ||
          planilla.razonSocial?.toLowerCase().includes(search) ||
          planilla.ruc?.includes(search) ||
          planilla.centroCosto?.toLowerCase().includes(search) ||
          planilla.periodo?.toLowerCase().includes(search) ||
          planilla.nroRendicion?.toString().includes(search) ||
          planilla.nroCajaChica?.toString().includes(search)
        )
      })
  }, [planillas, filter, searchQuery])

  // Sort filtered planillas
  const sortedFilteredPlanillas = useMemo(() => {
    if (!sortColumn) return filteredPlanillas

    return [...filteredPlanillas].sort((a, b) => {
      const aValue = getColumnValue(a, sortColumn)
      const bValue = getColumnValue(b, sortColumn)

      let comparison = 0
      if (typeof aValue === 'string' && typeof bValue === 'string') {
        comparison = aValue.localeCompare(bValue)
      } else if (typeof aValue === 'number' && typeof bValue === 'number') {
        comparison = aValue - bValue
      }

      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [filteredPlanillas, sortColumn, sortDirection, getColumnValue])

  // Load planillas when operationType changes
  useEffect(() => {
    if (status === 'authenticated' && operationType === 'PLANILLA_MOVILIDAD') {
      loadPlanillas()
    }
  }, [status, operationType, loadPlanillas])

  return {
    // State
    planillas,
    loading,
    selectedPlanilla,
    setSelectedPlanilla,
    showPlanillaDetailModal,
    setShowPlanillaDetailModal,
    pendingPlanillasCount,
    setPendingPlanillasCount,
    sortColumn,
    setSortColumn,
    sortDirection,
    setSortDirection,

    // Computed
    filteredPlanillas,
    sortedFilteredPlanillas,

    // Functions
    loadPlanillas,
    loadPendingPlanillasCount,
    handleSort,
    getColumnValue,
  }
}
