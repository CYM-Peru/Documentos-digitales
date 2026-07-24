/**
 * Notification Dispatcher - Separa canales de notificación (Email & WhatsApp)
 *
 * Cada canal se ejecuta de forma independiente con su propio try/catch.
 * Si un canal falla, el otro sigue funcionando normalmente.
 */

import { PlanillaEmailService } from '@/services/planilla-email'
import {
  WhatsAppNotifier,
  PlanillaWhatsAppData,
  GastoReparableWhatsAppData,
  MovilidadGastoItem,
  GastoReparableItemData,
} from '@/services/whatsapp-notifier'
import { createLogger } from '@/lib/logger'

const log = createLogger('NotificationDispatcher')

// ─── Interfaces comunes ──────────────────────────────────────────────

export interface PlanillaNotifyData {
  planillaId: string
  nroPlanilla: string
  userName: string
  userEmail?: string
  userPhone?: string | null
  userId?: string | null
  totalAmount: number
  gastoCount: number
  createdAt: Date
  sedeId?: string | null
  items?: MovilidadGastoItem[]
}

export interface GastoReparableNotifyData {
  planillaId: string
  nroPlanilla: string
  userName: string
  userEmail?: string
  userPhone?: string | null
  userId?: string | null
  totalAmount: number
  itemCount: number
  createdAt: Date
  sedeId?: string | null
  items?: GastoReparableItemData[]
}

// ─── Dispatcher ──────────────────────────────────────────────────────

