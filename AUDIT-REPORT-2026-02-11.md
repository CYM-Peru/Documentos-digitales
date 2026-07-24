# AUDITORIA INTEGRAL - SISTEMA DE FACTURACION OCR
**Fecha:** 11 de Febrero, 2026
**Proyecto:** invoice-ocr-system v1.0.0
**Stack:** Next.js 14.2.18 | React 18 | TypeScript | Prisma | Tailwind CSS
**Lineas de Codigo:** ~38,341 (121 archivos TS/TSX)
**Auditado por:** 5 agentes especializados en paralelo

---

## RESUMEN EJECUTIVO

| Area | Calificacion | Hallazgos Criticos |
|------|-------------|-------------------|
| Arquitectura | 5.7/10 | Componentes monoliticos, servicios gigantes |
| Seguridad | 4/10 | 10 vulnerabilidades criticas |
| Performance | 5.5/10 | Bundle inflado, sin caching, dual animation libs |
| Calidad de Codigo | 4.5/10 | 0 tests, 0 linting, duplicacion masiva |
| Frontend & UX | 5/10 | Sin accesibilidad, formularios sin validacion schema |

**Calificacion General: 4.9/10** - Funcional pero con deuda tecnica significativa.

---

## HALLAZGOS CRITICOS (Requieren atencion inmediata)

### SEC-01: Secretos hardcodeados en .env
- **Severidad:** CRITICA
- **Archivo:** `.env`
- **Detalle:** Credenciales de BD (Supabase), NEXTAUTH_SECRET, ENCRYPTION_KEY y SUPER_ADMIN_PASSWORD en texto plano. Si el repositorio se compromete, acceso total al sistema.
- **Accion:** Rotar TODOS los secretos. Usar secrets manager (Docker secrets, Vault).

### SEC-02: 23 vulnerabilidades en dependencias (Next.js 14.2.18)
- **Severidad:** CRITICA
- **Archivo:** `package.json`
- **Detalle:** 1 critical, 21 high, 1 low. Incluye SSRF en Middleware, Cache Poisoning, DoS con Server Actions.
- **Accion:** Actualizar Next.js a >= 14.2.35 o migrar a v15.

### SEC-03: Encriptacion insegura con CryptoJS
- **Severidad:** CRITICA
- **Archivo:** `src/lib/encryption.ts`
- **Detalle:** CryptoJS usa ECB mode implicitamente (deterministico), sin IV, sin autenticacion (GCM/HMAC). Todas las API keys de terceros (AWS, Google, SUNAT, SQL Server) estan encriptadas con este sistema.
- **Accion:** Migrar a Node.js `crypto` nativo con AES-256-GCM.

### SEC-04: Validacion de entrada ausente en API routes
- **Severidad:** CRITICA
- **Archivos:** 15+ endpoints POST/PATCH sin Zod
- **Detalle:** Zod esta instalado pero NO se usa. Validaciones manuales con `if (!field)` son insuficientes. No se validan tipos, longitudes, ni formatos.
- **Accion:** Implementar schemas Zod en todos los endpoints.

### SEC-05: Rate limiting en memoria (no distribuido)
- **Severidad:** CRITICA
- **Archivo:** `src/lib/rate-limit.ts`
- **Detalle:** Usa `Map()` en memoria. Se reinicia con cada deploy. No funciona con multiples instancias. Memory leak potencial.
- **Accion:** Migrar a Redis para rate limiting distribuido.

### SEC-06: CSRF middleware definido pero nunca implementado
- **Severidad:** CRITICA
- **Archivo:** `src/lib/csrf.ts`
- **Detalle:** La funcion `validateOrigin()` existe pero NO se llama en ningun endpoint.
- **Accion:** Implementar middleware CSRF en todos los endpoints mutantes.

### SEC-07: Path traversal en endpoint de uploads
- **Severidad:** CRITICA
- **Archivo:** `src/app/api/uploads/[...path]/route.ts`
- **Detalle:** Sanitizacion debil de path (solo remueve `..`). Sin autorizacion por organizacion. Cualquiera con sesion puede acceder a archivos de otra organizacion.
- **Accion:** Canonizar path, verificar ownership del archivo.

