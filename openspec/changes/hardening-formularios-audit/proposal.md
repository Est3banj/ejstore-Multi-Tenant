# Proposal: hardening-formularios-audit

> Phase: sdd-propose · Project: ejstore-Multi-Tenant · Date: 2026-10-29
> Persistence: openspec (Engram `mem_save` NOT available in this session — no mem_* tools loaded)
> Inputs: `openspec/changes/hardening-formularios-audit/explore.md` (27 forms, M1–M10, B1–B17, 3 rules hunks, route map)

## Intent

The formularios audit (sdd-explore) found **10 form-level mismatches (M1–M10)** and **17 code-level bugs (B1–B17, incl. 2 CRITICAL)** across 27 forms in admin, reseller, and customer panels. Google users hit hard blocks on money ops (missing `phone`), client-side validation is the only gate on several money paths (balance forgery, negative recharge amounts, NaN service prices), and multiple server handlers lack ownership/tenant authorization (IDOR on `extraerCodigo`, unauthenticated `createSuperadminBootstrap` privilege escalation). CI is fully red (eslint 2077 problems) and `cd.yml` would **auto-deploy on push to main** mid-Gate-E.

This change hardens forms + validation + security across ALL panels, with zero redesigns and **zero deploys** (Gate E constraint).

## Scope

### In Scope

1. **Three-layer form strategy** (architectural spine, see Approach) applied to every audited form:
   - **Layer 1 — Profile-completion modal:** first-login gating for Google users missing required fields; must ALSO bootstrap `users/{uid}` client-side (explore §2.5 — deployed rules deny `customers update` for users without that doc).
   - **Layer 2 — Self-sufficient forms:** every required field visible, prefilled-but-editable, never silent profile sourcing; client validation parity with server; server error detail surfaced (Spanish).
   - **Layer 3 — Server-side validation:** all money/handler paths validate required fields, types, ranges, ownership, tenant, and role — clear Spanish errors.
2. **Security fixes (server-first, all file-level, NO deploys):**
   - B1 `createSuperadminBootstrap` privilege escalation — verify `scripts/` (set-superadmin.js etc.) for legit callers first, then guard (require superadmin caller) or remove route.
   - B2 balance forgery — **two parts:** (a) `firestore.rules` hybrid alignment staged FILE-ONLY (deploy stays gated to cutover), (b) `purchaseService.js` stops trusting client-supplied `customers.balance` — server-authoritative read/charge (safe even before rules deploy). Verify consumption at `purchaseService.js:62,95` before fixing.
   - B4 `extraerCodigo` IDOR (ownership + tenant check), B5 `checkRechargePayment` ownership, B6 recharge amount min/max/integer + `action` enum, B7 `processSpin` cross-tenant guard.
   - Plus every other B-series fixable in code: B8 (ticket tenant scoping + mass-assignment + 404), B9 (non-merge `set()`), B12 (`getUserRole` arbitrary-uid disclosure), B13 (dead UI), B14 (NaN price), B15 (error surfacing + balance fallback consistency), B16 (CSPRNG tokens), B17 (`checkEmailStatus` tenant scope).
3. **Approved fold-ins:** bug A (RechargeModal phone input + server fallback to `customers/{uid}.phone`) and rules **hybrid** alignment: LOCAL guarded helpers (Hunk 1) + LOCAL `get(services)` tenant resolution (Hunk 3) + DEPLOYED anonymous-`available` read clause (Hunk 2). **File only — NO rules deploy.**
4. **Scope coverage:** ALL panels — customer, reseller, admin (F1–F27). Bugfixes + validation + security only.
5. **CI/tooling:** fix root + `functions/` eslint configs (`env: node`, config-only, no code rewrites); **QUARANTINE `cd.yml`** (disable push-to-main deploy during Gate E and beyond until consciously re-enabled); **freeze Cypress** (stale: 95 testids referenced, ~0 exist — mark `test:e2e` skipped); **propose Playwright e2e** for money flows (recharge, purchase) as verification backbone.
6. **Tests:** new unit tests for every server guard added; Playwright money-flow specs; existing suites stay green.

