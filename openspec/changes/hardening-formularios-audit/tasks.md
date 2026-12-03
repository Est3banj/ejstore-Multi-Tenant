# Tasks: Hardening Formularios Audit

> Phase: sdd-tasks · Project: ejstore-Multi-Tenant · Date: 2026-10-29
> Persistence: openspec → `openspec/changes/hardening-formularios-audit/tasks.md`
> Inputs: `proposal.md` (5 batches), `specs/{security-fixes,forms-validation,profile-completion,tooling-ci,verification-tests}/spec.md` (46 reqs / 83 scenarios), `design.md` (D1–D7 + rules-hybrid target, M1–M10 matrix, Verify b1–b5)
> Path correction applied (design note): handlers live at `functions/*.js` (root); only support modules under `functions/services/`.

## Global constraints (apply to EVERY task)

- **NO commits** — working tree left uncommitted for user review (assert `git status` shows changes only; never stage/commit).
- **NO deploys** (Gate E) — no `firebase deploy`, no rules upload, no Vercel/hosting deploy, no push to main.
- **NO local builds** — never run `npm run build` / `vite build`.
- **NO redesigns** — only added inputs, gating, error surfacing.
- **Additive-only** on shared surfaces (`AuthModal`, `authStore`, `auth.ts`, `otp`) — paused `compra-diamantes-freefire` untouched.
- Server errors: `HttpsError(gRPC, msgES, { code: 'MACHINE' })` → FE surfaces `error.message` (Spanish), tests assert `details.code` (design:Interfaces).
- Client validation is UX, never the security boundary (spec:forms-validation constraints).

## Verification commands (detected from package.json — reuse, do not invent)

| Command | Scope |
|---|---|
| `npm run test:api` | api suite (root → `npm --prefix api test`) |
| `cd functions && npm run test:all` | functions jest unit+integration (**needs emulator up**: `bash scripts/emulators.sh`) |
| `npm run test:run` | root vitest (src tests) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | eslint root (`--max-warnings 0`; pre-existing debt = known-red baseline, NOT a batch gate) |
| `npm run test:e2e` | Cypress — frozen after T4.3 (no-op echo) |
| `npx playwright test` | Playwright — **opt-in only** (`E2E_STAGING_URL`), never required by this change |

**Batch gate (every batch, all 5):** `npm run test:api` + emulator `cd functions && npm run test:all` + `npm run test:run` + `npm run typecheck` green + `git diff --stat` limited to the change's files + **zero-deploy assertion** (no deploy command executed anywhere).

## Ref conventions

- `spec:<domain>#<req>` — requirement heading in the delta spec (e.g. `spec:security-fixes#B6`, `spec:forms-validation#F16`, `spec:profile-completion#money-operation-gating`).
- `design:<D>` — `D1`…`D7` architecture decisions, `design:M1`…`M10` form matrix (D5), `design:rules-hybrid` (D8), `design:file-changes`, `design:verify-bN` (D7 batch gates).

## Risky tasks index (⚠️ — read the task body before touching)

| Task | Risk |
|---|---|
| **T1.1** | B1 guard — if the mandatory verify step surfaces a late/undiscovered `scripts/` caller, STOP and report before guarding/removing. |
| **T1.3** | Recharge MAX fail-closed: legacy pending recharge >5M becomes non-approvable (env `RECHARGE_MAX_AMOUNT` is the lever). |
| **T1.12** | `firestore.rules` edit — **NEVER DEPLOY**; file staged only. |
| **T2.3 / T2.4** | Profile bootstrap ordering — `users/{uid}` MUST be created before any `customers/{uid}` update, else deployed-rules `getUserRole()` denial. |
| **T3.2** | Shared-surface edit (`AuthModal`) — additive only; validation helpers go in the EXISTING `src/utils/validation.js` (see deviation note). |
| **T4.2** | `cd.yml` quarantine must land before ANY commit/push the user requests mid-change. |

---

## Batch 1 — Security-critical server guards + rules file (FILE-ONLY)

**Deps:** none. **Gate:** T1.13. **NO DEPLOY.**
> If the user asks for a commit/push at any point during this change → land **T4.2** first.

#### [x] T1.1 · Batch 1 · ⚠️ B1 `createSuperadminBootstrap` superadmin guard
- **Files:** `functions/tenants.js` (Modify) · `functions/tests/unit/tenantsBootstrap.test.js` (**New**)
- **Refs:** spec:security-fixes#B1 · design:D2 · design:verify-b1
- **Deps:** none
- **Do:** (1) **MANDATORY verify step first** — grep `scripts/`, `e2e/`, `monitoring/`, `.github/`, `docs/`, `README.md` for `createSuperadminBootstrap` callers and record the finding in this task's notes (design evidence: only `README.md:493` doc row, 0 real callers). (2) Insert guard after the `!context.auth` check: `context.auth.token.role !== 'superadmin'` → `HttpsError('permission-denied', 'Solo superadmins pueden ejecutar el bootstrap', { code: 'PERMISO_INSUFICIENTE' })`. Route removal is NOT allowed (needs explicit user approval).
- ⚠️ **If a legit caller is discovered that design missed: STOP, report to user, do not guard/remove unilaterally.**
- **Accept:** `cd functions && npm run test:unit` — new tests cover the 3 spec scenarios: non-superadmin → `permission-denied` + `details.code === 'PERMISO_INSUFICIENTE'` + no claims written; unauthenticated → auth error + no claims; superadmin → proceeds.
- **Notes (T1.1, 2026-10-29):** verify step re-ejecutado — `grep -rn createSuperadminBootstrap scripts/ e2e/ monitoring/ .github/ docs/ README.md src/` → **0 callers reales**; único hito = `README.md:493` (fila de docs). Referencias restantes = registro/ruta (`api/src/registry.js:42,89`), tests de export/registry (`functions/tests/unit/handlersExports.test.js:15`, `api/tests/registry.test.js:41`), artefacto build `.vercel/output/**` (ignorado). Disposición ejecutada: **guard** (sin remoción de ruta — requiere aprobación explícita del usuario, no otorgada). STOP-rule NO disparada.

#### [x] T1.2 · Batch 1 · B2a purchase balance sanity + forged-payload regression
- **Files:** `functions/services/purchaseService.js` (Modify — `processPurchase` after L52, `processBulkPurchase` L239-243) · `functions/purchases.js` (Modify — errorMap `BALANCE_INVALID` → `failed-precondition`, msg ES `'El saldo de la cuenta es inválido; contactá al soporte'`, `details.code: 'SALDO_INVALIDO'`) · `functions/tests/integration/purchases.test.js` (Extend)
- **Refs:** spec:security-fixes#B2a · spec:verification-tests#unit-tests-for-every-batch-1-server-guard · design:D3 §1-2
- **Deps:** none (may run in parallel with T1.1)
- **Do:** guard `typeof currentBalance !== 'number' || !Number.isFinite(...) || < 0` in BOTH transactions (bulk uses `freshBalance`); balance is already read inside the txn (verified `purchases.js:13` destructures only `{serviceId, tenantId, idempotencyKey}` — no payload balance exists) → add sanity + the regression test the spec demands.
- **Accept:** `cd functions && npm run test:integration` — new tests: payload `balance: 999999` IGNORED → outcome governed by server-read balance (500 < price → `SALDO_INSUFICIENTE`); poisoned doc (NaN/negative/non-number) → `SALDO_INVALIDO`; insufficient real balance → Spanish error, balance unchanged.

#### [x] T1.3 · Batch 1 · ⚠️ B6 recharge amount strict + MIN/MAX + action enum + approve-path re-validation
- **Files:** `functions/recharges.js` (Modify — `createRechargeRequest` L108-155 reorder, `processRecharge` L184-207/L220-226, `checkRechargePayment` IMAP branch L335-347, top-level consts) · `functions/tests/integration/recharges.test.js` (Extend)
- **Refs:** spec:security-fixes#B6 · design:D1 · design:D3 §5-7
- **Deps:** none
- **Do:** add `RECHARGE_MIN = 1000` and `RECHARGE_MAX` (env override `RECHARGE_MAX_AMOUNT`, default `5_000_000`, design:D1 exact snippet); validate `Number.isSafeInteger(amount) && ∈[MIN,MAX]` BEFORE the `add()` (replaces silent `parseInt` at L150); `processRecharge`: `action` enum `approve|reject` → else `invalid-argument 'Acción no válida' {code:'ACCION_INVALIDA'}` BEFORE any write; re-validate amount ∈[MIN,MAX] before approve `increment()`; `checkRechargePayment` IMAP auto-approve: invalid amount → `console.warn` + **skip** (stays pending for manual review).
- ⚠️ **FAIL-CLOSED:** a legacy pending recharge >5M can no longer be approved → reject with reason; operational lever = env `RECHARGE_MAX_AMOUNT` (document in notes).
- **Accept:** `cd functions && npm run test:integration` — `MONTO_INVALIDO` for `-5000`, `0`, `NaN`, `"1000abc"`, `999`, `> MAX` (no record created); `ACCION_INVALIDA` for `action:"deleteAll"` with status unchanged; approve of legacy >5M rejected; IMAP path skips invalid amount (no `increment`).

