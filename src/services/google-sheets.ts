import { google } from 'googleapis'
import { createLogger } from '@/lib/logger'
import { formatSunatData } from '@/lib/sunat-format'
import { toPeruTime } from '@/lib/dates'
import crypto from 'crypto'

const log = createLogger('GoogleSheetsService')

// Cache de autenticación para evitar crear múltiples instancias
// Esto previene memory leaks y mejora performance
const authCache = new Map<string, any>()

// ═══ CONSTANTS FOR SHEET STRUCTURE ═══

const SHEET_HEADERS = [
  // ═══ IDENTIFICACIÓN ═══
  'ID',
  'Fecha Registro',
  'Estado Procesamiento',

  // ═══ VERIFICACIÓN SUNAT ═══
  '✅ Estado SUNAT',
  '📋 Código Estado CP',
  '🏢 Estado RUC',
  '⚠️ Observaciones SUNAT',
  '📅 Fecha Verificación SUNAT',

  // ═══ COMPROBANTE ═══
  '📄 Tipo Documento',
  '🔢 Código SUNAT',
  '📌 Serie-Número',
  '📆 Fecha Emisión',

  // ═══ EMISOR ═══
  '🏭 RUC Emisor',
  '🏢 Razón Social Emisor',
  '📍 Domicilio Fiscal Emisor',

  // ═══ RECEPTOR ═══
  '🏢 RUC Receptor',
  '🆔 DNI Receptor',
  '👤 Razón Social Receptor',

  // ═══ MONTOS ═══
  '💵 OP Gravada',
  '📊 IGV Tasa %',
  '💰 IGV Monto',
  '💸 Total a Pagar',
  '💱 Moneda',

  // ═══ METADATA ═══
  '👤 Usuario',
  '🖼️ Imagen URL',
]

const HEADER_FORMAT = {
  backgroundColor: { red: 0.2, green: 0.4, blue: 0.8 },
  textFormat: {
    foregroundColor: { red: 1.0, green: 1.0, blue: 1.0 },
    fontSize: 10,
    bold: true,
  },
  padding: { top: 4, bottom: 4, left: 4, right: 4 },
  horizontalAlignment: 'CENTER',
  verticalAlignment: 'MIDDLE',
}

const DATA_ROW_FORMAT = {
  backgroundColor: { red: 1.0, green: 1.0, blue: 1.0 },
  textFormat: {
    foregroundColor: { red: 0.0, green: 0.0, blue: 0.0 },
    fontSize: 10,
    bold: false,
  },
  padding: { top: 0, bottom: 0, left: 2, right: 2 },
  verticalAlignment: 'MIDDLE',
}

interface GoogleCredentials {
  serviceAccount: any // JSON object
  sheetsId: string
  driveFolderId?: string
}

/**
 * Genera una clave única para el cache basada en el service account
 */
function getAuthCacheKey(serviceAccount: any): string {
  const identifier = serviceAccount.client_email || JSON.stringify(serviceAccount)
  return crypto.createHash('md5').update(identifier).digest('hex')
}

interface InvoiceData {
  id: string
  vendorName?: string
  invoiceNumber?: string
  invoiceDate?: Date
  totalAmount?: number
  currency?: string
  taxAmount?: number
  imageUrl: string
  createdAt: Date
  status?: string
  // Campos específicos para facturas peruanas
  documentType?: string
  documentTypeCode?: string
  rucEmisor?: string
  razonSocialEmisor?: string
  domicilioFiscalEmisor?: string
  rucReceptor?: string
  dniReceptor?: string
  razonSocialReceptor?: string
  serieNumero?: string
  subtotal?: number
  igvTasa?: number
  igvMonto?: number
  // Verificación SUNAT
  sunatVerified?: boolean
  sunatEstadoCp?: string
  sunatEstadoRuc?: string
  sunatObservaciones?: any
  sunatVerifiedAt?: Date
  // Usuario
  userName?: string
  userEmail?: string
}

