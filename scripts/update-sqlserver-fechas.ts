import { PrismaClient } from '@prisma/client'
import sql from 'mssql'
import CryptoJS from 'crypto-js'

const prisma = new PrismaClient()
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || ''

function decrypt(encryptedText: string): string {
  try {
    const bytes = CryptoJS.AES.decrypt(encryptedText, ENCRYPTION_KEY)
    return bytes.toString(CryptoJS.enc.Utf8)
  } catch {
    return ''
  }
}

async function main() {
  const settings = await prisma.organizationSettings.findFirst({
    where: { sqlServerEnabled: true }
  })

  if (!settings) {
    console.error('No hay configuración de SQL Server')
    process.exit(1)
  }

  const config: sql.config = {
    server: settings.sqlServerHost ? decrypt(settings.sqlServerHost) : '',
    database: settings.sqlServerDatabase || '',
    user: settings.sqlServerUser ? decrypt(settings.sqlServerUser) : '',
    password: settings.sqlServerPassword ? decrypt(settings.sqlServerPassword) : '',
    port: settings.sqlServerPort || 1433,
    options: {
      encrypt: settings.sqlServerEncrypt,
      trustServerCertificate: settings.sqlServerTrustCert,
    }
  }

  console.log('Conectando a SQL Server:', config.server, config.database)
  const pool = await sql.connect(config)

  const updates = [
    { id: 'cmj1ubryy0010r82lh1jh4wl6', fecha: '2026-01-03' },
    { id: 'cmj1ynr7f0015r82lddwkdymb', fecha: '2026-01-01' },
    { id: 'cmj357uqs0002al00ornllf5e', fecha: '2026-01-01' },
    { id: 'cmjt0692s0002b4tftdudfefd', fecha: '2026-01-02' },
    { id: 'cmjueumpq0002r9syccehvtw8', fecha: '2026-01-02' },
  ]

  console.log('Actualizando fechas en CntCtaCajaChicaDocumentosIA...')
  
  for (const u of updates) {
    const result = await pool.request()
      .input('ID', sql.NVarChar(255), u.id)
      .input('Fecha', sql.DateTime, new Date(u.fecha))
      .query(`UPDATE [dbo].[CntCtaCajaChicaDocumentosIA] SET [Fecha] = @Fecha WHERE [ID] = @ID`)
    
    console.log(`  ${u.id}: ${result.rowsAffected[0]} fila(s) -> ${u.fecha}`)
  }

  console.log('\nVerificando:')
  const check = await pool.request().query(`
    SELECT [ID], CONVERT(varchar, [Fecha], 23) as Fecha, [Total Factura] as Monto
    FROM [dbo].[CntCtaCajaChicaDocumentosIA]
    WHERE [ID] IN (
      'cmjt0692s0002b4tftdudfefd',
      'cmjueumpq0002r9syccehvtw8',
      'cmj357uqs0002al00ornllf5e',
      'cmj1ynr7f0015r82lddwkdymb',
      'cmj1ubryy0010r82lh1jh4wl6'
    )
    ORDER BY [Fecha]
  `)
  
  console.table(check.recordset)

  await pool.close()
  await prisma.$disconnect()
}

main().catch(console.error)
