import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import { join, resolve } from 'path'
import { existsSync } from 'fs'

const UPLOAD_BASE_DIR = '/opt/invoice-system/data/uploads'

export async function GET(
  request: NextRequest,
  { params }: { params: { path: string[] } }
) {
  try {
    // Sanitizar path para prevenir path traversal
    const sanitizedPath = params.path.map(segment =>
      segment.replace(/\.\./g, '').replace(/[<>:"|?*]/g, '')
    )

    // Resolver ruta y validar que esté dentro del directorio base
    const filePath = resolve(UPLOAD_BASE_DIR, ...sanitizedPath)

    // CRÍTICO: Prevenir path traversal - verificar que la ruta final esté dentro del directorio permitido
    if (!filePath.startsWith(UPLOAD_BASE_DIR)) {
      console.warn('Path traversal attempt detected:', params.path)
      return new NextResponse('Forbidden', { status: 403 })
    }

    if (!existsSync(filePath)) {
      return new NextResponse('Image not found', { status: 404 })
    }

    const buffer = await readFile(filePath)

    // Determinar el tipo de contenido basado en la extensión
    const ext = filePath.split('.').pop()?.toLowerCase()
    const contentType =
      ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
      ext === 'png' ? 'image/png' :
      ext === 'gif' ? 'image/gif' :
      ext === 'webp' ? 'image/webp' :
      'image/jpeg'

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (error) {
    console.error('Error serving image:', error)
    return new NextResponse('Error loading image', { status: 500 })
  }
}
