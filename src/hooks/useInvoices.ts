import { useState, useCallback, useEffect, useMemo } from 'react'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'
import { Invoice, Rendicion } from '@/types/dashboard'

interface InvoiceItem {
  descripcion?: string
  codigoProducto?: string
}

interface UseInvoicesProps {
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  userFilter: string
  status: string
  filter: string
  searchQuery: string
  nroRendicion: string
  estadoCierre: 'todas' | 'abiertas' | 'cerradas'
  rendiciones: Rendicion[]
}

export function useInvoices({
  operationType,
  userFilter,
  status,
  filter,
  searchQuery,
  nroRendicion,
  estadoCierre,
  rendiciones,
}: UseInvoicesProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [selectionMode, setSelectionMode] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadPreview, setUploadPreview] = useState<string | null>(null)
  const [uploadingFile, setUploadingFile] = useState<File | null>(null)
  const [pollingActive, setPollingActive] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Build status map for rendiciones
  const rendicionStatusMap = useMemo(() => {
    return rendiciones.reduce(
      (acc, rend) => {
        acc[String(rend.NroRend)] = rend.CodEstado
        return acc
      },
      {} as Record<string, string>
    )
  }, [rendiciones])

  // Get rendicion status helper
  const getRendicionStatus = useCallback(
    (nroRendicion: string | number | null | undefined) => {
      if (!nroRendicion) return { isOpen: false, label: '⚪', color: 'bg-gray-100 text-gray-600 border-gray-300' }
      const codEstado = rendicionStatusMap[String(nroRendicion)]
      if (codEstado === '00')
        return { isOpen: true, label: '🟢', color: 'bg-green-100 text-green-800 border-green-300' }
      return { isOpen: false, label: '🔴', color: 'bg-red-100 text-red-800 border-red-300' }
    },
    [rendicionStatusMap]
  )

  // Load invoices from API
  const loadInvoices = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (userFilter && userFilter !== 'all') {
        params.append('userId', userFilter)
      }
      if (operationType) {
        params.append('tipoOperacion', operationType)
      }
      const url = `/api/invoices${params.toString() ? `?${params.toString()}` : ''}`
      const response = await fetch(apiUrl(url))
      const data = await response.json()
      setInvoices(data.invoices || [])
    } catch (error) {
      console.error('Error loading invoices:', error)
    } finally {
      setLoading(false)
    }
  }, [userFilter, operationType])

  // Filter invoices
  const filteredInvoices = useMemo(() => {
    return invoices
      .filter((inv) => {
        if (filter === 'completed') return inv.status === 'COMPLETED'
        if (filter === 'processing') return inv.status === 'PROCESSING' || inv.status === 'PENDING'
        if (filter === 'failed') return inv.status === 'FAILED'
        return true
      })
      .filter((inv) => {
        // Filter by rendicion status (only for RENDICION/CAJA_CHICA)
        if (operationType !== 'RENDICION' && operationType !== 'CAJA_CHICA') return true
        if (estadoCierre === 'todas') return true
        const status = getRendicionStatus(inv.nroRendicion)
        if (estadoCierre === 'abiertas') return status.isOpen
        if (estadoCierre === 'cerradas') return !status.isOpen
        return true
      })
      .filter((inv) => {
        // Filter by selected rendicion/caja chica
        if (nroRendicion) {
          if (!inv.nroRendicion) return false
          return String(inv.nroRendicion) === String(nroRendicion)
        }
        return true
      })
      .filter((inv) => {
        if (!searchQuery) return true
        const search = searchQuery.toLowerCase()

        // Search in items
        const items = (inv.ocrData?.rawData?.items || []) as InvoiceItem[]
        const hasMatchInItems = items.some(
          (item: InvoiceItem) =>
            item.descripcion?.toLowerCase().includes(search) || item.codigoProducto?.toLowerCase().includes(search)
        )

        return (
          inv.vendorName?.toLowerCase().includes(search) ||
          inv.invoiceNumber?.toLowerCase().includes(search) ||
          inv.rucEmisor?.includes(search) ||
          inv.razonSocialEmisor?.toLowerCase().includes(search) ||
          inv.serieNumero?.toLowerCase().includes(search) ||
          hasMatchInItems
        )
      })
  }, [invoices, filter, searchQuery, nroRendicion, estadoCierre, operationType, getRendicionStatus])

  // Computed stats
  const completedCount = useMemo(() => invoices.filter((i) => i.status === 'COMPLETED').length, [invoices])

  const processingCount = useMemo(
    () => invoices.filter((i) => i.status === 'PROCESSING' || i.status === 'PENDING').length,
    [invoices]
  )

  // User document counts
  const userDocumentCountsById = useMemo(() => {
    return invoices.reduce(
      (acc, invoice) => {
        const inv = invoice as any
        const userId = inv.userId || 'unknown'
        acc[userId] = (acc[userId] || 0) + 1
        return acc
      },
      {} as Record<string, number>
    )
  }, [invoices])

  // Rendicion document counts
  const rendicionDocumentCounts = useMemo(() => {
    return invoices.reduce(
      (acc, invoice) => {
        if (invoice.nroRendicion) {
          const key = String(invoice.nroRendicion)
          acc[key] = (acc[key] || 0) + 1
        }
        return acc
      },
      {} as Record<string, number>
    )
  }, [invoices])

  // Handle capture (upload invoice)
  const handleCapture = useCallback(
    async (file: File, nroRendicionValue?: string) => {
      try {
        setUploading(true)
        setUploadPreview(URL.createObjectURL(file))
        setUploadingFile(file)

        const formData = new FormData()
        formData.append('file', file)
        if (nroRendicionValue) {
          formData.append('nroRendicion', nroRendicionValue)
        }
        if (operationType) {
          formData.append('tipoOperacion', operationType)
        }

        const response = await fetch(apiUrl('/api/invoices/upload'), {
          method: 'POST',
          body: formData,
        })

        const data = await response.json()

        if (data.success) {
          setPollingActive(true)
          await loadInvoices()
        } else {
          throw new Error(data.error || 'Error al subir la imagen')
        }
      } catch (error) {
        toast.error('Error al subir la imagen')
      } finally {
        setUploading(false)
        setUploadPreview(null)
        setUploadingFile(null)
      }
    },
    [operationType, loadInvoices]
  )

  // Handle delete selected
  const handleDeleteSelected = useCallback(async () => {
    if (selectedIds.length === 0) return

    if (!confirm(`¿Eliminar ${selectedIds.length} factura(s) seleccionada(s)?\n\nEsta acción no se puede deshacer.`)) {
      return
    }

    try {
      setDeleting(true)
      const deletePromises = selectedIds.map((id) => fetch(apiUrl(`/api/invoices/${id}`), { method: 'DELETE' }))

      await Promise.all(deletePromises)
      toast.success(`${selectedIds.length} factura(s) eliminada(s)`)
      setSelectedIds([])
      setSelectionMode(false)
      await loadInvoices()
    } catch (error) {
      toast.error('Error al eliminar facturas')
    } finally {
      setDeleting(false)
    }
  }, [selectedIds, loadInvoices])

  // Handle delete invoice
  const handleDeleteInvoice = useCallback(
    async (id: string) => {
      if (!confirm('¿Estás seguro de eliminar esta factura?\n\nEsta acción no se puede deshacer.')) {
        return
      }

      try {
        const response = await fetch(apiUrl(`/api/invoices/${id}`), {
          method: 'DELETE',
        })

        const data = await response.json()

        if (data.success) {
          toast.success('Factura eliminada exitosamente')
          setSelectedInvoice(null)
          await loadInvoices()
        } else {
          toast.error(data.error || 'Error al eliminar factura')
        }
      } catch (error) {
        toast.error('Error al eliminar factura')
      }
    },
    [loadInvoices]
  )

  // Initial load
  useEffect(() => {
    if (
      status === 'authenticated' &&
      operationType &&
      operationType !== 'PLANILLA_MOVILIDAD' &&
      operationType !== 'GASTO_REPARABLE'
    ) {
      loadInvoices()
    }
  }, [status, userFilter, operationType, loadInvoices])

  // Polling for processing invoices
  useEffect(() => {
    const hasProcessingInvoices = invoices.some((inv) => inv.status === 'PROCESSING' || inv.status === 'PENDING')

    if (!hasProcessingInvoices && !pollingActive) return

    const interval = setInterval(() => {
      // No pollear mientras la pestaña esté en segundo plano (ahorra requests;
      // consistente con el polling de planillas en page.tsx que ya respeta document.hidden)
      if (typeof document !== 'undefined' && document.hidden) return
      loadInvoices()
    }, 5000)

    return () => clearInterval(interval)
  }, [invoices, pollingActive, loadInvoices])

  return {
    // State
    invoices,
    loading,
    selectedInvoice,
    setSelectedInvoice,
    selectedIds,
    setSelectedIds,
    selectionMode,
    setSelectionMode,
    uploading,
    setUploading,
    uploadPreview,
    setUploadPreview,
    uploadingFile,
    setUploadingFile,
    pollingActive,
    setPollingActive,
    deleting,

    // Computed
    filteredInvoices,
    completedCount,
    processingCount,
    userDocumentCountsById,
    rendicionDocumentCounts,
    getRendicionStatus,

    // Functions
    loadInvoices,
    handleCapture,
    handleDeleteSelected,
    handleDeleteInvoice,
  }
}
