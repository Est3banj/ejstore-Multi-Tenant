# Exploration: migracion-functions-vercel

- **Change**: `migracion-functions-vercel`
- **Phase**: `sdd-explore`
- **Backend**: `openspec` (engram no disponible)
- **Date**: 2026-10-28

## Contexto verificado

- Firebase `ejstore-web` (`.firebaserc`): billing deshabilitado → Cloud Functions 503 desde ~13 oct. Firestore/Auth/Hosting gratis OK → **se quedan en Firebase**.
- Se migra SOLO compute a **Vercel Hobby** (free). Usuario ya corre StreamControl en Vercel con éxito.
- Cambio pausado `compra-diamantes-freefire`: B0-B2 locales (`functions/otp.js`, `authVerification.js`, config `otp` en rateLimiter, `sendEmail {ok,error}`, UI OTP). Sus callables deben nacer/portarse a Vercel.
- Referencia estructural: `/Users/esteban/streamcontrol` — Express TS en `api/`, envelope callable `POST /api/:fn` `{data}→{result}`, `verifyBearer` con firebase-admin, CORS allowlist, rate-limit **Firestore** (sin Redis), ruta raw para telegramWebhook, `onNuevoUsuario`/`onNotificacionEmail` como endpoints post-write que reemplazan triggers.

## 1. Inventario real de functions/

### Superficie total

| Tipo | Cantidad | Notas |
|---|---|---|
| `https.onCall` callables | **35** | todos API v1 (`functions.runWith().https.onCall`) |
| `https.onRequest` HTTP | **1** | `telegramWebhook` (telegram.js:104) — NO estaba en el conteo del brief |
| Firestore triggers | **3** | recharges onCreate, admin tickets onCreate/onUpdate |
| Auth trigger | **1** | tenants.js `onUserCreated` |
| Scheduled/pubsub | **0** | verificado: cero `pubsub.schedule` |
| Storage triggers | **0** | sólo `storage.rules` en firebase.json |
| Dataconnect | **0** | no existe |
| Misc | `registerMetricDescriptors` | `@google-cloud/monitoring`, invocable manual; descartar en Vercel |

Región: `setGlobalOptions({region:'southamerica-east1'})` (index.js:8) es **inefectivo** — todos los módulos usan API v1 (`require('firebase-functions')`), que ignora `setGlobalOptions` (es de v2). Los callables desplegados corren en **us-central1**, consistente con el cliente (`src/services/firebase.ts:23` → `getFunctions(app, 'us-central1')`). Al portar a Vercel la región la elige Vercel (ver §7).

### Tabla de callables (35)

Leyenda port = portabilidad directa al adapter Express. Auth: L = requiere ID token; SA = superadmin (claims); AD = admin/superadmin (claims o getUserRole); RS = reseller; N = pública (sin token). "Secr" = GCP Secret Manager (`imap-{t}`, `smtp-{t}`, `telegram-bot-*`).

