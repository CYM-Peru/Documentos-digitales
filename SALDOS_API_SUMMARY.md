# Resumen de Implementación: API de Saldos de Caja Chica

## Archivos Creados

```
/opt/invoice-system/src/app/api/saldos/
├── route.ts                          # GET: Listar todos los saldos
├── crear/
│   └── route.ts                      # POST: Crear saldo inicial para usuario
├── [id]/
│   ├── route.ts                      # GET/PUT/DELETE: Gestión de saldo individual
│   └── movimientos/
│       └── route.ts                  # GET/POST: Historial y creación de movimientos
├── README.md                         # Documentación completa de la API
└── test-examples.sh                  # Script con ejemplos de uso con curl
```

## Endpoints Implementados

### 1. **GET /api/saldos**
- Lista todos los saldos disponibles
- **Permisos**: SUPER_ADMIN, STAFF, APROBADOR, ORG_ADMIN ven todo; USER_L1_TIENDAS solo ve el suyo
- Incluye últimos 5 movimientos por saldo
- Ordenados por nombre de tienda

### 2. **POST /api/saldos/crear**
- Crea saldo inicial para usuario de tienda
- **Permisos**: Solo SUPER_ADMIN, STAFF, ORG_ADMIN
- Validaciones:
  - Usuario debe tener rol USER_L1_TIENDAS
  - No debe tener saldo previo
  - Monto inicial debe ser positivo
- Crea automáticamente movimiento de ASIGNACION_INICIAL

### 3. **GET /api/saldos/[id]**
- Obtiene detalle completo de un saldo específico
- **Permisos**: SUPER_ADMIN, STAFF, APROBADOR, ORG_ADMIN pueden ver cualquiera; USER_L1_TIENDAS solo el suyo
- Incluye historial completo de movimientos
- Información detallada del usuario y sede

### 4. **PUT /api/saldos/[id]**
- Actualiza saldo (asignar, recargar, ajustar)
- **Permisos**: Solo SUPER_ADMIN, STAFF, ORG_ADMIN
- **Acciones disponibles**:
  - `ASIGNAR`: Establece monto inicial (resetea saldo)
  - `RECARGAR`: Suma al saldo actual y monto asignado
  - `AJUSTAR`: Ajuste manual (positivo o negativo)
- Validación de saldo no negativo
- Transacción atómica (saldo + movimiento)

### 5. **DELETE /api/saldos/[id]**
- Desactiva saldo (soft delete)
- **Permisos**: Solo SUPER_ADMIN
- No elimina datos, solo marca como inactivo

### 6. **GET /api/saldos/[id]/movimientos**
- Obtiene historial de movimientos con filtros avanzados
- **Permisos**: SUPER_ADMIN, STAFF, APROBADOR, ORG_ADMIN pueden ver cualquiera; USER_L1_TIENDAS solo el suyo
- **Filtros disponibles**:
  - `tipo`: Filtrar por TipoMovimientoSaldo
  - `fechaDesde`: Fecha desde (ISO 8601)
  - `fechaHasta`: Fecha hasta (ISO 8601)
  - `limit`: Paginación (número de registros)
  - `offset`: Paginación (registros a saltar)
- **Respuesta incluye**:
  - Lista de movimientos con información del usuario que lo realizó
  - Total de registros
  - Estadísticas (total movimientos, suma total)
  - Agrupación por tipo de movimiento
  - Información del saldo

### 7. **POST /api/saldos/[id]/movimientos**
- Crea movimiento manual (ajuste)
- **Permisos**: Solo SUPER_ADMIN, STAFF, ORG_ADMIN
- Permite ajustes positivos y negativos
- Validación de saldo no negativo
- Transacción atómica

## Tipos de Movimiento (TipoMovimientoSaldo)

```typescript
enum TipoMovimientoSaldo {
  ASIGNACION_INICIAL  // Asignación de monto inicial
  RECARGA             // Recarga de saldo
  DESCUENTO_PLANILLA  // Descuento por planilla de movilidad aprobada
  DESCUENTO_FACTURA   // Descuento por factura aprobada
  AJUSTE_MANUAL       // Ajuste manual por administrador
}
```

## Características Implementadas

### Seguridad
- Autenticación con NextAuth y getServerSession
- Control de acceso basado en roles (RBAC)
- Validación de permisos en cada endpoint
- Usuarios de tienda solo ven su propio saldo

### Integridad de Datos
- Transacciones atómicas con Prisma
- Validación de saldo no negativo
- Auditoría completa (quién y cuándo)
- Historial inmutable de movimientos

### Funcionalidad
- Paginación en listado de movimientos
- Filtros avanzados (tipo, fechas)
- Estadísticas agregadas
- Soft delete (desactivación sin pérdida de datos)

### Auditoría
- Cada movimiento registra:
  - Usuario que lo realizó (realizadoPorId)
  - Fecha y hora (createdAt)
  - Saldo anterior y nuevo
  - Referencia a documento origen (referenciaId, referenciaTipo)
  - Descripción detallada

## Flujo de Uso Típico

### 1. Configuración Inicial
```bash
# Crear saldo para usuario de tienda
POST /api/saldos/crear
{
  "userId": "clx...",
  "montoInicial": 5000.00,
  "nombreTienda": "Tienda Arica",
  "codLocal": "1"
}
```

