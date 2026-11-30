# Tasks: Migración Functions → Vercel (migracion-functions-vercel)

## BLOQUE1 — congelar fuente, sin funcionalidades nuevas

- [x] Revisar24 rutas financieras iniciales: atomicidad/binding/credenciales/legacy,
  lifecycle SPA, lease expiry/receipt race/cleanup; guard perfil tenant red/green.
- [x] Reproducir recargas gRPC3 naturalmente, contrastar SDK y aplicar patrón exacto
  emulator-only dentro callback create; negativos/error ajeno/no emulator/agotamiento.
- [x] Dirigidos3/119 +4/171 sin skips/todo; lease viejo/nuevo y saldos/ledger exactos.
- [x] Gate integral final exit0 backend546/API75/front510/P080, hashes/preservación
  y GO solicitar commit de26 modify contra b3f32ca; release NO-GO separado.
- [ ] Autorización específica Git; build/artefactos/E2E/preflight/release separados.

## Bloque financiero durable autorizado — 2026-11-30

- [x] Rastrear callers runtime/internos, cache compartida y contratos de claves SPA/API.
- [x] Recibo permanente actor/tenant/operación/payload, atómico con finanzas; conflictos
  exactos409, replay sin secretos persistidos y comprobación de asignación vigente.
- [x] Revalidar bulk tenant/activo/autoridad/servicio/stock/precio dentro de transacción;
  limitar selección y conservar read-all-before-write, precios/débito y cargas admin.
- [x] Claves fin2_ estables en adapters SPA, legacy fail-closed sin promover historial.
- [x] Ejecutar regresiones nuevas y gate fuente integral Node22 sin builds; registrar
  fallos/resultados, selección exacta y preservación de exclusiones/events.
- [ ] Release separado: cutover compatible API/SPA, reconciliación legacy, artefactos,
  E2E dominio/preflight y autorización Git/build/deploy independientes.

## Bloque técnico postcommit autorizado · 2026-11-30

- [x] Fijar checker a base registrada, integridad/hunks y scope explícito; fixtures
  Git pre/postcommit y negativos sin mutar Git del repo.
- [x] Reproducir peer Firebase inválido; corregir root manifest/lock a11.10.0 y
  ejecutar ocho instalaciones limpias ignore-scripts en snapshot independiente.
- [x] Medir lock/negocio/polling, reproducir deadline con scheduling controlado;
  claim create atómico, ledger con débito/stock, contención/escasez/rollback reales.
- [x] Gate fuente completo con dependencias limpias, unitarias149 adicionales;
  preservar exclusiones/events y registrar límites (closure/review/apply-progress).
- [x] Revisar delta sobre966d00d:18 rutas17 modify/1 add; ancla committed para
  base/scope/tombstones, negativos coordinados, bulk ledger/contención/rollback,
  emuladores3/101, diagnósticos4/4, lint/imports/locks/preservación y selección hash.
- [ ] Solicitar autorización explícita stage+commit sólo de esas18 rutas; build
  separado. React CJS/artefactos/E2E/preflight/históricos no se certifican por fuente.

## Seguimiento local — cierre de revisión de selección · 2026-11-30

- [x] R1: rastrear lectores, cerrar accounts/profiles reads activos sin promover
  CONTRACT completo; catálogo API aggregate y credenciales privadas asignadas.
- [x] R3/R4: contacto histórico ante pending tipado, estado soporte, conservar
  recuperación firmada y guards financieros; preferencia bool sólo dueño.
- [x] R8: aislar inspector histórico, conservar hashes y drift negativo; incluir
  regresión en gate fuente junto al inspector actual y frontend raíz.
- [x] R2/R7: disposiciones de inventario verificables, exclusiones preservadas,
  receta operator histórica rotulada. Ver delivery-selection-review.md/json.
- [ ] R6: decidir inclusión explícita de Cypress34+root package/lock o retiro de
  dependencias/referencias en otra unidad revisada. Se mantiene HOLD36 conservador.
- [ ] Commit/release: selección exacta y autorización Git separadas; T8.9 conserva
  E2E dominio/artefactos/preflight/política histórica. No build/deploy ni backfill.

## Seguimiento local L44–L48 — carrera y deuda global · 2026-11-30

- [x] **L44** — Reproducir carrera con diagnóstico completo: INVALID_ARGUMENT3,
  Transaction is invalid or closed; distinguir SDK/emulador de conflicto de negocio.
- [x] **L45** — Normalización exacta emulator-only en callback a ABORTED10;
  SDK bounded retries, autoridad fresca/ledger atómico, controles sin retry genérico.
  Regresiones:12 muestras x4 montos, namespace cross-wallet, error ajeno, rama sin
  emulador y agotamiento sin writes. Backend final17/484 PASS.
- [x] **L46** — Lint global0/0, backend0/0; tipos/unused/catches/hooks y fixtures
  corregidos sin ignores ni desactivaciones globales. Frontend completo53/501 PASS;
  unitarias13/149 y Auth/IMAP2/42 aisladas PASS. Excepción gtag puntual documentada.
- [x] **L47** — Revisar dependencias del bloque y actualizar inventario551 (309+242),
  incluyendo wompiSession; boundary51 y locks PASS. No aprobación automática de
  las550 rutas previas ni de sus hunks; sigue pendiente selección humana preversionado.
- [x] **L48** — validate:vercel final completo exit0 Node22.23.5/Java24 con lint
  global incluido; evidencia, fallos y resumen de sesión en apply-progress L44–L48.
- [ ] **Entrega/release** — Aprobación explícita del alcance previo, artefactos/
  procedencia, E2E dominio, preflight remoto y políticas históricas siguen separados.
  No se ejecutó build/deploy/stage/commit/push. T8.9 conserva su alcance post-cutover.

## Seguimiento local L39–L43 — cierre de fuentes/CI · 2026-11-30

- [x] **L39** — Inventario conservador mantenible de fuentes tracked/untracked,
  eliminaciones, pares package/lock, configs/tests/docs; excluye secretos y caches.
- [x] **L40** — Cuarentena manual de los cuatro workflows; CD no-op, CI conserva
  global lint real; retirar Functions/PubSub/builds y falsos smoke verdes.
- [x] **L41** — Boundary verificable desde api.cjs sin Cloud Functions/Redis/events;
  Node22 portable y prerequisitos Java/JAR explícitos.
- [x] **L42** — test:e2e Playwright opt-in fail-closed ante entorno ausente/skips;
  separar diagnóstico Cypress congelado, corregir URL remota de Playwright.
- [x] **L43** — Pasada completa validate:vercel exit0 Node22 y evidencia local;
  no equivale a T6.5/T8.9 global-clean ni B8 release. Ver apply-progress L39–L43.
- [ ] **Bloqueos L39–L43 (actualizados L44–L48)** — lint182/32 cerrado; E2E dominio, artefactos/procedencia,
  revisión alcance previo/integraciones remotas e históricos sin política aprobada.
  No se autoriza backfill/exclusión ni se exige billing Firebase para fuente.

## Seguimiento local L34–L38 — lint y gates de fuente · 2026-11-30

Bloque autorizado e implementado LOCAL. Evidencia detallada y fallos en
apply-progress L34–L38. Preserva historia; no completa B8/T6.5 global-clean.

- [x] **L34** — Inventariar configuración ESLint, scripts, workflows y dependencias;
  medir baseline real global/foco antes de cambios, sin atribuir HEAD al working tree.
- [x] **L35** — Separar recommended TS a ts/tsx, CJS real a sourceType script y
  tests API ESM; conservar reglas JS, sin nuevos ignores ni suppressions globales.
- [x] **L36** — Corregir unused/imports/catches/código muerto, any del foco financiero
  y hooks de listados, conservando claves/idempotencia y sus handlers de submit.
- [x] **L37** — Consolidar validate:vercel y lint:vercel con selección explícita,
  backend JSON sin skip/todo, membership y gates existentes; workflow sólo manual,
  sin builds/deploy; corregir fixtures/contratos encontrados sin debilitar autoridad.
- [x] **L38** — Ejecutar gates locales (completados por tramos tras fallos del
  harness), lint final37 sin errores/warnings, typecheck y workflow checker;
  registrar baseline global rojo y bloqueos de entrega separados.
- [x] **Deuda independiente (cerrada L44–L48)** — Lint global antes182 errores/32 warnings (294 archivos),
  incluyendo módulos/tests/pantallas fuera de selección. No ampliar el verde37
   a todo el árbol previo. Cierre global posterior0/0 y suites: apply-progress L44–L48.
- [ ] **Entrega** — Revisar selección versionable del árbol masivo y procedencia de
  artefactos compatibles, con autorización separada. Autoridad histórica sin policy
  sigue MEMBRESIA_PENDIENTE; B8/publicación no se habilitan con estos tests.

## Seguimiento local L29–L33 — carga manual reseller · 2026-11-30

Bloque autorizado, implementado/verificado LOCAL. No completa B8 ni publica.
Evidencia y límites: apply-progress L29–L33; conserva los cierres anteriores.

