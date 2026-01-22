# Guía de Seguridad - Invoice System

## Prácticas de Seguridad Implementadas

### Autenticación
- Contraseñas: mínimo 12 caracteres, mayúsculas, minúsculas y números
- Sesiones JWT con duración de 1 día (no 30)
- Cookies con httpOnly, sameSite, secure
- Rate limiting en login y password reset (3-5 intentos/minuto)

### Autorización
- Verificación de organizationId en todas las operaciones (previene IDOR)
- Roles: SUPER_ADMIN, ORG_ADMIN, VERIFICADOR, APROBADOR, STAFF, USER_L1/L2/L3
- Permisos granulares por módulo

### Protección de Datos
- Credenciales encriptadas en BD (AES-256)
- Sanitización de inputs (previene XSS)
- Parámetros en queries SQL (previene SQL injection)
- Logs sin datos sensibles

### Headers de Seguridad
- Content-Security-Policy
- X-Content-Type-Options: nosniff
- X-Frame-Options: DENY
- X-XSS-Protection
- Referrer-Policy

### Rate Limiting
| Endpoint | Límite |
|----------|--------|
| Login | 5/minuto |
| Password reset | 3/hora |
| Upload | 30/minuto |
| Bulk actions | 10/minuto |

### Validación de Uploads
- Tamaño máximo: 10MB
- Tipos permitidos: JPEG, PNG, GIF, WebP, HEIC, PDF
- Validación de magic bytes

## Para Desarrolladores

### NO hacer:
```typescript
// MAL - SQL injection
const query = `SELECT * FROM users WHERE id = '${userId}'`

// MAL - XSS
element.innerHTML = userInput

// MAL - Datos sensibles en logs
console.log('User:', { email, password, token })

// MAL - Sin verificar organización
const invoice = await prisma.invoice.findUnique({ where: { id } })
```

### SÍ hacer:
```typescript
// BIEN - Parámetros
request.input('userId', sql.NVarChar, userId)

// BIEN - Sanitizar
import { sanitizeText } from '@/lib/sanitize'
const clean = sanitizeText(userInput)

// BIEN - Logs seguros
import { safeLog } from '@/lib/safe-log'
safeLog.info('User:', { email, userId })

// BIEN - Verificar organización
const invoice = await prisma.invoice.findUnique({ where: { id } })
if (invoice.organizationId !== session.user.organizationId) {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
}
```

### Auditoría
Usar el servicio de auditoría para acciones críticas:
```typescript
import { logCrud, logBulk } from '@/services/audit'

// Después de eliminar
await logCrud('INVOICE_DELETE', session, { type: 'Invoice', id }, request)

// Operaciones bulk
await logBulk('PLANILLA_BULK_APPROVE', session, 'MovilidadPlanilla', ids, request)
```

## Reporte de Vulnerabilidades

Reportar a: seguridad@azaleia.com.pe

## Actualizaciones Pendientes

- [ ] Actualizar Next.js a 14.2.35+ (vulnerabilidades críticas)
- [ ] Actualizar nodemailer a 7.0.11+
- [ ] Actualizar aws-sdk a v3
