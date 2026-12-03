# Design: migracion-functions-vercel

- **Change**: `migracion-functions-vercel`
- **Phase**: `sdd-design`
- **Backend**: `openspec`
- **Depends on**: `proposal.md`, `specs/` (9 dominios, 41 reqs, 74 scenarios), `explore.md`
- **Referencia estructural**: `/Users/esteban/streamcontrol` (api/ Express, registry, rateLimit Firestore, verifyBearer, triggers post-write en prod)

---

## 1. Technical Approach

Migrar el compute muerto de Cloud Functions (`ejstore-web`, billing off) a **Vercel Hobby** manteniendo el wire protocol de `httpsCallable` byte-compatible. Un solo serverless entry (`api/index.js`, Express) sirve `POST /api/:fn` con envelope `{data}→{result}`; los 35 handlers CJS de `functions/` se refactorizan **in place** para exportar `handler(data, context)` puros (se elimina `runWith`/`onCall`); `HttpsError` se reemplaza por un shim local (se elimina la dependencia `firebase-functions`); rate-limit e idempotencia pasan de Redis a **Firestore** con semántica sliding-window idéntica y **fail-closed** en OTP/dinero; los 4 triggers se reemplazan por endpoints post-write con `notifiedAt` transaccional; el frontend cambia `httpsCallable` por `customCallable` en 31 call-sites + 4 llamadas post-write.

Todo requisito de las 9 specs es satisfiable con las decisiones D1–D16 de abajo (mapeo req→decisión en §7).

---

## 2. Architecture Decisions

### BLOQUE1 final source review — 2026-11-30

Recharge concurrent-create naturally reproduced emulator1.20.4's exact numeric3 /
details `Transaction is invalid or closed.`. Apply the existing admin balance
pattern locally to the CREATE callback only: emulator host + exact code/details
becomes ABORTED10; real SDK rollback/backoff/five-attempt bound. No settlement or
production changes, no whole-handler/notification retries. Test-only injected
exhaustion removes randomized delay, not SDK attempts or rollback; other cases and
natural concurrency retain normal timing and existing deadlines.

Replay must also reject an explicit foreign profile tenant, even when its parent
account, owner and assignment IDs match. This closes inconsistent server metadata
without changing authoritative financial results or legacy missing-tenant behavior.
Controlled lease takeover with a paused old worker proves owner-checked cleanup
preserves a newer lease and the receipt prevents a second debit after either resumes.

### Financial durability follow-up — local source on b3f32ca (2026-11-30)

Supersedes the cache/bulk limitations below for the new financial protocol only.
Trace: Product.handleDirectPurchase -> marketplace.processPurchase -> callable
processPurchase -> purchaseService; CatalogoMayorista -> marketplace.processBulkPurchase
-> callable processBulkPurchase -> purchaseService. Both previously omitted keys.
Product diamond -> marketplace.createDiamondOrder -> diamondOrders was the only
other runtime withIdempotency caller. Wompi/recharges only import key validation;
generic idempotency helpers also have direct integration-test consumers. Internal
purchase callers are tests/P0/link-writer fixtures; no other production entry found.

Permanent identity: financialReceipts/SHA256(JSON([tenantId,key])), shared across
purchase, bulk_purchase, diamond_purchase. Binding SHA256(JSON([2,actorId,tenantId,
operation,payloadArray])) uses fixed-order arrays of service, actual wallet/target,
quantity and beneficiary label (bulk), or Free Fire target (diamond). Price, amount,
commission, email and client claims are NOT payload authority. Single uses the fresh
transactional promotionalPrice||price; bulk retains wholesalePrice||rounded base
discount, now reading commission from the transactional reseller document. No debit
formula/role change. Invalid/negative prices cannot credit a wallet via purchase;
zero remains valid, notably commission100 allowed by createReseller (admin.js).

Key protocol fin2_ reserves a new domain. Older keys, including absent/expired caches,
fail closed with IDEMPOTENCY_LEGACY_UNVERIFIABLE: absence after TTL cannot prove a
previous purchase did not commit. A reserved key with an old cache is also rejected.
Unbound existing diamond order is not promoted. No history/backfill/migration job.
Generic cache cannot execute/replay fin2_ keys. Existing generic create/code6/poll30
behavior remains for its diagnostic contract; it has no production financial caller.
HTTP purchases require a valid key; trusted internal no-key callers get a fresh
server key and a receipt, without transport-retry semantics for that invocation.

Read receipt before catalog/stock discovery for replay, AND in the financial
transaction. New receipt is create-only with debit, assignment, counters, purchase
and ledger. No completed status exists before commit. A separate transport lease
in idempotency uses atomic create (only gRPC6 loses), binding+owner and30s expiry;
losers poll receipt before sleeping, <=30 sleeps of1s plus I/O. Expired/missing
leases can be replaced only with transactional comparison and a fresh receipt
read; a paused owner resuming cannot bypass receipt uniqueness. Owner-checked
cleanup is best-effort and cannot fail committed success or delete a newer lease.
This restores low contention without making cache TTL/deletion financial authority.
SDK retries are bounded; abort writes nothing, ambiguous commit retries read the
same permanent receipt. Receipt has NO expiresAt/TTL, raw key, credential or PIN;
stores binding, actor, tenant, operation, committed financial result and allocation
IDs only. Existing rules implicitly deny this unlisted collection to ALL clients,
including superadmin; explicit real-rule tests verify get/list/create/update/delete.

Replay returns committed price/balance even after catalog repricing/cache deletion.
Membership is rechecked. Credentials are reconstructed only after purchase owner,
tenant/service and current account/profile soldTo+purchaseId checks, in a read-only
transaction. Reassignment denies credential delivery without new finance. Link tokens
come from the purchase if postcommit delivery persisted them. Failed links/notices
do not delete receipts; retries recover financial success, do not rerun external
delivery. This is not exactly-once for providers, nor an outbox/delivery recovery
feature. Missing links remain recoverable via the existing owned link endpoint.

Bulk rechecks reseller existence, tenant/isActive, context uid/role/tenant and any
contradictory users role/tenant assignment in every transaction attempt, including
replay. Reseller wallet is the existing server-only authority; no new requirement
for missing legacy users fields. Fresh service tenant/active/type, prices, balance,
account/profile optional tenant and assignment availability are checked before writes.
Path-scoped inventory proves service/profile parentage; per-parent selection counts
cannot exceed fresh availableProfiles. Discovery is advisory, capped at200 candidates
(<=400 allocation reads); qty<=50, <=104 document writes (50 profiles+50 parents+
wallet+purchase+ledger+receipt), <=50 increment transforms. Single discovery
<=40 parents*5 profiles. Suspended/expired/inactive parents cannot supply profiles.
Firestore size/time limits can still reject atomically; no claim of maximum-size
payload acceptance. All reads precede writes. Auth token verification remains an
external prerequisite, not atomic with Firestore or a new current-Auth revocation
policy. No rules opened, admin load semantics or historical production data changed.

SPA adapters persist outstanding intents in sessionStorage scoped by actual Auth
uid, endpoint, tenant, service, quantity/beneficiary/Free Fire target. Rejection or
ambiguous response preserves key across retry/remount; confirmed response clears it.
Storage failure before send fails closed; cleanup failure cannot turn confirmed
success into failed purchase. Clearing browser storage/new tabs cannot recover an
unknown old intent; user-visible new submissions use new keys and may buy again.
Local durability is per request identity, not deduplication of independent purchases.
No visual/request-field change at component callers; adapters attach fin2_ keys.

Release must coordinate API/SPA protocol cutover: old clients without a key/with
old keys fail closed. Product decision for manual legacy reconciliation remains
separate; do not mint a replacement key automatically for an ambiguous old request.

### Postcommit local follow-up — inventory, peers and purchase contention

Final review hardening: pin the already-committed inventory at966d00d as the
authority for base, previous scope and tombstones. Comparing two editable JSON
bases alone did not prevent coordinated rebasing; trusting saved.entries allowed
forged scope promotion. Explicit additionalReviewedPaths still requires human
review; this checker is not a cryptographic approval mechanism. Regeneration must
also reject reintroduced committed tombstones. Preserve the original b463d89 base.

