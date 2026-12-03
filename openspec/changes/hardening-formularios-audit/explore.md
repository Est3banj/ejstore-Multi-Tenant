# Exploration: hardening-formularios-audit

> Phase: sdd-explore (analysis only, NO code changes)
> Project: ejstore-Multi-Tenant · Date: 2026-10-29
> Persistence: openspec (Engram `mem_save` NOT available in this session — no mem_* tools loaded)
> Code refs use `file:line` from HEAD-ish working tree (uncommitted changes present in `functions/`).

---

## Current State (context verified this session)

- Fresh cutover: FE (Firebase Hosting) → Express API on Vercel (`api/src/app.js` mounts `POST /api/:fn`, 39 routes in `api/src/registry.js`, handlers in `functions/*.js` as `handler(data, context)`). Cloud Functions legacy dead; Firestore/Auth/Hosting on Firebase free tier.
- Auth classes in registry: `bearer` (36) | `none` (2: `getPublicAccount`, `telegramWebhook(raw)`). Middleware (`api/src/middleware.js`) only verifies Firebase ID token; **all role/tenant authz lives inside handlers** (mixed sources: custom claims vs `users/{uid}` doc).
- Deployed ruleset fetched LIVE from firebaserules API (project `ejstore-web`, ruleset `86e9493f…`, `2026-10-01T13:44:09Z`) and diffed against local `firestore.rules` (== git HEAD, unmodified). **Full diff captured in §4.1.**
- Paused change `compra-diamantes-freefire` untouched. Migration change in Gate E — **no deploys of rules/functions/hosting from this change.**

---

## 1. Form inventory & mismatch matrix (CORE DELIVERABLE)

Legend: ✅ present/OK · ⚠️ partial · ❌ missing/mismatch · n/a not applicable

### 1.1 Customer / public forms

| # | Form (file) | Fields submitted | Client validation | Server validation (path) | Mismatches |
|---|---|---|---|---|---|
| F1 | Registration — `AuthModal.tsx:40-62` | email, password, firstName, lastName, phone → `auth.ts:74-113` (Firebase Auth + `setDoc customers`, NOT a callable) | HTML5 `required`, pw `minLength=6` | ❌ **none** (client-side write; rules only check `uid==customerId`) | **M1 (CRITICAL):** client writes `balance: 1000` (`auth.ts:93`) and rules permit *arbitrary* self-written fields → forge `balance` at signup. No server phone/name format validation. |
| F2 | Login — `AuthModal.tsx` + `admin/Login.tsx` | email, password | HTML5 | Firebase Auth (n/a) | ✅ (both surfaces map server errors to Spanish) |
| F3 | OTP panel — `OtpVerifyPanel.tsx` → `auth.ts:161-169` | `{code}` | 6-digit client | ✅ `otp.js:111` regex + attempts/TTL/rate-limit | ✅ exemplary (client↔server parity) |
| F4 | **Recharge — `RechargeModal.tsx`** | `customerName`, `customerPhone` (from `customer` doc), `amount` (L71-75) | ⚠️ amount≥1000 (L55), fullName (L63) — **phone never validated because it's never asked** | ✅ requires amount+name+phone (`recharges.js:114-116`) but ❌ no min/max/integer check | **M2 = known bug (A):** transfer step (L314-326) has NO phone input → Google users send `phone:''` → server 400 forever. Client swallows server detail (L83-85 generic toast). Server accepts negative/NaN/huge amounts (client-only min). `transferProof` never sent (field dead). |
| F5 | Purchase — `Product.jsx:116-146` | `serviceId`, `tenantId` | terms gate (WhatsApp btn) only; no client balance check | ✅ both required (`purchases.js:20-23`), balance/tenant checked server-side (`purchaseService.js:53,62`), errors mapped to Spanish (`purchases.js:62-68`) | ⚠️ `idempotencyKey` accepted by server (`purchaseService.js:20,181`) but **never sent by FE → feature dead** (double-click guarded only by UI `loading`). |
| F6 | Bulk purchase — `reseller/CatalogoMayorista.tsx:136-152` | serviceId, tenantId, quantity (1-50), customerName | ✅ qty clamp 1..50 (L124) | ✅ `purchases.js:95` + `INVALID_QUANTITY` 1..50 | ✅ |
| F7 | Ticket report — `customer/Reportar.tsx:97-135` | email, serviceId, subject, description, image, purchaseId → `createTicket` **direct Firestore** (`marketplace.ts:327-342`) | ✅ required all (L101) + HTML5 | ❌ **none** (rules: `tickets create: if auth` — `firestore.rules:211`) | **M3:** no server validation, **no rate limit** → any authed user can spam tickets → Telegram flood. Same for reseller twin `ResellerReportar.tsx:160` (also requires `purchaseId`). |
| F8 | Code extraction — `customer/Codigos.tsx` + `reseller/ConsultarCodigo.tsx` | `{purchaseId}` (own purchases pre-filtered **client-side**, `Codigos.tsx:117`) | ✅ email/case required | ❌ only `purchaseId` required (`email-imap.js:113-117`) — **no ownership/tenant check** | **M4 (HIGH, IDOR):** any authed user with any purchaseId extracts the verification code + full email body (`email-imap.js:213-221`). |
| F9 | Profile tab — `customer/PerfilTab.tsx` | only `emailNotifications` toggle (L62) | n/a | rules: `customers update: uid==customerId` | ⚠️ **No edit surface for name/phone exists anywhere in customer UI** → profile-completion modal is the ONLY fix path for Google users. |
| F10 | Public link viewer — `public/VerCuenta.tsx:37-52` | `token` | ✅ required | ✅ `accounts.js:10-13` (auth `'none'` by design) | ⚠️ no rate limit on `auth:'none'`; reseller-generated tokens use `Math.random()` 20×base62 (`MisClientes.tsx:105-111`) vs server links via crypto — parity gap. |
| F11 | Roulette — `useRoulette.ts` | `{tenantId}` (spin), `{transactionId}` (notify) | n/a | ✅ server charges/validates (`roulette.js:142-290`); notifyPrizeWon ownership check ✅ (`roulette.js:77`) | ⚠️ **M5:** `tenantId` taken from client data (`roulette.js:148`) with no `customer.tenantId` match → cross-tenant spins (purchaseService DOES validate — parity break). |