### SEC-08: File upload sin validacion completa
- **Severidad:** CRITICA
- **Archivo:** `src/app/api/invoices/upload/route.ts`
- **Detalle:** Validacion de magic bytes insuficiente para HEIC. Sin limite de resolucion (image bomb DoS). Sin sanitizacion EXIF. Sin escaneo antivirus.
- **Accion:** Validar resolucion, strip EXIF, considerar ClamAV.

### SEC-09: API publica sin rate limiting
- **Severidad:** CRITICA
- **Archivo:** `src/app/api/public/invoices/route.ts`
- **Detalle:** Endpoint publico permite requests ilimitados con API key. Permite data enumeration.
- **Accion:** Aplicar rate limit por API key.

### SEC-10: Informacion sensible expuesta en logs
- **Severidad:** CRITICA
- **Archivos:** 69 archivos con 588 console.log
- **Detalle:** API keys, credenciales desencriptadas pueden aparecer en stack traces. `safe-log.ts` existe pero solo se usa en 4 archivos.
- **Accion:** Centralizar en logger.ts, usar safe-log en todos lados.

### ENG-01: CERO tests en 38K lineas de codigo
- **Severidad:** CRITICA
- **Detalle:** No hay archivos .test.ts, .spec.ts ni configuracion de Jest/Vitest. 46K+ lineas sin cobertura.
- **Accion:** Instalar Vitest, crear test suite base. Target: 50% cobertura inicial.

### ENG-02: ESLint/Prettier NO configurados
- **Severidad:** CRITICA
- **Detalle:** No hay .eslintrc.json, .prettierrc, ni husky. Codigo inconsistente, console.log no detectados, imports no usados.
- **Accion:** Configurar eslint-config-next + reglas estrictas + pre-commit hooks.

### ARQ-01: Componente monolitico de 6,236 lineas
- **Severidad:** CRITICA
- **Archivo:** `src/app/page.tsx`
- **Detalle:** 50+ estados locales, 14+ useEffect, maneja facturas + planillas + gastos + saldos + camara + uploads. Imposible de mantener/testear.
- **Accion:** Dividir en 5+ sub-componentes con hooks custom.

### ARQ-02: Servicios gigantes (1,835 lineas)
- **Severidad:** CRITICA
- **Archivos:** `src/services/sqlserver.ts` (1,835 ln), `src/services/google-sheets.ts` (1,019 ln)
- **Detalle:** SqlServerService tiene 8 responsabilidades mezcladas. God objects imposibles de testear.
- **Accion:** Separar en repositories por dominio (Invoice, Movilidad, CajaChica).

### ARQ-03: OrganizationSettings con 70+ campos en una tabla
- **Severidad:** CRITICA
- **Archivo:** `prisma/schema.prisma`
- **Detalle:** AWS (14 campos) + Google (5) + Gemini (3) + SUNAT (4) + Email (15) + SQL Server (7) = single table antipattern.
- **Accion:** Separar en multiples tablas (OcrSettings, EmailSettings, SqlSettings).

---

## HALLAZGOS ALTOS

### PERF-01: Dos librerias de animacion (75KB extra)
- **Archivos:** `package.json` (framer-motion + gsap)
- **Detalle:** GSAP esta instalado pero NO se usa en ningun componente. Framer Motion se usa en toda la app.
- **Accion:** Eliminar gsap del package.json. Ahorro: ~35KB.

### PERF-02: AWS SDK v2 obsoleto (~200KB)
- **Archivo:** `src/services/textract.ts`
- **Detalle:** AWS SDK v2 deprecated desde 2024. Sin tree-shaking. 200KB+ en bundle.
- **Accion:** Migrar a `@aws-sdk/client-textract` (~30KB).

### PERF-03: googleapis monolitico (~150KB)
- **Archivo:** `src/services/google-sheets.ts`
- **Detalle:** Importa TODOS los servicios de Google pero solo usa Sheets y Drive.
- **Accion:** Reemplazar con SDKs especificos.

