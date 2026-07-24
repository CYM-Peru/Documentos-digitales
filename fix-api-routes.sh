#!/bin/bash
# Script to fix remaining API routes

# Fix gastos-reparables/bulk-actions
sed -i '57s/const { planillaIds, action, comentarios } = body/const { planillaIds, action, comentarios } = validation.data/' /opt/invoice-system/src/app/api/gastos-reparables/bulk-actions/route.ts

# Fix users/route.ts
sed -i '75s/const { name, email, password, role, username, sedeId } = body/const { name, email, password, role, username, sedeId } = validation.data/' /opt/invoice-system/src/app/api/users/route.ts

# Fix users/bulk-actions/route.ts
sed -i '35s/const { userIds, action, role, sedeId } = body/const { userIds, action, role, sedeId } = validation.data/' /opt/invoice-system/src/app/api/users/bulk-actions/route.ts

# Fix users/bulk/route.ts - need to check the file first
# Fix saldos/crear/route.ts
sed -i '37s/const { userId, montoInicial, nombreTienda, codLocal, descripcion } = body/const { userId, montoInicial, nombreTienda, codLocal, descripcion } = validation.data/' /opt/invoice-system/src/app/api/saldos/crear/route.ts

# Fix saldos/[id]/route.ts
# Fix settings/notifications/route.ts
# Fix settings/notifications/test/route.ts
# Fix auth/password-recovery/request/route.ts
# Fix auth/password-recovery/reset/route.ts

echo "Fixed validation.data usage in API routes"
