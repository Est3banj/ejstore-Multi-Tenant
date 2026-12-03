# Design: Hardening Formularios Audit

- **Change**: `hardening-formularios-audit` · **Phase**: `sdd-design` · **Date**: 2026-10-29
- **Persistence**: openspec (Engram `mem_save` NO disponible — sin herramientas mem_* en esta sesión)
- **Inputs**: `proposal.md` (5 batches, disposition B1–B17), `specs/{security-fixes,forms-validation,profile-completion,tooling-ci,verification-tests}/spec.md` (46 reqs / 83 scenarios), `explore.md`
- **Referencias**: `openspec/changes/compra-diamantes-freefire/design.md` (patrones), `openspec/changes/migracion-functions-vercel/design.md` (registry/envelope)
- **Codebase verificado**: SÍ — todo path/linea/claim de este diseño fue leído del código real. Reglas DEPLOYADAS re-fetcheadas live (ruleset `86e9493f-abba-4aa7-bb11-accad18e1b44`, idéntica a la captura de explore).

> **Corrección de paths (importante para tasks):** los handlers viven en `functions/*.js` (raíz), NO en `functions/services/` como cita explore en varios renglones. Solo los módulos de soporte están en `functions/services/`. Paths verificados: `functions/tenants.js`, `functions/purchases.js`, `functions/recharges.js`, `functions/admin.js`, `functions/auth.js`, `functions/roulette.js`, `functions/email-imap.js`, `functions/accounts.js`, `functions/email.js`, `functions/services/{purchaseService,notificationTriggers,httpsError,errorCodes}.js`.

---

## Technical Approach

La columna vertebral es el patrón de tres capas del proposal, con **server-first** (guards primero, forms después), cero deploys (Gate E), y cero redesigns. Este diseño resuelve las 8 decisiones diferidas, satisface los 46 requisitos/83 escenarios de las 5 specs, y mapea las 5 batches a tareas con verificación por batch.

```
Batch 1  Guards server + rules file (staged)     ← contratos de error definidos acá
Batch 2  Forms + modal perfil + gating            ← consume contratos Batch 1
Batch 3  Sweep de validación restante (M-series)
Batch 4  eslint/cd.yml/Cypress (paralelo a 1–3)
Batch 5  Tests (guards restantes + Playwright) + suites finales green
```

---

## Architecture Decisions

### Decision 1 (deferida): Recharge MAX — valor y mecanismo

**Choice**: constante en módulo con override por env:

```js
// functions/recharges.js (top-level)
const RECHARGE_MIN = 1000;
const RECHARGE_MAX = (() => {
  const fromEnv = parseInt(process.env.RECHARGE_MAX_AMOUNT, 10);
  return Number.isSafeInteger(fromEnv) && fromEnv > RECHARGE_MIN ? fromEnv : 5_000_000;
})();
```

- **Valor default: 5.000.000 COP.** Mecanismo: env `RECHARGE_MAX_AMOUNT` (dev: `functions/.env` — ya existe; prod: Vercel env **al cutover**, el default funciona sin env).
- Validación en `createRechargeRequest`: `Number.isSafeInteger(amount) && amount >= RECHARGE_MIN && amount <= RECHARGE_MAX` → si no, `MONTO_INVALIDO` (spec B6).

**Alternatives considered**:
- *Per-tenant (`tenants/{id}.settings.rechargeMax`)*: no existe superficie de config numérica por tenant (grep: sin precedent); requeriría campo nuevo + reglas + UI admin = redesign, prohibido por el proposal. Descartado; documentado como follow-up si operaciones lo pide.
- *Sin max (solo min)*: deja abierto `amount: 1e15` (overflow de render en Telegram/email, `toLocaleString` rotto, `increment` con gigantes). Descartado — el spec exige "server-defined maximum".
- *Max pegado a los presets de UI (100k)*: bloquea recargas legítimas manuales de escala reseller (los resellers usan `createRechargeRequest`, verificado en `RechargeModal` → `/r/historial-recargas`). Descartado.

**Rationale**: 5M COP (~US$1.200) está órdenes de magnitud sobre los presets (≤100k) pero cierra valores absurdos; env override da palanca operativa sin code change post-cutover; constante en módulo = testeable (jest lee `process.env`), sin lecturas extra por request.

**Nota**: el guard de `processRecharge` approve re-valida `[RECHARGE_MIN, RECHARGE_MAX]` (ver Decision 3) ⇒ un recharge legacy pendiente >5M quedaría no-aprobable → operación debe rechazarlo. Riesgo aceptado y documentado (registra la razón en el reject).

---

### Decision 2 (deferida, VERIFICADA): B1 `createSuperadminBootstrap` — GUARD (no remoción)

**Evidencia de verificación (paso obligatorio del spec B1, hecho ANTES de decidir):**

```
grep -rn "createSuperadminBootstrap" scripts/ e2e/ monitoring/ .github/ README.md docs/
  → README.md:493 (fila de docs: "Crear primer superadmin")  ← ÚNICO hito, no es caller
grep global (repo):
  → api/src/registry.js:42,89 (registro de ruta)
  → functions/tenants.js:4,177 (handler + export)
  → tests: functions/tests/unit/handlersExports.test.js:15, api/tests/registry.test.js:41
  → openspec (explore/proposal/migración: "sin callers frontend")
scripts/ existe y contiene: set-superadmin.js, debug-admin-claims.cjs, seed-* (ninguno llama la ruta)
```

**Zero callers legítimos** en `scripts/`, `e2e/`, `monitoring/`, CI, ni docs operativos.

**Choice**: **guard = caller debe ser superadmin existente**, no remoción de ruta.

```js
// functions/tenants.js — createSuperadminBootstrap, insertar tras el check !context.auth (L5-7)
if (context.auth.token.role !== 'superadmin') {
  throw new HttpsError('permission-denied',
    'Solo superadmins pueden ejecutar el bootstrap',
    { code: 'PERMISO_INSUFICIENTE' });
}
```

**Alternatives considered**:
- *Remover ruta*: el spec lo permite SOLO con aprobación explícita del usuario; default = guard. No la tenemos → guard. Además la ruta ya está portada y registrada en el API desplegado (migración T4.2) — removerla rompería endpoint-parity del cambio pausado de migración.
- *Guard por `users/{uid}` doc en vez de claims*: claims es el patrón de los guards vecinos (`setTenantClaims` tenants.js:49-52, `createTenant` L79-82 usan `callerClaims.role`) — seguir el patrón existente.

**Rationale**: bootstrapping del primer superadmin NO queda huérfano: `scripts/set-superadmin.js` (Admin SDK, claims directos) es el mecanismo real de ops y no depende de esta ruta (verificado: no la referencia). Guard fail-closed, 3 líneas, consistente con sus hermanos en el mismo archivo.

---

### Decision 3 (deferida, VERIFICADA EN CÓDIGO): B2 — server-authoritative balance + guards de monto en approval

