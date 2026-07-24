'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { apiUrl, assetUrl } from '@/lib/api-url'

interface GastoItem {
  id: string
  dia?: number
  mes?: number
  anio?: number
  fechaGasto: string | null
  tipoDoc: string | null
  concepto: string | null
  tipoGasto: string | null
  importe: number
}

interface Planilla {
  id: string
  nroPlanilla: string | null
  razonSocial: string | null
  ruc: string | null
  periodo: string | null
  fechaEmision: string | null
  nombresApellidos: string
  cargo: string
  dni: string
  centroCosto: string | null
  totalGeneral: number
  estadoAprobacion: string
  aprobadoEn: string | null
  items: GastoItem[]
  aprobadoPor: {
    name: string
    email: string
  } | null
  user: {
    name: string
    email: string
  } | null
}

export default function PrintGastoReparablePage() {
  const params = useParams()
  const [planilla, setPlanilla] = useState<Planilla | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadPlanilla = async () => {
      try {
        const response = await fetch(apiUrl(`/api/gastos-reparables/${params.id}`))
        const data = await response.json()
        if (data.success) {
          setPlanilla(data.planilla)
        }
      } catch (error) {
        console.error('Error loading planilla:', error)
      } finally {
        setLoading(false)
      }
    }

    loadPlanilla()
  }, [params.id])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin h-12 w-12 border-4 border-rose-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-gray-600">Cargando planilla...</p>
        </div>
      </div>
    )
  }

  if (!planilla) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-red-600 font-bold">Planilla no encontrada</p>
        </div>
      </div>
    )
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A'
    return new Date(dateString).toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

  const getItemDate = (item: GastoItem) => {
    if (item.fechaGasto) {
      return formatDate(item.fechaGasto)
    }
    if (item.dia && item.mes && item.anio) {
      return `${String(item.dia).padStart(2, '0')}/${String(item.mes).padStart(2, '0')}/${item.anio}`
    }
    return '-'
  }

  return (
    <>
      <style jsx global>{`
        body {
          background: white !important;
          color: #000000 !important;
        }
        * {
          color: inherit !important;
        }
        @media print {
          body {
            margin: 0;
            padding: 0;
          }
          .no-print {
            display: none !important;
          }
          @page {
            size: A4;
            margin: 15mm;
          }
        }
      `}</style>

      <div className="max-w-[210mm] mx-auto bg-white p-8" style={{ backgroundColor: 'white', color: '#000000' }}>
        {/* Header */}
        <div className="mb-6 border-b-2 border-gray-800 pb-4">
          <div className="flex justify-between items-start">
            <div className="flex items-start gap-4">
              <img
                src={assetUrl('/logos/aza-logo___fd6b04ba7fbeb476c60b5e703bd653aa.svg')}
                alt="Logo Azaleia"
                className="h-16 w-auto object-contain"
                style={{ maxHeight: '64px' }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
              <div>
                <h1 className="text-2xl font-bold text-gray-900" style={{ color: '#111827' }}>
                  PLANILLA DE GASTOS REPARABLES
                </h1>
                <p className="text-sm text-gray-600 mt-1" style={{ color: '#4B5563' }}>
                  {planilla.razonSocial || 'CALZADOS AZALEIA PERU S.A.'}
                </p>
                <p className="text-sm text-gray-600" style={{ color: '#4B5563' }}>
                  RUC: {planilla.ruc || '20374412524'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold text-gray-900" style={{ color: '#111827' }}>
                N° {planilla.nroPlanilla || 'S/N'}
              </p>
              <p className="text-sm text-gray-600" style={{ color: '#4B5563' }}>
                Periodo: {planilla.periodo || 'N/A'}
              </p>
              <p className="text-sm text-gray-600" style={{ color: '#4B5563' }}>
                Fecha: {formatDate(planilla.fechaEmision)}
              </p>
            </div>
          </div>
        </div>

        {/* Datos del Trabajador */}
        <div className="mb-6 bg-gray-50 p-4 rounded-lg border border-gray-200">
          <h2 className="text-lg font-bold text-gray-900 mb-3" style={{ color: '#111827' }}>
            DATOS DEL TRABAJADOR
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-gray-600 font-semibold" style={{ color: '#4B5563' }}>
                Nombres y Apellidos:
              </p>
              <p className="text-sm text-gray-900 font-bold" style={{ color: '#111827' }}>
                {planilla.nombresApellidos}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-600 font-semibold" style={{ color: '#4B5563' }}>
                DNI:
              </p>
              <p className="text-sm text-gray-900" style={{ color: '#111827' }}>
                {planilla.dni}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-600 font-semibold" style={{ color: '#4B5563' }}>
                Cargo:
              </p>
              <p className="text-sm text-gray-900" style={{ color: '#111827' }}>
                {planilla.cargo}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-600 font-semibold" style={{ color: '#4B5563' }}>
                Centro de Costo:
              </p>
              <p className="text-sm text-gray-900" style={{ color: '#111827' }}>
                {planilla.centroCosto || 'N/A'}
              </p>
            </div>
          </div>
        </div>

        {/* Tabla de Items de Gasto */}
        <div className="mb-6">
          <h2 className="text-lg font-bold text-gray-900 mb-3" style={{ color: '#111827' }}>
            DETALLE DE GASTOS REPARABLES
          </h2>
          <table className="w-full border-collapse border border-gray-300">
            <thead>
              <tr className="bg-rose-700 text-white">
                <th className="border border-gray-300 px-2 py-2 text-left text-xs font-bold" style={{ color: 'white' }}>
                  N°
                </th>
                <th className="border border-gray-300 px-2 py-2 text-left text-xs font-bold" style={{ color: 'white' }}>
                  FECHA
                </th>
                <th className="border border-gray-300 px-2 py-2 text-left text-xs font-bold" style={{ color: 'white' }}>
                  TIPO DOC
                </th>
                <th className="border border-gray-300 px-2 py-2 text-left text-xs font-bold" style={{ color: 'white' }}>
                  CONCEPTO
                </th>
                <th className="border border-gray-300 px-2 py-2 text-left text-xs font-bold" style={{ color: 'white' }}>
                  TIPO GASTO
                </th>
                <th
                  className="border border-gray-300 px-2 py-2 text-right text-xs font-bold"
                  style={{ color: 'white' }}
                >
                  IMPORTE (S/)
                </th>
              </tr>
            </thead>
            <tbody>
              {planilla.items.map((item, idx) => (
                <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="border border-gray-300 px-2 py-2 text-xs text-center" style={{ color: '#111827' }}>
                    {idx + 1}
                  </td>
                  <td className="border border-gray-300 px-2 py-2 text-xs" style={{ color: '#111827' }}>
                    {getItemDate(item)}
                  </td>
                  <td className="border border-gray-300 px-2 py-2 text-xs" style={{ color: '#111827' }}>
                    {item.tipoDoc || '-'}
                  </td>
                  <td className="border border-gray-300 px-2 py-2 text-xs" style={{ color: '#111827' }}>
                    {item.concepto || '-'}
                  </td>
                  <td className="border border-gray-300 px-2 py-2 text-xs" style={{ color: '#111827' }}>
                    {item.tipoGasto || '-'}
                  </td>
                  <td
                    className="border border-gray-300 px-2 py-2 text-xs text-right font-semibold"
                    style={{ color: '#111827' }}
                  >
                    {Number(item.importe).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-rose-700 text-white font-bold">
                <td
                  colSpan={5}
                  className="border border-gray-300 px-3 py-2 text-right text-sm"
                  style={{ color: 'white' }}
                >
                  TOTAL ({planilla.items.length} items):
                </td>
                <td className="border border-gray-300 px-3 py-2 text-right text-sm" style={{ color: 'white' }}>
                  S/ {Number(planilla.totalGeneral).toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Aprobacion */}
        {planilla.estadoAprobacion === 'APROBADA' && (
          <div className="mb-6 bg-green-50 p-4 rounded-lg border-2 border-green-500">
            <div className="flex items-center gap-2 mb-2">
              <svg className="w-6 h-6 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              <h3 className="text-lg font-bold text-green-900" style={{ color: '#14532d' }}>
                PLANILLA APROBADA
              </h3>
            </div>
            <p className="text-sm text-green-800" style={{ color: '#166534' }}>
              <span className="font-semibold">Aprobado por:</span> {planilla.aprobadoPor?.name || 'N/A'}
            </p>
            <p className="text-sm text-green-800" style={{ color: '#166534' }}>
              <span className="font-semibold">Fecha de aprobacion:</span> {formatDate(planilla.aprobadoEn)}
            </p>
          </div>
        )}

        {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' && (
          <div className="mb-6 bg-yellow-50 p-4 rounded-lg border-2 border-yellow-500">
            <div className="flex items-center gap-2">
              <svg className="w-6 h-6 text-yellow-600" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
                  clipRule="evenodd"
                />
              </svg>
              <h3 className="text-lg font-bold text-yellow-900" style={{ color: '#713f12' }}>
                PENDIENTE DE APROBACION
              </h3>
            </div>
          </div>
        )}

        {/* Firmas */}
        <div className="mt-12 grid grid-cols-2 gap-8">
          <div>
            <div className="border-t-2 border-gray-800 pt-2">
              <p className="text-sm font-bold text-gray-900 text-center" style={{ color: '#111827' }}>
                {planilla.nombresApellidos}
              </p>
              <p className="text-xs text-gray-600 text-center" style={{ color: '#4B5563' }}>
                Firma del Trabajador
              </p>
            </div>
          </div>
          <div>
            <div className="border-t-2 border-gray-800 pt-2">
              <p className="text-sm font-bold text-gray-900 text-center" style={{ color: '#111827' }}>
                {planilla.aprobadoPor?.name || ''}
              </p>
              <p className="text-xs text-gray-600 text-center" style={{ color: '#4B5563' }}>
                Firma del Aprobador
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="mt-8 text-center text-xs text-gray-500 border-t border-gray-300 pt-4"
          style={{ color: '#6B7280' }}
        >
          <p>Documento generado electronicamente - {new Date().toLocaleString('es-PE')}</p>
        </div>

        {/* Texto Legal */}
        <div className="mt-6 text-left">
          <p className="text-[8px] text-gray-600 leading-tight" style={{ color: '#4B5563' }}>
            <span className="font-semibold">BASE LEGAL:</span> Inciso a1 del art. 37° de la Ley de Impuesto a la Renta.
          </p>
          <p className="text-[8px] text-gray-600 leading-tight" style={{ color: '#4B5563' }}>
            Inciso v del articulo 21° del Reglamento de la Ley del Impuesto a la Renta.
          </p>
        </div>

        {/* Print Button */}
        <div className="no-print mt-8 flex justify-center gap-4">
          <button
            onClick={() => window.print()}
            className="px-6 py-3 bg-rose-600 text-white rounded-lg font-semibold hover:bg-rose-700 transition-colors shadow-lg"
          >
            Imprimir
          </button>
          <button
            onClick={() => window.close()}
            className="px-6 py-3 bg-gray-600 text-white rounded-lg font-semibold hover:bg-gray-700 transition-colors shadow-lg"
          >
            Cerrar
          </button>
        </div>
      </div>
    </>
  )
}