- [x] **L29** — Rastrear handler, único caller AdminResellers, adapter/registry,
  createReseller/createAdmin, saldo mayorista, historial y rules: crédito manual
  reseller sin débito actor/tenant ni transferencia; no aviso en esta ruta.
- [x] **L30** — Actor enabled Admin Auth actual admin/superadmin precheck y cada
  intento; target enabled Auth reseller + tenant y users registry role/tenant,
  mirror consistente; históricos sin autoridad suficiente MEMBRESIA_PENDIENTE.
- [x] **L31** — COP estricto/safe >=1000 y guarda saldo/fracción/overflow; crédito
  + ledger/resultado atómicos; namespace permanente compartido con customer,
  conflicto semántico en ambas direcciones y compatibilidad receipt customer previo.
- [x] **L32** — requestId sessionStorage actor/target/amount, retry/remount/doble
  submit, respuesta absoluta servidor y limpieza postcommit no financiera;
  reglas reseller/ledger ya cerradas, comprobar activo/candidato sin cambiar CRUD.
- [x] **L33** — Emuladores Auth/Firestore/HTTP con proveedores mock, concurrencia,
  rollback, revocación incluso retry callback, API/UI/rules gates y estáticos;
  documentar fallo inicial UI, lint rojo, límites y orden API → SPA → rules.
- [ ] **Pendiente separado** — Decidir reconciliación de reseller/customer
  histórico sin autoridad consistente. Revisar lecturas perfil/saldo/historial
  y autoridad de beneficiarios históricos en otros escritores QR/Wompi/bulk.

## Seguimiento local L24–L28 — carga manual customer · 2026-11-30

Bloque autorizado por el usuario; implementación/verificación LOCAL. No marca B8.
Evidencia, fallos intermedios y límites en apply-progress L24–L28.

- [x] **L24** — Investigar callers/UI/roles, autoridad, moneda, beneficiario,
  ledger/idempotencia existentes y bypass SDK de saldo relacionado.
- [x] **L25** — Admin Auth actual antes y dentro del callback financiero;
  beneficiario con users.customerTenantId + mirror consistente, sin backfill.
- [x] **L26** — COP entero estricto, saldo válido/rango/precisión, ledger y crédito
  atómicos, requestId permanente por actor y conflicto de tenant/target/amount.
- [x] **L27** — RequestId UI persistido en sessionStorage para fallo ambiguo/remount,
  resultado absoluto servidor, aviso awaited recuperable con lease/receipt existente;
  retirar únicamente balance de whitelist customer, conservar perfil y lecturas.
- [x] **L28** — Auth/Firestore/HTTP reales aislados y proveedores mock; revocación,
  históricos, carreras/replay/conflictos, rollback, reglas y contratos frontend.
  Ajustar fixtures frontend del bootstrap servidor detectadas por la ampliación.
- [x] **Siguiente bloque independiente (completado en L29–L33)** — `loadResellerBalance`: revisar autoridad
  reseller/tenant, contabilidad, idempotencia y transacción sin extrapolar automáticamente
  el modelo customer. Reconciliación histórica y lecturas siguen separadas.

## Seguimiento local L19–L23 — escritor único de recargas · 2026-11-30

Asignación explícita del usuario: implementación y validación LOCAL, sin publicación.
No completa los gates históricos B8. Evidencia e inventario en apply-progress L19–L23.

- [x] **L19** — Inventariar requests, approve/reject, helpers/exportaciones,
  ausencia de edición/delete/batches SPA, productores Admin SDK, fixtures antiguas,
  ledger/saldo y Wompi sin cierres por coincidencia nominal.
- [x] **L20** — Migrar tres helpers legacy al API existente, whitelist de request y
  actor server-owned; conservar retorno id/void, motivo y clave idempotente opcional.
- [x] **L21** — Cerrar create/update/delete cliente de recharges para todos los
  roles, lecturas idénticas; guard de alcance y candidato conservan el cierre.
- [x] **L22** — Exenciones de verificación con Admin Auth actual, recheck de
  membresía en create y tenant en settlement; entrega awaited/lease/receipts por
  canal de approve/reject/IMAP, fallo postcommit recuperable sin otro crédito.
- [x] **L23** — Matriz real de reglas + HTTP/Bearer/servicios + UI, gates/runners
  actualizados y caracterización de clientes viejos/orden API → SPA → rules/rollback.
- [x] **Siguiente bloque independiente (completado en L24–L28)** — `admin.js:loadCustomerBalance`:
  autorización autoritativa, idempotencia y actualización transaccional; mantener
  separada decisión de beneficiarios/reconciliación histórica.

---

- **Change**: `migracion-functions-vercel`
- **Phase**: `sdd-tasks`
- **Backend**: `openspec`
- **Depends on**: `proposal.md`, `design.md` (D1–D16, §8 batches), `specs/` (9 dominios, 41 reqs, 74 scenarios)
- **Total tasks**: 44 — 8 batches (B1–B8) alineados con design §8, ordenados para retiro temprano de riesgo

**Convención de refs**: `spec:<dominio>#<req-slug>` (slug = título de la requirement) · `design:D<n>`.

**Comandos de verificación del repo** (verificados en package.json):

| Alcance | Comando |
|---|---|
| Front root | `npm run lint` · `npm run typecheck` · `npm run test:run` (vitest) · `npm run test:e2e` (Cypress) |
| functions | `npm --prefix functions run test:unit` · `test:integration` (requiere emuladores Firestore/Auth) · `test:all` (jest) |
| api (nuevo) | `npm --prefix api test` (vitest + supertest, patrón StreamControl) — expuesto como `npm run test:api` |
| Local dev | `vercel dev` + `firebase emulators:start --only firestore,auth` |
| Gates estáticos | ver tasks 4.5, 6.5, 7.4 — `rg` sobre `src/`, `functions/`, `api/` |

**Advertencias**: ⚠️ = tarea de riesgo alto (refactor mecánico, corte de tráfico, irreversible). Las tareas de cutover (B8) son secuenciales y gated: una gate roja detiene la secuencia (`spec:operations#cutover-sequence-with-explicit-gates`).

---

## B1 — Skeleton + contrato (adapter primero) · 8 tasks

> Objetivo: validar el wire protocol completo (`{data}→{result}`, error-map, CORS, auth) ANTES de tocar un solo handler. Riesgo retirado: paridad de contrato.

- [x] **T1.1** — Crear `vercel.json` (builds `api/index.js` @vercel/node, routes `/api/(.*)`, `regions:["iad1"]`) y `.vercelignore` (excluye `src/`, `cypress/`, `playwright*`, `openspec/`, `docs/`, `functions/tests/`, **`functions/.env`**, `functions/node_modules`, `.atl/`).
  - **Files**: new `vercel.json`, new `.vercelignore`
  - **Refs**: design:D4, spec:non-functional#hobby-plan-limits-cover-the-original-function-envelopes, spec:security#no-secrets-client
  - **Acceptance**: `vercel build` compila el entry; el listing del bundle NO contiene `functions/.env` ni `src/` (gate de secretos del bundle — defensa en profundidad). `maxDuration` no seteado (Hobby default 300s).
  - **Deps**: —

- [x] **T1.2** — Crear `api/package.json` (CJS, sin `"type"`; deps: express, firebase-admin, axios, imapflow, nodemailer, pino, pino-pretty, uuid, cls-rtracer, @google-cloud/secret-manager; devDeps: vitest, supertest; **SIN** firebase-functions, ioredis, @google-cloud/monitoring) + `api/.env.example` (FIREBASE_SERVICE_ACCOUNT, GOOGLE_CLOUD_PROJECT, TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET, ALLOWED_ORIGINS, SKIP_GCP_MONITORING).
  - **Files**: new `api/package.json`, new `api/.env.example`
  - **Refs**: design:D3, design:D4, design:§5 (env vars completas), spec:config-secrets#service-account-key-from-environment
  - **Acceptance**: `npm --prefix api install` sin errores; `npm --prefix api ls firebase-functions ioredis @google-cloud/monitoring` → vacío.
  - **Deps**: T1.1

- [x] **T1.3** — Crear shim `functions/services/httpsError.js`: `class HttpsError extends Error {code; details; toJSON()}` replicando el shape real (code lowercase, validación de code conocido, `toJSON()` con `status` canónico del spec api-contract).
  - **Files**: new `functions/services/httpsError.js`
  - **Refs**: design:D2, spec:api-contract#httpserror-to-http-mapping
  - **Acceptance**: test unit mínimo en `api/tests/` (o functions/tests): `new HttpsError('permission-denied','msg')` tiene `.code==='permission-denied'`, `toJSON().status==='PERMISSION_DENIED'`, y `instanceof` consistente entre dos módulos que lo importan.
  - **Deps**: —

- [x] **T1.4** — Crear `api/src/errors.js`: `APIError`, `errorEnvelope {error:{code,status,message,details?}}`, tabla code→HTTP canónica (invalid-argument→400 … internal→500) — única fuente de verdad del error-map.
  - **Files**: new `api/src/errors.js`
  - **Refs**: design:D1, design:§5, spec:api-contract#httpserror-to-http-mapping
  - **Acceptance**: cubierto por T1.8 (error-map.test.js — 11 códigos, dual code/status).
  - **Deps**: T1.3