**Verificación de `purchaseService.js:62,95` (exigida por proposal):**

- `processPurchaseHandler` (`functions/purchases.js:13`) destructura **SOLO** `{ serviceId, tenantId, idempotencyKey }` — **ningún campo `balance` del request entra nunca** en la cadena.
- `processPurchase` (`functions/services/purchaseService.js:44-65`): el balance **ya se lee DENTRO de la transacción** (`transaction.get(customerRef)` L46 → `currentBalance = customerData.balance || 0` L62) y se cobra en L94-95. Ídem bulk: re-read fresco en txn L239-243.
- **Conclusión**: el código ya cumple literalmente el requisito B2a ("read inside transaction, NOT from client payload"). Lo que NO está:
  1. **Guard de sanidad** del valor leído del doc (doc envenenado: no-number/NaN/negativo): `|| 0` convierte NaN en 0 (safe) pero un string gigante o balance negativo heredado no falla explícitamente.
  2. **Test de regresión** que ejerza el payload forjado `balance: 999999` (spec B2a scenario — hoy no existe test).
  3. El **hueco residual real**: el cliente puede escribir `customers/{uid}.balance` directo (reglas deployed sin guard) → el server lee un doc forjado. Eso SOLO se cierra con el deploy de reglas staged (B2b, cutover gate) — riesgo residual aceptado y documentado en el proposal.

**Choice — cambios concretos de código (lista exacta de archivo/función):**

| # | Archivo · Función | Cambio |
|---|---|---|
| 1 | `functions/services/purchaseService.js` · `processPurchase` (tras L52) | Si `typeof currentBalance !== 'number' \|\| !Number.isFinite(currentBalance) \|\| currentBalance < 0` → `throw new Error('BALANCE_INVALID')` (mapear en `purchases.js` errorMap L62-68 → `failed-precondition`, msg ES `'El saldo de la cuenta es inválido; contactá al soporte'`, details.code `SALDO_INVALIDO`) |
| 2 | `functions/services/purchaseService.js` · `processBulkPurchase` (L239-243) | Mismo guard sobre `freshBalance` (reseller) |
| 3 | `functions/roulette.js` · `processSpin` (guard `customer.balance < price`, ~L185) | Bug real encontrado: `undefined < price` = `false` → cliente sin campo `balance` pasa el check y queda negativo. Fix: `const bal = Number.isFinite(customer.balance) ? customer.balance : 0; if (bal < price) throw ...` |
| 4 | `functions/roulette.js` · `processSpin` (tras leer customer, ~L167) | **B7**: `if (customer.tenantId && customer.tenantId !== tenantId) throw HttpsError('permission-denied', 'Tenant no autorizado', {code:'TENANT_INVALIDO'})` — paridad exacta con `purchaseService.js:53-55` (solo valida cuando el doc trae tenantId; legacy sin tenantId no se rompe) |
| 5 | `functions/recharges.js` · `createRechargeRequest` (reordenar L108-155) | **B6**: validar amount estricto ANTES del `add()` (reemplaza el `parseInt(amount)` silencioso de L150). **B3**: leer `customers/{uid}` PRIMERO (hoy se lee en L123, después del check L114), `phone = (payload.customerPhone||'').trim() || docData.phone` → vacío ⇒ `TELEFONO_REQUERIDO` |
| 6 | `functions/recharges.js` · `processRecharge` (L184-207) | **B6 enum**: `if (!['approve','reject'].includes(action)) throw invalid-argument 'Acción no válida' {code:'ACCION_INVALIDA'}` ANTES de cualquier write (hoy L207: todo ≠approve ⇒ rejected). **Guard de monto en approve (L220-226)**: re-validar `Number.isSafeInteger(rechargeData.amount) && ∈ [RECHARGE_MIN, RECHARGE_MAX]` antes del `increment()` — protege contra registros legacy/negativos ya persistidos (spec: "negative-amount guard en approval path") |
| 7 | `functions/recharges.js` · `checkRechargePayment` (L335-347, rama IMAP auto-approve) | Mismo guard de monto ANTES del auto-approve: monto inválido ⇒ log warn + **skip** (deja pending para revisión manual), no incrementa |
| 8 | `functions/admin.js` · `loadCustomerBalance` (L22-25) y `loadResellerBalance` (L172-175) | **B14 strict parse**: reemplazar `parseInt(amount)` por validación `typeof`/regex entero estricto (`/^-?\d+$/` sobre string + `Number.isSafeInteger`) → rechaza `"1000abc"` (spec B14 scenario) |

**Alternatives considered (B2a)**: "arreglar" el purchase releyendo balance fuera de txn — ya se lee dentro; agregar ledger-crosscheck (`sum(balanceTransactions) == balance`) — caro, frágil (docs legacy sin txn), y no cierra el hueco mejor que las reglas staged. Descartado.
**Rationale**: el servidor ya era la autoridad en el payload; el valor agregado de código = sanidad fail-closed + sanidad del approval path (donde SÍ entra monto persistido por un camino hoy sin validación) + el test de regresión que exige el spec.

---

### Decision 4 (deferida, VERIFICADA EN REGLAS LIVE): Profile-completion — bootstrap vía callable

**Verificación exigida — `users/{userId}` write rules en AMBOS sets (fetch live hecho):**

```
LOCAL  firestore.rules:81   → allow create, update: if false;
DEPLOYED (ruleset 86e9493f) → allow create, update: if false;   ← IDÉNTICO (diff confirmado)
```

**Conclusión: el cliente NO puede hacer `setDoc(users/{uid})` bajo ninguna de las dos reglas.** Cualquier diseño que "bootstrapee client-side directo" moriría con `permission-denied`. La única vía sin rules-deploy es un **callable con Admin SDK**.

**Choice — mecanismo y orden:**

```
Google sign-in / session restore (authStore.initialize, rama client)
  │  provider = user.providerData incluye 'google.com'   ← gate: usuarios password NUNCA entran
  ▼
ensureUserRecord(uid)                      [src/services/auth.ts, NEW]
  1. getDoc(users/{uid})
     ├─ existe     → return (SIN escribir → cero riesgo de clobber con el código
     │               DESPLEGADO que aún tiene set() non-merge de onUsuarioCreado, B9-fix no deployado)
     ├─ no existe  → AWAIT customCallable('onUsuarioCreado', {})   ← Admin SDK, bypassa reglas
     └─ read error → AWAIT onUsuarioCreado (fail-closed: mejor bootstrap de más)
  ▼
getCustomerData(...) → set customer → derive flag requiresProfileCompletion
  ▼
[Modal] confirm → ensureUserRecord() (defensivo, 2º paso) → AWAIT OK
              → updateDoc(customers/{uid}, { phone, firstName?, lastName? })   ← DESPUÉS del bootstrap
              → authStore.setCustomer({...prev, phone}) → flag=false → modal unmount
```

