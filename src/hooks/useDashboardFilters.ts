import { useState, useCallback, useEffect, useMemo } from 'react'
import { Rendicion } from '@/types/dashboard'
import { apiUrl } from '@/lib/api-url'

interface UseDashboardFiltersProps {
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  status: string
  modoTrabajo: boolean
  filtroUsuarioRend: string
}

export function useDashboardFilters({
  operationType,
  status,
  modoTrabajo,
  filtroUsuarioRend,
}: UseDashboardFiltersProps) {
  // View and filter state
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const [columnCount, setColumnCount] = useState<4 | 5 | 6>(6)
  const [filter, setFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [userFilter, setUserFilter] = useState<string>('all')
  const [estadoCierre, setEstadoCierre] = useState<'todas' | 'abiertas' | 'cerradas'>('abiertas')
  const [nroRendicion, setNroRendicion] = useState('')

  // Rendiciones state
  const [rendiciones, setRendiciones] = useState<Rendicion[]>([])
  const [loadingRendiciones, setLoadingRendiciones] = useState(false)

  // Available rendiciones/cajas for assignment
  const [availableRendiciones, setAvailableRendiciones] = useState<Rendicion[]>([])
  const [availableCajasChicas, setAvailableCajasChicas] = useState<Rendicion[]>([])
  const [loadingAvailableList, setLoadingAvailableList] = useState(false)

  // Load rendiciones/cajas chicas
  const loadRendiciones = useCallback(async () => {
    try {
      setLoadingRendiciones(true)

      // Don't load for planilla or gasto reparable
      if (operationType === 'PLANILLA_MOVILIDAD' || operationType === 'GASTO_REPARABLE') {
        setRendiciones([])
        setLoadingRendiciones(false)
        return
      }

      const endpoint = operationType === 'CAJA_CHICA' ? '/api/cajas-chicas' : '/api/rendiciones'

      const params = new URLSearchParams()
      params.append('soloAbiertas', 'null') // Load all

      if (modoTrabajo) {
        params.append('modoTrabajo', 'true')
      }

      if (filtroUsuarioRend) {
        params.append('filterByUser', filtroUsuarioRend)
      }

      const url = apiUrl(`${endpoint}?${params.toString()}`)
      const response = await fetch(url)
      const data = await response.json()

      if (operationType === 'CAJA_CHICA') {
        if (data.success && data.cajasChicas) {
          setRendiciones(data.cajasChicas)
        }
      } else {
        if (data.success && data.rendiciones) {
          setRendiciones(data.rendiciones)
        }
      }
    } catch (error) {
      console.error('Error loading rendiciones/cajas chicas:', error)
    } finally {
      setLoadingRendiciones(false)
    }
  }, [operationType, modoTrabajo, filtroUsuarioRend])

  // Load available rendiciones for assignment
  const loadAvailableRendiciones = useCallback(async () => {
    try {
      setLoadingAvailableList(true)

      const params = new URLSearchParams()
      if (estadoCierre === 'abiertas') {
        params.append('soloAbiertas', 'true')
      } else if (estadoCierre === 'cerradas') {
        params.append('soloAbiertas', 'false')
      } else if (estadoCierre === 'todas') {
        params.append('soloAbiertas', 'null')
      }

      const url = apiUrl(params.toString() ? `/api/rendiciones?${params.toString()}` : '/api/rendiciones')
      const response = await fetch(url)
      const data = await response.json()
      if (data.success && data.rendiciones) {
        setAvailableRendiciones(data.rendiciones)
      }
    } catch (error) {
      console.error('Error loading available rendiciones:', error)
    } finally {
      setLoadingAvailableList(false)
    }
  }, [estadoCierre])

  // Load available cajas chicas for assignment
  const loadAvailableCajasChicas = useCallback(async () => {
    try {
      setLoadingAvailableList(true)

      const params = new URLSearchParams()
      if (estadoCierre === 'abiertas') {
        params.append('soloAbiertas', 'true')
      } else if (estadoCierre === 'cerradas') {
        params.append('soloAbiertas', 'false')
      } else if (estadoCierre === 'todas') {
        params.append('soloAbiertas', 'null')
      }

      const url = apiUrl(params.toString() ? `/api/cajas-chicas?${params.toString()}` : '/api/cajas-chicas')
      const response = await fetch(url)
      const data = await response.json()
      if (data.success && data.cajasChicas) {
        setAvailableCajasChicas(data.cajasChicas)
      }
    } catch (error) {
      console.error('Error loading available cajas chicas:', error)
    } finally {
      setLoadingAvailableList(false)
    }
  }, [estadoCierre])

  // Filter rendiciones by estadoCierre
  const filteredRendiciones = useMemo(() => {
    return rendiciones.filter((rend) => {
      if (estadoCierre === 'todas') return true
      if (estadoCierre === 'abiertas') return rend.CodEstado === '00'
      if (estadoCierre === 'cerradas') return rend.CodEstado !== '00'
      return true
    })
  }, [rendiciones, estadoCierre])

  // Load rendiciones when filters change
  useEffect(() => {
    if (status === 'authenticated' && (operationType === 'RENDICION' || operationType === 'CAJA_CHICA')) {
      loadRendiciones()
    }
  }, [status, operationType, modoTrabajo, filtroUsuarioRend, loadRendiciones])

  return {
    // View state
    viewMode,
    setViewMode,
    columnCount,
    setColumnCount,

    // Filter state
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    userFilter,
    setUserFilter,
    estadoCierre,
    setEstadoCierre,
    nroRendicion,
    setNroRendicion,

    // Rendiciones state
    rendiciones,
    loadingRendiciones,
    filteredRendiciones,

    // Available lists
    availableRendiciones,
    setAvailableRendiciones,
    availableCajasChicas,
    setAvailableCajasChicas,
    loadingAvailableList,
    setLoadingAvailableList,

    // Functions
    loadRendiciones,
    loadAvailableRendiciones,
    loadAvailableCajasChicas,
  }
}
