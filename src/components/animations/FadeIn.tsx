'use client'

import gsap from 'gsap'
import { useRef, useEffect, useState, ReactNode } from 'react'

interface FadeInProps {
  children: ReactNode
  delay?: number
  duration?: number
  className?: string
}

/**
 * Componente que hace fade-in cuando aparece en viewport
 */
export function FadeIn({ children, delay = 0, duration = 0.8, className = '' }: FadeInProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [hasAnimated, setHasAnimated] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || hasAnimated) return

    gsap.set(el, { opacity: 0 })

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          gsap.to(el, { opacity: 1, duration, delay, ease: 'power2.out' })
          setHasAnimated(true)
          observer.disconnect()
        }
      },
      { threshold: 0.1 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [delay, duration, hasAnimated])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
