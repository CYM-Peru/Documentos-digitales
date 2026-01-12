import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

// Usuarios de tiendas del Excel
const usuariosTiendas = [
  { telefono: '987940019', correo: 'tcasapalca@azaleia.com.pe', tienda: 'TDA OUTLET ARICA', region: 'LIMA' },
  { telefono: '976364133', correo: 'tarequipa1@azaleia.com.pe', tienda: 'MAP AREQUIPA TIENDA', region: 'PROVINCIA' },
  { telefono: '914028999', correo: 'tasia@azaleia.com.pe', tienda: 'TDA ASIA', region: 'LIMA' },
  { telefono: '994739493', correo: 'tchiclayo@azaleia.com.pe', tienda: 'TIENDA CHICLAYO NUEVO', region: 'PROVINCIA' },
  { telefono: '987983916', correo: 'tcusco@azaleia.com.pe', tienda: 'RP CUSCO', region: 'PROVINCIA' },
  { telefono: '987983885', correo: 'thuanuco@azaleia.com.pe', tienda: 'RP HUANUCO TIENDA', region: 'PROVINCIA' },
  { telefono: '940494809', correo: 'tica1@azaleia.com.pe', tienda: 'ICA EL SOL TIENDA', region: 'PROVINCIA' },
  { telefono: '997534220', correo: 'tjockey@azaleia.com.pe', tienda: 'JOCKEY PLAZA TIENDA', region: 'LIMA' },
  { telefono: '914028997', correo: 'tarequipa4@azaleia.com.pe', tienda: 'LAMBRAMANI AREQUIPA', region: 'PROVINCIA' },
  { telefono: '989014251', correo: 'tmallsur@azaleia.com.pe', tienda: 'MALL SUR TIENDA', region: 'LIMA' },
  { telefono: '997533113', correo: 'tmegaaza@azaleia.com.pe', tienda: 'MEGA AZALEIA TIENDA', region: 'LIMA' },
  { telefono: '997533865', correo: 'tmegaoly@azaleia.com.pe', tienda: 'MEGA OLYMPIKUS TIENDA', region: 'LIMA' },
  { telefono: '965407164', correo: 'topenpiura@azaleia.com.pe', tienda: 'OP PIURA TIENDA', region: 'PROVINCIA' },
  { telefono: '987979952', correo: 'tpzanorteaza@azaleia.com.pe', tienda: 'PLAZA NORTE AZALEIA TIENDA', region: 'LIMA' },
  { telefono: '992406680', correo: 'tpzanorteoly@azaleia.com.pe', tienda: 'PLAZA NORTE OLYMPIKUS TIENDA', region: 'LIMA' },
  { telefono: '986611392', correo: 'tsanborja1@azaleia.com.pe', tienda: 'RP PRIMAVERA TIENDA', region: 'LIMA' },
  { telefono: '964192541', correo: 'tpucallpa@azaleia.com.pe', tienda: 'RP PUCALLPA TIENDA', region: 'PROVINCIA' },
  { telefono: '987983938', correo: 'tpuruchucooly@azaleia.com.pe', tienda: 'OLY PURUCHUCO TIENDA', region: 'LIMA' },
  { telefono: '964192478', correo: 'tpiura3@azaleia.com.pe', tienda: 'RP PIURA TIENDA', region: 'PROVINCIA' },
  { telefono: '989116678', correo: 'tsanmiguel@azaleia.com.pe', tienda: 'SAN MIGUEL TIENDA', region: 'LIMA' },
  { telefono: '976364116', correo: 'tstaanita2@azaleia.com.pe', tienda: 'MAP STA. ANITA TIENDA', region: 'LIMA' },
  { telefono: '914028992', correo: 'ttrujillo5@azaleia.com.pe', tienda: 'TRUJILLO OLY', region: 'PROVINCIA' },
  { telefono: '991798387', correo: 'ttrujillo6@azaleia.com.pe', tienda: 'TRUJILLO PIZARRO', region: 'PROVINCIA' },
]

