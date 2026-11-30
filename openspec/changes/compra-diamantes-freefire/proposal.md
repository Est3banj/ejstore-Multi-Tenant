# Proposal: compra-diamantes-freefire

- **Change**: `compra-diamantes-freefire`
- **Phase**: `sdd-propose` (AMENDMENT v2 — incorpora workstreams de auth)
- **Backend**: `openspec` (engram no disponible en esta sesión)
- **Depends on**: `explore.md` (misma carpeta) + investigación de streamcontrol (`/Users/esteban/streamcontrol`)

---

## 1. Executive Summary

Este cambio tiene **dos workstreams** que comparten una dependencia: el usuario debe estar **autenticado y con email verificado** antes de poder mover dinero.

- **WS-A — Servicio de diamantes Free Fire**: nuevo tipo de servicio (`serviceType: 'diamond'`) en el marketplace multi-tenant. El admin lo carga (nombre, precio COP, descripción, términos, **sin duración**), el cliente compra ingresando su **Free Fire player ID** (gate validado **server-side**; **ya NO se tipea email en la compra** — el usuario está autenticado, las notificaciones van a la cuenta), se descuenta saldo con transacción + idempotencyKey, el pedido queda **PENDIENTE**, Telegram al admin del tenant, y el admin **confirma** (correo a la cuenta) o **rechaza** (reembolso automático + correo). Aparece en la home normal, es por tenant, y queda **fuera del panel de distribuidores** (filtro server-side).
- **WS-B — Registro verificado + acceso rápido**: (a) sistema de **verificación de email por OTP de 6 dígitos** en registro, **reutilizando la lógica probada de StreamControl Pro** y **reimplementándola como Cloud Functions** de ejstore (SMTP por tenant, rate limiter Redis, Zustand); (b) **login rápido con Google** en ambas superficies de login; (c) **migración day-one**: todos los usuarios existentes quedan marcados como verificados (sin lockout); (d) **enforcement server-side** de `email_verified` en todos los callables que mueven dinero.

Por qué juntos: sin WS-B, WS-A tendría un gate de email client-side bypasseable (mismo bug heredado de `processPurchase`); con WS-B, el gate de verificación es un solo helper reutilizable y WS-A nace ya protegido.

---

## 2. Scope

### In Scope

**WS-B — Auth (prioridad: primero o en paralelo con WS-A)**

- **OTP de verificación (lógica reusada de streamcontrol, backend nuevo)**:
  - Callables nuevos `sendOtpVerification` y `verifyOtpCode` (`httpsCallable`, región `southamerica-east1`) — streamcontrol usa Express en Vercel, **no porta**; se reimplementa.
  - Mecanismo idéntico al de streamcontrol: código de **6 dígitos**, guardado como **hash SHA-256**, **TTL 10 min**, **5 intentos**, **rate limit 1 envío/60s por email** — pero el rate limit usa el **Redis `rateLimiter` existente** (`functions/services/rateLimiter.js`, config nueva `otp`), NO el limitador Firestore de streamcontrol.
  - Envío de email **a través del SMTP por tenant de ejstore**: `sendEmail(tenantId, to, subject, html)` (`functions/email.js:216`) con template nuevo `buildOtpEmail` (branding del tenant, código + expiración).
  - Verificación = **dual write server-side**: Admin SDK `updateUser(uid, { emailVerified: true })` + doc Firestore `customers/{uid}.emailVerified = true`; luego el cliente fuerza refresh del ID token (`getIdToken(true)`).
  - **Google users quedan exentos** del paso OTP (Firebase ya marca `emailVerified: true` vía Google provider).
  - **Reglas**: `otpVerifications` → `allow read, write: if false` (sólo CF).
