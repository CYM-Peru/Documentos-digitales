import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

const log = createLogger('api/sedes')

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const tipo = searchParams.get('tipo')

    const where: { activa: boolean; tipo?: 'SEDE_PRINCIPAL' | 'TIENDA' } = { activa: true }
    if (tipo === 'SEDE_PRINCIPAL' || tipo === 'TIENDA') {
      where.tipo = tipo
    }

    const sedes = await prisma.sede.findMany({
      where,
      select: {
        id: true,
        nombre: true,
        codigo: true,
        tipo: true,
      },
      orderBy: { nombre: 'asc' },
    })

    return NextResponse.json({ sedes })
  } catch (error) {
    log.error('Get sedes error', error)
    return NextResponse.json({ error: 'Error al obtener sedes' }, { status: 500 })
  }
}
