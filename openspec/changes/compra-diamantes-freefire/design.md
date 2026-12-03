# Design: Compra Diamantes Free Fire + Auth Hardening (OTP/Google/Enforcement)

- **Change**: `compra-diamantes-freefire`
- **Phase**: `sdd-design`
- **Backend**: `openspec` (engram no disponible en esta sesión — artifact se escribe a filesystem)
- **Depends on**: `proposal.md` (v2), `specs/{diamond-services,diamond-orders,auth-verification}/spec.md`, `explore.md`
- **Codebase verificado**: sí — todos los paths y claims de este diseño fueron leídos del código real antes de escribirse.

---

## ⚠️ RECONCILIATION (2026-10-30) — decisiones invalidadas por la migración a Vercel

> El cambio se pausó en B3 (muerte de Firebase billing) y desde entonces el repo
> migró compute a **Vercel Express** (`api.cjs` → `api/src/app.js`, envelope
> `{data}`→`{result}`, registry en `api/src/registry.js`, **sin Cloud Functions
> deploy**; `functions/*.js` quedaron como handlers puros `(data, context)`).
> Esta sección marca qué de este documento sigue vigente. **El resto del design se
> preserva como histórico** — las decisiones de modelo de datos, tx, idempotencia y
> UX NO cambiaron. Detalle de auditoría con evidencia: `tasks.md § RECONCILIATION`.

| Decisión / sección | Estado | Corrección |
|---|---|---|
| **DD5** (región `us-central1`, `getFunctions(app,'us-central1')`, riesgo R-1) | **OBSOLETA** | Sin CF deploy la región es la de Vercel (`vercel.json`: `regions:["iad1"]`). El cliente llama `customCallable(fn, data)` → `POST ${VITE_API_URL}/api/${fn}` con Bearer (`src/services/apiClient.ts`). `firebase functions:list` ya no aplica |
| Patrón "callables v1 `https.onCall` + `runWith`" (Technical Approach, DD12, Interfaces/Contracts § Callables) | **REEMPLAZADO** | Los handlers viven en `functions/*.js` como funciones puras `(data, context)` y se registran en `api/src/registry.js` (`{auth:'bearer'|'none', handler}`); errores siguen siendo `HttpsError` (mapeados a HTTP por `api/src/errors.js`) |
| Export surface `functions/index.js` `Object.assign` (DD14, File Changes) | **OBSOLETO** | `functions/index.js` eliminado. Registrar = agregar fila a `FN_REGISTRY` + fila a la tabla paridad de `api/tests/registry.test.js` |
| Wrappers `httpsCallable(functions,'x')` en `marketplace.ts`/`auth.ts` (Interfaces/Contracts, DD12, Testing Strategy "mock httpsCallable") | **SUSTITUIDO (ya adaptado en código B2.3)** | `customCallable('x', data)` en todas partes; los mocks de tests deben mapear `customCallable`, no `httpsCallable` |
| **DD2/DD9/DD6-8/DD10/DD13** (logging OTP, `requireVerifiedClient`, modelo de datos, tx diamante, emails/Telegram, script migración) | **VIGENTES** | Sin cambios: el helper es `(context)` y recibe el `context={auth}` que Express construye en `app.js:33-42`; tx, índices y payloads idénticos. Telegram reutiliza `sendTelegramAdminNotification` (`functions/telegram.js:28`) |
| **DD14** bloque `otpVerifications` deny-all en rules | **PARCIAL** | El bloque agregado en B1.3 se perdió en una reescritura posterior de `firestore.rules` (default-deny lo cubre implícitamente) → restaurar en `tasks.md` R0.1 |
| **Migration/Rollout** fases 4-6 (`firebase deploy --only functions`, `functions:list`) | **INVALIDADAS** | Deploy = `vercel --prod` (API) + `firebase deploy --only firestore` (rules+índices, **sigue en Firebase**) + hosting (`firebase deploy --only hosting`). Ver `tasks.md` V2 |
| **Testing Strategy** "E2E Cypress (`test:e2e`)" | **OBSOLETA** | Cypress congelado (script raíz lo declara). E2E vivo = Playwright en `e2e/` (precedente `e2e/otp.spec.ts`) → `tasks.md` T4 |
| `functions/index.js:5 setGlobalOptions` (evidencia de DD5) | **HISTÓRICA** | Archivo eliminado; la evidencia se conserva sólo como registro de por qué la spec original de región estaba mal |

---

## Technical Approach

Dos workstreams que comparten un gate: **usuario autenticado + email verificado** antes de mover dinero.

- **WS-B (primero)**: OTP de 6 dígitos reimplementado como callables v1 (`functions/otp.js`) reutilizando la lógica de streamcontrol (SHA-256, TTL 10 min, 5 intentos) pero con el **Redis rateLimiter existente** y el **SMTP por tenant** (`sendEmail`). Google sign-in como acción Zustand + wrapper en `services/auth.ts` (sin React Context). Migración day-one por script Admin SDK. Enforcement server-side vía helper compartido `requireVerifiedClient(context)` en todos los callables que mueven dinero.
- **WS-A (desarrollo en paralelo, integración después del enforcement)**: `services.serviceType: 'diamond'`, colección dedicada `diamondOrders` con transacción atómica + idempotencia Redis + doc-ID determinista, ciclo `pending → completed|rejected` con refund en transacción, notificaciones email/Telegram fuera de transacción, exclusion server-side del canal mayorista.

Filosofía de diseño: **seguir los patrones existentes del repo** (callables v1 + `runWith`, wrappers `httpsCallable` en `marketplace.ts`, página-admin tipo `Recharges.tsx`, reglas estilo `purchases`, `withIdempotency` de Redis) en vez de introducir frameworks o abstracciones nuevas.

---

## Architecture Decisions

### Decision 1 (deferida): Exclusión de diamantes del canal mayorista

**Choice**: función nueva de capa-datos `getWholesaleServices(tenantId)` en `src/services/firestore.ts` = `getServices()` + filtro `serviceType !== 'diamond'` **post-fetch**; única consumidora: `src/pages/reseller/CatalogoMayorista.tsx:65` (hoy llama `getServices(tenantId)` directamente). `getServices` compartida **no se toca** (home intacta). La exclusión **verdaderamente server-side** la garantizan los guards en `processBulkPurchase` y `processPurchase` (ver Decision 8).

**Alternatives considered**:
- *Filtrar dentro de `getServices`*: rompe el home (mismo function para `useServices()` → `Home.jsx` y para el catálogo mayorista). Descartado.
- *Query-level `where('serviceType','!=','diamond')`*: **Firestore excluye documentos donde el campo no existe** → todos los servicios legacy (sin `serviceType`) desaparecerían del catálogo mayorista a menos que se haga backfill previo. Riesgo de fuga silenciosa de catálogo por un operator malinterpretado. Descartado como mecanismo único.
- *Flag `wholesale: false`*: mismo problema de campos ausentes en docs legacy + campo redundante con `serviceType`. Descartado.

