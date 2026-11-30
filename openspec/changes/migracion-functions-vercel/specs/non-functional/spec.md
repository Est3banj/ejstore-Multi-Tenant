# Non-Functional Specification

## Purpose

Fitness of the Vercel Hobby deployment for this workload: plan limits vs original function limits, latency expectations, observability behavior, and the guarantee that no data is migrated.

## Requirements

### Requirement: Hobby plan limits cover the original function envelopes

The deployment MUST run on Vercel Hobby and satisfy: max duration ≥ 300s (original `timeoutSeconds: 300` on the long-running callables — `extraerCodigo`, `checkRechargePayment`, `processPurchase`, bulk paths), memory ≥ the original 2GB-class peaks (purchases used 1GB), Node 22 runtime matching `functions/package.json`. Any original `runWith` envelope (timeout/memory/`maxInstances`) MUST fit inside Hobby limits or its behavior MUST be documented as intentionally reduced.

#### Scenario: Long IMAP operation fits the envelope

- GIVEN `extraerCodigo` originally ran with `timeoutSeconds: 300` against an IMAP pool
- WHEN it executes on Vercel against a real mailbox with a slow server
- THEN it may run up to the platform cap without the platform killing it earlier than the original 300s envelope
- AND the client-side 70s default (SDK parity in the adapter) applies exactly as it did before — the effective UX timeout is unchanged

#### Scenario: Purchase memory headroom

- GIVEN `processPurchase` originally requested 1GB
- WHEN a large `processBulkPurchase` runs on Hobby (2GB ceiling)
- THEN it completes without OOM termination for workloads that succeeded on the original config

### Requirement: Latency expectations documented and accepted

The API MUST deploy to Vercel's default region (us-east / `iad1`), with the Firestore location confirmed in the console during cutover pre-flight. Added latency (cold starts without warm instances; extra hops when Firestore is in `southamerica-east1`) MUST be quantified during Gate E observation and accepted for the test-project context; region re-evaluation only if measurement shows a clearly better option.

#### Scenario: Cold-start behavior is measured, not assumed

- GIVEN the first purchase attempt after an idle period
- WHEN Gate E observation runs
- THEN cold-start overhead is recorded in the observe report
- AND no flow times out client-side (70s budget) as a result

### Requirement: No data migration

The change MUST NOT move, copy, or transform any Firestore documents, Auth users, Secret Manager secrets, or Hosting content. Firestore, Auth, Hosting, rules, and indexes remain the live Firebase free-tier systems, byte-identical before and after.

#### Scenario: Data integrity gate

- GIVEN document counts/collection snapshots (users, customers, purchases, recharges, tickets, tenants) before cutover
- WHEN cutover completes
- THEN counts are unchanged except for normal app traffic
- AND `git diff firestore.rules firestore.indexes.json` is empty

### Requirement: GCP monitoring is a no-op that cannot break purchases

The ported `monitoring` module MUST be stubbed/disabled (`SKIP_GCP_MONITORING`) so metric calls never run against GCP without proper credentials and MUST NOT be able to fail or delay a purchase or recharge (fire-and-forget at most).

#### Scenario: Purchase succeeds without monitoring credentials

- GIVEN no Monitoring API access for the SA
- WHEN `processPurchase` completes a sale
- THEN the purchase succeeds
- AND logs show monitoring skipped (or a swallowed fire-and-forget error) with zero user-visible impact

### Requirement: Connection pools survive serverless lifecycle

IMAP/SMTP pools MUST work per-invocation (warm on first use per instance) and MUST NOT leak connections across invocations in a way that exhausts tenant limits (5 IMAP/tenant). The legacy `setInterval` health-check MUST be inert or disabled under `VERCEL`.

#### Scenario: Repeated extractions do not exhaust the pool

- GIVEN 10 sequential `extraerCodigo` calls for one tenant
- WHEN they complete
- THEN all succeed (or fail only on mailbox errors)
- AND no connection-count growth persists after idle TTL expiry

### Requirement: Deploy budget for cutover and rollback

The plan's 100 deploys/day MUST be sufficient for the cutover sequence (deploy + smoke fixes + at least one rollback redeploy). Deploys during cutover MUST be sequenced to avoid burning the budget before Gate F.

#### Scenario: Rollback is affordable

- GIVEN a rollback is needed after Gate D
- WHEN the previous deployment is restored
- THEN it counts within the daily budget and no deploy-limit error blocks recovery
