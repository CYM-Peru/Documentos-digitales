#!/usr/bin/env node

/**
 * Script para asignar caja chica a planillas aprobadas que no la tienen
 * Solo asigna a planillas donde el usuario tiene codLocal configurado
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
  console.log('🔍 Buscando planillas aprobadas sin caja chica asignada...\n')

  // Buscar planillas aprobadas sin caja chica ni rendición
  const planillasSinAsignar = await prisma.movilidadPlanilla.findMany({
    where: {
      estadoAprobacion: 'APROBADA',
      nroCajaChica: null,
      nroRendicion: null
    },
    include: {
      user: {
        select: {
          email: true,
          sede: {
            select: {
              nombre: true,
              codLocal: true
            }
          }
        }
      }
    },
    orderBy: { aprobadoEn: 'desc' }
  })

  console.log(`📋 Encontradas ${planillasSinAsignar.length} planillas sin asignar\n`)

  if (planillasSinAsignar.length === 0) {
    console.log('✅ No hay planillas pendientes de asignar')
    return
  }

  // Obtener settings para SQL Server
  const settings = await prisma.organizationSettings.findFirst({
    where: { sqlServerEnabled: true }
  })

  if (!settings?.sqlServerHost) {
    console.log('❌ SQL Server no configurado')
    return
  }

  // Conectar a SQL Server
  const pool = await sql.connect({
    server: decrypt(settings.sqlServerHost),
    database: settings.sqlServerDatabase,
    user: decrypt(settings.sqlServerUser),
    password: decrypt(settings.sqlServerPassword),
    port: settings.sqlServerPort || 1433,
    options: { encrypt: false, trustServerCertificate: true }
  })

  // Cache de cajas chicas por codLocal
  const cajasChicaCache = new Map()

  async function getCajaChica(codLocal) {
    if (cajasChicaCache.has(codLocal)) {
      return cajasChicaCache.get(codLocal)
    }

    const result = await pool.request()
      .input('CodLocal', sql.Int, parseInt(codLocal))
      .query(`
        SELECT TOP 1 CodLocal, NroRend, CodUserAsg, CodEstado
        FROM AZALEIAPERU.DBO.CntCtaCajaChica
        WHERE YEAR(FchReg) >= 2025
          AND CodEstado = '00'
          AND CodLocal = @CodLocal
        ORDER BY NroRend DESC
      `)

    const caja = result.recordset[0] || null
    cajasChicaCache.set(codLocal, caja)
    return caja
  }

  let actualizadas = 0
  let sinCodLocal = 0
  let sinCajaDisponible = 0

  for (const planilla of planillasSinAsignar) {
    const codLocal = planilla.user.sede?.codLocal

    if (!codLocal) {
      console.log(`⚠️ ${planilla.nroPlanilla} - Usuario sin codLocal (${planilla.user.email})`)
      sinCodLocal++
      continue
    }

    const cajaChica = await getCajaChica(codLocal)

    if (!cajaChica) {
      console.log(`⚠️ ${planilla.nroPlanilla} - No hay caja chica abierta para codLocal ${codLocal}`)
      sinCajaDisponible++
      continue
    }

    // Actualizar planilla
    await prisma.movilidadPlanilla.update({
      where: { id: planilla.id },
      data: {
        nroCajaChica: cajaChica.NroRend.toString(),
        tipoOperacion: 'CAJA_CHICA'
      }
    })

    console.log(`✅ ${planilla.nroPlanilla} → Caja ${cajaChica.NroRend} (codLocal: ${codLocal})`)
    actualizadas++
  }

  // Sincronizar a SQL Server las planillas actualizadas
  if (actualizadas > 0) {
    console.log('\n📤 Sincronizando a SQL Server...')

    const planillasActualizadas = await prisma.movilidadPlanilla.findMany({
      where: {
        estadoAprobacion: 'APROBADA',
        nroCajaChica: { not: null },
        tipoOperacion: 'CAJA_CHICA'
      },
      include: {
        user: { select: { email: true, sede: { select: { codLocal: true } } } }
      },
      orderBy: { aprobadoEn: 'desc' },
      take: actualizadas + 5  // Un poco más por si acaso
    })

    for (const p of planillasActualizadas) {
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
        console.log(`  ✅ ${p.nroPlanilla}`)
      } catch (e) {
        console.log(`  ❌ ${p.nroPlanilla}: ${e.message}`)
      }
    }
  }

  await pool.close()

  console.log('\n' + '═'.repeat(50))
  console.log(`✅ Actualizadas: ${actualizadas}`)
  console.log(`⚠️ Sin codLocal: ${sinCodLocal}`)
  console.log(`⚠️ Sin caja disponible: ${sinCajaDisponible}`)
}

main()
  .catch(e => console.error('Error:', e))
  .finally(() => prisma.$disconnect())