| # | Callable (export) | Archivo:línea | Auth | Firestore | Side effects | Secr | Port |
|---|---|---|---|---|---|---|---|
| 1 | `getUserRole` | auth.js:20 | L | — (Auth API getUser) | — | — | directo (¿interno solamente?) |
| 2 | `getPublicAccount` | accounts.js:4 | N (token link) | public_links read/update | genera código fake, templates email inline | — | directo |
| 3 | `createAccountWithProfiles` | accounts.js:150 | AD | accounts/profiles/services | — | — | directo |
| 4 | `updateTicketCredentials` | accounts.js:241 | AD | purchases/tickets | email | — | directo |
| 5 | `adminUpdateTicket` | accounts.js:340 | AD | tickets update | — | — | directo |
| 6 | `loadCustomerBalance` | admin.js:6 | AD | customers read | — | — | directo |
| 7 | `createReseller` | admin.js:64 | SA/AD | resellers | Auth createUser + claims | — | directo |
| 8 | `adminDeleteResellerByEmail` | admin.js:130 | SA/AD | resellers | Auth deleteUser | — | directo |
| 9 | `loadResellerBalance` | admin.js:156 | AD | customers/balanceTransactions | — | — | directo |
| 10 | `extraerCodigo` | email-imap.js:109 | L | purchases read | **IMAP pool** (300s) | imap-{t} | adapter IMAP + SecretMgr |
| 11 | `saveEmailConfig` | email-imap.js:240 | AD | tenants/{t}/secrets mirror | **setSecret imap-{t}** | write | adapter SecretMgr |
| 12 | `getEmailConfig` | email-imap.js:274 | AD | secrets read | — | read | adapter SecretMgr |
| 13 | `testEmailConnection` | email-imap.js:311 | AD | — | IMAP connect test | imap-{t} | adapter IMAP |
| 14 | `checkEmailStatus` | email-imap.js:353 | AD | secrets read | — | read | adapter SecretMgr |
| 15 | `getSmtpConfig` | email.js:270 | AD | — | lee Secret Manager | smtp-{t} | adapter SecretMgr |
| 16 | `saveSmtpConfig` | email.js:279 | AD | tenants/{t}/secrets/smtp **mirror** | setSecret smtp-{t} | write | adapter SecretMgr |
| 17 | `sendTestEmail` | email.js:295 | AD | — | SMTP send | smtp-{t} | adapter SMTP |
| 18 | `sendOtpVerification` | otp.js:38 | L | otpVerifications, customers | rate-limit Redis, SMTP email | smtp-{t} | adapter RL + SMTP (del cambio pausado) |
| 19 | `verifyOtpCode` | otp.js:98 | L | otpVerifications, customers | Auth updateUser (emailVerified) | — | directo |
| 20 | `processPurchase` | purchases.js:6 | L | transaccional (services/customers/purchases/balance) | **idempotencia Redis**, monitoring GCP, email+telegram, public_links | smtp-{t} | adapter Idem + no-op monitoring |
| 21 | `processBulkPurchase` | purchases.js:75 | RS | idem + resellers | idem | idem | igual que #20 |
| 22 | `createRechargeRequest` | recharges.js:100 | L | recharges add | — (el trigger notificaba) | — | directo |
| 23 | `processRecharge` | recharges.js:190 | AD | recharges/customers | email + telegram | smtp-{t} | directo |
| 24 | `checkRechargePayment` | recharges.js:294 | L | recharges/customers, **tenants/{t}/secrets/emailConfigPayments (Firestore)** | **IMAP search** auto-approve | imap-{t} | adapter IMAP |
| 25 | `getRechargeHistory` | recharges.js:412 | L | recharges query | — | — | directo |
| 26 | `notifyPrizeWon` | roulette.js:56 | L | spinTransactions/customers | telegram + email | smtp-{t} | directo |
| 27 | `processSpin` | roulette.js:141 | L | spinTransactions transaccional | — | — | directo |
| 28 | `generateTelegramToken` | telegram.js:60 | L (role) | telegram_tokens | — | bot token | directo |
| 29 | `checkTelegramStatus` | telegram.js:233 | L (role) | tenants/{t}/secrets/telegram, resellers | — | — | directo |
| 30 | `sendTestTelegram` | telegram.js:257 | L (role) | — | telegram API | bot token | directo (**sin callers frontend**) |
| 31 | `createSuperadminBootstrap` | tenants.js:3 | L | users | Auth setCustomUserClaims | — | directo (**sin callers frontend**) |
| 32 | `setTenantClaims` | tenants.js:37 | SA | users | Auth claims | — | directo (**sin callers frontend**) |
| 33 | `createTenant` | tenants.js:73 | SA | tenants add | — | — | directo (**sin callers frontend**) |
| 34 | `verifyTenantAccess` | tenants.js:128 | L | — (sólo claims) | — | — | directo (**sin callers frontend**) |
| 35 | `migrateCustomersTenantId` | tenants.js:143 | SA | customers batch update | one-off (300s) | — | descartable (ya migrado) |