- **`onUsuarioCreado` ya está registrado y desplegado** (`api/src/registry.js:93`, clase `bearer`) → mecanismo funcional contra el API ACTUAL, **cero deploys** ✓ Gate E.
- Orden garantizado: el `updateDoc` de customers sólo se emite tras await del bootstrap (fail-closed: callable falla ⇒ error ES al usuario, no se escribe profile) — satisface el scenario "Bootstrap-then-write ordering" y des-rules-poisona al usuario en el ruleset deployed (todo `getUserRole()` passa a tener doc).
- Cobertura de triggers: `authStore.initialize` dispara en (1) popup fresco (onAuthStateChanged) Y (2) restore de sesión — **un solo punto** cubre ambos; los dos surfaces de login (`AuthModal.tsx` y `admin/Login.tsx`) funnelan por el mismo `onAuthChange` → sin edits por surface.
- **B9 coexistencia**: el read-check hace el fix de clobber innecesario para este flujo aunque el B9-fix no esté desplegado (importante: el fix de merge vive en código NO desplegado hasta cutover). B9 se arregla igual en código (batch 1) para el deploy futuro.

**Flag de estado (authStore)**:

```ts
// src/store/authStore.ts
requiresProfileCompletion: boolean;            // default false
// derivado por helper único computeProfileRequirement(user, role, customer):
//   role==='client' && providerData.some(p=>p.providerId==='google.com') && customer && !customer?.phone
// seteado en: rama client de initialize (tras set customer), setCustomer, refreshCustomer, logout(false)
```

**Gating — superficie mínima (decisión):**

- **Punto único**: `src/components/ProfileCompletionHost.tsx` (NEW) montado en `src/App.tsx` (raíz, dentro de los providers — cubre MainLayout, AdminLayout, ResellerLayout y la ruta Login bare). Lee el flag → renderiza `<ProfileCompletionModal gated />`.
- **RechargeModal**: NO se modifica para gating. Al abrir con flag=true, el host global ya está montado encima (z-index) → "re-opens the profile-completion modal instead of proceeding" ✓; al completar, flag=false → el RechargeModal debajo queda visible en su step 'select' ("previamente bloqueado el flujo reanuda") ✓. Cubre los 4 openers (Header event, ResellerDashboard, Product, PerfilTab) con un solo hook.
- **Purchase**: SIN gate (spec F5 + "Purchase not gated") — no se toca `Product.jsx` de gating; la frontera es B2a server-authoritative.
- **Modal no-dismissible en todos sus estados de show** (spec exige gated no-dismiss en first-login-required y money-op): sin botón X, backdrop click no-op, Escape no-op; sólo "required" bloquea submit (phone válido); firstName/lastName opcionales prefilled-editable.

**Alternatives considered**:
- *`setDoc(users)` directo*: **imposible** (verificado arriba, denegado en ambos rulesets).
- *Gate en cada opener de recharge (4 call sites)*: superficie ×4, riesgo de olvido; descartado.
- *Gate en `signInWithGoogle` post-popup solamente*: pierde el caso restore (spec scenario 2); descartado — el host global + flag del store cubre ambos.
- *Context de React*: prohibido por convención del repo (Zustand only, precedente compra-diamantes Decision 3).

---

### Decision 5 (deferida): Fix por form — matriz exacta M1–M10 (componente + validación + server)

**Patrones de validación inline existentes (verificados — SE REPLICAN, cero libs nuevas):**

| Patrón | Ejemplo real | Dónde aplica |
|---|---|---|
| **A** guard en submit + `showToast('error', msg)` local | `RechargeModal.handleTransfer` L54-60 | RechargeModal (F4), formularios con toast propio |
| **B** guard en submit + `alert()` | `Services.handleSubmit` L218 (URL), `Clientes.handleRecharge` L106, `Banners.handleSubmit` L107 | archivos .jsx admin (Services, Banners, Clientes) — mismo estilo del archivo |
| **C** `disabled={...}` en botón (gating de guardado) | `EmailConfig` L183/L187 (`disabled={testing \|\| !email \|\| !password \|\| !host}`), `Settings` L659 (test) | F21/F22 — paridad con el botón "Probar" vecino |
| **D** banner de error `text-red-400` + `setError` | `AdminResellers` L181, `Reportar` L101-104 | forms con estado error inline |
| **E** surfacing de detalle server: `err.message` (ya es ES, via apiClient L62) | `AdminResellers.catch` L90 `showToast('error', err.message)` | REEMPLAZA el toast genérico de RechargeModal L83-85 (B15) |
| **F** HTML5 `required` + type | `AuthModal` register (tel/email) | complementa, nunca reemplaza A/B |

**Matriz por mismatch (M1–M10) — file + approach + server handler:**