### PERF-04: SQL Server sync sin error handling robusto
- **Archivos:** API routes de aprobacion
- **Detalle:** Loop N+1 para deletes. Sin retry logic. Pool no se cierra en error. Catch silencioso.
- **Accion:** Implementar batch operations + retry con exponential backoff.

### PERF-05: Exceso de 'use client' en paginas
- **Archivos:** `src/app/page.tsx`, `src/app/gastos-reparables/page.tsx`
- **Detalle:** Paginas completas como Client Components. 2MB+ de JavaScript en hidratacion.
- **Accion:** Separar Server/Client components. Lazy load componentes pesados.

### ENG-03: 400+ lineas de codigo duplicado en API routes
- **Archivos:** `[id]/aprobar/route.ts` (Movilidad y Gastos Reparables)
- **Detalle:** Auth check, validacion, logica de rechazo, transaccion de saldo, integracion SQL Server - todo duplicado.
- **Accion:** Crear `ApprovalService` compartido.

### ENG-04: 99 type assertions (`as`) sin control
- **Detalle:** Type assertions que eluden el sistema de tipos. Muchas sin validacion previa.
- **Accion:** Crear type guards. Remover assertions innecesarias.

### ENG-05: Duplicacion en componentes de formulario (70-80%)
- **Archivos:** `MovilidadForm.tsx` (798 ln) + `GastoReparableForm.tsx` (707 ln)
- **Detalle:** Mismo flujo, misma logica OCR, misma UI. ~500 lineas duplicadas.
- **Accion:** Crear `PlanillaFormBase` + hooks compartidos.

### ENG-06: Duplicacion en Camera components (80%)
- **Archivos:** `CameraCapture.tsx` (269 ln) + `MobileCameraCapture.tsx` (236 ln)
- **Detalle:** Logica de galeria, preview y validacion identica.
- **Accion:** Extraer hook `usePhotoCapture` + componentes especializados.

### ENG-07: Scripts desorganizados (78 archivos)
- **Directorio:** `/scripts/` + 3 archivos en raiz
- **Detalle:** Sin documentacion, sin clasificacion, sin indicacion de seguridad en produccion.
- **Accion:** Organizar en subcarpetas (migrations, maintenance, diagnostics, development).

### ENG-08: react-hook-form instalado pero no usado
- **Detalle:** Formularios usan useState manual. Sin validacion schema client-side.
- **Accion:** Migrar formularios a react-hook-form + zodResolver.

### SEC-11: Session timeout de 24h (excesivo para app financiera)
- **Archivo:** `src/lib/auth.ts`
- **Accion:** Reducir a 8h maximo.

### SEC-12: Error messages exponen detalles internos
- **Detalle:** `error.message` se envia al cliente en respuestas 500.
- **Accion:** Devolver mensajes genericos al cliente, loggear detalle internamente.

### SEC-13: Sin limite de tamano de payload
- **Detalle:** `request.json()` sin limite configurado. DoS potencial.
- **Accion:** Validar Content-Length antes de parsear.

### UX-01: Falta severa de accesibilidad (a11y)
- **Detalle:** Sin aria-labels en botones con iconos, sin htmlFor en labels, modales sin focus management, sin keyboard navigation.
- **Accion:** Crear componente FormInput con a11y. Agregar aria-labels a botones.

---

## HALLAZGOS MEDIOS

