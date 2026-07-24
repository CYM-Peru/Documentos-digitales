import sql from 'mssql'
import { createLogger } from '@/lib/logger'
import { roundMoney } from '@/lib/money'

const log = createLogger('SqlServerBase')

// Año mínimo para filtrar registros (dinámico, se actualiza automáticamente)
export const MIN_YEAR_FILTER = new Date().getFullYear()

// Global pool cache - persists across requests in the same Node.js process
// Key: "server:port:database:user", Value: { pool, lastUsed timestamp }
const globalPoolCache = new Map<string, { pool: sql.ConnectionPool; lastUsed: number }>()

function getPoolCacheKey(config: sql.config): string {
  return `${config.server}:${config.port || 1433}:${config.database}:${config.user}`
}

// Cleanup stale pools after 30 minutes of inactivity.
// Subido de 5 a 30 min (2026-06-22): el pool MSSQL es el único del proceso y reabrirlo
// cuesta ~1s de handshake (TCP+TLS+login). Mantenerlo vivo más tiempo evita el cold-start
// en uso intermitente del dashboard de rendiciones/cajas chicas.
const POOL_IDLE_TIMEOUT = 30 * 60 * 1000

// Periodic cleanup of idle pools (runs every 60s, timer unref'd so it doesn't block process exit)
const cleanupTimer = setInterval(async () => {
  const now = Date.now()
  for (const [key, entry] of globalPoolCache) {
    if (now - entry.lastUsed > POOL_IDLE_TIMEOUT) {
      try {
        await entry.pool.close()
      } catch {
        /* ignore */
      }
      globalPoolCache.delete(key)
    }
  }
}, 60_000)
cleanupTimer.unref()

export interface SqlServerCredentials {
  server: string
  database: string
  user: string
  password: string
  port?: number
  encrypt?: boolean // Para Azure SQL
  trustServerCertificate?: boolean
}

export interface InvoiceData {
  id: string
  status: string
  invoiceDate?: Date
  rucEmisor?: string
  razonSocialEmisor?: string
  serieNumero?: string
  documentType?: string
  documentTypeCode?: string
  subtotal?: number
  igvMonto?: number
  totalAmount?: number
  currency?: string
  sunatVerified?: boolean | null
  sunatEstadoCp?: string | null
  nroRendicion?: string
  codLocal?: string
  usuario?: string
  resumenItems?: string

  // Glosa manual del usuario — prioridad máxima en el campo Descripción Producto de MSSQL.
  // Cuando viene set, sustituye la descripción autogenerada (items / resumenItems / fallback).
  glosaEditada?: string
  conceptoGasto?: string

  // Campos opcionales de items (para futuro cuando se extraigan items)
  items?: Array<{
    itemNumber: number
    cantidad: number
    descripcion: string
    codigoProducto?: string
    precioUnitario: number
    totalItem: number
  }>
}

export interface RendicionPendiente {
  CodUserAsg: string
  CodEstado: string
  NroRend: number
}

export interface CajaChicaPendiente {
  CodUserAsg: string
  CodEstado: string
  NroRend: number
  CodLocal?: string
  DesEmpresa?: string
}

export interface MovilidadGasto {
  fechaGasto?: Date
  dia?: number
  mes?: number
  anio?: number
  motivo?: string
  origen?: string
  destino?: string
  montoViaje?: number
  montoDia?: number
}

export interface MovilidadPlanillaData {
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
  totalViaje?: number
  totalDia?: number
  totalGeneral?: number
  usuario?: string
  nroRendicion?: string
  nroCajaChica?: string
  tipoOperacion?: 'RENDICION' | 'CAJA_CHICA'
  estado?: string
  ocrData?: any
  imageUrl?: string
  gastos?: MovilidadGasto[]
  codLocal?: string // CodLocal de la sede del usuario (1=Arica, 11=Lurín)
}

export interface SqlValidationResult {
  valid: boolean
  errors: string[]
}

/**
 * Base class for SQL Server repositories
 * Provides shared connection pool management and utility methods
 */
export class SqlServerBase {
  protected config: sql.config
  protected pool?: sql.ConnectionPool
  protected log = log

