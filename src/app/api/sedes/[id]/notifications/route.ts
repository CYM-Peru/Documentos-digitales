import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'
import { validateBody, sedeNotificationConfigSchema } from '@/lib/schemas'

const log = createLogger('api/sedes/[id]/notifications')

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    if (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'ORG_ADMIN') {
      return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 })
    }

    const config = await prisma.sedeNotificationConfig.findUnique({
      where: { sedeId: params.id },
    })

    return NextResponse.json({ config })
  } catch (error) {
    return ApiError.handle(error, 'api/sedes/[id]/notifications')
  }
}

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    if (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'ORG_ADMIN') {
      return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 })
    }

    const body = await request.json()

    const validation = validateBody(sedeNotificationConfigSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    // Verify sede exists
    const sede = await prisma.sede.findUnique({ where: { id: params.id } })
    if (!sede) {
      return NextResponse.json({ error: 'Sede no encontrada' }, { status: 404 })
    }

    const config = await prisma.sedeNotificationConfig.upsert({
      where: { sedeId: params.id },
      create: {
        sedeId: params.id,
        approverEmails: validation.data.approverEmails || null,
        approverPhones: validation.data.approverPhones || null,
        overrideGlobal: validation.data.overrideGlobal ?? false,
      },
      update: {
        approverEmails: validation.data.approverEmails || null,
        approverPhones: validation.data.approverPhones || null,
        overrideGlobal: validation.data.overrideGlobal ?? false,
      },
    })

    log.info('Sede notification config updated', { sedeId: params.id, userId: session.user.id })

    return NextResponse.json({ success: true, config })
  } catch (error) {
    return ApiError.handle(error, 'api/sedes/[id]/notifications')
  }
}
