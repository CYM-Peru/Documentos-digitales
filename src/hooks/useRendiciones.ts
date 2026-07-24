import { useState, useEffect } from 'react'
import { apiUrl } from '@/lib/api-url'

interface Rendicion {
  CodUserAsg: string
  CodEstado: string
  NroRend: number
  CodLocal?: string
}

/**
 * Hook para cargar rendiciones/cajas chicas desde la API
 * Extrae lógica duplicada de MovilidadForm y GastoReparableForm
 */
export function useRendiciones(isUserL3: boolean, tipoOperacion: string) {
  const [rendiciones, setRendiciones] = useState<Rendicion[]>([])
  const [loadingRendiciones, setLoadingRendiciones] = useState(false)

  useEffect(() => {
    if (isUserL3 && tipoOperacion === 'RENDICION') {
      const loadRendiciones = async () => {
        setLoadingRendiciones(true)
        try {
          const response = await fetch(apiUrl('/api/rendiciones'))
          const data = await response.json()
          if (data.success || data.rendiciones) {
            setRendiciones(data.rendiciones || [])
          }
        } catch (error) {
          console.error('Error loading rendiciones:', error)
        } finally {
          setLoadingRendiciones(false)
        }
      }
      loadRendiciones()
    }
  }, [isUserL3, tipoOperacion])

  return {
    rendiciones,
    loadingRendiciones,
  }
}