  constructor(credentials: SqlServerCredentials) {
    this.config = {
      server: credentials.server,
      database: credentials.database,
      user: credentials.user,
      password: credentials.password,
      port: credentials.port || 1433,
      options: {
        encrypt: credentials.encrypt ?? true, // Para Azure SQL
        trustServerCertificate: credentials.trustServerCertificate ?? false,
        enableArithAbort: true,
        requestTimeout: 30000, // 30 segundos
      },
      pool: {
        max: 10,
        // min:1 mantiene una conexión MSSQL siempre caliente (antes 0): evita pagar el
        // handshake en frío (~1s TCP+TLS+login) en la primera carga del dashboard.
        min: 1,
        idleTimeoutMillis: 30000,
      },
    }
  }

  /**
   * Sanitiza strings para prevenir problemas con caracteres especiales
   * Remueve caracteres de control y normaliza espacios
   * PUEDE retornar null si el input es vacío
   */
  protected sanitizeString(input: string | null | undefined, maxLength: number): string | null {
    if (!input) return null

    // Remover caracteres de control y caracteres no imprimibles
    let sanitized = input.replace(/[\x00-\x1F\x7F]/g, '')

    // Normalizar múltiples espacios a uno solo
    sanitized = sanitized.replace(/\s+/g, ' ').trim()

    // Truncar al tamaño máximo
    return sanitized.substring(0, maxLength) || null
  }

  /**
   * Sanitiza strings - retorna "SV" (sin valor) si no hay dato
   * NO usa valores inventados como "CALZADOS AZALEIA" o nombres falsos
   * Usa "SV" como marcador genérico para campos vacíos
   */
  protected sanitizeRequired(input: string | null | undefined, maxLength: number, defaultValue: string = 'SV'): string {
    // Si no hay input, retornar el valor por defecto (SV = sin valor)
    if (!input || input.trim() === '') return defaultValue

    // Remover caracteres de control y caracteres no imprimibles
    let sanitized = input.replace(/[\x00-\x1F\x7F]/g, '')

    // Normalizar múltiples espacios a uno solo
    sanitized = sanitized.replace(/\s+/g, ' ').trim()

    // Truncar al tamaño máximo
    return sanitized.substring(0, maxLength) || defaultValue
  }

  /**
   * La columna [RUC Emisor] de las tablas intermedias del ERP (CntCta*DocumentosIA) es FLOAT.
   * Mandar texto no numérico (vacío, 'SV', con letras) provoca
   * "Error converting data type nvarchar to float" y aborta el INSERT completo, dejando el
   * documento atascado (caso recibos/vouchers bancarios sin RUC). Devuelve solo los dígitos
   * del RUC (SQL Server los convierte a float sin problema), o null si no hay RUC numérico
   * (la columna es nullable).
   */
  protected rucForFloatColumn(ruc: string | number | null | undefined): string | null {
    const digits = String(ruc ?? '').replace(/\D/g, '')
    return digits.length > 0 ? digits : null
  }

