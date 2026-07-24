import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { WhatsAppNotifier, formatPhoneNumber } from '@/services/whatsapp-notifier'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/settings/notifications/whatsapp-test')

// POST - Probar conexión WhatsApp via Evolution API
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    // Leer body opcional con número de teléfono destino
    let targetPhone: string | null = null
    try {
      const body = await request.json()
      if (body.phone && typeof body.phone === 'string') {
        const phone = body.phone.trim()
        // Validar formato
        if (!formatPhoneNumber(phone)) {
          return NextResponse.json(
            { success: false, message: 'Numero de telefono invalido. Usa formato: 918131082 o 51918131082' },
            { status: 400 }
          )
        }
        targetPhone = phone
      }
    } catch {
      // Body vacío es OK
    }

    const result = await WhatsAppNotifier.testConnection()

    // Enviar mensaje de prueba si está conectado
    if (result.connected) {
      // Si se especificó un número, enviar a ese; si no, al admin
      const phoneToUse = targetPhone || (await getAdminPhone(session.user.id))

      if (phoneToUse) {
        const notifier = new WhatsAppNotifier()
        const loaded = await notifier.loadConfig()
        if (loaded) {
          const sent = await notifier.sendText(
            phoneToUse,
            '*Prueba de WhatsApp exitosa*\nConexion verificada desde el Sistema Cockpit.'
          )
          if (sent) {
            result.message += targetPhone
              ? `. Mensaje de prueba enviado a ${targetPhone}.`
              : '. Mensaje de prueba enviado.'
          } else {
            result.message += '. Error al enviar mensaje de prueba.'
          }
        }
      }
    }

    return NextResponse.json({
      success: result.connected,
      message: result.message,
    })
  } catch (error) {
    log.error('Error testing WhatsApp connection', error)
    return NextResponse.json({ success: false, error: 'Error al probar la conexión WhatsApp' }, { status: 500 })
  }
}

async function getAdminPhone(userId: string): Promise<string | null> {
  const adminUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true },
  })
  return adminUser?.phone || null
}
