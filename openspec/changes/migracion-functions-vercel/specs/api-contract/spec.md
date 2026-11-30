# API Contract Specification

## Purpose

Wire-protocol compatibility between the new Vercel Express API (`/api/*`) and the original Firebase HTTPS callables: identical request/response envelope, HttpsError → HTTP error mapping both consumers (our frontend adapter and the vanilla Firebase SDK) understand, and Bearer-token auth producing the same `context.auth` the handlers already expect.

## Requirements

### Requirement: Callable envelope parity

The API MUST expose each registered function at `POST /api/{fnName}`, accept the Firebase callable wire body (`{"data": ...}`), and respond with HTTP 200 and body `{"result": <handler return value>}` on success. The `result` payload MUST be field-for-field identical to the `{data}` payload the original `httpsCallable` call returned for the same inputs.

#### Scenario: A request that worked against cloudfunctions.net works against the Vercel URL

- GIVEN a request (method, callable name, JSON body `{"data": ...}`, `Authorization: Bearer <idToken>`) that succeeded against `https://us-central1-ejstore-web.cloudfunctions.net/{fn}`
- WHEN the same body and headers are sent to `POST {VITE_API_URL}/api/{fn}` — only host and path change
- THEN the response is HTTP 200 with `{"result": ...}` whose value deep-equals the original result
- AND no client-side code change beyond the base URL is required to parse it

#### Scenario: No-argument call behaves like the original

- GIVEN a client that invoked a callable with no payload (original JSON body `{}`)
- WHEN that body is POSTed to `/api/{fn}`
- THEN the handler receives `data` as undefined/null and behaves exactly as the original handler did
- AND the request is NOT rejected with 400 for a missing `data` field

### Requirement: HttpsError → HTTP status + error body mapping

Handlers MUST keep throwing errors with `HttpsError` shape (`code`, `message`). The API MUST map every code to the HTTP status and error body below. The error body MUST contain: `code` (lowercase HttpsError code), `status` (UPPER_SNAKE gRPC name so the Firebase SDK `errorCodeMap` resolves it), and `message` (the original handler message, unchanged, without suffixes).

| HttpsError code | HTTP status | `status` field |
|---|---|---|
| invalid-argument | 400 | INVALID_ARGUMENT |
| unauthenticated | 401 | UNAUTHENTICATED |
| permission-denied | 403 | PERMISSION_DENIED |
| not-found | 404 | NOT_FOUND |
| already-exists | 409 | ALREADY_EXISTS |
| failed-precondition | 409 | FAILED_PRECONDITION |
| resource-exhausted | 429 | RESOURCE_EXHAUSTED |
| deadline-exceeded | 504 | DEADLINE_EXCEEDED |
| unavailable | 503 | UNAVAILABLE |
| unimplemented | 501 | UNIMPLEMENTED |
| internal (and any unmapped code) | 500 | INTERNAL |

#### Scenario: permission-denied is understood by both error consumers

- GIVEN an admin-gated handler throws `HttpsError('permission-denied', 'No tiene permisos de admin')`
- WHEN an authenticated non-admin calls the endpoint
- THEN the response is HTTP 403 with body `{"error":{"code":"permission-denied","status":"PERMISSION_DENIED","message":"No tiene permisos de admin"}}`
- AND `customCallable` rejects with an error whose `.code === 'functions/permission-denied'` and `.message === 'No tiene permisos de admin'`
- AND the vanilla Firebase SDK (`httpsCallableFromURL` pointed at the same URL) rejects with `FunctionsError` code `functions/permission-denied` and the same message

#### Scenario: Missing token maps to the same code and message as the original handler

- GIVEN a protected callable whose original handler threw `HttpsError('unauthenticated', 'Debe iniciar sesión')` when `context.auth` was null
- WHEN the endpoint is called without an `Authorization` header
- THEN the response is HTTP 401 `{"error":{"code":"unauthenticated","status":"UNAUTHENTICATED","message":"Debe iniciar sesión"}}`

#### Scenario: Unhandled exceptions never leak internals

- GIVEN a handler throws a non-HttpsError exception (e.g. raw TypeError)
- WHEN the request reaches the API
- THEN the response is HTTP 500 `{"error":{"code":"internal","status":"INTERNAL","message":"<generic message>"}}`
- AND the body contains no stack trace, file paths, SQL, or secret values
- AND the full error is logged server-side with its correlation id

### Requirement: Bearer ID token → context.auth parity

The API MUST verify `Authorization: Bearer <idToken>` with firebase-admin `verifyIdToken` scoped to project `ejstore-web`, then invoke handlers with `context = { auth: { uid, token: <decoded claims> } }`. Endpoints declared `auth: 'none'` MUST NOT require a token. Role/permission checks MUST remain inside the ported handlers unchanged (middleware only authenticates; it does not authorize).

#### Scenario: Valid token produces the original context

- GIVEN a user signed in to `ejstore-web` with custom claims `{role, tenantId}`
- WHEN `POST /api/loadCustomerBalance` is called with a fresh ID token and a valid body
- THEN the handler runs with `context.auth.uid` equal to the user's uid
- AND `context.auth.token` contains the decoded claims (`email`, `role`, `tenantId`, …) exactly as the original callable received them

#### Scenario: Invalid token is rejected before the handler

- GIVEN a protected endpoint
- WHEN the request carries an expired token, a tampered token, a malformed header, or a valid token issued by a different Firebase project
- THEN the response is 401 with `code: 'unauthenticated'`
- AND the handler body does NOT execute (no Firestore writes, no emails side effects)

#### Scenario: Public endpoint answers unauthenticated callers

- GIVEN `getPublicAccount` (original: callable allowed without auth)
- WHEN `POST /api/getPublicAccount` is sent with no Authorization header and a valid link token in `data`
- THEN the response is HTTP 200 with `{"result": ...}` — parity with the original public behavior

### Requirement: Health endpoint for smoke gates

The API MUST expose `GET /api/health` returning HTTP 200 with a minimal JSON body, without authentication.

#### Scenario: Health check used as first cutover gate

- GIVEN a fresh Vercel deployment
- WHEN `GET /api/health` is called
- THEN HTTP 200 is returned, and this becomes gate 1 of the cutover smoke sequence
