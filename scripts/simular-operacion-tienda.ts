/**
 * SIMULACIÓN DE OPERACIÓN COMPLETA - TIENDAS
 *
 * Este script simula el flujo completo:
 * 1. Asignar saldo a una tienda
 * 2. Crear una planilla de movilidad
 * 3. Aprobar la planilla
 * 4. Verificar que el saldo se descontó
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('\n' + '='.repeat(60))
  console.log('   SIMULACIÓN DE OPERACIÓN COMPLETA - SISTEMA TIENDAS')
  console.log('='.repeat(60) + '\n')

  // Seleccionar tienda de prueba: Jockey Plaza
  const tienda = await prisma.user.findFirst({
    where: { email: 'tjockey@azaleia.com.pe' },
    include: {
      sede: true,
      saldoCajaChica: true
    }
  })

  if (!tienda) {
    console.error('❌ No se encontró la tienda Jockey Plaza')
    process.exit(1)
  }

  console.log('📍 TIENDA SELECCIONADA:')
  console.log(`   Nombre: ${tienda.name}`)
  console.log(`   Email: ${tienda.email}`)
  console.log(`   Sede: ${tienda.sede?.nombre || 'Sin sede'}`)
  console.log(`   Rol: ${tienda.role}`)

  // Obtener aprobadora
  const aprobadora = await prisma.user.findFirst({
    where: { email: 'aarroyo@azaleia.com.pe' }
  })

  if (!aprobadora) {
    console.error('❌ No se encontró la aprobadora Amanda Arroyo')
    process.exit(1)
  }

  // =====================================================
  // PASO 1: ASIGNAR SALDO INICIAL
  // =====================================================
  console.log('\n' + '-'.repeat(60))
  console.log('📋 PASO 1: ASIGNAR SALDO INICIAL')
  console.log('-'.repeat(60))

  const montoAsignado = 500.00
  console.log(`\n💵 Asignando S/ ${montoAsignado.toFixed(2)} a ${tienda.name}...`)

  let saldo = tienda.saldoCajaChica

  if (!saldo) {
    saldo = await prisma.saldoCajaChica.create({
      data: {
        userId: tienda.id,
        montoAsignado: montoAsignado,
        saldoActual: montoAsignado,
        nombreTienda: tienda.name || 'Jockey Plaza',
        activo: true
      }
    })
    console.log('   ✓ Saldo creado')
  } else {
    saldo = await prisma.saldoCajaChica.update({
      where: { id: saldo.id },
      data: {
        montoAsignado: montoAsignado,
        saldoActual: montoAsignado
      }
    })
    console.log('   ✓ Saldo actualizado')
  }

  // Registrar movimiento de asignación
  await prisma.movimientoSaldo.create({
    data: {
      saldoId: saldo.id,
      tipo: 'ASIGNACION_INICIAL',
      monto: montoAsignado,
      saldoAnterior: 0,
      saldoNuevo: montoAsignado,
      descripcion: 'Asignación inicial de saldo para tienda',
      realizadoPorId: aprobadora.id
    }
  })

  console.log(`\n   📊 SALDO DESPUÉS DE ASIGNACIÓN:`)
  console.log(`      Monto Asignado: S/ ${saldo.montoAsignado.toFixed(2)}`)
  console.log(`      Saldo Actual:   S/ ${saldo.saldoActual.toFixed(2)}`)

  // =====================================================
  // PASO 2: CREAR PLANILLA DE MOVILIDAD
  // =====================================================
  console.log('\n' + '-'.repeat(60))
  console.log('📋 PASO 2: CREAR PLANILLA DE MOVILIDAD')
  console.log('-'.repeat(60))

  // Obtener organización
  const org = await prisma.organization.findFirst()
  if (!org) {
    console.error('❌ No se encontró organización')
    process.exit(1)
  }

  // Generar número de planilla
  const correlativo = await prisma.planillaCorrelativo.findFirst({
    where: { serie: 'PM' }
  })

  let nroPlanilla = 'PM-100001'
  if (correlativo) {
    nroPlanilla = `PM-${correlativo.ultimoNumero + 1}`
    await prisma.planillaCorrelativo.update({
      where: { id: correlativo.id },
      data: { ultimoNumero: correlativo.ultimoNumero + 1 }
    })
  }

  const montoPlanilla = 45.50

  const planilla = await prisma.movilidadPlanilla.create({
    data: {
      nroPlanilla,
      organizationId: org.id,
      userId: tienda.id,
      nombresApellidos: tienda.name || 'Jockey Plaza',
      dni: '12345678',
      cargo: 'Encargado de Tienda',
      razonSocial: 'AZALEIA PERU S.A.C.',
      ruc: '20100047218',
      centroCosto: 'TIENDAS',
      periodo: 'ENERO 2026',
      fechaEmision: new Date(),
      totalGeneral: montoPlanilla,
      estadoAprobacion: 'PENDIENTE_APROBACION',
      tipoOperacion: 'CAJA_CHICA',
      nroCajaChica: '201837',
      gastos: {
        create: [
          {
            dia: 12,
            mes: 1,
            anio: 2026,
            fechaGasto: new Date(),
            origen: 'Tienda Jockey',
            destino: 'Almacén Central',
            motivo: 'Recojo de mercadería',
            montoViaje: 25.00,
            montoDia: 25.00
          },
          {
            dia: 12,
            mes: 1,
            anio: 2026,
            fechaGasto: new Date(),
            origen: 'Tienda Jockey',
            destino: 'Banco BCP',
            motivo: 'Depósito de ventas',
            montoViaje: 20.50,
            montoDia: 20.50
          }
        ]
      }
    },
    include: {
      gastos: true,
      user: true
    }
  })

  console.log(`\n   ✓ Planilla creada: ${planilla.nroPlanilla}`)
  console.log(`   📍 Creada por: ${planilla.user.name}`)
  console.log(`   💰 Monto Total: S/ ${planilla.totalGeneral.toFixed(2)}`)
  console.log(`   📋 Gastos registrados: ${planilla.gastos.length}`)
  planilla.gastos.forEach((g, i) => {
    console.log(`      ${i+1}. ${g.destino}: S/ ${g.montoViaje.toFixed(2)}`)
  })
  console.log(`   🔄 Estado: ${planilla.estadoAprobacion}`)

  // =====================================================
  // PASO 3: APROBAR PLANILLA (descontar saldo)
  // =====================================================
  console.log('\n' + '-'.repeat(60))
  console.log('📋 PASO 3: APROBAR PLANILLA')
  console.log('-'.repeat(60))

  // Obtener saldo actual antes de aprobar
  const saldoAntes = await prisma.saldoCajaChica.findUnique({
    where: { userId: tienda.id }
  })

  console.log(`\n   📊 SALDO ANTES DE APROBAR:`)
  console.log(`      Saldo Actual: S/ ${saldoAntes?.saldoActual.toFixed(2)}`)

  // Simular aprobación
  const saldoAnterior = saldoAntes!.saldoActual
  const saldoNuevo = saldoAnterior - montoPlanilla

  // Actualizar planilla como aprobada
  await prisma.movilidadPlanilla.update({
    where: { id: planilla.id },
    data: {
      estadoAprobacion: 'APROBADA',
      aprobadoPor: { connect: { id: aprobadora.id } },
      aprobadoEn: new Date()
    }
  })

  // Descontar saldo
  await prisma.saldoCajaChica.update({
    where: { userId: tienda.id },
    data: {
      saldoActual: saldoNuevo
    }
  })

  // Registrar movimiento
  await prisma.movimientoSaldo.create({
    data: {
      saldoId: saldo.id,
      tipo: 'DESCUENTO_PLANILLA',
      monto: -montoPlanilla,
      saldoAnterior: saldoAnterior,
      saldoNuevo: saldoNuevo,
      referenciaId: planilla.id,
      referenciaTipo: 'PLANILLA_MOVILIDAD',
      descripcion: `Planilla ${nroPlanilla} aprobada`,
      realizadoPorId: aprobadora.id
    }
  })

  console.log(`\n   ✓ Planilla APROBADA por ${aprobadora.name}`)
  console.log(`   📅 Fecha aprobación: ${new Date().toLocaleString('es-PE')}`)

  // =====================================================
  // PASO 4: VERIFICAR DESCUENTO DE SALDO
  // =====================================================
  console.log('\n' + '-'.repeat(60))
  console.log('📋 PASO 4: VERIFICAR DESCUENTO DE SALDO')
  console.log('-'.repeat(60))

  const saldoDespues = await prisma.saldoCajaChica.findUnique({
    where: { userId: tienda.id },
    include: {
      movimientos: {
        orderBy: { createdAt: 'desc' },
        take: 5
      }
    }
  })

  console.log(`\n   📊 COMPARACIÓN DE SALDOS:`)
  console.log(`      ┌─────────────────────────────────────┐`)
  console.log(`      │ Saldo Antes:     S/ ${saldoAnterior.toFixed(2).padStart(10)} │`)
  console.log(`      │ Monto Planilla:  S/ ${('-' + montoPlanilla.toFixed(2)).padStart(10)} │`)
  console.log(`      │ ─────────────────────────────────── │`)
  console.log(`      │ Saldo Después:   S/ ${saldoDespues?.saldoActual.toFixed(2).padStart(10)} │`)
  console.log(`      └─────────────────────────────────────┘`)

  console.log(`\n   📜 HISTORIAL DE MOVIMIENTOS:`)
  saldoDespues?.movimientos.forEach((m, i) => {
    const signo = m.monto >= 0 ? '+' : ''
    console.log(`      ${i+1}. [${m.tipo}] ${signo}S/ ${m.monto.toFixed(2)} → Saldo: S/ ${m.saldoNuevo.toFixed(2)}`)
    if (m.descripcion) console.log(`         "${m.descripcion}"`)
  })

  // =====================================================
  // RESUMEN FINAL
  // =====================================================
  console.log('\n' + '='.repeat(60))
  console.log('   ✅ SIMULACIÓN COMPLETADA EXITOSAMENTE')
  console.log('='.repeat(60))

  console.log(`
   RESUMEN:
   ─────────────────────────────────────────────────────────
   │ Tienda:              ${tienda.name?.padEnd(30)} │
   │ Saldo Inicial:       S/ ${montoAsignado.toFixed(2).padStart(26)} │
   │ Planilla Creada:     ${nroPlanilla.padEnd(30)} │
   │ Monto Descontado:    S/ ${montoPlanilla.toFixed(2).padStart(26)} │
   │ Saldo Final:         S/ ${saldoDespues?.saldoActual.toFixed(2).padStart(26)} │
   │ Estado Planilla:     ${'APROBADA'.padEnd(30)} │
   │ Aprobado por:        ${aprobadora.name?.padEnd(30)} │
   ─────────────────────────────────────────────────────────
  `)

  console.log('\n📱 Para ver esto en la app:')
  console.log('   1. Ingresa como admin a https://cockpit.azaleia.com.pe')
  console.log('   2. Selecciona "Caja Chica"')
  console.log('   3. Clic en botón "💰 Saldos Tiendas"')
  console.log('   4. Busca "Jockey" y verifica el saldo\n')

  await prisma.$disconnect()
}

main().catch(console.error)