### Out of Scope

- **NO redesigns anywhere** — visual/UX changes limited to adding missing required inputs and surfacing existing server errors.
- **NO deploys** of hosting, API (Vercel), functions, or firestore rules — server fixes ship as code; deploy batched with the cutover gate decision.
- **NO changes to paused `compra-diamantes-freefire`** — all edits additive to shared surfaces (`AuthModal`, `otp`, `authStore`).
- No local builds (repo rule); no commits (working tree left for user review; test suites green).
- B10 dormant-feature wiring (idempotencyKey FE, unused rate-limiter configs, dead client helpers) — documented only, deferred as follow-up candidates.
- B11 full authz-source unification (claims vs `users/{uid}` doc) — only the B8 ticket-handler part is fixed; system-wide unification deferred.
- CORS/`ALLOWED_ORIGINS` verification (needs Vercel env access) and public `tenants/{id}` field review (`brebKey` etc.) — deferred to cutover security pass.
- Follow-up: customer "edit profile" UI in `PerfilTab` (modal is the sole correction surface for this change).

## Approach

**Three-layer pattern as the architectural spine, server-first validation:**

```
Layer 1 (entry)      Profile-completion modal on first Google login;
                     bootstraps users/{uid} FIRST (deployed-rules poison fix),
                     then writes customers/{uid} profile — gates money ops
                     when required fields are missing.
Layer 2 (form)       Every form self-sufficient: required fields VISIBLE,
                     prefilled-but-editable (never silent profile sourcing),
                     client validation parity with server, server error
                     detail surfaced in Spanish.
Layer 3 (server)     ALL money/handler paths validate: required + type +
                     range + enum + ownership + tenant + role. Clear Spanish
                     error codes. Server is the final authority — no form
                     passes without required data, client AND server.
```

- **Server-first:** fix server guards FIRST (batch 1) so validation exists even if a form is bypassed; then make forms match (batches 2–3). Client validation is UX, never the security boundary.
- **B2 split:** rules file staged (not deployed) + server-side balance authority in `purchaseService` → balance forgery is neutralized at the money path immediately; the rules deploy only closes the raw Firestore write hole (cutover gate).
- **B1 verify-then-fix:** grep `scripts/` + ops docs for `createSuperadminBootstrap` callers before guarding/removing — default if no caller found: require existing-superadmin caller (fail-closed).
- **Rules hybrid (file only):** guarded helpers + `get(services)` resolution + keep deployed anonymous-`available` branch so a future deploy does not kill landing stock.
- **CI minimal repair:** eslint config-only (`env: node`, narrow ignorePatterns) — no 2000-error code rewrite; `cd.yml` quarantined by workflow edit; Cypress frozen, Playwright invested.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `functions/tenants.js` | Modified | B1: guard/remove `createSuperadminBootstrap` |
| `functions/services/purchaseService.js` | Modified | B2: server-authoritative balance (stop trusting client) |
| `functions/services/email-imap.js` | Modified | B4 IDOR ownership/tenant; B17 tenant scope |
| `functions/services/recharges.js` | Modified | B3 server phone fallback; B5 ownership; B6 amount/enum validation |
| `functions/services/roulette.js` | Modified | B7 cross-tenant spin guard |
| `functions/services/accounts.js` | Modified | B8 ticket tenant scoping + mass-assign + 404 |
| `functions/services/auth.js` | Modified | B12 `getUserRole` self-or-superadmin only |
| `functions/notificationTriggers.js` | Modified | B9 merge `set()` |
| `functions/services/admin.js` | Modified | B14-adjacent: amount strict parsing (F15) |
| `firestore.rules` | Modified (FILE ONLY, no deploy) | Hunk 1+3 local, Hunk 2 deployed-anonymous hybrid |
| `src/components/RechargeModal.tsx` | Modified | Bug A: phone input (prefilled-editable); B15 surface server detail |
| `src/components/modals/ProfileCompletionModal.tsx` | **New** | Layer 1: first-login completion + `users/{uid}` bootstrap |
| `src/store/authStore.ts`, `src/services/auth.ts` | Modified | Layer 1 trigger + `users/{uid}` creation at Google first login; B9/B15 bootstrap consistency |
| `src/pages/admin/Services.jsx` | Modified | F12/B14: required name/price client gate |
| `src/pages/admin/AdminResellers.tsx` | Modified | F16/B8-adjacent: password strength + commissionPercent 0–100 |
| `src/pages/admin/EmailConfig.tsx` | Modified | F21/B13: save gating parity with server |
| `src/pages/admin/Tenants.tsx` | Modified | B13: disable dead delete action |
| `src/components/customer/Reportar.tsx`, `reseller/ResellerReportar.tsx` | Modified | F7: client parity only (server layer = callable follow-up, see risks) |
| `.eslintrc.cjs` (root), `functions/.eslintrc.js` | Modified | `env: node` config fix |
| `.github/workflows/cd.yml` | Modified (quarantined) | Disable push-to-main deploy until post-Gate-E re-enable |
| `cypress/`, `package.json` | Modified (frozen) | `test:e2e` skipped; Playwright specs added |
| `e2e/*.spec.ts` (Playwright) | **New** | Money flows: recharge request→poll, purchase single |

