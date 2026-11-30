# Endpoint Parity Specification

## Purpose

Every callable (and the raw Telegram webhook) must exist on the Vercel API under a deterministic route with the same auth gate and the same response shape as the original Cloud Function — plus an explicit story for the one excluded callable.

## Requirements

### Requirement: Complete name → route registry for all 35 callables

The API MUST register exactly the following routes (`POST /api/{name}`), preserving each original auth class. Auth classes: **N** = no token, **L** = any valid ID token, **AD** = admin/superadmin, **SA** = superadmin claims, **RS** = reseller.

| # | Route `/api/...` | Auth |
|---|---|---|
| 1 | `getUserRole` | L |
| 2 | `getPublicAccount` | N |
| 3 | `createAccountWithProfiles` | AD |
| 4 | `updateTicketCredentials` | AD |
| 5 | `adminUpdateTicket` | AD |
| 6 | `loadCustomerBalance` | AD |
| 7 | `createReseller` | SA/AD |
| 8 | `adminDeleteResellerByEmail` | SA/AD |
| 9 | `loadResellerBalance` | AD |
| 10 | `extraerCodigo` | L |
| 11 | `saveEmailConfig` | AD |
| 12 | `getEmailConfig` | AD |
| 13 | `testEmailConnection` | AD |
| 14 | `checkEmailStatus` | AD |
| 15 | `getSmtpConfig` | AD |
| 16 | `saveSmtpConfig` | AD |
| 17 | `sendTestEmail` | AD |
| 18 | `sendOtpVerification` | L |
| 19 | `verifyOtpCode` | L |
| 20 | `processPurchase` | L |
| 21 | `processBulkPurchase` | RS |
| 22 | `createRechargeRequest` | L |
| 23 | `processRecharge` | AD |
| 24 | `checkRechargePayment` | L |
| 25 | `getRechargeHistory` | L |
| 26 | `notifyPrizeWon` | L |
| 27 | `processSpin` | L |
| 28 | `generateTelegramToken` | L (role check in handler) |
| 29 | `checkTelegramStatus` | L (role check in handler) |
| 30 | `sendTestTelegram` | L (role check in handler) |
| 31 | `createSuperadminBootstrap` | L |
| 32 | `setTenantClaims` | SA |
| 33 | `createTenant` | SA |
| 34 | `verifyTenantAccess` | L |

Auth enforcement MUST be parity-preserving: middleware rejects invalid/absent tokens with `unauthenticated`; role checks (admin/superadmin/reseller) MUST execute inside the ported handlers with the original messages.

#### Scenario: Registry completeness

- GIVEN the deployed API
- WHEN each of the 34 routes in the table is probed with a well-formed request
- THEN no route returns 404/501 "not implemented"
- AND an unregistered name (e.g. `POST /api/nonexistent`) returns 404 with `code: 'not-found'`

#### Scenario: Auth-class parity spot checks (critical paths)

- GIVEN tokens of four roles: anonymous, customer, admin, reseller
- WHEN they call `loadCustomerBalance` (AD), `createTenant` (SA), `processBulkPurchase` (RS), `getUserRole` (L)
- THEN anonymous → 401 `unauthenticated`; customer on AD/SA/RS endpoints → 403 `permission-denied` with the original message; admin on SA-only `createTenant` → 403; reseller on `processBulkPurchase` → 200 with a result
- AND each denial matches the code/message the original callable produced for the same role

#### Scenario: Response shape parity for representative callables

- GIVEN valid inputs for `getUserRole`, `processPurchase`, `sendOtpVerification`, `getRechargeHistory`
- WHEN each is called against `/api/{name}`
- THEN the `result` deep-equals the original callable's return: `getUserRole` → role/tenant claims object; `processPurchase` → `{purchaseId, ...}`; `sendOtpVerification` → `{success: true, cooldownSeconds: 60}`; `getRechargeHistory` → same array/object shape

### Requirement: Excluded callable — migrateCustomersTenantId

`migrateCustomersTenantId` MUST NOT be registered. Calls MUST fail explicitly (404 `not-found` or 501 `unimplemented` with a clear message), never return 200 or an empty result. Rationale: one-off migration already executed; the original is unreachable anyway (billing off), so porting a 300s batch job adds risk with zero callers.

#### Scenario: Excluded endpoint fails loudly

- GIVEN `migrateCustomersTenantId` is excluded from the registry
- WHEN `POST /api/migrateCustomersTenantId` is sent with a superadmin token
- THEN the response is an explicit error (404 or 501) with a message stating the operation is not available
- AND no Firestore batch write is attempted

#### Scenario: Console-only callables remain reachable

- GIVEN `sendTestTelegram`, `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess`, `getUserRole` (no frontend callers, but ported per proposal)
- WHEN invoked manually with appropriate credentials (curl/console)
- THEN each executes with original behavior — porting MUST NOT silently drop them

### Requirement: telegramWebhook raw-route parity

The webhook MUST be exposed as `POST /api/telegramWebhook` accepting raw Telegram update JSON (no callable envelope), validating the `x-telegram-bot-api-secret-token` header, applying replay protection on `update_id` (24h window), writing the same Firestore documents as the original (`tenants/{t}/secrets/telegram` and/or `resellers.telegramChatId`), and returning HTTP 200 promptly.

#### Scenario: Valid webhook update writes the same document

- GIVEN Telegram posts a `my_chat_member`/message update with a correct secret-token header and a never-seen `update_id`
- WHEN `POST /api/telegramWebhook` receives it
- THEN HTTP 200 is returned and the same Firestore fields the original trigger wrote are present (chat id linkage for the tenant/reseller)

#### Scenario: Wrong or missing secret is rejected

- GIVEN the webhook secret header is missing or does not match the configured secret
- WHEN the request arrives
- THEN the response is 401/403
- AND no Firestore write occurs

#### Scenario: Replay is ignored

- GIVEN an `update_id` already processed within the last 24 hours
- WHEN the same update is delivered again
- THEN the response is 200 (so Telegram stops retrying) but no duplicate Firestore write and no duplicate notification occurs
