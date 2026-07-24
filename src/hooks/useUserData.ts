import { useState, useEffect } from 'react'
import { Session } from 'next-auth'
import { apiUrl } from '@/lib/api-url'

/**
 * Hook para cargar datos del usuario desde la sesión y la API
 * Extrae lógica duplicada de MovilidadForm y GastoReparableForm
 */
export function useUserData(session: Session | null) {
  const [dni, setDni] = useState('')
  const [cargo, setCargo] = useState('')
  const [nombresApellidos, setNombresApellidos] = useState('')

  useEffect(() => {
    const loadUserData = async () => {
      if (session?.user?.name) {
        setNombresApellidos(session.user.name)
      }
      // Cargar dni y cargo desde la API
      try {
        const response = await fetch(apiUrl('/api/users/me'))
        const data = await response.json()
        if (data.success && data.user) {
          if (data.user.dni) setDni(data.user.dni)
          if (data.user.cargo) setCargo(data.user.cargo)
        }
      } catch (error) {
        console.error('Error loading user data:', error)
      }
    }
    if (session) {
      loadUserData()
    }
  }, [session])

  return {
    dni,
    setDni,
    cargo,
    setCargo,
    nombresApellidos,
    setNombresApellidos,
  }
}