**Note on F7 (tickets):** true server validation requires either a callable route or rules-side checks. Default: this change adds client parity + rate-limit hook where code-level; a `createTicket` callable is listed as a follow-up (rules deploy gated). Disposition recorded in B-table.

## Workstreams / Task Preview (batched)

> Order is strict: security-critical first → forms+modal → validation sweep → tooling/CI → tests.

| Batch | Name | Contents | Depends on |
|-------|------|----------|------------|
| **1** | **Security-critical server guards** | B1 (verify scripts → guard), B2-server (purchaseService balance authority — verify :62 consumption first), B4, B5, B6, B7, B8, B12, B17, B9; rules hybrid FILE-ONLY edit; B14 server-side price check | — |
| **2** | **Form fixes + profile modal** | Bug A (RechargeModal phone input + server fallback), Layer-1 modal + `users/{uid}` bootstrap, money-op gating, B15 error surfacing, F12/F16/F21/F26 client gates, F7 client parity | Batch 1 (server contracts known) |
| **3** | **Validation sweep (all panels)** | Remaining M-series: F4 amount client min/max/integer parity, F15 strict parse, F18 action enum client, F20 title required, F24 config validation, F10 token CSPRNG (B16), admin+reseller+customer parity pass — NO redesigns | Batch 2 |
| **4** | **Tooling / CI** | eslint root+functions `env: node` config fix; `cd.yml` quarantine; Cypress freeze (`test:e2e` skip) | independent (can parallel 1–3) |
| **5** | **Tests** | Unit tests for every Batch-1 guard; Playwright money-flow specs (recharge, purchase); run full suites → green | Batches 1–4 |

