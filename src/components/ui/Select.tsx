'use client'

import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Search, ChevronDown, X, Check } from 'lucide-react'
import { cx } from './cx'

export interface SelectOption {
  value: string
  label: string
  hint?: string
}

interface SelectProps {
  value: string
  onChange: (v: string) => void
  options: SelectOption[]
  placeholder?: string
  searchable?: boolean
  clearable?: boolean
  disabled?: boolean
  icon?: React.ReactNode
  className?: string
}

const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Combobox premium token-driven. Reemplazo drop-in del `<select>` nativo
 * (mismo footprint: px-3 py-2 text-sm w-full). Responde a data-theme/data-mode.
 */
export function Select({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar',
  searchable = true,
  clearable = true,
  disabled,
  icon,
  className,
}: SelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const selected = options.find((o) => o.value === value)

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
    if (open && popRef.current && !prefersReduced()) {
      gsap.fromTo(
        popRef.current,
        { opacity: 0, y: -6, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power3.out' }
      )
    }
    if (open && searchable) setTimeout(() => inputRef.current?.focus(), 30)
  }, [open, searchable])

  const filtered = query.trim() ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())) : options

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'w-full px-3 py-2 text-sm rounded-token border border-line bg-surface text-ink',
          'flex items-center gap-2 transition-all hover:border-brand/50 disabled:opacity-50',
          'focus:outline-none',
          open && 'ring-2 ring-token/30 border-brand',
          className
        )}
      >
        {icon && <span className="flex-shrink-0 text-ink-muted">{icon}</span>}
        <span className={cx('flex-1 text-left truncate', !selected && 'text-ink-muted')}>
          {selected?.label || placeholder}
        </span>
        {clearable && value && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation()
              onChange('')
            }}
            className="p-0.5 rounded hover:bg-surface-2"
          >
            <X className="w-3.5 h-3.5 text-ink-muted" />
          </span>
        )}
        <ChevronDown className={cx('w-4 h-4 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          ref={popRef}
          className="absolute z-50 mt-1 w-full rounded-token-lg border border-line bg-surface shadow-pop overflow-hidden"
        >
          {searchable && (
            <div className="p-2 border-b border-line">
              <div className="flex items-center gap-2 px-2 py-1.5 rounded-token-sm bg-surface-2">
                <Search className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar..."
                  className="bg-transparent flex-1 text-sm outline-none text-ink placeholder:text-ink-muted"
                />
              </div>
            </div>
          )}
          <div className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-ink-muted">Sin resultados</div>
            ) : (
              filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                    setQuery('')
                  }}
                  className={cx(
                    'w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between gap-2',
                    o.value === value ? 'bg-brand/10 text-brand font-medium' : 'text-ink-secondary hover:bg-surface-2'
                  )}
                >
                  <span className="truncate flex items-center gap-2">
                    {o.value === value && <Check className="w-3.5 h-3.5" />}
                    {o.label}
                  </span>
                  {o.hint && <span className="text-[10px] flex-shrink-0 text-ink-muted">{o.hint}</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
