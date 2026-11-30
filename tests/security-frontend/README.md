# Local frontend security contracts

Run from the repository root (no build, emulator or remote CONTRACT required):

```sh
npm test --prefix tests/security-frontend
npm test --prefix tests/security-frontend -- --project contracts
node tests/security-rules/manual-validation.mjs frontend
node tests/security-frontend/check-contracts.mjs
```

The default command runs both Vitest projects in one report:

| Project | Cases | Boundary |
| --- | ---: | --- |
| `focused` | 172 | Existing focused component/service tests, with their internal mocks |
| `contracts` | 43 | Real production imports; only Firebase SDK and HTTP are replaced |

The projects have separate setup files so the internal mocks in `setup.ts`
cannot silently replace the real auth, Firebase service or recharge modal in
`contracts.test.tsx`. `sdk-boundary.ts` also models listener disposal and queued
customer snapshots. The test command retains the loopback-only network guard;
contract Firebase/analytics configuration and all credentials are synthetic.

## Unified-auth reconciliation

There is one Firebase app/session. Old dual-login assertions are replaced by
sequential client/reseller/admin transitions. Each private request uses the
current SDK identity, waits for persisted auth, rejects missing/empty/failed
tokens, and rejects identity changes during token resolution, HTTP or body
parsing (including a new identity object with the same UID). Panel callables
require signed panel claims; store role/tenant state cannot authorize them.
Marketplace calls that use the normal callable keep backend role authorization.
Public stock remains anonymous even when a privileged account is signed in.

Tenant guarantees cover exact HTTP tenant arguments, stale availability
responses, Firestore service ownership/filtering, and stale customer resolution
after transition to a different tenant's panel identity. These are frontend
contracts, not a replacement for backend authorization or Firestore rule tests.

The suite also retains real catalog/product purchase flows, private credential
recovery without account-collection reads, denial/retry behavior, Wompi secret
configuration without public Firestore writes, current-session payment/history
requests, resume without browser amounts, late quote invalidation, listener
teardown, and absolute/idempotent balance updates protected from stale refreshes.

Some scenarios overlap focused tests deliberately: those tests isolate UI edge
cases, while these contracts detect broken wiring between real services,
stores, components, SDK and HTTP. The manual frontend gate checks all 215 cases
and explicitly requires this contract file's 43 cases to execute once, without
skipped/todo cases. If coverage changes, update that gate only after verifying
the actual report.
