import { describe, it, expect } from 'vitest'
import {
  validateBody,
  planillaMovilidadCreateSchema,
  planillaApprovalSchema,
  asignarDestinoSchema,
  bulkActionSchema,
  gastoReparableCreateSchema,
  userCreateSchema,
  userRoleUpdateSchema,
  saldoCreateSchema,
  saldoUpdateSchema,
  passwordRecoveryRequestSchema,
  passwordResetSchema,
  smtpTestSchema,
} from '../schemas'

describe('validateBody helper', () => {
  it('retorna success con datos válidos', () => {
    const result = validateBody(userCreateSchema, {
      name: 'Test',
      email: 'test@test.com',
      password: 'SecurePass123',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.name).toBe('Test')
    }
  })

  it('retorna error con datos inválidos', () => {
    const result = validateBody(userCreateSchema, { name: '' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('email')
    }
  })
})

describe('planillaMovilidadCreateSchema', () => {
  it('acepta datos completos', () => {
    const result = planillaMovilidadCreateSchema.safeParse({
      nombresApellidos: 'Juan Perez',
      cargo: 'Vendedor',
      dni: '12345678',
      gastos: [{ motivo: 'Visita cliente', montoViaje: 10.5 }],
    })
    expect(result.success).toBe(true)
  })

  it('rechaza sin campos requeridos', () => {
    const result = planillaMovilidadCreateSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('acepta tipoOperacion RENDICION', () => {
    const result = planillaMovilidadCreateSchema.safeParse({
      nombresApellidos: 'Ana Lopez',
      cargo: 'Asistente',
      dni: '87654321',
      tipoOperacion: 'RENDICION',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza tipoOperacion inválido', () => {
    const result = planillaMovilidadCreateSchema.safeParse({
      nombresApellidos: 'Ana Lopez',
      cargo: 'Asistente',
      dni: '87654321',
      tipoOperacion: 'INVALIDO',
    })
    expect(result.success).toBe(false)
  })
})

describe('planillaApprovalSchema', () => {
  it('acepta APROBAR', () => {
    const result = planillaApprovalSchema.safeParse({ accion: 'APROBAR' })
    expect(result.success).toBe(true)
  })

  it('acepta RECHAZAR con comentarios', () => {
    const result = planillaApprovalSchema.safeParse({
      accion: 'RECHAZAR',
      comentarios: 'Falta información',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza acción inválida', () => {
    const result = planillaApprovalSchema.safeParse({ accion: 'ELIMINAR' })
    expect(result.success).toBe(false)
  })
})

describe('asignarDestinoSchema', () => {
  it('acepta RENDICION con nroRendicion', () => {
    const result = asignarDestinoSchema.safeParse({
      tipoOperacion: 'RENDICION',
      nroRendicion: 'R-001',
    })
    expect(result.success).toBe(true)
  })

  it('acepta CAJA_CHICA con nroCajaChica', () => {
    const result = asignarDestinoSchema.safeParse({
      tipoOperacion: 'CAJA_CHICA',
      nroCajaChica: 'CC-001',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza RENDICION sin nroRendicion', () => {
    const result = asignarDestinoSchema.safeParse({
      tipoOperacion: 'RENDICION',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza CAJA_CHICA sin nroCajaChica', () => {
    const result = asignarDestinoSchema.safeParse({
      tipoOperacion: 'CAJA_CHICA',
    })
    expect(result.success).toBe(false)
  })
})

describe('bulkActionSchema', () => {
  it('acepta acción válida con IDs', () => {
    const result = bulkActionSchema.safeParse({
      planillaIds: ['id1', 'id2'],
      action: 'APROBAR',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza array vacío', () => {
    const result = bulkActionSchema.safeParse({
      planillaIds: [],
      action: 'APROBAR',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza más de 100 IDs', () => {
    const ids = Array.from({ length: 101 }, (_, i) => `id-${i}`)
    const result = bulkActionSchema.safeParse({
      planillaIds: ids,
      action: 'DELETE',
    })
    expect(result.success).toBe(false)
  })
})

describe('gastoReparableCreateSchema', () => {
  it('acepta datos válidos con items', () => {
    const result = gastoReparableCreateSchema.safeParse({
      nombresApellidos: 'Carlos Ruiz',
      cargo: 'Chofer',
      dni: '11111111',
      items: [{ concepto: 'Peaje', importe: 5.0 }],
    })
    expect(result.success).toBe(true)
  })
})

describe('userCreateSchema', () => {
  it('acepta usuario válido con contraseña fuerte', () => {
    const result = userCreateSchema.safeParse({
      name: 'Admin',
      email: 'admin@test.com',
      password: 'SecretPass123',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza email inválido', () => {
    const result = userCreateSchema.safeParse({
      name: 'Admin',
      email: 'not-email',
      password: 'SecretPass123',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza contraseña corta', () => {
    const result = userCreateSchema.safeParse({
      name: 'Admin',
      email: 'admin@test.com',
      password: 'Short1',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza contraseña sin mayúscula', () => {
    const result = userCreateSchema.safeParse({
      name: 'Admin',
      email: 'admin@test.com',
      password: 'secretpass123',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza contraseña sin número', () => {
    const result = userCreateSchema.safeParse({
      name: 'Admin',
      email: 'admin@test.com',
      password: 'SecretPassword',
    })
    expect(result.success).toBe(false)
  })
})

describe('saldoCreateSchema', () => {
  it('acepta monto positivo', () => {
    const result = saldoCreateSchema.safeParse({
      userId: 'user-123',
      montoInicial: 500,
    })
    expect(result.success).toBe(true)
  })

  it('rechaza monto cero', () => {
    const result = saldoCreateSchema.safeParse({
      userId: 'user-123',
      montoInicial: 0,
    })
    expect(result.success).toBe(false)
  })

  it('rechaza monto negativo', () => {
    const result = saldoCreateSchema.safeParse({
      userId: 'user-123',
      montoInicial: -100,
    })
    expect(result.success).toBe(false)
  })
})

describe('saldoUpdateSchema', () => {
  it('acepta acción válida', () => {
    const result = saldoUpdateSchema.safeParse({
      accion: 'RECARGAR',
      monto: 200,
    })
    expect(result.success).toBe(true)
  })

  it('rechaza acción inválida', () => {
    const result = saldoUpdateSchema.safeParse({
      accion: 'DESCONTAR',
      monto: 200,
    })
    expect(result.success).toBe(false)
  })
})

describe('passwordResetSchema', () => {
  it('acepta contraseña fuerte', () => {
    const result = passwordResetSchema.safeParse({
      token: 'abc123',
      newPassword: 'MiPassword123',
    })
    expect(result.success).toBe(true)
  })

  it('rechaza contraseña sin mayúscula', () => {
    const result = passwordResetSchema.safeParse({
      token: 'abc123',
      newPassword: 'mipassword123',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza contraseña sin número', () => {
    const result = passwordResetSchema.safeParse({
      token: 'abc123',
      newPassword: 'MiPasswordFuerte',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza contraseña corta', () => {
    const result = passwordResetSchema.safeParse({
      token: 'abc123',
      newPassword: 'Short1',
    })
    expect(result.success).toBe(false)
  })
})

describe('passwordRecoveryRequestSchema', () => {
  it('acepta email válido', () => {
    const result = passwordRecoveryRequestSchema.safeParse({ email: 'test@test.com' })
    expect(result.success).toBe(true)
  })

  it('rechaza email inválido', () => {
    const result = passwordRecoveryRequestSchema.safeParse({ email: 'not-email' })
    expect(result.success).toBe(false)
  })
})

describe('smtpTestSchema', () => {
  it('acepta configuración SMTP válida', () => {
    const result = smtpTestSchema.safeParse({
      smtpHost: 'smtp.gmail.com',
      smtpUser: 'user@gmail.com',
      smtpPass: 'password123',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.smtpPort).toBe(587) // default
    }
  })

  it('rechaza sin host', () => {
    const result = smtpTestSchema.safeParse({
      smtpUser: 'user@gmail.com',
      smtpPass: 'password123',
    })
    expect(result.success).toBe(false)
  })
})
