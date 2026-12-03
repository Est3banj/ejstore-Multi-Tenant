# Trigger Replacements Specification

## Purpose

The 4 Firebase triggers (1 Auth onCreate, 3 Firestore onCreate/onUpdate) are replaced by post-write endpoints invoked by the client (or folded into the callable). Each replacement must define contract, caller, idempotency (no duplicate Telegram/email), content parity with the original trigger, and the reconciliation story when the endpoint call never happens.

**Global rule:** none of the 4 triggers drives a critical state transition — they produce placeholder docs or notifications. A missed endpoint call may lose a notification/doc; it MUST NOT corrupt state, and there is NO automatic reconciliation (no cron/polling) on Hobby — this accepted trade-off is part of the contract.

## Requirements

### Requirement: T1 — onUsuarioCreado replaces Auth trigger onUserCreated

`POST /api/onUsuarioCreado` (auth: L, bearer) MUST upsert `users/{uid}` with `{email, tenantId: null, role: null}` using the **server-verified** `context.auth.uid` and email from the verified token — never trusting a client-supplied uid. The client calls it fire-and-forget immediately after `createUserWithEmailAndPassword` in `register()`. The upsert MUST be idempotent (safe to repeat).

#### Scenario: Registration creates the placeholder doc

- GIVEN a new user completes `register()` (Auth user + `customers/{uid}` doc written by the client)
- WHEN the client fires `POST /api/onUsuarioCreado` with the fresh ID token
- THEN `users/{uid}` exists with the same fields the original Auth trigger wrote
- AND calling the endpoint twice yields the same single doc (no error, no duplicate)

#### Scenario: Missed call — accepted degradation, no hidden retry

- GIVEN the tab crashes between `createUserWithEmailAndPassword` and the endpoint call
- WHEN no endpoint call arrives
- THEN `users/{uid}` is missing
- AND no server flow breaks: `getUserRole` (reads custom claims), security rules, and login all still work
- AND there is no background job that later creates the doc (documented, deliberate)

### Requirement: T2 — notification folded into createRechargeRequest + onNuevaRecarga endpoint for the direct-write path

The original trigger notified Telegram admin ("Nueva Recarga Solicitada", customer → tenant lookup) for ANY `recharges/{id}` create. Two paths exist and BOTH MUST notify exactly once:

1. **Callable path:** `createRechargeRequest` MUST send the Telegram notification itself, tied to the recharge doc it just created.
2. **Direct-write path:** after `addDoc(collection(db,'recharges'))` in `firestore.ts`, the client MUST call `POST /api/onNuevaRecarga` (auth: L) with `{rechargeId}`; the server re-reads `recharges/{rechargeId}` (source of truth, not client payload) and sends the same notification.

Idempotency: the notification MUST be at-most-once per `rechargeId` (a `notifiedAt`-style flag on the recharge doc checked-and-set before sending, covering double endpoint calls).

#### Scenario: Direct-write path notifies with original content

- GIVEN the client creates a recharge doc directly (rules allow `create: auth`)
- WHEN it then calls `POST /api/onNuevaRecarga` with the new `rechargeId`
- THEN the admin receives the same Telegram message (title, customer name, amount, tenant routing) the original trigger produced

#### Scenario: Callable path notifies once

- GIVEN a user creates a recharge through `createRechargeRequest`
- WHEN the callable completes
- THEN one Telegram notification exists for that recharge, and the callable's response shape is unchanged (no new required fields for the client)

#### Scenario: Double invocation does not duplicate

- GIVEN a recharge doc already notified (`notifiedAt` set)
- WHEN `onNuevaRecarga` is called again with the same `rechargeId`
- THEN the response is a successful no-op and no second Telegram message is sent

#### Scenario: Missed endpoint call

- GIVEN the direct-write path dies after `addDoc` and before the endpoint call
- WHEN no call arrives
- THEN the recharge doc exists and the whole approve/reject flow works; only the admin notification is lost — no cron reconciles it (accepted; manual admin review of pending recharges covers it)