- **Google sign-in (reusado de streamcontrol, adaptado a ejstore)**:
  - `signInWithPopup(auth, new GoogleAuthProvider())` — patrón de streamcontrol `AuthContext.tsx` L309-354, **pero NO se porta el AuthContext de React**: se implementa como acción en **Zustand** (`src/store/authStore.ts`) + wrapper en `src/services/auth.ts`.
  - El path de Google **DEBE inyectar `tenantId`** en el doc customer con el mismo patrón que `register()` (`src/hooks/useAuth.ts:16-29`): `tenant?.id || detectTenantFromUrl()`.
  - **Superficie**: componentes compartidos (`GoogleButton`, `OtpVerifyPanel`) usados por **ambas** superficies: `src/pages/admin/Login.tsx` (ruta `/login`, `src/App.tsx:181-184`) y `src/components/AuthModal.tsx` (cliente). **No se unifican las rutas** — se unifican los componentes (lo más simple sin tocar el router/roles).
- **Migración day-one (opción A, decisión del usuario)**: script Admin SDK que marca **TODOS** los usuarios existentes como verificados (Auth + doc customer). Dry-run + verificación de conteos antes de habilitar enforcement. **admin/reseller/superadmin exentos del enforcement continuo.**
- **Enforcement server-side**: helper `requireVerifiedClient(context)` → `context.auth.token.email_verified !== true` y rol no exempto → `failed-precondition`. Aplicado a: `processPurchase` (`functions/purchases.js`), `createRecharge` (`functions/recharges.js:101`), y **los nuevos callables de diamantes**. Verificado en tests negativos directos al callable.
- **Tests WS-B**: integration de OTP (rate limit, TTL, 5 intentos, dual write), enforcement (unverified → failed-precondition; exempt role → pasa), Google path (tenantId inyectado — emulator), unit de UI OTP/Google.

**WS-A — Diamantes (depende runtime de WS-B: usuario autenticado + verificado)**

- **Admin — carga del servicio**: form de `/admin/services` con `serviceType: 'diamond'`; para diamantes: nombre, precio (COP), descripción, términos y condiciones, categoría/imagen. **Sin** `durationDays`, **sin** `pricing[]`. T&C **sí**.
- **Admin — gestión de pedidos**: página `/admin/pedidos` (patrón `Recharges.tsx`: tabs pendiente/completado/rechazado, Confirmar/Rechazar) + ruta + nav en `AdminLayout`/`App.tsx`. Telegram al chat de admin del tenant.
- **Cliente — gate de compra**: modal exige **Free Fire player ID** (8–12 dígitos) validado **server-side** en el callable. **Sin campo de email en la compra** (removido — el usuario está autenticado; notificaciones siempre a `context.auth.token.email`).
- **Cliente — compra**: callable `createDiamondOrder` con `requireVerifiedClient` + transacción Firestore (precio + servicio + saldo **dentro**, descuento con `idempotencyKey` obligatoria) → pedido `pending` + `balanceTransactions` + email "pedido recibido" **a la cuenta** + Telegram admin.
- **Admin — procesamiento**: `processDiamondOrder` con guard `pending→completed|rejected`:
  - `completed`: email de confirmación a la cuenta.
  - `rejected`: **reembolso automático** (`FieldValue.increment` dentro de la transacción, mismo guard) + email de rechazo/reembolso.
- **Historial del usuario**: pedido como PENDIENTE/COMPLETADO/RECHAZADO sin asumir credenciales (R8).
- **Aparición en home**: sección principal junto a los demás servicios del tenant.
- **Aislamiento de distribuidores (server-side)**: excluir `serviceType='diamond'` del catálogo mayorista (`getServices`) **y** rechazarlo en `processBulkPurchase`.
- **Infra**: reglas `diamondOrders`, índices compuestos, templates de email (recibido/completado/rechazado), export en `functions/index.js`.
- **Tests**: integration callables (transacción, gate FF ID, idempotencia, refund, verified-gate, filtro reseller), unit form admin y gate cliente.

### Out of Scope (explicitamente NO se hace)

