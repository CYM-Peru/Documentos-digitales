# invoice-system — Cockpit / Gestión Documentos

> Auto-cargado al entrar a `/opt/invoice-system/`. Ver `/opt/CLAUDE.md` para protocolo anti-asunción.
>
> **IMPORTANTE**: Usar SIEMPRE el nombre **"Gestión Documentos"** al usuario, **NUNCA** "Cockpit" (regla del usuario).

---

## Runtime

- **Stack**: Next.js 14 (App Router) con `output: 'standalone'`, Prisma ORM, Tailwind
- **Puerto**: `3010` (env `PORT`)
- **basePath**: `/gestiondocumentos` (ver `next.config.js`)
- **Systemd**: `invoice-system.service` → `ExecStart=/usr/bin/node /opt/invoice-system/.next/standalone/server.js`
- **Memoria**: `NODE_OPTIONS=--max-old-space-size=2048` (Next necesita más que el resto)
- **Env**: `EnvironmentFile=/opt/invoice-system/.env` (secrets ahí — no commitear)
- **BD**: `cockpit_db` — **schema `invoice_system`** (no `public`). Prisma lo maneja.
- **URLs**:
  - Producción: `https://aplicaciones.azaleia.com.pe/gestiondocumentos`
  - Legacy: `cockpit.azaleia.com.pe` → 301 a aplicaciones (desde 2026-03-03)

## Scripts npm

```bash
npm run dev           # dev server Next
npm run build         # prisma generate + next build (standalone)
npm run start         # next start en PORT
npm run lint          # eslint
npm run db:migrate    # prisma migrate deploy
npm run db:push       # schema push sin migrations
npm run db:seed       # seed
npm run db:setup      # migrate + seed
npm test              # vitest
```

## Estructura (parcial)

```
src/                  ← código Next.js (app/ + components/ + lib/)
prisma/               ← schema.prisma + migrations/ + seed.ts
public/               ← estáticos
data/ + docs-data/    ← datos auxiliares
.next/standalone/     ← output del build (lo que corre systemd)
```

Nota: hay **mucha** documentación .md en la raíz (AUDIT-REPORT, BUG_FIX_SUMMARY, QUICK-REFERENCE, etc.) — son notas históricas, no fuente de verdad única.

## Sistema de diseño (tokens) + Style Lab (restyle 2026-06)

> Renovación visual en curso. **Regla de oro del dueño (Christian): mejorar la apariencia SIN mover de sitio ningún elemento.** Solo cambia color/tipografía/sombras/radios/estados; misma estructura, mismo grid/flex, mismas columnas, mismos botones en el mismo lugar.

### Design tokens (Fase 1 — YA en producción, aditivo)
- `src/app/globals.css`: CSS variables semánticas en `:root` (`--brand`, `--surface`, `--surface-2`, `--bg`, `--line`, `--text`/`-secondary`/`-muted`, `--success/--warning/--danger/--info`, `--ring`, `--radius(/-sm/-lg)`, `--shadow-card/--shadow-pop`, `--accent-from/-to`). Canal RGB **sin** `rgb()` para soportar `<alpha-value>` de Tailwind (`bg-brand/10`).
- 3 direcciones visuales como bloques que **solo redeclaran las vars**: `[data-theme="azaleia"]` (rosa marca), `[data-theme="slate"]` (índigo premium), `[data-theme="emerald"]` (teal fresco). Modo oscuro ortogonal: `[data-mode="dark"]`. Sin atributo = piel base (Sky actual).
- `tailwind.config.ts`: tokens mapeados a clases (`brand`, `surface`, `surface-2`, `bg`, `line`, `ink`/`-secondary`/`-muted`, `success/warning/danger/info`, `rounded-token*`, `shadow-{card,pop}`, `ring-token`, `bg-brand-gradient`). NO se sobreescribe la key `border` (rompería `border-gray-*`): el color de línea es **`line`**. `primary` (Sky) se mantiene intacto por compatibilidad.

### Primitivos UI premium (Fase 2 — `src/components/ui/`)
Reemplazos drop-in de los HTML nativos feos, token-driven, GSAP con `prefers-reduced-motion`, **mismo footprint** que el nativo:
`Button.tsx`, `Select.tsx` (combobox, base = `aprobacion-planillas/dashboard/components/SearchableSelect.tsx`), `DatePicker.tsx` (calendario, value ISO `YYYY-MM-DD`), `FileButton.tsx` (dropzone/cámara), `Modal.tsx` (backdrop + bottom-sheet móvil + Escape + scroll-lock). Barril: `@/components/ui`.

### Style Lab — probador de estilos (Fase 3)
- Ruta **`/gestiondocumentos/style-lab?key=azaleia2026`** (`src/app/style-lab/`). `noindex`. Gate por `?key=` (`NEXT_PUBLIC_STYLE_LAB_KEY`, default `azaleia2026`).
- Barra de control: 4 direcciones (Actual / A Azaleia / B Premium / C Fresca) + claro/oscuro + computadora/celular. Renderiza **en línea** (NO iframe: el app fuerza `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` en `next.config.js`, no se debe debilitar). La vista móvil se controla por prop `mobile` (no por viewport) → marco de teléfono 412px.
- `showcases.tsx` = réplicas token-driven de las pantallas reales (header, filtros, tabla, tarjetas caja chica, formulario, modal). `fixtures.ts` = datos dummy en memoria (cero BD/fetch). Capturas en `docs/style-lab/`.
- **PENDIENTE Fase 5** (tras que Christian elija dirección): aplicar el token elegido a los componentes reales. Palanca central = unificar el `getThemeColors()` **duplicado** en `src/app/page.tsx:~1290` + `src/components/dashboard/DashboardHeader.tsx:~25` en `src/lib/theme.ts` (clases → tokens) → repinta header+tablas+cards de un golpe. Más: matar `<select>`/`type=date`/`type=file` nativos con los primitivos; móvil real (forzar vista Cards en celular, anti-zoom iOS font-size 16px, tap-targets 44px); PWA instalable. Verificar con Playwright `getBoundingClientRect()` antes/después (±1px) para probar que NADA se movió.

## BD — `cockpit_db` / schema `invoice_system` (20 tablas)

### Entidades principales
| Tabla | Propósito |
|---|---|
| `organizations` + `organization_settings` | Multi-tenant (Azaleia + afiliados) |
| `sedes` + `sede_notification_configs` | Sedes físicas y sus notificaciones |
| `users` | Usuarios del sistema |
| `invoices` | Facturas / documentos escaneados OCR |
| `audit_logs` | Auditoría |
| `notification_settings` | Preferencias notificaciones |
| `api_keys` | API keys (emisión/consumo) |
| `password_reset_tokens`, `quick_action_tokens` | Flujos auth |

