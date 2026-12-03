# Forms-Validation Specification

## Purpose

Layer-2 parity for all audited forms (M1–M10, F-series): every required field is visible, prefilled-but-editable, validated client-side AND server-side (where a server path exists) with Spanish errors. Zero redesigns — only missing inputs, gating, and error surfacing.

## Constraints (apply to every requirement in this domain)

- NO visual redesigns; only added inputs, gating, and surfacing of existing server errors.
- Client validation is UX, never the security boundary — server remains the final authority.
- Server error `detail` (Spanish) MUST be surfaced to the user, not replaced by a generic toast.
- Paused change `compra-diamantes-freefire` surfaces (`AuthModal`, `otp`, `authStore`) receive additive edits only.

## Requirements

### Requirement: F1/M1 — Registration self-written balance and field validation

Registration (`AuthModal.tsx` → `src/services/auth.ts`) MUST NOT allow the client to write an arbitrary `balance` at signup: the initial-balance write MUST be constrained to the fixed signup bonus value, with the arbitrary-balance hole closed by the staged rules guard (security-fixes B2b; deploy-gated). `phone`, `firstName`, `lastName` MUST be required and client-validated (non-empty, phone format) at registration, with parity to whatever the staged rules enforce.

#### Scenario: Forged signup balance blocked (staged)

- GIVEN the staged `firestore.rules` are in the working tree (not deployed)
- WHEN a signup write attempts `balance` other than the fixed bonus value
- THEN a future deploy of the staged rules rejects the write
- AND the client only ever sends the fixed bonus value (never user input) for `balance`

#### Scenario: Empty phone/name blocked client-side

- GIVEN the registration form
- WHEN the user submits with empty phone
- THEN client validation blocks submission with a Spanish field error
- AND no Firebase Auth/account write occurs

### Requirement: F4/M2/bug-A — RechargeModal phone input

`src/components/RechargeModal.tsx` MUST include a phone input in the transfer step: prefilled from `customers/{uid}.phone` when present, always editable, required, client-validated (non-empty, phone format). The server MUST accept the `customers/{uid}.phone` fallback (B3) so legacy clients still work; the client MUST surface the server's Spanish error detail on failure (no generic-toast swallowing).

#### Scenario: Google user completes recharge with entered phone

- GIVEN a Google user whose customer doc has no phone
- WHEN they open the recharge modal and reach the transfer step
- THEN a visible, empty-but-required phone input is present (not prefilled from nowhere)
- WHEN they fill phone + valid amount ≥ 1000 and submit
- THEN `createRechargeRequest` succeeds using the submitted phone

#### Scenario: Prefilled-but-editable phone for users with stored phone

- GIVEN a customer whose doc phone is `"+54911…" `
- WHEN they open the recharge transfer step
- THEN the phone input is prefilled with the stored value AND remains editable
- WHEN they edit it and submit
- THEN the edited value is sent

#### Scenario: Server error detail surfaced

- GIVEN the client submits a recharge that the server rejects (e.g. `MONTO_INVALIDO`)
- WHEN the response returns
- THEN the user sees the server's Spanish message text, not a generic "error" toast

#### Scenario: Client amount parity

- GIVEN the recharge form
- WHEN amount is negative, zero, non-integer, or below 1000
- THEN client validation blocks submit with a Spanish error before any network call

### Requirement: F7/M3 — Ticket report client parity + documented server gap

`Reportar.tsx` (customer) and `ResellerReportar.tsx` (reseller, incl. `purchaseId`) MUST keep all required fields client-validated on submit (email, serviceId, subject, description; reseller also purchaseId) — no change in field set, only parity guarantees. The missing server-layer validation (direct-Firestore `tickets create`) MUST be documented as a follow-up (`createTicket` callable, rules-deploy-gated); a rate-limit hook MUST be wired where code-level without a deploy if available, otherwise documented as candidate.

#### Scenario: Empty required ticket field blocked

- GIVEN the ticket form
- WHEN the user submits with empty subject
- THEN client validation blocks with a Spanish error and no Firestore write occurs

#### Scenario: Server gap disposition recorded

- GIVEN the change is completed
- WHEN the forms disposition is reviewed
- THEN the F7 server-layer gap appears as an explicit follow-up item with the callable/rules-gated rationale

### Requirement: F12/M6 — Service create name/price required (client)

`admin/Services.jsx` service create/edit MUST require `name` (non-empty) and `price` (strictly numeric, > 0) with submit gating; no NaN/empty price can leave the form. (Server/rules side: security-fixes B14.)

#### Scenario: Empty price blocked

- GIVEN the service create form
- WHEN the admin submits with empty or non-numeric price
- THEN the submit is blocked with a Spanish validation error
- AND no `services` doc write occurs

#### Scenario: Valid service saves

- GIVEN name + numeric price > 0 filled
- WHEN the admin submits
- THEN the save proceeds as today

### Requirement: F13/M7 — Single-account create parity documented

`AccountFormModal.tsx` single-account create keeps its existing client validation (email required, password required on create). The path-split gap (direct-Firestore single create bypassing `createAccountWithProfiles` server validation; docs missing `tenantId`/`serviceTenantId`) MUST be documented as a follow-up (callable/rules-gated) with disposition recorded — no server layer added in this change.

#### Scenario: Disposition recorded

- GIVEN the change is completed
- WHEN the F13 disposition is reviewed
- THEN it appears as documented-follow-up, and the client validation behavior is unchanged

