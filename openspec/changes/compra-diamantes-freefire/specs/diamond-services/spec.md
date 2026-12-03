# Domain: diamond-services

## Purpose

Admin creation/edition of Free Fire diamond services (`serviceType: 'diamond'`), their visibility in the tenant's main catalog, and their hard exclusion from the distributor (reseller) wholesale channel. Companion to `diamond-orders` (purchase lifecycle) and `auth-verification` (verified-email gate).

## Requirements

### Requirement: Admin diamond service CRUD

The admin MUST be able to create and edit a diamond service with: `name`, `price` (COP, positive), `description`, `terms` (terms & conditions), plus optional `category` and `image`. The service MUST be persisted in the top-level `services` collection with `serviceType: 'diamond'` and the admin's `tenantId`.

A diamond service MUST NOT contain `durationDays` or `pricing[]` (neither the form exposes them nor the callable/persistence writes them). The `serviceType` field MUST default to `'subscription'` for services created by any client that does not send it.

Validation rules (client AND server):
- `name`: required, non-empty after trim.
- `price`: required, finite number > 0, currency COP.
- `terms`: required, non-empty (diamond purchases are one-off digital goods — T&C are mandatory).
- `serviceType`, when present, MUST be one of `'diamond' | 'subscription'`.

#### Scenario: Create a diamond service

- GIVEN an authenticated admin of tenant `t1` in `/admin/services`
- WHEN they submit a diamond service with name, price 15000 COP, description and terms, with no duration field present
- THEN a document exists in `services` with `serviceType: 'diamond'`, `tenantId: 't1'`, `price: 15000`, the provided `terms`, and no `durationDays` or `pricing[]` fields
- AND the service appears in the tenant's main services section of the home page alongside the other active services

#### Scenario: Validation rejects invalid diamond service

- GIVEN the admin submits the diamond service form with an empty name, a price of `0`, and empty terms
- WHEN validation runs
- THEN the submission is rejected with field-level errors for each violation
- AND no document is written to `services`

#### Scenario: Edit keeps type and does not reintroduce duration fields

- GIVEN an existing service with `serviceType: 'diamond'`
- WHEN the admin edits its price and description
- THEN the saved document still has `serviceType: 'diamond'`
- AND no `durationDays` or `pricing[]` values are written even if a stale cached client sends them

#### Scenario: Legacy service without serviceType is treated as subscription

- GIVEN a service document created before this change with no `serviceType` field
- WHEN it is read by the client or by `processPurchase`
- THEN it behaves as `serviceType: 'subscription'` (default) and is unaffected by this change

### Requirement: Multi-tenant isolation of diamond services

Diamond services MUST be scoped to their tenant: creation binds the admin's `tenantId`, and reads by a customer MUST only return diamond services of the tenant resolved from their URL/session context.

#### Scenario: Two tenants do not share diamond services

- GIVEN tenants `t1` and `t2` each have an active diamond service
- WHEN a customer of `t2` loads the home catalog
- THEN only `t2`'s diamond service is listed
- AND an admin of `t1` cannot edit `t2`'s diamond service (server-side tenant check rejects it)

### Requirement: Distributor exclusion (server-side)

Diamond services MUST be excluded from the wholesale channel **server-side**, not merely hidden in the UI:

1. The service queries that feed the reseller catalog (`getServices` and anything `CatalogoMayorista`/`ResellerDashboard` consume) MUST NOT return documents with `serviceType: 'diamond'`.
2. `processBulkPurchase` MUST reject any `serviceId` whose service (or default) `serviceType` is `'diamond'` with `failed-precondition`, without deducting any balance.

#### Scenario: Reseller catalog does not list diamond services

- GIVEN tenant `t1` has one diamond service and three subscription services
- WHEN a reseller of `t1` fetches the wholesale catalog
- THEN the response contains exactly the three subscription services
- AND the diamond service is absent (filtered in the query, not just in the UI)

#### Scenario: Bulk purchase of a diamond service is rejected

- GIVEN a reseller knows the `serviceId` of a diamond service of their tenant
- WHEN they invoke `processBulkPurchase` directly with that `serviceId`
- THEN the call fails with `failed-precondition`
- AND no balance is deducted and no purchase records are created

#### Scenario: Regular purchase flow refuses diamond services

- GIVEN a diamond service document
- WHEN `processPurchase` is invoked with its `serviceId` (stale client, bypass attempt)
- THEN the call fails (diamond orders are only purchasable through `createDiamondOrder`)
