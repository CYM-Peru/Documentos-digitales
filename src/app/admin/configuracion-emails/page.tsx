'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function ConfiguracionEmailsRedirect() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/admin?tab=notifications')
  }, [router])

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100">
      <p className="text-gray-600 text-sm">Redirigiendo a Notificaciones...</p>
    </div>
  )
}