| # | Form | Componente (file:zone) | Fix client | Server handler (file:línea) |
|---|---|---|---|---|
| **M1** (F1) | Registro | `src/components/AuthModal.tsx:40-62` `handleSubmit` | Guard patrón A con `isValidPhone()` + trim de nombres (NEW `src/utils/validation.ts`); balance SIEMPRE constante `SIGNUP_BONUS` (nunca input — ya lo es) | Rules staged guard G1 (customers create balance) — batch 1 |
| **M2** (F4, bug A) | Recarga | `src/components/RechargeModal.tsx`: transfer step L314-343 → **nuevo input phone** (prefilled `customer?.phone\|\|''`, editable, `required`, tipo `tel`); `handleConfirmPayment` L73 → `customerPhone: phone` (no `customer?.phone\|\|''`); `handleTransfer` L54-60 → amount estricto (`/^\d+$/` + ≥1000 + safe-integer, patrón A); catch L83-85 → `showToast('error', error.message \|\| ...)` (patrón E, B15) | `functions/recharges.js createRechargeRequest` — B3 fallback (Decisión 3 §5) + B6 (§5) |
| **M3** (F7) | Tickets | `src/pages/customer/Reportar.tsx:101` y `reseller/ResellerReportar.tsx:160` — **ya tienen validación required completa** (verificado) → verificación de parity, sin cambio de campos | Sin handler (direct-FS) → **disposición**: follow-up `createTicket` callable (rules-deploy-gated) + rate-limiter candidate (B10) documentada en tasks/verify |
| **M4** (F8, B4) | Códigos | Client OK (`Codigos.tsx:117` pre-filtro por compras propias) — sin cambio | `functions/email-imap.js extraerCodigo` — tras leer purchase (~L123): `purchase.customerId === uid \|\| purchase.resellerId === uid` OR (getUserRole → superadmin \|\| (admin && callerTenant === purchase.tenantId)) → si no `NO_AUTORIZADO` (paridad con reglas `purchases read` que permiten resellerId — incluir resellerId evita romper `ConsultarCodigo`) |
| **M5** (F11, B7) | Ruleta | Client OK | Decisión 3 §4 (`roulette.js processSpin`) |
| **M6** (F12, B14) | Servicios | `src/pages/admin/Services.jsx handleSubmit` L213-222 — patrón B: `if (!formData.name.trim()) alert('El nombre es obligatorio'); const p = Number(formData.price); if (!Number.isFinite(p) \|\| p <= 0) alert('Precio inválido...')` ANTES de `setUploading(true)` | Rules staged guard G2 (services price/name) — batch 1; **NO callable** (spec B14: rules staged + client gate; alteraría el patrón "admin escribe directo") |
| **M7** (F13) | Cuenta single | `AccountFormModal.tsx` — **sin cambio** (validación existente: email required, pw required on create, verificado spec) | Sin server layer → **disposición documentada**: path-split follow-up callable/rules (spec F13 literal) |
| **M8** (F16) | Crear reseller | `src/pages/admin/AdminResellers.tsx handleCreateReseller` L67-91 — patrón A/D: password `length≥8 && /[a-zA-Z]/ && /\d/`; commission: crudo del FormData → si `!==''` entonces `Number` finito ∈[0,100] (hoy `Number(..) \|\| 0` traga `150` y basura) | `functions/admin.js createReseller` (tras required L76-78): mismos bounds → `PASSWORD_DEBIL` / `COMISION_INVALIDA` |
| **M9** (F19, B8) | Tickets admin | Client OK (≥1 credential L488) | `functions/accounts.js`: `updateTicketCredentials` (L245) + `adminUpdateTicket` (L344) — (a) authz vía claims `getUserRole` (reemplaza users-doc L255-260/L348-353), (b) **read ticket antes de update**: `!exists` → `not-found` `TICKET_NO_ENCONTRADO` (404 ≠ 500), (c) tenant: superadmin bypass ó `callerTenant === ticket.tenantId` → si no `NO_AUTORIZADO`, (d) whitelist en `adminUpdateTicket`: destructurar `{ticketId, status, adminNotes, ...allowed}` — sin `...fields` spread (L354), (e) en `updateTicketCredentials` aplicar tenant check también al `purchaseDocId` tocado |
| **M10** (F26, B13) | Tenants | `src/pages/admin/Tenants.tsx:49-58` — **remover** `handleDelete` + el botón de delete del JSX (reglas no tienen `allow delete` → acción siempre muere; spec: "no se ofrece acción que nunca puede triunfar") | Sin cambio (rules lo rechazan por diseño) |
| F15 | Carga saldo admin | `src/pages/admin/Clientes.tsx:104-108` — patrón B estricto: string entero `/^\d+$/` + `≥1000` (hoy `parseInt('1000abc')===1000`) | `functions/admin.js` strict parse (Decisión 3 §8) |
| F18 | Aprobar/reject | `src/pages/admin/Recharges.tsx:96-126` — **sin cambio** (sólo envía `'approve'\|'reject'`, verificado) | enum server Decisión 3 §6 |
| F19 extra | Email config | — | `functions/email-imap.js checkEmailStatus` (L354): aceptar `tenantId` del payload y validar `superadmin \|\| (admin && payloadTenantId === claimsTenantId)` → `TENANT_INVALIDO` (patrón de `saveEmailConfig` L253-260) — hoy ignora el payload y no rechaza cross-tenant explícitamente (spec B17 scenario pide rechazo) |
| F20 | Banners | `src/pages/admin/Banners.jsx handleSubmit` L102-115 — patrón B: `if (!String(formData.title).trim()) alert('El título es obligatorio')` | Rules staged guard G3 |
| F21 | IMAP config | `src/pages/admin/EmailConfig.tsx:187` — `disabled={saving \|\| !changed \|\| !email \|\| !password \|\| !host \|\| !port}` (agrega `!password`/`!port`; el botón Test L183 ya gatea `!password` — copiar estilo) | server ya requiere todo (`email-imap.js:248`) |
| F22 | SMTP config | `src/pages/admin/Settings.tsx:640` — `disabled={saving \|\| !config.host \|\| !config.user \|\| !config.pass}` (spec-required set = server `email.js:286-289`: host/user/pass; `from` opcional verificado) | sin cambio |
| F24 | Ruleta config | `src/pages/admin/RouletteSettings.tsx` — extender el gate existente (sum==100, L291): `pricePerSpin` safe-integer ≥0, `spinsForFreeSpin` entero ≥1, `dailySpendingLimit` numérico ≥0 si presente, probabilidades numéricas ≥0 | Direct-FS → **disposición**: rules-deploy-gated config validation documentada |
| F5 | Compra | `src/pages/Product.jsx:116-146` — **sin cambio de payload** (`serviceId+tenantId` only, verificado; errors ya surfacen L141 `setPurchaseError(error.message)`) | B2a (Decisión 3) |
| F10/B16 | Links reseller | `src/pages/reseller/MisClientes.tsx:105-112 generateToken` → `crypto.getRandomValues` (base62, largo 20 idéntico) | n/a (client, additive) |
| B15 | Consistencia | `src/services/auth.ts`: NEW const `SIGNUP_BONUS = 1000` usada en `register` L93, `ensureCustomerDoc` L126, **y fallback L249 (hoy `balance: 0` → SIGNUP_BONUS)** | — |

---

### Decision 6 (deferida): Tooling/CI — diffs exactos

**6a. eslint (config-only, cero rewrites de código):**

```diff
# .eslintrc.cjs (root)
  root: true,
- env: { browser: true, es2020: true },
+ env: { browser: true, node: true, es2020: true },
  ...
- ignorePatterns: ['dist', '.eslintrc.cjs'],
+ ignorePatterns: ['dist', '.eslintrc.cjs', 'cypress', 'playwright-report', 'test-results'],
```
- `api/` **no tiene eslintrc propio** (verificado) → el root cascading lo cubre ⇒ `node:true` arregla `require/module/__dirname` en `api/src/**` + `scripts/**` + configs root (spec scenario "no-undef en functions//api").
- `cypress` agregado a ignores: suite congelada con `cy` globals undefined (sin plugin eslint-cypress) y 95 testids fantasma — no tiene sentido lintearla (spec: narrow ignorePatterns).

```diff
# functions/.eslintrc.js
  module.exports = {
-   extends: ["eslint:recommended"]
+   extends: ["eslint:recommended"],
+   env: { node: true, es2021: true },
+   overrides: [{ files: ["tests/**/*.js"], env: { jest: true } }]
  };
```
- `es2021` fija ecmaVersion ≥12 (hoy: optional chaining `userData?.role` en handlers, `eslint:recommended` default ecmaVersion bajo → env es2021 lo resuelve) + `sourceType script`.
- `jest` sólo vía override de tests (no global — evita declarar globals de test en handlers).
- Spec escenarios: no-undef de `require/module/__dirname` eliminados; diff = SOLO configs; `--max-warnings 0` intacto; **baseline restante = known-red documentado** (no gate de batch).

**6b. `cd.yml` quarantine — elección: quitar el trigger `push` (workflow_dispatch-only):**

