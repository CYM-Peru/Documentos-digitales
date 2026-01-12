'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

interface Sede {
  id: string
  nombre: string
  codigo: string
  codLocal: string | null
}

interface User {
  id: string
  name: string
  email: string
  username: string | null
  sede: Sede | null
}

interface Movimiento {
  id: string
  tipo: string
  monto: number
  saldoAnterior: number
  saldoNuevo: number
  descripcion: string | null
  createdAt: string
  referenciaId: string | null
  referenciaTipo: string | null
}

interface Saldo {
  id: string
  userId: string
  nombreTienda: string
  montoAsignado: number
  saldoActual: number
  fechaAsignacion: string
  activo: boolean
  user: User
  movimientos: Movimiento[]
}

export default function SaldosPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [saldos, setSaldos] = useState<Saldo[]>([])
  const [filteredSaldos, setFilteredSaldos] = useState<Saldo[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [sedeFilter, setSedeFilter] = useState<'all' | 'lima' | 'provincia'>('all')

  // Modal de asignación/recarga
  const [showAsignacionModal, setShowAsignacionModal] = useState(false)
  const [selectedSaldo, setSelectedSaldo] = useState<Saldo | null>(null)
  const [accion, setAccion] = useState<'ASIGNAR' | 'RECARGAR' | 'AJUSTAR'>('RECARGAR')
  const [monto, setMonto] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [processingAsignacion, setProcessingAsignacion] = useState(false)

  // Modal de historial
  const [showHistorialModal, setShowHistorialModal] = useState(false)
  const [historialSaldo, setHistorialSaldo] = useState<Saldo | null>(null)
  const [loadingHistorial, setLoadingHistorial] = useState(false)

  // Determinar permisos de edición
  const canEdit = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR'].includes(session?.user?.role || '')

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    } else if (status === 'authenticated') {
      const canAccess = ['SUPER_ADMIN', 'ORG_ADMIN', 'STAFF', 'APROBADOR'].includes(session.user.role)
      if (!canAccess) {
        router.push('/')
      } else {
        loadSaldos()
      }
    }
  }, [status, router, session])

  // Filtrar saldos cuando cambie el término de búsqueda o el filtro de sede
  useEffect(() => {
    let filtered = [...saldos]

    // Filtrar por término de búsqueda
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase()
      filtered = filtered.filter(saldo =>
        saldo.nombreTienda.toLowerCase().includes(term) ||
        saldo.user.name.toLowerCase().includes(term) ||
        saldo.user.email.toLowerCase().includes(term)
      )
    }

    // Filtrar por sede
    if (sedeFilter !== 'all') {
      filtered = filtered.filter(saldo => {
        const sedeCodigo = saldo.user.sede?.codigo?.toUpperCase() || ''
        if (sedeFilter === 'lima') {
          return sedeCodigo.includes('LIMA') || sedeCodigo === 'LURIN' || sedeCodigo === 'ARICA'
        } else if (sedeFilter === 'provincia') {
          return !sedeCodigo.includes('LIMA') && sedeCodigo !== 'LURIN' && sedeCodigo !== 'ARICA' && sedeCodigo !== ''
        }
        return true
      })
    }

    setFilteredSaldos(filtered)
  }, [searchTerm, sedeFilter, saldos])

  const loadSaldos = async () => {
    try {
      const response = await fetch('/api/saldos')
      const data = await response.json()
      setSaldos(data || [])
    } catch (error) {
      console.error('Error loading saldos:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleOpenAsignacionModal = (saldo: Saldo, accionTipo: 'ASIGNAR' | 'RECARGAR' | 'AJUSTAR') => {
    setSelectedSaldo(saldo)
    setAccion(accionTipo)
    setMonto('')
    setDescripcion('')
    setShowAsignacionModal(true)
  }

  const handleAsignacion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSaldo || !monto) return

    const montoNumerico = parseFloat(monto)
    if (isNaN(montoNumerico) || montoNumerico <= 0) {
      alert('El monto debe ser un número positivo')
      return
    }

    setProcessingAsignacion(true)

    try {
      const response = await fetch(`/api/saldos/${selectedSaldo.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion,
          monto: montoNumerico,
          descripcion: descripcion.trim() || undefined
        })
      })

      const result = await response.json()

      if (response.ok) {
        alert(result.message || 'Operación exitosa')
        setShowAsignacionModal(false)
        setSelectedSaldo(null)
        setMonto('')
        setDescripcion('')
        await loadSaldos()
      } else {
        alert(result.error || 'Error al procesar la operación')
      }
    } catch (error) {
      console.error('Error en asignación:', error)
      alert('Error al procesar la operación')
    } finally {
      setProcessingAsignacion(false)
    }
  }

  const handleVerHistorial = async (saldo: Saldo) => {
    setHistorialSaldo(null)
    setShowHistorialModal(true)
    setLoadingHistorial(true)

    try {
      const response = await fetch(`/api/saldos/${saldo.id}`)
      const data = await response.json()
      setHistorialSaldo(data)
    } catch (error) {
      console.error('Error loading historial:', error)
      alert('Error al cargar el historial')
    } finally {
      setLoadingHistorial(false)
    }
  }

  // Calcular estadísticas
  const totalAsignado = filteredSaldos.reduce((sum, s) => sum + s.montoAsignado, 0)
  const totalDisponible = filteredSaldos.reduce((sum, s) => sum + s.saldoActual, 0)
  const numeroTiendas = filteredSaldos.length

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: 'PEN',
      minimumFractionDigits: 2
    }).format(amount)
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getTipoMovimientoLabel = (tipo: string) => {
    const labels: { [key: string]: string } = {
      'ASIGNACION_INICIAL': 'Asignación Inicial',
      'RECARGA': 'Recarga',
      'GASTO': 'Gasto',
      'AJUSTE_MANUAL': 'Ajuste Manual',
      'DEVOLUCION': 'Devolución'
    }
    return labels[tipo] || tipo
  }

  const getTipoMovimientoColor = (tipo: string) => {
    const colors: { [key: string]: string } = {
      'ASIGNACION_INICIAL': 'bg-blue-100 text-blue-700',
      'RECARGA': 'bg-green-100 text-green-700',
      'GASTO': 'bg-red-100 text-red-700',
      'AJUSTE_MANUAL': 'bg-amber-100 text-amber-700',
      'DEVOLUCION': 'bg-purple-100 text-purple-700'
    }
    return colors[tipo] || 'bg-gray-100 text-gray-700'
  }

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-100 via-purple-50 to-pink-100 flex items-center justify-center">
        <div className="animate-spin h-12 w-12 border-4 border-indigo-600 border-t-transparent rounded-full"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-100 via-purple-50 to-pink-100">
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="bg-white rounded-3xl p-6 mb-6 shadow-lg">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Panel de Saldos de Caja Chica</h1>
              <p className="text-gray-600 mt-1">Gestiona los saldos de las tiendas</p>
            </div>
            <button
              onClick={() => router.push('/admin')}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
            >
              Volver
            </button>
          </div>
        </div>

        {/* Resumen en Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <div className="bg-white rounded-2xl p-6 shadow-lg border-l-4 border-indigo-500">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium mb-1">Total Asignado</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(totalAsignado)}</p>
              </div>
              <div className="bg-indigo-100 p-3 rounded-full">
                <svg className="w-8 h-8 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 shadow-lg border-l-4 border-green-500">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium mb-1">Total Disponible</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(totalDisponible)}</p>
              </div>
              <div className="bg-green-100 p-3 rounded-full">
                <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 shadow-lg border-l-4 border-purple-500">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-600 text-sm font-medium mb-1">Número de Tiendas</p>
                <p className="text-2xl font-bold text-gray-900">{numeroTiendas}</p>
              </div>
              <div className="bg-purple-100 p-3 rounded-full">
                <svg className="w-8 h-8 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Filtros y Búsqueda */}
        <div className="bg-white rounded-3xl p-6 mb-6 shadow-lg">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-gray-700 mb-2">Buscar tienda</label>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre, email..."
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white"
              />
            </div>
            <div className="w-full md:w-64">
              <label className="block text-sm font-semibold text-gray-700 mb-2">Filtrar por sede</label>
              <select
                value={sedeFilter}
                onChange={(e) => setSedeFilter(e.target.value as 'all' | 'lima' | 'provincia')}
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white"
              >
                <option value="all">Todas las sedes</option>
                <option value="lima">Tiendas Lima</option>
                <option value="provincia">Tiendas Provincia</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tabla de Saldos */}
        <div className="bg-white rounded-3xl shadow-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white">
                <tr>
                  <th className="px-4 py-4 text-left font-semibold">Tienda</th>
                  <th className="px-4 py-4 text-left font-semibold">Email</th>
                  <th className="px-4 py-4 text-left font-semibold">Sede</th>
                  <th className="px-4 py-4 text-right font-semibold">Monto Asignado</th>
                  <th className="px-4 py-4 text-right font-semibold">Saldo Actual</th>
                  <th className="px-4 py-4 text-left font-semibold">Última Actualización</th>
                  <th className="px-4 py-4 text-center font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredSaldos.map((saldo) => {
                  const porcentajeUsado = saldo.montoAsignado > 0
                    ? ((saldo.montoAsignado - saldo.saldoActual) / saldo.montoAsignado) * 100
                    : 0
                  const colorSaldo = porcentajeUsado > 80 ? 'text-red-600' : porcentajeUsado > 50 ? 'text-amber-600' : 'text-green-600'

                  return (
                    <tr
                      key={saldo.id}
                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                      onClick={() => handleVerHistorial(saldo)}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{saldo.nombreTienda}</div>
                        <div className="text-sm text-gray-500">{saldo.user.name}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 text-sm">{saldo.user.email}</td>
                      <td className="px-4 py-3 text-gray-600 text-sm">
                        {saldo.user.sede?.nombre || <span className="text-gray-400">Sin sede</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-900">
                        {formatCurrency(saldo.montoAsignado)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className={`font-bold ${colorSaldo}`}>
                          {formatCurrency(saldo.saldoActual)}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          {porcentajeUsado.toFixed(0)}% usado
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600 text-sm">
                        {formatDate(saldo.fechaAsignacion)}
                      </td>
                      <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-2 justify-center flex-wrap">
                          {canEdit && (
                            <>
                              <button
                                onClick={() => handleOpenAsignacionModal(saldo, 'RECARGAR')}
                                className="px-3 py-1.5 bg-green-50 text-green-600 rounded-lg text-sm font-semibold hover:bg-green-100 transition-colors"
                                title="Recargar saldo"
                              >
                                Recargar
                              </button>
                              <button
                                onClick={() => handleOpenAsignacionModal(saldo, 'AJUSTAR')}
                                className="px-3 py-1.5 bg-amber-50 text-amber-600 rounded-lg text-sm font-semibold hover:bg-amber-100 transition-colors"
                                title="Ajustar saldo"
                              >
                                Ajustar
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleVerHistorial(saldo)}
                            className="px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-sm font-semibold hover:bg-blue-100 transition-colors"
                            title="Ver historial"
                          >
                            Historial
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filteredSaldos.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              {searchTerm || sedeFilter !== 'all'
                ? 'No se encontraron tiendas con los filtros aplicados'
                : 'No hay saldos registrados'}
            </div>
          )}
        </div>
      </div>

      {/* Modal de Asignación/Recarga */}
      {showAsignacionModal && selectedSaldo && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowAsignacionModal(false)
              setSelectedSaldo(null)
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl relative z-[51]">
            <div className={`p-6 rounded-t-3xl text-white ${
              accion === 'ASIGNAR' ? 'bg-gradient-to-r from-blue-600 to-indigo-600' :
              accion === 'RECARGAR' ? 'bg-gradient-to-r from-green-600 to-emerald-600' :
              'bg-gradient-to-r from-amber-600 to-orange-600'
            }`}>
              <h3 className="font-bold text-xl">
                {accion === 'ASIGNAR' && 'Asignar Saldo Inicial'}
                {accion === 'RECARGAR' && 'Recargar Saldo'}
                {accion === 'AJUSTAR' && 'Ajustar Saldo'}
              </h3>
              <p className="text-white/80 text-sm mt-1">{selectedSaldo.nombreTienda}</p>
            </div>
            <form onSubmit={handleAsignacion} className="p-6">
              <div className="space-y-4">
                <div className="bg-gray-50 p-4 rounded-xl">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-gray-600">Saldo Actual:</span>
                    <span className="font-bold text-gray-900">{formatCurrency(selectedSaldo.saldoActual)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Monto Asignado:</span>
                    <span className="font-semibold text-gray-700">{formatCurrency(selectedSaldo.montoAsignado)}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Tipo de Operación
                  </label>
                  <select
                    value={accion}
                    onChange={(e) => setAccion(e.target.value as 'ASIGNAR' | 'RECARGAR' | 'AJUSTAR')}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white"
                  >
                    <option value="ASIGNAR">Asignación Inicial (establece nuevo monto base)</option>
                    <option value="RECARGAR">Recarga (suma al saldo actual)</option>
                    <option value="AJUSTAR">Ajuste Manual (puede ser + o -)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Monto (S/) *
                  </label>
                  <input
                    type="number"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white"
                    required
                    autoFocus
                  />
                  {monto && (
                    <p className="text-sm text-gray-500 mt-1">
                      Nuevo saldo: {formatCurrency(
                        accion === 'ASIGNAR' ? parseFloat(monto) || 0 :
                        selectedSaldo.saldoActual + (parseFloat(monto) || 0)
                      )}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Descripción (opcional)
                  </label>
                  <textarea
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Motivo del ajuste o comentario adicional..."
                    rows={3}
                    className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white resize-none"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowAsignacionModal(false)
                    setSelectedSaldo(null)
                  }}
                  className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processingAsignacion}
                  className={`flex-1 px-4 py-3 text-white rounded-xl font-semibold disabled:opacity-50 transition-all shadow-lg ${
                    accion === 'ASIGNAR' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700' :
                    accion === 'RECARGAR' ? 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700' :
                    'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700'
                  }`}
                >
                  {processingAsignacion ? 'Procesando...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Historial */}
      {showHistorialModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowHistorialModal(false)
              setHistorialSaldo(null)
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl relative z-[51] max-h-[90vh] overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6 rounded-t-3xl">
              <h3 className="font-bold text-xl">Historial de Movimientos</h3>
              {historialSaldo && (
                <>
                  <p className="text-white/80 text-sm mt-1">{historialSaldo.nombreTienda}</p>
                  <div className="mt-3 flex gap-4 text-sm">
                    <div>
                      <span className="text-white/70">Saldo Actual: </span>
                      <span className="font-bold">{formatCurrency(historialSaldo.saldoActual)}</span>
                    </div>
                    <div>
                      <span className="text-white/70">Total Asignado: </span>
                      <span className="font-bold">{formatCurrency(historialSaldo.montoAsignado)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loadingHistorial && (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin h-8 w-8 border-4 border-indigo-600 border-t-transparent rounded-full"></div>
                </div>
              )}

              {!loadingHistorial && historialSaldo && (
                <div className="space-y-3">
                  {historialSaldo.movimientos.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      No hay movimientos registrados
                    </div>
                  ) : (
                    historialSaldo.movimientos.map((mov) => (
                      <div key={mov.id} className="bg-gray-50 rounded-xl p-4 border-l-4 border-indigo-500">
                        <div className="flex items-start justify-between flex-wrap gap-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getTipoMovimientoColor(mov.tipo)}`}>
                                {getTipoMovimientoLabel(mov.tipo)}
                              </span>
                              <span className={`font-bold ${mov.monto >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {mov.monto >= 0 ? '+' : ''}{formatCurrency(mov.monto)}
                              </span>
                            </div>
                            {mov.descripcion && (
                              <p className="text-sm text-gray-600 mt-2">{mov.descripcion}</p>
                            )}
                            <div className="flex gap-4 text-xs text-gray-500 mt-2">
                              <span>Anterior: {formatCurrency(mov.saldoAnterior)}</span>
                              <span>Nuevo: {formatCurrency(mov.saldoNuevo)}</span>
                            </div>
                          </div>
                          <div className="text-right text-sm text-gray-500">
                            {formatDate(mov.createdAt)}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="p-6 border-t border-gray-200">
              <button
                onClick={() => {
                  setShowHistorialModal(false)
                  setHistorialSaldo(null)
                }}
                className="w-full px-4 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl font-semibold hover:from-indigo-700 hover:to-purple-700 transition-all shadow-lg"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