- **Panel de distribuidores** (`src/pages/reseller/*`, rutas `/r/*`, `ResellerLayout`, `ResellerProtectedRoute`, `CatalogoMayorista`, `processBulkPurchase` salvo el guard mínimo): **off-limits**.
- **Membresías / `durationDays` / `pricing[]`**: no se toca el flujo de suscripciones.
- **Flujo de inventario `purchases`**: no se toca `processPurchase` (salvo el add de `requireVerifiedClient`), stock, extracción ni `PurchaseResult`.
- **Campo de email en la compra de diamantes**: eliminado del alcance (decisión del usuario). No hay `contactEmail`.
- **Paquetes de diamantes múltiples**: 1 servicio = 1 precio; varios valores = varios servicios.
- **Integración con API de Garena**: validación de FF ID por formato; recarga manual (por eso el Telegram).
- **`generateEmailVerificationLink` de Firebase**: **prohibido** — falla silenciosamente en prod (por eso streamcontrol construyó OTP).
- **Merge de credenciales Google ↔ password**: v1 NO vincula cuentas existentes con Google (ver R-B5); sólo error claro.
- **Unificación de rutas de login**: `/login` y `AuthModal` siguen separadas; sólo se comparten componentes.
- **Notificaciones al reseller**: no participa.
- **Auto-cancelación de pedidos pendientes > X días**: fuera de scope (R4 residual).
- **Reescritura de Cypress stale** (`purchase-flow.cy.ts`): sólo si es necesario.
- **Excepción de verificación para admins/resellers**: exentos por diseño (decisión del usuario).

---

## 3. Approach (elegido) + Reuso vs Reimplementación

### WS-A — Opción A: colección dedicada `diamondOrders` + flag `serviceType` (sin cambios respecto de v1)

- `services` gana `serviceType: 'diamond' | 'subscription'` (default `'subscription'`).
- `diamondOrders/{id}`: `tenantId, customerId, customerEmail (cuenta), serviceId, serviceName, price, freeFireId, status ('pending'|'completed'|'rejected'), createdAt, processedAt, processedBy, rejectReason`. **Sin `contactEmail`** (ya no hay email en el gate).
- `createDiamondOrder`: `requireVerifiedClient` + gate FF ID dentro del callable → transacción (precio+servicio+customer dentro, `balance >= price`, descuento con idempotencyKey) → pedido `pending` + `balanceTransactions` → email "recibido" (a `context.auth.token.email`) + Telegram. Fuerzas externas con `Promise.allSettled` fuera de la transacción.
- `processDiamondOrder`: admin/superadmin del tenant + guard `status=='pending'`; rejected → `increment(+price)` + email.
- Alternativas B (reusar `purchases`) y C (patrón `recharges`) descartadas — ver explore.md §3.

### WS-B — Reuso de StreamControl Pro: qué se copia y qué se reimplementa

| Qué | Origen streamcontrol | Destino ejstore | Tipo |
|---|---|---|---|
| Mecanismo OTP (6 díg., SHA-256, TTL 10 min, 5 intentos) | `api/src/otpVerification.ts` (`enviarCodigoOTP`, `verificarCodigoOTP`) | `functions/otp.js` nuevos callables `sendOtpVerification` / `verifyOtpCode` | **Reimplementado** (Express/Vercel → `httpsCallable` v2, región `southamerica-east1`) |
| Rate limit 1/60s por email | Firestore-based en streamcontrol | Redis `rateLimiter` existente, config `otp` (`functions/services/rateLimiter.js`) | **Reimplementado** (no portar limitador Firestore) |
| Envío de email OTP | SMTP propio de streamcontrol | `sendEmail(tenantId, ...)` SMTP por tenant + `buildOtpEmail` (`functions/email.js`) | **Reimplementado** |
| Dual write `emailVerified` (Auth + Firestore) | Admin SDK en Express | Misma lógica dentro de `verifyOtpCode` (Admin SDK en Cloud Functions) | **Reutilizada (lógica)** |
| Estado verificado en cliente | React AuthContext | **Zustand** `authStore` + `useAuth` + `services/auth.ts` — **NO portar AuthContext** | **Reimplementado** |
| Google `signInWithPopup` | `src/contexts/AuthContext.tsx` L309-354 | Wrapper `signInWithGoogle` en `services/auth.ts` + acción Zustand + inyección de `tenantId` (patrón `useAuth.ts:16-29`) | **Reutilizada (patrón)**, adaptado a Zustand/tenant |
| UI: `OtpInput`, `VerificarEmail`, `CooldownButton`, `SuccessCelebration` | `src/components/Auth/*` | Portados/adaptados a Tailwind + i18n del proyecto, usados por **Login.tsx y AuthModal** | **Reutilizada (componentes)** |
| Exención de Google (Firebase ya verifica) | AuthContext | Misma lógica en UI + server (no pedir OTP si `emailVerified`) | **Reutilizada** |

