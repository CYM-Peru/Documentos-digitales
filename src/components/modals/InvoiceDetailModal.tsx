'use client'

import { toast } from '@/lib/toast'
import { Invoice } from '@/types/dashboard'
import { useState, useEffect, useCallback } from 'react'
import {
  AlertTriangle,
  Smartphone,
  Search,
  Pencil,
  Settings,
  Upload,
  Download,
  FileText,
  Info,
  Wallet,
  RefreshCw,
  Save,
  Trash2,
  ChevronDown,
  ExternalLink,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  ClipboardList,
} from '@/lib/icons'
import { apiUrl, assetUrl } from '@/lib/api-url'

interface InvoiceDetailModalProps {
  invoice: Invoice
  operationType: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  userRole: string

  // Edit state
  editState: {
    observacion: string
    setObservacion: (v: string) => void
    concepto: string
    setConcepto: (v: string) => void
    rucEmisor: string
    setRucEmisor: (v: string) => void
    razonSocial: string
    setRazonSocial: (v: string) => void
    serieNumero: string
    setSerieNumero: (v: string) => void
    fecha: string
    setFecha: (v: string) => void
    subtotal: string
    setSubtotal: (v: string) => void
    igv: string
    setIgv: (v: string) => void
    total: string
    setTotal: (v: string) => void
    tipoDoc: string
    setTipoDoc: (v: string) => void
    showEditMode: boolean
    setShowEditMode: (v: boolean) => void
    saving: boolean
  }

  imageRotation: number

  // Callbacks
  onSave: () => void
  onDelete: (id: string) => void
  onRotate: (direction: 'left' | 'right') => void
  onClose: () => void
  onReloadInvoices: () => void
}

// ---------- sub-components ----------

function Spinner({ size = 4, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`animate-spin h-${size} w-${size} ${className}`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">{children}</p>
}

function FieldValue({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <p className={`text-sm font-semibold text-slate-800 ${mono ? 'font-mono' : ''}`}>
      {children || <span className="text-slate-300 font-normal">—</span>}
    </p>
  )
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0">
        <Icon className="w-3.5 h-3.5 text-slate-500" />
      </div>
      <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">{children}</h5>
    </div>
  )
}

