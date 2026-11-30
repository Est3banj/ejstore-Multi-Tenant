# A1_AUDIT — Auditoría de solo lectura de la base financiera A1 (API Express)

- **Fecha**: 2026-11-24
- **Commit auditado**: `aff383ff2ddc02d7f0a369588cd3ea9af8ac6c03` (HEAD `feature/landing-page`)
- **Alcance**: las 44 rutas expuestas por `api/src/registry.js` en A1 (los handlers previos montados sobre el runtime Express nuevo). Excluidos `getStockAvailability` y `getPurchaseCredentials` (unidad B, ya auditados) y el monolito legacy de `functions/` salvo cruce de patrones.
- **Método**: revisión estática de registry + handlers + servicios de soporte (`purchaseService`, `idempotencyService`, `inventoryService`, `rateLimiter`, `authVerification`), verificación de contratos front↔API, y ejecución de las suites locales ya instaladas en `tests/security-rules/`. Sin requests a producción, sin datos reales, sin ediciones de código.
- **Reglas**: `firestore.rules` sin tocar — shasum verificado `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c` (baseline dirty intacta).

---

## 1. Dictamen

**NO APTO para publicar como base EXPAND sin remediación previa.**

La serie A1 introduce un runtime Express razonablemente sólido en su capa de borde (CORS con allowlist + `Vary`, envelope de errores, bearer con `verifyIdToken`, JSON limit, `x-powered-by` off, webhook de Telegram con secret + replay + ventana de timestamp), y algunos handlers nuevos (diamantes, OTP, Free Fire) están bien construidos. Pero **cuatro clases de fallos de la auditoría previa quedaron replicadas en los handlers que A1 montó tal cual**, y una de ellas es de explotación directa con dinero real:

1. **Doble aprobación de recarga = crédito infinito** (sin guard de status ni transacción).
2. **Auto-aprobación de recargas por IMAP sin verificar remitente** (email forjado → saldo gratis).
3. **Compra cross-tenant**: `processPurchase`/`processBulkPurchase` nunca validan `service.tenantId` (los diamantes sí lo hacen — la inconsistencia es la prueba).
4. **`adminDeleteResellerByEmail` sin tenant ni rol destino**: cualquier admin puede borrar cualquier cuenta de cualquier tenant por email.

El bloque restante (P1) son las mismas clases conocidas — idempotencia sin uid, precios sin signo, `service.active` ignorado,写 de inventario cross-tenant, balance no transaccional — más dos superficies nuevas (`testEmailConnection` sin autorización, tenant desde payload en recargas/ruleta).

**Condición para declarar APT**: remediar los 4 P0 y al menos los P1 #5–#8, re-ejecutar esta auditoría sobre el diff de remediación, y mantener el gate de reglas (baseline intacta).

---

## 2. Inventario de rutas A1 (44)

`api/src/registry.js` (commit `aff383f`) registra 46 handlers; **2 (`getStockAvailability`, `getPurchaseCredentials`) pertenecen a B-expand** → **44 de A1**:

| Dominio | Rutas (auth) |
|---|---|
| Auth/roles | `getUserRole` (bearer), `createAdmin` (bearer) |
| Cuentas/tickets | `getPublicAccount` (none), `createAccountWithProfiles`, `updateTicketCredentials`, `adminUpdateTicket` (bearer) |
| Saldos admin | `loadCustomerBalance`, `loadResellerBalance`, `createReseller`, `adminDeleteResellerByEmail` (bearer) |
| Email/IMAP | `extraerCodigo`, `saveEmailConfig`, `getEmailConfig`, `testEmailConnection`, `checkEmailStatus`, `getSmtpConfig`, `saveSmtpConfig`, `sendTestEmail` (bearer) |
| OTP | `sendOtpVerification`, `verifyOtpCode` (bearer) |
| Compras | `processPurchase`, `processBulkPurchase`, `createDiamondOrder`, `processDiamondOrder` (bearer) |
| Verificación FF | `verifyFreeFireId` (bearer) |
| Recargas | `createRechargeRequest`, `processRecharge`, `checkRechargePayment`, `getRechargeHistory` (bearer) |
| Ruleta | `notifyPrizeWon`, `processSpin` (bearer) |
| Telegram | `generateTelegramToken`, `checkTelegramStatus`, `sendTestTelegram` (bearer), `telegramWebhook` (none, raw) |
| Tenants | `createSuperadminBootstrap`, `setTenantClaims`, `createTenant`, `verifyTenantAccess` (bearer) |
| Triggers expuestos | `onUsuarioCreado`, `onNuevaRecarga`, `onTicketCreated`, `onTicketUpdated` (bearer) |
| Público | `getPublicStats` (none) |