**Decisión de superficie**: componentes compartidos en `/login` (admin/Login.tsx) y `AuthModal` (cliente). Unificar rutas tocaría el router y el manejo de roles (`App.tsx:181+`) — riesgo sin beneficio; lo más simple es compartir componentes.

### Migración de usuarios existentes (opción A — decisión del usuario)

1. Script Admin SDK (`scripts/mark-users-verified.mjs`) con **dry-run** que imprime: total de usuarios, desglose por rol, cuántos quedarían marcados.
2. Ejecución: para cada usuario → `updateUser(uid, { emailVerified: true })` + update doc `customers/{uid}.emailVerified = true`.
3. **Verificación post-migración**: recount == total (cero usuarios `client` sin verificar).
4. **El enforcement se despliega SÓLO después de verificar el paso 3** (orden de deploy: OTP + Google → migración → enforcement). Fallo de migración = usuarios existentes bloqueados del checkout (R-B4).
5. **Rollback de migración**: re-run del script en modo revert (`emailVerified: false`), o revert del deploy de enforcement (el enforcement es el único punto que bloquea).

### Enforcement server-side (gap existente confirmado en código)

Hoy `functions/purchases.js` y `functions/recharges.js` sólo chequean `context.auth` (verificado: `purchases.js:7`, `recharges.js:101/191/295/413` — **cero** chequeos de `email_verified` en todo `functions/`). Se agrega helper compartido `requireVerifiedClient(context)`:

```
if (role ∉ {admin, superadmin, reseller} && context.auth.token.email_verified !== true)
  → failed-precondition "Email no verificado"
```

Aplicado a: `processPurchase`, `createRecharge`, `createDiamondOrder`. El claim del **ID token** es la fuente autoritativa (el doc Firestore es espejo para UI).

### Paso manual de consola (documentar en spec y en checklist de deploy)

- **Habilitar Google provider** en Firebase Console → proyecto **ejstore-web** → Authentication → Sign-in method → Google. Sin esto, `signInWithPopup` falla en prod. *(Manual, no automatizable.)*

---

## 4. Workstreams / Preview de desglose (tasks)

**Orden: WS-B primero (o en paralelo); WS-A depende runtime de usuarios verificados.**

**WS-B — Auth**