function DocTypeBadge({ type }: { type?: string }) {
  if (!type) return null
  const color =
    type === 'FACTURA'
      ? 'bg-blue-50 text-blue-700 border-blue-200'
      : type === 'BOLETA'
        ? 'bg-violet-50 text-violet-700 border-violet-200'
        : type === 'TICKET'
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : 'bg-slate-100 text-slate-600 border-slate-200'
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${color}`}>
      {type}
    </span>
  )
}

function DuplicateAlert({ invoice }: { invoice: Invoice }) {
  if (!invoice.isDuplicate) return null
  return (
    <div className="mx-4 mt-4 flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4">
      <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-red-700">Comprobante duplicado detectado</p>
        <p className="text-xs text-red-600 mt-0.5">Este comprobante ya fue registrado anteriormente.</p>
        {invoice.duplicateOfId && (
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-red-600">
            <span className="flex items-center gap-1">
              {invoice.duplicateDetectionMethod === 'qr' ? (
                <>
                  <Smartphone className="w-3 h-3" /> Código QR
                </>
              ) : (
                <>
                  <Search className="w-3 h-3" /> RUC + Serie + Número
                </>
              )}
            </span>
            <span className="font-mono text-red-500">ID: {invoice.duplicateOfId}</span>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- main component ----------

export default function InvoiceDetailModal({
  invoice,
  operationType,
  userRole,
  editState,
  imageRotation,
  onSave,
  onDelete,
  onRotate,
  onClose,
  onReloadInvoices,
}: InvoiceDetailModalProps) {
  const [deleting, setDeleting] = useState(false)
  const [showAssignToModal, setShowAssignToModal] = useState(false)
  const [assignToType, setAssignToType] = useState<'RENDICION' | 'CAJA_CHICA' | ''>('')
  const [assignToNumber, setAssignToNumber] = useState('')
  const [assigningSaving, setAssigningSaving] = useState(false)
  const [availableOptions, setAvailableOptions] = useState<
    Array<{ NroRend: number; CodUserAsg: string; CodLocal?: string; DesEmpresa?: string }>
  >([])
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)

  const ZOOM_STEP = 25
  const ZOOM_MIN = 50
  const ZOOM_MAX = 300

  const zoomIn = () => setZoom((z) => Math.min(z + ZOOM_STEP, ZOOM_MAX))
  const zoomOut = () => setZoom((z) => Math.max(z - ZOOM_STEP, ZOOM_MIN))
  const resetZoom = () => setZoom(100)

  const fetchAssignOptions = useCallback(async (type: 'RENDICION' | 'CAJA_CHICA') => {
    setLoadingOptions(true)
    setAvailableOptions([])
    setAssignToNumber('')
    try {
      const endpoint = type === 'CAJA_CHICA' ? '/api/cajas-chicas' : '/api/rendiciones'
      const res = await fetch(apiUrl(`${endpoint}?soloAbiertas=true`))
      if (res.ok) {
        const data = await res.json()
        const items = type === 'CAJA_CHICA' ? data.cajasChicas : data.rendiciones
        setAvailableOptions(items || [])
      }
    } catch {
      toast.error('Error al cargar opciones')
    } finally {
      setLoadingOptions(false)
    }
  }, [])

  useEffect(() => {
    if (!showAssignToModal) return
    const type = userRole === 'USER_L1_TIENDAS' ? 'CAJA_CHICA' : assignToType
    if (type) fetchAssignOptions(type)
  }, [showAssignToModal, assignToType, userRole, fetchAssignOptions])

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

  const handleDelete = async (id: string) => {
    setDeleting(true)
    setShowDeleteConfirm(false)
    try {
      const response = await fetch(apiUrl(`/api/invoices/${id}`), { method: 'DELETE' })
      if (response.ok) {
        toast.success('Eliminado correctamente')
        onClose()
        onReloadInvoices()
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
      }
    } catch (error) {
      console.error('Error deleting:', error)
      toast.error('Error al eliminar')
    } finally {
      setDeleting(false)
    }
  }

  const handleAssignTo = async () => {
    if (!invoice) return
    const finalType = userRole === 'USER_L1_TIENDAS' ? 'CAJA_CHICA' : assignToType
    if (!finalType) {
      toast.warning('Por favor seleccione el tipo de asignación')
      return
    }
    if (!assignToNumber) {
      toast.warning('Por favor ingrese el número')
      return
    }

    setAssigningSaving(true)
    try {
      const response = await fetch(apiUrl(`/api/invoices/${invoice.id}/assign`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: finalType, number: assignToNumber }),
      })
      const result = await response.json()
      if (response.ok) {
        toast.success(
          `Documento asignado a ${finalType === 'RENDICION' ? 'Rendición' : 'Caja Chica'} #${assignToNumber}`
        )
        setShowAssignToModal(false)
        setAssignToNumber('')
        setAssignToType('')
        onClose()
        onReloadInvoices()
      } else {
        toast.error(`Error: ${result.error || 'No se pudo asignar'}`)
      }
    } catch (error: any) {
      toast.error(`Error: ${error.message}`)
    } finally {
      setAssigningSaving(false)
    }
  }

  const handleConsultRuc = async () => {
    try {
      const response = await fetch(apiUrl(`/api/invoices/${invoice.id}/ruc`))
      const result = await response.json()

      if (!response.ok || !result.success) {
        toast.error(result.error || 'No se encontró información para este RUC')
        return
      }

      const data = result.data

      // Auto-llenar campos de edición
      if (data.razonSocial) editState.setRazonSocial(data.razonSocial)
      if (data.ruc) editState.setRucEmisor(data.ruc)

      const sourceLabel = result.source === 'sunat' ? 'SUNAT' : 'base de datos'
      toast.success(
        `Datos completados desde ${sourceLabel}\n\n` +
          `Razón Social: ${data.razonSocial}\n` +
          `Estado: ${data.estado}\n` +
          `${data.direccion && data.direccion !== 'No disponible' ? `Dirección: ${data.direccion}` : ''}` +
          `\n\nPresiona "Guardar" para confirmar los cambios.`
      )
    } catch (error: any) {
      console.error('Error:', error)
      toast.error('Error de conexión al consultar RUC')
    }
  }

  const handleDownloadXml = async () => {
    try {
      const response = await fetch(apiUrl(`/api/invoices/${invoice.id}/xml`))
      if (!response.ok) {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
        return
      }
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${invoice.serieNumero?.replace('/', '-')}_validacion_sunat.xml`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      console.error('Error downloading XML:', error)
      toast.error('Error al descargar el XML')
    }
  }

  const handleRevalidate = async () => {
    if (!confirm('¿Desea re-validar este comprobante con SUNAT?')) return
    try {
      const response = await fetch(apiUrl(`/api/invoices/${invoice.id}/revalidate`), { method: 'POST' })
      if (!response.ok) {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
        return
      }
      const result = await response.json()
      const data = result.data
      toast.info(
        `RE-VALIDACIÓN COMPLETADA\n\n` +
          `Estado: ${data.interpretacion.mensaje}\n` +
          `Estado CP: ${data.estadoCp}\n` +
          `Estado RUC: ${data.estadoRuc || 'N/A'}\n` +
          `Intentos: ${data.intentos}\n` +
          `${data.variacionUsada ? 'Variación: ' + data.variacionUsada + '\n' : ''}` +
          `${data.observaciones?.length ? 'Observaciones: ' + data.observaciones.join(', ') + '\n' : ''}\n` +
          `Verificado: ${new Date(data.verificadoEn).toLocaleString('es-PE')}\n\n` +
          `${data.interpretacion.valido ? 'COMPROBANTE VÁLIDO' : data.interpretacion.mensaje}`
      )
      onReloadInvoices()
      onClose()
    } catch (error) {
      console.error('Error revalidating:', error)
      toast.error('Error al re-validar con SUNAT')
    }
  }

  const canUseSunat =
    !!invoice.rucEmisor && !!invoice.documentTypeCode && !!invoice.serieNumero && !!invoice.totalAmount

  const displayDate = invoice.invoiceDate || invoice.createdAt
  const formattedDate = displayDate
    ? new Date(displayDate).toLocaleDateString('es-PE', { year: 'numeric', month: 'long', day: 'numeric' })
    : '—'

  return (
    <>
      {/* ── Backdrop ── */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-50 flex items-end md:items-center justify-center md:p-6"
        onClick={onClose}
      >
        {/* ── Modal shell ── */}
        <div
          className="bg-white w-full max-w-5xl rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[96vh] md:max-h-[92vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* ── Header ── */}
          <div className="flex-none flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-white rounded-t-2xl">
            <div className="flex items-center gap-3 min-w-0">
              <DocTypeBadge type={invoice.documentType || invoice.tipoOperacion?.replace('_', ' ') || undefined} />
              <span className="font-mono text-sm font-semibold text-slate-700 truncate">
                {invoice.serieNumero || invoice.invoiceNumber || `ID: ${invoice.id.slice(0, 8)}…`}
              </span>
              {invoice.isDuplicate && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-600 border border-red-200">
                  <AlertTriangle className="w-3 h-3" /> DUPLICADO
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <span className="text-xs text-slate-400 mr-2 hidden sm:inline">{getDocumentTypeName()}</span>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* ── Duplicate alert (full-width below header) ── */}
          <DuplicateAlert invoice={invoice} />

          {/* ── Body: split layout ── */}
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
            {/* ── LEFT: Image viewer ── */}
            <div className="flex-none md:w-[42%] border-b md:border-b-0 md:border-r border-slate-100 flex flex-col bg-slate-50 min-h-[260px] md:min-h-0">
              {/* Image area */}
              <div className="flex-1 overflow-auto flex items-center justify-center p-4 min-h-0">
                <div className="relative inline-block">
                  <img
                    src={assetUrl(invoice.imageUrl)}
                    alt="Comprobante"
                    className="max-w-none rounded-lg shadow-md transition-transform duration-200 select-none"
                    style={{
                      transform: `rotate(${imageRotation}deg) scale(${zoom / 100})`,
                      transformOrigin: 'center center',
                      maxHeight: '60vh',
                    }}
                    draggable={false}
                  />
                </div>
              </div>

              {/* Image toolbar */}
              <div className="flex-none border-t border-slate-100 bg-white px-3 py-2 flex items-center justify-between gap-2">
                {/* Rotation */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onRotate('left')}
                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
                    title="Girar izquierda"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onRotate('right')}
                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
                    title="Girar derecha"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                </div>

                {/* Zoom controls */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={zoomOut}
                    disabled={zoom <= ZOOM_MIN}
                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors disabled:opacity-30"
                    title="Reducir"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    onClick={resetZoom}
                    className="min-w-[44px] text-center text-xs font-mono font-semibold text-slate-600 hover:bg-slate-100 rounded-md px-1.5 py-1 transition-colors"
                    title="Restablecer zoom"
                  >
                    {zoom}%
                  </button>
                  <button
                    onClick={zoomIn}
                    disabled={zoom >= ZOOM_MAX}
                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors disabled:opacity-30"
                    title="Ampliar"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* ── RIGHT: Details panel ── */}
            <div className="flex-1 overflow-y-auto min-h-0">
              <div className="p-5 space-y-5 pb-24 md:pb-6">
                {/* ── Concepto + Observación (always visible) ── */}
                <div>
                  <SectionTitle icon={Pencil}>Concepto y observación</SectionTitle>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Concepto del gasto</label>
                      <input
                        type="text"
                        value={editState.concepto}
                        onChange={(e) => editState.setConcepto(e.target.value)}
                        placeholder="Materiales de oficina, transporte, etc."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-slate-800 bg-white placeholder-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Observación</label>
                      <input
                        type="text"
                        value={editState.observacion}
                        onChange={(e) => editState.setObservacion(e.target.value)}
                        placeholder="Agregar observaciones..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-slate-800 bg-white placeholder-slate-300"
                      />
                    </div>
                  </div>
                </div>

                {/* ── Datos del Emisor ── */}
                <div>
                  <SectionTitle icon={Upload}>Emisor</SectionTitle>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <FieldLabel>Razón Social</FieldLabel>
                      <FieldValue>{invoice.razonSocialEmisor || invoice.vendorName}</FieldValue>
                    </div>
                    <div>
                      <FieldLabel>RUC</FieldLabel>
                      <FieldValue mono>{invoice.rucEmisor}</FieldValue>
                    </div>
                    <div>
                      <FieldLabel>Estado SUNAT</FieldLabel>
                      <FieldValue>{invoice.sunatEstadoRuc || '—'}</FieldValue>
                    </div>
                    {invoice.domicilioFiscalEmisor && (
                      <div className="col-span-2">
                        <FieldLabel>Domicilio Fiscal</FieldLabel>
                        <FieldValue>{invoice.domicilioFiscalEmisor}</FieldValue>
                      </div>
                    )}
                  </div>

                  {invoice.rucEmisor && (
                    <button
                      onClick={handleConsultRuc}
                      className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-100 hover:border-blue-300 transition-all"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Autocompletar datos desde RUC
                    </button>
                  )}
                </div>

                {/* ── Datos del Receptor ── */}
                {(invoice.rucReceptor || invoice.dniReceptor || invoice.razonSocialReceptor) && (
                  <div>
                    <SectionTitle icon={Download}>Receptor</SectionTitle>
                    <div className="grid grid-cols-2 gap-3">
                      {invoice.razonSocialReceptor && (
                        <div className="col-span-2">
                          <FieldLabel>Razón Social / Nombre</FieldLabel>
                          <FieldValue>{invoice.razonSocialReceptor}</FieldValue>
                        </div>
                      )}
                      {invoice.rucReceptor && (
                        <div>
                          <FieldLabel>RUC</FieldLabel>
                          <FieldValue mono>{invoice.rucReceptor}</FieldValue>
                        </div>
                      )}
                      {invoice.dniReceptor && (
                        <div>
                          <FieldLabel>DNI</FieldLabel>
                          <FieldValue mono>{invoice.dniReceptor}</FieldValue>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Comprobante ── */}
                <div>
                  <SectionTitle icon={FileText}>Datos del comprobante</SectionTitle>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel>Serie y Número</FieldLabel>
                      <FieldValue mono>{invoice.serieNumero || invoice.invoiceNumber}</FieldValue>
                    </div>
                    <div>
                      <FieldLabel>Fecha de Emisión</FieldLabel>
                      <FieldValue>{formattedDate}</FieldValue>
                    </div>
                    <div>
                      <FieldLabel>Tipo Documento</FieldLabel>
                      <FieldValue>{invoice.documentType}</FieldValue>
                    </div>
                    {invoice.sunatEstadoCp && (
                      <div>
                        <FieldLabel>Estado Comprobante</FieldLabel>
                        <FieldValue>{invoice.sunatEstadoCp}</FieldValue>
                      </div>
                    )}
                  </div>

                  {canUseSunat && (
                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        onClick={handleDownloadXml}
                        className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Descargar XML de validación SUNAT
                      </button>
                      <button
                        onClick={handleRevalidate}
                        className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Re-validar con SUNAT
                      </button>
                    </div>
                  )}
                </div>

                {/* ── Montos ── */}
                <div>
                  <SectionTitle icon={Wallet}>Montos</SectionTitle>
                  <div className="space-y-1">
                    {invoice.subtotal && (
                      <div className="flex items-center justify-between py-2 border-b border-slate-100">
                        <span className="text-xs text-slate-500">Op. Gravada (Subtotal)</span>
                        <span className="text-sm font-mono font-semibold text-slate-700">
                          {invoice.currency || 'S/'} {Number(invoice.subtotal).toFixed(2)}
                        </span>
                      </div>
                    )}
                    {(invoice.igvMonto || invoice.taxAmount) && (
                      <div className="flex items-center justify-between py-2 border-b border-slate-100">
                        <span className="text-xs text-slate-500">IGV ({invoice.igvTasa || 18}%)</span>
                        <span className="text-sm font-mono font-semibold text-slate-700">
                          {invoice.currency || 'S/'} {Number(invoice.igvMonto || invoice.taxAmount || 0).toFixed(2)}
                        </span>
                      </div>
                    )}
                    {invoice.totalAmount && (
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-sm font-bold text-slate-700">Total a Pagar</span>
                        <span className="text-xl font-bold font-mono text-emerald-600">
                          {invoice.currency || 'S/'} {Number(invoice.totalAmount).toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Edit mode panel (advanced fields) ── */}
                <div>
                  <button
                    onClick={() => editState.setShowEditMode(!editState.showEditMode)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all ${
                      editState.showEditMode
                        ? 'bg-amber-50 border-amber-300 text-amber-700'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Settings className="w-3.5 h-3.5" />
                      {editState.showEditMode ? 'Modo edición activo' : 'Editar datos del documento'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${editState.showEditMode ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {editState.showEditMode && (
                    <div className="mt-3 p-4 bg-amber-50/60 border border-amber-200 rounded-xl space-y-4">
                      <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5 flex-shrink-0" />
                        Los cambios se sincronizarán con SQL Server.
                      </p>

                      {/* Emisor */}
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                          Datos del emisor
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">RUC Emisor</label>
                            <input
                              type="text"
                              value={editState.rucEmisor}
                              onChange={(e) => editState.setRucEmisor(e.target.value)}
                              placeholder="20123456789"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 font-mono bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Razón Social</label>
                            <input
                              type="text"
                              value={editState.razonSocial}
                              onChange={(e) => editState.setRazonSocial(e.target.value)}
                              placeholder="Nombre de empresa"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Comprobante */}
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                          Comprobante
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Tipo</label>
                            <select
                              value={editState.tipoDoc}
                              onChange={(e) => editState.setTipoDoc(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 outline-none text-slate-800 bg-white"
                            >
                              <option value="">Seleccionar...</option>
                              <option value="FACTURA">FACTURA</option>
                              <option value="BOLETA">BOLETA</option>
                              <option value="RECIBO POR HONORARIOS">RECIBO POR HONORARIOS</option>
                              <option value="NOTA DE CRÉDITO">NOTA DE CRÉDITO</option>
                              <option value="NOTA DE DÉBITO">NOTA DE DÉBITO</option>
                              <option value="TICKET">TICKET</option>
                              <option value="OTRO">OTRO</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Serie-Número</label>
                            <input
                              type="text"
                              value={editState.serieNumero}
                              onChange={(e) => editState.setSerieNumero(e.target.value)}
                              placeholder="F001-00012345"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 font-mono bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Fecha</label>
                            <input
                              type="date"
                              value={editState.fecha}
                              onChange={(e) => editState.setFecha(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 outline-none text-slate-800 bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Montos */}
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                          Montos (S/)
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Subtotal</label>
                            <input
                              type="number"
                              step="0.01"
                              value={editState.subtotal}
                              onChange={(e) => editState.setSubtotal(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 font-mono text-right bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">IGV</label>
                            <input
                              type="number"
                              step="0.01"
                              value={editState.igv}
                              onChange={(e) => editState.setIgv(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 font-mono text-right bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Total</label>
                            <input
                              type="number"
                              step="0.01"
                              value={editState.total}
                              onChange={(e) => editState.setTotal(e.target.value)}
                              placeholder="0.00"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-amber-400 focus:ring-1 focus:ring-amber-100 outline-none text-slate-800 font-mono text-right font-bold bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* ── OCR Raw Data ── */}
                {invoice.ocrData && (
                  <div>
                    <button
                      onClick={() => setOcrOpen((v) => !v)}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-500 hover:bg-slate-50 transition-all"
                    >
                      <span className="flex items-center gap-2">
                        <Search className="w-3.5 h-3.5" />
                        Datos RAW del OCR
                      </span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${ocrOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {ocrOpen && (
                      <pre className="mt-2 p-3 bg-slate-900 text-emerald-400 rounded-xl overflow-x-auto text-[10px] font-mono leading-relaxed">
                        {JSON.stringify(invoice.ocrData, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── Floating action bar ── */}
          <div className="flex-none border-t border-slate-100 bg-white px-5 py-3 flex flex-wrap items-center gap-2">
            {/* Primary: Save */}
            <button
              onClick={onSave}
              disabled={editState.saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 shadow-sm"
            >
              {editState.saving ? <Spinner size={4} className="text-white" /> : <Save className="w-4 h-4" />}
              Guardar
            </button>

            {/* Assign */}
            <button
              onClick={() => {
                if (userRole === 'USER_L1_TIENDAS') setAssignToType('CAJA_CHICA')
                setShowAssignToModal(true)
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ClipboardList className="w-4 h-4" />
              {userRole === 'USER_L1_TIENDAS' ? 'Asignar a Caja' : 'Asignar'}
            </button>

            {/* SUNAT actions — only if data available */}
            {canUseSunat && (
              <>
                <button
                  onClick={handleConsultRuc}
                  className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                  title="Consultar RUC en SUNAT"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span className="hidden md:inline">RUC SUNAT</span>
                </button>
                <button
                  onClick={handleRevalidate}
                  className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                  title="Re-validar con SUNAT"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span className="hidden md:inline">Re-validar</span>
                </button>
              </>
            )}

            {/* Spacer */}
            <div className="flex-1" />

            {/* Danger: Delete */}
            {showDeleteConfirm ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-600 font-medium">¿Confirmar eliminación?</span>
                <button
                  onClick={() => handleDelete(invoice.id)}
                  disabled={deleting}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {deleting ? <Spinner size={4} /> : <Trash2 className="w-4 h-4" />}
                  Eliminar
                </button>
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                disabled={deleting}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-red-200 text-sm font-medium text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
              >
                {deleting ? <Spinner size={4} className="text-red-500" /> : <Trash2 className="w-4 h-4" />}
                <span className="hidden sm:inline">Eliminar</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Assign Modal ── */}
      {showAssignToModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4"
          onClick={() => setShowAssignToModal(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-800">
                  {userRole === 'USER_L1_TIENDAS' ? 'Asignar a Caja Chica' : 'Asignar documento'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {userRole === 'USER_L1_TIENDAS'
                    ? 'Seleccione la caja chica destino'
                    : 'Asignar a rendición o caja chica'}
                </p>
              </div>
              <button
                onClick={() => setShowAssignToModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal body */}
            <div className="p-5 space-y-4">
              {userRole !== 'USER_L1_TIENDAS' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Tipo de asignación</label>
                  <select
                    value={assignToType}
                    onChange={(e) => setAssignToType(e.target.value as 'RENDICION' | 'CAJA_CHICA' | '')}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-slate-800 bg-white"
                  >
                    <option value="">Seleccionar tipo...</option>
                    <option value="RENDICION">Rendición de Gastos</option>
                    <option value="CAJA_CHICA">Caja Chica</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {assignToType === 'CAJA_CHICA' || userRole === 'USER_L1_TIENDAS' ? 'Caja Chica' : 'Rendición'}
                </label>
                {loadingOptions ? (
                  <div className="flex items-center gap-2 py-3 text-slate-400 text-sm">
                    <Spinner size={4} className="text-blue-500" />
                    Cargando opciones...
                  </div>
                ) : availableOptions.length === 0 && (assignToType || userRole === 'USER_L1_TIENDAS') ? (
                  <p className="py-3 text-slate-400 text-sm">
                    No hay{' '}
                    {assignToType === 'CAJA_CHICA' || userRole === 'USER_L1_TIENDAS' ? 'cajas chicas' : 'rendiciones'}{' '}
                    abiertas
                  </p>
                ) : (
                  <select
                    value={assignToNumber}
                    onChange={(e) => setAssignToNumber(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-slate-800 bg-white"
                  >
                    <option value="">Seleccionar...</option>
                    {availableOptions.map((opt) => (
                      <option key={opt.NroRend} value={String(opt.NroRend)}>
                        #{opt.NroRend} — {opt.CodUserAsg}
                        {opt.DesEmpresa ? ` (${opt.DesEmpresa})` : ''}
                        {opt.CodLocal ? ` [${opt.CodLocal}]` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Modal footer */}
            <div className="flex gap-2 px-5 py-4 border-t border-slate-100">
              <button
                onClick={() => setShowAssignToModal(false)}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleAssignTo}
                disabled={assigningSaving}
                className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
              >
                {assigningSaving ? (
                  <>
                    <Spinner size={4} className="text-white" /> Asignando...
                  </>
                ) : (
                  'Asignar'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
