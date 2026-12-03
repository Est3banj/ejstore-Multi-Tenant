# Profile-Completion Specification

## Purpose

### Enmienda autorizada 2026-11-30 — perfil histórico

Supersede únicamente el requisito incondicional bootstrap-antes-de-contacto para
customers existentes sin autoridad: conservar intento bootstrap/recuperación firmada,
pero `MEMBRESIA_PENDIENTE` tipado no bloquea leer/editar teléfono/nombre del dueño.
No crear customers por SDK ni adoptar tenant de URL/mirror histórico. Mostrar estado
de revisión de soporte; guardar contacto no concede operaciones financieras. Altas
password/Google conservan bootstrap server y toda denegación distinta sigue error.
Rules activas de perfil permiten esta edición inocua y preferencia email booleana
dueño; tenant/balance/privilegios/emailVerified permanecen protegidos.

Layer 1 of the three-layer spine: the first-login profile-completion modal for Google users, including the `users/{uid}` bootstrap that de-rules-poisons the deployed ruleset, and money-operation gating until required fields (phone) are present.

## Constraints (apply to every requirement in this domain)

- `users/{uid}` bootstrap MUST happen client-side (no rules deploy required for this path).
- Password/email registration path is UNCHANGED (phone is asked at registration via F1; no modal on that path).
- Edits to shared surfaces (`authStore`, `auth.ts`) are additive — paused `compra-diamantes-freefire` untouched.
- No deploys.

## Requirements

### Requirement: Profile-completion modal trigger conditions

The profile-completion modal (`src/components/modals/ProfileCompletionModal.tsx`, NEW) MUST appear when a Google-authenticated customer is missing required profile fields (at minimum `phone`). Triggers: (1) fresh Google sign-in (post-popup path through `ensureCustomerDoc`/`signInWithGoogle`), AND (2) session initialize/restore in `authStore` when `customer.phone` is empty/missing — covering reloads of already-logged-in Google users. Email/password users MUST NOT see the modal.

#### Scenario: First Google sign-in with missing phone

- GIVEN a user registering via Google (no phone in Google profile)
- WHEN the sign-in completes and `ensureCustomerDoc` runs with `phone: ''`
- THEN the profile-completion modal is shown

#### Scenario: Reload/session-restore still missing phone

- GIVEN a Google user who dismissed/deferred earlier and has `phone: ''` in their customer doc
- WHEN they reload the app (session restore through `authStore.initialize`)
- THEN the modal is shown again

#### Scenario: Password-registration user never sees modal

- GIVEN a user who registered with email/password (phone collected at registration)
- WHEN they log in
- THEN the profile-completion modal does not appear

### Requirement: users/{uid} bootstrap before profile write (deployed-rules ordering)

On Google first login, the client MUST create the `users/{uid}` doc FIRST (via `onUsuarioCreado`-equivalent call or direct bootstrap write), and ONLY THEN perform any `customers/{uid}` profile update. This ordering is mandatory because under the DEPLOYED ruleset any rule expression touching `getUserRole()` errors (→ deny, including `customers update`) for users lacking `users/{uid}`.

#### Scenario: Bootstrap-then-write ordering

- GIVEN a Google user without a `users/{uid}` doc
- WHEN they complete the profile-completion modal (or the first-login bootstrap runs)
- THEN `users/{uid}` is created before the `customers/{uid}` update is issued
- AND the `customers/{uid}` update succeeds under the DEPLOYED ruleset (no `permission-denied`)

#### Scenario: Existing users/{uid} not clobbered

- GIVEN a `users/{uid}` doc already exists with a role
- WHEN the Google first-login bootstrap runs
- THEN the existing doc's role/tenantId are preserved (merge semantics, consistent with security-fixes B9)

### Requirement: Money-operation gating while required fields missing

Money operations that require `phone` (recharge: modal open / transfer step) MUST be gated while the customer's required fields are missing: attempting the operation re-opens the profile-completion modal instead of proceeding. Purchase is NOT gated (server-safe, does not require phone). Gating is client-side UX; the server remains the boundary (B3 fallback + B6 validation).

#### Scenario: Recharge attempt triggers gate

- GIVEN a Google user with empty phone
- WHEN they click to open the recharge modal / advance to the transfer step
- THEN the profile-completion modal appears instead of the recharge proceeding

#### Scenario: Purchase not gated

- GIVEN the same user
- WHEN they purchase a service (no phone needed server-side)
- THEN the purchase flow proceeds without the profile modal

### Requirement: Modal dismissal impossible while gated

While the profile-completion modal is shown in the gated state (money-op gate or first-login-required state), it MUST NOT be dismissible: no close button, no backdrop-click dismiss, no Escape dismiss. The user MUST complete the required fields to proceed. (Optional fields, if any beyond phone, MAY be left empty — only required fields block dismissal.)

#### Scenario: Backdrop click does not close gated modal

- GIVEN the modal is open in the gated state
- WHEN the user clicks the backdrop or presses Escape
- THEN the modal remains open

#### Scenario: Completing required fields enables dismissal/proceed

- GIVEN the gated modal
- WHEN the user fills phone (valid format) and confirms
- THEN the modal closes and the previously blocked money flow resumes

### Requirement: Completion writes phone (+ profile fields) and updates local state

Confirming the modal MUST write the phone (and any other required profile fields the proposal collects — firstName/lastName if missing) to `customers/{uid}` (after bootstrap ordering above) AND update the in-memory auth/customer store so gating logic immediately sees the phone present.

#### Scenario: Phone persisted and visible to gating

- GIVEN the user completes the modal with phone `"+5491122334455"`
- WHEN the write completes
- THEN `customers/{uid}.phone` is `"+5491122334455"` in Firestore
- AND the auth store's customer object reflects the new phone without a reload

### Requirement: Post-completion normal flow (no re-trigger)

After successful completion, subsequent sign-ins/restores for that user MUST NOT show the modal again while `phone` remains present, and the recharge flow MUST proceed normally (server receives phone via payload or B3 fallback).

#### Scenario: Second login no modal

- GIVEN a Google user whose customer doc has a phone
- WHEN they sign in again
- THEN the profile-completion modal does not appear

#### Scenario: Recharge proceeds post-completion

- GIVEN the just-completed user
- WHEN they open recharge and submit a valid request
- THEN `createRechargeRequest` succeeds with the phone (payload or fallback)