async function main() {
  console.log('=== CONFIGURACIÓN DE TIENDAS ===\n')

  // 1. Obtener organización
  const org = await prisma.organization.findFirst()
  if (!org) {
    console.error('No se encontró organización')
    process.exit(1)
  }
  console.log(`Organización: ${org.name} (${org.id})`)

  // 2. Crear sedes de tiendas
  console.log('\n--- Creando sedes ---')

  const sedeLima = await prisma.sede.upsert({
    where: { codigo: 'TIENDAS_LIMA' },
    update: { nombre: 'Tiendas Lima' },
    create: {
      nombre: 'Tiendas Lima',
      codigo: 'TIENDAS_LIMA',
      codLocal: 'LIMA',
      activa: true
    }
  })
  console.log(`✓ Sede creada: ${sedeLima.nombre} (${sedeLima.id})`)

  const sedeProvincia = await prisma.sede.upsert({
    where: { codigo: 'TIENDAS_PROVINCIA' },
    update: { nombre: 'Tiendas Provincia' },
    create: {
      nombre: 'Tiendas Provincia',
      codigo: 'TIENDAS_PROVINCIA',
      codLocal: 'PROVINCIA',
      activa: true
    }
  })
  console.log(`✓ Sede creada: ${sedeProvincia.nombre} (${sedeProvincia.id})`)

  // 3. Crear Nathalia Benites como APROBADOR
  console.log('\n--- Creando aprobadora Nathalia Benites ---')

  const passwordHash = await bcrypt.hash('Azaleia.2025', 10)

  const nathalia = await prisma.user.upsert({
    where: { email: 'nbenites@azaleia.com.pe' },
    update: {
      role: 'APROBADOR',
      active: true
    },
    create: {
      email: 'nbenites@azaleia.com.pe',
      username: 'NBENITES',
      name: 'Nathalia Benites',
      passwordHash,
      role: 'APROBADOR',
      organizationId: org.id,
      modulosPermitidos: ['PLANILLAS', 'RENDICIONES', 'CAJAS_CHICAS', 'GASTOS_REPARABLES'],
      active: true
    }
  })
  console.log(`✓ Aprobadora creada: ${nathalia.name} (${nathalia.email})`)

  // 4. Crear usuarios de tiendas
  console.log('\n--- Creando usuarios de tiendas ---')

  let creados = 0
  let actualizados = 0
  let errores = 0

  for (const usuario of usuariosTiendas) {
    try {
      const sedeId = usuario.region === 'LIMA' ? sedeLima.id : sedeProvincia.id
      const username = usuario.correo.split('@')[0].toUpperCase()

      const user = await prisma.user.upsert({
        where: { email: usuario.correo },
        update: {
          role: 'USER_L1_TIENDAS',
          sedeId,
          phone: `51${usuario.telefono}`,
          active: true,
          modulosPermitidos: ['PLANILLAS', 'CAJAS_CHICAS']
        },
        create: {
          email: usuario.correo,
          username,
          name: usuario.tienda,
          phone: `51${usuario.telefono}`,
          passwordHash,
          role: 'USER_L1_TIENDAS',
          organizationId: org.id,
          sedeId,
          modulosPermitidos: ['PLANILLAS', 'CAJAS_CHICAS'],
          active: true
        }
      })

      // Crear registro de saldo (inicialmente en 0, se asignará después)
      await prisma.saldoCajaChica.upsert({
        where: { userId: user.id },
        update: { nombreTienda: usuario.tienda },
        create: {
          userId: user.id,
          montoAsignado: 0,
          saldoActual: 0,
          nombreTienda: usuario.tienda,
          activo: true
        }
      })

      if (user.createdAt.getTime() > Date.now() - 5000) {
        creados++
        console.log(`  ✓ CREADO: ${usuario.tienda} (${usuario.correo}) - ${usuario.region}`)
      } else {
        actualizados++
        console.log(`  ↻ ACTUALIZADO: ${usuario.tienda} (${usuario.correo}) - ${usuario.region}`)
      }
    } catch (error) {
      errores++
      console.error(`  ✗ ERROR: ${usuario.correo} - ${error}`)
    }
  }

  // 5. Resumen
  console.log('\n=== RESUMEN ===')
  console.log(`Sedes creadas: 2 (Tiendas Lima, Tiendas Provincia)`)
  console.log(`Aprobadora: Nathalia Benites (nbenites@azaleia.com.pe)`)
  console.log(`Usuarios de tiendas:`)
  console.log(`  - Creados: ${creados}`)
  console.log(`  - Actualizados: ${actualizados}`)
  console.log(`  - Errores: ${errores}`)
  console.log(`  - Total: ${usuariosTiendas.length}`)

  // Listar todos los usuarios de tiendas
  const tiendas = await prisma.user.findMany({
    where: { role: 'USER_L1_TIENDAS' },
    include: { sede: true, saldoCajaChica: true },
    orderBy: { name: 'asc' }
  })

  console.log('\n=== USUARIOS DE TIENDAS REGISTRADOS ===')
  console.table(tiendas.map(t => ({
    email: t.email,
    tienda: t.name,
    sede: t.sede?.nombre || 'Sin sede',
    saldo: t.saldoCajaChica?.saldoActual || 0
  })))

  await prisma.$disconnect()
}

main().catch(console.error)