1. **Enforcement helper + config**: `requireVerifiedClient` en módulo compartido (`functions/services/`), config `otp` en `rateLimiter.js`. *(Sólo helper + tests; activar en callables después de migración.)*
2. **OTP backend**: `functions/otp.js` — `sendOtpVerification` (rate limit Redis → genera código → hash SHA-256 → doc `otpVerifications` TTL 10 min → `sendEmail` por tenant) y `verifyOtpCode` (chequea TTL/intentos/hash → dual write Auth+Firestore). Export en `index.js`. Template `buildOtpEmail` en `email.js`.
3. **Rules OTP**: `otpVerifications` → `allow read, write: if false` en `firestore.rules`.
4. **OTP UI**: portar/adaptar `OtpInput`, `VerificarEmail`, `CooldownButton` (+ `SuccessCelebration` si aplica) a Tailwind; `OtpVerifyPanel` compartido; wrappers `sendOtp`/`verifyOtp` en `services/auth.ts`; acciones en `authStore` (refresh `getIdToken(true)`).
5. **Google sign-in**: `signInWithGoogle` en `services/auth.ts` (popup + **inyección de tenantId**); `GoogleButton` compartido; alta de doc customer en primer login (role `client`); manejo de `auth/account-exists-with-different-credential` → error claro (R-B5). Conectar en `Login.tsx` **y** `AuthModal.tsx`.
6. **Migración**: `scripts/mark-users-verified.mjs` (dry-run + apply + recount). Ejecutar y verificar conteos **antes** del paso 7.
7. **Activar enforcement**: `requireVerifiedClient` en `processPurchase`, `createRecharge` (+ tests negativos). Exentos admin/reseller/superadmin.
8. **Tests WS-B**: OTP integration (TTL, intentos, rate limit, dual write), enforcement, Google tenantId (emulator), units de UI.

**WS-A — Diamantes** *(desarrollo puede correr en paralelo con WS-B; el gate `requireVerifiedClient` entra con el paso 7)*

9. **Modelo + tipos**: `serviceType` en `services`, tipos `DiamondOrder`, categoría en `src/utils/constants.js`.
10. **Form admin**: condicionar `Services.jsx` (sin durationDays/pricing para diamantes; T&C sí).
11. **Callables**: `functions/diamondOrders.js` — `createDiamondOrder` (gate FF ID + `requireVerifiedClient` + transacción + idempotencia) y `processDiamondOrder` (guard pending + refund). Export en `index.js`.
12. **Templates email**: `buildDiamondOrderReceivedEmail` / `Completed` / `Rejected` (branding por tenant).
13. **Flujo cliente**: gate FF ID en `PurchaseConfirmModal` (sin input de email), `idempotencyKey` por intento, ramificar `Product.jsx` por `serviceType`, wrapper en `marketplace.ts`.
14. **Historial cliente**: pedidos con estados propios en `MisServicios`/`Movimientos` sin asumir credenciales.
15. **Página admin**: `DiamondOrders.tsx`, ruta `/admin/pedidos`, nav.
16. **Aislamiento reseller**: filtrar diamantes en `getServices` + guard en `processBulkPurchase`.
17. **Rules + índices**: `diamondOrders` (create/update sólo CF; read dueño/admin), índices `tenantId+status+createdAt`, `customerId+createdAt`.
18. **Tests WS-A**: integration (gate, idempotencia, saldo insuficiente, confirm guard, refund, filtro reseller, verified-gate), units form/gate, lint/typecheck/test completos.

---

## 5. Affected Areas