### HTTP function

| Ruta | Auth | Notas |
|---|---|---|
| `telegramWebhook` (telegram.js:104) | HMAC `x-telegram-bot-api-secret-token` vs bot token; replay-cache Redis (`telegram:webhook:replay:{update_id}`, 24h) | escribe `tenants/{t}/secrets/telegram` (Firestore, deny-all) o `resellers.telegramChatId`. **Hay que re-registrar `setWebhook`** a la URL de Vercel al cortar. |

### Hallazgos de secrets (corrige el brief)

- **SMTP/IMAP runtime**: viven en **GCP Secret Manager** (`smtp-{tenantId}`, `imap-{tenantId}`) — `email.js:6-15`, `connectionPool.js:152-160`. Secret Manager es una API externa que funciona desde Vercel con la service account.
- **Firestore `tenants/{id}/secrets/`** (deny-all, rules:50) guarda: `smtp` (mirror escrito por `saveSmtpConfig`, NO leído por runtime), `telegram` (`adminChatId`, leído por sendTelegramAdminNotification/status), `emailConfigPayments` (leído por `checkRechargePayment`:338).
- `secretManager.js:21`: `PROJECT_ID` default es **`ejstore-multi-tenant`** — en Functions el runtime inyecta `GOOGLE_CLOUD_PROJECT`; en Vercel NO → **hay que setear `GOOGLE_CLOUD_PROJECT=ejstore-web` o los secrets no se resuelven** (bug silencioso latente).
- Bot token: Secret Manager `telegram-bot-token`/`telegram-bot-username` (config.js:85-92). `functions/.env` tiene un fallback con token real que config.js **no lee** (vestigial).
- Redis: `REDIS_URL` (connectionPool.js:11, idempotencyService.js:6), default `redis://localhost:6379`. ¿Qué backend hay hoy en prod? No verificable desde el repo; da igual — en Vercel no hay Redis (ver §7 riesgos).

### Servicios compartidos (functions/services/) — destino en Vercel

| Servicio | Backend | Destino |
|---|---|---|
| rateLimiter.js | ioredis sliding-window (falla-open si Redis cae) | reemplazar backend (Upstash o Firestore) manteniendo API |
| idempotencyService.js | ioredis SETNX-style, TTL 24h | reemplazar backend (Firestore doc transaccional) |
| connectionPool.js | imapPool (5/tcp tenant), smtpPool (nodemailer), redis compartido | port directo; health-check `setInterval` inútil en serverless pero inofensivo; pools se calientan por invocación |
| secretManager.js | @google-cloud/secret-manager | **port tal cual** con SA key + `secretmanager.secretAccessor` |
| monitoring.js | @google-cloud/monitoring | **no-op en Vercel** (purchaseService.js:14 lo importa; envolver/stub) |
| authVerification.js | claims (`email_verified`, EXEMPT_ROLES) | port tal cual (contexto {auth:{token}}) — cambio pausado |
| purchaseService / inventoryService | Firestore transaccional | port directo |
| notificationService | telegram helpers | port directo |
| errorCodes, logger(pino), correlationId, crypto | pino, node crypto | port directo |

Deps functions/package.json: node 22 (compatible Vercel nodejs22.x), firebase-admin 12, axios, imapflow, nodemailer, ioredis, pino, @google-cloud/{secret-manager,monitoring}. `firebase-functions` sólo se necesita si mantenemos el entry Firebase (opción: sacarlo tras corte).

## 2. Deep-dive de los 4 triggers

