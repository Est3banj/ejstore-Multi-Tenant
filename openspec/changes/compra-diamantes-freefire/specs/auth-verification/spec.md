# Domain: auth-verification

## Purpose

WS-B: harden registration/login with email verification (OTP 6-digit flow reimplemented as Cloud Functions, reusing the proven StreamControl Pro mechanism), Google sign-in on both login surfaces, day-one migration of existing users to verified, and server-side `email_verified` enforcement on every money-moving callable. This domain is the runtime prerequisite of `diamond-orders` and the recharges/purchases flows.

## Requirements

### Requirement: OTP send on registration (rate limited)

After a user registers with an email+password, the client MUST request a verification code via the `sendOtpVerification` callable (httpsCallable, region `southamerica-east1`). The callable MUST:

- Enforce **1 send per 60 seconds per email** using the existing Redis rate limiter with a new `otp` config; a violation MUST fail with a rate-limit error (client then shows a cooldown).
- Generate a **6-digit numeric code**, store **only its SHA-256 hash** in the `otpVerifications` document (never the plaintext), with a **TTL of 10 minutes** and an attempt counter capped at **5**.
- Send the code by email through the **tenant's SMTP** via `sendEmail(tenantId, ...)` using a new `buildOtpEmail` template (tenant branding, code, expiration text).
- Log the send outcome (delivery failures must be observable — `sendEmail` swallows errors).

Firebase's `generateEmailVerificationLink` MUST NOT be used (broken in production).

#### Scenario: New registration receives an OTP email

- GIVEN a user just registered with email `ana@x.com` in tenant `t1`
- WHEN the client calls `sendOtpVerification`
- THEN an email containing a 6-digit code and its 10-minute expiry is delivered through `t1`'s SMTP with `t1`'s branding
- AND a document exists in `otpVerifications` containing the code's hash, `expiresAt` (+10 min), `attempts: 0`, keyed by the email

#### Scenario: Second send within 60 seconds is rate limited

- GIVEN a code was just sent to `ana@x.com`
- WHEN `sendOtpVerification` is called again for the same email within 60s
- THEN the call fails with a rate-limit error
- AND no new code is generated and no second email is sent

#### Scenario: Resend allowed after cooldown

- GIVEN the rate-limit window has elapsed
- WHEN the client resends
- THEN a new code is issued (previous hash replaced) and the email is delivered

### Requirement: OTP verification (attempts, expiry, dual write)

The `verifyOtpCode` callable MUST accept a code only if: the `otpVerifications` document exists, it has not expired (10 min), attempts remaining > 0, and the SHA-256 hash of the submitted code matches. On success it MUST perform a **dual write**: Admin SDK `updateUser(uid, { emailVerified: true })` **and** `customers/{uid}.emailVerified = true`, then the client MUST refresh the ID token (`getIdToken(true)`) so the new claim is authoritative.

On a wrong code it MUST increment the attempt counter; at **5 failed attempts** the code becomes unusable (lockout until a new code is requested). After **10 minutes** the code MUST be rejected as expired regardless of attempts. The verification document MUST be inaccessible to any client (rules deny-all — Cloud Functions/Admin SDK only).

#### Scenario: Correct code verifies the account

- GIVEN a pending unexpired OTP for `ana@x.com` with fewer than 5 failed attempts
- WHEN the user submits the correct 6-digit code
- THEN Firebase Auth shows the user `emailVerified: true`, the `customers/{uid}` doc shows `emailVerified: true`
- AND after token refresh the client UI reflects "verified" and lets the user continue

#### Scenario: Wrong code consumes an attempt

- GIVEN a fresh code with `attempts: 0`
- WHEN the user submits a wrong code 3 times
- THEN each call fails with an invalid-code error and `attempts` reaches 3
- AND the correct code would still be accepted on the next attempt

#### Scenario: 5 failed attempts lock the code out

- GIVEN a code with 4 failed attempts
- WHEN the user submits a wrong code for the 5th time
- THEN subsequent submissions (even the correct code) fail
- AND the user must request a new code to proceed

#### Scenario: Expired code rejected

- GIVEN a code issued 11 minutes ago
- WHEN the user submits the correct code
- THEN the call fails with an expired-code error
- AND the account remains unverified

### Requirement: Login blocked until verified (client) + money callables blocked (server)

**Client**: a user authenticated with email/password whose account is not verified MUST land on the verification screen (OTP panel) instead of the app, on both login surfaces. Google-authenticated users are exempt (Firebase marks them verified).

**Server (authoritative)**: a shared helper `requireVerifiedClient(context)` MUST reject with `failed-precondition` ("Email no verificado") whenever `context.auth.token.email_verified !== true` AND the caller's role is not in {`admin`, `reseller`, `superadmin`}. It MUST be enforced in **every callable that moves money**: `processPurchase`, `createRecharge`, and `createDiamondOrder`. The ID token claim is the source of truth; the Firestore doc is only a UI mirror.

#### Scenario: Unverified client cannot purchase inventory

- GIVEN a `client`-role user with `email_verified: false` in their token
- WHEN they call `processPurchase`
- THEN the call fails with `failed-precondition`
- AND no purchase or balance change occurs

#### Scenario: Unverified client cannot create a recharge or diamond order

- GIVEN the same unverified client
- WHEN they call `createRecharge` or `createDiamondOrder`
- THEN both calls fail with `failed-precondition`
- AND no documents or balance changes result

