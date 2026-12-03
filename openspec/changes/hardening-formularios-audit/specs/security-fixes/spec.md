# Security-Fixes Specification

> Enmienda autorizada 2026-11-30: supersede B2b sólo para lectura de inventario
> con credenciales. Accounts/profiles activos ya no son públicos por available;
> sólo dueño sold asignado o tenant admin/superadmin. Catálogo usa API aggregate
> allowlist. No promueve writes profiles/public_links del CONTRACT completo.
> Preferencia emailNotifications limitada a booleano dueño; autoridad/finanzas no
> se amplían. Evidencia: delivery-selection-review.md, membership.test.mjs.

## Purpose

Server-first hardening of every audited money/data path (B-series dispositions, batch 1 + staged rules file): ownership, tenant, role, amount, and balance-authority guards. All changes are file-level; **no deploys** (Gate E). User-facing errors are Spanish.

## Constraints (apply to every requirement in this domain)

- NO deploys of hosting, API (Vercel), functions, or firestore.rules.
- All edits are code/file-only; deploy batched with the cutover gate decision.
- Existing test suites stay green; no commits (working tree left for user review).
- Server errors returned to clients MUST have a Spanish message and a stable machine code.

## Requirements

### Requirement: B1 — createSuperadminBootstrap privilege escalation closed

`createSuperadminBootstrap` (`functions/tenants.js`) MUST NOT allow an arbitrary authenticated caller to set `superadmin` claims for any uid.

**Verification step (mandatory, precedes the fix):** the implementer MUST grep `scripts/` and in-repo ops docs for callers of `createSuperadminBootstrap` and record the finding in the batch notes.

