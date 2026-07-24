import { z } from 'zod'

// ============ HELPERS ============

/**
 * Valida un body contra un schema Zod.
 * Retorna { success: true, data } o { success: false, error: string }
 */
export function validateBody<T>(
  schema: z.ZodSchema<T>,
  body: unknown
): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(body)
  if (result.success) {
    return { success: true, data: result.data }
  }
  const messages = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  return { success: false, error: messages }
}

// ============ PLANILLAS MOVILIDAD ============

const gastoMovilidadSchema = z.object({
  dia: z.string().optional(),
  mes: z.string().optional(),
  anio: z.string().optional(),
  fechaGasto: z.string().optional(),
  motivo: z.string().optional(),
  origen: z.string().optional(),
  destino: z.string().optional(),
  montoViaje: z.number().min(0).optional(),
  montoDia: z.number().min(0).optional(),
})

export const planillaMovilidadCreateSchema = z.object({
  nombresApellidos: z.string().trim().min(1, 'Nombres y apellidos es requerido'),
  cargo: z.string().min(1, 'Cargo es requerido'),
  dni: z.string().regex(/^\d{8}$/, 'DNI debe ser 8 dígitos numéricos'),
  razonSocial: z.string().optional(),
  ruc: z
    .string()
    .regex(/^\d{11}$/, 'RUC debe ser 11 dígitos')
    .optional(),
  periodo: z.string().optional(),
  fechaEmision: z.string().optional(),
  centroCosto: z.string().optional(),
  totalViaje: z.number().optional(),
  totalDia: z.number().optional(),
  totalGeneral: z.number().optional(),
  tipoOperacion: z.enum(['RENDICION', 'CAJA_CHICA']).optional(),
  nroRendicion: z.string().optional(),
  nroCajaChica: z.string().optional(),
  imageUrl: z.string().optional(),
  gastos: z.array(gastoMovilidadSchema).optional(),
})

export const planillaApprovalSchema = z.object({
  accion: z.enum(['APROBAR', 'RECHAZAR'], { required_error: 'Acción debe ser APROBAR o RECHAZAR' }),
  comentarios: z.string().nullish(),
  camposConError: z.array(z.string()).nullish(),
  nroCajaChica: z.string().nullish(), // Caja chica elegida por el aprobador (solo Arica)
})

export const asignarDestinoSchema = z
  .object({
    tipoOperacion: z.enum(['RENDICION', 'CAJA_CHICA'], {
      required_error: 'Tipo de operación debe ser RENDICION o CAJA_CHICA',
    }),
    nroRendicion: z.string().optional(),
    nroCajaChica: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.tipoOperacion === 'RENDICION') return !!data.nroRendicion
      if (data.tipoOperacion === 'CAJA_CHICA') return !!data.nroCajaChica
      return true
    },
    { message: 'Debe proporcionar nroRendicion o nroCajaChica según el tipo de operación' }
  )

export const bulkActionSchema = z.object({
  planillaIds: z
    .array(z.string())
    .min(1, 'Debe seleccionar al menos una planilla')
    .max(100, 'Máximo 100 planillas por operación'),
  action: z.enum(['APROBAR', 'RECHAZAR', 'DELETE'], { required_error: 'Acción es requerida' }),
  comentarios: z.string().nullish(),
})

// ============ GASTOS REPARABLES ============

const gastoReparableItemSchema = z.object({
  dia: z.string().optional(),
  mes: z.string().optional(),
  anio: z.string().optional(),
  fechaGasto: z.string().optional(),
  tipoDoc: z.string().optional(),
  concepto: z.string().optional(),
  tipoGasto: z.string().optional(),
  importe: z.number().min(0).optional(),
})

