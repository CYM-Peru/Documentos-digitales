import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { validateBody, notificationSettingsSchema } from '@/lib/schemas'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/settings/notifications')

// GET - Obtener configuracion de notificaciones
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (
      !session?.user ||
      (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'ADMIN' && session.user.role !== 'ORG_ADMIN')
    ) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    let settings = await prisma.notificationSettings.findUnique({
      where: { id: 'default' },
    })

    if (!settings) {
      settings = await prisma.notificationSettings.create({
        data: {
          id: 'default',
          notificationTime: '09:00',
          enabled: true,
          smtpPort: 587,
          smtpSecure: false,
          notifyOnNewPlanilla: true,
          notifyOnApproval: true,
          notifyOnRejection: true,
          notifyDailySummary: true,
        },
      })
    }

    // No devolver credenciales en texto plano (solo indicar si existen)
    const safeSettings = {
      ...settings,
      smtpPass: settings.smtpPass ? '********' : null,
      whatsappApiKey: settings.whatsappApiKey ? '********' : null,
    }

    return NextResponse.json({ success: true, settings: safeSettings })
  } catch (error) {
    log.error('Error getting notification settings', error)
    return NextResponse.json(
      { success: false, error: 'Error al obtener configuración de notificaciones' },
      { status: 500 }
    )
  }
}

// PUT - Actualizar configuracion de notificaciones
export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (
      !session?.user ||
      (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'ADMIN' && session.user.role !== 'ORG_ADMIN')
    ) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    const body = await req.json()

    const validation = validateBody(notificationSettingsSchema, body)
    if (!validation.success) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 })
    }

    const {
      notificationTime,
      enabled,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      smtpSecure,
      emailFrom,
      approverEmails,
      whatsappApiUrl,
      whatsappApiKey,
      whatsappInstanceName,
      whatsappEnabled,
      msgNewPlanilla,
      msgPlanillaApproved,
      msgPlanillaRejected,
      msgNewGastoReparable,
      msgGastoReparableApproved,
      msgGastoReparableRejected,
      notifyOnNewPlanilla,
      notifyOnApproval,
      notifyOnRejection,
      notifyDailySummary,
    } = validation.data

    // Preparar datos para actualizar
    const updateData: any = {}
    const createData: any = {
      id: 'default',
      notificationTime: notificationTime || '09:00',
      enabled: enabled !== undefined ? enabled : true,
      smtpPort: smtpPort || 587,
      smtpSecure: smtpSecure || false,
      notifyOnNewPlanilla: notifyOnNewPlanilla !== undefined ? notifyOnNewPlanilla : true,
      notifyOnApproval: notifyOnApproval !== undefined ? notifyOnApproval : true,
      notifyOnRejection: notifyOnRejection !== undefined ? notifyOnRejection : true,
      notifyDailySummary: notifyDailySummary !== undefined ? notifyDailySummary : true,
    }

    // Solo actualizar campos que se proporcionan
    if (notificationTime !== undefined) updateData.notificationTime = notificationTime
    if (enabled !== undefined) updateData.enabled = enabled
    if (smtpHost !== undefined) updateData.smtpHost = smtpHost
    if (smtpPort !== undefined) updateData.smtpPort = smtpPort
    if (smtpUser !== undefined) updateData.smtpUser = smtpUser
    // Solo actualizar contrasena si no es el placeholder
    if (smtpPass !== undefined && smtpPass !== '********') updateData.smtpPass = smtpPass
    if (smtpSecure !== undefined) updateData.smtpSecure = smtpSecure
    if (emailFrom !== undefined) updateData.emailFrom = emailFrom
    if (approverEmails !== undefined) updateData.approverEmails = approverEmails
    // WhatsApp fields
    if (whatsappApiUrl !== undefined) updateData.whatsappApiUrl = whatsappApiUrl || null
    if (whatsappApiKey !== undefined && whatsappApiKey !== '********')
      updateData.whatsappApiKey = whatsappApiKey || null
    if (whatsappInstanceName !== undefined) updateData.whatsappInstanceName = whatsappInstanceName || null
    if (whatsappEnabled !== undefined) updateData.whatsappEnabled = whatsappEnabled
    // Message templates
    if (msgNewPlanilla !== undefined) updateData.msgNewPlanilla = msgNewPlanilla || null
    if (msgPlanillaApproved !== undefined) updateData.msgPlanillaApproved = msgPlanillaApproved || null
    if (msgPlanillaRejected !== undefined) updateData.msgPlanillaRejected = msgPlanillaRejected || null
    if (msgNewGastoReparable !== undefined) updateData.msgNewGastoReparable = msgNewGastoReparable || null
    if (msgGastoReparableApproved !== undefined)
      updateData.msgGastoReparableApproved = msgGastoReparableApproved || null
    if (msgGastoReparableRejected !== undefined)
      updateData.msgGastoReparableRejected = msgGastoReparableRejected || null
    if (notifyOnNewPlanilla !== undefined) updateData.notifyOnNewPlanilla = notifyOnNewPlanilla
    if (notifyOnApproval !== undefined) updateData.notifyOnApproval = notifyOnApproval
    if (notifyOnRejection !== undefined) updateData.notifyOnRejection = notifyOnRejection
    if (notifyDailySummary !== undefined) updateData.notifyDailySummary = notifyDailySummary

    // Agregar campos SMTP a createData
    if (smtpHost) createData.smtpHost = smtpHost
    if (smtpUser) createData.smtpUser = smtpUser
    if (smtpPass && smtpPass !== '********') createData.smtpPass = smtpPass
    if (emailFrom) createData.emailFrom = emailFrom
    if (approverEmails) createData.approverEmails = approverEmails
    if (whatsappApiUrl) createData.whatsappApiUrl = whatsappApiUrl
    if (whatsappApiKey && whatsappApiKey !== '********') createData.whatsappApiKey = whatsappApiKey
    if (whatsappInstanceName) createData.whatsappInstanceName = whatsappInstanceName
    if (whatsappEnabled !== undefined) createData.whatsappEnabled = whatsappEnabled
    if (msgNewPlanilla) createData.msgNewPlanilla = msgNewPlanilla
    if (msgPlanillaApproved) createData.msgPlanillaApproved = msgPlanillaApproved
    if (msgPlanillaRejected) createData.msgPlanillaRejected = msgPlanillaRejected
    if (msgNewGastoReparable) createData.msgNewGastoReparable = msgNewGastoReparable
    if (msgGastoReparableApproved) createData.msgGastoReparableApproved = msgGastoReparableApproved
    if (msgGastoReparableRejected) createData.msgGastoReparableRejected = msgGastoReparableRejected

    const settings = await prisma.notificationSettings.upsert({
      where: { id: 'default' },
      update: updateData,
      create: createData,
    })

    // No devolver credenciales
    const safeSettings = {
      ...settings,
      smtpPass: settings.smtpPass ? '********' : null,
      whatsappApiKey: settings.whatsappApiKey ? '********' : null,
    }

    return NextResponse.json({ success: true, settings: safeSettings })
  } catch (error) {
    log.error('Error updating notification settings', error)
    return NextResponse.json(
      { success: false, error: 'Error al actualizar configuración de notificaciones' },
      { status: 500 }
    )
  }
}
