# Proposal: migracion-functions-vercel

- **Change**: `migracion-functions-vercel`
- **Phase**: `sdd-propose`
- **Backend**: `openspec`
- **Depends on**: `explore.md` (misma carpeta) + contexto del cambio pausado `compra-diamantes-freefire` (proposal.md + tasks.md)

---

## 1. Intent (Executive Summary)

El billing del proyecto Firebase `ejstore-web` está **muerto e irrecuperable** (`billingEnabled:false`, todas las billing accounts cerradas — verificado en sesión). Cloud Functions responde 503 desde ~13 oct: **todo compute de functions está caído**. Firestore/Auth/Hosting funcionan en free tier y **se quedan en Firebase**.

La solución: migrar el compute a **Vercel Hobby** (free, non-commercial aceptado por ahora — misma postura que StreamControl del usuario). Se migra SOLO compute: 35 callables `https.onCall`, 1 HTTP (`telegramWebhook`) y 4 triggers (3 Firestore + 1 Auth). Sin datos que migrar: Firestore y Auth siguen siendo la base viva.

Reuso agresivo (**Opción A**): Express envelope idéntico al wire protocol de `httpsCallable` (`{data}→{result}`), shim de `HttpsError`, context builder y registry — patrón **100% probado en prod** en `/Users/esteban/streamcontrol`. ~95% de `functions/` es portable sin reescritura, **incluido el trabajo pausado de compra-diamantes** (B0-B2: `otp.js`, `authVerification.js`, config `otp` del rateLimiter, `sendEmail {ok,error}`) — que se porta **en este cambio** para no retrabajar (R8).

---

## 2. Scope

### In Scope

1. **API skeleton en el mismo repo**: `api/` (Express + registry + envelope + CORS allowlist + verifyBearer con firebase-admin) + `vercel.json` (rutas `/api/(.*)`), patrón structural de streamcontrol (`api/src/registry.ts`, middleware, rateLimit).
2. **Port de los 35 callables** (inventario completo en explore.md §1) por dominio: auth, accounts, admin, email-imap, email, otp, purchases, recharges, roulette, telegram, tenants.
3. **Port del HTTP `telegramWebhook`** como ruta raw (`POST /api/telegramWebhook`) con HMAC `x-telegram-bot-api-secret-token` + replay-cache (Firestore, ya sin Redis).
4. **Port del trabajo pausado de compra-diamantes (B0-B2)**: `functions/otp.js` (`sendOtpVerification` / `verifyOtpCode`), `functions/services/authVerification.js` (`requireVerifiedClient`), config `otp` en el rate limiter, `sendEmail` con `{ok,error}` — nacen ya apuntando al backend Vercel.
5. **Reemplazo de los 4 triggers** con el patrón "client calls the endpoint after the write" (precedente StreamControl `onNuevoUsuario`/`onNotificacionEmail`):
   - T1 `onUserCreated` → `POST /api/onUsuarioCreado` (upsert `users/{uid}`, fire-and-forget desde `register()`).
   - T2 `onNewRecharge` → notificación movida **dentro** de `createRechargeRequest` + `POST /api/onNuevaRecarga` para el path cliente-directo (`firestore.ts:441`).
   - T3 `onTicketCreated` → `POST /api/onTicketCreated` (server relee el doc por id, notifica).
   - T4 `onTicketUpdated` → `POST /api/onTicketUpdated` con `{ticketId}` (telegram reseller + admin + email; idempotencia vía flag `notifiedAt`).