### T1. `onUserCreated` (tenants.js:115, auth.user().onCreate)
- **Qué hace**: al crearse un usuario Auth, escribe `users/{uid} = {email, tenantId:null, role:null}`.
- **Quién lo dispara**: registro de clientes desde el frontend (`src/services/auth.ts:85` `createUserWithEmailAndPassword` + `setDoc customers/{uid}`). Los docs `users/` de admins se escriben aparte desde el cliente (`auth.ts:287 createUserRecord`) y por callables (`setTenantClaims`, `createSuperadminBootstrap`).
- **Impacto si desaparece**: `users/{uid}` de clientes queda sin doc placeholder. `getUserRole` NO lee `users/` (lee customClaims), las rules usan claims. Es cosmético/auditable, no estructural.
- **Reemplazo propuesto — client bootstrap** (precedente StreamControl `onNuevoUsuario`, registry.ts:61): tras `register()` exitoso, el cliente llama `POST /api/onUsuarioCreado` (bearer) que hace upsert de `users/{uid}`. Fire-and-forget.
  - Pros: 20 líneas, reusa el patrón ya probado en prod; sin cron.
  - Contras: si el cliente muere antes de la llamada, falta el doc placeholder (tolerable: no rompe ningún flujo server-side).
  - Alternativa descartada: lazy-create dentro de la primera llamada autenticada (esconde el create en un lado no obvio, acopla todos los handlers).

### T2. `onNewRecharge` (recharges.js:159, firestore onCreate `recharges/{id}`)
- **Qué hace**: notifica Telegram admin "Nueva Recarga Solicitada" (lookup customer → tenantId).
- **Quién escribe el doc**: **dos caminos** — (a) callable `createRechargeRequest` (recharges.js:143) y (b) **cliente directo** `addDoc(collection(db,'recharges'))` en `src/services/firestore.ts:441` (rules permiten `create: auth`). El trigger cubre ambos.
- **Reemplazo propuesto — mover la notificación dentro del callable + endpoint post-write para el path cliente**:
  1. `createRechargeRequest` pasa a enviar el Telegram él mismo (era un `await` suelto, fire-and-forget).
  2. El frontend que hace addDoc directo llama después `POST /api/onNuevaRecarga` (bearer, upsert idempotente opcional).
  - Pros: cero pérdida para el 100% de los paths existentes; precedente directo (`onNotificacionEmail`).
  - Contras: duplicación si un mismo flujo llamara ambos (no ocurre: los callers son disjuntos); limpieza futura = eliminar el write directo del cliente y unificar por callable (recomendado como cleanup, arregla de paso quién puede crear recharges).

### T3. `onTicketCreated` (admin.js:214, firestore onCreate `tickets/{id}`)
- **Qué hace**: Telegram admin "Nuevo Reporte".
- **Quién escribe**: **cliente directo** `addDoc(collection(db,'tickets'))` en `src/services/marketplace.ts:335`. No hay callable de creación.
- **Reemplazo propuesto — endpoint post-write** `POST /api/onTicketCreated` (bearer): cliente lo invoca tras addDoc; el server relee el doc por id y notifica. Precedente idéntico: StreamControl `onNuevoUsuario`.
  - Pros: patrón ya validado; el server relee (fuente de verdad), no confía en el payload del cliente.
  - Contras: si el tab se cierra entre addDoc y la llamada, se pierde la notificación (aceptable: es una notificación, no un state transition). Alternativa (cron de reconciliación de tickets sin flag `notified`) = más piezas móviles, no vale la pena en Hobby.

### T4. `onTicketUpdated` (admin.js:229, firestore onUpdate `tickets/{id}`)
- **Qué hace**: cuando status `open→resolved`: Telegram al reseller (si aplica) + Telegram admin + **email** respuesta al usuario (buildTicketResponseEmail).
- **Quién escribe**: cliente directo `updateDoc` en `marketplace.ts:378` (acción "marcar resuelto" del panel admin).
- **Reemplazo propuesto — endpoint post-write** `POST /api/onTicketUpdated` (bearer) con `{ticketId}`: server relee `tickets/{id}`, replica la condición `before.status==='open' && after.status==='resolved'` usando un snapshot o simplemente confiando en que la acción del cliente es "resolver" (el endpoint sólo se invoca desde esa acción). Dispara telegram+email.
  - Pros: un solo punto; email+telegram centralizados server-side.
  - Contras: si el cliente dispara dos veces, doble notificación → mitigar con check `notifiedAt` en el doc o idempotencia simple.

