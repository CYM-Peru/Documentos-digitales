'use client'

import { useEffect, useState } from 'react'
import {
  Mail,
  Users,
  Bell,
  Save,
  RefreshCw,
  CheckCircle2,
  Clock,
  Info,
  Settings,
  Store,
  Phone,
  NotepadText,
} from '@/lib/icons'
import { apiUrl } from '@/lib/api-url'

const DEFAULT_TEMPLATES: Record<string, string> = {
  msgNewPlanilla:
    '*Nueva Planilla de Movilidad*\nN: {nroPlanilla}\nColaborador: {userName}\nTotal: S/ {totalAmount}\nGastos: {gastoCount} movimiento(s)\n_Pendiente de aprobacion_',
  msgPlanillaApproved:
    '*Planilla Aprobada*\nHola {firstName}, tu planilla *{nroPlanilla}* por *S/ {totalAmount}* fue aprobada.\nAprobado por: {approverName}',
  msgPlanillaRejected:
    '*Planilla Rechazada*\nHola {firstName}, tu planilla *{nroPlanilla}* fue rechazada.\nRechazado por: {approverName}',
  msgNewGastoReparable:
    '*Nuevo Gasto Reparable*\nN: {nroPlanilla}\nColaborador: {userName}\nTotal: S/ {totalAmount}\nItems: {itemCount} gasto(s)\n_Pendiente de aprobacion_',
  msgGastoReparableApproved:
    '*Gasto Reparable Aprobado*\nHola {firstName}, tu gasto reparable *{nroPlanilla}* por *S/ {totalAmount}* fue aprobado.\nAprobado por: {approverName}',
  msgGastoReparableRejected:
    '*Gasto Reparable Rechazado*\nHola {firstName}, tu gasto reparable *{nroPlanilla}* fue rechazado.\nRechazado por: {approverName}',
}

const TEMPLATE_LABELS: Record<string, { title: string; description: string; placeholders: string }> = {
  msgNewPlanilla: {
    title: 'Nueva Planilla de Movilidad',
    description: 'Se envia a los aprobadores cuando un colaborador crea una planilla',
    placeholders: '{nroPlanilla}, {userName}, {totalAmount}, {gastoCount}',
  },
  msgPlanillaApproved: {
    title: 'Planilla Aprobada',
    description: 'Se envia al colaborador cuando su planilla es aprobada',
    placeholders: '{nroPlanilla}, {userName}, {firstName}, {totalAmount}, {approverName}',
  },
  msgPlanillaRejected: {
    title: 'Planilla Rechazada',
    description: 'Se envia al colaborador cuando su planilla es rechazada (el motivo se agrega automaticamente)',
    placeholders: '{nroPlanilla}, {userName}, {firstName}, {totalAmount}, {approverName}',
  },
  msgNewGastoReparable: {
    title: 'Nuevo Gasto Reparable',
    description: 'Se envia a los aprobadores cuando se crea un gasto reparable',
    placeholders: '{nroPlanilla}, {userName}, {totalAmount}, {itemCount}',
  },
  msgGastoReparableApproved: {
    title: 'Gasto Reparable Aprobado',
    description: 'Se envia al colaborador cuando su gasto reparable es aprobado',
    placeholders: '{nroPlanilla}, {userName}, {firstName}, {totalAmount}, {approverName}',
  },
  msgGastoReparableRejected: {
    title: 'Gasto Reparable Rechazado',
    description: 'Se envia al colaborador cuando su gasto reparable es rechazado (el motivo se agrega automaticamente)',
    placeholders: '{nroPlanilla}, {userName}, {firstName}, {totalAmount}, {approverName}',
  },
}

interface Sede {
  id: string
  nombre: string
  codigo: string
}

interface SedeNotifConfig {
  id?: string
  sedeId: string
  approverEmails: string
  approverPhones: string
  overrideGlobal: boolean
}