### 2. Consulta de Saldos
```bash
# Listar todos los saldos (STAFF/ADMIN)
GET /api/saldos

# Ver detalle específico
GET /api/saldos/clx...
```

### 3. Gestión de Saldo
```bash
# Recargar saldo mensual
PUT /api/saldos/clx...
{
  "accion": "RECARGAR",
  "monto": 1000.00,
  "descripcion": "Recarga mensual enero 2026"
}

# Ajuste manual (corrección)
PUT /api/saldos/clx...
{
  "accion": "AJUSTAR",
  "monto": -50.00,
  "descripcion": "Corrección por error contable"
}
```

### 4. Consulta de Movimientos
```bash
# Ver historial completo
GET /api/saldos/clx.../movimientos

# Con filtros
GET /api/saldos/clx.../movimientos?tipo=DESCUENTO_PLANILLA&fechaDesde=2026-01-01&limit=50

# Paginación
GET /api/saldos/clx.../movimientos?limit=20&offset=20
```

### 5. Descuento Automático (en aprobación de planillas)
Cuando se aprueba una planilla de movilidad de un usuario USER_L1_TIENDAS:
- El sistema automáticamente:
  1. Valida que hay saldo suficiente
  2. Descuenta del saldo actual
  3. Crea movimiento de tipo DESCUENTO_PLANILLA
  4. Registra la referencia a la planilla aprobada

## Integración con Sistema Existente

### En el flujo de aprobación de planillas
```typescript
// Al aprobar planilla de usuario USER_L1_TIENDAS:
if (planilla.tipoOperacion === 'CAJA_CHICA') {
  // 1. Obtener saldo del usuario
  const saldo = await prisma.saldoCajaChica.findUnique({
    where: { userId: planilla.userId }
  })

  // 2. Validar saldo suficiente
  if (saldo.saldoActual < planilla.totalGeneral) {
    throw new Error('Saldo insuficiente')
  }

  // 3. Descontar y crear movimiento
  await prisma.$transaction([
    prisma.saldoCajaChica.update({
      where: { id: saldo.id },
      data: { saldoActual: saldo.saldoActual - planilla.totalGeneral }
    }),
    prisma.movimientoSaldo.create({
      data: {
        saldoId: saldo.id,
        tipo: 'DESCUENTO_PLANILLA',
        monto: -planilla.totalGeneral,
        saldoAnterior: saldo.saldoActual,
        saldoNuevo: saldo.saldoActual - planilla.totalGeneral,
        referenciaId: planilla.id,
        referenciaTipo: 'PLANILLA_MOVILIDAD',
        descripcion: `Planilla de movilidad ${planilla.nroPlanilla}`,
        realizadoPorId: session.user.id
      }
    })
  ])
}
```

## Validaciones Importantes

1. **Creación de saldo**:
   - Usuario debe existir y ser USER_L1_TIENDAS
   - No debe tener saldo previo
   - Monto inicial > 0

2. **Actualización de saldo**:
   - Solo STAFF/ADMIN pueden modificar
   - Validación de acción válida (ASIGNAR, RECARGAR, AJUSTAR)
   - Monto > 0
   - Saldo resultante no puede ser negativo

3. **Movimientos**:
   - Descripción requerida
   - Monto diferente de cero
   - Auditoría automática

4. **Consultas**:
   - Validación de permisos (staff ve todo, tiendas solo lo suyo)
   - Filtros validados antes de aplicar
   - Paginación con límites razonables

## Manejo de Errores

Códigos HTTP implementados:
- `200`: Operación exitosa
- `201`: Recurso creado exitosamente
- `400`: Datos inválidos o falta información
- `401`: No autenticado (sin sesión)
- `403`: No autorizado (sin permisos)
- `404`: Recurso no encontrado
- `500`: Error interno del servidor

Todos los errores incluyen mensaje descriptivo en español.

## Pruebas Recomendadas

1. **Crear saldo para usuario de tienda**
2. **Intentar crear saldo duplicado** (debe fallar)
3. **Recargar saldo**
4. **Ajustar saldo negativamente sin que quede negativo**
5. **Intentar ajuste que deje saldo negativo** (debe fallar)
6. **Ver historial completo de movimientos**
7. **Filtrar movimientos por tipo y fecha**
8. **Probar paginación**
9. **Usuario de tienda intenta ver saldo de otro** (debe fallar)
10. **Desactivar saldo**

## Próximos Pasos Sugeridos

1. Crear interfaz de usuario para gestión de saldos
2. Dashboard con gráficos de consumo por tienda
3. Alertas cuando saldo esté bajo (< 20% del asignado)
4. Reportes mensuales de uso de caja chica
5. Exportación de movimientos a Excel/PDF
6. Notificaciones por WhatsApp cuando se recarga saldo
7. Endpoint para reportes consolidados de todas las tiendas

## Documentación Adicional

Ver archivo completo: `/opt/invoice-system/src/app/api/saldos/README.md`
Ejemplos de uso: `/opt/invoice-system/src/app/api/saldos/test-examples.sh`

---

**Fecha de implementación**: 2026-01-12
**Autor**: Claude Code
**Versión**: 1.0.0
