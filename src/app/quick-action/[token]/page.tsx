'use client'

import { useEffect, useState } from 'react'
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

export default function QuickActionPage() {
  const params = useParams()
  const token = params.token as string

  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<PlanillaData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [done, setDone] = useState(false)
  const [result, setResult] = useState<string | null>(null)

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

      // Si ya no está pendiente, mostrar mensaje
      if (json.planilla.estadoAprobacion !== 'PENDIENTE_APROBACION') {
        setError(`Esta planilla ya fue ${json.planilla.estadoAprobacion.toLowerCase().replace('_', ' ')}`)
      }
    } catch {
      setError('Error de conexion')
    } finally {
      setLoading(false)
    }
  }

  const handleConfirm = async () => {
    setProcessing(true)
    try {
      const res = await fetch(apiUrl(`/api/quick-action/${token}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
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
        <div className="animate-spin h-10 w-10 border-4 border-blue-600 border-t-transparent rounded-full" />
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
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">Listo</h1>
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
  const items = isMovilidad ? planilla.gastos : planilla.items

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-green-600 to-emerald-600 text-white p-6">
          <h1 className="text-xl font-bold">Aprobar {tipoLabel}</h1>
          <p className="text-green-100 text-sm mt-1">Hola {approverName}</p>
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
            <div className="flex justify-between">
              <span className="text-sm text-gray-500">DNI</span>
              <span className="text-gray-700">{planilla.dni}</span>
            </div>
            {planilla.periodo && (
              <div className="flex justify-between">
                <span className="text-sm text-gray-500">Periodo</span>
                <span className="text-gray-700">{planilla.periodo}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t">
              <span className="text-sm font-semibold text-gray-700">Total</span>
              <span className="text-lg font-bold text-green-700">S/ {Number(planilla.totalGeneral).toFixed(2)}</span>
            </div>
          </div>

          {/* Items */}
          {items && items.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2">
                Detalle ({items.length} {isMovilidad ? 'gasto(s)' : 'item(s)'})
              </h3>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm bg-gray-50 rounded-lg px-3 py-2">
                    <span className="text-gray-600 truncate mr-2">
                      {isMovilidad
                        ? (item as { destino?: string; motivo?: string }).destino ||
                          (item as { motivo?: string }).motivo ||
                          `Gasto ${i + 1}`
                        : (item as { concepto?: string }).concepto || `Item ${i + 1}`}
                    </span>
                    <span className="font-medium text-gray-900 whitespace-nowrap">
                      S/{' '}
                      {Number(
                        isMovilidad
                          ? (item as { montoViaje: number | string }).montoViaje
                          : (item as { importe: number | string }).importe
                      ).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Botón de confirmación */}
          <button
            onClick={handleConfirm}
            disabled={processing}
            className="w-full py-4 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl font-bold text-lg hover:from-green-700 hover:to-emerald-700 disabled:opacity-50 transition-all shadow-lg"
          >
            {processing ? 'Procesando...' : 'Confirmar Aprobacion'}
          </button>
        </div>
      </div>
    </div>
  )
}