6. **Backend de rate-limit e idempotencia = Firestore** (decisión resuelta; sin vendor nuevo; patrón streamcontrol `rateLimit.ts`). **Fix obligatorio en el port**: el rateLimiter actual falla-open si el backend cae — en los caminos OTP/dinero debe pasar a **fail-closed** (R6).
7. **Frontend adapter**: `src/services/apiClient.ts` con `customCallable(name, data)` que replica el wire protocol (Bearer `getIdToken()`, parse `{result}`) + swap de los 31 call-sites en 8 archivos (`marketplace.ts` ×19, `Recharges.tsx`, `useRoulette.ts`, `RechargeModal.tsx`, `auth.ts` OTP, `BatchImportModal.tsx`, `Clientes.tsx`, `VerCuenta.tsx` público).
8. **Plan de env/secrets para Vercel**: `FIREBASE_SERVICE_ACCOUNT` (SA mínima: Firestore + Auth Admin + `secretmanager.secretAccessor`), **`GOOGLE_CLOUD_PROJECT=ejstore-web`** (fix del bug latente `secretManager.js:21` — default incorrecto `ejstore-multi-tenant`; Functions lo inyectaba, Vercel NO → secrets no resuelven), `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` como env vars, `ALLOWED_ORIGINS`/`APP_URL`, `VITE_API_URL` en el frontend. SMTP/IMAP por tenant se siguen leyendo de GCP Secret Manager con la SA (cero migración de datos).
9. **Local dev**: `vercel dev` + emuladores Firestore/Auth (`FIRESTORE_EMULATOR_HOST`/`FIREBASE_AUTH_EMULATOR_HOST`), adapter de secrets con rama env-first/env-fallback para local.
10. **Plan de cutover**: deploy → smoke → `setWebhook` de Telegram a la URL nueva → **`firebase functions:delete` de todas las funciones muertas — paso que requiere EXPLÍCITA confirmación del usuario en ese momento** (anti-zombie R7; funciona con billing off).

**Callables sin frontend callers (7)** — decisión: **port si es trivial, con nota**:
- Portar (uso manual por consola / bajo costo): `sendTestTelegram`, `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess`, `getUserRole` (export interno).
- Descartar: `migrateCustomersTenantId` (one-off ya migrado; si se necesita, correr ANTES del cutover con functions aún — pero están muertas, así que se descarta salvo petición explícita).

### Out of Scope

- **Firestore / Auth / Hosting / rules / índices** siguen en Firebase free tier — no se tocan salvo lo mínimo (nada de data migration).
- **Sin migración de datos**: secrets SMTP/IMAP en GCP Secret Manager y docs `tenants/{t}/secrets` en Firestore se leen desde Vercel tal cual.
- **Workstreams B3+ de compra-diamantes-freefire** (migración day-one, enforcement wiring B4, diamantes B5) siguen **pausados** y se **reanudan sobre el API ya portado** — este cambio los deja en condiciones de arrancar.
- **Workload Identity Federation** (futura mejora de seguridad de la SA key; no soportada cómoda en Hobby, no bloquea).
- **Unificación del front a Vercel Hosting** (sigue en Firebase Hosting; sólo se apunta `VITE_API_URL` al API).
- Reescritura en TypeScript desde cero, un function-file por callable, y cualquier feature nueva.

---

## 3. Approach (elegido) + Alternativas

### Elegido: Opción A — Express en el mismo repo, envelope compatible con `httpsCallable`

Nuevo `api/` con app Express + registry `{fn → {auth, handler}}` + envelope `{data}→{result}`. Capa adapter delgada sobre `functions/`:

1. Shim local de `functions.https.HttpsError` (mismo shape `code/message`) → **cero cambios** en los 35 handlers por el manejo de errores.
2. Builder de `context = {auth: {uid, token: decoded}}` desde `verifyBearer` (firebase-admin `verifyIdToken`, mismo proyecto `ejstore-web`).
3. Shims de `config.js`: `admin.initializeApp({credential: cert(env)})`; pools IMAP/SMTP y `secretManager` portados **tal cual**; `monitoring` → no-op (`SKIP_GCP_MONITORING`).
4. Refactor mínimo por módulo: extraer el body del `onCall` a `handler(data, context)` exportado + registro en el registry.
5. Reemplazo de backends Redis: rateLimiter e idempotencyService **mantienen su API pública**, con backend Firestore (sliding-window y SETNX-doc transaccional, patrón streamcontrol) y **fail-closed** en OTP/money.

Por qué: reusa ~95% del código (incl. el cambio pausado), precedente 100% probado en prod con el mismo stack del usuario, envelope idéntico al wire de `httpsCallable` ⇒ cambio frontend mínimo, y el webhook HTTP es una ruta raw más.

