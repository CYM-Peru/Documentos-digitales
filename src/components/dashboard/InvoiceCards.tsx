'use client'

import { memo } from 'react'
import { SlideUp } from '@/components/animations/SlideUp'
import { AnimatedCard } from '@/components/animations/AnimatedCard'
import type { Invoice } from '@/types/dashboard'
import { Clock, Wallet, ClipboardList, ReceiptText } from '@/lib/icons'
import { assetUrl } from '@/lib/api-url'
import type { InvoiceNetInfo } from '@/lib/credit-note'

interface InvoiceCardsProps {
  invoices: Invoice[]
  selectionMode: boolean
  selectedIds: string[]
  columnCount: 4 | 5 | 6
  theme: {
    card: string
    cardBorder: string
    text: string
    textMuted: string
  }
  ndcNet?: {
    byInvoiceId: Record<string, InvoiceNetInfo>
    totalBruto: number
    totalNdc: number
    totalNeto: number
  }
  onToggleSelection: (id: string) => void
  onSelectInvoice: (invoice: Invoice) => void
  onAssignNumber: (invoice: Invoice) => void
  getRendicionStatus: (nroRendicion: string) => { label: string; color: string; isOpen: boolean }
}

export const InvoiceCards = memo(function InvoiceCards({
  invoices,
  selectionMode,
  selectedIds,
  columnCount,
  theme,
  ndcNet,
  onToggleSelection,
  onSelectInvoice,
  onAssignNumber,
  getRendicionStatus,
}: InvoiceCardsProps) {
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
      {invoices.map((invoice, idx) => (
        <SlideUp key={invoice.id} delay={0.9 + idx * 0.08}>
          <AnimatedCard
            className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm relative`}
            onClick={() => !selectionMode && onSelectInvoice(invoice)}
          >
            {/* Selection Checkbox */}
            {selectionMode && (
              <div className="absolute top-3 left-3 z-10">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(invoice.id)}
                  onChange={() => onToggleSelection(invoice.id)}
                  className="w-6 h-6 text-indigo-600 border-2 border-white rounded-lg focus:ring-indigo-500 shadow-lg"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            )}

            <div className="relative h-48 bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center">
              <img
                src={assetUrl(invoice.thumbnailUrl || invoice.imageUrl)}
                alt="Invoice"
                className="w-full h-full object-cover"
                loading="lazy"
                onError={(e) => {
                  const img = e.target as HTMLImageElement
                  // Si falla el thumbnail, intentar con la imagen original
                  if (invoice.thumbnailUrl && img.src.includes('-thumb.jpg')) {
                    img.src = assetUrl(invoice.imageUrl)
                    return
                  }
                  img.style.display = 'none'
                  const parent = img.parentElement
                  if (parent && !parent.querySelector('.error-placeholder')) {
                    const placeholder = document.createElement('div')
                    placeholder.className = 'error-placeholder flex flex-col items-center justify-center text-gray-400'
                    placeholder.innerHTML = `
                      <svg class="w-16 h-16 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path>
                      </svg>
                      <p class="text-sm">Imagen no disponible</p>
                    `
                    parent.appendChild(placeholder)
                  }
                }}
              />
              <div className="absolute top-3 right-3 flex flex-col gap-2 items-end">
                <span
                  className={`text-xs font-semibold px-3 py-1.5 rounded-full backdrop-blur-sm ${
                    invoice.status === 'COMPLETED'
                      ? 'bg-green-500/90 text-white'
                      : invoice.status === 'PROCESSING'
                        ? 'bg-yellow-500/90 text-white animate-pulse'
                        : 'bg-red-500/90 text-white'
                  }`}
                >
                  {invoice.status === 'COMPLETED' ? (
                    '✓ Completado'
                  ) : invoice.status === 'PROCESSING' ? (
                    <>
                      <Clock className="w-3 h-3 inline mr-1" />
                      Procesando
                    </>
                  ) : (
                    '✗ Error'
                  )}
                </span>
                {/* Badge de verificación SUNAT */}
                {invoice.sunatVerified === true && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-blue-600/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                        clipRule="evenodd"
                      />
                    </svg>
                    SUNAT
                  </span>
                )}
                {invoice.sunatVerified === false && invoice.sunatEstadoCp === '0' && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-red-700/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg animate-pulse">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                        clipRule="evenodd"
                      />
                    </svg>
                    NO EXISTE
                  </span>
                )}
                {invoice.sunatVerified === false && invoice.sunatEstadoCp === '2' && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-orange-600/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M13.477 14.89A6 6 0 015.11 6.524l8.367 8.368zm1.414-1.414L6.524 5.11a6 6 0 018.367 8.367zM18 10a8 8 0 11-16 0 8 8 0 0116 0z"
                        clipRule="evenodd"
                      />
                    </svg>
                    ANULADO
                  </span>
                )}
                {invoice.sunatVerified === false && invoice.sunatEstadoCp !== '0' && invoice.sunatEstadoCp !== '2' && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-orange-600/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    No válido
                  </span>
                )}
                {/* Badge de NDC (nota de crédito) */}
                {invoice.isCreditNote && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-rose-600/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg">
                    <ReceiptText className="w-3 h-3" /> NDC
                  </span>
                )}
                {!invoice.isCreditNote && (ndcNet?.byInvoiceId[invoice.id]?.ndcCount ?? 0) > 0 && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-amber-500/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg">
                    <ReceiptText className="w-3 h-3" /> Con NDC
                  </span>
                )}
                {/* Badge de DUPLICADO (alerta roja) */}
                {invoice.isDuplicate && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-red-600/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg animate-pulse">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                        clipRule="evenodd"
                      />
                    </svg>
                    DUPLICADO
                  </span>
                )}
                {/* Badge de Rendición/Caja Chica asignada con estado */}
                {invoice.nroRendicion && (
                  <span
                    className={`text-xs font-bold px-3 py-1.5 rounded-full backdrop-blur-sm flex items-center gap-1 shadow-lg ${
                      getRendicionStatus(invoice.nroRendicion).isOpen
                        ? 'bg-green-600/90 text-white'
                        : 'bg-red-600/90 text-white'
                    }`}
                  >
                    {getRendicionStatus(invoice.nroRendicion).label}{' '}
                    {invoice.tipoOperacion === 'CAJA_CHICA' ? (
                      <Wallet className="w-3 h-3 inline mx-1" />
                    ) : (
                      <ClipboardList className="w-3 h-3 inline mx-1" />
                    )}{' '}
                    {invoice.nroRendicion}
                    {!getRendicionStatus(invoice.nroRendicion).isOpen && (
                      <span className="text-[10px] opacity-80">(Cerrada)</span>
                    )}
                  </span>
                )}
                {/* Badge de Sin Número (alerta naranja) */}
                {(invoice.tipoOperacion === 'RENDICION' || invoice.tipoOperacion === 'CAJA_CHICA') &&
                  !invoice.nroRendicion && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        onAssignNumber(invoice)
                      }}
                      className="text-xs font-bold px-3 py-1.5 rounded-full bg-orange-600/90 hover:bg-orange-700/90 text-white backdrop-blur-sm flex items-center gap-1 shadow-lg transition-colors cursor-pointer"
                      title="Click para asignar número"
                    >
                      <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                        <path
                          fillRule="evenodd"
                          d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                          clipRule="evenodd"
                        />
                      </svg>
                      SIN # →
                    </button>
                  )}
              </div>
            </div>
            <div className="p-4">
              <h3 className={`font-bold ${theme.text} text-sm mb-1 truncate`}>
                {invoice.vendorName ||
                  invoice.razonSocialEmisor ||
                  (invoice.status === 'PROCESSING' ? 'Procesando...' : 'Sin proveedor')}
              </h3>
              <p className={`text-xs ${theme.textMuted} mb-1 truncate`}>
                {invoice.invoiceNumber || invoice.serieNumero || 'N/A'}
              </p>
              {invoice.rucEmisor && (
                <p className={`text-xs ${theme.textMuted} mb-1 truncate`}>RUC: {invoice.rucEmisor}</p>
              )}
              {invoice.user?.name && (
                <p className={`text-xs ${theme.textMuted} mb-3 truncate flex items-center gap-1`}>
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                  Subido por: {invoice.user.name}
                </p>
              )}
              <div className="flex items-center justify-between">
                <span className={`text-xs ${theme.textMuted}`}>
                  {new Date(invoice.createdAt).toLocaleDateString('es-PE', {
                    day: '2-digit',
                    month: 'short',
                  })}
                </span>
                {invoice.totalAmount != null &&
                  (() => {
                    const cur = invoice.currency || 'S/'
                    const total = Number(invoice.totalAmount)
                    if (invoice.isCreditNote) {
                      return (
                        <p className="font-bold text-rose-600">
                          − {cur} {total.toFixed(2)}
                        </p>
                      )
                    }
                    const info = ndcNet?.byInvoiceId[invoice.id]
                    if (info && info.ndcCount > 0) {
                      return (
                        <div className="text-right">
                          <p className="font-bold text-emerald-700 leading-tight">
                            {cur} {info.neto.toFixed(2)}
                          </p>
                          <p className="text-[11px] text-gray-400 line-through">
                            {cur} {total.toFixed(2)}
                          </p>
                        </div>
                      )
                    }
                    return (
                      <p className="font-bold text-indigo-600">
                        {cur} {total.toFixed(2)}
                      </p>
                    )
                  })()}
              </div>
            </div>
          </AnimatedCard>
        </SlideUp>
      ))}
    </div>
  )
})