**Rationale**: `CatalogoMayorista` es el **único** consumidor reseller de servicios (verificado: `ResellerDashboard` no consume servicios). Un wrapper de capa-datos elimina la fuga en el origen de datos del componente (no es un `&&` en el JSX), es diff de 1 línea en el call-site, y cero riesgo para la home. El backfill opcional `serviceType:'subscription'` (Decision 6) deja la puerta abierta a filtrado query-level futuro, pero **la corrección no depende de él**.

**Belt-and-suspenders**: `processBulkPurchase` rechaza `serviceType==='diamond'` con `failed-precondition` y `processPurchase` también rechaza diamantes (spec diamond-services) — el reseller que conozca el `serviceId` no puede comprar.

---

### Decision 2 (deferida): Logging del outcome de envío OTP

**Choice**: `sendEmail(tenantId, to, subject, html)` (`functions/email.js:216`) pasa a **retornar** `{ ok: true } | { ok: false, error: string }` (hoy traga errores y retorna `undefined` incluyendo el early-return de "SMTP not configured"). Cambio retrocompatible: los callers actuales (`purchases`, `recharges`, `email-imap`, tickets) ignoran el return. En `sendOtpVerification`:

1. Log estructurado con `createModuleLogger('otp')`: `otp.send.success` / `otp.send.failed` con `{ tenantId, emailHash (nunca email en claro en error logs), error }`.
2. Si falla: **borrar el doc OTP recién escrito** (código huérfano que nadie recibió), **liberar el rate-limit** (`resetRateLimit('otp', email)` — el usuario no debe esperar 60s por un SMTP roto), y lanzar `HttpsError('internal', 'No se pudo enviar el código. Intentá de nuevo.')` (copy genérico, sin filtrar detalle SMTP).
3. Si SMTP no está configurado para el tenant → mismo tratamiento con `error: 'SMTP_NOT_CONFIGURED'` (hoy es un `console.warn` silencioso — invisible).

**Alternatives considered**:
- *Retornar `success:false` sin throw*: el cliente tendría que interpretar un resultado "suave" y el panel OTP igual necesita mostrar error + reintentar — mismo UX, pero rompe la convención del repo (callables lanzan `HttpsError`).
- *No fallar y sólo loguear*: el usuario queda bloqueado sin saber por qué (riesgo B2 del proposal). Descartado.
- *Métrica en `monitoring.js`*: factible (`recordErrorByCode('SMTP_SEND_FAILED', ...)` ya existe) pero acopla OTP a descriptors de métricas de purchases. **Default**: logs estructurados + alerta por log en prod; dejar `recordErrorByCode` como mejora opcional.

**Rationale**: visible (log + error al usuario + retry inmediato), no bloquea el resto del flujo de registro (el registro ya ocurrió; sólo el paso OTP falla), y no hay cambios en callers existentes.

---

### Decision 3 (deferida): Dónde vive el flag de verificado + cómo lo expone Zustand

**Choice — servidor (doble fuente, roles distintos)**:

| Rol | Doc Firestore (espejo, sólo UI) | Fuente autoritativa (enforcement) |
|---|---|---|
| `client` | `customers/{uid}.emailVerified` (+ `emailVerifiedAt`) — escrito por `verifyOtpCode` y por la migración | **claim `email_verified` del ID token** |
| `admin` / `superadmin` | `users/{uid}` — **NO se toca** (exentos; escribir `customers/{uid}` para un admin crearía un doc basura) | exento por claim `role` |
| `reseller` | `resellers/{uid}` — **NO se toca** (exento) | exento por claim `role` |

La migración marca `emailVerified: true` en **Auth para todos** (`updateUser`), pero el espejo Firestore sólo se aplica **si ya existe** el doc `customers/{uid}` (update, nunca create — refinamiento sobre el spec, evita crear clientes fantasma para admins).

**Choice — cliente (Zustand)**: `authStore` gana `emailVerified: boolean` + acción `refreshVerification()`:

- Set en el callback de `onAuthChange` desde `currentUser.emailVerified` (src/store/authStore.ts:40).
- `refreshVerification()`: `await user.reload()` + `await user.getIdToken(true)` → `set({ emailVerified: auth.currentUser.emailVerified })`. Se invoca tras `verifyOtpCode` y tras `signInWithGoogle`.
- `useAuth` re-exporta `emailVerified` + `refreshVerification`. **No se introduce React Context** (decisión del proposal).

**Alternatives considered**:
- *Leer `customers/{uid}.emailVerified` en el store*: el doc es un espejo escribible por el propio cliente (reglas `customers` permiten update propio) → un usuario malicioso podría auto-setearlo y engañar a cualquier gate client-side. El token no es forjable. Descartado como fuente.
- *Sólo Auth, sin espejo*: el spec pide dual write; además UIs que lean el doc (admin `Clientes.tsx`) ven el estado sin reload de token. Mantenido el espejo, con regla anti-self-tamper (Decision 14).

**Rationale**: token = verdad (B3 del proposal), doc = espejo para UI, un solo writer (`verifyOtpCode` + migración).

---

### Decision 4 (deferida): MisServicios y los pedidos diamante

**Choice**: pedidos diamante **nunca** entran al builder de credenciales (`rows`/`AccountRow` de MisServicios.tsx:126-187). Se carga con query propia (`getDiamondOrders(uid)`) y se renderiza como **sección propia con tabla y estados propios**:

- `src/components/customer/DiamondOrdersSection.tsx` (nuevo) — tabla: servicio, FF ID, precio, fecha, **estado label** (`Pendiente|Completado|Rechazado`), montado en el tab `servicios` de `MisServicios.tsx` **encima** de la tabla de credenciales (los pedidos diamante no tienen credenciales/perfiles/ticket).
- `Movimientos.tsx` recibe `diamondOrders` como prop opcional y las mergea como movimientos con label legible (`statusLabel()`), monto `-price` en pending/completed y marca "reembolsado" en rejected (el `balanceTransactions` de refund ya existe).

**Alternatives considered**:
- *Filtrar diamante de MisServicios y mostrarlo sólo en Movimientos*: el spec exige "own rows ... Pendiente/Completado/Rechazado" en la historia de servicios — sólo Movimientos quedaría flojo.
- *Mapear pedidos al union `Purchase` + fila en el builder*: reintroduce el bug R8 (filas rotas sin `credential`/`profiles`/`durationDays`). Descartado.
- *Nueva tab "Pedidos"*: cambia la navegación existente (6 tabs) por algo que tendrá 1-2 filas. Sección inline es más simple.

**Rationale**: cumple el spec literalmente, cero cambios al builder de credenciales (que es frágil), labels en un solo `statusLabel()` reutilizable por ambas vistas.

---

### Decision 5: Región de los callables — **corrección verificada** (la spec dice `southamerica-east1`)