### 1.2 Admin forms (direct-Firestore vs callable paths differ!)

| # | Form | Fields | Client validation | Server validation | Mismatches |
|---|---|---|---|---|---|
| F12 | Service create/edit — `admin/Services.jsx:213-270` | name, description, price, promo/wholesale, category, image, active, duration, benefits, pricing, terms | ⚠️ image-URL only | ❌ direct `addDoc/updateDoc services` (`firestore.ts:160-190`), rules only check admin+tenant | **M6:** **no required name/price** → `parseFloat('') = NaN` can reach a money path (purchase price NaN). |
| F13 | Account single create/edit — `admin/AccountFormModal.tsx:96-126` → `Services.jsx:860-865` | label, credential{email,password}, extras, notes, profiles[] | ✅ email required, pw required on create (L152,167) | ❌ **direct FS** `marketplace.ts:95-165` (no callable) | **M7:** path split — single account bypasses `createAccountWithProfiles` server validation (`accounts.js:183-197`), only batch import is server-validated. Direct-FS account docs carry **no `tenantId`/`serviceTenantId`** (see §4). |
| F14 | Batch import — `admin/BatchImportModal.tsx:162` | `{serviceId, tenantId, accounts[]}` → callable | ✅ per-line email/password parse | ✅ `accounts.js:166-197` | ✅ reference implementation |
| F15 | Admin load balance — `admin/Clientes.tsx:104-119` | customerId, amount | ✅ ≥1000 | ✅ `admin.js:18-25` ≥1000 | ⚠️ no max, `parseInt("1000abc")=1000` both layers (silent coercion) |
| F16 | Create reseller — `admin/AdminResellers.tsx:66-91` | email, password, name, phone, commissionPercent | HTML5 required (email/pw/name) | ✅ `admin.js:76-78` required | ⚠️ **M8:** pw strength & `commissionPercent` (±/>100) unvalidated in BOTH layers |
| F17 | Reseller load balance — `AdminResellers.tsx:99-123` | resellerId, amount | ✅ ≥1000 | ✅ `admin.js:168-175` | ✅ |
| F18 | Approve/reject recharge — `admin/Recharges.tsx:96-126` | rechargeId, action, reason | ✅ reason required for reject (L542) | ✅ role+tenant (`recharges.js:177,199-205`) | ⚠️ `action` not enum-validated server-side (anything≠approve→rejected, `recharges.js:207`). Client surfaces server message ✅ (contrast F4). |
| F19 | Ticket resolve/credentials — `admin/AdminTickets.tsx:158-200` | ticketId, status, adminNotes / newEmail… | ⚠️ ≥1 credential (L488) | ⚠️ `accounts.js:245-371` role via **`users/{uid}` doc** (not claims!) | **M9:** ❌ **no tenant scoping** (tenant-A admin can update tenant-B tickets); mass-assignment `...fields` (`accounts.js:354-359`); update on missing ticket → 500 not 404. |
| F20 | Banners — `admin/Banners.jsx:102-152` | title, image, link, order, active | ✅ image required (L112) | rules only (admin+tenant) | ⚠️ no title validation |
| F21 | Email (IMAP) config — `admin/EmailConfig.tsx:71-84` | email, password, host, port, docId | ⚠️ Save enabled w/o password (L187) | ✅ all fields required (`email-imap.js:248`) | Mismatch: client lets you hit a guaranteed server 400 (harmless but sloppy) |
| F22 | SMTP config — `admin/Settings.tsx:552-563` | host, port, user, pass, from | ⚠️ (save button gating partial) | ✅ host/user/pass (`email.js:287-289`) | ⚠️ same as F21 |
| F23 | Telegram link — `Settings.tsx:421-433` | (token via callable) | n/a | ✅ role via claims (`telegram.js:60-68`); webhook secret timing-safe + fail-closed (`telegram.js:96-101`) | ✅ |
| F24 | Roulette settings — `RouletteSettings.tsx:42-61` | config → direct `setDoc rouletteConfig` | ✅ probability sum==100 gating (L291) | ❌ direct FS, rules admin+tenant only | ⚠️ server accepts invalid config if written outside UI |
| F25 | Tenant settings/terms — `Settings.tsx:98-126` → `updateSettings/updateTerms` | logo, colors, whatsapp, brebKey, terms | image-URL only | rules: `tenants update: superadmin or tenant-admin` | ⚠️ `brebKey`/`discordWebhookUrl` written into **public-read** `tenants/{id}` doc (`tenants read: if true`, `firestore.rules:37`) — payment key exposed to all visitors (by design? verify) |
| F26 | Tenants admin — `admin/Tenants.tsx:49-58` | deleteDoc tenant | confirm() | ❌ rules have **no `allow delete`** → delete ALWAYS denied | **M10:** dead UI action (always "Error al eliminar") |
| F27 | Admins — `admin/Admins.tsx` | read-only | — | — | ⚠️ **no UI creates admin users**; admins exist only via `scripts/set-superadmin.js` / `setTenantClaims` → claims/users-doc duality (§3 B11) |