export class NotificationDispatcher {
  /**
   * Notificar nueva planilla de movilidad a aprobadores.
   * Email y WhatsApp se ejecutan en paralelo e independientemente.
   */
  static async notifyNewPlanilla(data: PlanillaNotifyData): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailNewPlanilla(data),
      NotificationDispatcher.whatsappNewPlanilla(data),
    ])

    NotificationDispatcher.logResults('Nueva planilla', data.nroPlanilla, results)
  }

  /**
   * Notificar planilla de movilidad aprobada.
   */
  static async notifyPlanillaApproved(data: PlanillaNotifyData, approverName: string): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailPlanillaApproved(data, approverName),
      NotificationDispatcher.whatsappPlanillaApproved(data, approverName),
    ])

    NotificationDispatcher.logResults('Planilla aprobada', data.nroPlanilla, results)
  }

  /**
   * Notificar planilla de movilidad rechazada.
   */
  static async notifyPlanillaRejected(
    data: PlanillaNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailPlanillaRejected(data, approverName, comentarios),
      NotificationDispatcher.whatsappPlanillaRejected(data, approverName, comentarios),
    ])

    NotificationDispatcher.logResults('Planilla rechazada', data.nroPlanilla, results)
  }

  /**
   * Notificar nuevo gasto reparable a aprobadores.
   */
  static async notifyNewGastoReparable(data: GastoReparableNotifyData): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailNewGastoReparable(data),
      NotificationDispatcher.whatsappNewGastoReparable(data),
    ])

    NotificationDispatcher.logResults('Nuevo gasto reparable', data.nroPlanilla, results)
  }

  /**
   * Notificar gasto reparable aprobado.
   */
  static async notifyGastoReparableApproved(data: GastoReparableNotifyData, approverName: string): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailGastoReparableApproved(data, approverName),
      NotificationDispatcher.whatsappGastoReparableApproved(data, approverName),
    ])

    NotificationDispatcher.logResults('Gasto reparable aprobado', data.nroPlanilla, results)
  }

  /**
   * Notificar gasto reparable rechazado.
   */
  static async notifyGastoReparableRejected(
    data: GastoReparableNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const results = await Promise.allSettled([
      NotificationDispatcher.emailGastoReparableRejected(data, approverName, comentarios),
      NotificationDispatcher.whatsappGastoReparableRejected(data, approverName, comentarios),
    ])

    NotificationDispatcher.logResults('Gasto reparable rechazado', data.nroPlanilla, results)
  }

  // ─── Email channel ──────────────────────────────────────────────────

  private static async emailNewPlanilla(data: PlanillaNotifyData): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyNewPlanilla({
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userEmail: data.userEmail,
      totalAmount: data.totalAmount,
      gastoCount: data.gastoCount,
      createdAt: data.createdAt,
      sedeId: data.sedeId,
    })
  }

  private static async emailPlanillaApproved(data: PlanillaNotifyData, approverName: string): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyApproved(
      {
        planillaId: data.planillaId,
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        userEmail: data.userEmail,
        totalAmount: data.totalAmount,
        gastoCount: data.gastoCount,
        createdAt: data.createdAt,
      },
      approverName
    )
  }

  private static async emailPlanillaRejected(
    data: PlanillaNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyRejected(
      {
        planillaId: data.planillaId,
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        userEmail: data.userEmail,
        totalAmount: data.totalAmount,
        gastoCount: data.gastoCount,
        createdAt: data.createdAt,
      },
      approverName,
      comentarios
    )
  }

  private static async emailNewGastoReparable(data: GastoReparableNotifyData): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyNewGastoReparable({
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userEmail: data.userEmail,
      totalAmount: data.totalAmount,
      itemCount: data.itemCount,
      createdAt: data.createdAt,
      sedeId: data.sedeId,
    })
  }

  private static async emailGastoReparableApproved(
    data: GastoReparableNotifyData,
    approverName: string
  ): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyGastoReparableApproved(
      {
        planillaId: data.planillaId,
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        userEmail: data.userEmail,
        totalAmount: data.totalAmount,
        itemCount: data.itemCount,
        createdAt: data.createdAt,
      },
      approverName
    )
  }

  private static async emailGastoReparableRejected(
    data: GastoReparableNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const emailService = new PlanillaEmailService()
    await emailService.notifyGastoReparableRejected(
      {
        planillaId: data.planillaId,
        nroPlanilla: data.nroPlanilla,
        userName: data.userName,
        userEmail: data.userEmail,
        totalAmount: data.totalAmount,
        itemCount: data.itemCount,
        createdAt: data.createdAt,
      },
      approverName,
      comentarios
    )
  }

  // ─── WhatsApp channel ───────────────────────────────────────────────

  private static async whatsappNewPlanilla(data: PlanillaNotifyData): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: PlanillaWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      totalAmount: data.totalAmount,
      gastoCount: data.gastoCount,
      sedeId: data.sedeId,
      items: data.items,
    }
    await wsp.notifyNewPlanilla(wspData)
  }

  private static async whatsappPlanillaApproved(data: PlanillaNotifyData, approverName: string): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: PlanillaWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userPhone: data.userPhone,
      userId: data.userId,
      totalAmount: data.totalAmount,
      gastoCount: data.gastoCount,
      items: data.items,
    }
    await wsp.notifyPlanillaApproved(wspData, approverName)
  }

  private static async whatsappPlanillaRejected(
    data: PlanillaNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: PlanillaWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userPhone: data.userPhone,
      userId: data.userId,
      totalAmount: data.totalAmount,
      gastoCount: data.gastoCount,
      items: data.items,
    }
    await wsp.notifyPlanillaRejected(wspData, approverName, comentarios)
  }

  private static async whatsappNewGastoReparable(data: GastoReparableNotifyData): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: GastoReparableWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      totalAmount: data.totalAmount,
      itemCount: data.itemCount,
      sedeId: data.sedeId,
      items: data.items,
    }
    await wsp.notifyNewGastoReparable(wspData)
  }

  private static async whatsappGastoReparableApproved(
    data: GastoReparableNotifyData,
    approverName: string
  ): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: GastoReparableWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userPhone: data.userPhone,
      userId: data.userId,
      totalAmount: data.totalAmount,
      itemCount: data.itemCount,
      items: data.items,
    }
    await wsp.notifyGastoReparableApproved(wspData, approverName)
  }

  private static async whatsappGastoReparableRejected(
    data: GastoReparableNotifyData,
    approverName: string,
    comentarios?: string
  ): Promise<void> {
    const wsp = new WhatsAppNotifier()
    const wspData: GastoReparableWhatsAppData = {
      planillaId: data.planillaId,
      nroPlanilla: data.nroPlanilla,
      userName: data.userName,
      userPhone: data.userPhone,
      userId: data.userId,
      totalAmount: data.totalAmount,
      itemCount: data.itemCount,
      items: data.items,
    }
    await wsp.notifyGastoReparableRejected(wspData, approverName, comentarios)
  }

  // ─── Logging ────────────────────────────────────────────────────────

  private static logResults(event: string, nroPlanilla: string, results: PromiseSettledResult<void>[]): void {
    const [email, whatsapp] = results
    const emailOk = email.status === 'fulfilled'
    const whatsappOk = whatsapp.status === 'fulfilled'

    if (emailOk && whatsappOk) {
      log.info(`[${event}] ${nroPlanilla} - Email OK, WhatsApp OK`)
    } else {
      if (!emailOk) {
        log.error(`[${event}] ${nroPlanilla} - Email FALLÓ`, email.status === 'rejected' ? email.reason : undefined)
      }
      if (!whatsappOk) {
        log.error(
          `[${event}] ${nroPlanilla} - WhatsApp FALLÓ`,
          whatsapp.status === 'rejected' ? whatsapp.reason : undefined
        )
      }
      if (emailOk) log.info(`[${event}] ${nroPlanilla} - Email OK`)
      if (whatsappOk) log.info(`[${event}] ${nroPlanilla} - WhatsApp OK`)
    }
  }
}
