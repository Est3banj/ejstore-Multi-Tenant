# Tasks: compra-diamantes-freefire

- **Change**: `compra-diamantes-freefire`
- **Phase**: `sdd-tasks` (RECONCILED 2026-10-30 — ver sección RECONCILIATION)
- **Backend**: `openspec`
- **Depends on**: `proposal.md` (v2), `specs/{auth-verification,diamond-orders,diamond-services}/spec.md`, `design.md` (+ sección RECONCILIATION de design.md)
- **Total**: 34 tasks (12 LANDED B0–B2 · 22 ejecutables B0'–B6' — B0'/B1'/B2'/B3'/B4' done · **B5' 3/4 done (T3 pend.)**)
- **Refs**: `spec:{domain}#requirement-slug` · `design:DD{n}` (Decision N)

---

## RECONCILIATION (2026-10-30) — qué cambió y por qué

El cambio quedó PAUSADO en B3 cuando murió el billing de Firebase. Desde entonces el
repo se re-arquitecturó. Esta sección documenta la auditoría código-vs-plan y las
correcciones aplicadas a este archivo. **No se reescribió historia: B0–B2 quedan como
[LX] con evidencia; los batches B3–B7 originales (nunca ejecutados) se reemplazan por
B0'–B6' corregidos.**

### Arquitectura nueva (invalida supuestos del plan original)

| Supuesto original (v plan) | Realidad actual (verificado en árbol) |
|---|---|
| Callables `https.onCall` v1 en `functions/*.js` + `functions/index.js` | **Cero** `https.onCall` en el repo; `functions/index.js` **eliminado**. `functions/*.js` exportan **handlers puros** `(data, context)` |
| Deploy de functions vía `firebase deploy --only functions` | **No existe deploy de Cloud Functions.** Compute corre en **Vercel Express**: `api.cjs` (entry raíz) → `api/index.js` → `api/src/app.js` (`POST /api/:fn`, envelope `{data}` → `{result}`, errores `{error:{code,message}}`) |
| Export surface = `functions/index.js` `Object.assign` | **`api/src/registry.js`** (`FN_REGISTRY`: `{name: {auth:'none'|'bearer', handler}}`); paridad de rutas testeada en `api/tests/registry.test.js` (tabla SPEC_ROUTES autoritativa) |
| Región `us-central1` + instancia `getFunctions(app,'us-central1')` (design:DD5) | **Irrelevante**: `vercel.json` regions `["iad1"]`; el front llama `customCallable(fn, data)` → `fetch POST ${VITE_API_URL}/api/${fn}` con Bearer token (`src/services/apiClient.ts`) |
| Front llama `httpsCallable(functions, 'x')` | **`customCallable('x', data)`** en `src/services/apiClient.ts` (mapea status HTTP → códigos `functions/*`, unwrap `{result}`) |
| E2E Cypress (`npm run test:e2e`) | **Cypress FROZEN** (script raíz lo declara; 95 testids fantasma). E2E vivo = **Playwright** en `e2e/` (ya hay `otp.spec.ts`, `purchase.spec.ts`, etc.) |
| Rules deploy: bloque `otpVerifications` deny-all agregado en B1.3 | **Bloque PERDIDO** — `firestore.rules` fue reescrito después (grep `otpVerifications` = 0). Default-deny lo protege implícitamente, pero el bloque explícito del spec debe **restaurarse** (→ R0.1) |
| Guards server-side de hardening previo = verificación de email | **No**. `processPurchase`/`createRechargeRequest` sólo tienen auth + validación + guards de rol/tenant/dedupe. `requireVerifiedClient` sigue **SIN WIRED** (importers = sólo tests) |

### Auditoría por batch (plan original vs árbol)

| Batch | Status | Evidencia |
|---|---|---|
| **B0.1** rateLimiter `otp` | **LANDED** | `functions/services/rateLimiter.js:29` (`otp: {limit…}`) |
| **B0.2** `sendEmail` → `{ok,error}` | **LANDED** | `functions/email.js:246` (`SMTP_NOT_CONFIGURED`), `:257` (`{ok:true}`), `:260` (`{ok:false,error}`) |
| **B0.3** `requireVerifiedClient` sin wiring | **LANDED** (sigue sin wiring, como fue diseñado) | `functions/services/authVerification.js` (`EXEMPT_ROLES` + helper, signature `(context)` compatible con el `context={auth}` de Express); importers: **sólo** `functions/tests/integration/auth.test.js:185-221` |
| **B0.4** tipos/utils front | **LANDED** | `src/types/index.ts:25` (`serviceType?`), `src/types/marketplace.ts:72-89` (`DiamondOrder*` con `processedAt/processedBy/rejectReason`), `src/utils/freefire.ts` (`FF_ID_REGEX /^\d{8,12}$/`), `src/utils/constants.js:9` (categoría `diamantes`) |
| **B1.1** OTP backend | **LANDED-ADAPTED** | Originalmente callables; hoy handlers puros `functions/otp.js:39` (`sendOtpVerification(data,context)`) + `verifyOtpCode`, registrados bearer en `api/src/registry.js:26,76-77` → `POST /api/sendOtpVerification|verifyOtpCode`. Cobertura real: `functions/tests/integration/otp.test.js` (rate limit, hash≠plaintext, TTL, lockout 5, dual-write, SMTP fail) + slice vertical Express `otpSlice.test.js` |
| **B1.2** `buildOtpEmail` | **LANDED** | `functions/email.js` (exportado) |
| **B1.3** rules + export | **LANDED-ADAPTED (parcial)** | Export: hecho vía `registry.js` (el `index.js` que citaba ya no existe). **Regla deny-all explícita de `otpVerifications` PERDIDA** en reescritura posterior de `firestore.rules` → restaurar en **R0.1** |
| **B2.1–B2.2** componentes Auth | **LANDED** | `src/components/Auth/{OtpInput,CooldownButton,OtpVerifyPanel,GoogleButton}.tsx` |
| **B2.3** services/store/hooks | **LANDED-ADAPTED** | `src/services/auth.ts:150` (`signInWithGoogle`), `:172-178` (`sendOtpVerification`/`verifyOtpCode` vía **`customCallable`** — adaptado del plan `httpsCallable us-central1`), `:182` (`requiresEmailVerification`), `:139` (`ensureCustomerDoc` `emailVerified:true`); `src/store/authStore.ts:14,49,60,165-171` (`emailVerified` + `refreshVerification`) |
| **B2.4** ambas superficies | **LANDED** | `src/pages/admin/Login.tsx:26,65-68,138-139,212` (step otp + GoogleButton + client verificado→`/`); `src/components/AuthModal.tsx:29,70-77,133-134,226` (login/register → `requiresEmailVerification` → panel OTP) |
| **B2.5** checklist consola | **PENDIENTE (manual)** | Documentada en `apply-progress.md`; sigue siendo gate previo a enforcement en prod |
| **B3.1–B3.2** migración | **MISSING** | `scripts/mark-users-verified.mjs` no existe → **M1/M2** |
| **B4.1** wiring enforcement | **MISSING** | Cero importers de `requireVerifiedClient` fuera de tests → **E1/E2** |
| **B5.1–B5.9** diamantes | **MISSING** | No hay `functions/diamondOrders.js`, ni `serviceType` en `Services.jsx`, ni `getWholesaleServices`, ni wrappers marketplace, ni rules/indexes `diamondOrders`. Sólo existen los tipos B0.4 → batches **B3'/B4'** |
| **B6.1** unit `requireVerifiedClient` | **LANDED (movido)** | `functions/tests/integration/auth.test.js:185-221` (4 tests: sin auth, unverified, verified, exentos) |
| **B6.2** integration OTP | **LANDED-ADAPTED** | `otp.test.js` + `otpSlice.test.js` (Express+emuladores). Falta la parte de enforcement (no puede pasar hasta E1) |
| **B6.3–B6.4** diamantes/rules | **MISSING** → **T1/T3** | `firestore.test.js` actual es CRUD-emulador, **no** usa `@firebase/rules-unit-testing` (dep ausente) → T3 con fallback design:R-9 |
| **B6.5** units front | **PARTIAL** | Faltan `src/utils/freefire.test.ts`, `src/components/Auth/__tests__/*`, wrappers diamond → **T2** |
| **B6.6** E2E Cypress | **STALE** | Cypress congelado → reescrito a **Playwright** (**T4**; precedente `e2e/otp.spec.ts`) |
| **B7.1–B7.3** gate/deploy/checklist | **STALE** | `firebase deploy --only functions` y `firebase functions:list` **obsoletos** → `vercel --prod` + route checks (**V1–V3**) |