**Patrón unificador**: los 4 triggers se reemplazan con el patrón **"client calls the endpoint after the write"** que StreamControl ya usa en producción para exactamente este caso (`onNuevoUsuario`, `onNotificacionEmail` en registry.ts:61-62). Ninguno de los 4 es un state-transition crítico; todos son notificaciones o docs placeholder.

## 3. Verificación "¿qué más vive en functions/?"

- ✅ Sin `pubsub.schedule` / crons en functions/.
- ✅ Sin `storage.object` triggers.
- ✅ Sin Dataconnect.
- ✅ firebase.json: sin rewrites a functions, sin env config para functions; emuladores definidos (auth 9099, functions 5001, firestore 8080, storage 9199).
- ➕ **1 onRequest** (`telegramWebhook`) que el brief no listaba.
- ➕ `registerMetricDescriptors` export (monitoring) — descartar.
- ➕ Tests: `functions/tests/` (unit + integration con emuladores vía `firebase-functions-test`) — se re-apuntan al adapter o se dejan corriendo sólo contra los handlers puros.
- ➕ Scripts dev: `seed-emulators.mjs`, `clean-emulators.cjs` — siguen útiles para Firestore/Auth emulador.

## 4. Impacto frontend

- `httpsCallable` en `src/`: **31 call-sites reales** en **8 archivos** (41 matches − 2 mocks de test − import lines):
  - `services/marketplace.ts` — 19 (compras, resellers, email/telegram config, tickets, recharges check, SMTP)
  - `pages/admin/Recharges.tsx` — 3 (`processRecharge` x2, `checkRechargePayment`)
  - `hooks/useRoulette.ts` — 2 (`processSpin`, `notifyPrizeWon`)
  - `components/RechargeModal.tsx` — 2 (`createRechargeRequest`, `checkRechargePayment`)
  - `services/auth.ts` — 2 (`sendOtpVerification`, `verifyOtpCode`) ← cambio pausado
  - `components/admin/BatchImportModal.tsx` — 1 (`createAccountWithProfiles`)
  - `pages/admin/Clientes.tsx` — 1 (`loadCustomerBalance`)
  - `pages/public/VerCuenta.tsx` — 1 (`getPublicAccount`, **público sin auth**)
- **28 de 35 callables** tienen callers frontend. Sin callers: `getUserRole` (export interno también), `sendTestTelegram`, `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess`, `migrateCustomersTenantId` → candidatos a **no portar** en la fase 1 (o portar sólo los que se usen a mano por consola).
- **Estrategia mínima**: un `src/services/apiClient.ts` con `customCallable(name, data)` que replica el wire protocol (`POST {base}/api/{name}` body `{data:...}`, header `Authorization: Bearer <getIdToken()>`, parse `{result}`, errores → throw). El frontend **no chequea `error.code` de functions** (grep verificado: sólo `auth/*` del SDK Auth) ⇒ el helper puede lanzar Error con el message del envelope sin romper nada.
  - Cambio más barato: reemplazar el interior de las funciones de marketplace.ts (19 sitios) + swap de los otros 7 archivos (12 sitios). `getFunctions(app,'us-central1')` queda sin uso y se elimina.
  - `getPublicAccount` se llama desde página pública → route `auth:'none'`.
  - Wire protocol de Firebase callable y del envelope StreamControl son **idénticos** (`{data}`→`{result}`) — es literalmente el diseño del apiClient de StreamControl.

## 5. Local dev