**Mismatch totals: 10 form-level mismatches (M1-M10) + 17 code-level bugs (§3).** Every "server requires but form doesn't ask" case: **F4/phone** (the known bug A) + **F21/F22 password on save** (server requires, client allows click). Every "form allows empty/missing server data": **F12 (NaN price)**, **F16 (commission/password)**, **F7 tickets (no server layer at all)**.

---

## 2. Google-user profile gaps

### What gets written
- `ensureCustomerDoc` (`src/services/auth.ts:115-137`) — on **every Google sign-in** (both surfaces route through `signInWithGoogle`): `phone: ''`, `firstName` from `displayName.split(' ')[0]` (fallback `'Usuario'`), `lastName` possibly `''`, `balance: 1000`, `emailVerified: true` (doc flag), `tenantId` from arg/URL. **Does NOT create `users/{uid}`.**
- `getCustomerData` fallback (`auth.ts:244-251`) — first authState change for client role: creates doc with `phone:''`, **`balance: 0`** (inconsistent with 1000 elsewhere).
- Email/password registration writes `users/{uid}` via `onUsuarioCreado` (`notificationTriggers.js:121-137`, `set()` non-merge, `role: null`) — **Google users never get this doc.**

### Who consumes these fields server-side
| Field | Consumer | Severity if empty |
|---|---|---|
| `phone` | `createRechargeRequest` **REQUIRED** (`recharges.js:114`); display in telegram (`admin.js:57`, `roulette.js:100`) | 🔴 hard block on money op (bug A) |
| `firstName/lastName` | IMAP auto-approve match uses **form-supplied** `customerName` (not doc) (`recharges.js:333`); telegram/roulette display | 🟡 display fallback `'Desconocido'` |
| `email` | recharge approved/rejected email (`recharges.js:239-262`) | 🟡 no notification |
| `tenantId` | recharge tenant resolution (`recharges.js:126`), OTP tenant (`otp.js:24`), purchase tenant guard (`purchaseService.js:53`) | 🟡 cross-tenant/unresolvable |
| `balance` | purchase + spin charge | 🔴 see §4 security S2 |
| `users/{uid}` doc | **deployed rules** `getUserRole()` reads it unguarded; local guarded | 🔴 rule-poisoning (§4.1) |

