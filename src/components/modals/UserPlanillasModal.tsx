import type { Planilla } from '@/types/dashboard'
import { ClipboardList, Clock, CheckCircle2, XCircle } from '@/lib/icons'

interface UserPlanillasModalProps {
  userPlanillas: Planilla[]
  onClose: () => void
}

export default function UserPlanillasModal({ userPlanillas, onClose }: UserPlanillasModalProps) {
  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full shadow-2xl max-h-[90vh] sm:max-h-[80vh] overflow-hidden flex flex-col">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6 rounded-t-3xl">
          <h3 className="font-bold text-xl flex items-center gap-2">
            <ClipboardList className="w-5 h-5" /> Mis Planillas de Movilidad
          </h3>
          <p className="text-white/80 text-sm mt-1">Estado de tus planillas</p>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          <div className="space-y-3">
            {!userPlanillas || userPlanillas.length === 0 ? (
              <div className="text-center py-8">
                <svg
                  className="w-16 h-16 text-gray-300 mx-auto mb-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
                <p className="text-gray-500 font-medium">No tienes planillas registradas</p>
                <p className="text-gray-400 text-sm mt-2">Crea tu primera planilla de movilidad</p>
              </div>
            ) : (
              userPlanillas.map((planilla) => (
                <div
                  key={planilla.id}
                  className={`rounded-xl p-4 border-2 ${
                    planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                      ? 'bg-yellow-50 border-yellow-200'
                      : planilla.estadoAprobacion === 'APROBADA'
                        ? 'bg-green-50 border-green-200'
                        : 'bg-red-50 border-red-200'
                  }`}
                >
                  <div className="flex items-start gap-3 mb-3">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                        planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                          ? 'bg-yellow-500'
                          : planilla.estadoAprobacion === 'APROBADA'
                            ? 'bg-green-500'
                            : 'bg-red-500'
                      }`}
                    >
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' ? (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        ) : planilla.estadoAprobacion === 'APROBADA' ? (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        ) : (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        )}
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`font-bold text-sm ${
                          planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                            ? 'text-yellow-900'
                            : planilla.estadoAprobacion === 'APROBADA'
                              ? 'text-green-900'
                              : 'text-red-900'
                        }`}
                      >
                        {planilla.nombresApellidos}
                      </p>
                      <p
                        className={`text-xs ${
                          planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                            ? 'text-yellow-700'
                            : planilla.estadoAprobacion === 'APROBADA'
                              ? 'text-green-700'
                              : 'text-red-700'
                        }`}
                      >
                        {planilla.fechaEmision
                          ? new Date(planilla.fechaEmision).toLocaleDateString('es-PE', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : new Date(planilla.createdAt).toLocaleDateString('es-PE', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-bold text-sm ${
                          planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                            ? 'text-yellow-900'
                            : planilla.estadoAprobacion === 'APROBADA'
                              ? 'text-green-900'
                              : 'text-red-900'
                        }`}
                      >
                        S/ {Number(planilla.totalGeneral || 0).toFixed(2)}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`text-xs px-3 py-1.5 rounded-lg font-medium inline-block ${
                      planilla.estadoAprobacion === 'PENDIENTE_APROBACION'
                        ? 'bg-yellow-100 text-yellow-800'
                        : planilla.estadoAprobacion === 'APROBADA'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {planilla.estadoAprobacion === 'PENDIENTE_APROBACION' ? (
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 inline" /> Pendiente de aprobación
                      </span>
                    ) : planilla.estadoAprobacion === 'APROBADA' ? (
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 inline" /> Aprobada
                        {planilla.aprobadoPor?.name ? ` por ${planilla.aprobadoPor.name}` : ''}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <XCircle className="w-3 h-3 inline" /> Rechazada
                      </span>
                    )}
                  </div>

                  {planilla.comentariosAprobacion && (
                    <div
                      className={`mt-3 p-2 rounded-lg text-xs ${
                        planilla.estadoAprobacion === 'APROBADA'
                          ? 'bg-green-100/50 text-green-800'
                          : 'bg-red-100/50 text-red-800'
                      }`}
                    >
                      <p className="font-semibold mb-1">Comentarios:</p>
                      <p>{planilla.comentariosAprobacion}</p>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-6 border-t border-gray-200">
          <button
            onClick={onClose}
            className="w-full py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