export class GoogleSheetsService {
  private sheets: any
  private drive: any
  private sheetsId: string
  private driveFolderId?: string
  private invoicesSheetId: number | null = null

  constructor(credentials: GoogleCredentials) {
    // Reusar auth existente o crear uno nuevo (Singleton por service account)
    const cacheKey = getAuthCacheKey(credentials.serviceAccount)
    let auth = authCache.get(cacheKey)

    if (!auth) {
      auth = new google.auth.GoogleAuth({
        credentials: credentials.serviceAccount,
        scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.file'],
      })
      authCache.set(cacheKey, auth)
      log.info('🔐 Google Auth: Nueva instancia creada y cacheada')
    } else {
      log.info('🔐 Google Auth: Reusando instancia existente')
    }

    this.sheets = google.sheets({ version: 'v4', auth })
    this.drive = google.drive({ version: 'v3', auth })
    this.sheetsId = credentials.sheetsId
    this.driveFolderId = credentials.driveFolderId
  }

  private async getInvoicesSheetId(): Promise<number> {
    if (this.invoicesSheetId !== null) {
      return this.invoicesSheetId
    }

    const spreadsheet = await this.sheets.spreadsheets.get({
      spreadsheetId: this.sheetsId,
    })

    const invoicesSheet = spreadsheet.data.sheets?.find((sheet: any) => sheet.properties?.title === 'Invoices')

    if (!invoicesSheet || typeof invoicesSheet.properties?.sheetId !== 'number') {
      throw new Error('Invoices sheet not found or invalid sheetId')
    }

    const sheetId: number = invoicesSheet.properties.sheetId
    this.invoicesSheetId = sheetId
    return sheetId
  }

  /**
   * Construye una fila con los datos de una factura para Google Sheets
   * Esta fila se usa tanto en appendInvoice, appendInvoiceToUserSheet y updateInvoice
   */
  private buildInvoiceRow(invoice: InvoiceData): any[] {
    // Formatear datos SUNAT usando utilidad centralizada
    const sunatData = formatSunatData(invoice, toPeruTime)

    // Formatear usuario
    const usuario = invoice.userName || invoice.userEmail || ''

    return [
      // ═══ IDENTIFICACIÓN ═══
      invoice.id,
      toPeruTime(invoice.createdAt),
      invoice.status || 'COMPLETED',

      // ═══ VERIFICACIÓN SUNAT ═══
      sunatData.estadoSunat,
      sunatData.estadoCpDescripcion,
      sunatData.estadoRucDescripcion,
      sunatData.observaciones,
      sunatData.fechaVerificacion,

      // ═══ COMPROBANTE ═══
      invoice.documentType || '',
      invoice.documentTypeCode || '',
      invoice.serieNumero || invoice.invoiceNumber || '',
      invoice.invoiceDate ? toPeruTime(invoice.invoiceDate).split(' ')[0] : '',

      // ═══ EMISOR ═══
      invoice.rucEmisor || '',
      invoice.razonSocialEmisor || invoice.vendorName || '',
      invoice.domicilioFiscalEmisor || '',

      // ═══ RECEPTOR ═══
      invoice.rucReceptor || '',
      invoice.dniReceptor || '',
      invoice.razonSocialReceptor || '',

      // ═══ MONTOS ═══
      invoice.subtotal != null ? Number(invoice.subtotal).toFixed(2) : '',
      invoice.igvTasa ?? '',
      (invoice.igvMonto ?? invoice.taxAmount) != null ? Number(invoice.igvMonto ?? invoice.taxAmount).toFixed(2) : '',
      invoice.totalAmount != null ? Number(invoice.totalAmount).toFixed(2) : '',
      invoice.currency || 'PEN',

      // ═══ METADATA ═══
      usuario,
      invoice.imageUrl,
    ]
  }