export const gastoReparableCreateSchema = z.object({
  nombresApellidos: z.string().trim().min(1, 'Nombres y apellidos es requerido'),
  cargo: z.string().min(1, 'Cargo es requerido'),
  dni: z.string().regex(/^\d{8}$/, 'DNI debe ser 8 dígitos numéricos'),
  razonSocial: z.string().optional(),
  ruc: z
    .string()
    .regex(/^\d{11}$/, 'RUC debe ser 11 dígitos')
    .optional(),
  periodo: z.string().optional(),
  fechaEmision: z.string().optional(),
  centroCosto: z.string().optional(),
  totalGeneral: z.number().optional(),
  tipoOperacion: z.enum(['RENDICION', 'CAJA_CHICA']).optional(),
  nroRendicion: z.string().optional(),
  nroCajaChica: z.string().optional(),
  imageUrl: z.string().optional(),
  items: z.array(gastoReparableItemSchema).optional(),
})

// ============ USERS ============

export const userCreateSchema = z.object({
  name: z.string().min(1, 'Nombre es requerido'),
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z
    .string()
    .min(12, 'La contraseña debe tener al menos 12 caracteres')
    .regex(/[A-Z]/, 'Debe contener al menos una mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número'),
  role: z
    .enum([
      'SUPER_ADMIN',
      'ORG_ADMIN',
      'USER_L1',
      'USER_L1_TIENDAS',
      'USER_L2',
      'USER_L3',
      'VERIFICADOR',
      'APROBADOR',
      'SUPERVISOR_TIENDAS',
      'STAFF',
    ])
    .optional(),
  username: z.string().optional(),
  sedeId: z.string().optional(),
  phone: z.string().optional(),
})

export const userRoleUpdateSchema = z.object({
  id: z.string().min(1, 'ID de usuario es requerido'),
  role: z.enum([
    'SUPER_ADMIN',
    'ORG_ADMIN',
    'USER_L1',
    'USER_L1_TIENDAS',
    'USER_L2',
    'USER_L3',
    'VERIFICADOR',
    'APROBADOR',
    'SUPERVISOR_TIENDAS',
    'STAFF',
  ]),
})

const csvUserSchema = z.object({
  nombre: z.string().min(1, 'Nombre es requerido'),
  email: z.string().trim().toLowerCase().email('Email inválido'),
  username: z.string().optional(),
  rol: z.string().optional(),
  sede: z.string().optional(),
  password: z
    .string()
    .min(12, 'La contraseña debe tener al menos 12 caracteres')
    .regex(/[A-Z]/, 'Debe contener al menos una mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número')
    .optional(),
})

export const userBulkCreateSchema = z.object({
  users: z.array(csvUserSchema).min(1, 'Debe enviar al menos un usuario'),
})

export const userBulkActionSchema = z.object({
  userIds: z.array(z.string()).min(1, 'Debe seleccionar al menos un usuario'),
  action: z.enum(['CHANGE_ROLE', 'CHANGE_SEDE', 'DELETE'], { required_error: 'Acción es requerida' }),
  role: z
    .enum([
      'SUPER_ADMIN',
      'ORG_ADMIN',
      'USER_L1',
      'USER_L1_TIENDAS',
      'USER_L2',
      'USER_L3',
      'VERIFICADOR',
      'APROBADOR',
      'SUPERVISOR_TIENDAS',
      'STAFF',
    ])
    .optional(),
  sedeId: z.string().nullable().optional(),
})

// ============ SALDOS ============

export const saldoCreateSchema = z.object({
  userId: z.string().min(1, 'ID de usuario es requerido'),
  montoInicial: z.number().positive('El monto debe ser mayor a 0'),
  nombreTienda: z.string().optional(),
  codLocal: z.string().optional(),
  descripcion: z.string().optional(),
})

export const saldoUpdateSchema = z.object({
  accion: z.enum(['ASIGNAR', 'RECARGAR', 'AJUSTAR'], {
    required_error: 'Acción debe ser ASIGNAR, RECARGAR o AJUSTAR',
  }),
  monto: z.number().refine((val) => val !== 0, 'El monto no puede ser 0'),
  descripcion: z.string().optional(),
})

// ============ AUTH ============

export const passwordRecoveryRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
})

