/**
 * Servicio de Auditoría de Seguridad
 *
 * Registra todas las acciones críticas del sistema para:
 * - Investigación de incidentes
 * - Cumplimiento normativo
 * - Detección de actividad sospechosa
 */

import { prisma } from '@/lib/prisma'
import { AuditAction } from '@prisma/client'
import { NextRequest } from 'next/server'
import { createLogger } from '@/lib/logger'

const log = createLogger('AuditService')

export interface AuditLogData {
  action: AuditAction
  userId?: string
  userEmail?: string
  userRole?: string
  organizationId?: string
  targetType?: string
  targetId?: string
  details?: Record<string, any>
  ipAddress?: string
  userAgent?: string
  success?: boolean
  errorMessage?: string
}

/**
 * Extrae información del cliente desde el request
 */
export function getClientInfo(request: NextRequest): { ipAddress: string; userAgent: string } {
  const forwarded = request.headers.get('x-forwarded-for')
  const ipAddress = forwarded ? forwarded.split(',')[0].trim() : request.headers.get('x-real-ip') || 'unknown'

  const userAgent = request.headers.get('user-agent') || 'unknown'

  return { ipAddress, userAgent }
}

/**
 * Registra una acción en el log de auditoría
 */
export async function logAudit(data: AuditLogData): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: data.action,
        userId: data.userId,
        userEmail: data.userEmail,
        userRole: data.userRole,
        organizationId: data.organizationId,
        targetType: data.targetType,
        targetId: data.targetId,
        details: data.details,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        success: data.success ?? true,
        errorMessage: data.errorMessage,
      },
    })
  } catch (error) {
    // No fallar la operación principal si el log falla
    log.error('Error registrando auditoría', error)
  }
}

/**
 * Helper para logging de autenticación
 */
export async function logAuth(
  action: 'LOGIN_SUCCESS' | 'LOGIN_FAILED' | 'LOGOUT' | 'PASSWORD_RESET_REQUEST' | 'PASSWORD_RESET_COMPLETE',
  data: {
    userId?: string
    userEmail?: string
    ipAddress?: string
    userAgent?: string
    success?: boolean
    errorMessage?: string
    details?: Record<string, any>
  }
): Promise<void> {
  await logAudit({
    action,
    ...data,
  })
}

/**
 * Helper para logging de operaciones CRUD
 */
export async function logCrud(
  action: AuditAction,
  session: { user: { id: string; email?: string; role?: string; organizationId?: string } },
  target: { type: string; id: string },
  request?: NextRequest,
  details?: Record<string, any>
): Promise<void> {
  const clientInfo = request ? getClientInfo(request) : {}

  await logAudit({
    action,
    userId: session.user.id,
    userEmail: session.user.email,
    userRole: session.user.role,
    organizationId: session.user.organizationId,
    targetType: target.type,
    targetId: target.id,
    details,
    ...clientInfo,
  })
}

/**
 * Helper para logging de operaciones bulk
 */
export async function logBulk(
  action: AuditAction,
  session: { user: { id: string; email?: string; role?: string; organizationId?: string } },
  targetType: string,
  targetIds: string[],
  request?: NextRequest,
  details?: Record<string, any>
): Promise<void> {
  const clientInfo = request ? getClientInfo(request) : {}

  await logAudit({
    action,
    userId: session.user.id,
    userEmail: session.user.email,
    userRole: session.user.role,
    organizationId: session.user.organizationId,
    targetType,
    targetId: targetIds.join(','),
    details: {
      ...details,
      affectedCount: targetIds.length,
      affectedIds: targetIds,
    },
    ...clientInfo,
  })
}

/**
 * Clase de servicio para auditoría (alternativa OOP)
 */
export class AuditService {
  private request?: NextRequest
  private session?: { user: { id: string; email?: string; role?: string; organizationId?: string } }

  constructor(
    request?: NextRequest,
    session?: { user: { id: string; email?: string; role?: string; organizationId?: string } }
  ) {
    this.request = request
    this.session = session
  }

  async log(action: AuditAction, target?: { type: string; id: string }, details?: Record<string, any>): Promise<void> {
    const clientInfo = this.request ? getClientInfo(this.request) : {}

    await logAudit({
      action,
      userId: this.session?.user.id,
      userEmail: this.session?.user.email,
      userRole: this.session?.user.role,
      organizationId: this.session?.user.organizationId,
      targetType: target?.type,
      targetId: target?.id,
      details,
      ...clientInfo,
    })
  }

  async logSuccess(
    action: AuditAction,
    target?: { type: string; id: string },
    details?: Record<string, any>
  ): Promise<void> {
    await this.log(action, target, { ...details, success: true })
  }

  async logError(
    action: AuditAction,
    error: string,
    target?: { type: string; id: string },
    details?: Record<string, any>
  ): Promise<void> {
    const clientInfo = this.request ? getClientInfo(this.request) : {}

    await logAudit({
      action,
      userId: this.session?.user.id,
      userEmail: this.session?.user.email,
      userRole: this.session?.user.role,
      organizationId: this.session?.user.organizationId,
      targetType: target?.type,
      targetId: target?.id,
      details,
      success: false,
      errorMessage: error,
      ...clientInfo,
    })
  }
}
