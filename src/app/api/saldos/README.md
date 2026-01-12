# API de Saldos de Caja Chica

Esta API gestiona los saldos de caja chica para usuarios de tiendas (USER_L1_TIENDAS).

## Endpoints Disponibles

### 1. GET `/api/saldos`
Listar todos los saldos disponibles.

**Permisos:**
- `SUPER_ADMIN`, `STAFF`, `APROBADOR`, `ORG_ADMIN`: Ven todos los saldos
- `USER_L1_TIENDAS`: Solo ve su propio saldo

**Respuesta:**
```json
[
  {
    "id": "clx...",
    "userId": "clx...",
    "montoAsignado": 5000.00,
    "saldoActual": 3500.50,
    "nombreTienda": "Tienda Arica",
    "codLocal": "1",
    "activo": true,
    "fechaAsignacion": "2026-01-10T10:00:00Z",
    "user": {
      "id": "clx...",
      "name": "Juan Pérez",
      "email": "juan@tienda.com",
      "sede": {
        "nombre": "Arica",
        "codigo": "ARI",
        "codLocal": "1"
      }
    },
    "movimientos": [
      {
        "id": "clx...",
        "tipo": "DESCUENTO_PLANILLA",
        "monto": -150.50,
        "saldoAnterior": 3651.00,
        "saldoNuevo": 3500.50,
        "descripcion": "Planilla de movilidad #2025-0015",
        "createdAt": "2026-01-12T08:30:00Z"
      }
    ]
  }
]
```

---

### 2. GET `/api/saldos/[id]`
Obtener detalle de un saldo específico con historial completo de movimientos.

**Permisos:**
- `SUPER_ADMIN`, `STAFF`, `APROBADOR`, `ORG_ADMIN`: Pueden ver cualquier saldo
- `USER_L1_TIENDAS`: Solo puede ver su propio saldo

**Parámetros:**
- `id` (path): ID del saldo

**Respuesta:**
```json
{
  "id": "clx...",
  "userId": "clx...",
  "montoAsignado": 5000.00,
  "saldoActual": 3500.50,
  "nombreTienda": "Tienda Arica",
  "codLocal": "1",
  "activo": true,
  "user": {
    "id": "clx...",
    "name": "Juan Pérez",
    "email": "juan@tienda.com",
    "dni": "12345678",
    "cargo": "Encargado de Tienda"
  },
  "movimientos": [
    // Lista completa de movimientos
  ]
}
```

---

### 3. PUT `/api/saldos/[id]`
Actualizar saldo (asignar monto, recargar o ajustar).

**Permisos:**
- Solo `SUPER_ADMIN`, `STAFF`, `ORG_ADMIN`

**Parámetros:**
- `id` (path): ID del saldo

**Body:**
```json
{
  "accion": "RECARGAR",  // "ASIGNAR" | "RECARGAR" | "AJUSTAR"
  "monto": 1000.00,
  "descripcion": "Recarga mensual enero 2026"
}
```

**Acciones:**
- `ASIGNAR`: Establece el monto asignado inicial (resetea el saldo)
- `RECARGAR`: Suma al saldo actual y al monto asignado
- `AJUSTAR`: Ajuste manual (puede ser positivo o negativo)

**Respuesta:**
```json
{
  "success": true,
  "message": "Saldo recargado exitosamente",
  "data": {
    "saldo": {
      "id": "clx...",
      "saldoActual": 4500.50,
      "montoAsignado": 6000.00
    },
    "movimiento": {
      "id": "clx...",
      "tipo": "RECARGA",
      "monto": 1000.00,
      "saldoAnterior": 3500.50,
      "saldoNuevo": 4500.50
    }
  }
}
```

---

### 4. DELETE `/api/saldos/[id]`
Desactivar un saldo (soft delete).

**Permisos:**
- Solo `SUPER_ADMIN`

**Parámetros:**
- `id` (path): ID del saldo

**Respuesta:**
```json
{
  "success": true,
  "message": "Saldo desactivado exitosamente",
  "data": {
    "id": "clx...",
    "activo": false
  }
}
```

---

### 5. GET `/api/saldos/[id]/movimientos`
Obtener historial de movimientos con filtros y paginación.

**Permisos:**
- `SUPER_ADMIN`, `STAFF`, `APROBADOR`, `ORG_ADMIN`: Pueden ver cualquier historial
- `USER_L1_TIENDAS`: Solo puede ver su propio historial

**Parámetros:**
- `id` (path): ID del saldo
- `tipo` (query, opcional): Filtrar por tipo de movimiento
  - `ASIGNACION_INICIAL`
  - `RECARGA`
  - `DESCUENTO_PLANILLA`
  - `DESCUENTO_FACTURA`
  - `AJUSTE_MANUAL`
- `fechaDesde` (query, opcional): Fecha desde (ISO 8601)
- `fechaHasta` (query, opcional): Fecha hasta (ISO 8601)
- `limit` (query, opcional): Número de registros por página
- `offset` (query, opcional): Número de registros a saltar

**Ejemplo de URL:**
```
GET /api/saldos/clx.../movimientos?tipo=DESCUENTO_PLANILLA&fechaDesde=2026-01-01&limit=20&offset=0
```