export default function NotificationsTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testingWhatsApp, setTestingWhatsApp] = useState(false)
  const [whatsAppStatus, setWhatsAppStatus] = useState<'idle' | 'connected' | 'disconnected' | 'not-configured'>('idle')
  const [testPhone, setTestPhone] = useState('')
  const [sendingTestMsg, setSendingTestMsg] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // SMTP
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState(587)
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpPass, setSmtpPass] = useState('')
  const [smtpSecure, setSmtpSecure] = useState(false)
  const [emailFrom, setEmailFrom] = useState('')

  // Destinatarios globales
  const [approverEmails, setApproverEmails] = useState('')

  // WhatsApp
  const [whatsappApiUrl, setWhatsappApiUrl] = useState('')
  const [whatsappApiKey, setWhatsappApiKey] = useState('')
  const [whatsappInstanceName, setWhatsappInstanceName] = useState('')
  const [whatsappEnabled, setWhatsappEnabled] = useState(false)

  // Plantillas
  const [templates, setTemplates] = useState<Record<string, string>>({ ...DEFAULT_TEMPLATES })

  // Tipos de notificacion
  const [notifyOnNewPlanilla, setNotifyOnNewPlanilla] = useState(true)
  const [notifyOnApproval, setNotifyOnApproval] = useState(true)
  const [notifyOnRejection, setNotifyOnRejection] = useState(true)
  const [notifyDailySummary, setNotifyDailySummary] = useState(true)

  // Hora y estado
  const [notificationTime, setNotificationTime] = useState('09:00')
  const [enabled, setEnabled] = useState(true)
  const [lastSentAt, setLastSentAt] = useState<string | null>(null)

  // Destinatarios por sede
  const [sedes, setSedes] = useState<Sede[]>([])
  const [selectedSedeId, setSelectedSedeId] = useState('')
  const [sedeConfig, setSedeConfig] = useState<SedeNotifConfig | null>(null)
  const [savingSede, setSavingSede] = useState(false)
  const [sedeConfiguredIds, setSedeConfiguredIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    loadSettings()
    loadSedes()
  }, [])

  const loadSettings = async () => {
    try {
      setLoading(true)
      const response = await fetch(apiUrl('/api/settings/notifications'))
      const data = await response.json()

      if (data.success && data.settings) {
        const s = data.settings
        setSmtpHost(s.smtpHost || '')
        setSmtpPort(s.smtpPort || 587)
        setSmtpUser(s.smtpUser || '')
        setSmtpPass(s.smtpPass || '')
        setSmtpSecure(s.smtpSecure || false)
        setEmailFrom(s.emailFrom || '')
        setApproverEmails(s.approverEmails || '')
        setWhatsappApiUrl(s.whatsappApiUrl || '')
        setWhatsappApiKey(s.whatsappApiKey || '')
        setWhatsappInstanceName(s.whatsappInstanceName || '')
        setWhatsappEnabled(s.whatsappEnabled ?? false)
        setTemplates({
          msgNewPlanilla: s.msgNewPlanilla || DEFAULT_TEMPLATES.msgNewPlanilla,
          msgPlanillaApproved: s.msgPlanillaApproved || DEFAULT_TEMPLATES.msgPlanillaApproved,
          msgPlanillaRejected: s.msgPlanillaRejected || DEFAULT_TEMPLATES.msgPlanillaRejected,
          msgNewGastoReparable: s.msgNewGastoReparable || DEFAULT_TEMPLATES.msgNewGastoReparable,
          msgGastoReparableApproved: s.msgGastoReparableApproved || DEFAULT_TEMPLATES.msgGastoReparableApproved,
          msgGastoReparableRejected: s.msgGastoReparableRejected || DEFAULT_TEMPLATES.msgGastoReparableRejected,
        })
        setNotifyOnNewPlanilla(s.notifyOnNewPlanilla ?? true)
        setNotifyOnApproval(s.notifyOnApproval ?? true)
        setNotifyOnRejection(s.notifyOnRejection ?? true)
        setNotifyDailySummary(s.notifyDailySummary ?? true)
        setNotificationTime(s.notificationTime || '09:00')
        setEnabled(s.enabled ?? true)
        setLastSentAt(s.lastSentAt || null)
      }
    } catch {
      setMessage({ type: 'error', text: 'Error al cargar la configuracion' })
    } finally {
      setLoading(false)
    }
  }

  const loadSedes = async () => {
    try {
      const response = await fetch(apiUrl('/api/sedes'))
      const data = await response.json()
      if (data.sedes) {
        setSedes(data.sedes)
      }
      // Load which sedes have configs
      const cfgRes = await fetch(apiUrl('/api/sedes/notifications'))
      const cfgData = await cfgRes.json()
      if (cfgData.configs) {
        setSedeConfiguredIds(new Set(cfgData.configs.map((c: { sedeId: string }) => c.sedeId)))
      }
    } catch {
      // Silently fail - sedes are optional
    }
  }

  const loadSedeConfig = async (sedeId: string) => {
    if (!sedeId) {
      setSedeConfig(null)
      return
    }
    try {
      const response = await fetch(apiUrl(`/api/sedes/${sedeId}/notifications`))
      const data = await response.json()
      if (data.config) {
        setSedeConfig(data.config)
      } else {
        setSedeConfig({ sedeId, approverEmails: '', approverPhones: '', overrideGlobal: false })
      }
    } catch {
      setSedeConfig({ sedeId, approverEmails: '', approverPhones: '', overrideGlobal: false })
    }
  }

  const handleSedeChange = (sedeId: string) => {
    setSelectedSedeId(sedeId)
    loadSedeConfig(sedeId)
  }

  const handleSaveSedeConfig = async () => {
    if (!sedeConfig || !selectedSedeId) return
    try {
      setSavingSede(true)
      const response = await fetch(apiUrl(`/api/sedes/${selectedSedeId}/notifications`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sedeConfig),
      })
      const data = await response.json()
      if (data.success) {
        setMessage({ type: 'success', text: `Configuracion de sede guardada` })
        setSedeConfiguredIds((prev) => new Set([...prev, selectedSedeId]))
      } else {
        setMessage({ type: 'error', text: data.error || 'Error al guardar configuracion de sede' })
      }
    } catch {
      setMessage({ type: 'error', text: 'Error al guardar configuracion de sede' })
    } finally {
      setSavingSede(false)
    }
  }

  const handleSave = async () => {
    try {
      setSaving(true)
      setMessage(null)

      const response = await fetch(apiUrl('/api/settings/notifications'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smtpHost: smtpHost || null,
          smtpPort: smtpPort || 587,
          smtpUser: smtpUser || null,
          smtpPass: smtpPass || null,
          smtpSecure,
          emailFrom: emailFrom || null,
          approverEmails: approverEmails || null,
          whatsappApiUrl: whatsappApiUrl || '',
          whatsappApiKey: whatsappApiKey || '',
          whatsappInstanceName: whatsappInstanceName || '',
          whatsappEnabled,
          ...templates,
          notifyOnNewPlanilla,
          notifyOnApproval,
          notifyOnRejection,
          notifyDailySummary,
          notificationTime,
          enabled,
        }),
      })

      const data = await response.json()

      if (data.success) {
        setMessage({ type: 'success', text: 'Configuracion guardada exitosamente' })
      } else {
        setMessage({ type: 'error', text: data.error || 'Error al guardar' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Error inesperado' })
    } finally {
      setSaving(false)
    }
  }

  const handleTestConnection = async () => {
    if (!smtpHost || !smtpUser || !smtpPass) {
      setMessage({ type: 'error', text: 'Por favor completa los campos SMTP antes de probar' })
      return
    }
    try {
      setTesting(true)
      setMessage(null)
      const response = await fetch(apiUrl('/api/settings/notifications/test'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smtpHost,
          smtpPort,
          smtpUser,
          smtpPass,
          smtpSecure,
          emailFrom: emailFrom || smtpUser,
        }),
      })
      const data = await response.json()
      if (data.success) {
        setMessage({ type: 'success', text: 'Conexion SMTP exitosa. Se envio un email de prueba.' })
      } else {
        setMessage({ type: 'error', text: data.error || 'Error al probar la conexion SMTP' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Error inesperado' })
    } finally {
      setTesting(false)
    }
  }

  const handleTestWhatsApp = async () => {
    try {
      setTestingWhatsApp(true)
      setMessage(null)
      const response = await fetch(apiUrl('/api/settings/notifications/whatsapp-test'), { method: 'POST' })
      const data = await response.json()
      if (data.success) {
        setWhatsAppStatus('connected')
        setMessage({ type: 'success', text: data.message || 'WhatsApp conectado correctamente' })
      } else {
        const msg = data.error || data.message || 'No se pudo conectar a WhatsApp'
        setWhatsAppStatus(
          msg.includes('no configurada') || msg.includes('env vars') ? 'not-configured' : 'disconnected'
        )
        setMessage({ type: 'error', text: msg })
      }
    } catch {
      setWhatsAppStatus('disconnected')
      setMessage({ type: 'error', text: 'Error al probar la conexion WhatsApp' })
    } finally {
      setTestingWhatsApp(false)
    }
  }

  const handleSendTestMessage = async () => {
    if (!testPhone.trim()) {
      setMessage({ type: 'error', text: 'Ingresa un numero de telefono' })
      return
    }
    try {
      setSendingTestMsg(true)
      setMessage(null)
      const response = await fetch(apiUrl('/api/settings/notifications/whatsapp-test'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testPhone.trim() }),
      })
      const data = await response.json()
      if (data.success) {
        setMessage({ type: 'success', text: data.message || 'Mensaje de prueba enviado' })
      } else {
        setMessage({ type: 'error', text: data.error || data.message || 'Error al enviar' })
      }
    } catch {
      setMessage({ type: 'error', text: 'Error al enviar mensaje de prueba' })
    } finally {
      setSendingTestMsg(false)
    }
  }

  const handleResetTemplate = (key: string) => {
    setTemplates((prev) => ({ ...prev, [key]: DEFAULT_TEMPLATES[key] }))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 text-sm">Cargando configuracion...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Mensaje de alerta */}
      {message && (
        <div
          className={`p-3 rounded-xl flex items-center gap-2 text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <span className="font-bold">{message.type === 'success' ? 'OK' : 'Error'}</span>
          {message.text}
        </div>
      )}

      {/* Estado y hora */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <Settings className="w-4 h-4 text-indigo-600" />
          General
        </h3>
        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg mb-3">
          <div>
            <p className="text-sm font-semibold text-gray-900">Estado de Notificaciones</p>
            <p className="text-xs text-gray-600">Activar o desactivar el envio automatico</p>
          </div>
          <button
            onClick={() => setEnabled(!enabled)}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
              enabled ? 'bg-green-600' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Hora de Envio del Resumen Diario
          </label>
          <input
            type="time"
            value={notificationTime}
            onChange={(e) => setNotificationTime(e.target.value)}
            className="w-full px-3 py-2 text-sm border-2 border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-gray-900"
          />
        </div>
        {lastSentAt && (
          <div className="mt-2 p-2 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-xs text-blue-700">
              <span className="font-semibold">Ultimo envio:</span>{' '}
              {new Date(lastSentAt).toLocaleString('es-PE', { dateStyle: 'full', timeStyle: 'short' })}
            </p>
          </div>
        )}
      </div>

      {/* SMTP */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <Mail className="w-4 h-4 text-indigo-600" />
          Servidor de Correo (SMTP)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Servidor SMTP</label>
            <input
              type="text"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.office365.com"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Puerto SMTP</label>
            <input
              type="number"
              value={smtpPort}
              onChange={(e) => setSmtpPort(parseInt(e.target.value) || 587)}
              placeholder="587"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Usuario SMTP</label>
            <input
              type="email"
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="notificaciones@empresa.com"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Contrasena SMTP</label>
            <input
              type="password"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder="********"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre del Remitente</label>
            <input
              type="text"
              value={emailFrom}
              onChange={(e) => setEmailFrom(e.target.value)}
              placeholder="Sistema Cockpit <noreply@empresa.com>"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div className="flex items-center">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={smtpSecure}
                onChange={(e) => setSmtpSecure(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-semibold text-gray-700">SSL/TLS (Puerto 465)</span>
            </label>
          </div>
        </div>
        <div className="mt-3 p-2 bg-amber-50 rounded-lg border border-amber-200">
          <p className="text-xs text-amber-800">
            <strong>Nota:</strong> Office 365: smtp.office365.com puerto 587 sin SSL. Gmail: smtp.gmail.com puerto 587
            (App Password).
          </p>
        </div>
        <button
          onClick={handleTestConnection}
          disabled={testing || !smtpHost || !smtpUser || !smtpPass}
          className="mt-3 px-4 py-2 text-xs bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white rounded-lg font-semibold transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {testing ? (
            <>
              <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
              Probando...
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3" />
              Probar Conexion SMTP
            </>
          )}
        </button>
      </div>

      {/* Destinatarios Globales */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <Users className="w-4 h-4 text-indigo-600" />
          Destinatarios Globales
        </h3>
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">Emails de Aprobadores</label>
          <textarea
            value={approverEmails}
            onChange={(e) => setApproverEmails(e.target.value)}
            placeholder="aprobador1@empresa.com, aprobador2@empresa.com"
            rows={2}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
          />
          <p className="mt-1 text-xs text-gray-600">
            Emails separados por coma. Los telefonos WhatsApp se configuran en el perfil de cada usuario.
          </p>
        </div>
      </div>

      {/* Destinatarios por Sede */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <Store className="w-4 h-4 text-indigo-600" />
          Destinatarios por Sede
        </h3>
        <p className="text-xs text-gray-600 mb-3">
          Configura destinatarios especificos para cada sede. Si no se configura, se usan los destinatarios globales.
        </p>
        <div className="mb-3">
          <select
            value={selectedSedeId}
            onChange={(e) => handleSedeChange(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
          >
            <option value="">Seleccionar sede...</option>
            {sedes.map((sede) => (
              <option key={sede.id} value={sede.id}>
                {sede.nombre} ({sede.codigo}) {sedeConfiguredIds.has(sede.id) ? ' - Configurada' : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedSedeId && sedeConfig && (
          <div className="space-y-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Mail className="w-3 h-3" />
                Emails de aprobadores para esta sede
              </label>
              <textarea
                value={sedeConfig.approverEmails}
                onChange={(e) => setSedeConfig({ ...sedeConfig, approverEmails: e.target.value })}
                placeholder="aprobador-sede@empresa.com"
                rows={2}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Phone className="w-3 h-3" />
                Telefonos WhatsApp (formato 51XXXXXXXXX)
              </label>
              <textarea
                value={sedeConfig.approverPhones}
                onChange={(e) => setSedeConfig({ ...sedeConfig, approverPhones: e.target.value })}
                placeholder="51999999999, 51888888888"
                rows={2}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sedeConfig.overrideGlobal}
                onChange={(e) => setSedeConfig({ ...sedeConfig, overrideGlobal: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-semibold text-gray-700">
                Solo enviar a destinatarios de esta sede (no combinar con globales)
              </span>
            </label>
            <button
              onClick={handleSaveSedeConfig}
              disabled={savingSede}
              className="px-4 py-2 text-xs bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-lg font-semibold transition-all shadow-md disabled:opacity-50 flex items-center gap-1.5"
            >
              {savingSede ? (
                <>
                  <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
                  Guardando...
                </>
              ) : (
                <>
                  <Save className="w-3 h-3" />
                  Guardar Config Sede
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* WhatsApp */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-green-600" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
          WhatsApp (Evolution API)
          <span
            className={`ml-auto inline-flex items-center gap-1 text-xs font-medium ${
              whatsAppStatus === 'connected'
                ? 'text-green-600'
                : whatsAppStatus === 'disconnected'
                  ? 'text-red-600'
                  : whatsAppStatus === 'not-configured'
                    ? 'text-amber-600'
                    : 'text-gray-400'
            }`}
          >
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                whatsAppStatus === 'connected'
                  ? 'bg-green-500'
                  : whatsAppStatus === 'disconnected'
                    ? 'bg-red-500'
                    : whatsAppStatus === 'not-configured'
                      ? 'bg-amber-500'
                      : 'bg-gray-300'
              }`}
            />
            {whatsAppStatus === 'connected'
              ? 'Conectado'
              : whatsAppStatus === 'disconnected'
                ? 'Desconectado'
                : whatsAppStatus === 'not-configured'
                  ? 'Sin configurar'
                  : 'Sin verificar'}
          </span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
          <div className="md:col-span-2">
            <label className="flex items-center gap-2 cursor-pointer mb-3">
              <input
                type="checkbox"
                checked={whatsappEnabled}
                onChange={(e) => setWhatsappEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
              />
              <span className="text-xs font-semibold text-gray-700">Habilitar notificaciones por WhatsApp</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">URL de Evolution API</label>
            <input
              type="url"
              value={whatsappApiUrl}
              onChange={(e) => setWhatsappApiUrl(e.target.value)}
              placeholder="https://evolution.ejemplo.com"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">API Key</label>
            <input
              type="password"
              value={whatsappApiKey}
              onChange={(e) => setWhatsappApiKey(e.target.value)}
              placeholder="********"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-gray-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre de Instancia</label>
            <input
              type="text"
              value={whatsappInstanceName}
              onChange={(e) => setWhatsappInstanceName(e.target.value)}
              placeholder="cockpit-whatsapp"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-gray-900"
            />
          </div>
        </div>
        <div className="p-2 bg-gray-50 rounded-lg border border-gray-200 mb-3">
          <p className="text-xs text-gray-600">
            Si estos campos quedan vacios, se usaran las variables de entorno del servidor (
            <code className="text-[10px] bg-gray-100 px-1 rounded">EVOLUTION_API_URL</code>,{' '}
            <code className="text-[10px] bg-gray-100 px-1 rounded">EVOLUTION_API_KEY</code>,{' '}
            <code className="text-[10px] bg-gray-100 px-1 rounded">EVOLUTION_INSTANCE_NAME</code>).
          </p>
        </div>
        <button
          onClick={handleTestWhatsApp}
          disabled={testingWhatsApp}
          className="px-4 py-2 text-xs bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white rounded-lg font-semibold transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {testingWhatsApp ? (
            <>
              <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
              Probando...
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3" />
              Probar Conexion WhatsApp
            </>
          )}
        </button>
        {/* Enviar prueba a número específico */}
        <div className="mt-3 pt-3 border-t border-gray-200">
          <p className="text-xs font-semibold text-gray-700 mb-2">Enviar mensaje de prueba a un numero</p>
          <div className="flex gap-2">
            <input
              type="tel"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="918131082"
              className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-gray-900"
            />
            <button
              onClick={handleSendTestMessage}
              disabled={sendingTestMsg || !testPhone.trim()}
              className="px-4 py-2 text-xs bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap"
            >
              {sendingTestMsg ? (
                <>
                  <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
                  Enviando...
                </>
              ) : (
                <>
                  <Phone className="w-3 h-3" />
                  Enviar Prueba
                </>
              )}
            </button>
          </div>
          <p className="text-[10px] text-gray-500 mt-1">Formato: 918131082 (9 digitos) o 51918131082</p>
        </div>
      </div>

      {/* Plantillas de Mensajes */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-1 flex items-center gap-2">
          <NotepadText className="w-4 h-4 text-indigo-600" />
          Plantillas de Mensajes WhatsApp
        </h3>
        <p className="text-[11px] text-gray-500 mb-3">
          Personaliza los mensajes. Usa placeholders para datos dinamicos. *negrita* y _cursiva_ en WhatsApp.
        </p>
        <div className="space-y-3">
          {Object.entries(TEMPLATE_LABELS).map(([key, meta]) => (
            <div key={key} className="border border-gray-200 rounded-lg p-3">
              <div className="flex items-start justify-between mb-1.5">
                <div>
                  <h4 className="font-semibold text-gray-900 text-xs">{meta.title}</h4>
                  <p className="text-[10px] text-gray-500">{meta.description}</p>
                </div>
                <button
                  onClick={() => handleResetTemplate(key)}
                  className="text-[10px] text-indigo-600 hover:text-indigo-800 font-medium whitespace-nowrap ml-3"
                >
                  <RefreshCw className="w-3 h-3 inline mr-0.5" />
                  Restaurar
                </button>
              </div>
              <textarea
                value={templates[key] || ''}
                onChange={(e) => setTemplates((prev) => ({ ...prev, [key]: e.target.value }))}
                rows={3}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent font-mono text-gray-900"
              />
              <p className="mt-1 text-[10px] text-gray-400">
                Placeholders: <code className="bg-gray-100 px-1 rounded">{meta.placeholders}</code>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Tipos de Notificacion */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
          <Bell className="w-4 h-4 text-indigo-600" />
          Tipos de Notificacion
        </h3>
        <div className="p-2 bg-indigo-50 rounded-lg border border-indigo-200 mb-3">
          <p className="text-xs text-indigo-700">Estos ajustes controlan Email y WhatsApp simultaneamente.</p>
        </div>
        <div className="space-y-2">
          {[
            {
              label: 'Nueva Planilla Creada',
              desc: 'Notificar al crear planilla o gasto reparable',
              checked: notifyOnNewPlanilla,
              set: setNotifyOnNewPlanilla,
            },
            {
              label: 'Planilla Aprobada',
              desc: 'Notificar al usuario cuando se aprueba',
              checked: notifyOnApproval,
              set: setNotifyOnApproval,
            },
            {
              label: 'Planilla Rechazada',
              desc: 'Notificar al usuario cuando se rechaza',
              checked: notifyOnRejection,
              set: setNotifyOnRejection,
            },
            {
              label: 'Resumen Diario',
              desc: 'Resumen de planillas pendientes a aprobadores',
              checked: notifyDailySummary,
              set: setNotifyDailySummary,
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer hover:bg-gray-100 transition-colors"
            >
              <div>
                <p className="font-semibold text-gray-900 text-xs">{item.label}</p>
                <p className="text-[10px] text-gray-600">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.set(e.target.checked)}
                className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Info cron */}
      <div className="bg-white/80 backdrop-blur-sm rounded-xl p-4 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-2 flex items-center gap-2">
          <Info className="w-4 h-4 text-amber-600" />
          Cron Job
        </h3>
        <p className="text-xs text-gray-600 mb-2">
          Para que las notificaciones funcionen, el cron job debe estar configurado en el servidor.
        </p>
        <div className="bg-gray-900 text-green-400 p-3 rounded-lg font-mono text-[10px] overflow-x-auto">
          <p className="mb-1"># Ejecutar cada hora</p>
          <p>
            0 * * * * cd /opt/invoice-system && POSTGRES_PASSWORD=... npx tsx scripts/send-daily-planillas-summary.ts
            &gt;&gt; /var/log/planillas-notifications.log 2&gt;&amp;1
          </p>
        </div>
      </div>

      {/* Boton Guardar */}
      <button
        onClick={handleSave}
        disabled={saving}
        className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white py-2.5 rounded-xl text-sm font-bold transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {saving ? (
          <>
            <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
            Guardando...
          </>
        ) : (
          <>
            <Save className="w-4 h-4" />
            Guardar Configuracion
          </>
        )}
      </button>
    </div>
  )
}