### Caja chica / movilidad / planillas
| Tabla | Propósito |
|---|---|
| `saldo_caja_chica`, `movimientos_saldo` | Cuentas corrientes |
| `gasto_reparable_planillas` + `_items` + `_correlativos` | Planillas gastos reparables |
| `movilidad_planillas` + `movilidad_gastos` | Planillas de movilidad |
| `planilla_correlativos` | Correlativos formateados |

## Integraciones externas

- **Google Cloud Vision** (`@google-cloud/vision`) — OCR de facturas escaneadas
- **Google Generative AI** (`@google/generative-ai`) — análisis LLM
- **Supabase** (`@supabase/supabase-js`) — ¿storage? ¿auth paralelo? Verificar `.env`
- **Prisma Adapter de NextAuth** — auth del sistema
- **xml2js** — parsing XML SUNAT

## Auth

- NextAuth con Prisma Adapter
- **NO usa `portal_token`** como los microservicios Express del ecosistema
- Tiene su propio flujo de login y password recovery
- Ver docs específicos: `PASSWORD_RECOVERY_SERVICE.md`, `QUICK_START_PASSWORD_RECOVERY.md`

## Flujos de carga: invoices vs gastos_reparables

### Subir documento (factura/boleta/DJ) → asignar a rendición

**Tabla**: `invoices` (1 fila por documento). **Endpoint**: `POST /api/invoices/upload` (con `nroRendicion` en el FormData) o `PATCH /api/invoices/[id]/assign-number`.

Cuando el invoice queda con `status='COMPLETED' + tipoOperacion + nroRendicion`, se sincroniza automáticamente a `AzaleiaPeru.dbo.CntCtaRendicionDocumentosIA` (rendición) o `CntCtaCajaChicaDocumentosIA` (caja chica) — 1 fila por invoice.

**Cuándo usar**: cualquier documento (boleta/factura/recibo/DJ) que va a una rendición existente del ERP. **Para Declaraciones Juradas de gastos del exterior**: subir cada gasto como invoice independiente (no agrupar), todos con el mismo `nroRendicion` — así se ve línea por línea en la rendición. Currency `USD`/`PEN` se respeta nativamente (`invoice-repository.ts`).

### Planillas de gastos reparables (workflow APROBACIÓN)

**Tabla**: `gasto_reparable_planillas` + `gasto_reparable_items` (cabecera + items embebidos). **Endpoint**: `POST /api/gastos-reparables`.

La planilla se carga PENDIENTE_APROBACION; un APROBADOR le da check y AHÍ se sincroniza al ERP (1 fila en `CntCta...DocumentosIA` con la suma).

**Cuándo usar**: rellenar la planilla manual de movilidad/gastos sin documento físico. **No usar para DJ del exterior** — usar el flujo de invoices.

### Convención de moneda en la tabla intermedia

| Columna | Tipo | Valores válidos |
|---|---|---|
| `Moneda` (nvarchar 255) | etiqueta | `'PEN'` (soles) / `'USD'` (dólares) |
| `CodMon` (varchar 5) | código | `'PEN'` / `'USD'` |

**NO escribir** `SOL`/`DOL` (códigos internos del ERP en `SisTabMonedas`). El ERP mapea PEN→SOL y USD→DOL internamente.

T/C oficial SBS: `MaeTipoCambio` en AzaleiaPeru. Usar `ValVenta` para sustento de gastos USD (convención SUNAT).

## Gotchas conocidos

### Auth distinta del resto del portal

El portal Azaleia usa `portal_token` cookie. **Invoice-system usa NextAuth propio.** Si querés SSO con el resto, hay que bridgearlo explícitamente (al día de hoy no está integrado).

### basePath `/gestiondocumentos`

Todo link interno respeta el basePath automáticamente (Next lo maneja). Si hardcodeas una URL, ponele el prefijo.

### Schema de BD es `invoice_system`, no `public`

Al hacer queries psql directas, usá `SET search_path TO invoice_system;` o prefijo las tablas: `invoice_system.users`. Prisma lo maneja solo.

### Nombre al usuario

Decir **Gestión Documentos**, nunca **Cockpit**. El usuario se fastidia si se menciona el nombre interno.

### Dockerfile + docker-compose

Existen en el repo pero el deploy de producción usa systemd+standalone, NO docker. No confundir.

### Muchos scripts sueltos

`check-cajas.js`, `find-records*.ts`, `fix-*.sh`, `migrate-*.py` — son scripts de mantenimiento puntuales. **No correrlos** sin entender qué hacen y sin respaldo previo.

### NODE_OPTIONS alto

Next 14 con Prisma en producción necesita memoria. Bajar de 2048 rompe.

### Moneda en `upsertDocumentosIA` (FIX 2026-05-04)

`src/services/sqlserver/base.ts` antes hardcodeaba `'PEN'` en todas las ramas (RENDICION + CAJA_CHICA, INSERT + UPDATE), ignorando `data.moneda`. Ahora normaliza a `'USD'`/`'PEN'` ISO 4217 según `data.moneda` (default `'PEN'`). Si agregas un nuevo flujo que llame al método compartido, asegúrate de propagar `moneda` desde el caller. El flujo de `invoices` (`invoice-repository.ts`) siempre lo soportó, no se modificó.

### Endpoint `/api/uploads` y PDF preview (FIX 2026-05-04)

`src/app/api/uploads/[...path]/route.ts` antes serveía cualquier extensión desconocida como `image/jpeg`, lo que rompía el preview de PDFs. Ahora detecta `.pdf` → `application/pdf` y `.heic`/`.heif` → `image/heic`. Si subes un nuevo formato, agrégalo al switch.

### Loop SSO portal /login — `useSession()` obligatorio (FIX 2026-05-08)

`src/app/login/page.tsx` antes ejecutaba el SSO bouncing al portal de manera **incondicional**, sin consultar `useSession()`. Cuando el usuario llegaba a `/gestiondocumentos/login` con cookie válida (recién seteada por `portal-login`), el `useEffect` lo rebotaba al portal otra vez. Como `gestiondocumentos-auto-login.html` no propaga `sso_retry` en su redirect, el counter nunca alcanzaba el límite de 2 → loop infinito (167 requests/min observados con Elena `eoyola@azaleia.com.pe`).

**Fix:**
1. `src/app/login/page.tsx`: importa `useSession`, espera `status !== 'loading'`, si `authenticated` → `router.replace('/select-operation')` y NO rebota.
2. `src/app/api/auth/portal-login/route.ts` (`sanitizeReturnUrl`): defensa anti-loop — si el `return` apunta a `/gestiondocumentos/login`, redirige a `/gestiondocumentos` (la home, que sí usa `useSession`). Así, aunque `/login` vuelva a romperse, no puede generar loop después del portal-login.

**No tocar sin entender**: el bouncing al portal sigue siendo el flujo correcto cuando la sesión NO existe (status `unauthenticated`). El fix solo agrega la rama `authenticated`. Cualquier cambio futuro en `login/page.tsx` debe preservar la consulta a `useSession()` antes de cualquier `window.location.replace(portal + ...)`.