- [x] **T1.5** — Crear `api/src/config.js` (ALLOWED_ORIGINS defaults + env csv, TELEGRAM_WEBHOOK_SECRET accessors) y `api/src/firebaseAdmin.js` (init lazy: rama emulador sin credencial | `FIREBASE_SERVICE_ACCOUNT` JSON con fail-fast en import; exporta admin/db/auth re-exportando el owner `functions/config.js` cuando exista — ver T3.1).
  - **Files**: new `api/src/config.js`, new `api/src/firebaseAdmin.js`
  - **Refs**: design:D5, design:D13, spec:config-secrets#service-account-key-from-environment, spec:security#exact-cors-allowlist
  - **Acceptance**: sin SA y sin emulador → throw en import con mensaje que nombra la var faltante; con `FIRESTORE_EMULATOR_HOST` seteado → init sin credencial (scenario config-secrets).
  - **Deps**: T1.2

- [x] **T1.6** — Crear `api/src/middleware.js`: `corsMiddleware` (allowlist exacta sin wildcards; preflight OPTIONS 204 con POST/Content-Type/Authorization; origin ajeno → sin ACAO + 403 envelope; sin Origin → next()), `verifyBearer` (parse Bearer → verifyIdToken → `context={auth:{uid,token}}`), `errorMiddleware` (HttpsError→passthrough; otro→500 internal genérico + log con correlationId, sin stack en el body).
  - **Files**: new `api/src/middleware.js`
  - **Refs**: design:D13, design:D14, design:D1, spec:security#exact-cors-allowlist, spec:api-contract#bearer-id-token-to-context-auth-parity, spec:api-contract#httpserror-to-http-mapping (scenario: unhandled exceptions never leak internals)
  - **Acceptance**: cubierto por T1.8 (cors.test.js, auth.test.js).
  - **Deps**: T1.4, T1.5

- [x] **T1.7** — Crear `api/src/app.js` (factory: CORS → `express.json({limit:'1mb'})` → `GET /api/health` 200 `{status:'ok'}` → `POST /api/:fn` dispatch → errorMiddleware; body sin campo `data` NO es 400 — `data = body.data ?? null`; auth 'none' + Authorization presente → verifyBearer best-effort; EXCLUDED_ROUTES → 404 message propio), `api/index.js` (`module.exports = createApp()`), `api/src/registry.js` (estructura `{auth, raw?, handler}` + `EXCLUDED_ROUTES = {migrateCustomersTenantId:'Operación no disponible'}`, registro de callables vacío por ahora).
  - **Files**: new `api/src/app.js`, new `api/index.js`, new `api/src/registry.js`
  - **Refs**: design:D14, design:§5 (registry entry), spec:api-contract#callable-envelope-parity (scenario: no-argument call), spec:api-contract#health-endpoint-for-smoke-gates, spec:endpoint-parity#excluded-callable-migratecustomers-tenantid
  - **Acceptance**: cubierto por T1.8 (envelope.test.js, health, registry.test.js).
  - **Deps**: T1.6

- [x] **T1.8** — 🔒 **GATE B1**: escribir suite de contract tests (vitest + supertest en `api/tests/`) + scripts root: `test:api`, `dev:api`, `test:all` chainea api+functions+front.
  - **Files**: new `api/tests/envelope.test.js`, new `api/tests/error-map.test.js`, new `api/tests/cors.test.js`, new `api/tests/auth.test.js`, new `api/tests/registry.test.js`; modified `package.json` (root)
  - **Refs**: design:§6 (fila 1), spec:api-contract#callable-envelope-parity, spec:api-contract#httpserror-to-http-mapping, spec:api-contract#bearer-id-token-to-context-auth-parity, spec:api-contract#health-endpoint-for-smoke-gates, spec:security#exact-cors-allowlist, spec:endpoint-parity#excluded-callable-migratecustomers-tenantid
  - **Acceptance**: `npm run test:api` GREEN. Cobertura mínima: envelope `{data}→{result}`; body `{}` sin 400; tabla de error-map completa (11 códigos, dual code/status); 404 registry + EXCLUDED message; CORS allow/deny/preflight; verifyBearer con token mock (valid → context; invalid → 401 sin ejecutar handler); health 200 sin auth. **BLOCKING: ningún dominio se porta hasta que esta suite esté verde** (red de seguridad del refactor mecánico — design §6 estrategia).
  - **Deps**: T1.7

## B2 — Resilience backends (Firestore, fail-closed) · 4 tasks

> Objetivo: reescribir los backends de rate-limit e idempotencia conservando la API pública; OTP/money pasan a fail-closed. Riesgo: paths de dinero/OTP — mitigado con tests de semántica ANTES del port de handlers.

- [x] **T2.1** — ⚠️ Reescribir backend de `functions/services/rateLimiter.js`: Firestore sliding-window (doc `rate_limits/{scope}:{key}` con `hits:number[]` + `expiresAt`), transacción get→filtrar→append, `retryAfter` desde el hit más viejo (mismo cálculo que el zset Redis); **eliminar el fail-open** (catch → `throw HttpsError('unavailable', ...)`); API pública y `RATE_LIMIT_CONFIGS` intactas (otp 1/60s, purchase 100/60s, recharge 30/60s, webhook 200/60s, auth 20/5min, reseller 50/60s, default 60/60s); `resetRateLimit` = delete doc.
  - **Files**: modified `functions/services/rateLimiter.js`
  - **Refs**: design:D6, spec:resilience#rate-limit-backend-is-firestore-api-unchanged, spec:resilience#otp-send-rate-limit-1-60s-fail-closed, spec:resilience#existing-non-otp-enforcement-scope-preserved
  - **Acceptance**: ver T2.4. Firma/return shape `{allowed, remaining, retryAfter, resetTime, total}` sin cambios.
  - **Deps**: T1.3

- [x] **T2.2** — ⚠️ Reescribir backend de `functions/services/idempotencyService.js`: Firestore SETNX-doc (`idempotency/{tenantId}:{key}`, `create()` transaccional), TTL 24h con check read-side (`expiresAt < now` → ausente); flujo `withIdempotency` idéntico (done→cached; processing→poll 1s×30→IDEMPOTENCY_TIMEOUT; error de operación→delete/release); validación de key 16-128 `[a-zA-Z0-9_-]` intacta; errores de store **propagan** (money op rechazada). Defensa secundaria `balanceTransactions/{purchaseId}.set()` NO se toca.
  - **Files**: modified `functions/services/idempotencyService.js`
  - **Refs**: design:D7, spec:resilience#purchase-recharge-idempotency-fail-closed-semantics-unchanged
  - **Acceptance**: ver T2.4.
  - **Deps**: T1.3

- [x] **T2.3** — Adaptar infra a serverless: `connectionPool.js` elimina cliente ioredis (imapPool/smtpPool portados tal cual, 5 IMAP/tenant TTL 60s; `setInterval` health-check bajo `if (!process.env.VERCEL)`); `monitoring.js` no-op bajo `SKIP_GCP_MONITORING==='1'` o `process.env.VERCEL` (API record*/registerAllMetricDescriptors intacta, measureLatency sigue orquestando; el stub NO requirea `@google-cloud/monitoring`); `secretManager.js` default project `'ejstore-multi-tenant'` → `'ejstore-web'`.
  - **Files**: modified `functions/services/connectionPool.js`, modified `functions/services/monitoring.js`, modified `functions/services/secretManager.js`
  - **Refs**: design:D10, design:D5, spec:non-functional#gcp-monitoring-is-a-no-op-that-cannot-break-purchases, spec:non-functional#connection-pools-survive-serverless-lifecycle, spec:config-secrets#google-cloud-project-pinned-to-ejstore-web
  - **Acceptance**: `rg 'ioredis' functions/services/connectionPool.js` → 0; `node --check functions/services/{connectionPool,monitoring,secretManager}.js` OK; test de monitoring: sin credenciales, `record*` no lanza (comprueba T4.4).
  - **Deps**: T1.2

- [x] **T2.4** — 🔒 Tests de resilience (jest + emulador Firestore): reescribir `functions/tests/integration/rateLimit.test.js` al backend Firestore (port de la semántica de sliding-window del test original: timestamps within windowMs, retryAfter-from-oldest; config parity deep-equal de los 7 configs); nuevo `functions/tests/integration/idempotency.test.js` (dup-submit → una sola ejecución + resultado cacheado; store-down → rechazo 5xx y cero docs; release-on-error; TTL tratado como ausente read-side); test fail-closed OTP: store caído → `sendOtpVerification` lanza (resource-exhausted/unavailable), **sin email y sin doc otpVerifications**, y prueba explícita de que el path fail-open ya no existe.
  - **Files**: modified `functions/tests/integration/rateLimit.test.js`, new `functions/tests/integration/idempotency.test.js`
  - **Refs**: design:§6 (fila 2), spec:resilience#rate-limit-backend-is-firestore-api-unchanged (scenario: config parity guard), spec:resilience#otp-send-rate-limit-1-60s-fail-closed (scenario: store failure rejects), spec:resilience#purchase-recharge-idempotency-fail-closed-semantics-unchanged (scenarios: duplicate once, store down → rejected)
  - **Acceptance**: con emuladores Firestore/Auth arriba: `npm --prefix functions run test:integration` GREEN para estos archivos. **BLOCKING para B3+** (los OTP/money paths dependen de estas garantías).
  - **Deps**: T2.1, T2.2, T2.3