  /**
   * Valida que los campos críticos tengan valor antes de insertar
   * Retorna lista de campos faltantes
   */
  protected validateCriticalFields(data: Record<string, any>, requiredFields: string[]): string[] {
    const missing: string[] = []
    for (const field of requiredFields) {
      const value = data[field]
      if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
        missing.push(field)
      }
    }
    return missing
  }

  /**
   * Obtiene o crea el pool de conexiones (con caché global por proceso Node.js)
   */
  protected async getPool(): Promise<sql.ConnectionPool> {
    if (this.pool?.connected) return this.pool

    const cacheKey = getPoolCacheKey(this.config)
    const cached = globalPoolCache.get(cacheKey)

    if (cached?.pool?.connected) {
      cached.lastUsed = Date.now()
      this.pool = cached.pool
      return this.pool
    }

    // Clean up stale entry if exists
    if (cached) {
      try {
        await cached.pool.close()
      } catch {
        /* ignore */
      }
      globalPoolCache.delete(cacheKey)
    }

    this.log.info('Creando pool de conexiones (global cache)...')
    this.pool = await sql.connect(this.config)
    globalPoolCache.set(cacheKey, { pool: this.pool, lastUsed: Date.now() })
    this.log.info('Pool de conexiones creado y cacheado')
    return this.pool
  }

  /**
   * Inyecta un pool de conexiones compartido (usado por el facade SqlServerService)
   */
  setSharedPool(pool: sql.ConnectionPool | undefined): void {
    this.pool = pool
  }

  /**
   * Libera la referencia local al pool sin destruirlo (está cacheado globalmente)
   */
  async close(): Promise<void> {
    // Don't close the pool - it's cached globally for reuse across requests
    // Just release our local reference
    this.pool = undefined
  }

  /**
   * Verifica la conexión a SQL Server
   */
  async testConnection(): Promise<boolean> {
    try {
      const pool = await this.getPool()
      const result = await pool.request().query('SELECT 1 as test')
      this.log.info('Conexión exitosa')
      return result.recordset.length > 0
    } catch (error: any) {
      this.log.error('Error de conexión', error)
      throw new Error(`SQL Server connection failed: ${error.message}`)
    }
  }

  /**
   * Mapea el estado de verificación SUNAT a formato de la tabla
   */
  protected mapSunatVerified(sunatVerified?: boolean | null): string {
    if (sunatVerified === true) return 'SI'
    if (sunatVerified === false) return 'NO'
    return 'PENDIENTE'
  }

  /**
   * Mapea el código de estado SUNAT a descripción legible
   */
  protected mapSunatEstado(estadoCp?: string | null): string {
    if (!estadoCp) return ''

    switch (estadoCp) {
      case '1':
        return 'VÁLIDO'
      case '0':
        return 'NO EXISTE'
      case '2':
        return 'ANULADO'
      case '3':
        return 'RECHAZADO'
      default:
        return estadoCp
    }
  }

  /**
   * Valida datos críticos antes de insertar en SQL Server.
   * Rechaza registros con datos basura para evitar contaminar la BD.
   * Retorna { valid, errors } — NO lanza excepciones.
   */
  protected validateForSqlInsert(data: {
    totalAmount?: number | null
    invoiceDate?: Date | null
    serieNumero?: string | null
    rucEmisor?: string | null
    documentTypeCode?: string | null
  }): SqlValidationResult {
    const errors: string[] = []

    // totalAmount debe ser > 0
    if (data.totalAmount == null || data.totalAmount <= 0) {
      errors.push(`totalAmount inválido: ${data.totalAmount}`)
    }

    // invoiceDate no puede ser null
    if (!data.invoiceDate) {
      errors.push('invoiceDate es null')
    }

    // serieNumero no puede ser 'SV' (sin valor) ni null
    if (!data.serieNumero || data.serieNumero === 'SV') {
      errors.push(`serieNumero inválido: ${data.serieNumero || 'null'}`)
    }

    // Para facturas y boletas (01, 03), rucEmisor no puede ser 'SV'
    const tiposRequierenRuc = ['01', '03']
    if (
      data.documentTypeCode &&
      tiposRequierenRuc.includes(data.documentTypeCode) &&
      (!data.rucEmisor || data.rucEmisor === 'SV')
    ) {
      errors.push(`rucEmisor inválido para tipo ${data.documentTypeCode}: ${data.rucEmisor || 'null'}`)
    }

    return { valid: errors.length === 0, errors }
  }

  /**
   * Shared UPSERT logic for DocumentosIA tables (Movilidad and GastoReparable)
   * Eliminates duplication between insertMovilidadEnDocumentosIA and insertGastoReparableEnDocumentosIA
   */
  protected async upsertDocumentosIA(params: {
    id: string
    tableName: 'CntCtaRendicionDocumentosIA' | 'CntCtaCajaChicaDocumentosIA'
    data: {
      fecha: Date
      estado: string
      rucEmisor: string | number
      razonSocialEmisor: string | null
      serieNumero: string | null
      tipoDocumento: string | null
      cantidadItems: number
      descripcionProducto: string | null
      totalFactura: number
      nroRend: number | null
      usuario: string | null
      codLocal?: number | null
      moneda?: string | null
    }
  }): Promise<void> {
    const pool = await this.getPool()
    const { id, tableName, data } = params
    const isRendicion = tableName === 'CntCtaRendicionDocumentosIA'

    // Verificar si ya existe
    const existsCheck = await pool
      .request()
      .input('ID', sql.NVarChar(255), id)
      .query(`SELECT COUNT(*) as count FROM [dbo].[${tableName}] WHERE [ID] = @ID`)

    const exists = existsCheck.recordset[0].count > 0

    // Normalizar moneda: aceptar USD/PEN (ISO 4217). Default PEN.
    const monedaIso = data.moneda === 'USD' || data.moneda === 'USD ' ? 'USD' : 'PEN'

    if (isRendicion) {
      if (exists) {
        // UPDATE en CntCtaRendicionDocumentosIA
        this.log.info(`Registro ya existe en ${tableName}, actualizando...`)
        await pool
          .request()
          .input('ID', sql.NVarChar(255), id)
          .input('Fecha', sql.DateTime, data.fecha)
          .input('Estado', sql.NVarChar(255), data.estado)
          .input('RUCEmisor', sql.NVarChar(50), this.rucForFloatColumn(data.rucEmisor))
          .input('RazonSocialEmisor', sql.NVarChar(255), data.razonSocialEmisor)
          .input('SerieNumero', sql.NVarChar(255), data.serieNumero)
          .input('TipoDocumento', sql.NVarChar(255), data.tipoDocumento)
          .input('CantidadItems', sql.Int, data.cantidadItems)
          .input('DescripcionProducto', sql.NVarChar(255), data.descripcionProducto)
          .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('IGV', sql.Decimal(18, 2), 0)
          .input('TotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('Moneda', sql.NVarChar(255), monedaIso)
          .input('NroRend', sql.Int, data.nroRend)
          .input('Usuario', sql.VarChar(100), data.usuario)
          .input('CodMon', sql.VarChar(5), monedaIso).query(`
            UPDATE [dbo].[CntCtaRendicionDocumentosIA]
            SET [Fecha] = @Fecha,
                [Estado] = @Estado,
                [RUC Emisor] = @RUCEmisor,
                [Razón Social Emisor] = @RazonSocialEmisor,
                [Serie-Número] = @SerieNumero,
                [Tipo Documento] = @TipoDocumento,
                [Cantidad Items] = @CantidadItems,
                [Descripción Producto] = @DescripcionProducto,
                [Subtotal Factura] = @SubtotalFactura,
                [IGV] = @IGV,
                [Total Factura] = @TotalFactura,
                [Moneda] = @Moneda,
                [NroRend] = @NroRend,
                [Usuario] = @Usuario,
                [CodMon] = @CodMon
            WHERE [ID] = @ID
          `)
      } else {
        // INSERT EN CntCtaRendicionDocumentosIA
        await pool
          .request()
          .input('ID', sql.NVarChar(255), id)
          .input('Fecha', sql.DateTime, data.fecha)
          .input('Estado', sql.NVarChar(255), data.estado)
          .input('RUCEmisor', sql.NVarChar(50), this.rucForFloatColumn(data.rucEmisor))
          .input('RazonSocialEmisor', sql.NVarChar(255), data.razonSocialEmisor)
          .input('SerieNumero', sql.NVarChar(255), data.serieNumero)
          .input('TipoDocumento', sql.NVarChar(255), data.tipoDocumento)
          .input('CantidadItems', sql.Int, data.cantidadItems)
          .input('DescripcionProducto', sql.NVarChar(255), data.descripcionProducto)
          .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('IGV', sql.Decimal(18, 2), 0)
          .input('TotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('Moneda', sql.NVarChar(255), monedaIso)
          .input('SUNATVerificado', sql.NVarChar(255), 'NO APLICA')
          .input('EstadoSUNAT', sql.NVarChar(255), 'NO APLICA')
          .input('NroRend', sql.Int, data.nroRend)
          .input('Usuario', sql.VarChar(100), data.usuario)
          .input('CodMon', sql.VarChar(5), monedaIso).query(`
            INSERT INTO [dbo].[CntCtaRendicionDocumentosIA] (
              [ID], [Fecha], [Estado], [RUC Emisor], [Razón Social Emisor],
              [Serie-Número], [Tipo Documento], [Cantidad Items],
              [Descripción Producto], [Subtotal Factura], [IGV], [Total Factura],
              [Moneda], [SUNAT Verificado], [Estado SUNAT], [NroRend], [Usuario], [CodMon]
            ) VALUES (
              @ID, @Fecha, @Estado, @RUCEmisor, @RazonSocialEmisor,
              @SerieNumero, @TipoDocumento, @CantidadItems,
              @DescripcionProducto, @SubtotalFactura, @IGV, @TotalFactura,
              @Moneda, @SUNATVerificado, @EstadoSUNAT, @NroRend, @Usuario, @CodMon
            )
          `)
      }
    } else {
      // CAJA CHICA
      if (exists) {
        // UPDATE en CntCtaCajaChicaDocumentosIA
        this.log.info(`Registro ya existe en ${tableName}, actualizando...`)
        await pool
          .request()
          .input('ID', sql.NVarChar(255), id)
          .input('Fecha', sql.DateTime, data.fecha)
          .input('Estado', sql.NVarChar(255), data.estado)
          .input('RucEmisor', sql.NVarChar(50), this.rucForFloatColumn(data.rucEmisor))
          .input('RazonSocialEmisor', sql.NVarChar(255), data.razonSocialEmisor)
          .input('SerieNumero', sql.NVarChar(255), data.serieNumero)
          .input('TipoDocumento', sql.NVarChar(255), data.tipoDocumento)
          .input('CantidadItems', sql.Int, data.cantidadItems)
          .input('DescripcionProducto', sql.NVarChar(255), data.descripcionProducto)
          .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('IGV', sql.Decimal(18, 2), 0)
          .input('TotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('Moneda', sql.NVarChar(255), monedaIso)
          .input('NroRend', sql.Int, data.nroRend)
          .input('Usuario', sql.VarChar(100), data.usuario)
          .input('CodLocal', sql.Int, data.codLocal ?? 1)
          .input('CodMon', sql.NVarChar(10), monedaIso).query(`
            UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
            SET [Fecha] = @Fecha,
                [Estado] = @Estado,
                [RUC Emisor] = @RucEmisor,
                [Razón Social Emisor] = @RazonSocialEmisor,
                [Serie-Número] = @SerieNumero,
                [Tipo Documento] = @TipoDocumento,
                [Cantidad Items] = @CantidadItems,
                [Descripción Producto] = @DescripcionProducto,
                [Subtotal Factura] = @SubtotalFactura,
                [IGV] = @IGV,
                [Total Factura] = @TotalFactura,
                [Moneda] = @Moneda,
                [NroRend] = @NroRend,
                [Usuario] = @Usuario,
                [CodLocal] = @CodLocal,
                [CodMon] = @CodMon
            WHERE [ID] = @ID
          `)
      } else {
        // INSERT EN CntCtaCajaChicaDocumentosIA
        await pool
          .request()
          .input('ID', sql.NVarChar(255), id)
          .input('Fecha', sql.DateTime, data.fecha)
          .input('Estado', sql.NVarChar(255), data.estado)
          .input('RucEmisor', sql.NVarChar(50), this.rucForFloatColumn(data.rucEmisor))
          .input('RazonSocialEmisor', sql.NVarChar(255), data.razonSocialEmisor)
          .input('SerieNumero', sql.NVarChar(255), data.serieNumero)
          .input('TipoDocumento', sql.NVarChar(255), data.tipoDocumento)
          .input('CantidadItems', sql.Int, data.cantidadItems)
          .input('ItemNumero', sql.Int, 1)
          .input('Cantidad', sql.Int, 1)
          .input('DescripcionProducto', sql.NVarChar(255), data.descripcionProducto)
          .input('PrecioUnitario', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('TotalItem', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('SubtotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('IGV', sql.Decimal(18, 2), 0)
          .input('TotalFactura', sql.Decimal(18, 2), roundMoney(data.totalFactura))
          .input('Moneda', sql.NVarChar(255), monedaIso)
          .input('Usuario', sql.VarChar(100), data.usuario)
          .input('NroRend', sql.Int, data.nroRend)
          .input('CodMon', sql.VarChar(5), monedaIso)
          .input('CodLocal', sql.Int, data.codLocal ?? 1).query(`
            INSERT INTO [dbo].[CntCtaCajaChicaDocumentosIA] (
              [ID], [Fecha], [Estado], [RUC Emisor], [Razón Social Emisor],
              [Serie-Número], [Tipo Documento], [Cantidad Items],
              [Item #], [Cantidad], [Descripción Producto],
              [Precio Unitario], [Total Item], [Subtotal Factura],
              [IGV], [Total Factura], [Moneda], [Usuario], [NroRend], [CodMon], [CodLocal]
            ) VALUES (
              @ID, @Fecha, @Estado, @RucEmisor, @RazonSocialEmisor,
              @SerieNumero, @TipoDocumento, @CantidadItems,
              @ItemNumero, @Cantidad, @DescripcionProducto,
              @PrecioUnitario, @TotalItem, @SubtotalFactura,
              @IGV, @TotalFactura, @Moneda, @Usuario, @NroRend, @CodMon, @CodLocal
            )
          `)
      }
    }

    this.log.info(`1 registro ${exists ? 'actualizado' : 'insertado'} en ${tableName}`)
  }
}