Financial boundary remains deliberate: cache result is postbusiness, not a durable
financial request identity. Expired retained docs wait/time out until deletion;
deleted keys may execute again. Tenant:key is not actor/payload-bound. Bulk fresh
transaction reads balance but does not revalidate tenant/active prechecks; no new
claim of concurrent bulk revocation safety. These are pre-existing contracts and
need a separately scoped design decision rather than an unreviewed redesign here.

Keep inventory relative to its recorded reviewed base across commits; preserve
origins/tombstones and manifest-without-selfhash convention. Hash bytes and pinned
binary diffs for base-existing candidates; compare all metadata. Unknown paths and
changes to formerly unchanged paths need an explicit reviewed extension. Excluded
path history is retained without requiring private diagnostics in a clean snapshot.

Retain generated Data Connect SDK and its declared peers. Root Firebase11.10.0
satisfies SDK11/12 and adapter2.1.1, unlike root10.14.1. Validate eight clean ci
installs with scripts disabled, never borrow node_modules or compile native hooks.
SDK core CJS/React ESM are loadable; upstream adapter has no CJS React export.

Replace generic SETNX read-then-write transaction with atomic document create
exists:false. Only numeric gRPC6 is a lost claim; ambiguous failures stay closed.
Read done result before first sleep, retain maximum30s wait. Purchase/bulk ledger
now commits with balance/purchase/stock. No retry of business/postcommit delivery,
new outbox or persistent exactly-once claim: generic result cache remains24h and
postbusiness. Trace measured lock2–3.5s vs debit18–28ms; controlled1000ms scheduling
reproduced5s deadline failure before, not after. Keep the test deadline/assertions.

### Local follow-up L44–L48 — emulator contention and global lint (2026-11-30)

Reproduced emulator1.20.4 read invalidation: numeric gRPC3 with exact details
`Transaction is invalid or closed.`. Installed SDK retries code3 only for expired
transactions. Normalize that exact error only with FIRESTORE_EMULATOR_HOST inside
the financial callback to ABORTED10. Reuse SDK rollback/backoff/five-attempt limit;
never retry a handler or postcommit delivery. Both manual writers retain fresh
authorization per callback and permanent shared receipt. Other errors/no emulator
propagate, exhaustion commits nothing. Do not infer this from generic code3 alone.

Global lint now passes without new ignores/global rule relaxation. Shared validation
executes the real root lint as well as its selected diagnostic. Keep one local gtag
style exception to preserve the existing IArguments queue protocol. Extract Wompi
session hints to utils/wompiSession (same weak ownership); retain live ref epochs
on cleanup. Read callbacks depend on tenant/uid, never financial submissions. QR
poll cleanup cancels kickoff and interval and rejects late responses. See L44–L48
progress for root501, backend484, support42, unit149 and release limitations.

### Local follow-up L39–L43 — delivery boundary (2026-11-30)

All four workflows remain manual/read-only; CD and legacy publication are no-op.
CI retains the real global lint gate, separate from source-selected validation.
Vercel closure reuses inspectSource on working-tree text without application imports,
forbids Cloud Functions/Redis dependencies and events imports. Keep events recipe
independent. Whole-source inventory is conservative and reviewable, never automatic
staging approval; committed deletions remain tombstones without breaking clean CI.
Portable Node22 selection is external to validation; Java21+/official cached JAR
are preflight requirements. E2E release-domain command executes existing Playwright
with explicit staging configuration and rejects filters, skips, flaky or empty runs.
No remote execution is implied. See docs/delivery-closure.md for finite next gates.

### Local follow-up L34–L38 — source validation and language-correct lint (2026-11-30)

Use one source-only `npm run validate:vercel` entry for local and manual CI:
strict explicit lint selection, frontend typecheck, backend syntax, API contracts,
reviewed backend emulator selector, P0, membership and existing manual-validation
compatibility/readiness gates, plus offline workflow validation. No build/release
commands, automatic triggers, new dependencies or working-tree release SHA.
Retain additional existing committed-source/cold-start/legacy CI checks separately.

Scope TypeScript recommended to ts/tsx and CommonJS parsing to actual CJS package
sources/entries; API Vitest tests use ESM syntax. Keep JS recommended, real unused
checks and all existing ignores. The lint gate is an explicit zero-debt selection,
not a numeric baseline allowance: additions require review and no warnings pass.
Tradeoff: it prevents regressions in 37 reviewed files but cannot certify the
massive prior tree; global lint remains red and its historical acceptance criterion
is not marked satisfied. Stabilize listing callbacks by tenant/role only; do not
make financial submit/requestId lifecycle dependent on renders or data refresh.

Backend validates Jest JSON with exact case-insensitive selected-suite inventory,
nonempty passed cases and no skips/todos. Temporary report is created and cleaned
by its existing isolated runner; use invoking Node and repo-locked CLI. Fix stale
synthetic boundaries by loading actual membership/delivery implementations against
their test DB, not stubbing authorization or removing tests. Receipt assertions
follow post-provider success and keep owner/admin access denial. Events source and
packaging remain unchanged; synthetic compatibility is not release certification.

See apply-progress L34–L38 and tests/security-rules/MANUAL_VALIDATION.md for executed
commands, failures, exact scope, prerequisites and outstanding publication gates.

### Local follow-up L29–L33 — manual reseller loads (2026-11-30)

Preserve the independently traced reseller contract: administrative COP credit to
`resellers/{uid}.balance`, shared balanceTransactions history via customerId, no
actor/tenant/customer wallet debit, no transfer, fee or payment verification added.
Bulk purchases consume this reseller balance; that is a separate spending route.
There is no notification in the existing manual reseller handler, so no channel,
delivery lease or new notification policy is introduced here.

Require current enabled Admin Auth actor admin/superadmin before work and inside
each financial transaction attempt (admin scoped, superadmin global). Beneficiary
must be an enabled Auth reseller with a nonempty tenant claim, matching server
`users.role/tenantId` registry and reseller tenant mirror. Check parentTenantId and
profile uid for contradictions when present; neither optional field is invented
for older valid schemas. Missing/conflicting authority is MEMBRESIA_PENDIENTE,
without historical fallback/backfill. createReseller's actual output is tested.
isActive controls existing wholesale purchases, not a new restriction on manual
loads; Auth disabled is rejected. Firestore membership/balance reads participate
in the transaction; Auth remains external to the commit (same distributed limit).

Reuse strict integer parsing, existing safe COP balance arithmetic and the
permanent `admin_load_<sha256(JSON([actorUid,requestId]))>` ledger identity. Keep
one shared namespace with customer loads, compare operation/target/tenant/amount/
actor, and reject endpoint switches as IDEMPOTENCY_CONFLICT. New entries carry
operation customer_credit or reseller_credit; reseller also carries resellerId.
Customer replay accepts its prior tagless receipt only with no resellerId and
type admin_load. No migration of historical ledger entries is necessary or run.

SPA retains a pending UUID per actor/reseller/amount in sessionStorage, uses the
current panel session and authoritative returned newBalance, excludes overlapping
submits via ref, and does not refresh the list as part of financial success.
Failure to remove a confirmed key is housekeeping only (conservative future replay,
not a failed credit). Read/set storage failure before request fails closed. Clearing
storage or using independent browser contexts cannot recover this local intent.

Existing reseller/ledger rules already deny all client writes. Prove direct,
merge/deleteField/replace/delete/batch/transaction denial and compatible reads on
active/candidate policies; no CRUD/rules changes. API → SPA → rules remains the
publication order, with no new rules delta in this block. Old callers without a
stable requestId must refresh. Both endpoint guards must travel together on rollback
to retain cross-endpoint semantic isolation; do not roll back to unsafe writers.

### Local follow-up L24–L28 — manual customer loads (2026-11-30)

`loadCustomerBalance` retains admin/superadmin credit-only COP semantics and the
existing API route. Current enabled Admin Auth assignment is read before work and
again inside each Firestore callback. Target enrollment always uses
`requireCustomerTenant(target, tx?)`; privileged own-profile purchase exemptions
are not transferred to an administrator selecting another beneficiary.

