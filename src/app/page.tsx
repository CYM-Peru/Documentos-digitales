'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { signOut } from 'next-auth/react'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useNotifications } from '@/hooks/useNotifications'
import { useModals } from '@/hooks/useModals'
import { useUsers } from '@/hooks/useUsers'
import { useDashboardFilters } from '@/hooks/useDashboardFilters'
import { useInvoices } from '@/hooks/useInvoices'
import { usePlanillas } from '@/hooks/usePlanillas'
import { useGastosReparables } from '@/hooks/useGastosReparables'
import { useSaldos } from '@/hooks/useSaldos'
import type { Planilla, GastoReparable, Invoice } from '@/types/dashboard'
import { SlideUp, ScaleIn } from '@/components/animations'
import DashboardHeader from '@/components/dashboard/DashboardHeader'
import FilterBar from '@/components/dashboard/FilterBar'
import GastosTable from '@/components/dashboard/GastosTable'
import { SaldosPanel } from '@/components/dashboard/SaldosPanel'
import { PlanillasTable } from '@/components/dashboard/PlanillasTable'
import { InvoicesTable } from '@/components/dashboard/InvoicesTable'
import { InvoiceCards } from '@/components/dashboard/InvoiceCards'
import { PlanillaCards } from '@/components/dashboard/PlanillaCards'
import { GastoCards } from '@/components/dashboard/GastoCards'
import {
  ClipboardList,
  Wallet,
  Car,
  PenLine,
  Trash2,
  FileText,
  Eye,
  Camera,
  Zap,
  Banknote,
  ArrowUp,
  Settings,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ReceiptText,
} from '@/lib/icons'
import { toast } from '@/lib/toast'
import { apiUrl, assetUrl } from '@/lib/api-url'
import { computeNetForInvoices } from '@/lib/credit-note'

// Dynamic imports for code splitting
const CameraCapture = dynamic(() => import('@/components/CameraCapture'), { ssr: false })
const MobileCameraCapture = dynamic(() => import('@/components/MobileCameraCapture'), { ssr: false })
const MultiUploadProgress = dynamic(() => import('@/components/MultiUploadProgress'), { ssr: false })
const InvoiceReviewModal = dynamic(() => import('@/components/InvoiceReviewModal'), { ssr: false })
const LogoutAnimation = dynamic(() => import('@/components/LogoutAnimation'), { ssr: false })
const MovilidadForm = dynamic(() => import('@/components/MovilidadForm'), { ssr: false })
const GastoReparableForm = dynamic(() => import('@/components/GastoReparableForm'), { ssr: false })
const PlanillaDetailModal = dynamic(() => import('@/components/modals/PlanillaDetailModal'), { ssr: false })
const InvoiceDetailModal = dynamic(() => import('@/components/modals/InvoiceDetailModal'), { ssr: false })
const BulkAssignGastosModal = dynamic(() => import('@/components/modals/BulkAssignGastosModal'), { ssr: false })
const UserPlanillasModal = dynamic(() => import('@/components/modals/UserPlanillasModal'), { ssr: false })
const AssignNumberModal = dynamic(() => import('@/components/modals/AssignNumberModal'), { ssr: false })
const ApplyCreditNoteModal = dynamic(() => import('@/components/modals/ApplyCreditNoteModal'), { ssr: false })