Excluida del routing: `migrateCustomersTenantId` (`EXCLUDED_ROUTES` → 404). Nota: producción (dpl `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`) aún corre el registry viejo de 37 Cloud Functions — estos hallazgos son del código en rama, no de producción.

---

## 3. Hallazgos priorizados

### P0 — Remediación bloqueante

| # | Archivo:línea | Hallazgo | Impacto | Escenario | Corrección acotada (no implementada) |
|---|---|---|---|---|---|
| **P0-1** | `functions/recharges.js:376-415` (`processRecharge`) | Aprobar una recarga **no verifica `rechargeData.status === 'pending'`** y el update de status + `balance.increment(...)` son dos operaciones **no transaccionales** (líneas 402 y 413-415) | **Duplicación de dinero**: cada replay de `action:'approve'` creditúa el saldo otra vez | Admin (o admin comprometido) aprueba dos veces, o doble click + retry de red → saldo del cliente creditúa 2×/N× el monto | Envolver status-update + increment en `db.runTransaction` con guard `status == 'pending'` como precondition del update (mismo patrón que `processDiamondOrder` `diamondOrders.js:324`) |
| **P0-2** | `functions/recharges.js:529-558` + `matchPayment` `:118-149` (`checkRechargePayment`) | Auto-aprobación IMAP: busca en el inbox y decide por **cuerpo del email** (nombre con match difuso `includes` bidireccional + monto con tolerancia ±200). **No verifica remitente** (From/Domain) ni que el email sea de una entidad bancaria | **Saldo gratis**: forjar un email al buzón de pagos = aprobar la propia recarga sin pagar | Atacante crea recarga pendiente con `customerName`/`amount` que controla → envía email al buzón de pagos del tenant con "Recibiste un pago de … por $…" → llama `checkRechargePayment` (es owner) → auto-approve + increment | Exigir remitente en allowlist/verificado (SPF/DKIM o `From` conocido del banco) y tolerancia de monto 0; fallback: dejar auto-approve solo con confirmación admin. Además llevar update+increment a una transacción con guard de status (ver P0-1) |
| **P0-3** | `functions/services/purchaseService.js:31-69` (`processPurchase`) y `:217-250` (`processBulkPurchase`) | El servicio se lee por `serviceId` **sin validar `serviceData.tenantId === tenantId`** (ni `resellerData.tenantId` en bulk). El único gate de tenant es `customerData.tenantId !== tenantId` (línea 62), que no protege el recurso comprado. Contraste: `createDiamondOrder` **sí** valida (`functions/diamondOrders.js:118-121`) | **Cross-tenant**: comprar/drenar stock y credenciales de un tenant con saldo de otro; en bulk, debitar el reseller del atacante por inventario ajeno | Cliente del tenant A pasa `tenantId=A` (su doc calza) + `serviceId` de un servicio del tenant B → transacción exitosa: perfil de B marcado `sold`, saldo de A debitado, credencial de B entregada | Añadir en ambas funciones, antes de tocar stock: `if (serviceData.tenantId !== tenantId) throw PERMISSION_DENIED` (paridad con DD8 de diamantes); en bulk sumar check de `resellerData.tenantId === tenantId` |
| **P0-4** | `functions/admin.js:151-175` (`adminDeleteResellerByEmail`) | Solo pide rol admin/superadmin; **no valida tenant del objetivo ni que el email sea un reseller** — `getUserByEmail` + `deleteUser` + borrar docs de `resellers`/`users` | **Cross-tenant destructivo**: un admin de tenant A borra cuentas (incluidos admins/superadmins/customers) de cualquier tenant conocido su email | Admin de "tienda-a" llama con el email del superadmin → cuenta Auth + docs eliminados (`Promise.allSettled`, sin rollback) | Exigir: target existe → `role == 'reseller'` y `targetClaims.tenantId == callerTenantId` (salvo superadmin); eliminar o gatear el endpoint "TEMPORAL" antes de EXPAND |