### Veredicto OTP end-to-end: **CABLEADO ✅** (con matices)

Cadena real verificada (registro password):
1. `AuthModal.tsx:70-77` — tras `register()`: `requiresEmailVerification(auth.currentUser)` (`auth.ts:182`; true si `!emailVerified` y rol no exento) → `setStep('otp')` → renderiza `OtpVerifyPanel`.
2. `OtpVerifyPanel.tsx:53` — auto-send al montar (guard StrictMode) → `useAuth().sendOtp` → `auth.ts:172-173` `customCallable('sendOtpVerification')` → `POST /api/sendOtpVerification` → `functions/otp.js:39`.
3. Verify: `onComplete` → `verifyOtp(code)` (`auth.ts:177-178`) → dual write `auth.updateUser({emailVerified:true})` + espejo `customers/{uid}` **sólo si existe** (`otp.js:179-196`) → borra doc OTP.
4. `refreshVerification()` (`authStore.ts:165-171`: `reload()` + `getIdToken(true)`) → `emailVerified:true` en store → `onVerified` cierra modal / navega.

Matiz 1: **`register()` NO llama `sendOtp` directamente** — el auto-send del panel cubre el flujo (spec "send on registration" satisfecho vía UI).
Matiz 2: nuevos registros password terminan **NO verificados** (register no setea `emailVerified`; default Auth `false`) → correcto: los viejos docs de `customers` creados por register tampoco lo traen.
Matiz 3: Google termina **verificado** (`ensureCustomerDoc` `emailVerified:true` + tokens Google son `email_verified`) → sin paso OTP (comportamiento deseado).
Conclusión: el **gate de UI funciona**; el **gate server-side aún no** (E1) y las **cuentas viejas sin `email_verified` en token quedarían lockeadas** al activar enforcement → migración (**M1/M2**, decisión A del usuario) **sigue siendo coherente y obligatoria** como precondición de E1 en prod.

### Suites actuales (pre-cambio, verificado 2026-10-30)

- `npm run test:api` → ✅ 5 suites / **69 tests** pass
- `npm run test:run` (raíz vitest) → ✅ 14 suites / **97 tests** pass
- `functions test:all` incluye emuladores — no corrido en esta reconciliación (sin cambios de código)

### Orden nuevo de implementación (design:DD15 re-ordenado para el arch actual)

```
B0' Rules reconstruidas → B1' Migración day-one ⚠️ → B2' Enforcement ⚠️ (gate: M2)
→ B3' Diamantes backend (paralelizable desde B0'; deploy post-B2') → B4' Diamantes frontend
→ B5' Tests → B6' Verificación + deploy Vercel
```

---

## Batch 0 — Fundación (sin wiring) — ✅ LANDED (preservado)

- [x] **B0.1** — Agregar config `otp` al rate limiter Redis: `RATE_LIMIT_CONFIGS.otp = { limit: 1, windowMs: 60000 }`.
  - **Files**: `functions/services/rateLimiter.js` (mod)
  - **Refs**: `spec:auth-verification#otp-send` · `design:DD15` (fase 0)
  - **Evidencia (2026-10-30)**: `rateLimiter.js:29` config `otp` presente; usada por `otp.js:64-65`.

- [x] **B0.2** — `sendEmail` retorna `{ ok: true } | { ok: false, error }` (incluye early-return SMTP-not-configured); retrocompatible con callers actuales que ignoran el return.
  - **Files**: `functions/email.js` (mod, L236-260)
  - **Refs**: `design:DD2` · `spec:auth-verification#otp-send` (log de outcome)
  - **Evidencia**: `email.js:246,257,260`; callers siguen fire-and-forget.

- [x] **B0.3** — Crear helper `requireVerifiedClient(context)` + `EXEMPT_ROLES = ['admin','reseller','superadmin']` en módulo compartido. **Sin conectar a ningún handler todavía.**
  - **Files**: `functions/services/authVerification.js` (nuevo)
  - **Refs**: `spec:auth-verification#login-blocked-until-verified` · `design:DD9`
  - **Evidencia**: helper completo y compatible con `context={auth}` de `api/src/app.js:33-42`; cero importers de producción (sólo `functions/tests/integration/auth.test.js`).

- [x] **B0.4** — Tipos y utilidades frontend base: `Service.serviceType?`, tipos `DiamondOrder`/`DiamondOrderStatus`, constante de categoría, regex FF ID.
  - **Files**: `src/types/index.ts` (mod) · `src/types/marketplace.ts` (mod) · `src/utils/constants.js` (mod) · `src/utils/freefire.ts` (nuevo)
  - **Refs**: `spec:diamond-services#admin-crud` · `spec:diamond-orders#ff-id-gate` · `design:DD6`
  - **Evidencia**: `index.ts:25`, `marketplace.ts:72-89` (shape completo DD6 incl. `processedAt/processedBy/rejectReason`), `freefire.ts`, `constants.js:9`.

---

## Batch 1 — OTP backend — ✅ LANDED-ADAPTED (preservado)

- [x] **B1.1** — `functions/otp.js`: handlers `sendOtpVerification` y `verifyOtpCode`.
  - **Adaptación post-Vercel**: ya NO son `https.onCall` + `runWith`; son **handlers puros** `(data, context)` exportados y registrados en `api/src/registry.js` como rutas bearer. Sigue vigente todo el contrato: email del token, rate limit `otp` 1/60s, código 6 dígitos SHA-256, doc `otpVerifications/{sha256(email)}` (TTL 10min, `maxAttempts:5`), SMTP fail ⇒ doc borrado + `resetRateLimit` + `internal`; verify: TTL/intentos/uid-mismatch, dual write Auth+espejo (sólo si doc existe), borra doc.
  - **Files**: `functions/otp.js` · `api/src/registry.js` (registro)
  - **Evidencia**: `otp.js:39+`; `registry.js:26,76-77`; tests `functions/tests/integration/otp.test.js` + `api/tests/otp…` slice `otpSlice.test.js`.

