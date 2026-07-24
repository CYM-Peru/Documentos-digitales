#!/bin/bash

# List of API route files that still need migration
files=(
  "src/app/api/gastos-reparables/[id]/aprobar/route.ts"
  "src/app/api/invoices/route.ts"
  "src/app/api/invoices/[id]/route.ts"
  "src/app/api/invoices/[id]/assign-number/route.ts"
  "src/app/api/planillas-movilidad/ocr/route.ts"
  "src/app/api/gastos-reparables/ocr/route.ts"
  "src/app/api/gastos-reparables/[id]/route.ts"
  "src/app/api/planillas-movilidad/[id]/route.ts"
  "src/app/api/planillas-movilidad/route.ts"
  "src/app/api/gastos-reparables/route.ts"
  "src/app/api/planillas-movilidad/asociar/route.ts"
  "src/app/api/planillas-movilidad/bulk-actions/route.ts"
  "src/app/api/auth/password-recovery/request/route.ts"
  "src/app/api/users/route.ts"
  "src/app/api/invoices/[id]/ruc/route.ts"
  "src/app/api/planillas-movilidad/[id]/asignar-destino/route.ts"
  "src/app/api/saldos/[id]/route.ts"
  "src/app/api/gastos-reparables/bulk/route.ts"
  "src/app/api/gastos-reparables/[id]/asignar-destino/route.ts"
  "src/app/api/gastos-reparables/bulk-actions/route.ts"
  "src/app/api/auth/password-recovery/reset/route.ts"
  "src/app/api/saldos/route.ts"
  "src/app/api/saldos/[id]/movimientos/route.ts"
  "src/app/api/users/me/route.ts"
  "src/app/api/users/bulk/route.ts"
  "src/app/api/settings/notifications/route.ts"
  "src/app/api/settings/route.ts"
  "src/app/api/reports/security/route.ts"
  "src/app/api/auth/[...nextauth]/route.ts"
  "src/app/api/saldos/crear/route.ts"
  "src/app/api/public/invoices/route.ts"
  "src/app/api/public/invoices/[id]/route.ts"
  "src/app/api/planillas-movilidad/aprobadas-sin-asociar/route.ts"
  "src/app/api/users/[id]/route.ts"
  "src/app/api/sedes/route.ts"
  "src/app/api/invoices/[id]/revalidate/route.ts"
  "src/app/api/invoices/[id]/xml/route.ts"
  "src/app/api/planillas-movilidad/mis-planillas/route.ts"
  "src/app/api/planillas-movilidad/pendientes/route.ts"
  "src/app/api/settings/notifications/test/route.ts"
  "src/app/api/uploads/[...path]/route.ts"
  "src/app/api/users/bulk-actions/route.ts"
)

echo "Starting API route migration to logger..."
echo ""

migrated_count=0
skipped_count=0
error_count=0

for file in "${files[@]}"; do
  if [[ ! -f "$file" ]]; then
    echo "⏭️  Skipping $file (not found)"
    ((skipped_count++))
    continue
  fi

  # Check if already has logger import
  if grep -q "from '@/lib/logger'" "$file"; then
    echo "✅ Already migrated: $file"
    ((skipped_count++))
    continue
  fi

  # Extract route name for logger
  route_name=$(echo "$file" | sed 's|src/app/\(api/.*\)/route\.ts|\1|')

  echo "📝 Processing: $file"
  echo "   Route name: $route_name"

  # Create backup
  cp "$file" "$file.bak"

  # Add logger import (after the last regular import, before the first blank line or export)
  # Find the line number of the last import
  last_import_line=$(grep -n "^import " "$file" | tail -1 | cut -d: -f1)

  if [[ -z "$last_import_line" ]]; then
    echo "⚠️  No imports found in $file"
    rm "$file.bak"
    ((error_count++))
    continue
  fi

  # Insert logger import and const after last import
  sed -i "${last_import_line}a\\
\\
import { createLogger } from '@/lib/logger'\\
\\
const log = createLogger('$route_name')" "$file"

  # Replace console.log with log.info
  # Simple patterns without complex arguments
  sed -i "s/console\.log('/log.info('/g" "$file"
  sed -i 's/console\.log("/log.info("/g' "$file"
  sed -i 's/console\.log(`/log.info(`/g' "$file"

  # Replace console.error with log.error
  sed -i "s/console\.error('/log.error('/g" "$file"
  sed -i 's/console\.error("/log.error("/g' "$file"
  sed -i 's/console\.error(`/log.error(`/g' "$file"

  # Replace console.warn with log.warn
  sed -i "s/console\.warn('/log.warn('/g" "$file"
  sed -i 's/console\.warn("/log.warn("/g' "$file"
  sed -i 's/console\.warn(`/log.warn(`/g' "$file"

  # Remove common emoji prefixes from log messages
  sed -i "s/log\.\(info\|error\|warn\)('\([📄🤖✅❌⚠️💰📊🏢🧠🗄️💾📋📦✓🔒🎯🔍⏭️📸🧹💡🚀]+\) */log.\1('/g" "$file"
  sed -i 's/log\.\(info\|error\|warn\)("\([📄🤖✅❌⚠️💰📊🏢🧠🗄️💾📋📦✓🔒🎯🔍⏭️📸🧹💡🚀]+\) */log.\1("/g' "$file"

  # Check if migration was successful (file still has console statements?)
  remaining=$(grep -c "console\.\(log\|error\|warn\)" "$file" 2>/dev/null || echo "0")

  if [[ "$remaining" -gt "0" ]]; then
    echo "   ⚠️  $remaining console statements remaining (may need manual review)"
  else
    echo "   ✅ All console statements migrated"
  fi

  rm "$file.bak"
  ((migrated_count++))
done

echo ""
echo "═══════════════════════════════════════"
echo "Migration Summary:"
echo "  Migrated: $migrated_count"
echo "  Skipped:  $skipped_count"
echo "  Errors:   $error_count"
echo "═══════════════════════════════════════"
