import sql from 'mssql'
import { SqlServerBase, RendicionPendiente, CajaChicaPendiente, MIN_YEAR_FILTER } from './base'
import { createLogger } from '@/lib/logger'

const log = createLogger('RendicionRepository')

/** Fila cruda de CntCtaRendicionDeCuentas para el listado de la app de Campo (viáticos / ER). */
export interface CampoAppRendicionRow {
  NroRend: number
  FchReg: string
  FchRend: string
  CodUserAsg: string
  CodEstado: string
  CodRend: string
  DesRend: string
  ImpMndOtro: number
  FchInicioViaje: string | null
  FchFinalViaje: string | null
}

/**
 * Repository for Rendicion and CajaChica query operations
 * Handles CntCtaRendicionDeCuentas and CntCtaCajaChica tables
 */
export class RendicionRepository extends SqlServerBase {
  /**
   * Helper method to build filtered query for rendiciones/cajas chicas
   * Eliminates duplication between getRendicionesPendientes, getCajasChicasPendientes, getCajasChicasByCodLocal
   */
  private buildFilteredQuery(params: {
    tableName: string
    selectFields: string
    filterField?: 'CodUserAsg' | 'CodLocal'
    filterValue?: string | number | null
    soloAbiertas?: boolean | null
    joinClause?: string
  }): { query: string; inputs: Map<string, any> } {
    const { tableName, selectFields, filterField, filterValue, soloAbiertas, joinClause } = params
    const inputs = new Map<string, any>()

    // Estado filter
    let estadoFilter = ''
    if (soloAbiertas !== null && soloAbiertas !== undefined) {
      const tableAlias = joinClause ? 'a.' : ''
      estadoFilter = soloAbiertas ? `AND ${tableAlias}CodEstado = '00'` : `AND ${tableAlias}CodEstado = '01'`
    }

    // User/CodLocal filter — Seguridad 2026-05-27: whitelist de filterField.
    // Antes el nombre del campo se interpolaba crudo en SQL → si algún caller
    // futuro pasara input de usuario como filterField sería SQLi. Ahora solo
    // se aceptan los 2 nombres conocidos del flujo legítimo.
    const ALLOWED_FILTER_FIELDS = ['CodLocal', 'CodUserAsg'] as const
    let userFilter = ''
    if (filterField && filterValue) {
      if (!ALLOWED_FILTER_FIELDS.includes(filterField as any)) {
        throw new Error(`filterField inválido: ${filterField}`)
      }
      const tableAlias = joinClause ? 'a.' : ''
      userFilter = `AND ${tableAlias}${filterField} = @${filterField}`
      inputs.set(filterField, filterValue)
    }

    const tableAlias = joinClause ? 'a.' : ''
    const query = `
      SELECT ${selectFields}
      FROM ${tableName}${joinClause || ''}
      WHERE ${tableAlias}${joinClause ? 'FchReg' : 'FCHREG'} >= '${MIN_YEAR_FILTER}-01-01'
        ${userFilter}
        ${estadoFilter}
      ORDER BY ${joinClause ? 'a.' : ''}NroRend DESC
    `

    return { query, inputs }
  }