## B3 — Vertical slice OTP (B3 del design) · 4 tasks

> Objetivo: probar TODO el stack (registry→auth→handler→Firestore→email) en el camino más delicado: OTP. Puerto del trabajo pausado compra-diamantes B0-B2.

- [x] **T3.1** — Rework `functions/config.js`: admin init **lazy** (rama emulador/SA, un solo owner de la init consumible por api y functions; elimina el `admin.initializeApp()` a canto); elimina export de `firebase-functions`; exporta el shim `HttpsError` y `withErrorHandling` (wrapper no-HttpsError → internal, se aplica en el dispatch del api); telegram creds `getTelegramBotToken()`/username env-first con fallback Secret Manager (`telegram-bot-*`).
  - **Files**: modified `functions/config.js`
  - **Refs**: design:D5, design:D2 (instanceof safety + withErrorHandling), design:D11, spec:config-secrets#telegram-bot-credentials, spec:config-secrets#service-account-key-from-environment
  - **Acceptance**: `node -e "require('./functions/config.js')"` sin crash con emulador seteado; `rg 'firebase-functions' functions/config.js` → 0; sin SA y sin emulador → fail-fast claro.
  - **Deps**: T1.5, T2.3

- [x] **T3.2** — Port vertical slice: `auth.js`, `otp.js`, `services/authVerification.js` refactorizados **in place** a handlers puros `handler(data, context)` (eliminar `runWith`/`onCall`, swap `functions.https.HttpsError` → shim, exports nombrados) y registrados en `api/src/registry.js` con sus auth-classes originales (`getUserRole` L, `getPublicAccount` N, OTP L, + callables de auth.js según inventario explore §1). authVerification.js ya viene portado del cambio pausado — solo swap shim.
  - **Files**: modified `functions/auth.js`, modified `functions/otp.js`, modified `functions/services/authVerification.js`, modified `api/src/registry.js`
  - **Refs**: design:D2 (patrón refactor), design:§8 B3, spec:endpoint-parity#complete-name-route-registry-for-all-35-callables, spec:api-contract#bearer-id-token-to-context-auth-parity (getPublicAccount N), spec:resilience#otp-verify-attempt-control-fail-closed
  - **Acceptance**: `node --check` los 3 archivos; contract tests (T1.8) siguen GREEN; registro de los callables presentes responde 401 sin token y no 404/500.
  - **Deps**: T1.8, T2.4, T3.1

- [x] **T3.3** — Tests de handlers OTP/auth re-apuntados a handlers puros (jest + emulador, sin `firebase-functions-test` wrapper): `functions/tests/integration/otp.test.js` — send (1/60s, cooldown message `Esperá Ns…`, resetRateLimit en fallo de envío), verify (TTL 10min, 5 intentos, hash-only, uid-mismatch, emailVerified update, códigos/mensajes originales); authVerification (`requireVerifiedClient`).
  - **Files**: modified `functions/tests/integration/otp.test.js` (o path existente re-apuntado), modified `functions/tests/integration/auth.test.js` (si aplica)
  - **Refs**: design:§6 (fila 3), spec:resilience#otp-send-rate-limit-1-60s-fail-closed (scenario: second send rejected), spec:resilience#otp-verify-attempt-control-fail-closed (scenario: attempts and expiry), spec:endpoint-parity#complete-name-route-registry-for-all-35-callables (response shape parity OTP)
  - **Acceptance**: `npm --prefix functions run test:integration` GREEN para otp/auth.
  - **Deps**: T3.2

- [x] **T3.4** — 🔒 **GATE B3 (slice vertical)**: smoke end-to-end local del flujo OTP contra `vercel dev` + emuladores: registrar usuario (Auth emulator) → `sendOtpVerification` → email simulado/log → `verifyOtpCode` → segundo send dentro de ventana → 429 resource-exhausted.
  - **Files**: — (ejecución manual/script; notas en el reporte del gate)
  - **Refs**: design:§8 B3, spec:operations#local-dev-flow-with-emulators (preparación), spec:resilience#otp-send-rate-limit-1-60s-fail-closed
  - **Acceptance**: los 5 pasos del flujo se cumplen contra el API local. **BLOCKING: no se portan dominios restantes hasta pasar esta gate** — si el stack falla acá, el fallo es barato de arreglar.
  - **Deps**: T3.3

## B4 — Callables restantes (refactor mecánico + registro completo) · 5 tasks

> ⚠️ Riesgo concentrado: refactor mecánico de 12 módulos (142 ocurrencias HttpsError contadas en D2). Red de seguridad = contract tests (T1.8) + resilience tests (T2.4) + slice (B3) ya GREEN. Prohibido portar sin esa red.

- [x] **T4.1** — ⚠️ **Refactor mecánico batch A**: extraer `handler(data, context)` puro + swap shim HttpsError en `accounts.js`, `admin.js`, `purchases.js`, `recharges.js`; eliminar `runWith`/`onCall`; registrar en registry con auth-classes del spec (AD/SA/L según tabla); `instanceof functions.https.HttpsError` (sites en accounts.js:144, admin.js:208, purchases.js:142) → `instanceof HttpsError` del shim.
  - **Files**: modified `functions/accounts.js`, modified `functions/admin.js`, modified `functions/purchases.js`, modified `functions/recharges.js`, modified `api/src/registry.js`
  - **Refs**: design:D2, design:§8 B4, spec:endpoint-parity#complete-name-route-registry-for-all-35-callables, spec:endpoint-parity (scenario: auth-class parity spot checks)
  - **Acceptance**: `npm run test:api` GREEN + `node --check` los 4 archivos + smoke curl: cada callable registrado responde 401 sin token (no 404/500); diff de los handlers solo contiene extracción/swap (revisión humana del diff — sin cambios de lógica de negocio).
  - **Deps**: T3.4

- [x] **T4.2** — ⚠️ **Refactor mecánico batch B**: mismo patrón en `roulette.js`, `email.js`, `email-imap.js`, `telegram.js` (callables únicamente — el webhook raw se trata en T5.3), `tenants.js`; registrar en registry (incluye los callables sin frontend callers portados por decisión: `sendTestTelegram`, `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess`; `getUserRole` ya en B3).
  - **Files**: modified `functions/roulette.js`, modified `functions/email.js`, modified `functions/email-imap.js`, modified `functions/telegram.js`, modified `functions/tenants.js`, modified `api/src/registry.js`
  - **Refs**: design:D2, design:§8 B4, spec:endpoint-parity#complete-name-route-registry-for-all-35-callables (scenario: console-only callables remain reachable), spec:config-secrets#per-tenant-smtp-imap-resolution-with-zero-migration, spec:config-secrets#missing-secret-behavior-clear-failure-tenant-isolation
  - **Acceptance**: igual que T4.1 (contract tests GREEN + node --check + smoke 401). Los 6 console-only callables ejecutan con credenciales manuales sin comportamiento silenciosamente dropeado.
  - **Deps**: T4.1

- [x] **T4.3** — Completar registry: las 34 rutas del spec endpoint-parity + EXCLUDED (migrateCustomersTenantId) + auth-classes verificadas contra la tabla; test de completitud.
  - **Files**: modified `api/src/registry.js`, modified `api/tests/registry.test.js`
  - **Refs**: spec:endpoint-parity#complete-name-route-registry-for-all-35-callables (scenario: registry completeness), design:§5 (38 entradas + EXCLUDED)
  - **Acceptance**: `registry.test.js` itera la lista completa del spec: ninguna ruta devuelve 404/501 "not implemented" con request bien formado (auth mock); `POST /api/migrateCustomersTenantId` → 404 con message `Operación no disponible`, sin escritura Firestore; `POST /api/nonexistent` → 404 not-found.
  - **Deps**: T4.2

- [x] **T4.4** — Tests de handlers purchases/recharges/roulette re-apuntados a handlers puros (jest + emulador): purchases (idempotencia con key → una compra; defensa balanceTransactions set determinístico; monitores no rompen), recharges (trio create/process/check parity de shapes), roulette básica; authVerification wiring.
  - **Files**: modified `functions/tests/integration/purchases.test.js` (o re-apuntado), new/modified tests de recharges/roulette según inventario existente en `functions/tests/`
  - **Refs**: design:§6 (fila 3), spec:resilience#purchase-recharge-idempotency-fail-closed-semantics-unchanged (scenario: duplicate submission charges once), spec:non-functional#gcp-monitoring-is-a-no-op-that-cannot-break-purchases (scenario: purchase succeeds without monitoring)
  - **Acceptance**: `npm --prefix functions run test:integration` GREEN.
  - **Deps**: T4.1, T2.4

