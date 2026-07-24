'use client'

import { memo } from 'react'

import { SlideUp } from '@/components/animations/SlideUp'
import { AnimatedCard } from '@/components/animations/AnimatedCard'
import type { Planilla } from '@/types/dashboard'
import { assetUrl } from '@/lib/api-url'

interface PlanillaCardsProps {
  planillas: Planilla[]
  columnCount: 4 | 5 | 6
  theme: {
    card: string
    cardBorder: string
    text: string
    textMuted: string
  }
  onViewDetail: (planilla: Planilla) => Promise<void>
}

export const PlanillaCards = memo(function PlanillaCards({
  planillas,
  columnCount,
  theme,
  onViewDetail,
}: PlanillaCardsProps) {
  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 ${
        columnCount === 4
          ? 'lg:grid-cols-4'
          : columnCount === 5
            ? 'lg:grid-cols-4 xl:grid-cols-5'
            : 'lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
      }`}
    >
      {planillas.map((planilla, idx) => (
        <SlideUp key={planilla.id} delay={0.9 + idx * 0.08}>
          <AnimatedCard
            className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm relative`}
            onClick={() => onViewDetail(planilla)}
          >
            <div>
              {/* Imagen o icono de planilla */}
              <div className="relative h-48 bg-gradient-to-br from-blue-100 to-indigo-200 flex items-center justify-center">
                {planilla.imageUrl ? (
                  <img
                    src={assetUrl(planilla.imageUrl)}
                    alt="Planilla"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-indigo-400">
                    <svg className="w-20 h-20 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    <p className="text-sm font-semibold">Planilla de Movilidad</p>
                  </div>
                )}

                {/* Badge de estado de aprobación */}
                <div className="absolute top-3 right-3 flex flex-col gap-2 items-end">
                  <span
                    className={`text-xs font-bold px-3 py-2 rounded-full backdrop-blur-sm shadow-lg flex items-center gap-1.5 ${
                      planilla.estadoAprobacion === 'APROBADA'
                        ? 'bg-green-500/90 text-white'
                        : planilla.estadoAprobacion === 'RECHAZADA'
                          ? 'bg-red-500/90 text-white'
                          : 'bg-yellow-500/90 text-white animate-pulse'
                    }`}
                  >
                    {planilla.estadoAprobacion === 'APROBADA' ? (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Aprobado
                      </>
                    ) : planilla.estadoAprobacion === 'RECHAZADA' ? (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                            clipRule="evenodd"
                          />
                        </svg>
                        Rechazado
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                            clipRule="evenodd"
                          />
                        </svg>
                        En espera de aprobación
                      </>
                    )}
                  </span>

                  {/* Badge de tipo de operación */}
                  {planilla.estadoAprobacion === 'APROBADA' && (
                    <span
                      className={`text-xs font-bold px-3 py-1.5 rounded-full backdrop-blur-sm shadow-lg flex items-center gap-1.5 ${
                        planilla.tipoOperacion
                          ? planilla.tipoOperacion === 'RENDICION'
                            ? 'bg-indigo-500/90 text-white'
                            : 'bg-emerald-500/90 text-white'
                          : 'bg-orange-500/90 text-white'
                      }`}
                    >
                      {planilla.tipoOperacion ? (
                        <>
                          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                            <path
                              fillRule="evenodd"
                              d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm9.707 5.707a1 1 0 00-1.414-1.414L9 12.586l-1.293-1.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                              clipRule="evenodd"
                            />
                          </svg>
                          {planilla.tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
                        </>
                      ) : (
                        <>
                          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                            <path
                              fillRule="evenodd"
                              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                              clipRule="evenodd"
                            />
                          </svg>
                          Sin asignar
                        </>
                      )}
                    </span>
                  )}
                </div>
              </div>

              {/* Información de la planilla */}
              <div className="p-4">
                <h3 className={`font-bold ${theme.text} text-base mb-1 truncate`}>{planilla.nombresApellidos}</h3>
                <p className={`text-xs ${theme.textMuted} mb-1`}>{planilla.cargo || 'Sin cargo'}</p>
                <p className={`text-xs ${theme.textMuted} mb-3`}>DNI: {planilla.dni}</p>
                <div className="flex items-center justify-between">
                  <span className={`text-xs ${theme.textMuted}`}>
                    {planilla.fechaEmision
                      ? new Date(planilla.fechaEmision).toLocaleDateString('es-PE', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Sin fecha de emisión'}
                  </span>
                  <p className="font-bold text-indigo-600 text-lg">
                    S/ {Number(planilla.totalGeneral || 0).toFixed(2)}
                  </p>
                </div>
                {planilla.aprobadoPor && (
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <p className={`text-xs ${theme.textMuted}`}>
                      Aprobado por: <span className="font-semibold">{planilla.aprobadoPor.name}</span>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </AnimatedCard>
        </SlideUp>
      ))}
    </div>
  )
})