**Choice**: los nuevos callables se crean con el **mismo patrón v1 existente** (config.js `functions.https.onCall` + `runWith`) y quedan en **`us-central1`**, usando la instancia compartida `src/services/firebase.ts:23` → `getFunctions(app, 'us-central1')`.

**Evidencia (verificada en el código, no asumida)**:
1. `functions/index.js:5` llama `setGlobalOptions({region:'southamerica-east1'})` desde `firebase-functions/v2`, pero **ningún archivo crea funciones v2** (grep: sólo ese import) — en firebase-functions 4.9.0 ese setter alimenta únicamente el spec de funciones v2 (`lib/v2/options.js`, módulo-local); las funciones **v1** (todas las de este repo: `require('firebase-functions')` en `config.js:1`) despliegan por defecto en `us-central1` y no leen esa config.
2. Cero ocurrencias de `.region(` o `regions:` en `functions/` → ninguna fuerza otra región.
3. El cliente (`getFunctions(app,'us-central1')`) ya llama con éxito a `processPurchase`, `processRecharge`, etc. en producción → esas funciones **están** en us-central1.

**Alternatives considered**: crear los nuevos callables como v2 en `southamerica-east1` + segunda instancia `getFunctions(app,'southamerica-east1')` en el cliente → funciona pero bifurca el patrón (2 regiones, wrapper por región, tests distintos) sin beneficio. Sólo si operaciones exige la región SA por latencia se hace (migración v1→v2 de todo el bloque, fuera de scope).

**Rationale**: la regla del repo es "follow the existing pattern"; el claim de la spec/proposal era un error de lectura de `setGlobalOptions`. **Checklist de deploy**: confirmar con `firebase functions:list` la región real antes de shippear (ver Riesgos).

---

### Decision 6: Modelo de datos

**`services` (delta aditivo)** — `src/pages/admin/Services.jsx` → `createService`/`updateService` (Firestore SDK directo, sin callable):

```
serviceType?: 'diamond' | 'subscription'   // ausente ⇒ 'subscription' (docs legacy)
```

Servicio diamante guardado: `{ tenantId, serviceType:'diamond', name, price (COP>0), description, terms (obligatorio), category?, image?/images?, active, isPopular?, createdAt, updatedAt }` — **sin** `durationDays`, `pricing[]`, `wholesalePrice`, `hasCodeExtraction`, `benefits[]`.

**`diamondOrders/{orderId}`** — colección nueva, escrita **sólo por Cloud Functions**:

```
orderId       = `${tenantId}_${idempotencyKey}`     // doc-ID determinista (Decision 7)
tenantId      : string
customerId    : string                              // uid del comprador
customerEmail : string                              // context.auth.token.email (cuenta)
serviceId     : string
serviceName   : string                              // snapshot al comprar
price         : number                              // COP, leído DENTRO de la transacción
freeFireId    : string                              // ^\d{8,12}$
status        : 'pending' | 'completed' | 'rejected'
idempotencyKey: string
createdAt     : Timestamp
processedAt?  : Timestamp
processedBy?  : string                              // uid admin
rejectReason? : string
```

**`balanceTransactions` (entradas diamante)** — mismo patrón que `purchaseService.js:144` pero **dentro de la transacción** y con `tenantId` (los docs existentes no lo traen y la rama admin de las reglas lo necesita):

```
{ customerId, amount: ±price, type: 'diamond_purchase' | 'diamond_refund',
  serviceId, serviceName, diamondOrderId, tenantId, createdAt }
```

**`otpVerifications/{sha256(emailLowercase)}`** — nombre del spec (no `otpsVerificacion` de streamcontrol). Doc-ID = hash del email ⇒ un doc por email, el resend sobrescribe, **no necesita índice** (get por ID):

```
{ email, uid, tenantId, otpHash (SHA-256 del código), expiresAt: Timestamp (+10min),
  attempts: 0, maxAttempts: 5, createdAt: Timestamp }
```

Sin política TTL de Firestore en v1: la validez se chequea por `expiresAt` y el doc es deny-all; los docs se sobrescriben por email (crecimiento acotado). Cleanup opcional queda fuera de scope (default del proposal).

**Índices (`firestore.indexes.json`)** — los queries reales son:

- Admin `/admin/pedidos`: `where tenantId== , orderBy createdAt desc` → composite `diamondOrders: tenantId ASC, createdAt DESC` (espejo del patrón `recharges`). Los tabs de estado se filtran client-side (igual que `Recharges.tsx`), por eso **no** se necesita `tenantId+status+createdAt` (el del proposal era por si acaso; no se agrega índice sin query).
- Cliente: `where customerId== , orderBy createdAt desc` → composite `diamondOrders: customerId ASC, createdAt DESC`.
- `otpVerifications`: sólo get por doc-ID → **cero índices**.

---

### Decision 7: Idempotencia de `createDiamondOrder` (doble mecanismo)

**Choice**:
1. **Primario (patrón existente)**: `withIdempotency(idempotencyKey, tenantId, operation)` de `functions/services/idempotencyService.js` — **obligatorio** (key requerida, `validateIdempotencyKey`: 16-128 chars `[a-zA-Z0-9_-]`). El cliente genera una key por intento de compra (`crypto.randomUUID()`, 36 chars, cumple el regex) **al abrir el modal** y la reutiliza en doble-click/retry; se regenera al cerrar o tras éxito. Sin key → `invalid-argument` antes de cualquier lectura.
2. **Secundario (defensa en profundidad)**: **doc-ID determinista** `diamondOrders/{tenantId}_{idempotencyKey}`. Dentro de la transacción: si el doc ya existe → **retornar el order existente sin descontar**. Cubre el caso borde en que la operación falle *después* del commit de la transacción (Redis libera la key en error → retry con la misma key) — el segundo intento ve el doc y no descuenta dos veces.

**Alternatives considered**:
- *Sólo Redis*: correcto mientras Redis viva; `releaseIdempotencyKey` en error + un bug post-commit reproduciría doble descuento. El doc-ID es gratis (la key ya es input validado).
- *Sólo doc-ID*: pierde el resultado cacheado (respuesta `idempotent:true`) y el lock de concurrencia del patrón existente.

**Tradeoff aceptado**: el ID del doc se deriva de input del cliente — ya validado estrictamente por `validateIdempotencyKey`, y con prefijo `tenantId_` para imposibilitar colisión cross-tenant.

---

### Decision 8: Transacción de compra, guard de procesamiento y refund

**`createDiamondOrder` (orden exacta)**:

```
auth ✓ → requireVerifiedClient(context)
valida payload: serviceId, tenantId, idempotencyKey (validate), freeFireId /^\d{8,12}$/
  — freeFireId inválido/ausente ⇒ failed-precondition (spec) ANTES de transacción
withIdempotency(key, tenantId, () =>
  runTransaction:
    get service  → existe, tenantId match, active!==false, (serviceType||'subscription')==='diamond'
    get customer → existe, tenant match, balance >= price
    get orderRef(tenantId_key) → ¿existe? → retornar existente (sin deduction)
    update customer: balance -= price
    set orderRef: {…, status:'pending', …}
    set balanceTransactions: {amount: -price, type:'diamond_purchase', …}
) → fuera de transacción (Promise.allSettled + try/catch, nunca rechaza):
    sendEmail(tenant, token.email, "Pedido recibido", buildDiamondOrderReceivedEmail)
    sendTelegramAdminNotification(tenantId, payload)   // Decision 10
```

Precio **siempre** leído del service dentro de la transacción (R3). `balanceTransactions` dentro de la transacción (spec lo pide explícitamente; difiere de `purchaseService` que lo escribe afuera — se mejora, no se copia el bug).

**`processDiamondOrder`**:

```
auth → getUserRole(uid) → role ∈ {admin, superadmin} (patrón processRecharge:196-206)
       + tenant match con order.tenantId (superadmin bypass)
valida orderId/action ∈ {confirm, reject}
runTransaction:
    get order → existe, tenant ✓, status==='pending' si no ⇒ failed-precondition (guard ÚNICO puerta)
    update order: status, processedAt, processedBy, rejectReason?
    si reject: update customer balance += price   (FieldValue.increment, MISMA transacción, MISMO guard)
               set balanceTransactions {amount:+price, type:'diamond_refund', …}
fuera: email completado | rechazado (allSettled)
```

Estados terminales inmutables: el `get` + condición `status=='pending'` dentro de la transacción serializa doble-confirm y carrera reject-vs-confirm (R5/N2). Un segundo llamado ⇒ `failed-precondition`, sin tocar balance.

**Guards en callables existentes** (Decision 1 + spec diamond-services):
- `processBulkPurchase` (`purchaseService.js:188`): tras leer el service, `(serviceType||'subscription')==='diamond'` → `DIAMOND_NOT_PURCHASABLE` → `failed-precondition`, antes de tocar stock/balance.
- `processPurchase` (`purchaseService.js:17`): mismo guard tras el read del service.

---

### Decision 9: `requireVerifiedClient(context)` — helper de enforcement

**Choice**: nuevo módulo `functions/services/authVerification.js`:

```
EXEMPT_ROLES = ['admin', 'reseller', 'superadmin']
requireVerifiedClient(context):
  !context.auth                     → HttpsError('unauthenticated')
  token.role ∈ EXEMPT_ROLES         → return (exento)
  token.email_verified !== true     → HttpsError('failed-precondition', 'Email no verificado')
```

- **Fuente**: claims del ID token (`context.auth.token`), nunca Firestore (B3).
- **Role**: `token.role` (custom claims — patrón de `getUserRole`/`authStore`). Clients sin claim → no exentos → exigen verificado ✓.
- **Importers** (sólo handlers, después del check de `context.auth`):
  - `functions/purchases.js` → handler `processPurchase`
  - `functions/recharges.js` → handler `createRechargeRequest` (L101)
  - `functions/diamondOrders.js` → handler `createDiamondOrder`
- **NO se aplica** a `processBulkPurchase` (resellers exentos de todos modos) ni a `processRecharge` (es admin-gated ya).
- Lanzamiento: el helper se **crea** en la fase 0, pero se **conecta** a purchases/recharges recién en la fase 4 (post-migración) — `createDiamondOrder` nace con él (fase 5, también post-migración).

**Alternatives**: leer rol de Firestore `users/{uid}` (extra get por llamada, y reglas/claims son el patrón del repo). Descartado.

---

### Decision 10: Email templates y Telegram

**Templates — en `functions/email.js` (convención existente: todos los `build*Email` viven ahí y `buildEmail` aplica branding del tenant)**:

| Template | Disparador | Destino |
|---|---|---|
| `buildOtpEmail({ code })` | `sendOtpVerification` | email del token |
| `buildDiamondOrderReceivedEmail({ serviceName, price, freeFireId, orderId })` | creación | `context.auth.token.email` |
| `buildDiamondOrderCompletedEmail({ serviceName, price, freeFireId, orderId })` | `confirm` | idem |
| `buildDiamondOrderRejectedEmail({ serviceName, price, orderId, reason })` | `reject` | idem, menciona reembolso `+price` |

Contenido OTP: código en display grande, "vence en 10 minutos", "no lo compartas". Mismo wrapper `buildEmail` ⇒ branding/color/logo del tenant automático (getTenantSettings). No se crea archivo nuevo (el file crece ~150 líneas; extraerlo rompería el export existente de `email.js` en `index.js` sin ganancia).

**Telegram**: reutilizar `sendTelegramAdminNotification(tenantId, msg)` (`functions/telegram.js:28`, lee `tenants/{id}/secrets/telegram.adminChatId`) llamado **desde el callable post-transacción** (no trigger `onCreate` — el proposal coloca las fuerzas externas fuera de la transacción con `Promise.allSettled`; un trigger duplicaría el punto de envío y no tendría el resultado del callable). Payload:

```
💎 <b>Nuevo Pedido de Diamantes</b>
🎮 Juego: Free Fire
🛒 Servicio: {serviceName}
💵 Precio: ${price} COP
🆔 ID Jugador: {freeFireId}
👤 Cliente: {customerEmail}
📌 Pedido: {orderId} (pending)
🕐 Fecha: {locale es-CO, tz America/Bogota}
```

Sólo al admin del tenant (nunca a resellers — ellos no participan). Resell/no-notification ✓.

---

### Decision 11: Validación server-side del form de servicios (sin callable)

**Choice**: los servicios se crean **directo desde el cliente** (Firestore SDK + reglas admin, patrón existente). La validación server-side del spec (nombre/precio/T&C, sin `durationDays`/`pricing` para diamantes) se implementa **en `firestore.rules`**:

```
function validDiamondService(d) {
  return d.serviceType == 'diamond'
    && d.price is number && d.price > 0
    && d.name is string && d.name.size() > 0
    && d.terms is string && d.terms.size() > 0
    && !('durationDays' in d) && !('pricing' in d);
}
// services create/update: si request.resource.data.serviceType == 'diamond' → exigir lo anterior
```

**Alternatives**: callable `createDiamondService` — tocaría `Services.jsx` + `firestore.ts` + reglas de lectura, rompería el patrón "admin escribe directo" sin necesidad (las reglas ya validan permisos por tenant). Descartado.

**Rationale**: el "server-side" del spec se cumple (el cliente no puede persistir un diamante inválido aunque mande el doc a mano), sin cambiar el flujo de escritura. Validación client-side en el form (errores por campo) sigue existiendo para UX.

---

### Decision 12: Frontend — estructura de auth (OTP + Google)

**Puertos (copy + adapt, es un proyecto distinto a streamcontrol — sin imports cruzados)**:

| Archivo origen (streamcontrol) | Destino | Qué se hace |
|---|---|---|
| `src/components/Auth/OtpInput.tsx` (124 l, puro React+lucide) | `src/components/Auth/OtpInput.tsx` | Copiar casi tal cual; clases Tailwind del proyecto |
| `src/components/Auth/CooldownButton.tsx` (146 l) | `src/components/Auth/CooldownButton.tsx` | Copiar; `storageKey` default → `ejstore_otp_cooldown_until` |
| `src/components/Auth/VerificarEmail.tsx` (304 l) | **NO se porta** | Depende de AuthContext, react-hot-toast, WhatsApp, AuthLayout, searchParams |
| `src/components/Auth/OtpVerifyPanel.tsx` | **Nuevo**, compuesto | OtpInput + CooldownButton + flujo ejstore: auto-envío al montar, errores, `refreshVerification` |
| `src/components/Auth/GoogleButton.tsx` | **Nuevo** | Botón Google estándar (SVG), disabled mientras resuelve |
| `SuccessCelebration.tsx` / `CambiarEmailModal.tsx` | **Fuera de scope** | El panel muestra estado de éxito simple (spec no lo exige; CambiarEmailModal es cambio de email) |

**Integración — dos superficies, sin rutas nuevas** (decisión del proposal: unificar rutas tocaría el router/roles):

- **`src/pages/admin/Login.tsx`**: estado `step: 'form' | 'otp'`. Tras `login()` exitoso: si `role` no es admin/reseller/superadmin **y** `!auth.currentUser.emailVerified` → `step='otp'` (en vez de sólo navegar). Google button debajo del form de contraseña.
- **`src/components/AuthModal.tsx`**: mismo patrón — tras `login`/`register` con usuario client sin verificar → renderiza `OtpVerifyPanel` en lugar de `onClose()`. Google button en ambos modos.
- Panel OTP: `onComplete` → `verifyOtp` → `refreshVerification()` → éxito → callback de cierre/navegación del contenedor.

**`src/services/auth.ts`** (wrappers nuevos):
- `signInWithGoogle(tenantId?)`: `signInWithPopup(auth, new GoogleAuthProvider())` → `ensureCustomerDoc(uid, {email, tenantId})` — **get primero; si existe, NO se toca** (preserva tenantId, R: "second login no duplica bootstrap"); si no, crea con `tenantId` del patrón `useAuth.ts:25` (`tenant?.id || detectTenantFromUrl()`), `balance: 1000` (misma bienvenida que `register`), `emailVerified: true` (Firebase ya lo marca). Catch `auth/account-exists-with-different-credential` → `Error('Esta cuenta ya existe con contraseña; ingresá con tu contraseña')` (**sin merge**, R-B5).
- `sendOtpVerification()` / `verifyOtpCode(code)`: `httpsCallable(functions, 'sendOtpVerification'|'verifyOtpCode')` en la instancia `us-central1` existente.

**`src/store/authStore.ts`**: + `emailVerified: boolean` (init `false`), + `refreshVerification()` (Decision 3). `src/hooks/useAuth.ts`: + `signInWithGoogle` (inyecta tenantId como `register`) y re-export de `emailVerified`/`refreshVerification`/`sendOtp`/`verifyOtp`.

---

### Decision 13: Migración day-one (`scripts/mark-users-verified.mjs`)

Convención de `scripts/` (usa Admin SDK con service-account; `set-superadmin.js` es el precedente): el spec pide `.mjs` → ESM con `firebase-admin/app`, credencial: `ejstore-firebase-adminsdk.json` si existe si no Application Default Credentials.

```
node scripts/mark-users-verified.mjs                 # DRY-RUN (default): imprime total, desglose por rol
                                                     #   (users/{uid}.role claims + customers), cuántos se marcarían
node scripts/mark-users-verified.mjs --apply         # updateUser(uid,{emailVerified:true}) para TODOS
                                                     #   + customers/{uid}.emailVerified=true SÓLO si el doc existe
node scripts/mark-users-verified.mjs --recount       # verify: total verificados == total; 0 clients sin verificar
node scripts/mark-users-verified.mjs --revert        # updateUser({emailVerified:false}) + espejo false (rollback)
node scripts/mark-users-verified.mjs --backfill-services  # OPCIONAL: serviceType='subscription' en services sin el campo
```

Reglas: **el enforcement NO se despliega hasta que `--recount` pase** (orden de deploy fase 3→4). El `--backfill-services` es opcional (Decision 1 — la corrección no depende de él). `--revert` del enforcement es el rollback primario.

---

### Decision 14: Reglas (`firestore.rules`)

```
// OTP — deny-all absoluto (sólo Admin SDK)
match /otpVerifications/{otpId} { allow read, write: if false; }

// Pedidos diamante — espejo de `purchases` (L205-215)
match /diamondOrders/{orderId} {
  allow read: if request.auth != null && (
    isSuperadmin() ||
    (isAdmin() && isTenantAdminFor(resource.data.tenantId)) ||
    request.auth.uid == resource.data.customerId);
  allow create, update, delete: if false;   // sólo Cloud Functions
  allow delete: if isSuperadmin();          // paridad con purchases
}

// services — validación diamante (Decision 11), sólo el branch de create/update
// customers — hardening: el dueño no puede mutar su propio emailVerified
allow update: if ... || (request.auth.uid == customerId
    && request.resource.data.get('emailVerified', false) == resource.data.get('emailVerified', false));
```

El hardening de `customers` usa `get()` con default para tolerar writes con `setDoc` sin merge que omitan el campo. Tradeoff: si algún write existente pisara `emailVerified` sería rechazado — grep confirma que los updates actuales de customers (`getCustomerData` merge `{email}`) no lo tocan.

---

### Decision 15: Orden de implementación (fases)

WS-B primero; WS-A se **desarrolla en paralelo** pero se **integra/despliega después** del enforcement (sus callables exigen usuarios verificados):

```
Fase 0  Fundación:      requireVerifiedClient (sin conectar) + config `otp` en rateLimiter
                        + sendEmail retorna {ok} + tipos Service.serviceType y mappers
Fase 1  OTP backend:    functions/otp.js + buildOtpEmail + rules otpVerifications + export index.js
Fase 2  Auth UI:        OtpInput/CooldownButton/OtpVerifyPanel/GoogleButton + authStore emailVerified
                        + services/auth.ts (Google/OTP) + Login.tsx y AuthModal
                        ← checkpoint manual: OTP end-to-end + Google en staging (provider habilitado)
Fase 3  Migración:      dry-run → apply → recount (gate humano; enforcement DETENIDO)
Fase 4  Enforcement:    requireVerifiedClient en processPurchase + createRecharge + tests negativos
                        ← SÓLO después de recount OK
Fase 5  Diamantes:      modelo/tipos → form admin → callables → emails/Telegram → flujo cliente
                        → historial → página admin → filtro reseller → rules+índices
Fase 6  Verificación:   suites completas + lint/typecheck + checklist de deploy
```