```diff
  on:
-   push:
-     branches: [main]
    workflow_dispatch:
      inputs: ...
+   # QUARANTINE (Gate E — hardening-formularios-audit):
+   # trigger `push` eliminado: un merge a main ya NUNCA deploya (staging ni prod).
+   # Re-enable = restaurar el bloque push: (este comentario ES el rollback).
```

- Por qué no "comment-out de los jobs": comentar 3 jobs de ~50 líneas = diff enorme, frágil a merge, y no desactiva el trigger (workflows con jobs comentados corren "vacíos"). Sacar el trigger es la intervención **mínima** que cumple "push to main does not deploy".
- `deploy-staging.if` acepta `workflow_dispatch` → deploy manual de staging posible (acto consciente); `deploy-production.if` exige `event==push` → **inerte** hasta re-enable total ✓.
- `ci.yml` / `ci-cd.yml` intactos (spec: quarantine mata DEPLOY, no verification) ✓. Nota: `ci.yml:201` llama `npm run test:e2e` → con el freeze de 6c queda no-op verde.

**6c. Cypress freeze:**

```jsonc
// package.json
- "test:e2e": "cypress run",
+ "test:e2e": "echo \"[FROZEN] Cypress stash: 95 testids referenciados vs ~0 en src/ — ver openspec/changes/hardening-formularios-audit. E2E vivo: npm run e2e (Playwright)\"",
```
- exit 0 ⇒ "skipped/disabled" sin fallar CI; `cypress/` NO se borra; `test:e2e:staging/production` quedan tocados sólo por `cd.yml` (ya inerte en push). Rationale registrada en este artefacto ✓.

**6d. Playwright — config + specs:**

- `playwright.config.ts`: `baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000'` (habilita staging sin tocar specs) — único edit.
- Specs nuevos (opt-in: `test.skip(!process.env.E2E_STAGING_URL, 'Staging opt-in')` en cada archivo → default local/CI = **skipped-green**, cumple "specs no requieren default gate"):

| Archivo | Flow (spec tooling-ci §Playwright) |
|---|---|
| `e2e/purchase.spec.ts` | login → producto → gate términos → comprar → aserción éxito/saldo insuficiente |
| `e2e/recharge.spec.ts` | cliente pide recarga con phone → admin aprueba → balance refleja incremento |
| `e2e/otp.spec.ts` | pedir OTP → código correcto OK → código incorrecto assert error |
| `e2e/profile-completion.spec.ts` | Google sin phone → modal → no dismissible → completa phone → recarga procede (stub Google por env; la lógica de gating se cubre además en vitest unit) |

- Deps: `@playwright/test` ya presente (`^1.59.1`) — cero dependencias nuevas.

---

### Decision 7 (deferida): Batch → Task preview con dependencias y verificación

> Sin deploys en ninguna batch. Cada batch deja el tree green en SU conjunto de suites.

**Batch 1 — Security-critical server guards + rules file (sin dependencias)**

| Task | Contenido | Files |
|---|---|---|
| T1.1 | B1 guard + test (verify-scripts anotado en notes: 0 callers) | `functions/tenants.js` + `functions/tests/unit/tenantsBootstrap.test.js` (NEW) |
| T1.2 | B2a sanidad balance + errorMap + test regresión payload forjado | `functions/services/purchaseService.js`, `functions/purchases.js`, ext `functions/tests/integration/purchases.test.js` |
| T1.3 | B6 amount estricto + enum + approve/IMAP re-validation + MIN/MAX consts | `functions/recharges.js`, ext `functions/tests/integration/recharges.test.js` |
| T1.4 | B5 ownership `checkRechargePayment` (owner userId/resellerId OR superadmin OR admin-mismo-tenant) | ídem tests |
| T1.5 | B4 ownership+tenant `extraerCodigo` | `functions/email-imap.js`, ext `functions/tests/integration/imap.test.js` |
| T1.6 | B7 tenant + balance sanity `processSpin` | `functions/roulette.js`, ext `functions/tests/integration/roulette.test.js` |
| T1.7 | B8 claims+tenant+whitelist+404 tickets | `functions/accounts.js`, ext `functions/tests/integration/adminUpdateTicket.test.js` |
| T1.8 | B9 merge/conditional `onUsuarioCreado` | `functions/services/notificationTriggers.js`, ext `notificationTriggers.test.js` |
| T1.9 | B12 self-or-superadmin | `functions/auth.js`, ext `auth.test.js` |
| T1.10 | B17 tenant scope `checkEmailStatus` | `functions/email-imap.js` + tests |
| T1.11 | B14 strict parse (admin.js ×2) + F16 server bounds (createReseller) | `functions/admin.js`, ext tests |
| T1.12 | **Rules hybrid FILE-ONLY** (target completo §Rules) | `firestore.rules` |
| T1.13 | B15-SIGNUP_BONUS const en server? (no — solo FE, va batch 2) | — |

- **Deps**: ninguna. **Cada guard lleva SU test negativo en la misma task** (spec verification-tests: negative path por guard; también protege el threshold de cobertura de `services/`).
- **Verify b1**: emulator up (`scripts/emulators.sh`) → `cd functions && npm run test:all` green · `npm run test:api` green · `git diff --stat` sólo listados · **0 comandos deploy** (grep shell history) · rules: content-check de los 7 hunks + boot del emulator carga `firestore.rules` (syntax gate).

**Batch 2 — Form fixes + profile modal (dep: Batch 1 — contratos ES/B3 conocidos)**

| Task | Contenido | Files |
|---|---|---|
| T2.1 | Bug A: input phone + amount estricto + surfacing `err.message` | `src/components/RechargeModal.tsx` |
| T2.2 | B3 server fallback phone | `functions/recharges.js` (+test) |
| T2.3 | Modal NEW + host + mount | `src/components/modals/ProfileCompletionModal.tsx`, `src/components/ProfileCompletionHost.tsx`, `src/App.tsx` (1 import + 1 elemento) |
| T2.4 | `ensureUserRecord` + flag en authStore + rama Google | `src/services/auth.ts`, `src/store/authStore.ts` |
| T2.5 | B15: `SIGNUP_BONUS` unificado (93/126/249) | `src/services/auth.ts` |
| T2.6 | F12 client gate | `src/pages/admin/Services.jsx` |
| T2.7 | F16 client (pw+commission) | `src/pages/admin/AdminResellers.tsx` |
| T2.8 | F21/F22 save-gating | `src/pages/admin/EmailConfig.tsx`, `src/pages/admin/Settings.tsx` |
| T2.9 | F26/B13 delete muerto removido | `src/pages/admin/Tenants.tsx` |
| T2.10 | F7 parity verify (sin cambio esperado) | `Reportar.tsx`, `ResellerReportar.tsx` |

