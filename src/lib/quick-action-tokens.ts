import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { randomBytes } from 'crypto'

const log = createLogger('quick-action-tokens')

const TOKEN_EXPIRY_HOURS = 48

/**
 * Genera un token seguro para acción rápida desde WhatsApp
 */
export async function generateQuickActionToken(
  planillaId: string,
  planillaType: 'MOVILIDAD' | 'GASTO_REPARABLE',
  action: 'APROBAR' | 'RECHAZAR',
  approverId: string
): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000)

  await prisma.quickActionToken.create({
    data: {
      token,
      planillaId,
      planillaType,
      action,
      approverId,
      expiresAt,
    },
  })

  log.info('Token de acción rápida generado', { planillaId, planillaType, action })
  return token
}

/**
 * Valida un token: verifica que exista, no esté usado y no haya expirado
 */
export async function validateQuickActionToken(token: string): Promise<{
  valid: boolean
  data?: {
    id: string
    planillaId: string
    planillaType: string
    action: string
    approverId: string
  }
  error?: string
}> {
  const record = await prisma.quickActionToken.findUnique({
    where: { token },
  })

  if (!record) {
    return { valid: false, error: 'Token no encontrado' }
  }

  if (record.used) {
    return { valid: false, error: 'Este enlace ya fue utilizado' }
  }

  if (record.expiresAt < new Date()) {
    return { valid: false, error: 'Este enlace ha expirado (48h)' }
  }

  return {
    valid: true,
    data: {
      id: record.id,
      planillaId: record.planillaId,
      planillaType: record.planillaType,
      action: record.action,
      approverId: record.approverId,
    },
  }
}

/**
 * Marca un token como usado (un solo uso)
 */
export async function markTokenUsed(token: string): Promise<void> {
  await prisma.quickActionToken.update({
    where: { token },
    data: { used: true },
  })
}

/**
 * Genera par de URLs de aprobación y rechazo para un aprobador específico
 */
export async function generateApprovalLinks(
  planillaId: string,
  planillaType: 'MOVILIDAD' | 'GASTO_REPARABLE',
  approverId: string
): Promise<{ approveUrl: string; rejectUrl: string }> {
  const baseUrl =
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://aplicaciones.azaleia.com.pe/gestiondocumentos'

  const [approveToken, rejectToken] = await Promise.all([
    generateQuickActionToken(planillaId, planillaType, 'APROBAR', approverId),
    generateQuickActionToken(planillaId, planillaType, 'RECHAZAR', approverId),
  ])

  return {
    approveUrl: `${baseUrl}/quick-action/${approveToken}`,
    rejectUrl: `${baseUrl}/quick-action/${rejectToken}/rechazar`,
  }
}