### Logout requería 2 clics — flag `logout_pending` (FIX 2026-05-08)

Síntoma: el usuario clickeaba "Salir", el browser cargaba algo, y volvía a la misma página. Solo funcionaba al segundo click. Race condition en el handleLogout:

1. `setLoggingOut(true)`
2. `await signOut({ redirect: false })` borra cookie y dispara `useSession` update
3. **En el ínterin** el `useEffect(if status==='unauthenticated' → router.push('/login'))` de `select-operation/page.tsx:21-25` (y los homólogos en `page.tsx`, `gastos-reparables`, `rendiciones-viaticos`) compite contra el `window.location.replace(portal + '?logout=1')` que viene a continuación
4. Si el `router.push('/login')` gana, el componente `/login` se monta (con el fix anterior de `useSession`, se va a SSO bouncing al portal con `?app=cockpit`); como el portal aún tiene `portal_token` válido, el bridge dispara automáticamente `auto-login-token → portal-login → /gestiondocumentos` — re-login no deseado

**Fix universal**: cada `handleLogout` setea `sessionStorage.setItem('logout_pending', '1')` ANTES de `signOut`. El `login/page.tsx` lee este flag al montarse — si está, lo limpia y hace `window.location.replace('https://aplicaciones.azaleia.com.pe/?logout=1')` directo, sin pasar por el SSO bouncing al portal.

Aplicado en 5 archivos:
- `src/app/login/page.tsx` (lee y procesa el flag)
- `src/app/select-operation/page.tsx`, `src/app/page.tsx`, `src/app/gastos-reparables/page.tsx`, `src/app/rendiciones-viaticos/page.tsx` (setean el flag)

**No remover el flag**: si en el futuro agregas un nuevo botón "Salir" en otra página, también debe setear `logout_pending` antes de `signOut`. Sin ese flag, el race vuelve a aparecer apenas haya un `useEffect(unauthenticated → push('/login'))` activo.

### Doble login + acceso de coordinadores (FIX 2026-05-27)

El fix SSO de 2026-05-08 NO cubría 2 casos, que causaban el "doble login" reportado por Christian (le pasaba a cualquier usuario):

1. **`returnUrl` apuntaba al rebotador**: `src/app/login/page.tsx` mandaba `return = window.location.href` (= `/gestiondocumentos/login`) al portal. El round-trip SSO devolvía al usuario a `/login` (el rebotador) en vez del home. **Fix**: `returnUrl = 'https://aplicaciones.azaleia.com.pe/gestiondocumentos'` (home, que usa `useSession` → `select-operation`). **NUNCA volver a poner `window.location.href` ahí** (regenera el ping-pong).

2. **`no_linked_account` → dead-end de doble login**: `/var/www/aplicaciones-portal/gestiondocumentos-auto-login.html` mandaba a los usuarios SIN `cockpit_user_id` a `/gestiondocumentos/login?sso_retry=2` → el form de login de GD = el "segundo login" que el usuario teclea (y que igual falla si no tiene cuenta). **Fix**: la rama `no_linked_account` ahora muestra aviso "No tienes acceso a Gestión Documentos" + enlace "Volver al portal", NO redirige al login.

**Modelo de acceso de tiendas (clave para no duplicar cuentas)**: las cuentas de tienda en GD son **por LOCAL** (24 cuentas `USER_L1_TIENDAS`, ej. `TSANMIGUEL` "SAN MIGUEL TIENDA", con su correo `t…@azaleia.com.pe` + login directo). Los **coordinadores** (rol `coordinator` en `asistencia_db.users_cache`, que en `portal_users` figuran como `role='tienda'` con id `azp-<dni>`) entran por SSO a la cuenta de su **local**, NO a una cuenta individual — vínculo `portal_users.cockpit_user_id` → id de la cuenta GD del local. 4 coordinadores manejan 2 locales (columna `managed_work_areas` en `asistencia_db`): SSO a su local principal (`work_area` base), la 2da tienda con el correo de tienda (login directo). **Hilda Mozo** (oficina) es la única cuenta `USER_L1` nueva creada. Mapeo completo y respaldo: `/opt/backups/gestiondoc-sso-fix-20260527_*`.

### Loop de login ante BD/infra caída — guard por `?error=` (FIX 2026-06-23)

**Síntoma**: `https://aplicaciones.azaleia.com.pe/gestiondocumentos/login?error=internal` entraba en **bucle infinito** y nadie podía ingresar. Causa inmediata: el password de `whatsapp_user` en el `DATABASE_URL` del `.env` quedó desalineado (editado durante el trabajo de performance del 2026-06-22) → Prisma `P1000` (auth failed) en `prisma.user.findUnique` del `portal-login` → `catch` → redirect a `/login?error=internal`.

**Por qué loopeaba** (root cause estructural, NO solo el password): el guard previo `sso_retry>=2` (`login/page.tsx`) **nunca frenaba** porque el contador `sso_retry` **se pierde** en el round-trip SSO (`gestiondocumentos-auto-login.html` no lo propaga). Así, `/login` sin sesión rebotaba al portal → auto-login → `portal-login` → P1000 → `/login?error=internal` (sin `sso_retry`) → `retry=0` → rebota otra vez → loop. El password fue solo el disparador; cualquier caída de BD/infra reproducía el bucle.

**Fix de endurecimiento (a prueba de loops, independiente de la causa de BD)**:
1. `src/app/login/page.tsx` — **DEFENSA ANTI-LOOP DURA**: el `useEffect` ahora, antes de rebotar al SSO, lee `qs.get('error')`. Si hay CUALQUIER `?error=` (`internal`/`service_unavailable`/`token_expired`/`invalid_token`/`user_not_found`), **NO rebota**: muestra un aviso ámbar con mensaje legible (`SSO_ERROR_MESSAGES`) + botón **"Reintentar ingreso"** (`retrySso`, **un solo bote por clic** — si la BD sigue caída vuelve a `?error=` y el guard lo frena de nuevo) + enlace "Volver al Portal". `user_not_found` NO es reintentable (solo "Volver al Portal"). El `?error=` **SÍ sobrevive** el round-trip (lo pone `portal-login` directo), por eso este guard es confiable donde `sso_retry` fallaba. El formulario de login directo queda como alternativa debajo.
2. `src/app/api/auth/portal-login/route.ts` — el `catch` diferencia fallos de infra/BD (Prisma `P1xxx` o `P2024`) → `?error=service_unavailable` (mensaje "servicio no disponible"); el resto → `?error=internal`. Ambos disparan el guard del front.

