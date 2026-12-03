# Security Specification

## Authorized local amendment — source gates and lint (2026-11-30, L34–L38)

- Source validation MUST use a reproducible reviewed selection, reject lint errors
  AND warnings, and keep global debt reported separately. Global-clean acceptance
  MUST NOT be inferred from selected lint or tests. TS/CJS scopes MUST follow real
  syntax without global rule suppression or new ignores hiding application code.
- Financial submission keys/retries MUST retain their current lifecycle. Listing
  hook fixes MUST NOT trigger credits or regenerate keys through dependencies.
- Backend gates MUST reject empty/missing suites, skipped/todo cases and failure;
  synthetic fixtures MUST retain actual membership/delivery logic and prove denied
  authority before financial writes where touched. No weakened financial policy.
- Local/CI source gates MUST NOT install/build/deploy as part of validation or
  enable automatic publication. CI dependency setup remains explicit locked installs
  with lifecycle scripts disabled. No fixed user Node paths or preexisting TMP
  fixtures may be required by the new entry.
- Source events compatibility MUST remain distinct from packaged/released events.
  Source green MUST NOT authorize historical reconciliation, B8 or publication.

Evidence and limitations: apply-progress L34–L38; no production changes authorized.

## Authorized local amendment — manual reseller balance loads (2026-11-30, L29–L33)

- loadResellerBalance MUST retain administrative credit-only COP semantics on the
  reseller wallet. It MUST NOT debit actor/tenant/customer wallets or introduce
  transfers, fees, proof-of-payment policy, business caps or automatic reconciliation.
- Actor MUST be a current enabled Admin Auth admin scoped to the target tenant or
  global superadmin. Authorization MUST happen before replay and in each transaction
  attempt; payload/token/users mirrors alone MUST NOT authorize stale privileges.
- Target MUST have current enabled Auth reseller identity and nonempty tenant claim,
  matching users role/tenantId registry and reseller tenant mirror. Any supplied
  parentTenantId/profile uid MUST agree. Missing/inconsistent target authority MUST
  fail MEMBRESIA_PENDIENTE, without backfill/historical inference from resellers alone.
  Payload tenant conflict MUST fail TENANT_INVALIDO. isActive MUST NOT silently add
  a new manual-load restriction; the existing purchase restriction is independent.
- Amount MUST be safe whole COP >=1000, string parsing strict and primitive only.
  Stored numeric fractional balance MUST be preserved, with corruption/negative/
  nonfinite/overflow/material precision loss rejected before writes.
- Credit, tenant ledger, before/after balance and committed response MUST be atomic.
  Required requestId follows 16–128 alphanumeric/underscore/hyphen syntax. Permanent
  actor+requestId identity MUST share a namespace with manual customer loads and
  compare target/tenant/amount/actor/operation. Changed endpoint semantics MUST return
  409 IDEMPOTENCY_CONFLICT, including the same UID with two wallet types.
- Ledger MUST keep customerId for existing owner history, adding resellerId and
  operation reseller_credit. Customer guard MUST reject reseller receipts; prior
  customer receipts without operation tag remain replayable only as customer loads.
  Replay MUST recheck authority and return exact success/newBalance/transactionId.
- SPA MUST persist the key across ambiguous failures/retry/remount, exclude double
  submit, use server newBalance and clear after confirmed success. Storage cleanup
  or refresh housekeeping MUST NOT relabel a confirmed credit as a financial failure.
- Existing absence of reseller notifications is retained. No new notification policy
  or external send is required; customer notification recovery remains covered.
- Existing reseller/ledger SDK write denial MUST be verified for every role on active
  and candidate rules without changing legitimate CRUD or reads. Actual server
  createReseller output MUST remain loadable.

Local-only evidence in apply-progress L29–L33. Auth/Firestore atomicity limitations,
durable ledger retention and sessionStorage scope are the same as L24–L28. Missing
historical authority requires a separate policy/evidence decision, not a new fallback.
Publication order API → SPA → rules (no additional rules delta here); old UI without
requestId is rejected. Rollback MUST preserve both semantic guards and safe writers.

