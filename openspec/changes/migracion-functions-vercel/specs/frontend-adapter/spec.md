# Frontend Adapter Specification

## Purpose

A single `customCallable` helper replaces `httpsCallable` so all existing screens talk to the Vercel API with zero behavioral change: same success unwrap, same error object semantics, base URL from env.

## Requirements

### Requirement: customCallable replicates the httpsCallable client contract

`src/services/apiClient.ts` MUST expose `customCallable(name, data)` that: POSTs to `{API_BASE}/api/{name}` with JSON body `{"data": ...}`; attaches `Authorization: Bearer <getIdToken()>` when a user is signed in (omitted when not); resolves with the same result shape call sites already consume (`{data: <result>}` — matching `HttpsCallableResult`, so destructuring `const { data } = await ...` keeps working unchanged); and rejects on error.

#### Scenario: Success path is indistinguishable from httpsCallable

- GIVEN a signed-in user and a working endpoint (e.g. `getRechargeHistory`)
- WHEN a call site executes `const { data } = await customCallable('getRechargeHistory', {tenantId})`
- THEN `data` deep-equals what the same call returned via `httpsCallable` against cloudfunctions.net before the migration
- AND the call-site code itself required no logic change (only the helper wiring)

#### Scenario: Unauthenticated public call works

- GIVEN a visitor with no session on `VerCuenta` (public account page)
- WHEN `customCallable('getPublicAccount', {token})` runs
- THEN no Authorization header is sent, the request succeeds, and the account data renders exactly as before

### Requirement: Error object parity

On a non-2xx response or an error envelope, `customCallable` MUST reject with an error whose `.code` is `functions/<code>` (FirebaseError-compatible, e.g. `functions/permission-denied`) and whose `.message` is the server's original message with no suffixes. Network failures/invalid JSON MUST reject with `functions/unavailable` (friendly message), mirroring SDK behavior. The adapter MUST preserve the SDK's 70s default call timeout, rejecting with `functions/deadline-exceeded` after it.

#### Scenario: Handler error surfaces like the original FunctionsError

- GIVEN `processRecharge` throws `permission-denied` for a non-admin
- WHEN the call site catches the rejection
- THEN `error.code === 'functions/permission-denied'` and `error.message === 'No tiene permisos de admin'`
- AND existing UI (which displays `error.message` and never branches on functions codes — verified by grep) behaves identically

#### Scenario: Server unreachable

- GIVEN the API host is down
- WHEN a call site invokes `customCallable`
- THEN the promise rejects with `functions/unavailable` and a user-readable message
- AND the screen shows its existing error handling instead of hanging past 70s

### Requirement: API base URL from environment

The base URL MUST come from `VITE_API_URL` (public, non-secret). With the var unset, the helper MUST fall back to same-origin `/api` (local `vercel dev` flow). Production Hosting builds MUST set `VITE_API_URL` to the deployed API origin; no hardcoded production API domain may exist outside env configuration.

#### Scenario: Dev uses same origin

- GIVEN `VITE_API_URL` is unset and the app runs under `vercel dev` with the API
- WHEN any call executes
- THEN requests go to `/api/{name}` on the current origin and succeed

#### Scenario: Hosting build points at Vercel API

- GIVEN a Hosting deploy built with `VITE_API_URL=https://<api>.vercel.app`
- WHEN the deployed SPA calls any endpoint
- THEN all requests hit the Vercel API (verifiable in browser devtools network panel)

### Requirement: Call-site coverage — all 31 sites in 8 files, zero leftovers

All 31 `httpsCallable` call sites across the 8 known files MUST be migrated to `customCallable`: `services/marketplace.ts` (19), `pages/admin/Recharges.tsx` (3), `hooks/useRoulette.ts` (2), `components/RechargeModal.tsx` (2), `services/auth.ts` (2, OTP), `components/admin/BatchImportModal.tsx` (1), `pages/admin/Clientes.tsx` (1), `pages/public/VerCuenta.tsx` (1). The 4 post-write trigger calls (T1–T4) MUST be added at their sites. `getFunctions(app, 'us-central1')` and `httpsCallable` imports MUST be gone from `src/`.

#### Scenario: Static coverage gate

- GIVEN the migrated codebase
- WHEN `grep -r "httpsCallable\|getFunctions(" src/` runs in CI or as a verify step
- THEN zero matches remain (test mocks excluded)
- AND a count of `customCallable(` call sites is ≥ 31 + 4 trigger calls

#### Scenario: Critical screens behave identically

- GIVEN the migrated frontend against the Vercel API
- WHEN a tester exercises: login → role load, marketplace purchase, recharge request + admin approval + payment check, OTP send/verify, roulette spin, public account view, ticket create/resolve
- THEN each flow completes with the same data and messages as the pre-migration UI (screens themselves unmodified beyond the helper swap)
