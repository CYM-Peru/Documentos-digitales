import { PrismaClient } from '@prisma/client'
import sql from 'mssql'
import CryptoJS from 'crypto-js'

const prisma = new PrismaClient()
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || ''

function decrypt(encryptedText: string): string {
  try {
    const bytes = CryptoJS.AES.decrypt(encryptedText, ENCRYPTION_KEY)
    return bytes.toString(CryptoJS.enc.Utf8)
  } catch { return '' }
}

async function main() {
  const settings = await prisma.organizationSettings.findFirst({
    where: { sqlServerEnabled: true }
  })
  if (!settings) { console.error('No SQL Server config'); process.exit(1) }

  const config: sql.config = {
    server: settings.sqlServerHost ? decrypt(settings.sqlServerHost) : '',
    database: settings.sqlServerDatabase || '',
    user: settings.sqlServerUser ? decrypt(settings.sqlServerUser) : '',
    password: settings.sqlServerPassword ? decrypt(settings.sqlServerPassword) : '',
    port: settings.sqlServerPort || 1433,
    options: { encrypt: settings.sqlServerEncrypt, trustServerCertificate: settings.sqlServerTrustCert }
  }

  const pool = await sql.connect(config)
  
  console.log('=== CAJAS CHICAS ABIERTAS 2025 ===')
  const cajasChicas = await pool.request().query(`
    SELECT a.codlocal, a.NroRend, a.CodUserAsg, a.CodEstado, b.DesEmpresa 
    FROM azaleiaperu.dbo.CntCtaCajaChica a
    LEFT JOIN azaleiaperu.dbo.MaeEmpresas b ON a.codlocal = b.CodEmpresa
    WHERE a.CodEstado = '00' AND year(a.fchreg) >= 2025
    ORDER BY a.codlocal
  `)
  console.table(cajasChicas.recordset)
  
  console.log('\n=== TODAS LAS EMPRESAS/TIENDAS ===')
  const empresas = await pool.request().query(`
    SELECT CodEmpresa, DesEmpresa FROM azaleiaperu.dbo.MaeEmpresas ORDER BY CodEmpresa
  `)
  console.table(empresas.recordset)

  await pool.close()
  await prisma.$disconnect()
}

main().catch(console.error)
