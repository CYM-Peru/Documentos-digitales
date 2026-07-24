import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { validateQuickActionToken, markTokenUsed } from '@/lib/quick-action-tokens'
import { PlanillaApprovalService } from '@/services/planilla-approval'
import { WhatsAppNotifier } from '@/services/whatsapp-notifier'
import { createLogger } from '@/lib/logger'

const log = createLogger('webhook/evolution')

/**
 * POST /api/webhooks/evolution
 * Webhook para Evolution API - recibe eventos de botones WhatsApp nativos
 * Sin auth (token-based) pero valida por API key en header
 */
export async function POST(request: NextRequest) {
  try {
    // Seguridad 2026-05-27: ANTES era fail-OPEN (si EVOLUTION_WEBHOOK_SECRET no estaba
    // seteado, dejaba pasar todo). Eso permitía a CUALQUIERA en internet aprobar
    // planillas saltándose al aprobador real (POST con selectedButtonId:approve_<id>).
    // Ahora es fail-CLOSED: sin secret configurado → 503 (no procesar nada).
    const expectedKey = process.env.EVOLUTION_WEBHOOK_SECRET
    if (!expectedKey) {
      log.error('EVOLUTION_WEBHOOK_SECRET no configurado — webhook rechazado por defecto seguro')
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 })
    }
    const providedKey = request.headers.get('x-webhook-secret') || request.headers.get('apikey')
    if (providedKey !== expectedKey) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    // Evolution API envía diferentes tipos de eventos
    const event = body.event || body.type
    if (event !== 'MESSAGES_UPSERT' && event !== 'messages.upsert') {
      return NextResponse.json({ ok: true, ignored: true })
    }

    // Extraer datos del mensaje
    const message = body.data?.message || body.message
    if (!message) {
      return NextResponse.json({ ok: true, ignored: true })
    }

    // Buscar respuesta a botón
    const buttonResponse = message.buttonsResponseMessage || message.templateButtonReplyMessage
    if (!buttonResponse) {
      return NextResponse.json({ ok: true, ignored: true })
    }

    const buttonId = buttonResponse.selectedButtonId || buttonResponse.selectedId || ''
    const senderPhone = body.data?.key?.remoteJid?.replace('@s.whatsapp.net', '') || ''

    log.info('Respuesta a botón recibida', { buttonId, senderPhone })

    // Formato esperado: approve_{planillaId} o reject_{planillaId}
    const approveMatch = buttonId.match(/^approve_(.+)$/)
    const rejectMatch = buttonId.match(/^reject_(.+)$/)

    if (!approveMatch && !rejectMatch) {
      return NextResponse.json({ ok: true, ignored: true })
    }

    const planillaId = approveMatch ? approveMatch[1] : rejectMatch![1]
    const isApprove = !!approveMatch

    // Buscar el token de acción rápida más reciente para esta planilla y acción
    const tokenRecord = await prisma.quickActionToken.findFirst({
      where: {
        planillaId,
        action: isApprove ? 'APROBAR' : 'RECHAZAR',
        used: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (!tokenRecord) {
      log.warn('No se encontró token válido para botón WhatsApp', { planillaId, isApprove })
      return NextResponse.json({ ok: true, noToken: true })
    }

    if (isApprove) {
      // Aprobar directamente
      const result = await validateQuickActionToken(tokenRecord.token)
      if (!result.valid || !result.data) {
        return NextResponse.json({ ok: true, expired: true })
      }

      const approver = await prisma.user.findUnique({
        where: { id: result.data.approverId },
        select: { name: true, email: true, role: true },
      })

      if (!approver || !['APROBADOR', 'SUPER_ADMIN'].includes(approver.role)) {
        return NextResponse.json({ ok: true, unauthorized: true })
      }

      try {
        if (result.data.planillaType === 'MOVILIDAD') {
          await PlanillaApprovalService.approve(planillaId, result.data.approverId, approver.name || approver.email)
        } else {
          await prisma.gastoReparablePlanilla.update({
            where: { id: planillaId },
            data: {
              estadoAprobacion: 'APROBADA',
              aprobadoPorId: result.data.approverId,
              aprobadoEn: new Date(),
            },
          })
        }
        await markTokenUsed(tokenRecord.token)
        log.info('Planilla aprobada via botón WhatsApp', { planillaId })

        // Enviar confirmación por WhatsApp
        if (senderPhone) {
          const notifier = new WhatsAppNotifier()
          const loaded = await notifier.loadConfig()
          if (loaded) {
            await notifier.sendText(senderPhone, `Planilla aprobada correctamente.`)
          }
        }
      } catch (error) {
        log.error('Error aprobando via webhook', error)
      }
    } else {
      // Para rechazo, enviar link de la página de rechazo
      const baseUrl = process.env.NEXTAUTH_URL || 'https://aplicaciones.azaleia.com.pe/gestiondocumentos'
      const rejectUrl = `${baseUrl}/quick-action/${tokenRecord.token}/rechazar`

      if (senderPhone) {
        const notifier = new WhatsAppNotifier()
        const loaded = await notifier.loadConfig()
        if (loaded) {
          await notifier.sendText(
            senderPhone,
            `Para rechazar esta planilla, abre el siguiente enlace e ingresa el motivo:\n${rejectUrl}`
          )
        }
      }
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    log.error('Error en webhook Evolution', error)
    return NextResponse.json({ ok: true }) // Siempre 200 para que Evolution no reintente
  }
}