---

## Authorized local amendment — manual customer balance loads (2026-11-30, L24–L28)

- `loadCustomerBalance` MUST authorize current, enabled Admin Auth admin/superadmin,
  before replay and in every financial transaction attempt. Admin requires a current
  tenant matching the target assignment; global superadmin retains global scope.
  Resellers/clients/payload roles/users.role mirrors MUST NOT authorize this operation.
- Beneficiary MUST have server-owned `users.customerTenantId` and matching customer
  mirror. Missing/conflicting authority MUST return MEMBRESIA_PENDIENTE, including
  historical privileged customer profiles. This endpoint MUST NOT bootstrap or
  reconcile a beneficiary, nor infer enrollment from target claims/customer fields.
- Payload tenant conflicts MUST fail closed. Identity comes from auth; customerId
  selects the target, never establishes its authority. Actor/status/balance/customer
  nested fields supplied by the caller MUST NOT control a financial write.
- Amount MUST be a finite safe whole COP integer >=1000, with strict string parsing.
  Existing numeric fractional balances remain numeric without a new rounding policy.
  Invalid/negative/nonfinite/overflowing balances and material precision loss MUST
  reject before writes. No actor debit, transfer, fee or new business maximum is added.
- Balance and one tenant ledger entry MUST commit atomically. Required stable
  requestId uses the existing key syntax (16–128 alphanumeric/underscore/hyphen).
  Actor+requestId defines a permanent deterministic ledger identity, without TTL;
  actor+tenant+customer+amount MUST match on replay. Mismatch MUST return 409
  IDEMPOTENCY_CONFLICT; concurrency MUST never duplicate credit or lose distinct loads.
- Response preserves success/newAmount and adds committed newBalance/transactionId;
  replay returns that exact committed snapshot after fresh authorization/membership.
- SPA MUST retain requestId across uncertain failures, modal retry and reload in
  the same sessionStorage context. Confirmed success clears it for a deliberate new
  load. It MUST use server balance, never optimistic addition or client SDK credit.
- Telegram MUST use the beneficiary tenant, await the attempt and reuse delivery
  leases/post-success receipts; provider/store failure after commit MUST preserve
  financial success. Authorized replay MAY recover pending delivery without credit.
- Customer update whitelist MUST exclude balance for ALL client roles; profile and
  read policy remain compatible, all unrelated collections remain untouched.

Limits: Firebase Auth and Firestore do not form a distributed transaction. Current
claims are re-read inside each callback, but a revocation AFTER that final Auth
read is not atomically ordered against the Firestore commit. No new role authority
mirror is introduced. Historical beneficiary reconciliation remains a separate
decision; existing recovery must happen through the already-approved bootstrap.
Delivery still has an ambiguous-send duplicate window and no automatic worker.

Publication order: API → SPA → rules, separate authorization required. API rejects
old calls without requestId rather than manufacturing a new key per HTTP retry;
old panels must refresh. Keep the closed balance whitelist and compatible server
writer on rollback. No production certification or publication is implied.

---

## Authorized local amendment — recharge server writer (2026-11-30, L19–L23)

Supersedes the legacy direct-recharge exclusion in earlier local amendments only.

- `recharges/{id}` MUST deny client create/update/delete for every role, including
  superadmin. Reads MUST remain identical: tenant-scoped admin/global superadmin;
  customers/resellers obtain their existing history through the authenticated API.
- Legacy frontend helpers MUST use `createRechargeRequest` / `processRecharge`,
  never client balance updates, arbitrary editing/deletion or a new bypass endpoint.
  Request adapter MUST whitelist amount/name/phone/tenant/key, ignore supplied
  beneficiary/actor/status/fees/receipts, return the server id (including replay).
- Current Admin Auth MUST govern privileged exemptions and settlement role/tenant;
  stale/forged payload roles or client-editable users mirrors MUST NOT authorize API
  writes. Ordinary create MUST validate server membership before replay and inside
  its transaction. Contradictory signed/requested tenant MUST fail closed.
