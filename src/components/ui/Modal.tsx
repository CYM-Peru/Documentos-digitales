'use client'

import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { X } from 'lucide-react'
import { cx } from './cx'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  maxWidth?: string // clase tailwind max-w-*
  className?: string
}

const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Shell de modal compartido: backdrop + bottom-sheet en móvil + centrado en
 * desktop, animación GSAP, Escape, scroll-lock. Header con gradiente de marca.
 */
export function Modal({ open, onClose, title, children, footer, maxWidth = 'max-w-lg', className }: ModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (!prefersReduced()) {
      if (backdropRef.current)
        gsap.fromTo(backdropRef.current, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' })
      if (panelRef.current)
        gsap.fromTo(
          panelRef.current,
          { opacity: 0, y: 24, scale: 0.98 },
          { opacity: 1, y: 0, scale: 1, duration: 0.26, ease: 'power3.out' }
        )
    }
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      ref={backdropRef}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        className={cx(
          'w-full bg-surface text-ink shadow-pop overflow-hidden flex flex-col',
          'max-h-[92vh] sm:max-h-[88vh] rounded-t-token-lg sm:rounded-token-lg',
          maxWidth,
          className
        )}
      >
        {title && (
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line bg-brand-gradient text-white">
            <h3 className="text-base font-semibold truncate">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-token-sm hover:bg-white/20 transition-colors tap-target flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-line bg-surface-2 flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
