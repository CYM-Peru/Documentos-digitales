/**
 * SQL Server Service - Backward Compatibility Facade
 *
 * This file maintains backward compatibility with the original monolithic SqlServerService.
 * The service has been refactored into specialized repositories:
 *
 * - base.ts: Shared functionality, connection pooling, sanitization, SUNAT mapping
 * - invoice-repository.ts: Invoice CRUD operations (insertInvoice, updateInvoice, deleteInvoice, etc.)
 * - rendicion-repository.ts: Rendicion/CajaChica queries (getRendicionesPendientes, getCajasChicasPendientes, etc.)
 * - movilidad-repository.ts: Mobility operations (insertMovilidadPlanilla, getMovilidadGastos, etc.)
 * - gasto-reparable-repository.ts: Repairable expense operations (insertGastoReparablePlanilla, etc.)
 *
 * All existing imports and usage remain unchanged:
 * ```typescript
 * import { SqlServerService } from '@/services/sqlserver'
 * const service = new SqlServerService(credentials)
 * await service.insertInvoice(invoice)
 * ```
 *
 * For new code, you can also import specific repositories:
 * ```typescript
 * import { InvoiceRepository } from '@/services/sqlserver'
 * const repo = new InvoiceRepository(credentials)
 * await repo.insertInvoice(invoice)
 * ```
 */

// Re-export everything from the modular architecture
export {
  // Base class and constants
  SqlServerBase,
  MIN_YEAR_FILTER,

  // Specialized repositories
  InvoiceRepository,
  RendicionRepository,
  MovilidadRepository,
  GastoReparableRepository,
  ErpSyncRepository,

  // Facade class (maintains backward compatibility)
  SqlServerService,
} from './sqlserver/index'

// Re-export types separately for isolatedModules compatibility
export type {
  SqlServerCredentials,
  InvoiceData,
  RendicionPendiente,
  CajaChicaPendiente,
  MovilidadGasto,
  MovilidadPlanillaData,
  ErpSyncStatus,
} from './sqlserver/index'