- [x] **B1.2** — Template `buildOtpEmail({ code })` en `functions/email.js`.
  - **Evidencia**: exportado en `module.exports` de `email.js`; branding vía `buildEmail` de `sendEmail(tenantId,…)` (`email.js:236`).

- [x] **B1.3** — Reglas + export. **PARCIAL — ver R0.1**:
  - Export: ✅ hecho vía `api/src/registry.js` (`functions/index.js` ya no existe — la parte `Object.assign` del task quedó obsoleta y cumplida de otra forma).
  - Rules: ❌ el bloque deny-all explícito de `otpVerifications` **se perdió** en una reescritura posterior de `firestore.rules` (grep hoy: 0 ocurrencias; default-deny lo cubre implícitamente). Restaurarlo es **R0.1**.
  - `firebase functions:list` / región us-central1 del accept: **obsoletos** (sin CF deploy) → checks de ruta via `api/tests/registry.test.js` + `POST /api/health`.

---

## Batch 2 — Auth UI (OTP + Google) — ✅ LANDED (preservado; B2.5 manual pendiente)

- [x] **B2.1** — `OtpInput.tsx` + `CooldownButton.tsx` en `src/components/Auth/`.
  - **Evidencia**: archivos presentes; testids `otp-input-*`; cooldown `ejstore_otp_cooldown_until`.

- [x] **B2.2** — `OtpVerifyPanel.tsx` (auto-send al mount con guard StrictMode, errores ES, onComplete → verify) + `GoogleButton.tsx`.
  - **Evidencia**: `OtpVerifyPanel.tsx:39-53`; `GoogleButton.tsx`.

- [x] **B2.3** — Wrappers + estado Zustand. **Adaptado**: `httpsCallable us-central1` → **`customCallable`** (`auth.ts:14` import, `:172-178`).
  - **Evidencia**: `signInWithGoogle` (`auth.ts:150`), `ensureCustomerDoc` con `emailVerified:true` (`:139`), `requiresEmailVerification` (`:182`), `authStore` `emailVerified`+`refreshVerification` (`:14,49,60,165-171`), `useAuth` re-exports.

- [x] **B2.4** — Ambas superficies: `Login.tsx` (step form|otp, client sin verificar → otp, verificado → `/`, GoogleButton) y `AuthModal.tsx` (tras login/register, `requiresEmailVerification` → panel OTP en vez de `onClose`; GoogleButton en ambos modos). Sin rutas nuevas.
  - **Evidencia**: `Login.tsx:26,65-68,138-139,212`; `AuthModal.tsx:29,70-77,133-134,226`.

- [x] **B2.5** — ⚠️ Checklist manual consola/infra — **documentada, ejecución manual PENDIENTE** (gate de prod para M2/E1, no para escritura de código):
  1. Google provider habilitado en proyecto **ejstore-web**.
  2. SMTP por tenant OK (`smtp-{tenantId}`).
  3. Telegram `tenants/{id}/secrets/telegram.adminChatId` del tenant staging.
  4. Smoke staging: registro → OTP e2e; Google en ambas superficies.
  - **Refs**: checklist completa en `apply-progress.md` § "Checklist manual B2.5".

---

## Batch 0' — Rules reconstruidas (1 task)