| Área | Impacto | Descripción |
|------|---------|-------------|
| `functions/otp.js` | Nuevo | Callables `sendOtpVerification` / `verifyOtpCode` |
| `functions/diamondOrders.js` | Nuevo | Callables `createDiamondOrder` / `processDiamondOrder` |
| `functions/services/rateLimiter.js` | Modificado | Config `otp` (1/60s por email) |
| `functions/services/` (helper nuevo) | Nuevo | `requireVerifiedClient(context)` |
| `functions/purchases.js` | Modificado | `requireVerifiedClient` en `processPurchase` |
| `functions/recharges.js` | Modificado | `requireVerifiedClient` en `createRecharge` |
| `functions/email.js` | Modificado | `buildOtpEmail` + 3 templates diamante |
| `functions/index.js` | Modificado | Export de `otp` y `diamondOrders` |
| `firestore.rules` | Modificado | `otpVerifications` deny-all; `diamondOrders` CF-only |
| `firestore.indexes.json` | Modificado | Índices `diamondOrders` |
| `src/store/authStore.ts` + `src/hooks/useAuth.ts` | Modificado | Acciones Google/OTP + refresh token (Zustand, no AuthContext) |
| `src/services/auth.ts` | Modificado | `signInWithGoogle`, `sendOtp`, `verifyOtp` |
| `src/components/Auth/*` | Nuevo | OtpInput, VerificarEmail/OtpVerifyPanel, CooldownButton, GoogleButton (port de streamcontrol) |
| `src/pages/admin/Login.tsx` + `src/components/AuthModal.tsx` | Modificado | Montar componentes OTP + Google en ambas superficies |
| `src/pages/admin/Services.jsx` | Modificado | Condicionar campos por `serviceType` |
| `src/pages/admin/DiamondOrders.tsx` | Nuevo | Gestión de pedidos |
| `src/pages/Product.jsx`, `PurchaseConfirmModal` | Modificado | Gate FF ID (sin email), idempotencyKey |
| `src/pages/customer/MisServicios.tsx`, `Movimientos.tsx`, `src/types/marketplace.ts` | Modificado | Fila/estado de pedidos diamante |
| `src/services/marketplace.ts`, `src/services/firestore.ts` | Modificado | Wrappers diamante; filtro reseller en `getServices` |
| `src/layouts/AdminLayout.tsx`, `src/App.tsx` | Modificado | Nav + ruta `/admin/pedidos` |
| `scripts/mark-users-verified.mjs` | Nuevo | Migración day-one (dry-run/apply/recount) |

**NO se toca**: `src/pages/reseller/*`, rutas `/r/*`, `ResellerProtectedRoute`, `ResellerLayout`, `processBulkPurchase` (salvo guard), flujo de inventario, `generateEmailVerificationLink`.

---

## 6. Risks & Mitigations

| # | Riesgo | Sev. | Mitigación |
|---|---|---|---|
| R1 | Gate FF ID sólo client-side (bypass vía `httpsCallable` directo) | Alta | Validación **dentro** del callable/transacción → `failed-precondition` si falta/inválido |
| R2 | Doble click = doble descuento | Alta | `idempotencyKey` por intento + `withIdempotency` obligatorio (Redis, patrón existente) |
| R3 | Precio leído fuera de la transacción | Media | Precio + servicio + customer **dentro** de `runTransaction` |
| R4 | Fondos retenidos si admin nunca confirma | Alta | Rechazo → refund con guard. **Residual**: auto-cancelación fuera de scope (documentado en spec) |
| R5 | Confirmación no idempotente (doble click admin) | Alta | Transacción con condición `status=='pending'` para transicionar y para el `increment` del refund |
| R6 | Email silencioso (`sendEmail` traga errores) | Media | Loguear resultado de cada envío; `Promise.allSettled`; no bloquear el flujo por SMTP |
| R7 | Fuga al panel de distribuidores | Alta | Filtro server-side en queries reseller **y** guard en `processBulkPurchase`; tests |
| R8 | `MisServicios` asume credenciales → fila rota | Media | Filtro o fila propia con estado (Pendiente/Completado/Rechazado) |
| R9 | `status:'pending'` fuera del union `Purchase` | Baja | Tipo propio `DiamondOrder`; labels legibles en `Movimientos` |
| R10 | Índices compuestos faltantes | Media | Agregar índices en el mismo cambio; test de queries |
| R11 | FF ID inválido (sin API Garena) | Baja | Validación por formato + copy; admin detecta al recargar y puede rechazar → refund |
| R12 | Timeout del callable por notificaciones | Baja | Notificaciones fuera de transacción con `Promise.allSettled` |
| N1 | Servicio diamante comprado con form viejo cacheado (o docs sin `serviceType`) | Media | Default `'subscription'`; `createDiamondOrder` exige `=='diamond'`, `processPurchase` exige `!='diamond'` |
| N2 | Carrera rechazo-admin vs otras acciones | Baja | Guard `status=='pending'` como única puerta; estados terminales inmutables |
| **B1** | **Nuevo**: usuario sin verificar bypasea gates client-side y compra/recarga igual | **Alta** | `requireVerifiedClient` en **todos** los callables que mueven dinero (purchases, recharges, diamondOrders) con test negativo directo al callable; enforcement **después** de migración |
| **B2** | **Nuevo**: OTP no llega (SMTP tenant mal configurado / `sendEmail` silencioso) → usuario bloqueado del checkout | **Alta** | Loguear resultado de envío OTP (métrica/alerta si falla); copy de error genérico + reintentar con cooldown; checklist "SMTP del tenant OK" antes de enable; migración day-one elimina el problema para usuarios viejos — sólo afecta registros nuevos |
| **B3** | **Nuevo**: doble fuente de verdad de verificación (Auth `emailVerified` vs doc customer) desincronizadas | Media | Dual write en **una sola función** (`verifyOtpCode`); enforcement lee el **claim del ID token** (autoritativo); doc Firestore sólo para UI; refresh `getIdToken(true)` tras verificar |
| **B4** | **Nuevo**: migración fallida = lockout masivo de usuarios existentes | **Alta** | Dry-run + recount verificado (paso 3) **antes** de desplegar enforcement (orden de deploy explícito); rollback = revert enforcement (único punto bloqueante) o re-run revert del script; admin/reseller/superadmin siempre exentos |
| **B5** | **Nuevo**: Google `auth/account-exists-with-different-credential` (cuenta ya existe con password) | Media | **v1 sin merge de credenciales** (decisión): atrapar el error y mostrar mensaje claro ("esta cuenta ya existe; ingresá con tu contraseña"); nunca vincular silenciosamente. Documentado como known limitation |
| **B6** | **Nuevo**: rate limit/brute force del código OTP (6 dígitos) | Media | 5 intentos + TTL 10 min + rate limit Redis 1/60s por email + hash SHA-256 almacenado (nunca el código en claro) |

