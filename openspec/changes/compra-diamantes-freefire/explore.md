# Exploration: Servicio de compra de diamantes Free Fire

- **Change**: `compra-diamantes-freefire`
- **Phase**: `sdd-explore` (read-only investigation, no code written)
- **Backend**: fallback `openspec` (engram `mem_save` no disponible en esta sesión; no existía `openspec/` previo)

---

## 1. Current State (cómo funciona hoy)

### 1.1 Modelo de servicios en Firestore

- Colección top-level `services/{serviceId}` con `tenantId` (multi-tenant por tienda).
- Campos reales guardados por el admin (`src/pages/admin/Services.jsx:238-253` → `src/services/firestore.ts:159` `createService`):
  `name, description, price, promotionalPrice, wholesalePrice, category, image, active, isPopular, hasCodeExtraction, durationDays, benefits[], pricing[], terms, tenantId, createdAt, updatedAt`.
- **Ojo**: en Firestore el campo es `active`; el cliente lo mapea a `isActive` (`firestore.ts:52`).
- `durationDays` es el campo de "duración de membresía" que el usuario **NO** quiere para diamantes (no es membresía, es único).
- `pricing[]` ({months, price}) define planes mensuales — tampoco aplica a diamantes (Producto.jsx multiplica `finalPrice * selectedPlan.months`).
- `hasCodeExtraction` es el precedente de "flag que cambia el comportamiento del flujo de compra" sin crear otra colección.
- Categorías: `CATEGORIES` en `src/utils/constants.js:3` → `pantallas, cuentas, musica-video, tv-deportes, combos` (no hay categoría diamantes).
- El catálogo es **por tenant** (query `where('tenantId','==',tenantId)`). No existe catálogo global compartido.

### 1.2 Panel de admin

- Rutas en `src/App.tsx:136-160` (`/admin/*`), nav en `src/layouts/AdminLayout.tsx:35-50`.
- `/admin/services` → `src/pages/admin/Services.jsx` (884 líneas): modal único de creación/edición con los campos listados arriba, incluido input "Días de Servicio" (`Services.jsx:486-498`) y textarea "Términos y Condiciones" (`:622-634`).
- Patrón de página-lista con pestañas de estado + acciones: `/admin/recargas` → `src/pages/admin/Recharges.tsx` (tabs `all|pending|approved|rejected`, botones Aprobar/Rechazar que llaman `httpsCallable('processRecharge')`, `Recharges.tsx:97-127`). **Este es el patrón a copiar para "pedidos pendientes"**.

### 1.3 Flujo de compra del usuario final (hoy)

1. `Home.jsx` lista servicios desde `useApp()` (todos los activos del tenant) → `ServiceCard` → ruta `/servicio/:id` (`Product.jsx`).
2. `Product.jsx` exige checkbox de términos + `PurchaseConfirmModal` (muestra saldo, precio, términos del servicio, botón "Recargar saldo" si no alcanza).
3. `handleDirectPurchase` (`Product.jsx:119`) → `processPurchase({serviceId, tenantId})` en `src/services/marketplace.ts:270` → callable `processPurchase` (`functions/purchases.js:6`).
4. `functions/services/purchaseService.js:17` `processPurchase`:
   - valida `idempotencyKey` (Redis, `idempotencyService.js`, TTL 24h, `SET NX`);
   - **transacción Firestore**: lee customer + service, chequea `balance >= price`, selecciona inventario (accounts/profiles), descuenta saldo (`balance: currentBalance - price`), marca stock vendido, escribe `purchases` con `status: 'active'`;
   - fuera de transacción: escribe `balanceTransactions` (type `purchase`, monto negativo) y llama `sendPurchaseNotifications`.
5. **No recibe playerId ni email de Free Fire en ningún punto.** El email sale de `context.auth.token.email`.
6. Notificaciones (`functions/services/notificationService.js:4`): email "Compra Exitosa" al cliente + Telegram al admin de la tienda, en paralelo con `Promise.allSettled`.
7. Resultado: navega a `/compra-exitosa/:purchaseId` (`PurchaseResult.tsx`).

### 1.4 Historial / estados de pedidos