- Manual settlement MUST revalidate tenant in its financial transaction. Existing
  financial guards (pending-only, amount bounds, single ledger/credit, payment-email
  consumption and frozen Wompi authority/fees) MUST remain intact.
- QR settlement MUST persist pending delivery state atomically with business;
  delivery MUST be awaited using leases and post-success per-channel receipts.
  Delivery/store failures MUST NOT reverse/fail committed business. Same-action
  admin replay and authorized poll MAY recover failed channels, preserving the
  existing duplicate-settlement error and never repeating credit/debit/refund.
  Wompi MUST remain outside QR notification/manual approval lifecycle.
- Tests MUST use real demo Firestore rules + Auth/HTTP where applicable, mock
  providers, assert tampering/batches/transactions denied and legitimate queries
  preserved. Historical baseline remains hash-pinned and distinct from active rules.

Historical beneficiary selection, tenantless QR fallback, old operation provenance,
profile/balance/history read hardening and manual balance loads remain independent
work. No production reconciliation, new historical authority or membership backfill
is authorized. Local closure is not certification of previously persisted receipts.

Publication: API first, SPA second, rules last. Old direct-writing SPAs receive
permission-denied after rules publication and must refresh. Rollback retains API
writers and closed rules, using fix-forward or a compatible prior server-writing
SPA; never reopen financial writes. No Cloud Functions recreation is required.

---

## Purpose

The migration must not widen the attack surface: exact CORS allowlist, no secrets shipped to the browser, least-privilege service account, untouched deny-all Firestore rules, and an authenticated, replay-safe Telegram webhook.

## Requirements

### Requirement: Exact CORS allowlist

The API MUST accept browser cross-origin requests only from: `https://ejstore-web.web.app`, `https://ejstore-web.firebaseapp.com` (+ any confirmed custom domain, added explicitly), and `http://localhost:5173` in development (configurable via `ALLOWED_ORIGINS`). Preflight `OPTIONS` MUST allow `POST`, `Content-Type`, and `Authorization`. Responses to disallowed origins MUST NOT include `Access-Control-Allow-Origin`, and preflights from disallowed origins MUST NOT receive allow-headers.

#### Scenario: Allowed origin works

- GIVEN the SPA hosted on `https://ejstore-web.web.app`
- WHEN it calls `POST /api/getUserRole` with a Bearer token
- THEN the response includes `Access-Control-Allow-Origin: https://ejstore-web.web.app` and the browser unblocks it

#### Scenario: Foreign origin is blocked

- GIVEN an attacker page on `https://evil.example`
- WHEN it attempts a cross-origin call to the API
- THEN no `Access-Control-Allow-Origin` header is returned for that origin and the browser blocks the response
- AND the preflight for `Authorization` does not succeed for that origin

### Requirement: No secrets in the client

Only public configuration (`VITE_API_URL`) MAY appear in the frontend bundle. Service-account keys, bot tokens, SMTP/IMAP credentials, and webhook secrets MUST NOT be present in `src/`, `dist/`, or any `VITE_*` variable.

#### Scenario: Bundle audit

- GIVEN a production build of the frontend
- WHEN the dist output is grepped for `PRIVATE KEY`, `service_account`, bot-token patterns, and SMTP passwords
- THEN zero matches occur

### Requirement: Least-privilege service account

The SA whose key lives in `FIREBASE_SERVICE_ACCOUNT` MUST be limited to: Firestore read/write on `ejstore-web`, Firebase Auth Admin operations, and `secretmanager.secretAccessor` on `ejstore-web` secrets. It MUST NOT be owner/editor-wide on the project. The key MUST be rotatable from IAM Console without code changes (env value swap + redeploy).

#### Scenario: Privilege review

- GIVEN the SA used in Vercel
- WHEN its IAM role bindings are listed
- THEN only the three powers above are present
- AND a rotation drill (new key → update env → redeploy) restores full function

