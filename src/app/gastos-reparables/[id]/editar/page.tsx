'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useParams } from 'next/navigation'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'

interface GastoReparableItem {
  id?: string
  dia?: number
  mes?: number
  anio?: number
  fechaGasto: string
  tipoDoc: string
  concepto: string
  tipoGasto: string
  importe: number
}

export default function EditarGastoReparablePage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const params = useParams()
  const planillaId = params.id as string

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [planilla, setPlanilla] = useState<any>(null)

  // Datos del formulario
  const [nroPlanilla, setNroPlanilla] = useState('')
  const [razonSocial, setRazonSocial] = useState('')
  const [ruc, setRuc] = useState('')
  const [periodo, setPeriodo] = useState('')
  const [fechaEmision, setFechaEmision] = useState('')
  const [nombresApellidos, setNombresApellidos] = useState('')
  const [cargo, setCargo] = useState('')
  const [dni, setDni] = useState('')
  const [centroCosto, setCentroCosto] = useState('')
  const [items, setItems] = useState<GastoReparableItem[]>([])

  const [camposConError, setCamposConError] = useState<string[]>([])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    }
  }, [status, router])

  useEffect(() => {
    if (status === 'authenticated' && planillaId) {
      cargarPlanilla()
    }
  }, [status, planillaId])

  const cargarPlanilla = async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl(`/api/gastos-reparables/${planillaId}`))
      const data = await response.json()

      if (!data.success) {
        toast.error('Error al cargar la planilla')
        router.push('/')
        return
      }

      const p = data.planilla

      // Verificar permisos de edicion
      const adminRoles = ['SUPER_ADMIN', 'VERIFICADOR', 'ORG_ADMIN', 'STAFF']
      const isAdmin = adminRoles.includes(session?.user?.role || '')
      const isCreator = p.userId === session?.user?.id

      if (!isAdmin && !isCreator) {
        toast.warning('No tienes permisos para editar esta planilla')
        router.push('/')
        return
      }

      const editableStates = isAdmin ? ['RECHAZADA', 'PENDIENTE_APROBACION'] : ['RECHAZADA']

      if (!editableStates.includes(p.estadoAprobacion)) {
        const msg = isAdmin
          ? 'Solo puedes editar planillas pendientes o rechazadas'
          : 'Solo puedes editar planillas rechazadas'
        toast.warning(msg)
        router.push('/')
        return
      }

      setPlanilla(p)
      setNroPlanilla(p.nroPlanilla || '')
      setRazonSocial(p.razonSocial || '')
      setRuc(p.ruc || '')
      setPeriodo(p.periodo || '')
      setFechaEmision(p.fechaEmision ? new Date(p.fechaEmision).toISOString().split('T')[0] : '')
      setNombresApellidos(p.nombresApellidos || '')
      setCargo(p.cargo || '')
      setDni(p.dni || '')
      setCentroCosto(p.centroCosto || '')

      // Cargar items
      if (p.items && p.items.length > 0) {
        setItems(
          p.items.map((item: any) => ({
            id: item.id,
            dia: item.dia,
            mes: item.mes,
            anio: item.anio,
            fechaGasto: item.fechaGasto ? new Date(item.fechaGasto).toISOString().split('T')[0] : '',
            tipoDoc: item.tipoDoc || '',
            concepto: item.concepto || '',
            tipoGasto: item.tipoGasto || '',
            importe: item.importe || 0,
          }))
        )
      }

      // Cargar campos con error
      if (p.camposConError && Array.isArray(p.camposConError)) {
        setCamposConError(p.camposConError)
      }
    } catch (error) {
      console.error('Error cargando planilla:', error)
      toast.error('Error al cargar la planilla')
      router.push('/')
    } finally {
      setLoading(false)
    }
  }

  const agregarItem = () => {
    setItems([
      ...items,
      {
        fechaGasto: new Date().toISOString().split('T')[0],
        tipoDoc: '',
        concepto: '',
        tipoGasto: '',
        importe: 0,
      },
    ])
  }

  const eliminarItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index))
  }

  const actualizarItem = (index: number, campo: keyof GastoReparableItem, valor: any) => {
    const nuevosItems = [...items]
    nuevosItems[index] = { ...nuevosItems[index], [campo]: valor }
    setItems(nuevosItems)
  }

  const calcularTotal = () => {
    return items.reduce((sum, item) => sum + (item.importe || 0), 0)
  }

  const handleGuardar = async () => {
    if (!nombresApellidos || !cargo || !dni) {
      toast.warning('Por favor completa los campos obligatorios')
      return
    }

    if (items.length === 0) {
      toast.warning('Debes agregar al menos un item de gasto')
      return
    }

    try {
      setSaving(true)

      const response = await fetch(apiUrl(`/api/gastos-reparables/${planillaId}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nroPlanilla,
          razonSocial,
          ruc,
          periodo,
          fechaEmision,
          nombresApellidos,
          cargo,
          dni,
          centroCosto,
          items,
          totalGeneral: calcularTotal(),
        }),
      })

      const data = await response.json()

      if (data.success) {
        toast.success('Planilla actualizada correctamente. Ahora esta pendiente de aprobacion nuevamente.')
        router.push('/')
      } else {
        toast.error(data.error || 'Error al actualizar la planilla')
      }
    } catch (error: any) {
      toast.error(error.message || 'Error al actualizar')
    } finally {
      setSaving(false)
    }
  }

  const tieneCampoError = (campo: string) => {
    return camposConError.includes(campo)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-orange-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-rose-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Cargando planilla...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-orange-50 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <button
            onClick={() => router.push('/')}
            className="mb-4 flex items-center gap-2 px-4 py-2 bg-white hover:bg-gray-50 text-gray-700 rounded-xl font-medium transition-colors shadow-sm border border-gray-200"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Regresar
          </button>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">Editar Gasto Reparable</h1>
          <p className="text-gray-600">Planilla N° {nroPlanilla} - Corrige los campos y vuelve a enviar</p>
        </div>

        {/* Alerta de campos con error */}
        {camposConError.length > 0 && (
          <div className="mb-6 bg-red-50 border-2 border-red-300 rounded-xl p-6">
            <h3 className="font-bold text-red-900 mb-2 flex items-center gap-2">
              <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
              Campos con errores detectados
            </h3>
            <p className="text-sm text-red-800 mb-2">El aprobador marco los siguientes campos como incorrectos:</p>
            <div className="flex flex-wrap gap-2">
              {camposConError.map((campo) => (
                <span key={campo} className="bg-red-200 text-red-900 px-3 py-1 rounded-full text-xs font-medium">
                  {campo.replace('_', ' ')}
                </span>
              ))}
            </div>
          </div>
        )}

        {planilla?.comentariosAprobacion && (
          <div className="mb-6 bg-yellow-50 border border-yellow-300 rounded-xl p-4">
            <p className="font-semibold text-yellow-900">Comentarios del aprobador:</p>
            <p className="text-yellow-800 mt-1">{planilla.comentariosAprobacion}</p>
          </div>
        )}

        {/* Formulario */}
        <div className="bg-white rounded-2xl shadow-lg p-6 md:p-8 space-y-6">
          {/* Datos de la Planilla */}
          <div>
            <h3 className="font-bold text-gray-900 mb-4">Datos de la Planilla</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  N Planilla {tieneCampoError('nroPlanilla') && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="text"
                  value={nroPlanilla}
                  onChange={(e) => setNroPlanilla(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('nroPlanilla') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                  readOnly
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Razon Social {tieneCampoError('razonSocial') && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="text"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('razonSocial') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  RUC {tieneCampoError('ruc') && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="text"
                  value={ruc}
                  onChange={(e) => setRuc(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('ruc') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Periodo {tieneCampoError('periodo') && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="text"
                  value={periodo}
                  onChange={(e) => setPeriodo(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('periodo') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                  placeholder="Ej: 2024-12"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Fecha Emision {tieneCampoError('fechaEmision') && <span className="text-red-600">*</span>}
                </label>
                <input
                  type="date"
                  value={fechaEmision}
                  onChange={(e) => setFechaEmision(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('fechaEmision') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                />
              </div>
            </div>
          </div>

          {/* Datos del Trabajador */}
          <div>
            <h3 className="font-bold text-gray-900 mb-4">Datos del Trabajador</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nombres y Apellidos *{' '}
                  {tieneCampoError('nombresApellidos') && <span className="text-red-600">ERROR</span>}
                </label>
                <input
                  type="text"
                  value={nombresApellidos}
                  onChange={(e) => setNombresApellidos(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('nombresApellidos') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Cargo * {tieneCampoError('cargo') && <span className="text-red-600">ERROR</span>}
                </label>
                <input
                  type="text"
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('cargo') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  DNI * {tieneCampoError('dni') && <span className="text-red-600">ERROR</span>}
                </label>
                <input
                  type="text"
                  value={dni}
                  onChange={(e) => setDni(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('dni') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Centro de Costo {tieneCampoError('centroCosto') && <span className="text-red-600">ERROR</span>}
                </label>
                <input
                  type="text"
                  value={centroCosto}
                  onChange={(e) => setCentroCosto(e.target.value)}
                  className={`w-full px-4 py-2 border rounded-lg text-gray-900 ${tieneCampoError('centroCosto') ? 'border-red-500 bg-red-50' : 'border-gray-300'}`}
                />
              </div>
            </div>
          </div>

          {/* Items de Gasto */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-gray-900">Items de Gasto</h3>
              <button
                onClick={agregarItem}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-medium transition-colors"
              >
                + Agregar Item
              </button>
            </div>

            {items.length === 0 ? (
              <div className="text-center py-8 bg-gray-50 rounded-xl border-2 border-dashed border-gray-300">
                <p className="text-gray-500">No hay items de gasto. Haz clic en "Agregar Item" para comenzar.</p>
              </div>
            ) : (
              items.map((item, index) => (
                <div
                  key={index}
                  className={`mb-4 p-4 border-2 rounded-xl ${tieneCampoError(`item_${index}`) ? 'border-red-500 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-semibold text-gray-800">
                      Item {index + 1}{' '}
                      {tieneCampoError(`item_${index}`) && <span className="text-red-600">- ERROR</span>}
                    </h4>
                    <button
                      onClick={() => eliminarItem(index)}
                      className="text-red-600 hover:text-red-700 text-sm font-medium"
                    >
                      Eliminar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Fecha</label>
                      <input
                        type="date"
                        value={item.fechaGasto}
                        onChange={(e) => actualizarItem(index, 'fechaGasto', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Tipo Documento</label>
                      <select
                        value={item.tipoDoc}
                        onChange={(e) => actualizarItem(index, 'tipoDoc', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900"
                      >
                        <option value="">Seleccionar...</option>
                        <option value="FACTURA">Factura</option>
                        <option value="BOLETA">Boleta</option>
                        <option value="TICKET">Ticket</option>
                        <option value="RECIBO">Recibo</option>
                        <option value="OTRO">Otro</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Tipo Gasto</label>
                      <select
                        value={item.tipoGasto}
                        onChange={(e) => actualizarItem(index, 'tipoGasto', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900"
                      >
                        <option value="">Seleccionar...</option>
                        <option value="ALIMENTACION">Alimentacion</option>
                        <option value="TRANSPORTE">Transporte</option>
                        <option value="HOSPEDAJE">Hospedaje</option>
                        <option value="COMBUSTIBLE">Combustible</option>
                        <option value="PEAJE">Peaje</option>
                        <option value="ESTACIONAMIENTO">Estacionamiento</option>
                        <option value="TELEFONIA">Telefonia</option>
                        <option value="UTILES">Utiles de oficina</option>
                        <option value="OTROS">Otros</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Concepto / Descripcion</label>
                      <input
                        type="text"
                        value={item.concepto}
                        onChange={(e) => actualizarItem(index, 'concepto', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900"
                        placeholder="Ej: Almuerzo con cliente, Taxi a reunion, etc."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Importe (S/)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={item.importe}
                        onChange={(e) => actualizarItem(index, 'importe', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 font-bold"
                      />
                    </div>
                  </div>
                </div>
              ))
            )}

            {/* Total */}
            {items.length > 0 && (
              <div className="mt-4 p-4 bg-rose-600 text-white rounded-xl">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-lg">TOTAL ({items.length} items):</span>
                  <span className="font-bold text-2xl">S/ {calcularTotal().toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Botones */}
          <div className="flex gap-4 pt-6">
            <button
              onClick={() => router.push('/')}
              className="flex-1 px-6 py-3 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleGuardar}
              disabled={saving}
              className="flex-1 bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-700 hover:to-orange-700 text-white py-3 rounded-xl font-semibold transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Guardando...' : 'Guardar y Enviar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
