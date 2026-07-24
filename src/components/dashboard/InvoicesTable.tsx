'use client'

import { memo } from 'react'

import type { Invoice, Rendicion } from '@/types/dashboard'
import { Clock, CircleX, AlertTriangle, Wallet, ClipboardList, Package, Ruler, ReceiptText, Info } from '@/lib/icons'
import type { InvoiceNetInfo } from '@/lib/credit-note'

interface NdcNet {
  byInvoiceId: Record<string, InvoiceNetInfo>
  totalBruto: number
  totalNdc: number
  totalNeto: number
}

interface InvoicesTableProps {
  invoices: Invoice[]
  selectionMode: boolean
  selectedIds: string[]
  rendiciones: Rendicion[]
  userRole: string
  theme: {
    card: string
    cardBorder: string
    text: string
    textMuted: string
  }
  /** Netos calculados por NDC (mapa por factura + totales). */
  ndcNet?: NdcNet
  /** Mostrar la fila de total neto (cuando hay una rendición/caja seleccionada). */
  showNetTotal?: boolean
  onToggleSelection: (id: string) => void
  onSelectAll: (checked: boolean) => void
  onSelectInvoice: (invoice: Invoice) => void
  onDelete: (id: string) => Promise<void>
  onAssignNumber: (invoice: Invoice) => void
  getDocumentTypeName: (plural?: boolean, capitalize?: boolean) => string
  getRendicionStatus: (nroRendicion: string) => { label: string; color: string; isOpen: boolean }
}