### Alternativas descartadas (condensadas de explore.md §8)

| Opción | Por qué se descarta |
|---|---|
| **B — Un Vercel function por callable** (`api/processPurchase.ts` × 35) | 35× boilerplate de auth/CORS/envelope; sin hogar natural para webhook raw y rate-limit global; peor resultado, esfuerzo Medio-Alto. |
| **C — Reescribir en TS desde cero** | Viola "no rewrite"; semanas de trabajo; riesgo de regresión en compras/saldo con cero beneficio para un proyecto test. |
| **Upstash free** para rate-limit/idempotencia | Diff de código mínimo, pero vendor nuevo y límite justito (10k cmds/día). Firestore: sin vendor, precedente del usuario en prod, y resuelve el fail-closed del OTP. **Se eligió Firestore.** |

---

## 4. Affected Areas

| Área | Impacto | Descripción |
|------|---------|-------------|
| `api/` (nuevo) | Nuevo | Express app, registry, envelope, verifyBearer, CORS, HttpsError shim, context builder, rutas: `POST /api/:fn`, `POST /api/telegramWebhook`, `POST /api/on{UsuarioCreado,NuevaRecarga,TicketCreated,TicketUpdated}` |
| `vercel.json` (nuevo) | Nuevo | Build `api/`, routes `/api/(.*)`, nodejs22.x |
| `functions/` (adaptado) | Modificado | Handlers exportados como `handler(data, context)`; otp.js + authVerification.js portados; rateLimiter/idempotency con backend Firestore + fail-closed; monitoring no-op; secretManager con `GOOGLE_CLOUD_PROJECT` correcto |
| `src/services/apiClient.ts` (nuevo) | Nuevo | `customCallable(name, data)` — replica el wire protocol |
| `src/services/marketplace.ts` + 7 archivos | Modificado | Swap de 31 call-sites `httpsCallable` → `customCallable`; llamadas post-write a los 4 endpoints de triggers |
| `src/services/firestore.ts` | Modificado | Tras `addDoc` de recharges (L441): `POST /api/onNuevaRecarga` |
| Env/Vercel config | Nuevo | `FIREBASE_SERVICE_ACCOUNT`, `GOOGLE_CLOUD_PROJECT=ejstore-web`, `TELEGRAM_BOT_*`, `ALLOWED_ORIGINS`, `VITE_API_URL` |
| `functions/` legacy (Firebase) | **Removido en cutover** | `firebase functions:delete` de todas las exports — **sólo con confirmación explícita del usuario** |
| `openspec/changes/compra-diamantes-freefire/tasks.md` | Modificado (follow-up) | Ajustar criterios B1.3/B4 que asumen `firebase functions:list` → ahora Vercel |

---

## 5. Workstreams / Preview de Tasks

Orden: skeleton → callables por dominio → triggers → frontend → secrets → local dev → cutover → tests (tests corren en paralelo desde WS2).

1. **WS1 — API skeleton + adapter**: `vercel.json`, Express app, registry, envelope, verifyBearer (firebase-admin + emulador), HttpsError shim, context builder, CORS allowlist (Hosting origins + localhost dev), health endpoint. Adapter de secrets (env-first/env-fallback) y `admin.initializeApp` con cert desde env.
2. **WS2 — Port de callables por dominio**: auth → accounts → admin → purchases (idempotencia + monitoring no-op) → recharges → roulette → email/email-imap (pools IMAP/SMTP + Secret Manager) → telegram → tenants → **otp + authVerification (port del cambio pausado)**. Fix del rateLimiter a fail-closed en configs `otp` y money-paths.
3. **WS3 — Reemplazo de triggers (4)**: endpoints `onUsuarioCreado`, `onNuevaRecarga` (notificación movida al callable + endpoint para path cliente), `onTicketCreated`, `onTicketUpdated` (idempotencia `notifiedAt`).
4. **WS4 — Frontend adapter**: `apiClient.ts` + swap de 31 call-sites en 8 archivos; `getPublicAccount` con `auth:'none'`; eliminar `getFunctions(app,'us-central1')`; llamadas post-write desde register/recharges/tickets.
5. **WS5 — Secrets/env**: SA dedicada mínima + key, env vars en Vercel, **`GOOGLE_CLOUD_PROJECT=ejstore-web`** (bug `secretManager.js:21`), allowlist de orígenes, `VITE_API_URL`.
6. **WS6 — Local dev**: `vercel dev` + emuladores Firestore/Auth, fallback env de secrets, doc del flujo (incl. ngrok/cloudflared para webhook si se quiere probar).
7. **WS7 — Cutover**: deploy Vercel → smoke (login, compra, recarga, OTP, telegram vinculado) → `setWebhook` a `https://<api>/api/telegramWebhook` con secret token → **confirmación explícita del usuario** → `firebase functions:delete <todas>` (anti-zombi).
8. **WS8 — Tests**: unit de handlers puros (reapuntar `functions/tests/` al adapter o handlers puros), integration con emuladores (compra, recarga, OTP), smoke E2E del front contra el API Vercel, tests de los 4 endpoints post-write.

