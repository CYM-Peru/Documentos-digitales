# Guía de Pruebas para API de Saldos de Caja Chica

## Casos de Prueba Recomendados

### 1. Crear Saldo Inicial

**Caso exitoso:**
```bash
POST /api/saldos/crear
{
  "userId": "USER_ID_VALIDO_TIENDA",
  "montoInicial": 5000.00,
  "nombreTienda": "Tienda Arica",
  "codLocal": "1",
  "descripcion": "Asignación inicial enero 2026"
}

Esperado: 201 Created
Verificar: Saldo creado + Movimiento ASIGNACION_INICIAL creado
```

**Casos de error:**
- Usuario no existe → 404
- Usuario no es USER_L1_TIENDAS → 400
- Usuario ya tiene saldo → 400
- Monto negativo o cero → 400
- Sin permisos (USER_L1_TIENDAS intenta crear) → 403

### 2. Listar Saldos

**Como STAFF/ADMIN:**
```bash
GET /api/saldos

Esperado: 200 OK con array de todos los saldos
```

**Como USER_L1_TIENDAS:**
```bash
GET /api/saldos

Esperado: 200 OK con array de solo su saldo
```

**Sin autenticación:**
```bash
Esperado: 401 Unauthorized
```

### 3. Obtener Saldo Específico

**Como STAFF/ADMIN (cualquier saldo):**
```bash
GET /api/saldos/SALDO_ID

Esperado: 200 OK con detalle completo
```

**Como USER_L1_TIENDAS (su propio saldo):**
```bash
GET /api/saldos/SU_SALDO_ID

Esperado: 200 OK con detalle completo
```

**Como USER_L1_TIENDAS (saldo de otro):**
```bash
GET /api/saldos/OTRO_SALDO_ID

Esperado: 403 Forbidden
```

### 4. Recargar Saldo

**Caso exitoso:**
```bash
PUT /api/saldos/SALDO_ID
{
  "accion": "RECARGAR",
  "monto": 1000.00,
  "descripcion": "Recarga mensual"
}

Esperado: 200 OK
Verificar:
- saldoActual aumenta en 1000
- montoAsignado aumenta en 1000
- Movimiento RECARGA creado
```

**Validaciones:**
- Monto negativo → 400
- Monto cero → 400
- Sin permisos (USER_L1_TIENDAS) → 403
- Saldo no existe → 404

### 5. Ajustar Saldo (Positivo)

```bash
PUT /api/saldos/SALDO_ID
{
  "accion": "AJUSTAR",
  "monto": 250.00,
  "descripcion": "Ajuste por corrección"
}

Esperado: 200 OK
Verificar:
- saldoActual aumenta en 250
- montoAsignado NO cambia
- Movimiento AJUSTE_MANUAL creado
```

### 6. Ajustar Saldo (Negativo sin llegar a negativo)

**Caso exitoso:**
```bash
# Supongamos saldoActual = 500

PUT /api/saldos/SALDO_ID
{
  "accion": "AJUSTAR",
  "monto": -250.00,
  "descripcion": "Corrección por error"
}

Esperado: 200 OK
Verificar:
- saldoActual queda en 250
- Movimiento AJUSTE_MANUAL con monto negativo
```

**Caso de error (saldo negativo):**
```bash
# Supongamos saldoActual = 100

PUT /api/saldos/SALDO_ID
{
  "accion": "AJUSTAR",
  "monto": -150.00,
  "descripcion": "Intento de dejar negativo"
}

Esperado: 400 Bad Request
Mensaje: "El ajuste resultaría en un saldo negativo"
```

### 7. Obtener Movimientos Sin Filtros

```bash
GET /api/saldos/SALDO_ID/movimientos

Esperado: 200 OK con:
- data: array de movimientos (ordenados desc por fecha)
- total: número total de movimientos
- saldo: información del saldo
- estadisticas: agregados
```

### 8. Filtrar Movimientos por Tipo

```bash
GET /api/saldos/SALDO_ID/movimientos?tipo=DESCUENTO_PLANILLA

Esperado: 200 OK con solo movimientos de tipo DESCUENTO_PLANILLA
```

### 9. Filtrar Movimientos por Fechas

```bash
GET /api/saldos/SALDO_ID/movimientos?fechaDesde=2026-01-01&fechaHasta=2026-01-31

Esperado: 200 OK con movimientos solo de enero 2026
```

### 10. Paginación de Movimientos

```bash
# Página 1
GET /api/saldos/SALDO_ID/movimientos?limit=10&offset=0

# Página 2
GET /api/saldos/SALDO_ID/movimientos?limit=10&offset=10

Esperado: 200 OK
Verificar: data tiene máximo 10 elementos por página
```

### 11. Crear Movimiento Manual

```bash
POST /api/saldos/SALDO_ID/movimientos
{
  "monto": -50.00,
  "descripcion": "Ajuste manual",
  "referenciaId": "PLANILLA_ID",
  "referenciaTipo": "PLANILLA_MOVILIDAD"
}

Esperado: 201 Created
Verificar:
- Saldo actualizado
- Movimiento AJUSTE_MANUAL creado
- Referencia guardada correctamente
```

**Validaciones:**
- Monto cero → 400
- Descripción vacía → 400
- Resultado en saldo negativo → 400

### 12. Desactivar Saldo

**Como SUPER_ADMIN:**
```bash
DELETE /api/saldos/SALDO_ID

Esperado: 200 OK
Verificar: saldo.activo = false (no eliminado)
```

**Como STAFF/ORG_ADMIN:**
```bash
DELETE /api/saldos/SALDO_ID

Esperado: 403 Forbidden
```

## Pruebas de Integración