**Orden de rollback**: enforcement → (migración sólo si aplica) → UI OTP/Google → callables OTP.

---

## Data Flow

```
── WS-A: compra de diamantes ─────────────────────────────────────────────

[Admin /admin/services] ──createService (SDK, rules validan)──► services{serviceType:'diamond'}
        │                                                              │
[Cliente Product.jsx] ──PurchaseConfirmModal(FF ID ^\d{8,12}$)─┐       │
        │  idempotencyKey = uuid (por intento)                 │       ▼
        └─► marketplace.createDiamondOrder ──httpsCallable──► createDiamondOrder
                                     │              │  requireVerifiedClient(token)
                                     │              ▼
                                     │     withIdempotency (Redis, key obligatoria)
                                     │              ▼
                                     │     runTransaction: service+customer (precio DENTRO)
                                     │       balance -= price | order=pending | balanceTx(-)
                                     │              ▼  (allSettled, fuera de tx)
                                     │     email "recibido" (cuenta) + Telegram (admin tenant)
                                     ▼
[Admin /admin/pedidos] ──processDiamondOrder──► tx: guard status=='pending'
                                     │            confirm → completed + email
                                     │            reject  → rejected + balance+=price (misma tx)
                                     │                     + balanceTx(refund) + email
                                     ▼
[MisServicios/Movimientos] ◄── getDiamondOrders(uid) ── labels Pendiente/Completado/Rechazazdo

── WS-B: verificación + Google ───────────────────────────────────────────

[Registro/Login /login o AuthModal]
   │ password ok, !emailVerified, role client
   ▼
OtpVerifyPanel ──sendOtpVerification──► rateLimit(otp:1/60s por email, Redis)
   │                                        ▼
   │              otpVerifications/{sha256(email)} = {otpHash, expiresAt+10m, attempts:0}
   │                                        ▼
   │              sendEmail(tenant SMTP) → outcome log + (fail ⇒ borrar doc, free rate-limit, throw)
   ▼
verifyOtpCode(code) ──TTL / intentos≤5 / hash──► Auth.updateUser(emailVerified:true)
   │                                              + customers/{uid}.emailVerified (si doc existe)
   ▼
refreshVerification() → getIdToken(true) → store.emailVerified=true → UI deja de bloquear

[Google signInWithPopup] ──ensureCustomerDoc(tenantId, role implícito)──► verified (sin OTP)
                              └─ account-exists-with-different-credential → error claro, sin merge

[processPurchase | createRecharge | createDiamondOrder]
   requireVerifiedClient: role ∉ {admin,reseller,superadmin} && !token.email_verified
        → failed-precondition "Email no verificado"
```

---

## Interfaces / Contracts

### Callables nuevos (v1, `httpsCallable` sobre la instancia `us-central1` existente, región: ver Decision 5)

**`sendOtpVerification`** — auth requerida (email **siempre** del token, nunca del payload — anti-abuse):

```
in : {}                                  // sin inputs de negocio
out: { success: true, cooldownSeconds: 60 }
err: unauthenticated
   | invalid-argument        "Correo no disponible en la sesión"
   | failed-precondition     "No se pudo resolver la tienda para enviar el código"
   | resource-exhausted      "Esperá {retryAfter}s antes de reenviar"   ← rate limit Redis otp
   | internal                "No se pudo enviar el código. Intentá de nuevo."  ← SMTP fail (Decision 2)
```

**`verifyOtpCode`**:

```
in : { code: string }                    // 6 dígitos
out: { success: true }
err: unauthenticated | invalid-argument (formato / código incorrecto con intentos restantes)
   | not-found        "No hay código activo..."
   | deadline-exceeded "Código expirado. Solicitá uno nuevo."
   | resource-exhausted "Superaste el límite de intentos..."
   | failed-precondition (doc.uid ≠ context.auth.uid)
```

**`createDiamondOrder`**:

```
in : { serviceId, tenantId, freeFireId, idempotencyKey }
out: { success: true, orderId, status:'pending', price, newBalance, idempotent?: boolean }
err: unauthenticated
   | invalid-argument   faltan serviceId/tenantId/idempotencyKey (o key malformada)
   | failed-precondition  freeFireId inválido | servicio no-diamond/foreign/inactivo
                          | saldo insuficiente | "Email no verificado"
   | not-found          servicio o cliente inexistente
   | internal           timeout idempotencia / error interno
```

**`processDiamondOrder`**:

```
in : { orderId, action: 'confirm' | 'reject', reason? }
out: { success: true, orderId, status, newBalance? }
err: unauthenticated | invalid-argument | not-found
   | permission-denied  no es admin/superadmin del tenant
   | failed-precondition  orden no 'pending' (doble confirm / ya procesada)
```

### Callables modificados

| Callable | Cambio |
|---|---|
| `processPurchase` | + `requireVerifiedClient(context)`; `purchaseService.processPurchase` rechaza `serviceType=='diamond'` → `failed-precondition` |
| `createRechargeRequest` | + `requireVerifiedClient(context)` (tras `context.auth`, L101) |
| `processBulkPurchase` | + guard diamond en `purchaseService` (sin cambio de auth — reseller) |
| `getServices` | **No es callable** — query client-side; ver Decision 1 (wrapper `getWholesaleServices`) |

### Tipos TS nuevos (`src/types/marketplace.ts`)

```ts
export type DiamondOrderStatus = 'pending' | 'completed' | 'rejected';
export interface DiamondOrder {
  id: string; tenantId: string; customerId: string; customerEmail: string;
  serviceId: string; serviceName: string; price: number; freeFireId: string;
  status: DiamondOrderStatus; createdAt: Date; processedAt?: Date;
  processedBy?: string; rejectReason?: string;
}
// Service (types/index.ts): + serviceType?: 'diamond' | 'subscription'
```

`Purchase` union de status **no se toca** (R9): los diamantes tienen tipo propio.

---

## File Changes

### Functions (backend)

| File | Action | Descripción |
|---|---|---|
| `functions/otp.js` | Create | `sendOtpVerification` + `verifyOtpCode` (v1 onCall, patrón `purchases.js`) |
| `functions/diamondOrders.js` | Create | `createDiamondOrder` + `processDiamondOrder` |
| `functions/services/authVerification.js` | Create | `requireVerifiedClient(context)` + `EXEMPT_ROLES` |
| `functions/services/rateLimiter.js` | Modify | `RATE_LIMIT_CONFIGS.otp = { limit: 1, windowMs: 60000 }` |
| `functions/email.js` | Modify | `sendEmail` retorna `{ok,error}` (L216-240); + `buildOtpEmail`, `buildDiamondOrder{Received,Completed,Rejected}Email`; exports |
| `functions/purchases.js` | Modify | `requireVerifiedClient` en handler `processPurchase` |
| `functions/services/purchaseService.js` | Modify | guard diamond en `processPurchase` y `processBulkPurchase` |
| `functions/recharges.js` | Modify | `requireVerifiedClient` en `createRechargeRequest` (L101) |
| `functions/index.js` | Modify | `require('./otp')` + `require('./diamondOrders')` + `Object.assign` |

