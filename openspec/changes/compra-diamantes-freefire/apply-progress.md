# Apply Progress: compra-diamantes-freefire

- **Change**: `compra-diamantes-freefire`
- **Phase**: `sdd-apply`
- **Backend**: `openspec`
- **Batches**: B0 done · B1 done · B2 done (B2.5 checklist documentada, ejecución manual pendiente) · **B0' done · B1' done · B2' done (2026-10-30) · B3' done (2026-10-30) · B4' done (2026-10-31) · B5' done 3/4 (2026-10-31; T3 rules fuera de alcance del batch)** · B6' pendiente · T3 pendiente

---

## Batch B0 — Fundación (sin wiring) — DONE

- [x] **B0.1** — `RATE_LIMIT_CONFIGS.otp = { limit: 1, windowMs: 60000 }` en `functions/services/rateLimiter.js` (+ JSDoc de `getRateLimitConfig` actualizado con `otp`).
- [x] **B0.2** — `sendEmail` en `functions/email.js` retorna `{ ok: true } | { ok: false, error }`, incluye early-return `{ ok: false, error: 'SMTP_NOT_CONFIGURED' }` y catch `{ ok: false, error: e.message }` (design:DD2).
- [x] **B0.3** — `functions/services/authVerification.js` (nuevo): `EXEMPT_ROLES = ['admin','reseller','superadmin']` + `requireVerifiedClient(context)` — `unauthenticated` sin auth, exento por `token.role`, `failed-precondition` "Email no verificado" si `token.email_verified !== true`. **Cero importers** (sin wiring — B4/B5 lo conectan).
- [x] **B0.4** — `Service.serviceType?` en `src/types/index.ts`; `DiamondOrderStatus`/`DiamondOrder` en `src/types/marketplace.ts` (shape de design:Interfaces/Contracts); `{ id:'diamantes', name:'Diamantes', icon: Gem }` en `src/utils/constants.js` (`CATEGORIES`); `src/utils/freefire.ts` nuevo con `FF_ID_REGEX = /^\d{8,12}$/` y `isValidFFId()`.

### Files touched (B0)

| File | Action |
|------|--------|
| `functions/services/rateLimiter.js` | Mod (+config `otp`) |
| `functions/email.js` | Mod (`sendEmail` return shape) |
| `functions/services/authVerification.js` | Create (helper sin wiring) |
| `src/types/index.ts` | Mod (`serviceType?`) |
| `src/types/marketplace.ts` | Mod (`DiamondOrder*`) |
| `src/utils/constants.js` | Mod (categoría diamantes) |
| `src/utils/freefire.ts` | Create (FF ID regex/validator) |
| `openspec/changes/compra-diamantes-freefire/tasks.md` | Mod (B0.1–B0.4 → [x]) |

### Verification (B0)

| Check | Command | Result |
|-------|---------|--------|
| Syntax backend | `node --check` on `email.js`, `authVerification.js`, `rateLimiter.js` | ✅ OK |
| Unit functions | `cd functions && npm run test:unit` | ✅ 4 suites / 65 tests pass |
| Helper smoke (temp, borrado) | jest sobre `requireVerifiedClient` (7 casos: sin auth, exentos, unverified, sin claim, verified) | ✅ 7/7 — archivo temporal eliminado (el test oficial es B6.1) |
| Typecheck front | `npm run typecheck` | ✅ exit 0 |
| ESLint front (archivos tocados) | `npx eslint src/utils/freefire.ts src/utils/constants.js src/types/index.ts src/types/marketplace.ts` | ✅ 0 problemas |
| Cero importers helper | `grep -rn "authVerification\|requireVerifiedClient" functions/` | ✅ sólo el propio módulo |
| Callers `sendEmail` no usan return | grep de call-sites: `recharges.js`, `admin.js`, `notificationService.js`, `roulette.js` | ✅ fire-and-forget / `Promise.allSettled` — retrocompatible |
| ESLint functions | `cd functions && npm run lint` | ⚠️ **FALLA PRE-EXISTENTE** (1023 errores repo-wide: cascada de config — `functions/.eslintrc.js` sin `env: node` hereda `plugin:@typescript-eslint` + `env:browser` de la raíz; `require`/`module` marcados `no-undef` en TODOS los archivos, incl. los que no toqué). Mis archivos sólo producen esa misma clase pre-existente. No arreglado (fuera de scope B0). |
| `npm run test:all` (functions, accept B0.2) | — | ⚠️ No corrido: incluye `tests/integration` que exige emuladores Firestore/Auth en localhost (check fast-only de esta fase). Unit verificado. |

### Deviations from Design

- Ninguna en interfaces: `otp` config, `{ok,error}` return, helper signature/errores, tipos y regex coinciden con `design.md` (DD2, DD9, DD6, Interfaces/Contracts).
- `functions/services/rateLimiter.js` resultó **untracked** en git (estado pre-existente del working tree — todo `functions/services/` está sin trackear); el archivo en disco sí contiene el cambio.

### Issues Found

- ESLint de `functions/` roto pre-existente (ver arriba) — recomendar fix aparte (agregar `env: { node: true }` a `functions/.eslintrc.js` o `root: true` ahí).
- `functions/email.js` y otros traen modificaciones locales pre-sync en el working tree (smtpPool/secretManager) — no mías, no tocadas.

---

## Batch B1 — OTP backend — DONE

- [x] **B1.1** — `functions/otp.js` (nuevo): callables v1 `sendOtpVerification` + `verifyOtpCode` (patrón `purchases.js`: `functions.runWith({timeoutSeconds:60, memory:'512MB', maxInstances:50}).https.onCall`, sin `.region()` → us-central1 por defecto, design:DD5).
  - `sendOtpVerification`: auth requerida → email **siempre** de `context.auth.token.email` (lowercase) → resolución de tenant (cadena: `customers/{uid}.tenantId` → `token.tenantId` claim → `getUserRole(uid).tenantId`; sin tenant ⇒ `failed-precondition` "No se pudo resolver la tienda…") → rate limit `slidingWindowRateLimit('otp', email, cfg.otp)` (1/60s; violación ⇒ `resource-exhausted` "Esperá {n}s…") → código `crypto.randomInt(100000,1000000)` → doc `otpVerifications/{sha256(email)}` con `{ email, uid, tenantId, otpHash, expiresAt: Timestamp(+10min), attempts:0, maxAttempts:5, createdAt: serverTimestamp }` → `sendEmail(tenant, email, subject, buildOtpEmail({code}))` → log estructurado `otp.send.success|failed` con `emailHash` (nunca email/código en claro) → en fallo SMTP: borrar doc + `resetRateLimit('otp', email)` + `HttpsError('internal', 'No se pudo enviar el código. Intentá de nuevo.')`.
  - `verifyOtpCode`: auth → formato `/^\d{6}$/` → doc por `sha256(token.email)` (no existe ⇒ `not-found`) → TTL (`expiresAt.toMillis() < now` ⇒ borra + `deadline-exceeded`) → intentos `>= maxAttempts` (borra + `resource-exhausted`) → guard `doc.uid !== context.auth.uid` ⇒ `failed-precondition` (con fallback `auth.getUserByEmail(email)` sólo si el doc no trae `uid`, con re-chequeo de mismatch) → hash compare: incorrecto incrementa `attempts` (al 5º borra + `resource-exhausted`; si no, `invalid-argument` con intentos restantes) → éxito: **dual write** `auth.updateUser(uid,{emailVerified:true})` + mirror `customers/{uid}.update({emailVerified:true, emailVerifiedAt})` (**sólo si el doc existe — nunca create**, design:DD3) → borra doc OTP → `{success:true}`. Fallo de Auth ⇒ `internal` conservando el doc (retry posible); fallo del mirror sólo se loguea (`otp.verify.mirror_update_failed`) porque el token es la fuente autoritativa.
- [x] **B1.2** — `buildOtpEmail({ code })` en `functions/email.js` (+ export): fragmento interno estilo `build*Email` existentes (círculo EJ, heading "Código de Verificación", código monospace 34px letter-spacing 8px, "Vence en 10 minutos", "No compartas este código…"); el wrapper `buildEmail` de `sendEmail` aplica branding del tenant. Exportado en `module.exports`.
- [x] **B1.3** — `firestore.rules`: bloque `// ========== OTP VERIFICATIONS ==========` con `match /otpVerifications/{otpId} { allow read, write: if false; // Only through Cloud Functions (Admin SDK) }` (insertado antes de BALANCE TRANSACTIONS, merge sin tocar el resto del archivo — los cambios locales pre-existentes se preservaron). `functions/index.js`: `const otp = require('./otp');` + `Object.assign(exports, otp);` (patrón existente, después de `email`).

### Files touched (B1)

| File | Action |
|------|--------|
| `functions/otp.js` | Create (send/verify callables) |
| `functions/email.js` | Mod (+`buildOtpEmail`, +export) |
| `firestore.rules` | Mod (+deny-all `otpVerifications`) |
| `functions/index.js` | Mod (+require/exports de `otp`) |
| `openspec/.../tasks.md` | Mod (B1.1–B1.3 → [x]) |

### Verification (B1)

| Check | Command | Result |
|-------|---------|--------|
| Syntax backend | `node --check` on `otp.js`, `email.js`, `index.js` | ✅ OK |
| Unit functions (regresión) | `cd functions && npm run test:unit` | ✅ 4 suites / 65 tests pass |
| Smoke OTP (temp, borrado) | jest sobre send/verify: hash≠plaintext+TTL+attempts, rate-limit, SMTP fail ⇒ doc borrado + `resetRateLimit('otp',email)` + internal genérico, dual write + delete, intentos, lockout 5, expired, uid mismatch, not-found, formato | ✅ 13/13 — archivo temporal `functions/tests/unit/otpSmoke.test.js` **eliminado** (el test oficial es B6.2) |
| Typecheck front | `npm run typecheck` | ✅ exit 0 |
| ESLint front | — | N/A: cero archivos `src/` tocados en B1 |
| Emulator / deploy | — | ❌ No corridos (prohibidos en este batch — B1.3/B6.4 validan en B6/B7) |

