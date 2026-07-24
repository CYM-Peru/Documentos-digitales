/**
 * SQL Server Service - Modular Repository Architecture
 *
 * This module exports all repository classes and a facade class for backward compatibility
 */

// Re-export base class and interfaces
export { SqlServerBase, MIN_YEAR_FILTER } from './base'
export type {
  SqlServerCredentials,
  InvoiceData,
  RendicionPendiente,
  CajaChicaPendiente,
  MovilidadGasto,
  MovilidadPlanillaData,
} from './base'

// Re-export all repositories
export { InvoiceRepository } from './invoice-repository'
export { RendicionRepository } from './rendicion-repository'
export type { CampoAppRendicionRow } from './rendicion-repository'
export { MovilidadRepository } from './movilidad-repository'
export { GastoReparableRepository } from './gasto-reparable-repository'
export { ErpSyncRepository } from './erp-sync-repository'
export type { ErpSyncStatus } from './erp-sync-repository'

/**
 * Facade class that maintains backward compatibility
 * Delegates to specialized repositories internally
 */
import { SqlServerBase, SqlServerCredentials, InvoiceData, MovilidadPlanillaData } from './base'
import { InvoiceRepository } from './invoice-repository'
import { RendicionRepository } from './rendicion-repository'
import { MovilidadRepository } from './movilidad-repository'
import { GastoReparableRepository } from './gasto-reparable-repository'

export class SqlServerService extends SqlServerBase {
  private invoiceRepo: InvoiceRepository
  private rendicionRepo: RendicionRepository
  private movilidadRepo: MovilidadRepository
  private gastoReparableRepo: GastoReparableRepository

  constructor(credentials: SqlServerCredentials) {
    super(credentials)

    // Initialize all repositories with the same credentials
    // They will share the same connection pool through the base class
    this.invoiceRepo = new InvoiceRepository(credentials)
    this.rendicionRepo = new RendicionRepository(credentials)
    this.movilidadRepo = new MovilidadRepository(credentials)
    this.gastoReparableRepo = new GastoReparableRepository(credentials)

    // Share the connection pool across all repositories
    this.syncConnectionPool()
  }

  /**
   * Ensures all repositories share the same connection pool
   */
  private async syncConnectionPool(): Promise<void> {
    const pool = await this.getPool()
    this.invoiceRepo.setSharedPool(pool)
    this.rendicionRepo.setSharedPool(pool)
    this.movilidadRepo.setSharedPool(pool)
    this.gastoReparableRepo.setSharedPool(pool)
  }

  /**
   * Override close: libera referencias sin destruir el pool cacheado globalmente
   */
  async close(): Promise<void> {
    // Release references without destroying the cached pool
    this.invoiceRepo.setSharedPool(undefined)
    this.rendicionRepo.setSharedPool(undefined)
    this.movilidadRepo.setSharedPool(undefined)
    this.gastoReparableRepo.setSharedPool(undefined)
    this.pool = undefined
  }

  // ============================================================================
  // INVOICE METHODS - Delegate to InvoiceRepository
  // ============================================================================

  async insertInvoice(invoice: InvoiceData): Promise<number> {
    await this.syncConnectionPool()
    return this.invoiceRepo.insertInvoice(invoice)
  }

  async insertCajaChicaInvoice(invoice: InvoiceData): Promise<number> {
    await this.syncConnectionPool()
    return this.invoiceRepo.insertCajaChicaInvoice(invoice)
  }

  async updateInvoice(invoiceId: string, updates: Partial<InvoiceData>): Promise<void> {
    await this.syncConnectionPool()
    return this.invoiceRepo.updateInvoice(invoiceId, updates)
  }

  async deleteInvoice(invoiceId: string): Promise<number> {
    await this.syncConnectionPool()
    return this.invoiceRepo.deleteInvoice(invoiceId)
  }

  async invoiceExists(invoiceId: string): Promise<boolean> {
    await this.syncConnectionPool()
    return this.invoiceRepo.invoiceExists(invoiceId)
  }

  async getStats(): Promise<any> {
    await this.syncConnectionPool()
    return this.invoiceRepo.getStats()
  }

  // ============================================================================
  // RENDICION METHODS - Delegate to RendicionRepository
  // ============================================================================

