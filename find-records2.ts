import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // First verify the DB connection works by counting records in main tables
  console.log('=== TABLE RECORD COUNTS ===')
  const counts = await Promise.all([
    prisma.invoice.count().then(c => ({ table: 'Invoice', count: c })),
    prisma.movilidadPlanilla.count().then(c => ({ table: 'MovilidadPlanilla', count: c })),
    prisma.gastoReparablePlanilla.count().then(c => ({ table: 'GastoReparablePlanilla', count: c })),
    prisma.user.count().then(c => ({ table: 'User', count: c })),
    prisma.sede.count().then(c => ({ table: 'Sede', count: c })),
    prisma.organization.count().then(c => ({ table: 'Organization', count: c })),
    prisma.saldoCajaChica.count().then(c => ({ table: 'SaldoCajaChica', count: c })),
    prisma.auditLog.count().then(c => ({ table: 'AuditLog', count: c })),
    prisma.quickActionToken.count().then(c => ({ table: 'QuickActionToken', count: c })),
    prisma.apiKey.count().then(c => ({ table: 'ApiKey', count: c })),
    prisma.movimientoSaldo.count().then(c => ({ table: 'MovimientoSaldo', count: c })),
  ])
  for (const c of counts) {
    console.log(`  ${c.table}: ${c.count} records`)
  }
  
  // Now try raw SQL partial match search across all tables
  const ids = [
    'cmmarcbc10001w99j0ilz1js6',
    'cmmard1ct0005w99j5s8nm4e1',
    'cmmarcxp40003w99jzkja6ejb'
  ]
  
  console.log('\n=== RAW SQL SEARCH ===')
  
  const tablesWithIdColumn = [
    'invoices', 'movilidad_planillas', 'gasto_reparable_planillas', 
    'users', 'sedes', 'organizations', 'saldo_caja_chica',
    'audit_logs', 'quick_action_tokens', 'api_keys', 'movimientos_saldo',
    'notification_settings', 'organization_settings', 'planilla_correlativos',
    'gasto_reparable_correlativos', 'sede_notification_configs', 'password_reset_tokens'
  ]
  
  for (const id of ids) {
    console.log(`\nSearching for: ${id}`)
    for (const table of tablesWithIdColumn) {
      try {
        const result: any[] = await prisma.$queryRawUnsafe(
          `SELECT * FROM invoice_system."${table}" WHERE id = $1`,
          id
        )
        if (result.length > 0) {
          console.log(`  >>> FOUND in ${table}:`)
          console.log(JSON.stringify(result[0], null, 2))
        }
      } catch (e: any) {
        // table might not exist, skip
      }
    }
    
    // Also search by partial match (LIKE) in case of truncation
    const prefix = id.substring(0, 15)
    for (const table of tablesWithIdColumn) {
      try {
        const result: any[] = await prisma.$queryRawUnsafe(
          `SELECT id FROM invoice_system."${table}" WHERE id LIKE $1 LIMIT 3`,
          prefix + '%'
        )
        if (result.length > 0) {
          console.log(`  >>> PARTIAL MATCH (prefix: ${prefix}%) in ${table}:`)
          for (const r of result) {
            console.log(`    id: ${r.id}`)
          }
        }
      } catch (e: any) {
        // skip
      }
    }
  }
  
  await prisma.$disconnect()
}

main().catch(e => {
  console.error(e)
  prisma.$disconnect()
  process.exit(1)
})
