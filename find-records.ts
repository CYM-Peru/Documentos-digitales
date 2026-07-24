import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const ids = [
  'cmmarcbc10001w99j0ilz1js6',
  'cmmard1ct0005w99j5s8nm4e1',
  'cmmarcxp40003w99jzkja6ejb'
]

async function main() {
  for (const id of ids) {
    console.log(`\n${'='.repeat(80)}`)
    console.log(`Searching for ID: ${id}`)
    console.log('='.repeat(80))
    
    const tables = [
      { name: 'Invoice', query: () => prisma.invoice.findUnique({ where: { id }, include: { user: { select: { name: true, email: true } }, organization: { select: { name: true } } } }) },
      { name: 'MovilidadPlanilla', query: () => prisma.movilidadPlanilla.findUnique({ where: { id }, include: { gastos: true, user: { select: { name: true, email: true } }, organization: { select: { name: true } } } }) },
      { name: 'GastoReparablePlanilla', query: () => prisma.gastoReparablePlanilla.findUnique({ where: { id }, include: { items: true, user: { select: { name: true, email: true } }, organization: { select: { name: true } } } }) },
      { name: 'User', query: () => prisma.user.findUnique({ where: { id }, include: { organization: { select: { name: true } }, sede: { select: { nombre: true } } } }) },
      { name: 'Sede', query: () => prisma.sede.findUnique({ where: { id } }) },
      { name: 'Organization', query: () => prisma.organization.findUnique({ where: { id } }) },
      { name: 'SaldoCajaChica', query: () => prisma.saldoCajaChica.findUnique({ where: { id } }) },
      { name: 'MovimientoSaldo', query: () => prisma.movimientoSaldo.findUnique({ where: { id } }) },
      { name: 'AuditLog', query: () => prisma.auditLog.findUnique({ where: { id } }) },
      { name: 'QuickActionToken', query: () => prisma.quickActionToken.findUnique({ where: { id } }) },
      { name: 'PasswordResetToken', query: () => prisma.passwordResetToken.findUnique({ where: { id } }) },
      { name: 'NotificationSettings', query: () => prisma.notificationSettings.findUnique({ where: { id } }) },
      { name: 'OrganizationSettings', query: () => prisma.organizationSettings.findUnique({ where: { id } }) },
      { name: 'PlanillaCorrelativo', query: () => prisma.planillaCorrelativo.findUnique({ where: { id } }) },
      { name: 'GastoReparableCorrelativo', query: () => prisma.gastoReparableCorrelativo.findUnique({ where: { id } }) },
      { name: 'SedeNotificationConfig', query: () => prisma.sedeNotificationConfig.findUnique({ where: { id } }) },
      { name: 'ApiKey', query: () => prisma.apiKey.findUnique({ where: { id } }) },
    ]
    
    let found = false
    for (const table of tables) {
      try {
        const result = await table.query()
        if (result) {
          console.log(`\n>>> FOUND in table: ${table.name}`)
          console.log(JSON.stringify(result, null, 2))
          found = true
          break
        }
      } catch (e: any) {
        console.error(`Error querying ${table.name}: ${e.message}`)
      }
    }
    
    if (!found) {
      console.log('NOT FOUND in any table')
    }
  }
  
  await prisma.$disconnect()
}

main().catch(e => {
  console.error(e)
  prisma.$disconnect()
  process.exit(1)
})
