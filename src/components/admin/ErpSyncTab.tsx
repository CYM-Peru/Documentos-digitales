'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Clock, RefreshCw, Zap } from '@/lib/icons'
import { apiUrl } from '@/lib/api-url'

interface ErpSyncStatus {
  jobName: string
  lastSuccessAt: string | null
  lastSuccessMinutesAgo: number | null
  isRunning: boolean
  runningMinutes: number | null
  stuck: boolean
  pendingDocs: number
}
interface LastRelease {
  at: string
  by: string | null
}

/** "1h 51m" / "47m" / "menos de 1 min" */
function formatDur(mins: number | null): string {
  if (mins == null) return '—'
  if (mins < 1) return 'menos de 1 min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function formatWhen(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function ErpSyncTab() {
  const [status, setStatus] = useState<ErpSyncStatus | null>(null)
  const [lastRelease, setLastRelease] = useState<LastRelease | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [releasing, setReleasing] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/erp-sync'), { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al consultar el estado')
      setStatus(data.status)
      setLastRelease(data.lastRelease || null)
      setError(null)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStatus()
    pollRef.current = setInterval(fetchStatus, 20000)
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [fetchStatus])

  const handleRelease = async () => {
    setShowConfirm(false)
    setReleasing(true)
    setToast(null)
    try {
      const res = await fetch(apiUrl('/api/admin/erp-sync'), { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'No se pudo liberar')
      setToast({ type: 'success', text: data.message || 'Sincronización liberada.' })
      // Re-consultar varias veces para ver cómo bajan los pendientes
      ;[3000, 8000, 15000, 30000].forEach((ms) => setTimeout(fetchStatus, ms))
    } catch (e: any) {
      setToast({ type: 'error', text: e.message })
    } finally {
      setReleasing(false)
    }
  }

  if (loading) {
    return (
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-8 border border-gray-200 shadow-md flex items-center justify-center">
        <RefreshCw className="w-5 h-5 text-emerald-600 animate-spin" />
        <span className="ml-2 text-sm text-gray-600">Consultando estado de la sincronización…</span>
      </div>
    )
  }

  const stuck = status?.stuck ?? false
  const pending = status?.pendingDocs ?? 0
  // Verde: todo al día. Ámbar: hay pendientes pero no atascado (en cola normal). Rojo: atascado.
  const level: 'ok' | 'warn' | 'bad' = stuck ? 'bad' : pending > 0 ? 'warn' : 'ok'

  const palette = {
    ok: {
      dot: 'bg-emerald-500',
      ring: 'border-emerald-200',
      soft: 'from-emerald-50 to-teal-50',
      text: 'text-emerald-700',
      label: 'Funcionando',
      Icon: CheckCircle2,
    },
    warn: {
      dot: 'bg-amber-500',
      ring: 'border-amber-200',
      soft: 'from-amber-50 to-orange-50',
      text: 'text-amber-700',
      label: 'Procesando',
      Icon: Clock,
    },
    bad: {
      dot: 'bg-red-500',
      ring: 'border-red-300',
      soft: 'from-red-50 to-rose-50',
      text: 'text-red-700',
      label: 'Atascada',
      Icon: AlertTriangle,
    },
  }[level]

  return (
    <div className="space-y-3 animate-fade-in-up">
      <div className={`bg-white/80 backdrop-blur-sm rounded-xl p-4 border ${palette.ring} shadow-md`}>
        {/* Encabezado */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent mb-1 flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-600" />
              Sincronización con el contable
            </h2>
            <p className="text-xs text-gray-600">
              Tarea automática del ERP que mueve los documentos al sistema contable (corre cada 2 minutos).
            </p>
          </div>
          <button
            onClick={fetchStatus}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-500"
            title="Actualizar estado"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* Tarjeta de estado */}
        <div className={`rounded-xl border ${palette.ring} bg-gradient-to-br ${palette.soft} p-4`}>
          <div className="flex items-center gap-3 mb-3">
            <span className="relative flex h-3.5 w-3.5">
              {level !== 'ok' && (
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full ${palette.dot} opacity-60`}
                />
              )}
              <span className={`relative inline-flex h-3.5 w-3.5 rounded-full ${palette.dot}`} />
            </span>
            <span className={`text-base font-bold ${palette.text} flex items-center gap-1.5`}>
              <palette.Icon className="w-4 h-4" />
              {stuck ? `Atascada hace ${formatDur(status?.runningMinutes ?? null)}` : palette.label}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-gray-600">
              <Clock className="w-3.5 h-3.5 text-gray-400" />
              <span>
                Última sincronización OK:{' '}
                <strong className="text-gray-800">
                  {status?.lastSuccessMinutesAgo != null ? `hace ${formatDur(status.lastSuccessMinutesAgo)}` : '—'}
                </strong>
                {status?.lastSuccessAt ? ` (${status.lastSuccessAt.slice(11)})` : ''}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-gray-600">
              <Activity className="w-3.5 h-3.5 text-gray-400" />
              <span>
                Documentos esperando:{' '}
                <strong className={pending > 0 ? 'text-amber-700' : 'text-emerald-700'}>{pending}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Botón liberar */}
        <div className="mt-4 flex flex-col items-center gap-2">
          <button
            onClick={() => setShowConfirm(true)}
            disabled={releasing}
            className={`w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
              stuck
                ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white hover:from-red-700 hover:to-rose-700 shadow-md hover:shadow-lg transform hover:scale-[1.02] animate-pulse-soft'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300'
            }`}
          >
            {releasing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Liberando…
              </>
            ) : (
              <>
                <Zap className="w-4 h-4" />
                Liberar sincronización
              </>
            )}
          </button>
          {!stuck && (
            <p className="text-[11px] text-gray-400">
              {pending > 0
                ? 'Los documentos están en cola; se procesan solos en minutos.'
                : 'Todo al día. Úsalo solo si los documentos dejan de pasar al contable.'}
            </p>
          )}
        </div>

        {/* Toast resultado */}
        {toast && (
          <div
            className={`mt-3 p-3 rounded-lg border text-sm font-medium animate-scale-in ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {toast.text}
          </div>
        )}

        {error && (
          <div className="mt-3 p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs">{error}</div>
        )}

        {/* Última liberación */}
        {lastRelease && (
          <p className="mt-3 text-[11px] text-gray-400 text-center">
            Última liberación: {lastRelease.by || 'admin'} · {formatWhen(lastRelease.at)}
          </p>
        )}
      </div>

      {/* Modal de confirmación */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setShowConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <h3 className="text-base font-bold text-gray-900">¿Liberar la sincronización?</h3>
            </div>
            <p className="text-sm text-gray-600 mb-2">
              Esto reinicia la tarea del ERP que mueve los documentos al contable. En 1–2 minutos los documentos
              pendientes deberían pasar.
            </p>
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg p-2.5 mb-4">
              Nota: esa tarea también hace otro mantenimiento del ERP. Es seguro reiniciarla, pero úsala solo cuando los
              documentos no estén pasando.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowConfirm(false)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleRelease}
                className="px-4 py-2 text-sm font-bold text-white bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 rounded-lg shadow-md transition-all flex items-center gap-2"
              >
                <Zap className="w-4 h-4" />
                Sí, liberar
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes pulse-soft {
          0%,
          100% {
            box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.4);
          }
          50% {
            box-shadow: 0 0 0 8px rgba(239, 68, 68, 0);
          }
        }
        .animate-pulse-soft {
          animation: pulse-soft 1.8s ease-in-out infinite;
        }
        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        .animate-fade-in {
          animation: fade-in 0.2s ease-out;
        }
      `}</style>
    </div>
  )
}