**No tocar sin entender**: el rebote SSO sigue siendo el flujo correcto cuando NO hay sesión y NO hay `?error=` (happy path verificado: con sesión `/login`→`select-operation`; sin sesión y sin error `/login`→portal SSO). El guard solo agrega la rama "volví del SSO con error → parar y avisar". Cualquier cambio futuro en `login/page.tsx` debe preservar la lectura de `qs.get('error')` ANTES de cualquier `window.location.replace(portal + ...)`. Verificado E2E (Playwright, 4 escenarios). Backup `/opt/backups/gestiondoc-antiloop-20260623_101833`.

### Pool Prisma — `connection_limit=25` obligatorio (FIX 2026-05-07)

El dashboard dispara ~15 queries en paralelo al cargar (`/api/invoices`, counts, `movilidad-planillas/pendientes`, sedes, users, etc.). Prisma por default usa `num_physical_cpus * 2 + 1` = **9** en este VPS (4 CPUs), lo que provoca timeouts `P2024` y un loop visual de 2 pantallas de carga (al cerrar la pestaña y reabrirla, el browser cancela los requests pendientes y el pool se libera, por eso entra en el segundo intento).

`/opt/invoice-system/.env`:
```
DATABASE_URL=postgresql://...?schema=invoice_system&connection_limit=25&pool_timeout=30
```

Si vuelves a ver `PrismaClientKnownRequestError P2024` en logs → revisa que el query string del DATABASE_URL siga teniendo `connection_limit`.

**Nota 2026-06-22**: el `.env` había regresado a `connection_limit=5&pool_timeout=10` (probablemente por aplicar la regla del ecosistema de "pools chicos max:5", que es para microservicios Express con node-postgres, NO para este Next.js+Prisma con fan-out de ~15 queries). Restaurado a `connection_limit=25&pool_timeout=30`. No bajar de 25 aquí.

### Pool MSSQL global — NUNCA `sql.connect()` + `pool.close()` por request (FIX 2026-06-22)

**Síntoma**: las pantallas de Rendiciones y Cajas Chicas tardaban "casi 1 minuto" y, bajo concurrencia, devolvían HTTP 500 intermitentes (`Error: aborted` / `Connection is closed`).

**Root cause**: `src/app/api/rendiciones/viaticos-app/route.ts` hacía `sql.connect(config)` + `await pool.close()` en CADA request. La librería `mssql` (v12) usa un POOL GLOBAL singleton de módulo (`node_modules/mssql/lib/global-connection.js`): `sql.connect()` devuelve siempre el mismo objeto y `pool.close()` lo DESTRUYE (`globalConnection=null`). Como `base.ts` (`getPool()`) cachea ESE MISMO pool en `globalPoolCache`, cada visita a `/rendiciones-viaticos` invalidaba el caché → `/api/rendiciones` y `/api/cajas-chicas` debían rehacer el handshake MSSQL fresco (~1s TCP+TLS+login). Bajo concurrencia, cerrar el pool tumbaba los requests en vuelo (HTTP 500). El SQL del ERP en sí es rápido (<120ms; tablas de 9-10k filas).

**Fix**: `viaticos-app` ahora usa `SqlServerService.getCampoAppRendiciones()` (método nuevo en `src/services/sqlserver/rendicion-repository.ts` + delegación en `index.ts`) que reusa el pool cacheado vía `getPool()`. El `close()` del facade es no-op (solo suelta la referencia local, NO destruye el pool). **REGLA: ningún route debe llamar `sql.connect()` directo ni `pool.close()` sobre el pool de la lib `mssql`; SIEMPRE pasar por `SqlServerService`.** Medido: viaticos-app 1359ms→~345ms; concurrencia de 20 req: 45% errores→0%.

Complementos del mismo deploy: `base.ts` pool `min:0→1` (mantiene 1 conexión MSSQL caliente, evita handshake en frío) + `POOL_IDLE_TIMEOUT` 5→30 min; queries Prisma `organizationSettings`+`user` paralelizadas con `Promise.all` en rendiciones/cajas-chicas/viaticos-app/saldos; quitado el `JSON.stringify(rendiciones,null,2)` del `log.info` de `rendiciones/route.ts` (se evaluaba en cada request aunque `LOG_LEVEL=warn` lo descarte). Backup: `/opt/backups/gestiondoc-perf-20260622_083954`.

**Fase 2 frontend (afinamientos menores, 2026-06-22)**: al revisar el código, la mayoría de los "waterfalls" que sugería el diagnóstico eran falsos positivos — la HOME dispara `loadInvoices` y `loadRendiciones` en useEffects independientes (paralelos, no serial); `aprobacion-planillas` llama `loadScope`/`loadPlanillas`/`loadGastosReparables` sin `await` (ya paralelo); el polling de planillas ya respeta `document.hidden`; y el polling de invoices ya se apaga a los 45s (`page.tsx`). Cambios reales aplicados: (1) `useInvoices.ts` polling de invoices ahora también salta el fetch si `document.hidden` (ahorra requests en segundo plano); (2) `page.tsx` post-upload reducido de re-fetches a 2s/5s/10s → solo 2s (los 5s/10s los cubría el polling, eran duplicados). Bajo riesgo, sin cambios visuales.

### Límite de monto diario de movilidad = AVISO, no bloqueo (2026-06-22)

`MOVILIDAD_CONFIG.maxMontoDiario = 45.20` (`src/lib/constants.ts`). Antes, si un día superaba ese monto, se BLOQUEABA la planilla de movilidad (backend `api/planillas-movilidad/route.ts` devolvía 400 "divide los gastos en diferentes días"; frontend `MovilidadForm.tsx` deshabilitaba el botón). Christian (2026-06-22): **dejó de ser restrictivo, ahora es SOLO AVISO**. Backend: ya no retorna 400, solo `log.info` y crea la planilla igual. Frontend: el recuadro rojo "Monto diario excedido" pasó a aviso ámbar "supera el monto diario sugerido… puedes continuar igual" + botón "Solicitar Aprobación" SIEMPRE habilitado (flag `hayError`→`haySobreLimite`). El 45.20 queda como referencia del aviso. Backup `/opt/backups/gestiondoc-montos-aviso-20260622_123959`.

### Anti-duplicado al asignar + limpieza del ERP al borrar (2026-06-22)

Para evitar documentos duplicados en la contable (ver `/opt/LESSONS_LEARNED.md` 2026-06-22): (1) `api/invoices/[id]/assign-number/route.ts` ahora **BLOQUEA con 409** (`code:'DUPLICATE_DOC'`) si ya existe OTRO invoice `COMPLETED` con el mismo `serieNumero`+`rucEmisor` en la misma `nroRendicion`+`tipoOperacion`. (2) `api/invoices/[id]/route.ts` DELETE ahora llama a `sqlService.deleteInvoice(id)` (borra de AMBAS tablas intermedias del ERP) antes de borrar de PostgreSQL — antes SOLO borraba de PG, dejando registros huérfanos en `CntCta*DocumentosIA` que el job re-posteaba a la contable (causa del duplicado del 13597). Es fire-and-forget (si el ERP no responde, igual borra de cockpit). Backup `/opt/backups/gestiondoc-antidup-*`.