### Infra

| File | Action | Descripción |
|---|---|---|
| `firestore.rules` | Modify | deny-all `otpVerifications`; `diamondOrders` CF-only; validación diamante en `services`; inmutabilidad `customers.emailVerified` (self-update) |
| `firestore.indexes.json` | Modify | +2 composite `diamondOrders` (tenantId+createdAt, customerId+createdAt) |

### Frontend

| File | Action | Descripción |
|---|---|---|
| `src/types/index.ts` | Modify | `Service.serviceType?` |
| `src/types/marketplace.ts` | Modify | `DiamondOrder`, `DiamondOrderStatus`, requests/response |
| `src/utils/constants.js` | Modify | `CATEGORIES` + `{ id:'diamantes', name:'Diamantes', icon: Gem }` (default proposal) |
| `src/utils/freefire.ts` | Create | `FF_ID_REGEX = /^\d{8,12}$/`, `isValidFFId()` (unit-testeable) |
| `src/services/firestore.ts` | Modify | mapear `serviceType` en `getServices`/`getAllServices`/`getServiceById`; `createService/updateService` aceptan `serviceType`; **+ `getWholesaleServices`** |
| `src/pages/reseller/CatalogoMayorista.tsx` | Modify | importar `getWholesaleServices` (L65) — único cambio en zona reseller (off-limits salvo este punto) |
| `src/services/auth.ts` | Modify | `signInWithGoogle` + `ensureCustomerDoc`; `sendOtpVerification`/`verifyOtpCode` wrappers |
| `src/store/authStore.ts` | Modify | `emailVerified` + `refreshVerification()` |
| `src/hooks/useAuth.ts` | Modify | `signInWithGoogle` con inyección de tenantId; re-export verificación |
| `src/components/Auth/OtpInput.tsx` | Create | port de streamcontrol |
| `src/components/Auth/CooldownButton.tsx` | Create | port de streamcontrol |
| `src/components/Auth/OtpVerifyPanel.tsx` | Create | panel compuesto nuevo |
| `src/components/Auth/GoogleButton.tsx` | Create | botón Google |
| `src/pages/admin/Login.tsx` | Modify | `step 'form'\|'otp'`, montar panel + Google |
| `src/components/AuthModal.tsx` | Modify | ídem |
| `src/pages/admin/Services.jsx` | Modify | selector `serviceType`; para diamond: ocultar durationDays/pricing/wholesalePrice/hasCodeExtraction/benefits; exigir terms |
| `src/pages/admin/DiamondOrders.tsx` | Create | clon del patrón `Recharges.tsx` (tabs + Confirmar/Rechazar con motivo) |
| `src/layouts/AdminLayout.tsx` | Modify | nav "Pedidos" |
| `src/App.tsx` | Modify | lazy + ruta `/admin/pedidos` |
| `src/services/marketplace.ts` | Modify | wrappers `createDiamondOrder`, `getDiamondOrders`, `getDiamondOrdersByTenant` |
| `src/pages/Product.jsx` | Modify | branch `serviceType==='diamond'`: sin selector de planes, modal con FF ID, llamada al callable nuevo |
| `src/components/PurchaseConfirmModal.tsx` | Modify | props opcionales `freeFireId`/`onFreeFireIdChange`/`serviceType`; botón deshabilitado si FF ID inválido; **sin input de email** (ya no existe) |
| `src/components/customer/DiamondOrdersSection.tsx` | Create | sección de historial con labels |
| `src/pages/customer/MisServicios.tsx` | Modify | cargar + montar sección (fuera del builder de credenciales) |
| `src/pages/customer/Movimientos.tsx` | Modify | merge de pedidos con `statusLabel()` |

### Scripts

| File | Action | Descripción |
|---|---|---|
| `scripts/mark-users-verified.mjs` | Create | dry-run/apply/recount/revert + `--backfill-services` (Decision 13) |

### Tests (nuevos/extendidos)

| File | Action |
|---|---|
| `functions/tests/unit/authVerification.test.js` | Create — helper: exemptos pasan, client sin claim bloqueado, verified pasa |
| `functions/tests/integration/otp.test.js` | Create — rate limit 1/60s, doc shape/hash, TTL, 5 intentos, dual write, SMTP fail (jest.mock de `email`) |
| `functions/tests/integration/diamondOrders.test.js` | Create — patrón `purchases.test.js` (emulador) |
| `functions/tests/integration/rules.test.js` | Create — `@firebase/rules-unit-testing` (dep nuevo, dev): OTP deny, diamondOrders cross-read deny, services diamante inválido rechazado |
| `src/components/Auth/__tests__/OtpInput.test.tsx` | Create — port del test de streamcontrol |
| `src/components/Auth/__tests__/OtpVerifyPanel.test.tsx` | Create — flujo enviar/verificar/error |
| `src/utils/freefire.test.ts` | Create — edge cases 7/8/12/14 dígitos, no-numéricos |
| `src/test/ServicesForm.test.tsx` | Modify — modo diamond sin duration/pricing, con terms |
| `cypress/e2e/diamond-flow.cy.ts` | Create — happy path + edge (FF ID inválido) con `data-testid` nuevos (`ff-id-input`, `confirm-diamond-purchase`) |
| `cypress/e2e/otp-verification.cy.ts` | Create — registro → panel → código (test-id `otp-input-*`) |

**NO se toca**: `src/pages/reseller/*` (salvo la 1 línea de import en CatalogoMayorista), rutas `/r/*`, `ResellerProtectedRoute`, `ResellerLayout`, flujo de inventario, `generateEmailVerificationLink`, `purchase-flow.cy.ts` stale (se documenta su staleness; no se reescribe en este cambio salvo que los nuevos testids lo hagan trivial).

---

## Testing Strategy