**Respuesta:**
```json
{
  "data": [
    {
      "id": "clx...",
      "tipo": "DESCUENTO_PLANILLA",
      "monto": -150.50,
      "saldoAnterior": 3651.00,
      "saldoNuevo": 3500.50,
      "descripcion": "Planilla de movilidad #2025-0015",
      "referenciaId": "clx...",
      "referenciaTipo": "PLANILLA_MOVILIDAD",
      "createdAt": "2026-01-12T08:30:00Z",
      "realizadoPor": {
        "id": "clx...",
        "name": "Amanda Arroyo",
        "email": "aarroyo@azaleia.com"
      }
    }
  ],
  "total": 45,
  "limit": 20,
  "offset": 0,
  "saldo": {
    "id": "clx...",
    "nombreTienda": "Tienda Arica",
    "saldoActual": 3500.50,
    "montoAsignado": 5000.00
  },
  "estadisticas": {
    "totalMovimientos": 45,
    "sumaTotal": -1499.50,
    "porTipo": [
      {
        "tipo": "ASIGNACION_INICIAL",
        "cantidad": 1,
        "monto": 5000.00
      },
      {
        "tipo": "DESCUENTO_PLANILLA",
        "cantidad": 44,
        "monto": -1499.50
      }
    ]
  },
  "filtros": {
    "tipo": "DESCUENTO_PLANILLA",
    "fechaDesde": "2026-01-01",
    "fechaHasta": null
  }
}
```

---

### 6. POST `/api/saldos/[id]/movimientos`
Crear un movimiento manual (ajuste).

**Permisos:**
- Solo `SUPER_ADMIN`, `STAFF`, `ORG_ADMIN`

**Parámetros:**
- `id` (path): ID del saldo

**Body:**
```json
{
  "monto": -50.00,  // Positivo=ingreso, Negativo=egreso
  "descripcion": "Ajuste por corrección contable",
  "referenciaId": "clx...",  // Opcional
  "referenciaTipo": "FACTURA"  // Opcional
}
```

**Respuesta:**
```json
{
  "success": true,
  "message": "Movimiento creado exitosamente",
  "data": {
    "saldo": {
      "id": "clx...",
      "saldoActual": 3450.50
    },
    "movimiento": {
      "id": "clx...",
      "tipo": "AJUSTE_MANUAL",
      "monto": -50.00,
      "saldoAnterior": 3500.50,
      "saldoNuevo": 3450.50,
      "descripcion": "Ajuste por corrección contable"
    }
  }
}
```

---

### 7. POST `/api/saldos/crear`
Crear saldo inicial para un usuario de tienda.

**Permisos:**
- Solo `SUPER_ADMIN`, `STAFF`, `ORG_ADMIN`

**Body:**
```json
{
  "userId": "clx...",
  "montoInicial": 5000.00,
  "nombreTienda": "Tienda Arica",
  "codLocal": "1",
  "descripcion": "Asignación inicial enero 2026"
}
```

**Validaciones:**
- El usuario debe existir y tener rol `USER_L1_TIENDAS`
- El usuario no debe tener ya un saldo asignado
- El monto inicial debe ser positivo

**Respuesta:**
```json
{
  "success": true,
  "message": "Saldo creado exitosamente",
  "data": {
    "saldo": {
      "id": "clx...",
      "userId": "clx...",
      "montoAsignado": 5000.00,
      "saldoActual": 5000.00,
      "nombreTienda": "Tienda Arica",
      "codLocal": "1",
      "user": {
        "name": "Juan Pérez",
        "email": "juan@tienda.com"
      }
    },
    "movimiento": {
      "id": "clx...",
      "tipo": "ASIGNACION_INICIAL",
      "monto": 5000.00,
      "saldoAnterior": 0,
      "saldoNuevo": 5000.00
    }
  }
}
```

---

## Tipos de Movimiento

```typescript
enum TipoMovimientoSaldo {
  ASIGNACION_INICIAL  // Cuando se asigna el monto inicial
  RECARGA             // Cuando se recarga saldo
  DESCUENTO_PLANILLA  // Cuando se aprueba una planilla de movilidad
  DESCUENTO_FACTURA   // Cuando se aprueba una factura/documento
  AJUSTE_MANUAL       // Ajuste manual por administrador
}
```

---

## Flujo de Uso Típico

1. **Crear saldo para usuario de tienda:**
   ```bash
   POST /api/saldos/crear
   {
     "userId": "clx...",
     "montoInicial": 5000.00,
     "nombreTienda": "Tienda Arica"
   }
   ```

2. **Ver saldos disponibles:**
   ```bash
   GET /api/saldos
   ```

3. **Recargar saldo:**
   ```bash
   PUT /api/saldos/clx...
   {
     "accion": "RECARGAR",
     "monto": 1000.00
   }
   ```

4. **Ver historial de movimientos:**
   ```bash
   GET /api/saldos/clx.../movimientos?limit=50
   ```

5. **Al aprobar una planilla:** El sistema automáticamente descuenta del saldo y crea un movimiento de tipo `DESCUENTO_PLANILLA`.

---

## Códigos de Error

- `401`: No autorizado (sin sesión)
- `403`: Prohibido (sin permisos)
- `404`: Recurso no encontrado
- `400`: Datos inválidos
- `500`: Error del servidor

---

## Notas Importantes

1. **Transacciones atómicas**: Todas las operaciones que modifican saldos usan transacciones de Prisma para garantizar consistencia.

2. **Auditoría completa**: Cada movimiento registra quién lo realizó y cuándo.

3. **Historial inmutable**: Los movimientos no pueden ser eliminados, solo se pueden crear ajustes.

4. **Validación de saldo negativo**: El sistema previene que el saldo quede negativo.

5. **Soft delete**: Los saldos se desactivan pero no se eliminan de la base de datos.
