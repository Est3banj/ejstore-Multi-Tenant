# Tooling-CI Specification

## Purpose

Infra repair that unblocks CI safety nets without code rewrites and without deploys: eslint config-only fixes, `cd.yml` quarantine (kill auto-deploy on push to main during Gate E), Cypress freeze, and Playwright investment for money flows.

## Constraints (apply to every requirement in this domain)

- eslint fixes are CONFIG-ONLY (`env`, `ignorePatterns`) — no 2000-error code rewrite.
- NO deploy commands may run (quarantine exists precisely to prevent this).
- Cypress: frozen, NOT deleted, NOT run.
- No local builds (repo rule).

## Requirements

### Requirement: eslint config-only fix (root + functions)

Root `.eslintrc.cjs` and `functions/.eslintrc.js` MUST be corrected config-only: add `env: { node: true }` (root keeps browser env for `src/`, adds node for config/scripts context as needed; functions gets `env: node`) and narrow `ignorePatterns` where appropriate. The goal is eliminating `no-undef` false positives on `require`/`module`/`__dirname` across `functions/` and `api/` — NOT fixing every pre-existing lint finding. `--max-warnings 0` stays untouched; remaining pre-existing debt is a known-red baseline tracked separately.

#### Scenario: no-undef false positives gone

- GIVEN the fixed eslint configs
- WHEN `npm run lint` runs on `functions/`/`api/` files using `require`
- THEN no `no-undef` errors appear for `require`/`module`/`__dirname`

#### Scenario: No code rewrites

- GIVEN the batch diff
- WHEN reviewed
- THEN only `.eslintrc.cjs`/`.eslintrc.js` (config) files changed for eslint purposes — no source files edited to silence lint

### Requirement: cd.yml quarantine (deploy disabled, CI preserved)

`.github/workflows/cd.yml` MUST be quarantined: the `deploy-staging` job / push-to-main deploy trigger (hosting staging deploy + `npx firebase deploy --only functions --force`) MUST be disabled or made non-triggering so a push/merge to `main` can never deploy during Gate E (and beyond, until consciously re-enabled). Other CI workflows (`ci.yml`, `ci-cd.yml` checks) MUST remain intact — quarantine kills DEPLOY, not verification.

#### Scenario: Push to main does not deploy

- GIVEN the quarantined `cd.yml`
- WHEN a push/merge to `main` occurs
- THEN no hosting deploy and no `firebase deploy` execution happens
- AND the workflow either does not trigger its deploy job or the job is disabled/skipped

#### Scenario: CI checks still run

- GIVEN the same push
- WHEN CI workflows run
- THEN lint/typecheck/unit/integration checks still execute (their pre-existing pass/fail state is unaffected by this change)

#### Scenario: Re-enable is a conscious act

- GIVEN Gate E ends
- WHEN someone wants deploys again
- THEN re-enabling requires editing the workflow file back (the quarantine edit IS the rollback)

### Requirement: Cypress frozen (not run, not deleted)

The Cypress suite MUST be frozen: `test:e2e` in `package.json` MUST be marked skipped/disabled so it does not run in CI or locally by default. The `cypress/` directory MUST NOT be deleted. Rationale (stale: 95 referenced testids vs ~0 real) recorded in the change artifacts. E2e investment goes to Playwright (next requirement).

#### Scenario: test:e2e skipped

- GIVEN the updated `package.json`
- WHEN the e2e script is invoked (or CI references it)
- THEN it is skipped/disabled — Cypress does not execute

#### Scenario: Files preserved

- GIVEN the batch diff
- WHEN reviewed
- THEN `cypress/` still exists in the tree (no deletions)

### Requirement: Playwright e2e money-flow specs

Playwright specs (`e2e/*.spec.ts`, Playwright already present) MUST cover the money and auth flows as the e2e backbone. Required flows:

1. **Purchase (single):** login → product view → terms gate → buy → success/insufficient-balance assertion.
2. **Recharge request → admin approve:** customer requests recharge (with phone) → admin sees it → approves → customer balance reflects increment.
3. **OTP verification:** request OTP → verify correct code → success; wrong code path asserted.
4. **Profile-completion (Google first login):** Google user missing phone → modal shown → cannot dismiss while gated → completes phone → recharge proceeds (as far as the test environment allows; Google sign-in may be stubbed/faked per environment).

Specs MUST run against deployed staging only when the user explicitly enables them; they MUST NOT require a local build from this change; default local/CI green = unit + integration suites.

#### Scenario: Recharge+approve flow spec exists and is green (when run)

- GIVEN the Playwright suite
- WHEN the recharge flow spec runs against enabled staging
- THEN it passes end-to-end: request created, approved, balance updated

#### Scenario: Specs do not force runs in default CI

- GIVEN default test execution
- WHEN unit/integration suites run
- THEN Playwright staging-dependent specs are not required for the default green gate (opt-in)
