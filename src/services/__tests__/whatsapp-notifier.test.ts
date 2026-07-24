import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock logger
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

// Mock prisma
vi.mock('@/lib/prisma', () => ({
  prisma: {
    notificationSettings: {
      findUnique: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
  },
}))

import { formatPhoneNumber, WhatsAppNotifier } from '../whatsapp-notifier'
import { prisma } from '@/lib/prisma'

const mockPrisma = vi.mocked(prisma, { deep: true })

// ─── formatPhoneNumber ──────────────────────────────────────────────────────

describe('formatPhoneNumber', () => {
  it('normaliza 9 dígitos peruano a 51XXXXXXXXX', () => {
    expect(formatPhoneNumber('987654321')).toBe('51987654321')
  })

  it('acepta número con código de país 51', () => {
    expect(formatPhoneNumber('51987654321')).toBe('51987654321')
  })

  it('elimina prefijo +', () => {
    expect(formatPhoneNumber('+51987654321')).toBe('51987654321')
  })

  it('elimina espacios', () => {
    expect(formatPhoneNumber('987 654 321')).toBe('51987654321')
  })

  it('elimina guiones', () => {
    expect(formatPhoneNumber('987-654-321')).toBe('51987654321')
  })

  it('elimina paréntesis', () => {
    expect(formatPhoneNumber('(51) 987654321')).toBe('51987654321')
  })

  it('maneja prefijo 051', () => {
    expect(formatPhoneNumber('051987654321')).toBe('51987654321')
  })

  it('retorna null para número inválido', () => {
    expect(formatPhoneNumber('12345')).toBeNull()
  })

  it('retorna null para número corto', () => {
    expect(formatPhoneNumber('98765')).toBeNull()
  })

  it('maneja + con espacios', () => {
    expect(formatPhoneNumber('+51 987 654 321')).toBe('51987654321')
  })
})

// ─── WhatsAppNotifier ──────────────────────────────────────────────────────

describe('WhatsAppNotifier', () => {
  let notifier: WhatsAppNotifier
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    notifier = new WhatsAppNotifier()
    fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    // Configurar env vars por defecto
    process.env.EVOLUTION_API_URL = 'http://localhost:8080'
    process.env.EVOLUTION_API_KEY = 'test-api-key'
    process.env.EVOLUTION_INSTANCE_NAME = 'test-instance'
    delete process.env.WHATSAPP_NOTIFICATIONS_ENABLED
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete process.env.EVOLUTION_API_URL
    delete process.env.EVOLUTION_API_KEY
    delete process.env.EVOLUTION_INSTANCE_NAME
    delete process.env.WHATSAPP_NOTIFICATIONS_ENABLED
  })

  // ─── loadConfig ─────────────────────────────────────────────────────

  describe('loadConfig', () => {
    it('retorna false si faltan env vars', async () => {
      delete process.env.EVOLUTION_API_URL
      expect(await notifier.loadConfig()).toBe(false)
    })

    it('retorna false si WHATSAPP_NOTIFICATIONS_ENABLED=false', async () => {
      process.env.WHATSAPP_NOTIFICATIONS_ENABLED = 'false'
      expect(await notifier.loadConfig()).toBe(false)
    })

    it('retorna true con config completa', async () => {
      expect(await notifier.loadConfig()).toBe(true)
    })

    it('retorna true cuando WHATSAPP_NOTIFICATIONS_ENABLED=true', async () => {
      process.env.WHATSAPP_NOTIFICATIONS_ENABLED = 'true'
      expect(await notifier.loadConfig()).toBe(true)
    })
  })

  // ─── sendText ─────────────────────────────────────────────────────

  describe('sendText', () => {
    it('envía mensaje con formato correcto', async () => {
      await notifier.loadConfig()
      await notifier.sendText('987654321', 'Hola mundo')

      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:8080/message/sendText/test-instance',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            apikey: 'test-api-key',
          }),
          body: JSON.stringify({ number: '51987654321', text: 'Hola mundo' }),
        })
      )
    })

    it('retorna false sin config', async () => {
      const result = await notifier.sendText('987654321', 'test')
      expect(result).toBe(false)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('retorna false con teléfono inválido', async () => {
      await notifier.loadConfig()
      const result = await notifier.sendText('123', 'test')
      expect(result).toBe(false)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('retorna false si fetch falla', async () => {
      await notifier.loadConfig()
      fetchSpy.mockResolvedValueOnce({ ok: false, status: 500, text: () => Promise.resolve('error') })
      const result = await notifier.sendText('987654321', 'test')
      expect(result).toBe(false)
    })

    it('captura errores de red sin propagar', async () => {
      await notifier.loadConfig()
      fetchSpy.mockRejectedValueOnce(new Error('Network error'))
      const result = await notifier.sendText('987654321', 'test')
      expect(result).toBe(false)
    })
  })

  // ─── getApproverPhones ────────────────────────────────────────────

  describe('getApproverPhones', () => {
    it('retorna teléfonos de aprobadores', async () => {
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
        { id: 'u2', phone: '912345678', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)

      const phones = await notifier.getApproverPhones()
      expect(phones).toEqual([
        { phone: '987654321', userId: 'u1' },
        { phone: '912345678', userId: 'u2' },
      ])
    })

    it('filtra aprobadores sin teléfono', async () => {
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
        { id: 'u2', phone: null, notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)

      const phones = await notifier.getApproverPhones()
      expect(phones).toEqual([{ phone: '987654321', userId: 'u1' }])
    })

    it('retorna array vacío si hay error', async () => {
      mockPrisma.user.findMany.mockRejectedValueOnce(new Error('DB error'))
      const phones = await notifier.getApproverPhones()
      expect(phones).toEqual([])
    })
  })

  // ─── notifyNewPlanilla ────────────────────────────────────────────

  describe('notifyNewPlanilla', () => {
    const planillaData = {
      nroPlanilla: '2026-045',
      userName: 'Juan Pérez',
      totalAmount: 38.5,
      gastoCount: 3,
    }

    it('envía a múltiples aprobadores', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnNewPlanilla: true,
      } as any)
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
        { id: 'u2', phone: '912345678', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)

      await notifier.notifyNewPlanilla(planillaData)

      expect(fetchSpy).toHaveBeenCalledTimes(2)
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('no envía si notificaciones deshabilitadas', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: false,
      } as any)

      await notifier.notifyNewPlanilla(planillaData)
      expect(fetchSpy).not.toHaveBeenCalled()
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('no envía si no hay aprobadores con teléfono', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnNewPlanilla: true,
      } as any)
      mockPrisma.user.findMany.mockResolvedValueOnce([])

      await notifier.notifyNewPlanilla(planillaData)
      expect(fetchSpy).not.toHaveBeenCalled()
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('no propaga errores de API', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnNewPlanilla: true,
      } as any)
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)
      fetchSpy.mockRejectedValueOnce(new Error('API down'))

      // No debe lanzar
      await expect(notifier.notifyNewPlanilla(planillaData)).resolves.toBeUndefined()
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('incluye datos correctos en el mensaje', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnNewPlanilla: true,
      } as any)
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)

      await notifier.notifyNewPlanilla(planillaData)

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('2026-045')
      expect(body.text).toContain('Juan Pérez')
      expect(body.text).toContain('S/ 38.50')
      expect(body.text).toContain('3 movimiento(s)')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  // ─── notifyPlanillaApproved ───────────────────────────────────────

  describe('notifyPlanillaApproved', () => {
    it('envía al teléfono del usuario', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnApproval: true,
      } as any)

      await notifier.notifyPlanillaApproved(
        { nroPlanilla: '2026-045', userName: 'Juan Pérez', userPhone: '987654321', totalAmount: 38.5, gastoCount: 3 },
        'Amanda Arroyo'
      )

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Aprobada')
      expect(body.text).toContain('Amanda Arroyo')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('no envía si usuario sin teléfono', async () => {
      await notifier.notifyPlanillaApproved(
        { nroPlanilla: '2026-045', userName: 'Juan', totalAmount: 38.5, gastoCount: 3 },
        'Admin'
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('usa primer nombre del usuario', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnApproval: true,
      } as any)

      await notifier.notifyPlanillaApproved(
        {
          nroPlanilla: '2026-045',
          userName: 'Juan Pérez García',
          userPhone: '987654321',
          totalAmount: 38.5,
          gastoCount: 3,
        },
        'Admin'
      )

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Hola Juan')
      expect(body.text).not.toContain('Hola Juan Pérez')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  // ─── notifyPlanillaRejected ───────────────────────────────────────

  describe('notifyPlanillaRejected', () => {
    it('incluye motivo de rechazo', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnRejection: true,
      } as any)

      await notifier.notifyPlanillaRejected(
        { nroPlanilla: '2026-045', userName: 'Juan Pérez', userPhone: '987654321', totalAmount: 38.5, gastoCount: 3 },
        'Amanda Arroyo',
        'Montos no coinciden'
      )

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Rechazada')
      expect(body.text).toContain('Montos no coinciden')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })

    it('funciona sin motivo', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnRejection: true,
      } as any)

      await notifier.notifyPlanillaRejected(
        { nroPlanilla: '2026-045', userName: 'Juan', userPhone: '987654321', totalAmount: 38.5, gastoCount: 3 },
        'Admin'
      )

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).not.toContain('Motivo')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  // ─── Gastos Reparables ────────────────────────────────────────────

  describe('notifyNewGastoReparable', () => {
    it('envía notificación con formato de gasto reparable', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnNewPlanilla: true,
      } as any)
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', phone: '987654321', notifyOnNew: null, notifyOnApproval: null, notifyOnRejection: null },
      ] as any)

      await notifier.notifyNewGastoReparable({
        nroPlanilla: 'GR-2026-010',
        userName: 'María López',
        totalAmount: 150.0,
        itemCount: 5,
      })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Gasto Reparable')
      expect(body.text).toContain('GR-2026-010')
      expect(body.text).toContain('María López')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  describe('notifyGastoReparableApproved', () => {
    it('envía notificación de aprobación', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnApproval: true,
      } as any)

      await notifier.notifyGastoReparableApproved(
        {
          nroPlanilla: 'GR-2026-010',
          userName: 'María López',
          userPhone: '912345678',
          totalAmount: 150.0,
          itemCount: 5,
        },
        'Admin'
      )

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Gasto Reparable Aprobado')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  describe('notifyGastoReparableRejected', () => {
    it('envía notificación de rechazo con motivo', async () => {
      mockPrisma.notificationSettings.findUnique.mockResolvedValue({
        enabled: true,
        notifyOnRejection: true,
      } as any)

      await notifier.notifyGastoReparableRejected(
        { nroPlanilla: 'GR-2026-010', userName: 'María', userPhone: '912345678', totalAmount: 150.0, itemCount: 5 },
        'Admin',
        'Factura vencida'
      )

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.text).toContain('Gasto Reparable Rechazado')
      expect(body.text).toContain('Factura vencida')
      mockPrisma.notificationSettings.findUnique.mockReset()
    })
  })

  // ─── testConnection ───────────────────────────────────────────────

  describe('testConnection', () => {
    it('retorna connected true cuando estado es open', async () => {
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ instance: { state: 'open' } }),
      })

      const result = await WhatsAppNotifier.testConnection()
      expect(result.connected).toBe(true)
      expect(result.message).toContain('conectada')
    })

    it('retorna connected false cuando estado es close', async () => {
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ instance: { state: 'close' } }),
      })

      const result = await WhatsAppNotifier.testConnection()
      expect(result.connected).toBe(false)
      expect(result.message).toContain('no conectada')
    })

    it('retorna error si faltan env vars', async () => {
      delete process.env.EVOLUTION_API_URL

      const result = await WhatsAppNotifier.testConnection()
      expect(result.connected).toBe(false)
      expect(result.message).toContain('no configurada')
    })

    it('retorna error en falla de red', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('Connection refused'))

      const result = await WhatsAppNotifier.testConnection()
      expect(result.connected).toBe(false)
      expect(result.message).toContain('Connection refused')
    })
  })
})
