'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Select, SelectOption } from '@/components/ui/Select'
import { FileButton } from '@/components/ui/FileButton'
import { Button } from '@/components/ui/Button'
import { toast } from '@/lib/toast'
import { apiUrl } from '@/lib/api-url'
import { ReceiptText, ArrowRight, ArrowLeft, Loader2, CheckCircle2, AlertTriangle, FileText, Info } from '@/lib/icons'
import type { Invoice } from '@/types/dashboard'

interface ApplyCreditNoteModalProps {
  open: boolean
  nroRendicion: string
  operationType: 'RENDICION' | 'CAJA_CHICA'
  /** codLocal de la caja chica (se reenvía en el upload, igual que el flujo normal). */
  codLocal?: string | null
  onClose: () => void
  /** Se llama tras aplicar la NDC para refrescar el listado. */
  onApplied: () => void
}

type Step = 'choose' | 'scan' | 'result'

const MAX_POLL_ATTEMPTS = 40 // 40 × 1.5s = 60s

const money = (val: any, currency = 'PEN') => {
  if (val == null) return '—'
  const n = Number(val)
  if (isNaN(n)) return '—'
  return `${currency === 'USD' ? '$' : 'S/'} ${n.toFixed(2)}`
}

export default function ApplyCreditNoteModal({
  open,
  nroRendicion,
  operationType,
  codLocal,
  onClose,
  onApplied,
}: ApplyCreditNoteModalProps) {
  const [step, setStep] = useState<Step>('choose')
  const [loadingList, setLoadingList] = useState(false)
  const [facturas, setFacturas] = useState<Invoice[]>([])
  const [targetId, setTargetId] = useState('')
  const [uploading, setUploading] = useState(false)
  const [resultInvoice, setResultInvoice] = useState<any>(null)
  const pollRef = useRef(false)

  const opLabel = operationType === 'RENDICION' ? 'Rendición' : 'Caja Chica'

  // Cargar las facturas reales de esta rendición/caja (excluye NDC, solo COMPLETED).
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setStep('choose')
    setTargetId('')
    setResultInvoice(null)
    setLoadingList(true)
    const params = new URLSearchParams({
      tipoOperacion: operationType,
      nroRendicion,
      status: 'COMPLETED',
      excludeCreditNotes: 'true',
    })
    fetch(apiUrl(`/api/invoices?${params.toString()}`), { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        setFacturas(Array.isArray(data.invoices) ? data.invoices : [])
      })
      .catch(() => {
        if (!cancelled) toast.error('No se pudieron cargar las facturas de la rendición')
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, nroRendicion, operationType])

  const target = useMemo(() => facturas.find((f) => f.id === targetId) || null, [facturas, targetId])

  const options: SelectOption[] = useMemo(
    () =>
      facturas.map((f) => ({
        value: f.id,
        label: `${f.serieNumero || f.invoiceNumber || 'S/N'} · ${
          f.razonSocialEmisor || f.vendorName || 'Sin proveedor'
        }`,
        hint: money(f.totalAmount, f.currency || 'PEN'),
      })),
    [facturas]
  )

  // Polling del resultado tras subir la NDC.
  const pollResult = (invoiceId: string) => {
    let attempts = 0
    pollRef.current = true
    const tick = async () => {
      if (!pollRef.current) return
      try {
        const res = await fetch(apiUrl(`/api/invoices/${invoiceId}`), { cache: 'no-store' })
        const data = await res.json()
        const inv = data.invoice || data
        setResultInvoice(inv)
        const done = inv.status === 'COMPLETED' || inv.status === 'FAILED'
        if (done || attempts >= MAX_POLL_ATTEMPTS) {
          setUploading(false)
          onApplied()
          return
        }
        attempts++
        setTimeout(tick, 1500)
      } catch {
        setUploading(false)
      }
    }
    tick()
  }

  useEffect(
    () => () => {
      pollRef.current = false
    },
    []
  )

  const handleScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !target) return
    setUploading(true)
    setStep('result')
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('nroRendicion', nroRendicion)
      fd.append('tipoOperacion', operationType)
      fd.append('appliesToInvoiceId', target.id)
      if (codLocal) fd.append('codLocal', codLocal)

      const res = await fetch(apiUrl('/api/invoices/upload'), { method: 'POST', body: fd })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body?.success) {
        throw new Error(body?.error || 'No se pudo subir la nota de crédito')
      }
      toast.success('Nota de crédito enviada — leyéndola con IA')
      onApplied()
      pollResult(body.invoice.id)
    } catch (err: any) {
      setUploading(false)
      setStep('scan')
      toast.error(err.message || 'Error al aplicar la nota de crédito')
    }
  }

  const handleClose = () => {
    pollRef.current = false
    onClose()
  }

  // ── Footer dinámico por paso ──────────────────────────────────────────────
  const footer =
    step === 'choose' ? (
      <>
        <Button variant="secondary" onClick={handleClose}>
          Cancelar
        </Button>
        <Button onClick={() => setStep('scan')} disabled={!targetId} rightIcon={<ArrowRight className="w-4 h-4" />}>
          Continuar
        </Button>
      </>
    ) : step === 'scan' ? (
      <>
        <Button variant="ghost" onClick={() => setStep('choose')} leftIcon={<ArrowLeft className="w-4 h-4" />}>
          Atrás
        </Button>
        <Button variant="secondary" onClick={handleClose}>
          Cancelar
        </Button>
      </>
    ) : (
      <Button onClick={handleClose}>Listo</Button>
    )

  return (
    <Modal
      open={open}
      onClose={handleClose}
      maxWidth="max-w-xl"
      title={
        <span className="flex items-center gap-2">
          <ReceiptText className="w-5 h-5" />
          Aplicar nota de crédito
        </span>
      }
      footer={footer}
    >
      {/* Indicador de pasos */}
      <div className="flex items-center gap-2 mb-5 text-xs font-medium">
        {['Elige la factura', 'Escanea la NDC'].map((labelStep, i) => {
          const idx = i + 1
          const activeIdx = step === 'choose' ? 1 : 2
          const isActive = activeIdx === idx
          const isDone = activeIdx > idx
          return (
            <div key={labelStep} className="flex items-center gap-2">
              <span
                className={[
                  'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition-colors',
                  isActive ? 'bg-brand text-white' : isDone ? 'bg-success text-white' : 'bg-surface-2 text-ink-muted',
                ].join(' ')}
              >
                {idx}
              </span>
              <span className={isActive ? 'text-ink' : 'text-ink-muted'}>{labelStep}</span>
              {idx === 1 && <span className="w-6 h-px bg-line" />}
            </div>
          )
        })}
      </div>

      {/* PASO 1 — Elegir factura destino */}
      {step === 'choose' && (
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            Elige la factura de la {opLabel} N° {nroRendicion} a la que aplicas la nota de crédito. El monto de la NDC
            se descontará de esa factura y del total.
          </p>

          {loadingList ? (
            <div className="flex items-center justify-center gap-2 py-10 text-ink-muted text-sm">
              <Loader2 className="w-5 h-5 animate-spin" /> Cargando facturas…
            </div>
          ) : facturas.length === 0 ? (
            <div className="rounded-token-lg border border-line bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">
              <FileText className="w-6 h-6 mx-auto mb-2 opacity-60" />
              No hay facturas cargadas en esta {opLabel}. Sube primero el documento al que aplicarás la nota de crédito.
            </div>
          ) : (
            <>
              <label className="block text-xs font-semibold text-ink-secondary">Factura / documento</label>
              <Select
                value={targetId}
                onChange={setTargetId}
                options={options}
                placeholder="Selecciona la factura"
                searchable
                clearable
                icon={<FileText className="w-4 h-4" />}
              />

              {target && (
                <div className="rounded-token-lg border border-line bg-surface-2 p-4 text-sm">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    <span className="text-ink-muted">Proveedor</span>
                    <span className="text-ink font-medium truncate">
                      {target.razonSocialEmisor || target.vendorName || '—'}
                    </span>
                    <span className="text-ink-muted">Serie-Número</span>
                    <span className="text-ink font-mono">{target.serieNumero || '—'}</span>
                    <span className="text-ink-muted">Total factura</span>
                    <span className="text-ink font-semibold">
                      {money(target.totalAmount, target.currency || 'PEN')}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* PASO 2 — Escanear la NDC */}
      {step === 'scan' && target && (
        <div className="space-y-4">
          <div className="rounded-token-lg border border-line bg-surface-2 px-4 py-3 text-sm flex items-start gap-2">
            <Info className="w-4 h-4 mt-0.5 text-brand flex-shrink-0" />
            <p className="text-ink-secondary">
              Aplicarás la nota de crédito a{' '}
              <strong className="text-ink">{target.serieNumero || 'la factura elegida'}</strong> (
              {target.razonSocialEmisor || target.vendorName || 'proveedor'}). La leeremos con IA y, si menciona otro
              documento, te avisaremos.
            </p>
          </div>

          <FileButton
            onChange={handleScan}
            accept="image/*,application/pdf"
            disabled={uploading}
            label="Escanea la nota de crédito"
            hint="Arrastra la foto o el PDF, o haz clic para elegir"
            icon={<ReceiptText className="w-5 h-5" />}
          />
          <p className="text-xs text-ink-muted text-center">
            La nota de crédito entra directo, no necesita aprobación.
          </p>
        </div>
      )}

      {/* PASO 3 — Resultado */}
      {step === 'result' && (
        <div className="space-y-4">
          {uploading || !resultInvoice || resultInvoice.status === 'PROCESSING' ? (
            <div className="flex flex-col items-center justify-center py-10 text-ink-muted">
              <Loader2 className="w-9 h-9 animate-spin text-brand" />
              <p className="mt-3 text-sm text-ink-secondary">Leyendo la nota de crédito con IA…</p>
              <p className="text-xs mt-1">Esto suele tardar entre 5 y 15 segundos</p>
            </div>
          ) : resultInvoice.status === 'FAILED' ? (
            <div className="rounded-token-lg border border-warning/40 bg-warning/10 px-4 py-4 text-sm text-ink">
              <AlertTriangle className="w-5 h-5 text-warning mb-1" />
              La lectura automática no completó, pero la nota de crédito quedó registrada y vinculada. Puedes revisar y
              completar los datos desde el listado.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-token-lg border border-success/40 bg-success/10 px-4 py-3 flex items-start gap-2 text-sm">
                <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" />
                <span className="text-ink">
                  Nota de crédito aplicada por{' '}
                  <strong>{money(resultInvoice.totalAmount, resultInvoice.currency || 'PEN')}</strong> a{' '}
                  {target?.serieNumero || 'la factura'}.
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm rounded-token-lg border border-line bg-surface-2 p-4">
                <dt className="text-ink-muted">Tipo</dt>
                <dd className="text-ink font-medium truncate">{resultInvoice.documentType || '—'}</dd>
                <dt className="text-ink-muted">Serie-Número NDC</dt>
                <dd className="text-ink font-mono">{resultInvoice.serieNumero || '—'}</dd>
                <dt className="text-ink-muted">Monto NDC</dt>
                <dd className="text-danger font-semibold">
                  − {money(resultInvoice.totalAmount, resultInvoice.currency || 'PEN')}
                </dd>
              </dl>
              {resultInvoice.observacion && (
                <div className="rounded-token-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-ink flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
                  <span>{resultInvoice.observacion}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