### First-login profile-completion insertion points
1. **Primary (universal):** `authStore.initialize` → client branch after `getCustomerData` (`store/authStore.ts:90-95`) — fires on BOTH login surfaces AND on every reload/session-restore for already-logged-in Google users. Detect `!customer.phone` → show modal.
2. **Post-popup:** inside/after `ensureCustomerDoc` (`auth.ts:144`, used by `AuthModal.tsx:69` and `admin/Login.tsx` Google button) — earlier but only on fresh popup, misses reload case → must ALSO cover (1).
3. **Gate points (money ops):** `RechargeModal` open/transfer step; purchase is server-safe already (doesn't need phone).
4. **Server fallback (approved):** `createRechargeRequest` falls back to `customers/{uid}.phone` before rejecting (`recharges.js` ~L114-123).
5. **⚠️ Rules constraint (new finding):** under DEPLOYED rules, a Google user lacking `users/{uid}` makes every rule expression touching `getUserRole()` **error → deny** (incl. `customers update`) → a client-side `updateDoc` profile write **would fail**. Fix WITHOUT rules deploy: create `users/{uid}` at Google first login (extend the `ensureCustomerDoc`/authStore flow — zero deploy risk). Deploying the guarded local rules remains the cutover-phase decision (out of scope here).
6. No customer "edit profile" UI exists → the modal is the sole correction surface (add later: `PerfilTab` edit row as follow-up, optional).

---

## 3. Functional audit map — 39 routes × FE call sites

| Route | auth | Handler | FE call site | Post-cutover state |
|---|---|---|---|---|
| getUserRole | bearer | auth.js:21 | **tests only** (`apiClient.test.ts:119`) | orphan from FE; also returns ANY uid's role → minor disclosure |
| getPublicAccount | **none** | accounts.js:8 | VerCuenta.tsx:48 | manual-only, no rate limit |
| createAccountWithProfiles | bearer | accounts.js:154 | BatchImportModal:162 | ✅ admin path |
| updateTicketCredentials | bearer | accounts.js:245 | AdminTickets:165 | ⚠️ no tenant scope |
| adminUpdateTicket | bearer | accounts.js:344 | AdminTickets:187 | ⚠️ no tenant scope, mass-assign |
| loadCustomerBalance | bearer | admin.js:6 | Clientes:110 | ✅ |
| createReseller | bearer | admin.js:64 | AdminResellers:75 | ✅ |
| adminDeleteResellerByEmail | bearer | admin.js:130 | **no caller** (wrapper `marketplace.ts:466`) | 🔴 orphan destructive "TEMPORAL" (deletes ANY auth user by email) |
| loadResellerBalance | bearer | admin.js:156 | AdminResellers:108 | ✅ |
| extraerCodigo | bearer | email-imap.js:107 | Codigos + ConsultarCodigo | 🔴 **IDOR** (B4) |
| saveEmailConfig / getEmailConfig / testEmailConnection / checkEmailStatus | bearer | email-imap.js:241/277/314/354 | EmailConfig.tsx | ⚠️ checkEmailStatus lacks tenant scope (others have it) |
| getSmtpConfig / saveSmtpConfig / sendTestEmail | bearer | email.js:280… | Settings.tsx | ✅ |
| sendOtpVerification / verifyOtpCode | bearer | otp.js:39/99 | AuthModal+Login (OtpVerifyPanel) | ✅ best-validated route family |
| processPurchase | bearer | purchases.js:7 | Product.jsx:123 | ✅ (no idempotencyKey from FE → dead) |
| processBulkPurchase | bearer | purchases.js:76 | CatalogoMayorista:140 | ✅ |
| createRechargeRequest | bearer | recharges.js:102 | RechargeModal:71 | 🔴 **bug A** + weak amount validation (B6) |
| processRecharge | bearer | recharges.js:164 | Recharges.tsx:100/114 | ✅ claims-based (orphan-claims risk B11) |
| checkRechargePayment | bearer | recharges.js:268 | RechargeModal:117 + Recharges:132 | 🔴 **no ownership check** (B5) |
| getRechargeHistory | bearer | recharges.js:386 | HistorialRecargas | ⚠️ `role==='customer'` branch dead (real role is `null`; falls to else — works, 2 extra queries) |
| notifyPrizeWon | bearer | roulette.js:57 | useRoulette:70 | ✅ ownership checked |
| processSpin | bearer | roulette.js:142 | useRoulette:58 | ⚠️ cross-tenant tenantId (B7) |
| generateTelegramToken / checkTelegramStatus | bearer | telegram.js:60/241 | Settings:430/… | ✅ |
| sendTestTelegram | bearer | telegram.js:265 | **no caller** | orphan route |
| createSuperadminBootstrap | bearer | tenants.js:4 | **no caller** | 🔴🔴 **CRITICAL privilege escalation (B1)** |
| setTenantClaims | bearer | tenants.js:38 | no caller (superadmin-guarded) | ⚠️ dormant, guarded ✅ |
| createTenant | bearer | tenants.js:74 | **no caller** (Tenants page has NO create form) | orphan route |
| verifyTenantAccess | bearer | tenants.js:116 | **no caller** | orphan route |
| onUsuarioCreado | bearer | notificationTriggers.js:121 | auth.ts:106 (email registration) | ⚠️ non-merge `set()` can clobber role (B9); not called on Google path |
| onNuevaRecarga | bearer | notificationTriggers.js:139 | only dead helper `firestore.ts:447` | orphan-ish (callable path notifies server-side) |
| onTicketCreated / onTicketUpdated | bearer | notificationTriggers.js:151/163 | marketplace.ts:338/382 | ✅ fire-and-forget |
| telegramWebhook | **none, raw** | telegram.js:104 | Telegram | ✅ secret fail-closed timing-safe |

**Orphan routes (no FE caller): 8** — `getUserRole`*, `adminDeleteResellerByEmail`, `sendTestTelegram`, `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess`, `onNuevaRecarga`. (*test-only)

**Untested/unverified flows post-cutover (need Playwright/manual matrix):** auth login+register+OTP, Google login, purchase (single+bulk), recharge (request→poll→admin approve), ticket report→resolve, account stock (admin CRUD + batch import), public link view, roulette spin, telegram link, SMTP/IMAP config+test, exports (none found — no export route exists), reseller catalog/balance, admin load balance. Cypress suite unusable (§5).

### Code-level bugs found by inspection (beyond form matrix)

| # | Sev | Bug | Evidence |
|---|---|---|---|
| B1 | 🔴 CRITICAL | **`createSuperadminBootstrap` = privilege escalation**: any bearer token can set `role:'superadmin'` claims for **arbitrary uid** (no caller-role check; only `!context.auth`). Deployed at `/api/createSuperadminBootstrap`. | `functions/tenants.js:4-36`, `registry.js:89` |
| B2 | 🔴 CRITICAL | **Balance forgery**: rules let any customer `update` own `customers/{uid}` incl. `balance` (no `diff().affectedKeys()` guard) and `create` with arbitrary balance; server purchase trusts `customers.balance` (`purchaseService.js:62,95`). | `firestore.rules:92-96`, `services/auth.ts:93,271` |
| B3 | 🔴 | Known bug **(A)** RechargeModal phone — confirmed exactly as diagnosed (`RechargeModal.tsx:73` + `recharges.js:114`). | §1 F4 |
| B4 | 🔴 HIGH | `extraerCodigo` **IDOR**: no `purchase.customerId == uid` / admin check → code+full email body for any purchase. | `email-imap.js:107-237` |
| B5 | 🟠 | `checkRechargePayment` no ownership check → any user polls any recharge (PII: name/amount/status) + triggers IMAP auto-approve on it. | `recharges.js:268-384` |
| B6 | 🟠 | `createRechargeRequest` amount: no min/max/integer → negative amount accepted → admin **approve does `increment(-x)`** = balance *decrease*; no cap vs IMAP ±200 tolerance. `action` unenum'd in `processRecharge` (`recharges.js:207`). | `recharges.js:108-155,220-224` |
| B7 | 🟠 | `processSpin`: `tenantId` from client data, no match vs `customer.tenantId` → cross-tenant spins (purchaseService validates — parity break). | `roulette.js:148` vs `purchaseService.js:53` |
| B8 | 🟠 | Admin ticket handlers: no tenant scoping + authz from `users/{uid}` doc while all other admin handlers use claims + mass-assignment `...fields` + missing-doc → 500. | `accounts.js:255-260,344-359` |
| B9 | 🟡 | `onUsuarioCreado` non-merge `set()` can clobber existing `users/{uid}` (role/tenantId) ; never called on Google login. | `notificationTriggers.js:129-134` |
| B10 | 🟡 | Dead/dormant server features never wired from FE: `idempotencyKey`, rate-limiter configs `purchase/recharge/reseller/webhook` (only `otp` used in prod code), `role==='customer'` history branch, `serviceTenantId` (written NOWHERE — grep 0 hits), client helpers `approveRecharge/rejectRecharge/updateBalance/firestore-createRechargeRequest` (0 callers, dangerous if re-wired). | `rateLimiter.js:10-41` (only otp.js:64 uses), grep `serviceTenantId`=0 |
| B11 | 🟡 | Dual authz sources: claims (`getUserRole` = auth.getUser customClaims) vs `users/{uid}` doc (2 ticket handlers) vs Firestore rules (doc). An admin whose **claims were never set** works in rules-land but gets `permission-denied` on every claims-based callable (and vice-versa). No UI ever sets admin claims. | `auth.js:4-19`, `Admins.tsx` (read-only) |
| B12 | 🟡 | `getUserRoleHandler` accepts `data.uid` → any user can enumerate others' role/tenantId. | `auth.js:23` |
| B13 | 🟡 | Dead UI: Tenants delete always denied by rules (no `allow delete`); EmailConfig Save enabled without password (guaranteed server 400). | `Tenants.tsx:49-58`, `EmailConfig.tsx:187` |
| B14 | 🟡 | Service create allows empty/NaN price into money path (no required name/price client or server). | `Services.jsx:241`, `firestore.ts:164` |
| B15 | 🟢 | `getCustomerData` fallback `balance: 0` vs `1000` signup bonus inconsistency; recharge flow swallows server Spanish detail (generic toast) while admin surfaces it. | `auth.ts:249`, `RechargeModal.tsx:83-85` |
| B16 | 🟢 | Reseller link tokens via `Math.random()` (not CSPRNG) + doc contains credential readable under `public_links get: if true` by token holder. | `MisClientes.tsx:105-111,312-324`, `firestore.rules:245-246` |
| B17 | 🟢 | `checkEmailStatus` role check without tenant scope (save/get have it) → cross-tenant admin probe. | `email-imap.js:357` |

---

## 4. Security review

### 4.1 firestore.rules — LOCAL (git HEAD) vs DEPLOYED (ruleset 86e9493f, 2026-10-01, fetched live)

**Hunk 1 — helpers:**
```
DEPLOYED:  function getUserRole()      { return userDoc().data.role; }         // NO guard
           function getUserTenantId()  { return userDoc().data.tenantId; }     // NO guard
LOCAL:     function userDocExists()    { return exists(.../users/$(uid)); }    // guard added
           function getUserRole()      { return userDocExists() ? getUserDoc().data.role : null; }
           function getUserTenantId()  { return userDocExists() ? getUserDoc().data.tenantId : null; }
```
→ Deployed: **logged-in user without `users/{uid}`** (all Google signups today) → rule expression **errors → deny** on any rule mentioning `isAdmin()/isSuperadmin()/isTenantAdminFor()` (incl. `customers update`) = rule-poisoning. Local fixes it.

**Hunk 2 — accounts read (the landmine):**
```
DEPLOYED:  allow read: if (!request.auth && resource.data.status == 'available')   // ANONYMOUS OK
                               || (request.auth != null && (available || soldTo || isSuperadmin()
                                   || isAdmin() && isTenantAdminFor(resource.data.serviceTenantId)));
LOCAL:     allow read: if request.auth != null && ( ... )   // anonymous DENIED
```
→ Deploying local HEAD as-is **kills landing stock for anonymous visitors** (`Product.jsx:56` → `getAvailableServiceStock` where `status=='available'`, `marketplace.ts:434` — works anonymously ONLY under deployed). Confirmed orchestrator fact.

**Hunk 3 — admin tenant resolution on accounts (create/update/delete/secrets):**
```
DEPLOYED:  isTenantAdminFor(request.resource.data.serviceTenantId | resource.data.serviceTenantId)
LOCAL:     isTenantAdminFor(get(/databases/$(db)/documents/services/$(serviceId)).data.tenantId)
```
→ `serviceTenantId` is written **NOWHERE in the codebase** (grep = 0) ⇒ under deployed rules the tenant-admin branch is **always false** ⇒ tenant admins (non-superadmin) are denied account read/list/create/update. Local `get(services)` variant is correct and list-query-provable (deployed `resource.data.serviceTenantId` in a list rule can never be proven ⇒ even superadmin-independent listing fails for admins).

**Conclusion (alignment target for this change — FILE ONLY, NO DEPLOY):** the aligned file must be a **hybrid**: LOCAL guarded helpers (Hunk 1) + LOCAL `get(services)` resolution (Hunk 3) + DEPLOYED anonymous-`available` clause (Hunk 2, first branch). Do NOT copy deployed's `serviceTenantId`. Deploy decision stays in cutover phase. Bonus: creating `users/{uid}` at Google first login (§2.5) de-rules-poisons deployed **without** a rules deploy.

### 4.2 Middleware / route auth vs handler expectations
- `registry.js`: only 2× `auth:'none'`. `getPublicAccount` intentional public (token bearer) — OK but **no rate limit**; `telegramWebhook` validates `x-telegram-bot-api-secret-token` fail-closed timing-safe (`telegram.js:96-101`) ✅. `app.js:36-42`: for `auth:'none'` routes an invalid bearer is **silently ignored** → handler runs unauthenticated (parity with old callables, fine).
- Handlers double-check `context.auth` themselves ✅ (defense in depth).
- **`createSuperadminBootstrap` is the auth-class failure**: class `bearer` is correct per pattern, but handler lacks a role check (B1). Also `getUserRoleHandler` (B12), `extraerCodigo` (B4), `checkRechargePayment` (B5) = bearer-without-resource-authz.
- Mixed authz sources (B11) — spot-check result: `updateTicketCredentials`/`adminUpdateTicket` read `users` doc; all others `getUserRole` (claims); rules read `users` doc. Three sources of truth.

### 4.3 CORS
`api/src/config.js`: default allowlist = only `https://ejstore-web.web.app` + `.firebaseapp.com` + env `ALLOWED_ORIGINS` + localhost (non-prod). Methods POST/Headers Content-Type+Authorization. ✅ tight; ⚠️ **unverified**: multi-tenant custom domains (if any tenant serves from another origin) need `ALLOWED_ORIGINS` on Vercel env — cannot read Vercel env from here → open question Q3.

### 4.4 Secrets in client bundle
`VITE_*`: Firebase web config (public by design), `VITE_API_URL`, Sentry DSN, WhatsApp number. `.env.example` placeholders only. No SMTP/IMAP/telegram tokens in FE code (server reads `tenants/{t}/secrets` + `secretManager` — deny-all rules ✅). ⚠️ `tenants/{id}` top-level doc is `read: if true` and carries `brebKey`, `qrImage`, `discordWebhookUrl` (F25) — verify these are meant to be public.

### 4.5 Rate-limit coverage on money routes
`functions/services/rateLimiter.js` defines `purchase (100/min), recharge (30/min), webhook, auth, otp, reseller` configs — **only OTP uses it in production code** (`otp.js:64`). `createRechargeRequest`, `processPurchase`, `processBulkPurchase`, `getPublicAccount`, ticket writes: **no rate limiting**. Rate-limit store: firestore `rate_limits` (works on Vercel ✅).

---

## 5. Known pre-existing issues (fold-in, verified)

1. **Root eslint broken — now 2077 problems (2005 errors, 72 warnings)** (measured this session; was 1206 in prior notes — worse). Causes: root `.eslintrc.cjs` `env: browser` only (no node) + `functions/.eslintrc.js` = `extends: eslint:recommended` with **no `env: {node:true}`** → `no-undef` on `require/module/__dirname` across `functions/` and `api/`. `npm run lint` also has `--max-warnings 0`.
2. **GitHub CI broken:** all runs fail (last 6 runs 2026-07-24→07-30, all `failure`, many 0s). 3 overlapping workflows (`ci.yml`, `ci-cd.yml`, `cd.yml`) on overlapping triggers; `ci.yml` gate = root lint (guaranteed fail) → lint/typecheck/unit/integration/e2e/build all red.
   🔴 **NEW RISK found:** `cd.yml` **auto-deploys Hosting staging + `npx firebase deploy --only functions --force` on push to `main`** (job `deploy-staging`, cd.yml:52+) — conflicts with the "no deploys outside gates" policy if anyone merges to main. Recommend disabling/quarantining `cd.yml` in this change (workflow edit only, no deploy).
3. **Cypress stale:** 95 unique `data-testid` references in `cypress/e2e/*` vs **~0 real `data-testid` in `src/`** (only `OtpInput.tsx:101` template) → suite can't pass. Playwright `e2e/basic.spec.ts` exists as the only live e2e. Decision needed: revive (add testids) vs delete cypress (open question Q1 scope).
4. `dist/` staleness — user deploys manually; not our concern (no builds per AGENTS.md).
5. `users.json` still in repo root (GitGuardian run referenced removing it) — check `.gitignore` before touching.

---

## 6. Approaches

1. **Full three-layer program (recommended):** as per user directive — (1) profile-completion modal + `users/{uid}` bootstrap at Google first login, (2) make every form self-sufficient (add phone input prefilled-editable to RechargeModal; required-field fixes F12/F16/F21; surface server error messages), (3) server validation hardening in money callables (amount min/max/int + phone fallback + ownership checks B4/B5 + enum action) — PLUS security fixes B1 (remove/guard route) and B2 (rules file staged, NOT deployed) + rules hybrid alignment (file only).
   - Pros: matches strategy directive; fixes root causes; all file-level, no deploy. Cons: largest scope (est. medium); B2 needs a gated rules deploy later to take effect.
2. **Forms+server-validation only (no security work):** scope = bugs A, F-matrix, server money validation, profile modal.
   - Pros: smallest diff, zero controversy. Cons: leaves CRITICAL B1/B2 exploitable; explore duty requires flagging → not recommended as full scope (B1 is a 1-line guard, cheap).
3. **Everything incl. CI/eslint/cypress repair:** adds infra fixes.
   - Pros: unblocks CI as safety net for this very change. Cons: eslint fix = wide-touch churn (ignorePatterns/env config only — moderate); cypress decision needed first.

**Recommendation:** Approach 1 **+ CI/eslint minimal repair** (add `env: node` to both eslintrcs / narrow `ignorePatterns` to `functions/api` — config-only, no code rewrites; leave cypress decision to Q1). Keeps deploys out (rules B2 + cd.yml quarantine as staged decisions).

---

## Risks

- **Deploy temptation / policy breach:** B2 (balance forgery) is only *fully* closed by a rules deploy — this change stages the file; until deployed the hole stays open. Must be explicit in proposal (rollback/activation plan deferred to cutover gates).
- **CD workflow (`cd.yml`) can deploy on push to main** — must be disabled/PR'd before merging, or it deploys mid-gate (Gate E).
- **`createSuperadminBootstrap` fix must not break legit bootstrap:** no FE caller exists, but ops scripts may use it — verify before removing (default: require superadmin caller OR exclude route).
- **Profile-modal writes may hit deployed-rule denial** unless `users/{uid}` is created client-side first (§2.5) — do BOTH, in that order.
- **Do not disturb** paused `compra-diamantes-freefire` (OTP/B0-B2 code shares `AuthModal`/`otp` surfaces — keep changes additive).
- **No deploys of any kind** in this change (hosting/functions/rules) — api deploy for server-fixes also gated → server fixes ship as code, deploy batched with cutover decision.

## Open questions (max 3, with proposed defaults)

- **Q1 — Scope boundary:** distributor (reseller) panel: bugfixes only, no redesign? Admin panel included (F12-F27 are admin forms)?
  **Default:** reseller = bugfixes only; admin = included for validation/parity fixes (no visual redesign).
- **Q2 — Cypress & CI:** revive cypress (add ~95 testids) vs delete cypress and standardize on Playwright? And fix root eslint config (config-only) to unblock CI in this change?
  **Default:** fix eslint configs + quarantine `cd.yml`; delete-or-freeze cypress (mark `test:e2e` skipped) and invest e2e effort in Playwright flows for money paths (recharge/purchase).
- **Q3 — Security fix depth:** does this change include B4/B5 (IDOR/ownership) + B1 (bootstrap guard) + amount validation, or only the user-approved bug A + rules alignment?
  **Default:** include B1, B4, B5, B6 — they're money/data-leak paths, all server-side one-guard fixes, no schema/deploy needed. B2 rules file staged only.

## Ready for Proposal

**Yes.** Counts: **27 forms audited**, **10 form-level mismatches (M1-M10)**, **17 code-level bugs (B1-B17, incl. 2 CRITICAL)**, **8 orphan routes**, **full rules diff captured (3 hunks)**, **3 open questions with defaults**.
Tell sdd-propose: persistence = openspec file (`explore.md`), Engram unavailable; fold approved bug A + rules alignment + three-layer strategy as scope anchors; B1/B2/B4/B5/B6 need explicit decision against the Q3 default; **no deploys**, and `cd.yml` quarantine must be a task.