Use `balanceTransactions/admin_load_<sha256(JSON([actorUid,requestId]))>` as both
permanent idempotency receipt and ledger. Compare tenant/target/amount/actor on
replay in the same transaction that reads authority/balance and creates the ledger.
The generic `withIdempotency` has a 24h cache and result persistence outside business;
it alone cannot bind changed payloads or guarantee atomic credit+receipt here.
This choice costs durable ledger retention but avoids a separate lock/TTL window.
No new collection, Firebase Function, deployment or actor debit is introduced.

Whole-peso input parsing/minimum and safe-number limit are preserved. Numeric
fractional prior balances use the same addition without a new rounding policy;
reverse addition tolerates <=1e-9 COP binary noise but rejects material precision
loss/overflow. Response adds the committed absolute balance and ledger id.
The customer UI persists one pending UUID per actor/target/amount in sessionStorage,
retains it on failure/remount and clears it after confirmed success. It uses a ref
to exclude overlapping submits; there is no per-transport-attempt key generation.

Ledger carries pending notification state atomically, and existing
`deliverNotification`/`attemptNotification` provide awaited lease/receipt delivery.
Replay authorizes again before recovering the Telegram channel. Routing follows
beneficiary tenant even for a global superadmin. Snapshot name/phone/email is
display-only and HTML escaped, never an authority source.

Close only balance in the customer update whitelist; keep enrollment/ticket/
recharge closures and other collections intact. Preserve the pinned historical
fixture; active/candidate policy compositions include this reviewed delta.
Auth revocation after its final read is not atomically synchronized with Firestore;
sessionStorage recovery does not cover cleared storage/new independent tabs/devices.
No generic financial exactly-once guarantee across different actor/requestIds is claimed.

### Local follow-up L15–L18 — membership consumers (2026-11-30)

User-authorized extension of enrollment follow-up; see security amendment and
`apply-progress.md` L15–L18 for actual verification and remaining scope.
`requireCustomerTenant(uid, transaction?)` reads server assignment then customer
mirror in a fixed order, usable in the same transaction that debits. Enrollment
uses that same read order. Guards before idempotency also protect cached credential
and balance responses. `assertTenantScope` rejects supplied/claimed tenant conflicts
with `permission-denied / TENANT_INVALIDO`; absent/conflicting provenance remains
`failed-precondition / MEMBRESIA_PENDIENTE`.

`requireCustomerActorTenant` preserves existing privileged own-customer-balance
flows: an admin/reseller/superadmin with no customer assignment needs a signed
tenant and matching own customer profile, never a tenant from payload. An existing
customer assignment takes precedence and must remain consistent. This does not
enroll privileged accounts, change reseller bulk balances, or permit a tenantless
superadmin to derive customer membership from a browser-selected store.

OTP routes ordinary clients through customer authority and privileged accounts
through current Admin Auth claims. Wompi owner accepts roleless server-enrolled
customers and compares any existing signed customer tenant; reseller owner and
admin configuration retain their original claims paths. Frozen payment intents
remain settlement authority, avoiding retroactive retargeting of in-flight money.

Tradeoff: extra server reads in exchange for transactional membership enforcement;
no new client claims, refresh dependency or cross-service enrollment transaction.
Historical reconciliation beyond already-supported signed client recovery remains
undecided; no additional evidence source is selected by this implementation.

### D1 — Error transport: HTTP status real + body dual `{code, status, message}`

**Choice**: Errores salen con el HTTP status canónico de la tabla del spec (api-contract) Y body `{"error":{"code":"permission-denied","status":"PERMISSION_DENIED","message":"<msg original>"}}` (+ `details` opcional si el HttpsError lo trae).

**Evidencia verificada** (no es opinión — leído en `node_modules/@firebase/functions/dist/index.esm.js:241-280`, el SDK bundleado con firebase ^10.7.1 del front):

- `_errorForResponse(status, bodyJSON)`: primero deriva code del HTTP status (`codeForHTTPStatus`), **después** si `bodyJSON.error.status` es un string UPPER_SNAKE lo busca en `errorCodeMap` y **lo sobreescribe**; `bodyJSON.error.message` sobreescribe el mensaje. El resultado es `FunctionsError` con `.code === 'functions/<code>'`.
- El success parser acepta `json.data` **o** `json.result` (línea 674-678: fallback a `result` "for backwards compatibility") → el envelope `{result}` es válido hasta para el SDK vanilla.
- Timeout default 70s confirmado (línea 651).

Por lo tanto el campo dual no es decorativo: **`status` UPPER_SNAKE es lo único que permite al SDK vanilla distinguir `failed-precondition` de `already-exists`** (ambos mapean a HTTP 409 en `codeForHTTPStatus`), y también corrige otros casos donde HTTP status es ambiguo (499→cancelled, 500→internal). El `code` lowercase es lo que consume nuestro `customCallable` (y el front existente solo muestra `message`, grep verificado).

**Alternatives descartadas**:
- *200 + error en body* (estilo JSON:API): rompe el SDK vanilla (que espera non-2xx para errores) y es contra-espec.
- *HTTP status solamente sin body.status*: el SDK vanilla mapearía 409→`aborted` para `failed-precondition` — paridad rota.
- *HTTP status + solo code lowercase*: igual que arriba, el SDK vanilla ignora `code` (solo lee `status` y `message`).

**Nota de paridad deliberada con StreamControl**: StreamControl lanza 403 del middleware CORS para origin ajeno y no incluye `status` en el envelope. Acá el spec pide que el error de handler lleve `status` — se agrega al envelope de errores de dominio (no al 404 global, donde basta `code`). El 403-CORS responde `{error:{code:'permission-denied', status:'PERMISSION_DENIED', message:'Origin no permitido'}}` también, por uniformidad.

### D2 — Adapter: shim `HttpsError` local, NO dependencia `firebase-functions`

**Choice**: Nuevo `functions/services/httpsError.js` con clase `HttpsError extends Error { code; details; toJSON() }` que replica el shape real (verificado en `functions/node_modules/firebase-functions/lib/common/providers/https.js:70-86`: `code` string lowercase, `details`, validación de code conocido, `toJSON()` con `status` canónico). Los 12 módulos de handlers hacen swap mecánico `functions.https.HttpsError` → `HttpsError` (142 ocurrencias contadas). Se elimina `firebase-functions` de dependencies.

**Refactor por módulo** (patrón, usando otp.js como ejemplo):

```js
// ANTES (otp.js:38)
const sendOtpVerificationHandler = functions.runWith({...}).https.onCall(async (data, context) => {...});
module.exports = { sendOtpVerification: sendOtpVerificationHandler, ... };

// DESPUÉS
async function sendOtpVerification(data, context) { ... throw new HttpsError('unauthenticated', 'Debe iniciar sesión'); ... }
module.exports = { sendOtpVerification, verifyOtpCode };
```

**Alternatives descartadas**:
- *Mantener `firebase-functions` instalado en Vercel solo para HttpsError*: dependencia pesada (trae gRPC/logging) + `runWith` seguiría ejecutándose a load-time en cada cold start + los checks `error instanceof functions.https.HttpsError` (7 sitios: config.js:25, accounts.js:144, admin.js:208, purchases.js:142, roulette.js:326, email-imap.js:233) obligarían a que el paquete exista. 15 líneas de shim vs un paquete entero — no hay discusión.
- *Extraer handlers a `api/handlers/` copiando*: duplicaría el código (drift garantizado). El spec/proposal exige refactor **in place** de `functions/`.

**instanceof safety**: todos los módulos importan el MISMO shim → `instanceof` consistente. `config.js.withErrorHandling` (wrapper de errores no-HttpsError) se porta usando el shim y se aplica en el dispatch del api (ver D14).

**`runWith` envelopes** (timeoutSeconds/memory/maxInstances): eran concerns de deploy de Firebase. En Vercel: `maxDuration: 300` + `memory` en `vercel.json` para el único serverless function (ver D4). Los wrappers desaparecen del camino crítico.

### D3 — Lenguaje y módulo de `api/`: JavaScript CJS, sin build

**Choice**: `api/` es CJS JavaScript (`api/package.json` sin `"type"`), igual que `functions/`. Vercel `@vercel/node` lo sirve directo desde source. **Cero TypeScript, cero build step** en el backend.