export const InvoicesTable = memo(function InvoicesTable({
  invoices,
  selectionMode,
  selectedIds,
  rendiciones,
  userRole,
  theme,
  ndcNet,
  showNetTotal,
  onToggleSelection,
  onSelectAll,
  onSelectInvoice,
  onDelete,
  onAssignNumber,
  getDocumentTypeName,
  getRendicionStatus,
}: InvoicesTableProps) {
  const fmt = (n: number) => n.toFixed(2)
  // Sufijo de moneda para el total. Si la rendición mezcla monedas (raro), no etiquetamos
  // con una sola para no mostrar un total combinado engañoso bajo un símbolo incorrecto.
  const monedasDistintas = new Set(invoices.map((i) => i.currency).filter(Boolean))
  const currencyLabel = monedasDistintas.size > 1 ? '' : invoices.find((i) => i.currency)?.currency || 'S/'
  return (
    <div
      className={`${theme.card} backdrop-blur-sm rounded-2xl overflow-hidden border ${theme.cardBorder} shadow-sm -mx-3 sm:mx-0`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1400px]">
          <thead className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white">
            <tr>
              {selectionMode && (
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === invoices.length && invoices.length > 0}
                    onChange={(e) => onSelectAll(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 border-white rounded focus:ring-white"
                  />
                </th>
              )}
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Estado</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Fecha</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Emisor</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">RUC Emisor</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Serie-Número</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Tipo Doc</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">N° Caja/Rend</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                Descripción / Ítems
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">Subtotal</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">IGV</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">Total</th>
              <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider">SUNAT</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Creado por</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">Comentarios</th>
              <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {invoices.map((invoice, idx) => (
              <tr
                key={invoice.id}
                className={`hover:bg-indigo-50 transition-colors animate-fade-in ${
                  selectedIds.includes(invoice.id) ? 'bg-indigo-100' : ''
                }`}
                style={{ animationDelay: `${idx * 0.02}s` }}
              >
                {selectionMode && (
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(invoice.id)}
                      onChange={() => onToggleSelection(invoice.id)}
                      className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                    />
                  </td>
                )}
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1">
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold ${
                        invoice.status === 'COMPLETED'
                          ? 'bg-green-100 text-green-800'
                          : invoice.status === 'PROCESSING'
                            ? 'bg-yellow-100 text-yellow-800'
                            : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {invoice.status === 'COMPLETED' ? (
                        '✓ OK'
                      ) : invoice.status === 'PROCESSING' ? (
                        <>
                          <Clock className="w-3 h-3 inline mr-1" />
                          Proc
                        </>
                      ) : (
                        '✗ Error'
                      )}
                    </span>
                    {invoice.isDuplicate && (
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">
                        <CircleX className="w-3 h-3 inline mr-1 text-red-500" /> DUP
                      </span>
                    )}
                    {invoice.isCreditNote && (
                      <span
                        className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700"
                        title="Nota de crédito aplicada (resta del total)"
                      >
                        <ReceiptText className="w-3 h-3 inline mr-1" /> NDC
                      </span>
                    )}
                    {!invoice.isCreditNote && (ndcNet?.byInvoiceId[invoice.id]?.ndcCount ?? 0) > 0 && (
                      <span
                        className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800"
                        title={`Tiene ${ndcNet!.byInvoiceId[invoice.id].ndcCount} nota(s) de crédito aplicada(s)`}
                      >
                        <ReceiptText className="w-3 h-3 inline mr-1" /> Con NDC
                      </span>
                    )}
                    {(invoice.tipoOperacion === 'RENDICION' || invoice.tipoOperacion === 'CAJA_CHICA') &&
                      !invoice.nroRendicion && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            onAssignNumber(invoice)
                          }}
                          className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-800 hover:bg-orange-200 transition-colors cursor-pointer"
                          title="Click para asignar número"
                        >
                          <AlertTriangle className="w-3 h-3 inline mr-1" /> Sin # →
                        </button>
                      )}
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                  {new Date(invoice.createdAt).toLocaleDateString('es-PE', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </td>
                <td className="px-4 py-3 text-sm text-gray-900 font-medium max-w-xs truncate">
                  {invoice.vendorName ||
                    invoice.razonSocialEmisor ||
                    (invoice.status === 'PROCESSING' ? 'Procesando...' : 'Sin proveedor')}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 font-mono">{invoice.rucEmisor || '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-900 font-mono font-semibold">
                  {invoice.invoiceNumber || invoice.serieNumero || 'N/A'}
                </td>
                <td className="px-4 py-3 text-xs text-gray-600">{invoice.documentType || '-'}</td>
                <td className="px-4 py-3 text-sm font-semibold">
                  {invoice.nroRendicion ? (
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs border ${getRendicionStatus(invoice.nroRendicion).color || 'bg-blue-100 text-blue-800'}`}
                    >
                      {getRendicionStatus(invoice.nroRendicion).label}{' '}
                      {invoice.tipoOperacion === 'CAJA_CHICA' ? (
                        <Wallet className="w-3 h-3 inline mx-1" />
                      ) : (
                        <ClipboardList className="w-3 h-3 inline mx-1" />
                      )}{' '}
                      {invoice.nroRendicion}
                      {!getRendicionStatus(invoice.nroRendicion).isOpen && (
                        <span className="ml-1 text-[10px]">(Cerrada)</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 max-w-xs">
                  {(() => {
                    // Extraer items del ocrData
                    const items = invoice.ocrData?.rawData?.items || []

                    if (items.length === 0) {
                      return <span className="text-gray-400 italic">Sin descripción</span>
                    }

                    // Mostrar los primeros 2 items
                    const itemsToShow = items.slice(0, 2)
                    const remainingCount = items.length - itemsToShow.length

                    return (
                      <div className="group relative">
                        <div className="space-y-1">
                          {itemsToShow.map((item: any, idx: number) => (
                            <div key={idx} className="flex items-start gap-2">
                              <span className="text-indigo-600 font-semibold text-xs">{item.cantidad}x</span>
                              <span className="truncate text-xs">{item.descripcion || 'Sin descripción'}</span>
                            </div>
                          ))}
                          {remainingCount > 0 && (
                            <div className="text-xs text-indigo-600 font-semibold">... y {remainingCount} más</div>
                          )}
                        </div>

                        {/* Tooltip con todos los items al hacer hover */}
                        {items.length > 0 && (
                          <div className="absolute left-0 top-full mt-2 hidden group-hover:block z-50 bg-gray-900 text-white p-4 rounded-lg shadow-2xl min-w-[300px] max-w-[500px]">
                            <div className="font-bold text-xs mb-3 text-indigo-300 uppercase flex items-center justify-between">
                              <span>Todos los ítems ({items.length})</span>
                              <span className="text-gray-400 font-normal normal-case text-xs">
                                <AlertTriangle className="w-3 h-3 inline mr-1" /> = Precio alto
                              </span>
                            </div>
                            <div className="space-y-2 max-h-[300px] overflow-y-auto">
                              {(() => {
                                // Calcular precio promedio para identificar items caros
                                const totalItems = items.reduce(
                                  (sum: number, item: any) => sum + (item.totalItem || item.valorVenta || 0),
                                  0
                                )
                                const avgPrice = totalItems / items.length
                                const highPriceThreshold = avgPrice * 1.5 // 50% más que el promedio

                                return items.map((item: any, idx: number) => {
                                  const itemTotal = item.totalItem || item.valorVenta || 0
                                  const isExpensive = itemTotal > highPriceThreshold && itemTotal > 100
                                  const precioUnitario =
                                    item.precioVentaUnitario || item.valorUnitario || itemTotal / (item.cantidad || 1)

                                  return (
                                    <div
                                      key={idx}
                                      className={`border-b border-gray-700 pb-2 ${
                                        isExpensive
                                          ? 'bg-gradient-to-r from-orange-900/30 to-red-900/30 p-2 rounded-lg border-l-4 border-orange-500'
                                          : ''
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                          <div className="flex items-center gap-2 mb-1">
                                            <span
                                              className={`${
                                                isExpensive
                                                  ? 'bg-gradient-to-r from-orange-600 to-red-600'
                                                  : 'bg-indigo-600'
                                              } text-white px-2 py-0.5 rounded text-xs font-bold`}
                                            >
                                              {item.cantidad}x
                                            </span>
                                            <span className="text-sm font-semibold flex items-center gap-1">
                                              {item.descripcion || 'Sin descripción'}
                                              {isExpensive && (
                                                <span title="Precio alto">
                                                  <AlertTriangle className="w-3 h-3 inline text-orange-500" />
                                                </span>
                                              )}
                                            </span>
                                          </div>
                                          {item.codigoProducto && (
                                            <div className="text-xs text-gray-400 ml-8">
                                              <Package className="w-3 h-3 inline mr-1" /> Código: {item.codigoProducto}
                                            </div>
                                          )}
                                          {item.unidadMedida && (
                                            <div className="text-xs text-gray-400 ml-8">
                                              <Ruler className="w-3 h-3 inline mr-1" /> Unidad: {item.unidadMedida}
                                            </div>
                                          )}
                                        </div>
                                        <div className="text-right">
                                          {precioUnitario > 0 && (
                                            <div
                                              className={`text-xs font-semibold mb-1 ${
                                                isExpensive ? 'text-orange-400' : 'text-blue-400'
                                              }`}
                                            >
                                              <Wallet className="w-3 h-3 inline mr-1" /> Unit:{' '}
                                              {invoice.currency || 'S/'} {Number(precioUnitario).toFixed(2)}
                                            </div>
                                          )}
                                          <div
                                            className={`text-sm font-bold ${
                                              isExpensive ? 'text-orange-400 text-base' : 'text-green-400'
                                            }`}
                                          >
                                            {invoice.currency || 'S/'} {Number(itemTotal).toFixed(2)}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  )
                                })
                              })()}
                            </div>
                            {/* Footer con total */}
                            <div className="mt-3 pt-3 border-t border-gray-700 flex items-center justify-between">
                              <span className="text-xs text-gray-400 font-semibold uppercase">
                                Total {getDocumentTypeName()}:
                              </span>
                              <span className="text-lg font-bold text-green-400">
                                {invoice.currency || 'S/'}{' '}
                                {invoice.totalAmount != null ? Number(invoice.totalAmount).toFixed(2) : '0.00'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })()}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 text-right font-mono">
                  {invoice.subtotal ? `${invoice.currency || 'S/'} ${Number(invoice.subtotal).toFixed(2)}` : '-'}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 text-right font-mono">
                  {invoice.igvMonto ? `${invoice.currency || 'S/'} ${Number(invoice.igvMonto).toFixed(2)}` : '-'}
                </td>
                <td className="px-4 py-3 text-sm font-bold text-right font-mono">
                  {(() => {
                    const cur = invoice.currency || 'S/'
                    if (invoice.totalAmount == null) return <span className="text-indigo-600">-</span>
                    const total = Number(invoice.totalAmount)
                    // NDC: se muestra en negativo (resta).
                    if (invoice.isCreditNote) {
                      return (
                        <span className="text-rose-600" title="Monto que resta a la factura">
                          − {cur} {fmt(total)}
                        </span>
                      )
                    }
                    // Factura con NDC: neto + bruto tachado.
                    const info = ndcNet?.byInvoiceId[invoice.id]
                    if (info && info.ndcCount > 0) {
                      return (
                        <div className="group relative inline-flex flex-col items-end">
                          <span className="text-emerald-700">
                            {cur} {fmt(info.neto)}
                          </span>
                          <span className="text-[11px] text-gray-400 line-through font-normal">
                            {cur} {fmt(total)}
                          </span>
                          <div className="absolute right-0 top-full mt-2 hidden group-hover:block z-50 bg-gray-900 text-white p-3 rounded-lg shadow-2xl min-w-[180px] text-left normal-case">
                            <div className="font-bold text-xs mb-2 text-rose-300 uppercase">Neto con NDC</div>
                            <div className="flex items-center justify-between text-xs gap-4">
                              <span className="text-gray-400">Factura</span>
                              <span className="font-mono">
                                {cur} {fmt(total)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-xs gap-4">
                              <span className="text-gray-400">NDC ({info.ndcCount})</span>
                              <span className="font-mono text-rose-300">
                                − {cur} {fmt(info.ndcTotal)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-sm gap-4 mt-1 pt-1 border-t border-gray-700">
                              <span className="text-gray-300 font-semibold">Neto</span>
                              <span className="font-mono font-bold text-emerald-400">
                                {cur} {fmt(info.neto)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    }
                    return (
                      <span className="text-indigo-600">
                        {cur} {fmt(total)}
                      </span>
                    )
                  })()}
                </td>
                <td className="px-4 py-3 text-center">
                  {invoice.sunatVerified === true ? (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                      ✓ Válido
                    </span>
                  ) : invoice.sunatVerified === false && invoice.sunatEstadoCp === '0' ? (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">
                      ✗ No Existe
                    </span>
                  ) : invoice.sunatVerified === false && invoice.sunatEstadoCp === '2' ? (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-800">
                      ⊘ Anulado
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
                      <Clock className="w-3 h-3 inline mr-1" /> Pend
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                  {invoice.user?.name || invoice.user?.email || '-'}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 max-w-xs">
                  {invoice.observacion || invoice.glosaEditada ? (
                    <div className="group relative">
                      <span
                        className="truncate block max-w-[150px]"
                        title={invoice.observacion || invoice.glosaEditada || ''}
                      >
                        {invoice.observacion || invoice.glosaEditada}
                      </span>
                      {/* Tooltip con comentario completo al hacer hover */}
                      <div className="absolute left-0 top-full mt-2 hidden group-hover:block z-50 bg-gray-900 text-white p-3 rounded-lg shadow-2xl min-w-[200px] max-w-[350px]">
                        <div className="font-bold text-xs mb-2 text-indigo-300 uppercase">Comentarios</div>
                        <p className="text-sm whitespace-pre-wrap">{invoice.observacion || invoice.glosaEditada}</p>
                      </div>
                    </div>
                  ) : (
                    <span className="text-gray-400 italic">Sin comentarios</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => onSelectInvoice(invoice)}
                      className="p-2 text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors"
                      title="Ver detalles"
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
                    <button
                      onClick={() => onSelectInvoice(invoice)}
                      className="p-2 text-green-600 hover:bg-green-100 rounded-lg transition-colors"
                      title="Editar"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                    </button>
                    <button
                      onClick={() => onDelete(invoice.id)}
                      className="p-2 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                      title="Eliminar"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                        />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          {showNetTotal && ndcNet && ndcNet.totalNdc > 0 && (
            <tfoot className="bg-gray-50 border-t-2 border-gray-200">
              <tr className="text-sm">
                {/* Etiquetas: hasta antes de Subtotal */}
                <td colSpan={selectionMode ? 9 : 8} className="px-4 py-3 text-right font-semibold text-gray-700">
                  <span className="group relative inline-flex items-center gap-1.5">
                    Total neto de la {getDocumentTypeName(false, false)}
                    <Info className="w-3.5 h-3.5 text-gray-400" />
                    <span className="absolute right-0 bottom-full mb-2 hidden group-hover:block z-50 w-64 bg-gray-900 text-white text-xs font-normal normal-case p-3 rounded-lg shadow-2xl text-left">
                      Suma de las facturas menos las notas de crédito (NDC) aplicadas. El ERP descuenta cada NDC por su
                      lado al reconocerla en el debe.
                    </span>
                  </span>
                </td>
                {/* Subtotal: bruto */}
                <td className="px-4 py-3 text-right font-mono text-gray-600">
                  {currencyLabel} {fmt(ndcNet.totalBruto)}
                </td>
                {/* IGV: NDC en negativo */}
                <td className="px-4 py-3 text-right font-mono text-rose-600">
                  − {currencyLabel} {fmt(ndcNet.totalNdc)}
                </td>
                {/* Total: neto */}
                <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                  {currencyLabel} {fmt(ndcNet.totalNeto)}
                </td>
                <td colSpan={4}></td>
              </tr>
              <tr className="text-[11px] text-gray-400">
                <td colSpan={selectionMode ? 9 : 8}></td>
                <td className="px-4 pb-2 text-right font-normal">Facturas</td>
                <td className="px-4 pb-2 text-right font-normal">NDC aplicadas</td>
                <td className="px-4 pb-2 text-right font-normal">Neto</td>
                <td colSpan={4}></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
})
