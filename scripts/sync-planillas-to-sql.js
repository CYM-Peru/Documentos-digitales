#!/usr/bin/env node

/**
 * Script para sincronizar planillas de movilidad a SQL Server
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
  const nros = process.argv.slice(2)

  if (nros.length === 0) {
    console.log('Uso: node sync-planillas-to-sql.js 2026-083 2026-084 ...')
    console.log('O: node sync-planillas-to-sql.js --all (sincroniza todas las aprobadas con caja chica)')
    return
  }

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

  let planillas
  if (nros[0] === '--all') {
    planillas = await prisma.movilidadPlanilla.findMany({
      where: {
        estadoAprobacion: 'APROBADA',
        nroCajaChica: { not: null }
      },
      include: {
        user: { select: { email: true, sede: { select: { codLocal: true } } } }
      },
      orderBy: { aprobadoEn: 'desc' },
      take: 50
    })
  } else {
    planillas = await prisma.movilidadPlanilla.findMany({
      where: { nroPlanilla: { in: nros } },
      include: {
        user: { select: { email: true, sede: { select: { codLocal: true } } } }
      }
    })
  }

  console.log(`📤 Sincronizando ${planillas.length} planillas a SQL Server...\n`)

  for (const p of planillas) {
    if (!p.nroCajaChica) {
      console.log(`⚠️ ${p.nroPlanilla} - Sin caja chica asignada`)
      continue
    }

    try {
      const totalFactura = p.totalGeneral || 0
      await pool.request()
        .input('ID', p.id)
        .input('Fecha', p.fechaEmision || p.createdAt)
        .input('Estado', 'COMPLETED')
        .input('RUCEmisor', p.ruc || '90000000004')
        .input('RazonSocialEmisor', p.razonSocial || 'CALZADOS AZALEIA PERU S.A.')
        .input('SerieNumero', p.nroPlanilla || '')
        .input('TipoDocumento', 'PLANILLA MOVILIDAD')
        .input('CantidadItems', 1)
        .input('ItemNumero', sql.Float, 1)
        .input('Cantidad', sql.Float, 1)
        .input('DescripcionProducto', 'Gastos de movilidad - ' + p.nombresApellidos)
        .input('PrecioUnitario', sql.Float, totalFactura)
        .input('TotalItem', sql.Float, totalFactura)
        .input('SubtotalFactura', sql.Float, totalFactura)
        .input('IGV', sql.Float, 0)
        .input('TotalFactura', sql.Float, totalFactura)
        .input('Moneda', 'PEN')
        .input('CodMon', 'PEN')
        .input('SUNATVerificado', 0)
        .input('NroRend', parseInt(p.nroCajaChica) || null)
        .input('Usuario', p.user.email)
        .input('CodLocal', parseInt(p.user.sede?.codLocal) || null)
        .query(`
          MERGE INTO [dbo].[CntCtaCajaChicaDocumentosIA] AS target
          USING (SELECT @ID AS ID) AS source
          ON target.[ID] = source.ID
          WHEN MATCHED THEN
            UPDATE SET
              [Fecha] = @Fecha,
              [Estado] = @Estado,
              [Serie-Número] = @SerieNumero,
              [Cantidad Items] = @CantidadItems,
              [Item #] = @ItemNumero,
              [Cantidad] = @Cantidad,
              [Descripción Producto] = @DescripcionProducto,
              [Precio Unitario] = @PrecioUnitario,
              [Total Item] = @TotalItem,
              [Subtotal Factura] = @SubtotalFactura,
              [IGV] = @IGV,
              [Total Factura] = @TotalFactura,
              [CodMon] = @CodMon,
              [NroRend] = @NroRend,
              [CodLocal] = @CodLocal
          WHEN NOT MATCHED THEN
            INSERT ([ID], [Fecha], [Estado], [RUC Emisor], [Razón Social Emisor], [Serie-Número],
                    [Tipo Documento], [Cantidad Items], [Item #], [Cantidad], [Descripción Producto],
                    [Precio Unitario], [Total Item], [Subtotal Factura], [IGV], [Total Factura],
                    [Moneda], [CodMon], [SUNAT Verificado], [NroRend], [Usuario], [CodLocal])
            VALUES (@ID, @Fecha, @Estado, @RUCEmisor, @RazonSocialEmisor, @SerieNumero,
                    @TipoDocumento, @CantidadItems, @ItemNumero, @Cantidad, @DescripcionProducto,
                    @PrecioUnitario, @TotalItem, @SubtotalFactura, @IGV, @TotalFactura,
                    @Moneda, @CodMon, @SUNATVerificado, @NroRend, @Usuario, @CodLocal);
        `)
      console.log(`✅ ${p.nroPlanilla} → Caja ${p.nroCajaChica}`)
    } catch (e) {
      console.log(`❌ ${p.nroPlanilla}: ${e.message}`)
    }
  }

  await pool.close()
  console.log('\n✅ Sincronización completada')
}

main()
  .catch(e => console.error('Error:', e))
  .finally(() => prisma.$disconnect())
