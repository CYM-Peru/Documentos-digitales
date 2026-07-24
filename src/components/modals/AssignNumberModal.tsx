import { Invoice, Rendicion } from '@/types/dashboard'
import { ClipboardList, Lightbulb, CheckCircle2 } from '@/lib/icons'

interface AssignNumberModalProps {
  invoiceToAssign: Invoice
  newNumber: string
  assigningNumber: boolean
  rendiciones: Rendicion[]
  documentTypeName: string
  onClose: () => void
  onSetNewNumber: (number: string) => void
  onAssign: () => void
}

export default function AssignNumberModal({
  invoiceToAssign,
  newNumber,
  assigningNumber,
  rendiciones,
  documentTypeName,
  onClose,
  onSetNewNumber,
  onAssign,
}: AssignNumberModalProps) {
  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full shadow-2xl">
        <div className="bg-gradient-to-r from-orange-600 to-red-600 text-white p-6 rounded-t-3xl">
          <h3 className="font-bold text-xl flex items-center gap-2">
            <ClipboardList className="w-5 h-5" /> Asignar Número
          </h3>
          <p className="text-white/80 text-sm mt-1">
            {invoiceToAssign.tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
          </p>
        </div>
        <div className="p-6">
          <div className="mb-4 p-4 bg-gray-50 rounded-lg">
            <p className="text-sm text-gray-600 mb-1">{documentTypeName}:</p>
            <p className="font-bold text-gray-900">{invoiceToAssign.vendorName || 'N/A'}</p>
            <p className="text-sm text-gray-600 mt-2">Serie/Número:</p>
            <p className="font-mono text-gray-900">
              {invoiceToAssign.serieNumero || invoiceToAssign.invoiceNumber || 'N/A'}
            </p>
            <p className="text-sm text-gray-600 mt-2">Monto:</p>
            <p className="font-bold text-lg text-gray-900">
              S/ {invoiceToAssign.totalAmount != null ? Number(invoiceToAssign.totalAmount).toFixed(2) : '0.00'}
            </p>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-bold text-gray-700 mb-2">
              Número de {invoiceToAssign.tipoOperacion === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
            </label>
            <select
              value={newNumber}
              onChange={(e) => onSetNewNumber(e.target.value)}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-orange-500 text-gray-900 bg-white"
              autoFocus
            >
              <option value="">Seleccionar...</option>
              {invoiceToAssign.tipoOperacion === 'RENDICION'
                ? rendiciones.map((rend) => (
                    <option key={rend.NroRend} value={rend.NroRend}>
                      {rend.CodEstado === '00' ? 'Abierta' : 'Cerrada'} - Rendición #{rend.NroRend}
                      {rend.CodUserAsg ? ` (${rend.CodUserAsg})` : ''}
                    </option>
                  ))
                : rendiciones.map((caja) => (
                    <option key={caja.NroRend} value={caja.NroRend}>
                      {caja.CodEstado === '00' ? 'Abierta' : 'Cerrada'} - {caja.CodLocal || '-'} - {caja.NroRend} -{' '}
                      {caja.DesEmpresa || 'Sin empresa'}
                    </option>
                  ))}
            </select>
            <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
              <Lightbulb className="w-3 h-3 inline" /> Este número se asignará a la factura y se enviará a SQL Server
            </p>
          </div>

          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={onAssign}
              disabled={!newNumber || assigningNumber}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-orange-600 to-red-600 text-white rounded-xl font-semibold hover:from-orange-700 hover:to-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg"
            >
              {assigningNumber ? (
                'Asignando...'
              ) : (
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> Asignar
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
