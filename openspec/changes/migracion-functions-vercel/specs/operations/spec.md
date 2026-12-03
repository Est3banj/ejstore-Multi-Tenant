# Operations Specification (Local Dev + Cutover)

## Purpose

How developers run the API locally against Firebase, and the ordered, gated cutover sequence — including the single irreversible step (deleting the dead functions) which requires explicit user confirmation — plus the rollback story for each phase.

## Requirements

### Requirement: Local dev flow with emulators

The API MUST run locally via `vercel dev` (or the Express entry directly) serving `POST /api/:fn`, with Firestore/Auth pointed at the Firebase emulators via `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST`, starting without a service-account key in that mode. Secrets MUST follow env-first/env-fallback locally (`TELEGRAM_BOT_TOKEN`, per-tenant SMTP/IMAP via env) since Secret Manager is unavailable without a key.

#### Scenario: Full local happy path

- GIVEN emulators running (seeded via existing `seed-emulators.mjs`) and `vercel dev` up with emulator env set
- WHEN a developer registers a user, calls `getUserRole`, and runs a purchase against local Firestore
- THEN all three succeed end-to-end with no GCP credentials configured

#### Scenario: What differs locally (documented, expected)

- GIVEN a local run without real mailbox credentials
- WHEN `extraerCodigo` / `checkRechargePayment` / `sendTestEmail` are exercised
- THEN they fail with clear `failed-precondition`-class errors (missing secret/credentials) while the rest of the API keeps working
- AND the Telegram link flow requires a public tunnel (ngrok/cloudflared) for `setWebhook` testing — this is documented as a known local limitation, not a bug

### Requirement: Cutover sequence with explicit gates

Cutover MUST follow this order; each gate must be green before the next step:

1. **Pre-flight:** SA key created (least privilege), Vercel env set (`FIREBASE_SERVICE_ACCOUNT`, `GOOGLE_CLOUD_PROJECT=ejstore-web`, `TELEGRAM_BOT_*`, `ALLOWED_ORIGINS`), Firestore location confirmed in console.
2. **Deploy API** → **Gate A:** `GET /api/health` 200; registry probes return expected auth errors (401/403), not 500s.
3. **Domain smoke** (callable-level): login + `getUserRole`, `processPurchase`, recharge trio, OTP send/verify, `sendTestTelegram`/linked flow, `sendTestEmail` → **Gate B:** all green.
4. **Telegram `setWebhook`** to `https://{api}/api/telegramWebhook` with secret token → **Gate C:** `getWebhookInfo` shows the new URL and a real link flow works.
5. **Frontend switch:** set `VITE_API_URL`, redeploy Firebase Hosting → **Gate D:** E2E from the Hosting domain (register, buy, recharge, OTP, ticket create/resolve, public account) green.
6. **Observe** for the agreed window (error rates, logs, notifications arriving) → **Gate E:** no Sev-1 regressions.
7. **EXPLICIT USER CONFIRMATION** (blocking human gate — the operator MUST NOT proceed without the user saying yes in that moment).
8. **`firebase functions:delete`** of ALL legacy functions → **Gate F:** `firebase functions:list` empty (anti-zombie: no trigger can revive if billing returns).

#### Scenario: Gate failure stops the sequence

- GIVEN step 3 smoke fails on `processPurchase`
- WHEN the operator evaluates Gate B
- THEN steps 4–8 are NOT executed
- AND the failure is fixed and re-gated before continuing (frontend and webhook still untouched)

#### Scenario: Delete blocked without confirmation

- GIVEN Gates A–E are green but the user has not been asked or has not said yes
- WHEN the operator reaches step 8
- THEN `firebase functions:delete` MUST NOT run
- AND the change is not considered complete (verify will fail on this criterion)

#### Scenario: Post-delete zombie check

- GIVEN all functions deleted after confirmation
- WHEN `firebase functions:list` runs
- THEN the list is empty
- AND a duplicate-notification test (create ticket, resolve ticket) shows exactly one telegram/email per event (proves no zombie trigger fired alongside the endpoints)

### Requirement: Rollback story per phase

Rollback MUST be possible at every phase except the final delete: (a) pre-Gate-D: nothing to revert — the old frontend already points at dead functions; fix-forward on Vercel only; (b) Gate D onward, pre-delete: revert `VITE_API_URL`/redeploy previous Hosting build AND redeploy the previous Vercel deployment (100 deploys/day budget) to restore the last known-good API; (c) post-delete: the delete is irreversible — recovery is fix-forward only (redeploy previous Vercel deployment; functions are NOT restored).

#### Scenario: Pre-delete API regression

- GIVEN a Sev-1 is found after Gate D but before the delete
- WHEN the operator rolls back
- THEN redeploying the previous Vercel deployment restores the prior API version, and the frontend (still pointing at Vercel) recovers without a Hosting rebuild if the API was the only regression
- AND Gate F is postponed until re-gated

#### Scenario: Post-delete regression

- GIVEN a Sev-1 is found after `firebase functions:delete`
- WHEN recovery is attempted
- THEN the team rolls forward by redeploying the previous Vercel build
- AND it is documented that restoring the Cloud Functions is out of scope (billing is dead regardless — there is no working state to return to)
