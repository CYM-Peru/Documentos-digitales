/**
 * Tipos TypeScript para API requests y responses
 * Reduce el uso de `any` y mejora la seguridad de tipos
 */

import { APPROVAL_STATUS, INVOICE_STATUS } from '@/lib/constants'

// ============ PAGINACIÓN ============

export interface PaginationParams {
  page?: number
  limit?: number
  offset?: number
}

export interface PaginatedResponse<T> {
  success: boolean
  data?: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
  }
}

// ============ FACTURAS ============

export interface InvoiceFilters extends PaginationParams {
  status?: keyof typeof INVOICE_STATUS
  userId?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  startDate?: string
  endDate?: string
}

export interface InvoiceUpdateRequest {
  status?: string
  invoiceNumber?: string
  invoiceDate?: string
  vendorName?: string
  rucEmisor?: string
  razonSocialEmisor?: string
  serieNumero?: string
  subtotal?: number
  igvMonto?: number
  igvTasa?: number
  totalAmount?: number
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  nroRendicion?: string
  nroCajaChica?: string
  observaciones?: string
}

export interface InvoiceResponse {
  success: boolean
  invoice?: any // Prisma Invoice type
  message?: string
  error?: string
}

// ============ PLANILLAS DE MOVILIDAD ============

export interface PlanillaMovilidadRequest {
  razonSocial?: string
  ruc?: string
  periodo?: string
  fechaEmision?: string
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  nroRendicion?: string
  nroCajaChica?: string
  totalViaje?: number
  totalDia?: number
  totalGeneral?: number
  imageUrl?: string
  gastos?: GastoMovilidadInput[]
}

export interface GastoMovilidadInput {
  fechaGasto?: string
  dia?: string
  mes?: string
  anio?: string
  motivo?: string
  origen?: string
  destino?: string
  montoViaje?: number
  montoDia?: number
}

export interface PlanillaApprovalRequest {
  action: 'aprobar' | 'rechazar'
  comentarios?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  nroRendicion?: string
  nroCajaChica?: string
}

// ============ GASTOS REPARABLES ============

export interface GastoReparableRequest {
  razonSocial?: string
  ruc?: string
  periodo?: string
  fechaEmision?: string
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  nroRendicion?: string
  nroCajaChica?: string
  totalGeneral?: number
  imageUrl?: string
  items?: GastoReparableItemInput[]
}

export interface GastoReparableItemInput {
  fechaGasto?: string
  dia?: string
  mes?: string
  anio?: string
  tipoDoc?: string
  concepto?: string
  tipoGasto?: string
  importe?: number
}

// ============ SALDOS ============

export interface SaldoUpdateRequest {
  monto: number
  tipo: 'ASIGNACION_INICIAL' | 'RECARGA' | 'AJUSTE'
  descripcion?: string
}

export interface MovimientoFilters extends PaginationParams {
  tipo?: string
  fechaDesde?: string
  fechaHasta?: string
}

// ============ USUARIOS ============

export interface UserCreateRequest {
  email: string
  name: string
  username?: string
  password?: string
  role: string
  sedeId?: string
}

export interface UserUpdateRequest {
  name?: string
  email?: string
  username?: string
  password?: string
  role?: string
  sedeId?: string
  activo?: boolean
}

// ============ API RESPONSES ============

export interface ApiSuccessResponse<T = any> {
  success: true
  data?: T
  message?: string
}

export interface ApiErrorResponse {
  success?: false
  error: string
  details?: any
}

export type ApiResponse<T = any> = ApiSuccessResponse<T> | ApiErrorResponse

// ============ SESSION ============

export interface SessionUser {
  id: string
  email: string
  name?: string
  role: string
  organizationId: string
  sedeId?: string
}

// ============ HELPERS ============

/**
 * Type guard para verificar si una respuesta es exitosa
 */
export function isSuccessResponse<T>(response: ApiResponse<T>): response is ApiSuccessResponse<T> {
  return response.success === true
}

/**
 * Type guard para verificar si una respuesta es error
 */
export function isErrorResponse(response: ApiResponse): response is ApiErrorResponse {
  return 'error' in response
}

/**
 * Extrae el mensaje de error de forma segura
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'string') {
    return error
  }
  return 'Unknown error occurred'
}