export const passwordResetSchema = z.object({
  token: z.string().min(1, 'Token es requerido'),
  newPassword: z
    .string()
    .min(12, 'La contraseña debe tener al menos 12 caracteres')
    .regex(/[A-Z]/, 'Debe contener al menos una mayúscula')
    .regex(/[a-z]/, 'Debe contener al menos una minúscula')
    .regex(/[0-9]/, 'Debe contener al menos un número'),
})

// ============ SETTINGS ============

export const notificationSettingsSchema = z.object({
  notificationTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Formato debe ser HH:MM')
    .optional(),
  enabled: z.boolean().optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUser: z.string().optional(),
  smtpPass: z.string().optional(),
  smtpSecure: z.boolean().optional(),
  emailFrom: z.string().optional(),
  approverEmails: z.string().optional(),
  whatsappApiUrl: z.string().url('URL invalida').optional().or(z.literal('')),
  whatsappApiKey: z.string().optional(),
  whatsappInstanceName: z.string().optional(),
  whatsappEnabled: z.boolean().optional(),
  msgNewPlanilla: z.string().max(1000).optional(),
  msgPlanillaApproved: z.string().max(1000).optional(),
  msgPlanillaRejected: z.string().max(1000).optional(),
  msgNewGastoReparable: z.string().max(1000).optional(),
  msgGastoReparableApproved: z.string().max(1000).optional(),
  msgGastoReparableRejected: z.string().max(1000).optional(),
  notifyOnNewPlanilla: z.boolean().optional(),
  notifyOnApproval: z.boolean().optional(),
  notifyOnRejection: z.boolean().optional(),
  notifyDailySummary: z.boolean().optional(),
})

// ============ SEDE NOTIFICATIONS ============

export const sedeNotificationConfigSchema = z.object({
  approverEmails: z.string().max(500).optional().nullable(),
  approverPhones: z.string().max(500).optional().nullable(),
  overrideGlobal: z.boolean().optional().default(false),
})

export const smtpTestSchema = z.object({
  smtpHost: z.string().min(1, 'Host SMTP es requerido'),
  smtpPort: z.number().int().min(1).max(65535).optional().default(587),
  smtpUser: z.string().min(1, 'Usuario SMTP es requerido'),
  smtpPass: z.string().min(1, 'Contraseña SMTP es requerida'),
  smtpSecure: z.boolean().optional(),
  emailFrom: z.string().optional(),
})

// ============ INVOICES ============

export const invoiceUpdateSchema = z.object({
  observacion: z.string().trim().max(500).optional(),
  conceptoGasto: z.string().trim().max(200).optional(),
  glosaEditada: z.string().trim().max(500).optional(),
  tipoOperacion: z.enum(['RENDICION', 'CAJA_CHICA']).optional(),
  nroRendicion: z.string().trim().optional().nullable(),
  codLocal: z.string().optional().nullable(),
  imageRotation: z.number().int().min(0).max(360).optional(),
  rucEmisor: z
    .string()
    .regex(/^\d{11}$/)
    .optional()
    .nullable(),
  razonSocialEmisor: z.string().trim().max(300).optional().nullable(),
  serieNumero: z.string().trim().max(50).optional().nullable(),
  invoiceDate: z.string().optional().nullable(),
  documentType: z.string().max(100).optional().nullable(),
  documentTypeCode: z.string().max(10).optional().nullable(),
  subtotal: z.number().min(0).max(9999999.99).optional().nullable(),
  igvMonto: z.number().min(0).max(9999999.99).optional().nullable(),
  igvTasa: z.number().min(0).max(100).optional().nullable(),
  totalAmount: z.number().min(0).max(9999999.99).optional().nullable(),
  currency: z.enum(['PEN', 'USD']).optional(),
  rucReceptor: z.string().optional().nullable(),
  dniReceptor: z.string().optional().nullable(),
  razonSocialReceptor: z.string().trim().max(300).optional().nullable(),
  domicilioFiscalEmisor: z.string().trim().max(500).optional().nullable(),
  anotacionManuscrita: z.string().trim().max(1000).optional().nullable(),
  resumenItems: z.string().trim().max(2000).optional().nullable(),
})