### P1 — Antes de exponer la base como EXPAND

| # | Archivo:línea | Hallazgo | Impacto | Escenario | Corrección acotada |
|---|---|---|---|---|---|
| **P1-5** | `functions/services/idempotencyService.js:9-11` + `functions/purchases.js:16,93` + `functions/services/purchaseService.js:194-198,470-474` + front `src/pages/Product.jsx:161-164`, `src/pages/reseller/CatalogoMayorista.tsx:140-145` | Namespace de idempotencia **`tenantId:key` sin uid ni operación**; `idempotencyKey` es **opcional** en purchase/bulk; el front **no la envía** en compra directa ni en bulk (diamantes sí la exigen) | (a) Replay cross-user dentro del tenant: B reutiliza la key de A y recibe el **resultado cacheado de A (incluye credencial)** sin pagar. (b) Colisión purchase↔diamond con la misma key. (c) Doble clic/retry red = doble cargo sin dedupe | Ver conocido previo "idempotency tenant+key sin uid/operation" y "purchases handler idempotencyKey" — **replicados en A1** | Namespace `${uid}:${operation}:${tenantId}:${key}`; hacer `idempotencyKey` obligatoria en purchase/bulk (paridad con `createDiamondOrder` `diamondOrders.js:77-85`) y enviarla desde ambos flujos front |
| **P1-6** | `functions/services/purchaseService.js:41` (`price = promotionalPrice \|\| price`) y `:230-233` (`wholesalePrice`) | Precios **sin validar tipo ni signo** (reglas de Firestore solo exigen `price > 0`; `promotionalPrice`/`wholesalePrice` no se validan) | Precio negativo → `currentBalance - price` **aumenta** el saldo en cada compra; en bulk, `totalPrice` negativo creditúa al reseller | Admin (o write comprometida) setea `promotionalPrice = -5000` → cada compra otorga $5.000 | Validar en server: `Number.isFinite(p) && p > 0` para price/promotionalPrice/wholesalePrice antes de la transacción; rechazar `promotionalPrice` presente pero inválido (no fallback silencioso) |
| **P1-7** | `functions/services/purchaseService.js:31-46,217-228` | **`service.active` nunca se verifica** en purchase/bulk (diamantes sí: `diamondOrders.js:122-125`) | Servicios desactivados siguen vendibles; desactivar no detiene ventas | Admin desactiva un servicio → los clientes siguen comprándolo vía API | `if (serviceData.active === false) throw SERVICIO_NO_DISPONIBLE` en ambas funciones antes de stock (ver conocido previo "service.active no verificado" — replicado) |
| **P1-8** | `functions/accounts.js:165-231` (`createAccountWithProfiles`) | Valida `claims.tenantId === tenantId` del payload pero **nunca lee el service para confirmar `service.tenantId === tenantId`** | Cross-tenant write de inventario: inyectar cuentas con credenciales que el atacante controla en el servicio de otro tenant → phishing/ takeover de lo que ese tenant vende | Admin de A pasa `tenantId=A` + `serviceId` de B → batch crea `services/{B}/accounts/{…}` con password conocida por A | Leer `services/{serviceId}` y exigir `service.tenantId === tenantId` antes del batch |
| **P1-9** | `functions/email-imap.js:350-390` (`testEmailConnection`) | **Sin chequeo de rol/tenant** (solo `context.auth`): cualquier usuario autenticado hace que el server conecte a `host`/`port` arbitrarios | SSRF autenticado acotado a TLS (`secure:true`, `rejectUnauthorized:true`) + **oracle de fingerprinting** vía `err.message` (ECONNREFUSED vs handshake) + testing de credenciales contra infra interna | Customer normal prueba `host=10.x.x.x`, `port=443` → mapea la red interna del proyecto | Exigir rol admin/superadmin (paridad con `checkEmailStatus` `:392-398`); no devolver `err.message` crudo |
| **P1-10** | `functions/recharges.js:204-247` (`createRechargeRequest`) | Si el customer doc no tiene `tenantId`, se adopta el **`tenantId` del payload sin validar pertenencia**, y luego se hace **backfill** del doc del customer con ese tenant | **Hijack de tenant**: el atacante queda asignado al tenant elegido → pasa el gate de tenant de compras/ruleta de esa tienda | Customer sin `tenantId` (o inexistente) envía `tenantId="tienda-victima"` → recarga creada en esa tienda + `customers/{uid}.tenantId` escrito (`:243`) | Validar pertenencia (claim del token o sesión de registro del tenant); el payload solo puede usarse si existe vínculo verificable; no persistir backfill desde payload no validado |
| **P1-11** | `functions/roulette.js:148,172-174,279` (`processSpin`) | `tenantId = data.tenantId \|\| claims.tenantId` y el gate `customer.tenantId && customer.tenantId !== tenantId` **no aplica si el customer no tiene tenantId** | Cross-tenant write: decrementa `prizes` (stock de premios) y gasta en la config de otro tenant | Customer sin `tenantId` manda `tenantId` de la tienda B → transacción actualiza `rouletteConfig/{B}` (`:279`) | Exigir tenant resuelto de claim/doc con precedencia server; sin tenant → rechazar (no aceptar payload libre) |
| **P1-12** | `functions/admin.js:50-53` (`loadCustomerBalance`) y `:214-219` (`loadResellerBalance`) | Read-modify-write de `balance` **sin transacción** + `balanceTransactions.add` posterior no atómico; también falta `tenantId` en el doc ledger (`:55-62`, `:221-228`) | Lost update entre cargas concurrentes (una carga se pierde); ledger inconsistente e inqueryable por tenant vía rules | Dos admins cargan a la vez → ambos leen el mismo balance → una carga desaparece | `runTransaction` con read fresco + `FieldValue.increment`; escribir `tenantId` en el ledger en la misma transacción (clase conocida "no transaccionales" — replicada) |