- If a legitimate superadmin-only caller exists OR no caller is found: the handler MUST verify the caller is an existing superadmin (claims or `users/{uid}` doc, consistent with the repo's admin authz source) and MUST reject otherwise with a Spanish `invalid-argument`/`permission-denied` error.
- Route removal is allowed ONLY if the verify step finds zero legit callers AND the user explicitly approves removal; default disposition is guard, not removal.

#### Scenario: Non-superadmin attempts bootstrap

- GIVEN an authenticated caller without superadmin role
- WHEN they call `createSuperadminBootstrap` with an arbitrary target uid and `superadmin` role
- THEN the handler rejects the call with a Spanish error (e.g. `PERMISO_INSUFICIENTE`)
- AND no custom claims are set for the target uid

#### Scenario: Unauthenticated call rejected

- GIVEN a request without a valid Firebase ID token
- WHEN they call `createSuperadminBootstrap`
- THEN the middleware/handler rejects with a Spanish auth error
- AND no claims are written

#### Scenario: Superadmin caller (if guard disposition)

- GIVEN an authenticated superadmin
- WHEN they call `createSuperadminBootstrap` for a legit uid
- THEN the handler proceeds and sets the claims

### Requirement: B2a — Server-authoritative purchase balance

`processPurchase` / `processBulkPurchase` via `purchaseService.js` MUST be server-authoritative on balance: the charged balance MUST be read from Firestore (customer doc) inside a transaction and MUST NOT be taken from any client request payload.

#### Scenario: Forged balance payload rejected/ignored

- GIVEN an authenticated customer with real Firestore balance 500
- WHEN they call `processPurchase` including a forged field `balance: 999999` (or any client-supplied balance)
- THEN the server ignores the client-supplied balance entirely
- AND the purchase is authorized only against the server-read balance
- AND (since 500 < price) the purchase is rejected with a Spanish `SALDO_INSUFICIENTE` error

#### Scenario: Insufficient real balance rejected

- GIVEN a customer whose Firestore balance is below the service price
- WHEN they call `processPurchase`
- THEN the server rejects with a Spanish insufficient-balance error
- AND the balance is not modified

#### Scenario: Sufficient real balance charges correctly

- GIVEN a customer whose Firestore balance covers the price
- WHEN they call `processPurchase`
- THEN the server debits the price from the Firestore balance in a transaction
- AND returns success with the purchase record

### Requirement: B2b — Firestore rules hybrid alignment staged (FILE-ONLY, NO DEPLOY)

The local `firestore.rules` file MUST be edited to the hybrid target: guarded helpers (Hunk 1: `userDocExists()` + guarded `getUserRole`/`getUserTenantId`), `get(services)` tenant resolution (Hunk 3), and the DEPLOYED anonymous-`available` accounts read clause (Hunk 2 first branch preserved). The rules MUST NOT be deployed; the deployed ruleset stays untouched.

#### Scenario: File staged, not deployed

- GIVEN the change is applied
- WHEN the working tree is inspected
- THEN `firestore.rules` contains the hybrid content (guarded helpers + anonymous-available clause + get(services) resolution)
- AND no rules deploy command has been executed
- AND anonymous visitors can still read `available` stock **after a future deploy** (clause preserved)

### Requirement: B3 — Recharge server phone fallback

`createRechargeRequest` MUST fall back to `customers/{uid}.phone` when the request payload omits or sends an empty `customerPhone`, and only reject for missing phone when BOTH payload and doc lack it.

#### Scenario: Empty payload phone uses doc phone

- GIVEN an authenticated customer whose `customers/{uid}.phone` is `"+5491122334455"`
- WHEN they call `createRechargeRequest` with `customerPhone: ""`
- THEN the server uses the stored phone
- AND the request is created (assuming other fields valid)

#### Scenario: No phone anywhere rejected in Spanish

- GIVEN a customer with no phone in payload and empty/missing `customers/{uid}.phone`
- WHEN they call `createRechargeRequest`
- THEN the server rejects with a Spanish error (e.g. `TELEFONO_REQUERIDO`)

### Requirement: B4 — extraerCodigo ownership and tenant authorization

`extraerCodigo` (`functions/services/email-imap.js`) MUST verify the caller is authorized for the purchase BEFORE extracting: caller is the purchase owner (`purchase.customerId == caller uid`) OR an admin of the same tenant as the purchase. Unauthorized callers MUST receive a Spanish error and no code/email-body data.

#### Scenario: Cross-user IDOR attempt rejected

- GIVEN user A (non-admin) and a purchase belonging to user B
- WHEN A calls `extraerCodigo` with B's purchaseId
- THEN the server rejects with a Spanish ownership error (e.g. `NO_AUTORIZADO`)
- AND no verification code or email body is returned

#### Scenario: Cross-tenant admin rejected

- GIVEN an admin of tenant A and a purchase belonging to tenant B
- WHEN the admin calls `extraerCodigo` with that purchaseId
- THEN the server rejects with a Spanish authorization error

#### Scenario: Owner extracts successfully

- GIVEN a purchase owned by the caller
- WHEN the caller calls `extraerCodigo` with their own purchaseId
- THEN the server returns the verification code as today

### Requirement: B5 — checkRechargePayment ownership check

`checkRechargePayment` MUST verify the recharge belongs to the caller (or the caller is an admin of the recharge's tenant) before polling/returning status. Non-owners MUST NOT receive recharge PII (name, amount, status) and MUST NOT trigger the IMAP auto-approve path.

#### Scenario: Non-owner poll rejected

- GIVEN user A and a recharge request created by user B
- WHEN A calls `checkRechargePayment` with B's rechargeId
- THEN the server rejects with a Spanish ownership error
- AND no IMAP check is triggered for that recharge
- AND no recharge details (name/amount/status) are returned

#### Scenario: Owner polls normally

- GIVEN a recharge created by the caller
- WHEN the caller calls `checkRechargePayment`
- THEN the server returns the status as today

### Requirement: B6 — Recharge amount validation and action enum

`createRechargeRequest` MUST validate `amount` as a strict integer (no silent coercion like `parseInt("1000abc")`), greater than or equal to the configured minimum (1000) and less than or equal to a server-defined maximum. `processRecharge` MUST validate `action` against the enum `approve | reject` and reject anything else with a Spanish error.

#### Scenario: Negative amount rejected

- GIVEN an authenticated customer
- WHEN they call `createRechargeRequest` with `amount: -5000`
- THEN the server rejects with a Spanish invalid-amount error (e.g. `MONTO_INVALIDO`)
- AND no recharge record is created

#### Scenario: Zero/NaN/non-integer rejected

- GIVEN the same customer
- WHEN they call `createRechargeRequest` with `amount: 0`, `amount: NaN`, or `amount: "1000abc"`
- THEN the server rejects each with a Spanish invalid-amount error

#### Scenario: Below-minimum and over-maximum rejected

- GIVEN the configured minimum is 1000
- WHEN they call with `amount: 999` → rejected Spanish; when they call with an amount above the configured maximum → rejected Spanish

#### Scenario: Invalid action enum rejected

- GIVEN an admin calling `processRecharge` with `action: "deleteAll"` (not approve/reject)
- THEN the server rejects with a Spanish invalid-argument error (e.g. `ACCION_INVALIDA`)
- AND the recharge status is unchanged

### Requirement: B7 — processSpin tenant scoping

`processSpin` (`functions/services/roulette.js`) MUST verify the request `tenantId` matches the caller's `customer.tenantId` and reject mismatches with a Spanish error — parity with `purchaseService` tenant validation.

#### Scenario: Cross-tenant spin rejected

- GIVEN a customer of tenant A
- WHEN they call `processSpin` with `tenantId: "tenant-b"`
- THEN the server rejects with a Spanish tenant error (e.g. `TENANT_INVALIDO`)
- AND no balance is charged and no spin is recorded

#### Scenario: Same-tenant spin succeeds

- GIVEN a customer of tenant A
- WHEN they call `processSpin` with their own tenantId and sufficient balance
- THEN the spin proceeds as today

### Requirement: B8 — Admin ticket handlers tenant scoping, claims alignment, no mass-assignment, 404

`updateTicketCredentials` and `adminUpdateTicket` (`functions/services/accounts.js`) MUST: (a) scope by tenant (caller admin may only touch tickets of their own tenant; superadmin any), (b) authorize via the same authz source used by other admin handlers (claims), (c) update only an explicit field whitelist (no `...fields` spread of arbitrary payload keys), (d) return a Spanish not-found error (404 semantics) when the ticket does not exist instead of a 500.

#### Scenario: Cross-tenant admin ticket update rejected

- GIVEN an admin of tenant A and a ticket belonging to tenant B
- WHEN the admin calls `adminUpdateTicket` on it
- THEN the server rejects with a Spanish authorization error
- AND the ticket is unchanged

#### Scenario: Mass-assignment attempt stripped

- GIVEN an admin updating a ticket in their tenant
- WHEN the payload includes extra fields outside the whitelist (e.g. `customerId`, `tenantId`)
- THEN those extra fields are NOT written to the ticket doc

#### Scenario: Missing ticket → 404-style Spanish error

- GIVEN an admin calling `adminUpdateTicket` with a nonexistent ticketId
- THEN the server returns a Spanish not-found error (e.g. `TICKET_NO_ENCONTRADO`), not a 500

### Requirement: B9 — onUsuarioCreado merge write

`onUsuarioCreado` (`functions/notificationTriggers.js`) MUST use a merge `set()` (or equivalent field-scoped write) so an existing `users/{uid}` doc's `role`/`tenantId` are never clobbered back to `null`.

#### Scenario: Existing role preserved

- GIVEN a `users/{uid}` doc exists with `role: "admin"`
- WHEN `onUsuarioCreado` runs for that uid (email/password registration edge)
- THEN the doc keeps `role: "admin"` after the write

### Requirement: B12 — getUserRole self-or-superadmin only

`getUserRole` handler (`functions/services/auth.js`) MUST only return role data for (a) the caller's own uid, or (b) any uid when the caller is superadmin. Arbitrary-uid queries MUST be rejected with a Spanish error.

#### Scenario: Arbitrary uid enumeration rejected

- GIVEN a normal authenticated user
- WHEN they call `getUserRole` with another user's uid
- THEN the server rejects with a Spanish permission error
- AND no role/tenantId of the target is returned

#### Scenario: Self query works

- GIVEN an authenticated user
- WHEN they call `getUserRole` with their own uid
- THEN their role data is returned as today

### Requirement: B14 — Service price strict validation (server/rules staged + client gate)

A service's `price` MUST be validated as required, strictly numeric (no `parseFloat("") = NaN`, no silent coercion), and greater than zero before it can enter a money path. Since service create/edit is direct-Firestore (no callable), the server-side guard is staged in `firestore.rules` service create/update (file-only, deploy-gated) AND enforced client-side (see forms-validation F12). Additionally, `functions/services/admin.js` load-balance amount parsing MUST be strict-integer (no `parseInt("1000abc")`).

#### Scenario: NaN/empty price cannot reach money path

- GIVEN an admin creating a service
- WHEN they submit without price or with a non-numeric price
- THEN the client gate blocks submission (F12) AND the staged rules guard rejects the write on a future deploy
- AND no service doc with NaN/empty price is created via the UI

#### Scenario: Strict admin amount parsing

- GIVEN an admin calling load-customer-balance with `amount: "1000abc"`
- THEN the server rejects with a Spanish invalid-amount error (no silent `1000`)

### Requirement: B17 — checkEmailStatus tenant scoping

`checkEmailStatus` (`functions/services/email-imap.js`) MUST apply the same tenant scope as `saveEmailConfig`/`getEmailConfig`: the caller admin may only probe their own tenant's config.

#### Scenario: Cross-tenant probe rejected

- GIVEN an admin of tenant A
- WHEN they call `checkEmailStatus` for tenant B's config
- THEN the server rejects with a Spanish authorization error

### Requirement: B10/B11 dispositions documented (no code change)

B10 (dormant features: `idempotencyKey` FE wiring, unused rate-limiter configs, dead client helpers) MUST be documented as deferred follow-up candidates in the change artifacts — no wiring in this change. B11 (authz-source unification) is PARTIAL: only the B8 ticket handlers are aligned to claims; system-wide unification is deferred and documented.

#### Scenario: Disposition recorded

- GIVEN the change is completed
- WHEN the disposition table is reviewed (verification-tests domain)
- THEN B10 appears as Deferred-with-candidates and B11 as Partial, matching the proposal table
- AND no dormant-feature wiring code was added