| Layer | Qué | Dónde / Cómo |
|---|---|---|
| Unit (functions) | `requireVerifiedClient`: role exempto (admin/reseller/superadmin) pasa; client sin `email_verified` → failed-precondition; verified pasa; sin auth → unauthenticated | `functions/tests/unit/authVerification.test.js` (contextos fake) |
| Unit (functions) | Validación FF ID, `validateIdempotencyKey` en el flujo nuevo | dentro de `diamondOrders.test.js` |
| Unit (vitest) | `isValidFFId` (7/8/12/14 dígitos, alfanuméricos), OtpInput, OtpVerifyPanel, authStore `emailVerified`+`refreshVerification` (mock firebase), ServicesForm modo diamond, wrappers marketplace (mock `httpsCallable`) | `src/utils/freefire.test.ts`, `src/components/Auth/__tests__/*`, `src/test/*` |
| Integration (emulador) | OTP: rate limit, doc con hash (nunca plaintext), TTL, lockout 5, dual write Auth+Firestore, delete al verificar, SMTP fail ⇒ free rate-limit + doc borrado | `functions/tests/integration/otp.test.js` (jest.mock `./email`) |
| Integration (emulador) | Diamantes: compra happy (balance/order/balanceTx atómicos), saldo insuficiente ⇒ nada escrito, doble submit misma key ⇒ 1 descuento + `idempotent:true`, FF ID inválido ⇒ sin side effects, servicio no-diamond/foreign ⇒ rechazado, confirm guard (doble confirm ⇒ failed-precondition), reject ⇒ refund exactamente 1 vez, cross-tenant admin ⇒ denied, unverified ⇒ failed-precondition, filtro diamante en `processPurchase`/`processBulkPurchase` | `functions/tests/integration/diamondOrders.test.js` |
| Integration | Enforcement en handlers reales: invocar `processPurchase`/`createRechargeRequest` con context fake `email_verified:false` | mismos tests de purchases/recharges + negativos en `diamondOrders.test.js` |
| Rules | OTP deny-all (read+write), diamondOrders: otro uid no lee, cliente no escribe, services diamante sin terms rechazado, customers self-update de `emailVerified` rechazado | `functions/tests/integration/rules.test.js` (`@firebase/rules-unit-testing` contra emulator) |
| E2E (Cypress) | Compra diamante: home → producto → FF ID inválido bloquea → válido + términos → pedido pendiente en MisServicios con label "Pendiente" | `cypress/e2e/diamond-flow.cy.ts` |
| E2E (Cypress) | Verificación: registro → panel OTP → rate limit visible (cooldown) → verificar → acceso | `cypress/e2e/otp-verification.cy.ts` |
| Multi-tenant | Test con 2 tenants: servicios/pedidos/emails/Telegram no cruzan (parte de `diamondOrders.test.js`) | ídem |
| Gate final | `npm run lint`, `npm run typecheck`, `npm run test:run` (raíz), `cd functions && npm run test:all` | checklist fase 6 |

---

## Migration / Rollout

**Despliegue por fases (orden = seguridad)**:

1. **Fase 0-2 deploy**: helper (sin wiring), OTP callables + rules OTP + UI OTP/Google + `sendEmail` return. Verificación manual staging: Google provider habilitado (consola, manual), SMTP del tenant OK ("send test email" ya existe), registro→OTP end-to-end.
2. **Fase 3**: `mark-users-verified.mjs --dry-run` → `--apply` → `--recount` **debe pasar** (0 clients sin verificar).
3. **Fase 4**: deploy del wiring `requireVerifiedClient` en `processPurchase` + `createRechargeRequest`. **Gate**: recount OK.
4. **Fase 5**: deploy diamantes (callables + rules + índices: `firebase deploy --only firestore` para rules/indexes).
5. **Fase 6**: suites completas + checklist: Google provider, SMTP por tenant, Telegram admin chat, índices desplegados, `firebase functions:list` confirma región (Decision 5).

**Rollback**:
- Punto único bloqueante = enforcement (fase 4) → revert del deploy restaura comportamiento previo.
- Migración revertible con `--revert` (sólo si se quiere volver al estado pre-migración; normalmente innecesario).
- WS-A casi todo aditivo: des-exportar callables + quitar rutas/nav; `serviceType` aditivo con default; filtro reseller = diff de 1 línea reversible.
- Orden de rollback seguro: enforcement → migración (si aplica) → UI OTP/Google → callables OTP.

**Datos**: sin cambios destructivos; `serviceType` aditivo (default `subscription` para docs legacy — escenario del spec "legacy service sin serviceType se trata como subscription"); backfill de services opcional (`--backfill-services`).

---

## Risks

| # | Riesgo | Sev. | Mitigación |
|---|---|---|---|
| R-1 | **La spec dice región `southamerica-east1`; el código real (v1 + cliente) vive en `us-central1`** (Decision 5). Si alguien "corrige" al revés → callables 404 | Alta | Seguir el patrón existente; checklist `firebase functions:list` antes de shippear; documentado aquí como corrección con evidencia |
| R-2 | Fuga al canal mayorista | Alta | `getWholesaleServices` + guard `processBulkPurchase` + guard `processPurchase` + tests (3 capas) |
| R-3 | Doble descuento / confirm no idempotente | Alta | Redis `withIdempotency` obligatorio + doc-ID determinista + guard `status=='pending'` en transacción (tests) |
| R-4 | Lockout masivo si enforcement antes de migración | Alta | Orden de deploy con gate de recount; enforcement es punto único de rollback |
| R-5 | SMTP roto ⇒ usuario bloqueado del checkout | Media | Decision 2: log + error genérico + rate-limit liberado + doc OTP borrado; checklist SMTP por tenant; migración day-one cobre usuarios viejos |
| R-6 | Dual source (token vs doc) desincronizados | Media | Dual write en una sola función; enforcement lee token; `refreshVerification()` tras verificar |
| R-7 | Reglas nuevas rompen writes existentes de `customers`/`services` | Media | Condición con `get()` default; tests de rules; grep previo de writes afectados |
| R-8 | Firestore `!=` excluye docs sin campo (si alguien "mejora" Decision 1 a query-level sin backfill) | Media | Decisión documentada + test "catálogo mayorista no pierde servicios legacy" |
| R-9 | Dep nuevo `@firebase/rules-unit-testing` | Baja | Sólo devDependency; si el emulador complica, fallback = verificación manual de rules documentada |
| R-10 | Candidato a doble fuente de verdad de regiones/config muerta (`setGlobalOptions` v2 sin funciones v2) | Baja | No tocar (fuera de scope); documentado para limpieza futura |

---

## Open Questions

**Ninguna bloqueante (0).** Defaults adoptados (refinables en `sdd-tasks` si el usuario discrepa):

1. **Región**: us-central1 (corrección verificada, Decision 5) — si operaciones exige `southamerica-east1`, implica migrar callables a v2 + segunda instancia de Functions en el cliente (scope aparte).
2. **Colección OTP**: `otpVerifications` (nombre del spec, no `otpsVerificacion`).
3. **Balance de bienvenida Google**: `1000` (misma bienvenida que `register`).
4. **Categoría diamante**: constante `diamantes` en `CATEGORIES` (default del proposal).
5. **Telegram en confirm/reject**: sólo email (el spec sólo exige Telegram en creación).
6. **Índice `tenantId+status+createdAt`**: no se agrega (los tabs se filtran client-side; se agrega si algún query server-side por estado aparece).

---

## Next

→ `sdd-tasks` (desglose por fases de la sección "Migration / Rollout", un task-entregable por archivo de "File Changes").