**Rationale**: los 25+ módulos que el api importa son CJS JS sin tipos (`require('../functions/purchases.js')` → bulletproof, sin interop ESM→CJS ni lexer de named exports). El valor de TS aquí sería ficticio: todo el data es JSON sin tipos (el handler original era JS; tipar el glue no tipa los handlers). Un build step agregado = más modos de falla en un cutover con la tienda caída. La estructura (app/registry/middleware/errors/rateLimit/server) se copia 1:1 del patrón StreamControl, que está **probado en prod**.

**Alternatives descartadas**: TS como StreamControl (build + tsconfig + types falsos sobre 35 handlers JS sin tipar); ESM (interop innecesario con el CJS de functions/; CJS es el denominador común del backend).

### D4 — Repo layout: `api/` paquete propio + `vercel.json` raíz

**Choice**:

```
ejstore-Multi-Tenant/
├── vercel.json              # NEW — builds api/index.js (@vercel/node), routes, regions, maxDuration
├── .vercelignore            # NEW — excluye frontend/tests/secrets del bundle Vercel
├── api/                     # NEW — paquete npm propio (Vercel instala sus deps)
│   ├── package.json         # express, firebase-admin, axios, imapflow, nodemailer,
│   │                        #   pino, pino-pretty, uuid, cls-rtracer,
│   │                        #   @google-cloud/secret-manager  (SIN firebase-functions,
│   │                        #   SIN ioredis, SIN @google-cloud/monitoring)
│   ├── index.js             # entry Vercel: module.exports = app
│   ├── .env.example
│   └── src/
│       ├── app.js           # createApp(): CORS → json → health → dispatch → envelope → errors
│       ├── registry.js      # 34 callables + 4 triggers + telegramWebhook (raw) + EXCLUDED
│       ├── middleware.js    # corsMiddleware, verifyBearer, errorMiddleware
│       ├── errors.js        # APIError, errorEnvelope {error:{code,status,message}}, errorStatusFor
│       ├── firebaseAdmin.js # init lazy: emulador | FIREBASE_SERVICE_ACCOUNT (fail-fast)
│       └── config.js        # ALLOWED_ORIGINS, TELEGRAM_WEBHOOK_SECRET, env accessors
├── functions/               # MODIFICADO in place (handlers puros CJS, shim, backends Firestore)
└── src/                     # FRONTEND: apiClient.ts nuevo + swap de call-sites
```

`vercel.json` (patrón StreamControl verificado, que además NO setea region — default iad1):

```json
{
  "version": 2,
  "builds": [{ "src": "api/index.js", "use": "@vercel/node" }],
  "routes": [{ "src": "/api/(.*)", "dest": "/api" }],
  "regions": ["iad1"]
}
```

`maxDuration` no se setea: en Hobby el default Y el máximo del function ya es 300s (explore R5) — cubre los `timeoutSeconds: 300` originales (`extraerCodigo`, `checkRechargePayment`, `processPurchase`); el memory default (1792MB) cubre el envelope de 1GB de purchases. Combinar `builds` con `functions` para maxDuration es config frágil y redundante acá.

**Monorepo concerns**:
- Vercel instala `api/package.json` (el package.json dueño del entry). TODAS las deps runtime de `functions/**` (que el api requirea) van en `api/package.json`: pino/uuid/cls-rtracer/imapflow/nodemailer/axios/@google-cloud/secret-manager. `functions/package.json` queda como reliquia de tests hasta el cleanup.
- `.vercelignore`: `src/`, `cypress/`, `playwright*`, `openspec/`, `docs/`, `functions/tests/`, **`functions/.env`** (contiene el bot token real — defensa en profundidad; @vercel/node no lo empaqueta igualmente), `functions/node_modules`, `.atl/`. `functions/*.js` y `functions/services/` y `functions/utils/` SÍ van (requeridos en runtime).
- Root `package.json`: scripts `dev:api` → `vercel dev`, `test:api` → `npm --prefix api test`, `test:all` pasa a chainear `api` + `functions` + front.
- Frontend sigue en Firebase Hosting (fuera de scope unificar).

**Alternatives rechazadas**: reestructurar dentro de `functions/` (mezclaría el entry muerto de Firebase con el vivo de Vercel y confunde el `functions:delete` del cutover); un file function por callable (35× boilerplate, opción B del proposal).

### D5 — firebase-admin init: env-based con rama emulador, fail-fast

**Choice**: `api/src/firebaseAdmin.js` (lazy singleton, patrón StreamControl `firebase.ts`):

- Si `FIRESTORE_EMULATOR_HOST` o `FIREBASE_AUTH_EMULATOR_HOST` seteados → `admin.initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT || 'demo-ejstore' })` sin credencial (los emuladores no requieren SA).
- Si no → `FIREBASE_SERVICE_ACCOUNT` **debe** existir y ser JSON válido; `admin.initializeApp({ credential: admin.credential.cert(parsed) })`. Ausente/inválido → **throw en import del entry** (fail-fast en cold start, spec config-secrets: ningún request llega a un handler a medio inicializar).

`functions/config.js` se modifica para NO hacer `admin.initializeApp()` a canto (línea 3 actual) — la inicialización vive en un solo punto: `functions/config.js` pasa a lazy-init con la misma lógica de ramas (emulador/SA) al primer acceso de `db`/`auth`, y `api/src/firebaseAdmin.js` solo lo requirea y re-exporta `admin`/`db`/`auth`. Un solo owner de la init, consumible desde ambos lados, y el entry del api fuerza la inicialización temprana para lograr el fail-fast del spec.

`GOOGLE_CLOUD_PROJECT`: obligatoria en env Vercel (= `ejstore-web`). Defense-in-depth: el default fallback de `secretManager.js:21` y `monitoring.js:18` se corrige de `'ejstore-multi-tenant'` a `'ejstore-web'` (aunque el env es la fuente primaria).

**Alternatives descartadas**: ADC de GCP en Vercel (no existe sin WIF, no soportado cómodamente en Hobby); base64 del SA key (JSON crudo como StreamControl funciona y es lo que ya hace el usuario).

### D6 — Rate-limit: Firestore sliding-window con array de hits, fail-closed

**Choice**: Reescribir el **backend** de `functions/services/rateLimiter.js` manteniendo firma y return shape públicos (`slidingWindowRateLimit(tenantId, identifier, limit, windowMs)` → `{allowed, remaining, retryAfter, resetTime, total}`; `getRateLimitConfig`, `resetRateLimit`, `rateLimitMiddleware`, `checkRateLimit`, `RATE_LIMIT_CONFIGS` intactos).

**Doc shape** (sliding window real — el spec resilience exige paridad con `rateLimit.test.js` que testea semántica de ventana deslizante, no fixed-window):

```
rate_limits/{scope}:{key}          # scope='otp', key=email (como hoy: buildRateLimitKey)
{
  hits: number[],                  # timestamps Date.now() dentro de windowMs, ordenados
  expiresAt: Timestamp             # now + windowMs*2 (field para TTL policy; limpieza, no corrección)
}
```

Transacción corta: get → filtrar `hits` dentro de `now - windowMs` → si `length >= limit` → rechazar (`allowed:false`, `retryAfter` = ceil((oldest + windowMs - now)/1000), mismo cálculo que el Redis zset actual) → si no, append `now`, set con hits recortados. Correctez no depende de TTL (el filtro es read-side); TTL en `rate_limits.expiresAt` es solo limpieza de docs huérfanos (setup one-time en consola, paso de pre-flight).

**Fail-closed**: el catch actual (líneas 129-139: `allowed:true` sobre error) se **elimina**. Cualquier error de store → `throw new HttpsError('unavailable', 'Servicio de límites no disponible. Intentá de nuevo.')`. El único enforcement point hoy es `sendOtpVerification` (verificado: `slidingWindowRateLimit` solo se llama desde otp.js:64) → se cumple "OTP fail-closed" sin agregar throttling nuevo (spec resilience scope-preserved). `resetRateLimit` = delete del doc (otp.js lo llama si falla el envío de email).

**Contention**: una transacción por doc `otp:{email}` — volumen 1/60s por email, irrelevante. `transaction.get` de un solo doc = bajo costo.

**Alternatives descartadas**:
- *Fixed window estilo StreamControl `rateLimit.ts`* (count+windowStart): viola el spec (sliding semantics + retryAfter-from-oldest) y los tests existentes. El precedente de StreamControl aporta el patrón Firestore, no la semántica — acá se respeta la semántica original.
- *Upstash*: vendor nuevo, descartado en el proposal.
- *Subcolección por scope*: `rate_limits/{scope}/keys/{key}` — misma complejidad, doc id compuesto con `:` es válido y más simple.

