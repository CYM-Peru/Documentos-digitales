import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { UserRole } from '@prisma/client'
import { hash } from 'bcryptjs'
import { toTitleCase, formatEmail, formatUsername } from '@/lib/utils/formatters'
import { validateBody, userCreateSchema, userRoleUpdateSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'
import { ApiError } from '@/lib/api-error'

const log = createLogger('api/users')

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user || (session.user.role !== 'ORG_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const users = await prisma.user.findMany({
      where: {
        organizationId: session.user.organizationId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        phone: true,
        notifyOnNew: true,
        notifyOnApproval: true,
        notifyOnRejection: true,
        role: true,
        sedeId: true,
        active: true,
        modulosPermitidos: true,
        sede: {
          select: {
            id: true,
            nombre: true,
            codigo: true,
          },
        },
        createdAt: true,
        _count: {
          select: { invoices: true },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    })

    return NextResponse.json({ users })
  } catch (error) {
    return ApiError.handle(error, 'users', 'Error al obtener usuarios')
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user || (session.user.role !== 'ORG_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    const validation = validateBody(userCreateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { name, email, password, role, username, sedeId, phone } = validation.data

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json({ error: 'User with this email already exists' }, { status: 400 })
    }

    // Check if username already exists
    if (username) {
      const existingUsername = await prisma.user.findUnique({
        where: { username: username.toUpperCase() },
      })
      if (existingUsername) {
        return NextResponse.json({ error: 'Username already exists' }, { status: 400 })
      }
    }

    const hashedPassword = await hash(password, 10)

    // Formatear nombre a Title Case y email a minúsculas
    const formattedName = toTitleCase(name)
    const formattedEmail = formatEmail(email)
    const formattedUsername = username ? formatUsername(username) : null

    // Determinar módulos según rol
    // USER_L1: solo planillas
    // USER_L1_TIENDAS: planillas y cajas chicas
    // USER_L2 y USER_L3: rendiciones, cajas chicas, planillas
    // Otros roles: todo
    const getModulosPermitidos = (userRole: string) => {
      if (userRole === 'USER_L1') return ['PLANILLAS']
      if (userRole === 'USER_L1_TIENDAS') return ['PLANILLAS', 'CAJAS_CHICAS', 'GASTOS_REPARABLES']
      if (userRole === 'SUPERVISOR_TIENDAS') return ['PLANILLAS', 'CAJAS_CHICAS', 'GASTOS_REPARABLES']
      if (userRole === 'USER_L2' || userRole === 'USER_L3') return ['PLANILLAS', 'RENDICIONES', 'CAJAS_CHICAS']
      return ['PLANILLAS', 'RENDICIONES', 'CAJAS_CHICAS']
    }
    const modulosPermitidos = getModulosPermitidos(role || 'USER_L1')

    const user = await prisma.user.create({
      data: {
        name: formattedName,
        email: formattedEmail,
        username: formattedUsername,
        passwordHash: hashedPassword,
        role: (role as any) || 'USER_L1',
        sedeId: sedeId || null,
        phone: phone || null,
        modulosPermitidos,
        organizationId: session.user.organizationId,
        active: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        role: true,
        sedeId: true,
        sede: {
          select: { nombre: true },
        },
        createdAt: true,
      },
    })

    return NextResponse.json({ user }, { status: 201 })
  } catch (error) {
    return ApiError.handle(error, 'users', 'Error al crear usuario')
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user || (session.user.role !== 'ORG_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    const validation = validateBody(userRoleUpdateSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 })
    }

    const { id, role } = validation.data

    // Validate role
    const validRoles = [
      'USER_L1',
      'USER_L1_TIENDAS',
      'USER_L2',
      'USER_L3',
      'VERIFICADOR',
      'APROBADOR',
      'SUPERVISOR_TIENDAS',
      'STAFF',
      'ORG_ADMIN',
      'SUPER_ADMIN',
    ]
    if (!validRoles.includes(role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    }

    // Only SUPER_ADMIN can create other SUPER_ADMINs
    if (role === 'SUPER_ADMIN' && session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Only Super Admins can assign Super Admin role' }, { status: 403 })
    }

    // Don't allow changing your own role
    if (id === session.user.id) {
      return NextResponse.json({ error: 'Cannot change your own role' }, { status: 400 })
    }

    // Verify user belongs to same organization
    const existingUser = await prisma.user.findUnique({
      where: { id },
      select: { organizationId: true },
    })

    if (!existingUser || existingUser.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'User not found or unauthorized' }, { status: 404 })
    }

    const user = await prisma.user.update({
      where: { id },
      data: { role: role as UserRole },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    })

    return NextResponse.json({ user })
  } catch (error) {
    log.error('Update user error', error)
    return NextResponse.json({ error: 'Error al actualizar usuario' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user || (session.user.role !== 'ORG_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 })
    }

    // Don't allow deleting yourself
    if (id === session.user.id) {
      return NextResponse.json({ error: 'Cannot delete your own account' }, { status: 400 })
    }

    await prisma.user.delete({
      where: {
        id,
        organizationId: session.user.organizationId,
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    log.error('Delete user error', error)
    return NextResponse.json({ error: 'Error al eliminar usuario' }, { status: 500 })
  }
}