### Flujo Completo: Crear y Gestionar Saldo

```bash
# 1. Crear saldo
POST /api/saldos/crear
{
  "userId": "USER_ID",
  "montoInicial": 5000.00,
  "nombreTienda": "Tienda Test"
}
→ Guardar SALDO_ID de la respuesta

# 2. Verificar saldo
GET /api/saldos/SALDO_ID
→ Verificar: saldoActual = 5000, 1 movimiento

# 3. Recargar
PUT /api/saldos/SALDO_ID
{
  "accion": "RECARGAR",
  "monto": 1000.00
}
→ Verificar: saldoActual = 6000, 2 movimientos

# 4. Ajustar negativamente
PUT /api/saldos/SALDO_ID
{
  "accion": "AJUSTAR",
  "monto": -500.00,
  "descripcion": "Corrección"
}
→ Verificar: saldoActual = 5500, 3 movimientos

# 5. Ver historial
GET /api/saldos/SALDO_ID/movimientos
→ Verificar: 3 movimientos en orden descendente

# 6. Filtrar solo recargas
GET /api/saldos/SALDO_ID/movimientos?tipo=RECARGA
→ Verificar: 1 movimiento

# 7. Desactivar
DELETE /api/saldos/SALDO_ID
→ Verificar: activo = false
```

### Flujo de Aprobación de Planilla con Descuento

```bash
# 1. Usuario tienda crea planilla de movilidad
POST /api/planillas-movilidad
{
  ...
  "tipoOperacion": "CAJA_CHICA"
}

# 2. APROBADOR revisa y aprueba
PUT /api/planillas-movilidad/PLANILLA_ID/aprobar
{
  "estadoAprobacion": "APROBADA"
}

# Sistema automáticamente:
# - Valida saldo suficiente
# - Descuenta del saldo
# - Crea movimiento DESCUENTO_PLANILLA

# 3. Verificar descuento
GET /api/saldos/SALDO_ID/movimientos?tipo=DESCUENTO_PLANILLA
→ Verificar: movimiento con referenciaId = PLANILLA_ID
```

## Pruebas de Seguridad

### 1. Control de Acceso

```bash
# USER_L1_TIENDAS no puede:
- Crear saldos → 403
- Modificar saldos → 403
- Ver saldos de otros → 403
- Desactivar saldos → 403

# STAFF puede:
- Ver todos los saldos ✓
- Crear saldos ✓
- Modificar saldos ✓
- NO puede desactivar → 403

# Solo SUPER_ADMIN puede:
- Desactivar saldos ✓
```

### 2. Validación de Datos

```bash
# Intentar inyección SQL
POST /api/saldos/crear
{
  "userId": "'; DROP TABLE saldos; --",
  ...
}
→ Debe ser manejado por Prisma

# Intentar XSS
PUT /api/saldos/SALDO_ID
{
  "accion": "AJUSTAR",
  "descripcion": "<script>alert('xss')</script>",
  ...
}
→ Debe ser sanitizado
```

## Pruebas de Rendimiento

### Carga de Muchos Movimientos

```bash
# Crear 1000 movimientos
for i in {1..1000}; do
  POST /api/saldos/SALDO_ID/movimientos
  {
    "monto": -10.00,
    "descripcion": "Movimiento $i"
  }
done

# Probar paginación
GET /api/saldos/SALDO_ID/movimientos?limit=50&offset=0
→ Debe responder < 500ms

# Probar filtros con muchos datos
GET /api/saldos/SALDO_ID/movimientos?tipo=AJUSTE_MANUAL&limit=100
→ Verificar rendimiento de query con índices
```

## Checklist de Pruebas

- [ ] Crear saldo con todos los campos válidos
- [ ] Crear saldo duplicado (debe fallar)
- [ ] Crear saldo para usuario no USER_L1_TIENDAS (debe fallar)
- [ ] Listar saldos como STAFF (ve todos)
- [ ] Listar saldos como USER_L1_TIENDAS (ve solo el suyo)
- [ ] Ver saldo propio como USER_L1_TIENDAS
- [ ] Ver saldo ajeno como USER_L1_TIENDAS (debe fallar)
- [ ] Recargar saldo con monto positivo
- [ ] Recargar saldo con monto negativo (debe fallar)
- [ ] Ajustar saldo positivamente
- [ ] Ajustar saldo negativamente sin llegar a negativo
- [ ] Ajustar saldo que resulte negativo (debe fallar)
- [ ] Ver movimientos sin filtros
- [ ] Filtrar movimientos por tipo
- [ ] Filtrar movimientos por fecha
- [ ] Paginar movimientos
- [ ] Crear movimiento manual
- [ ] Desactivar saldo como SUPER_ADMIN
- [ ] Desactivar saldo como STAFF (debe fallar)
- [ ] Aprobar planilla y verificar descuento automático
- [ ] Intentar aprobar planilla sin saldo suficiente (debe fallar)
- [ ] Verificar auditoría (realizadoPorId correcto)
- [ ] Verificar transacciones atómicas (error no debe dejar datos inconsistentes)

## Scripts de Prueba Automatizada

Para ejecutar pruebas automatizadas, considera usar:

```bash
# Con Jest
npm test -- saldos

# Con Postman Collection
newman run saldos-api-tests.json

# Con curl (ver test-examples.sh)
./src/app/api/saldos/test-examples.sh
```

## Reportar Bugs

Si encuentras un bug, incluye:

1. Endpoint afectado
2. Método HTTP
3. Body de la petición
4. Respuesta recibida
5. Respuesta esperada
6. Rol del usuario
7. Logs del servidor (si aplica)

---

**Última actualización**: 2026-01-12