### `[RUC Emisor]` es FLOAT en el ERP — nunca mandar texto ('SV'/vacío) a esa columna (FIX 2026-06-22)

**Síntoma**: documentos SIN RUC (recibos/vouchers bancarios, ej. un recibo de BCP) quedan `COMPLETED` en cockpit pero NO llegan al sistema contable. En `invoices.observacion` aparece: `Failed to insert ... into SQL Server: Error converting data type nvarchar to float.`

**Root cause**: la columna `[RUC Emisor]` de `CntCtaCajaChicaDocumentosIA` y `CntCtaRendicionDocumentosIA` es de tipo **`float`** (verificado en INFORMATION_SCHEMA), NO nvarchar. Cuando el documento no trae RUC, `sanitizeRequired(invoice.rucEmisor, ...)` devuelve el placeholder `'SV'` (o `String(data.rucEmisor||'')` devuelve `''`), y al insertarlo en la columna float SQL Server no puede convertir el texto → aborta TODO el INSERT (`XACT_ABORT ON`) → el doc nunca entra a la intermedia ni a la contable. Los docs CON RUC numérico sí entran (SQL Server convierte el string de dígitos a float; por eso el RUC se ve como `10428874353.0` en la tabla).

**Fix**: helper `SqlServerBase.rucForFloatColumn(ruc)` → devuelve solo los dígitos del RUC, o `null` si no hay (la columna es nullable). Aplicado en los 6 puntos de RUC: `invoice-repository.ts` (`insertInvoice` + `insertCajaChicaInvoice`) y `base.ts` `upsertDocumentosIA` (rendición + caja chica, ramas INSERT y UPDATE). **Regla: cualquier valor que vaya a una columna numérica del ERP debe ser numérico-o-NULL, nunca el placeholder `'SV'` ni string vacío.** El `'SV'` sigue OK para columnas de texto (razón social, serie). Backup `/opt/backups/gestiondoc-rucfix-20260622_095449`.

**Re-sincronizar un doc atascado por esto** (tras el fix): `PATCH /api/invoices/{id}/assign-number` con body `{"nroRendicion":"<n>"}` y header `Origin: https://aplicaciones.azaleia.com.pe` (el middleware valida CSRF contra el host de `NEXTAUTH_URL`) → re-ejecuta el export a la intermedia; el job `POS - TareaCada2minutos` del ERP lo pasa a `CntCtaCajaChicaDetalles` en ≤2 min.

### Fallback `vendorName` por RUC histórico (FIX 2026-05-07)

`src/app/api/invoices/upload/route.ts` (función `processInvoiceOCR`): cuando el OCR detecta `rucEmisor` pero NO `vendorName` y SUNAT/RUC también falla, antes quedaba con "sin proveedor" en pantalla. Ahora hay un fallback que busca el invoice más reciente de la **misma `organizationId` con el mismo `rucEmisor` y `vendorName` no nulo** y copia `vendorName + razonSocialEmisor + domicilioFiscalEmisor`.

Esto da auto-aprendizaje: una vez identificado un proveedor, los siguientes docs heredan el nombre incluso si la imagen está cortada o SUNAT está caído. Si SUNAT después responde, sobrescribe con el nombre oficial (es la última fuente en el pipeline).

### Prompt Gemini cubre Tabla 8 SUNAT completa (FIX 2026-05-07)

