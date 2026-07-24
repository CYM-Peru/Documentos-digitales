#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// List of API route files to process
const apiRoutes = [
  'src/app/api/planillas-movilidad/[id]/aprobar/route.ts',
  'src/app/api/cajas-chicas/route.ts',
  'src/app/api/gastos-reparables/[id]/aprobar/route.ts',
  'src/app/api/invoices/[id]/route.ts',
  'src/app/api/invoices/route.ts',
  'src/app/api/invoices/[id]/assign-number/route.ts',
  'src/app/api/planillas-movilidad/ocr/route.ts',
  'src/app/api/gastos-reparables/ocr/route.ts',
  'src/app/api/gastos-reparables/[id]/route.ts',
  'src/app/api/planillas-movilidad/[id]/route.ts',
  'src/app/api/planillas-movilidad/route.ts',
  'src/app/api/gastos-reparables/route.ts',
  'src/app/api/planillas-movilidad/asociar/route.ts',
  'src/app/api/planillas-movilidad/bulk-actions/route.ts',
  'src/app/api/auth/password-recovery/request/route.ts',
  'src/app/api/users/route.ts',
  'src/app/api/invoices/[id]/ruc/route.ts',
  'src/app/api/planillas-movilidad/[id]/asignar-destino/route.ts',
  'src/app/api/saldos/[id]/route.ts',
  'src/app/api/gastos-reparables/bulk/route.ts',
  'src/app/api/gastos-reparables/[id]/asignar-destino/route.ts',
  'src/app/api/gastos-reparables/bulk-actions/route.ts',
  'src/app/api/auth/password-recovery/reset/route.ts',
  'src/app/api/saldos/route.ts',
  'src/app/api/saldos/[id]/movimientos/route.ts',
  'src/app/api/users/me/route.ts',
  'src/app/api/users/bulk/route.ts',
  'src/app/api/settings/notifications/route.ts',
  'src/app/api/settings/route.ts',
  'src/app/api/reports/security/route.ts',
  'src/app/api/auth/[...nextauth]/route.ts',
  'src/app/api/saldos/crear/route.ts',
  'src/app/api/public/invoices/route.ts',
  'src/app/api/public/invoices/[id]/route.ts',
  'src/app/api/planillas-movilidad/aprobadas-sin-asociar/route.ts',
  'src/app/api/users/[id]/route.ts',
  'src/app/api/sedes/route.ts',
  'src/app/api/invoices/[id]/revalidate/route.ts',
  'src/app/api/invoices/[id]/xml/route.ts',
  'src/app/api/planillas-movilidad/mis-planillas/route.ts',
  'src/app/api/planillas-movilidad/pendientes/route.ts',
  'src/app/api/settings/notifications/test/route.ts',
  'src/app/api/uploads/[...path]/route.ts',
  'src/app/api/users/bulk-actions/route.ts',
];

function getRouteName(filePath) {
  // Extract route name from path for logger name
  // e.g., 'src/app/api/invoices/upload/route.ts' -> 'api/invoices/upload'
  const match = filePath.match(/src\/app\/(api\/.+?)\/route\.ts$/);
  return match ? match[1] : 'api/unknown';
}

function migrateFile(filePath) {
  const fullPath = path.join('/opt/invoice-system', filePath);

  if (!fs.existsSync(fullPath)) {
    console.log(`⏭️ Skipping ${filePath} (not found)`);
    return { changed: false };
  }

  let content = fs.readFileSync(fullPath, 'utf-8');
  const originalContent = content;

  // Check if already has logger import
  const hasLoggerImport = content.includes('from \'@/lib/logger\'');

  if (hasLoggerImport) {
    console.log(`✅ Already migrated: ${filePath}`);
    return { changed: false, alreadyMigrated: true };
  }

  const routeName = getRouteName(filePath);

  // Find the last import statement
  const importLines = content.split('\n');
  let lastImportIndex = -1;
  for (let i = 0; i < importLines.length; i++) {
    if (importLines[i].trim().startsWith('import ') && !importLines[i].includes('import type')) {
      lastImportIndex = i;
    }
  }

  if (lastImportIndex === -1) {
    console.log(`⚠️ No imports found in ${filePath}`);
    return { changed: false };
  }

  // Add logger import after last import
  importLines.splice(lastImportIndex + 1, 0, '', `import { createLogger } from '@/lib/logger'`, '', `const log = createLogger('${routeName}')`);
  content = importLines.join('\n');

  // Replace console.log statements
  content = content.replace(/console\.log\((['"`])([^'"]*?)(['"`])([,)])/g, (match, q1, msg, q2, end) => {
    // Remove emoji prefixes
    const cleanMsg = msg.replace(/^[📄🤖✅❌⚠️💰📊🏢🧠🗄️💾📋📦✓🔒🎯🔍⏭️📸🧹💡🚀]+\s*/, '');
    if (end === ',') {
      return `log.info('${cleanMsg}',`;
    }
    return `log.info('${cleanMsg}')`;
  });

  // Replace console.error
  content = content.replace(/console\.error\((['"`])([^'"]*?)(['"`])([,:])/g, (match, q1, msg, q2, end) => {
    const cleanMsg = msg.replace(/^[📄🤖✅❌⚠️💰📊🏢🧠🗄️💾📋📦✓🔒🎯🔍⏭️📸🧹💡🚀]+\s*/, '');
    if (end === ',') {
      return `log.error('${cleanMsg}',`;
    }
    return `log.error('${cleanMsg}',`;
  });

  // Replace console.warn
  content = content.replace(/console\.warn\((['"`])([^'"]*?)(['"`])([,)])/g, (match, q1, msg, q2, end) => {
    const cleanMsg = msg.replace(/^[📄🤖✅❌⚠️💰📊🏢🧠🗄️💾📋📦✓🔒🎯🔍⏭️📸🧹💡🚀]+\s*/, '');
    if (end === ',') {
      return `log.warn('${cleanMsg}',`;
    }
    return `log.warn('${cleanMsg}')`;
  });

  // Count changes
  const consoleMatches = originalContent.match(/console\.(log|error|warn|debug)/g) || [];
  const remaining = content.match(/console\.(log|error|warn|debug)/g) || [];

  if (content !== originalContent) {
    fs.writeFileSync(fullPath, content, 'utf-8');
    console.log(`✏️ Updated: ${filePath} (${consoleMatches.length} console -> ${consoleMatches.length - remaining.length} logger, ${remaining.length} remaining)`);
    return { changed: true, converted: consoleMatches.length - remaining.length, remaining: remaining.length };
  }

  return { changed: false };
}

// Process all files
console.log('Starting migration...\n');
let totalProcessed = 0;
let totalChanged = 0;
let totalAlreadyMigrated = 0;

for (const file of apiRoutes) {
  const result = migrateFile(file);
  totalProcessed++;
  if (result.changed) totalChanged++;
  if (result.alreadyMigrated) totalAlreadyMigrated++;
}

console.log(`\n📊 Summary:`);
console.log(`   Total files processed: ${totalProcessed}`);
console.log(`   Files changed: ${totalChanged}`);
console.log(`   Already migrated: ${totalAlreadyMigrated}`);
console.log(`   No changes needed: ${totalProcessed - totalChanged - totalAlreadyMigrated}`);
