'use client'

import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Search, ChevronDown, X } from '@/lib/icons'

interface Option {
  value: string
  label: string
  hint?: string
}

interface Props {
  value: string
  onChange: (v: string) => void
  options: Option[]
  placeholder?: string
  searchable?: boolean
  dark?: boolean
  icon?: React.ReactNode
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar',
  searchable = true,
  dark = false,
  icon,
}: Props) {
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
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  useEffect(() => {
    if (open && popRef.current) {
      gsap.fromTo(
        popRef.current,
        { opacity: 0, y: -6, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power3.out' }
      )
      if (searchable) setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open, searchable])

  const filtered = query.trim() ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())) : options

  const baseBtn = dark
    ? 'bg-slate-800/60 border-slate-700 text-slate-100 hover:bg-slate-800'
    : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'

  const popBg = dark
    ? 'bg-slate-900/95 border-slate-700 backdrop-blur-xl'
    : 'bg-white/95 border-slate-200 backdrop-blur-xl'

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full px-3 py-2 text-sm border rounded-lg flex items-center gap-2 transition-all ${baseBtn} ${open ? 'ring-2 ring-indigo-500/30 border-indigo-400' : ''}`}
      >
        {icon && <span className="flex-shrink-0">{icon}</span>}
        <span className={`flex-1 text-left truncate ${selected ? '' : dark ? 'text-slate-500' : 'text-slate-400'}`}>
          {selected?.label || placeholder}
        </span>
        {value && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation()
              onChange('')
            }}
            className={`p-0.5 rounded hover:bg-slate-200/50 ${dark ? 'hover:bg-slate-700' : ''}`}
          >
            <X className="w-3.5 h-3.5 opacity-60" />
          </span>
        )}
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''} opacity-60`} />
      </button>

      {open && (
        <div ref={popRef} className={`absolute z-50 mt-1 w-full rounded-xl border shadow-xl overflow-hidden ${popBg}`}>
          {searchable && (
            <div className={`p-2 border-b ${dark ? 'border-slate-700' : 'border-slate-100'}`}>
              <div
                className={`flex items-center gap-2 px-2 py-1.5 rounded-md ${dark ? 'bg-slate-800' : 'bg-slate-50'}`}
              >
                <Search className="w-3.5 h-3.5 opacity-50 flex-shrink-0" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar..."
                  className={`bg-transparent flex-1 text-xs outline-none ${dark ? 'text-slate-100 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'}`}
                />
              </div>
            </div>
          )}
          <div className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className={`px-3 py-4 text-center text-xs ${dark ? 'text-slate-500' : 'text-slate-400'}`}>
                Sin resultados
              </div>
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
                  className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between gap-2 ${
                    o.value === value
                      ? dark
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'bg-indigo-50 text-indigo-700'
                      : dark
                        ? 'text-slate-200 hover:bg-slate-800'
                        : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                  {o.hint && (
                    <span className={`text-[10px] flex-shrink-0 ${dark ? 'text-slate-500' : 'text-slate-400'}`}>
                      {o.hint}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