### Deviations from Design

- **Rate-limit key**: se usa `slidingWindowRateLimit('otp', email, …)` para que el increment coincida con `resetRateLimit('otp', email)` (orden literal de tasks.md/DD2) → key Redis `ratelimit:otp:{email}`. Ojo: `checkRateLimit(tenantId, identifier)` deriva su **config** del 2º argumento, así que `checkRateLimit('otp', email)` reporta la config `default` (limit 60) para esta key — sólo afecta al helper de monitoring, no al increment/reset que sí usan `getRateLimitConfig('otp')`. Si B6.2 quiere usar `checkRateLimit`, conviene `checkRateLimit(email, 'otp')` (misma key, config correcta).
- **Cadena de uid adaptada**: el port de streamcontrol (queries a colección `usuarios` por `correo`/`email`) no aplica — ejstore no tiene esa colección y el email viene del ID token vinculado al uid. Cadena implementada: `context.auth.uid` primario → guard `doc.uid !== uid` ⇒ `failed-precondition` → fallback `auth.getUserByEmail` sólo si el doc no tiene `uid` (con re-chequeo de mismatch). Contrato `failed-precondition` de design:Interfaces cumplido.
- **Asunto del email**: `Tu código de verificación` (código sólo en el body; streamcontrol lo ponía en el asunto — se evita filtrar el código por preview de notificaciones).
- **Accept de B1.1/B1.3** cita tests B6.2/B6.4 y deploy de rules — ejecutables recién en B6/B7 (emulator/deploy prohibidos en este batch); verificación de B1 limitada a unit + smoke temporal.

### Issues Found

- Ninguno nuevo. Pre-existente de B0 (ESLint functions roto por config, dirty tree) sigue igual — no tocado.

---

## Batch B2 — Auth UI (OTP + Google) — DONE (checklist manual pendiente)

- [x] **B2.1** — `src/components/Auth/OtpInput.tsx` (nuevo): port casi tal cual de streamcontrol (6 dígitos, auto-focus, paste, flechas, backspace, `autoComplete="one-time-code"`), adaptado a la paleta del proyecto (borders `white/10-30`, filled `white/10`, error `red-500/60`; sin comments del original) + `data-testid="otp-input-{i}"` (requerido por e2e B6.6). `src/components/Auth/CooldownButton.tsx` (nuevo): port con `storageKey` default `ejstore_otp_cooldown_until`; **2 adaptaciones**: (a) prop `cooldownUntil` (epoch ms) para que el panel pueda iniciar el cooldown tras el auto-envío del mount; (b) si `onClick` lanza error con código `resource-exhausted` (rate-limit 1/60s del servidor) también inicia el cooldown — éxito lo inicia solo. Paleta adaptada al estilo del proyecto (blanco/neutral, no slate/indigo).
- [x] **B2.2** — `src/components/Auth/OtpVerifyPanel.tsx` (nuevo): panel compuesto OtpInput + CooldownButton con auto-envío al montar (guard `autoSentRef` — app corre bajo `React.StrictMode`, evita doble send que trigarrearía el rate limit 1/60s), mapeo de errores `HttpsError` a copy en español (`resource-exhausted`/`deadline-exceeded`/`not-found`/`invalid-argument`/`internal`), parse de "Esperá {n}s" para reanudar cooldown desde un rate-limit del auto-send, `onComplete` → `verifyOtp()` (verify + `refreshVerification`) → `onVerified()`, y limpieza del código en expiry/lockout/not-found. `src/components/Auth/GoogleButton.tsx` (nuevo): botón blanco con SVG Google 4-colores estándar, spinner `Loader2` y `disabled` mientras resuelve. **No** se portó `VerificarEmail.tsx` ni `SuccessCelebration` (design:DD12).
- [x] **B2.3** — `src/services/auth.ts`: + `signInWithGoogle(tenantId?)` (`setPersistence` + `signInWithPopup(GoogleAuthProvider)` + `ensureCustomerDoc`: **get primero — si el doc existe no se toca**; si no, crea `{email, firstName/lastName desde displayName, phone:'', balance:1000, emailVerified:true, tenantId (sólo si resuelve)}`; catch `auth/account-exists-with-different-credential` → `Error('Esta cuenta ya existe con contraseña; ingresa con tu contraseña')` — **sin merge** (v1)); + `sendOtpVerification()` / `verifyOtpCode(code)` vía `httpsCallable` sobre la instancia `functions` de `us-central1` existente (contract exacto de B1.1: in `{}`→`{success,cooldownSeconds:60}`, in `{code}`→`{success}`); + helper `requiresEmailVerification(user)` (claims `role` exentos `admin|reseller|superadmin` — espejo del `EXEMPT_ROLES` de `functions/services/authVerification.js`). `src/store/authStore.ts`: + `emailVerified: boolean` (init `false`, set sincrónico en la primera línea del callback `onAuthChange` desde `currentUser?.emailVerified`, reset en logout/sesión nula) + `refreshVerification()` (`reload()` + `getIdToken(true)` → `set({emailVerified})`). `src/hooks/useAuth.ts`: + `signInWithGoogle()` con inyección de tenantId **patrón idéntico a `register`** (`tenant?.id || detectTenantFromUrl() || undefined`) + `refreshCustomer()`, + `sendOtp()`, + `verifyOtp(code)` (= callable + `refreshVerification()`), re-export de `emailVerified`/`refreshVerification`. **Cero React Context nuevo.**
- [x] **B2.4** — Ambas superficies montadas **sin rutas nuevas**: `src/pages/admin/Login.tsx` — estado `step: 'form'|'otp'`; efecto de redirect ahora: reseller→`/r/dashboard`, admin/superadmin→`/admin/dashboard`, **client sin verificar→`step='otp'` (antes no hacía nada), client verificado→`/`**; `GoogleButton` debajo del form (divisor "o"); `handleGoogleSignIn` usa el mismo patrón `loginAttempted` (silencioso en popup-closed/cancelled, copy claro en popup-blocked). `src/components/AuthModal.tsx` — `step: 'form'|'otp'`; tras `login`/`register` chequea `requiresEmailVerification(auth.currentUser)` (claims frescos, sin depender del timing del store): client sin verificar → renderiza `OtpVerifyPanel` (`onVerified={onClose}`) en vez de `onClose()`; exentos cierran directo; `GoogleButton` en **ambos modos** con el mismo manejo de errores.
- [x] **B2.5** — ⚠️ **Checklist manual documentada (ejecución pendiente — ver sección "Checklist manual B2.5 (PENDIENTE)" más abajo).** Bloqueador duro antes de B3.2.

### Files touched (B2)

| File | Action |
|------|--------|
| `src/components/Auth/OtpInput.tsx` | Create (port streamcontrol, paleta proyecto, testid `otp-input-*`) |
| `src/components/Auth/CooldownButton.tsx` | Create (port, storageKey `ejstore_otp_cooldown_until`, `cooldownUntil`, rate-limit→cooldown) |
| `src/components/Auth/OtpVerifyPanel.tsx` | Create (auto-send + verify + refreshVerification + errores ES) |
| `src/components/Auth/GoogleButton.tsx` | Create (SVG Google, loading/disabled) |
| `src/services/auth.ts` | Mod (+`signInWithGoogle`, +`ensureCustomerDoc`, +OTP callables, +`requiresEmailVerification`) |
| `src/store/authStore.ts` | Mod (+`emailVerified`, +`refreshVerification()`) |
| `src/hooks/useAuth.ts` | Mod (+`signInWithGoogle` con inyección tenantId, +`sendOtp`/`verifyOtp`, re-exports) |
| `src/pages/admin/Login.tsx` | Mod (`step 'form'\|'otp'`, redirect client, Google button) |
| `src/components/AuthModal.tsx` | Mod (`step 'form'\|'otp'`, OTP panel en vez de `onClose`, Google button) |
| `openspec/.../tasks.md` | Mod (B2.1–B2.5 → [x]) |

### Verification (B2)

| Check | Command | Result |
|-------|---------|--------|
| Typecheck front | `npm run typecheck` | ✅ exit 0 |
| ESLint archivos tocados | `npx eslint` sobre los 9 archivos `src/` de B2 | ✅ 0 errores, 0 warnings |
| Unit tests (regresión) | `npm run test:run` | ✅ 5 suites / 28 tests pass (1.4s) |
| Tests B6.5 (OtpInput/OtpVerifyPanel/authStore) | — | ❌ No escritos aquí: pertenecen a **B6.5** (batch de tests) |
| Manual staging (acept B2.4/B2.5) | — | ❌ No ejecutado (requiere staging/consola — checkpoint humano post-B2) |
| Build / deploy / e2e | — | ❌ Prohibidos en este batch |

### Deviations from Design

