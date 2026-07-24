/**
 * Servicio de notificaciones por WhatsApp via Evolution API v2
 * Complementa las notificaciones por email existentes.
 * Todos los métodos son fire-and-forget: nunca propagan errores.
 *
 * Funcionalidades:
 * - Filtrado por preferencias de usuario (notifyOnNew, notifyOnApproval, notifyOnRejection)
 * - Mensajes detallados con items (destinos, conceptos, montos)
 * - Botones de acción rápida (aprobar/rechazar vía links)
 * - Config por sede con fallback a global
 */

import { prisma } from '@/lib/prisma'
import { createLogger } from '@/lib/logger'
import { generateApprovalLinks } from '@/lib/quick-action-tokens'

const log = createLogger('WhatsApp')

const SEND_TIMEOUT_MS = 10_000

type NotifType = 'new' | 'approval' | 'rejection'

interface WhatsAppConfig {
  apiUrl: string
  apiKey: string
  instanceName: string
}

// ─── Item interfaces para mensajes detallados ─────────────────────────

export interface MovilidadGastoItem {
  motivo?: string | null
  origen?: string | null
  destino?: string | null
  montoViaje: number
}

export interface GastoReparableItemData {
  concepto?: string | null
  tipoGasto?: string | null
  importe: number
}

// ─── Data interfaces ──────────────────────────────────────────────────

export interface PlanillaWhatsAppData {
  planillaId?: string
  nroPlanilla: string
  userName: string
  userPhone?: string | null
  userId?: string | null
  totalAmount: number
  gastoCount: number
  sedeId?: string | null
  items?: MovilidadGastoItem[]
}

export interface GastoReparableWhatsAppData {
  planillaId?: string
  nroPlanilla: string
  userName: string
  userPhone?: string | null
  userId?: string | null
  totalAmount: number
  itemCount: number
  sedeId?: string | null
  items?: GastoReparableItemData[]
}

/**
 * Normaliza un número de teléfono peruano al formato requerido por Evolution API (51XXXXXXXXX)
 */
export function formatPhoneNumber(phone: string): string | null {
  // Eliminar espacios, guiones, paréntesis y el prefijo +
  const cleaned = phone.replace(/[\s\-\(\)\+]/g, '')

  // Si ya tiene código de país 51 y son 11 dígitos
  if (cleaned.length === 11 && cleaned.startsWith('51')) {
    return cleaned
  }

  // Si son 9 dígitos (número peruano sin código de país)
  if (cleaned.length === 9 && cleaned.startsWith('9')) {
    return `51${cleaned}`
  }

  // Si tiene código de país con 0 inicial (051...)
  if (cleaned.length === 12 && cleaned.startsWith('051')) {
    return cleaned.slice(1)
  }

  // Si ya tiene formato largo con código de país
  if (cleaned.length >= 11 && cleaned.startsWith('51')) {
    return cleaned.slice(0, 11)
  }

  log.warn('Número de teléfono no reconocido', { phone, cleaned })
  return null
}

// Plantillas por defecto (sin emojis, texto profesional)
const DEFAULT_TEMPLATES = {
  msgNewPlanilla:
    '*Nueva Planilla de Movilidad*\n' +
    'N: {nroPlanilla}\n' +
    'Colaborador: {userName}\n' +
    'Total: S/ {totalAmount}\n' +
    'Gastos: {gastoCount} movimiento(s)\n' +
    '_Pendiente de aprobacion_',
  msgPlanillaApproved:
    '*Planilla Aprobada*\n' +
    'Hola {firstName}, tu planilla *{nroPlanilla}* por *S/ {totalAmount}* fue aprobada.\n' +
    'Aprobado por: {approverName}',
  msgPlanillaRejected:
    '*Planilla Rechazada*\n' +
    'Hola {firstName}, tu planilla *{nroPlanilla}* fue rechazada.\n' +
    'Rechazado por: {approverName}',
  msgNewGastoReparable:
    '*Nuevo Gasto Reparable*\n' +
    'N: {nroPlanilla}\n' +
    'Colaborador: {userName}\n' +
    'Total: S/ {totalAmount}\n' +
    'Items: {itemCount} gasto(s)\n' +
    '_Pendiente de aprobacion_',
  msgGastoReparableApproved:
    '*Gasto Reparable Aprobado*\n' +
    'Hola {firstName}, tu gasto reparable *{nroPlanilla}* por *S/ {totalAmount}* fue aprobado.\n' +
    'Aprobado por: {approverName}',
  msgGastoReparableRejected:
    '*Gasto Reparable Rechazado*\n' +
    'Hola {firstName}, tu gasto reparable *{nroPlanilla}* fue rechazado.\n' +
    'Rechazado por: {approverName}',
}