- **API**: `vercel dev` (o `node api/index.js` con Express) sirviendo `POST /api/:fn`.
- **Firestore/Auth reales**: `FIREBASE_SERVICE_ACCOUNT` apunta a un SA con acceso a `ejstore-web` — funciona pero escribiría en prod (riesgo).
- **Emuladores**: firebase-admin respeta `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST`; el adapter debe permitir arrancar sin SA key cuando el emulador está activo (chequeo de env al inicializar, patrón streamcontrol `firebase.ts` con fallback). `verifyIdToken` contra emulador de Auth funciona con el host del emulador.
- **Lo que se rompe**:
  - Secret Manager local: sin SA. Fallback env (`TELEGRAM_BOT_TOKEN`, configs por tenant en env como ya insinúa `functions/.env`) — el adapter de secrets debe tener rama env-first o env-fallback.
  - IMAP/SMTP: requieren credenciales de prueba reales (flujo `extraerCodigo`, `checkRechargePayment` sólo probables contra un buzón real).
  - Redis: si se elige Upstash, local apunta a Upstash o a `redis://localhost` con redis-server local; si Firestore, gratis.
  - Webhook de Telegram: `ngrok`/`cloudflared` para exponer `vercel dev` si se quiere probar el vinculado.

## 6. Inventario de secrets/env para Vercel

| Env var | Origen actual | Notas |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | service-account JSON key de `ejstore-web` | poder: Firestore, Auth Admin, **secretmanager.secretAccessor**. Rotable desde IAM. Patrón streamcontrol (`config.ts:31`) |
| `GOOGLE_CLOUD_PROJECT=ejstore-web` | inyectado por Functions runtime | **crítico**: `secretManager.js:21` default es `ejstore-multi-tenant` (incorrecto) |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME` | GCP Secret Manager `telegram-bot-*` | dos opciones: (a) env vars directas (simple, patrón streamcontrol), (b) seguir leyendo Secret Manager con la SA (cero diff, mantiene rotación). Recomiendo (a) para el token de bot (rotación manual ocasional) y Secret Manager para SMTP/IMAP (rotación por tenant, herramientas `rotateIMAPSecret` existentes) |
| `REDIS_URL` | Redis externo (¿cuál? no verificable) | sólo si se elige Upstash; si Firestore → se elimina |
| `ALLOWED_ORIGINS` / `APP_URL` | hardcodeados en streamcontrol | `https://ejstore-web.web.app`, `https://ejstore-web.firebaseapp.com` (+ custom domain si existe) + `http://localhost:5173` en dev |
| SMTP/IMAP por tenant | Secret Manager `smtp-{t}` / `imap-{t}` | NO migrar datos: se leen desde Vercel con la SA |
| `emailConfigPayments`, `telegram` adminChatId | Firestore `tenants/{t}/secrets` | ya en Firestore, Admin SDK las lee igual |
| Frontend: `VITE_API_URL` | nuevo | base del API Vercel (ej. `https://ejstore-api-xxx.vercel.app` o path-relative si se sirve todo desde Vercel) |