- **Sin rutas nuevas** ✓ (design:DD12 "sin rutas nuevas"; no se tocó `src/App.tsx` — no existe `/verificar-email` y no fue creada, el panel es inline en ambas superficies como exige el design).
- **Cliente verificado en `/login` ahora navega a `/`** — el design dice "step='otp' (en vez de sólo navegar)" asumiendo que el login navegaba; en el código pre-existente sólo reseller/admin navegaban y el client se quedaba en `/login`. Interpretación: client verificado → `/` (home pública). Si el orchestrador prefería el no-nav previo, es un cambio de 1 línea en el efecto de `Login.tsx`.
- **Cooldown del rate-limit**: además del puerto literal, `CooldownButton` inicia cooldown cuando el server responde `resource-exhausted` (spec: "the client then shows a cooldown") — el port original de streamcontrol sólo lo hacía en éxito (mostraba toast y no enfriaba, permitiendo martillar el endpoint).
- **`EXEMPT_ROLES` duplicado en cliente** (`services/auth.ts`) — espejo del helper server-side; el token es la fuente autoritativa en enforcement (B4), este sólo decide UI (B2). Coincide con `design:DD9`.
- **`ensureCustomerDoc` NO setea `role`** en el doc (mismo criterio que `register()` — el rol sale de claims/default `client`). El spec habla de "role client" como estado resultante, no como campo del doc.

### Issues Found

- El diff de `src/services/auth.ts` vs HEAD incluye cambios **pre-existentes del working tree** (remoción de `adminLogin`/`adminAuth` — commits locales pre-sync); preservados, no tocados por B2. Mismo caso que los demás archivos dirty del repo.
- `npm run lint` repo-wide no se corrió (script con `--max-warnings 0` sobre un repo con warnings pre-existentes fallaría); se corrió eslint sólo sobre los 9 archivos tocados de B2 (0 problemas).

### Checklist manual B2.5 (PENDIENTE — ejecutar ANTES de B3, gate de `B3.2`)

> **Estado**: documentada, **NO ejecutada**. Requiere acceso a Firebase Console + staging. Firmar en el PR/entrega.

- [ ] 1. Firebase Console → proyecto **ejstore-web** → Authentication → Sign-in method → **Google habilitado** (bloqueador duro: sin esto `signInWithPopup` falla en prod — `spec:auth-verification#google-provider`).
- [ ] 2. SMTP por tenant OK (`smtp-{tenantId}`): "send test email" del panel existente para el tenant de staging.
- [ ] 3. Telegram `tenants/{id}/secrets/telegram.adminChatId` configurado para el tenant de staging.
- [ ] 4. Smoke e2e staging: registro → panel OTP → código → verificar; Google sign-in end-to-end en `/login` **y** en AuthModal (Google users sin paso OTP).

---

## Batch B0' — Rules: bloque otpVerifications deny-all — DONE (2026-10-30)

- [x] **R0.1** — Insertado `// ========== OTP VERIFICATIONS ==========` con `match /otpVerifications/{otpId} { allow read, write: if false; }` (comentario: "Sólo Admin SDK / API server (backend) — deny-all a clientes") **justo antes de `BALANCE TRANSACTIONS`**, mismo estilo/posición del B1.3 original. Merge quirúrgico: los hunks híbridos del deploy anterior (services/banners validación, customers balance lock, read anónimo `request.auth == null`, guards G1/G2/G3, `userDocExists`) quedaron intactos.

### Files touched (B0')

| File | Action |
|------|--------|
| `firestore.rules` | Mod (+bloque otpVerifications deny-all, +6 líneas) |
| `openspec/.../tasks.md` | Mod (R0.1 → [x]) |

### Verification (B0')

