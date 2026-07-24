'use client'

import gsap from 'gsap'
import { useRef, useEffect, ReactNode } from 'react'

interface AnimatedCardProps {
  children: ReactNode
  className?: string
  onClick?: () => void
}

/**
 * Card con hover effects usando GSAP
 */
export function AnimatedCard({ children, className = '', onClick }: AnimatedCardProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const onEnter = () => {
      gsap.to(el, {
        scale: 1.03,
        y: -8,
        boxShadow: '0 20px 40px rgba(0, 0, 0, 0.15)',
        duration: 0.3,
        ease: 'power2.out',
      })
    }

    const onLeave = () => {
      gsap.to(el, {
        scale: 1,
        y: 0,
        boxShadow: '0 0px 0px rgba(0, 0, 0, 0)',
        duration: 0.3,
        ease: 'power2.out',
      })
    }

    const onDown = () => {
      gsap.to(el, { scale: 0.97, duration: 0.1, ease: 'power2.out' })
    }

    const onUp = () => {
      gsap.to(el, { scale: 1.03, duration: 0.1, ease: 'power2.out' })
    }

    el.addEventListener('mouseenter', onEnter)
    el.addEventListener('mouseleave', onLeave)
    el.addEventListener('mousedown', onDown)
    el.addEventListener('mouseup', onUp)

    return () => {
      el.removeEventListener('mouseenter', onEnter)
      el.removeEventListener('mouseleave', onLeave)
      el.removeEventListener('mousedown', onDown)
      el.removeEventListener('mouseup', onUp)
    }
  }, [])

  return (
    <div ref={ref} className={`cursor-pointer transition-colors ${className}`} onClick={onClick}>
      {children}
    </div>
  )
}