## 7. Riesgos y mitigaciones

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | **Service account key como env var** en Vercel (secret plano) | robo de key = acceso total al proyecto | SA dedicada mínima (Firestore Auth Admin + secretAccessor), key rotable en IAM Console; Vercel encripta env vars en reposo; cuenta personal = riesgo aceptado para proyecto test. Alternativa futura: Workload Identity Federation (no soportada cómoda en Hobby, no bloquear) |
| R2 | **CORS**: origins del Hosting Firebase | la SPA no puede llamar | allowlist exacta de `ejstore-web.web.app` / `firebaseapp.com` (+ custom si hay) + localhost dev; patrón exacto de streamcontrol `middleware.ts:24-51` |
| R3 | **ID token verification**: token de Auth de `ejstore-web` verificado con SA de `ejstore-web` | — | mismo proyecto, funciona; ojo: streamcontrol usa OTRO proyecto — no copiar config, copiar patrón |
| R4 | **Latencia Colombia → Vercel**: no hay región SA en Vercel; cada callable hace 3-6 hops (Auth API + Firestore + a veces IMAP) | UX en compras | Vercel region `iad1` si Firestore es `nam5` (us multi-region); si Firestore está en `southamerica-east1`, evaluar `gru1` no existe... entonces iad1 aceptando ~100-150ms extra por hop, o mitigar con menos hops secuenciales. **Verificar ubicación del Firestore en consola** (pregunta abierta) |
| R5 | **Hobby plan**: 300s max duration (verificado 2026: Hobby = 300s default AND max, 2GB mem — cubre los `timeoutSeconds:300` y 1GB de purchases), 100 deploys/día, no-commercial | corte de funciones largas | cubierto; `migrateCustomersTenantId` (300s) es one-off — correrlo antes del corte o descartarlo |
| R6 | **Redis no existe en Vercel**: rate limiter (falla-open ya implementado) e idempotencia (NO falla-open: lanza) | idempotencia rota sin Redis; rate limit de OTP cae a "sin límite" (¡grave para el cambio pausado!) | decisión ver §abiertas: Upstash free (ioredis-compatible, REDIS_URL, ~cero diff de código) vs Firestore (patrón streamcontrol rateLimit.ts, requiere reimplementar sliding-window y SETNX). NOTA: rateLimiter falla-open hoy — con el cambio OTP eso significa spam de OTPs sin límite si el backend cae; el port debe cambiar a fail-closed para `otp` o elegir backend robusto |
| R7 | **Zombies**: si se restaura billing, los triggers viejos (onNewRecharge, onTicketCreated/Updated, onUserCreated) reviven y duplican notificaciones junto a los endpoints nuevos | dobles Telegram/emails | plan de limpieza: tras corte verde, `firebase functions:delete <todas>` (elimina también el riesgo de invocaciones accidentales al SDK viejo). Es un delete, no un deploy — funciona con billing off |
| R8 | **Compra-diamantes pausado**: tasks B1.3/B6 asumen `firebase functions:list`; B4 enforcement toca purchases.js/recharges.js (los mismos archivos portados) | retrabajo de tasks | portar otp.js + authVerification.js + config `otp` EN el mismo cambio de migración (están listos, sólo adapter); abrir task de ajuste en compra-diamantes para actualizar criterios de aceptación a Vercel (queda como follow-up, no bloquea) |
| R9 | **Telegram webhook URL cambia**; el registro actual apunta a la CF muerta (de hecho ya está roto) | vinculado de cuenta Telegram no funciona | cutover: `curl setWebhook?url=https://<api>/api/telegramWebhook` + secret token; probar flujo vinculado |
| R10 | **monitoring.js**: MonitoringClient sin credenciales GCP correctas en runtime | errores en logs de purchaseService | stub no-op tras flag (`SKIP_GCP_MONITORING=1`) o try/catch ya presente — verificar fire-and-forget |
| R11 | **Connection pools + Fluid compute**: `setInterval` de health-check y pools por proceso; Vercel congela/reusa instancias | conexiones huérfanas en instancias warm | sin cambio funcional (TTL de 60s ya existe); opcional: deshabilitar health-check si `process.env.VERCEL` |
| R12 | Latencia de cold start sin `minInstances:1` (purchases, telegram) | primer click lento | aceptable en test; documentado |

## 8. Enfoques