### Requirement: Deny-all Firestore rules unchanged

Client security rules MUST remain untouched — in particular `tenants/{t}/secrets/*` stays deny-all for clients; only the Admin SDK (server) reads/writes it. The migration MUST NOT weaken any rule to make the new API work.

#### Scenario: Rules diff gate

- GIVEN `firestore.rules` before the change
- WHEN the change is applied
- THEN the rules file has zero diffs
- AND a client SDK attempt to read `tenants/t1/secrets/smtp` still fails with permission-denied

### Requirement: Webhook authentication and replay protection

`POST /api/telegramWebhook` MUST reject requests whose `x-telegram-bot-api-secret-token` header does not match the configured secret, and MUST ignore `update_id`s already processed within 24 hours (Firestore-backed replay cache replacing Redis). The bot token/secret MUST live only in server env — never in the client or repo.

#### Scenario: Forged webhook rejected

- GIVEN a POST to `/api/telegramWebhook` with a wrong secret header
- WHEN it arrives
- THEN the response is 401/403 and no Firestore write or notification occurs

#### Scenario: Replay within 24h is a no-op

- GIVEN a valid update whose `update_id` was processed 1 hour ago
- WHEN it is re-posted
- THEN HTTP 200 is returned but no second side effect occurs

### Requirement: Token and secret hygiene in logs

Server logs MUST NOT contain raw ID tokens, SA key material, bot tokens, SMTP/IMAP passwords, or OTP codes. Existing redaction habits (email hashing, tenant context) MUST be preserved in the ported loggers.

#### Scenario: Log audit after smoke

- GIVEN logs captured during the full smoke suite
- WHEN they are searched for `Bearer `, `-----BEGIN`, bot token patterns, and 6-digit OTP codes in plaintext
- THEN zero matches occur

## Authorized local amendment — ticket writes (2026-11-29)

This explicitly approved follow-up supersedes only the ticket portion of the
historical "rules untouched / zero diff" requirement. The original migration
criteria above remain historical evidence, not approval to publish this change.

- `tickets/{id}` MUST deny client create, update and delete for ALL roles,
  including admin/superadmin. Identity, status, response, credentials, leases and
  channel receipts are persisted through the authenticated API / Admin SDK.
- Existing reads MUST remain compatible: own customer/reseller history by
  `userId`, tenant-admin reads/queries by `tenantId`, superadmin reads. Ownership
  remains valid for old tickets even if current membership changes.
- Other collections' rules MUST remain byte-identical to the pre-block local
  baseline; this is not promotion of the separate inventory/public-links CONTRACT.
- Real emulator tests MUST reject direct forged writes, batch/transaction writes,
  foreign-tenant admin reads and unrelated-owner reads, and accept the actual
  frontend filtered queries. Historical characterization stays hash-pinned in
  its fixture; candidate rules MUST carry forward ticket hardening.
- API must be available first, then the server-writing SPA, then ticket rules.
  Old SPAs issuing direct writes will receive permission-denied after rules
  publication. A rollback must keep the server-writing ticket adapter.

Scope limit: customer membership is still taken from `customers/{uid}.tenantId`
which legacy customer rules permit the owner to edit. This amendment guarantees
ticket write exclusivity and existing read isolation by persisted ownership and
tenant, not immutable customer membership across the entire application. Defining
server-owned membership and preserving registration/Google/tenant backfill needs
a separate coherent change; arbitrarily requiring reseller/admin claims for
ordinary customers would break the existing product contract.

## Authorized local amendment — customer enrollment / ticket membership (2026-11-30)

Supersedes the mutable-customer scope limit above for new enrollment, customer
client writes, `createTicket` and API `createRechargeRequest` only.

- `users/{uid}.customerTenantId` is a server-owned customer assignment, separate
  from privileged `users.role/tenantId`. Ordinary signup MUST NOT mint admin or
  reseller claims. `customers.tenantId` is a compatibility mirror, not proof.