- **Verify b2**: `npm run test:run` + `npm run typecheck` green · nuevos unit tests de modal/flag (`src/test/`) · diff shared-surface (`AuthModal`, `authStore`, `auth.ts`) **additive-only** vs `compra-diamantes-freefire`.

**Batch 3 — Validation sweep (dep: Batch 2)**

| Task | Contenido | Files |
|---|---|---|
| T3.1 | F4 amount estricto (si no quedó en T2.1) | `RechargeModal.tsx` |
| T3.2 | F15 client strict | `src/pages/admin/Clientes.tsx` |
| T3.3 | F1 registro (phone format + trim) | `AuthModal.tsx`, NEW `src/utils/validation.ts` (+test) |
| T3.4 | F20 título | `src/pages/admin/Banners.jsx` |
| T3.5 | F24 sweep ruleta | `src/pages/admin/RouletteSettings.tsx` |
| T3.6 | B16 CSPRNG | `src/pages/reseller/MisClientes.tsx` |
| T3.7 | F18/F13 verify-only (sin cambios) + dispositions B10/B11/F7/F13/F24-server escritas en artifacts | docs en `tasks.md`/`verify-report` |
| T3.8 | Parity pass final panel-by-panel (M-matrix) | — |

- **Verify b3**: `npm run test:run` + `npm run typecheck` green.

**Batch 4 — Tooling/CI (INDEPENDIENTE, paralelo a 1–3)**

| Task | Contenido | Files |
|---|---|---|
| T4.1 | eslint configs (diffs 6a) | `.eslintrc.cjs`, `functions/.eslintrc.js` |
| T4.2 | cd.yml quarantine (diff 6b) | `.github/workflows/cd.yml` |
| T4.3 | Cypress freeze (diff 6c) | `package.json` |

- **Verify b4**: `npm run lint 2>&1 | grep -c 'no-undef'` sobre require/module/__dirname → **0** (spec scenario; lint-full puede seguir red = baseline documentado, medir antes/después) · `node -e "require('js-yaml')"`/`actionlint` si disponible → YAML válido · `npm run test:e2e` → no-op verde.

**Batch 5 — Tests (dep: 1–4)**

| Task | Contenido | Files |
|---|---|---|
| T5.1 | Unit tests restantes de guards si algún batch-1 guard quedó sin test | `functions/tests/**` |
| T5.2 | Vitest: modal (dismiss prevention, orden bootstrap→write con mocks), flag derivation, `isValidPhone`/amount, validation forms | `src/test/*.test.ts(x)` |
| T5.3 | Playwright specs ×4 + config env (diff 6d) | `e2e/*.spec.ts`, `playwright.config.ts` |
| T5.4 | Full-suite gate final | — |

- **Verify b5 (gate final)**: `npm run test:api` ✓ · emulator → `cd functions && npm run test:all` ✓ · `npm run test:run` ✓ · `npm run typecheck` ✓ · `npx playwright test` → 4 nuevos specs **skipped** (sin E2E_STAGING_URL) + basic verde ✓ · `git status` = cambios sin commitear ✓ · audit de 0 deploys ✓ · B1–B17 disposition audit ✓.

---

## Data Flow

```
── Layer 1: Google first login / restore ────────────────────────────────────
[Google popup | session restore] ──onAuthChange──► authStore.initialize (rama client)
      │  provider=='google.com'?  no ► (password) sin modal, sin bootstrap
      ▼ sí
ensureUserRecord: getDoc users/{uid}
      ├ exists → skip (clobber-safe con código deployed)
      └ missing → AWAIT onUsuarioCreado (Admin SDK, registry.js:93, YA DESPLEGADO)
      ▼
getCustomerData → customer{phone:''} → requiresProfileCompletion=true
      ▼
ProfileCompletionHost (App.tsx) ── render ──► ProfileCompletionModal [gated, no-dismiss]
      │ confirm: ensureUserRecord (defensivo) → AWAIT OK
      ▼
updateDoc customers/{uid} {phone, firstName?, lastName?}   ← reglas deployed: OK (doc users existe)
      ▼
setCustomer(+phone) → flag=false → modal unmount → flujo debajo reanuda

── Layer 3: compra (B2a) ────────────────────────────────────────────────────
Product.jsx ──{serviceId,tenantId}──► purchases.js handler (NUNCA destructura balance)
      ▼
purchaseService.processPurchase:
  runTransaction:
    get customer ─► SANIDAD: finite≥0 (nuevo) ─► get service ─► price
    balance < price → SALDO_INSUFICIENTE (ES)
    update account/profile → sale
    update customer: balance = currentBalance - price      ← server-read, en txn (ya existente)
  [fuera de txn] balanceTransactions.set(-price) → notifications

── Layer 3: recarga (B3/B5/B6) ─────────────────────────────────────────────
RechargeModal{amount estricto, phone input, fullName} ──► createRechargeRequest
  read customers/{uid} → phone = payload || doc.phone || TELEFONO_REQUERIDO
  amount ∈ [1000, RECHARGE_MAX] safe-integer || MONTO_INVALIDO
  add recharges{userId, amount, status:'pending'} → poll checkRechargePayment
      ├ owner/resellerId/admin-mismo-tenant || NO_AUTORIZADO (B5)
      └ IMAP match → monto saneo OK → increment (si no: skip, queda pending)
admin approve → processRecharge: enum approve|reject (ACCION_INVALIDA)
  → monto saneo → increment(amount) → notifications
```

---

## Interfaces / Contracts

**Contrato de error de guards NUEVOS (aditivo, testeable) — convención única del change:**

```js
throw new HttpsError(<código-gRPC>, <mensaje ES visible al usuario>, { code: '<MAQUINA>' });
// Envelope (api/src/errors.js errorEnvelope) → { error: { code, status, message, details:{code} } }
// FE apiClient expone `message` (ES) ✓ ; tests unitarios assertan details.code
```

| Guard | gRPC code | details.code | mensaje ES (base) |
|---|---|---|---|
| B1 | permission-denied | `PERMISO_INSUFICIENTE` | Solo superadmins pueden ejecutar el bootstrap |
| B3 | invalid-argument | `TELEFONO_REQUERIDO` | El teléfono es requerido |
| B4/B5/B12 | permission-denied | `NO_AUTORIZADO` | No autorizado para esta operación |
| B6 amount | invalid-argument | `MONTO_INVALIDO` | Monto inválido (mín $1.000 / máximo $5.000.000 COP) |
| B6 action | invalid-argument | `ACCION_INVALIDA` | Acción no válida |
| B7 | permission-denied | `TENANT_INVALIDO` | No tiene acceso a este tenant |
| B8 | not-found | `TICKET_NO_ENCONTRADO` | Ticket no encontrado |
| B2 sanidad | failed-precondition | `SALDO_INVALIDO` | El saldo de la cuenta es inválido; contactá al soporte |
| F16 pass | invalid-argument | `PASSWORD_DEBIL` | La contraseña debe tener mínimo 8 caracteres con letras y números |
| F16 comm. | invalid-argument | `COMISION_INVALIDA` | La comisión debe estar entre 0 y 100 |
| B17 | permission-denied | `TENANT_INVALIDO` | No tienes permisos para esta acción |

