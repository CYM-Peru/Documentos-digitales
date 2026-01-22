#!/usr/bin/env node

/**
 * Script para corregir planillas de movilidad con campos NULL
 * Afecta: [Item #], [Cantidad], [Precio Unitario], [Total Item], [Subtotal Factura]
 * También normaliza el estado a 'COMPLETED'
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
  console.log('=== CORRECCIÓN DE PLANILLAS CON CAMPOS NULL ===\n')

  const settings = await prisma.organizationSettings.findFirst({ where: { sqlServerEnabled: true } })
  if (!settings?.sqlServerHost) {
    console.log('❌ SQL Server no configurado')
    return
  }

  const pool = await sql.connect({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase,
    user: decrypt(settings.sqlServerUser),
    password: decrypt(settings.sqlServerPassword),
    port: settings.sqlServerPort || 1433,
    options: { encrypt: false, trustServerCertificate: true }
  })

  // 1. Corregir en CntCtaCajaChicaDocumentosIA
  console.log('1️⃣ Corrigiendo CntCtaCajaChicaDocumentosIA...')

  const fixCajaChica = await pool.request().query(`
    UPDATE [dbo].[CntCtaCajaChicaDocumentosIA]
    SET [Item #] = 1,
        [Cantidad] = 1,
        [Precio Unitario] = [Total Factura],
        [Total Item] = [Total Factura],
        [Subtotal Factura] = COALESCE([Subtotal Factura], [Total Factura]),
        [Estado] = 'COMPLETED',
        [CodMon] = COALESCE([CodMon], 'PEN')
    WHERE [Tipo Documento] = 'PLANILLA MOVILIDAD'
      AND ([Item #] IS NULL OR [Cantidad] IS NULL OR [Precio Unitario] IS NULL)
  `)
  console.log(`   Registros corregidos: ${fixCajaChica.rowsAffected[0]}`)

  // 2. Corregir en CntCtaRendicionDocumentosIA
  console.log('\n2️⃣ Corrigiendo CntCtaRendicionDocumentosIA...')

  const fixRendicion = await pool.request().query(`
    UPDATE [dbo].[CntCtaRendicionDocumentosIA]
    SET [Item #] = 1,
        [Cantidad] = 1,
        [Precio Unitario] = [Total Factura],
        [Total Item] = [Total Factura],
        [Subtotal Factura] = COALESCE([Subtotal Factura], [Total Factura]),
        [Estado] = 'COMPLETED',
        [CodMon] = COALESCE([CodMon], 'PEN')
    WHERE [Tipo Documento] = 'PLANILLA MOVILIDAD'
      AND ([Item #] IS NULL OR [Cantidad] IS NULL OR [Precio Unitario] IS NULL)
  `)
  console.log(`   Registros corregidos: ${fixRendicion.rowsAffected[0]}`)

  // 3. Verificar que no queden planillas con NULL
  console.log('\n3️⃣ Verificando que no queden NULLs...')

  const checkCaja = await pool.request().query(`
    SELECT COUNT(*) as count FROM [dbo].[CntCtaCajaChicaDocumentosIA]
    WHERE [Tipo Documento] = 'PLANILLA MOVILIDAD'
      AND ([Item #] IS NULL OR [Cantidad] IS NULL OR [Precio Unitario] IS NULL)
  `)

  const checkRend = await pool.request().query(`
    SELECT COUNT(*) as count FROM [dbo].[CntCtaRendicionDocumentosIA]
    WHERE [Tipo Documento] = 'PLANILLA MOVILIDAD'
      AND ([Item #] IS NULL OR [Cantidad] IS NULL OR [Precio Unitario] IS NULL)
  `)

  console.log(`   CajaChica con NULLs pendientes: ${checkCaja.recordset[0].count}`)
  console.log(`   Rendiciones con NULLs pendientes: ${checkRend.recordset[0].count}`)

  await pool.close()
  console.log('\n✅ Corrección completada')
}

main()
  .catch(e => console.error('Error:', e))
  .finally(() => prisma.$disconnect())
