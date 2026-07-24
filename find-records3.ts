import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // Sample IDs from each table to see the format
  console.log('=== SAMPLE IDs FROM EACH TABLE ===')
  
  const sampleInvoices: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.invoices ORDER BY "createdAt" DESC LIMIT 5`)
  console.log('\nInvoices (latest 5):')
  sampleInvoices.forEach(r => console.log(`  ${r.id}`))
  
  const samplePlanillas: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.movilidad_planillas ORDER BY "createdAt" DESC LIMIT 5`)
  console.log('\nMovilidadPlanillas (latest 5):')
  samplePlanillas.forEach(r => console.log(`  ${r.id}`))
  
  const sampleGastos: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.gasto_reparable_planillas ORDER BY "createdAt" DESC LIMIT 5`)
  console.log('\nGastoReparablePlanillas (latest 5):')
  sampleGastos.forEach(r => console.log(`  ${r.id}`))
  
  const sampleUsers: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.users LIMIT 5`)
  console.log('\nUsers (5):')
  sampleUsers.forEach(r => console.log(`  ${r.id}`))

  const sampleSaldos: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.saldo_caja_chica LIMIT 5`)
  console.log('\nSaldoCajaChica (5):')
  sampleSaldos.forEach(r => console.log(`  ${r.id}`))
  
  const sampleQAT: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.quick_action_tokens LIMIT 5`)
  console.log('\nQuickActionTokens (5):')
  sampleQAT.forEach(r => console.log(`  ${r.id}`))

  // Now search these IDs as foreign keys throughout all tables
  const ids = [
    'cmmarcbc10001w99j0ilz1js6',
    'cmmard1ct0005w99j5s8nm4e1',
    'cmmarcxp40003w99jzkja6ejb'
  ]
  
  console.log('\n=== SEARCHING IDs AS FOREIGN KEYS ===')
  
  for (const id of ids) {
    console.log(`\nSearching for ${id} as FK...`)
    
    // Search in invoices (userId, organizationId, duplicateOfId)
    const inv1: any[] = await prisma.$queryRawUnsafe(`SELECT id, "userId" FROM invoice_system.invoices WHERE "userId" = $1 LIMIT 1`, id)
    if (inv1.length) console.log(`  Found as invoices.userId`)
    
    const inv2: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.invoices WHERE "duplicateOfId" = $1 LIMIT 1`, id)
    if (inv2.length) console.log(`  Found as invoices.duplicateOfId`)
    
    // Search in movilidad_planillas (userId, aprobadoPorId)
    const mp1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.movilidad_planillas WHERE "userId" = $1 LIMIT 1`, id)
    if (mp1.length) console.log(`  Found as movilidad_planillas.userId`)
    
    const mp2: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.movilidad_planillas WHERE "aprobadoPorId" = $1 LIMIT 1`, id)
    if (mp2.length) console.log(`  Found as movilidad_planillas.aprobadoPorId`)
    
    // Search in gasto_reparable_planillas (userId, aprobadoPorId)
    const gr1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.gasto_reparable_planillas WHERE "userId" = $1 LIMIT 1`, id)
    if (gr1.length) console.log(`  Found as gasto_reparable_planillas.userId`)
    
    // Search in movilidad_gastos (planillaId)
    const mg1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.movilidad_gastos WHERE "planillaId" = $1 LIMIT 1`, id)
    if (mg1.length) console.log(`  Found as movilidad_gastos.planillaId`)
    
    // Search in gasto_reparable_items (planillaId)
    const gi1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.gasto_reparable_items WHERE "planillaId" = $1 LIMIT 1`, id)
    if (gi1.length) console.log(`  Found as gasto_reparable_items.planillaId`)
    
    // Search in quick_action_tokens (planillaId, approverId)
    const qt1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.quick_action_tokens WHERE "planillaId" = $1 LIMIT 1`, id)
    if (qt1.length) console.log(`  Found as quick_action_tokens.planillaId`)
    
    const qt2: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.quick_action_tokens WHERE "approverId" = $1 LIMIT 1`, id)
    if (qt2.length) console.log(`  Found as quick_action_tokens.approverId`)
    
    // Search in audit_logs (userId, targetId)
    const al1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.audit_logs WHERE "userId" = $1 OR "targetId" = $1 LIMIT 1`, id)
    if (al1.length) console.log(`  Found as audit_logs.userId or targetId`)
    
    // Search in movimientos_saldo (saldoId, referenciaId, realizadoPorId)
    const ms1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.movimientos_saldo WHERE "saldoId" = $1 OR "referenciaId" = $1 OR "realizadoPorId" = $1 LIMIT 1`, id)
    if (ms1.length) console.log(`  Found as movimientos_saldo FK`)
    
    // Search in users (organizationId, sedeId)
    const u1: any[] = await prisma.$queryRawUnsafe(`SELECT id FROM invoice_system.users WHERE "organizationId" = $1 OR "sedeId" = $1 LIMIT 1`, id)
    if (u1.length) console.log(`  Found as users FK`)
  }
  
  // Also do a full-text search across all text columns in invoices for these IDs
  console.log('\n=== SEARCHING IN TEXT FIELDS (invoices) ===')
  for (const id of ids) {
    const results: any[] = await prisma.$queryRawUnsafe(`
      SELECT id, "serieNumero", "invoiceNumber", "errorMessage", "nroRendicion"
      FROM invoice_system.invoices 
      WHERE "errorMessage" LIKE $1 
         OR "serieNumero" LIKE $1 
         OR "invoiceNumber" LIKE $1 
      LIMIT 3
    `, '%' + id + '%')
    if (results.length) {
      console.log(`  Found ${id} in invoice text fields:`, JSON.stringify(results))
    }
  }
  
  await prisma.$disconnect()
}

main().catch(e => {
  console.error(e)
  prisma.$disconnect()
  process.exit(1)
})
