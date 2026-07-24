'use client'

import { toast } from '@/lib/toast'
import { memo, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import type { Rendicion, Saldo } from '@/types/dashboard'
import { Store, RefreshCw, FileText, DollarSign, Plus, TrendingDown, TrendingUp } from '@/lib/icons'
import { apiUrl } from '@/lib/api-url'

interface SaldosPanelProps {
  saldos: Saldo[]
  loadingSaldos: boolean
  rendiciones: Rendicion[]
  saldosFiltroCajaChica: string
  saldosFiltroTienda: string
  saldosFiltroSede: 'todas' | 'lima' | 'provincia'
  saldosSortColumn: string
  saldosSortDirection: 'asc' | 'desc'
  userRole: string
  onLoadSaldos: () => void
  onSetFiltroCajaChica: (value: string) => void
  onSetFiltroTienda: (value: string) => void
  onSetFiltroSede: (value: 'todas' | 'lima' | 'provincia') => void
  onSetSortColumn: (column: string) => void
  onSetSortDirection: (direction: 'asc' | 'desc') => void
  onLoadDocumentosTienda: (saldo: Saldo) => void
}

type ModalAction = 'ASIGNAR' | 'RECARGAR' | 'AJUSTAR' | null

export const SaldosPanel = memo(function SaldosPanel({
  saldos,
  loadingSaldos,
  rendiciones,
  saldosFiltroCajaChica,
  saldosFiltroTienda,
  saldosFiltroSede,
  saldosSortColumn,
  saldosSortDirection,
  userRole,
  onLoadSaldos,
  onSetFiltroCajaChica,
  onSetFiltroTienda,
  onSetFiltroSede,
  onSetSortColumn,
  onSetSortDirection,
  onLoadDocumentosTienda,
}: SaldosPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  // Estado del modal de saldo
  const [modalAction, setModalAction] = useState<ModalAction>(null)
  const [selectedSaldo, setSelectedSaldo] = useState<Saldo | null>(null)
  const [montoInput, setMontoInput] = useState('')
  const [descripcionInput, setDescripcionInput] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (panelRef.current) {
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, height: 0 },
        { opacity: 1, height: 'auto', duration: 0.3, ease: 'power2.out' }
      )
    }
  }, [])

  const handleSort = (column: string) => {
    if (saldosSortColumn === column) {
      onSetSortDirection(saldosSortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      onSetSortColumn(column)
      onSetSortDirection('asc')
    }
  }

  // Abrir modal de acción
  const openModal = (saldo: Saldo, action: ModalAction) => {
    setSelectedSaldo(saldo)
    setModalAction(action)
    setMontoInput('')
    setDescripcionInput('')
  }

  // Ejecutar acción de saldo
  const handleSubmitSaldo = async () => {
    if (!selectedSaldo || !modalAction || !montoInput) return
    const monto = parseFloat(montoInput)
    if (isNaN(monto) || monto <= 0) return

    setSubmitting(true)
    try {
      const response = await fetch(apiUrl(`/api/saldos/${selectedSaldo.id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: modalAction,
          monto: modalAction === 'AJUSTAR' ? monto : monto, // Siempre positivo desde el input
          descripcion: descripcionInput || undefined,
        }),
      })

      if (response.ok) {
        setModalAction(null)
        setSelectedSaldo(null)
        onLoadSaldos()
      } else {
        const err = await response.json()
        toast.error(err.error || 'Error al procesar la acción')
      }
    } catch {
      toast.error('Error de conexión')
    } finally {
      setSubmitting(false)
    }
  }

  // Aplicar filtros y ordenamiento
  const getFilteredAndSortedSaldos = () => {
    const filtered = saldos.filter((s) => {
      if (saldosFiltroCajaChica && s.codLocal !== saldosFiltroCajaChica) return false
      if (saldosFiltroTienda) {
        const tiendaMatch = s.nombreTienda === saldosFiltroTienda
        const emailMatch = s.user?.email === saldosFiltroTienda
        if (!tiendaMatch && !emailMatch) return false
      }
      if (saldosFiltroSede !== 'todas') {
        const codLocal = s.user?.sede?.codLocal || ''
        const codLocalNum = parseInt(codLocal) || 0
        const codLocalesLima = [2, 3, 7, 8, 16, 20, 36, 40, 48, 54, 57, 61]
        const esLima = codLocalesLima.includes(codLocalNum)
        if (saldosFiltroSede === 'lima' && !esLima) return false
        if (saldosFiltroSede === 'provincia' && esLima) return false
      }
      return true
    })

    filtered.sort((a, b) => {
      let aVal: string | number, bVal: string | number
      switch (saldosSortColumn) {
        case 'nombreTienda':
          aVal = a.nombreTienda || ''
          bVal = b.nombreTienda || ''
          break
        case 'sede':
          aVal = a.user?.sede?.nombre || ''
          bVal = b.user?.sede?.nombre || ''
          break
        case 'codLocal':
          aVal = a.user?.sede?.codLocal || ''
          bVal = b.user?.sede?.codLocal || ''
          break
        case 'nroCajaChica':
          aVal = a.nroCajaChica || 0
          bVal = b.nroCajaChica || 0
          break
        case 'montoAsignado':
          aVal = a.montoAsignado || 0
          bVal = b.montoAsignado || 0
          break
        case 'saldoActual':
          aVal = a.saldoActual || 0
          bVal = b.saldoActual || 0
          break
        default:
          aVal = a.nombreTienda || ''
          bVal = b.nombreTienda || ''
      }
      if (typeof aVal === 'string') {
        const comparison = aVal.localeCompare(bVal as string)
        return saldosSortDirection === 'asc' ? comparison : -comparison
      } else {
        return saldosSortDirection === 'asc' ? aVal - (bVal as number) : (bVal as number) - aVal
      }
    })

    return filtered
  }

  const filteredSaldos = getFilteredAndSortedSaldos()
  const totalAsignado = filteredSaldos.reduce((sum, s) => sum + Number(s.montoAsignado || 0), 0)
  const totalSaldoDisp = filteredSaldos.reduce((sum, s) => sum + Number(s.saldoActual || 0), 0)
  const totalAprobadoFiltrado = filteredSaldos.reduce((sum, s) => sum + Number(s.totalAprobado || 0), 0)
  const etiquetaFiltro = saldosFiltroSede === 'lima' ? 'Lima' : saldosFiltroSede === 'provincia' ? 'Provincia' : 'Todas'

  const canViewActions = ['SUPER_ADMIN', 'ORG_ADMIN', 'APROBADOR', 'SUPERVISOR_TIENDAS'].includes(userRole)
  const canManageSaldos = ['SUPER_ADMIN', 'ORG_ADMIN', 'STAFF', 'SUPERVISOR_TIENDAS'].includes(userRole)

  return (
    <div ref={panelRef} className="mb-6">
      <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-200 rounded-xl p-4 shadow-lg">
        {/* Encabezado */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-purple-600 to-indigo-600 rounded-lg flex items-center justify-center">
              <DollarSign className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Store className="w-5 h-5 inline" /> Tiendas
              </h3>
              <p className="text-xs text-gray-600">Fondos y documentos por tienda</p>
            </div>
          </div>
          <button
            onClick={onLoadSaldos}
            disabled={loadingSaldos}
            className="px-3 py-1.5 bg-purple-600 text-white rounded-lg text-xs font-semibold hover:bg-purple-700 disabled:opacity-50 transition-all"
          >
            {loadingSaldos ? (
              'Cargando...'
            ) : (
              <>
                <RefreshCw className="w-3 h-3 inline mr-1" /> Actualizar
              </>
            )}
          </button>
        </div>

        {/* Filtros */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">N° Caja Chica</label>
            <select
              value={saldosFiltroCajaChica}
              onChange={(e) => onSetFiltroCajaChica(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
            >
              <option value="">Todas las cajas</option>
              {Array.from(new Set(rendiciones.map((r) => String(r.NroRend))))
                .sort()
                .map((nro) => (
                  <option key={nro} value={nro}>
                    Caja N° {nro}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Tienda</label>
            <select
              value={saldosFiltroTienda}
              onChange={(e) => onSetFiltroTienda(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
            >
              <option value="">Todas las tiendas</option>
              {saldos.map((s) => (
                <option key={s.id} value={s.nombreTienda || s.user?.email || ''}>
                  {s.nombreTienda || s.user?.email || 'Sin nombre'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Sede</label>
            <select
              value={saldosFiltroSede}
              onChange={(e) => onSetFiltroSede(e.target.value as 'todas' | 'lima' | 'provincia')}
              className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
            >
              <option value="todas">Todas las Sedes</option>
              <option value="lima">Tiendas Lima</option>
              <option value="provincia">Tiendas Provincia</option>
            </select>
          </div>
        </div>

        {/* Tabla de Saldos */}
        {loadingSaldos ? (
          <div className="text-center py-8">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
            <p className="mt-2 text-sm text-gray-600">Cargando saldos...</p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-3 sm:mx-0">
            <table className="w-full text-sm min-w-[800px]">
              <thead>
                <tr className="bg-purple-100 border-b-2 border-purple-300">
                  <th
                    className="px-3 py-2 text-left font-semibold text-gray-700 cursor-pointer hover:bg-purple-200 transition-colors"
                    onClick={() => handleSort('nombreTienda')}
                  >
                    <div className="flex items-center gap-1">
                      Tienda
                      {saldosSortColumn === 'nombreTienda' && <span>{saldosSortDirection === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                  <th
                    className="px-3 py-2 text-left font-semibold text-gray-700 cursor-pointer hover:bg-purple-200 transition-colors"
                    onClick={() => handleSort('sede')}
                  >
                    <div className="flex items-center gap-1">
                      Sede
                      {saldosSortColumn === 'sede' && <span>{saldosSortDirection === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-700">CodLocal</th>
                  <th
                    className="px-3 py-2 text-left font-semibold text-gray-700 cursor-pointer hover:bg-purple-200 transition-colors"
                    onClick={() => handleSort('nroCajaChica')}
                  >
                    <div className="flex items-center gap-1">
                      N° Caja
                      {saldosSortColumn === 'nroCajaChica' && <span>{saldosSortDirection === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                  <th
                    className="px-3 py-2 text-right font-semibold text-gray-700 cursor-pointer hover:bg-purple-200 transition-colors"
                    onClick={() => handleSort('montoAsignado')}
                  >
                    <div className="flex items-center justify-end gap-1">
                      Fondo Asignado
                      {saldosSortColumn === 'montoAsignado' && <span>{saldosSortDirection === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-gray-700">Gastado</th>
                  <th
                    className="px-3 py-2 text-right font-semibold text-gray-700 cursor-pointer hover:bg-purple-200 transition-colors"
                    onClick={() => handleSort('saldoActual')}
                  >
                    <div className="flex items-center justify-end gap-1">
                      Saldo Disponible
                      {saldosSortColumn === 'saldoActual' && <span>{saldosSortDirection === 'asc' ? '↑' : '↓'}</span>}
                    </div>
                  </th>
                  {canViewActions && <th className="px-3 py-2 text-center font-semibold text-gray-700">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {filteredSaldos.length === 0 ? (
                  <tr>
                    <td colSpan={canViewActions ? 8 : 7} className="px-3 py-8 text-center text-gray-500">
                      {saldos.length === 0
                        ? 'No hay tiendas registradas'
                        : 'No se encontraron resultados con los filtros aplicados'}
                    </td>
                  </tr>
                ) : (
                  filteredSaldos.map((saldo) => {
                    const fondo = Number(saldo.montoAsignado || 0)
                    const disponible = Number(saldo.saldoActual || 0)
                    const gastado = Number(saldo.totalAprobado || 0)
                    const porcentajeUsado = fondo > 0 ? (gastado / fondo) * 100 : 0

                    return (
                      <tr key={saldo.id} className="border-b border-purple-100 hover:bg-purple-50 transition-colors">
                        <td className="px-3 py-2 font-medium text-gray-900">{saldo.nombreTienda || 'Sin nombre'}</td>
                        <td className="px-3 py-2 text-gray-700 text-xs">{saldo.user?.sede?.nombre || '-'}</td>
                        <td className="px-3 py-2 text-gray-700">{saldo.user?.sede?.codLocal || '-'}</td>
                        <td className="px-3 py-2 text-gray-700 font-semibold">{saldo.nroCajaChica || '-'}</td>
                        <td className="px-3 py-2 text-right font-semibold text-indigo-700">
                          {fondo > 0 ? (
                            `S/ ${fondo.toFixed(2)}`
                          ) : (
                            <span className="text-gray-400 font-normal">Sin fondo</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div>
                            <span className="font-semibold text-orange-700">S/ {gastado.toFixed(2)}</span>
                            {fondo > 0 && (
                              <div className="mt-1 w-full bg-gray-200 rounded-full h-1.5">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${
                                    porcentajeUsado > 90
                                      ? 'bg-red-500'
                                      : porcentajeUsado > 70
                                        ? 'bg-orange-500'
                                        : 'bg-green-500'
                                  }`}
                                  style={{ width: `${Math.min(100, porcentajeUsado)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-bold ${
                            disponible <= 0
                              ? 'text-red-600'
                              : disponible < fondo * 0.2
                                ? 'text-orange-600'
                                : 'text-green-700'
                          }`}
                        >
                          S/ {disponible.toFixed(2)}
                        </td>
                        {canViewActions && (
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-1 flex-wrap">
                              <button
                                onClick={() => onLoadDocumentosTienda(saldo)}
                                className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs hover:bg-purple-200 transition-colors font-semibold"
                                title="Ver documentos"
                              >
                                <FileText className="w-3 h-3 inline" />
                              </button>
                              {canManageSaldos && (
                                <>
                                  {fondo === 0 ? (
                                    <button
                                      onClick={() => openModal(saldo, 'ASIGNAR')}
                                      className="px-2 py-1 bg-indigo-100 text-indigo-700 rounded text-xs hover:bg-indigo-200 transition-colors font-semibold"
                                      title="Asignar fondo mensual"
                                    >
                                      <Plus className="w-3 h-3 inline mr-0.5" />
                                      Asignar
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() => openModal(saldo, 'RECARGAR')}
                                        className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs hover:bg-green-200 transition-colors font-semibold"
                                        title="Recargar fondo"
                                      >
                                        <TrendingUp className="w-3 h-3 inline" />
                                      </button>
                                      <button
                                        onClick={() => openModal(saldo, 'AJUSTAR')}
                                        className="px-2 py-1 bg-amber-100 text-amber-700 rounded text-xs hover:bg-amber-200 transition-colors font-semibold"
                                        title="Ajustar saldo"
                                      >
                                        <TrendingDown className="w-3 h-3 inline" />
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Resumen */}
        {!loadingSaldos && saldos.length > 0 && (
          <div className="mt-4 p-3 bg-white rounded-lg border border-purple-200">
            <div className="grid grid-cols-4 gap-3 text-center">
              <div>
                <p className="text-xs text-gray-600 mb-1">Tiendas ({etiquetaFiltro})</p>
                <p className="text-lg font-bold text-gray-900">{filteredSaldos.length}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Total Fondos</p>
                <p className="text-lg font-bold text-indigo-700">S/ {totalAsignado.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Total Gastado</p>
                <p className="text-lg font-bold text-orange-700">S/ {totalAprobadoFiltrado.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Saldo Total</p>
                <p className={`text-lg font-bold ${totalSaldoDisp > 0 ? 'text-green-700' : 'text-red-600'}`}>
                  S/ {totalSaldoDisp.toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Asignar/Recargar/Ajustar */}
      {modalAction && selectedSaldo && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModalAction(null)
              setSelectedSaldo(null)
            }
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl">
            <div
              className={`p-5 rounded-t-2xl text-white ${
                modalAction === 'ASIGNAR'
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600'
                  : modalAction === 'RECARGAR'
                    ? 'bg-gradient-to-r from-green-600 to-emerald-600'
                    : 'bg-gradient-to-r from-amber-600 to-orange-600'
              }`}
            >
              <h3 className="font-bold text-lg">
                {modalAction === 'ASIGNAR' && 'Asignar Fondo Mensual'}
                {modalAction === 'RECARGAR' && 'Recargar Fondo'}
                {modalAction === 'AJUSTAR' && 'Ajustar Saldo'}
              </h3>
              <p className="text-white/80 text-sm mt-1">{selectedSaldo.nombreTienda}</p>
            </div>
            <div className="p-5 space-y-4">
              {/* Info actual */}
              {(selectedSaldo.montoAsignado || 0) > 0 && (
                <div className="bg-gray-50 rounded-xl p-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <span className="text-gray-500">Fondo actual:</span>
                    <span className="ml-1 font-semibold">S/ {Number(selectedSaldo.montoAsignado || 0).toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Saldo disponible:</span>
                    <span
                      className={`ml-1 font-semibold ${(selectedSaldo.saldoActual || 0) > 0 ? 'text-green-700' : 'text-red-600'}`}
                    >
                      S/ {Number(selectedSaldo.saldoActual || 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  {modalAction === 'ASIGNAR' && 'Monto del fondo mensual (S/)'}
                  {modalAction === 'RECARGAR' && 'Monto a recargar (S/)'}
                  {modalAction === 'AJUSTAR' && 'Monto del ajuste (S/)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={montoInput}
                  onChange={(e) => setMontoInput(e.target.value)}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white text-lg font-semibold"
                  placeholder="0.00"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Descripcion (opcional)</label>
                <input
                  type="text"
                  value={descripcionInput}
                  onChange={(e) => setDescripcionInput(e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900 bg-white"
                  placeholder={
                    modalAction === 'ASIGNAR'
                      ? 'Fondo febrero 2026'
                      : modalAction === 'RECARGAR'
                        ? 'Recarga mensual'
                        : 'Motivo del ajuste'
                  }
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalAction(null)
                    setSelectedSaldo(null)
                  }}
                  className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSubmitSaldo}
                  disabled={submitting || !montoInput || parseFloat(montoInput) <= 0}
                  className={`flex-1 px-4 py-3 text-white rounded-xl font-semibold disabled:opacity-50 transition-all shadow-lg ${
                    modalAction === 'ASIGNAR'
                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'
                      : modalAction === 'RECARGAR'
                        ? 'bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700'
                        : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700'
                  }`}
                >
                  {submitting
                    ? 'Procesando...'
                    : modalAction === 'ASIGNAR'
                      ? 'Asignar Fondo'
                      : modalAction === 'RECARGAR'
                        ? 'Recargar'
                        : 'Ajustar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
})
