import { NextRequest, NextResponse } from 'next/server'
import { promises as fs } from 'fs'
import path from 'path'
import { prisma } from '@/lib/prisma'
import { ErpSyncRepository } from '@/services/sqlserver'
import { decrypt } from '@/lib/encryption'
import { WhatsAppNotifier } from '@/services/whatsapp-notifier'
import { createLogger } from '@/lib/logger'

const log = createLogger('api/cron/erp-sync-check')

/**
 * Vigilancia de la sincronización con el contable.
 * Lo invoca un cron del sistema cada pocos minutos (ver scripts/erp-sync-alert.sh).
 * Si el job del ERP (`POS - TareaCada2minutos`) lleva atascado más del umbral,
 * envía un WhatsApp de alerta al responsable. Anti-spam: solo avisa una vez por
 * racha de atasco (con recordatorio cada 2h) y un aviso de "normalizado" al salir.
 */

// Minutos atascado para disparar la ALERTA por WhatsApp (mayor que el de la UI para evitar falsos positivos).
const ALERT_THRESHOLD_MIN = parseInt(process.env.ERP_SYNC_ALERT_THRESHOLD_MIN || '10', 10)
// Cada cuántas horas reenviar el recordatorio si sigue atascado.
const REMINDER_HOURS = 2
const STATE_FILE = '/opt/invoice-system/data/erp-sync-alert-state.json'
const ADMIN_URL = 'https://aplicaciones.azaleia.com.pe/gestiondocumentos/admin?tab=erp-sync'

interface AlertState {
  stuckNotified: boolean
  alertedAt: string | null
}

async function readState(): Promise<AlertState> {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8')
    return JSON.parse(raw)
  } catch {
    return { stuckNotified: false, alertedAt: null }
  }
}

async function writeState(state: AlertState): Promise<void> {
  try {
    await fs.mkdir(path.dirname(STATE_FILE), { recursive: true })
    await fs.writeFile(STATE_FILE, JSON.stringify(state), 'utf8')
  } catch (e) {
    log.error('No se pudo guardar el estado de alerta', e)
  }
}

function fmtDur(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

async function sendWhatsApp(text: string): Promise<boolean> {
  const phone = process.env.ERP_SYNC_ALERT_WHATSAPP || '51918131082'
  const notifier = new WhatsAppNotifier()
  if (!(await notifier.loadConfig())) {
    log.warn('WhatsApp no configurado, no se envía alerta')
    return false
  }
  return notifier.sendText(phone, text)
}

export async function GET(request: NextRequest) {
  // Auth por secreto compartido (no hay sesión en un cron)
  const secret = process.env.CRON_SECRET
  const provided = request.headers.get('x-cron-secret') || new URL(request.url).searchParams.get('secret')
  if (!secret || provided !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const settings = await prisma.organizationSettings.findFirst({
      where: { sqlServerEnabled: true },
    })
    if (!settings?.sqlServerHost) {
      return NextResponse.json({ ok: true, skipped: 'SQL Server no configurado' })
    }

    const repo = new ErpSyncRepository({
      server: decrypt(settings.sqlServerHost),
      database: settings.sqlServerDatabase!,
      user: decrypt(settings.sqlServerUser!),
      password: decrypt(settings.sqlServerPassword!),
      port: settings.sqlServerPort || 1433,
      encrypt: settings.sqlServerEncrypt,
      trustServerCertificate: settings.sqlServerTrustCert,
    })

    const status = await repo.getStatus()
    await repo.close()

    const isStuck = status.isRunning && (status.runningMinutes ?? 0) >= ALERT_THRESHOLD_MIN
    const state = await readState()
    let action = 'ok'

    if (isStuck) {
      const hoursSinceAlert = state.alertedAt
        ? (Date.now() - new Date(state.alertedAt).getTime()) / 3_600_000
        : Infinity
      if (!state.stuckNotified || hoursSinceAlert >= REMINDER_HOURS) {
        const text =
          '*Gestión Documentos - Alerta*\n' +
          `La sincronización con el contable está atascada hace ${fmtDur(status.runningMinutes ?? 0)}.\n` +
          `${status.pendingDocs} documento(s) no están pasando al sistema contable.\n\n` +
          'Entra a Configuración - Sinc. Contable y presiona "Liberar sincronización":\n' +
          ADMIN_URL
        await sendWhatsApp(text)
        await writeState({ stuckNotified: true, alertedAt: new Date().toISOString() })
        action = 'alerted'
        log.warn('Alerta enviada: sincronización atascada', {
          runningMinutes: status.runningMinutes,
          pendingDocs: status.pendingDocs,
        })
      } else {
        action = 'already_alerted'
      }
    } else {
      if (state.stuckNotified) {
        await sendWhatsApp(
          '*Gestión Documentos*\n' +
            'La sincronización con el contable se normalizó. Los documentos están pasando de nuevo.'
        )
        action = 'resolved'
        log.info('Sincronización normalizada, aviso enviado')
      }
      await writeState({ stuckNotified: false, alertedAt: null })
    }

    return NextResponse.json({ ok: true, action, status })
  } catch (error: any) {
    log.error('Error en chequeo de sincronización', error)
    return NextResponse.json({ error: error.message || 'Error en chequeo' }, { status: 500 })
  }
}
