import { toast } from '@/lib/toast'
import { ClipboardList, Wallet } from '@/lib/icons'

interface BulkAssignGastosModalProps {
  selectedCount: number
  assignDestinationType: '' | 'RENDICION' | 'CAJA_CHICA'
  assignRendicionNumber: string
  assignCajaChicaNumber: string
  bulkProcessingGastos: boolean
  onClose: () => void
  onSetAssignDestinationType: (type: '' | 'RENDICION' | 'CAJA_CHICA') => void
  onSetAssignRendicionNumber: (number: string) => void
  onSetAssignCajaChicaNumber: (number: string) => void
  onAssign: (type: 'RENDICION' | 'CAJA_CHICA', number: string) => void
}

export default function BulkAssignGastosModal({
  selectedCount,
  assignDestinationType,
  assignRendicionNumber,
  assignCajaChicaNumber,
  bulkProcessingGastos,
  onClose,
  onSetAssignDestinationType,
  onSetAssignRendicionNumber,
  onSetAssignCajaChicaNumber,
  onAssign,
}: BulkAssignGastosModalProps) {
  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !bulkProcessingGastos) {
          onClose()
        }
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full shadow-2xl max-h-[90vh] sm:max-h-[80vh] overflow-hidden flex flex-col">
        <div className="bg-gradient-to-r from-rose-600 to-orange-600 text-white p-6 rounded-t-3xl">
          <h3 className="font-bold text-xl">Asignar {selectedCount} Planilla(s)</h3>
          <p className="text-white/80 text-sm mt-1">Seleccione el destino para las planillas</p>
        </div>

        <div className="p-6 flex-1">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Tipo de Destino</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onSetAssignDestinationType('RENDICION')}
                  className={`p-4 rounded-xl border-2 transition-all ${
                    assignDestinationType === 'RENDICION'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <ClipboardList className="w-6 h-6 mb-1 mx-auto" />
                  <div className="font-semibold text-sm">Rendición</div>
                </button>
                <button
                  type="button"
                  onClick={() => onSetAssignDestinationType('CAJA_CHICA')}
                  className={`p-4 rounded-xl border-2 transition-all ${
                    assignDestinationType === 'CAJA_CHICA'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Wallet className="w-6 h-6 mb-1 mx-auto" />
                  <div className="font-semibold text-sm">Caja Chica</div>
                </button>
              </div>
            </div>

            {assignDestinationType && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  N° de {assignDestinationType === 'RENDICION' ? 'Rendición' : 'Caja Chica'}
                </label>
                <input
                  type="text"
                  value={assignDestinationType === 'RENDICION' ? assignRendicionNumber : assignCajaChicaNumber}
                  onChange={(e) => {
                    if (assignDestinationType === 'RENDICION') {
                      onSetAssignRendicionNumber(e.target.value)
                    } else {
                      onSetAssignCajaChicaNumber(e.target.value)
                    }
                  }}
                  placeholder={`Ej: ${assignDestinationType === 'RENDICION' ? '9765' : '123'}`}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:ring-0 transition-colors"
                />
              </div>
            )}

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <p className="text-sm text-amber-800">
                <strong>Nota:</strong> Solo se asignarán las planillas que estén aprobadas y no tengan asignación
                previa.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-gray-200 flex gap-3">
          <button
            onClick={() => {
              onClose()
              onSetAssignDestinationType('')
              onSetAssignRendicionNumber('')
              onSetAssignCajaChicaNumber('')
            }}
            disabled={bulkProcessingGastos}
            className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={() => {
              const nro = assignDestinationType === 'RENDICION' ? assignRendicionNumber : assignCajaChicaNumber
              if (!nro) {
                toast.warning('Ingrese el número de destino')
                return
              }
              onAssign(assignDestinationType as 'RENDICION' | 'CAJA_CHICA', nro)
            }}
            disabled={bulkProcessingGastos || !assignDestinationType}
            className={`flex-1 py-3 font-semibold rounded-xl transition-colors disabled:opacity-50 ${
              assignDestinationType === 'RENDICION'
                ? 'bg-indigo-500 hover:bg-indigo-600 text-white'
                : assignDestinationType === 'CAJA_CHICA'
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                  : 'bg-gray-300 text-gray-500'
            }`}
          >
            {bulkProcessingGastos ? 'Procesando...' : 'Asignar'}
          </button>
        </div>
      </div>
    </div>
  )
}