- Colección `purchases`: `status: 'active' | 'expired' | 'refunded' | 'cancelled'` (`src/types/marketplace.ts:59`). **No existe estado `pending` en purchases.**
- No existen colecciones `pedidos` ni `orders` (grep negativo en src + functions).
- Historial del cliente: `getPurchases(uid)` (`marketplace.ts:223`, query `customerId == uid`) → `MisServicios.tsx` que **construye filas asumiendo credenciales/perfiles** (`MisServicios.tsx:139-184`: `accountId`, `credential.email/password`, `profiles[]`). Un pedido diamantes sin credenciales renderiza filas vacías/rotas.
- `Movimientos.tsx` (tab de MisServicios) muestra las compras con `status === 'active' ? 'Activo' : status` — un `pending` aparecería como texto crudo.
- `PerfilTab.tsx` lee `balanceTransactions` (historial de saldo).

### 1.5 Infraestructura de email

- `functions/email.js:216` `sendEmail(tenantId, to, subject, html)`: plantilla base `buildEmail` (branding del tenant) + SMTP pool por tenant (secreto `smtp-{tenantId}` vía Secret Manager / `tenants/{id}/secrets/smtp`).
- Templates existentes: `buildPurchaseEmail`, `buildRechargeApprovedEmail`, `buildRechargeRejectedEmail`, `buildTicketResponseEmail`.
- **Gotcha**: `sendEmail` hace `catch` y solo loguea — fallas SMTP son silenciosas (nunca lanza). Sin retry ni cola.
- `email-imap.js` es sólo para auto-verificación de pagos de recargas (no aplica acá).

### 1.6 Telegram

- `functions/telegram.js:28` `sendTelegramAdminNotification(tenantId, msg)` → lee `tenants/{tenantId}/secrets/telegram.adminChatId` (vínculo hecho por el admin con token `/start`, webhook en `telegramWebhook`).
- **"Mi Telegram" del usuario = el chat vinculado como admin de su tenant. No hay que configurar nada nuevo** si él es admin de la tienda donde se crea el servicio.
- Reseller tiene su propio chat (`resellers/{uid}.telegramChatId`) — no debe recibir notificaciones de diamantes (y de todas formas no participa).

### 1.7 Patrón "admin confirma X" (el más parecido)

`functions/recharges.js:190` `processRecharge` (callable, sólo admin/superadmin, chequeo de tenant):
1. lee doc → valida tenant → actualiza `status` (`approved|rejected`) + `processedAt` + `processedBy`;
2. si aprueba: `balance: FieldValue.increment(amount)` (fuera de transacción — ver riesgos);
3. notificación in-app (`notifications` collection);
4. Telegram al admin;
5. email al cliente (`buildRechargeApprovedEmail` / `buildRechargeRejectedEmail`).

Además `onNewRecharge` (`recharges.js:159`) es trigger `onCreate` que dispara el Telegram de "nueva solicitud".

### 1.8 Reglas e índices

- `firestore.rules`:
  - `services`: read pública, create/update admin del tenant (OK para el nuevo servicio — se crea con los mismos 4 campos).
  - `purchases`: `create/update: false` (sólo Cloud Functions) — patrón correcto para pedidos.
  - `recharges`: `create: request.auth != null` (el cliente crea su propia solicitud), read sólo admin o dueño.
  - No existe regla para una colección de pedidos diamantes → hay que agregarla (ver §3).
- `firestore.indexes.json`: índices compuestos para `recharges (tenantId+createdAt, userId+createdAt)`, `purchases (customerId+type+createdAt)`, `balanceTransactions (customerId+createdAt)`. Una colección nueva con esas queries **necesita índices compuestos nuevos**.

### 1.9 Panel de distribuidores (OFF-LIMITS) y puntos de fuga

Archivos/rutas que NO se tocan:
- `src/pages/reseller/*` (`ResellerDashboard`, `CatalogoMayorista`, `MisClientes`, `ConsultarCodigo`, `MisReportes`, `Perfil`, `ResellerReportar`, `ResellerPurchaseConfirmModal`, `ResellerPurchaseSuccessModal`), rutas `/r/*` en `App.tsx:91-106`, `ResellerProtectedRoute`, `ResellerLayout`.
- `functions/purchases.js` `processBulkPurchase` + `processBulkPurchase` en `purchaseService.js` (salvo el guard mínimo de abajo).

