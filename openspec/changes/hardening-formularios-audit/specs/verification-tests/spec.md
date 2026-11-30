# Verification-Tests Specification

## Purpose

What "done" means for `hardening-formularios-audit`: automated test coverage for every batch-1 server guard, the full 27-form client+server matrix, B1–B17 disposition satisfaction, green suites, and proof that Gate E (no deploys) and the paused-change constraint were respected.

## Constraints (apply to every requirement in this domain)

- Existing test suites (unit + integration) MUST stay green throughout.
- No local builds; no commits (working tree for user review); no deploys of any kind.
- Playwright staging specs are opt-in (see tooling-ci); default gate = unit + integration.

## Requirements

### Requirement: Unit tests for every Batch-1 server guard

Every server guard added in batch 1 MUST have unit tests: B1 bootstrap caller check, B2a server-authoritative purchase balance (forged payload ignored, insufficient rejected, charge from server-read value), B3 recharge phone fallback, B4 extraerCodigo ownership+tenant, B5 checkRechargePayment ownership, B6 amount min/max/integer + action enum, B7 processSpin tenant match, B8 ticket tenant scope + whitelist + 404, B9 merge set, B12 getUserRole self-or-superadmin, B14 strict admin amount parse, B17 checkEmailStatus tenant scope. Each guard's negative path (rejection with Spanish error code) MUST be asserted.

#### Scenario: Guard negative-path coverage

- GIVEN the batch-1 guards are implemented
- WHEN the unit suite runs
- THEN each guard has at least one failing-input test asserting rejection + the expected Spanish error code
- AND the suite passes

#### Scenario: Balance-forgery regression test

- GIVEN a purchase call with client-supplied `balance: 999999` against a customer with small real balance
- WHEN the unit test executes `processPurchase`
- THEN the test asserts rejection/ignore of the payload balance and that the server-read balance governed the outcome

### Requirement: 27-form client+server validation matrix passes

For every audited form F1–F27, the matrix holds: required fields validated client-side AND server-side (where a server path exists) with Spanish errors; forms with no server layer (F7, F13, F24 direct-FS) carry a recorded follow-up disposition instead. No form passes without required data at both layers where both exist.

#### Scenario: Matrix spot-check (recharge)

- GIVEN F4/bug-A after the change
- WHEN each rejection path is exercised (empty phone+no doc phone, bad amount, server error)
- THEN client blocks invalid input with Spanish errors, server rejects with Spanish errors, and server detail surfaces in the UI

#### Scenario: Disposition-only forms documented

- GIVEN F7, F13, F24
- WHEN the change artifacts are reviewed
- THEN each shows an explicit follow-up disposition (callable/rules-deploy-gated) and its client-side parity is verified

### Requirement: B1–B17 disposition table satisfied

The proposal's disposition table is satisfied exactly: B1 Fixed (guard, verified against scripts), B2 Split (server Fixed + rules staged file-only, residual risk documented), B3 Fixed, B4–B9 Fixed, B10 Deferred-with-candidates, B11 Partial (B8 only), B12 Fixed, B13 Fixed (client), B14 Fixed, B15 Fixed, B16 Fixed, B17 Fixed.

#### Scenario: Disposition audit

- GIVEN the completed change
- WHEN each B-row is checked against the diff
- THEN the implemented behavior matches its stated disposition and batch
- AND B10/B11 appear only as documentation (no dormant wiring, no system-wide authz rewrite)

### Requirement: Gate E — no deploys executed

No deploy of hosting, API (Vercel), functions, or firestore.rules happens during this change. Verified by: `cd.yml` quarantined (tooling-ci), no `firebase deploy` / Vercel deploy commands run, rules file staged locally only.

#### Scenario: Deploy-free audit

- GIVEN the whole change session
- WHEN the shell history / batch notes are reviewed
- THEN zero deploy commands were executed
- AND the deployed Firestore ruleset is unchanged from ruleset `86e9493f` (2026-10-01)

### Requirement: Paused change compra-diamantes-freefire untouched

All edits touching shared surfaces (`AuthModal`, `otp`/OTP components, `authStore`, `auth.ts`) MUST be additive: no behavior change to the paused change's flows (registration, OTP). Diff review of shared surfaces is part of verification.

#### Scenario: Additive-only diff

- GIVEN the batch diffs on shared surface files
- WHEN reviewed
- THEN existing compra-diamantes-relevant behavior is preserved (OTP flow, registration fields) and new code paths activate only for the new modal/gating features

### Requirement: Suites green, tree uncommitted, no builds

Unit + integration suites pass after every batch; existing e2e untouched (Cypress skipped per tooling-ci); no local build is produced; the working tree is left uncommitted for user review.

#### Scenario: Final green run

- GIVEN batches 1–5 applied
- WHEN the full unit + integration suites run
- THEN all tests pass
- AND `git status` shows uncommitted changes only

### Requirement: Spanish user-facing errors everywhere

Every new or modified rejection surfaced to a user (client validation messages and server error `detail` shown in UI) MUST be in Spanish with stable machine codes on the server side for testability.

#### Scenario: Error language check

- GIVEN any new rejection path in this change
- WHEN triggered from the UI
- THEN the visible message is Spanish
- AND the server unit test asserts the stable machine code (e.g. `MONTO_INVALIDO`, `NO_AUTORIZADO`, `TENANT_INVALIDO`)
