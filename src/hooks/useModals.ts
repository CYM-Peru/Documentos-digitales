import { useState, useCallback } from 'react'
import { Invoice, Planilla } from '@/types/dashboard'

export function useModals() {
  // Modal visibility state
  const [showAssignToModal, setShowAssignToModal] = useState(false)
  const [showBulkAssignGastosModal, setShowBulkAssignGastosModal] = useState(false)
  const [showUserPlanillasModal, setShowUserPlanillasModal] = useState(false)
  const [showAssignNumberModal, setShowAssignNumberModal] = useState(false)
  const [showMovilidadForm, setShowMovilidadForm] = useState(false)
  const [showGastoReparableForm, setShowGastoReparableForm] = useState(false)
  const [showCamera, setShowCamera] = useState(false)

  // Assignment modal state
  const [assignToType, setAssignToType] = useState<'RENDICION' | 'CAJA_CHICA' | ''>('')
  const [assignToNumber, setAssignToNumber] = useState('')

  // Assign number modal state
  const [invoiceToAssign, setInvoiceToAssign] = useState<Invoice | null>(null)
  const [newNumber, setNewNumber] = useState('')
  const [assigningNumber, setAssigningNumber] = useState(false)

  // User planillas modal state
  const [userPlanillas, setUserPlanillas] = useState<Planilla[]>([])
  const [userPlanillasCount, setUserPlanillasCount] = useState({ pendientes: 0, aprobadas: 0, rechazadas: 0 })
  const [lastUserPlanillasState, setLastUserPlanillasState] = useState<string>('')

  // Planilla assignment state
  const [selectedPlanillaType, setSelectedPlanillaType] = useState<'MOVILIDAD' | 'GASTO_REPARABLE' | null>(null)
  const [assignDestinationType, setAssignDestinationType] = useState<'RENDICION' | 'CAJA_CHICA' | ''>('')
  const [assignRendicionNumber, setAssignRendicionNumber] = useState('')
  const [assignCajaChicaNumber, setAssignCajaChicaNumber] = useState('')
  const [assignCodLocal, setAssignCodLocal] = useState('')
  const [assigningDestino, setAssigningDestino] = useState(false)

  // Invoice detail modal state (editing)
  const [editingObservacion, setEditingObservacion] = useState('')
  const [editingConcepto, setEditingConcepto] = useState('')
  const [imageRotation, setImageRotation] = useState(0)
  const [savingInvoice, setSavingInvoice] = useState(false)
  const [editingRucEmisor, setEditingRucEmisor] = useState('')
  const [editingRazonSocial, setEditingRazonSocial] = useState('')
  const [editingSerieNumero, setEditingSerieNumero] = useState('')
  const [editingFecha, setEditingFecha] = useState('')
  const [editingSubtotal, setEditingSubtotal] = useState('')
  const [editingIgv, setEditingIgv] = useState('')
  const [editingTotal, setEditingTotal] = useState('')
  const [editingTipoDoc, setEditingTipoDoc] = useState('')
  const [showEditMode, setShowEditMode] = useState(false)

  // Multi-upload progress
  const [multiUploadProgress, setMultiUploadProgress] = useState<
    Array<{ fileName: string; status: 'pending' | 'uploading' | 'success' | 'error'; error?: string }>
  >([])
  const [showMultiUploadProgress, setShowMultiUploadProgress] = useState(false)

  // Logout animation
  const [showLogoutAnimation, setShowLogoutAnimation] = useState(false)

  // Mobile menu
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Page visibility
  const [isPageVisible, setIsPageVisible] = useState(true)

  // Open assign to modal
  const openAssignToModal = useCallback(() => {
    setAssignToType('')
    setAssignToNumber('')
    setShowAssignToModal(true)
  }, [])

  // Close assign to modal
  const closeAssignToModal = useCallback(() => {
    setShowAssignToModal(false)
    setAssignToType('')
    setAssignToNumber('')
  }, [])

  // Open assign number modal
  const openAssignNumberModal = useCallback((invoice: Invoice) => {
    setInvoiceToAssign(invoice)
    setNewNumber('')
    setShowAssignNumberModal(true)
  }, [])

  // Close assign number modal
  const closeAssignNumberModal = useCallback(() => {
    setShowAssignNumberModal(false)
    setInvoiceToAssign(null)
    setNewNumber('')
  }, [])

  // Reset assignment modal
  const resetAssignmentModal = useCallback(() => {
    setAssignDestinationType('')
    setAssignRendicionNumber('')
    setAssignCajaChicaNumber('')
    setAssignCodLocal('')
  }, [])

  return {
    // Modal visibility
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
    showCamera,
    setShowCamera,

    // Assignment state
    assignToType,
    setAssignToType,
    assignToNumber,
    setAssignToNumber,

    // Assign number modal
    invoiceToAssign,
    setInvoiceToAssign,
    newNumber,
    setNewNumber,
    assigningNumber,
    setAssigningNumber,

    // User planillas
    userPlanillas,
    setUserPlanillas,
    userPlanillasCount,
    setUserPlanillasCount,
    lastUserPlanillasState,
    setLastUserPlanillasState,

    // Planilla assignment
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

    // Invoice editing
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

    // Multi-upload
    multiUploadProgress,
    setMultiUploadProgress,
    showMultiUploadProgress,
    setShowMultiUploadProgress,

    // Logout
    showLogoutAnimation,
    setShowLogoutAnimation,

    // Mobile
    mobileMenuOpen,
    setMobileMenuOpen,

    // Page visibility
    isPageVisible,
    setIsPageVisible,

    // Helper functions
    openAssignToModal,
    closeAssignToModal,
    openAssignNumberModal,
    closeAssignNumberModal,
    resetAssignmentModal,
  }
}