**Pero hay 3 fugas reales hacia el panel de distribuidores si no se filtra:**
1. `CatalogoMayorista.tsx` usa `getServices(tenantId)` (firestore.ts:30) que devuelve **todos** los servicios activos del tenant → el servicio de diamantes aparecería en el catálogo mayorista con precio mayorista y botón de compra masiva.
2. `ResellerDashboard` también consume servicios del tenant.
3. `processBulkPurchase` (server) aceptaría cualquier `serviceId` del tenant → un distribuidor podría comprar diamantes al por mayor.

Filtro requerido (server-side, no sólo visual): excluir servicios tipo diamantes en `getServices`/queries usadas por resellers Y rechazar en `processBulkPurchase`.

### 1.10 Tests existentes relevantes

- Cypress: `cypress/e2e/purchase-flow.cy.ts`, `purchase.cy.ts`, `recharge-flow.cy.ts`, `admin-flow.cy.ts`. **Gotcha**: `purchase-flow.cy.ts` usa `[data-testid="service-card"]`, `[data-testid="purchase-button"]`, `[data-testid="confirm-purchase"]` que **no existen** en `ServiceCard.tsx`/`Product.jsx` (grep negativo) → ese test está stale/fuera de sincronía. No sirve como red de seguridad sin reescribirlo.
- Functions: `functions/tests/integration/purchases.test.js`, `recharges.test.js` (patrones a replicar con emuladores).
- Vitest: `src/test/ServicesForm.test.tsx`, `ServiceCard.test.tsx`, `src/services/marketplace.test.ts`, `src/test/integrations/marketplace-emulator.test.ts`.
- Comandos: root `npm run test:run` / `npm run lint` / `npm run typecheck`; functions `npm run test:all`.

---

## 2. Análisis de gaps y riesgos

| # | Riesko / Gap | Detalle técnico | Severidad |
|---|---|---|---|
| R1 | **Gate Free Fire ID + email sólo en cliente** | Si sólo se valida en el modal, cualquiera llama `processPurchase`/nuevo callable por `httpsCallable` sin pasar los datos. Debe validarse (formato FF ID, email con regex, ambos requeridos) **en el callable, dentro de la transacción**. | Alta |
| R2 | **Doble click / doble envío = doble descuento** | Hoy `processPurchase` sólo usa idempotency si el cliente manda `idempotencyKey` (y `Product.jsx` **no lo manda** — ver `Product.jsx:123`). El flujo nuevo debe **generar la key en el cliente por intento** y usar `withIdempotency` obligatoriamente. | Alta |
| R3 | **Precio leído fuera de la transacción** | `purchaseService.js:39-42` lee el precio con `get()` previo y lo usa dentro de `runTransaction`. En el flujo nuevo leer precio + customer + servicio **dentro** de la transacción (o acceptar el riesgo documentado). | Media |
| R4 | **Descuento sin pedido (fondos retenidos)** | Se descuenta al crear el pedido y el admin confirma después. Si el admin nunca confirma: saldo perdido, usuario sin diamantes, sin correo de "completado". **Falta política de cancelación/reembolso** (patrón `reject` de recharges pero al revés: devolver saldo). Debe existir acción "rechazar → incrementar saldo de vuelta + email". | Alta |
| R5 | **Confirmación no idempotente** | `processRecharge` actualiza status sin chequear `status == 'pending'` previo → doble click de "Confirmar" puede... (en recharges incrementa saldo 2 veces si hay race entre dos admins). En diamantes: `increment` sólo dentro de transacción con condición `status == 'pending'`. | Alta |
| R6 | **Email silencioso** | `sendEmail` traga errores → "el usuario no recibió el correo" es indistinguible de "SMTP mal configurado". Mitigación: loguear + opcionalmente reintentar, y decirle al admin en el flujo. | Media |
| R7 | **Fuga al panel de distribuidores** | §1.9: catálogo mayorista + `processBulkPurchase`. | Alta |
| R8 | **MisServicios rompe con pedidos sin credenciales** | `rows` asume `credential/profiles`; pedido diamantes renderiza vacío. Hay que filtrar pedidos diamantes de esa vista o darles fila propia (estado "Pendiente/Completado"). | Media |
| R9 | **`status: 'pending'` fuera del union type** | `types/marketplace.ts:59` no lo incluye; `Movimientos.tsx` lo mostraría crudo. | Baja |
| R10 | **Índices compuestos faltantes** | Queries nuevas (tenantId+status+createdAt, customerId+status+createdAt) rompen con "The query requires an index" si no se agregan a `firestore.indexes.json`. | Media |
| R11 | **Correo de Free Fire ≠ correo de la cuenta** | El usuario pide email "del pedido"; puede diferir del email de auth. Si se guarda en el pedido, hay que decidir si se usa para notificar (probablemente sí, es el que pidió). Validarlo server-side. | Baja |
| R12 | **ID Free Fire inválido** | No hay API de Garena en el proyecto. Sólo validación de formato (típicamente 8-12 dígitos). El admin hace la recarga manual y detecta el error. Considerar nota "el ID es tu ID de jugador de Free Fire" en el formulario. | Baja |
| R13 | **Rendimiento/timeout** | El callable debe ser corto (crear pedido + 2 notificaciones). Las notificaciones fuera de la transacción, con `Promise.allSettled` (patrón existente). | Baja |