- [x] **T4.5** — 🔒 Cleanup estático de dependencias: eliminar `functions/index.js` (entry Firebase muerto); podar `functions/package.json` (quitar firebase-functions, ioredis, @google-cloud/monitoring de deps y firebase-functions-test de devDeps una vez los tests re-apuntados no lo usen); **GATE estático**: `rg 'firebase-functions' functions/ api/ -g '!node_modules' -g '!package-lock.json'` → 0 y `rg 'ioredis' functions/ api/ -g '!node_modules'` → 0.
  - **Files**: deleted `functions/index.js`, modified `functions/package.json`
  - **Refs**: design:D2, design:D4, design:§4 (file table: functions/index.js Delete)
  - **Acceptance**: los dos `rg` → 0; `npm --prefix functions run test:all` sigue GREEN (jest no depende de firebase-functions-test); `npm run test:api` GREEN. `firebase.json` queda inerte (no se toca).
  - **Deps**: T4.3, T4.4

## B5 — Triggers (4) + telegramWebhook raw · 5 tasks

> Objetivo: reemplazar los 4 triggers con endpoints post-write + check-and-set `notifiedAt`/`resolvedNotifiedAt` (dos campos separados en tickets — corrección D8) y arreglar el webhook (secret estático + replay Firestore + 200 en replay).

- [x] **T5.1** — Crear `functions/services/notificationTriggers.js`: `notifyNewRechargeOnce(rechargeId)`, `notifyTicketCreatedOnce(ticketId)`, `notifyTicketResolvedOnce(ticketId)` (cada una: server re-read del doc → transacción check-and-set del flag → envío fire-and-forget después del commit con template literal del trigger original) y handler `onUsuarioCreado(data, context)` (upsert `users/{uid}` = {email, tenantId:null, role:null, createdAt: serverTimestamp} con `context.auth.uid` verificado). Campos: recharges.`notifiedAt`, tickets.`notifiedAt` (T3), tickets.`resolvedNotifiedAt` (T4 — independiente de T3); status guard `resolved` en T4; `buildTicketResponseEmail` para el email de T4.
  - **Files**: new `functions/services/notificationTriggers.js` (+ extracción: modified `functions/admin.js`, `functions/recharges.js`, `functions/tenants.js` — cuerpos de triggers removidos de sus módulos de origen)
  - **Refs**: design:D8, spec:triggers#t1-onusuario creado-replaces-auth-trigger-onusercreated, spec:triggers#t2-notification-folded-into-create-rechargerequest-plus-onnuevarecarga-endpoint-for-the-direct-write-path, spec:triggers#t3-onticketcreated-replaces-firestore-trigger-on-tickets-create, spec:triggers#onticketupdated-replaces-firestore-trigger-on-ticket-status-change, spec:triggers#notification-content-parity-across-all-four-replacements
  - **Acceptance**: cubierto por T5.5.
  - **Deps**: T4.2

- [x] **T5.2** — Registrar los 4 endpoints post-write en `api/src/registry.js` (auth L / bearer): `onUsuarioCreado`, `onNuevaRecarga`, `onTicketCreated`, `onTicketUpdated`.
  - **Files**: modified `api/src/registry.js`
  - **Refs**: spec:triggers (4 requirements), spec:endpoint-parity#complete-name-route-registry-for-all-35-callables (clase bearer)
  - **Acceptance**: contract test: los 4 responden 401 sin token; con token válido y payload inválido → manejo de not-found/no-op según parity, nunca 500 leak.
  - **Deps**: T5.1

- [x] **T5.3** — Port `telegramWebhook` como ruta raw (`raw:true` en registry, `(req,res)` sin envelope): **fix mandatado por spec** — comparación constant-time (`timingSafeEqual` de `utils/crypto.js`) del header `x-telegram-bot-api-secret-token` contra env `TELEGRAM_WEBHOOK_SECRET` (el HMAC-del-body actual nunca funcionó — R9); replay cache Firestore (`telegram_webhook_replay/{update_id}`, create transaccional SETNX, 24h); **replay responde 200 'OK'** (Telegram deja de reintentar); resto del handler literal (timestamp window 5min, token flow, escrituras `tenants/{t}/secrets/telegram` y `resellers.telegramChatId`).
  - **Files**: modified `functions/telegram.js`, modified `api/src/registry.js`
  - **Refs**: design:D9, spec:endpoint-parity#telegramwebhook-raw-route-parity, spec:security#webhook-authentication-and-replay-protection
  - **Acceptance**: cubierto por T5.5; manual: wrong secret → 401/403 sin escritura; replay mismo update_id → 200 sin segundo side effect.
  - **Deps**: T4.2, T5.1

- [x] **T5.4** — Fold T2 en el callable: `createRechargeRequest` (recharges.js) tras el `add()` llama `notifyNewRechargeOnce(ref.id)` fire-and-forget → el path callable notifica sin depender del cliente (callers disjuntos con el path cliente-directo → sin doble envío).
  - **Files**: modified `functions/recharges.js`
  - **Refs**: design:D8, spec:triggers#t2-notification-folded-into-create-rechargerequest-plus-onnuevarecarga-endpoint-for-the-direct-write-path (scenario: callable path notifies once)
  - **Acceptance**: test T5.5 (callable path → exactamente 1 telegram; response shape del callable sin campos nuevos).
  - **Deps**: T5.1, T4.1

- [x] **T5.5** — Tests triggers (jest + emulador) `functions/tests/integration/notificationTriggers.test.js`: check-and-set double-call → no-op (doble invoke T2/T3/T4 no duplica); **T4 `resolvedNotifiedAt` independiente de T3** (ticket creado→notifiedAt seteado; resolver→resolvedNotifiedAt seteado y envía); status guard (open → no envía); golden-content (templates T2/T3/T4 + email comparados byte-a-byte contra los triggers originales); server re-read (payload no confiable; ticket inexistente → no envío); T1 idempotente (doble call → mismo doc único).
  - **Files**: new `functions/tests/integration/notificationTriggers.test.js` (+ webhook route tests en `functions/tests/integration/telegram.test.js`; regression ImapFlow en `functions/tests/integration/imap.test.js`; guard de exports actualizado)
  - **Refs**: design:§6 (fila 4), spec:triggers (scenarios de double invocation, server re-reads, non-resolved guard, golden-content)
  - **Acceptance**: `npm --prefix functions run test:integration` GREEN.
  - **Deps**: T5.2, T5.3, T5.4

## B6 — Frontend adapter + swap de call-sites · 5 tasks

- [x] **T6.1** — Crear `src/services/apiClient.ts`: `customCallable<Res>(name, data?)` — base `import.meta.env.VITE_API_URL || ''` (fallback same-origin `/api`); `Authorization: Bearer <getIdToken()>` solo si `auth.currentUser`; body `{data}`; timeout 70s AbortController → reject `code:'functions/deadline-exceeded'`; 2xx → resolve `{data: body.result}`; non-2xx → parse `{error:{code,message}}` → reject Error con `.code='functions/'+code`; red caída/JSON inválido → `functions/unavailable` mensaje friendly.
  - **Files**: new `src/services/apiClient.ts`
  - **Refs**: design:D12, spec:frontend-adapter#customcallable-replicates-the-httpscallable-client-contract, spec:frontend-adapter#error-object-parity, spec:frontend-adapter#api-base-url-from-environment
  - **Acceptance**: cubierto por T6.2.
  - **Deps**: T1.8 (contract congelado), T5.x puede correr en paralelo — no depende de B5

- [x] **T6.2** — Tests vitest del adapter `src/services/__tests__/apiClient.test.ts`: success unwrap (`{data}` destructuring intacto); error `.code==='functions/permission-denied'` + message original sin sufijos; 70s timeout → `functions/deadline-exceeded`; sin header Authorization cuando no hay sesión (público); network down → `functions/unavailable`; `VITE_API_URL` seteado → URL absoluta, unset → same-origin `/api`.
  - **Files**: new `src/services/__tests__/apiClient.test.ts`
  - **Refs**: design:§6 (fila 5), spec:frontend-adapter#customcallable-replicates-the-httpscallable-client-contract, spec:frontend-adapter#error-object-parity (scenarios), spec:frontend-adapter#api-base-url-from-environment (scenario: dev uses same origin)
  - **Acceptance**: `npm run test:run` GREEN.
  - **Deps**: T6.1

- [x] **T6.3** — Swap de los 31 call-sites `httpsCallable` → `customCallable` en 8 archivos (marketplace.ts ×19, Recharges.tsx ×3, useRoulette.ts ×2, RechargeModal.tsx ×2, auth.ts ×2 OTP, BatchImportModal.tsx ×1, Clientes.tsx ×1, VerCuenta.tsx ×1 — auth none); eliminar `getFunctions` + export `functions` de `src/services/firebase.ts`; patrón 2 líneas por site sin cambios de lógica.
  - **Files**: modified `src/services/marketplace.ts`, modified `src/pages/admin/Recharges.tsx`, modified `src/hooks/useRoulette.ts`, modified `src/components/RechargeModal.tsx`, modified `src/services/auth.ts`, modified `src/components/admin/BatchImportModal.tsx`, modified `src/pages/admin/Clientes.tsx`, modified `src/pages/public/VerCuenta.tsx`, modified `src/services/firebase.ts`
  - **Refs**: design:D12, spec:frontend-adapter#call-site-coverage-all-31-sites-in-8-files-zero-leftovers (scenario: critical screens behave identically)
  - **Acceptance**: ver T6.5 (gate de cobertura).
  - **Deps**: T6.1