export default function HomePage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const isMobile = useIsMobile()
  const { requestPermission, isSupported: notificationsSupported } = useNotifications()

  // Local state (only what hooks don't manage)
  const [operationType, setOperationType] = useState<
    'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  >(null)
  const [showSaldosPanel, setShowSaldosPanel] = useState(false)
  const [modoTrabajo, setModoTrabajo] = useState(false)
  const [filtroUsuarioRend, setFiltroUsuarioRend] = useState<string>('')
  const [deleting, setDeleting] = useState(false)
  // Cola de invoices recién subidos esperando revisión (glosa)
  const [reviewQueue, setReviewQueue] = useState<string[]>([])
  // Modal "Aplicar NDC" (nota de crédito)
  const [showApplyNdcModal, setShowApplyNdcModal] = useState(false)

  // === Hooks ===
  const {
    showCamera,
    setShowCamera,
    showAssignToModal,
    setShowAssignToModal,
    showBulkAssignGastosModal,
    setShowBulkAssignGastosModal,
    showUserPlanillasModal,
    setShowUserPlanillasModal,
    showAssignNumberModal,
    setShowAssignNumberModal,
    showMovilidadForm,
    setShowMovilidadForm,
    showGastoReparableForm,
    setShowGastoReparableForm,
    assignToType,
    setAssignToType,
    assignToNumber,
    setAssignToNumber,
    invoiceToAssign,
    setInvoiceToAssign,
    newNumber,
    setNewNumber,
    assigningNumber,
    setAssigningNumber,
    userPlanillas,
    setUserPlanillas,
    userPlanillasCount,
    setUserPlanillasCount,
    lastUserPlanillasState,
    setLastUserPlanillasState,
    selectedPlanillaType,
    setSelectedPlanillaType,
    assignDestinationType,
    setAssignDestinationType,
    assignRendicionNumber,
    setAssignRendicionNumber,
    assignCajaChicaNumber,
    setAssignCajaChicaNumber,
    assignCodLocal,
    setAssignCodLocal,
    assigningDestino,
    setAssigningDestino,
    editingObservacion,
    setEditingObservacion,
    editingConcepto,
    setEditingConcepto,
    imageRotation,
    setImageRotation,
    savingInvoice,
    setSavingInvoice,
    editingRucEmisor,
    setEditingRucEmisor,
    editingRazonSocial,
    setEditingRazonSocial,
    editingSerieNumero,
    setEditingSerieNumero,
    editingFecha,
    setEditingFecha,
    editingSubtotal,
    setEditingSubtotal,
    editingIgv,
    setEditingIgv,
    editingTotal,
    setEditingTotal,
    editingTipoDoc,
    setEditingTipoDoc,
    showEditMode,
    setShowEditMode,
    multiUploadProgress,
    setMultiUploadProgress,
    showMultiUploadProgress,
    setShowMultiUploadProgress,
    showLogoutAnimation,
    mobileMenuOpen,
    setMobileMenuOpen,
    isPageVisible,
    setIsPageVisible,
  } = useModals()

  const { users } = useUsers({ status, userRole: session?.user?.role })

  const {
    viewMode,
    setViewMode,
    columnCount,
    setColumnCount,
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
    rendiciones,
    loadingRendiciones,
    filteredRendiciones,
    availableRendiciones,
    availableCajasChicas,
    loadingAvailableList,
    loadAvailableRendiciones,
    loadAvailableCajasChicas,
  } = useDashboardFilters({ operationType, status, modoTrabajo, filtroUsuarioRend })

  const {
    invoices,
    loading: loadingInvoices,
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
    setPollingActive,
    filteredInvoices,
    completedCount,
    processingCount,
    userDocumentCountsById,
    rendicionDocumentCounts,
    getRendicionStatus,
    loadInvoices,
  } = useInvoices({
    operationType,
    userFilter,
    status,
    filter,
    searchQuery,
    nroRendicion,
    estadoCierre,
    rendiciones,
  })

  const {
    selectedPlanilla,
    setSelectedPlanilla,
    showPlanillaDetailModal,
    setShowPlanillaDetailModal,
    pendingPlanillasCount,
    setPendingPlanillasCount,
    sortColumn,
    sortDirection,
    filteredPlanillas,
    sortedFilteredPlanillas,
    loadPlanillas,
    handleSort,
  } = usePlanillas({ operationType, status, filter, searchQuery })

  const {
    selectedGastoIds: selectedGastosIds,
    setSelectedGastoIds: setSelectedGastosIds,
    bulkProcessing: bulkProcessingGastos,
    setBulkProcessing: setBulkProcessingGastos,
    filteredGastos: filteredGastosReparables,
    loadGastos: loadGastosReparables,
    toggleSelectGasto,
    toggleSelectAllGastos,
    handleBulkDeleteGastos,
  } = useGastosReparables({ operationType, status, filter, searchQuery })

  const {
    saldos,
    loading: loadingSaldos,
    selectedSaldo,
    showSaldoModal,
    setShowSaldoModal,
    saldoModalMode,
    saldoModalMonto,
    setSaldoModalMonto,
    saldoModalDescripcion,
    setSaldoModalDescripcion,
    savingSaldo,
    showHistorialModal,
    setShowHistorialModal,
    historialSaldo,
    loadingHistorial,
    showDocumentosTiendaModal,
    setShowDocumentosTiendaModal,
    documentosTienda,
    loadingDocumentosTienda,
    tiendaSeleccionada,
    filtroCajaChica: saldosFiltroCajaChica,
    setFiltroCajaChica: setSaldosFiltroCajaChica,
    filtroTienda: saldosFiltroTienda,
    setFiltroTienda: setSaldosFiltroTienda,
    filtroSede: saldosFiltroSede,
    setFiltroSede: setSaldosFiltroSede,
    sortColumn: saldosSortColumn,
    setSortColumn: setSaldosSortColumn,
    sortDirection: saldosSortDirection,
    setSortDirection: setSaldosSortDirection,
    loadSaldos,
    handleSaveSaldo,
    loadDocumentosTienda,
  } = useSaldos({ operationType, status, showSaldosPanel })

  // Combined loading: show spinner until operationType is set and initial data loads
  const loading = !operationType
    ? true
    : operationType === 'PLANILLA_MOVILIDAD'
      ? false
      : operationType === 'GASTO_REPARABLE'
        ? false
        : loadingInvoices

  // Helper function para obtener el nombre del tipo de documento
  const getDocumentTypeName = (plural = false, capitalized = true) => {
    if (!operationType) return plural ? 'documentos' : 'documento'

    const names = {
      RENDICION: { singular: 'rendicion', plural: 'rendiciones' },
      CAJA_CHICA: { singular: 'caja chica', plural: 'cajas chicas' },
      PLANILLA_MOVILIDAD: { singular: 'planilla', plural: 'planillas' },
      GASTO_REPARABLE: { singular: 'gasto reparable', plural: 'gastos reparables' },
    }

    const name = plural ? names[operationType].plural : names[operationType].singular
    return capitalized ? name.charAt(0).toUpperCase() + name.slice(1) : name
  }

  // Helper function para obtener el CodLocal de una caja chica seleccionada
  const getCodLocalFromNroRendicion = (nroRend: string): string | undefined => {
    if (!nroRend || operationType !== 'CAJA_CHICA') return undefined
    const found = rendiciones.find((r) => String(r.NroRend) === String(nroRend))
    return found?.CodLocal
  }

  const handleBulkAssignGastos = async (tipoOperacion: 'RENDICION' | 'CAJA_CHICA', nro: string) => {
    if (selectedGastosIds.size === 0) return

    try {
      setBulkProcessingGastos(true)
      const response = await fetch(apiUrl('/api/gastos-reparables/bulk'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign',
          ids: Array.from(selectedGastosIds),
          tipoOperacion,
          nroRendicion: tipoOperacion === 'RENDICION' ? nro : undefined,
          nroCajaChica: tipoOperacion === 'CAJA_CHICA' ? nro : undefined,
        }),
      })

      const data = await response.json()
      if (data.success) {
        let msg = `${data.assignedCount} planilla(s) asignada(s)`
        if (data.skippedCount > 0) msg += `\n${data.skippedCount} omitida(s) (no aprobadas o ya asignadas)`
        if (data.sqlServerSaved > 0) msg += `\n${data.sqlServerSaved} sincronizada(s) con SQL Server`
        if (data.sqlServerErrors?.length > 0) msg += `\n\nErrores SQL:\n${data.sqlServerErrors.join('\n')}`
        toast.success(msg)
        setSelectedGastosIds(new Set())
        setShowBulkAssignGastosModal(false)
        loadGastosReparables()
      } else {
        toast.error(data.error || 'Error al asignar')
      }
    } catch (error) {
      console.error('Error asignando en bloque:', error)
      toast.error('Error al asignar planillas')
    } finally {
      setBulkProcessingGastos(false)
    }
  }

  // Función para asignar planilla a rendición o caja chica (soporta movilidad y gastos reparables)
  const handleAsignarDestino = async () => {
    if (!selectedPlanilla) return

    // Validar que se seleccionó un tipo
    if (!assignDestinationType) {
      toast.warning('Por favor seleccione si desea asignar a Rendición o Caja Chica')
      return
    }

    // Validar que se ingresó el número correspondiente
    if (assignDestinationType === 'RENDICION' && !assignRendicionNumber) {
      toast.warning('Por favor ingrese el número de rendición')
      return
    }

    if (assignDestinationType === 'CAJA_CHICA' && !assignCajaChicaNumber) {
      toast.warning('Por favor ingrese el número de caja chica')
      return
    }

    try {
      setAssigningDestino(true)

      // Determinar la API según el tipo de planilla
      const apiEndpoint =
        selectedPlanillaType === 'GASTO_REPARABLE'
          ? `/api/gastos-reparables/${selectedPlanilla.id}/asignar-destino`
          : `/api/planillas-movilidad/${selectedPlanilla.id}/asignar-destino`

      const response = await fetch(apiUrl(apiEndpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoOperacion: assignDestinationType,
          nroRendicion: assignDestinationType === 'RENDICION' ? assignRendicionNumber : undefined,
          nroCajaChica: assignDestinationType === 'CAJA_CHICA' ? assignCajaChicaNumber : undefined,
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success(data.message || 'Planilla asignada exitosamente')

        // Actualizar planilla seleccionada con los nuevos datos
        setSelectedPlanilla(data.planilla)

        // Recargar lista según el tipo
        if (selectedPlanillaType === 'GASTO_REPARABLE') {
          loadGastosReparables()
        } else {
          loadPlanillas()
        }

        // Limpiar formulario
        setAssignDestinationType('')
        setAssignRendicionNumber('')
        setAssignCajaChicaNumber('')
        setAssignCodLocal('')
      } else {
        toast.error(data.error || 'Error al asignar planilla')
      }
    } catch (error) {
      console.error('Error asignando destino:', error)
      toast.error('Error al asignar planilla')
    } finally {
      setAssigningDestino(false)
    }
  }

  // Función para eliminar planilla (solo SUPER_ADMIN y STAFF)
  const handleEliminarPlanilla = async (planillaId: string, nroPlanilla?: string) => {
    if (
      !confirm(
        `¿Estás seguro de eliminar la planilla ${nroPlanilla || planillaId}?\n\nEsta acción no se puede deshacer.`
      )
    ) {
      return
    }

    try {
      const apiBase = selectedPlanillaType === 'GASTO_REPARABLE' ? '/api/gastos-reparables' : '/api/planillas-movilidad'
      const response = await fetch(apiUrl(`${apiBase}/${planillaId}`), {
        method: 'DELETE',
      })

      const data = await response.json()

      if (data.success) {
        toast.success(data.message)
        setShowPlanillaDetailModal(false)
        setSelectedPlanilla(null)
        loadPlanillas()
      } else {
        toast.error(data.error || 'Error al eliminar planilla')
      }
    } catch (error) {
      console.error('Error eliminando planilla:', error)
      toast.error('Error al eliminar planilla')
    }
  }

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    } else if (status === 'authenticated') {
      // Verificar si hay tipo de operación seleccionado
      const savedType = sessionStorage.getItem('operationType')
      if (!savedType) {
        // Si no hay tipo seleccionado, redirigir a selección
        router.push('/select-operation')
        return
      }
      // Establecer tipo de operacion
      setOperationType(savedType as 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE')
      // Users are loaded automatically by useUsers hook
    }
  }, [status, router])

  // Ref para evitar stale closure en useCallback
  const pendingPlanillasCountRef = useRef(pendingPlanillasCount)
  pendingPlanillasCountRef.current = pendingPlanillasCount

  // Función para cargar contador de planillas pendientes
  const loadPendingPlanillasCount = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/planillas-movilidad/pendientes'))
      const data = await response.json()
      if (data.success) {
        const newCount = data.pendientes || 0
        const oldCount = pendingPlanillasCountRef.current

        // Si hay nuevas planillas, mostrar notificación
        if (newCount > oldCount && oldCount !== 0) {
          const diff = newCount - oldCount
          if ('Notification' in window && Notification.permission === 'granted') {
            // Usar notificación simple para compatibilidad con iOS
            const notification = new Notification('Nueva Planilla de Movilidad', {
              body: `Tienes ${diff} ${diff === 1 ? 'planilla nueva' : 'planillas nuevas'} pendiente${diff === 1 ? '' : 's'} de aprobación`,
              icon: assetUrl('/favicon.ico'),
              requireInteraction: true,
            })

            notification.onclick = () => {
              window.focus()
              notification.close()
              router.push('/aprobacion-planillas')
            }
          }
        }

        setPendingPlanillasCount(newCount)
      }
    } catch (error) {
      console.error('Error loading pending planillas count:', error)
    }
  }, [router])

  // Función para cargar planillas del usuario normal
  const loadUserPlanillas = useCallback(async () => {
    try {
      const response = await fetch(apiUrl('/api/planillas-movilidad/mis-planillas'))
      const data = await response.json()
      if (data.success) {
        const newCount = data.contadores
        const oldCount = userPlanillasCount

        // Crear un "fingerprint" del estado actual
        const newState = `${newCount.aprobadas}-${newCount.rechazadas}`
        const oldState = lastUserPlanillasState

        // Detectar cambios (una planilla fue aprobada o rechazada)
        if (oldState && newState !== oldState) {
          // Calcular diferencias
          const aprobadas = newCount.aprobadas - oldCount.aprobadas
          const rechazadas = newCount.rechazadas - oldCount.rechazadas

          // Mostrar notificación según el cambio
          if (aprobadas > 0) {
            if ('Notification' in window && Notification.permission === 'granted') {
              // Usar notificación simple para compatibilidad con iOS
              const notification = new Notification('Planilla Aprobada', {
                body: `Tu ${aprobadas === 1 ? 'planilla ha sido aprobada' : `${aprobadas} planillas han sido aprobadas`} por el aprobador`,
                icon: assetUrl('/favicon.ico'),
                requireInteraction: true,
              })

              notification.onclick = () => {
                window.focus()
                notification.close()
                // Forzar recarga para mostrar cambios
                window.location.reload()
              }
            }
          }

          if (rechazadas > 0) {
            if ('Notification' in window && Notification.permission === 'granted') {
              // Usar notificación simple para compatibilidad con iOS
              const notification = new Notification('Planilla Rechazada', {
                body: `Tu ${rechazadas === 1 ? 'planilla ha sido rechazada' : `${rechazadas} planillas han sido rechazadas`}. Revisa los comentarios.`,
                icon: assetUrl('/favicon.ico'),
                requireInteraction: true,
              })

              notification.onclick = () => {
                window.focus()
                notification.close()
                // Forzar recarga para mostrar cambios
                window.location.reload()
              }
            }
          }
        }

        setUserPlanillasCount(newCount)
        setUserPlanillas(data.planillas || [])
        setLastUserPlanillasState(newState)
      }
    } catch (error) {
      console.error('Error loading user planillas:', error)
    }
  }, [])

  // Page Visibility API - Detectar cuando la pestaña está visible/oculta
  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsPageVisible(!document.hidden)
      if (!document.hidden) {
      } else {
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  // Cargar contador de planillas pendientes para APROBADOR
  useEffect(() => {
    if (
      status === 'authenticated' &&
      (session?.user?.role === 'APROBADOR' || session?.user?.role === 'VERIFICADOR') &&
      isPageVisible
    ) {
      loadPendingPlanillasCount()
      // Actualizar cada 30 segundos solo si la pestaña está visible
      const interval = setInterval(() => {
        if (!document.hidden) {
          loadPendingPlanillasCount()
        }
      }, 30000)
      return () => clearInterval(interval)
    }
  }, [status, session?.user?.role, isPageVisible, loadPendingPlanillasCount])

  // Cargar planillas del usuario normal
  useEffect(() => {
    if (status === 'authenticated' && session?.user?.role !== 'APROBADOR' && isPageVisible) {
      loadUserPlanillas()
      // Actualizar cada 30 segundos solo si la pestaña está visible
      const interval = setInterval(() => {
        if (!document.hidden) {
          loadUserPlanillas()
        }
      }, 30000)
      return () => clearInterval(interval)
    }
  }, [status, session?.user?.role, isPageVisible, loadUserPlanillas])

  // Inicializar campos de edición cuando se selecciona una factura
  useEffect(() => {
    if (selectedInvoice) {
      setEditingObservacion(selectedInvoice.observacion || '')
      setEditingConcepto(selectedInvoice.conceptoGasto || selectedInvoice.resumenItems || '')
      setImageRotation(selectedInvoice.imageRotation || 0)
      // Campos adicionales del documento
      setEditingRucEmisor(selectedInvoice.rucEmisor || '')
      setEditingRazonSocial(selectedInvoice.razonSocialEmisor || selectedInvoice.vendorName || '')
      setEditingSerieNumero(selectedInvoice.serieNumero || '')
      setEditingFecha(
        selectedInvoice.invoiceDate ? new Date(selectedInvoice.invoiceDate).toISOString().split('T')[0] : ''
      )
      setEditingSubtotal(selectedInvoice.subtotal?.toString() || '')
      setEditingIgv(selectedInvoice.igvMonto?.toString() || '')
      setEditingTotal(selectedInvoice.totalAmount?.toString() || '')
      setEditingTipoDoc(selectedInvoice.documentType || '')
      setShowEditMode(false) // Cerrar modo edición al cambiar de factura
    }
  }, [selectedInvoice])

  // Solicitar permiso de notificaciones para todos los usuarios
  useEffect(() => {
    if (status === 'authenticated' && notificationsSupported) {
      // Solicitar permiso después de 2 segundos para no ser intrusivo
      const timer = setTimeout(() => {
        requestPermission().then((granted) => {
          if (granted) {
          } else {
          }
        })
      }, 2000)
      return () => clearTimeout(timer)
    }
  }, [status, notificationsSupported, requestPermission])

  // Escuchar mensajes del service worker para navegación
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const messageHandler = (event: MessageEvent) => {
        if (event.data && event.data.type === 'NAVIGATE') {
          router.push(event.data.url)
        }
      }

      navigator.serviceWorker.addEventListener('message', messageHandler)

      return () => {
        navigator.serviceWorker.removeEventListener('message', messageHandler)
      }
    }
  }, [router])

  // Auto-seleccionar CAJA_CHICA para usuarios de tiendas cuando se abre el modal de detalle
  useEffect(() => {
    if (showPlanillaDetailModal && selectedPlanilla && session?.user?.role === 'USER_L1_TIENDAS') {
      if (selectedPlanilla.estadoAprobacion === 'APROBADA' && !selectedPlanilla.aplicadaEn) {
        // Auto-seleccionar CAJA_CHICA y cargar cajas chicas disponibles
        setAssignDestinationType('CAJA_CHICA')
        loadAvailableCajasChicas()
      }
    }
  }, [showPlanillaDetailModal, selectedPlanilla, session?.user?.role])

  const handleCapture = async (file: File, nroRendicionValue?: string) => {
    // Crear preview instantáneo
    const previewUrl = URL.createObjectURL(file)
    setUploadPreview(previewUrl)
    setUploadingFile(file)
    setUploading(true)

    try {
      const formData = new FormData()
      formData.append('file', file)
      if (nroRendicionValue) {
        formData.append('nroRendicion', nroRendicionValue)
        // Enviar codLocal para cajas chicas
        const codLocal = getCodLocalFromNroRendicion(nroRendicionValue)
        if (codLocal) {
          formData.append('codLocal', codLocal)
        }
      }
      if (operationType) {
        formData.append('tipoOperacion', operationType)
      }

      const response = await fetch(apiUrl('/api/invoices/upload'), {
        method: 'POST',
        body: formData,
      })

      if (response.ok) {
        // Encolar para revisión de glosa post-OCR
        try {
          const body = await response.clone().json()
          const newId = body?.invoice?.id
          if (newId) setReviewQueue((q) => [...q, newId])
        } catch {
          /* ignore JSON parse errors */
        }

        // Cargar inmediatamente
        await loadInvoices()

        // Activar polling SUPER agresivo por 45 segundos
        setPollingActive(true)

        // Refetch temprano a los 2s para cubrir la ventana antes del 1er tick del polling (5s).
        // Los de 5s/10s se quitaron: ya los cubre el polling activo (evita fetches duplicados).
        setTimeout(() => {
          loadInvoices()
        }, 2000)

        setTimeout(() => {
          setPollingActive(false)
        }, 45000) // 45 segundos de polling garantizado
      } else {
        toast.error(`Error al subir la ${getDocumentTypeName(false, false)}`)
      }
    } catch (error) {
      console.error('Upload error:', error)
      toast.error(`Error al subir la ${getDocumentTypeName(false, false)}`)
    } finally {
      setUploading(false)
      // Limpiar preview después de un segundo
      setTimeout(() => {
        if (previewUrl) URL.revokeObjectURL(previewUrl)
        setUploadPreview(null)
        setUploadingFile(null)
      }, 1000)
    }
  }

  // Función para manejar múltiples capturas
  const handleMultiCapture = async (files: File[]) => {
    setShowCamera(false)

    // Verificar N° de Rendición
    if (!nroRendicion.trim()) {
      const confirmed = confirm('No has ingresado un N° de Rendición.\n\n¿Deseas continuar sin número de rendición?')
      if (!confirmed) return
    }

    // Inicializar progreso
    const initialProgress = files.map((file) => ({
      fileName: file.name,
      status: 'pending' as const,
    }))
    setMultiUploadProgress(initialProgress)
    setShowMultiUploadProgress(true)

    // Subir archivos secuencialmente
    for (let i = 0; i < files.length; i++) {
      const file = files[i]

      // Marcar como "uploading"
      setMultiUploadProgress((prev) =>
        prev.map((item, index) => (index === i ? { ...item, status: 'uploading' } : item))
      )

      try {
        const formData = new FormData()
        formData.append('file', file)
        if (nroRendicion.trim()) {
          formData.append('nroRendicion', nroRendicion.trim())
          // Enviar codLocal para cajas chicas
          const codLocal = getCodLocalFromNroRendicion(nroRendicion.trim())
          if (codLocal) {
            formData.append('codLocal', codLocal)
          }
        }
        if (operationType) {
          formData.append('tipoOperacion', operationType)
        }

        const response = await fetch(apiUrl('/api/invoices/upload'), {
          method: 'POST',
          body: formData,
        })

        if (response.ok) {
          // Encolar para revisión de glosa post-OCR
          try {
            const body = await response.clone().json()
            const newId = body?.invoice?.id
            if (newId) setReviewQueue((q) => [...q, newId])
          } catch {
            /* ignore JSON parse errors */
          }

          // Marcar como exitosa
          setMultiUploadProgress((prev) =>
            prev.map((item, index) => (index === i ? { ...item, status: 'success' } : item))
          )
        } else {
          // Marcar como error
          setMultiUploadProgress((prev) =>
            prev.map((item, index) => (index === i ? { ...item, status: 'error', error: 'Error al subir' } : item))
          )
        }
      } catch (error) {
        // Marcar como error
        setMultiUploadProgress((prev) =>
          prev.map((item, index) => (index === i ? { ...item, status: 'error', error: 'Error de red' } : item))
        )
      }

      // Pequeña pausa entre uploads
      if (i < files.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }

    // Recargar facturas cuando todas terminen
    await loadInvoices()

    // Activar polling después de subir todas
    setPollingActive(true)
    setTimeout(() => {
      setPollingActive(false)
    }, 30000)
  }

  const handleLogout = async () => {
    // Marcar logout intencional ANTES de signOut — sino el useEffect de status='unauthenticated'
    // dispara router.push('/login') y el /login rebota al portal con ?app=cockpit, re-logueando.
    try {
      sessionStorage.setItem('logout_pending', '1')
    } catch (_) {}
    try {
      // signOut sin redirect, después navegamos al portal con ?logout=1
      await signOut({ redirect: false })
    } catch (error) {
      console.error('Error en logout:', error)
    }
    // Logout intencional → ir al portal para que también cierre su sesión y muestre login.
    // Esto previene el loop SSO (sin el flag, /gestiondocumentos/login rebotaría al portal
    // con ?app=cockpit y como portal aún tiene sesión, dispararía el bridge → Cockpit otra vez).
    window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')
  }

  const handleLogoutComplete = async () => {
    try {
      sessionStorage.setItem('logout_pending', '1')
    } catch (_) {}
    try {
      await signOut({ redirect: false })
    } catch (_) {}
    window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')
  }

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || files.length === 0) return

    // Verificar si hay N° de Rendición
    if (!nroRendicion.trim()) {
      const confirmed = confirm('No has ingresado un N° de Rendición.\n\n¿Deseas continuar sin número de rendición?')
      if (!confirmed) {
        event.target.value = ''
        return
      }
    }

    // Subir todos los archivos seleccionados
    const totalFiles = files.length

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      await handleCapture(file, nroRendicion.trim() || undefined)

      // Pequeña pausa entre uploads para no saturar
      if (i < files.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }

    // Reset input para permitir subir el mismo archivo nuevamente
    event.target.value = ''
  }

  const handleXMLFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || files.length === 0) return

    // Verificar si hay N° de Rendición
    if (!nroRendicion.trim()) {
      const confirmed = confirm('No has ingresado un N° de Rendición.\n\n¿Deseas continuar sin número de rendición?')
      if (!confirmed) {
        event.target.value = ''
        return
      }
    }

    // Subir todos los archivos XML seleccionados
    const totalFiles = files.length

    setUploading(true)

    for (let i = 0; i < files.length; i++) {
      const file = files[i]

      try {
        const formData = new FormData()
        formData.append('file', file)
        if (nroRendicion.trim()) {
          formData.append('nroRendicion', nroRendicion.trim())
          // Enviar codLocal para cajas chicas
          const codLocal = getCodLocalFromNroRendicion(nroRendicion.trim())
          if (codLocal) {
            formData.append('codLocal', codLocal)
          }
        }
        if (operationType) {
          formData.append('tipoOperacion', operationType)
        }

        const response = await fetch(apiUrl('/api/invoices/upload-xml'), {
          method: 'POST',
          body: formData,
        })

        if (response.ok) {
          const data = await response.json()
        } else {
          const error = await response.json()
          console.error('❌ Error procesando XML:', error)
          toast.error(`Error procesando ${file.name}: ${error.error || 'Error desconocido'}`)
        }
      } catch (error) {
        console.error('❌ Error subiendo XML:', error)
        toast.error(`Error subiendo ${file.name}`)
      }

      // Pequeña pausa entre uploads para no saturar
      if (i < files.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }

    // Recargar facturas después de procesar todos los XMLs
    await loadInvoices()
    setUploading(false)

    // Activar polling
    setPollingActive(true)
    setTimeout(() => {
      setPollingActive(false)
    }, 10000)

    // Reset input para permitir subir el mismo archivo nuevamente
    event.target.value = ''
  }

  // Función para guardar cambios en la factura (todos los campos editables)
  const handleSaveInvoice = async () => {
    if (!selectedInvoice) return

    setSavingInvoice(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices/${selectedInvoice.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Campos de gestión
          observacion: editingObservacion,
          conceptoGasto: editingConcepto,
          imageRotation,
          // Campos del documento
          rucEmisor: editingRucEmisor || null,
          razonSocialEmisor: editingRazonSocial || null,
          serieNumero: editingSerieNumero || null,
          invoiceDate: editingFecha || null,
          documentType: editingTipoDoc || null,
          // Campos de montos
          subtotal: editingSubtotal ? parseFloat(editingSubtotal) : null,
          igvMonto: editingIgv ? parseFloat(editingIgv) : null,
          totalAmount: editingTotal ? parseFloat(editingTotal) : null,
        }),
      })

      const result = await response.json()

      if (response.ok) {
        const syncMsg = result.sqlServerSynced ? ' y sincronizado con SQL Server' : ''
        toast.success(`Cambios guardados correctamente${syncMsg}`)
        await loadInvoices()
        // Actualizar el invoice seleccionado con los nuevos datos
        if (result.invoice) {
          setSelectedInvoice(result.invoice)
        }
      } else {
        toast.error(`Error: ${result.error || 'No se pudo guardar'}`)
      }
    } catch (error) {
      toast.error(`Error: ${error instanceof Error ? error.message : 'Error desconocido'}`)
    } finally {
      setSavingInvoice(false)
    }
  }

  // Función para asignar factura a rendición o caja chica
  const handleAssignInvoiceTo = async () => {
    if (!selectedInvoice || !assignToType || !assignToNumber) {
      toast.warning('Por favor complete todos los campos')
      return
    }

    setSavingInvoice(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices/${selectedInvoice.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoOperacion: assignToType,
          nroRendicion: assignToNumber,
        }),
      })

      if (response.ok) {
        toast.success(
          `Factura asignada a ${assignToType === 'RENDICION' ? 'Rendición' : 'Caja Chica'} ${assignToNumber}`
        )
        setShowAssignToModal(false)
        setAssignToType('')
        setAssignToNumber('')
        await loadInvoices()
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error || 'No se pudo asignar'}`)
      }
    } catch (error) {
      toast.error(`Error: ${error instanceof Error ? error.message : 'Error desconocido'}`)
    } finally {
      setSavingInvoice(false)
    }
  }

  // Función para rotar imagen
  const handleRotateImage = (direction: 'left' | 'right') => {
    setImageRotation((prev) => {
      const newRotation = direction === 'right' ? (prev + 90) % 360 : (prev - 90 + 360) % 360
      return newRotation
    })
  }

  const handleDelete = async (id: string) => {
    if (!confirm(`¿Estás seguro de eliminar esta ${getDocumentTypeName(false, false)}?`)) return

    setDeleting(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices?id=${id}`), {
        method: 'DELETE',
      })

      if (response.ok) {
        await loadInvoices()
        setSelectedInvoice(null)
      } else {
        toast.error(`Error al eliminar la ${getDocumentTypeName(false, false)}`)
      }
    } catch (error) {
      console.error('Delete error:', error)
      toast.error(`Error al eliminar la ${getDocumentTypeName(false, false)}`)
    } finally {
      setDeleting(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    if (!confirm(`¿Estás seguro de eliminar ${selectedIds.length} ${getDocumentTypeName(true, false)}?`)) return

    setDeleting(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices?ids=${selectedIds.join(',')}`), {
        method: 'DELETE',
      })

      if (response.ok) {
        setSelectedIds([])
        setSelectionMode(false)
        await loadInvoices()
      } else {
        toast.error(`Error al eliminar las ${getDocumentTypeName(true, false)}`)
      }
    } catch (error) {
      console.error('Bulk delete error:', error)
      toast.error(`Error al eliminar las ${getDocumentTypeName(true, false)}`)
    } finally {
      setDeleting(false)
    }
  }

  const handleAssignNumber = async () => {
    if (!invoiceToAssign || !newNumber) return

    setAssigningNumber(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices/${invoiceToAssign.id}/assign-number`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nroRendicion: newNumber }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success(`Número asignado exitosamente\n\n${data.message}`)
        setShowAssignNumberModal(false)
        setInvoiceToAssign(null)
        setNewNumber('')
        await loadInvoices()
      } else {
        toast.error(`Error: ${data.error}`)
      }
    } catch (error) {
      console.error('Assign number error:', error)
      toast.error('Error al asignar número')
    } finally {
      setAssigningNumber(false)
    }
  }

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
  }

  // Sanitizar valores CSV para prevenir formula injection
  const csvSafe = (val: unknown): string => {
    const s = String(val ?? '')
    if (s.length > 0 && ['+', '-', '=', '@', '\t', '\r'].includes(s[0])) {
      return `'${s}`
    }
    return s
  }

  const exportToCSV = () => {
    // Preparar datos para CSV
    const csvRows: string[] = []

    // Header
    csvRows.push(
      [
        'ID',
        'Fecha',
        'Estado',
        'RUC Emisor',
        'Razón Social Emisor',
        'Serie-Número',
        'Tipo Documento',
        'Cantidad Items',
        'Item #',
        'Cantidad',
        'Descripción Producto',
        'Código Producto',
        'Precio Unitario',
        'Total Item',
        `Subtotal ${getDocumentTypeName()}`,
        'IGV',
        `Total ${getDocumentTypeName()}`,
        'Moneda',
        'SUNAT Verificado',
        'Estado SUNAT',
      ].join(',')
    )

    // Datos
    filteredInvoices.forEach((invoice) => {
      const items = invoice.ocrData?.rawData?.items || []

      if (items.length === 0) {
        // Si no hay items, agregar una fila con datos generales
        csvRows.push(
          [
            csvSafe(invoice.id),
            new Date(invoice.createdAt).toLocaleDateString('es-PE'),
            csvSafe(invoice.status),
            csvSafe(invoice.rucEmisor ?? ''),
            `"${csvSafe(invoice.razonSocialEmisor || invoice.vendorName || '').replace(/"/g, '""')}"`,
            csvSafe(invoice.serieNumero || invoice.invoiceNumber || ''),
            csvSafe(invoice.documentType ?? ''),
            '0',
            '',
            '',
            '',
            '',
            '',
            '',
            invoice.subtotal != null ? Number(invoice.subtotal).toFixed(2) : '',
            invoice.igvMonto != null ? Number(invoice.igvMonto).toFixed(2) : '',
            invoice.totalAmount != null ? Number(invoice.totalAmount).toFixed(2) : '',
            invoice.currency || 'PEN',
            invoice.sunatVerified === true ? 'SI' : invoice.sunatVerified === false ? 'NO' : 'PENDIENTE',
            invoice.sunatEstadoCp === '1'
              ? 'VÁLIDO'
              : invoice.sunatEstadoCp === '0'
                ? 'NO EXISTE'
                : invoice.sunatEstadoCp === '2'
                  ? 'ANULADO'
                  : '',
          ].join(',')
        )
      } else {
        // Una fila por cada item
        items.forEach((item: Record<string, unknown>, idx: number) => {
          csvRows.push(
            [
              csvSafe(invoice.id),
              new Date(invoice.createdAt).toLocaleDateString('es-PE'),
              csvSafe(invoice.status),
              csvSafe(invoice.rucEmisor ?? ''),
              `"${csvSafe(invoice.razonSocialEmisor || invoice.vendorName || '').replace(/"/g, '""')}"`,
              csvSafe(invoice.serieNumero || invoice.invoiceNumber || ''),
              csvSafe(invoice.documentType ?? ''),
              items.length.toString(),
              (idx + 1).toString(),
              csvSafe(item.cantidad ?? ''),
              `"${csvSafe(item.descripcion ?? '').replace(/"/g, '""')}"`,
              csvSafe(item.codigoProducto ?? ''),
              csvSafe(item.precioVentaUnitario ?? item.valorUnitario ?? ''),
              csvSafe(item.totalItem ?? item.valorVenta ?? ''),
              invoice.subtotal != null ? Number(invoice.subtotal).toFixed(2) : '',
              invoice.igvMonto != null ? Number(invoice.igvMonto).toFixed(2) : '',
              invoice.totalAmount != null ? Number(invoice.totalAmount).toFixed(2) : '',
              invoice.currency || 'PEN',
              invoice.sunatVerified === true ? 'SI' : invoice.sunatVerified === false ? 'NO' : 'PENDIENTE',
              invoice.sunatEstadoCp === '1'
                ? 'VÁLIDO'
                : invoice.sunatEstadoCp === '0'
                  ? 'NO EXISTE'
                  : invoice.sunatEstadoCp === '2'
                    ? 'ANULADO'
                    : '',
            ].join(',')
          )
        })
      }
    })

    // Crear archivo CSV y descargarlo
    const csvContent = csvRows.join('\n')
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `facturas_${new Date().toISOString().split('T')[0]}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // === useCallback para funciones pasadas como props a componentes memoizados ===
  // IMPORTANTE: Deben estar ANTES de los early returns para cumplir las reglas de hooks

  // GastosTable: onSelectGasto - abre detalle de gasto reparable inline
  const handleSelectGasto = useCallback(
    (gasto: GastoReparable) => {
      setSelectedPlanilla(gasto as unknown as Planilla)
      setSelectedPlanillaType('GASTO_REPARABLE')
      setShowPlanillaDetailModal(true)
    },
    [setSelectedPlanilla, setSelectedPlanillaType, setShowPlanillaDetailModal]
  )

  // PlanillasTable + PlanillaCards: onViewDetail - fetch y abre detalle de planilla movilidad
  const handleViewPlanillaDetail = useCallback(
    async (planilla: Planilla) => {
      try {
        const response = await fetch(apiUrl(`/api/planillas-movilidad/${planilla.id}`))
        const data = await response.json()
        if (data.success) {
          setSelectedPlanilla(data.planilla)
          setSelectedPlanillaType('MOVILIDAD')
          setShowPlanillaDetailModal(true)
        }
      } catch (error) {
        console.error('Error cargando planilla:', error)
      }
    },
    [setSelectedPlanilla, setSelectedPlanillaType, setShowPlanillaDetailModal]
  )

  // GastoCards: onViewDetail - fetch y abre detalle de gasto reparable
  const handleViewGastoDetail = useCallback(
    async (gasto: GastoReparable) => {
      try {
        const response = await fetch(apiUrl(`/api/gastos-reparables/${gasto.id}`))
        const data = await response.json()
        if (data.success) {
          setSelectedPlanilla(data.planilla)
          setSelectedPlanillaType('GASTO_REPARABLE')
          setShowPlanillaDetailModal(true)
        }
      } catch (error) {
        console.error('Error cargando gasto reparable:', error)
      }
    },
    [setSelectedPlanilla, setSelectedPlanillaType, setShowPlanillaDetailModal]
  )

  // PlanillasTable: onAprobar
  const handleAprobarPlanilla = useCallback(
    async (planillaId: string) => {
      if (confirm('¿Esta seguro de aprobar esta planilla?')) {
        try {
          const response = await fetch(apiUrl(`/api/planillas-movilidad/${planillaId}/aprobar`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accion: 'APROBAR', comentarios: null }),
          })
          const data = await response.json()
          if (data.success) {
            toast.success('Planilla aprobada correctamente')
            loadPlanillas()
          } else {
            toast.error('Error: ' + data.error)
          }
        } catch (error) {
          console.error('Error aprobando planilla:', error)
          toast.error('Error al aprobar planilla')
        }
      }
    },
    [loadPlanillas]
  )

  // PlanillasTable: onRechazar
  const handleRechazarPlanilla = useCallback(
    async (planillaId: string, comentarios: string) => {
      if (confirm('¿Esta seguro de rechazar esta planilla?')) {
        try {
          const response = await fetch(apiUrl(`/api/planillas-movilidad/${planillaId}/aprobar`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accion: 'RECHAZAR', comentarios }),
          })
          const data = await response.json()
          if (data.success) {
            toast.success('Planilla rechazada correctamente')
            loadPlanillas()
          } else {
            toast.error('Error: ' + data.error)
          }
        } catch (error) {
          console.error('Error rechazando planilla:', error)
          toast.error('Error al rechazar planilla')
        }
      }
    },
    [loadPlanillas]
  )

  // PlanillasTable: onPrint
  const handlePrintPlanilla = useCallback((planillaId: string) => {
    window.open(apiUrl(`/planillas-movilidad/${planillaId}/print`), '_blank')
  }, [])

  // InvoicesTable: onSelectAll
  const handleSelectAllInvoices = useCallback(
    (checked: boolean) => {
      if (checked) {
        setSelectedIds(filteredInvoices.map((inv) => inv.id))
      } else {
        setSelectedIds([])
      }
    },
    [filteredInvoices, setSelectedIds]
  )

  // InvoicesTable + InvoiceCards: onAssignNumber
  const handleAssignNumberOpen = useCallback(
    (invoice: Invoice) => {
      setInvoiceToAssign(invoice)
      setShowAssignNumberModal(true)
    },
    [setInvoiceToAssign, setShowAssignNumberModal]
  )

  // GastoCards: onBulkAssign
  const handleOpenBulkAssignGastos = useCallback(() => {
    setShowBulkAssignGastosModal(true)
  }, [setShowBulkAssignGastosModal])

  // Netos por NDC: para cada factura, cuánto le restan las notas de crédito aplicadas + total neto.
  // Solo cálculo de vista; el ERP descuenta por su lado al reconocer la NDC en el debe.
  // DEBE quedar ANTES de cualquier return temprano (status==='loading' / !session): es un hook
  // y React exige el mismo orden de hooks en cada render. Si baja de los returns → React #310
  // ("Rendered more hooks than during the previous render") y la pantalla de inicio crashea. NO mover.
  const ndcNet = useMemo(() => computeNetForInvoices(filteredInvoices), [filteredInvoices])

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-indigo-600 to-purple-600 rounded-2xl mb-4">
            <svg className="animate-spin h-8 w-8 text-white" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
          </div>
          <p className="text-gray-600 font-medium">Cargando...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return null
  }

  // Diseño limpio y profesional - sin animaciones infantiles
  const getThemeColors = () => {
    // Siempre usa el mismo tema limpio, independiente de la hora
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

  const theme = getThemeColors()

  // El botón "Aplicar NDC" aparece en Rendición / Caja Chica con una operación seleccionada.
  const canApplyNdc = (operationType === 'RENDICION' || operationType === 'CAJA_CHICA') && !!nroRendicion.trim()

  return (
    <div className={`min-h-screen relative ${theme.bg}`}>
      <DashboardHeader
        session={session}
        operationType={operationType}
        pendingPlanillasCount={pendingPlanillasCount}
        userPlanillasCount={userPlanillasCount}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        setUserPlanillas={setUserPlanillas}
        setUserPlanillasCount={setUserPlanillasCount}
        setShowUserPlanillasModal={setShowUserPlanillasModal}
        onLogout={handleLogout}
      />

      {/* Main content */}
      <main className="max-w-[1920px] mx-auto px-3 md:px-4 lg:px-6 py-3 md:py-6 pb-24 md:pb-6">
        {/* N° Rendición - Compacto para móviles - Ocultar para PLANILLA_MOVILIDAD */}
        {operationType !== 'PLANILLA_MOVILIDAD' && operationType !== 'GASTO_REPARABLE' && (
          <SlideUp delay={0.3}>
            <div className="bg-gradient-to-r from-yellow-50 to-orange-50 border-2 border-yellow-300 rounded-xl md:rounded-2xl p-3 md:p-4 mb-4 md:mb-6 shadow-lg">
              <div className="flex items-center gap-2 md:gap-4">
                <div className="w-10 h-10 md:w-12 md:h-12 bg-gradient-to-br from-yellow-500 to-orange-500 rounded-lg md:rounded-xl flex items-center justify-center flex-shrink-0">
                  <svg
                    className="w-5 h-5 md:w-7 md:h-7 text-white"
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
                <div className="flex-1 min-w-0">
                  <label htmlFor="nroRendicionGlobal" className="block text-xs md:text-sm font-bold text-gray-900 mb-1">
                    {operationType === 'RENDICION' ? (
                      <>
                        <ClipboardList className="w-4 h-4 inline mr-1" />
                        N° de Rendición
                      </>
                    ) : operationType === 'CAJA_CHICA' ? (
                      <>
                        <Wallet className="w-4 h-4 inline mr-1" />
                        N° de Caja Chica
                      </>
                    ) : (
                      <>
                        <Car className="w-4 h-4 inline mr-1" />
                        Planilla Movilidad
                      </>
                    )}{' '}
                    {loadingRendiciones && <span className="text-gray-500 text-xs">(Cargando...)</span>}
                  </label>
                  <select
                    id="nroRendicionGlobal"
                    value={nroRendicion}
                    onChange={(e) => setNroRendicion(e.target.value)}
                    className="w-full px-3 py-2 md:px-4 md:py-3 border-2 border-yellow-400 rounded-lg md:rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 text-sm md:text-base text-gray-900 font-semibold bg-white"
                    disabled={loadingRendiciones}
                  >
                    <option value="">Ver todos los documentos ({filteredInvoices.length})</option>
                    {filteredRendiciones.map((rend) => {
                      const docCount = rendicionDocumentCounts[String(rend.NroRend)] || 0
                      const estadoLabel = rend.CodEstado === '00' ? 'Abierta' : 'Cerrada'
                      return (
                        <option key={rend.NroRend} value={rend.NroRend}>
                          {operationType === 'RENDICION'
                            ? `${estadoLabel} - Rendición N° ${rend.NroRend}${rend.CodUserAsg ? ` (${rend.CodUserAsg})` : ''} - ${docCount} docs`
                            : `${estadoLabel} - ${rend.CodLocal || '-'} - ${rend.NroRend} - ${rend.DesEmpresa || 'Sin empresa'} (${docCount} docs)`}
                        </option>
                      )
                    })}
                  </select>
                  <p className="text-xs text-gray-600 mt-1 hidden md:block">
                    {filteredRendiciones.length === 0 && !loadingRendiciones ? (
                      <span className="text-orange-600">
                        No hay {operationType === 'RENDICION' ? 'rendiciones' : 'cajas chicas'}{' '}
                        {estadoCierre === 'abiertas'
                          ? 'abiertas (00)'
                          : estadoCierre === 'cerradas'
                            ? 'cerradas (01)'
                            : ''}{' '}
                        en SQL Server
                      </span>
                    ) : nroRendicion ? (
                      <span>
                        Mostrando documentos de {operationType === 'RENDICION' ? 'Rendición' : 'Caja Chica'} N°{' '}
                        {nroRendicion}
                      </span>
                    ) : (
                      <span>
                        {filteredRendiciones.length}{' '}
                        {estadoCierre === 'abiertas'
                          ? 'abiertas'
                          : estadoCierre === 'cerradas'
                            ? 'cerradas'
                            : 'disponibles'}{' '}
                        - Selecciona para filtrar
                      </span>
                    )}
                  </p>
                </div>
                {/* Acción: Aplicar NDC (nota de crédito) — solo con rendición/caja seleccionada */}
                {canApplyNdc && (
                  <button
                    type="button"
                    onClick={() => setShowApplyNdcModal(true)}
                    title={`Aplica una nota de crédito a una factura de esta ${operationType === 'RENDICION' ? 'rendición' : 'caja chica'}`}
                    className="flex-shrink-0 inline-flex items-center gap-1.5 md:gap-2 px-3 md:px-4 py-2 md:py-2.5 rounded-lg md:rounded-xl bg-white border-2 border-rose-300 text-rose-700 text-xs md:text-sm font-bold shadow-sm hover:bg-rose-50 hover:border-rose-400 active:scale-[0.98] transition-all"
                  >
                    <ReceiptText className="w-4 h-4 md:w-5 md:h-5" />
                    <span className="hidden sm:inline">Aplicar NDC</span>
                  </button>
                )}
              </div>
            </div>
          </SlideUp>
        )}

        {/* Stats - Solo texto compacto */}
        <ScaleIn delay={0.5}>
          <div className="flex items-center gap-4 mb-3 px-1 text-sm">
            <span className="flex items-center gap-1.5 text-green-700 font-semibold">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              {completedCount}
            </span>
            <span className="flex items-center gap-1.5 text-orange-600 font-semibold">
              <svg className="w-4 h-4 animate-spin-slow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              {processingCount}
            </span>
          </div>
        </ScaleIn>

        <FilterBar
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          filter={filter}
          setFilter={setFilter}
          selectionMode={selectionMode}
          setSelectionMode={setSelectionMode}
          setSelectedIds={setSelectedIds}
          userFilter={userFilter}
          setUserFilter={setUserFilter}
          users={users}
          userDocumentCountsById={userDocumentCountsById}
          invoicesLength={invoices.length}
          session={session}
          operationType={operationType}
          estadoCierre={estadoCierre}
          setEstadoCierre={setEstadoCierre}
          showSaldosPanel={showSaldosPanel}
          setShowSaldosPanel={setShowSaldosPanel}
          modoTrabajo={modoTrabajo}
          setModoTrabajo={setModoTrabajo}
          filtroUsuarioRend={filtroUsuarioRend}
          setFiltroUsuarioRend={setFiltroUsuarioRend}
          rendiciones={rendiciones}
        />

        {/* Bulk Actions - Compacto */}
        {selectionMode && selectedIds.length > 0 && (
          <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
            <span className="text-xs font-semibold text-red-700">
              {selectedIds.length} seleccionada{selectedIds.length !== 1 ? 's' : ''}
            </span>
            <button
              onClick={handleBulkDelete}
              disabled={deleting}
              className="px-3 py-1.5 bg-gradient-to-r from-red-600 to-pink-600 text-white rounded-lg text-xs font-semibold hover:from-red-700 hover:to-pink-700 disabled:opacity-50 transition-all"
            >
              {deleting ? (
                'Eliminando...'
              ) : (
                <>
                  <Trash2 className="w-4 h-4 inline mr-1" />
                  Eliminar
                </>
              )}
            </button>
          </div>
        )}

        {/* Panel de Tiendas */}
        {showSaldosPanel && operationType === 'CAJA_CHICA' && (
          <SaldosPanel
            saldos={saldos}
            loadingSaldos={loadingSaldos}
            rendiciones={rendiciones}
            saldosFiltroCajaChica={saldosFiltroCajaChica}
            saldosFiltroTienda={saldosFiltroTienda}
            saldosFiltroSede={saldosFiltroSede}
            saldosSortColumn={saldosSortColumn}
            saldosSortDirection={saldosSortDirection}
            userRole={session?.user?.role || ''}
            onLoadSaldos={loadSaldos}
            onSetFiltroCajaChica={setSaldosFiltroCajaChica}
            onSetFiltroTienda={setSaldosFiltroTienda}
            onSetFiltroSede={setSaldosFiltroSede}
            onSetSortColumn={setSaldosSortColumn}
            onSetSortDirection={setSaldosSortDirection}
            onLoadDocumentosTienda={loadDocumentosTienda}
          />
        )}

        {/* Invoices list */}
        <div>
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm md:text-lg font-bold text-gray-900 flex items-center gap-1.5 min-w-0">
              <svg
                className="w-4 h-4 md:w-5 md:h-5 text-indigo-600 flex-shrink-0"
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
              <span className="truncate hidden sm:inline">
                {filter === 'all'
                  ? `Todas las ${getDocumentTypeName(true)}`
                  : filter === 'completed'
                    ? `${getDocumentTypeName(true)} Completadas`
                    : filter === 'processing'
                      ? `${getDocumentTypeName(true)} en Procesamiento`
                      : `${getDocumentTypeName(true)} con Error`}
              </span>
              <span className="sm:hidden truncate">{getDocumentTypeName(true)}</span>
              <span className="text-xs md:text-sm text-gray-500 flex-shrink-0">
                (
                {operationType === 'PLANILLA_MOVILIDAD'
                  ? filteredPlanillas.length
                  : operationType === 'GASTO_REPARABLE'
                    ? filteredGastosReparables.length
                    : filteredInvoices.length}
                )
              </span>
            </h2>

            {/* View Mode Toggle & Export */}
            <div className="flex gap-1 md:gap-2 items-center flex-shrink-0">
              {/* Export Button */}
              {viewMode === 'table' && filteredInvoices.length > 0 && (
                <button
                  onClick={exportToCSV}
                  className="hidden md:flex px-4 py-2 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl font-semibold hover:from-green-700 hover:to-emerald-700 transition-all shadow-lg items-center gap-2"
                  title="Exportar a CSV/Excel"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  Exportar CSV
                </button>
              )}

              {/* View Toggle - Compacto en móvil */}
              <div className="flex gap-1 bg-white rounded-lg md:rounded-xl border border-gray-200 md:border-2 p-0.5 md:p-1">
                <button
                  onClick={() => setViewMode('cards')}
                  className={`px-2 md:px-4 py-1.5 md:py-2 rounded-md md:rounded-lg text-xs md:text-base font-semibold transition-all flex items-center gap-1 md:gap-2 ${
                    viewMode === 'cards'
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
                    />
                  </svg>
                  <span className="hidden sm:inline">Tarjetas</span>
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={`px-2 md:px-4 py-1.5 md:py-2 rounded-md md:rounded-lg text-xs md:text-base font-semibold transition-all flex items-center gap-1 md:gap-2 ${
                    viewMode === 'table'
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                    />
                  </svg>
                  <span className="hidden sm:inline">Tabla</span>
                </button>
              </div>

              {/* Column Selector - Solo visible en vista de tarjetas y en pantallas grandes */}
              {viewMode === 'cards' && (
                <div className="hidden lg:flex gap-1 bg-white rounded-xl border-2 border-gray-200 p-1">
                  {[4, 5, 6].map((cols) => (
                    <button
                      key={cols}
                      onClick={() => setColumnCount(cols as 4 | 5 | 6)}
                      className={`px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                        columnCount === cols
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                      title={`${cols} columnas`}
                    >
                      {cols}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {(
            operationType === 'PLANILLA_MOVILIDAD'
              ? filteredPlanillas.length === 0
              : operationType === 'GASTO_REPARABLE'
                ? filteredGastosReparables.length === 0
                : filteredInvoices.length === 0
          ) ? (
            <div
              className={`${theme.card} backdrop-blur-sm rounded-3xl p-12 text-center border ${theme.cardBorder} shadow-sm`}
            >
              <div className="w-20 h-20 bg-gradient-to-br from-indigo-100 to-purple-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
              </div>
              <p className={`${theme.textSecondary} font-semibold mb-2`}>
                {nroRendicion
                  ? `No hay documentos en ${operationType === 'RENDICION' ? 'Rendición' : 'Caja Chica'} N° ${nroRendicion}`
                  : `No hay ${getDocumentTypeName(true, false)} que mostrar`}
              </p>
              <p className={`text-sm ${theme.textMuted}`}>
                {nroRendicion
                  ? 'Esta caja/rendición no tiene documentos asignados aún'
                  : searchQuery
                    ? 'Intenta con otra búsqueda'
                    : `Crea tu primera ${getDocumentTypeName(false, false)} para empezar`}
              </p>
            </div>
          ) : viewMode === 'table' ? (
            operationType === 'GASTO_REPARABLE' ? (
              /* TABLE VIEW - GASTOS REPARABLES */
              <GastosTable gastosReparables={filteredGastosReparables} onSelectGasto={handleSelectGasto} />
            ) : operationType === 'PLANILLA_MOVILIDAD' ? (
              /* TABLE VIEW - PLANILLAS DE MOVILIDAD */
              <PlanillasTable
                planillas={sortedFilteredPlanillas}
                sortColumn={sortColumn}
                sortDirection={sortDirection}
                userRole={session?.user?.role || ''}
                theme={theme}
                onSort={handleSort}
                onViewDetail={handleViewPlanillaDetail}
                onAprobar={handleAprobarPlanilla}
                onRechazar={handleRechazarPlanilla}
                onPrint={handlePrintPlanilla}
              />
            ) : (
              /* TABLE VIEW - FACTURAS/RENDICIONES/CAJAS CHICAS */
              <InvoicesTable
                invoices={filteredInvoices}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                rendiciones={rendiciones}
                userRole={session?.user?.role || ''}
                theme={theme}
                ndcNet={ndcNet}
                showNetTotal={!!nroRendicion}
                onToggleSelection={toggleSelection}
                onSelectAll={handleSelectAllInvoices}
                onSelectInvoice={setSelectedInvoice}
                onDelete={handleDelete}
                onAssignNumber={handleAssignNumberOpen}
                getDocumentTypeName={getDocumentTypeName}
                getRendicionStatus={getRendicionStatus}
              />
            )
          ) : operationType === 'GASTO_REPARABLE' ? (
            /* CARDS VIEW - GASTOS REPARABLES */
            <GastoCards
              gastos={filteredGastosReparables}
              selectedIds={selectedGastosIds}
              columnCount={columnCount}
              theme={theme}
              onToggleSelection={toggleSelectGasto}
              onSelectAllToggle={toggleSelectAllGastos}
              onViewDetail={handleViewGastoDetail}
              onBulkDelete={handleBulkDeleteGastos}
              onBulkAssign={handleOpenBulkAssignGastos}
              bulkProcessing={bulkProcessingGastos}
            />
          ) : operationType === 'PLANILLA_MOVILIDAD' ? (
            /* CARDS VIEW - PLANILLAS DE MOVILIDAD */
            <PlanillaCards
              planillas={filteredPlanillas}
              columnCount={columnCount}
              theme={theme}
              onViewDetail={handleViewPlanillaDetail}
            />
          ) : (
            /* CARDS VIEW - FACTURAS/RENDICIONES/CAJAS CHICAS */
            <InvoiceCards
              invoices={filteredInvoices}
              selectionMode={selectionMode}
              selectedIds={selectedIds}
              columnCount={columnCount}
              theme={theme}
              ndcNet={ndcNet}
              onToggleSelection={toggleSelection}
              onSelectInvoice={setSelectedInvoice}
              onAssignNumber={handleAssignNumberOpen}
              getRendicionStatus={getRendicionStatus}
            />
          )}
        </div>
      </main>

      {/* Floating Action Buttons - Solo en vista de tarjetas */}
      {viewMode === 'cards' && (
        <div className="fixed bottom-6 left-0 right-0 px-4 z-30 md:bottom-8">
          <div className="max-w-[1920px] mx-auto flex gap-2 md:gap-3">
            <button
              onClick={() => {
                if (operationType === 'PLANILLA_MOVILIDAD') {
                  setShowMovilidadForm(true)
                } else if (operationType === 'GASTO_REPARABLE') {
                  setShowGastoReparableForm(true)
                } else {
                  setShowCamera(true)
                }
              }}
              disabled={uploading}
              className={`flex-1 ${operationType === 'PLANILLA_MOVILIDAD' ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700' : operationType === 'GASTO_REPARABLE' ? 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700' : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'} text-white py-3 md:py-4 rounded-xl md:rounded-2xl text-sm md:text-base font-semibold disabled:opacity-50 shadow-2xl flex items-center justify-center gap-1 md:gap-2 transform hover:scale-[1.02] active:scale-[0.98] transition-all`}
            >
              {operationType === 'PLANILLA_MOVILIDAD' ? (
                <>
                  <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"
                    />
                  </svg>
                  <span className="hidden sm:inline">Nueva Planilla</span>
                </>
              ) : operationType === 'GASTO_REPARABLE' ? (
                <>
                  <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                    />
                  </svg>
                  <span className="hidden sm:inline">Nuevo Gasto</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                  <span className="hidden sm:inline">{uploading ? 'Procesando...' : 'Foto'}</span>
                </>
              )}
            </button>

            <label className="flex-1 bg-gradient-to-r from-green-600 to-emerald-600 text-white py-3 md:py-4 rounded-xl md:rounded-2xl text-sm md:text-base font-semibold hover:from-green-700 hover:to-emerald-700 disabled:opacity-50 shadow-2xl flex items-center justify-center gap-1 md:gap-2 cursor-pointer transform hover:scale-[1.02] active:scale-[0.98] transition-all">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileSelect}
                disabled={uploading}
                className="hidden"
              />
              <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <span className="hidden sm:inline">Imagen</span>
            </label>

            {/* TEMPORALMENTE DESHABILITADO - Botón XML */}
            {/* <label className="flex-1 bg-gradient-to-r from-orange-600 to-red-600 text-white py-3 md:py-4 rounded-xl md:rounded-2xl text-sm md:text-base font-semibold hover:from-orange-700 hover:to-red-700 disabled:opacity-50 shadow-2xl flex items-center justify-center gap-1 md:gap-2 cursor-pointer transform hover:scale-[1.02] active:scale-[0.98] transition-all">
              <input
                type="file"
                accept=".xml"
                multiple
                onChange={handleXMLFileSelect}
                disabled={uploading}
                className="hidden"
              />
              <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span className="hidden sm:inline">XML</span>
            </label> */}
          </div>
        </div>
      )}

      {/* Camera modal - Condicional móvil/desktop */}
      {showCamera &&
        (isMobile ? (
          <MobileCameraCapture onCapture={handleMultiCapture} onCancel={() => setShowCamera(false)} />
        ) : (
          <CameraCapture onCapture={handleMultiCapture} onCancel={() => setShowCamera(false)} />
        ))}

      {/* Multi Upload Progress */}
      {showMultiUploadProgress && (
        <MultiUploadProgress
          files={multiUploadProgress}
          currentIndex={multiUploadProgress.findIndex((f) => f.status === 'uploading')}
          onClose={() => setShowMultiUploadProgress(false)}
        />
      )}

      {/* Revisión post-OCR (glosa) — toma el primer invoice del queue */}
      {reviewQueue.length > 0 && !showMultiUploadProgress && (
        <InvoiceReviewModal
          key={reviewQueue[0]}
          invoiceId={reviewQueue[0]}
          remainingCount={Math.max(0, reviewQueue.length - 1)}
          onClose={(saved) => {
            setReviewQueue((q) => q.slice(1))
            if (saved) {
              loadInvoices()
            }
          }}
        />
      )}

      {/* Aplicar NDC (nota de crédito) */}
      {showApplyNdcModal && (operationType === 'RENDICION' || operationType === 'CAJA_CHICA') && (
        <ApplyCreditNoteModal
          open={showApplyNdcModal}
          nroRendicion={nroRendicion}
          operationType={operationType}
          codLocal={getCodLocalFromNroRendicion(nroRendicion) || undefined}
          onClose={() => setShowApplyNdcModal(false)}
          onApplied={() => {
            loadInvoices()
            setPollingActive(true)
            setTimeout(() => setPollingActive(false), 45000)
          }}
        />
      )}

      {/* Logout Animation */}
      {showLogoutAnimation && <LogoutAnimation onComplete={handleLogoutComplete} />}

      {/* Movilidad Form */}
      {showMovilidadForm && operationType === 'PLANILLA_MOVILIDAD' && (
        <MovilidadForm
          onCancel={() => setShowMovilidadForm(false)}
          onSuccess={() => {
            setShowMovilidadForm(false)
            loadPlanillas() // Actualizar lista de planillas inmediatamente
          }}
        />
      )}

      {/* Gasto Reparable Form */}
      {showGastoReparableForm && operationType === 'GASTO_REPARABLE' && (
        <GastoReparableForm
          onCancel={() => setShowGastoReparableForm(false)}
          onSuccess={() => {
            setShowGastoReparableForm(false)
            loadGastosReparables() // Actualizar lista
          }}
        />
      )}

      {/* Modal de Asignación en Bloque de Gastos Reparables */}
      {showBulkAssignGastosModal && (
        <BulkAssignGastosModal
          selectedCount={selectedGastosIds.size}
          assignDestinationType={assignDestinationType}
          assignRendicionNumber={assignRendicionNumber}
          assignCajaChicaNumber={assignCajaChicaNumber}
          bulkProcessingGastos={bulkProcessingGastos}
          onClose={() => setShowBulkAssignGastosModal(false)}
          onSetAssignDestinationType={setAssignDestinationType}
          onSetAssignRendicionNumber={setAssignRendicionNumber}
          onSetAssignCajaChicaNumber={setAssignCajaChicaNumber}
          onAssign={handleBulkAssignGastos}
        />
      )}

      {/* User Planillas Modal */}
      {showUserPlanillasModal && (
        <UserPlanillasModal userPlanillas={userPlanillas} onClose={() => setShowUserPlanillasModal(false)} />
      )}

      {/* Assign Number Modal */}
      {showAssignNumberModal && invoiceToAssign && (
        <AssignNumberModal
          invoiceToAssign={invoiceToAssign}
          newNumber={newNumber}
          assigningNumber={assigningNumber}
          rendiciones={rendiciones}
          documentTypeName={getDocumentTypeName()}
          onClose={() => {
            setShowAssignNumberModal(false)
            setInvoiceToAssign(null)
            setNewNumber('')
          }}
          onSetNewNumber={setNewNumber}
          onAssign={handleAssignNumber}
        />
      )}

      {/* Modal de Detalles de Planilla */}
      {showPlanillaDetailModal && selectedPlanilla && (
        <PlanillaDetailModal
          planilla={selectedPlanilla}
          planillaType={selectedPlanillaType}
          assignment={{
            type: assignDestinationType,
            setType: setAssignDestinationType,
            rendicionNumber: assignRendicionNumber,
            setRendicionNumber: setAssignRendicionNumber,
            cajaChicaNumber: assignCajaChicaNumber,
            setCajaChicaNumber: setAssignCajaChicaNumber,
            codLocal: assignCodLocal,
            setCodLocal: setAssignCodLocal,
            assigning: assigningDestino,
          }}
          availableLists={{
            rendiciones: availableRendiciones,
            cajasChicas: availableCajasChicas,
            loading: loadingAvailableList,
            loadRendiciones: loadAvailableRendiciones,
            loadCajasChicas: loadAvailableCajasChicas,
          }}
          userRole={session?.user?.role || ''}
          userId={session?.user?.id}
          onClose={() => {
            setShowPlanillaDetailModal(false)
            setSelectedPlanilla(null)
          }}
          onAssign={handleAsignarDestino}
          onDelete={handleEliminarPlanilla}
        />
      )}

      {/* Upload Preview Modal - Muestra la imagen INSTANTÁNEAMENTE */}
      {uploadPreview && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl animate-scale-in overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-xl">
                    <Camera className="w-6 h-6 inline mr-2" />
                    Procesando {getDocumentTypeName()}
                  </h3>
                  <p className="text-sm text-white/80">Extrayendo datos con IA...</p>
                </div>
                <div className="animate-spin h-8 w-8 border-4 border-white/30 border-t-white rounded-full"></div>
              </div>
            </div>
            <div className="p-6">
              <div className="relative">
                <img src={uploadPreview} alt="Preview" className="w-full h-auto rounded-xl shadow-lg" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent rounded-xl flex items-end justify-center p-4">
                  <div className="bg-white/90 backdrop-blur-sm px-4 py-2 rounded-full">
                    <p className="text-sm font-semibold text-gray-800 animate-pulse">
                      <Zap className="w-4 h-4 inline mr-1" />
                      Analizando con Gemini AI...
                    </p>
                  </div>
                </div>
              </div>
              {uploadingFile && (
                <div className="mt-4 bg-gray-50 rounded-xl p-4 border border-gray-200">
                  <p className="text-xs text-gray-600">
                    <FileText className="w-4 h-4 inline mr-1" />
                    <strong>{uploadingFile.name}</strong>
                  </p>
                  <p className="text-xs text-gray-500 mt-1">{(uploadingFile.size / 1024).toFixed(0)} KB</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enhanced Invoice Detail Modal con TODOS los campos OCR */}
      {selectedInvoice && (
        <InvoiceDetailModal
          invoice={selectedInvoice}
          operationType={operationType}
          userRole={session?.user?.role || ''}
          editState={{
            observacion: editingObservacion,
            setObservacion: setEditingObservacion,
            concepto: editingConcepto,
            setConcepto: setEditingConcepto,
            rucEmisor: editingRucEmisor,
            setRucEmisor: setEditingRucEmisor,
            razonSocial: editingRazonSocial,
            setRazonSocial: setEditingRazonSocial,
            serieNumero: editingSerieNumero,
            setSerieNumero: setEditingSerieNumero,
            fecha: editingFecha,
            setFecha: setEditingFecha,
            subtotal: editingSubtotal,
            setSubtotal: setEditingSubtotal,
            igv: editingIgv,
            setIgv: setEditingIgv,
            total: editingTotal,
            setTotal: setEditingTotal,
            tipoDoc: editingTipoDoc,
            setTipoDoc: setEditingTipoDoc,
            showEditMode: showEditMode,
            setShowEditMode: setShowEditMode,
            saving: savingInvoice,
          }}
          imageRotation={imageRotation}
          onSave={handleSaveInvoice}
          onDelete={handleDelete}
          onRotate={handleRotateImage}
          onClose={() => setSelectedInvoice(null)}
          onReloadInvoices={loadInvoices}
        />
      )}

      {/* Modal para operaciones de saldo (Asignar/Recargar/Ajustar) */}
      {showSaldoModal && selectedSaldo && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setShowSaldoModal(false)}
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div
              className={`${saldoModalMode === 'ASIGNAR' ? 'bg-gradient-to-r from-green-600 to-emerald-600' : saldoModalMode === 'RECARGAR' ? 'bg-gradient-to-r from-blue-600 to-indigo-600' : 'bg-gradient-to-r from-yellow-500 to-orange-500'} text-white p-6 rounded-t-2xl`}
            >
              <h3 className="font-bold text-xl">
                {saldoModalMode === 'ASIGNAR' ? (
                  <>
                    <Banknote className="w-5 h-5 inline mr-2" />
                    Asignar Saldo Inicial
                  </>
                ) : saldoModalMode === 'RECARGAR' ? (
                  <>
                    <ArrowUp className="w-5 h-5 inline mr-2" />
                    Recargar Saldo
                  </>
                ) : (
                  <>
                    <Settings className="w-5 h-5 inline mr-2" />
                    Ajustar Saldo
                  </>
                )}
              </h3>
              <p className="text-sm text-white/80">{selectedSaldo.nombreTienda || selectedSaldo.user?.email}</p>
            </div>
            <div className="p-6 space-y-4">
              {/* Info actual */}
              <div className="bg-gray-50 p-3 rounded-lg">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Monto Asignado:</span>
                  <span className="font-semibold text-blue-700">
                    S/ {Number(selectedSaldo.montoAsignado || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm mt-1">
                  <span className="text-gray-600">Saldo Actual:</span>
                  <span className="font-bold text-green-700">
                    S/ {Number(selectedSaldo.saldoActual || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Monto */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  {saldoModalMode === 'ASIGNAR'
                    ? 'Monto a Asignar'
                    : saldoModalMode === 'RECARGAR'
                      ? 'Monto a Recargar'
                      : 'Monto de Ajuste'}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">S/</span>
                  <input
                    type="number"
                    value={saldoModalMonto}
                    onChange={(e) => setSaldoModalMonto(e.target.value)}
                    placeholder="0.00"
                    step="0.01"
                    min="0"
                    className="w-full pl-12 pr-4 py-3 border-2 border-gray-300 rounded-xl focus:border-purple-500 text-gray-900 bg-white text-lg font-semibold"
                  />
                </div>
              </div>

              {/* Descripción */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Descripción (opcional)</label>
                <textarea
                  value={saldoModalDescripcion}
                  onChange={(e) => setSaldoModalDescripcion(e.target.value)}
                  placeholder="Motivo del movimiento..."
                  rows={2}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-purple-500 text-gray-900 bg-white"
                />
              </div>

              {/* Preview */}
              {saldoModalMonto && parseFloat(saldoModalMonto) > 0 && (
                <div className="bg-purple-50 p-3 rounded-lg border border-purple-200">
                  <p className="text-sm text-gray-700">
                    <span className="font-semibold">Resultado:</span> El saldo quedará en{' '}
                    <span className="font-bold text-purple-700">
                      S/{' '}
                      {(saldoModalMode === 'ASIGNAR'
                        ? parseFloat(saldoModalMonto)
                        : Number(selectedSaldo.saldoActual || 0) + parseFloat(saldoModalMonto)
                      ).toFixed(2)}
                    </span>
                  </p>
                </div>
              )}

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowSaldoModal(false)}
                  className="flex-1 bg-gray-200 text-gray-700 font-semibold py-3 px-4 rounded-xl hover:bg-gray-300 transition-all"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveSaldo}
                  disabled={savingSaldo || !saldoModalMonto || parseFloat(saldoModalMonto) <= 0}
                  className={`flex-1 ${saldoModalMode === 'ASIGNAR' ? 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700' : saldoModalMode === 'RECARGAR' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700' : 'bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600'} text-white font-semibold py-3 px-4 rounded-xl transition-all disabled:opacity-50`}
                >
                  {savingSaldo
                    ? 'Guardando...'
                    : saldoModalMode === 'ASIGNAR'
                      ? 'Asignar'
                      : saldoModalMode === 'RECARGAR'
                        ? 'Recargar'
                        : 'Ajustar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal para historial de movimientos */}
      {showHistorialModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setShowHistorialModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-gray-700 to-gray-900 text-white p-6 rounded-t-2xl">
              <h3 className="font-bold text-xl">
                <ClipboardList className="w-5 h-5 inline mr-2" />
                Historial de Movimientos
              </h3>
              {historialSaldo && (
                <p className="text-sm text-white/80">{historialSaldo.nombreTienda || historialSaldo.user?.email}</p>
              )}
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              {loadingHistorial ? (
                <div className="text-center py-8">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gray-600"></div>
                  <p className="mt-2 text-sm text-gray-600">Cargando historial...</p>
                </div>
              ) : historialSaldo?.movimientos && historialSaldo.movimientos.length > 0 ? (
                <div className="space-y-3">
                  {historialSaldo.movimientos.map((mov: any, idx: number) => (
                    <div
                      key={mov.id || idx}
                      className={`p-3 rounded-lg border ${Number(mov.monto) >= 0 ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <span
                            className={`text-xs font-semibold px-2 py-1 rounded ${
                              mov.tipo === 'ASIGNACION_INICIAL'
                                ? 'bg-green-200 text-green-800'
                                : mov.tipo === 'RECARGA'
                                  ? 'bg-blue-200 text-blue-800'
                                  : mov.tipo === 'DESCUENTO_PLANILLA'
                                    ? 'bg-red-200 text-red-800'
                                    : 'bg-yellow-200 text-yellow-800'
                            }`}
                          >
                            {mov.tipo === 'ASIGNACION_INICIAL'
                              ? 'Asignación'
                              : mov.tipo === 'RECARGA'
                                ? 'Recarga'
                                : mov.tipo === 'DESCUENTO_PLANILLA'
                                  ? 'Descuento'
                                  : mov.tipo === 'AJUSTE_MANUAL'
                                    ? 'Ajuste'
                                    : mov.tipo}
                          </span>
                          <p className="text-sm text-gray-700 mt-2">{mov.descripcion || '-'}</p>
                        </div>
                        <div className="text-right">
                          <p className={`font-bold ${Number(mov.monto) >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                            {Number(mov.monto) >= 0 ? '+' : ''}S/ {Number(mov.monto).toFixed(2)}
                          </p>
                          <p className="text-xs text-gray-500">Saldo: S/ {Number(mov.saldoNuevo).toFixed(2)}</p>
                        </div>
                      </div>
                      <p className="text-xs text-gray-400 mt-2">{new Date(mov.createdAt).toLocaleString('es-PE')}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-gray-500 py-8">No hay movimientos registrados</p>
              )}
            </div>
            <div className="p-4 border-t">
              <button
                onClick={() => setShowHistorialModal(false)}
                className="w-full bg-gray-200 text-gray-700 font-semibold py-3 px-4 rounded-xl hover:bg-gray-300 transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para ver documentos de tienda */}
      {showDocumentosTiendaModal && tiendaSeleccionada && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setShowDocumentosTiendaModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl max-h-[85vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white p-6 rounded-t-2xl">
              <h3 className="font-bold text-xl">
                <FileText className="w-5 h-5 inline mr-2" />
                Documentos de {tiendaSeleccionada.nombreTienda}
              </h3>
              <p className="text-sm text-white/80">Planillas y gastos reparables de esta tienda</p>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              {loadingDocumentosTienda ? (
                <div className="text-center py-8">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
                  <p className="mt-2 text-sm text-gray-600">Cargando documentos...</p>
                </div>
              ) : documentosTienda.length > 0 ? (
                <div className="overflow-x-auto">
                  <p className="text-xs text-gray-500 mb-2 italic">
                    Haz clic en un documento para ver el detalle completo
                  </p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-purple-100 border-b-2 border-purple-300">
                        <th className="px-3 py-2 text-left font-semibold text-gray-700">Tipo</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-700">N° Planilla</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-700">Estado</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-700">Total</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-700">Destino</th>
                        <th className="px-3 py-2 text-left font-semibold text-gray-700">Fecha</th>
                        <th className="px-3 py-2 text-center font-semibold text-gray-700">Ver</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documentosTienda.map((doc, idx) => (
                        <tr
                          key={doc.id || idx}
                          className="border-b border-purple-100 hover:bg-purple-100 cursor-pointer transition-colors"
                          onClick={async () => {
                            try {
                              // Cerrar el modal de documentos primero
                              setShowDocumentosTiendaModal(false)

                              // Cargar el documento completo con todos sus datos
                              const endpoint =
                                doc.tipo === 'PLANILLA_MOVILIDAD'
                                  ? `/api/planillas-movilidad/${doc.id}`
                                  : `/api/gastos-reparables/${doc.id}`
                              const response = await fetch(apiUrl(endpoint))
                              const data = await response.json()
                              if (data.success || data.planilla) {
                                setSelectedPlanilla(data.planilla || data)
                                setSelectedPlanillaType(
                                  doc.tipo === 'PLANILLA_MOVILIDAD' ? 'MOVILIDAD' : 'GASTO_REPARABLE'
                                )
                                setShowPlanillaDetailModal(true)
                              }
                            } catch (error) {
                              console.error('Error cargando detalle:', error)
                            }
                          }}
                        >
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                doc.tipo === 'PLANILLA_MOVILIDAD'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-orange-100 text-orange-800'
                              }`}
                            >
                              {doc.tipo === 'PLANILLA_MOVILIDAD' ? 'Movilidad' : 'Reparable'}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-sm font-semibold text-purple-700">
                            {doc.nroPlanilla || '-'}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                doc.estadoAprobacion === 'APROBADA'
                                  ? 'bg-green-100 text-green-800'
                                  : doc.estadoAprobacion === 'RECHAZADA'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-yellow-100 text-yellow-800'
                              }`}
                            >
                              {doc.estadoAprobacion === 'PENDIENTE_APROBACION'
                                ? 'Pendiente'
                                : doc.estadoAprobacion || 'Pendiente'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            S/ {Number(doc.totalGeneral || 0).toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-600">
                            {doc.tipoOperacion === 'RENDICION'
                              ? `Rend. ${doc.nroRendicion}`
                              : doc.tipoOperacion === 'CAJA_CHICA'
                                ? `CC ${doc.nroCajaChica}`
                                : '-'}
                          </td>
                          <td className="px-3 py-2 text-sm text-gray-600">
                            {doc.fechaEmision
                              ? new Date(doc.fechaEmision).toLocaleDateString('es-PE')
                              : doc.createdAt
                                ? new Date(doc.createdAt).toLocaleDateString('es-PE')
                                : '-'}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span className="text-purple-600 hover:text-purple-800">
                              <Eye className="w-4 h-4 inline" />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <FileText className="w-8 h-8 text-gray-400" />
                  </div>
                  <p className="text-gray-500">Esta tienda no tiene documentos registrados</p>
                </div>
              )}
            </div>
            <div className="p-4 border-t bg-gray-50">
              <div className="flex justify-between items-center">
                <p className="text-sm text-gray-600">{documentosTienda.length} documento(s) encontrado(s)</p>
                <button
                  onClick={() => setShowDocumentosTiendaModal(false)}
                  className="bg-gray-200 text-gray-700 font-semibold py-2 px-6 rounded-xl hover:bg-gray-300 transition-all"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal para asignar a Rendición o Caja Chica */}
      {showAssignToModal && selectedInvoice && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setShowAssignToModal(false)}
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6 rounded-t-2xl">
              <h3 className="font-bold text-xl">
                {session?.user?.role === 'USER_L1_TIENDAS' ? 'Asignar a Caja Chica' : 'Asignar Documento'}
              </h3>
              <p className="text-sm text-white/80">
                {session?.user?.role === 'USER_L1_TIENDAS'
                  ? 'Asignar documento a su caja chica'
                  : 'Asignar a rendición o caja chica'}
              </p>
            </div>
            <div className="p-6 space-y-4">
              {session?.user?.role !== 'USER_L1_TIENDAS' && (
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Tipo de Asignación</label>
                  <select
                    value={assignToType}
                    onChange={(e) => setAssignToType(e.target.value as 'RENDICION' | 'CAJA_CHICA' | '')}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-indigo-500 text-gray-900 bg-white"
                  >
                    <option value="">Seleccionar...</option>
                    <option value="RENDICION">Rendición de Gastos</option>
                    <option value="CAJA_CHICA">Caja Chica</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Número</label>
                <input
                  type="text"
                  value={assignToNumber}
                  onChange={(e) => setAssignToNumber(e.target.value)}
                  placeholder={assignToType === 'CAJA_CHICA' ? 'Número de caja chica' : 'Número de rendición'}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-indigo-500 text-gray-900 bg-white placeholder-gray-400"
                />
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowAssignToModal(false)}
                  className="flex-1 bg-gray-200 text-gray-700 font-semibold py-3 px-4 rounded-xl hover:bg-gray-300 transition-all"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleAssignInvoiceTo}
                  disabled={savingInvoice || !assignToType || !assignToNumber}
                  className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold py-3 px-4 rounded-xl hover:from-blue-700 hover:to-indigo-700 transition-all disabled:opacity-50"
                >
                  {savingInvoice ? 'Guardando...' : 'Asignar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes fade-in-up {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes scale-in {
          from {
            opacity: 0;
            transform: scale(0.9);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        .animate-fade-in-up {
          animation: fade-in-up 0.5s ease-out both;
        }

        .animate-fade-in {
          animation: fade-in 0.3s ease-out;
        }

        .animate-scale-in {
          animation: scale-in 0.3s ease-out;
        }

        .animate-spin-slow {
          animation: spin 3s linear infinite;
        }

        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }

        img.scale-150 {
          transform: scale(1.5);
          transition: transform 0.3s ease;
          position: relative;
          z-index: 10;
        }
      `}</style>
    </div>
  )
}
