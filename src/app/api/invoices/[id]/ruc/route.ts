import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { SunatService } from '@/services/sunat'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/invoices/[id]/ruc')

/**
 * Consulta RUC en el Padrón Reducido de SUNAT (base local SQLite).
 * 18 millones de RUCs, consulta en ~4ms.
 */
function consultarPadronLocal(
  ruc: string
): { razonSocial: string; estado: string; condicion: string; direccion: string } | null {
  try {
     
    const { execFileSync } = require('child_process')
    const result = execFileSync(
      'sqlite3',
      [
        '/opt/invoice-system/data/padron_ruc.db',
        `SELECT razon_social, estado, condicion, direccion FROM ruc WHERE ruc='${ruc.replace(/'/g, '')}' LIMIT 1;`,
      ],
      { encoding: 'utf8', timeout: 5000 }
    )

    if (!result.trim()) return null

    const parts = result.trim().split('|')
    return {
      razonSocial: parts[0] || '',
      estado: parts[1] || '',
      condicion: parts[2] || '',
      direccion: parts[3] || '',
    }
  } catch (error) {
    log.error('Error consultando Padrón Local:', error)
    return null
  }
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: params.id },
    })

    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
    }

    if (invoice.organizationId !== session.user.organizationId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (!invoice.rucEmisor) {
      return NextResponse.json({ error: 'Este documento no tiene RUC registrado' }, { status: 400 })
    }

    const ruc = invoice.rucEmisor

    // ── Consultar Padrón Reducido SUNAT (local, instantáneo) ──
    const padronData = consultarPadronLocal(ruc)

    if (!padronData) {
      return NextResponse.json(
        {
          success: false,
          error: 'RUC no encontrado en el Padrón de SUNAT',
        },
        { status: 404 }
      )
    }

    log.info(`RUC ${ruc} encontrado: ${padronData.razonSocial}`)

    // ── Auto-actualizar factura ──
    const updateData: Record<string, string> = {}
    if (padronData.razonSocial) {
      updateData.razonSocialEmisor = padronData.razonSocial
      updateData.vendorName = padronData.razonSocial
    }
    if (padronData.direccion) {
      updateData.domicilioFiscalEmisor = padronData.direccion
    }
    if (padronData.estado) {
      updateData.sunatEstadoRuc = padronData.estado
    }

    await prisma.invoice.update({
      where: { id: params.id },
      data: updateData,
    })

    return NextResponse.json({
      success: true,
      source: 'padron_sunat',
      data: {
        ruc,
        razonSocial: padronData.razonSocial,
        direccion: padronData.direccion || 'No disponible',
        estado: padronData.estado || 'No disponible',
        condicion: padronData.condicion || 'No disponible',
        estadoInterpretado: SunatService.interpretarEstadoRuc(padronData.estado || undefined),
      },
    })
  } catch (error) {
    log.error('Error consultando RUC', error)
    return NextResponse.json({ error: 'Error al consultar RUC' }, { status: 500 })
  }
}
