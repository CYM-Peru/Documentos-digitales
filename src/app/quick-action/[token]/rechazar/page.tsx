'use client'

import { useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { useParams } from 'next/navigation'
import { apiUrl } from '@/lib/api-url'

interface PlanillaData {
  planillaType: 'MOVILIDAD' | 'GASTO_REPARABLE'
  action: 'APROBAR' | 'RECHAZAR'
  approverName: string
  planilla: {
    id: string
    nroPlanilla: string | null
    nombresApellidos: string
    cargo: string
    dni: string
    totalGeneral: number
    estadoAprobacion: string
    periodo: string | null
    userName: string
    gastos?: Array<{ motivo?: string; origen?: string; destino?: string; montoViaje: number }>
    items?: Array<{ concepto?: string; tipoGasto?: string; importe: number }>
  }
}

const CAMPOS_MOVILIDAD = [
  { id: 'nombresApellidos', label: 'Nombres y Apellidos' },
  { id: 'cargo', label: 'Cargo' },
  { id: 'dni', label: 'DNI' },
  { id: 'centroCosto', label: 'Centro de Costo' },
  { id: 'gastos', label: 'Gastos (destinos/montos)' },
  { id: 'totales', label: 'Totales' },
]

const CAMPOS_GASTO = [
  { id: 'nombresApellidos', label: 'Nombres y Apellidos' },
  { id: 'cargo', label: 'Cargo' },
  { id: 'dni', label: 'DNI' },
  { id: 'items', label: 'Items (conceptos/montos)' },
  { id: 'totales', label: 'Total General' },
]

export default function QuickActionRejectPage() {
  const params = useParams()
  const token = params.token as string

  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<PlanillaData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [done, setDone] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [comentarios, setComentarios] = useState('')
  const [camposConError, setCamposConError] = useState<string[]>([])

  useEffect(() => {
    loadData()
  }, [token])

  const loadData = async () => {
    try {
      const res = await fetch(apiUrl(`/api/quick-action/${token}`))
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Error al cargar datos')
        return
      }
      setData(json)
      if (json.planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
        setError(`Esta planilla ya fue ${json.planilla.estadoAprobacion.toLowerCase().replace('_', ' ')}`)
      }
    } catch {
      setError('Error de conexion')
    } finally {
      setLoading(false)
    }
  }

  const toggleCampo = (campo: string) => {
    setCamposConError((prev) => (prev.includes(campo) ? prev.filter((c) => c !== campo) : [...prev, campo]))
  }

  const handleReject = async () => {
    if (!comentarios.trim()) {
      toast.warning('Por favor ingrese un comentario explicando el motivo del rechazo')
      return
    }

    setProcessing(true)
    try {
      const res = await fetch(apiUrl(`/api/quick-action/${token}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comentarios, camposConError }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Error al procesar')
        return
      }
      setDone(true)
      setResult(json.message)
    } catch {
      setError('Error de conexion')
    } finally {
      setProcessing(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="animate-spin h-10 w-10 border-4 border-red-600 border-t-transparent rounded-full" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">No se puede procesar</h1>
          <p className="text-gray-600">{error}</p>
        </div>
      </div>
    )
  }

  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">Planilla Rechazada</h1>
          <p className="text-gray-600">{result}</p>
          <p className="text-sm text-gray-400 mt-4">Puedes cerrar esta pagina</p>
        </div>
      </div>
    )
  }

  if (!data) return null

  const { planilla, planillaType, approverName } = data
  const isMovilidad = planillaType === 'MOVILIDAD'
  const tipoLabel = isMovilidad ? 'Planilla de Movilidad' : 'Gasto Reparable'
  const campos = isMovilidad ? CAMPOS_MOVILIDAD : CAMPOS_GASTO

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-red-600 to-rose-600 text-white p-6">
          <h1 className="text-xl font-bold">Rechazar {tipoLabel}</h1>
          <p className="text-red-100 text-sm mt-1">Hola {approverName}</p>
        </div>

        {/* Resumen */}
        <div className="p-6 space-y-4">
          <div className="bg-gray-50 rounded-xl p-4 space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-gray-500">Planilla</span>
              <span className="font-semibold text-gray-900">{planilla.nroPlanilla || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-gray-500">Colaborador</span>
              <span className="font-medium text-gray-900">{planilla.nombresApellidos}</span>
            </div>
            <div className="flex justify-between pt-2 border-t">
              <span className="text-sm font-semibold text-gray-700">Total</span>
              <span className="text-lg font-bold text-gray-900">S/ {Number(planilla.totalGeneral).toFixed(2)}</span>
            </div>
          </div>

          {/* Motivo de rechazo */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Motivo del rechazo *</label>
            <textarea
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
              placeholder="Explique el motivo del rechazo..."
              rows={3}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-red-500 focus:border-red-500 text-gray-900 bg-white resize-none"
            />
          </div>

          {/* Campos con error */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Campos con error (opcional)</label>
            <div className="grid grid-cols-2 gap-2">
              {campos.map((campo) => (
                <label
                  key={campo.id}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border-2 cursor-pointer transition-colors text-sm ${
                    camposConError.includes(campo.id)
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={camposConError.includes(campo.id)}
                    onChange={() => toggleCampo(campo.id)}
                    className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                  />
                  {campo.label}
                </label>
              ))}
            </div>
          </div>

          {/* Botón de rechazo */}
          <button
            onClick={handleReject}
            disabled={processing || !comentarios.trim()}
            className="w-full py-4 bg-gradient-to-r from-red-600 to-rose-600 text-white rounded-xl font-bold text-lg hover:from-red-700 hover:to-rose-700 disabled:opacity-50 transition-all shadow-lg"
          >
            {processing ? 'Procesando...' : 'Confirmar Rechazo'}
          </button>
        </div>
      </div>
    </div>
  )
}