| ID | Area | Hallazgo |
|----|------|----------|
| PERF-06 | Performance | Paginacion ausente en `/api/saldos` |
| PERF-07 | Performance | Sin HTTP cache headers en endpoints |
| PERF-08 | Performance | Backgrounds animados: 150 estrellas + 25 particulas sin memoizar |
| PERF-09 | Performance | Lazy loading incompleto en page.tsx |
| PERF-10 | Performance | 417 console.log degradan performance en produccion |
| PERF-11 | Performance | SQL Server: transacciones sin consistencia distribuida |
| ENG-09 | Codigo | Error handling generico (129 bloques catch identicos) |
| ENG-10 | Codigo | Naming inconsistente (espanol/ingles mezclado) |
| ENG-11 | Codigo | Sin JSDoc en funciones publicas de servicios |
| ENG-12 | Codigo | Imports potencialmente no usados (sin ESLint) |
| ARQ-04 | Arquitectura | Sin state management centralizado (50+ useState en page.tsx) |
| ARQ-05 | Arquitectura | Logica de negocio en API routes (deberia estar en servicios) |
| ARQ-06 | Arquitectura | 22 archivos .md en raiz sin organizacion |
| ARQ-07 | Arquitectura | Duplicacion de logica OCR (3 servicios sin interfaz unificada) |
| SEC-14 | Seguridad | bcrypt con 10 rounds (deberia ser 12+ en 2026) |
| SEC-15 | Seguridad | Sin revocacion de sesiones en cambio de rol |
| SEC-16 | Seguridad | CSP con 'unsafe-inline' para scripts |
| UX-02 | Frontend | Error boundaries insuficientes (solo global) |
| UX-03 | Frontend | Loading states inconsistentes (sin skeleton loaders) |
| UX-04 | Frontend | TypeScript: uso de `any` en componentes |

---

## HALLAZGOS BAJOS

| ID | Hallazgo |
|----|----------|
| PERF-12 | next/image no implementado |
| PERF-13 | Next.js config sin optimizePackageImports |
| ENG-13 | crypto-js podria reemplazarse con Node.js crypto nativo |
| ENG-14 | imap (no mantenido desde 2020) -> reemplazar con imapflow |
| ARQ-08 | Sin README.md en raiz (solo DOCUMENTATION.md) |
| ARQ-09 | Documentacion desactualizada (fechas 2025) |
| ARQ-10 | Puerto hardcodeado en docker-compose.yml |
| ARQ-11 | Dockerfile sin HEALTHCHECK |
| SEC-17 | Falta Strict-Transport-Security header |
| UX-05 | Metadata incompleta en layout.tsx (sin OpenGraph) |

---

## PLAN DE TRABAJO PROPUESTO

### FASE 1: SEGURIDAD CRITICA (Semana 1)
**Objetivo:** Eliminar vulnerabilidades que permiten acceso no autorizado.

| # | Tarea | Esfuerzo | Impacto |
|---|-------|----------|---------|
| 1.1 | Rotar todos los secretos del .env | 2h | Critico |
| 1.2 | Actualizar Next.js (fix 23 vulnerabilidades) | 4h | Critico |
| 1.3 | Reemplazar CryptoJS con Node.js crypto (AES-256-GCM) | 4h | Critico |
| 1.4 | Implementar CSRF middleware en endpoints POST/PATCH | 3h | Critico |
| 1.5 | Corregir path traversal en uploads endpoint | 2h | Critico |
| 1.6 | Validar file uploads (resolucion, EXIF strip) | 3h | Critico |
| 1.7 | Rate limit en API publica | 1h | Critico |
| 1.8 | Reducir session timeout a 8h | 30min | Alto |
| 1.9 | Sanitizar error messages al cliente | 2h | Alto |
| **Total Fase 1** | | **~22h** | |

### FASE 2: FUNDAMENTOS DE INGENIERIA (Semana 2)
**Objetivo:** Establecer las bases para codigo mantenible.

| # | Tarea | Esfuerzo | Impacto |
|---|-------|----------|---------|
| 2.1 | Configurar ESLint + Prettier + husky pre-commit | 3h | Critico |
| 2.2 | Instalar Vitest + crear tests para servicios criticos | 8h | Critico |
| 2.3 | Implementar Zod schemas en todos los endpoints POST | 6h | Critico |
| 2.4 | Centralizar console.log en logger.ts + safe-log | 4h | Critico |
| 2.5 | Crear clase ApiError para error handling tipado | 3h | Medio |
| 2.6 | Migrar rate limiting a Redis | 4h | Critico |
| **Total Fase 2** | | **~28h** | |

### FASE 3: REFACTORING ARQUITECTONICO (Semanas 3-4)
**Objetivo:** Reducir deuda tecnica y mejorar mantenibilidad.