---

## 7. Rollback Plan

- **WS-A** (casi todo aditivo): quitar rutas/nav/front, des-exportar callables (pedidos huérfanos no rompen), remover reglas/índices. Campo `serviceType` aditivo con default. Único punto no trivial: filtro reseller en `getServices` → revertible por diff.
- **WS-B**:
  - **Enforcement**: es el único punto que bloquea usuarios → revert del deploy de `requireVerifiedClient` restaura el flujo anterior (usuarios "no verificados" vuelven a poder comprar).
  - **Migración**: script en modo revert (`emailVerified: false`) — sólo se usa si se quiere volver al estado previo a la migración; normalmente no hace falta.
  - **OTP/Google**: callables y componentes nuevos → des-exportar/quitar; no afectan flujo password existente.
- **Orden de rollback seguro**: enforcement → migración (si aplica) → UI OTP/Google → callables OTP.

---

## 8. Dependencies

- **Infra existente (reutilizada)**: `sendEmail` + SMTP por tenant (`smtp-{tenantId}`), `sendTelegramAdminNotification` (`tenants/{id}/secrets/telegram.adminChatId`), idempotency Redis, `rateLimiter` Redis, patrones `processRecharge`/`processPurchase`, Admin SDK.
- **Código reusado de streamcontrol** (lógica/componentes, no infra): OTP (`api/src/otpVerification.ts`), Google popup (`AuthContext.tsx` L309-354), UI `OtpInput`/`VerificarEmail`/`CooldownButton`/`SuccessCelebration`.
- **Manual**: habilitar **Google provider** en Firebase Console (proyecto `ejstore-web`).
- **Orden de deploy**: (1) OTP + Google + UI → (2) migración day-one + recount → (3) enforcement `requireVerifiedClient`.
- **Sin dependencias externas nuevas** (sin API de Garena; SMTP/Redis/Telegram ya existentes).

---

