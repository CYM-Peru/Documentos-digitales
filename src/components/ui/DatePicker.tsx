'use client'

import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { cx } from './cx'

interface DatePickerProps {
  value: string // 'YYYY-MM-DD' | ''
  onChange: (v: string) => void
  placeholder?: string
  min?: string
  max?: string
  disabled?: boolean
  className?: string
}

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const pad = (n: number) => String(n).padStart(2, '0')
const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function parseISO(v: string): { y: number; m: number; d: number } | null {
  const p = v?.split('-').map(Number)
  if (!p || p.length !== 3 || p.some((n) => Number.isNaN(n))) return null
  return { y: p[0], m: p[1] - 1, d: p[2] }
}

/**
 * Calendario popover token-driven. Reemplazo drop-in de `<input type="date">`
 * (mismo footprint y mismo value ISO 'YYYY-MM-DD'). Semana inicia en lunes.
 */
export function DatePicker({
  value,
  onChange,
  placeholder = 'Seleccionar fecha',
  min,
  max,
  disabled,
  className,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const parsed = parseISO(value)
  const today = new Date()
  const [view, setView] = useState(() =>
    parsed ? { y: parsed.y, m: parsed.m } : { y: today.getFullYear(), m: today.getMonth() }
  )

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    if (parsed) setView({ y: parsed.y, m: parsed.m })
    if (popRef.current && !prefersReduced()) {
      gsap.fromTo(
        popRef.current,
        { opacity: 0, y: -6, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power3.out' }
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const firstWeekday = (new Date(view.y, view.m, 1).getDay() + 6) % 7
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const label = parsed ? `${pad(parsed.d)}/${pad(parsed.m + 1)}/${parsed.y}` : ''
  const isDisabledDay = (d: number) => {
    const iso = `${view.y}-${pad(view.m + 1)}-${pad(d)}`
    if (min && iso < min) return true
    if (max && iso > max) return true
    return false
  }
  const prevMonth = () => setView((v) => (v.m === 0 ? { y: v.y - 1, m: 11 } : { y: v.y, m: v.m - 1 }))
  const nextMonth = () => setView((v) => (v.m === 11 ? { y: v.y + 1, m: 0 } : { y: v.y, m: v.m + 1 }))
  const pick = (d: number) => {
    onChange(`${view.y}-${pad(view.m + 1)}-${pad(d)}`)
    setOpen(false)
  }

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'w-full px-3 py-2 text-sm rounded-token border border-line bg-surface text-ink',
          'flex items-center gap-2 transition-all hover:border-brand/50 disabled:opacity-50 focus:outline-none',
          open && 'ring-2 ring-token/30 border-brand',
          className
        )}
      >
        <Calendar className="w-4 h-4 text-ink-muted flex-shrink-0" />
        <span className={cx('flex-1 text-left truncate', !label && 'text-ink-muted')}>{label || placeholder}</span>
      </button>

      {open && (
        <div
          ref={popRef}
          className="absolute z-50 mt-1 w-[17rem] rounded-token-lg border border-line bg-surface shadow-pop p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-token-sm hover:bg-surface-2 text-ink-secondary"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-ink">
              {MESES[view.m]} {view.y}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-token-sm hover:bg-surface-2 text-ink-secondary"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {DIAS.map((d, i) => (
              <div key={i} className="text-center text-[10px] font-medium text-ink-muted py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (d === null) return <div key={i} />
              const isSel = parsed && parsed.y === view.y && parsed.m === view.m && parsed.d === d
              const isToday = today.getFullYear() === view.y && today.getMonth() === view.m && today.getDate() === d
              const dis = isDisabledDay(d)
              return (
                <button
                  key={i}
                  type="button"
                  disabled={dis}
                  onClick={() => pick(d)}
                  className={cx(
                    'h-8 rounded-token-sm text-sm transition-colors flex items-center justify-center',
                    dis && 'opacity-30 pointer-events-none',
                    isSel
                      ? 'bg-brand text-white font-semibold'
                      : isToday
                        ? 'bg-brand/10 text-brand font-medium'
                        : 'text-ink-secondary hover:bg-surface-2'
                  )}
                >
                  {d}
                </button>
              )
            })}
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => {
                const t = new Date()
                onChange(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`)
                setOpen(false)
              }}
              className="text-xs font-medium text-brand hover:underline"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
              className="text-xs text-ink-muted hover:text-ink"
            >
              Limpiar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