function applyTemplate(template: string, vars: Record<string, string>): string {
  let result = template
  for (const [key, value] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value)
  }
  return result
}

// ─── Formateo de items detallados ─────────────────────────────────────

function formatMovilidadItems(items: MovilidadGastoItem[], max = 5): string {
  if (!items || items.length === 0) return ''

  const shown = items.slice(0, max)
  const lines = shown.map((item, i) => {
    const parts: string[] = []
    if (item.destino) parts.push(item.destino)
    else if (item.origen) parts.push(`Desde ${item.origen}`)
    if (item.motivo) parts.push(item.motivo)
    const desc = parts.join(' - ') || `Gasto ${i + 1}`
    return `  ${i + 1}. ${desc}: S/ ${Number(item.montoViaje || 0).toFixed(2)}`
  })

  if (items.length > max) {
    lines.push(`  ... y ${items.length - max} mas`)
  }

  return '\n*Detalle:*\n' + lines.join('\n')
}

function formatGastoReparableItems(items: GastoReparableItemData[], max = 5): string {
  if (!items || items.length === 0) return ''

  const shown = items.slice(0, max)
  const lines = shown.map((item, i) => {
    const parts: string[] = []
    if (item.concepto) parts.push(item.concepto)
    if (item.tipoGasto) parts.push(`(${item.tipoGasto})`)
    const desc = parts.join(' ') || `Item ${i + 1}`
    return `  ${i + 1}. ${desc}: S/ ${Number(item.importe).toFixed(2)}`
  })

  if (items.length > max) {
    lines.push(`  ... y ${items.length - max} mas`)
  }

  return '\n*Detalle:*\n' + lines.join('\n')
}

export class WhatsAppNotifier {
  private config: WhatsAppConfig | null = null

  /**
   * Carga la configuración desde BD primero, luego env vars como fallback.
   */
  async loadConfig(): Promise<boolean> {
    // Kill-switch por env var
    if (process.env.WHATSAPP_NOTIFICATIONS_ENABLED === 'false') {
      log.info('WhatsApp deshabilitado por env var')
      return false
    }

    // Intentar leer config de BD
    try {
      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
        select: { whatsappApiUrl: true, whatsappApiKey: true, whatsappInstanceName: true, whatsappEnabled: true },
      })

      if (settings?.whatsappEnabled === false) {
        log.info('WhatsApp deshabilitado en configuración')
        return false
      }

