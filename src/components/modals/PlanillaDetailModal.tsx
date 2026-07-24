'use client'

import { useRouter } from 'next/navigation'
import { PenLine, ClipboardList } from '@/lib/icons'
import { Planilla } from '@/types/dashboard'
import { apiUrl } from '@/lib/api-url'

// Tipo extendido que cubre tanto Movilidad (gastos) como GastoReparable (items)
type PlanillaDetail = Planilla & {
  items?: any[]
  gastos?: any[]
}

interface PlanillaDetailModalProps {
  // Data
  planilla: PlanillaDetail
  planillaType: 'MOVILIDAD' | 'GASTO_REPARABLE' | null

  // Assignment state
  assignment: {
    type: 'RENDICION' | 'CAJA_CHICA' | ''
    setType: (t: 'RENDICION' | 'CAJA_CHICA' | '') => void
    rendicionNumber: string
    setRendicionNumber: (n: string) => void
    cajaChicaNumber: string
    setCajaChicaNumber: (n: string) => void
    codLocal: string
    setCodLocal: (c: string) => void
    assigning: boolean
  }

  // Available lists for assignment
  availableLists: {
    rendiciones: any[]
    cajasChicas: any[]
    loading: boolean
    loadRendiciones: () => void
    loadCajasChicas: () => void
  }

  // User info
  userRole: string
  userId?: string

  // Callbacks
  onClose: () => void
  onAssign: () => void
  onDelete: (id: string, nroPlanilla?: string) => void
}