---

## 3. Alternativas con tradeoffs

### Opción A — Nuevo flujo dedicado: colección `diamondOrders` + flag `serviceType` en `services` (RECOMENDADA)

- `services` gana `serviceType: 'diamond' | 'subscription'` (o `isDiamond: true`) y el form admin deja de pedir `durationDays`/`pricing` para ese tipo.
- Nueva colección `diamondOrders/{id}`: `tenantId, customerId, customerEmail, serviceId, serviceName, price, freeFireId, contactEmail, status ('pending'|'completed'|'rejected'), createdAt, processedAt, processedBy, rejectReason`.
- Callable `createDiamondOrder` (transacción: valida gate + lee precio dentro + descuenta saldo + escribe pedido + `balanceTransactions`), `processDiamondOrder` (admin: pending→completed/rejected, con guard de transición), triggers `onCreate` → Telegram.
- Admin: nueva página `/admin/pedidos` (copia de `Recharges.tsx`).
- Cliente: gate FF ID + email en `PurchaseConfirmModal` (o modal propio), historial nuevo en MisServicios/Movimientos.

| Pros | Cons | Esfuerzo |
|---|---|---|
| No contamina `purchases` ni su lógica de inventario/credenciales | Colección + reglas + índices nuevos | Medio-Alto |
| Reglas limpias: create sólo vía CF, read cliente dueño + admin tenant | Hay que tocar `Product.jsx` para ramificar por tipo de servicio | |
| No rompe `MisServicios`/bulk purchase por accidente | Requiere filtrar catálogo reseller (fuga §1.9) | |
| Estados propios (`pending/completed/rejected`) sin pisar el union de `Purchase` | | |

### Opción B — Reutilizar `purchases` con `type: 'diamond'` y `status: 'pending'`

- Escribir en la misma colección con campos extra (`freeFireId`, `contactEmail`) y estado `pending`.

| Pros | Cons | Esfuerzo |
|---|---|---|
| Historial gratis en `getPurchases` (customerId) + reglas e índices ya existentes | `purchaseService` es inventario-driven: habría que bifurcar dentro o crear callable separado que escriba igual | Medio |
| Menos colecciones | `MisServicios` rompe (R8), `Movimientos` muestra estado crudo, `PurchaseResult` busca credenciales | |
| | `processBulkPurchase`/extraction/links podrían tocar documentos diamantes por error | |
| | El union type de status hay que extenderlo igual | |

### Opción C — Reutilizar el flujo de `recharges` casi tal cual (cliente crea doc, admin aprueba)

- El cliente crearía el pedido directo con reglas tipo `recharges` (create: auth), luego admin aprueba.

| Pros | Cons | Esfuerzo |
|---|---|---|
| Reglas simples, patrón ya probado | **Descuento de saldo quedaría fuera de transacción** (como `processRecharge` hoy) → race de doble compra con saldo insuficiente | Bajo |
| Menos código callable | El gate FF ID/email sería sólo client-side salvo que igual agreguemos callable → pierde la ventaja | |
| | Menos control de idempotencia | |

**Recomendación: Opción A**, tomando de la Opción C el patrón de UI/estado y de la Opción A la transacción server-side con gate validado (R1, R2, R5). Es la única que cumple "sin esos datos no se permite la compra" de verdad (server-side) sin tocar el flujo de inventario existente ni el panel de distribuidores.

---

