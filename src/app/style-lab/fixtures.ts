// Datos dummy en memoria para el Style Lab. NO tocan BD ni API.
import type { SelectOption } from '@/components/ui'

export interface DemoDoc {
  id: string
  vendor: string
  ruc: string
  serie: string
  total: number
  status: 'COMPLETED' | 'PENDING' | 'PROCESSING' | 'FAILED'
  fecha: string // ISO
  tipoDoc: string
  glosa: string
}

export const docs: DemoDoc[] = [
  {
    id: '1',
    vendor: 'Comercial San Martín S.A.C.',
    ruc: '20512345678',
    serie: 'F001-4821',
    total: 128.6,
    status: 'COMPLETED',
    fecha: '2026-05-28',
    tipoDoc: 'Factura',
    glosa: 'Útiles de oficina tienda',
  },
  {
    id: '2',
    vendor: 'Grifo Primax Surco',
    ruc: '20100128056',
    serie: 'B012-90233',
    total: 64.0,
    status: 'COMPLETED',
    fecha: '2026-05-27',
    tipoDoc: 'Boleta',
    glosa: 'Combustible movilidad',
  },
  {
    id: '3',
    vendor: 'Botica Inkafarma',
    ruc: '20331066703',
    serie: 'B045-12877',
    total: 23.5,
    status: 'PROCESSING',
    fecha: '2026-05-27',
    tipoDoc: 'Boleta',
    glosa: 'Botiquín',
  },
  {
    id: '4',
    vendor: 'Distribuidora Norte E.I.R.L.',
    ruc: '20602233114',
    serie: 'F003-1180',
    total: 412.9,
    status: 'PENDING',
    fecha: '2026-05-26',
    tipoDoc: 'Factura',
    glosa: 'Material de empaque',
  },
  {
    id: '5',
    vendor: 'Transportes Cruz del Sur',
    ruc: '20111630487',
    serie: 'F100-77310',
    total: 89.0,
    status: 'FAILED',
    fecha: '2026-05-25',
    tipoDoc: 'Factura',
    glosa: 'Encomienda',
  },
  {
    id: '6',
    vendor: 'Movistar Perú',
    ruc: '20467534026',
    serie: 'E001-553120',
    total: 79.9,
    status: 'COMPLETED',
    fecha: '2026-05-24',
    tipoDoc: 'Recibo',
    glosa: 'Servicio internet tienda',
  },
]

export const cajaChica: DemoDoc[] = docs.slice(0, 4)

export const userOptions: SelectOption[] = [
  { value: 'todos', label: 'Todos los usuarios' },
  { value: 'tsanmiguel', label: 'San Miguel Tienda', hint: 'L-12' },
  { value: 'tplaza', label: 'Plaza Norte Tienda', hint: 'L-08' },
  { value: 'tarequipa', label: 'Arequipa Tienda', hint: 'L-21' },
  { value: 'zaira', label: 'Zaira (Ecommerce)', hint: 'EC' },
]

export const cajaOptions: SelectOption[] = [
  { value: '4471', label: 'Caja Chica N° 4471', hint: 'Abierta' },
  { value: '4468', label: 'Caja Chica N° 4468', hint: 'Abierta' },
  { value: '4455', label: 'Caja Chica N° 4455', hint: 'Cerrada' },
]

export const tipoDocOptions: SelectOption[] = [
  { value: 'factura', label: 'Factura' },
  { value: 'boleta', label: 'Boleta de venta' },
  { value: 'recibo', label: 'Recibo por honorarios' },
  { value: 'dj', label: 'Declaración jurada' },
]

export const STATUS_LABEL: Record<DemoDoc['status'], string> = {
  COMPLETED: 'Completado',
  PENDING: 'Pendiente',
  PROCESSING: 'Procesando',
  FAILED: 'Error',
}

export const STATUS_CLASS: Record<DemoDoc['status'], string> = {
  COMPLETED: 'bg-success/10 text-success',
  PENDING: 'bg-warning/15 text-warning',
  PROCESSING: 'bg-info/10 text-info',
  FAILED: 'bg-danger/10 text-danger',
}

export function money(n: number) {
  return `S/ ${n.toFixed(2)}`
}

export function fechaCorta(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