Each batch = reviewable unit, leaves tree green, no commits (user decides).

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| **B2 residual: rules staged NOT deployed** — raw `customers` balance self-write hole stays open until cutover rules deploy | High (known, accepted) | Server purchase/spin charge made server-authoritative in Batch 1 → money path safe now; rules deploy explicitly tracked as cutover gate item; proposal states residual risk plainly |
| **Gate E: no deploys** — server fixes invisible in prod until cutover deploy batch | High (policy) | All changes file-level; no `firebase deploy`, no Vercel push, no rules upload; deploy plan deferred to cutover checklist |
| **`cd.yml` auto-deploys on push to main** — could deploy mid-gate | Med | Batch 4 quarantines workflow (disable `deploy-staging` job / push-to-main trigger) BEFORE any merge; re-enable consciously post-Gate-E |
| **B1 guard breaks legit bootstrap** — ops scripts may call `createSuperadminBootstrap` | Low | Verify `scripts/` + history FIRST; guard = require existing superadmin (keeps path working for superadmin-only flows) rather than blind removal |
| **Profile-modal writes denied under DEPLOYED rules** (no `users/{uid}` → rule error → deny) | Med | Bootstrap `users/{uid}` client-side FIRST, then profile write — both in Layer 1, order enforced; rules deploy not required for this path |
| **eslint config fix reopens lint debt** (2077 problems may surface as real) | Med | Config-only change (env/ignorePatterns), NOT code fixes; lint gate may still fail on pre-existing issues → treat as known-red baseline, track separately; `--max-warnings 0` untouched |
| **Disturb paused `compra-diamantes-freefire`** (shared `AuthModal`/`otp`/`authStore`) | Med | Additive-only edits; no behavior change to OTP/registration flows; review diff for that change's surfaces |
| **F7 ticket spam** not fully closed (no callable this change) | Med | Client parity + document follow-up callable; rate-limiter config exists but unwired (B10) — candidate wiring flagged, not silently skipped |
| **Playwright against live staging** flakiness / env creds | Med | Specs run against deployed staging only when user enables; local = unit/integration green; no builds from this change |
| **No commits → long-lived dirty tree** | Low | Batches kept small and green; user commits per batch if/when asked |

## Rollback Plan

All changes are file-level with **zero deploys** → rollback = `git revert` / restore files:

1. Any batch: revert the batch's commits (once user commits) or `git checkout -- <files>` while uncommitted.
2. `cd.yml` quarantine: re-enable the workflow file (it is itself the rollback of the quarantine).
3. Rules file: restore git-HEAD `firestore.rules` (deployed ruleset untouched — the file edit never went live).
4. B2 server-side balance authority: revert `purchaseService.js` — behavior returns to current (client-trusted) state; no data migration involved.
5. No Firestore schema/data changes anywhere in this change → no data rollback needed.

## Dependencies

- Explore phase artifact (`explore.md`) — done.
- Verification of `scripts/` callers for B1 (in-repo grep — available).
- Verification of `purchaseService.js:62,95` balance consumption (in-repo — available).
- **NOT required:** rules deploy, functions deploy, hosting deploy, Vercel env access (all gated to cutover).
- Cypress/Playwright: Playwright already present (`e2e/basic.spec.ts`); no new heavy deps expected.

## Acceptance Criteria

### Forms (every form in the F1–F27 matrix)

- [ ] Every required field is **validated client AND server** (where a server path exists) with **clear Spanish errors**; no form passes without required data at both layers.
- [ ] Google first login: profile-completion modal appears when required fields missing; `users/{uid}` bootstrapped before profile write; money ops (recharge) gated until `phone` present.
- [ ] Recharge (F4/bug A): phone input present, prefilled-but-editable; server accepts `customers/{uid}.phone` fallback; client surfaces server error detail (not generic toast).
- [ ] F12: service name/price required client+server — no NaN price reachable in money path.
- [ ] F16: reseller password strength + `commissionPercent` 0–100 validated both layers.
- [ ] F21/F22: client save-gating matches server requirements (no guaranteed-400 clicks).
- [ ] F7: client validation parity; server-layer gap documented as follow-up with disposition.
- [ ] Zero redesigns: diff contains no visual restyling beyond added inputs/gating.

### Money endpoints (server)

