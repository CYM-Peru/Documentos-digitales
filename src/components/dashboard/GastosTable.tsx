'use client'

import { memo } from 'react'
import type { GastoReparable } from '@/types/dashboard'
import { apiUrl } from '@/lib/api-url'

interface GastosTableProps {
  gastosReparables: GastoReparable[]
  onSelectGasto: (gasto: any) => void
}

const getThemeColors = () => {
  return {
    card: 'bg-white',
    cardBorder: 'border-slate-200',
  }
}

const GastosTable = memo(function GastosTable({ gastosReparables, onSelectGasto }: GastosTableProps) {
  const theme = getThemeColors()

  const handleGastoClick = async (gasto: GastoReparable) => {
    try {
      const response = await fetch(apiUrl(`/api/gastos-reparables/${gasto.id}`))
      const data = await response.json()
      if (data.success) {
        onSelectGasto(data.planilla)
      }
    } catch (error) {
      console.error('Error cargando gasto:', error)
    }
  }

  return (
    <div
      className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm -mx-3 sm:mx-0`}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[1100px]">
          <thead className="bg-gradient-to-r from-rose-600 to-orange-600 text-white">
            <tr>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Estado</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">N° Planilla</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                Nombres y Apellidos
              </th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Cargo</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">DNI</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Centro Costo</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Tipo Operación</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">N° Destino</th>
              <th className="px-3 py-3 text-center text-xs font-semibold uppercase tracking-wider">Items</th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider">Total</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Creado por</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider">Fecha</th>
              <th className="px-3 py-3 text-center text-xs font-semibold uppercase tracking-wider">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {gastosReparables.map((gasto) => (
              <tr
                key={gasto.id}
                className="hover:bg-rose-50 transition-colors cursor-pointer"
                onClick={() => handleGastoClick(gasto)}
              >
                <td className="px-3 py-3">
                  <span
                    className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                      gasto.estadoAprobacion === 'APROBADA'
                        ? 'bg-green-100 text-green-800'
                        : gasto.estadoAprobacion === 'RECHAZADA'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    {gasto.estadoAprobacion === 'PENDIENTE_APROBACION'
                      ? 'PENDIENTE'
                      : gasto.estadoAprobacion || 'PENDIENTE'}
                  </span>
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap font-semibold">
                  {gasto.nroPlanilla || '-'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{gasto.nombresApellidos || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{gasto.cargo || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap font-mono">{gasto.dni || '-'}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap">{gasto.centroCosto || '-'}</td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">
                  {gasto.tipoOperacion ? (
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-semibold ${
                        gasto.tipoOperacion === 'RENDICION'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {gasto.tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
                    </span>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap font-mono">
                  {gasto.tipoOperacion === 'RENDICION' ? gasto.nroRendicion : gasto.nroCajaChica || '-'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-900 text-center">{gasto.items?.length || 0}</td>
                <td className="px-3 py-3 text-xs text-gray-900 whitespace-nowrap text-right font-bold">
                  S/ {gasto.totalGeneral != null ? Number(gasto.totalGeneral).toFixed(2) : '0.00'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">
                  {gasto.user?.name || gasto.user?.email || '-'}
                </td>
                <td className="px-3 py-3 text-xs text-gray-600 whitespace-nowrap">
                  {gasto.fechaEmision ? new Date(gasto.fechaEmision).toLocaleDateString('es-PE') : 'Sin fecha'}
                </td>
                <td className="px-3 py-3 text-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      // Ver detalle
                    }}
                    className="text-indigo-600 hover:text-indigo-800"
                    title="Ver detalle"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
})

export default GastosTable
