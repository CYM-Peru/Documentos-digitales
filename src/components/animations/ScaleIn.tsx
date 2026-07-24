'use client'

import gsap from 'gsap'
import { useRef, useEffect, useState, ReactNode } from 'react'

interface ScaleInProps {
  children: ReactNode
  delay?: number
  duration?: number
  initialScale?: number
  className?: string
}

/**
 * Componente que hace scale-in con fade
 * Para cards y elementos destacados
 */
export function ScaleIn({ children, delay = 0, duration = 0.6, initialScale = 0.8, className = '' }: ScaleInProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [hasAnimated, setHasAnimated] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || hasAnimated) return

    gsap.set(el, { opacity: 0, scale: initialScale })

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          gsap.to(el, { opacity: 1, scale: 1, duration, delay, ease: 'power2.out' })
          setHasAnimated(true)
          observer.disconnect()
        }
      },
      { threshold: 0.2 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [delay, duration, initialScale, hasAnimated])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