  /**
   * Obtiene las rendiciones de un usuario
   * @param codUserAsg - Código de usuario (parte antes del @ del email). Si es null/vacío, devuelve TODAS las rendiciones.
   * @param soloAbiertas - Si es true, solo devuelve las abiertas (CodEstado='00'). Si es false, solo devuelve las cerradas (CodEstado='01'). Si es null/undefined, devuelve todas sin filtro. Default: true
   * @returns Lista de rendiciones
   */
  async getRendicionesPendientes(
    codUserAsg?: string | null,
    soloAbiertas: boolean | null = true
  ): Promise<RendicionPendiente[]> {
    try {
      const pool = await this.getPool()
      const estadoMsg = soloAbiertas === null ? '(todas)' : soloAbiertas ? '(solo abiertas)' : '(solo cerradas)'

      if (!codUserAsg) {
        log.info(`Consultando TODAS las rendiciones ${estadoMsg}`)
      } else {
        log.info(`Consultando rendiciones para: ${codUserAsg.toUpperCase()} ${estadoMsg}`)
      }

      const { query, inputs } = this.buildFilteredQuery({
        tableName: 'AZALEIAPERU.DBO.CntCtaRendicionDeCuentas',
        selectFields: 'CodUserAsg, CodEstado, NroRend',
        filterField: codUserAsg ? 'CodUserAsg' : undefined,
        filterValue: codUserAsg?.toUpperCase(),
        soloAbiertas,
      })

      const request = pool.request()
      inputs.forEach((value, key) => {
        request.input(key, sql.VarChar(50), value)
      })

      const result = await request.query(query)

      log.info(`${result.recordset.length} rendiciones encontradas`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener rendiciones', error)
      throw new Error(`Failed to get rendiciones: ${error.message}`)
    }
  }

  /**
   * Obtiene las cajas chicas de un usuario
   * @param codUserAsg - Código de usuario (parte antes del @ del email). Si es null/vacío, devuelve TODAS las cajas chicas.
   * @param soloAbiertas - Si es true, solo devuelve las abiertas (CodEstado='00'). Si es false, solo devuelve las cerradas (CodEstado='01'). Si es null/undefined, devuelve todas sin filtro. Default: true
   * @returns Lista de cajas chicas
   */
  async getCajasChicasPendientes(
    codUserAsg?: string | null,
    soloAbiertas: boolean | null = true
  ): Promise<CajaChicaPendiente[]> {
    try {
      const pool = await this.getPool()
      const estadoMsg = soloAbiertas === null ? '(todas)' : soloAbiertas ? '(solo abiertas)' : '(solo cerradas)'

      if (!codUserAsg) {
        log.info(`Consultando TODAS las cajas chicas ${estadoMsg}`)
      } else {
        log.info(`Consultando cajas chicas para: ${codUserAsg.toUpperCase()} ${estadoMsg}`)
      }

      const { query, inputs } = this.buildFilteredQuery({
        tableName: 'AZALEIAPERU.DBO.CntCtaCajaChica a',
        selectFields: 'a.CodLocal, a.NroRend, a.CodUserAsg, a.CodEstado, b.DesEmpresa',
        filterField: codUserAsg ? 'CodUserAsg' : undefined,
        filterValue: codUserAsg?.toUpperCase(),
        soloAbiertas,
        joinClause: '\n            LEFT JOIN AZALEIAPERU.DBO.MaeEmpresas b ON a.CodLocal = b.CodEmpresa',
      })

      const request = pool.request()
      inputs.forEach((value, key) => {
        request.input(key, sql.VarChar(50), value)
      })

      const result = await request.query(query)

      log.info(`${result.recordset.length} cajas chicas encontradas`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener cajas chicas', error)
      throw new Error(`Failed to get cajas chicas: ${error.message}`)
    }
  }

  /**
   * Obtiene las cajas chicas filtradas por CodLocal
   * @param codLocal - Código de local (1, 11, etc.). Si es null/vacío, devuelve TODAS las cajas chicas.
   * @param soloAbiertas - Si es true, solo abiertas (CodEstado='00'). Si es false, solo cerradas. Si es null, todas.
   * @returns Lista de cajas chicas
   */
  async getCajasChicasByCodLocal(
    codLocal?: string | null,
    soloAbiertas: boolean | null = true
  ): Promise<CajaChicaPendiente[]> {
    try {
      const pool = await this.getPool()
      const estadoMsg = soloAbiertas === null ? '(todas)' : soloAbiertas ? '(solo abiertas)' : '(solo cerradas)'

      if (!codLocal) {
        log.info(`Consultando TODAS las cajas chicas ${estadoMsg}`)
      } else {
        log.info(`Consultando cajas chicas para CodLocal: ${codLocal} ${estadoMsg}`)
      }

      const { query, inputs } = this.buildFilteredQuery({
        tableName: 'AZALEIAPERU.DBO.CntCtaCajaChica a',
        selectFields: 'a.CodLocal, a.NroRend, a.CodUserAsg, a.CodEstado, b.DesEmpresa',
        filterField: codLocal ? 'CodLocal' : undefined,
        filterValue: codLocal ? parseInt(codLocal) : undefined,
        soloAbiertas,
        joinClause: '\n            LEFT JOIN AZALEIAPERU.DBO.MaeEmpresas b ON a.CodLocal = b.CodEmpresa',
      })

      const request = pool.request()
      inputs.forEach((value, key) => {
        if (key === 'CodLocal') {
          request.input(key, sql.Int, value)
        } else {
          request.input(key, sql.VarChar(50), value)
        }
      })

      const result = await request.query(query)

      log.info(`${result.recordset.length} cajas chicas encontradas`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener cajas chicas por CodLocal', error)
      throw new Error(`Failed to get cajas chicas by CodLocal: ${error.message}`)
    }
  }

  /**
   * Obtiene cajas chicas para múltiples CodLocals en una sola query (OPTIMIZADO)
   * @param codLocals - Array de códigos de local
   * @param soloAbiertas - Si es true, solo abiertas (CodEstado='00')
   * @returns Lista de cajas chicas con su CodLocal
   */
  async getCajasChicasByCodLocals(codLocals: number[], soloAbiertas: boolean = true): Promise<CajaChicaPendiente[]> {
    if (codLocals.length === 0) return []

    try {
      const pool = await this.getPool()
      const estadoFilter = soloAbiertas ? "AND a.CodEstado = '00'" : ''

      // Crear lista de valores para IN clause (seguro, son números)
      const codLocalsList = codLocals.join(',')

      log.info(`Consultando cajas chicas para ${codLocals.length} CodLocals en batch`)

      const result = await pool.request().query(`
          SELECT a.CodLocal, a.NroRend, a.CodUserAsg, a.CodEstado, b.DesEmpresa
          FROM AZALEIAPERU.DBO.CntCtaCajaChica a
          LEFT JOIN AZALEIAPERU.DBO.MaeEmpresas b ON a.CodLocal = b.CodEmpresa
          WHERE a.FchReg >= '${MIN_YEAR_FILTER}-01-01'
            AND a.CodLocal IN (${codLocalsList})
            ${estadoFilter}
          ORDER BY a.CodLocal, a.NroRend DESC
        `)

      log.info(`${result.recordset.length} cajas chicas encontradas en batch`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener cajas chicas en batch', error)
      throw new Error(`Failed to get cajas chicas in batch: ${error.message}`)
    }
  }

  /**
   * Obtiene la caja chica abierta para un CodLocal específico
   * @param codLocal - Código de local (1=Arica, 11=Lurín)
   * @returns La caja chica abierta o null si no existe
   */
  async getCajaChicaByCodLocal(codLocal: string): Promise<CajaChicaPendiente | null> {
    try {
      const pool = await this.getPool()
      log.info(`Buscando caja chica abierta para CodLocal: ${codLocal}`)

      const result = await pool.request().input('CodLocal', sql.Int, codLocal ? parseInt(String(codLocal), 10) : null)
        .query(`
          SELECT TOP 1 a.CodLocal, a.NroRend, a.CodUserAsg, a.CodEstado, b.DesEmpresa
          FROM AZALEIAPERU.DBO.CntCtaCajaChica a
          LEFT JOIN AZALEIAPERU.DBO.MaeEmpresas b ON a.CodLocal = b.CodEmpresa
          WHERE a.FchReg >= '${MIN_YEAR_FILTER}-01-01'
            AND a.CodEstado = '00'
            AND a.CodLocal = @CodLocal
          ORDER BY a.NroRend DESC
        `)

      if (result.recordset.length > 0) {
        log.info(`Caja chica encontrada: ${result.recordset[0].NroRend} (${result.recordset[0].CodUserAsg})`)
        return result.recordset[0]
      }

      log.warn(`No se encontró caja chica abierta para CodLocal: ${codLocal}`)
      return null
    } catch (error: any) {
      log.error('Error al obtener caja chica por CodLocal', error)
      throw new Error(`Failed to get caja chica by CodLocal: ${error.message}`)
    }
  }

  /**
   * Lista las rendiciones generadas por la app de Campo (marcadores [VIATICOS-APP] / [ER-APP]).
   * Reusa el pool cacheado (getPool); NO abre ni cierra conexiones por request.
   * @param typeFilter - 'viaticos' | 'rendicion_er' | 'all'
   * @param codUser - Si viene, filtra por CodUserAsg (solo las del usuario). Null = todas.
   * @param limit - TOP N (la ruta ya lo acota a 1..500)
   */
  async getCampoAppRendiciones(params: {
    typeFilter: 'all' | 'viaticos' | 'rendicion_er'
    codUser?: string | null
    limit: number
  }): Promise<CampoAppRendicionRow[]> {
    try {
      const pool = await this.getPool()
      const request = pool.request()
      // En SQL Server LIKE, [ y ] son metacaracteres (clases); escapar con ESCAPE '\\'.
      request.input('markerViaticos', sql.VarChar(50), `%\\[VIATICOS-APP\\]%`)
      request.input('markerEr', sql.VarChar(50), `%\\[ER-APP\\]%`)
      request.input('limit', sql.Int, params.limit)

      let typeClause = ''
      if (params.typeFilter === 'viaticos') {
        typeClause = `AND DesRend LIKE @markerViaticos ESCAPE '\\'`
      } else if (params.typeFilter === 'rendicion_er') {
        typeClause = `AND DesRend LIKE @markerEr ESCAPE '\\'`
      } else {
        typeClause = `AND (DesRend LIKE @markerViaticos ESCAPE '\\' OR DesRend LIKE @markerEr ESCAPE '\\')`
      }

      let userFilter = ''
      if (params.codUser) {
        userFilter = 'AND CodUserAsg = @codUser'
        request.input('codUser', sql.VarChar(15), params.codUser.toUpperCase())
      }

      const result = await request.query(`
        SELECT TOP (@limit)
          NroRend, FchReg, FchRend, CodUserAsg, CodEstado, CodRend, DesRend,
          ImpMndOtro, FchInicioViaje, FchFinalViaje
        FROM AZALEIAPERU.DBO.CntCtaRendicionDeCuentas
        WHERE 1=1
          ${typeClause}
          ${userFilter}
        ORDER BY NroRend DESC
      `)

      log.info(`${result.recordset.length} rendiciones campo-app encontradas`)
      return result.recordset
    } catch (error: any) {
      log.error('Error al obtener rendiciones campo-app', error)
      throw new Error(`Failed to get campo-app rendiciones: ${error.message}`)
    }
  }
}