### Requirement: F15 — Admin load-balance strict amount (client)

`admin/Clientes.tsx` MUST validate `amount` strictly: integer, no silent coercion (rejects `"1000abc"`-style input), ≥ 1000. (Server strict parsing: security-fixes B14.)

#### Scenario: Coercion-style input blocked

- GIVEN the admin load-balance form
- WHEN amount is `1000abc` or `999`
- THEN client validation blocks with a Spanish error and no call is made

### Requirement: F16/M8 — Reseller create password strength + commission bounds

`admin/AdminResellers.tsx` create-reseller MUST validate client-side: password strength (minimum complexity, e.g. length ≥ 8 with letter+number) and `commissionPercent` a number in [0, 100]. The server (`admin.js createReseller`) MUST validate the same bounds and reject with Spanish errors. (Both layers; currently neither validates these.)

#### Scenario: Commission out of range rejected both layers

- GIVEN the create-reseller form with `commissionPercent: 150`
- THEN client validation blocks with a Spanish error
- AND a direct server call with the same value is rejected with a Spanish error

#### Scenario: Weak password rejected both layers

- GIVEN password `123` (or empty)
- THEN both client and server reject with a Spanish password-strength error

### Requirement: F18 — Recharge approve/reject action enum (client parity)

The admin recharges panel MUST only ever send `action: "approve" | "reject"` (already true via buttons); server enum enforcement is specified in security-fixes B6. No client change beyond keeping the two-action surface.

#### Scenario: Only enum actions leave the client

- GIVEN the admin recharges panel
- WHEN approve or reject is clicked
- THEN the request body's `action` is exactly `approve` or `reject`

### Requirement: F20 — Banner title required (client + staged rules)

`admin/Banners.jsx` MUST require a non-empty `title` client-side before saving; the staged `firestore.rules` banner create/update guard MUST require non-empty `title` (file-only, deploy-gated).

#### Scenario: Empty title blocked

- GIVEN the banner form with empty title
- WHEN the admin saves
- THEN client validation blocks with a Spanish error

### Requirement: F21/F22 — Email/SMTP config save-gating parity

`admin/EmailConfig.tsx` (IMAP) and `admin/Settings.tsx` (SMTP) MUST disable the save button until all server-required fields are present (EmailConfig: email, password, host, port — password required when enabling/saving; SMTP: host, user, pass, from as required by server). No guaranteed-400 click is possible.

#### Scenario: Save disabled without IMAP password

- GIVEN the EmailConfig form with email/host/port filled but password empty
- WHEN the admin looks at the save button
- THEN save is disabled
- WHEN the password is filled
- THEN save enables

#### Scenario: SMTP same pattern

- GIVEN SMTP settings missing `pass`
- THEN save is disabled until filled

### Requirement: F24 — Roulette settings client validation sweep

`RouletteSettings.tsx` MUST validate the full config client-side: probabilities numeric, non-negative, summing to 100 (existing gate kept), plus type/range checks on the remaining fields before `setDoc`. The direct-Firestore server gap (rules only check admin+tenant) MUST be documented as follow-up (rules-deploy-gated config validation).

#### Scenario: Invalid probability config blocked

- GIVEN roulette settings where probabilities sum to 90
- WHEN the admin saves
- THEN client validation blocks with a Spanish error and no write occurs

### Requirement: F26/M10/B13 — Dead Tenants delete action disabled

`admin/Tenants.tsx` MUST disable/remove the delete action (rules have no `allow delete` — the action always fails with "Error al eliminar"). The UI MUST NOT offer an action that can never succeed.

#### Scenario: Delete not offered

- GIVEN the Tenants admin page
- WHEN it renders
- THEN no enabled delete affordance exists (disabled with explanation, or removed)

### Requirement: B15 — Server error surfacing + balance fallback consistency

All money-flow forms (at minimum `RechargeModal`) MUST surface the server's Spanish error `detail` to the user. `getCustomerData` fallback in `src/services/auth.ts` MUST write a signup balance consistent with the registration bonus value (fix the 0-vs-1000 inconsistency — one single constant/source used by both paths).

#### Scenario: Consistent fallback balance

- GIVEN a client-role user hitting the `getCustomerData` fallback creation path
- WHEN the fallback doc is created
- THEN its `balance` equals the same signup-bonus constant used at registration

### Requirement: B16 — CSPRNG public-link tokens

Reseller-generated public-link tokens (`MisClientes.tsx`, currently `Math.random()` base62) MUST be generated with a CSPRNG (`crypto.getRandomValues` or equivalent). Token length/behavior otherwise unchanged; additive edit only.

#### Scenario: Token uses CSPRNG

- GIVEN a reseller generating a public link
- WHEN the token is produced
- THEN its bytes come from `crypto.getRandomValues` (or Web Crypto equivalent), not `Math.random`

### Requirement: F5 — Purchase client parity (no new gates)

Purchase (`Product.jsx`) keeps current behavior: `serviceId`/`tenantId` sent, terms gate kept; client balance pre-check is NOT added (server-authoritative balance in security-fixes B2a is the boundary). `idempotencyKey` FE wiring stays deferred (B10). No client change required beyond error surfacing if currently swallowed.

#### Scenario: Unchanged purchase flow

- GIVEN a customer buying a service
- WHEN they complete the terms gate and click buy
- THEN the request sends only `serviceId` + `tenantId` (plus auth), same as today