### D7 — Idempotencia: Firestore SETNX-doc, 24h, fail-closed, defensa balanceTransactions intacta

**Choice**: Reescribir backend de `functions/services/idempotencyService.js`, API pública idéntica (`withIdempotency(key, tenantId, op)`, `checkAndSetIdempotencyKey`, `getIdempotencyResult`, `storeIdempotencyResult`, `releaseIdempotencyKey`, `validateIdempotencyKey` — misma validación 16-128 chars `[a-zA-Z0-9_-]`).

**Doc shape**:

```
idempotency/{tenantId}:{key}       # key validada → doc id seguro
{
  status: 'processing' | 'done',
  result: <json|null>,             # resultado cacheado del handler
  createdAt: Timestamp,
  expiresAt: Timestamp             # now + 24h (TTL policy + check read-side)
}
```

Flujo `withIdempotency`: validate → GET doc → `done` → return `{...result, idempotent:true}` → `processing` → poll loop 1s × 30 (misma semántica de concurrencia que hoy) → timeout → `IDEMPOTENCY_TIMEOUT` error → ausente → **transacción `create()`** (SETNX atómico: falla si otro la ganó) → ejecutar `operation()` → update `done`+result → return `{...result, idempotent:false}`. Error de la operación → delete del doc (release, como hoy, para permitir retry). **Cualquier error de store propaga throw** (ya era así vía `ensureConnected`; ahora también la transacción) → "idempotency store down → money operation rejected" cumplido. `getIdempotencyResult` trata docs con `expiresAt < now` como ausente (defensa si falta la TTL policy).

**Defensa secundaria intacta**: `balanceTransactions/{purchaseId}.set({...})` con doc id determinístico (purchaseService.js:144 y :402, verificado) — el set sobrescribe, no incrementa; se porta sin cambios.

**Alternatives descartadas**: collection grupal `{key}` sin tenantId en el id (los keys ya son por-tenant en la API, el doc id lo refleja y evita colisión cross-tenant).

### D8 — `notifiedAt`: campo por colección, escrito por el endpoint en transacción (check-and-set antes de enviar)

**Choice**: flag escrito **por el server, en transacción, ANTES de enviar** (at-most-once; si el crash ocurre entre commit y send, se pierde la notificación — misma degradación aceptada que "missed call", y preferible a duplicar):

| Trigger | Colección | Campo | Quién lo escribe |
|---|---|---|---|
| T1 onUsuarioCreado | `users/{uid}` | *(no aplica — upsert idempotente)* | endpoint (set con merge, sin flag) |
| T2 onNuevaRecarga | `recharges/{id}` | `notifiedAt: Timestamp` | `notifyNewRechargeOnce()` (callable Y endpoint) |
| T3 onTicketCreated | `tickets/{id}` | `notifiedAt: Timestamp` | `notifyTicketCreatedOnce()` |
| T4 onTicketUpdated | `tickets/{id}` | **`resolvedNotifiedAt`: Timestamp** | `notifyTicketResolvedOnce()` |

**Corrección de spec explícita**: T3 y T4 NO pueden compartir un solo `notifiedAt` en `tickets/` — T3 lo setea al crear el ticket y T4 lo vería seteado y saltaría las notificaciones de resolución (bug garantizado). El spec dice "notifiedAt-**style** flag"; se implementan dos campos (`notifiedAt` create / `resolvedNotifiedAt` resolve). Queda documentado acá como resolución del design.

**Nuevo módulo** `functions/services/notificationTriggers.js`: extrae los cuerpos de los 4 triggers muertos (recharges.js:159-188, admin.js:214-263, tenants.js:115-126) en funciones puras:

```
notifyNewRechargeOnce(rechargeId)      // relee recharges/{id}, transacción check-and-set notifiedAt,
                                       // lookup customer→tenantId, telegram admin (template original byte-a-byte)
notifyTicketCreatedOnce(ticketId)      // relee tickets/{id}, check-and-set notifiedAt, telegram admin "Nuevo Reporte"
notifyTicketResolvedOnce(ticketId)     // relee tickets/{id}, status==='resolved' guard, check-and-set
                                       // resolvedNotifiedAt, telegram reseller + admin + email
                                       // (buildTicketResponseEmail) — fire-and-forget como el trigger
onUsuarioCreado handler                // upsert users/{uid} = {email, tenantId:null, role:null,
                                       // createdAt: serverTimestamp} con context.auth.uid verificado
```

El template de texto se copia literal de los triggers (golden-content scenario). Los envíos quedan fire-and-forget después del commit (el trigger original no awaited — paridad de latencia de respuesta).

`createRechargeRequest` (recharges.js:100): tras el `add()`, llama `notifyNewRechargeOnce(ref.id)` fire-and-forget → path callable notifica sin depender del cliente (spec T2.1). Path cliente-directo llama `POST /api/onNuevaRecarga`. Callers disjuntos → sin doble envío.

**Alternatives descartadas**: *doc aparte `notifications/{kind}:{id}`* (colección nueva que nadie audita; el flag in-place es visible en el doc y sobrevive a reglas existentes — `update` desde Admin SDK no requiere cambios de rules); *cron de reconciliación* (fuera de scope Hobby, spec lo prohíbe explícitamente).

### D9 — telegramWebhook: ruta raw, secreto estático (fix), replay en Firestore, 200 en replay

**Choice**: `POST /api/telegramWebhook` como entrada `raw:true` en el registry (patrón StreamControl: handler `(req,res)` sin envelope). Cambios respecto al código actual (telegram.js:95-145):

1. **Validación de secreto — fix mandatado por spec**: el código actual compara `HMAC-SHA256(botToken, body)` contra el header (telegram.js:95-102). Esto **nunca puede funcionar**: Telegram manda el MISMO `secret_token` estático (seteado en `setWebhook`) en cada request, no un HMAC del body. El spec security exige "reject requests whose header does not match **the configured secret**" y Gate C exige link-flow real → se reemplaza por comparación constant-time (`timingSafeEqual` de `utils/crypto.js`) del header contra env `TELEGRAM_WEBHOOK_SECRET`. Es un fix de comportamiento, no scope creep: el webhook actual está roto (explore R9).
2. **Replay cache**: Redis `SET NX EX` (telegram.js:132) → doc `telegram_webhook_replay/{update_id}` con `expiresAt` (24h), creación con transacción create (SETNX). **Replay responde 200 'OK'** (spec endpoint-parity: así Telegram deja de reintentar) — cambio respecto al 04 actual, mandatado por spec.
3. El resto del handler (timestamp window 5min, token flow, escrituras a `tenants/{t}/secrets/telegram` y `resellers.telegramChatId`) se porta literal.

`setWebhook` al cutover (Gate C): `url=https://<api>/api/telegramWebhook&secret_token=$TELEGRAM_WEBHOOK_SECRET` (mismo valor en env Vercel).

### D10 — monitoring no-op + connection pools sin Redis

**Choice**:
- `functions/services/monitoring.js`: si `process.env.SKIP_GCP_MONITORING === '1'` (seteado en Vercel) **o** `process.env.VERCEL`, todas las funciones `record*` y `registerAllMetricDescriptors` se reemplazan por no-ops; `measureLatency` sigue funcionando (solo orquesta). `purchaseService.js` no se toca (lo importa). La dependencia `@google-cloud/monitoring` no va a `api/package.json` → el import real se elimina del camino (stub no requirea el cliente). Spec non-functional "cannot break purchases" cumplido por construcción.
- `functions/services/connectionPool.js`: se elimina el cliente ioredis (requerido por rateLimiter/telegram/idempotency — los tres reescritos a Firestore). `imapPool`/`smtpPool` se portan tal cual (5 IMAP/tenant, TTL 60s); el `setInterval` de health-check (línea 181) se guarda con `if (!process.env.VERCEL)` (spec non-functional: inert under VERCEL). Los pools se calientan por invocación — correcto para serverless.

### D11 — Secrets: Telegram por env, SMTP/IMAP siguen en Secret Manager, SA mínima