      if (settings?.whatsappApiUrl && settings?.whatsappApiKey && settings?.whatsappInstanceName) {
        this.config = {
          apiUrl: settings.whatsappApiUrl,
          apiKey: settings.whatsappApiKey,
          instanceName: settings.whatsappInstanceName,
        }
        return true
      }
    } catch (error) {
      log.warn('No se pudo leer config WhatsApp de BD, usando env vars', error)
    }

    // Fallback a env vars
    const apiUrl = process.env.EVOLUTION_API_URL
    const apiKey = process.env.EVOLUTION_API_KEY
    const instanceName = process.env.EVOLUTION_INSTANCE_NAME

    if (!apiUrl || !apiKey || !instanceName) {
      log.info('Evolution API no configurada (faltan env vars y config BD)')
      return false
    }

    this.config = { apiUrl, apiKey, instanceName }
    return true
  }

  /**
   * Envía un mensaje de texto via Evolution API v2
   */
  async sendText(phone: string, text: string): Promise<boolean> {
    if (!this.config) return false

    const formatted = formatPhoneNumber(phone)
    if (!formatted) return false

    try {
      const url = `${this.config.apiUrl}/message/sendText/${this.config.instanceName}`
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.config.apiKey,
        },
        body: JSON.stringify({
          number: formatted,
          text,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })

      if (!response.ok) {
        const body = await response.text().catch(() => '')
        log.error('Error enviando WhatsApp', { status: response.status, body: body.slice(0, 200) })
        return false
      }

      log.info('WhatsApp enviado', { to: formatted })
      return true
    } catch (error) {
      log.error('Error enviando WhatsApp', error)
      return false
    }
  }

  /**
   * Intenta enviar botones nativos via Evolution API v2.
   * Si falla (algunos providers no soportan), cae silenciosamente a sendText con links.
   */
  private async sendButtons(
    phone: string,
    title: string,
    description: string,
    buttons: Array<{ buttonId: string; buttonText: { displayText: string } }>,
    fallbackText: string
  ): Promise<boolean> {
    if (!this.config) return false

    const formatted = formatPhoneNumber(phone)
    if (!formatted) return false

    try {
      const url = `${this.config.apiUrl}/message/sendButtons/${this.config.instanceName}`
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.config.apiKey,
        },
        body: JSON.stringify({
          number: formatted,
          title,
          description,
          buttons,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })

      if (response.ok) {
        log.info('WhatsApp botones enviado', { to: formatted })
        return true
      }

      // Botones no soportados, usar fallback texto con links
      log.info('Botones no soportados, usando fallback texto', { status: response.status })
      return this.sendText(phone, fallbackText)
    } catch {
      // Fallback silencioso a texto
      return this.sendText(phone, fallbackText)
    }
  }

  /**
   * Obtiene los teléfonos de los aprobadores con filtrado por preferencias.
   * @param notifType - tipo de notificación para filtrar por preferencias del usuario
   * @param sedeId - sede para config específica
   */
  async getApproverPhones(
    sedeId?: string | null,
    notifType?: NotifType
  ): Promise<Array<{ phone: string; userId: string }>> {
    try {
      // Check sede-specific config first
      if (sedeId) {
        const sedeConfig = await prisma.sedeNotificationConfig.findUnique({
          where: { sedeId },
        })
        if (sedeConfig?.approverPhones) {
          const sedePhones = sedeConfig.approverPhones
            .split(',')
            .map((p) => p.trim())
            .filter((p) => p)
          if (sedeConfig.overrideGlobal) {
            // Para teléfonos de sede, no tenemos userId - retornamos sin filtro
            return sedePhones.map((phone) => ({ phone, userId: '' }))
          }
          // Combine with global
          const globalPhones = await this.getGlobalApproverPhonesFiltered(notifType)
          const sedeEntries = sedePhones.map((phone) => ({ phone, userId: '' }))
          const allPhones = [...globalPhones, ...sedeEntries]
          // Deduplicar por teléfono
          const seen = new Set<string>()
          return allPhones.filter((entry) => {
            if (seen.has(entry.phone)) return false
            seen.add(entry.phone)
            return true
          })
        }
      }

      return this.getGlobalApproverPhonesFiltered(notifType)
    } catch (error) {
      log.error('Error obteniendo telefonos de aprobadores', error)
      return []
    }
  }

  /**
   * Obtiene aprobadores globales filtrados por preferencia de notificación.
   * null = usar config global (incluir), true = incluir, false = excluir
   */
  private async getGlobalApproverPhonesFiltered(
    notifType?: NotifType
  ): Promise<Array<{ phone: string; userId: string }>> {
    try {
      const aprobadores = await prisma.user.findMany({
        where: {
          OR: [{ role: 'APROBADOR' }, { role: 'SUPER_ADMIN' }],
          phone: { not: null },
          active: true,
        },
        select: {
          id: true,
          phone: true,
          notifyOnNew: true,
          notifyOnApproval: true,
          notifyOnRejection: true,
        },
      })

      return aprobadores
        .filter((a) => {
          if (!a.phone) return false
          if (!notifType) return true
          // Filtrar por preferencia del usuario
          const pref =
            notifType === 'new' ? a.notifyOnNew : notifType === 'approval' ? a.notifyOnApproval : a.notifyOnRejection
          // null = usar global (incluir), true = incluir, false = excluir
          return pref !== false
        })
        .map((a) => ({ phone: a.phone!, userId: a.id }))
    } catch (error) {
      log.error('Error obteniendo telefonos globales de aprobadores', error)
      return []
    }
  }

  /**
   * Verifica si un usuario específico (creador) quiere recibir un tipo de notificación
   */
  private async shouldNotifyUser(userId: string | null | undefined, notifType: NotifType): Promise<boolean> {
    if (!userId) return true
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { notifyOnNew: true, notifyOnApproval: true, notifyOnRejection: true },
      })
      if (!user) return true
      const pref =
        notifType === 'new'
          ? user.notifyOnNew
          : notifType === 'approval'
            ? user.notifyOnApproval
            : user.notifyOnRejection
      // null = incluir (global), true = incluir, false = excluir
      return pref !== false
    } catch {
      return true
    }
  }

  /**
   * Lee las plantillas de mensajes de la BD (o usa las por defecto)
   */
  private async getTemplates(): Promise<typeof DEFAULT_TEMPLATES> {
    try {
      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
        select: {
          msgNewPlanilla: true,
          msgPlanillaApproved: true,
          msgPlanillaRejected: true,
          msgNewGastoReparable: true,
          msgGastoReparableApproved: true,
          msgGastoReparableRejected: true,
        },
      })
      return {
        msgNewPlanilla: settings?.msgNewPlanilla || DEFAULT_TEMPLATES.msgNewPlanilla,
        msgPlanillaApproved: settings?.msgPlanillaApproved || DEFAULT_TEMPLATES.msgPlanillaApproved,
        msgPlanillaRejected: settings?.msgPlanillaRejected || DEFAULT_TEMPLATES.msgPlanillaRejected,
        msgNewGastoReparable: settings?.msgNewGastoReparable || DEFAULT_TEMPLATES.msgNewGastoReparable,
        msgGastoReparableApproved: settings?.msgGastoReparableApproved || DEFAULT_TEMPLATES.msgGastoReparableApproved,
        msgGastoReparableRejected: settings?.msgGastoReparableRejected || DEFAULT_TEMPLATES.msgGastoReparableRejected,
      }
    } catch {
      return DEFAULT_TEMPLATES
    }
  }

  // ─── Notificaciones de Planillas de Movilidad ──────────────────────────

  async notifyNewPlanilla(data: PlanillaWhatsAppData): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnNewPlanilla) return

      const approvers = await this.getApproverPhones(data.sedeId, 'new')
      if (approvers.length === 0) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgNewPlanilla, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        totalAmount: data.totalAmount.toFixed(2),
        gastoCount: String(data.gastoCount),
      })

      // Agregar detalle de items
      if (data.items && data.items.length > 0) {
        text += formatMovilidadItems(data.items)
      }

      // Enviar a cada aprobador con links personalizados
      await Promise.allSettled(
        approvers.map(async ({ phone, userId }) => {
          let msgWithLinks = text
          // Generar links de acción rápida si tenemos planillaId y userId del aprobador
          if (data.planillaId && userId) {
            try {
              const links = await generateApprovalLinks(data.planillaId, 'MOVILIDAD', userId)
              msgWithLinks += `\n\nAprobar: ${links.approveUrl}\nRechazar: ${links.rejectUrl}`

              // Intentar enviar con botones nativos
              const sent = await this.sendButtons(
                phone,
                'Nueva Planilla',
                msgWithLinks,
                [
                  { buttonId: `approve_${data.planillaId}`, buttonText: { displayText: 'Aprobar' } },
                  { buttonId: `reject_${data.planillaId}`, buttonText: { displayText: 'Rechazar' } },
                ],
                msgWithLinks
              )
              if (sent) return
            } catch (error) {
              log.warn('Error generando links de acción rápida', error)
            }
          }
          await this.sendText(phone, msgWithLinks)
        })
      )
    } catch (error) {
      log.error('Error en notifyNewPlanilla', error)
    }
  }

  async notifyPlanillaApproved(data: PlanillaWhatsAppData, approverName: string): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnApproval) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgPlanillaApproved, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        firstName: data.userName.split(' ')[0],
        totalAmount: data.totalAmount.toFixed(2),
        approverName,
      })

      if (data.items && data.items.length > 0) {
        text += formatMovilidadItems(data.items)
      }

      // Notificar al creador si tiene teléfono y quiere recibir
      if (data.userPhone && (await this.shouldNotifyUser(data.userId, 'approval'))) {
        await this.sendText(data.userPhone, text)
      }
    } catch (error) {
      log.error('Error en notifyPlanillaApproved', error)
    }
  }

  async notifyPlanillaRejected(data: PlanillaWhatsAppData, approverName: string, reason?: string): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnRejection) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgPlanillaRejected, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        firstName: data.userName.split(' ')[0],
        totalAmount: data.totalAmount.toFixed(2),
        approverName,
      })

      if (reason) {
        text += `\nMotivo: _${reason}_`
      }

      if (data.items && data.items.length > 0) {
        text += formatMovilidadItems(data.items)
      }

      // Notificar al creador si tiene teléfono y quiere recibir
      if (data.userPhone && (await this.shouldNotifyUser(data.userId, 'rejection'))) {
        await this.sendText(data.userPhone, text)
      }
    } catch (error) {
      log.error('Error en notifyPlanillaRejected', error)
    }
  }

  // ─── Notificaciones de Gastos Reparables ──────────────────────────────

  async notifyNewGastoReparable(data: GastoReparableWhatsAppData): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnNewPlanilla) return

      const approvers = await this.getApproverPhones(data.sedeId, 'new')
      if (approvers.length === 0) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgNewGastoReparable, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        totalAmount: data.totalAmount.toFixed(2),
        itemCount: String(data.itemCount),
      })

      if (data.items && data.items.length > 0) {
        text += formatGastoReparableItems(data.items)
      }

      // Enviar a cada aprobador con links personalizados
      await Promise.allSettled(
        approvers.map(async ({ phone, userId }) => {
          let msgWithLinks = text
          if (data.planillaId && userId) {
            try {
              const links = await generateApprovalLinks(data.planillaId, 'GASTO_REPARABLE', userId)
              msgWithLinks += `\n\nAprobar: ${links.approveUrl}\nRechazar: ${links.rejectUrl}`

              const sent = await this.sendButtons(
                phone,
                'Nuevo Gasto Reparable',
                msgWithLinks,
                [
                  { buttonId: `approve_${data.planillaId}`, buttonText: { displayText: 'Aprobar' } },
                  { buttonId: `reject_${data.planillaId}`, buttonText: { displayText: 'Rechazar' } },
                ],
                msgWithLinks
              )
              if (sent) return
            } catch (error) {
              log.warn('Error generando links de acción rápida', error)
            }
          }
          await this.sendText(phone, msgWithLinks)
        })
      )
    } catch (error) {
      log.error('Error en notifyNewGastoReparable', error)
    }
  }

  async notifyGastoReparableApproved(data: GastoReparableWhatsAppData, approverName: string): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnApproval) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgGastoReparableApproved, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        firstName: data.userName.split(' ')[0],
        totalAmount: data.totalAmount.toFixed(2),
        approverName,
      })

      if (data.items && data.items.length > 0) {
        text += formatGastoReparableItems(data.items)
      }

      // Notificar al creador si tiene teléfono y quiere recibir
      if (data.userPhone && (await this.shouldNotifyUser(data.userId, 'approval'))) {
        await this.sendText(data.userPhone, text)
      }
    } catch (error) {
      log.error('Error en notifyGastoReparableApproved', error)
    }
  }

  async notifyGastoReparableRejected(
    data: GastoReparableWhatsAppData,
    approverName: string,
    reason?: string
  ): Promise<void> {
    try {
      if (!(await this.loadConfig())) return

      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
      })
      if (!settings?.enabled || !settings?.notifyOnRejection) return

      const templates = await this.getTemplates()
      let text = applyTemplate(templates.msgGastoReparableRejected, {
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        firstName: data.userName.split(' ')[0],
        totalAmount: data.totalAmount.toFixed(2),
        approverName,
      })

      if (reason) {
        text += `\nMotivo: _${reason}_`
      }

      if (data.items && data.items.length > 0) {
        text += formatGastoReparableItems(data.items)
      }

      // Notificar al creador si tiene teléfono y quiere recibir
      if (data.userPhone && (await this.shouldNotifyUser(data.userId, 'rejection'))) {
        await this.sendText(data.userPhone, text)
      }
    } catch (error) {
      log.error('Error en notifyGastoReparableRejected', error)
    }
  }

  // ─── Diagnóstico ──────────────────────────────────────────────────────

  /**
   * Verifica el estado de conexión de la instancia de WhatsApp
   */
  static async testConnection(): Promise<{ connected: boolean; message: string }> {
    let apiUrl = process.env.EVOLUTION_API_URL
    let apiKey = process.env.EVOLUTION_API_KEY
    let instanceName = process.env.EVOLUTION_INSTANCE_NAME

    // Intentar leer config de BD primero
    try {
      const settings = await prisma.notificationSettings.findUnique({
        where: { id: 'default' },
        select: { whatsappApiUrl: true, whatsappApiKey: true, whatsappInstanceName: true },
      })
      if (settings?.whatsappApiUrl && settings?.whatsappApiKey && settings?.whatsappInstanceName) {
        apiUrl = settings.whatsappApiUrl
        apiKey = settings.whatsappApiKey
        instanceName = settings.whatsappInstanceName
      }
    } catch {
      // Silenciar, usar env vars
    }

    if (!apiUrl || !apiKey || !instanceName) {
      return { connected: false, message: 'Evolution API no configurada (faltan env vars)' }
    }

    try {
      const url = `${apiUrl}/instance/connectionState/${instanceName}`
      const response = await fetch(url, {
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })

      if (!response.ok) {
        return { connected: false, message: `Error HTTP ${response.status}` }
      }

      const data = await response.json()
      const state = data?.instance?.state || data?.state
      const isOpen = state === 'open'

      return {
        connected: isOpen,
        message: isOpen
          ? `Instancia "${instanceName}" conectada`
          : `Instancia "${instanceName}" no conectada (estado: ${state})`,
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error desconocido'
      return { connected: false, message: `Error de conexión: ${msg}` }
    }
  }
}
