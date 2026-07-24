import sharp from 'sharp'
import { createLogger } from '@/lib/logger'

const log = createLogger('services/image-processor')

// Limitar memoria: desactivar cache de sharp y limitar threads
sharp.cache(false)
sharp.concurrency(1)

/**
 * Service for processing images with Sharp
 * Handles image optimization, thumbnail generation, and compression
 */
export class ImageProcessor {
  /**
   * Process an image: optimize and generate thumbnail
   * @param buffer - Image buffer
   * @param mimeType - MIME type of the image
   * @returns Processed buffers and metadata
   */
  static async processImage(
    buffer: Buffer,
    mimeType: string
  ): Promise<{
    optimizedBuffer: Buffer
    thumbnailBuffer: Buffer | null
    metadata: {
      width: number
      height: number
      originalSize: number
      optimizedSize: number
    }
  }> {
    let originalBuffer = buffer
    let thumbnailBuffer: Buffer | null = null

    try {
      // Usar una sola instancia de sharp y clone() para evitar múltiples decodificaciones
      const image = sharp(buffer).rotate() // Auto-orientar basándose en EXIF
      const metadata = await image.metadata()

      log.info('Original image', {
        size: `${metadata.width}x${metadata.height}`,
        format: metadata.format,
        fileSize: `${(buffer.length / 1024).toFixed(0)}KB`,
      })

      // 1. IMAGEN ORIGINAL optimizada (para Gemini + modal detalle)
      if (metadata.width && metadata.width > 4000) {
        originalBuffer = await image
          .clone()
          .resize(3000, 4000, {
            fit: 'inside',
            withoutEnlargement: true,
            kernel: 'lanczos3',
          })
          .jpeg({ quality: 85, progressive: true })
          .toBuffer()

        log.info('Original optimized: 3000px max, quality 85')
      } else {
        originalBuffer = await image.clone().jpeg({ quality: 85, progressive: true }).toBuffer()

        log.info('Original compressed: quality 85')
      }

      // 2. THUMBNAIL pequeño (para lista/grid) - usa clone() del mismo decode
      thumbnailBuffer = await image
        .clone()
        .resize(400, 600, {
          fit: 'inside',
          withoutEnlargement: true,
          kernel: 'lanczos3',
        })
        .jpeg({ quality: 75, progressive: true })
        .toBuffer()

      log.info('Thumbnail generated: 400x600px, quality 75')

      return {
        optimizedBuffer: originalBuffer,
        thumbnailBuffer,
        metadata: {
          width: metadata.width || 0,
          height: metadata.height || 0,
          originalSize: buffer.length,
          optimizedSize: originalBuffer.length,
        },
      }
    } catch (error) {
      log.error('Image processing error, applying fallback compression', error)

      // Fallback: comprimir al menos la imagen original para evitar usar buffers muy grandes
      try {
        // @ts-ignore
        originalBuffer = await sharp(buffer)
          .rotate() // Auto-orientar basandose en EXIF
          .resize(2000, 3000, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 80 })
          .toBuffer()

        log.info('Fallback compression applied')

        return {
          optimizedBuffer: originalBuffer,
          thumbnailBuffer: null,
          metadata: {
            width: 0,
            height: 0,
            originalSize: buffer.length,
            optimizedSize: originalBuffer.length,
          },
        }
      } catch (fallbackError) {
        log.error('Fallback compression also failed, image might be corrupted', fallbackError)
        throw new Error('La imagen no pudo ser procesada. Por favor, intenta con otra imagen.')
      }
    }
  }
}