**Choice** (patrón exploration §6, ya decidido en proposal):
- `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME` / `TELEGRAM_WEBHOOK_SECRET` → env vars Vercel. `config.js` (functions) cambia `getTelegramBotToken()` a env-first con fallback a Secret Manager `telegram-bot-*` (ramas: prod=env, local=sin SA → env obligatoria). Cero dependencia de Secret Manager para el bot.
- SMTP/IMAP por tenant siguen leyéndose de GCP Secret Manager (`smtp-{t}`, `imap-{t}`) con la SA vía `secretManager.js` portado — **cero migración de datos**. Secret resolution lazy por request (ya lo es).
- `tenants/{t}/secrets/*` (Firestore deny-all) se lee igual con Admin SDK. **`firestore.rules` intocado** (gate de diff).
- SA key: env `FIREBASE_SERVICE_ACCOUNT` (JSON crudo, patrón StreamControl). SA dedicada mínima: `Firebase Authentication Admin` + `Cloud Datastore User` (Firestore) + `Secret Manager Secret Accessor` sobre `ejstore-web`. Rotable desde IAM (env swap + redeploy).
- Missing secret → el flujo actual ya lanza con mensaje claro (`SMTP no está configurado` = failed-precondition en los callables) — se preserva; logs con tenantId+secretName, jamás valores (spec security log hygiene: los logger actuales ya hashean emails; sin tokens en logs).

### D12 — Frontend adapter: `src/services/apiClient.ts` con `customCallable`

**Choice**: `customCallable<Res>(name: string, data?: unknown): Promise<{ data: Res }>`:

- Base: `import.meta.env.VITE_API_URL || ''` → fallback same-origin `/api` (flujo `vercel dev`).
- Headers: `Content-Type: application/json`; `Authorization: Bearer <getIdToken()>` **solo si `auth.currentUser`** (getPublicAccount público → sin header).
- Body: `{ data }` (JSON.stringify dropea `data: undefined` → `{}` — idéntico al SDK).
- Timeout 70s con `AbortController` → reject `{code:'functions/deadline-exceeded', message:'deadline-exceeded'}` (paridad SDK, spec frontend-adapter).
- 2xx → resolve `{ data: <body.result> }` → destructuring call-sites intacto.
- non-2xx → parse `{error:{code,message}}` → reject `Error(message)` con `.code = 'functions/' + code` (FirebaseError-compatible; el front solo muestra `.message`, grep verificado — cero branching sobre codes).
- Red caída / JSON inválido → `.code='functions/unavailable'`, mensaje friendly.

**Call-site swap** (8 archivos, 31 sites + 4 post-write): el patrón `const cf = httpsCallable<Req,Res>(functions,'x'); await cf(data)` se reemplaza por `await customCallable<Res>('x', data)` (2 líneas por site). `marketplace.ts` (19), `Recharges.tsx` (3), `useRoulette.ts` (2), `RechargeModal.tsx` (2), `auth.ts` (2 OTP), `BatchImportModal.tsx` (1), `Clientes.tsx` (1), `VerCuenta.tsx` (1).

**Post-write calls** (T1–T4):
- `auth.ts` register() — tras `setDoc(customers/{uid})`: `customCallable('onUsuarioCreado', {})` fire-and-forget (`.catch(noop)`).
- `firestore.ts:441` `createRechargeRequest` (direct-write path) — tras `addDoc`: `customCallable('onNuevaRecarga', {rechargeId: docRef.id})` fire-and-forget.
- `marketplace.ts:335` `createTicket` — tras `addDoc`: `customCallable('onTicketCreated', {ticketId: docRef.id})` fire-and-forget.
- `marketplace.ts:378` `updateTicket` — **si `data.status === 'resolved'`** (choke point único de la acción "marcar resuelto"): `customCallable('onTicketUpdated', {ticketId})` fire-and-forget.

**Limpieza**: `src/services/firebase.ts` elimina `getFunctions` + export `functions`. Gate estático: `rg "httpsCallable|getFunctions\(" src/` → cero (excluyendo mocks de test).

### D13 — CORS: allowlist exacta, env-driven con defaults

**Choice**: middleware patrón StreamControl `middleware.ts:24-51` (verificado): match **exacto** sin wildcards. Defaults: `https://ejstore-web.web.app`, `https://ejstore-web.firebaseapp.com`, + `http://localhost:5173` (y `:3001` por consistencia con el patrón) solo cuando `NODE_ENV !== 'production'`; extensible por env `ALLOWED_ORIGINS` (csv) para custom domain cuando se confirme. Preflight: `Access-Control-Allow-Methods: POST, OPTIONS`, `Allow-Headers: Content-Type, Authorization`, OPTIONS 204. Origin ajeno: **sin header ACAO** (el navegador bloquea) + 403 con envelope para no-preflight. Telegram/vercel dev no envían Origin → next() silencioso.

### D14 — App shape: dispatch único, middleware order, health

**Choice**: `api/src/app.js` (patrón StreamControl app.ts, verificado, con UNA desviación mandatada por spec):

```
CORS → express.json({limit:'1mb'}) → GET /api/health → POST /api/:fn dispatch → errorMiddleware

dispatch:
  registry[fn] ausente → (si está en EXCLUDED_ROUTES: 404 message propio; si no: 404 'Función no encontrada')
  auth==='bearer' → verifyBearer (401 envelope en fallo — handler no corre)
  auth==='none' + Authorization presente → verifyBearer best-effort (ignora fallo)
  raw (telegramWebhook) → handler(req,res) directo
  parse body: data = body.data ?? null   ← SIN exigir el campo 'data' (spec api-contract:
                                            body {} no es 400; StreamControl sí lo rechaza —
                                            paridad con el wire de Firebase gana)
  handler(data, context) → 200 {result}
  errores → errorMiddleware → HTTP status + {error:{code,status,message}}
```

- **Rate limiting NO es middleware global** — paridad: el único enforcement de la vida es `otp` dentro del handler (spec resilience: "no accidental new throttling").
- **Auth solo autentica, no autoriza** — AD/SA/RS/checks de role quedan dentro de los handlers portados con sus mensajes originales (spec api-contract).
- `GET /api/health` → `200 {"status":"ok"}` sin auth (Gate A del cutover).
- `verifyBearer`: parse Bearer → `admin.auth().verifyIdToken(token)` (proyecto ejstore-web) → `context = {auth: {uid, token: decoded}}` — el builder exacto que los handlers ya esperan.
- `EXCLUDED_ROUTES = { migrateCustomersTenantId: 'Operación no disponible' }` → 404 not-found con ese mensaje, sin ejecutar nada (spec endpoint-parity scenario estricto).
- `withErrorHandling` de config.js se aplica en el dispatch (envuelve cada handler): HttpsError → pasa; otro error → mapea a internal 500 genérico + log con correlationId (spec: no leak de stack).

### D15 — Gate E: ventana de observación = 48h

**Choice**: 48 horas entre Gate D (front cortado) y Gate F (delete). Rationale: cubre dos ciclos completos de uso (incluye noche/pico colombiano), lo suficiente para que falle un pool IMAP recalentado o un email programado, sin dejar al proyecto —que está caído HOY— una semana más. Rollback posible en cualquier momento (redeploy Vercel anterior, budget 100 deploys/día). Se registra en el observe report: errores 5xx por endpoint (logs Vercel), notificaciones telegram llegando, cold-start p95.

### D16 — Local dev: `vercel dev` + emuladores, un solo `.env.local` en raíz

**Choice**: `vercel dev` sirve SPA (Vite) + api en **un mismo origin/puerto** → `VITE_API_URL` queda **unset** en local → `customCallable` usa `/api` same-origin (spec frontend-adapter scenario dev). Env layout:

```
.env.local (raíz, gitignored — ya cubierto por '*.local'/.env en .gitignore)
  # api (vercel dev los inyecta al function)
  FIRESTORE_EMULATOR_HOST=localhost:8080
  FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
  GOOGLE_CLOUD_PROJECT=ejstore-web
  TELEGRAM_BOT_TOKEN=...            # secrets env-first locales (ya existe functions/.env como precedente)
  TELEGRAM_BOT_USERNAME=...
  TELEGRAM_WEBHOOK_SECRET=devsecret
  # front (vite)
  VITE_FIREBASE_* (ya existentes)
```