export default function PlanillaDetailModal({
  planilla,
  planillaType,
  assignment,
  availableLists,
  userRole,
  userId,
  onClose,
  onAssign,
  onDelete,
}: PlanillaDetailModalProps) {
  const router = useRouter()

  // Determinar permisos de edición
  const adminRoles = ['SUPER_ADMIN', 'VERIFICADOR', 'ORG_ADMIN', 'STAFF']
  const isAdmin = adminRoles.includes(userRole)
  const isCreator = planilla.userId === userId
  const canEdit = isAdmin
    ? ['RECHAZADA', 'PENDIENTE_APROBACION'].includes(planilla.estadoAprobacion || '')
    : planilla.estadoAprobacion === 'RECHAZADA' && isCreator

  // URL según el tipo de planilla
  const editUrl =
    planillaType === 'GASTO_REPARABLE'
      ? `/gastos-reparables/${planilla.id}/editar`
      : `/planillas-movilidad/${planilla.id}/editar`

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4 animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-3xl sm:rounded-3xl max-w-4xl w-full max-h-[95vh] sm:max-h-[90vh] overflow-auto shadow-2xl animate-scale-in sm:my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header del modal */}
        <div
          className={`sticky top-0 ${planillaType === 'GASTO_REPARABLE' ? 'bg-gradient-to-r from-rose-600 to-orange-600' : 'bg-gradient-to-r from-blue-600 to-indigo-600'} text-white p-4 sm:p-6 flex items-center justify-between rounded-t-3xl z-10`}
        >
          <div>
            <h3 className="font-bold text-xl flex items-center gap-2">
              {planillaType === 'GASTO_REPARABLE' ? (
                <>
                  <PenLine className="w-5 h-5" /> Gasto Reparable
                </>
              ) : (
                <>
                  <ClipboardList className="w-5 h-5" /> Planilla de Movilidad
                </>
              )}
            </h3>
            <p className="text-sm text-white/80">Detalle completo - N° {planilla.nroPlanilla}</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Botón Imprimir - Para ambos tipos */}
            <button
              onClick={() => {
                const printUrl =
                  planillaType === 'GASTO_REPARABLE'
                    ? apiUrl(`/gastos-reparables/${planilla.id}/print`)
                    : apiUrl(`/planillas-movilidad/${planilla.id}/print`)
                window.open(printUrl, '_blank')
              }}
              className="px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg font-semibold transition-colors flex items-center gap-2"
              title="Ver para imprimir"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
              Imprimir
            </button>
            {/* Botón eliminar - Solo SUPER_ADMIN y STAFF */}
            {['SUPER_ADMIN', 'STAFF'].includes(userRole) && (
              <button
                onClick={() => onDelete(planilla.id, planilla.nroPlanilla || undefined)}
                className="px-4 py-2 bg-red-500/80 hover:bg-red-600 rounded-lg font-semibold transition-colors flex items-center gap-2"
                title="Eliminar planilla"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
                Eliminar
              </button>
            )}
            <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-full transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Contenido del modal */}
        <div className="p-6">
          {/* Estado de aprobación */}
          <div
            className={`mb-6 p-4 rounded-xl border-2 ${
              planilla.estadoAprobacion === 'APROBADA'
                ? 'bg-green-50 border-green-500'
                : planilla.estadoAprobacion === 'RECHAZADA'
                  ? 'bg-red-50 border-red-500'
                  : 'bg-yellow-50 border-yellow-500'
            }`}
          >
            <div className="flex items-center gap-3">
              {planilla.estadoAprobacion === 'APROBADA' ? (
                <svg className="w-8 h-8 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
              ) : planilla.estadoAprobacion === 'RECHAZADA' ? (
                <svg className="w-8 h-8 text-red-600" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
              ) : (
                <svg className="w-8 h-8 text-yellow-600 animate-pulse" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
              <div>
                <h4
                  className={`font-bold text-lg ${
                    planilla.estadoAprobacion === 'APROBADA'
                      ? 'text-green-900'
                      : planilla.estadoAprobacion === 'RECHAZADA'
                        ? 'text-red-900'
                        : 'text-yellow-900'
                  }`}
                >
                  {planilla.estadoAprobacion === 'APROBADA'
                    ? 'Planilla Aprobada'
                    : planilla.estadoAprobacion === 'RECHAZADA'
                      ? 'Planilla Rechazada'
                      : 'En Espera de Aprobación'}
                </h4>
                {planilla.aprobadoPor && (
                  <p
                    className={`text-sm ${
                      planilla.estadoAprobacion === 'APROBADA' ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    Por: {planilla.aprobadoPor.name}
                  </p>
                )}
              </div>
            </div>
            {planilla.comentariosAprobacion && (
              <div className="mt-3 pt-3 border-t border-gray-300">
                <p className="text-sm font-semibold text-gray-700">Comentarios:</p>
                <p className="text-sm text-gray-800 mt-1">{planilla.comentariosAprobacion}</p>
              </div>
            )}
          </div>

          {/* Botón de editar */}
          {canEdit && (
            <div className="mb-6">
              <button
                onClick={() => {
                  router.push(editUrl)
                }}
                className="w-full bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700 text-white py-4 rounded-xl font-semibold transition-all shadow-lg flex items-center justify-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                  />
                </svg>
                Editar Planilla
              </button>
              <p className="text-xs text-center text-gray-600 mt-2">
                {isAdmin
                  ? 'Editar esta planilla'
                  : 'Corrige los campos marcados con error y vuelve a enviar para aprobación'}
              </p>
            </div>
          )}

          {/* Sección para asignar destino (solo si está aprobada y no asignada) */}
          {planilla.estadoAprobacion === 'APROBADA' && !planilla.aplicadaEn && (
            <div className="mb-6 bg-indigo-50 p-6 rounded-xl border-2 border-indigo-300">
              <h4 className="font-bold text-indigo-900 mb-4 flex items-center gap-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                  />
                </svg>
                {userRole === 'USER_L1_TIENDAS' ? 'Asignar a Caja Chica' : 'Asignar a Rendición o Caja Chica'}
              </h4>

              <p className="text-sm text-gray-700 mb-4">
                {userRole === 'USER_L1_TIENDAS'
                  ? 'Esta planilla está aprobada. Ahora puede asignarla a su caja chica.'
                  : 'Esta planilla está aprobada. Ahora puede asignarla a una rendición o caja chica.'}
              </p>

              {/* Selector de tipo de operación - Solo mostrar si el usuario logueado NO es de tiendas */}
              {userRole !== 'USER_L1_TIENDAS' && (
                <div className="mb-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Tipo de operación:</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="assignDestinationType"
                        value="RENDICION"
                        checked={assignment.type === 'RENDICION'}
                        onChange={(e) => {
                          assignment.setType(e.target.value as 'RENDICION')
                          assignment.setRendicionNumber('')
                          availableLists.loadRendiciones()
                        }}
                        className="w-4 h-4 text-indigo-600"
                      />
                      <span className="text-sm font-medium text-gray-700">Rendición</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="assignDestinationType"
                        value="CAJA_CHICA"
                        checked={assignment.type === 'CAJA_CHICA'}
                        onChange={(e) => {
                          assignment.setType(e.target.value as 'CAJA_CHICA')
                          assignment.setCajaChicaNumber('')
                          assignment.setCodLocal('')
                          availableLists.loadCajasChicas()
                        }}
                        className="w-4 h-4 text-indigo-600"
                      />
                      <span className="text-sm font-medium text-gray-700">Caja Chica</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Select para rendición - Solo mostrar si el usuario logueado NO es de tiendas */}
              {assignment.type === 'RENDICION' && userRole !== 'USER_L1_TIENDAS' && (
                <div className="mb-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Seleccionar Rendición:</label>
                  {availableLists.loading ? (
                    <div className="flex items-center gap-2 text-gray-500">
                      <div className="animate-spin h-4 w-4 border-2 border-indigo-600 border-t-transparent rounded-full"></div>
                      Cargando rendiciones...
                    </div>
                  ) : (
                    <select
                      value={assignment.rendicionNumber}
                      onChange={(e) => assignment.setRendicionNumber(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white text-gray-900"
                    >
                      <option value="">-- Seleccione una rendición --</option>
                      {availableLists.rendiciones.map((rend) => (
                        <option key={rend.NroRend} value={rend.NroRend}>
                          {rend.CodEstado === '00' ? 'Abierta' : 'Cerrada'} - Rendición N° {rend.NroRend} - Usuario:{' '}
                          {rend.CodUserAsg || '-'}
                        </option>
                      ))}
                    </select>
                  )}
                  {availableLists.rendiciones.length === 0 && !availableLists.loading && (
                    <p className="text-xs text-orange-600 mt-1">No hay rendiciones abiertas disponibles</p>
                  )}
                </div>
              )}

              {/* Select para caja chica */}
              {assignment.type === 'CAJA_CHICA' && (
                <div className="mb-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Seleccionar Caja Chica:</label>
                  {availableLists.loading ? (
                    <div className="flex items-center gap-2 text-gray-500">
                      <div className="animate-spin h-4 w-4 border-2 border-indigo-600 border-t-transparent rounded-full"></div>
                      Cargando cajas chicas...
                    </div>
                  ) : (
                    <select
                      value={assignment.cajaChicaNumber}
                      onChange={(e) => {
                        const nroRend = e.target.value
                        assignment.setCajaChicaNumber(nroRend)
                        // Obtener el CodLocal de la caja seleccionada
                        const cajaSeleccionada = availableLists.cajasChicas.find(
                          (c) => String(c.NroRend) === String(nroRend)
                        )
                        assignment.setCodLocal(cajaSeleccionada?.CodLocal || '')
                      }}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white text-gray-900"
                    >
                      <option value="">-- Seleccione una caja chica --</option>
                      {availableLists.cajasChicas.map((caja) => (
                        <option key={caja.NroRend} value={caja.NroRend}>
                          {caja.CodEstado === '00' ? 'Abierta' : 'Cerrada'} - {caja.CodLocal || '-'} - {caja.NroRend} -{' '}
                          {caja.DesEmpresa || 'Sin empresa'}
                        </option>
                      ))}
                    </select>
                  )}
                  {availableLists.cajasChicas.length === 0 && !availableLists.loading && (
                    <p className="text-xs text-orange-600 mt-1">No hay cajas chicas abiertas disponibles</p>
                  )}
                </div>
              )}

              {/* Botón de asignar */}
              <button
                onClick={onAssign}
                disabled={assignment.assigning || !assignment.type}
                className={`w-full px-6 py-3 rounded-lg font-semibold text-white transition-colors flex items-center justify-center gap-2 ${
                  assignment.assigning || !assignment.type
                    ? 'bg-gray-400 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {assignment.assigning ? (
                  <>
                    <div className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full"></div>
                    Asignando...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Asignar Planilla
                  </>
                )}
              </button>
            </div>
          )}

          {/* Mostrar información si ya está asignada */}
          {planilla.aplicadaEn && (
            <div className="mb-6 bg-blue-50 p-6 rounded-xl border-2 border-blue-300">
              <h4 className="font-bold text-blue-900 mb-2 flex items-center gap-2">
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
                Planilla Asignada
              </h4>
              <p className="text-sm text-blue-800">
                Esta planilla ha sido asignada a:{' '}
                <span className="font-bold">
                  {planilla.tipoOperacion === 'RENDICION'
                    ? `Rendición #${planilla.nroRendicion}`
                    : `Caja Chica #${planilla.nroCajaChica}`}
                </span>
              </p>
              <p className="text-xs text-blue-700 mt-1">
                Fecha de asignación: {new Date(planilla.aplicadaEn).toLocaleString('es-PE')}
              </p>
            </div>
          )}

          {/* Datos del trabajador */}
          <div className="mb-6 bg-gray-50 p-4 rounded-xl">
            <h4 className="font-bold text-gray-900 mb-3">DATOS DEL TRABAJADOR</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-600 font-semibold">Nombres y Apellidos:</p>
                <p className="text-sm text-gray-900 font-bold">{planilla.nombresApellidos}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 font-semibold">DNI:</p>
                <p className="text-sm text-gray-900">{planilla.dni}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 font-semibold">Cargo:</p>
                <p className="text-sm text-gray-900">{planilla.cargo}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 font-semibold">Centro de Costo:</p>
                <p className="text-sm text-gray-900">{planilla.centroCosto || 'N/A'}</p>
              </div>
            </div>
          </div>

          {/* Gastos - Contenido diferente según tipo de planilla */}
          <div className="mb-6">
            <h4 className="font-bold text-gray-900 mb-3">DETALLE DE GASTOS</h4>

            {/* Para GASTO_REPARABLE - Mostrar items */}
            {planillaType === 'GASTO_REPARABLE' ? (
              <div className="space-y-3">
                {planilla.items && planilla.items.length > 0 ? (
                  <>
                    {/* Tabla de items - Desktop */}
                    <div className="hidden md:block overflow-x-auto bg-white rounded-xl border border-gray-200 shadow-sm">
                      <table className="w-full text-sm text-gray-900">
                        <thead>
                          <tr className="bg-rose-600 text-white">
                            <th className="px-4 py-3 text-left font-bold">#</th>
                            <th className="px-4 py-3 text-left font-bold">Fecha</th>
                            <th className="px-4 py-3 text-left font-bold">Tipo Doc</th>
                            <th className="px-4 py-3 text-left font-bold">Concepto</th>
                            <th className="px-4 py-3 text-left font-bold">Tipo Gasto</th>
                            <th className="px-4 py-3 text-right font-bold">Importe</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                          {planilla.items.map((item: any, idx: number) => (
                            <tr key={item.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                              <td className="px-4 py-3 text-gray-700 font-medium">{idx + 1}</td>
                              <td className="px-4 py-3 text-gray-900">
                                {item.fechaGasto
                                  ? new Date(item.fechaGasto).toLocaleDateString('es-PE')
                                  : item.dia && item.mes && item.anio
                                    ? `${item.dia}/${item.mes}/${item.anio}`
                                    : '-'}
                              </td>
                              <td className="px-4 py-3 text-gray-900">{item.tipoDoc || '-'}</td>
                              <td className="px-4 py-3 text-gray-900">{item.concepto || '-'}</td>
                              <td className="px-4 py-3">
                                <span className="px-2 py-1 bg-orange-100 text-orange-800 text-xs font-semibold rounded-full">
                                  {item.tipoGasto || '-'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-green-700">
                                S/ {Number(item.importe || 0).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-rose-700 text-white font-bold">
                            <td colSpan={5} className="px-4 py-4 text-right text-lg">
                              TOTAL ({planilla.items.length} items):
                            </td>
                            <td className="px-4 py-4 text-right text-lg">
                              S/{' '}
                              {planilla.items
                                .reduce((sum: number, item: any) => sum + Number(item.importe || 0), 0)
                                .toFixed(2)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Cards para móvil */}
                    <div className="md:hidden space-y-3">
                      {planilla.items.map((item: any, idx: number) => (
                        <div
                          key={item.id || idx}
                          className="bg-white p-4 rounded-xl border-2 border-gray-200 shadow-sm"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-sm font-bold text-white bg-rose-600 px-3 py-1 rounded-full">
                              Item #{idx + 1}
                            </span>
                            <span className="text-sm font-medium text-gray-700 bg-gray-100 px-2 py-1 rounded">
                              {item.fechaGasto
                                ? new Date(item.fechaGasto).toLocaleDateString('es-PE')
                                : item.dia && item.mes && item.anio
                                  ? `${item.dia}/${item.mes}/${item.anio}`
                                  : '-'}
                            </span>
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between items-center py-2 border-b border-gray-100">
                              <span className="text-gray-600 font-medium">Tipo Doc:</span>
                              <span className="text-gray-900 font-semibold">{item.tipoDoc || '-'}</span>
                            </div>
                            <div className="py-2 border-b border-gray-100">
                              <span className="text-gray-600 font-medium block mb-1">Concepto:</span>
                              <span className="text-gray-900">{item.concepto || '-'}</span>
                            </div>
                            <div className="flex justify-between items-center py-2 border-b border-gray-100">
                              <span className="text-gray-600 font-medium">Tipo Gasto:</span>
                              <span className="px-2 py-1 bg-orange-100 text-orange-800 text-xs font-semibold rounded-full">
                                {item.tipoGasto || '-'}
                              </span>
                            </div>
                            <div className="flex justify-between items-center py-2 bg-green-50 rounded-lg px-3 -mx-1">
                              <span className="text-gray-700 font-bold">Importe:</span>
                              <span className="text-green-700 font-bold text-lg">
                                S/ {Number(item.importe || 0).toFixed(2)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                      {/* Total móvil */}
                      <div className="bg-rose-600 text-white p-4 rounded-xl shadow-lg">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-lg">TOTAL ({planilla.items.length} items):</span>
                          <span className="font-bold text-xl">
                            S/{' '}
                            {planilla.items
                              .reduce((sum: number, item: any) => sum + Number(item.importe || 0), 0)
                              .toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-gray-500 text-center py-4">No hay items registrados</p>
                )}
              </div>
            ) : (
              /* Para MOVILIDAD - Mostrar gastos */
              <div className="space-y-3">
                {planilla.gastos && planilla.gastos.length > 0 ? (
                  planilla.gastos.map((gasto: any, idx: number) => (
                    <div key={gasto.id} className="bg-gray-50 p-4 rounded-xl border border-gray-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
                          Gasto #{idx + 1}
                        </span>
                        <span className="text-xs text-gray-500">
                          {new Date(gasto.fechaGasto).toLocaleDateString('es-PE')}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-gray-600">Motivo:</p>
                          <p className="text-gray-900">{gasto.motivo || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600">Monto:</p>
                          <p className="text-gray-900 font-bold">S/ {Number(gasto.montoViaje).toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600">Origen:</p>
                          <p className="text-gray-900">{gasto.origen || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600">Destino:</p>
                          <p className="text-gray-900">{gasto.destino || '-'}</p>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-gray-500 text-center py-4">No hay gastos registrados</p>
                )}
              </div>
            )}
          </div>

          {/* Totales */}
          <div className="bg-blue-50 p-4 rounded-xl border-2 border-blue-300">
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold text-gray-900">TOTAL GENERAL:</span>
              <span className="text-2xl font-bold text-blue-600">
                S/ {Number(planilla.totalGeneral ?? 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
