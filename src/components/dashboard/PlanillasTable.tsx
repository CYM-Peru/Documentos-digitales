'use client'

import { toast } from '@/lib/toast'
import { memo } from 'react'

import { SortIcon } from './SortIcon'
import type { Planilla } from '@/types/dashboard'
import { ClipboardList, Wallet, AlertTriangle, Eye, Printer } from '@/lib/icons'

interface PlanillasTableProps {
  planillas: Planilla[]
  sortColumn: string
  sortDirection: 'asc' | 'desc'
  userRole: string
  theme: {
    card: string
    cardBorder: string
    text: string
    textMuted: string
  }
  onSort: (column: string) => void
  onViewDetail: (planilla: Planilla) => Promise<void>
  onAprobar: (planillaId: string) => Promise<void>
  onRechazar: (planillaId: string, comentarios: string) => Promise<void>
  onPrint: (planillaId: string) => void
}

export const PlanillasTable = memo(function PlanillasTable({
  planillas,
  sortColumn,
  sortDirection,
  userRole,
  theme,
  onSort,
  onViewDetail,
  onAprobar,
  onRechazar,
  onPrint,
}: PlanillasTableProps) {
  const canApprove = userRole === 'APROBADOR' || userRole === 'SUPER_ADMIN' || userRole === 'VERIFICADOR'

  return (
    <div
      className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm -mx-3 sm:mx-0`}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[1400px]">
          <thead className="bg-gradient-to-r from-blue-600 to-purple-600 text-white">
            <tr>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('estado')}
              >
                <div className="flex items-center gap-1">
                  <span>Estado</span>
                  <SortIcon column="estado" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('nroPlanilla')}
              >
                <div className="flex items-center gap-1">
                  <span>N° Planilla</span>
                  <SortIcon column="nroPlanilla" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('razonSocial')}
              >
                <div className="flex items-center gap-1">
                  <span>Razón Social</span>
                  <SortIcon column="razonSocial" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('ruc')}
              >
                <div className="flex items-center gap-1">
                  <span>RUC</span>
                  <SortIcon column="ruc" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('periodo')}
              >
                <div className="flex items-center gap-1">
                  <span>Periodo</span>
                  <SortIcon column="periodo" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('fechaEmision')}
              >
                <div className="flex items-center gap-1">
                  <span>Fecha Emisión</span>
                  <SortIcon column="fechaEmision" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('nombresApellidos')}
              >
                <div className="flex items-center gap-1">
                  <span>Nombres y Apellidos</span>
                  <SortIcon column="nombresApellidos" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('cargo')}
              >
                <div className="flex items-center gap-1">
                  <span>Cargo</span>
                  <SortIcon column="cargo" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('dni')}
              >
                <div className="flex items-center gap-1">
                  <span>DNI</span>
                  <SortIcon column="dni" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('centroCosto')}
              >
                <div className="flex items-center gap-1">
                  <span>Centro Costo</span>
                  <SortIcon column="centroCosto" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('tipoOperacion')}
              >
                <div className="flex items-center gap-1">
                  <span>Tipo Operación</span>
                  <SortIcon column="tipoOperacion" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('nroDestino')}
              >
                <div className="flex items-center gap-1">
                  <span>N° Destino</span>
                  <SortIcon column="nroDestino" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('totalViaje')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>Total Viaje</span>
                  <SortIcon column="totalViaje" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('totalDia')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>Total Día</span>
                  <SortIcon column="totalDia" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('totalGeneral')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>Total General</span>
                  <SortIcon column="totalGeneral" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('creadoPor')}
              >
                <div className="flex items-center gap-1">
                  <span>Creado por</span>
                  <SortIcon column="creadoPor" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th
                className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/10 transition-colors"
                onClick={() => onSort('fechaCreacion')}
              >
                <div className="flex items-center gap-1">
                  <span>Fecha Creación</span>
                  <SortIcon column="fechaCreacion" sortColumn={sortColumn} sortDirection={sortDirection} />
                </div>
              </th>
              <th className="px-3 py-3 text-center text-xs font-semibold uppercase tracking-wider">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {planillas.map((planilla, idx) => (
              <tr
                key={planilla.id}
                className="hover:bg-blue-50 transition-colors"
                style={{ animationDelay: `${idx * 0.02}s` }}
              >
                <td className="px-3 py-3">
                  <span
                    className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                      planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                        ? 'bg-yellow-100 text-yellow-800'
                        : planilla.estadoAprobacion === 'APROBADA'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' ? 'PENDIENTE' : planilla.estadoAprobacion}
                  </span>
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{planilla.nroPlanilla || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{planilla.razonSocial || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap font-mono">{planilla.ruc || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{planilla.periodo || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">
                  {planilla.fechaEmision ? new Date(planilla.fechaEmision).toLocaleDateString('es-PE') : 'N/A'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 font-medium whitespace-nowrap">
                  {planilla.nombresApellidos}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{planilla.cargo}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap font-mono">{planilla.dni}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{planilla.centroCosto || '-'}</td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">
                  {planilla.tipoOperacion ? (
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-semibold ${
                        planilla.tipoOperacion === 'RENDICION'
                          ? 'bg-blue-100 text-blue-800'
                          : planilla.tipoOperacion === 'CAJA_CHICA'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {planilla.tipoOperacion === 'RENDICION' ? (
                        <>
                          <ClipboardList className="w-3 h-3 inline mr-1" />
                          Rendición
                        </>
                      ) : planilla.tipoOperacion === 'CAJA_CHICA' ? (
                        <>
                          <Wallet className="w-3 h-3 inline mr-1" />
                          Caja Chica
                        </>
                      ) : (
                        planilla.tipoOperacion
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">
                  {(planilla.tipoOperacion === 'RENDICION' && planilla.nroRendicion) ||
                  (planilla.tipoOperacion === 'CAJA_CHICA' && planilla.nroCajaChica) ? (
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-bold ${
                        planilla.tipoOperacion === 'CAJA_CHICA' ? 'bg-amber-600 text-white' : 'bg-blue-600 text-white'
                      }`}
                    >
                      {planilla.tipoOperacion === 'CAJA_CHICA' ? (
                        <Wallet className="w-3 h-3 inline mr-1" />
                      ) : (
                        <ClipboardList className="w-3 h-3 inline mr-1" />
                      )}{' '}
                      {planilla.tipoOperacion === 'RENDICION' ? planilla.nroRendicion : planilla.nroCajaChica}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-800">
                      <AlertTriangle className="w-3 h-3 inline mr-1" /> Sin asignar
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-right text-xs text-gray-900 font-medium whitespace-nowrap">
                  S/ {planilla.totalViaje != null ? Number(planilla.totalViaje).toFixed(2) : '0.00'}
                </td>
                <td className="px-3 py-3 text-right text-xs text-gray-900 font-medium whitespace-nowrap">
                  S/ {planilla.totalDia != null ? Number(planilla.totalDia).toFixed(2) : '0.00'}
                </td>
                <td className="px-3 py-3 text-right text-xs text-gray-900 font-bold text-blue-600 whitespace-nowrap">
                  S/ {planilla.totalGeneral != null ? Number(planilla.totalGeneral).toFixed(2) : '0.00'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">
                  {planilla.user?.name || planilla.user?.email || '-'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">
                  {new Date(planilla.createdAt).toLocaleDateString('es-PE')}
                </td>
                <td className="px-3 py-3 text-center">
                  <div className="flex gap-1.5 justify-center">
                    <button
                      onClick={() => onViewDetail(planilla)}
                      className="min-w-[34px] min-h-[34px] px-2 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                      title="Ver detalle"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' && canApprove && (
                      <>
                        <button
                          onClick={() => onAprobar(planilla.id)}
                          className="min-w-[34px] min-h-[34px] px-2 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                          title="Aprobar"
                        >
                          ✓
                        </button>
                        <button
                          onClick={() => {
                            const comentario = prompt('Ingrese comentarios (requerido para rechazar):')
                            if (comentario && comentario.trim()) {
                              onRechazar(planilla.id, comentario)
                            } else if (comentario !== null) {
                              toast.warning('Debe ingresar comentarios para rechazar')
                            }
                          }}
                          className="min-w-[34px] min-h-[34px] px-2 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                          title="Rechazar"
                        >
                          ✗
                        </button>
                      </>
                    )}
                    {planilla.estadoAprobacion === 'APROBADA' && (
                      <button
                        onClick={() => onPrint(planilla.id)}
                        className="min-w-[34px] min-h-[34px] px-2 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center"
                        title="Imprimir"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
})