### Requirement: T3 — onTicketCreated replaces Firestore trigger on tickets create

`POST /api/onTicketCreated` (auth: L) MUST accept `{ticketId}`, re-read `tickets/{ticketId}` server-side, and send the original "Nuevo Reporte" Telegram admin notification with the same content/recipient resolution as the trigger. The client calls it fire-and-forget after `addDoc(collection(db,'tickets'))` in `marketplace.ts`. Idempotency: at-most-once per ticket via a `notifiedAt`-style flag checked-and-set on the ticket doc.

#### Scenario: Ticket creation notifies once

- GIVEN a customer submits a ticket (client `addDoc` succeeds)
- WHEN the client calls `POST /api/onTicketCreated` with the ticket id
- THEN the admin receives the same Telegram content as the original trigger
- AND a repeat call for the same ticket sends nothing more

#### Scenario: Server re-reads, does not trust the payload

- GIVEN a caller sends `{ticketId}` of a ticket that does not exist (or belongs to another tenant context)
- WHEN the endpoint runs
- THEN no notification is sent for a non-existent ticket (not-found / silent no-op per handler parity)
- AND arbitrary client-supplied text is never echoed into the notification (content comes from the Firestore doc)

#### Scenario: Missed call — accepted

- GIVEN the tab closes between `addDoc` and the endpoint call
- WHEN no call arrives
- THEN the ticket exists and is fully visible/handlable in the admin panel; only the "new ticket" Telegram ping is lost (accepted; no polling catch-up)

### Requirement: T4 — onTicketUpdated replaces Firestore trigger on ticket status change

`POST /api/onTicketUpdated` (auth: L) MUST accept `{ticketId}`, re-read the ticket, verify it is in `resolved` status (parity guard for the original `open → resolved` transition), then send ALL original side effects: Telegram to the reseller (when the ticket has a reseller), Telegram to admin, and the response email to the user (`buildTicketResponseEmail`). The client calls it after the admin "marcar resuelto" `updateDoc` in `marketplace.ts`. Idempotency: at-most-once per ticket (`notifiedAt` checked-and-set BEFORE sending, so retries and double-clicks cannot duplicate telegram or email).

#### Scenario: Resolve action fires telegram + email with original content

- GIVEN an open ticket with a reseller and a customer email
- WHEN the admin marks it resolved and the client calls `POST /api/onTicketUpdated` with `{ticketId}`
- THEN the reseller Telegram, admin Telegram, and user email are sent with the same templates and recipients as the original trigger

#### Scenario: Double-click / retry sends nothing twice

- GIVEN the endpoint was already invoked successfully for ticket T (flag set)
- WHEN the client (or a retried request) invokes it again for T
- THEN the response is a successful no-op
- AND zero additional Telegram messages and zero additional emails are sent

#### Scenario: Non-resolved ticket does not trigger

- GIVEN a ticket still in `open` status
- WHEN `onTicketUpdated` is invoked for it
- THEN no notification/email is sent (server-side status guard preserves the original transition condition)

#### Scenario: Missed call — accepted, manual recovery documented

- GIVEN the client crashes after `updateDoc` and before the endpoint call
- WHEN no call arrives
- THEN the ticket is `resolved` in the UI; the user email and telegram pings are lost — recovery is manual (admin re-sends or contacts the user), no background reconciliation exists (accepted)

### Requirement: Notification content parity across all four replacements

Every replacement notification MUST reuse the original templates and recipient-resolution logic (customer/tenant lookup, reseller routing, `buildTicketResponseEmail`). This change MUST NOT alter message text, language, recipients, or channel selection.

#### Scenario: Golden-content comparison

- GIVEN captured outputs of the original triggers (from code/templates) for T1 doc shape, T2/T3/T4 Telegram messages, T4 email
- WHEN each replacement endpoint runs with equivalent inputs
- THEN produced doc fields/messages/emails deep-equal the originals (modulo timestamps/ids)