#### Scenario: Exempt roles are not blocked

- GIVEN callers with roles `admin`, `reseller`, `superadmin` whose token lacks `email_verified: true`
- WHEN each calls `processPurchase` (or `createRecharge`/`createDiamondOrder` where applicable)
- THEN the calls proceed past the verification gate (subject to their own normal validations)

#### Scenario: Verified client passes the gate

- GIVEN a `client` with `email_verified: true`
- WHEN they call `processPurchase` with valid inputs
- THEN the verification gate passes and normal processing continues

#### Scenario: Client-side redirect to verification screen

- GIVEN an email/password user with `emailVerified: false` who just logged in on `/login` or via `AuthModal`
- WHEN the session resolves
- THEN the UI shows the OTP verification panel instead of granting app access

### Requirement: Google sign-in on both surfaces

`signInWithPopup(auth, new GoogleAuthProvider())` MUST be available on **both** login surfaces — `/login` (`pages/admin/Login.tsx`) and the client `AuthModal` — implemented as a Zustand (`authStore`/`useAuth`) action + `services/auth.ts` wrapper (React Context MUST NOT be introduced).

On **first login**, the `customers/{uid}` document MUST be created with the correct `tenantId` resolved by the same pattern as password registration (`tenant?.id || detectTenantFromUrl()`) and role `client`. Google users MUST skip the OTP step entirely (Firebase sets `emailVerified: true`).

#### Scenario: Google sign-in from `/login`

- GIVEN a visitor on `/login` of tenant `t1` (tenant resolvable from URL context)
- WHEN they click the Google button and complete the popup
- THEN they are authenticated
- AND a `customers/{uid}` doc is created with `tenantId: 't1'` and role `client`
- AND no OTP step is shown

#### Scenario: Google sign-in from AuthModal

- GIVEN a visitor in the client `AuthModal` on tenant `t1`
- WHEN they sign in with Google
- THEN the same bootstrap applies: `tenantId: 't1'`, role `client`, no OTP

#### Scenario: Existing Google user's second login does not duplicate bootstrap

- GIVEN a Google user who already has a `customers` doc
- WHEN they sign in again
- THEN the existing doc is preserved (tenantId not overwritten/blanked)

#### Scenario: Password account conflicts with Google (no silent merge)

- GIVEN a user who already registered with email+password using the same email
- WHEN they click Google sign-in
- THEN Firebase raises `auth/account-exists-with-different-credential`
- AND the UI shows a clear message telling them to log in with their password
- AND no credential is silently linked/merged (known limitation v1)

### Requirement: Firestore rules — OTP documents deny-all

The `otpVerifications` collection MUST be denied to all clients (`allow read, write: if false`); only Cloud Functions/Admin SDK access it. Diamond order documents MUST be writable only by Cloud Functions, readable by their owner and tenant admins.

#### Scenario: Client cannot read OTP docs

- GIVEN any authenticated (or unauthenticated) client
- WHEN they attempt to read `otpVerifications/{docId}` directly
- THEN the read is denied by security rules

#### Scenario: Client cannot write OTP docs

- GIVEN an authenticated client who knows the doc id
- WHEN they attempt to update the attempts counter or expiresAt
- THEN the write is denied

### Requirement: Day-one migration of existing users

A script (`scripts/mark-users-verified.mjs`, Admin SDK) MUST migrate **all** existing users to verified before enforcement is deployed:

1. **Dry-run first**: prints total users, breakdown by role, and how many would be marked — no writes.
2. **Apply**: for every user, `updateUser(uid, { emailVerified: true })` **and** `customers/{uid}.emailVerified = true`.
3. **Verify**: recount — every user verified; **zero** `client` users unverified. Enforcement MUST NOT be deployed until this check passes (deploy order: OTP + Google → migration → enforcement).
4. **Rollback**: either revert the enforcement deploy (the only blocking point — restores pre-change behavior) or re-run the script in revert mode (`emailVerified: false`) to return to the pre-migration state.

#### Scenario: Dry-run reports without writing

- GIVEN the migration script run with dry-run against production
- WHEN it completes
- THEN it prints total users, role breakdown and count-to-be-marked
- AND no Auth or Firestore user document is modified

#### Scenario: Apply + recount passes

- GIVEN the script executed in apply mode
- WHEN the verification recount runs
- THEN total verified == total users
- AND zero `client` users remain unverified
- AND only after this does the enforcement deploy proceed

#### Scenario: Enforcement rollback restores purchases

- GIVEN enforcement deployed and a class of legacy users unexpectedly blocked
- WHEN the `requireVerifiedClient` enforcement deploy is reverted
- THEN those users can purchase again (behavior identical to pre-change)
- AND admin/reseller/superadmin were never affected either way

### Requirement: Deployment prerequisite — Google provider

The Google sign-in method MUST be enabled manually in Firebase Console (project `ejstore-web` → Authentication → Sign-in method → Google) before shipping; otherwise `signInWithPopup` fails in production. This is a checklist item (not automatable) and MUST be verified by hand in staging.

#### Scenario: Google provider enabled

- GIVEN the deploy checklist for this change
- WHEN it is executed in staging
- THEN Google sign-in completes end-to-end on both surfaces
- AND a missing provider is caught as a hard blocker before production deploy
