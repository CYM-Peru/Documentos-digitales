/**
 * Constantes centralizadas del sistema
 * Evita valores hardcodeados dispersos en el código
 */

// ============ INFORMACIÓN DE EMPRESA ============

export const COMPANY_INFO = {
  /** Datos para planillas de movilidad */
  movilidad: {
    razonSocial: 'CALZADOS AZALEIA PERU S.A.',
    ruc: '90000000004',
  },
  /** Datos para gastos reparables */
  gastoReparable: {
    razonSocial: 'CALZADOS AZALEIA PERU S.A.',
    ruc: '20374412524',
  },
  /** Datos generales de la empresa */
  general: {
    razonSocial: 'CALZADOS AZALEIA PERU S.A.',
    ruc: '20374412524',
  },
} as const

// ============ CONFIGURACIÓN DE ARCHIVOS ============

export const FILE_CONFIG = {
  /** Directorio base para uploads */
  uploadBaseDir: process.env.UPLOAD_DIR || '/opt/invoice-system/data/uploads',
  /** Tamaño máximo de archivo (10MB) */
  maxFileSize: 10 * 1024 * 1024,
  /** Tipos MIME permitidos para imágenes */
  allowedImageTypes: [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/heic',
  ],
  /** Tipos MIME permitidos para documentos */
  allowedDocTypes: [
    'application/pdf',
    'application/xml',
    'text/xml',
  ],
} as const

// ============ TIPOS DE DOCUMENTO ============

export const DOCUMENT_TYPES = {
  '01': 'FACTURA',
  '03': 'BOLETA',
  '07': 'NOTA DE CREDITO',
  '08': 'NOTA DE DEBITO',
  '09': 'GUIA DE REMISION',
  '12': 'TICKET',
  '00': 'OTROS',
} as const

export const DOCUMENT_TYPE_CODES = {
  FACTURA: '01',
  BOLETA: '03',
  NOTA_CREDITO: '07',
  NOTA_DEBITO: '08',
  GUIA_REMISION: '09',
  TICKET: '12',
  OTROS: '00',
} as const

// ============ CONFIGURACIÓN FISCAL ============

export const TAX_CONFIG = {
  /** Tasa de IGV por defecto (Perú) */
  defaultIgvRate: 18,
  /** Moneda por defecto */
  defaultCurrency: 'PEN',
  /** Código de moneda para soles */
  currencyCodes: {
    PEN: 'PEN',
    USD: 'USD',
  },
} as const

// ============ PAGINACIÓN ============

export const PAGINATION = {
  /** Límite por defecto */
  defaultLimit: 50,
  /** Límite máximo permitido */
  maxLimit: 100,
  /** Límite para listados grandes (facturas) */
  largeListLimit: 500,
  /** Página inicial */
  defaultPage: 1,
} as const

// ============ ROLES Y PERMISOS ============

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ORG_ADMIN: 'ORG_ADMIN',
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
  VERIFICADOR: 'VERIFICADOR',
  APROBADOR: 'APROBADOR',
  SUPERVISOR: 'SUPERVISOR',
  USER_L1: 'USER_L1',
  USER_L1_TIENDAS: 'USER_L1_TIENDAS',
  USER_L2: 'USER_L2',
  USER_L3: 'USER_L3',
} as const

/** Roles que pueden ver todos los documentos de la organización */
export const ROLES_VIEW_ALL = [
  ROLES.SUPER_ADMIN,
  ROLES.ORG_ADMIN,
  ROLES.ADMIN,
  ROLES.STAFF,
  ROLES.VERIFICADOR,
  ROLES.APROBADOR,
  ROLES.SUPERVISOR,
] as const

/** Roles que pueden aprobar documentos */
export const ROLES_CAN_APPROVE = [
  ROLES.SUPER_ADMIN,
  ROLES.ORG_ADMIN,
  ROLES.STAFF,
  ROLES.VERIFICADOR,
  ROLES.APROBADOR,
] as const

/** Roles que pueden eliminar documentos */
export const ROLES_CAN_DELETE = [
  ROLES.SUPER_ADMIN,
  ROLES.STAFF,
  ROLES.ADMIN,
] as const

// ============ ESTADOS ============

export const APPROVAL_STATUS = {
  PENDING: 'PENDIENTE_APROBACION',
  APPROVED: 'APROBADA',
  REJECTED: 'RECHAZADA',
} as const

export const INVOICE_STATUS = {
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const

// ============ SQL SERVER ============

export const SQL_SERVER_CONFIG = {
  /** Puerto por defecto */
  defaultPort: 1433,
  /** Timeout de conexión (ms) */
  connectionTimeout: 30000,
  /** Timeout de request (ms) */
  requestTimeout: 30000,
} as const

// ============ RATE LIMITING ============

export const RATE_LIMITS = {
  /** Intentos de login por minuto */
  loginPerMinute: 5,
  /** Intentos de reset password por hora */
  passwordResetPerHour: 3,
  /** Uploads por minuto */
  uploadPerMinute: 30,
  /** Acciones bulk por minuto */
  bulkActionsPerMinute: 10,
} as const