**Payloads (cambios de contrato FE↔server):**
- `createRechargeRequest`: `customerPhone` ahora opcional-en-payload (fallback doc) — retrocompatible; `amount` rechazado fuera de rango (antes aceptado).
- `processRecharge`: `action` estricto `approve|reject`.
- `checkEmailStatus`: acepta/valida `tenantId` payload (paridad save/get).
- Compra: payload SIN cambios (`serviceId`, `tenantId`) — spec F5.

**Store:**
```ts
interface AuthState { /* existente */ requiresProfileCompletion: boolean; }
// derive: role==='client' && google provider && customer && !customer.phone
```

**Modal:**
```ts
// src/components/modals/ProfileCompletionModal.tsx
interface Props { gated?: boolean; onCompleted?: () => void; }
// submit: ensureUserRecord → updateDoc customers → store update (orden no negociable)
```

---

## Rules Hybrid — target exacto del archivo (FILE ONLY, NO DEPLOY)

Estructura final = **3 hunks de alineación (core del decision-8) + 3 guards de validación staged (mandatorios por specs B2-disposition/F1-F14-F20)**:

**Hunk 1 — helpers (KEEP LOCAL):** el archivo local YA tiene `userDocExists()` + `getUserRole()/getUserTenantId()` guardados (L11-21) → **sin diff** (deployed carece del guard). Tomar LOCAL.

**Hunk 2 — accounts read (LOCAL + branch anonymous de DEPLOYED)** — único change respecto al archivo actual (reemplaza L149-154):

```
allow read: if (
  (!request.auth && resource.data.status == 'available') ||          ← de DEPLOYED (Hunk 2)
  (request.auth != null && (
    resource.data.status == 'available' ||
    resource.data.soldTo == request.auth.uid ||
    isSuperadmin() ||
    (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))  ← get(services) de LOCAL
  ))
);
```
> NO copiar `resource.data.serviceTenantId` de deployed (grep=0 en codebase → branch admin siempre false + unprovable en list).

**Hunk 3 — accounts create/update/delete/secrets admin branch (KEEP LOCAL `get(services)`)** → **sin diff** (deployed usa `serviceTenantId`; local ya es el correcto).

**Guard G1 (B2 self-write + F1 signup balance) — `match /customers`:**
```
allow create: if request.auth != null && request.auth.uid == customerId
              && request.resource.data.balance == 1000;              // == SIGNUP_BONUS (constante FE unificada en B15)
allow update: ...existente... &&
  // owner NO puede mutar balance (admins vía server/Admin SDK, bypassa rules)
  !(request.auth.uid == customerId && request.resource.data.diff(resource.data).affectedKeys().hasAny(['balance']));
```

**Guard G2 (B14) — `match /services` create+update:**
```
&& request.resource.data.price is number && request.resource.data.price > 0
&& request.resource.data.name is string && request.resource.data.name.size() > 0
```
> `request.resource.data` = doc post-write completo en updates ⇒ updates parciales (toggle active) heredan price/name válidos del doc existente. Servicio legacy sin price queda no-editable hasta poner precio (comportamiento deseado F12). NaN SÍ es storable en Firestore → el `is number && >0` lo rechaza (NaN > 0 = false).

**Guard G3 (F20) — `match /banners` create+update:**
```
&& request.resource.data.title is string && request.resource.data.title.size() > 0
```

**NO DEPLOY.** Verificación de B2b: (a) diff del archivo = exactamente los hunks listados, (b) clause anónima `available` presente (grep), (c) emulator boot carga el archivo (syntax gate), (d) cero `firebase deploy`. Rollback = `git checkout -- firestore.rules`.

---

## File Changes

### Server (`functions/`, `api/` — NO deploy)

| File | Action | Description |
|------|--------|-------------|
| `functions/tenants.js` | Modify | B1 superadmin guard (Decisión 2) |
| `functions/services/purchaseService.js` | Modify | B2a sanidad balance ×2 txn (Decisión 3 §1-2) |
| `functions/purchases.js` | Modify | errorMap `BALANCE_INVALID` → ES + details |
| `functions/recharges.js` | Modify | B3 fallback phone, B6 estricto+enum+approve/IMAP guard, MIN/MAX (Decisión 1/3) |
| `functions/roulette.js` | Modify | B7 tenant guard + balance sanity (Decisión 3 §3-4) |
| `functions/email-imap.js` | Modify | B4 ownership+tenant en `extraerCodigo`; B17 tenant scope `checkEmailStatus` |
| `functions/accounts.js` | Modify | B8: claims + tenant + whitelist + 404 (×2 handlers) |
| `functions/services/notificationTriggers.js` | Modify | B9: write condicional/merge en `onUsuarioCreado` |
| `functions/auth.js` | Modify | B12 self-or-superadmin en handler |
| `functions/admin.js` | Modify | B14 strict parse (×2) + F16 bounds server |
| `firestore.rules` | Modify (FILE ONLY) | Hunk 2 + guards G1/G2/G3 (sección Rules) |

### Frontend (`src/`)

| File | Action | Description |
|------|--------|-------------|
| `src/components/modals/ProfileCompletionModal.tsx` | **Create** | Layer 1 modal gated (no-dismiss), bootstrap→write |
| `src/components/ProfileCompletionHost.tsx` | **Create** | host que lee flag y monta el modal |
| `src/App.tsx` | Modify | mount del host (1 import + 1 nodo, dentro de providers) |
| `src/store/authStore.ts` | Modify | `requiresProfileCompletion` + derive en rama client/setCustomer/logout |
| `src/services/auth.ts` | Modify | `ensureUserRecord` (bootstrap vía callable), `SIGNUP_BONUS` (B15) |
| `src/utils/validation.ts` | **Create** | `isValidPhone`, `isValidStrictAmount` (F1/F4, unit-testeable) |
| `src/components/RechargeModal.tsx` | Modify | Bug A phone input + amount estricto + surfacing `err.message` (B15) |
| `src/components/AuthModal.tsx` | Modify | F1: formato phone + trim nombres en submit (additive) |
| `src/pages/admin/Services.jsx` | Modify | F12 nombre/precio gate (patrón B) |
| `src/pages/admin/AdminResellers.tsx` | Modify | F16 pw strength + commission 0–100 |
| `src/pages/admin/Clientes.tsx` | Modify | F15 amount estricto |
| `src/pages/admin/EmailConfig.tsx` | Modify | F21 save gating (email/password/host/port) |
| `src/pages/admin/Settings.tsx` | Modify | F22 SMTP save gating (host/user/pass) |
| `src/pages/admin/Tenants.tsx` | Modify | F26/B13 remover delete muerto |
| `src/pages/admin/Banners.jsx` | Modify | F20 título required |
| `src/pages/admin/RouletteSettings.tsx` | Modify | F24 sweep de validación |
| `src/pages/reseller/MisClientes.tsx` | Modify | B16 CSPRNG token |

