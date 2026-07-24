'use client'

import gsap from 'gsap'
import { useRef, useEffect, useState, ReactNode } from 'react'

interface SlideUpProps {
  children: ReactNode
  delay?: number
  duration?: number
  distance?: number
  className?: string
}

/**
 * Componente que sube desde abajo con fade-in
 */
export function SlideUp({ children, delay = 0, duration = 0.8, distance = 80, className = '' }: SlideUpProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [hasAnimated, setHasAnimated] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || hasAnimated) return

    gsap.set(el, { opacity: 0, y: distance })

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          gsap.to(el, {
            opacity: 1,
            y: 0,
            duration,
            delay,
            ease: 'power2.inOut',
          })
          setHasAnimated(true)
          observer.disconnect()
        }
      },
      { threshold: 0.1 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [delay, duration, distance, hasAnimated])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
