'use client'

import { memo } from 'react'

import { SlideUp } from '@/components/animations/SlideUp'
import { AnimatedCard } from '@/components/animations/AnimatedCard'
import type { GastoReparable } from '@/types/dashboard'
import { assetUrl } from '@/lib/api-url'

interface GastoCardsProps {
  gastos: GastoReparable[]
  selectedIds: Set<string>
  columnCount: 4 | 5 | 6
  theme: {
    card: string
    cardBorder: string
    text: string
    textMuted: string
  }
  onToggleSelection: (id: string) => void
  onSelectAllToggle: () => void
  onViewDetail: (gasto: GastoReparable) => Promise<void>
  onBulkDelete: () => Promise<void>
  onBulkAssign: () => void
  bulkProcessing: boolean
}

export const GastoCards = memo(function GastoCards({
  gastos,
  selectedIds,
  columnCount,
  theme,
  onToggleSelection,
  onSelectAllToggle,
  onViewDetail,
  onBulkDelete,
  onBulkAssign,
  bulkProcessing,
}: GastoCardsProps) {
  return (
    <div>
      {/* Barra de acciones en bloque */}
      <div className={`mb-4 p-3 rounded-xl ${theme.card} border ${theme.cardBorder} flex flex-wrap items-center gap-3`}>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={selectedIds.size === gastos.length && gastos.length > 0}
            onChange={onSelectAllToggle}
            className="w-5 h-5 rounded border-gray-300 text-rose-600 focus:ring-rose-500"
          />
          <span className={`text-sm ${theme.text}`}>
            {selectedIds.size === gastos.length && gastos.length > 0 ? 'Deseleccionar todo' : 'Seleccionar todo'}
          </span>
        </label>

        {selectedIds.size > 0 && (
          <>
            <span className={`text-sm font-semibold ${theme.text}`}>{selectedIds.size} seleccionado(s)</span>
            <button
              onClick={onBulkDelete}
              disabled={bulkProcessing}
              className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              Eliminar
            </button>
            <button
              onClick={onBulkAssign}
              disabled={bulkProcessing}
              className="px-4 py-2 bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                />
              </svg>
              Asignar
            </button>
          </>
        )}
      </div>

      {/* Grid de cards */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 ${
          columnCount === 4
            ? 'lg:grid-cols-4'
            : columnCount === 5
              ? 'lg:grid-cols-4 xl:grid-cols-5'
              : 'lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
        }`}
      >
        {gastos.map((gasto, idx) => (
          <SlideUp key={gasto.id} delay={0.9 + idx * 0.08}>
            <AnimatedCard
              className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${selectedIds.has(gasto.id) ? 'border-rose-500 ring-2 ring-rose-500' : theme.cardBorder} shadow-sm relative`}
              onClick={() => onViewDetail(gasto)}
            >
              <div>
                {/* Imagen o icono de gasto reparable */}
                <div className="relative h-48 bg-gradient-to-br from-rose-100 to-orange-200 flex items-center justify-center">
                  {gasto.imageUrl ? (
                    <img
                      src={assetUrl(gasto.imageUrl)}
                      alt="Gasto Reparable"
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-rose-400">
                      <svg className="w-20 h-20 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                        />
                      </svg>
                      <p className="text-sm font-semibold">Gasto Reparable</p>
                    </div>
                  )}

                  {/* Checkbox de selección */}
                  <div className="absolute top-3 left-3 z-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(gasto.id)}
                      onChange={(e) => {
                        e.stopPropagation()
                        onToggleSelection(gasto.id)
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-6 h-6 rounded border-2 border-white bg-white/80 text-rose-600 focus:ring-rose-500 cursor-pointer shadow-lg"
                    />
                  </div>

                  {/* Badge de estado */}
                  <div className="absolute top-3 right-3 flex flex-col gap-2 items-end">
                    <span
                      className={`text-xs font-bold px-3 py-2 rounded-full backdrop-blur-sm shadow-lg flex items-center gap-1.5 ${
                        gasto.estadoAprobacion === 'APROBADA'
                          ? 'bg-green-500/90 text-white'
                          : gasto.estadoAprobacion === 'RECHAZADA'
                            ? 'bg-red-500/90 text-white'
                            : 'bg-yellow-500/90 text-white animate-pulse'
                      }`}
                    >
                      {gasto.estadoAprobacion === 'APROBADA'
                        ? 'Aprobado'
                        : gasto.estadoAprobacion === 'RECHAZADA'
                          ? 'Rechazado'
                          : 'Pendiente'}
                    </span>
                    {gasto.tipoOperacion && (
                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-full backdrop-blur-sm shadow-lg ${
                          gasto.tipoOperacion === 'RENDICION'
                            ? 'bg-indigo-500/90 text-white'
                            : 'bg-emerald-500/90 text-white'
                        }`}
                      >
                        {gasto.tipoOperacion === 'RENDICION'
                          ? `Rend. ${gasto.nroRendicion || ''}`
                          : `CC ${gasto.nroCajaChica || ''}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Info del gasto */}
                <div className="p-4">
                  <h3 className={`font-bold ${theme.text} text-base mb-1 truncate`}>
                    {gasto.nombresApellidos || 'Sin nombre'}
                  </h3>
                  <p className={`text-xs ${theme.textMuted} mb-1`}>
                    N° Planilla: <span className="font-semibold">{gasto.nroPlanilla || '-'}</span>
                  </p>
                  <p className={`text-xs ${theme.textMuted} mb-2`}>
                    {gasto.cargo || '-'} • DNI: {gasto.dni || '-'}
                  </p>
                  <p className={`text-xs ${theme.textMuted} mb-2`}>Items: {gasto.items?.length || 0}</p>
                  <div className="flex items-center justify-between">
                    <span className={`text-lg font-bold ${theme.text}`}>
                      S/ {gasto.totalGeneral != null ? Number(gasto.totalGeneral).toFixed(2) : '0.00'}
                    </span>
                    <span className={`text-xs ${theme.textMuted}`}>
                      {gasto.fechaEmision ? new Date(gasto.fechaEmision).toLocaleDateString('es-PE') : 'Sin fecha'}
                    </span>
                  </div>
                  <p className={`text-xs ${theme.textMuted} mt-2`}>
                    Por: {gasto.user?.name || gasto.user?.email || '-'}
                  </p>
                </div>
              </div>
            </AnimatedCard>
          </SlideUp>
        ))}
      </div>
    </div>
  )
})