---

## 6. Risks & Mitigations (top 8, de explore.md §7)

| # | Riesgo | Sev. | Mitigación |
|---|---|---|---|
| R1 | **SA key como env var plana** en Vercel (robo = acceso total al proyecto) | Alta | SA dedicada de mínimos privilegios (Firestore + Auth Admin + secretAccessor), key rotable en IAM, Vercel encripta env en reposo; aceptado para proyecto test. WIF = mejora futura, no bloquea. |
| R7 | **Triggers zombi**: si se restaura billing, los triggers viejos reviven y duplican notificaciones junto a los endpoints nuevos | Alta | `firebase functions:delete` de todas las funciones como paso de cutover — **con confirmación explícita del usuario**; funciona con billing off. |
| R6 | **OTP sin rate-limit / idempotencia rota** si el backend falla (rateLimiter actual es fail-open; idempotencia lanza) | Alta | Backend Firestore elegido (sin Redis que se caiga); el port **cambia a fail-closed** los configs `otp` y money-paths — fix obligatorio, con tests. |
| R4 | **Región**: Vercel sin SA; Firestore puede estar en `nam5` o `southamerica-east1` (API check falló: token 403) | Media | Vercel default (iad1/us-east); **confirmar ubicación de Firestore en consola durante el checklist de cutover** y ajustar sólo si está claramente mal (~100-150ms extra por hop aceptados en test). |
| — | **Double-write paths cliente-directo** (recharges `firestore.ts:441`, tickets `marketplace.ts:335/378`) no pasan por callables — los triggers los cubrían | Media | Los 4 reemplazos post-write cubren el 100% de los paths existentes; `onTicketUpdated` con idempotencia `notifiedAt`; cleanup futuro: unificar recharges por callable. |
| R5 | **Límites Hobby**: 300s max, 100 deploys/día, no-commercial | Media | Cubre los `timeoutSeconds:300` y 1GB de purchases; `migrateCustomersTenantId` descartado; postura no-commercial revisada al pasar a commercial (misma que StreamControl). |
| R9 | **Webhook Telegram apunta a la CF muerta** (ya roto); URL cambia con el cutover | Media | Cutover: `setWebhook?url=https://<api>/api/telegramWebhook` + secret token + prueba de flujo vinculado. |
| R8 | **Interacción con compra-diamantes pausado**: tasks B1.3/B4 asumen `firebase functions:list`; B4 toca purchases.js/recharges.js portados | Media | Port de otp.js + authVerification.js + config `otp` **en este cambio** (listos, sólo adapter); task de ajuste de criterios en compra-diamantes como follow-up no bloqueante. |

*(R2 CORS, R3 verifyIdToken mismo proyecto, R10 monitoring stub, R11 pools en serverless, R12 cold start — cubiertos en explore §7 y reflejados en WS1/WS2/WS5.)*

---

## 7. Rollback Plan

