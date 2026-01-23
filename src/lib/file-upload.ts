/**
 * Utilidades para manejo de uploads de archivos
 * Centraliza la lógica de rutas y nombres de archivo
 */

import { join } from 'path'
import { mkdir, writeFile } from 'fs/promises'
import { FILE_CONFIG } from '@/lib/constants'

type UploadType = 'invoices' | 'planillas' | 'gastos-reparables' | 'xmls' | 'temp'

interface UploadPaths {
  /** Directorio donde se guardará el archivo */
  uploadDir: string
  /** Nombre del archivo generado */
  fileName: string
  /** Ruta completa del archivo en el sistema */
  filePath: string
  /** URL pública para acceder al archivo */
  publicUrl: string
}

/**
 * Genera las rutas para un upload de archivo
 * @param organizationId - ID de la organización
 * @param type - Tipo de upload (invoices, planillas, etc.)
 * @param extension - Extensión del archivo (jpg, pdf, xml)
 * @param prefix - Prefijo opcional para el nombre del archivo
 * @returns Objeto con todas las rutas necesarias
 */
export function generateUploadPaths(
  organizationId: string,
  type: UploadType,
  extension: string = 'jpg',
  prefix: string = ''
): UploadPaths {
  const timestamp = Date.now()
  const randomSuffix = Math.random().toString(36).substring(2, 8)
  const cleanPrefix = prefix ? `${prefix}-` : ''
  const fileName = `${cleanPrefix}${timestamp}-${randomSuffix}.${extension}`

  // Usar directorio de data en lugar de public para mayor seguridad
  const uploadDir = join(FILE_CONFIG.uploadBaseDir, organizationId, type)
  const filePath = join(uploadDir, fileName)

  // URL para acceder via API (no directamente desde public)
  const publicUrl = `/api/uploads/${organizationId}/${type}/${fileName}`

  return {
    uploadDir,
    fileName,
    filePath,
    publicUrl,
  }
}

/**
 * Guarda un archivo en disco
 * @param buffer - Buffer con el contenido del archivo
 * @param organizationId - ID de la organización
 * @param type - Tipo de upload
 * @param extension - Extensión del archivo
 * @param prefix - Prefijo opcional
 * @returns Objeto con las rutas del archivo guardado
 */
export async function saveUploadedFile(
  buffer: Buffer,
  organizationId: string,
  type: UploadType,
  extension: string = 'jpg',
  prefix: string = ''
): Promise<UploadPaths> {
  const paths = generateUploadPaths(organizationId, type, extension, prefix)

  // Crear directorio si no existe
  await mkdir(paths.uploadDir, { recursive: true })

  // Guardar archivo
  await writeFile(paths.filePath, buffer)

  return paths
}

/**
 * Valida el tipo MIME de un archivo
 * @param mimeType - Tipo MIME del archivo
 * @param allowedTypes - Lista de tipos permitidos
 * @returns true si el tipo es válido
 */
export function isValidMimeType(
  mimeType: string,
  allowedTypes: readonly string[] = FILE_CONFIG.allowedImageTypes
): boolean {
  return allowedTypes.includes(mimeType)
}

/**
 * Valida el tamaño de un archivo
 * @param size - Tamaño en bytes
 * @param maxSize - Tamaño máximo permitido (default: FILE_CONFIG.maxFileSize)
 * @returns true si el tamaño es válido
 */
export function isValidFileSize(
  size: number,
  maxSize: number = FILE_CONFIG.maxFileSize
): boolean {
  return size > 0 && size <= maxSize
}

/**
 * Obtiene la extensión de un archivo basado en su MIME type
 * @param mimeType - Tipo MIME del archivo
 * @returns Extensión del archivo (sin punto)
 */
export function getExtensionFromMime(mimeType: string): string {
  const mimeToExt: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'application/pdf': 'pdf',
    'application/xml': 'xml',
    'text/xml': 'xml',
  }

  return mimeToExt[mimeType] || 'bin'
}

/**
 * Formatea el tamaño de archivo para mostrar al usuario
 * @param bytes - Tamaño en bytes
 * @returns String formateado (ej: "2.5 MB")
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
