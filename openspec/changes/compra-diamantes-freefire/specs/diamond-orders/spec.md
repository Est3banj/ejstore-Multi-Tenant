# Domain: diamond-orders

## Purpose

End-user purchase of diamond services: Free Fire player ID gate, atomic balance deduction with idempotency, pending order lifecycle (confirm/refund) with email + Telegram notifications, and customer-facing order history. Depends at runtime on `auth-verification` (the buyer must be authenticated with a verified email).

## Requirements

### Requirement: Free Fire player ID gate (client)

The purchase flow for a `serviceType: 'diamond'` service MUST require the customer to enter a Free Fire player ID (FF ID) before the purchase button becomes actionable. The FF ID MUST match the format `^\d{8,12}$` (8–12 digits, Free Fire UID range). The purchase confirm modal MUST NOT contain an email field — notifications go to the authenticated account's email.

The purchase button MUST be disabled while the FF ID is empty or fails format validation. The monthly-plan/duration selector MUST NOT be shown for diamond services.

#### Scenario: Purchase button blocked without FF ID

- GIVEN an authenticated, verified customer on a diamond service page
- WHEN the purchase confirm modal is open and the FF ID field is empty
- THEN the purchase button is disabled
- AND no callable is invoked

#### Scenario: Invalid FF ID rejected client-side

- GIVEN the modal is open
- WHEN the customer enters `123e5678` or `1234567` (7 digits) or `12345678901234` (14 digits)
- THEN format validation marks the field invalid with an explanatory message ("tu ID de jugador de Free Fire")
- AND the purchase button stays disabled

#### Scenario: No email input in the purchase modal

- GIVEN the diamond purchase confirm modal
- WHEN it renders
- THEN there is no email/contact input
- AND the only required purchase input besides the T&C checkbox is the FF ID

### Requirement: Server-side gate on `createDiamondOrder`

The `createDiamondOrder` callable MUST validate the FF ID itself: a missing, non-string, or non-matching (`^\d{8,12}$`) `freeFireId` MUST be rejected with `failed-precondition` before any transaction runs. Client-side validation is convenience only; the callable is authoritative (bypass-safe).

The callable MUST also reject when the target service does not exist, belongs to another tenant, is not `serviceType: 'diamond'`, or is inactive.

#### Scenario: Direct callable call without FF ID is rejected

- GIVEN an authenticated verified customer calling `createDiamondOrder` directly (no UI)
- WHEN the payload omits `freeFireId`
- THEN the call fails with `failed-precondition`
- AND no order document and no balance deduction are created

#### Scenario: Malformed FF ID rejected server-side

- GIVEN the payload contains `freeFireId: "abc12345"`
- WHEN the callable validates the format
- THEN the call fails with `failed-precondition`
- AND no side effects occur

#### Scenario: Non-diamond or foreign service rejected

- GIVEN a service of tenant `t2` (or a service with `serviceType: 'subscription'`)
- WHEN a customer of `t1` calls `createDiamondOrder` with that `serviceId`
- THEN the call fails with a precondition/permission error
- AND nothing is written

### Requirement: Atomic purchase transaction with idempotency

`createDiamondOrder` MUST perform, in a single Firestore transaction: read the service (price source of truth), read the customer, verify `balance >= price`, deduct the balance, create the order document with `status: 'pending'`, and record a negative `balanceTransactions` entry — or none of them at all.

The call MUST be wrapped in the existing Redis idempotency service with a **required** `idempotencyKey` generated per purchase attempt on the client: the same key MUST NEVER produce two deductions or two order documents. A missing idempotency key MUST be rejected.

Order document fields: `tenantId, customerId, customerEmail (account email from the ID token), serviceId, serviceName, price, freeFireId, status: 'pending', createdAt` (plus processing fields when transitioned). `rejectReason` MAY be stored on rejection.

#### Scenario: Successful purchase

- GIVEN a verified customer with balance 50000 COP viewing a 15000 COP diamond service, entering a valid FF ID and accepting the T&C
- WHEN they confirm the purchase
- THEN the balance becomes 35000 COP, an order exists with `status: 'pending'`, `price: 15000`, the entered FF ID and the account email
- AND a `balanceTransactions` entry of `-15000` exists for the customer
- AND the success response navigates/returns the new order id

#### Scenario: Insufficient balance aborts everything

- GIVEN a customer with balance 10000 COP and a 15000 COP service
- WHEN they call `createDiamondOrder`
- THEN the call fails with `failed-precondition` (insufficient balance)
- AND no order, no deduction and no transaction entry exist afterwards

#### Scenario: Double submit deducts exactly once

- GIVEN the client generates one `idempotencyKey` per purchase attempt
- WHEN the customer double-clicks and the same key is sent twice (or the request is retried after a timeout)
- THEN exactly one deduction and one order document result
- AND the second call returns the outcome of the first (no error, no second order)

#### Scenario: Missing idempotency key rejected