- **Fase pre-cutover**: `functions/` legacy intacto y exportado; el front nuevo (`VITE_API_URL`) es un feature-flag de env → revert del deploy del front restaura el comportamiento previo (aunque functions están muertas por el billing, no hay "estado bueno" al que volver hasta el cutover).
- **Cutover**: el orden es deploy Vercel → smoke → setWebhook → delete de functions. El **delete es el único paso irreversible** y por eso exige confirmación explícita; hasta ese momento nada se destruye.
- **Post-cutover con bug**: revert del front al adapter viejo no ayuda (functions siguen muertas); mitigación real = fix-forward en `api/` (rollback barato: redeploy de Vercel, 100 deploys/día alcanzan).

---

## 8. Dependencies

- **SA key de `ejstore-web`** con Firestore, Auth Admin y `secretmanager.secretAccessor` (creación/rotación manual en IAM Console).
- **Proyecto Vercel** + deploy inicial (cuenta personal, Hobby).
- **Firebase CLI** para el `functions:delete` del cutover (funciona con billing off).
- **StreamControl** como referencia estructural (`/Users/esteban/streamcontrol`) — sólo patrones, sin copiar config de proyecto.
- **Trabajo pausado compra-diamantes B0-B2** ya en el repo local (`functions/otp.js`, `authVerification.js`, config `otp`, `sendEmail {ok,error}`) — es input, no se reimplementa.
- Habilitar `VITE_API_URL` y redeploy del Hosting del front apuntando al API.

---

## 9. Acceptance Criteria ("done")

- [ ] Todos los endpoints responden con el **mismo envelope** que `httpsCallable`: `POST /api/{fn}` body `{data}` → `{result}`; errores con `HttpsError`-shape (`code`/`message`) mapeados al error del cliente.
- [ ] Auth vía `Authorization: Bearer <idToken>` verificada con firebase-admin (`verifyIdToken`, proyecto `ejstore-web`); `getPublicAccount` responde sin token; CORS allowlist exacta (Hosting origins + localhost).
- [ ] **Smoke green**: login + `getUserRole`, compra (`processPurchase`), recarga (`createRechargeRequest`/`processRecharge`/`checkRechargePayment`), **OTP** (`sendOtpVerification`/`verifyOtpCode`) contra el API Vercel.
- [ ] Rate-limit e idempotencia operan con backend **Firestore**; configs `otp`/money **fail-closed** (test: backend inaccesible → request rechazado, no pasa sin límite).
- [ ] Frontend funciona contra el API Vercel: los 31 call-sites usan `customCallable`; cero `httpsCallable` en `src/` (grep).
- [ ] Los 4 triggers reemplazados: registro crea `users/{uid}`; recarga (callable y path cliente) notifica Telegram; ticket creado notifica; ticket resuelto dispara telegram+email **sin duplicados** (idempotencia).
- [ ] `telegramWebhook` registrado con `setWebhook` a la URL Vercel; flujo de vinculado probado.
- [ ] Secrets resuelven desde Vercel (`GOOGLE_CLOUD_PROJECT=ejstore-web`): SMTP/IMAP por tenant funcionan (send test email OK).
- [ ] `firebase functions:delete` ejecutado **tras confirmación explícita del usuario**; `firebase functions:list` vacío (anti-zombi).
- [ ] Lint/typecheck/tests del repo en verde.

---

## 10. Open Questions

**Ninguna bloqueante (0).** Decisiones ya incorporadas de la exploración:
- Región Vercel = default (iad1/us-east); ubicación de Firestore se **confirma en consola durante el checklist de cutover** (el check por API falló con token 403) y se ajusta sólo si está claramente mal.
- Rate-limit + idempotencia = **Firestore** (sin vendor nuevo; fail-closed para OTP/money — fix del fail-open actual).
- `firebase functions:delete` = paso de cutover que exige **confirmación explícita del usuario** en ese momento.
- Los 7 callables sin frontend callers: port si es trivial (con nota), excepto `migrateCustomersTenantId` (descartado).

---

## 11. Next

→ `sdd-spec` (requirements + scenarios: envelope/adapter, callables, triggers post-write, OTP fail-closed, cutover) → `sdd-design` → `sdd-tasks`.