- [x] **T6.4** — Agregar las 4 llamadas post-write (fire-and-forget `.catch(noop)`): T1 en `auth.ts` register() tras `setDoc(customers/{uid})` → `customCallable('onUsuarioCreado', {})`; T2 en `firestore.ts:441` tras `addDoc` recharges → `customCallable('onNuevaRecarga', {rechargeId})`; T3 en `marketplace.ts:335` tras `addDoc` tickets → `customCallable('onTicketCreated', {ticketId})`; T4 en `marketplace.ts:378` **solo si `data.status === 'resolved'`** → `customCallable('onTicketUpdated', {ticketId})`.
  - **Files**: modified `src/services/auth.ts`, modified `src/services/firestore.ts`, modified `src/services/marketplace.ts`
  - **Refs**: design:D12 (post-write calls), spec:triggers (T1–T4 client-call clauses)
  - **Acceptance**: ver T6.5; manual: resolver un ticket dispara exactamente UNA llamada `onTicketUpdated` (devtools).
  - **Deps**: T6.3, T5.2

- [x] **T6.5** — 🔒 **GATE frontend coverage**: `rg 'httpsCallable|getFunctions\(' src/` → **0** (excluyendo mocks de test); count de `customCallable(` en `src/` ≥ 31 + 4; `npm run typecheck` GREEN; `npm run lint` GREEN; `npm run test:run` GREEN. Ninguna pantalla modifica su lógica más allá del swap del helper.
   - **Reabierta L39–L43**: el check histórico se preserva en apply-progress; el criterio global lint no se satisface actualmente (182 errores/32 warnings). Selección verde no reemplaza este requisito.
   - **Cerrada LOCAL L44–L48**: lint global0/0, typecheck y53/501 frontend PASS;
     cero SDK callables productivos,40 invocaciones HTTP contadas (customCallable/
     customAdminCallable, excluidas dos definiciones del adapter). Las ampliaciones
     financieras/UI posteriores tienen aprobación/evidencia propia L1–L48; no se
     afirma que el árbol masivo sea sólo un swap. No habilita gates B8 de dominio.
  - **Files**: — (verificación)
  - **Refs**: spec:frontend-adapter#call-site-coverage-all-31-sites-in-8-files-zero-leftovers (scenario: static coverage gate), design:D12 (gate estático)
  - **Acceptance**: los 4 checks en verde. **BLOCKING para B8 Gate D** (no cortar el front sin este gate).
  - **Deps**: T6.2, T6.4

## B7 — Env/secrets + local dev + auditorías estáticas · 4 tasks

- [x] **T7.1** — SA mínima + env vars Vercel (manual, checklist ejecutable): crear SA dedicada en `ejstore-web` con SOLO `Firebase Authentication Admin` + `Cloud Datastore User` (Firestore) + `Secret Manager Secret Accessor`; generar key; setear en Vercel: `FIREBASE_SERVICE_ACCOUNT` (JSON crudo), `GOOGLE_CLOUD_PROJECT=ejstore-web`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `SKIP_GCP_MONITORING=1`, `ALLOWED_ORIGINS` (csv, si aplica custom domain).
  - **Files**: — (consola GCP + Vercel dashboard; `api/.env.example` ya documenta las vars) · checklist ejecutable: `openspec/changes/migracion-functions-vercel/pre-flight.md` (T7.1+T7.2; sin credenciales en la máquina → la ejecución manual queda para el pre-flight de B8/T8.1)
  - **Refs**: design:D11, design:§7 pre-flight, spec:config-secrets#service-account-key-from-environment, spec:config-secrets#google-cloud-project-pinned-to-ejstore-web, spec:security#least-privilege-service-account, spec:config-secrets#telegram-bot-credentials
  - **Acceptance**: privilege review: la SA tiene exactamente los 3 roles; drill de rotación documentado (new key → env swap → redeploy); sin `GOOGLE_CLOUD_PROJECT` un test de secretManager falla (regression guard del bug secretManager.js:21).
  - **Deps**: T4.5

- [x] **T7.2** — TTL policies manuales (pre-flight, consola Firestore): crear policies de expiración sobre `rate_limits.expiresAt`, `idempotency.expiresAt`, `telegram_webhook_replay.expiresAt`. Son limpieza de docs huérfanos — la corrección NO depende de ellas (filtro read-side), pero se configuran antes del cutover.
  - **Files**: — (consola Firestore) · docs con los 4 campos verbatim del código (+`otpVerifications.expiresAt` recomendada): `openspec/changes/migracion-functions-vercel/pre-flight.md`
  - **Refs**: design:D6, design:D7, design:D9, design:§7 pre-flight, design:§9 (nota no bloqueante TTL)
  - **Acceptance**: 3 policies visibles en consola; doc de prueba con expiresAt pasado desaparece (o se marca) dentro de la ventana policy.
  - **Deps**: T5.3

- [x] **T7.3** — Local dev flow verificado + doc: layout `.env.local` raíz (emulador hosts, GOOGLE_CLOUD_PROJECT, TELEGRAM_* locales con `TELEGRAM_WEBHOOK_SECRET=devsecret`, VITE_FIREBASE_* existentes); flujo `firebase emulators:start --only firestore,auth` (o `seed-emulators.mjs`) + `vercel dev` (VITE_API_URL unset → same-origin); documentar diferencias: sin emulador de functions, SMTP/IMAP locales → failed-precondition esperado, webhook requiere tunnel (ngrok/cloudflared).
  - **Files**: new `docs/local-dev.md`, new `scripts/dev-api.cjs`, new `.env.local` (gitignored), modified `package.json` (`dev:api` → node entry validado sin credenciales; `dev:api:vercel` conserva el flujo D16), reference `api/.env.example`
  - **Estado**: happy path local end-to-end (health → register → getUserRole → purchase) GREEN contra `dev:api` + emuladores sin credenciales GCP (evidence en apply-progress); camino `vercel dev` documentado, requiere `vercel login`+`vercel link` (sin credenciales en la máquina → re-verificar en pre-flight B8)
  - **Refs**: design:D16, spec:operations#local-dev-flow-with-emulators (scenarios: full local happy path, what differs locally)
  - **Acceptance**: happy path local (register → getUserRole → purchase) end-to-end sin credenciales GCP; notas de diferencias publicadas.
  - **Deps**: T6.5

- [x] **T7.4** — 🔒 Auditorías estáticas de seguridad (pre-deploy): (a) **bundle audit front**: build de producción + grep de `dist/` por `PRIVATE KEY`, `service_account`, patrones de bot token, SMTP passwords → 0; (b) **rules diff gate**: `git diff firestore.rules firestore.indexes.json` → vacío; intento cliente de leer `tenants/t1/secrets/smtp` sigue denegado; (c) **.vercelignore re-check**: `functions/.env` (bot token real) fuera del bundle; (d) **log hygiene**: grep de smoke logs por `Bearer `, `-----BEGIN`, token patterns, OTP 6 dígitos plaintext → 0.
  - **Files**: — (verificación; sin cambios de código) · fix de defensa en profundidad: `.vercelignore` + `.env`/`.env.local`/`.env.production`/`api/.env` (mismo rationale que `functions/.env` en D4)
  - **Estado**: (a)–(d) GREEN con evidence en apply-progress. Nota: (a) sin rebuild de front (regla de repo: no build) → grep sobre `dist/` pre-existente + auditoría a nivel fuente de todo lo que alimenta el bundle (claves `VITE_*` enumeradas = solo config pública Firebase + `VITE_API_URL`; token real de `functions/.env` ausente del set shippable: 0 matches con `grep -F`).
  - **Refs**: spec:security#no-secrets-in-the-client, spec:security#deny-all-firestore-rules-unchanged, spec:security#token-and-secret-hygiene-in-logs, spec:non-functional#no-data-migration, spec:security#exact-cors-allowlist (verificación del allowlist runtime en Gate A)
  - **Acceptance**: (a)–(d) en verde. **BLOCKING para deploy de producción (B8)**.
  - **Deps**: T6.5, T1.1, T7.1

## B8 — Cutover Gates A–F (secuencial, gated) · 9 tasks

> ⚠️ Secuencia estricta: gate roja = no se ejecuta el paso siguiente. Rollback: pre-Gate-D fix-forward Vercel; Gate D→delete = redeploy Vercel anterior + revert Hosting; post-delete = solo fix-forward.