### P2 — Deuda, no bloqueante

| # | Archivo:línea | Hallazgo | Impacto / corrección acotada |
|---|---|---|---|
| **P2-13** | `functions/services/rateLimiter.js:8-49` (configs) vs uso real | Las configs `purchase`/`recharge`/`auth`/`webhook` **nunca se aplican**: solo `otp` y `ffverify` usan `slidingWindowRateLimit` (`otp.js:64-65`, `verifyFreeFireId.js:126-127`) | Endpoints sensibles sin rate limit pese a tener infra lista. Aplicar `rateLimitMiddleware` en `processPurchase`, `processBulkPurchase`, `createRechargeRequest`, `processRecharge` |
| **P2-14** | `functions/tenants.js:38,74,116,177` | `throw new HttpsError('internal', error.message)` devuelve el **error crudo del Admin SDK/Firestore** al cliente | Clase conocida "errores que devuelven datos" — replicada. Mensaje genérico + log server-side |
| **P2-15** | `api/src/registry.js:104-107` (`onNuevaRecarga`, `onTicketCreated`, `onTicketUpdated`, `onUsuarioCreado`) | Triggers internos expuestos como rutas bearer a **cualquier usuario autenticado** | Abuso: forzar notificaciones Telegram/email (una vez por doc por los guards `notifiedAt`). Mover a server-internal o exigir rol admin |
| **P2-16** | `functions/email.js:396-403` (`getSmtpConfigCallable`) | Devuelve el doc SMTP **con `pass` en claro** al cliente, mientras `getEmailConfig` (`email-imap.js:341-345`) sí oculta con `hasPassword` | Exfil vía XSS del panel admin. Devolver solo `hasPassword`/`user`, nunca `pass` |
| **P2-17** | `functions/accounts.js:9-153` (`getPublicAccount`) vs `firestore.rules:300-315` | El handler **no devuelve `credential`** (genera un código fake), pero las reglas permiten `public_links/{id}` `get: if true` → el portador del token lee la **password real vía SDK directo** | Divergencia de contrato: o el handler expone (con control), o las reglas dejan de servir `credential` (server-only). El token (40 chars, `generateSecureToken(20)`) no es brute-forceable; el riesgo es el diseño, no la entropía |