  /**
   * Crea una hoja (pestaña) en el spreadsheet con formato estandarizado
   * Usado tanto por createInvoicesSheet como createUserSheet
   */
  private async createSheet(sheetName: string, sheetId?: number): Promise<void> {
    // Check if sheet exists
    const spreadsheet = await this.sheets.spreadsheets.get({
      spreadsheetId: this.sheetsId,
    })

    const sheetExists = spreadsheet.data.sheets?.some((sheet: any) => sheet.properties?.title === sheetName)

    if (sheetExists) {
      log.info(`Pestana "${sheetName}" ya existe`)
      return
    }

    log.info(`Creando pestana "${sheetName}"...`)

    // Create the sheet
    await this.sheets.spreadsheets.batchUpdate({
      spreadsheetId: this.sheetsId,
      resource: {
        requests: [
          {
            addSheet: {
              properties: {
                title: sheetName,
                ...(sheetId !== undefined && { sheetId }),
              },
            },
          },
        ],
      },
    })

    // Get the sheet ID (either provided or dynamically fetched)
    let finalSheetId = sheetId
    if (finalSheetId === undefined) {
      const updatedSpreadsheet = await this.sheets.spreadsheets.get({
        spreadsheetId: this.sheetsId,
      })

      const newSheet = updatedSpreadsheet.data.sheets?.find((sheet: any) => sheet.properties?.title === sheetName)

      finalSheetId = newSheet?.properties?.sheetId || 0
    }

    // Add header row
    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.sheetsId,
      range: `${sheetName}!A1:Y1`,
      valueInputOption: 'RAW',
      resource: {
        values: [SHEET_HEADERS],
      },
    })

    // Format header row and data rows
    await this.sheets.spreadsheets.batchUpdate({
      spreadsheetId: this.sheetsId,
      resource: {
        requests: [
          {
            repeatCell: {
              range: {
                sheetId: finalSheetId,
                startRowIndex: 0,
                endRowIndex: 1,
              },
              cell: {
                userEnteredFormat: HEADER_FORMAT,
              },
              fields: 'userEnteredFormat',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId: finalSheetId,
                startRowIndex: 1,
                endRowIndex: 1000,
              },
              cell: {
                userEnteredFormat: DATA_ROW_FORMAT,
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat,padding,verticalAlignment)',
            },
          },
          {
            updateDimensionProperties: {
              range: {
                sheetId: finalSheetId,
                dimension: 'ROWS',
                startIndex: 1,
                endIndex: 1000,
              },
              properties: {
                pixelSize: 21,
              },
              fields: 'pixelSize',
            },
          },
          {
            updateSheetProperties: {
              properties: {
                sheetId: finalSheetId,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
              fields: 'gridProperties.frozenRowCount',
            },
          },
        ],
      },
    })

    log.info(`Pestana "${sheetName}" creada exitosamente`)
  }

  async appendInvoiceToUserSheet(invoice: InvoiceData, sheetName: string): Promise<number> {
    log.info(`appendInvoiceToUserSheet - Iniciando en pestana "${sheetName}"...`)
    try {
      const values = [this.buildInvoiceRow(invoice)]

      const response = await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.sheetsId,
        range: `${sheetName}!A:Y`, // 25 columnas A-Y
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        resource: { values },
      })

      // Extract row number from the update range
      const updatedRange = response.data.updates?.updatedRange || ''
      const match = updatedRange.match(/![A-Z]+(\d+):/)
      const rowId = match ? parseInt(match[1]) : 0

      log.info(`appendInvoiceToUserSheet - Completado en ${sheetName}! Row ID: ${rowId}`)
      return rowId
    } catch (error) {
      log.error(`appendInvoiceToUserSheet - ERROR en ${sheetName}`, error)
      throw new Error(`Failed to append invoice to Google Sheets (${sheetName})`)
    }
  }

  async appendInvoice(invoice: InvoiceData): Promise<number> {
    log.info('📊 GoogleSheetsService.appendInvoice - Iniciando...')
    try {
      const values = [this.buildInvoiceRow(invoice)]

      const response = await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.sheetsId,
        range: 'Invoices!A:Y', // 25 columnas A-Y
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        resource: { values },
      })

      // Extract row number from the update range
      const updatedRange = response.data.updates?.updatedRange || ''
      const match = updatedRange.match(/![A-Z]+(\d+):/)
      const rowId = match ? parseInt(match[1]) : 0

      // APLICAR FORMATO LIMPIO A LA FILA RECIÉN AGREGADA
      if (rowId > 0) {
        try {
          const sheetId = await this.getInvoicesSheetId()

          await this.sheets.spreadsheets.batchUpdate({
            spreadsheetId: this.sheetsId,
            resource: {
              requests: [
                {
                  repeatCell: {
                    range: {
                      sheetId: sheetId,
                      startRowIndex: rowId - 1, // 0-indexed
                      endRowIndex: rowId,
                    },
                    cell: {
                      userEnteredFormat: DATA_ROW_FORMAT,
                    },
                    fields: 'userEnteredFormat',
                  },
                },
                {
                  updateDimensionProperties: {
                    range: {
                      sheetId: sheetId,
                      dimension: 'ROWS',
                      startIndex: rowId - 1,
                      endIndex: rowId,
                    },
                    properties: {
                      pixelSize: 21,
                    },
                    fields: 'pixelSize',
                  },
                },
              ],
            },
          })
        } catch (formatError) {
          log.error('⚠️ Error aplicando formato (no crítico):', formatError)
        }
      }

      log.info('✅ GoogleSheetsService.appendInvoice - Completado! Row ID:', rowId)
      return rowId
    } catch (error) {
      log.error('❌ GoogleSheetsService.appendInvoice - ERROR:', error)
      throw new Error('Failed to append invoice to Google Sheets')
    }
  }

  async uploadImageToDrive(imageBuffer: Buffer, fileName: string): Promise<string> {
    try {
      const response = await this.drive.files.create({
        requestBody: {
          name: fileName,
          parents: this.driveFolderId ? [this.driveFolderId] : undefined,
        },
        media: {
          mimeType: 'image/jpeg',
          body: require('stream').Readable.from(imageBuffer),
        },
        fields: 'id, webViewLink',
      })

      // NOTA DE SEGURIDAD: No compartir archivos públicamente por defecto
      // Las imágenes se sirven localmente desde /api/uploads/ con autenticación
      // Si se requiere acceso público a Drive, descomentar y configurar apropiadamente:
      // if (response.data.id) {
      //   await this.drive.permissions.create({
      //     fileId: response.data.id,
      //     requestBody: {
      //       role: 'reader',
      //       type: 'domain',  // Solo usuarios del dominio (requiere Google Workspace)
      //       domain: 'azaleia.com.pe',  // Configurar según organización
      //     },
      //   })
      // }

      return response.data.webViewLink || ''
    } catch (error) {
      log.error('Error uploading to Google Drive:', error)
      throw new Error('Failed to upload image to Google Drive')
    }
  }

  async updateInvoice(rowId: number, invoice: InvoiceData): Promise<void> {
    log.info(`updateInvoice - Actualizando fila ${rowId}...`)
    try {
      const values = [this.buildInvoiceRow(invoice)]

      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.sheetsId,
        range: `Invoices!A${rowId}:Y${rowId}`,
        valueInputOption: 'RAW',
        resource: { values },
      })

      log.info(`updateInvoice - Fila ${rowId} actualizada`)
    } catch (error) {
      log.error('updateInvoice - ERROR', error)
      throw new Error('Failed to update invoice in Google Sheets')
    }
  }

  async createUserSheet(sheetName: string): Promise<void> {
    try {
      await this.createSheet(sheetName)
    } catch (error) {
      log.error(`Error creating ${sheetName} sheet`, error)
      throw new Error(`Failed to create ${sheetName} sheet`)
    }
  }

  async createInvoicesSheet(): Promise<void> {
    try {
      await this.createSheet('Invoices', 0)
    } catch (error) {
      log.error('Error creating Invoices sheet:', error)
      throw new Error('Failed to create Invoices sheet')
    }
  }
}