- `onUsuarioCreado` accepts `customer:true`, optional storefront `tenantId`,
  optional profile (`firstName,lastName,phone`) and optional `resellerId`.
  Identity/email verification come from Firebase Auth. Enrollment MUST check
  `tenants/{id}.isActive === true` inside the transaction. The public storefront
  policy is selection of an active registry entry, not membership inferred from
  an Origin, X-tenant header, arbitrary hostname or unchecked URL parameter.
- First enrollment atomically writes customer assignment, customer, one initial
  balance of 1000 and validated same-tenant reseller attribution. Concurrent
  enrollment/replay MUST NOT reset a balance or move an assigned customer.
- Landing login without a storefront stays unassigned. Later storefront entry
  may enroll through the API. Existing historical customers, including ones with
  missing tenant, MUST NOT be adopted just because the request chooses a store.
  Legacy clients could also delete tenantId. Independent current Admin Auth `role:client,tenantId`
  claims may seed recovery; otherwise return `MEMBRESIA_PENDIENTE`.
- Client customer create MUST be denied for all roles. Updates MUST use an
  explicit whitelist; owners retain only firstName/lastName/phone/email editing,
  with existing owner balance/emailVerified restrictions retained. No client
  actor may alter tenant, createdBy, identity/role/permissions or add arbitrary
  ownership/privilege fields. Existing read policy remains unchanged.
- Ticket creation MUST require the server assignment and matching customer
  mirror; missing/conflicting provenance fails closed. Resellers retain current
  Admin Auth claims. Existing ticket ownership and read semantics stay intact.
- API recharge creation MUST use this assignment (current claims for privileged
  accounts); its payload MUST NOT perform enrollment/backfill.
- Registration, Google and recovery MUST use server bootstrap, never browser
  customer creation or tenant mutation. Failed bootstrap after successful Auth
  creation remains recoverable without another Auth creation or fabricated balance.

This does not reconcile production records or change purchase/diamond/spin/OTP,
Wompi's claims-only ownership, or legacy direct recharge rules. Their current
trust contracts and necessary follow-up are inventoried in `apply-progress.md`.
Release requires historical reconciliation and coordinated API → SPA → rules;
rollback must preserve server bootstrap and the closed customer/ticket writes.

## Authorized local amendment — membership consumers (2026-11-30, L15–L18)

Extends the prior amendment to purchase/diamond/spin/OTP and Wompi owners:

- Ordinary customers MUST resolve `users.customerTenantId` with matching customer
  mirror before purchases, diamond orders, spins, prize notices and OTP routing.
  Missing authority MUST remain pending; no handler may enroll from its payload.
- Purchases/diamond/spin MUST recheck membership in the debit transaction, before
  inventory/balance writes. Prechecks MUST precede idempotent cached responses.
  Payload and signed tenant conflicts MUST return `TENANT_INVALIDO` without debit.
- Existing own-customer-balance flows of privileged roles MAY use their signed
  tenant with matching own profile if no customer assignment exists. They MUST NOT
  overwrite an existing customer assignment or infer tenant from requested store.
  Bulk reseller purchases retain reseller authority and reject contradictory claims.
- OTP privileged routing MUST use current Admin Auth claims, not customer fields.
  OTP verification MUST reject saved-tenant conflicts before changing verification
  or consuming an incorrect-code attempt; send must reject before provider calls.
- Wompi MUST admit server-enrolled customers without role claims and reject
  contradictory signed customer tenants. New checkout MUST recheck membership in
  its transaction. Resellers/admin configuration and provider-authenticated frozen
  intent settlement retain their existing contracts.
- Existing customer/profile/history reads and legacy direct recharge writes are
  outside this amendment. Historical operation records MUST NOT automatically
  seed membership. Reconciliation remains separately blocked on product policy.

Acceptance: real isolated Auth/Firestore fixtures, provider mocks, legitimate and
cross-tenant calls, tampered mirror, contradictory claims/payloads, signed recovery
with retained balance, transaction recheck and no monetary/delivery side effects
on denial. No expansion of collection rules is authorized by this amendment.
