# Resilience Specification (Rate Limiting + Idempotency)

## Purpose

Rate limiting and purchase idempotency move from Redis to Firestore while keeping their public APIs — and flipping the failure mode to FAIL-CLOSED on OTP and money paths: if the store is unavailable, the request must be rejected, never silently allowed.

## Requirements

### Requirement: Rate-limit backend is Firestore, API unchanged

`slidingWindowRateLimit` / `getRateLimitConfig` / `resetRateLimit` MUST keep their existing signatures, return shapes (`allowed`, `remaining`, `retryAfter`, `resetTime`, `total`) and config table values, with Firestore as the storage backend. Config values MUST remain: `purchase` 100/60s, `recharge` 30/60s, `webhook` 200/60s, `auth` 20/5min, `otp` 1/60s, `reseller` 50/60s, `default` 60/60s.

#### Scenario: Config parity guard

- GIVEN the original config table in `functions/services/rateLimiter.js`
- WHEN unit tests run against the ported module
- THEN every operation's `limit` and `windowMs` deep-equal the originals
- AND the sliding-window semantics (timestamps within `windowMs`, `retryAfter` from oldest hit) match the existing `rateLimit.test.js` expectations

### Requirement: OTP send rate limit — 1/60s, fail-closed

`sendOtpVerification` MUST enforce the `otp` config (limit 1 per 60s window per email) via the sliding-window check. If the rate-limit store is unavailable or errors, the request MUST be rejected (error in the `resource-exhausted`/`unavailable` class) and the email MUST NOT be sent. The original fail-open behavior (`allowed: true` on store error) MUST NOT survive on this path.

#### Scenario: Second send inside the window is rejected

- GIVEN an OTP was sent for `user@x.com` 20 seconds ago
- WHEN the same user calls `sendOtpVerification` again
- THEN the response is 429 `resource-exhausted` with the retry-after message (`Esperá Ns antes de reenviar`)
- AND no second email is sent

#### Scenario: Store failure rejects instead of passing (fail-closed)

- GIVEN the rate-limit store throws an unavailability error
- WHEN `sendOtpVerification` is called
- THEN the request is rejected with an error (not `allowed: true`)
- AND no OTP email is sent and no `otpVerifications` doc is written
- AND a test proves the fail-open return path is gone for this config

### Requirement: OTP verify — attempt control fail-closed

`verifyOtpCode` MUST preserve TTL (10 min), max attempts (5), hash-only comparison, and `emailVerified` update behavior. If the backing store is unavailable during attempt read/write, the request MUST fail closed (reject; never accept a code it could not account for).

#### Scenario: Attempts and expiry behave as before

- GIVEN an OTP doc with 4/5 attempts and 8 minutes of life
- WHEN the user submits a wrong code
- THEN the attempt counter increments, the 5th wrong code exhausts attempts, and an expired code yields `deadline-exceeded` — same codes/messages as the original
- AND after store failure the request errors out; no code is ever verified against an unreadable doc

### Requirement: Purchase/recharge idempotency — fail-closed, semantics unchanged

For `processPurchase` and `processBulkPurchase` with an `idempotencyKey`: the `withIdempotency` wrapper MUST use a Firestore-backed document claim (SET-if-absent, TTL 24h) preserving the current contract — first call executes and caches; a repeat call with the same key within 24h MUST return the cached result without executing a second purchase; invalid/short keys MUST fail validation as before. If the idempotency store is unavailable when a key is supplied, the operation MUST be rejected — a purchase MUST NOT execute without its idempotency guard. The secondary defense (deterministic `balanceTransactions/{purchaseId}` `set()` overwrite) MUST remain unchanged.

#### Scenario: Duplicate submission charges once

- GIVEN a client submits `processPurchase` twice with the same `idempotencyKey`
- WHEN both requests complete
- THEN exactly one purchase document, one balance debit, and one delivery side effect exist
- AND the second response deep-equals the first (cached result)

#### Scenario: Idempotency store down → money operation rejected

- GIVEN the idempotency store is unavailable
- WHEN `processPurchase` is called with a valid `idempotencyKey`
- THEN the request fails with an error (5xx class)
- AND zero purchase documents are created — no execution without the guard

### Requirement: Existing non-OTP enforcement scope preserved

Rate-limit enforcement MUST be applied exactly where the original code applied it (currently: `otp` send). The `auth` and other configs MUST keep their values and middleware availability so any existing or immediately-following call site behaves identically; this change MUST NOT newly block traffic that was never limited before, nor remove a limit that existed.

#### Scenario: No accidental new throttling

- GIVEN the original code enforces rate limits only in `sendOtpVerification`
- WHEN the full smoke suite (login, purchase, recharge, tickets, roulette) runs against the migrated API
- THEN no endpoint returns `resource-exhausted` outside the OTP send path under normal test volumes
- AND the `auth` config (20/5min) still resolves to the original values for any call site that uses it