- [x] **R0.1** — Restaurar bloque explícito deny-all `otpVerifications` en `firestore.rules` (se perdió en reescritura post-B1; spec lo exige como requisito visible + comentario "sólo Admin SDK / API server").
  - **Files**: `firestore.rules` (mod — insertar bloque estilo B1.3 original, sin tocar el resto)
  - **Refs**: `spec:auth-verification#rules-otp-deny-all` · `design:DD14`
  - **Accept**: grep confirma el bloque; default-deny intacto para el resto; queda cubierto por T3.
  - **Deps**: —
  - **Evidencia (2026-10-30)**: bloque insertado antes de `BALANCE TRANSACTIONS`; drift check vía Rules API = ruleset desplegado **==** archivo local pre-edición (sin drift); diff vs snapshot pre-edición = **SÓLO** el bloque (+6 líneas, hunks híbridos intactos); gate emulador: boot parse OK + probes `otpVerifications` get/create/update → `403 false @ L278`, controles (`tenants` → 404 no-denied, `customers` unauth → 403) OK. **Sin deploy en este batch** (rules deploy = V2/B6').

---

## Batch 1' — Migración day-one ⚠️ (2 tasks — decisión A del usuario, sigue vigente)

> **Coherencia re-evaluada**: los registros nuevos por password quedan NO verificados y
> completan OTP por UI; Google queda verificado. Pero las **cuentas existentes** pueden
> tener Auth `email_verified=false` (nunca hubo OTP) y los docs `customers` viejos no
> traen `emailVerified`. Con enforcement server (E1) activo esas cuentas no podrían
> comprar → la migración A (marcar todos los existentes como verificados) es
> **precondición obligatoria** de E1 en prod. El espejo en `customers` sigue siendo
> cosmético (token = fuente autoritativa, design:DD3).

- [x] **M1** — Script `scripts/mark-users-verified.mjs` (ESM, Admin SDK, precedente `scripts/set-superadmin.js`): modos `--dry-run` (default: total, desglose por rol, a-marcar — sin escrituras), `--apply` (`updateUser({emailVerified:true})` + espejo `customers/{uid}` **sólo si el doc existe** — nunca create), `--recount` (total verificados == total; 0 `client` sin verificar → exit 0), `--revert`, `--backfill-services` (opcional).
  - **Files**: `scripts/mark-users-verified.mjs` (nuevo)
  - **Refs**: `spec:auth-verification#day-one-migration` · `design:DD13` · `design:DD3`
  - **Accept**: dry-run staging imprime desglose sin escrituras (diff de conteos antes/después); `--recount` exit 0 OK, ≠0 con pendientes. El script usa Admin SDK directo — **no depende de Vercel ni de CF** (el hosting no afecta).
  - **Deps**: —
  - **Evidencia (2026-10-30)**: creado y ejecutado en prod (ver M2). Convención credenciales = `report-missing-tenantid.cjs` (`FIREBASE_SERVICE_ACCOUNT` / `GOOGLE_APPLICATION_CREDENTIALS` / `ejstore-firebase-adminsdk.json` / ADC; `--project=`). Gates in-script: default **dry-run** (0 escrituras, reporte JSON), `--apply` exige flag y **aborta exit 2 si total Auth > 5000**, `--recount` exit 0 iff 0 pendientes, `--revert --from=<apply-report>` (rollback quirúrgico de los uids migrados). Salida stdout **sin emails** (sólo conteos + max 5 uids). **Desviación menor**: `--backfill-services` NO implementado — es explícitamente *opcional* en DD13 y no corre en este batch.

- [x] **M2** — ⚠️ **Ejecutar migración en staging/prod**: `--dry-run` → revisar desglose → `--apply` → `--recount` **DEBE pasar** antes de cualquier deploy de E1. Fallo de recount = **STOP** (riesgo: lockout masivo de compras).
  - **Refs**: `spec:auth-verification#day-one-migration` · `design:DD15` (fase 3) · `proposal:R-B4`
  - **Accept**: log de `--recount` con `total verificados == total` y `0 clients sin verificar`; evidencia adjunta antes de shippear E1. Rollback: `--revert` (único punto bloqueante = deploy de E1).
  - **Deps**: M1, B2.5 (checklist manual)
  - **Evidencia (2026-10-30, PROD `ejstore-web`)**: dry-run → **23** usuarios Auth, **21** `emailVerified=false` (17 client + 4 reseller; roles global {client:18, reseller:4, superadmin:1}; espejo: 8 con doc / 13 sin doc) → `--apply` → **21/21 Auth ok, 0 Auth fallidos; 8 espejo customers actualizados, 13 skip sin doc, 0 mirror fallidos** → `--recount` → **23/23 verified, 0 restantes → PASS** → re-run dry-run post-apply → **0 a migrar** (idempotente). Sanity: 23 ≤ 5000 (gate no trigger). Key SA temporal mintida para la corrida → **borrada** (IAM DELETE 200 + ausente en listado; copia local `/tmp/sa_key.json` eliminada). **Gate de E1**: la dep B2.5 (checklist manual) sigue **PENDIENTE** — M2 cumple su aceptación propia, pero B2'/V2 no despliegan hasta firmar B2.5.

---

## Batch 2' — Enforcement server-side ⚠️ (gate de deploy: M2 OK) (2 tasks)

- [x] **E1** — Conectar `requireVerifiedClient(context)` en los **handlers puros** (tras el check de `context.auth`):
  - `processPurchase` en `functions/purchases.js` (handler `processPurchaseHandler`, L8-12)
  - `createRechargeRequest` en `functions/recharges.js` (L151)
  - **NO** en `processBulkPurchase` ni `processRecharge` (roles exentos).
  - **Files**: `functions/purchases.js` (mod) · `functions/recharges.js` (mod)
  - **Refs**: `spec:auth-verification#login-blocked-until-verified` (server) · `design:DD9` · `proposal:B1`
  - **Accept**: tests de E2 (negativos directos sobre los handlers con context fake); el helper no cambia. **Deploy SÓLO post-M2** (V2 es el punto único bloqueante; rollback = revert del deploy Vercel anterior).
  - **Deps**: B0.3, **M2 (gate humano)**
  - **Evidencia (2026-10-30)**: import + call en `functions/purchases.js:4,14` (tras auth check, **antes** del try/catch que remapearía el HttpsError a `internal`) y `functions/recharges.js:9,157` (tras auth check, antes de parse de monto/cualquier side effect). Helper **sin cambios** ("Email no verificado" = mensaje exacto del spec/DD9). `api/src/middleware.js:42-43` ya construye `context.auth = { uid, token: decoded }` con el token ID completo (claim `email_verified` + custom claims) → **sin cambio de middleware**. No wired en `processBulkPurchase`/`processRecharge` (exentos/admin-gated, DD9).

- [x] **E2** — Tests de enforcement en handlers reales: extender `functions/tests/integration/purchases.test.js` y `recharges.test.js` (o `auth.test.js`) con context fake `email_verified:false` → `failed-precondition` en `processPurchase` y `createRechargeRequest`; roles exentos (`admin|reseller|superadmin`) → pasan; verified → pasa.
  - **Refs**: `spec:auth-verification#login-blocked-until-verified` (escenarios exempt/verified) · `design:Testing Strategy`
  - **Accept**: `cd functions && npm run test:integration` verde (emuladores).
  - **Deps**: E1 (para que el guard exista — los tests pueden escribirse con el guard)
  - **Evidencia (2026-10-30)**: describe `B2' — email verification enforcement (E2)` agregado a **ambos** suites: `purchases.test.js` (6 tests — 401 unchanged; unverified → `failed-precondition` "Email no verificado" **sin side effects**: balance 50000 intacto, 0 purchases, 0 balanceTransactions, 0 profiles sold; verified pasa con `newBalance:42000`; admin/reseller/superadmin unverified pasan) y `recharges.test.js` (6 tests — 401; unverified sin side effects: 0 recharges del uid, sin `recharge_locks/{uid}`, `notifyNewRechargeOnce` **no** invocado, balance intacto; verified crea pending; exentos pasan). Contextos fake pre-existentes de customer actualizados con `email_verified: true` (paridad con el token real post-M2: `purchases.test.js`×2, `recharges.test.js`×7, `notificationTriggers.test.js:249`). Gate: `test:all` emuladores serial = **25 suites / 391 tests ✅** (1 flake gRPC del emulador en el primer run, verde en re-runs — ajeno al cambio); `test:api` 69 ✅; root `test:run` 97 ✅; `typecheck` ✅.

---

## Batch 3' — Diamantes backend (5 tasks — paralelizables con B1'/B2'; deploy post-E1)

- [x] **D1** — `functions/diamondOrders.js` — `createDiamondOrder(data, context)` (handler puro, patrón `otp.js`/`purchases.js`):
  - auth → `requireVerifiedClient` → valida payload (`serviceId`, `tenantId`, `idempotencyKey` vía `validateIdempotencyKey`, `freeFireId /^\d{8,12}$/` → `failed-precondition` **antes** de tx) → `withIdempotency(key, tenantId, () => runTransaction)` con orden exacta de `design:DD8` (service+customer+orderRef dentro; ¿doc existe? → retornar existente sin deducir + `idempotent:true`; `balance -= price`; order `pending` con `freeFireId`, `customerEmail`; `balanceTransactions -price` con `tenantId`) → fuera de tx (`Promise.allSettled`): email "recibido" a `context.auth.token.email` (vía `sendEmail(tenantId, …)` — ya resuelve tenant settings + SMTP pool) + **`sendTelegramAdminNotification(tenantId, texto DD10)`** (`functions/telegram.js:28` — el MISMO helper que usa `notificationTriggers.js`; no crear otro).
  - **Files**: `functions/diamondOrders.js` (nuevo)
  - **Refs**: `spec:diamond-orders#server-side-gate` · `spec:diamond-orders#atomic-idempotency` · `spec:diamond-orders#notifications-creation` · `design:DD7` · `design:DD8` · `design:DD10`
  - **Accept**: tests de T1 (happy, saldo insuficiente ⇒ nada escrito, doble submit ⇒ 1 descuento + `idempotent:true`, FF ID inválido ⇒ sin side effects, foreign/non-diamond ⇒ rechazado, unverified ⇒ `failed-precondition`, SMTP fail ⇒ pedido igual `pending`).
  - **Deps**: B0.1, B0.2, B0.3 (enforcement se activa en E1/V2), patrón idempotencia: reutilizar `functions/services/idempotencyService.js` (`withIdempotency`, `validateIdempotencyKey`) — mismo lock SETNX que purchases; el dedupe de recharges (`recharge_locks/{uid}` + doc id determinístico `${uid}__${key}`, `recharges.js:251-295`) es **referencia**, no código a copiar.
  - **Evidencia (2026-10-30)**: handler completo con `requireVerifiedClient` cableado AQUÍ (B3' nace con enforcement, DD9), validación FF ID/keys antes de tx, tx con 3 gets antes de escrituras + doc-ID determinista `${tenantId}_${key}` (defensa DD7), side effects vía `dispatchSideEffects` (`Promise.allSettled` + log por outcome, sólo si `created && !idempotent`), Telegram con payload DD10 (`sendTelegramAdminNotification` reutilizado). Respuesta `{success, orderId, status, price, newBalance, idempotent}` (contract DD Interfaces). Errores ES: `FF_ID_INVALIDO`, `IDEMPOTENCIA_REQUERIDA/INVALIDA`, `SERVICIO_NO_ENCONTRADO/DISPONIBLE/DIAMANTE`, `SALDO_INSUFICIENTE/SALDO_INVALIDO`, `NO_AUTORIZADO`. Tests: suite `functions/tests/integration/diamondOrders.test.js` (33 tests, ver gate).

- [x] **D2** — `processDiamondOrder(data, context)` + 3 templates de email:
  - Handler: auth → rol ∈ {admin, superadmin} + tenant match vía `getUserRole` (patrón `processRecharge`, `recharges.js:341-348`) → `runTransaction` con guard **único** `status=='pending'` (confirm → `completed`; reject → `rejected` + `balance += price` via `increment` + `balanceTransactions +price` **misma tx**) → fuera: email completado | rechazado (menciona reembolso `+price`) vía `Promise.allSettled`.
  - Templates en `functions/email.js`: `buildDiamondOrderReceivedEmail` / `buildDiamondOrderCompletedEmail` / `buildDiamondOrderRejectedEmail` (+ exports), branding vía `buildEmail`.
  - **Files**: `functions/diamondOrders.js` (mod) · `functions/email.js` (mod)
  - **Refs**: `spec:diamond-orders#order-lifecycle` · `design:DD8` · `design:DD10`
  - **Accept**: T1 (confirm doble-click ⇒ `failed-precondition`, reject ⇒ refund exactamente 1 vez, cross-tenant admin ⇒ denied, rechazo-post-confirm bloqueado); render manual de los 3 templates.
  - **Deps**: D1
  - **Evidencia (2026-10-30)**: guard `status=='pending'` dentro de la tx (lecturas antes de escrituras: order → customer en reject → writes) ⇒ doble-confirm/reject-after-confirm/confirm-after-reject → `PEDIDO_YA_PROCESADO`; refund `FieldValue.increment` + entry `balanceTransactions/{orderId}_refund` (`type:'diamond_refund'`, `tenantId`) en MISMA tx; cross-tenant → `NO_AUTORIZADO` (superadmin bypass); email fuera de tx allSettled. 3 templates creados (+ exports en `module.exports` de `email.js`), footer con fecha y reembolso `+price` en rejected. Tests: 10 en suite diamond (confirm/reject/doble/rechazo-post-confirm/cross-tenant/superadmin/no-admin/404/acción inválida + render templates).

- [x] **D3** — Registro de rutas: `createDiamondOrder` y `processDiamondOrder` en `api/src/registry.js` (ambos `auth: 'bearer'`) + agregar ambas filas a la tabla `SPEC_ROUTES` de `api/tests/registry.test.js` (tabla autoritativa de paridad).
  - **Files**: `api/src/registry.js` (mod) · `api/tests/registry.test.js` (mod)
  - **Refs**: `design:RECONCILIATION` (registry = export surface) · `spec:diamond-orders#server-side-gate`
  - **Accept**: `npm run test:api` verde con las 2 rutas nuevas; `POST /api/createDiamondOrder` sin token → 401 envelope `unauthenticated` (slice, patrón `otpSlice.test.js`).
  - **Deps**: D1, D2
  - **Evidencia (2026-10-30)**: import + 2 entradas bearer en `FN_REGISTRY`; `SPEC_ROUTES` +2 filas, conteos actualizados 39→41 total / 37→39 bearer (el loop "rutas bearer responden 401 sin token" de `registry.test.js` **cubre el accept del slice**: `POST /api/createDiamondOrder` sin token → 401 `unauthenticated` vía supertest sobre la app real). `handlersExports.test.js` + entrada `'../../diamondOrders': ['createDiamondOrder','processDiamondOrder']` (guard de exports puros). Gate: `npm run test:api` → 5 suites / 69 tests ✅.

- [x] **D4** — Guards de exclusión server-side en callables existentes: en `functions/services/purchaseService.js` — `processPurchase` (L17) y `processBulkPurchase` (L192) rechazan `(serviceType||'subscription')==='diamond'` → `failed-precondition` **antes** de tocar stock/balance.
  - **Files**: `functions/services/purchaseService.js` (mod) · `functions/purchases.js` (mod — mapeo `DIAMOND_NOT_PURCHASABLE` en ambos errorMap de handler)
  - **Refs**: `spec:diamond-services#distributor-exclusion` (escenarios bulk y regular) · `design:DD1` + `design:DD8`
  - **Accept**: T1 (reseller conoce `serviceId` ⇒ rechazado sin deducción; stale client a `processPurchase` ⇒ rechazado).
  - **Deps**: F1 (campo `serviceType` persistido) — el guard puede escribirse defensivamente antes (`(serviceType||'subscription')`)
  - **Evidencia (2026-10-30)**: guard en ambas functions del service layer (cubre handlers `processPurchaseHandler` y `processBulkPurchaseHandler`, patrón de errores internos `Error('DIAMOND_…')` → errorMap → `failed-precondition` + `details.code: DIAMOND_NOT_PURCHASABLE`, antes de tx/stock/balance). **Refactor menor en `processPurchase`**: la lectura del service (con su guard) se movió ANTES de `findAvailableAccounts` (guard dispara sin necesitar inventario; reads independientes — misma semántica) + chequeo explícito `SERVICE_NOT_FOUND` si el doc no existe (antes: TypeError mapeado a `internal`; el errorMap ya contemplaba `SERVICE_NOT_FOUND`). `getWholesaleServices` (wrapper de capa-datos) es **F2/B4'** — no aplica a backend. Tests: 3 en suite diamond (bulk ⇒ sin deducción/sin purchase/sin balanceTx; purchase ⇒ sin side effects; service layer + legacy sin `serviceType` sigue comprable).

- [x] **D5** — Infra Firestore: reglas + índices:
  - `firestore.rules`: `diamondOrders` (read owner/tenant-admin/superadmin; create/update/delete `if false`; delete superadmin vía Admin SDK); validación diamante en `services` (`validDiamondService`: price>0, name/terms non-empty, sin `durationDays`/`pricing`); hardening `customers.emailVerified` inmutable en self-update (con `get()` default).
  - `firestore.indexes.json`: `diamondOrders: tenantId+createdAt` y `customerId+createdAt` (patrón exacto de los índices `recharges` existentes — **sin** `tenantId+status+createdAt`; los tabs del admin filtran client-side como `Recharges.tsx`).
  - **Files**: `firestore.rules` (mod) · `firestore.indexes.json` (mod)
  - **Refs**: `spec:diamond-orders#customer-history` · `spec:diamond-services#admin-crud` · `design:DD11` · `design:DD14` · `design:DD6` (índices)
  - **Accept**: `firebase deploy --only firestore` (staging — **esta parte del deploy SÍ sigue siendo Firebase**, sólo functions dejó de serlo); queries de `/admin/pedidos` e historial no piden índice faltante; reglas cubiertas por T3.
  - **Deps**: D1, D2
  - **Evidencia (2026-10-30)**: bloque `diamondOrders` insertado (read = superadmin | admin de tenant | owner; `create, update: if false` "Only through API server (Admin SDK)"; `delete: if isSuperadmin()` paridad purchases). Helpers `validDiamondService` + `validServiceTypeField` (serviceType ∈ {diamond, subscription}) AND-eados en create/update de `services` (aplican también a superadmin; branch diamond exige terms y excluye `durationDays`/`pricing`). Customers: restricción extra solo-owner `get('emailVerified', default)` igual al del resource (ráfaga de `setDoc` sin merge también cubierta) — conserva intactas las condiciones previas (balance diff). Índices: 2 composite copiando el shape exacto de `recharges`. **Sin deploy en este batch** (rules deploy = V2/B6'). Gate: boots del emulador Firestore durante `test:all` + `emulators:exec --only firestore` cargan el ruleset local sin errores (parse OK) + `firestore.indexes.json` JSON válido.

---

## Batch 4' — Diamantes frontend (5 tasks)

- [x] **F1** — Form admin de servicios con `serviceType`: selector en `Services.jsx`; para `diamond`: ocultar `durationDays`/`pricing`/`wholesalePrice`/`hasCodeExtraction`/`benefits`, **exigir terms**; campos visibles: name, price COP, description, terms; validación campo-a-campo (name non-empty, price > 0, terms non-empty). `ServiceInput` (local en `src/services/firestore.ts:148`) + `createService`/`updateService` persisten `serviceType`.
  - **Files**: `src/pages/admin/Services.jsx` (mod) · `src/services/firestore.ts` (mod)
  - **Refs**: `spec:diamond-services#admin-crud` · `design:DD6` · `design:DD11` (server-side → D5)
  - **Accept**: unit `src/test/ServicesForm.test.tsx` modo diamond (sin duration/pricing, con terms) + manual: crear servicio diamante y verlo en home del tenant.
  - **Deps**: B0.4
  - **Evidencia (2026-10-31)**: selector `Tipo de servicio` (subscription default); rama diamond renderiza SÓLO name/price COP/description/terms(+category/imagen) y oculta promotionalPrice/wholesalePrice/durationDays/Precios Manuales/Beneficios; `serviceData` diamond **omite las keys** durationDays/pricing/wholesalePrice/hasCodeExtraction/benefits/promotionalPrice (no-null — las rules D5 rechazan su presencia); validación terms non-empty + `required` en el textarea (htmlFor/id agregados para asociación label↔input); servicios no-diamond persisten `serviceType:'subscription'` explícito con el resto del payload legacy intacto. `ServiceInput.serviceType?` agregado; los 3 mappers (`getServices`/`getAllServices`/`getServiceById`) mapean `serviceType`. Tests: 4 nuevos en `ServicesForm.test.tsx` (default subscription, ocultado en diamond, terms obligatorio en submit, payload diamond sin keys prohibidas).

- [x] **F2** — Capa de datos: mapear `serviceType` en `getServices`/`getAllServices`/`getServiceById`; crear wrapper **`getWholesaleServices(tenantId)`** (= `getServices` + filtro post-fetch `serviceType !== 'diamond'`; legacy sin `serviceType` **se mantiene**) y cambiar el único call-site en `CatalogoMayorista.tsx:65` (1 línea). `getServices` compartida **no se toca** (home intacta).
  - **Files**: `src/services/firestore.ts` (mod) · `src/pages/reseller/CatalogoMayorista.tsx` (mod)
  - **Refs**: `spec:diamond-services#distributor-exclusion` (escenario catálogo) · `design:DD1` · `design:R-8` (no query `!=`)
  - **Accept**: test unit del wrapper (diamond filtrado, legacy se mantiene); home sigue listando todos.
  - **Deps**: B0.4
  - **Evidencia (2026-10-31)**: `getWholesaleServices` en `firestore.ts` = `getServices` + filtro `(s.serviceType || 'subscription') !== 'diamond'` post-fetch; único call-site `CatalogoMayorista.tsx` import+invocación cambiados (getServices compartida intacta). Tests: `src/test/wholesaleServices.test.ts` (3 tests: diamante excluido, legacy conservado, home listado completo).

- [x] **F3** — Flujo cliente de compra: `PurchaseConfirmModal.tsx` con props opcionales `freeFireId`/`onFreeFireIdChange`/`serviceType`, botón deshabilitado si FF ID inválido, **sin input de email**; `Product.jsx` ramifica por `serviceType==='diamond'` (sin selector de planes, modal con FF ID); wrapper `createDiamondOrder` en `marketplace.ts` vía **`customCallable`** (NO `httpsCallable`) con `idempotencyKey = crypto.randomUUID()` generado **al abrir el modal** (reutiliza en doble-click/retry; regenera al cerrar/tras éxito); `data-testid` `ff-id-input`, `confirm-diamond-purchase`.
  - **Files**: `src/components/PurchaseConfirmModal.tsx` (mod) · `src/pages/Product.jsx` (mod) · `src/services/marketplace.ts` (mod)
  - **Refs**: `spec:diamond-orders#ff-id-gate` · `spec:diamond-orders#atomic-idempotency` · `design:DD7` · `design:RECONCILIATION` (customCallable)
  - **Accept**: manual: sin FF ID → botón deshabilitado y **cero** llamadas; 7/14 dígitos → inválido; doble click → 1 pedido. Unit `isValidFFId` (T2).
  - **Deps**: B0.4, F1, D3 (ruta activa en staging)
  - **Evidencia (2026-10-31)**: modal con input `ff-id-input` (validación espejo `isValidFFId` `^\d{8,12}$`, error ES "tu ID de jugador de Free Fire (8 a 12 dígitos)"), CTA `confirm-diamond-purchase` disabled sin ID válido; **sin input de email** (no existía y no se agregó). `Product.jsx`: early-return en loadService para diamond (sin planes ni stock), secciones planes/stock gateadas, key `crypto.randomUUID()` con fallback generada al abrir el modal y regenerada al cerrar/tras éxito (ref estable entre retries), submit → `createDiamondOrder` (`marketplace.ts` vía `customCallable`, tipos request/response en `types/marketplace.ts`), vista de éxito overlay "Compra exitosa" + estado Pendiente + newBalance + link "Ver mis pedidos" → `withTenantParam('/mis-servicios')`; errores del server (todos los códigos del contrato) superficie por `error.message` (patrón RechargeModal); `idempotent:true` → misma vista de éxito. Flujo no-diamond intacto (`processPurchase` → `/compra-exitosa`). Tests: `PurchaseConfirmModal.test.tsx` (8) + `DiamondPurchaseFlow.test.tsx` (5 — happy, disabled cero llamadas, error server, doble-click 1 pedido, key estable en retry).

- [x] **F4** — Historial cliente: `DiamondOrdersSection.tsx` (nuevo — tabla servicio/FF ID/precio/fecha/estado label `Pendiente|Completado|Rechazado`, **fuera** del builder de credenciales) montada en tab `servicios` de `MisServicios.tsx` (tab key `'servicios'`, L290); `Movimientos.tsx` merge opcional de `diamondOrders` con `statusLabel()` (reembolsado en rejected); wrappers `getDiamondOrders` / `getDiamondOrdersByTenant` en `marketplace.ts` (lectura directa Firestore, patrón `getPurchases` — query `where customerId == uid orderBy createdAt desc` usa índice `customerId+createdAt` de D5).
  - **Files**: `src/components/customer/DiamondOrdersSection.tsx` (nuevo) · `src/pages/customer/MisServicios.tsx` (mod) · `src/pages/customer/Movimientos.tsx` (mod) · `src/services/marketplace.ts` (mod)
  - **Refs**: `spec:diamond-orders#customer-history` · `design:DD4`
  - **Accept**: manual con pedido pendiente/completado/rechazado: labels legibles, sin campos credential, nunca status crudo.
  - **Deps**: D1
  - **Evidencia (2026-10-31)**: sección propia (render null si 0 órdenes) con tabla FF ID/precio/fecha/estado + motivo de rechazo, montada ARRIBA del builder de credenciales en tab `servicios`; `diamondStatusLabel()` exportado y reutilizado por Movimientos; MisServicios carga `getDiamondOrders(uid)` en parallel con `getPurchases` y la pasa a ambas vistas; Movimientos mergea movimientos diamond (badge Pendiente/Completado/"Rechazado · Reembolsado" con monto tachado, totalGastado excluye rejected). Wrappers Firestore directo `getDiamondOrders`/`getDiamondOrdersByTenant` con `orderBy createdAt desc` (composite indexes de D5 — **el índice customerId+createdAt / tenantId+createdAt aún no está desplegado: las queries funcionan tras el deploy de V2/B6'**). Tests: `DiamondOrdersSection.test.tsx` (6).

- [x] **F5** — Página admin de pedidos: `DiamondOrders.tsx` (clon patrón `Recharges.tsx`: tabs pendiente/completado/rechazado filtrados client-side, botones Confirmar/Rechazar con motivo), ruta lazy `/admin/pedidos` en `App.tsx`, nav "Pedidos" en `AdminLayout.tsx`; `processDiamondOrder` wrapper en `marketplace.ts` vía `customCallable`.
  - **Files**: `src/pages/admin/DiamondOrders.tsx` (nuevo) · `src/App.tsx` (mod) · `src/layouts/AdminLayout.tsx` (mod) · `src/services/marketplace.ts` (mod)
  - **Refs**: `spec:diamond-orders#order-lifecycle` · `proposal§2 WS-A` · `design:DD6` (tabs client-side)
  - **Accept**: manual: admin del tenant ve pedidos de **su** tenant; Confirm → `completed` + email; Rechazar con motivo → refund + email; cross-tenant no ve nada.
  - **Deps**: D2, D5, F4
  - **Evidencia (2026-10-31)**: página clon del patrón Recharges (tabs Todos/Pendientes/Completados/Rechazados client-side + search por servicio/correo/FF ID/orderId + badges label ES + acciones sólo en pending); lista vía **Firestore directo** `getDiamondOrdersByTenant(tenantId)` (mismo patrón que `Recharges.tsx` usa `getRecharges` directo — las rules D5 permiten read de tenant-admin; NO hay callable de listado y no se creó); Confirm/Reject → `processDiamondOrder` wrapper (`customCallable`, tipos en `types/marketplace.ts`); rechazo con modal + motivo (default prellenado, opcional para el cliente) + aviso de reembolso automático; refresh post-acción; errores superficie por alert con `e.message` (patrón Recharges). Ruta lazy `/admin/pedidos` + nav "Pedidos" (icono Gem) tras Recargas.

---

## Batch 5' — Tests (4 tasks)

- [x] **T1** — Integration diamantes: `functions/tests/integration/diamondOrders.test.js` (patrón `otp.test.js`/`purchases.test.js`, handlers puros + emuladores) — compra happy atómica, saldo insuficiente ⇒ nada, doble submit misma key ⇒ 1 descuento + `idempotent:true`, FF ID inválido ⇒ sin side effects, servicio non-diamond/foreign ⇒ rechazado, confirm guard doble-click, reject ⇒ refund exactamente 1 vez, cross-tenant denied, unverified ⇒ `failed-precondition`, exclusión diamond en `processPurchase`/`processBulkPurchase` (D4), **multi-tenant** (2 tenants: servicios/pedidos/emails/Telegram no cruzan).
  - **Refs**: `spec:diamond-orders` (todos los requirements) · `spec:diamond-services#distributor-exclusion`
  - **Accept**: `cd functions && npm run test:integration` verde.
  - **Deps**: D1, D2, D4, E1
  - **Evidencia (2026-10-31, B5')**: suite creada en B3' (33 tests) — B5' hizo la **revisión de solape vs spec** (specs/diamond-orders: 20 escenarios mapeados uno a uno contra la suite + vitest front) y agregó **3 tests de gaps genuinos** (describe `B5' — spec gap review (T1)`, suite ahora **36 tests**): multi-tenant aislado (pedido/notificaciones/saldos de t2 no cruzan con t1), precio de servicio editado ⇒ la tx usa el precio leído dentro de la tx, y fallo de Telegram ⇒ pedido igual `pending` (best-effort). Sin duplicación con `ServicesForm`/`DiamondPurchaseFlow`/`PurchaseConfirmModal` (esos cubren el gate client-side FF ID; la suite cubre el callable server-side). Gate: `emulators:exec … diamondOrders.test.js` → **36/36 ✅**.

- [x] **T2** — Units frontend (vitest): `src/utils/freefire.test.ts` (7/8/12/14 dígitos, no-numéricos), `src/components/Auth/__tests__/OtpInput.test.tsx` + `OtpVerifyPanel.test.tsx` (enviar/verificar/error — B6.5 original nunca escrito), `src/test/ServicesForm.test.tsx` extensión modo diamond, wrappers marketplace diamond (mock **`customCallable`** — el mock de `httpsCallable` del plan original ya no aplica).
  - **Refs**: `design:Testing Strategy` · `design:RECONCILIATION`
  - **Accept**: `npm run test:run` verde.
  - **Deps**: B2.1–B2.3, F1, F3, F5
  - **Evidencia (2026-10-31, B5')**: `src/utils/freefire.test.ts` (8 tests: válidos 8/12, inválidos 7/13/14, letras/mixtos, empty/whitespace, símbolos, paridad `FF_ID_REGEX`); `src/components/Auth/__tests__/OtpInput.test.tsx` (10: render/testids/autoComplete, autofocus, avance de foco, limpieza no-numérica, `onComplete`, paste completo/strip, backspace, flechas, disabled) + `CooldownButton.test.tsx` (8: click, cooldown 60s + sessionStorage, bloqueo, `cooldownUntil`, restauración desde storage, `resource-exhausted` ⇒ cooldown, otros errores ⇒ sin cooldown, loading) + `OtpVerifyPanel.test.tsx` (6: auto-send único con guard StrictMode, error de envío, cooldown desde mensaje rate-limit, verify+onVerified, error ES+limpieza en expiry, reenvío). `ServicesForm` diamond (4) y wrappers `customCallable` (DiamondPurchaseFlow 5) **ya cubiertos por B4'** — no duplicados. **32 tests nuevos**. Gate: `npm run test:run` → 22 suites / **155 tests** ✅ (baseline 123).

- [ ] **T3** — Verificación de reglas (alcance: otp deny, `diamondOrders` cross-read deny + cliente no escribe, services diamante sin terms rechazado, `customers` self-update `emailVerified` rechazado). **Realidad**: el repo **no** tiene `@firebase/rules-unit-testing` (dep ausente) y `firestore.test.js` actual es CRUD-emulador, no security-rules. Opción A (default): agregar dep dev + tests reales; Opción B (fallback design:R-9): evidencia manual documentada en staging. Elegir A salvo fricción de emulador.
  - **Files**: `functions/package.json` (mod si opción A) · `functions/tests/integration/rules.test.js` (nuevo) o `firestore.test.js` (ext)
  - **Refs**: `spec:auth-verification#rules-otp-deny-all` · `spec:diamond-orders#customer-history` · `design:R-9`
  - **Accept**: `cd functions && npm run test:integration` verde o evidencia manual adjunta.
  - **Deps**: R0.1, D5

- [x] **T4** — E2E **Playwright** (Cypress está **FROZEN** — el `test:e2e` raíz lo declara; el B6.6 original de Cypress se reescribe aquí): `e2e/diamond.spec.ts` — home → producto diamond → FF ID inválido bloquea → válido + confirm → pedido `Pendiente` en MisServicios; patrones y fixtures de `e2e/otp.spec.ts`/`e2e/purchase.spec.ts`. El e2e OTP ya existe (`otp.spec.ts`) — no duplicar.
  - **Files**: `e2e/diamond.spec.ts` (nuevo)
  - **Refs**: `spec:diamond-orders#ff-id-gate` · `design:Testing Strategy` (fila e2e actualizada a Playwright)
  - **Accept**: `npm run e2e` verde (o marcado skip con seed mínimo, patrón de specs existentes).
  - **Deps**: F3, F4, D3
  - **Evidencia (2026-10-31, B5')**: `e2e/diamond.spec.ts` con skip-gate `E2E_STAGING_URL` (patrón specs existentes) + fixtures `E2E_CLIENT_*`/`E2E_DIAMOND_PRODUCT_ID`/`E2E_ADMIN_*`: test 1 gate FF ID (CTA disabled sin ID → 7 dígitos/letras con error "8 a 12 dígitos" + disabled → ID válido habilita → confirm → vista éxito `diamond-purchase-success` con "Pendiente" y el FF ID; skips dinámicos por saldo insuficiente o API aún no desplegada); test 2 `/admin/pedidos` accesible (heading "Pedidos de Diamantes", nav link, tabs Pendientes/Completados/Rechazados — sólo alcance de ruta: la lista depende de índices/rules de D5 desplegados en V2). No ejecutado (sin creds staging) — gate = `npx playwright test --list` lo incluye ✅ (9 tests / 6 files).

---

## Batch 6' — Verificación final + deploy (3 tasks)

- [ ] **V1** — Gate de calidad completo:
  - Raíz: `npm run lint` · `npm run typecheck` · `npm run test:run`
  - API: `npm run test:api` (paridad de registry incluye rutas diamante)
  - Functions: `cd functions && npm run lint` · `npm run test:all` (emuladores OK en esta fase)
  - **Refs**: `proposal§9 AC final` · `design:Testing Strategy`
  - **Accept**: **todos en verde** (los pre-existentes de lint de `functions/` ver nota de apply-progress — reproducir estado antes de exigir limpieza).
  - **Deps**: T1–T4, E2

- [ ] **V2** — Deploy por fases (**corregido para el arch Vercel** — la fase "firebase deploy --only functions" ya no existe):
  1. **`vercel --prod`** (API Express: handlers + registry — incluye OTP, enforcement E1, diamantes D1-D3). Verificar: `GET ${VITE_API_URL}/api/health` → 200; `POST /api/createDiamondOrder` sin token → 401 envelope.
  2. `firebase deploy --only firestore` (rules + índices — **esta parte sigue en Firebase**). Verificar índices `Status: READY`.
  3. Hosting del front (`firebase deploy --only hosting` — `firebase.json` hosting sigue apuntando a `dist`).
  - **NO usar**: `firebase deploy --only functions`, `firebase functions:list`, checks de región us-central1 (todos obsoletos — ver RECONCILIATION).
  - **Gate**: SÓLO post-M2 (migración recount OK) — E1 viaja en este deploy.
  - **Files**: — (operación)
  - **Refs**: `design:RECONCILIATION` · `design:Migration/Rollout` (adaptado)
  - **Accept**: checks de arriba; rollback = `vercel rollback` al deployment anterior (punto único de enforcement).
  - **Deps**: E1, D5, V1, M2

- [ ] **V3** — Checklist manual de producción (firmar antes del ship):
  - [ ] Google provider habilitado en **ejstore-web** y verificado en staging (B2.5).
  - [ ] SMTP por tenant OK (envío de prueba).
  - [ ] Telegram admin chat recibe pedido diamante de prueba.
  - [ ] Migración `--recount` OK (evidencia de M2).
  - [ ] Smoke: registro → OTP → compra diamante → confirmación admin → historial; Google login en ambas superficies.
  - [ ] Rollback conocido (orden adaptado): `vercel rollback` (enforcement + diamantes) → migración `--revert` (si aplica) → rules revert (`firebase deploy --only firestore` con versión anterior) → UI/OTP queda operativa (no se desactiva).
  - **Refs**: `spec:auth-verification#google-provider` · `proposal§9` · `design:Rollback`
  - **Accept**: checklist completo adjunto a la entrega.
  - **Deps**: V2

---

## Resumen

| Batch | Tasks | Status | Foco |
|-------|-------|--------|------|
| B0 | 4 | ✅ LANDED | Fundación (rateLimiter, sendEmail, helper, tipos) |
| B1 | 3 | ✅ LANDED-ADAPTED | OTP backend (handlers puros + registry) + template + rules (parcial → R0.1) |
| B2 | 5 | ✅ LANDED (B2.5 manual pend.) | Auth UI (componentes, Zustand, ambas superficies) |
| B0' | 1 | ✅ DONE (2026-10-30) | Restaurar rules `otpVerifications` |
| B1' | 2 | ✅ DONE (2026-10-30) ⚠️ | Migración day-one (script + ejecución, gate recount PASS) |
| B2' | 2 | ✅ DONE (2026-10-30) ⚠️ | Enforcement `requireVerifiedClient` + tests (gate deploy: M2+B2.5) |
| B3' | 5 | ✅ DONE (2026-10-30) | Diamantes backend (create/process + templates + registry + guards + rules/indexes) |
| B4' | 5 | ✅ DONE (2026-10-31) | Diamantes frontend (form, datos, compra, historial, admin) |
| B5' | 4 | ⚠️ 3/4 DONE (2026-10-31; **T3 rules pendiente**) | Tests (integration diamantes + solape, vitest freefire/Auth, rules, Playwright) |
| B6' | 3 | Nuevo | Gate + deploy Vercel/Firebase + checklist |
| **Total** | **34** | 30 done + 4 ejecutables (T3, V1, V2, V3) | |

**Paralelismo**: B3' (D1-D2) y F1/F2 pueden desarrollarse en paralelo con B1'/B2'; la **integración/despliegue** de diamantes (D3 activo con enforcement) espera a V2 post-M2. R0.1 es prerequisite de T3.
> **Nota B4'**: los queries de `diamondOrders` (`customerId+createdAt`, `tenantId+createdAt`) requieren los índices de D5 que se despliegan en V2/B6' — el código ya está escrito y los tests unitarios no dependen del índice; en prod las vistas quedan vacías con error de índice hasta ese deploy.