---

## 4. Handlers que pasaron sin hallazgos graves

- **Sólidos (referencia de calidad interna)**: `createDiamondOrder` / `processDiamondOrder` — tenant, `active`, signo de precio, idempotencia obligatoria, doc-ID determinista, guard de estado, refund transaccional (`diamondOrders.js`). `verifyFreeFireId` — rate limit, sin key en errores. `sendOtpVerification`/`verifyOtpCode` — hash, TTL, attempts, uid-binding, rate limit (P2 menor: incremento de `attempts` no transaccional, race). `getPublicStats` — solo entero, cache. `notifyPrizeWon` — ownership check. `getRechargeHistory` — filtrado por rol/owner sin fuga cross-tenant. `telegramWebhook` — secret timing-safe + fail-closed, replay, ventana de timestamp. `getUserRole`, `createAdmin` (con rollback), `verifyTenantAccess`, `createTenant`, `createSuperadminBootstrap`, `setTenantClaims` (gate superadmin correcto; P2-14 aplica al catch). `updateTicketCredentials`/`adminUpdateTicket` — tenant checks en ticket y purchase. `saveEmailConfig`/`getEmailConfig`/`checkEmailStatus` — rol+tenant. `createReseller` — comisión validada. `checkTelegramStatus`/`sendTestTelegram`/`generateTelegramToken` — rol-correcto (rate limit de generación de tokens sería deseable, no llegó a hallazgo). `getStockAvailability`/`getPurchaseCredentials` — fuera de alcance (B).
- **Aceptados con matices P2**: `extraerCodigo` (ownership correcto; el buzón es compartido por diseño del producto), `sendTestEmail` (rol ok; `err.message` menor).

---

## 5. Verificación dinámica

| Suite | Resultado |
|---|---|
| `tests/security-rules` → `test:handlers` (availability, loopback-only) | **14/14 pass** |
| `tests/security-rules` → `test:runtime` (express runtime, CORS, no-store, envelope) | **15/15 pass** |
| `api/tests` (`auth`, `cors`, `envelope`, `error-map`, `registry`) | **No ejecutadas** — `api/node_modules` ausente (sin install por la orden de no-build) |
| `functions/tests` | **No ejecutadas** — `functions/node_modules` ausente |
| Requests a producción / datos reales | **Ninguno** (por diseño) |

Los tests que sí corren confirman el contrato de borde (envelope, CORS, no-store de credenciales, registry bindings) — **no** cubren los P0 de lógica financiera, que son de naturaleza transaccional/estado.

---

## 6. Límites de la auditoría

- Estática + suites locales ya instaladas; sin fuzzing de autenticación ni entorno con usuarios/tenants reales.
- No se re-auditaron B (`getStockAvailability`, `getPurchaseCredentials`, CORS admin, `no-store`) ni C/D; no se re-auditó el monolito legacy de `functions/` completo — solo el cruce de patrones conocidos contra los 44 handlers de A1.
- `firestore.rules` se usó solo como contexto de defensa en profundidad (baseline dirty sin tocar); su auditoría completa es unidad aparte.
- El flujo IMAP real (P0-2) se evaluó estáticamente; la explotación supone acceso de escritura al buzón de pagos del tenant (vía spoofing/relé externo), no se intentó.
- Cobertura de tests de handlers A1 en CI (122/122) no sustituye tests de las invariantes financieras aquí listadas — se recomienda cubrir P0-1/P0-3 con tests transaccionales en la unidad de remediación.

---

## 7. Estado git verificado

- Branch: `feature/landing-page` @ `aff383f` (push a origin OK), sin cambios de código introducidos por esta auditoría.
- Único archivo nuevo/modificado por esta unidad: **`tests/security-rules/review/A1_AUDIT.md`** (este documento).
- `firestore.rules` y `firebase.json`: **sin modificar** (shasum baseline `c24b7c5f…` verificado).
- Engram: no disponible en esta sesión → hallazgos persistidos íntegramente en este .md.