Flujo: `firebase emulators:start --only firestore,auth` (o con seed: `node functions/seed-emulators.mjs`) + `vercel dev`. Sin `FIREBASE_SERVICE_ACCOUNT` (rama emulador). Diferencias documentadas vs hoy: (a) ya no hay emulador de functions ni `firebase serve` de functions; (b) secrets SMTP/IMAP locales → fallan con `failed-precondition` claro (esperado, sin buzón real); (c) webhook telegram requiere tunnel (ngrok/cloudflared) para probar setWebhook — limitación conocida, no bug. `functions/tests` con jest + emulador siguen corriendo igual (Firestore emulator).

---

## 3. Data Flow

```
Browser SPA (Firebase Hosting)
  │  customCallable('processPurchase', data)          [src/services/apiClient.ts]
  │  POST {VITE_API_URL}/api/processPurchase  body:{data}  Authorization: Bearer <idToken>
  ▼
Vercel (iad1, Hobby) — api/index.js  [Express CJS]
  │  CORS allowlist → json → registry['processPurchase']
  │  verifyBearer (firebase-admin verifyIdToken, proj ejstore-web)
  │  → context={auth:{uid,token}}  →  handler(data, context)
  ▼
functions/purchases.js (handler puro portado)
  │  HttpsError shim · purchaseService (Firestore transaccional)
  │  withIdempotency → doc idempotency/{tenant}:{key} (Firestore, SETNX 24h)  [fail-closed]
  │  balanceTransactions/{purchaseId}.set() (defensa determinística)
  │  monitoring → no-op (SKIP_GCP_MONITORING)
  │  email/telegram notifs → pools + Secret Manager (SA con GOOGLE_CLOUD_PROJECT=ejstore-web)
  ▼
200 {"result": {...}}                    ← wire idéntico a httpsCallable
error → HTTP status + {"error":{code, status, message}} → customCallable throw .code='functions/<code>'
                                                 ↘ SDK vanilla: errorCodeMap[status] + message

Post-write triggers:
  cliente addDoc(recharges/tickets) ──fire-and-forget──► POST /api/on{NuevaRecarga,TicketCreated,TicketUpdated}
                                                          │ transacción check-and-set notifiedAt / resolvedNotifiedAt
                                                          ▼
                                              template original → telegram/email (at-most-once)

  telegram ──POST /api/telegramWebhook──► HMAC?? no → static secret timingSafeEqual
                                            replay: create telegram_webhook_replay/{update_id} (24h)
```

---

## 4. File Changes