#### [x] T1.4 · Batch 1 · B5 `checkRechargePayment` ownership
- **Files:** `functions/recharges.js` (Modify — pre-poll check) · `functions/tests/integration/recharges.test.js` (Extend)
- **Refs:** spec:security-fixes#B5 · design:verify-b1 (T1.4)
- **Deps:** T1.3 (same file — apply after T1.3's reordering to avoid clobbering)
- **Do:** allow only owner (`recharge.userId === uid` OR `resellerId === uid`) OR superadmin OR admin of the recharge's tenant; else `permission-denied` `{code:'NO_AUTORIZADO'}` before any read/IMAP work.
- **Accept:** `cd functions && npm run test:integration` — non-owner poll → `NO_AUTORIZADO`, NO recharge PII returned, NO IMAP call triggered; owner path unchanged.

#### [x] T1.5 · Batch 1 · B4 `extraerCodigo` ownership + tenant (IDOR)
- **Files:** `functions/email-imap.js` (Modify — `extraerCodigo` L110, check after purchase read ~L123) · `functions/tests/integration/imap.test.js` (Extend)
- **Refs:** spec:security-fixes#B4 · design:M4
- **Deps:** none
- **Do:** authorize `purchase.customerId === uid || purchase.resellerId === uid` (resellerId INCLUDED — parity with rules `purchases read`, protects `ConsultarCodigo`) OR `role === 'superadmin' || (role === 'admin' && callerTenantId === purchase.tenantId)`; else `NO_AUTORIZADO`. No code/email-body returned on deny.
- **Accept:** `cd functions && npm run test:integration` — cross-user IDOR → `NO_AUTORIZADO` + no code/email leak; cross-tenant admin → rejected; owner extracts as today.

#### [x] T1.6 · Batch 1 · B7 `processSpin` tenant guard + balance sanity
- **Files:** `functions/roulette.js` (Modify) · `functions/tests/integration/roulette.test.js` (Extend)
- **Refs:** spec:security-fixes#B7 · design:D3 §3-4
- **Deps:** none
- **Do:** (1) after reading customer: `if (customer.tenantId && customer.tenantId !== tenantId) throw HttpsError('permission-denied', 'Tenant no autorizado', {code:'TENANT_INVALIDO'})` (parity `purchaseService.js:53-55`; legacy docs without tenantId unaffected); (2) fix `undefined < price === false` bug: `const bal = Number.isFinite(customer.balance) ? customer.balance : 0; if (bal < price) throw ...`.
- **Accept:** `cd functions && npm run test:integration` — cross-tenant spin → `TENANT_INVALIDO`, no balance charged, no spin recorded; doc without `balance` cannot pass the price check; same-tenant spin succeeds.

#### [x] T1.7 · Batch 1 · B8 ticket admin handlers (claims + tenant + whitelist + 404)
- **Files:** `functions/accounts.js` (Modify — `updateTicketCredentials` ~L245, `adminUpdateTicket` ~L344) · `functions/tests/integration/adminUpdateTicket.test.js` (Extend)
- **Refs:** spec:security-fixes#B8 · design:M9
- **Deps:** T1.9 (uses claims via `getUserRole` — land B12 authz shape first or together)
- **Do:** (a) authz via `getUserRole` claims (replace users-doc reads at L255-260 / L348-353); (b) read-before-update: `!exists` → `not-found` `{code:'TICKET_NO_ENCONTRADO'}`; (c) superadmin bypass OR `callerTenant === ticket.tenantId` else `NO_AUTORIZADO`; (d) explicit field whitelist in `adminUpdateTicket` (kill `...fields` spread at L354); (e) apply the tenant check also to the `purchaseDocId` touched in `updateTicketCredentials`.
- **Accept:** `cd functions && npm run test:integration` — cross-tenant admin rejected + ticket unchanged; extra payload keys (`customerId`, `tenantId`) NOT written; nonexistent ticketId → `TICKET_NO_ENCONTRADO` (404 semantics, not 500).

#### [x] T1.8 · Batch 1 · B9 `onUsuarioCreado` merge write
- **Files:** `functions/services/notificationTriggers.js` (Modify) · `functions/tests/integration/notificationTriggers.test.js` (Extend)
- **Refs:** spec:security-fixes#B9 · design:D4 (B9 coexistencia)
- **Deps:** none
- **Do:** merge `set()` (or field-scoped write) so existing `users/{uid}.role`/`tenantId` are never clobbered to `null`.
- **Accept:** `cd functions && npm run test:integration` — existing `role: "admin"` preserved after the trigger runs.

#### [x] T1.9 · Batch 1 · B12 `getUserRole` self-or-superadmin
- **Files:** `functions/auth.js` (Modify — `getUserRoleHandler` L21-25) · `functions/tests/integration/auth.test.js` (Extend); `functions/tests/unit/getUserRoleWiring.test.js` (Extend only if wiring assertions need it)
- **Refs:** spec:security-fixes#B12 · design:verify-b1 (T1.9)
- **Deps:** none
- **Do:** reject when `data.uid !== context.auth.uid` AND caller role !== `'superadmin'` → `permission-denied` `{code:'NO_AUTORIZADO'}`.
- **Accept:** `cd functions && npm run test:integration` (+ `npm run test:unit`) — arbitrary uid → `NO_AUTORIZADO` and no role/tenant returned; self query returns data as today; superadmin may query any uid.

#### [x] T1.10 · Batch 1 · B17 `checkEmailStatus` tenant scope
- **Files:** `functions/email-imap.js` (Modify — `checkEmailStatus` L354) · `functions/tests/integration/imap.test.js` (Extend)
- **Refs:** spec:security-fixes#B17 · design:M-matrix "F19 extra"
- **Deps:** none (coordinate with T1.5 — same file, apply as one edit pass if convenient)
- **Do:** accept `tenantId` from payload and validate `superadmin || (admin && payloadTenantId === claimsTenantId)` (copy pattern of `saveEmailConfig` L253-260) → else `permission-denied` `{code:'TENANT_INVALIDO'}` (msg ES).
- **Accept:** `cd functions && npm run test:integration` — admin of tenant A probing tenant B → `TENANT_INVALIDO`; own-tenant probe works.

#### [x] T1.11 · Batch 1 · B14 strict amount parse (×2) + F16 server bounds
- **Files:** `functions/admin.js` (Modify — `loadCustomerBalance` L22, `loadResellerBalance` L172, `createReseller` after required-params ~L76-78) · `functions/tests/integration/admin.test.js` (**New** — no admin test file exists today)
- **Refs:** spec:security-fixes#B14 · spec:forms-validation#F16 · design:D3 §8 · design:M8
- **Deps:** none
- **Do:** replace `parseInt(amount)` with strict integer validation (`/^-?\d+$/` on string + `Number.isSafeInteger`) in both load-balance functions; in `createReseller` add password strength (`length≥8 && /[a-zA-Z]/ && /\d/` → `invalid-argument` `{code:'PASSWORD_DEBIL'}`) and commission (`Number` finite ∈[0,100] → `{code:'COMISION_INVALIDA'}`).
- **Accept:** `cd functions && npm run test:integration` — `amount: "1000abc"` rejected Spanish (no silent 1000); `commissionPercent: 150` → `COMISION_INVALIDA`; password `123` → `PASSWORD_DEBIL`.

#### [x] T1.12 · Batch 1 · ⚠️ Rules hybrid — `firestore.rules` FILE-ONLY (**NO DEPLOY**)
- **Files:** `firestore.rules` (Modify — **staged file only**)
- **Refs:** spec:security-fixes#B2b · spec:forms-validation#F12 · spec:forms-validation#F20 · design:rules-hybrid (D8)
- **Deps:** none
- **Do:** apply EXACTLY the design's target: **Hunk 1** (guarded helpers — already local L11-21, no diff) · **Hunk 2** (replace accounts read L149-154: anonymous `!request.auth && resource.data.status == 'available'` branch FROM DEPLOYED + LOCAL `get(services)` admin resolution; do NOT copy `serviceTenantId`) · **Hunk 3** (local `get(services)` kept, no diff) · **Guard G1** `customers`: create `balance == 1000`, update cannot `affectedKeys().hasAny(['balance'])` for owner · **Guard G2** `services`: `price is number && price > 0`, `name is string && name.size() > 0` · **Guard G3** `banners`: `title is string && size() > 0`.
- ⚠️ **NEVER DEPLOY.** No `firebase deploy`, no rules upload. Deploy = cutover gate. Rollback = `git checkout -- firestore.rules`.
- **Accept:** (a) `git diff firestore.rules` == exactly the listed hunks/guards; (b) grep: anonymous `available` read clause present; (c) **emulator syntax/boot gate**: `firebase emulators:start --only firestore` (or `bash scripts/emulators.sh`) boots without a rules parse error; (d) zero deploy commands executed.
- **Notes (T1.12, 2026-10-29):** gate ejecutado — boot fresco vía `firebase emulators:exec --only firestore,auth` parseó `firestore.rules` sin errores de sintaxis; greps: G1 `balance == 1000` ×1 · G2 `price is number && >0` ×2 · G3 `title is string` ×2 · clause anónima `available` ×1 · helpers `userDocExists()` ×3 · `get(services)` ×5 · diff = exactamente Hunk 2 + G1/G2/G3 (Hunk 1 y 3 sin diff, como exige el design). **NO DEPLOY** — 0 comandos `firebase deploy`/upload ejecutados en esta sesión.

#### [x] T1.13 · Batch 1 · GATE
- **Files:** none (verification only) · **Refs:** design:verify-b1 · spec:verification-tests#gate-e-no-deploys · spec:verification-tests#suites-green-tree-uncommitted
- **Deps:** T1.1–T1.12
- **Accept:** emulator up → `cd functions && npm run test:all` green · `npm run test:api` green · `npm run test:run` green · `npm run typecheck` green · `git diff --stat` contains ONLY batch-1 files · rules content-check (hunks + G1/G2/G3 greps) passes · **0 deploy commands** (shell history/batch notes). If a commit/push is requested → T4.2 first.

---

## Batch 2 — Form fixes + profile modal

**Deps:** Batch 1 (server error contracts B3/B6 known). **Gate:** T2.11.

#### [x] T2.1 · Batch 2 · M2/bug-A RechargeModal: phone input + strict amount + server error surfacing
- **Files:** `src/components/RechargeModal.tsx` (Modify — transfer step L314-343, `handleConfirmPayment` L73, `handleTransfer` L54-60, catch L83-85)
- **Refs:** spec:forms-validation#F4 · spec:forms-validation#B15 · design:M2
- **Deps:** Batch 1 (T1.3 server contract `MONTO_INVALIDO` / `TELEFONO_REQUERIDO`)
- **Do:** phone input in transfer step — prefilled `customer?.phone || ''`, always editable, `required`, `type="tel"`, client-validated format; `handleConfirmPayment` sends `customerPhone: phone` (not `customer?.phone || ''`); `handleTransfer` strict amount (`/^\d+$/` + ≥1000 + `Number.isSafeInteger`, local Spanish toast = pattern A); catch → `showToast('error', error.message || fallback)` (pattern E — replaces generic toast).
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: negative/zero/non-integer/below-1000 blocked before network; server rejection shows its Spanish text verbatim; phone prefilled-but-editable for users with stored phone.
- **Notes (T2.1, 2026-10-29):** audit-first → el árbol NO traía trabajo batch-2 previo (sólo edits de migración no relacionados) → implementado completo. Phone input en transfer step (`required`, `type="tel"`, prefilled+editable+effect de re-prefill); `handleTransfer` estricto `/^\d+$/` + `≥1000` + `isSafeInteger` (patrón A, toasts ES); `handleConfirmPayment` valida teléfono (vacío/ formato vía `isValidPhone`) y envía `customerPhone` del input; catch → `error.message || fallback` (patrón E). Botón submit con gate extra `!phone.trim()` (patrón C). `isValidPhone` agregado al `src/utils/validation.js` EXISTENTE (placement del deviation T3.2 — no se creó el `.ts` hermano); T3.2 queda sólo con `isValidStrictAmount` + AuthModal.

#### [x] T2.2 · Batch 2 · B3 server phone fallback
- **Files:** `functions/recharges.js` (Modify — reorder `createRechargeRequest` L108-155: read `customers/{uid}` BEFORE the phone check) · `functions/tests/integration/recharges.test.js` (Extend)
- **Refs:** spec:security-fixes#B3 · design:D3 §5
- **Deps:** T1.3 (same file — apply after it)
- **Do:** `phone = (payload.customerPhone || '').trim() || docData.phone`; only when BOTH empty → `invalid-argument` `{code:'TELEFONO_REQUERIDO'}`.
- **Accept:** `cd functions && npm run test:integration` — empty payload phone + doc phone present → request created with doc phone; no phone anywhere → `TELEFONO_REQUERIDO` Spanish.
- **Notes (T2.2, 2026-10-29):** reorder ejecutado — lectura `customers/{uid}` (tenantId/resellerId/phone) ANTES de los checks; `phone = payload.trim() || docPhone`; `!phone` → `HttpsError('invalid-argument', 'El teléfono es requerido', {code:'TELEFONO_REQUERIDO'})`; el doc `recharges` persiste `customerPhone: phone` (fallback resuelto). Falta de nombre conserva el mensaje original (`invalid-argument` sin details.code — contrato pre-existente, no tocado). +2 tests integration (`B3 — server phone fallback`): fallback al doc phone ✓ y `TELEFONO_REQUERIDO` sin record creado ✓.

#### [x] T2.3 · Batch 2 · ⚠️ ProfileCompletionModal + Host + App mount (NEW)
- **Files:** `src/components/modals/ProfileCompletionModal.tsx` (**New** — dir doesn't exist) · `src/components/ProfileCompletionHost.tsx` (**New**) · `src/App.tsx` (Modify — 1 import + 1 node, inside providers, covers MainLayout/AdminLayout/ResellerLayout + bare Login route)
- **Refs:** spec:profile-completion#profile-completion-modal-trigger · spec:profile-completion#modal-dismissal-impossible · spec:profile-completion#completion-writes-phone · design:D4
- **Deps:** T2.4 (`ensureUserRecord` must exist first)
- **Do:** modal props `{ gated?: boolean; onCompleted?: () => void }`; gated states = no close button, backdrop no-op, Escape no-op; `phone` required + valid format, `firstName`/`lastName` optional prefilled-editable; submit sequence **`ensureUserRecord()` → await OK → `updateDoc(customers/{uid}, { phone, firstName?, lastName? })` → `authStore.setCustomer({...prev, phone})` → flag=false → unmount**; bootstrap failure → Spanish retryable error, NO customers write issued.
- ⚠️ **ORDERING is mandatory:** never emit the `customers/{uid}` update before the bootstrap await — under the DEPLOYED ruleset a missing `users/{uid}` doc makes `getUserRole()` error → deny (spec:profile-completion#users-uid-bootstrap-before-profile-write).
- **Accept:** `npm run test:run` + `npm run typecheck` green; unit tests (T5.2) assert no-dismiss + bootstrap-before-write ordering with mocks; manual: modal renders over recharge at all 4 openers (Header event, ResellerDashboard, Product, PerfilTab) via the single host.
- **Notes (T2.3, 2026-10-29):** creados `ProfileCompletionModal.tsx` (gated: sin botón X, backdrop no-op, Escape bloqueado con listener capture en `window`; z-[60] > RechargeModal z-50) + `ProfileCompletionHost.tsx` + mount en `App.tsx` dentro de `StoreProvider` (cubre MainLayout/AdminLayout/ResellerLayout + `/login` bare). Submit: `ensureUserRecord()` awaited ANTES de `updateDoc(customers)` (ordering verificado por test con promise controlada); fallo de bootstrap → `role="alert"` ES y cero escritura. `src/test/ProfileCompletion.test.tsx` (7 tests) cubre no-dismiss ×3 + ordering + failure + phone persistido (T5.2 completado para modal/flag; `validation.test.ts` sigue en T3.2).

#### [x] T2.4 · Batch 2 · ⚠️ `ensureUserRecord` + `requiresProfileCompletion` flag + Google branch
- **Files:** `src/services/auth.ts` (Modify — NEW `ensureUserRecord`) · `src/store/authStore.ts` (Modify — flag + derive)
- **Refs:** spec:profile-completion#users-uid-bootstrap-before-profile-write · spec:profile-completion#profile-completion-modal-trigger · spec:profile-completion#money-operation-gating · design:D4
- **Deps:** Batch 1 (B9 coexistence), none for the rest
- **Do:** `ensureUserRecord(uid)`: `getDoc(users/{uid})` → exists → return WITHOUT writing (clobber-safe vs undeployed B9-fix); missing → `await customCallable('onUsuarioCreado', {})` (already deployed, registry `api/src/registry.js:93`); read error → await callable too (fail-closed). Flag: `requiresProfileCompletion: boolean` (default false) derived by `computeProfileRequirement(user, role, customer)` = `role==='client' && providerData.some(p=>p.providerId==='google.com') && customer && !customer.phone`; set in initialize client-branch (after set customer), `setCustomer`, `refreshCustomer`, `logout(false)`. Trigger on BOTH fresh popup and session restore (`onAuthChange` single funnel — no per-surface edits). Purchase NOT gated; recharge gated by the host overlay (NO RechargeModal gating edit).
- ⚠️ **Additive-only** on `authStore`/`auth.ts` (paused `compra-diamantes-freefire`).
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: Google user w/o phone → modal on fresh sign-in AND on reload; password user → never; recharge attempt with flag=true → profile modal instead of proceeding; purchase proceeds untouched.
- **Notes (T2.4, 2026-10-29):** `ensureUserRecord` en `auth.ts` (read-check → existe: return sin escribir / missing o read-error: `await customCallable('onUsuarioCreado', {})` fail-closed). `computeProfileRequirement` exportada de `authStore.ts`; flag seteado en: rama client de `initialize` (bootstrap SÓLO si provider `google.com`, con try/catch para no romper el init), `setCustomer`, `refreshCustomer`, `logout`, y explícito `false` en ramas admin/reseller/null-user. Host con gating por overlay (sin edit de RechargeModal ni Product.jsx — purchase SIN gate ✓). Tests: `src/test/authStore-profile.test.ts` (matriz derive ×5 + setCustomer + logout + restore-bootstrap + restore-con-phone + password) ✓.

#### [x] T2.5 · Batch 2 · B15 `SIGNUP_BONUS` unification
- **Files:** `src/services/auth.ts` (Modify — NEW const `SIGNUP_BONUS = 1000` used at `register` L93, `ensureCustomerDoc` L126, fallback L249 replacing `balance: 0`)
- **Refs:** spec:forms-validation#B15 · design:M-matrix "B15"
- **Deps:** none (same file as T2.4 — apply in one pass)
- **Do:** single constant drives registration AND fallback creation (matches rules guard G1 `balance == 1000`).
- **Accept:** `npm run test:run` + `npm run typecheck` green · grep shows one definition, three usages; fallback-created doc balance === 1000.
- **Notes (T2.5, 2026-10-29):** grep = **1 definición + 4 usos** (desviación menor documentada): los 3 write-sites del task (`register`, `ensureCustomerDoc`, fallback `setDoc`) + **4to uso = objeto de retorno del fallback** (`balance: SIGNUP_BONUS`) — dejar `balance: 0` en el return habría creado UNA NUEVA inconsistencia 0-vs-1000 entre doc y estado en memoria (contradice el spirit de B15). Usos = 1000 en todos ✓ (regla G1 `balance == 1000`).

#### [x] T2.6 · Batch 2 · F12 client gate (Services name/price)
- **Files:** `src/pages/admin/Services.jsx` (Modify — `handleSubmit` L213-222, pattern B)
- **Refs:** spec:forms-validation#F12 · spec:security-fixes#B14 · design:M6
- **Deps:** none
- **Do:** BEFORE `setUploading(true)`: `if (!formData.name.trim()) alert('El nombre es obligatorio'); const p = Number(formData.price); if (!Number.isFinite(p) || p <= 0) alert('Precio inválido...')`.
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: empty/non-numeric price blocked (Spanish), no `services` write; valid name+price saves as today.

#### [x] T2.7 · Batch 2 · F16 client (password strength + commission bounds)
- **Files:** `src/pages/admin/AdminResellers.tsx` (Modify — `handleCreateReseller` L67-91, patterns A/D)
- **Refs:** spec:forms-validation#F16 · design:M8
- **Deps:** none (server counterpart T1.11 already landed)
- **Do:** password `length≥8 && /[a-zA-Z]/ && /\d/`; commission taken RAW from FormData → if `!==''` then `Number` finite ∈[0,100] (kill `Number(..) || 0` swallowing `150`/garbage); Spanish errors via existing banner/toast pattern.
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: password `123` and `commissionPercent: 150` blocked client-side with Spanish message (server rejects same values per T1.11).
- **Notes (T2.7, 2026-10-29):** guards ANTES de `setCreating(true)` (patrón A con `showToast('error', …)`); commission tomada RAW del FormData (empty → 0; si presente → `Number` finito ∈[0,100] — `150`/basura ya no se tragan). Nota: el input password tiene `required` nativo → vacío lo intercepta el browser antes del handler (bloqueado igual, mensaje nativo ES del browser); `123` → mensaje propio ES ✓ (paridad server `PASSWORD_DEBIL`/`COMISION_INVALIDA` de T1.11 ✓).

#### [x] T2.8 · Batch 2 · F21/F22 save-gating parity (EmailConfig + Settings SMTP)
- **Files:** `src/pages/admin/EmailConfig.tsx` (Modify — L187) · `src/pages/admin/Settings.tsx` (Modify — L640)
- **Refs:** spec:forms-validation#F21 · design:M-matrix F21/F22
- **Deps:** none
- **Do:** EmailConfig: `disabled={saving || !changed || !email || !password || !host || !port}` (add `!password`/`!port`; mirror the Test button style at L183). SMTP: `disabled={saving || !config.host || !config.user || !config.pass}` (`from` optional — verified against `functions/email.js:286-289`).
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: save disabled while a server-required field is empty → enables when filled (no guaranteed-400 click).

#### [x] T2.9 · Batch 2 · F26/M10/B13 remove dead Tenants delete action
- **Files:** `src/pages/admin/Tenants.tsx` (Modify — remove `handleDelete` L49-58 + delete button JSX)
- **Refs:** spec:forms-validation#F26 · design:M10
- **Deps:** none
- **Do:** remove the affordance (rules have no `allow delete` → action can never succeed); explanation text optional, no redesign.
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: page renders with NO delete affordance.

#### [x] T2.10 · Batch 2 · F7/M3 ticket parity verification (expected: zero diff)
- **Files:** `src/pages/customer/Reportar.tsx` (Verify) · `src/pages/reseller/ResellerReportar.tsx` (Verify)
- **Refs:** spec:forms-validation#F7 · design:M3
- **Deps:** none
- **Do:** confirm required-field submit validation already exists (customer: email/serviceId/subject/description; reseller + `purchaseId`); record server-gap disposition → follow-up `createTicket` callable (rules-deploy-gated) + rate-limiter candidate (B10) as notes on this task (carried to verify-report). No code change expected — if parity is broken, fix ONLY the missing guard, nothing else.
- **Accept:** `npm run test:run` green · manual: empty subject blocked with Spanish error, no Firestore write · zero (or guard-only) diff on these files asserted at T2.11.
- **Notes (T2.10, 2026-10-29):** verificación confirmada — `Reportar.tsx` valida `emailFinal || serviceId || subject || description` antes de `createTicket` (`src/pages/customer/Reportar.tsx:100-104`); `ResellerReportar.tsx` idem + `purchaseId` (`src/pages/reseller/ResellerReportar.tsx:159-161`). **Zero batch-2 diff en ambos archivos** (el diff sucio de `ResellerReportar.tsx` es la migración pre-existente `adminDb→db`/`adminUser→user`, ajeno al change). **Disposición server-gap F7 (carried to verify-report):** `createTicket` es direct-Firestore (`src/services/marketplace.ts:326` → `addDoc(tickets)`, sin validación server de campos) → follow-up = **`createTicket` callable (rules-deploy-gated)** + **rate-limiter candidate B10** (idempotencyKey FE / wiring de rate-limit sólo donde sea code-level sin deploy — ver B10 disposition batch 3). NO callable nuevo creado en este change.

#### [x] T2.11 · Batch 2 · GATE
- **Files:** none (verification) · **Refs:** design:verify-b2 · spec:verification-tests#paused-change-untouched · spec:verification-tests#27-form-client-server-validation-matrix
- **Deps:** T2.1–T2.10
- **Accept:** `npm run test:run` + `npm run typecheck` + `npm run test:api` + emulator `cd functions && npm run test:all` green · new unit tests present in `src/test/` (modal + flag) · **M-matrix check: every touched M-row has client gate AND server handler (or documented disposition)** · shared-surface diff (`AuthModal`, `authStore`, `auth.ts`) reviewed additive-only vs `compra-diamantes-freefire` · `git diff --stat` = batches 1–2 files only · **zero deploys**.
- **Notes (T2.11, 2026-10-29):** GATE GREEN —
  (a) `npm run test:run` **56/56** (38 baseline + 18 nuevos: 7 modal + 11 flag) exit 0 · `npm run typecheck` exit 0 · `npm run test:api` **69/69** exit 0;
  (b) emulator `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` (forma serial documentada, `docs/local-dev.md:111`) → **24 suites / 351 tests GREEN** (349 baseline + 2 B3), emulador apagado limpio (0 procesos residuales);
  (c) eslint sobre 16 archivos tocados = **16 errors / 10 warnings = idéntico al baseline HEAD** (0 nuevos; errores = `no-explicit-any`/unescaped-entities pre-existentes) — archivos nuevos (modal, host, tests, App/authStore/auth/validation edits de batch 2) aportan **0 problemas**;
  (d) M-matrix filas tocadas: M2 client (phone input + strict amount + pattern E) + server (B3/B6 en `functions/recharges.js`) ✓ · M6 client (nombre/precio) + rules staged G2 ✓ · M8 client (pw/comisión) + server `PASSWORD_DEBIL`/`COMISION_INVALIDA` ✓ · F21/F22 disabled-gates + server ya requiere ✓ · M10 delete removido + rules sin `allow delete` ✓ · M3/F7 parity verificada + disposición documentada (T2.10) ✓ · B15 constante unificada ✓ · profile spine (inputs visibles+editables, client validation, bootstrap-awaited callable server) ✓;
  (e) shared-surface: `AuthModal.tsx` NO tocado por batch 2 (su diff sucio = migración pre-existente); `authStore`/`auth.ts` edits de esta sesión = **aditivos** (flag + helper + `ensureUserRecord` + SIGNUP_BONUS; ningún removido);
  (f) `git diff --stat` de archivos batch-2 + untracked nuevos = los 16 listados en apply-progress; el resto del tree sucio = baseline migración preservado (R-E);
  (g) **ZERO deploys** — sólo tests/emuladores en la sesión; HEAD sin mover, sin commits, sin `firebase deploy`/rules upload/vercel/push.

---

## Batch 3 — Validation sweep (all panels)

**Deps:** Batch 2. **Gate:** T3.8. **No redesigns.**

#### [x] T3.1 · Batch 3 · F15 strict client amount (admin load balance)
- **Files:** `src/pages/admin/Clientes.tsx` (Modify — `handleRecharge` L104-108, pattern B)
- **Refs:** spec:forms-validation#F15 · design:D3 §8 (client side)
- **Deps:** Batch 2
- **Do:** strict string integer `/^\d+$/` + `≥ 1000` (today `parseInt('1000abc') === 1000` passes).
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: `1000abc` / `999` blocked with Spanish error, no call made.
- **Notes (T3.1, 2026-10-29):** audit-first → **GAP total** (`parseInt(rechargeAmount)` silencioso + `!amount || amount < 1000` sólo cubría min). Implementado: guard vía el helper compartido **`isValidStrictAmount`** (semántica idéntica al inline del task: `/^\d+$/` + safe-integer + ≥1000 — reutiliza el helper de T3.2 en vez de duplicar el regex, deviation de forma documentada) → `alert('Monto inválido; debe ser un número entero (mínimo $1,000)')` (ES, paridad con textos server `MONTO_INVALIDO` de `functions/admin.js:31,34`) ANTES de `setRecharging(true)`/cualquier callable. `amount = Number(raw)` mantiene el contrato numérico de `loadCustomerBalance`. Evidencia: `src/pages/admin/Clientes.tsx:8,106-112`.

#### [x] T3.2 · Batch 3 · ⚠️ F1/M1 registration validation + shared validation helpers
- **Files:** `src/utils/validation.js` (**Modify — extend the EXISTING file**) · `src/components/AuthModal.tsx` (Modify — `handleSubmit` L40-62, pattern A)
- **Refs:** spec:forms-validation#F1 · design:M1 · design:file-changes
- **Deps:** T2.5 (`SIGNUP_BONUS` constant)
- ⚠️ **DEVIATION from design (recorded):** design said "NEW `src/utils/validation.ts`", but `src/utils/validation.js` already exists and is imported by `Settings.tsx`/`Banners.jsx`/`Services.jsx`. A sibling `.ts` would diverge between Vite resolution (.js first) and TS resolution (.ts first) → add `isValidPhone` / `isValidStrictAmount` to the EXISTING `src/utils/validation.js` instead. Unit-testable either way.
- **Do:** submit guard: `isValidPhone()` + trim of `firstName`/`lastName` + non-empty required fields → Spanish field error before any Firebase call; balance stays `SIGNUP_BONUS` (never user input).
- **Accept:** `npm run test:run` (includes new `src/test/validation.test.ts`) + `npm run typecheck` green · manual: empty phone blocks registration with Spanish error, no auth/account write · shared surface additive-only.
- **Notes (T3.2, 2026-10-29):** audit-first → `isValidPhone` **pre-done en batch 2** (deviation R-F) → gap real = `isValidStrictAmount` + guard de AuthModal + test. (1) **`isValidStrictAmount(value, min = 1000, max = Number.MAX_SAFE_INTEGER)`** en `src/utils/validation.js` (TDD-lite: test RED 5 fallas → implement → GREEN 6/6): trim de string + `/^\d+$/` + `Number.isSafeInteger` + bounds — espejo de `parseRechargeAmount`/`parseStrictInteger` server. Defaults = floor de dinero 1000 (paridad F15/F4); **el caso `5_000_001` de T5.2 requiere max explícito** `(v, 1000, 5_000_000)` (el server `loadCustomerBalance` NO tiene max — no se inventó un tope no spec'ado). (2) **AuthModal** guard SOLO en `mode==='register'`, antes de `setLoading` (cero llamada Firebase): campos obligatorios trimmeados → `'Completa todos los campos obligatorios'` · phone vacío → `'El teléfono es requerido'` (paridad exacta server B3) · formato → `'Ingresa un teléfono válido'` (paridad RechargeModal L80); `register()` recibe valores trimmeados; balance NO tocado (`SIGNUP_BONUS` en auth.ts). (3) `src/test/validation.test.ts` **NEW** — 6 tests: phone acepta/rechaza (7-15 dígitos, `+`, separadores) + strict-amount coerción (`1000abc`/`10.5`/`1e4`), rango/basura (`0`/`-5000`/`999`/vacío/`null`/`NaN`/no-safe), bounds explícitos recharge. Shared-surface: diff de sesión = import + bloque de guard (aditivo; OTP/Google/migración intactos).

#### [x] T3.3 · Batch 3 · F20 banner title required
- **Files:** `src/pages/admin/Banners.jsx` (Modify — `handleSubmit` L102-115, pattern B)
- **Refs:** spec:forms-validation#F20 · design:M-matrix F20
- **Deps:** Batch 2
- **Do:** `if (!String(formData.title).trim()) alert('El título es obligatorio')` before write (rules G3 staged in T1.12).
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: empty title blocked Spanish, no write.
- **Notes (T3.3, 2026-10-29):** audit-first → **GAP total** (sólo guards de URL/imagen existentes). Implementado: primer guard de `handleSubmit` — `if (!formData.title || !String(formData.title).trim()) { alert('El título es obligatorio'); return; }` (defensa `!formData.title` además del `String().trim()` literal por si el campo llega `undefined`/`null` — `String(undefined)` = `'undefined'` pasaría el task literal) → **antes de `setUploading(true)` y de cualquier `uploadImage`/write**. Paridad con rules staged G3 (`firestore.rules` — T1.12). Evidencia: `src/pages/admin/Banners.jsx:105-108`.

#### [x] T3.4 · Batch 3 · F24 roulette settings validation sweep + disposition
- **Files:** `src/pages/admin/RouletteSettings.tsx` (Modify)
- **Refs:** spec:forms-validation#F24 · design:M-matrix F24
- **Deps:** Batch 2
- **Do:** keep existing sum==100 gate (L291); add: `pricePerSpin` safe-integer ≥0, `spinsForFreeSpin` integer ≥1, `dailySpinningLimit` numeric ≥0 if present, probabilities numeric ≥0 — all before `setDoc`, Spanish errors. Record server gap as follow-up (direct-FS → rules-deploy-gated config validation) in task notes.
- **Accept:** `npm run test:run` + `npm run typecheck` green · manual: probabilities summing to 90 blocked, no write.
- **Notes (T3.4, 2026-10-29):** audit-first → archivo **intacto** en el baseline (GAP total: ningún guard salvo el botón). Implementado en `handleSave` ANTES de `setSaving`/`saveRouletteConfig`: (a) `pricePerSpin` `Number.isSafeInteger && ≥0` · (b) `spinsForFreeSpin` `Number.isInteger && ≥1` · (c) `prizes.some(p => !Number.isFinite(p.probability) || p.probability < 0)` → alerts ES. Gate sum==100 **mantenido** (botón `disabled={saving || totalProbability !== 100}` L304 + warning visible L292 — escenario "sum 90 → blocked, no write" satisfecho: botón deshabilitado + mensaje ES). **`dailySpinningLimit`: n/a** — grep `dailySpinningLimit|dailySpin` en `src/` + `functions/` = **0 hits** → campo no existe ("if present" del task) → documentado, sin código muerto inventado. **Disposición server-gap F24 (carried to verify-report):** `saveRouletteConfig` es direct-Firestore (`src/services/firestore.ts:543`) → follow-up = **config validation en rules (rules-deploy-gated)**; callable nuevo fuera de scope. Evidencia: `src/pages/admin/RouletteSettings.tsx:42-58,304`.

#### [x] T3.5 · Batch 3 · B16 CSPRNG link tokens
- **Files:** `src/pages/reseller/MisClientes.tsx` (Modify — `generateToken` L105-112)
- **Refs:** spec:forms-validation#B16 · design:M-matrix F10/B16
- **Deps:** Batch 2
- **Do:** `crypto.getRandomValues` base62 generator, token length 20 unchanged, additive only.
- **Accept:** `npm run test:run` + `npm run typecheck` green · grep: no `Math.random` remains in `generateToken`; generated token length 20.
- **Notes (T3.5, 2026-10-29):** audit-first → **GAP total** (`Math.floor(Math.random() * 62)` ×20). Implementado: `crypto.getRandomValues(new Uint8Array(20))` → mismo alphabet base62, mismo loop, **largo 20 idéntico** (aditivo: sólo cambia la fuente de entropía). Grep post: `Math.random` = **0 hits** en el archivo; `getRandomValues` = L108. Nota: selección `% 62` tiene sesgo de módulo residual (256 = 4·62+8 → 8 chars 25% más probables; ~119.2 vs 119.5 bits) — irrelevante para el threat model de un link de 62^20; rejection sampling sería over-engineering para este token (documentado, no codeado).

#### [x] T3.6 · Batch 3 · Verify-only forms + disposition records (F18, F13, F5 + B10/B11)
- **Files:** `src/pages/admin/Recharges.tsx` (Read-only/verify) · `src/components/admin/AccountFormModal.tsx` (Read-only/verify) · `src/pages/Product.jsx` (Read-only/verify) · notes appended to this task in `tasks.md`
- **Refs:** spec:forms-validation#F18 · spec:forms-validation#F13 · spec:forms-validation#F5 · spec:security-fixes#B10-B11
- **Deps:** Batch 2
- **Do:** confirm (no code change): Recharges sends only `'approve'|'reject'`; AccountFormModal keeps email-required/password-on-create; Product payload = `serviceId`+`tenantId` only with errors surfaced. Write dispositions: B10 Deferred-with-candidates (idempotencyKey FE, rate-limiter wiring), B11 Partial (B8 only), F7/F13/F24-server follow-ups (callable/rules-deploy-gated).
- **Accept:** zero diff on the three files asserted in T3.8 · dispositions written and carried to `verify-report.md` at sdd-verify.
- **Notes (T3.6, 2026-10-29):** verificación confirmada, **zero diff de sesión en los 3 archivos**: (a) **F18** `Recharges.tsx` — sólo `action: 'approve'` (L100) / `action: 'reject'` (L115); tercer action jamás sale del cliente (enum server B6 en `functions/recharges.js`); (b) **F13** `AccountFormModal.tsx` — email `required` (L152) + password `required={!isEditing}` (L167) = required-on-create intactos, validación cliente sin cambios; (c) **F5** `Product.jsx` — payload `{serviceId: id, tenantId: tenant.id}` ÚNICO (L123-126, sin balance/idempotencyKey), error surfacing `setPurchaseError(error.message || …)` (L142), terms gate sin tocar. **Disposiciones (carried to verify-report):** · **B10** = **Deferred-with-candidates**: candidatos = idempotencyKey FE (`processPurchase` payload) + wiring de rate-limiter sólo donde sea code-level sin deploy — **sin wiring dormante en este change**; · **B11** = **Partial** (sólo B8 guard en `createSuperadminBootstrap`; remoción de ruta = requiere aprobación explícita del usuario, no otorgada); · **F7** = `createTicket` callable (**rules-deploy-gated**) + rate-limiter candidate (B10); · **F13** = path-split single-create vs `createAccountWithProfiles` → follow-up callable/rules (**rules-deploy-gated**); · **F24-server** = config validation en rules (**rules-deploy-gated**) — ver notes T3.4. Ninguna de estas follow-ups se implementa en este change (out of scope, L386-388).

#### [x] T3.7 · Batch 3 · M1–M10 parity pass (panel by panel)
- **Files:** none expected (audit); any fix must stay inside the matrix file list
- **Refs:** spec:verification-tests#27-form-client-server-validation-matrix · design:M1…M10 (D5)
- **Deps:** T3.1–T3.6
- **Do:** walk all 10 M-rows + F15/F18/F20/F21/F22/F24/F5/F10: each form = required fields visible + client gate (pattern A–F) + server handler or documented disposition; all messages Spanish; zero visual restyle anywhere in the diff. Report any matrix row found incomplete BEFORE editing out-of-matrix files.
- **Accept:** `npm run test:run` + `npm run typecheck` green · checklist completed with evidence (file:line per row).
- **Notes (T3.7, 2026-10-29):** parity pass completo — **0 filas incompletas, 0 edits fuera de matriz, 0 restyle** (los diffs de sesión son guard blocks/alerts/imports; ninguna regla visual, clase o layout tocada):

| Row | Client gate (evidencia file:line) | Server / disposition | Msg ES |
|---|---|---|---|
| M1/F1 | `AuthModal.tsx:48-63` (trim + required + `isValidPhone`; balance = SIGNUP_BONUS, nunca input) | rules staged G1 (T1.12) | ✓ |
| M2/F4 | `RechargeModal.tsx:63,76,80` (monto estricto, phone required+format) + `type=tel` L351 | `functions/recharges.js` B3/B6 (T1.3/T2.2) | ✓ |
| M3/F7 | `Reportar.tsx:101` · `ResellerReportar.tsx:160` (parity ya existente, T2.10) | direct-FS → `createTicket` callable (disposición T3.6) | ✓ |
| M4/F8 | Client OK — `ConsultarCodigo.tsx:45,85,95` (prefiltro por `resellerId == uid`) | `email-imap.js extraerCodigo` B4 (T1.5) | ✓ |
| M5/F11 | Client OK (sin cambio) | `roulette.js processSpin` B7 (T1.6) | ✓ |
| M6/F12 | `Services.jsx:223,229` (nombre + precio) | rules staged G2 (T1.12) | ✓ |
| M7/F13 | `AccountFormModal.tsx:152,167` (sin cambio — verificado T3.6) | path-split → follow-up (disposición T3.6) | ✓ |
| M8/F16 | `AdminResellers.tsx:75-80` (pw ≥8+letra+dígito, commission RAW ∈[0,100]) | `functions/admin.js` `PASSWORD_DEBIL`/`COMISION_INVALIDA` (T1.11) | ✓ |
| M9/F19 | Client OK (`AdminTickets.tsx:100-102` carga credentials, gate existente) | `accounts.js` B8 (T1.7) | ✓ |
| M10/F26 | `Tenants.tsx` `handleDelete` = **0 hits** (removido T2.9) | rules sin `allow delete` | ✓ |
| F15 | `Clientes.tsx:106-112` (strict, este batch) | `admin.js` strict parse (T1.11) | ✓ |
| F18 | `Recharges.tsx:100,115` (sólo approve\|reject, verificado T3.6) | enum B6 (T1.3) | ✓ |
| F20 | `Banners.jsx:105-108` (título, este batch) | rules staged G3 (T1.12) | ✓ |
| F21/F22 | `EmailConfig.tsx:187` · `Settings.tsx:640` (disabled gates, T2.8) | server ya require (email-imap/email) | ✓ |
| F24 | `RouletteSettings.tsx:42-58` + sum gate L304 (este batch) | direct-FS → rules follow-up (T3.4) | ✓ |
| F5 | `Product.jsx:123-126,142` (payload + surfacing, verificado T3.6) | B2a server-authoritative (T1.2) | ✓ |
| F10/B16 | `MisClientes.tsx:108` CSPRNG (este batch) | n/a (client) | ✓ |
| B15 | `auth.ts` SIGNUP_BONUS 1 def + 4 usos (T2.5) | rules G1 | ✓ |

- `npm run test:run` 62/62 + `npm run typecheck` exit 0.

#### [x] T3.8 · Batch 3 · GATE
- **Files:** none (verification) · **Refs:** design:verify-b3 · spec:verification-tests#suites-green-tree-uncommitted
- **Deps:** T3.1–T3.7
- **Accept:** `npm run test:run` + `npm run typecheck` + `npm run test:api` + emulator `cd functions && npm run test:all` green · `git diff --stat` = batches 1–3 files only · zero deploys · zero-redesign assertion (no restyling commits in the diff).
- **Notes (T3.8, 2026-10-29):** GATE GREEN —
  (a) `npm run test:run` **62/62** (56 baseline batch-2 + 6 nuevos `validation.test.ts`) exit 0 · `npm run typecheck` exit 0 · `npm run test:api` **69/69** exit 0;
  (b) emulator serial `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` (forma documentada) → **corrida 1: 2 flaky en `notificationTriggers.test.js`** (mock-count `sendTelegramAdminNotification` 2≠1 en tests de concurrencia) → **investigado: 0 edits de `functions/` en batch 3** (diff de sesión = sólo `src/`), suite aislada **25/25 GREEN**, CAS transaccional correcto (`notificationTriggers.js:81-87`), re-corrida completa → **24 suites / 351 tests GREEN exit 0** → clasificado = flake de timing pre-existente (mismo código verde en gate T2.11), NO server drift. Emulador apagado, **0 procesos residuales** (`pgrep` = 0);
  (c) eslint sobre los 7 archivos de sesión = **8 errors / 3 warnings = baseline pre-edit exacto** (sólo `no-explicit-any`/`unescaped-entities`/`exhaustive-deps` pre-existentes, líneas desplazadas por mis inserts; `validation.test.ts` aporta 0);
  (d) `git diff` acotado: **delta de sesión = 6 src + 1 test nuevo** (`validation.js`, `AuthModal.tsx`, `Clientes.tsx`, `Banners.jsx`, `RouletteSettings.tsx` [antes intacto], `MisClientes.tsx`, `src/test/validation.test.ts`)+ artefactos openspec; el resto del tree = baseline batches 1–2 + migración preservado (R-E). Verify-only T3.6 = zero diff ✓;
  (e) **zero-redesign**: sólo guards/alerts/imports/cryptographic source — 0 clases, estilos, layouts o colores tocados en la sesión;
  (f) **ZERO deploys** — sólo tests/emuladores/editores en la sesión; sin `firebase deploy`, sin rules upload, sin vercel, sin push; HEAD sin mover, sin commits.

---

## Batch 4 — Tooling / CI (independent — may parallel batches 1–3; quarantine BEFORE any push)

#### [x] T4.1 · Batch 4 · eslint config-only fix (root + functions)
- **Files:** `.eslintrc.cjs` (Modify) · `functions/.eslintrc.js` (Modify)
- **Refs:** spec:tooling-ci#eslint-config-only-fix · design:D6a
- **Deps:** none
- **Do:** root: `env: { browser: true, node: true, es2020: true }` + `ignorePatterns: ['dist', '.eslintrc.cjs', 'cypress', 'playwright-report', 'test-results']`. functions: `extends: ["eslint:recommended"], env: { node: true, es2021: true }, overrides: [{ files: ["tests/**/*.js"], env: { jest: true } }]`. **CONFIG ONLY — no source file may be edited to silence lint.**
- **Accept:** record before/after: `npm run lint 2>&1 | grep "no-undef" | grep -cE "(require|module|__dirname)"` → **0** after; `cd functions && npx eslint . --ext .js` shows the same no-undef elimination. Full lint may stay red = known-red baseline (documented, NOT a batch gate). `--max-warnings 0` untouched.
- **Notes (T4.1, 2026-10-30):** audit-first → **PRE-DONE** (diffs idénticos a D6a; HEAD de `functions/.eslintrc.js` era blob JSON sin `module.exports` → `eslint:recommended` nunca aplicaba). Medición honesta (probe aislado `--no-eslintrc --config` in-project con config HEAD vs configs actuales, 5 archivos probes): **35 → 0** no-undef (`require|module|__dirname`); full-root grep = 0; functions `--ext .js` = 0 no-undef. Baseline known-red documentado: root **445 problems** / functions **259 problems** (pre-existentes, NO gate). Cero source files editados para silenciar lint. Cero edits de sesión (sólo audit + medición).

#### [x] T4.2 · Batch 4 · ⚠️ `cd.yml` quarantine (kill push-to-main deploy)
- **Files:** `.github/workflows/cd.yml` (Modify)
- **Refs:** spec:tooling-ci#cd-yml-quarantine · design:D6b · proposal risk "cd.yml auto-deploys on push"
- **Deps:** none — **but MUST land before any commit/push action requested by the user at any point in this change** (no task in this change pushes; if a push is requested, this task goes first).
- **Do:** remove the `push: branches: [main]` block from `on:` (workflow_dispatch-only) + add the quarantine comment (the comment IS the rollback). Leave `ci.yml` / `ci-cd.yml` untouched (quarantine kills DEPLOY, not verification). Do NOT comment out job bodies.
- **Accept:** YAML parses — `node -e "require('js-yaml').load(require('fs').readFileSync('.github/workflows/cd.yml','utf8'))"` (or `actionlint` if installed) exits 0 · grep: no `push:` trigger remains in `cd.yml` · `deploy-production` (requires `event == push`) inert · zero deploys.
- **Notes (T4.2, 2026-10-30):** audit-first → **PRE-DONE** (diff idéntico a D6b, quarantine comment = rollback presente; landed ANTES de cualquier push, como exige el task). Gate: YAML parse OK (`js-yaml`); `on keys: [ 'workflow_dispatch' ]` (0 trigger push); `deploy-production.if` exige `event_name == 'push'` → inerte ante cualquier push/merge; `deploy-staging.if` acepta dispatch manual (acto consciente, R8); `ci.yml`/`ci-cd.yml` intactos. Cero edits de sesión (sólo audit + medición); cero deploys.

#### [x] T4.3 · Batch 4 · Cypress freeze (`test:e2e` no-op)
- **Files:** `package.json` (Modify — `test:e2e` script only)
- **Refs:** spec:tooling-ci#cypress-frozen · design:D6c
- **Deps:** none
- **Do:** replace `"test:e2e": "cypress run"` with the FROZEN echo (exit 0) pointing at this change + the Playwright alternative (`npm run e2e`). `cypress/` directory NOT deleted; `test:e2e:staging`/`test:e2e:production` untouched (already inert via T4.2).
- **Accept:** `npm run test:e2e` → prints frozen notice, exit 0, Cypress never starts · `ls cypress` intact (files preserved).
- **Notes (T4.3, 2026-10-30):** audit-first → **PRE-DONE** (mensaje freeze idéntico a D6c). Gate: `npm run test:e2e` → `[FROZEN] Cypress stash…` exit 0 sin arrancar Cypress · `cypress/` intacto (`e2e fixtures`, cero deletes) · `test:e2e:staging/production` sin tocar (inerentes en push vía T4.2; `ci.yml` referencia `test:e2e` → queda no-op verde). Cero edits de sesión.

#### [x] T4.4 · Batch 4 · GATE
- **Files:** none (verification) · **Refs:** design:verify-b4 · spec:tooling-ci constraints
- **Deps:** T4.1–T4.3
- **Accept:** eslint no-undef (`require|module|__dirname`) count = **0** before/after recorded · `cd.yml` YAML valid + push trigger gone · `npm run test:e2e` no-op green · full suites green (`npm run test:api`, emulator `cd functions && npm run test:all`, `npm run test:run`, `npm run typecheck`) · zero deploys.
- **Notes (T4.4, 2026-10-30):** GATE GREEN —
  (a) no-undef before/after = **35 → 0** (probe aislado config HEAD vs actual sobre `functions/{tenants,admin,config}.js` + `scripts/set-superadmin.js` + `api/src/registry.js`); full-root grep = 0; functions `--ext .js` = 0; configs parsean (eslint limpio sobre los 5 archivos de sesión);
  (b) `cd.yml` YAML OK, `on: [workflow_dispatch]`, `deploy-production` inerte, `ci.yml`/`ci-cd.yml` intactos;
  (c) `npm run test:e2e` freeze echo exit 0 · `cypress/` intacto;
  (d) Playwright: 4 specs nuevos (`e2e/{purchase,recharge,otp,profile-completion}.spec.ts`) + `playwright.config.ts` baseURL por env (D6d) — `npx playwright test --list` (sin ejecución) = 7 tests/5 files; default skipped-green sin `E2E_STAGING_URL`; **ningún spec ejecutado**;
  (e) `npm run test:run` **62/62** · `npm run test:api` **69/69** · `npm run typecheck` exit 0 (e2e/ fuera de include por config) · emulator serial `emulators:exec … --runInBand` **exit 0** (open-handles warning = pre-existente), 0 procesos residuales;
  (f) **ZERO deploys** — sólo lint/tests/emuladores/--list; HEAD `7c0d85e` sin mover, sin commits, sin build; git diff de sesión = `playwright.config.ts` + 4 specs + openspec (resto = baselines preservados R-E).

---

## Batch 5 — Tests (deps: batches 1–4)

#### [x] T5.1 · Batch 5 · Batch-1 guard test coverage audit + gap fill + flake fixes (R-A/R-B/notificationTriggers)
- **Files:** `functions/tests/**` (Extend/Create only where a guard lacks its negative test) · flake fixes: `functions/tests/integration/{telegram,notificationTriggers,firestore,purchases,recharges,roulette,otp,otpSlice,rateLimit,idempotency}.test.js`
- **Refs:** spec:verification-tests#unit-tests-for-every-batch-1-server-guard
- **Deps:** Batches 1–4
- **Do:** audit the 12 guards (B1, B2a, B3, B4, B5, B6, B7, B8, B9, B12, B14, B17): each needs ≥1 negative-path test asserting rejection + Spanish message + `details.code`; fill any gap (expected: all covered by T1.1–T1.11 — this task closes leftovers, e.g. if T1.3's IMAP-skip or T1.7's whitelist case was deferred).
- **Accept:** `cd functions && npm run test:all` (emulator) green · coverage of `functions/services/` not regressed.
- **Notes (T5.1, 2026-10-30):** guard-coverage audit = **12/12 cubiertos, 0 gaps** (evidence: `PERMISO_INSUFICIENTE` tenantsBootstrap.test · `SALDO_INVALIDO`/`SALDO_INSUFICIENTE` purchases.test (poisoned doc ×4 + forged payload) · `TELEFONO_REQUERIDO`/`MONTO_INVALIDO`×6/`ACCION_INVALIDA`/B5 `NO_AUTORIZADO` recharges.test · B4/B17 `NO_AUTORIZADO`/`TENANT_INVALIDO` imap.test · B7 `TENANT_INVALIDO` roulette.test · B8 `TICKET_NO_ENCONTRADO`/`NO_AUTORIZADO`/mass-assign adminUpdateTicket.test ×7 · B9 role-preserved notificationTriggers.test · B12 `NO_AUTORIZADO`×4 auth.test · B14 `MONTO_INVALIDO`/`PASSWORD_DEBIL`/`COMISION_INVALIDA` admin.test; IMAP-skip y whitelist ya cubiertos en T1.3/T1.7) → **cero tests nuevos de guards necesarios**. **Flake fixes (test-infra only, 0 product logic):** · **R-A telegram** = `cleanWebhookFixtures()` beforeAll+afterAll borra `telegram_webhook_replay` (ids 770001-770005) + fixtures resellers/tokens → re-run contra emulador persistente ya no se auto-envenena · **R-B wipe-races** = wipes de colecciones completas eliminados/scoped: firestore.test.js (borrado de TODOS los auth users → sólo tracked-uids propios + wipe `where tenantId in [tenant-1,tenant-2]`; emails run-únicos) · purchases/recharges/roulette (wipes innecesarios removidos — todos los fixtures son doc-ids/tenantIds únicos por test y todas las queries están scoped) · otp.test.js (wipe whole-collection → docs propios por sha256(email) de lista SUITE_EMAILS + resetRateLimit de esos emails; emails run-únicos `suiteEmail()`) · otpSlice (wipe → doc propio) · rateLimit (wipe → lista exacta de 15 doc-ids propios) · idempotency (wipe innecesario removido — docId = `${tenantId}:${key}` con tenantId único) · **notificationTriggers mock-count** = root cause: `createRechargeRequest` fire-and-forget escribía `notifiedAt` en el tx ANTES del send → waitFor adiciona `mock.calls.length >= 1` antes del assert (el send tardío ya no se filtra al conteo del siguiente test); + `15000` timeout explícito en los 3 tests de concurrencia (5 txns concurrentes sobre un doc pueden reintentar past el timeout default en el emulador). Verificación: **2 corridas seriales consecutivas GREEN (24 suites/351 tests c/u)** + doble re-run DENTRO de la misma sesión emulador (telegram+otp+notificationTriggers: **70/70 ×2**) = prueba flake-kill.

#### [x] T5.2 · Batch 5 · Vitest FE tests (modal, flag, validation utils) — PRE-DONE en batches 2–3, verificado
- **Files:** `src/test/ProfileCompletion.test.tsx` (**New**) · `src/test/validation.test.ts` (**New**) · `src/test/authStore-profile.test.ts` (**New**)
- **Refs:** spec:profile-completion#modal-dismissal-impossible · spec:profile-completion#money-operation-gating · spec:forms-validation#F4 · spec:verification-tests#27-form-client-server-validation-matrix
- **Deps:** T2.3, T2.4, T3.2
- **Do:** cases — gated modal: backdrop click does NOT close, Escape does NOT close, no X; **bootstrap→write ordering** with mocked `ensureUserRecord` (assert `updateDoc` never fires before the await resolves; failure path writes nothing); flag derivation matrix (role × google-provider × phone present/absent); `isValidPhone`/`isValidStrictAmount` edge cases (`"1000abc"`, `0`, `-5000`, `999`, `5_000_001`, empty).
- **Accept:** `npm run test:run` green including the 3 new files · `npm run typecheck` green.
- **Notes (T5.2, 2026-10-30):** audit-first → los 3 archivos ya existían (creados en T2.3/T2.4/T3.2 — ver notes de esos tasks): `ProfileCompletion.test.tsx` (7 tests: no-dismiss ×3, ordering bootstrap→write con promise controlada, failure sin escritura, phone persistido) · `authStore-profile.test.ts` (11 tests: matriz derive ×5 + setCustomer/logout/restore) · `validation.test.ts` (6 tests: phone + strict-amount coercición/rango/bounds — incluye `5_000_001` con max explícito `(v, 1000, 5_000_000)`). Verificación batch 5: los 3 archivos sueltos = **24/24 GREEN**; `npm run test:run` full = **62/62 GREEN**; `npm run typecheck` exit 0. **0 edits de sesión.**

#### [x] T5.3 · Batch 5 · Playwright money-flow specs (opt-in, spec-file only) — pre-done en batch 4, verificado
- **Files:** `playwright.config.ts` (Modify — `baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000'`) · `e2e/purchase.spec.ts` (**New**) · `e2e/recharge.spec.ts` (**New**) · `e2e/otp.spec.ts` (**New**) · `e2e/profile-completion.spec.ts` (**New**)
- **Refs:** spec:tooling-ci#playwright-e2e-money-flow-specs · design:D6d
- **Deps:** Batches 1–4 (flows depend on the hardened behavior)
- **Do:** each spec opens with `test.skip(!process.env.E2E_STAGING_URL, 'Staging opt-in')` → default local/CI = skipped-green. Flows: purchase (login → product → terms gate → buy → success/insufficient assertion); recharge (customer request with phone → admin approve → balance increment); OTP (correct code OK / wrong code asserts error); profile-completion (Google w/o phone → modal → not dismissible → completes → recharge proceeds; Google sign-in stubbed per env). No new deps (`@playwright/test` present).
- **Accept:** `npx playwright test --list` (listing only, no execution) shows the 4 new specs. **NO run required in this change** — specs execute only if the user opts in with `E2E_STAGING_URL=... npx playwright test`; no local build, no staging deploy from here.
- **Notes (T5.3, 2026-10-30):** archivos implementados EN EL BATCH 4 por scope del orchestrator (launch contract: Playwright opt-in = parte del gate T4.4) — `playwright.config.ts` (baseURL `E2E_BASE_URL`, único edit D6d) + `e2e/{purchase,recharge,otp,profile-completion}.spec.ts` (skip top-level `E2E_STAGING_URL`; envs `E2E_CLIENT_*`/`E2E_ADMIN_*`/`E2E_PRODUCT_ID`/`E2E_OTP_CODE`/`E2E_GOOGLE_STUB_URL`; selectors reales del código, cero testids fantasma). Evidencia `--list` = 7 tests/5 files en apply-progress batch 4. **[x] en batch 5 (2026-10-30):** re-verificado `npx playwright test --list` = **7 tests / 5 files** (4 specs nuevos listados), 0 ejecutados (opt-in), `npm run typecheck` exit 0, `npm run test:e2e` frozen no-op exit 0. Bookkeeping cerrado.

#### [x] T5.4 · Batch 5 · Disposition + Gate E audits (evidence for verify-report)
- **Files:** `openspec/changes/hardening-formularios-audit/tasks.md` (Update notes/dispositions) · evidence rows for `verify-report.md` (created later by sdd-verify)
- **Refs:** spec:verification-tests#b1-b17-disposition-table · spec:verification-tests#gate-e-no-deploys · spec:security-fixes#B10-B11 · spec:verification-tests#spanish-user-facing-errors
- **Deps:** Batches 1–4
- **Do:** audit every B1–B17 row vs the diff (Fixed / Split / Deferred / Partial exactly per proposal table); B10 candidates + B11 partial recorded as documentation only (NO dormant wiring, NO system-wide authz rewrite); zero-deploy assertion (no `firebase deploy`/Vercel deploy/rules upload; deployed ruleset still `86e9493f`); shared-surface additive-only review; Spanish-error spot check on every new rejection path.
- **Accept:** manual checklist complete, every row has file:line evidence; deploy-command grep over session notes = 0.
- **Notes (T5.4, 2026-10-30):** auditoría completa — tabla de disposición con file:line en apply-progress batch 5 (B1–B17 + M1–M10 + F-series). **0 desviaciones del proposal**: 13 Fixed, 1 Split (B2), 1 Partial (B11), 1 Deferred (B10), B15 Fixed. Gate E: **0 comandos deploy** en las 5 sesiones (grep de notas = sólo las aserciones "0 deploy commands"); HEAD `7c0d85e` sin mover; `firestore.rules` = staged file-only (diff = Hunk 2 + G1/G2/T3); `cd.yml` quarantine activo. Shared-surface: `AuthModal`/`authStore`/`auth.ts` edits = aditivos (guard block + flag + helpers + constante; cero removidos; OTP/Google/`compra-diamantes` intactos). Spanish-error spot check: todos los nuevos caminos de rechazo usan `HttpsError(..., msgES, {code:'MACHINE'})` o `alert`/`setError` ES — evidence en la tabla.

#### [x] T5.5 · Batch 5 · FINAL GATE — CHANGE COMPLETE
- **Files:** none (verification) · **Refs:** design:verify-b5 · spec:verification-tests#suites-green-tree-uncommitted · spec:verification-tests#gate-e-no-deploys
- **Deps:** T5.1–T5.4
- **Accept:** `npm run test:api` ✓ · emulator → `cd functions && npm run test:all` ✓ · `npm run test:run` ✓ · `npm run typecheck` ✓ · `npm run test:e2e` frozen no-op ✓ · (opt-in only) `npx playwright test` → 4 new specs **skipped** without `E2E_STAGING_URL` + `e2e/basic.spec.ts` green ✓ · `git status` = uncommitted changes only ✓ · zero-deploy audit ✓ · B1–B17 disposition audit ✓.
- **Notes (T5.5, 2026-10-30):** FINAL GATE GREEN —
  (a) emulator serial `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **corrida 1: 24 suites / 351 tests GREEN exit 0** · **corrida 2: GREEN exit 0** (2 corridas consecutivas = flake-kill proof) + doble re-run dentro de la MISMA sesión emulador (telegram+otp+notificationTriggers) = **70/70 ×2** (R-A permanentemente cerrado);
  (b) `npm run test:api` **69/69 GREEN** · `npm run test:run` **62/62 GREEN** · `npm run typecheck` exit 0 · `npm run test:e2e` frozen echo exit 0 · `npx playwright test --list` = **7 tests / 5 files** (4 specs ópt-in, 0 ejecutados);
  (c) eslint no-undef (`require|module|__dirname`) = **0** (scoped probes root + `functions --ext .js`);
  (d) `git status` = cambios sin commitear únicamente (104 entradas, incl. openspec/ y artefactos); HEAD `7c0d85e` sin mover; 0 commits;
  (e) **ZERO deploys** — sólo tests/emuladores/lint/editores; sin `firebase deploy`, rules upload, vercel, push, build;
  (f) B1–B17 disposition audit ✓ (ver T5.4) · emulator processes killed (`pgrep` = 0 residuales);
  (g) delta de sesión batch 5 = **10 archivos de test** (`functions/tests/integration/{telegram,notificationTriggers,firestore,purchases,recharges,roulette,otp,otpSlice,rateLimit,idempotency}.test.js`) + artefactos openspec. **0 product-logic edits.**

---

## Dependency summary

```
Batch 1 (T1.1–T1.12) ──► gate T1.13 ──► Batch 2 (T2.1–T2.10) ──► gate T2.11 ──► Batch 3 (T3.1–T3.7) ──► gate T3.8 ──► Batch 5 (T5.1–T5.4) ──► final gate T5.5
Batch 4 (T4.1–T4.3) ──► gate T4.4   (independent; parallel to 1–3; T4.2 precedes ANY push)
```

Intra-batch: T1.4 after T1.3 (same file) · T1.7 after T1.9 (claims) · T2.2 after T1.3 · T2.3 after T2.4 · T3.2 after T2.5.

## Out of scope (do not do)

No commits · no deploys (hosting/API/functions/rules) · no local builds · no redesigns · no changes to paused `compra-diamantes-freefire` behavior · no B10 dormant-feature wiring · no system-wide B11 authz unification · no F7/F13/F24-server callables or rules deploy · `cypress/` never deleted · route removal for B11 (`createSuperadminBootstrap`) requires explicit user approval (default = guard).