- [ ] `processPurchase` / `processBulkPurchase`: reject unauthed, wrong-tenant, **forged balance** (server-authoritative), missing serviceId/tenantId — Spanish errors.
- [ ] `createRechargeRequest`: reject negative/zero/NaN/non-integer/over-max amounts, missing phone/name (with fallback), unauthed — Spanish errors.
- [ ] `checkRechargePayment`: rejects non-owner (B5) — no PII leak, no cross-user IMAP trigger.
- [ ] `extraerCodigo`: rejects non-owner/non-tenant (B4) — no code/email-body leak.
- [ ] `processSpin`: rejects cross-tenant `tenantId` (B7).
- [ ] `createSuperadminBootstrap`: cannot escalate arbitrary uid (B1) — verified against ops scripts.
- [ ] `getUserRole`: cannot enumerate arbitrary uid (B12).
- [ ] Ticket admin handlers: tenant-scoped, no mass-assignment, 404 not 500 (B8).
- [ ] `checkEmailStatus`: tenant-scoped (B17).

### Audit bug disposition (B1–B17)

| # | Sev | Disposition | Batch |
|---|-----|-------------|-------|
| B1 | CRITICAL | **Fixed** — verify scripts → guard (require superadmin) or remove route | 1 |
| B2 | CRITICAL | **Split:** server purchase balance authority **Fixed** (code); rules self-write guard **Staged file-only** (deploy gated) — residual risk documented | 1 |
| B3 (bug A) | CRITICAL | **Fixed** — RechargeModal phone input + server fallback + error surfacing | 2 |
| B4 | HIGH | **Fixed** — `extraerCodigo` ownership+tenant check | 1 |
| B5 | HIGH | **Fixed** — `checkRechargePayment` ownership check | 1 |
| B6 | HIGH | **Fixed** — amount min/max/integer + `action` enum | 1 |
| B7 | MED | **Fixed** — `processSpin` tenant match vs `customer.tenantId` | 1 |
| B8 | MED | **Fixed** — tenant scoping + claims alignment + mass-assign removal + 404 | 1 |
| B9 | LOW | **Fixed** — merge `set()`; Google path covered by `users/{uid}` bootstrap | 1–2 |
| B10 | LOW | **Deferred (documented)** — dormant features unwired; candidates listed for follow-up (idempotencyKey FE, rate-limiter wiring) | — |
| B11 | LOW | **Partial** — B8 handlers aligned to claims; system-wide unification deferred | 1 |
| B12 | LOW | **Fixed** — `getUserRole` self-or-superadmin only | 1 |
| B13 | LOW | **Fixed (client)** — dead Tenants delete disabled; EmailConfig save gating | 2 |
| B14 | MED | **Fixed** — required name/price client+server | 1 (server) + 2 (client) |
| B15 | LOW | **Fixed** — server detail surfaced; balance fallback consistency | 2 |
| B16 | LOW | **Fixed** — CSPRNG token generation (client, additive) | 3 |
| B17 | LOW | **Fixed** — `checkEmailStatus` tenant scope | 1 |

### Process / constraints

- [ ] **No deploys** of hosting/API/functions/rules (Gate E respected; verified: no deploy commands run, `cd.yml` quarantined).
- [ ] Paused `compra-diamantes-freefire` untouched (diff review of shared surfaces).
- [ ] eslint configs fixed (config-only); Cypress frozen (`test:e2e` skipped); Playwright money-flow specs proposed/added.
- [ ] Test suites green (unit + integration; existing e2e untouched); no local builds.
- [ ] Working tree left uncommitted for user review.

## Open Questions

**None.** All exploration open questions (Q1 scope, Q2 Cypress/CI, Q3 security depth) were resolved by authoritative user decisions folded into Scope above.

Defaults applied to residual micro-decisions (recorded, not blocking):

- **B10:** deferred/documented — no dormant-feature wiring this change (idempotencyKey FE wiring flagged as follow-up).
- **B11:** partial (B8 only) — full authz unification deferred.
- **F7 server callable:** follow-up — client parity + disposition table this change.
- **`tenants/{id}` public fields (`brebKey` etc.):** deferred to cutover security pass (rules-adjacent, deploy-gated).