- GIVEN a callable invocation without `idempotencyKey`
- WHEN validation runs
- THEN the call fails
- AND no deduction occurs

#### Scenario: Concurrent price edit does not corrupt the charge

- GIVEN the order transaction reads price from the service document inside the transaction
- WHEN an admin edits the service price concurrently
- THEN the deduction uses the price as read inside the winning transaction
- AND service, balance and order writes commit atomically (no partial state)

### Requirement: Notifications on order creation

On successful creation the system MUST (best-effort, outside the transaction, aggregated so failures never fail the order):
1. Send a "pedido recibido (pendiente)" email to the **account email** (`context.auth.token.email`) using the tenant's SMTP with tenant branding.
2. Send a Telegram notification about the new pending order to the **tenant admin's** chat (`tenants/{tenantId}/secrets/telegram.adminChatId`).

Every send outcome (success/failure) MUST be logged. Resellers MUST NOT be notified.

#### Scenario: Creation notifications dispatched

- GIVEN an order was just created for tenant `t1`
- WHEN post-transaction side effects run
- THEN an email with the tenant's branding is sent to the buyer's account email
- AND a Telegram message is sent to `t1`'s admin chat
- AND neither `t2`'s admin chat nor any reseller chat receives anything

#### Scenario: SMTP failure does not fail the purchase

- GIVEN the tenant SMTP is misconfigured
- WHEN the creation email send fails
- THEN the order creation still succeeds with `status: 'pending'`
- AND the failure is logged (never silently swallowed without a log entry)

### Requirement: Order lifecycle (pending → completed | rejected)

Orders MUST transition only `pending → completed` or `pending → rejected` via the `processDiamondOrder` callable, callable-authorized to admins/superadmins **of the order's tenant**. Both the status transition and, for rejection, the refund MUST occur inside a transaction guarded by `status == 'pending'`; terminal states are immutable.

- **completed**: sets `status: 'completed'`, `processedAt`, `processedBy`; sends a confirmation email to the account email.
- **rejected**: sets `status: 'rejected'`, `processedAt`, `processedBy`, optional `reason`; **automatically refunds** `+price` to the customer's balance exactly once (same transaction, same `pending` guard); sends a rejection/refund email to the account email.

A second processing call on an already-processed order MUST fail with `failed-precondition` and MUST NOT modify the balance.

#### Scenario: Admin confirms a pending order

- GIVEN a pending diamond order of tenant `t1`
- WHEN the `t1` admin clicks Confirm
- THEN the order becomes `completed` with `processedAt`/`processedBy`
- AND a confirmation email is sent to the buyer's account email

#### Scenario: Admin rejects → automatic refund, exactly once

- GIVEN a pending order with `price: 15000` and a buyer balance of 35000
- WHEN the tenant admin rejects the order
- THEN the order becomes `rejected` and the buyer balance becomes 50000
- AND a rejection email mentioning the refund is sent to the account email

#### Scenario: Double-confirm is a no-op failure

- GIVEN an order already `completed`
- WHEN a second Confirm call arrives (double click or concurrent admin)
- THEN the call fails with `failed-precondition`
- AND the order stays `completed` with its original `processedAt`

#### Scenario: Reject-after-confirm and confirm-after-reject are blocked

- GIVEN an order in terminal state `rejected`
- WHEN an admin calls process with `completed`
- THEN the call fails with `failed-precondition`
- AND the balance is unchanged (no second refund, no reversal)

#### Scenario: Cross-tenant processing denied

- GIVEN an order of tenant `t1`
- WHEN an admin of `t2` calls `processDiamondOrder` on it
- THEN the call is denied
- AND the order status is unchanged

#### Scenario: Unverified user cannot create an order (server-side)

- GIVEN an authenticated customer whose ID token has `email_verified !== true` and role not in {admin, reseller, superadmin}
- WHEN they call `createDiamondOrder`
- THEN the call fails with `failed-precondition` ("Email no verificado")
- AND no order or deduction is created

### Requirement: Customer order history

The customer-facing history (MisServicios/Movimientos) MUST list the customer's diamond orders with human-readable statuses — **Pendiente / Completado / Rechazado** — in their own rows. Diamond orders MUST NOT be rendered through the credential/profile row builder (no broken empty rows, no raw `pending` status text, no assumption of `accountId`/`credential`/`profiles`). Only the owner and tenant admins can read a given order (Firestore rules).

#### Scenario: Pending order appears correctly in history

- GIVEN a customer with one pending diamond order
- WHEN they open their services/movements history
- THEN the order appears as a row with label "Pendiente", the service name, price and date
- AND no credential fields are rendered for it

#### Scenario: Completed and rejected orders show their states

- GIVEN the customer has one completed and one rejected order
- WHEN they open the history
- THEN the rows read "Completado" and "Rechazado" respectively (never raw enum values)

#### Scenario: Other customers cannot read the order

- GIVEN customer `u1`'s diamond order
- WHEN customer `u2` tries to read it directly from Firestore
- THEN the read is denied by rules