- [x] **T8.1** — Pre-flight final: confirmar ubicación de Firestore en consola (R4 — iad1 vs nam5/southamerica-east1; ajustar sólo si está claramente mal); confirmar `ALLOWED_ORIGINS` (custom domain si existe); presupuesto de deploys consciente (100/día — no quemar antes de Gate F); inventario pre-generado de functions a delete (explore §1).
  - **Files**: — (consola + checklist)
  - **Refs**: design:§7 pre-flight, spec:operations#cutover-sequence-with-explicit-gates (step 1), spec:non-functional#latency-expectations-documented-and-accepted, spec:non-functional#deploy-budget-for-cutover-and-rollback
  - **Acceptance**: Firestore location anotada; lista de functions a delete generada y guardada; ALLOWED_ORIGINS confirmado.
  - **Deps**: T7.1, T7.2, T7.4
  - **Status B8-P1 (2026-10-29)**: ✅ ejecutado — SA con exactamente 3 roles; env vars Vercel (production+preview) seteadas con valores reales (estaban vacías — re-seteadas en este batch, ver apply-progress B8-P1); ALLOWED_ORIGINS = defaults (`ejstore-web.web.app`/`.firebaseapp.com`, sin custom domain); regiones coherentes iad1; presupuesto deploys: 7 usados de 100 hoy; inventario de delete = explore §1. ⚠️ TTL policies BLOCKED por billing (no crítico — design §9 read-side filtering).

- [x] **T8.2** — Deploy API a Vercel → **Gate A**: `GET /api/health` → 200 `{status:'ok'}`; probe bearer-endpoint sin token → 401 envelope `unauthenticated` (no 500); `POST /api/nonexistent` → 404; probe `migrateCustomersTenantId` con superadmin → 404 message propio.
  - **Files**: — (deploy + probes)
  - **Refs**: spec:operations#cutover-sequence-with-explicit-gates (step 2), spec:api-contract#health-endpoint-for-smoke-gates, spec:endpoint-parity#excluded-callable-migratecustomers-tenantid
  - **Acceptance**: los 4 probes en verde. Gate roja → fix-forward y re-deploy, NO avanzar.
  - **Deps**: T8.1
  - **Status B8-P1 (2026-10-29)**: ✅ **GATE A VERDE** en `https://ejstore-api.vercel.app`. Los 4 probes GREEN: health 200 `{"status":"ok"}`; getUserRole sin token → 401 `unauthenticated` envelope; `/api/nonexistent` → 404; `migrateCustomersTenantId` → 404 "Operación no disponible" (excluded pre-auth: corre ANTES de auth → idéntico 404 con/sin superadmin). Fix-forward durante Gate A: `.vercelignore` `src/`→`/src/` (excluía `api/src/`); env vars Vercel re-seteadas (estaban vacías); entry `api.cjs` en raíz + deps runtime en `package.json` raíz (nft resolution — detalle en apply-progress B8-P1). Extras: CORS preflight+POST desde `https://ejstore-web.web.app` → ACAO correcto (origin malicioso sin ACAO); probes autenticados con idToken real (SA custom token → identitytoolkit): `getUserRole` 200 `{role:null,…}`, `loadCustomerBalance` 403 permission-denied.

- [ ] **T8.3** — Escribir y correr Cypress smoke `cypress/e2e/migration-smoke.cy.js`: login→getUserRole (role load), purchase (`processPurchase`), recharge trio (request/approve/payment check), OTP send/verify → **Gate B (domain smoke)** contra el API desplegado (además de sendTestTelegram y sendTestEmail manuales).
  - **Files**: new `cypress/e2e/migration-smoke.cy.js`
  - **Refs**: spec:operations#cutover-sequence-with-explicit-gates (step 3), spec:endpoint-parity#complete-name-route-registry-for-all-35-callables (scenario: response shape parity), spec:resilience#existing-non-otp-enforcement-scope-preserved (scenario: no accidental new throttling — el smoke completo no debe ver 429 fuera de OTP send)
  - **Acceptance**: `npm run test:e2e -- --spec cypress/e2e/migration-smoke.cy.js` GREEN + telegram/email test manuales OK. Gate roja → NO ejecutar steps 4–8.
  - **Deps**: T8.2
  - **Status B8-P1 (2026-10-29)**: ⏳ PARCIAL — smoke de contrato API contra prod GREEN (idToken real minted vía SA: `getUserRole` 200, `loadCustomerBalance` 403 correcto; sin 429 fuera de OTP). El smoke Cypress de dominio (login/purchase/recharge/OTP vía SPA) requiere el corte de front (T8.5/Gate D) y datos/usuarios reales → **pending-user** con el hosting apuntando al API nuevo.

- [ ] **T8.4** — **Gate C**: `setWebhook?url=https://<api>/api/telegramWebhook&secret_token=$TELEGRAM_WEBHOOK_SECRET` (Telegram Bot API); verificar `getWebhookInfo` muestra la URL nueva; probar link flow real (vincular telegram de reseller/admin → escritura en `resellers.telegramChatId` / `tenants/{t}/secrets/telegram`).
  - **Files**: — (Telegram API + flujo manual)
  - **Refs**: design:D9 (setWebhook cutover), spec:operations#cutover-sequence-with-explicit-gates (step 3→4), spec:endpoint-parity#telegramwebhook-raw-route-parity (scenario: valid webhook update writes the same document)
  - **Acceptance**: getWebhookInfo → URL nueva + link flow escribe los docs esperados.
  - **Deps**: T8.3
  - **Status B8-P1 (2026-10-29)**: ⏳ PARCIAL — `setWebhook` OK: url=`https://ejstore-api.vercel.app/api/telegramWebhook` + secret_token (mismo valor que env Vercel); `getWebhookInfo` muestra la URL nueva, 0 pending, 0 errores. Enforcement verificado: wrong/missing secret → 401 `INVALID_SIGNATURE`; correct secret + payload inválido → 400 `INVALID_PAYLOAD` (sin side-effects). **Link flow real (vincular telegram de reseller/admin) → pending-user** (requiere interacción manual con el bot).

- [ ] **T8.5** — ⚠️ **Gate D (corte de front)**: setear `VITE_API_URL=https://<api>` en el build del Hosting + redeploy del SPA → E2E desde el dominio Hosting: register, buy, recharge, OTP, ticket create/resolve, VerCuenta público. Ver en devtools que todas las llamadas van al API Vercel.
  - **Files**: — (env de build Hosting + deploy)
  - **Refs**: design:§7 step 4, spec:operations#cutover-sequence-with-explicit-gates (step 5), spec:frontend-adapter#api-base-url-from-environment (scenario: hosting build points at vercel api), spec:frontend-adapter#call-site-coverage-all-31-sites-in-8-files-zero-leftovers (scenario: critical screens behave identically)
  - **Acceptance**: E2E completo green desde Hosting; registro de usuarios y compra reales contra el API nuevo; ticket resolve dispara exactly-1 telegram+email. Rollback disponible: revert `VITE_API_URL` + redeploy previo Hosting + redeploy previo Vercel.
  - **Deps**: T6.5, T8.4
  - **Status B8-P1 (2026-10-29)**: ⏳ PARCIAL — CORS del API verificado desde `https://ejstore-web.web.app` (preflight 204 + ACAO; origin malicioso sin ACAO). **Corte de front pending-user**: `VITE_API_URL=https://ejstore-api.vercel.app` en el build de Hosting + redeploy del SPA (regla repo prohíbe build local; cd.yml de CI no setea VITE_API_URL y `.env.production` está gitignored). Instrucciones exactas en apply-progress B8-P1.

- [ ] **T8.6** — **Gate E: observación 48h** (D15): registrar observe report — errores 5xx por endpoint (logs Vercel), telegram/email llegando (notificaciones de recharges/tickets), cold-start p95 medido en primer purchase tras idle, flujo IMAP (`extraerCodigo`) probado al menos una vez.
  - **Files**: — (observación; notas en reporte)
  - **Refs**: design:D15, spec:operations#cutover-sequence-with-explicit-gates (step 6), spec:non-functional#latency-expectations-documented-and-accepted (scenario: cold-start measured)
  - **Acceptance**: 48h sin Sev-1; 5xx estables; notificaciones fluyendo; cold-start cuantificado y aceptado. **NO se saltea la ventana** — Gate E verde es requisito del paso 8.7.
  - **Deps**: T8.5

- [ ] **T8.7** — 🔒 **CHECKPOINT HUMANO — confirmación explícita del usuario** (gate bloqueante): preguntar al usuario en ese momento; sin su "sí" explícito, NO ejecutar T8.8 y el cambio NO se considera completo (verify falla este criterio). No se saltea jamás.
  - **Files**: —
  - **Refs**: spec:operations#cutover-sequence-with-explicit-gates (step 7, scenario: delete blocked without confirmation), proposal §2.10 (anti-zombi R7)
  - **Acceptance**: confirmación explícita registrada en la conversación antes de proceder.
  - **Deps**: T8.6

- [ ] **T8.8** — ⚠️ **IRREVERSIBLE — `firebase functions:delete`** de TODAS las functions legacy (lista de T8.1; funciona con billing off) → **Gate F**: `firebase functions:list` vacío + test anti-zombie: crear ticket + resolver ticket → exactamente 1 telegram y 1 email por evento (prueba que ningún trigger zombi se duplicó con los endpoints nuevos).
  - **Files**: — (Firebase CLI)
  - **Refs**: spec:operations#cutover-sequence-with-explicit-gates (step 8, scenario: post-delete zombie check), design:§7 step 7
  - **Acceptance**: `firebase functions:list` vacío; anti-zombie green (exactly-once). Post-delete: rollback es solo fix-forward (redeploy Vercel previo) — functions NO se restauran.
  - **Deps**: T8.7 (confirmación explícita — OBLIGATORIA)

