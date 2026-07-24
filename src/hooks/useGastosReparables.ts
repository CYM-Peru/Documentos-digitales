import { useState, useCallback, useEffect, useMemo } from 'react'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'
import { GastoReparable } from '@/types/dashboard'

interface UseGastosReparablesProps {
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  status: string
  filter: string
  searchQuery: string
}

export function useGastosReparables({ operationType, status, filter, searchQuery }: UseGastosReparablesProps) {
  const [gastosReparables, setGastosReparables] = useState<GastoReparable[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedGasto, setSelectedGasto] = useState<GastoReparable | null>(null)
  const [selectedGastoIds, setSelectedGastoIds] = useState<Set<string>>(new Set())
  const [bulkProcessing, setBulkProcessing] = useState(false)

  // Load gastos reparables from API
  const loadGastos = useCallback(async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl('/api/gastos-reparables'))
      const data = await response.json()
      if (data.success) {
        setGastosReparables(data.planillas || [])
      } else {
        console.error('❌ API retornó success: false')
      }
    } catch (error) {
      console.error('❌ Error loading gastos reparables:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  // Filter gastos reparables
  const filteredGastos = useMemo(() => {
    return gastosReparables
      .filter((gasto) => {
        // Filter by approval status
        if (filter === 'completed') return gasto.estadoAprobacion === 'APROBADA'
        if (filter === 'processing') return gasto.estadoAprobacion === 'PENDIENTE_APROBACION'
        if (filter === 'failed') return gasto.estadoAprobacion === 'RECHAZADA'
        return true
      })
      .filter((gasto) => {
        // Filter by search query
        if (!searchQuery) return true
        const search = searchQuery.toLowerCase()

        return (
          gasto.nroPlanilla?.toLowerCase().includes(search) ||
          gasto.nombresApellidos?.toLowerCase().includes(search) ||
          gasto.dni?.includes(search) ||
          gasto.cargo?.toLowerCase().includes(search) ||
          gasto.centroCosto?.toLowerCase().includes(search) ||
          gasto.nroRendicion?.toString().includes(search) ||
          gasto.nroCajaChica?.toString().includes(search)
        )
      })
  }, [gastosReparables, filter, searchQuery])

  // Toggle select gasto
  const toggleSelectGasto = useCallback((id: string) => {
    setSelectedGastoIds((prev) => {
      const newSet = new Set(prev)
      if (newSet.has(id)) {
        newSet.delete(id)
      } else {
        newSet.add(id)
      }
      return newSet
    })
  }, [])

  // Toggle select all gastos (usa filteredGastos para seleccionar solo los visibles)
  const toggleSelectAllGastos = useCallback(() => {
    if (selectedGastoIds.size === filteredGastos.length) {
      setSelectedGastoIds(new Set())
    } else {
      setSelectedGastoIds(new Set(filteredGastos.map((g) => g.id)))
    }
  }, [selectedGastoIds.size, filteredGastos])

  // Handle bulk delete gastos
  const handleBulkDeleteGastos = useCallback(async () => {
    if (selectedGastoIds.size === 0) return

    if (
      !confirm(`¿Eliminar ${selectedGastoIds.size} planilla(s) seleccionada(s)?\n\nEsta acción no se puede deshacer.`)
    ) {
      return
    }

    try {
      setBulkProcessing(true)
      const response = await fetch(apiUrl('/api/gastos-reparables/bulk'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          ids: Array.from(selectedGastoIds),
        }),
      })

      const data = await response.json()
      if (data.success) {
        toast.success(
          `${data.deletedCount} planilla(s) eliminada(s)${data.skippedCount > 0 ? ` - ${data.skippedCount} omitida(s) (aprobadas)` : ''}`
        )
        setSelectedGastoIds(new Set())
        loadGastos()
      } else {
        toast.error(data.error || 'Error al eliminar')
      }
    } catch (error) {
      toast.error('Error al eliminar planillas')
    } finally {
      setBulkProcessing(false)
    }
  }, [selectedGastoIds, loadGastos])

  // Handle bulk assign gastos
  const handleBulkAssignGastos = useCallback(
    async (tipoOperacion: 'RENDICION' | 'CAJA_CHICA', nro: string) => {
      if (selectedGastoIds.size === 0) return

      try {
        setBulkProcessing(true)
        const response = await fetch(apiUrl('/api/gastos-reparables/bulk'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'assign',
            ids: Array.from(selectedGastoIds),
            tipoOperacion,
            nroRendicion: tipoOperacion === 'RENDICION' ? nro : undefined,
            nroCajaChica: tipoOperacion === 'CAJA_CHICA' ? nro : undefined,
          }),
        })

        const data = await response.json()
        if (data.success) {
          let msg = `${data.assignedCount} planilla(s) asignada(s)`
          if (data.skippedCount > 0) msg += ` - ${data.skippedCount} omitida(s) (no aprobadas o ya asignadas)`
          if (data.sqlServerSaved > 0) msg += ` - ${data.sqlServerSaved} sincronizada(s) con SQL Server`
          if (data.sqlServerErrors?.length > 0) {
            toast.warning(msg + ` - Errores SQL: ${data.sqlServerErrors.join(', ')}`)
          } else {
            toast.success(msg)
          }
          setSelectedGastoIds(new Set())
          loadGastos()
        } else {
          toast.error(data.error || 'Error al asignar')
        }
      } catch (error) {
        toast.error('Error al asignar planillas')
      } finally {
        setBulkProcessing(false)
      }
    },
    [selectedGastoIds, loadGastos]
  )

  // Load gastos when operationType changes
  useEffect(() => {
    if (status === 'authenticated' && operationType === 'GASTO_REPARABLE') {
      loadGastos()
    }
  }, [status, operationType, loadGastos])

  return {
    // State
    gastosReparables,
    loading,
    selectedGasto,
    setSelectedGasto,
    selectedGastoIds,
    setSelectedGastoIds,
    bulkProcessing,
    setBulkProcessing,

    // Computed
    filteredGastos,

    // Functions
    loadGastos,
    toggleSelectGasto,
    toggleSelectAllGastos,
    handleBulkDeleteGastos,
    handleBulkAssignGastos,
  }
}