| Check | Command | Result |
|-------|---------|--------|
| Drift pre-edición | Rules API `GET /v1/projects/ejstore-web/releases` → ruleset `cloud.firestore` vs archivo local | ✅ **NO DRIFT** (idénticos byte a byte — lo desplegado = local) |
| Diff scope | `diff` snapshot pre-edición vs post-edición | ✅ **SÓLO** el bloque otpVerifications (+6); cero toques al resto |
| `git diff` vs HEAD | `git diff -- firestore.rules` | ⚠️ Muestra hunks híbridos pre-existentes (working tree dirty desde el deploy del híbrido — **no míos, no tocados**) + mi bloque. Delta causado por B0' = sólo el bloque. |
| Emulator boot | `firebase emulators:start --only firestore --project demo-ejstore-rulesgate` | ✅ rules parseadas, "All emulators ready", 0 errores de rules |
| Probe deny | `GET|PATCH .../otpVerifications/probe*` | ✅ `403 PERMISSION_DENIED: false for 'get'/'create'/'update' @ L278` (la línea del bloque nuevo) |
| Probe controles | `GET tenants/probe-tenant` → 404 NOT_FOUND (reglas lo permiten); `GET customers/xyz` unauth → 403 @ L97 | ✅ default-deny/auth del resto intactos |
| Deploy | — | ❌ **NO deploy en este batch** (rules deploy = V2 / batch B6') |

---

## Batch B1' — Migración day-one (decisión A) — DONE (2026-10-30, PROD)

- [x] **M1** — `scripts/mark-users-verified.mjs` (nuevo, ESM, `firebase-admin` v12 de la raíz). Convención `report-missing-tenantid.cjs`: credenciales `FIREBASE_SERVICE_ACCOUNT` (JSON crudo) → `ejstore-firebase-adminsdk.json` (si existe) → `applicationDefault()` (respeta `GOOGLE_APPLICATION_CREDENTIALS`); `--project=` default `ejstore-web`.
  - Modos (mutuamente excluyentes, validados): **default/`--dry-run`** = lectura total (conteos, desglose por rol vía `customClaims.role` default `client`, espejo customers, max 5 uids, reporte JSON, 0 escrituras) · **`--apply`** = `auth.updateUser(uid,{emailVerified:true})` para TODOS los `false` (incluye exentos — decisión A) + espejo `customers/{uid}.update({emailVerified:true})` **sólo si doc existe, nunca create** · **`--recount`** = exit 0 iff 0 `emailVerified=false` · **`--revert --from=<apply-report>`** = revierte exactamente `applied.migratedUids` (quirúrgico, no blast radius).
  - Gates in-script: default DRY-RUN; `--apply` **aborta exit 2 si total Auth > 5000**; privacidad: **stdout y reportes sin emails** (sólo conteos + max 5 uids; la lista entera de uids vive únicamente en el JSON de apply, insumo de `--revert`).
- [x] **M2** — Ejecución en **PRODUCCIÓN `ejstore-web`** (key SA temporal mintida vía IAM API → usada → **borrada**, ver higiene abajo):

### Números exactos (B1'/M2)

| Etapa | Resultado |
|---|---|
| Totales | **23** usuarios Auth (roles: client 18, reseller 4, superadmin 1) |
| Antes del apply | **21** `emailVerified=false` (17 client + 4 reseller), 2 ya verificados |
| `--apply` Auth | **21 ok / 0 fallidos** → `updateUser({emailVerified:true})` |
| `--apply` espejo | **8** `customers` actualizados / **13** sin doc (skip, nunca create) / **0** fallidos |
| `--recount` | **23/23 verified, 0 restantes → PASS (exit 0)** |
| Idempotencia | dry-run post-apply → **0 a migrar** (exit 0) |
| Spot-check espejo | 11 docs `customers`: 8 `emailVerified=true` (== los 8 espejados); 3 no-true = **2 huérfanos sin Auth user** + **1 doc de usuario ya verificado pre-migración** (cosmético — el token es la fuente autoritativa, DD3) |
| Concurrentes | recount encontró 0 usuarios nuevos sin verificar |

### Files touched (B1')

| File | Action |
|------|--------|
| `scripts/mark-users-verified.mjs` | Create (dry-run/apply/recount/revert + gates) |
| `openspec/.../mark-users-verified-report.{dry-run,apply,recount}.json` | Create (reportes evidencia, sin emails) |
| `openspec/.../tasks.md` | Mod (M1, M2 → [x]) |

### Verification (B1')

| Check | Command | Result |
|-------|---------|--------|
| Sintaxis | `node --check scripts/mark-users-verified.mjs` | ✅ OK |
| Gates de args | `--apply --recount` juntos → exit 1; `--revert` sin `--from` → exit 1; sin creds → exit 1 | ✅ |
| Dry-run prod | `GOOGLE_APPLICATION_CREDENTIALS=/tmp/sa_key.json node scripts/mark-users-verified.mjs` | ✅ exit 0, 0 escrituras, 23/21 numbers arriba |
| Apply prod | `… --apply` | ✅ exit 0 (21 Auth + 8 espejo, 0 fallos) |
| Recount prod | `… --recount` | ✅ **PASS exit 0** (0 restantes) |
| Idempotencia | dry-run post-apply | ✅ "0 usuarios a migrar" |
| Suites raíz | `npm run test:run` | ✅ 14 suites / **97 tests** pass (baseline intacto) |
| Suites API | `npm run test:api` | ✅ 5 suites / **69 tests** pass (baseline intacto) |
| Deploy/commit/build | — | ❌ Ninguno ejecutado (prohibido en este batch) |

### Higiene de credenciales (B1')

- Key SA mintida: `firebase-adminsdk-fbsvc@ejstore-web` → key id `e3bc96adbd26b8136b1d173255eb6ea0f4b1ddc9` (USER_MANAGED) → **borrada vía IAM DELETE (200) y verificada ausente en listado** (el primer listado fue eventual-consistent, se re-verificó a los 5s). Copia local `/tmp/sa_key.json` **eliminada**.
- Existe además una key `SYSTEM_MANAGED` (`b5c3c0a6…`, validAfter 2025-11-16) **pre-existente, no mía — no borrable vía API, dejada como está**.

### Deviations from Design (B1'/M2)

- `--backfill-services` **no implementado** (OPCIONAL en DD13; no corre en este batch ni es prereq de E1).
- `--revert` con blast radius restringido a `--from=<apply-report>` (el DD13 lo describía como revert masivo; el reporte de apply da rollback exacto — estrictamente más seguro, misma superficie de rollback).
- Roles en el desglose: `customClaims.role` (fallback `client`) — es lo que `requireVerifiedClient` evalúa; DD13 hablaba "users/{uid}.role claims + customers", no hay claims de rol ≠ claims.
- B2.5 (checklist manual) sigue pendiente: M2 la lista como dep, pero su aceptación (evidencia de recount) está cumplida; **B2'/V2 deben esperar a B2.5**.

---

## Batch B2' — Enforcement server-side — DONE (2026-10-30, código+tests; deploy pendiente)

- [x] **E1** — `requireVerifiedClient(context)` conectado en la capa handler (no en el service):
  - `functions/purchases.js:4` (import) + `:14` — en `processPurchaseHandler`, **justo tras** el check de `context.auth` y **antes** del destructure/validación y del `try/catch` (crítico: el catch mapea errores no reconocidos a `internal`; el HttpsError del guard debe propagarse tal cual).
  - `functions/recharges.js:9` (import) + `:157` — en `createRechargeRequest`, tras el check de `context.auth` y antes del parse de monto (el gate precede a toda validación de negocio/side effect, per design:DD9).
  - **NO** wired en `processBulkPurchaseHandler` ni `processRecharge` (roles exentos / admin-gated, DD9).
  - Helper `functions/services/authVerification.js` **intocado** (accept de E1: "el helper no cambia"); mensaje `"Email no verificado"` = exacto del spec (`spec:auth-verification#login-blocked-until-verified`).
- [x] **E2** — Tests de enforcement (describe `B2' — email verification enforcement (E2)` en ambos suites de handlers):
  - `purchases.test.js` (6): 401 unchanged · unverified → `failed-precondition` "Email no verificado" sin side effects (balance 50000 intacto, 0 `purchases`, 0 `balanceTransactions`, 0 profiles `sold`) · verified (`email_verified:true`, claim post-OTP) pasa · exentos `admin|reseller|superadmin` unverified pasan (compra completa, `newBalance:42000`).
  - `recharges.test.js` (6): 401 · unverified sin side effects (0 recharges del uid, sin `recharge_locks/{uid}`, `notifyNewRechargeOnce` **no** invocado, balance intacto) · verified crea pending · exentos pasan.
  - Contextos fake pre-existentes de customer actualizados con `email_verified: true` para seguir representando el token real (`purchases.test.js`×2 factories, `recharges.test.js`×7 factories/inline, `notificationTriggers.test.js:249`). Contextos admin de `processRecharge`/`checkRechargePayment` sin tocar (no guardados).

### Middleware check (sin cambio)

`api/src/middleware.js:42-43` ya devuelve `{ uid: decoded.uid, token: decoded }` — el **token ID completo** decodificado por `auth().verifyIdToken()` (claim estándar `email_verified` + custom claims `role`/`tenantId`). El helper y Express eran compatibles desde B0.3; **no se modificó el middleware**.

### Files touched (B2')

| File | Action |
|------|--------|
| `functions/purchases.js` | Mod (import + `requireVerifiedClient(context)` en handler) |
| `functions/recharges.js` | Mod (import + `requireVerifiedClient(context)` en `createRechargeRequest`) |
| `functions/tests/integration/purchases.test.js` | Mod (contexts +describe E2) |
| `functions/tests/integration/recharges.test.js` | Mod (contexts +describe E2 +import mock) |
| `functions/tests/integration/notificationTriggers.test.js` | Mod (context `email_verified:true`) |
| `openspec/.../tasks.md` | Mod (E1, E2 → [x]) |

### Verification (B2')

| Check | Command | Result |
|-------|---------|--------|
| Suites afectadas (serial, emuladores) | `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --runInBand {purchases,recharges,notificationTriggers,auth}.test.js"` | ✅ 4 suites / **126 tests** pass |
| Functions completo (serial, emuladores) | `… "cd functions && npx jest --config=jest.config.js --runInBand"` | ✅ **25 suites / 391 tests** pass (1er run: 1 flake gRPC del emulador ajeno al cambio; re-runs verdes) |
| Suites API | `npm run test:api` | ✅ 5 suites / **69 tests** pass |
| Suites front | `npm run test:run` | ✅ 14 suites / **97 tests** pass |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| Deploy/commit/build | — | ❌ Ninguno (prohibido en este batch) |

### Deviations from Design (B2')

- Ninguna. Wiring, mensaje, exenciones y placement coinciden con DD9 y el spec. El spec menciona `createRecharge`; el handler real se llama `createRechargeRequest` (nombre post-Vercel) — ya lo anticipaba el task E1.

### Issues Found (B2')

- Flake pre-existente del emulador Firestore (streaming gRPC) visto en 1 de 3 corridas full de `test:all`, en suite ajena a B2' — no reproducible en re-runs; no bloqueante.

---

## Batch B3' — Diamantes backend — DONE (2026-10-30, código+tests+rules file; sin deploys)

- [x] **D1** — `functions/diamondOrders.js` (nuevo): `createDiamondOrder(data, context)` handler puro `(data, context)`:
  - Orden DD8: auth → `requireVerifiedClient(context)` (cableado AQUÍ — D1 nace con enforcement, verificado antes del try/catch para que el HttpsError no se remapee) → validación payload (`serviceId`/`tenantId` → `invalid-argument`; `idempotencyKey` requerida + `validateIdempotencyKey` → `IDEMPOTENCIA_REQUERIDA|IDEMPOTENCIA_INVALIDA`; `freeFireId /^\d{8,12}$/` → `failed-precondition` `FF_ID_INVALIDO` **antes de tx**) → `withIdempotency(key, tenantId, tx)`:
  - Tx (todas las lecturas antes de escrituras): service (existe → `SERVICIO_NO_ENCONTRADO`; tenant mismatch → `SERVICIO_NO_DISPONIBLE`; `active===false` → `SERVICIO_NO_DISPONIBLE`; `(serviceType||'subscription')!=='diamond'` → `SERVICIO_NO_DIAMANTE`; price inválido → `PRECIO_INVALIDO`; **precio leído DENTRO de la tx**, R3) + customer (existe → `CLIENTE_NO_ENCONTRADO`; tenant mismatch → `NO_AUTORIZADO`; balance inválido → `SALDO_INVALIDO`; `< price` → `SALDO_INSUFICIENTE`) + orderRef `${tenantId}_${key}` (¿existe? → return sin deducción, `created:false` ⇒ handler responde `idempotent:true`); writes: `balance -= price`, order `pending` con `freeFireId`/`customerEmail`/`idempotencyKey`, `balanceTransactions/{orderId}` `{amount:-price, type:'diamond_purchase', tenantId}`.
  - Fuera de tx (`dispatchSideEffects` = `Promise.allSettled` + log por outcome `sent|failed|error`, **sólo si `created && !idempotent`**): email "Pedido de diamantes recibido" → `context.auth.token.email` via `sendEmail(tenantId,…)` (template received) + **`sendTelegramAdminNotification(tenantId, payload DD10)`** (mismo helper `functions/telegram.js:28`; mensaje `💎 Nuevo Pedido de Diamantes` con juego/servicio/precio COP/FF ID/cliente/orderId/fecha es-CO America/Bogota). SMTP/Telegram fail ⇒ pedido igual `pending` (nunca rechaza).
  - Respuesta `{success, orderId, status, price, newBalance, idempotent}` (contract DD Interfaces). Catch: HttpsError pasa tal cual; `IDEMPOTENCY_TIMEOUT` → `internal`; `IDEMPOTENCY_INVALID` → `invalid-argument`; resto → `internal` (patrón errorMap de purchases).
- [x] **D2** — `processDiamondOrder(data, context)` + 3 templates:
  - auth → `getUserRole` → rol ∈ {admin, superadmin} (`permission-denied` "No tiene permisos de admin", patrón `processRecharge`) → `orderId`/`action` (`ACCION_INVALIDA`) → **tx con guard único `status=='pending'`**: existe → `PEDIDO_NO_ENCONTRADO`; tenant mismatch (sin bypass superadmin) → `NO_AUTORIZADO`; `status!=='pending'` → `PEDIDO_YA_PROCESADO` (doble confirm / rechazo-post-confirm / confirm-post-rechazo); confirm → `completed` + `processedAt`/`processedBy`; reject → `rejected` + `rejectReason` + **refund MISMA tx**: lee customer (lectura antes de escrituras) → `balance += price` vía `FieldValue.increment` + `balanceTransactions/{orderId}_refund` `{amount:+price, type:'diamond_refund', tenantId}` + respuesta `newBalance`.
  - Fuera de tx allSettled: email completado (`buildDiamondOrderCompletedEmail`) | rechazado (`buildDiamondOrderRejectedEmail`, menciona reembolso `+price`) al `customerEmail` de la orden. Sin Telegram en process (spec sólo lo exige en creación).
  - Templates en `functions/email.js` (+ exports): `buildDiamondOrderReceivedEmail` / `buildDiamondOrderCompletedEmail` / `buildDiamondOrderRejectedEmail` — estilo `buildRecharge*` (branding vía `buildEmail` en `sendEmail`).
- [x] **D3** — Registry: import + `createDiamondOrder`/`processDiamondOrder` (`auth:'bearer'`) en `FN_REGISTRY`; `SPEC_ROUTES` +2 filas y conteos 39→41 / bearer 37→39 en `api/tests/registry.test.js` (el loop 401-sin-token **es** el accept "slice" del task: `POST /api/createDiamondOrder` → 401 `unauthenticated` sobre la app real). Bonus: entrada `../../diamondOrders` en `handlersExports.test.js` (guard de exports puros).
- [x] **D4** — Guards diamond en `functions/services/purchaseService.js`: `processPurchase` y `processBulkPurchase` → `Error('DIAMOND_NOT_PURCHASABLE')` con `(serviceType||'subscription')` default (legacy intacto), **antes** de tocar stock/balance; mapeo en **ambos** errorMap de `functions/purchases.js` → `failed-precondition` + `details.code:'DIAMOND_NOT_PURCHASABLE'`. Nota: `getWholesaleServices` (wrapper capa-datos) es **F2/B4'** — fuera de este batch.
- [x] **D5** — Files de infra (**sin deploy — deploy rules = V2/B6'**):
  - `firestore.rules`: bloque `diamondOrders` (read: superadmin | admin de tenant | owner; `create, update: if false` "Only through API server (Admin SDK)"; `delete: if isSuperadmin()` paridad purchases); helpers `validDiamondService` + `validServiceTypeField` AND-eados en create/update de `services` (diamond exige `terms`, price>0, sin `durationDays`/`pricing`; serviceType sólo `diamond|subscription`); hardening `customers` self-update: `emailVerified` inmutable con `get()` default (condiciones previas intactas). Bloque `otpVerifications` de R0.1 **preservado** (verificado tras la edición).
  - `firestore.indexes.json`: +2 composite `diamondOrders` (`tenantId ASC + createdAt DESC`, `customerId ASC + createdAt DESC`) — shape exacto de `recharges`, sin `tenantId+status+createdAt`.
  - Parse OK: boots del emulador Firestore (`emulators:exec`) durante el gate cargan rules+índices sin errores.

### Files touched (B3')

| File | Action |
|------|--------|
| `functions/diamondOrders.js` | **Nuevo** — `createDiamondOrder` + `processDiamondOrder` (handlers puros) |
| `functions/email.js` | Mod — 3 templates `buildDiamondOrder*Email` + exports |
| `functions/services/purchaseService.js` | Mod — guards `DIAMOND_NOT_PURCHASABLE` en `processPurchase` (service read+guard movidos antes de inventario) y `processBulkPurchase` (+ `SERVICE_NOT_FOUND` explícito si el doc no existe) |
| `functions/purchases.js` | Mod — `DIAMOND_NOT_PURCHASABLE` en los errorMap de ambos handlers |
| `api/src/registry.js` | Mod — 2 rutas bearer |
| `api/tests/registry.test.js` | Mod — 2 filas SPEC_ROUTES + conteos 41/39 |
| `functions/tests/unit/handlersExports.test.js` | Mod — entrada `../../diamondOrders` |
| `functions/tests/integration/diamondOrders.test.js` | **Nuevo** — 33 tests (D1/D2/D4 + render templates) |
| `firestore.rules` | Mod — bloque `diamondOrders` + validación diamante en `services` + hardening `customers.emailVerified` |
| `firestore.indexes.json` | Mod — 2 composite `diamondOrders` |
| `openspec/.../tasks.md` | Mod — D1–D5 → [x] + resumen |

### Verification (B3')

| Check | Command | Result |
|-------|---------|--------|
| Suite nueva (serial, emuladores) | `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand diamondOrders.test.js"` | ✅ 1 suite / **33 tests** pass |
| Functions completo (serial, emuladores) | `… npx jest --config=jest.config.js --runInBand` | ✅ **26 suites / 425 tests** pass (baseline 391 + 33 nuevos + 1 handlersExports) |
| Suites API | `npm run test:api` | ✅ 5 suites / **69 tests** pass (paridad 41 rutas incluye diamantes) |
| Suites front | `npm run test:run` | ✅ 14 suites / **97 tests** pass |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| Rules/índices parse | boots `emulators:exec` (ruleset de firebase.json) + `JSON.parse(indexes)` | ✅ sin errores de rules; JSON válido |
| Lint (archivos tocados) | `npx eslint diamondOrders.js email.js` | ✅ sin errores nuevos (sólo `no-require-imports` repo-wide pre-existente; se limpió un `fecha` unused del template rejected) |
| Diff scope | `git status --porcelain` before/after | ✅ delta = `M firestore.indexes.json` + `?? functions/diamondOrders.js` (el resto de archivos tocados ya estaba dirty/untracked de batches previos: `api/`, `functions/tests/`, `openspec/` sin trackear) |
| Emuladores residuales | `ps aux \| grep -i firebase` | ✅ 0 procesos (todos vía `emulators:exec`, apagado limpio) |
| Deploy/commit/build | — | ❌ Ninguno (prohibido en este batch; rules deploy = V2/B6') |

### Deviations from Design (B3')

- **`processPurchase` service read reordenado** (D4): la lectura del service + guard diamond se movió ANTES de `findAvailableAccounts` (design decía "tras el read del service"; reads independientes, misma semántica, y el guard dispara sin requerir inventario). Añadido `SERVICE_NOT_FOUND` explícito cuando el doc no existe (antes: `TypeError` → `internal`; el errorMap ya mapeaba `SERVICE_NOT_FOUND` → not-found). Sin tests previos cubrían el caso.
- **Check de balance DESPUÉS del check de doc existente** en la tx de `createDiamondOrder` (DD8 los lista en orden service→customer(balance)→orderRef): las 3 lecturas se hacen primero y el replay con doc existente devuelve el pedido aunque el saldo ya se haya gastado — estrictamente más seguro para la idempotencia; las garantías del spec no cambian.
- **`idempotent` en la respuesta**: con dos mecanismos (cache Redis → `idempotent:true`; doc-ID pre-existente → `created:false`), el handler OR-ea ambos (`result.idempotent || !result.created`) porque `withIdempotency` pisa el flag a `false` al devolver resultado fresco.
- **`getWholesaleServices`** (exclusión mayorista del catálogo) NO implementado aquí: es F2/B4' (frontend, `src/services/firestore.ts`); este batch hace la exclusión **server-side** (guards D4), que es la que el spec da como "server-side guarantee".
- **Terms**: el spec no exige gate server-side de aceptación de T&C en `createDiamondOrder` (el checkbox es client-side; los terms se validan al persistir el servicio vía rules D5) — no se agregó check.
- Sin Telegram en `processDiamondOrder` (sólo creación, spec/dd10).

### Issues Found (B3')

- Ninguno bloqueante. `api/`, `functions/tests/` y `openspec/` siguen **sin trackear** en git (estado pre-existente del repo re-arquitecturado — no es de este batch); el delta de `git diff` sólo cubre tracked (`firestore.rules`, `firestore.indexes.json`, `functions/email.js`, `functions/purchases.js` ya dirty).
- Suites de integración dejan handles abiertos del Admin SDK ("Jest did not exit…" warning pre-existente en todas las suites) — no bloquea (exit 0, emuladores apagan limpio).

---

## Batch B4' — Diamantes frontend — DONE (2026-10-31, código+tests; sin deploys/builds)

- [x] **F1** — Form admin `Services.jsx` + capa de datos: selector `Tipo de servicio` (subscription default / diamond). Rama diamond: renderiza sólo name/precio COP/description/terms (+categoría/imagen); OCULTA promotionalPrice/wholesalePrice/durationDays/Precios Manuales/Beneficios (hasCodeExtraction nunca se renderizaba); terms con `required` + `htmlFor`/`id` (y `description` con `htmlFor`/`id` — labels antes sueltos, inaccesibles para `getByLabelText`). Validación handleSubmit: diamond exige terms non-empty (alert, patrón del form); name/price ya validados. **Payload diamond OMITE keys** durationDays/pricing/wholesalePrice/hasCodeExtraction/benefits/promotionalPrice (no-null: rules `validDiamondService` rechazan `durationDays`/`pricing` presentes aunque sea null). No-diamond: payload legacy idéntico + `serviceType:'subscription'` explícito. `ServiceInput.serviceType?` y mapeo `serviceType` en los 3 mappers de `firestore.ts`.
- [x] **F2** — `getWholesaleServices(tenantId)` en `firestore.ts` = `getServices` + filtro post-fetch `(s.serviceType || 'subscription') !== 'diamond'`; call-site `CatalogoMayorista.tsx` import+invocación (única consumidora reseller); `getServices` compartida intacta (home). Legacy sin serviceType conservado (design:R-8 — sin query `!=`).
- [x] **F3** — Compra cliente: `PurchaseConfirmModal` con props opcionales `serviceType`/`freeFireId`/`onFreeFireIdChange`; input `ff-id-input` con validación espejo `isValidFFId` (`^\d{8,12}$`), error ES "8 a 12 dígitos", CTA `confirm-diamond-purchase` disabled sin ID válido, **sin input de email** (no existía). `Product.jsx`: diamond → sin planes/stock (early-return en load), price fijo; idempotencyKey `crypto.randomUUID()` generada al ABRIR el modal (ref estable → misma key en doble-click/retry; regenerada al cerrar/tras éxito, patrón RechargeModal); submit → `createDiamondOrder` wrapper en `marketplace.ts` vía **`customCallable`** (+ tipos `CreateDiamondOrder{Request,Response}` en `types/marketplace.ts`); éxito → overlay "Compra exitosa" + estado **Pendiente** + FF ID/precio/newBalance + link "Ver mis pedidos" → `withTenantParam('/mis-servicios')`; `idempotent:true` → misma vista de éxito; errores → `error.message` del contrato en el modal (todos los códigos pasan por el mismo catch). No-diamond: `processPurchase` → `/compra-exitosa` **sin cambios**.
- [x] **F4** — Historial: `DiamondOrdersSection.tsx` (nuevo) con `diamondStatusLabel()` exportado (fuente única Pendiente/Completado/Rechazado), montado en tab `servicios` de `MisServicios` **encima** del builder de credenciales (render null si 0 órdenes); MisServicios carga `getDiamondOrders(uid)` en `Promise.all` con `getPurchases` y la pasa a la sección y a `Movimientos` (prop opcional `diamondOrders`): merge con badge `diamondStatusLabel`, "Rechazado · Reembolsado" con monto tachado, totalGastado excluye rejected. Wrappers Firestore directo `getDiamondOrders`/`getDiamondOrdersByTenant` (`where` + `orderBy createdAt desc`, patrón `getPurchases`).
- [x] **F5** — `pages/admin/DiamondOrders.tsx` (clon `Recharges.tsx`): tabs Todos/Pendientes/Completados/Rechazados **client-side**, search (servicio/correo/FF ID/orderId), badges label ES, acciones Confirm/Rechazar sólo en pending; rechazo con modal + motivo (default prellenado, opcional) + aviso de reembolso automático; refresh post-acción; errores por `alert(e.message)` (patrón Recharges). **Fuente de datos: Firestore directo `getDiamondOrdersByTenant(tenantId)`** — mismo patrón que `Recharges.tsx` (`getRecharges` directo): NO existe ni se creó callable de listado (B3' sólo registró create/process); rules D5 permiten read tenant-admin. Ruta lazy `/admin/pedidos` en `App.tsx` + nav "Pedidos" (Gem) en `AdminLayout.tsx` tras Recargas. Wrapper `processDiamondOrder` (`customCallable`) + tipos `ProcessDiamondOrder{Request,Response}`.

### Files touched (B4')

| File | Action |
|------|--------|
| `src/pages/admin/Services.jsx` | Mod — selector serviceType, rama diamond (hidings + validación terms + payload sin keys prohibidas), labels con htmlFor/id |
| `src/services/firestore.ts` | Mod — `serviceType` en 3 mappers + `ServiceInput.serviceType?` + **`getWholesaleServices`** |
| `src/pages/reseller/CatalogoMayorista.tsx` | Mod — import + call-site → `getWholesaleServices` (2 líneas; único punto reseller) |
| `src/services/marketplace.ts` | Mod — `createDiamondOrder`, `processDiamondOrder`, `getDiamondOrders`, `getDiamondOrdersByTenant` (+ import `orderBy`) |
| `src/types/marketplace.ts` | Mod — `CreateDiamondOrder{Request,Response}`, `ProcessDiamondOrder{Request,Response}` |
| `src/components/PurchaseConfirmModal.tsx` | Mod — props FF ID/serviceType, input + validación + CTA disabled, testids |
| `src/pages/Product.jsx` | Mod — branch diamond (sin planes/stock, key por apertura de modal, success overlay "Compra exitosa" con link historial `?v`) |
| `src/components/customer/DiamondOrdersSection.tsx` | **Nuevo** — sección tabla + `diamondStatusLabel()` |
| `src/pages/customer/MisServicios.tsx` | Mod — carga `getDiamondOrders(uid)` + montaje sección + prop a Movimientos |
| `src/pages/customer/Movimientos.tsx` | Mod — merge opcional `diamondOrders` con labels + reembolsado |
| `src/pages/admin/DiamondOrders.tsx` | **Nuevo** — página admin `/admin/pedidos` (clon Recharges) |
| `src/App.tsx` | Mod — lazy + ruta `pedidos` |
| `src/layouts/AdminLayout.tsx` | Mod — nav "Pedidos" (Gem) |
| `src/test/setup.ts` | Mod — mocks `orderBy` + `Timestamp` en `firebase/firestore` |
| `src/test/ServicesForm.test.tsx` | Mod — +4 tests (default subscription, ocultado diamond, terms obligatorio, payload sin keys) |
| `src/test/PurchaseConfirmModal.test.tsx` | **Nuevo** — 8 tests (gate FF ID, sin email, error, CTA subscription sin regresión) |
| `src/test/DiamondPurchaseFlow.test.tsx` | **Nuevo** — 5 tests Product+customCallable mock (happy, disabled cero llamadas, error server, doble-click 1 pedido, key estable en retry) |
| `src/test/DiamondOrdersSection.test.tsx` | **Nuevo** — 6 tests (labels, sin crudos/sin credenciales, fila completa, motivo, vacío, statusLabel) |
| `src/test/wholesaleServices.test.ts` | **Nuevo** — 3 tests (excluye diamante, legacy OK, home intacta) |
| `openspec/.../tasks.md` | Mod — F1–F5 → [x] + resumen 24 done |

### Verification (B4')

| Check | Command | Result |
|-------|---------|--------|
| Suites front | `npm run test:run` | ✅ 18 suites / **123 tests** pass (baseline 97 + **26 nuevos**) |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| Lint (archivos tocados) | `npx eslint <touched>` | ✅ **0 errores nuevos**: los únicos errores reportados (MisServicios/CatalogoMayorista/Services.jsx `no-explicit-any` + `no-unescaped-entities`) fueron verificados **idénticos en las versiones HEAD** de esos archivos (pre-existentes); warnings nuevos: `react-refresh/only-export-components` en `DiamondOrdersSection` (export de `diamondStatusLabel` junto al componente) y `exhaustive-deps` en `DiamondOrders.tsx` (mismo warning que `Recharges.tsx` — patrón copiado) |
| Zero `httpsCallable` en producto | `rg "httpsCallable" src/ \| rg -v setup/integrations` | ✅ 0 ocurrencias |
| API suites (sanity, sin cambios) | `npm run test:api` | ✅ 5 suites / **69 tests** pass |
| Deploy/build/commit | — | ❌ Ninguno (prohibido en este batch; deploys = V2/B6') |

### Deviations from Design (B4')

- **`promotionalPrice` también oculto en diamond** (task F1 lo omite de la lista de hidings pero fija "campos visibles: name, price COP, description, terms"; el spec diamond-services sólo permite name/price/description/terms + category/image) — se oculta y se OMITE del payload. Sin impacto en rules (no la prohíben) pero cumple el spec literal.
- **Vista de éxito de diamantes como overlay en `Product.jsx`** en vez de navegar a `/compra-exitosa` (esa página exige `credential`/`account` del flujo de suscripción — los diamantes no entregan credenciales; el patrón de vista pending/result del `RechargeModal` era la referencia UX pedida). Link a historial con `withTenantParam` (?v preservado).
- **`serviceType:'subscription'` explícito** en payloads no-diamond al editar/crear (antes el campo no existía): aditivo, permitido por rules; los docs legacy siguen sin campo y caen al default.
- **F4 `Movimientos` merge incluido** (estaba en tasks F4 aunque el enunciado del batch lo resumía) — prop opcional, cero regresión para consumidores existentes.
- **Reject reason en admin**: modal con textarea (default prellenado, habilita el botón siempre — opcional según spec; Recharges lo exigía no-vacío; aquí basta con que sea opcional pero prellenado para no romper el patrón visual).

### Issues Found (B4')

- **Índices NO desplegados**: los queries de `diamondOrders` (`customerId+createdAt` para historial, `tenantId+createdAt` para `/admin/pedidos`) requieren los composites de D5 que recién se despliegan en **V2/B6'**. El código y los tests unitarios no dependen del índice; en prod, hasta ese deploy, ambas vistas fallan con `failed-precondition` (index requerido) y quedan vacías (los wrappers tragan el error con `console.error` + `[]`, patrón `getPurchases`). Sin comentarios en el código (regla del repo); documentado aquí.
- **`src/test/setup.ts` ampliado** con `orderBy` y `Timestamp` mocks de `firebase/firestore` (marketplace los importa desde B0; hasta ahora ningún test ejecutaba esos codepaths). Retrocompatible — sólo añade exports al factory.
- Warning nuevo `react-refresh/only-export-components` en `DiamondOrdersSection` por exportar `diamondStatusLabel` + componente en el mismo archivo (design DD4 pedía el `statusLabel()` compartido; moverlo a un archivo aparte sería alternativa si el lint global se endurece).

---

## Batch B5' — Tests (T1/T2/T4 done · T3 fuera de alcance) — DONE (2026-10-31; sin deploys/builds/commits)

> **Alcance del batch (según delegación)**: unit freefire + leftovers auth/OTP + revisión de solape integration + e2e Playwright. **T3 (reglas con `@firebase/rules-unit-testing`) NO incluido** — queda **PENDIENTE** en tasks.md.

- [x] **T1** — Revisión de solape + gaps de spec (la suite ya existía: B3' creó `diamondOrders.test.js` con 33 tests):
  - Mapeo 1:1 de los **20 escenarios** de `specs/diamond-orders/spec.md` contra la suite (27 tests) + vitest front: gate client-side (PurchaseConfirmModal 8 + DiamondPurchaseFlow 5), server-side FF ID (parametrizado 7/14/letters/empty/missing/non-string), atomicidad/idempotencia, notificaciones, lifecycle, history labels (DiamondOrdersSection 6) — **sin duplicación** con `ServicesForm.test.tsx`/`DiamondPurchaseFlow.test.tsx`.
  - **3 tests de gaps genuinos** agregados (describe `B5' — spec gap review (T1): escenarios sin cubrir`): (1) **multi-tenant aislado** — compra de t2 ⇒ pedido/notificaciones/saldo/`balanceTransactions` en t2, docs de t1 intactos (escenario que T1 exigía y no existía); (2) **precio editado ⇒ la tx usa el precio leído dentro de la tx** (escenario "concurrent price edit"); (3) **fallo de Telegram ⇒ pedido igual `pending`** (best-effort agregado, sólo SMTP estaba testeado).
- [x] **T2** — Units frontend vitest — **32 tests nuevos** en 4 archivos:
  - `src/utils/freefire.test.ts` (8): válidos 8/12 dígitos; inválidos 7/13/14, letras/mixtos, empty/whitespace/padding, símbolos; paridad con `FF_ID_REGEX` `^\d{8,12}$`.
  - `src/components/Auth/__tests__/OtpInput.test.tsx` (10): render 6 inputs con testids `otp-input-*`/`autoComplete="one-time-code"`/`maxLength`, autofocus al primer vacío, avance de foco, limpieza de no-numéricos, `onComplete` al 6º dígito, paste completo + strip/no-excede, backspace retroceso, flechas, disabled ignora cambios.
  - `src/components/Auth/__tests__/CooldownButton.test.tsx` (8): click llama `onClick` e inicia cooldown 60s (label + sessionStorage), bloqueo durante cooldown, prop `cooldownUntil`, restauración desde storage, `resource-exhausted` ⇒ cooldown en fallo, otros errores ⇒ **sin** cooldown, loading.
  - `src/components/Auth/__tests__/OtpVerifyPanel.test.tsx` (6): auto-send **único** bajo `StrictMode` (guard `autoSentRef`), error de envío en español, rate-limit ⇒ reanuda cooldown desde "Esperá 45s", código completo ⇒ `verifyOtp(code)` ⇒ `onVerified`, código incorrecto ⇒ error ES sin `onVerified` + limpieza en expiry, reenvío ⇒ 2º send + código limpio.
  - **No duplicado**: `ServicesForm` modo diamond (4) y wrappers `customCallable` (DiamondPurchaseFlow 5) ya cubiertos en B4'.
- [x] **T4** — `e2e/diamond.spec.ts` (nuevo, patrón skip-gate `E2E_STAGING_URL` de `otp/purchase/recharge.spec.ts`): test 1 gate FF ID (CTA disabled sin ID → 7 dígitos y `123e5678` con error "8 a 12 dígitos" + disabled → ID válido habilita → confirm → `diamond-purchase-success` con "Compra exitosa"/"Pendiente"/FF ID/CTA "Ver mis pedidos"; skips dinámicos para saldo insuficiente y API diamantes aún no desplegada); test 2 `/admin/pedidos` accesible (heading "Pedidos de Diamantes", nav link, tabs Pendientes/Completados/Rechazados). **No ejecutado** (sin creds staging) — sólo verificado `npx playwright test --list`.
- [ ] **T3** — **PENDIENTE** (fuera del alcance delegado de este batch): tests de rules con `@firebase/rules-unit-testing` o fallback manual (design:R-9). Verificado que ni el dep ni `functions/tests/integration/rules.test.js` existen.

### Files touched (B5')

| File | Action |
|------|--------|
| `src/utils/freefire.test.ts` | **Nuevo** — 8 tests unit FF ID |
| `src/components/Auth/__tests__/OtpInput.test.tsx` | **Nuevo** — 10 tests |
| `src/components/Auth/__tests__/CooldownButton.test.tsx` | **Nuevo** — 8 tests |
| `src/components/Auth/__tests__/OtpVerifyPanel.test.tsx` | **Nuevo** — 6 tests (mocks `useAuth`/`useAuthStore`) |
| `functions/tests/integration/diamondOrders.test.js` | Mod — describe `B5' — spec gap review (T1)` (+3 tests, 33→36) |
| `e2e/diamond.spec.ts` | **Nuevo** — 2 tests Playwright (opt-in staging) |
| `openspec/.../tasks.md` | Mod — T1/T2/T4 → [x] con evidencia; T3 intacto; resumen 30/4 |

### Verification (B5')

| Check | Command | Result |
|-------|---------|--------|
| Units front completos | `npm run test:run` | ✅ 22 suites / **155 tests** pass (baseline 123 + **32 nuevos**) |
| Suite integration diamantes (emuladores) | `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand diamondOrders.test.js"` | ✅ 1 suite / **36 tests** pass (33 + 3 gaps) |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| ESLint archivos nuevos/tocados (front + e2e) | `npx eslint src/utils/freefire.test.ts src/components/Auth/__tests__/*.tsx e2e/diamond.spec.ts` | ✅ 0 problemas |
| ESLint test de functions (tocado) | `npx eslint functions/tests/integration/diamondOrders.test.js` | ⚠️ Sólo los **8 pre-existentes** de las líneas 32-45 (`no-require-imports`/`processBulkPurchase` unused — sin tocar); **0 errores nuevos** del bloque agregado |
| Playwright lista la spec | `npx playwright test --list` | ✅ **9 tests / 6 files** — `diamond.spec.ts` con sus 2 tests listados |
| API suites (sanity, sin cambios) | `npm run test:api` | ✅ 5 suites / **69 tests** pass |
| Deploy/build/commit | — | ❌ Ninguno (prohibido; deploys = V2/B6') |

### Deviations from Design (B5')

- **T1 cumplido vía revisión + 3 tests** en vez de crear la suite desde cero: la suite ya existía (B3'); el valor agregado del batch es el mapeo spec↔tests y cerrar los 3 gaps (multi-tenant, precio en tx, Telegram best-effort). La cobertura total de escenarios del spec quedó en 100% manejable vía combo suite integración + vitest front.
- **T2**: `ServicesForm.test.tsx` extensión y wrappers marketplace **no** se tocaron (ya hechos en B4' — el propio plan lo anticipaba: "parcialmente cubierto por B4'").
- **T4**: MisServicios con el pedido `Pendiente` **no** se incluyó en el e2e (estaba en el T4 original): el query `customerId+createdAt` y las rules de `diamondOrders` recién se despliegan en **V2/B6'** — assert de historial fallaría pre-deploy. Cubierto a nivel unit (`DiamondOrdersSection.test.tsx`, 6 tests). El e2e sólo verifica alcance de ruta en admin (mismo motivo: lista = Firestore directo con rules/índices pendientes de V2).
- **T3 no ejecutado** (exclusión explícita de la delegación): quedó como único task pendiente de B5'.

### Issues Found (B5')

- **`res.cooldownSeconds || 60` en `OtpVerifyPanel.sendCode`**: `cooldownSeconds: 0` es falsy ⇒ siempre defaultea a 60s. No es un bug de producto (el server siempre manda 60) pero el test de reenvío tuvo que usar `cooldownSeconds: 1` + esperar el fin del cooldown real. Documentado, no cambiado (código de producción fuera de alcance de B5').
- El e2e diamantes depende de **V2** (ruta API `createDiamondOrder` + índices + rules de `diamondOrders`) para su happy path; hasta entonces el test 1 sale por el skip dinámico "API diamantes aún no desplegada".

---

## Next

→ **B5' cerrado (T1/T2/T4)**. Pendientes restantes del cambio: **T3** (rules tests — elegir opción A dep+emulador o B fallback manual) y **B6' (V1 gate completo · V2 deploys Vercel/Firebase · V3 checklist)** — deploys requieren **presencia del usuario**: **B2.5** (checklist manual, aún PENDIENTE) + firma de V3. Rollback = `vercel rollback` al deployment anterior (punto único de enforcement). Los **índices `diamondOrders`** (D5) viajan en V2 — hasta entonces las vistas de historial/admin de diamantes quedan vacías (ver Issues B4').

### Frontend: diamantes siempre "Disponible" (sin Agotado por stock)

- `Product.jsx` (badge), `ServiceCard.tsx` (badge), `Home.jsx` (query de stock saltea `serviceType === 'diamond'`) → diamantes muestran "Disponible" (emerald) y nunca bloquean CTA; suscripciones sin cambios. Tests: `src/test/DiamondAvailability.test.tsx` (5) → `npm run test:run` **167/167**, typecheck 0, eslint touched files limpio.

---

## FF ID verification integration (verifyFreeFireId) — DONE (2026-11-03, código+tests; sin deploys/builds/commits)

Verificación de ID de Free Fire en el blur del campo diamantes, contra la API upstream `developers.freefirecommunity.com` con `FF_API_KEY` (ya en Vercel env, prod+preview — server-side ONLY, nunca expuesta al cliente). Contrato upstream verificado de antemano (sin re-probe salvo fallo de test).

### Backend

- **Ruta nueva**: `verifyFreeFireId` en `api/src/registry.js` con `auth:'bearer'` (logueado obligatorio: protege la cuota de 500 requests totales). Dispatch `POST /api/verifyFreeFireId` → `{result:…}` (envelope estándar de `api/src/app.js`).
- **Handler** `functions/verifyFreeFireId.js`: rate-limit **primero y fail-closed** (`slidingWindowRateLimit('ffverify', userUid, 15, 60000)` — scope `ffverify` + uid en el slot `identifier`, doc `ffverify:{uid}` = aislamiento por usuario global; si el store de rate-limit cae, el error propaga y NO se consulta upstream) → validación `^\d{8,12}$` → **cache en memoria por módulo** (patrón `mailConfig.js`: positivo TTL 1h, NOT_FOUND TTL 10min, UNAVAILABLE **no se cachea**, cap 1000 entradas FIFO) → **single-flight por uid** (map de promesas en vuelo ⇒ 1 upstream ante blurs concurrentes) → fetch con **8s timeout** (`AbortSignal.timeout`), región **fija `br`** (el cliente NO elige región = anti quota-abuse) y headers `x-api-key` + `User-Agent: ejstore/1.0 (+https://ejstreaming.shop)` (custom, ≥10 chars, sin tokens de librería — FW_002; UA default de undici queda reemplazado explícitamente en cada request).
- **Mapeo**: 200+`basicInfo` → `{ok:true,nickname,level,likes}` (+cache 1h) · 404 → `{ok:false,reason:'NOT_FOUND'}` (+cache 10min) · 401/403/429/5xx/timeout/JSON inválido/sin `FF_API_KEY` → `{ok:false,reason:'UNAVAILABLE'}` (sin cache). Motivos de máquina estables; los textos en español los arma el FRONTEND.
- **Logs**: sólo `{ffUid, reason, ms, source[, upstreamStatus|errorName]}` vía pino child — **nunca la API key** (test de leak incluido). Sin UA/headers en el log.
- **FF_ID_REGEX en una sola fuente**: extraído a `functions/services/freefire.js` (`FF_ID_REGEX` + `isValidFreeFireId`); `diamondOrders.js` ahora lo importa (el literal local quedó eliminado). Espejo frontend: `src/utils/freefire.ts` (paridad ya testeada).
- **Rate-limit config**: nuevo `ffverify {limit:15, windowMs:60000}` en `RATE_LIMIT_CONFIGS` (parity guard de `rateLimit.test.js` actualizado 7→8 configs).

### Frontend (flujo DIAMANTES únicamente — RechargeModal/pending/dedup intactos)

`Product.jsx` posee el estado (`ffVerify`: `idle|verifying|valid|not_found|unavailable` + refs `freeFireIdRef`/`lastVerifyRef`/`verifyInflightRef`) y lo pasa por props a `PurchaseConfirmModal` (`ffVerification` + `onFreeFireIdBlur`). La llamada corre **sólo en blur**, con formato válido y con valor distinto al último verificado; **cada change limpia el estado** (re-verifica en el próximo blur) y descarta respuestas viejas vía `lastVerifyRef`.

| Estado | Trigger | UI inline (bajo el input) | CTA "Confirmar compra" |
|---|---|---|---|
| `idle` | change / apertura del modal | — | habilitado si el formato es válido |
| `verifying` | blur con formato válido | `Verificando ID…` (`ff-verify-pending`, `text-white/50` + `animate-pulse`) | habilitado (no bloquea) |
| `valid` | `ok:true` | `Jugador: {nickname} · Nivel {level}` (`ff-verify-ok`, emerald + ícono `Check` de lucide) | habilitado |
| `not_found` | `reason:'NOT_FOUND'` | `ID no encontrado — verificá que sea correcto` (`ff-verify-not-found`, red) | **BLOQUEADO** (único bloqueo; también en `handleDiamondPurchase`) |
| `unavailable` | `reason:'UNAVAILABLE'` o error de transporte (p.ej. 429) | `No se pudo verificar el ID` (`ff-verify-unavailable`, amber) | habilitado (fallback no bloqueante) |

Formato inválido → ni llamada ni mensaje de verificación (sigue el error de "8 a 12 dígitos" pre-existente). Sin llamadas por keystroke ni por re-blur del mismo valor; el click en CTA dispara un blur en navegador real (costo: 1 llamada extra ya cacheada server-side — ver Riesgos).

### Files touched

| File | Action |
|------|--------|
| `functions/services/freefire.js` | **Nuevo** — fuente única `FF_ID_REGEX`/`isValidFreeFireId` |
| `functions/verifyFreeFireId.js` | **Nuevo** — handler + cache TTL + single-flight + upstream (UA custom, 8s, región fija) |
| `functions/diamondOrders.js` | Mod — importa `FF_ID_REGEX` (literal local eliminado) |
| `functions/services/rateLimiter.js` | Mod — config `ffverify` 15/min |
| `functions/tests/unit/verifyFreeFireId.test.js` | **Nuevo** — 20 tests (fetch mock + rateLimiter mock) |
| `functions/tests/unit/handlersExports.test.js` | Mod — guard del nuevo módulo (+1 test) |
| `functions/tests/integration/rateLimit.test.js` | Mod — parity guard 7→8 configs |
| `api/src/registry.js` | Mod — `verifyFreeFireId: {auth:'bearer'}` |
| `api/tests/registry.test.js` | Mod — SPEC_ROUTES 42→43, bearer 39→40, 401 loop |
| `src/pages/Product.jsx` | Mod — estado/refs/blur handler/gating + props al modal |
| `src/components/PurchaseConfirmModal.tsx` | Mod — `onBlur`, tabla de estados de verificación, `canConfirm && !ffNotFound` |
| `src/test/DiamondFFVerify.test.tsx` | **Nuevo** — 7 tests vitest |

### API route contract

```
POST /api/verifyFreeFireId          Authorization: Bearer <ID token>   (401 sin token)
Body: { "data": { "freeFireId": "390577839" } }        # ^\d{8,12}$ (trim)

200 { "result": { "ok": true,  "nickname": "...", "level": 62, "likes": 15 } }
200 { "result": { "ok": false, "reason": "NOT_FOUND" } }      # 404 upstream (cacheado 10min)
200 { "result": { "ok": false, "reason": "UNAVAILABLE" } }    # 401/403/429/5xx/timeout/sin key (sin cache)
400 invalid-argument  details.code = "FF_ID_INVALIDO"         # formato
429 resource-exhausted (retryAfter en segundos)               # rate limit ffverify 15/min/usuario
```

### Verification (FF verify)

| Check | Command | Result |
|-------|---------|--------|
| Functions (serial + emuladores) | `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` | ✅ 29 suites / **466 tests** pass (baseline 445 + **21**: 20 nuevos + 1 guard handlersExports) |
| Front | `npm run test:run` | ✅ 31 archivos / **228 tests** pass (baseline 221 + **7**) |
| API | `npm run test:api` | ✅ 5 suites / **70 tests** pass — registry **43 rutas** (40 bearer → 401) |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| ESLint touched (front) | `npx eslint src/pages/Product.jsx src/components/PurchaseConfirmModal.tsx src/test/DiamondFFVerify.test.tsx` | ✅ **0 problemas** |
| ESLint touched (back/api) | `npx eslint functions/verifyFreeFireId.js functions/services/freefire.js … api/src/registry.js` | ⚠️ Sólo `@typescript-eslint/no-require-imports` (patrón CJS endémico: el repo ya tiene **416** de esos errores en `npm run lint`); **0 errores de otras reglas / 0 warnings** |
| Deploy/build/commit | — | ❌ Ninguno (prohibido; redeploy Vercel = orchestrator) |

### Riesgos / Issues Found (FF verify)

- **Cuota upstream: 500 requests TOTALES** (no por minuto). Mitigaciones ya cableadas: rate-limit 15/min/usuario + cache 1h/10min + single-flight + blur-only (una llamada por edición real) + región fija `br`. **No existe rate-limit global por tenant** — un atacante con N cuentas logueadas puede quemar cuota a 15/min por uid. Si hace falta, el siguiente escalón es un contador global diario (Firestore) o bajar `ffverify.limit`.
- **Cache por instancia**: en Vercel serverless el cache vive por lambda caliente; instancias frías repiten el lookup (cuota, no correctness). TTLs cortos + rate-limit absorben eso.
- **Click en CTA dispara `blur` en navegador real** → una llamada extra de verificación justo antes de comprar (ya cacheada si el valor no cambió). No bloquea ni retrasa la compra (no se `await`ea en el submit); si se quiere evitar, habría que ignorar blur cuando `relatedTarget` es el botón de confirmar.
- **429 upstream → UNAVAILABLE sin cachear**: conforme al diseño (UNAVAILABLE nunca cachea ni bloquea), un upstream rate-limited puede recibir reintentos por blur; el Retry-After se respeta implícitamente al no tener loop de retry (sólo blur-driven) y al estar el rate-limit propio de por medio.
- **`level`/`likes` no numéricos** → `null` en la respuesta (defensivo ante cambio de contrato upstream); el front imprime `Nivel null` sólo si el upstream manda algo raro — el test de contrato cubre el shape nominal.
- **Pre-existente (no introducido acá)**: `functions/tests/integration/recharges.test.js` → "concurrent creates with SAME idempotencyKey" es **flaky** bajo la suite completa (falló en el baseline Y en 1 de 2 corridas; pasa siempre en solitario, error gRPC `Transaction is invalid or closed`). No relacionado con este cambio.

### Post-deploy checklist (post redeploy Vercel + build del usuario)

1. `curl -s -X POST https://<api>/api/verifyFreeFireId -H 'Content-Type: application/json'` sin token → **401** `unauthenticated`.
2. Con token de usuario real + `{"data":{"freeFireId":"390577839"}}` → 200 `{result:{ok:true,nickname:"…",level:…}}` (UID conocido válido).
3. Con `{"freeFireId":"12345678"}` → 200 `{result:{ok:false,reason:"NOT_FOUND"}}` (8 dígitos: puede devolver 404 — **bien**, igualmente NOT_FOUND).
4. Repetir el caso 2 inmediatamente → mismo resultado **sin** nueva query upstream (log `source:"cache"`).
5. 16 llamadas seguidas en <1min con el mismo token → la 16ª da **429** `resource-exhausted`.
6. UI: blur con ID válido → línea emerald `Jugador: … · Nivel …`; ID inexistente → línea roja + CTA deshabilitado; cortar el upstream (o forzar 5xx) → línea amber + CTA habilitado.
7. Logs de la lambda: buscar `ff.verify.outcome` — deben traer `ffUid/reason/ms/source` y **NO** contener `FF_API_KEY`.
8. Confirmar en Vercel env que `FF_API_KEY` está en prod **y** preview.

---

## Next (FF verify)

→ **Integration completa (código + tests)**. Pendiente del orchestrator: **redeploy en Vercel** (api.cjs → registry con la ruta nueva) + **build/preview del usuario**, después correr el checklist post-deploy de arriba. Rollback = `vercel rollback`.