### Tooling/CI

| File | Action | Description |
|------|--------|-------------|
| `.eslintrc.cjs` | Modify | env node + ignorePatterns (Decisión 6a) |
| `functions/.eslintrc.js` | Modify | env node/es2021 + override jest tests |
| `.github/workflows/cd.yml` | Modify | quarantine: sin trigger push (6b) |
| `package.json` | Modify | `test:e2e` frozen echo (6c) |
| `playwright.config.ts` | Modify | baseURL por env (6d) |
| `e2e/{purchase,recharge,otp,profile-completion}.spec.ts` | **Create** | money flows, opt-in staging |

### Tests (nuevos/extendidos)

| File | Action |
|---|---|
| `functions/tests/unit/tenantsBootstrap.test.js` | Create — B1 negativo/superadmin/unauth |
| `functions/tests/integration/{purchases,recharges,roulette,imap,adminUpdateTicket,notificationTriggers,auth,admin}.test.js` | Extend — 1 test negativo por guard con `details.code` |
| `src/test/ProfileCompletion.test.tsx` | Create — flag, no-dismiss, orden bootstrap→write (mocks) |
| `src/test/validation.test.ts` | Create — phone/amount edge cases |
| `e2e/*.spec.ts` (4) | Create — opt-in |

**Sin cambios (verificado)**: `AccountFormModal.tsx` (F13), `Recharges.tsx` actions (F18), `Product.jsx` payload (F5), `Reportar/ResellerReportar` (F7 — parity ya existe), `ci.yml`/`ci-cd.yml`, `cypress/` (freezed, no deleted).

---

## Testing Strategy

| Layer | Qué | Cómo |
|---|---|---|
| Unit (functions, jest) | 1 negative-path por guard B1–B17 con assert `code` + `details.code` + mensaje ES | extend/create en `functions/tests/**`, sin emulator para unit |
| Integration (jest + emulator) | guards dentro de flujos reales: purchase forjado/insuficiente, recharge amount/enum/approve-guard, ticket 404/whitelist/tenant, spin cross-tenant | `functions && npm run test:all` (setup.js + `scripts/emulators.sh`) |
| Rules | syntax + behavior vía emulator boot; contenido de hunks por assertion de texto (grep/diff) — **sin dep nuevo** (no `@firebase/rules-unit-testing`: zero-deps constraint) | batch-1 verify |
| Unit (vitest) | modal (no-dismiss, orden), flag derive, validation utils, authStore | `npm run test:run` |
| E2E (Playwright, opt-in) | 4 money/auth flows contra staging habilitado por el usuario | `E2E_STAGING_URL=... npm run e2e`; default = skipped-green |
| E2E (Cypress) | FROZEN — `test:e2e` no-op | — |

---

## Migration / Rollout

**No migration, no deploys, no feature flags.** Todo es file-level:
1. Server fixes via código → producción recién en el deploy de cutover (batch con la decisión Gate E) — explícito en proposal.
2. Rules: archivo staged; deploy = gate de cutover (G1/G2/G3 + Hunk 2 pasan a valer recién ahí).
3. Mecanismo bootstrap `users/{uid}` funciona HOY (callable ya desplegado) — la corrección de rules-poisoning para Google users es efectiva sin deploy.
4. Rollback por batch: `git checkout -- <files>` / revert; quarantine rollback = restaurar bloque push de `cd.yml`; rules rollback = restore HEAD... **o más bien** restore del target hybrid si se quisiera volver al HEAD (ambos staged).
5. Re-enable de deploys = acto consciente post-Gate-E (editar cd.yml).

---

## Risks

| # | Riesgo | Sev | Mitigación |
|---|---|---|---|
| R1 | **B2 residual**: reglas staged NO desplegadas → self-write de balance sigue abierto | Alta (aceptado) | B2a server-authoritative + sanidad ya cierran el money path; rules deploy tracked como gate de cutover; proposal lo declara |
| R2 | Semántica de error en OR de rules no-verificada empíricamente (explore afirma "customers update may error"; mi evidencia de que `ensureCustomerDoc` GET funciona en prod sugiere short-circuit/Kleene tolerante) | Baja | El orden bootstrap→write es mandatorio del spec y barato — se implementa igual; no bloquea |
| R3 | Approve-time MAX bloquea un recharge legacy >5M pendiente | Baja | Reject con motivo (fail-closed); env override para ajuste |
| R4 | Services staged G2 → docs legacy sin price no-editables hasta poner precio | Baja | Deseado (F12); sólo aplica tras rules deploy |
| R5 | eslint fix expone debt real (baseline puede seguir red) | Media | Config-only; gate de batch = "no-undef específico en 0", no lint-green; debt documentado aparte |
| R6 | `ensureUserRecord` añade latencia al init de sesión | Baja | 1 getDoc + (sólo si falta) 1 callable, sólo rol client+Google; skip si doc existe |
| R7 | Disturbar `compra-diamantes-freefire` (AuthModal/authStore/auth.ts) | Media | Edits additive-only; verificación de diff shared-surface en b2 |
| R8 | cd.yml dispatch manual aún deploya staging | Baja (diseño) | Es "acto consciente" — el spec lo permite; prod inerte hasta re-enable |
| R9 | Bootstrap fail (API caído) → modal no puede completar | Baja | Fail-closed con mensaje ES reintentable; customers write no se emite (ordering preserved) |

---

## Open Questions

**Ninguna (0).** Defaults decididos con evidencia, todos reflejados arriba:

1. Recharge MAX = **5.000.000 COP** + env `RECHARGE_MAX_AMOUNT` (Decisión 1).
2. B1 = **guard superadmin** (evidencia: 0 callers en scripts/e2e/monitoring/CI; remoción requiere aprobación explícita que no existe) (Decisión 2).
3. B2 = server ya lee en txn → sanidad + test de regresión + guards de approval; residual = rules deploy (Decisión 3).
4. Bootstrap `users/{uid}` = **`onUsuarioCreado` callable awaited** (direct write denegado en AMBOS rulesets — verificado live) (Decisión 4).
5. Gate = host global en App.tsx + flag en authStore; purchase sin gate (Decisión 4).
6. F13/servicios = **sin callables nuevos** (disposición documentada, spec literal) (Decisión 5).
7. cd.yml = **quitar trigger push** (workflow_dispatch-only) (Decisión 6).
8. Rules = 3 hunks de alineación (Hunk 2 es el único diff real vs archivo local) + G1/G2/G3 staged (Decisión 8).

---

## Next

→ `sdd-tasks`: un task por fila de "File Changes" + tests apareados (T1.x incluye su test), agrupados por las 5 batches con las verificaciones `Verify bN` de la Decisión 7.
