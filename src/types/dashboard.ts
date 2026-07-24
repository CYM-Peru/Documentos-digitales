export interface Invoice {
  id: string
  imageUrl: string
  thumbnailUrl?: string
  vendorName?: string
  invoiceNumber?: string
  totalAmount?: number
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  createdAt: string
  currency?: string
  // Campos específicos SUNAT
  documentType?: string
  documentTypeCode?: string
  rucEmisor?: string
  razonSocialEmisor?: string
  domicilioFiscalEmisor?: string
  rucReceptor?: string
  dniReceptor?: string
  razonSocialReceptor?: string
  serieNumero?: string
  subtotal?: number
  igvTasa?: number
  igvMonto?: number
  taxAmount?: number
  invoiceDate?: string
  ocrData?: any
  // Verificación SUNAT
  sunatVerified?: boolean
  sunatEstadoCp?: string
  sunatEstadoRuc?: string
  sunatObservaciones?: string[]
  sunatVerifiedAt?: string
  // Detección de duplicados
  isDuplicate?: boolean
  duplicateOfId?: string
  duplicateDetectionMethod?: string
  qrCode?: string
  // Tipo de operación
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  nroRendicion?: string | null
  // Nota de Crédito (NDC)
  isCreditNote?: boolean
  appliesToInvoiceId?: string | null
  // Campos adicionales OCR y edición
  anotacionManuscrita?: string
  conceptoGasto?: string
  glosaEditada?: string
  resumenItems?: string
  observacion?: string
  imageRotation?: number
  // Usuario que creó la factura
  user?: {
    name?: string
    email?: string
  }
}

export interface Rendicion {
  CodUserAsg: string
  CodEstado: string
  NroRend: number
  CodLocal?: string
  NroCajaChica?: number
  DesEmpresa?: string
}

export interface CajaChica {
  CodUserAsg: string
  CodEstado: string
  NroRend: number
  CodLocal?: string
  DesEmpresa?: string
}

export interface Planilla {
  id: string
  nroPlanilla?: string | null
  nombresApellidos?: string | null
  estadoAprobacion?: 'PENDIENTE_APROBACION' | 'APROBADA' | 'RECHAZADA' | null
  cargo?: string | null
  dni?: string | null
  centroCosto?: string | null
  razonSocial?: string | null
  ruc?: string | null
  periodo?: string | null
  fechaEmision?: string | Date | null
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  nroRendicion?: string | null
  nroCajaChica?: string | null
  totalViaje?: number | null
  totalDia?: number | null
  totalGeneral?: number | null
  aplicadaEn?: string | null
  comentarios?: string | null
  createdAt: string
  updatedAt?: string
  userId?: string
  imageUrl?: string
  comentariosAprobacion?: string | null
  aprobadoPor?: {
    name?: string | null
  }
  user?: {
    id?: string
    name?: string | null
    email?: string
  }
}

export interface GastoReparable {
  id: string
  nroPlanilla?: string | null
  nombresApellidos?: string | null
  estadoAprobacion?: 'PENDIENTE_APROBACION' | 'APROBADA' | 'RECHAZADA' | null
  cargo?: string | null
  dni?: string | null
  centroCosto?: string | null
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA' | 'PLANILLA_MOVILIDAD' | 'GASTO_REPARABLE' | null
  nroRendicion?: string | null
  nroCajaChica?: string | null
  totalGeneral?: number | null
  aplicadaEn?: string | null
  comentarios?: string | null
  createdAt: string
  updatedAt?: string
  userId?: string
  imageUrl?: string
  fechaEmision?: string | Date | null
  items?: any[]
  user?: {
    id?: string
    name?: string | null
    email?: string
  }
}

export interface Saldo {
  id: string
  nombreTienda?: string | null
  codLocal?: string | null
  montoAsignado?: number
  saldoActual?: number
  nroCajaChica?: number | null
  totalAprobado?: number
  userId?: string
  createdAt?: string
  updatedAt?: string
  ultimaActualizacion?: Date | string | null
  user?: {
    id?: string
    name?: string | null
    email?: string
    sede?: {
      nombre?: string
      codLocal?: string
    }
  }
}

export interface SaldoMovimiento {
  id: string
  saldoId: string
  tipo: 'ASIGNACION_INICIAL' | 'RECARGA' | 'DESCUENTO_PLANILLA' | 'DESCUENTO_FACTURA' | 'AJUSTE_MANUAL'
  monto: number
  saldoAnterior: number
  saldoNuevo: number
  descripcion: string | null
  createdAt: string
}

export interface SaldoWithMovimientos extends Saldo {
  movimientos: SaldoMovimiento[]
}
