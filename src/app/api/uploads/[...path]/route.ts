import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import { resolve } from 'path'
import { existsSync } from 'fs'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

const UPLOAD_BASE_DIR = '/opt/invoice-system/data/uploads'

export async function GET(request: NextRequest, { params }: { params: { path: string[] } }) {
  try {
    // Verificar autenticación
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return new NextResponse('Unauthorized', { status: 401 })
    }

    // Sanitizar path para prevenir path traversal
    const sanitizedPath = params.path.map((segment) => segment.replace(/\.\./g, '').replace(/[<>:"|?*]/g, ''))

    // Verificar que el primer segmento sea el organizationId del usuario
    // SUPER_ADMIN puede ver archivos de cualquier organización
    const requestedOrgId = sanitizedPath[0]
    const isSuperAdmin = session.user.role === 'SUPER_ADMIN'
    if (requestedOrgId !== session.user.organizationId && !isSuperAdmin) {
      return new NextResponse('Forbidden', { status: 403 })
    }

    // Resolver ruta y validar que esté dentro del directorio base
    const filePath = resolve(UPLOAD_BASE_DIR, ...sanitizedPath)

    // CRÍTICO: Prevenir path traversal - verificar que la ruta final esté dentro del directorio permitido
    if (!filePath.startsWith(UPLOAD_BASE_DIR)) {
      return new NextResponse('Forbidden', { status: 403 })
    }

    if (!existsSync(filePath)) {
      return new NextResponse('Image not found', { status: 404 })
    }

    const buffer = await readFile(filePath)

    // Determinar el tipo de contenido basado en la extensión
    const ext = filePath.split('.').pop()?.toLowerCase()
    const contentType =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'png'
          ? 'image/png'
          : ext === 'gif'
            ? 'image/gif'
            : ext === 'webp'
              ? 'image/webp'
              : ext === 'heic' || ext === 'heif'
                ? 'image/heic'
                : ext === 'pdf'
                  ? 'application/pdf'
                  : 'image/jpeg'

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch {
    return new NextResponse('Error loading image', { status: 500 })
  }
}