### Opción A — API Express en el mismo repo, patrón StreamControl (RECOMENDADA)
Nuevo `api/` en ejstore: `vercel.json` (builds `api/index.ts` o `.js`, routes `/api/(.*)`), app Express con registry `{fn → {auth, handler}}`, envelope `{data}→{result}`. **Reuso de handlers**: capa adapter delgada —
1. shim local de `functions.https.HttpsError` (mismo shape `code/message`) para no tocar los 35 handlers;
2. builder de `context = {auth: {uid, token: decoded}}` desde `verifyBearer`;
3. shims de `config.js`: `admin.initializeApp({credential: cert(env)})`, pools/secretManager tal cual, monitoring no-op;
4. refactor mínimo por módulo: extraer el body del `onCall` a `handler(data, context)` exportado + entrada al registry (los wrappers `runWith` quedan fuera del camino).
- Pros: reusa 95% del código (incluido el cambio pausado); precedente 100% probado en el mismo stack del usuario; envelope compatible con `httpsCallable` ⇒ cambio frontend mínimo; HTTP webhook = ruta raw.
- Contras: convivencia temporal de `functions/` y `api/` en el repo (limpiar tras cutover); adapter de secrets/contexto que mantener.
- Esfuerzo: **Medio** (registry 28-35 rutas + adapter + customCallable + swap de 8 archivos frontend + 4 reemplazos de trigger).

### Opción B — Un archivo Vercel function por callable (`api/processPurchase.ts` × 35)
- Pros: 1:1 con el modelo mental de Cloud Functions.
- Contras: 35× boilerplate de auth/CORS/envelope; sin lugar donde vivan webhook raw y rate-limit global; diverge del patrón del usuario. Esfuerzo: Medio-Alto con peor resultado.
- **Descartada**.

### Opción C — Reescribir en TS desde cero (estilo streamcontrol puro)
- Pros: limpieza total, tipado.
- Contras: viola "NO rewrite from scratch"; 35 callables + pools IMAP = semanas; riesgo de regresión en compras/saldo. Esfuerzo: Alto. **Descartada**.

### Backend de rate-limit / idempotencia (sub-decisión)
| | Upstash free | Firestore (patrón streamcontrol) |
|---|---|---|
| Diff de código | ~cero (REDIS_URL con TLS) | reimplementar sliding-window + SETNX doc transaccional |
| Vendor nuevo | sí (free tier: 10k cmds/día — justo para test) | no |
| Latencia | red externa por request | ya pegamos a Firestore |
| OTP fail-closed | confiable | confiable |
| Precedente usuario | no | **sí, en prod (rateLimit.ts)** |

## Recomendación

**Opción A** + **Firestore para rate-limit/idempotencia** (mismo patrón que streamcontrol, sin vendor nuevo, y solve el fail-closed del OTP de compra-diamantes) — salvo que el usuario prefiera Upstash por el diff mínimo. Orden de cutover:

1. `api/` + adapter + port de los 28 callables con callers frontend (los 7 sin callers: portar sólo `sendTestTelegram`/`createSuperadminBootstrap` si se usan a mano; `migrateCustomersTenantId` correrlo ANES del corte o descartar).
2. `customCallable` en frontend + swap de 8 archivos.
3. Reemplazo de los 4 triggers con endpoints post-write.
4. Webhook Telegram → ruta raw + re-setWebhook.
5. Tests de humo (login, compra, recarga, OTP) contra prod.
6. `firebase functions:delete` de todas las funciones (limpieza anti-zombi).
7. Reanudar `compra-diamantes-freefire` (B4/B5 sobre handlers ya portados).

## Ready for Proposal

**Sí.** Todo verificado contra código. Bloquean la spec: las 3 preguntas abiertas (región/Firestore, backend de rate-limit, autorización del delete de functions).

## Preguntas abiertas (bloqueantes)

1. **¿Dónde está la base del Firestore?** (Consola → Firestore → Location: ¿`nam5` multi-región US, o `southamerica-east1`?) Define la región de Vercel (`iad1` vs la menos-mala opción).
2. **Rate-limit/idempotencia: ¿Upstash free (diff mínimo, vendor nuevo) o Firestore (patrón streamcontrol ya probado, sin vendor)?** Recomiendo Firestore.
3. **¿Autorizás borrar las Cloud Functions muertas tras el corte (`firebase functions:delete`)?** Es la única forma de eliminar el riesgo de triggers zombi si el billing vuelve; no requiere billing para ejecutarse.