  async getRendicionesPendientes(codUserAsg?: string | null, soloAbiertas: boolean | null = true) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getRendicionesPendientes(codUserAsg, soloAbiertas)
  }

  async getCajasChicasPendientes(codUserAsg?: string | null, soloAbiertas: boolean | null = true) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getCajasChicasPendientes(codUserAsg, soloAbiertas)
  }

  async getCajasChicasByCodLocal(codLocal?: string | null, soloAbiertas: boolean | null = true) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getCajasChicasByCodLocal(codLocal, soloAbiertas)
  }

  async getCajasChicasByCodLocals(codLocals: number[], soloAbiertas: boolean = true) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getCajasChicasByCodLocals(codLocals, soloAbiertas)
  }

  async getCajaChicaByCodLocal(codLocal: string) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getCajaChicaByCodLocal(codLocal)
  }

  async getCampoAppRendiciones(params: {
    typeFilter: 'all' | 'viaticos' | 'rendicion_er'
    codUser?: string | null
    limit: number
  }) {
    await this.syncConnectionPool()
    return this.rendicionRepo.getCampoAppRendiciones(params)
  }

  // ============================================================================
  // MOVILIDAD METHODS - Delegate to MovilidadRepository
  // ============================================================================

  async insertMovilidadPlanilla(planilla: MovilidadPlanillaData): Promise<number> {
    await this.syncConnectionPool()
    return this.movilidadRepo.insertMovilidadPlanilla(planilla)
  }

  async insertMovilidadEnDocumentosIA(planilla: MovilidadPlanillaData): Promise<void> {
    await this.syncConnectionPool()
    return this.movilidadRepo.insertMovilidadEnDocumentosIA(planilla)
  }

  async getMovilidadPlanillas(username: string, limit: number = 50): Promise<any[]> {
    await this.syncConnectionPool()
    return this.movilidadRepo.getMovilidadPlanillas(username, limit)
  }

  async getMovilidadGastos(planillaId: string): Promise<any[]> {
    await this.syncConnectionPool()
    return this.movilidadRepo.getMovilidadGastos(planillaId)
  }

  async deletePlanillaMovilidad(planillaId: string, tipoOperacion?: string): Promise<boolean> {
    await this.syncConnectionPool()
    return this.movilidadRepo.deletePlanillaMovilidad(planillaId, tipoOperacion)
  }

  // ============================================================================
  // GASTO REPARABLE METHODS - Delegate to GastoReparableRepository
  // ============================================================================

  async insertGastoReparablePlanilla(data: {
    id: string
    nroPlanilla?: string
    razonSocial?: string
    ruc?: string
    periodo?: string
    fechaEmision?: Date
    nombresApellidos?: string
    cargo?: string
    dni?: string
    centroCosto?: string
    totalGeneral: number
    usuario: string
    nroRendicion?: string
    nroCajaChica?: string
    tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
    codLocal?: string
    items: Array<{
      fechaGasto?: Date
      dia?: number
      mes?: number
      anio?: number
      tipoDoc?: string
      concepto?: string
      tipoGasto?: string
      importe: number
    }>
  }): Promise<void> {
    await this.syncConnectionPool()
    return this.gastoReparableRepo.insertGastoReparablePlanilla(data)
  }

  async insertGastoReparableEnDocumentosIA(data: {
    id: string
    nroPlanilla?: string
    razonSocial?: string
    ruc?: string
    periodo?: string
    fechaEmision?: Date
    nombresApellidos?: string
    cargo?: string
    dni?: string
    centroCosto?: string
    totalGeneral: number
    usuario: string
    nroRendicion?: string
    nroCajaChica?: string
    tipoOperacion: 'RENDICION' | 'CAJA_CHICA'
    codLocal?: string
    items: Array<{
      fechaGasto?: Date
      dia?: number
      mes?: number
      anio?: number
      tipoDoc?: string
      concepto?: string
      tipoGasto?: string
      importe: number
    }>
  }): Promise<void> {
    await this.syncConnectionPool()
    return this.gastoReparableRepo.insertGastoReparableEnDocumentosIA(data)
  }

  async deleteGastoReparable(planillaId: string, tipoOperacion?: string): Promise<boolean> {
    await this.syncConnectionPool()
    return this.gastoReparableRepo.deleteGastoReparable(planillaId, tipoOperacion)
  }
}
