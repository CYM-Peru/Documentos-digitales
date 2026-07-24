/**
 * Segregación de visibilidad por SEDE (Arica / Chilca / tiendas).
 *
 * Modelo:
 *  - Roles de DIRECCIÓN/HQ ven toda la organización (con pestañas por sede): VIEW_ALL_ROLES.
 *  - APROBADOR pasa a estar ACOTADO por sede: ve su sede + las sedes de solo-lectura
 *    (`user.viewSedeIds`), y solo APRUEBA en su propia sede.
 *  - El resto (USER_L1/L2/L3, tiendas) sigue viendo solo lo suyo ('own'), sin cambios.
 *
 * Ej. real:
 *  - Amanda/Nathalia: sede Arica (aprueban Arica) + viewSedeIds=[Chilca] → ven Chilca solo-lectura.
 *  - Renzo Valdivia / Jorge Robles: sede Chilca, sin extra → ven y aprueban SOLO Chilca (no Arica).
 *  - Josemaria Achuy: sede Arica, sin extra → solo Arica.
 *  - Christian (SUPER_ADMIN): todo, en pestañas, aprueba en cualquier sede.
 */
import { prisma } from './prisma'

/**
 * Roles de DIRECCIÓN/HQ: ven y aprueban en TODA la organización (con pestañas por sede).
 * APROBADOR ya NO está aquí — pasa a estar acotado por sede.
 * (Antes `ROLES_VIEW_ALL` de constants.ts incluía APROBADOR; aquí lo sacamos a propósito.)
 */
export const VIEW_ALL_ROLES = [
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'ADMIN',
  'STAFF',
  'VERIFICADOR',
  'SUPERVISOR',
  'SUPERVISOR_TIENDAS',
]
/** Roles cuya visibilidad/aprobación se acota a su sede + sedes de solo-lectura. */
export const SEDE_SCOPED_ROLES = ['APROBADOR']

export type ViewMode = 'all' | 'sede' | 'own'

export interface SedeScope {
  userId: string
  role: string
  viewMode: ViewMode
  sedeId: string | null
  /** Sedes que puede VER (sede propia + adicionales). Relevante solo cuando viewMode==='sede'. */
  viewSedeIds: string[]
  approveAll: boolean
  /** Sedes donde puede APROBAR. Relevante solo cuando !approveAll. */
  approveSedeIds: string[]
}

/**
 * Resuelve el scope efectivo del usuario (consulta sedeId + viewSedeIds frescos de BD
 * para roles acotados, de modo que un cambio de sede/permiso aplique sin re-login).
 */
export async function resolveSedeScope(user: { id: string; role: string }): Promise<SedeScope> {
  const viewAll = VIEW_ALL_ROLES.includes(user.role)
  const viewMode: ViewMode = viewAll ? 'all' : SEDE_SCOPED_ROLES.includes(user.role) ? 'sede' : 'own'

  let sedeId: string | null = null
  let extra: string[] = []
  if (!viewAll) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { sedeId: true, viewSedeIds: true },
    })
    sedeId = dbUser?.sedeId ?? null
    extra = dbUser?.viewSedeIds ?? []
  }

  // HQ aprueba en todo; APROBADOR solo en su sede; base no aprueba (lo bloquea el gate de rol igual).
  const approveAll = viewMode === 'all'
  const viewSedeIds = sedeId ? Array.from(new Set([sedeId, ...extra])) : Array.from(new Set(extra))
  const approveSedeIds = viewMode === 'sede' && sedeId ? [sedeId] : []

  return { userId: user.id, role: user.role, viewMode, sedeId, viewSedeIds, approveAll, approveSedeIds }
}

/**
 * Fragmento `where` de Prisma para listar documentos según el scope.
 * Los documentos (Invoice / MovilidadPlanilla / GastoReparablePlanilla) se asocian a una sede
 * a través de su CREADOR (`relation` → `sede`). `ownField` es el FK al creador (para modo 'own').
 *
 * `requestedSedeId` (pestaña activa) SIEMPRE se intersecta con lo permitido — nunca se confía
 * en el cliente para ampliar el alcance.
 */
export function sedeWhereFragment(
  scope: SedeScope,
  opts?: { requestedSedeId?: string | null; relation?: string; ownField?: string }
): Record<string, unknown> {
  const relation = opts?.relation ?? 'user'
  const ownField = opts?.ownField ?? 'userId'
  const requested = opts?.requestedSedeId || null

  if (scope.viewMode === 'all') {
    return requested ? { [relation]: { sedeId: requested } } : {}
  }

  if (scope.viewMode === 'own') {
    // 'own' no tiene noción de sede: si piden otra sede, no devolver nada ajeno.
    return { [ownField]: scope.userId }
  }

  // 'sede': su sede propia + sedes de solo-lectura, intersectado con la pestaña pedida.
  let allowed = scope.viewSedeIds
  if (requested) allowed = allowed.filter((id) => id === requested)
  if (allowed.length === 0) return { [ownField]: '__none__' } // nada visible
  return { [relation]: { sedeId: { in: allowed } } }
}

/** ¿Puede aprobar/actuar sobre un documento cuya sede (del creador) es `docSedeId`? */
export function canApproveSede(scope: SedeScope, docSedeId: string | null | undefined): boolean {
  if (scope.approveAll) return true
  if (!docSedeId) return false
  return scope.approveSedeIds.includes(docSedeId)
}