- [ ] **T8.9** — Post-cutover cleanup + follow-up: ajustar criterios de `openspec/changes/compra-diamantes-freefire/tasks.md` (B1.3/B4 asumen `firebase functions:list` → ahora Vercel; no bloqueante); corrección de criteria: `firebase functions:delete` ejecutado tras confirmación; repo gates finales en verde: `npm run lint` + `npm run typecheck` + `npm run test:run` + `npm --prefix functions run test:all` + `npm run test:api`. (Delete de `functions/` fuente y deps huérfanas es cleanup posterior libre — ya sin deploy posible, no es riesgo.)
  - **Files**: modified `openspec/changes/compra-diamantes-freefire/tasks.md`
  - **Refs**: proposal §4 (follow-up), design:§7 (cleanup post-Gate-F), spec:operations#cutover-sequence-with-explicit-gates (completitud)
  - **Acceptance**: los 5 gates del repo verdes; criterios de compra-diamantes actualizados; checklist de acceptance de proposal.md 100% tildado.
  - **Deps**: T8.8

---

## Resumen de trazabilidad (batches → gates)

| Batch | Tasks | Gate de salida | Specs cubiertas |
|---|---|---|---|
| B1 Skeleton+contrato | 8 | 🔒 `npm run test:api` GREEN (T1.8) — blocking | api-contract (4 reqs), security#cors, endpoint-parity#excluded |
| B2 Resilience | 4 | 🔒 integration tests GREEN (T2.4) — blocking | resilience (5 reqs), non-functional (3) |
| B3 Slice OTP | 4 | 🔒 slice emulador GREEN (T3.4) — blocking | resilience#otp (2), endpoint-parity, config-secrets#telegram |
| B4 Callables | 5 | 🔒 static gate `rg firebase-functions → 0` (T4.5) | endpoint-parity#registry (3), config-secrets (2), non-functional (2) |
| B5 Triggers+webhook | 5 | 🔒 triggers tests GREEN (T5.5) | triggers (5 reqs), security#webhook, endpoint-parity#raw |
| B6 Frontend | 5 | 🔒 coverage gate zero httpsCallable (T6.5) — blocking | frontend-adapter (4 reqs) |
| B7 Env+dev+audits | 4 | 🔒 auditorías (a)–(d) (T7.4) — blocking | config-secrets (3), security (3), operations#local-dev, non-functional#no-migration |
| B8 Cutover | 9 | Gates A→F; ⚠️ T8.7 confirmación humana bloquea T8.8 | operations#cutover (3 reqs), non-functional (3) |

**Orden de implementación racional** (retiro temprano de riesgo): B1 → B2 → B3 → B4 → B5 → B6 (T6.1–T6.2 pueden paralelizarse con B4/B5 una vez B1 verde) → B7 → B8. Las tres "redes de seguridad" (T1.8 contract, T2.4 resilience, T3.4 slice) son BLOCKING: el refactor mecánico de 142 ocurrencias HttpsError (T4.1/T4.2) y el corte de front (T8.5) no se ejecutan sin ellas verdes.

**Open questions**: 0 bloqueantes (resueltas en design §9: región default iad1, TTL manual pre-flight, divergencia body-sin-data documentada en D14).

## Seguimiento local — caminos servidor / fallos y recuperación · 2026-11-29

Asignación explícita del usuario posterior a D8/D12: reemplaza fire-and-forget y
marcadores pre-envío por intentos awaited y recuperación por canal. Evidencia,
contratos y límites en `apply-progress.md`, apartado del mismo nombre. Esto NO
marca gates de publicación B8 ni confirma el estado de producción.

- [x] **L1** — Recarga confirmada conserva éxito ante fallo del aviso; se espera
  el intento y los replays/pending existentes permiten recuperar sin otra recarga.
- [x] **L2** — Notificaciones con reserva transaccional temporal, receipts por
  canal después del éxito, validación Telegram/email y endpoints con ownership/claims.
- [x] **L3** — Crear tickets / confirmar cierre por endpoints autenticados;
  resolución admin aguardada, whitelist y tenant check en la transacción de escritura.
- [x] **L4** — Bootstrap de usuario esperado en registro, login contraseña y Google,
  retry acotado y create atómico sin resetear asignaciones concurrentes.
- [x] **L5** — Pruebas locales con proveedores simulados: fallos/recuperación,
  concurrencia, tenant access y fallo ambiguo con duplicado posible explícito.

## Seguimiento local — cierre de escrituras directas de tickets · 2026-11-29

Asignación explícita siguiente a L1–L5. Reemplaza sólo para tickets el criterio
histórico de rules sin cambios (T7.4 / security spec). No completa gates B8 ni
autoriza promoción del CONTRACT de inventario/enlaces públicos.

- [x] **L6** — Inventariar altas/cierres cliente y reseller, respuesta/credenciales
  admin, ausencia de borrado SPA, queries y fuentes distintas de rol/tenant.
- [x] **L7** — Denegar create/update/delete cliente de tickets para todos los roles,
  conservando las lecturas y todas las reglas ajenas al bloque.
- [x] **L8** — Matriz real Firestore emulator: writes adulterados, roles/claims,
  ownership/tenant, batch/transacciones, consultas autorizadas/denegadas y
  reproducción de la brecha histórica. Baseline congelada y candidato sin reabrir tickets.
- [x] **L9** — Revalidar backend/API/adapter locales; registrar compatibilidad,
  orden API → SPA → reglas, riesgo clientes viejos y límites de integración.
- [x] **Seguimiento de producto independiente (núcleo local)** — Membresía customer
  server-only, bootstrap transaccional y cierre de mutaciones cliente; tickets y
  API de recargas verifican procedencia. Ver L10–L14 y límites pendientes abajo.
- [ ] **Publicación coordinada** — Revisión/integración del árbol sucio, artefactos
  y autorización separada para API/SPA/reglas. Estado remoto NO verificado aquí.

## Seguimiento local — membresía customer autoritativa · 2026-11-30

- [x] **L10** — Rastrear claims reales, registry público/URL, customers/users,
  bootstrap, APIs/admin y consumidores; elegir asignación separada server-only.
- [x] **L11** — Bootstrap de customer/membresía/saldo con transacción; selección
  de tenant activo validada, identidad Auth, no promoción, replays/concurrencia,
  alta/Google/recuperación/backfill desde SPA sin escrituras cliente de membresía.
- [x] **L12** — Denegar create customer cliente; whitelist de perfil y preservar
  protecciones financieras/verificación. Reglas ajenas al bloque sin cambios.
- [x] **L13** — Tickets y API createRechargeRequest dejan de confiar en tenant
  histórico/payload. Ausencia o conflicto de membresía falla cerrado.
- [x] **L14** — Matrices reales de reglas + API/Auth/Firestore, regresiones del
  bloque anterior, gates separados de candidato/baseline y orden de release.
- [ ] **Reconciliación histórica** — Aprobar evidencia independiente por uid;
  no copiar masivamente customer.tenantId. No se modifica producción.
- [x] **Adopción consumidores L15–L18** — Compras, diamantes, ruleta, OTP y
  adaptación Wompi a membresía servidor, conservando contratos privilegiados.
- [ ] **Recargas legacy** — Cerrar por separado la ruta de escrituras directas,
  revisar beneficiarios históricos y consumers admin; no cubierto por L15–L18.
- [ ] **Reasignación explícita** — Definir política de traslado de customers
  y atribución legacy; el bootstrap no ofrece retargeting por URL/payload.

## Seguimiento local — consumidores de membresía · 2026-11-30

- [x] **L15** — Reutilizar resolver con lector transaccional; validar antes de
  idempotencia/respuestas cacheadas y en el débito de purchase/diamond/spin.
  Mantener perfiles customer propios de roles privilegiados con tenant firmado.
- [x] **L16** — OTP customer por autoridad, privilegiados por Admin Auth;
  rechazar contradicción de token/payload/OTP persistido antes de envío/verificación.
  Notificación de premio exige dueño y tenant autoritativo antes de enviar/marcar.
- [x] **L17** — Wompi admite enrollment sin claims de rol, valida claims existentes
  contra autoridad y mantiene reseller/admin/config/settlement firmados existentes.
- [x] **L18** — Matriz nueva 38 casos, regresión ampliada 312/312, P0/Wompi
  80/80, API 75/75 y frontend seleccionado 122/122. Evidencia y fallos previos en
  apply-progress. Lint global sigue rojo: 326 errores / 30 warnings; no gate global verde.
- [x] **Investigación local históricos** — Inventariar claims/asignaciones y
  registros servidor, documentar por qué registros de operaciones previas no
  prueban enrollment legítimo. Sin elegir otra fuente, backfill ni acceso remoto.
