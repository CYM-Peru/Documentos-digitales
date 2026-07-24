'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'

interface InvoiceReviewModalProps {
  invoiceId: string
  remainingCount?: number
  onClose: (saved: boolean) => void
}

const formatMoney = (val: any, currency: string = 'PEN') => {
  if (val == null) return '—'
  const num = Number(val)
  if (isNaN(num)) return '—'
  const symbol = currency === 'USD' ? '$' : 'S/'
  return `${symbol} ${num.toFixed(2)}`
}

const formatDate = (d: any) => {
  if (!d) return '—'
  try {
    const date = new Date(d)
    return date.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'America/Lima',
    })
  } catch {
    return '—'
  }
}

const MAX_POLL_ATTEMPTS = 40 // 40 × 1.5s = 60 s timeout

export default function InvoiceReviewModal({ invoiceId, remainingCount = 0, onClose }: InvoiceReviewModalProps) {
  const [invoice, setInvoice] = useState<any>(null)
  const [glosa, setGlosa] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [pollAttempts, setPollAttempts] = useState(0)
  const initRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    let attempts = 0

    const tick = async () => {
      if (cancelled) return
      try {
        const res = await fetch(apiUrl(`/api/invoices/${invoiceId}`), {
          cache: 'no-store',
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        const inv = data.invoice || data
        if (cancelled) return
        setInvoice(inv)
        setPollAttempts(attempts)

        const done = inv.status === 'COMPLETED' || inv.status === 'FAILED'
        if (done || attempts >= MAX_POLL_ATTEMPTS) {
          if (!initRef.current) {
            setGlosa(inv.glosaEditada || inv.conceptoGasto || inv.resumenItems || '')
            initRef.current = true
          }
          setLoading(false)
          return
        }
        attempts++
        setTimeout(tick, 1500)
      } catch (err) {
        console.error('Review polling error', err)
        if (!cancelled) setLoading(false)
      }
    }

    tick()
    return () => {
      cancelled = true
    }
  }, [invoiceId])

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch(apiUrl(`/api/invoices/${invoiceId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ glosaEditada: glosa.trim() || null }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || `HTTP ${res.status}`)
      }
      toast.success(glosa.trim() ? 'Glosa guardada' : 'Documento guardado sin glosa manual')
      onClose(true)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Error al guardar la glosa')
    } finally {
      setSaving(false)
    }
  }

  const handleSkip = () => {
    if (saving) return
    onClose(false)
  }

  const tipoDoc = invoice?.documentType || invoice?.documentTypeCode || '—'
  const proveedor =
    invoice?.razonSocialEmisor || invoice?.vendorName || (invoice?.rucEmisor ? `RUC ${invoice.rucEmisor}` : '—')
  const serie = invoice?.serieNumero || invoice?.invoiceNumber || '—'
  const ruc = invoice?.rucEmisor || '—'
  const fecha = formatDate(invoice?.invoiceDate)
  const total = formatMoney(invoice?.totalAmount, invoice?.currency || 'PEN')
  const subtotal = formatMoney(invoice?.subtotal, invoice?.currency || 'PEN')
  const igv = formatMoney(invoice?.igvMonto, invoice?.currency || 'PEN')
  const imageSrc = invoice?.imageUrl ? apiUrl(invoice.imageUrl) : null
  const ocrOk = invoice?.status === 'COMPLETED'
  const ocrFailed = invoice?.status === 'FAILED'
  const ocrTimeout = !loading && !ocrOk && !ocrFailed

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-gray-900 truncate">
              Revisar documento{' '}
              {remainingCount > 0 ? `· ${remainingCount} pendiente${remainingCount === 1 ? '' : 's'}` : ''}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {loading
                ? `Leyendo el documento con IA${pollAttempts > 0 ? ` (intento ${pollAttempts})` : ''}…`
                : ocrFailed
                  ? 'La lectura automática falló — puedes guardar igual y editar manualmente'
                  : ocrTimeout
                    ? 'La lectura demoró más de lo normal — puedes guardar y verificar después'
                    : 'Verifica los datos extraídos y agrega una glosa (opcional)'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0 disabled:opacity-40"
            aria-label="Cerrar"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <svg className="w-10 h-10 animate-spin text-indigo-600" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              <p className="mt-3 text-sm">Procesando con Claude Opus 4.7…</p>
              <p className="text-xs text-gray-400 mt-1">Esto suele tardar 5–15 segundos</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-[200px,1fr] gap-5">
                {imageSrc ? (
                  <a
                    href={imageSrc}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg overflow-hidden border border-gray-200 bg-gray-50 hover:opacity-90 transition-opacity"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageSrc} alt="Documento" className="w-full h-44 md:h-52 object-cover" />
                  </a>
                ) : (
                  <div className="h-44 md:h-52 rounded-lg border border-dashed border-gray-300 grid place-items-center text-xs text-gray-400">
                    Sin imagen
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-gray-500">Tipo</dt>
                  <dd className="font-medium text-gray-900 truncate" title={tipoDoc}>
                    {tipoDoc}
                  </dd>
                  <dt className="text-gray-500">Proveedor</dt>
                  <dd className="font-medium text-gray-900 truncate" title={proveedor}>
                    {proveedor}
                  </dd>
                  <dt className="text-gray-500">RUC</dt>
                  <dd className="font-mono text-gray-900">{ruc}</dd>
                  <dt className="text-gray-500">Serie-Número</dt>
                  <dd className="font-mono text-gray-900">{serie}</dd>
                  <dt className="text-gray-500">Fecha emisión</dt>
                  <dd className="text-gray-900">{fecha}</dd>
                  <dt className="text-gray-500">Subtotal</dt>
                  <dd className="text-gray-900">{subtotal}</dd>
                  <dt className="text-gray-500">IGV</dt>
                  <dd className="text-gray-900">{igv}</dd>
                  <dt className="text-gray-500">Total</dt>
                  <dd className="font-semibold text-gray-900">{total}</dd>
                </dl>
              </div>

              {(ocrFailed || ocrTimeout) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  La lectura automática no completó. Igual puedes guardar el documento con una glosa manual y revisar
                  los datos extraídos desde el listado.
                </div>
              )}

              <div>
                <label htmlFor="glosa" className="block text-sm font-semibold text-gray-900 mb-1.5">
                  Glosa / Descripción del gasto <span className="text-gray-400 font-normal">(opcional)</span>
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Esto viaja a la rendición / caja chica como descripción del documento. Si lo dejas vacío, el sistema
                  arma una descripción automática con los ítems leídos.
                </p>
                <textarea
                  id="glosa"
                  value={glosa}
                  onChange={(e) => setGlosa(e.target.value.slice(0, 500))}
                  rows={4}
                  maxLength={500}
                  disabled={saving}
                  placeholder="Ej: Almuerzo equipo Ica — visita tienda ATC viernes 15/05"
                  style={{ colorScheme: 'light' }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:bg-gray-100 disabled:text-gray-600"
                />
                <div className="mt-1 flex items-center justify-between text-xs text-gray-400">
                  <span>{glosa.length}/500</span>
                  {glosa.trim() === '' && (invoice?.resumenItems || invoice?.razonSocialEmisor) && (
                    <button
                      type="button"
                      onClick={() =>
                        setGlosa(invoice?.resumenItems || `Gasto en ${invoice?.razonSocialEmisor || 'proveedor'}`)
                      }
                      className="text-indigo-600 hover:text-indigo-700 font-medium"
                    >
                      Usar sugerencia del OCR
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between gap-3 bg-gray-50">
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            className="text-sm text-gray-600 hover:text-gray-800 font-medium disabled:opacity-40"
          >
            Omitir
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Guardando…
              </>
            ) : (
              <>
                Guardar {remainingCount > 0 ? 'y siguiente' : ''}
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