| # | Tarea | Esfuerzo | Impacto |
|---|-------|----------|---------|
| 3.1 | Dividir page.tsx en 5+ sub-componentes + hooks | 16h | Critico |
| 3.2 | Crear ApprovalService compartido (eliminar duplicacion) | 8h | Critico |
| 3.3 | Separar SqlServerService en repositories por dominio | 12h | Critico |
| 3.4 | Crear PlanillaFormBase (unificar formularios) | 8h | Alto |
| 3.5 | Unificar Camera components con hook compartido | 4h | Alto |
| 3.6 | Crear interfaz OcrProvider unificada | 6h | Alto |
| 3.7 | Separar OrganizationSettings en tablas por feature | 8h | Critico |
| 3.8 | Migrar formularios a react-hook-form + zodResolver | 8h | Alto |
| **Total Fase 3** | | **~70h** | |

### FASE 4: PERFORMANCE & OPTIMIZACION (Semana 5)
**Objetivo:** Reducir bundle size y mejorar tiempos de carga.

| # | Tarea | Esfuerzo | Impacto |
|---|-------|----------|---------|
| 4.1 | Eliminar GSAP (no se usa) | 30min | Alto |
| 4.2 | Migrar aws-sdk v2 a @aws-sdk v3 | 4h | Alto |
| 4.3 | Reemplazar googleapis con SDKs especificos | 3h | Alto |
| 4.4 | Implementar lazy loading en page.tsx | 3h | Medio |
| 4.5 | Separar Server/Client components | 6h | Alto |
| 4.6 | SQL Server: batch operations + retry logic | 6h | Alto |
| 4.7 | Agregar paginacion a /api/saldos | 1h | Medio |
| 4.8 | Implementar HTTP cache headers | 2h | Medio |
| 4.9 | Memoizar backgrounds animados | 2h | Medio |
| **Total Fase 4** | | **~28h** | |

### FASE 5: FRONTEND & UX (Semana 6)
**Objetivo:** Mejorar accesibilidad y experiencia de usuario.

| # | Tarea | Esfuerzo | Impacto |
|---|-------|----------|---------|
| 5.1 | Crear componente FormInput con a11y integrado | 3h | Alto |
| 5.2 | Agregar aria-labels a todos los botones con iconos | 4h | Alto |
| 5.3 | Implementar error boundaries en componentes criticos | 3h | Medio |
| 5.4 | Crear componentes Spinner y Skeleton reutilizables | 3h | Medio |
| 5.5 | Agregar keyboard navigation en listas/modales | 4h | Medio |
| 5.6 | Organizar scripts en subcarpetas con README | 3h | Alto |
| 5.7 | Mover documentacion .md a /docs con estructura | 2h | Medio |
| **Total Fase 5** | | **~22h** | |

---

## RESUMEN DEL PLAN

| Fase | Semana | Horas | Foco |
|------|--------|-------|------|
| Fase 1 | Semana 1 | ~22h | Seguridad critica |
| Fase 2 | Semana 2 | ~28h | Fundamentos de ingenieria |
| Fase 3 | Semanas 3-4 | ~70h | Refactoring arquitectonico |
| Fase 4 | Semana 5 | ~28h | Performance & optimizacion |
| Fase 5 | Semana 6 | ~22h | Frontend & UX |
| **TOTAL** | **6 semanas** | **~170h** | |

**Calificacion esperada post-mejoras: 8.5/10**

---

## METRICAS DE EXITO

Despues de completar las 5 fases:

| Metrica | Actual | Objetivo |
|---------|--------|----------|
| Vulnerabilidades criticas | 10 | 0 |
| Cobertura de tests | 0% | 50%+ |
| Archivo mas grande | 6,236 lineas | <500 lineas |
| Lineas duplicadas | ~800+ | <100 |
| Bundle size (estimado) | ~2.5MB | ~1.2MB |
| Type assertions (`as`) | 99 | <20 |
| console.log en produccion | 588 | 0 |
| Accesibilidad (a11y) | Basica | WCAG 2.1 AA |
| ESLint warnings | N/A | 0 |
| Dependencias vulnerables | 23 | 0 |