## 4. Affected Areas (archivos a tocar, estimado)

**Admin**
- `src/pages/admin/Services.jsx` — condicionar campos: sin `durationDays`/`pricing` cuando el servicio es diamante (o form simplificado).
- `src/pages/admin/DiamondOrders.tsx` (nuevo) — lista de pedidos, tabs pendiente/completado/rechazado, botones Confirmar/Rechazar.
- `src/layouts/AdminLayout.tsx` + `src/App.tsx` — nav item y ruta `/admin/pedidos`.
- `src/utils/constants.js` — nueva categoría o constante de tipo.

**Cliente**
- `src/pages/Product.jsx` — gate FF ID + email antes de comprar; pasar datos + `idempotencyKey` al callable; ocultar planes mensuales para diamantes.
- `src/components/PurchaseConfirmModal.tsx` (o modal nuevo) — inputs FF ID/email con validación.
- `src/pages/customer/MisServicios.tsx`, `Movimientos.tsx`, `src/types/marketplace.ts` — mostrar pedidos diamantes con estados.
- `src/services/marketplace.ts` — wrappers `createDiamondOrder`, `getDiamondOrders`.
- `src/services/firestore.ts` — **filtrar** diamantes en `getServices` (fuga reseller) o parametrizar.

**Functions**
- `functions/diamondOrders.js` (nuevo) — `createDiamondOrder`, `processDiamondOrder` (+ opcional trigger `onCreate` Telegram).
- `functions/services/notificationService.js` o módulo nuevo — email "pedido recibido (pendiente)" y "pedido completado"; Telegram al admin.
- `functions/email.js` — `buildDiamondOrderReceivedEmail`, `buildDiamondOrderCompletedEmail`.
- `functions/purchases.js` (`processBulkPurchase`) — rechazar servicios diamantes (guard mínimo).
- `functions/index.js` — exportar el módulo nuevo.

**Infra**
- `firestore.rules` — reglas `diamondOrders` (create/update sólo CF; read: dueño o admin del tenant).
- `firestore.indexes.json` — índices `diamondOrders` (tenantId+status+createdAt, customerId+createdAt).

**Tests**
- `functions/tests/integration/diamondOrders.test.js` (nuevo, patrón `purchases.test.js`/`recharges.test.js`).
- `src/test/` — validación del gate (cliente) y del form admin sin durationDays.
- Cypress: reescribir selectores stale si se toca el flujo (§1.10).

**NO se toca (off-limits)**: `src/pages/reseller/*`, rutas `/r/*`, `ResellerProtectedRoute`, `ResellerLayout`, `processBulkPurchase` (salvo el guard), `HistorialRecargas`, `RechargeModal`.

---

## 5. Open Questions (máx. 5 — decisiones que bloquean el diseño)

1. **¿Moneda/precio?** El resto del sistema usa COP (`$` con `toLocaleString('es-CO')`). ¿El precio de los diamantes se paga en el mismo saldo (COP) y en qué valores por paquete? ¿Un solo precio único o paquetes de diamantes (100/310/520/1060…) como precios distintos?
2. **¿Reembolso si el admin rechaza / nunca confirma?** ¿Se devuelve el saldo automáticamente al rechazar (recomendado, patrón `processRecharge` invertido) y queda alguna acción si el pedido queda pendiente > X días?
3. **¿Dónde va el "correo del pedido"?** ¿Se notifica al email que el usuario tipea en el gate (puede diferir de su email de cuenta) o al email de su cuenta? ¿Y ese email se guarda en el pedido como contacto?
4. **¿El servicio diamante es por tenant?** (Asumido sí: se crea en el panel de admin de su tienda y notifica a su Telegram de admin.) ¿O querés un catálogo único compartido entre tiendas?
5. **¿Aparece también en la home para todos o en una sección aparte?** (afecta si se filtra por `serviceType` en `Home.jsx` además de en el catálogo reseller).

---

## 6. Ready for Proposal

**Sí** — la exploración es suficiente para `sdd-propose`, con la salvedad de que las 5 open questions de §5 condicionan detalles (moneda/paquetes, reembolso, destino del email). El orchestrator debe preguntarlas al usuario antes de congelar el spec, o proponer defaults explícitos (COP en saldo; rechazo = devolución automática; notificar al email del gate; por tenant; sección normal de home filtrando resellers).
