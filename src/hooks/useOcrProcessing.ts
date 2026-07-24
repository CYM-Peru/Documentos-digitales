import { useState } from 'react'
import { apiUrl } from '@/lib/api-url'

/**
 * Hook para procesar imágenes con OCR
 * Extrae lógica duplicada de MovilidadForm y GastoReparableForm
 *
 * @param ocrEndpoint - URL del endpoint de OCR (ej: '/api/planillas-movilidad/ocr')
 * @param onOcrResult - Callback que se ejecuta cuando el OCR completa exitosamente
 */
export function useOcrProcessing(ocrEndpoint: string, onOcrResult?: (data: any, imageUrl?: string) => void) {
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [ocrProcessing, setOcrProcessing] = useState(false)
  const [ocrError, setOcrError] = useState<string | null>(null)
  const [savedImageUrl, setSavedImageUrl] = useState<string | null>(null)

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setImageFile(file)
      setOcrError(null)

      // Mostrar preview
      const reader = new FileReader()
      reader.onloadend = () => {
        setImagePreview(reader.result as string)
      }
      reader.readAsDataURL(file)

      // Procesar con OCR automáticamente
      setOcrProcessing(true)
      try {
        const formData = new FormData()
        formData.append('file', file)

        const response = await fetch(apiUrl(ocrEndpoint), {
          method: 'POST',
          body: formData,
        })

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || 'Error procesando imagen')
        }

        if (result.success && result.data) {
          // Guardar URL de imagen si está disponible
          if (result.imageUrl) {
            setSavedImageUrl(result.imageUrl)
          }

          // Ejecutar callback con los datos extraídos
          if (onOcrResult) {
            onOcrResult(result.data, result.imageUrl)
          }

          console.log('✅ OCR completado, datos poblados')
        }
      } catch (error: any) {
        console.error('OCR Error:', error)
        setOcrError(error.message || 'Error procesando la imagen')
      } finally {
        setOcrProcessing(false)
      }
    }
  }

  const clearImage = () => {
    setImageFile(null)
    setImagePreview(null)
    setOcrError(null)
    setSavedImageUrl(null)
  }

  return {
    imageFile,
    imagePreview,
    ocrProcessing,
    ocrError,
    savedImageUrl,
    handleImageChange,
    clearImage,
  }
}