## 9. Acceptance Criteria ("done")

**WS-A — Diamantes**

- [ ] Admin crea servicio "diamantes" con nombre, precio COP, descripción y T&C, **sin** duración/planes, y aparece en la home del tenant junto a los demás servicios.
- [ ] Distribuidor **NO** ve el servicio en el catálogo mayorista ni lo compra vía `processBulkPurchase` (server-side, con test).
- [ ] Comprar sin FF ID o con FF ID inválido: el cliente no activa la compra **y** el callable rechaza la llamada (test negativo directo).
- [ ] **No hay input de email en la compra**; las notificaciones (recibido, completado, rechazado) llegan al email de la cuenta del usuario.
- [ ] Doble submit con la misma idempotencyKey descuenta **una sola vez** (test de integración).
- [ ] Compra exitosa: descuento en transacción, pedido `pending`, `balanceTransactions`, email a la cuenta, Telegram al admin del tenant.
- [ ] Pedido aparece como **Pendiente** en el historial del usuario (sin filas rotas).
- [ ] Admin confirma → `completed` + correo a la cuenta. Admin rechaza → refund **exactamente una vez** (guard `pending`) + correo de rechazo.
- [ ] Todo por tenant: servicios, pedidos, emails y Telegram nunca cruzan tiendas (test con 2 tenants).
- [ ] Usuario **sin verificar** no puede crear un pedido diamante: `createDiamondOrder` → `failed-precondition` (test).

**WS-B — Verificación + Google**

- [ ] Registro nuevo → panel OTP: `sendOtpVerification` envía código de 6 dígitos por SMTP del tenant con branding; rate limit 1/60s por email (test); código expira a los 10 min y tras 5 intentos fallidos (test).
- [ ] Código correcto → dual write: Auth `emailVerified=true` **y** doc customer actualizado; ID token refreshed; UI refleja "verificado" (test).
- [ ] Doc `otpVerifications` es inaccesible para el cliente (rules deny-all, test de rules).
- [ ] Google sign-in funciona en **`/login` y en `AuthModal`**: doc customer creado con **tenantId** correcto (test), sin paso OTP (exento).
- [ ] Cuenta existente con password + intento Google → error claro, **sin merge** de credenciales (test de UI del error).
- [ ] **Migración**: todos los usuarios existentes marcados verificados (recount == total, 0 `client` sin verificar) **antes** de activar enforcement; ejecutable en dry-run.
- [ ] Enforcement: `processPurchase`, `createRecharge` y `createDiamondOrder` rechazan a usuarios `client` sin verificar con `failed-precondition`; admin/reseller/superadmin **pasan** (tests positivos y negativos).
- [ ] **Google provider habilitado en consola** (checklist de deploy, verificado a mano en staging).
- [ ] `npm run lint`, `npm run typecheck`, `npm run test:run` (raíz) y `npm run test:all` (functions) en verde; reglas/índices desplegados.

---

## 10. Open Questions

**Ninguna bloqueante (0).** Decisiones del usuario ya incorporadas: COP · reembolso automático al rechazar · notificaciones a la cuenta · por tenant · home normal · sin campo email en compra · T&C sí · FF ID gate server-side · migración opción A (todos verificados day-one) · admin/reseller/superadmin exentos · reuso de streamcontrol sin merge de credenciales Google.

Defaults no bloqueantes (refinables en `sdd-spec`):
- Categoría del servicio diamante en `CATEGORIES` → default: nueva constante `diamantes`.
- Presentación en `MisServicios` → default: fila propia con estado, fuera de la vista de credenciales.
- Expiración/borrado de docs `otpVerificados` vencidos → default: TTL de 10 min usable por `expiresAt` + cleanup opcional (los docs son deny-all, el TTL sólo expira la validez).

---

## 11. Next

→ `sdd-spec` (requirements + scenarios para **ambos** workstreams) → `sdd-design` → `sdd-tasks`.
