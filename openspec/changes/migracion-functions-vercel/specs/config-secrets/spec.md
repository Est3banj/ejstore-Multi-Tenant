# Configuration & Secrets Specification

## Purpose

The Vercel runtime must resolve credentials and per-tenant secrets exactly as the Cloud Functions runtime did — same GCP project, same Secret Manager names, zero data migration — with explicit, non-silent failure modes.

## Requirements

### Requirement: Service account key from environment

The API MUST initialize firebase-admin from the `FIREBASE_SERVICE_ACCOUNT` environment variable (JSON key) when no emulator host is set, and MUST fail fast at startup with a clear log (missing var, invalid JSON, or unreadable key) when neither is available. Emulator mode (`FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST`) MUST allow startup without a key.

#### Scenario: Missing key fails fast and loud

- GIVEN `FIREBASE_SERVICE_ACCOUNT` is unset and no emulator env is set
- WHEN the API process starts
- THEN startup fails with a log line naming the missing variable
- AND no request ever reaches a half-initialized handler (no 500-per-request storm with cryptic errors)

#### Scenario: Emulator mode starts without a key

- GIVEN `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and `FIREBASE_SERVICE_ACCOUNT` is absent
- WHEN `vercel dev` starts the API
- THEN the API boots and serves requests against the emulators

### Requirement: GOOGLE_CLOUD_PROJECT pinned to ejstore-web

The environment MUST set `GOOGLE_CLOUD_PROJECT=ejstore-web`. All Secret Manager lookups MUST target project `ejstore-web`. This fixes the latent default (`ejstore-multi-tenant` in `secretManager.js:21`) that Functions masked by injecting the env var and that Vercel will NOT inject.

#### Scenario: Secrets resolve against the right project

- GIVEN `GOOGLE_CLOUD_PROJECT=ejstore-web` and a secret `smtp-{tenantId}` that exists only in project `ejstore-web`
- WHEN an admin calls `sendTestEmail` for that tenant
- THEN the secret resolves and the email is sent
- AND a test asserting the resolved project name fails if the env var is removed (regression guard for the bug)

### Requirement: Per-tenant SMTP/IMAP resolution with zero migration

SMTP/IMAP credentials MUST continue to be read per tenant from GCP Secret Manager under the original names (`smtp-{tenantId}`, `imap-{tenantId}`) using the service account — no copying of secret values into Vercel env vars or Firestore. Firestore docs `tenants/{t}/secrets/*` (deny-all rules) MUST be read only through the Admin SDK, unchanged.

#### Scenario: Existing tenant secrets work without any data move

- GIVEN tenant `t1` with `smtp-t1`/`imap-t1` already present in Secret Manager
- WHEN the migrated `sendTestEmail` and `testEmailConnection` run against the Vercel API
- THEN both succeed using the stored secrets
- AND no secret value was exported, re-created, or written anywhere during the migration

### Requirement: Missing-secret behavior — clear failure, tenant isolation

A missing or inaccessible secret MUST fail the specific request with a clear, logged error (`failed-precondition` with the original message where one exists, e.g. `SMTP no está configurado`), including tenantId and secret name in server logs but NEVER the secret value. Secret resolution MUST be lazy per request/per tenant: a missing secret for tenant B MUST NOT block, crash, or slow requests belonging to tenant A.

#### Scenario: Wrong-tenant missing secret is non-blocking

- GIVEN tenant `B` has no `smtp-B` secret while tenant `A` has `smtp-A`
- WHEN requests for tenant `A` and tenant `B` run concurrently against `sendTestEmail`
- THEN tenant `A`'s request succeeds
- AND tenant `B`'s request fails with `failed-precondition` and a log line `{tenantId:'B', secret:'smtp-B', reason:'not found'}`
- AND no process-wide error state is latched (subsequent tenant A requests still succeed)

### Requirement: Telegram bot credentials

`TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` MUST be available to the runtime (Vercel env vars, per proposal decision) for `sendTestTelegram`, notifications, and webhook secret validation.

#### Scenario: Telegram send works with env credentials

- GIVEN `TELEGRAM_BOT_TOKEN` is set in Vercel env
- WHEN an admin calls `sendTestTelegram`
- THEN the bot message is delivered and the handler returns the original success shape