`src/services/gemini.ts` (función `analyzeInvoice`, defaultPrompt): se ampliaron los tipos cubiertos al Catálogo 8 SUNAT completo:
- 04 Liquidación de compra (productor sin RUC)
- 07 Nota de crédito + 08 Nota de débito (SIEMPRE con `docRelacionado`)
- 09 Guía de remisión (campos `guiaRemitente`, `guiaDestinatario`)
- 14 Recibos servicios públicos (antes era código interno SP, ahora 14 oficial)
- 15 BVME boleto aéreo, 16 boleto terrestre
- 20 Comprobante de retención (R001-###)
- 40 Comprobante de percepción (P001-###)
- 02 Recibo de arrendamiento (formulario virtual 1683)
- 91 Documento no domiciliado (USD/EUR, sin RUC peruano)

OUTPUT_JSON ahora incluye `docRelacionado`, `codigoRetencionPercepcion`, `guiaRemitente`, `guiaDestinatario`. El frontend puede ignorarlos hasta que se requiera persistirlos en BD.

### A/B test Claude Sonnet 4.6 vs Gemini stack (FIX 2026-05-07)

`src/services/claude.ts` (nuevo) + `src/services/invoice-ocr-processor.ts`: integración de Anthropic SDK (`@anthropic-ai/sdk`) para comparar accuracy contra el stack Gemini.

**Variables de entorno** (`/opt/invoice-system/.env`):
- `ANTHROPIC_API_KEY=sk-ant-api03-...` (de console.anthropic.com)
- `OCR_AB_CLAUDE_PERCENT=50` (porcentaje de uploads que va a Claude; 0=desactivado, 100=siempre Claude)
- `ANTHROPIC_MODEL=claude-sonnet-4-6` (default; se puede subir a `claude-opus-4-7` si quieres más accuracy)

Cuando un upload cae en el % de Claude: reemplaza Vision+Gemini Flash en una sola llamada (más caro pero ~97.6% accuracy según benchmarks 2026). El **fallback Gemini 2.5 Pro** sigue corriendo después si quedan campos críticos vacíos. Costo Sonnet 4.6: ~$0.005/doc.

Para comparar resultados: `journalctl -u invoice-system | grep -E "Provider usado|Claude completed|Gemini reforzó"` muestra qué proveedor procesó cada doc. La columna `ocrProvider` se devuelve al frontend pero NO se persiste en BD aún (si quieres analytics, agregar columna en `invoices`).

### Glosa al subir documento — modal post-OCR (FEATURE 2026-05-18)

Tras subir un documento (single o batch) aparece automáticamente `InvoiceReviewModal` con: miniatura + datos extraídos por OCR (proveedor, RUC, serie, fechas, totales) + textarea grande de glosa (opcional, max 500 chars). El usuario puede dejarla vacía (autogenerado se mantiene) o escribir descripción libre que sustituye la auto.

**Frontend** (`src/app/page.tsx` + `src/components/InvoiceReviewModal.tsx`):
- Estado `reviewQueue: string[]` en page.tsx; cada upload exitoso hace push del `invoice.id`.
- Modal aparece cuando `reviewQueue.length > 0 && !showMultiUploadProgress`. Toma el primer ID; al cerrar, shift al siguiente.
- El modal hace polling al GET `/api/invoices/[id]` cada 1.5s hasta `status==='COMPLETED'` o timeout 60s. Pre-rellena glosa con `glosaEditada || conceptoGasto || resumenItems`.
- Al "Guardar" → PATCH `/api/invoices/[id]` con `{ glosaEditada }`. Al "Omitir" cierra sin tocar.

**Backend** — propagación de glosa a tabla intermedia MSSQL (`[Descripción Producto]`):
- `InvoiceData` interface (`src/services/sqlserver/base.ts`) ahora incluye `glosaEditada?` y `conceptoGasto?`.
- `insertInvoice` e `insertCajaChicaInvoice` (`src/services/sqlserver/invoice-repository.ts`) priorizan: `glosaEditada || conceptoGasto > items[0].descripcion > resumenItems > fallback inteligente por tipoDoc`.
- Callers propagan los dos campos: `invoice-export-pipeline.ts` (upload con nroRendicion), `[id]/route.ts` (PATCH re-export y UPDATE), `[id]/assign-number/route.ts`, `[id]/assign/route.ts`.
- El UPDATE de MSSQL en `[id]/route.ts:241-244` ya existía — manda glosa como `Descripcion` a la columna `[Descripción Producto]`.

**Comportamiento al subir sin nroRendicion**: la glosa se guarda en BD (`invoice_system.invoices.glosaEditada`) pero el sync MSSQL solo ocurre cuando se asigna nroRendicion. En ese momento (`assign-number/route.ts`) se hace DELETE+INSERT en la tabla intermedia con la glosa ya guardada.

### Aplicar NDC (Nota de Crédito) — rendiciones y cajas chicas (FEATURE 2026-06-01)

Botón **"Aplicar NDC"** en la pantalla de operación (RENDICION / CAJA_CHICA, solo cuando hay una
rendición/caja seleccionada). Abre `ApplyCreditNoteModal` (premium, `components/ui/Modal`): paso 1
elegir la factura destino de ESA misma rendición (combobox searchable que llama
`GET /api/invoices?tipoOperacion=...&nroRendicion=...&status=COMPLETED&excludeCreditNotes=true`),
paso 2 escanear la NDC (reutiliza `POST /api/invoices/upload`).

**Cómo se sincroniza al ERP (clave)**: la NDC se sube por el MISMO flujo de upload con
`appliesToInvoiceId` en el FormData. El OCR detecta tipo 07 → `normalizeDocumentType` lo mapea a
`"NOTA DE CRÉDITO ELECTRÓNICA"` → el pipeline (`invoice-export-pipeline.ts`) la sincroniza a la
tabla intermedia con `[Tipo Documento]="NOTA DE CRÉDITO ELECTRÓNICA"` y `[Total Factura]` POSITIVO,
**sin tocar el repositorio MSSQL**. El procedimiento del contable la reconoce y la pone sola en el DEBE.

**Constante del tipo**: `NDC_TIPO_DOCUMENTO` en `src/lib/credit-note.ts` (= `"NOTA DE CRÉDITO ELECTRÓNICA"`).
Verificar con la PRIMERA NDC real que caiga en el debe; si el ERP espera el código `"07"`, cambiar
SOLO esa constante (es el único punto). A 2026-06-01 NO hay ninguna NDC (tipo 07) en BD aún.

**Backend** (`api/invoices/upload/route.ts`):
- Lee `appliesToInvoiceId`; valida factura destino (misma org + mismo nroRendicion + mismo tipoOperacion + no-NDC).
- Crea el invoice con `isCreditNote=true` + `appliesToInvoiceId`. NDC **no requiere aprobación**.
- `processInvoiceOCR` (red de seguridad): si el OCR no detectó tipo 07 → fuerza `documentType=NDC_TIPO_DOCUMENTO`+`documentTypeCode='07'`.
- Validación NO bloqueante: `creditNoteMatchesInvoice(docRelacionado, target.serieNumero)`; si no coinciden, agrega aviso a `observacion`.
- `InvoiceOcrProcessor.processOcr(..., { isCreditNote })`: normaliza montos a POSITIVO antes de `sanitizeMontos`
  (Gemini devuelve NDC en negativo por prompt; Claude positivo). Se propagó `docRelacionado` en los paths Gemini.

**BD** (`invoice_system.invoices`): columnas nuevas `isCreditNote BOOLEAN NOT NULL DEFAULT false` +
`appliesToInvoiceId TEXT` (FK self-referencial `ON DELETE SET NULL` — si se borra la factura, la NDC NO se borra) +
índices. Migración `prisma/migrations/20260601170000_add_credit_note_link/`. Ya aplicada vía psql (ALTER aditivo) + GRANT a `whatsapp_user`.

**Resta del monto (solo vista; el ERP descuenta por su lado)**: `computeNetForInvoices()` en `credit-note.ts`
calcula, por factura, cuánto le restan las NDC que la referencian (`appliesToInvoiceId`) y el total neto.
`InvoicesTable` muestra badge NDC (monto en negativo), badge "Con NDC" + neto en la factura afectada, y un
`tfoot` con Facturas / NDC aplicadas / **Neto** (con tooltip). `InvoiceCards` muestra los mismos badges + neto.

**Endurecido post-revisión (2026-06-01)**:
- **Solo tipo 07 cuenta como NDC**: si en el flujo "Aplicar NDC" el OCR detecta un tipo CLARO que NO es Nota de Crédito (Nota de Débito 08, Factura, Boleta, Recibo) → NO se aplica como NDC (avisa + desmarca `isCreditNote`, no resta; un débito SUMA). Antes la detección usaba `includes('NOTA DE')` y capturaba la Nota de Débito. Solo `documentTypeCode==='07'` o `/NOTA DE CRÉDITO/`; vacío/`00` → red de seguridad fuerza NDC.
- `computeNetForInvoices`: `totalNdc`/`totalNeto` solo descuentan NDC cuyo target está presente (una NDC huérfana no desbalancea el total).
- `InvoicesTable` no etiqueta moneda en el total si la rendición mezcla PEN+USD.

### Anti-confusion emisor/receptor + total real (FIX 2026-05-18)

Caso F007-39732 (QUEIROLO DE BARBIERI): Vision Expense Parser confundió el RUC del cliente (Azaleia 20374412524) con el del emisor, y tomó "Total valor venta gravado: 106.27" como `totalAmount` (real: 128.60 = gravado + IGV 19.14 + ICBPER 3.19). El check `azaleiaIsReceptor` previo no disparó porque la regex `[^\n]*` no atraviesa saltos de línea (doc multi-columna).

**Cambios** (`src/services/invoice-ocr-processor.ts`):
1. **Regla dura `rucEmisor === AZALEIA_RUC`**: invalidar SIEMPRE (Azaleia jamás es emisor en este sistema; no necesita señales adicionales). Aplica tanto en el bloque Vision como en una "red de seguridad final" que cubre Claude / Gemini puro / Vision.
2. **Regla dura `rucEmisor === rucReceptor`**: imposible — invalidar rucEmisor (también en red de seguridad final).
3. **Regex Importe Total robusta a multi-columna**: cambio de `\s*` a `[\s\S]{0,200}?` para atravesar texto distractor entre el rótulo y el monto (típicamente la frase "Esta es una representación impresa..."). Global match, se queda con el último.
4. **Sanity check gravado + IGV + ICBPER**: si Vision tomó "Total valor venta gravado" como total, comparar contra suma real y corregir.

**Fallback histórico vendorName** (`src/app/api/invoices/upload/route.ts`): ahora salta cuando `rucEmisor === AZALEIA_RUC`. Sin este guard, los invoices anteriores mal etiquetados propagaban su `vendorName` (ej. "QUEIROLO DE BARBIERI" se contagió 2 veces al ser aplicado al RUC equivocado).

**Config Claude**: subido `OCR_AB_CLAUDE_PERCENT=100` y `ANTHROPIC_MODEL=claude-opus-4-7` (antes 50% Sonnet 4.6). El stack Vision+Gemini queda como fallback si Claude falla.

**Pendiente**: 35 invoices históricos con `rucEmisor='20374412524'` (Azaleia como emisor — imposible) requieren revisión manual contra foto + SUNAT.

### Fallback Gemini 2.5 Pro al final del pipeline (FIX 2026-05-07)

`src/services/invoice-ocr-processor.ts` (después del flujo Vision/Gemini Flash): si después del OCR siguen vacíos `rucEmisor` (en docs no-ticket), `totalAmount`, `serieNumero` (en docs no-ticket) o `razonSocialEmisor` cuando hay RUC → último intento con `gemini-2.5-pro` (mejor accuracy). Solo rellena los campos que faltan, no sobrescribe los que ya están bien. Costo extra estimado: ~$1-3/mes (solo se dispara en docs problemáticos, ~5-10% del total).

### Placeholder `'SV'` en tabla intermedia MSSQL

`src/services/sqlserver/base.ts:183` define `sanitizeRequired(input, maxLength, defaultValue='SV')`. Cuando el invoice se sincroniza con `razonSocialEmisor`/`rucEmisor`/`serieNumero` en null, se inserta literal `'SV'` (Sin Valor) en `[CntCtaRendicionDocumentosIA]` o `[CntCtaCajaChicaDocumentosIA]` (`AzaleiaPeru` en `190.119.245.254`).

Cuando un usuario reporta "en la tabla intermedia/ERP aún dice SV", verificar:
1. Estado actual en MSSQL: `SELECT [ID],[Razón Social Emisor],[RUC Emisor] FROM [dbo].[CntCtaCajaChicaDocumentosIA] WHERE [ID]=...`
2. Si el invoice ya tiene los datos correctos en `cockpit_db`, hacer UPDATE directo en MSSQL con el valor real (los UPDATEs subsiguientes del flujo solo se disparan si el usuario re-asigna el `nroRendicion`).

Conexión MSSQL (creds en `/etc/systemd/system/campo-service.service` o cifrado en `organization_settings`): `sqlcmd -S 190.119.245.254,1433 -U cpalomino -P '<pass>' -d AzaleiaPeru -C`.

### Panel "Sincronización con el contable" — botón de emergencia (FEATURE 2026-05-26)

El paso de la tabla intermedia (`CntCtaCajaChicaDocumentosIA`) a la contable final
(`CntCtaCajaChicaDetalles`) **NO lo hace cockpit**: lo hace el SP del ERP
`dbo.Azl_PcdConInsertaCajaChicaIA`, ejecutado por el job de SQL Agent
**`POS - TareaCada2minutos`** (schedule "Cada 2 Min") como primer comando de su step.
Si ese job se cuelga (caso 2026-05-26: ~2h atascado en `CXPACKET`, sin blocking),
los documentos dejan de pasar al contable aunque estén bien en la intermedia.

Panel admin **`/admin?tab=erp-sync`** (solo `SUPER_ADMIN`) que muestra el estado
(semáforo verde/ámbar/rojo, última corrida OK, documentos pendientes) y un botón
**"Liberar sincronización"** que reinicia el job (`sp_stop_job` + espera 5s + `sp_start_job`).

- Backend: `src/services/sqlserver/erp-sync-repository.ts` (`getStatus()` + `release()`).
  Endpoint `src/app/api/admin/erp-sync/route.ts` — `GET` estado / `POST` liberar.
  Auth `SUPER_ADMIN`, auditado (`AuditAction.SETTINGS_UPDATE`, `targetType='ERP_SYNC'`).
- Frontend: `src/components/admin/ErpSyncTab.tsx` (tab dinámico en `admin/page.tsx`,
  visible solo a `SUPER_ADMIN` como Notificaciones). Auto-refresh 20s + confirmación.
- Usa las credenciales MSSQL de `organization_settings` (usuario `cpalomino` = **sysadmin**,
  por eso puede `sp_stop_job`/`sp_start_job`). El SP barre cajas abiertas
  (`CodEstado='00'`, año>=2025, `CodLocal IN (1,11)`), usuario con `@`, docs no presentes en `Detalles`.
- **El SP `Azl_PcdConInsertaCajaChicaIA` tenía hardcodeado `CodLocal=1` (solo Arica)** → todo documento
  subido por el app de una sede ≠ Arica quedaba parado para siempre en la intermedia, aunque estuviera
  perfecto. **2026-06-05**: se amplió a `CodLocal IN (1,11)` para incluir **Chilca** (Christian autorizó
  "solo Chilca por ahora"). Caso: caja 664 (Chilca) con 6 docs atascados → posteados (Detalles 8→14, Arica
  intacto). Backup del SP original + script `erp-sp-chilca.ts` en
  `/opt/backups/gestiondoc-arica-chilca-20260605_*`. La réplica de este filtro en `getStatus()` de
  `erp-sync-repository.ts` también quedó en `IN (1,11)`. **Casapalca (2) y otras sedes SIGUEN paradas**
  (no autorizadas aún): para sumar otra sede, agregar su CodLocal en los DOS filtros del SP + en la réplica.
  El SP no es CodLocal-aware en su subconsulta `IN(nrorend ... CodLocal IN (1,11))` (empareja por NroRend),
  quirk pre-existente de bajo riesgo; si en el futuro dos sedes comparten NroRend, hacerlo CodLocal-aware.
- **Gotcha tabla intermedia**: `[Correlativo]` (int) = orden de subida; `[Fecha]` = fecha del
  COMPROBANTE (no de subida). Ordenar por `Fecha DESC` esconde docs recién subidos con fecha vieja.
- **Alerta WhatsApp automática** (2026-05-26): `src/app/api/cron/erp-sync-check/route.ts` (auth header
  `x-cron-secret`=`CRON_SECRET`) vigila el job; si lleva `ERP_SYNC_ALERT_THRESHOLD_MIN` (10) min atascado,
  manda WhatsApp a `ERP_SYNC_ALERT_WHATSAPP` (default `51918131082`) vía `WhatsAppNotifier`. Anti-spam:
  1 aviso/racha + recordatorio 2h + aviso "normalizado"; estado en `data/erp-sync-alert-state.json`.
  Endpoint y `scripts/erp-sync-alert.sh` probados. **ACTIVO en crontab root cada 5 min** (desde 2026-05-26):
  `*/5 * * * * /opt/invoice-system/scripts/erp-sync-alert.sh >> /var/log/erp-sync-alert.log 2>&1`.
  Env nuevas en `.env`: `CRON_SECRET`, `ERP_SYNC_ALERT_WHATSAPP`, `ERP_SYNC_ALERT_THRESHOLD_MIN`.

### React #310 (hook tras `return` temprano) + gate de lint en el build (FIX 2026-06-02)

Síntoma: la **home `/gestiondocumentos` crasheaba** (pantalla en blanco tras "Cargando...") con `Minified React error #310` ("Rendered more hooks than during the previous render"). Root cause: en `src/app/page.tsx` el `useMemo` de `ndcNet` (feature NDC del 2026-06-01) quedó **debajo** de los `return` tempranos `if (status==='loading'||loading)` y `if (!session)`. En el 1er render NextAuth está `loading` → corta antes → el hook no corre; al resolver a autenticado el hook SÍ corre → +1 hook respecto al render previo → React aborta el árbol. **Fix**: mover el `useMemo` ARRIBA de todo `return`, junto al resto de hooks (regla de los hooks). Cualquier hook nuevo en una page con early returns va antes de ellos.

**Por qué llegó a prod**: `next build` (Next 14) **NO corre ESLint con flat config** (`eslint.config.mjs`), así que el `react-hooks/rules-of-hooks` (que SÍ detecta el patrón, verificado) nunca frenó el deploy. **Defensa permanente**: el script `build` ahora es `prisma generate && eslint src/ --quiet && next build` — un error de lint (hook condicional, etc.) ahora **rompe el build** antes de desplegar. `--quiet` ignora los 566 warnings preexistentes; solo falla ante errores. Auditar a mano: `npx eslint src/ --quiet` (0 = limpio).

### Segregación de visibilidad por SEDE — Arica / Chilca / tiendas (FEATURE 2026-06-05)

"Juntos pero no revueltos": cada persona ve **solo su(s) sede(s)**; los documentos NO se mezclan.
Antes `APROBADOR` estaba en `ROLES_VIEW_ALL` y veía TODO (Arica + Chilca revueltos).

- **Núcleo**: `src/lib/sede-scope.ts` — `resolveSedeScope(user)` devuelve `{ viewMode: 'all'|'sede'|'own',
  viewSedeIds, approveAll, approveSedeIds }`. `sedeWhereFragment(scope,{requestedSedeId,relation,ownField})`
  = fragmento Prisma para filtrar por la sede del CREADOR del doc. `canApproveSede(scope, docSedeId)`.
  - **HQ** (`SUPER_ADMIN/ORG_ADMIN/STAFF/VERIFICADOR/SUPERVISOR/SUPERVISOR_TIENDAS`) → ve y aprueba TODO.
  - **APROBADOR** → ve y aprueba SOLO su `sedeId`; ve (solo-lectura) las sedes de `users.viewSedeIds`.
  - Resto (USER_L1/L2/L3, tiendas) → solo lo suyo (sin cambios).
- **Campo nuevo**: `users.viewSedeIds TEXT[]` (migración `20260605170000_add_view_sede_ids`). Sedes
  ADICIONALES de solo-lectura; NO dan aprobación. Ej.: Amanda/Nathalia (`sedeId`=Arica, aprueban Arica)
  con `viewSedeIds=[Chilca]` → ven Chilca pero NO lo aprueban. Renzo Valdivia / Jorge Robles
  (`sedeId`=Chilca, sin extra) → ven y aprueban SOLO Chilca, **no ven Arica**.
- **Endpoints acotados** (todos usan el helper): lista `invoices`, `planillas-movilidad` (GET),
  `planillas-movilidad/pendientes`, `gastos-reparables` (GET); aprobación `planillas-movilidad/[id]/aprobar`,
  `gastos-reparables/[id]/aprobar`, `planillas-movilidad/bulk-actions`, `gastos-reparables/bulk` (candado por
  sede); reportes `reports/movilidades-aprobadas`, `reports/aprobadores-comparativa`. Los endpoints `pendientes`
  y las listas devuelven `canApprove` por fila (false = sede de solo-lectura).
- **Pestañas**: `GET /api/me/scope` → `{ viewMode, multiSede, sedes:[{id,nombre,codLocal,tipo,canApprove}] }`.
  Frontend `aprobacion-planillas/page.tsx`: barra de pestañas premium (Todas + sedes principales + dropdown
  "Tiendas"); badge de pendientes por sede; candado "solo lectura" en sedes no aprobables; botón Aprobar/
  Rechazar y checkbox ocultos donde `canApprove===false`. Las listas aceptan `?sedeId=` (intersectado SIEMPRE
  con lo permitido en el backend — nunca se confía en el cliente).
- **Al crear un endpoint nuevo que liste/actúe sobre invoices/planillas/gastos**: aplicar
  `sedeWhereFragment` (lectura) o `canApproveSede` (acción). NO te bases en `ROLES_VIEW_ALL` (aún incluye
  APROBADOR por compatibilidad; el helper lo saca a propósito). `mis-planillas` (solo-propio),
  `asociar`/`aprobadas-sin-asociar` (solo HQ) y `public/invoices` (por API-key) NO necesitan scope.
- Backup completo (code+BD+systemd+SP): `/opt/backups/gestiondoc-arica-chilca-20260605_*`.

## Deploy

```bash
cd /opt/invoice-system
npm ci
npm run db:migrate     # solo si hay migrations nuevas
npm run build          # corre gate de lint (eslint --quiet) + genera .next/standalone
systemctl restart invoice-system   # ENCADENAR con &&: build deja ventana de 500 hasta el restart
journalctl -u invoice-system -n 50
```

Verificar: `curl https://aplicaciones.azaleia.com.pe/gestiondocumentos/api/health` (si existe) o pegada al frontend.

## Validación

- `npm test` (vitest) antes de deploy
- Login OK en producción
- Subir una factura de prueba → OCR detecta campos → persist en `invoices`
- Revisar `logs/` y `journalctl` sin errores rojos

## Referencias

- Ecosistema: `/opt/CLAUDE.md`
- Lista de docs internos del repo: ver README raíz o `DOCUMENTATION-GUIDE.md`
- Regla naming: `feedback_cockpit_naming.md` (memoria personal)
