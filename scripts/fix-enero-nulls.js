#!/usr/bin/env node

/**
 * Script para corregir:
 * 1. Email truncado (jachuy@azaleia.com.p → jachuy@azaleia.com.pe)
 * 2. IGV NULL → 0 para recibos por honorarios
 * 3. Subtotal NULL donde hay Total
 */

const { PrismaClient } = require('@prisma/client')
const CryptoJS = require('crypto-js')
const sql = require('mssql')

const prisma = new PrismaClient()
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY

function decrypt(text) {
  if (!text) return ''
  const bytes = CryptoJS.AES.decrypt(text, ENCRYPTION_KEY)
  return bytes.toString(CryptoJS.enc.Utf8)
}

async function main() {
  const settings = await prisma.organizationSettings.findFirst()
  const pool = await sql.connect({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase,
    user: decrypt(settings.sqlServerUser),
    password: decrypt(settings.sqlServerPassword),
    port: settings.sqlServerPort || 1433,
    options: { encrypt: false, trustServerCertificate: true }
  })

  console.log('=== CORRECCIONES SQL SERVER ===\n')

  // 1. Corregir email truncado
  console.log('1️⃣ Corrigiendo email truncado...')
  const fixEmail = await pool.request().query(`
    UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
    SET [Usuario] = 'jachuy@azaleia.com.pe'
    WHERE [Usuario] = 'jachuy@azaleia.com.p'
  `)
  console.log(`   Emails corregidos en CajaChica: ${fixEmail.rowsAffected[0]}`)

  const fixEmail2 = await pool.request().query(`
    UPDATE [dbo].[CntCtaRendicionDocumentosIA]
    SET [Usuario] = 'jachuy@azaleia.com.pe'
    WHERE [Usuario] = 'jachuy@azaleia.com.p'
  `)
  console.log(`   Emails corregidos en Rendiciones: ${fixEmail2.rowsAffected[0]}`)

  // 2. Corregir IGV NULL → 0 para documentos de enero
  console.log('\n2️⃣ Corrigiendo IGV NULL → 0 (documentos enero)...')

  const fixIGV1 = await pool.request().query(`
    UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
    SET [IGV] = 0
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND [IGV] IS NULL
      AND [Tipo Documento] NOT LIKE '%PLANILLA%'
  `)
  console.log(`   IGV corregidos en CajaChica: ${fixIGV1.rowsAffected[0]}`)

  const fixIGV2 = await pool.request().query(`
    UPDATE [dbo].[CntCtaRendicionDocumentosIA]
    SET [IGV] = 0
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND [IGV] IS NULL
      AND [Tipo Documento] NOT LIKE '%PLANILLA%'
  `)
  console.log(`   IGV corregidos en Rendiciones: ${fixIGV2.rowsAffected[0]}`)

  // 3. Corregir Subtotal NULL (calcular desde Total - IGV)
  console.log('\n3️⃣ Corrigiendo Subtotal NULL (donde hay Total)...')

  const fixSub1 = await pool.request().query(`
    UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
    SET [Subtotal Factura] = [Total Factura] - ISNULL([IGV], 0)
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND [Subtotal Factura] IS NULL
      AND [Total Factura] IS NOT NULL
      AND [Tipo Documento] NOT LIKE '%PLANILLA%'
  `)
  console.log(`   Subtotales corregidos en CajaChica: ${fixSub1.rowsAffected[0]}`)

  const fixSub2 = await pool.request().query(`
    UPDATE [dbo].[CntCtaRendicionDocumentosIA]
    SET [Subtotal Factura] = [Total Factura] - ISNULL([IGV], 0)
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND [Subtotal Factura] IS NULL
      AND [Total Factura] IS NOT NULL
      AND [Tipo Documento] NOT LIKE '%PLANILLA%'
  `)
  console.log(`   Subtotales corregidos en Rendiciones: ${fixSub2.rowsAffected[0]}`)

  // 4. Agregar CodMon = 'PEN' donde está NULL
  console.log('\n4️⃣ Agregando CodMon donde está NULL...')

  const fixMon1 = await pool.request().query(`
    UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
    SET [CodMon] = 'PEN'
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND ([CodMon] IS NULL OR [CodMon] = '')
  `)
  console.log(`   CodMon corregidos en CajaChica: ${fixMon1.rowsAffected[0]}`)

  const fixMon2 = await pool.request().query(`
    UPDATE [dbo].[CntCtaRendicionDocumentosIA]
    SET [CodMon] = 'PEN'
    WHERE [Fecha] >= '2026-01-01' AND [Fecha] < '2026-02-01'
      AND ([CodMon] IS NULL OR [CodMon] = '')
  `)
  console.log(`   CodMon corregidos en Rendiciones: ${fixMon2.rowsAffected[0]}`)

  await pool.close()
  console.log('\n✅ Correcciones completadas')
}

main()
  .catch(e => console.error('Error:', e))
  .finally(() => prisma.$disconnect())