| File | Action | Descripción |
|------|--------|-------------|
| `vercel.json` | Create | builds `api/index.js`, routes `/api/(.*)`, `regions:["iad1"]`, `maxDuration:300` |
| `.vercelignore` | Create | excluye src/, cypress/, openspec/, functions/tests, **functions/.env**, docs |
| `api/package.json` | Create | deps runtime completas (express, firebase-admin, axios, imapflow, nodemailer, pino, pino-pretty, uuid, cls-rtracer, @google-cloud/secret-manager); scripts dev/test; SIN firebase-functions/ioredis/monitoring |
| `api/index.js` | Create | `module.exports = createApp()` (entry @vercel/node) |
| `api/src/app.js` | Create | factory Express: CORS→json→health→dispatch `{data}→{result}`→errorMiddleware |
| `api/src/registry.js` | Create | 34 callables + 4 triggers (bearer) + telegramWebhook (raw) + EXCLUDED; import de handlers CJS |
| `api/src/middleware.js` | Create | corsMiddleware (allowlist), verifyBearer (verifyIdToken), errorMiddleware |
| `api/src/errors.js` | Create | APIError; envelope `{error:{code,status,message}}`; tabla HTTP status del spec (400/401/403/404/409/409/429/501/503/504/500) |
| `api/src/firebaseAdmin.js` | Create | init lazy emulador/SA fail-fast (o re-export desde functions/config si se unifica) |
| `api/src/config.js` | Create | ALLOWED_ORIGINS (defaults + env), TELEGRAM_WEBHOOK_SECRET, accessors env |
| `api/tests/*.test.js` | Create | supertest/vitest: envelope, error-map, CORS, auth, health, registry completeness |
| `functions/services/httpsError.js` | Create | shim HttpsError (code/details/toJSON con status canónico) |
| `functions/services/notificationTriggers.js` | Create | notify{NewRecharge,TicketCreated,TicketResolved}Once + handler onUsuarioCreado (templates literales) |
| `functions/config.js` | Modify | admin init lazy emulador/SA; elimina export de `functions` (firebase-functions); exporta HttpsError shim; telegram creds env-first/SecretMgr-fallback |
| `functions/index.js` | Delete | entry Firebase muerto (los exports ya no son CloudFunctions); firebase.json queda inerte |
| `functions/{auth,accounts,admin,email,email-imap,otp,purchases,recharges,roulette,telegram,tenants}.js` | Modify | extraer `handler(data,context)`; swap HttpsError shim; eliminar runWith/onCall; createRechargeRequest llama notifyNewRechargeOnce; webhook: secret estático + replay Firestore + 200 en replay; eliminar exports de triggers |
| `functions/services/rateLimiter.js` | Modify | backend Firestore sliding-window (hits[]), fail-closed throw unavailable, API intacta |
| `functions/services/idempotencyService.js` | Modify | backend Firestore doc SETNX 24h, API intacta, errors propagan |
| `functions/services/connectionPool.js` | Modify | elimina ioredis/redis; health-check `if (!process.env.VERCEL)` |
| `functions/services/monitoring.js` | Modify | no-op bajo SKIP_GCP_MONITORING/VERCEL (API intacta) |
| `functions/services/secretManager.js` | Modify | default PROJECT_ID → `ejstore-web` (defense-in-depth) |
| `functions/services/authVerification.js` | Modify | swap shim (ya portado del cambio pausado, solo HttpsError) |
| `functions/package.json` | Modify | quitar firebase-functions/ioredis/@google-cloud/monitoring (deps de test quedan) |
| `functions/tests/**` | Modify | re-apuntar a handlers puros (sin firebase-functions-test wrapper); rateLimit.test.js al backend Firestore; tests nuevos fail-closed |
| `src/services/apiClient.ts` | Create | `customCallable` (Bearer condicional, {data}→{result}, 70s, functions/* errors) |
| `src/services/marketplace.ts` | Modify | 19 call-sites swap + post-write onTicketCreated/onTicketUpdated |
| `src/services/auth.ts` | Modify | 2 OTP swap + post-write onUsuarioCreado en register() |
| `src/services/firestore.ts` | Modify | post-write onNuevaRecarga tras addDoc:441 |
| `src/services/firebase.ts` | Modify | elimina getFunctions + export functions |
| `src/hooks/useRoulette.ts` | Modify | 2 swap |
| `src/pages/admin/Recharges.tsx` | Modify | 3 swap |
| `src/pages/admin/Clientes.tsx` | Modify | 1 swap |
| `src/pages/public/VerCuenta.tsx` | Modify | 1 swap (auth none) |
| `src/components/RechargeModal.tsx` | Modify | 2 swap |
| `src/components/admin/BatchImportModal.tsx` | Modify | 1 swap |
| `package.json` (root) | Modify | scripts dev:api, test:api, test:all chain |
| `.env.example` (api/) | Create | FIREBASE_SERVICE_ACCOUNT, GOOGLE_CLOUD_PROJECT, TELEGRAM_*, ALLOWED_ORIGINS |

No hay data migration (spec non-functional). `firestore.rules`, `firestore.indexes.json`, Hosting content: **cero diffs** (gates).

---

## 5. Interfaces / Contracts

**Envelope** (request/response):

```ts
// success
POST /api/{fn}   body: { data?: unknown }        →  200  { result: unknown }
// error (ambos consumidores)
                                       →  <status>  { error: { code: 'permission-denied',
                                                    status: 'PERMISSION_DENIED',
                                                    message: string,
                                                    details?: unknown } }
// raw route
POST /api/telegramWebhook   (sin envelope; responde 200 'OK' o 4xx propio del handler)
GET  /api/health            →  200 { status: 'ok' }
```

**Tabla code→HTTP** (api-contract, única fuente en `errors.js`): invalid-argument→400, unauthenticated→401, permission-denied→403, not-found→404, already-exists→409, failed-precondition→409, resource-exhausted→429, deadline-exceeded→504, unimplemented→501, unavailable→503, internal/unknown→500.

**Registry entry**: `{ auth: 'none'|'bearer', raw?: boolean, handler: (data, context) => Promise<unknown> | (req,res) => Promise<void> }`. Clases: `getPublicAccount`=none; `telegramWebhook`=raw; resto=bearer (38 entradas) + EXCLUDED map.

**customCallable**: `customCallable<Res>(name: string, data?: unknown): Promise<{ data: Res }>`; errors `.code` ∈ `functions/{invalid-argument,unauthenticated,permission-denied,not-found,already-exists,failed-precondition,resource-exhausted,deadline-exceeded,unimplemented,unavailable,internal}`.

**Firestore docs nuevos**: `rate_limits/{scope}:{key}` {hits[], expiresAt}; `idempotency/{tenantId}:{key}` {status, result, createdAt, expiresAt}; `telegram_webhook_replay/{update_id}` {expiresAt}; flags in-place `recharges.notifiedAt`, `tickets.notifiedAt`, `tickets.resolvedNotifiedAt`.

**Env vars Vercel (completas)**: `FIREBASE_SERVICE_ACCOUNT` (JSON), `GOOGLE_CLOUD_PROJECT=ejstore-web`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `SKIP_GCP_MONITORING=1`, `ALLOWED_ORIGINS` (opcional, csv), `VITE_API_URL` (solo en build del front Hosting).

---

## 6. Testing Strategy

| Layer | Herramienta | Cubre | Archivos |
|---|---|---|---|
| Contract unit | vitest + supertest (en `api/tests/`, patrón StreamControl) | envelope {data}→{result}, body {} sin 400, tabla de error-map completo (11 códigos), dual code/status, 404 registry + EXCLUDED, CORS allowlist/deny, verifyBearer (token mock), health | `api/tests/envelope.test.js`, `error-map.test.js`, `cors.test.js`, `auth.test.js`, `registry.test.js` |
| Resilience unit | jest (functions/, existente) + Firestore emulator | config parity (7 configs deep-equal), sliding-window semántica (port de rateLimit.test.js), fail-closed OTP (store caído → throw, no email, test que prueba que el path fail-open ya no existe), idempotency: dup-submit once, store-down reject, release-on-error, TTL read-side | `functions/tests/integration/rateLimit.test.js` (rewritten), `idempotency.test.js` (nuevo) |
| Handler unit | jest + emulator (re-apuntados a handlers puros) | OTP send/verify (attempts, TTL, uid-mismatch — códigos/mensajes originales), purchase idempotencia+defensa balanceTransactions, authVerification | `functions/tests/integration/{otp,purchases,auth}.test.js` |
| Triggers unit | jest + emulator | notifiedAt check-and-set (double-call → no-op), T4 resolvedNotifiedAt independiente de T3, status guard, golden-content template, server re-read (payload no confiable) | `functions/tests/integration/notificationTriggers.test.js` (nuevo) |
| Frontend unit | vitest (root, existente) | apiClient: success unwrap, error .code functions/*, 70s timeout, sin header sin sesión, VITE_API_URL fallback | `src/services/__tests__/apiClient.test.ts` (nuevo) |
| Coverage gate | script verify | `rg "httpsCallable\|getFunctions\(" src/` → 0; `rg "firebase-functions\|ioredis" functions/ api/` → 0 | en test:all / verify |
| E2E smoke | Cypress (root, existente) | login→role, purchase, recharge, OTP send/verify contra API (emulador o staging) | `cypress/e2e/migration-smoke.cy.js` (nuevo) |

Estrategia: los tests de contrato (fila 1) se escriben **primero** con el adapter (batch 1) — son la red que hace seguro el port de los 35 handlers.

---

## 7. Migration / Rollout (Cutover — mapeo a Gates del spec operations)

**Pre-flight**: SA mínima + key; env vars en Vercel (§5); TTL policies en consola (`rate_limits.expiresAt`, `idempotency.expiresAt`, `telegram_webhook_replay.expiresAt`); confirmar ubicación Firestore en consola (R4); ALLOWED_ORIGINS si hay custom domain.

1. Deploy API → **Gate A**: `GET /api/health` 200; probes: sin token a bearer-endpoint → 401 envelope (no 500); ruta inexistente → 404.
2. Smoke domain → **Gate B**: login+getUserRole, processPurchase, recharge trio, OTP send/verify, sendTestTelegram, sendTestEmail.
3. `setWebhook?url=https://<api>/api/telegramWebhook&secret_token=$TELEGRAM_WEBHOOK_SECRET` → **Gate C**: getWebhookInfo + link flow real.
4. Set `VITE_API_URL` en build Hosting + redeploy front → **Gate D**: E2E desde dominio Hosting (register, buy, recharge, OTP, ticket create/resolve, VerCuenta).
5. Observar **48h** (D15) → **Gate E**: sin Sev-1; logs 5xx estables; telegram/email llegando; cold-start medido.
6. **CONFIRMACIÓN EXPLÍCITA DEL USUARIO** (gate humano bloqueante — no se saltea jamás).
7. `firebase functions:delete` de TODAS las functions (lista pre-generada del inventario explore §1) → **Gate F**: `firebase functions:list` vacío + test anti-zombie (ticket create/resolve → exactamente 1 telegram/email).

**Rollback por fase** (spec operations): pre-Gate-D no hay estado bueno que revertir (functions ya muertas) → fix-forward Vercel; Gate D→F: redeploy Vercel anterior + revert `VITE_API_URL`/Hosting build (budget 100 deploys/día); post-delete: solo fix-forward (delete irreversible; functions no se restauran). Delete de `functions/` fuente y deps huérfanas: cleanup post-Gate-F (ya sin deploy posible, no es riesgo).

---

## 8. Task Batches Preview (orden: retiro temprano de riesgo)

1. **B1 — Skeleton + contrato**: `vercel.json`, `api/` core (app/registry-empty/errors/middleware/firebaseAdmin/config/health), HttpsError shim, config.js rework, contract tests verde. *(Riesgo retirado: wire protocol completo validado antes de tocar handlers.)*
2. **B2 — Resilience backends**: rateLimiter Firestore fail-closed, idempotencyService Firestore, connectionPool sin Redis, monitoring no-op, secretManager fix; tests de backend. *(Riesgo: OTP/money paths.)*
3. **B3 — Vertical slice OTP**: auth.js + otp.js + authVerification.js portados y registrados; flujo end-to-end emulador (register→OTP→verify) verde. *(Slice vertical que prueba TODO el stack en el camino más delicado.)*
4. **B4 — Callables restantes** por dominio: accounts, admin, purchases, recharges (+fold notifyNewRechargeOnce), roulette, email, email-imap, telegram callables, tenants. Tests unit por dominio.
5. **B5 — Triggers + webhook**: notificationTriggers.js + 4 endpoints + telegramWebhook raw (secret estático, replay Firestore); tests notifiedAt/golden-content.
6. **B6 — Frontend**: apiClient + swap 31 sites + 4 post-write + firebase.ts cleanup + coverage gate + apiClient tests.
7. **B7 — Env/secrets + local dev**: SA mínima, env Vercel, TTL policies, `.env.local` docs, `vercel dev` flow verificado, smoke scripts.
8. **B8 — Cutover Gates A–F** (con confirmación explícita en paso 7) + Cypress smoke + cleanup post-delete + ajuste de criterios en `compra-diamantes-freefire/tasks.md` (follow-up).

---

## 9. Open Questions

**Ninguna bloqueante (0).** Notas no bloqueantes, resueltas en design o como pasos de checklist:
- Custom domain de Hosting (si existe) → se agrega a `ALLOWED_ORIGINS` en pre-flight; defaults cubren los dos dominios canónicos verificados.
- TTL policies requieren setup manual en consola (pre-flight); la corrección de rate_limits/idempotency/replay no depende de ellas (read-side filtering) — son limpieza.
- Divergencia deliberada vs StreamControl: body sin campo `data` NO es 400 acá (paridad con el wire Firebase, spec api-contract) — documentada en D14.
