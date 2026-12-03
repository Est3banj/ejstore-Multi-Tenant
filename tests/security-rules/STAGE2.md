# Etapa 2 — disponibilidad segura y preparación de CONTRACT

## Estado y decisión

**EXPAND + frontend implementados localmente; CONTRACT probado como candidato,
sin activar. La exposición de las reglas activas NO está resuelta todavía.**

Se leyó `.atl/skill-registry.md` y las instrucciones globales. No hay AGENTS.md
local. No se invocó `sdd-apply`: esta unidad no recibió una spec SDD real de este
cambio. No hubo subdelegación. Engram no está disponible: este documento persiste
decisiones, hallazgos y cierre de sesión.

Decisión: una consulta pública por pareja tenant/service, sin lista ni réplica
de documentos públicos. Tradeoff: dos queries proyectadas por solicitud, costo
proporcional al inventario y sin cache persistente; evita migraciones/triggers y
stock obsoleto por cache. El dato es orientativo, no reserva: la transacción de
compra sigue siendo la autoridad. Los counters pueden estar desincronizados con
perfiles reales por causas previas; no se reconstruyen ni corrigen datos aquí.

Se eligió generar el candidato **sólo en memoria** en
`tests/security-rules/candidate.mjs`, con reemplazos exactos y únicos sobre el
baseline cuyo hash ya estaba auditado. No existe un segundo archivo desplegable
ni referencia desde config de producción. Ante cambios al baseline, el harness
falla; no se cambió el hash para adaptar las pruebas. La config local arranca el
emulador con el baseline; `initializeTestEnvironment` carga el candidato antes
del seed sintético y de cualquier lectura bajo prueba.

## Trazado del source real

| Ruta | Dependencia / comportamiento | Cambio de esta unidad |
| --- | --- | --- |
| `functions/accounts.js:createAccountWithProfiles` | Cuenta con credencial inline y perfiles con PIN; cuenta `available` | Ninguno; no replica secretos |
| `src/services/marketplace.ts:createAccount` | Batch cliente cuenta + perfiles; credencial inline | Ninguno; admin scoped permitido por candidato |
| `Home.jsx` → `getAvailableServiceStock` | Antes descargaba cuentas `available` completas | Endpoint agregado con tenant; error deja disponibilidad desconocida |
| `Product.jsx` → mismo helper | Error se convertía a cero / por encargo | Scope tenant, error explícito, compra por saldo bloqueada si disponibilidad desconocida; diamantes sin query |
| `CatalogoMayorista.tsx` → mismo helper | Error se convertía a cero | Scope tenant; error de catálogo sin inventar stock |
| `ServiceCard.tsx` | `undefined` se interpretaba como por encargo | Sólo cero explícito significa por encargo |
| `Services.jsx` → `getAccounts/getServiceStock` | Admin descarga inventario completo | Se conserva; candidato permite admin del tenant del servicio y superadmin |
| `AccountFormModal.tsx`, `AdminTickets.tsx` | Admin lee perfiles/cuentas para edición y soporte | Se conserva acceso de admin scoped |
| API `registry.js` → `functions/purchases.js` → `services/purchaseService.js` | Admin SDK selecciona y vende en transacción; no depende de reglas cliente | Sin cambios financieros ni al proceso de compra |
| `inventoryService.js:findAvailableAccounts` | Perfil: counter positivo incluso si padre no está `available`; legacy: `available` sin counter | Agregado usa las mismas dos poblaciones; no duplica cuentas con counter |
| Compra individual por perfil | Perfil recibe soldTo/purchaseId; padre sólo decrementa counter; compra no guarda credential | Nuevo recovery privado valida compra + asignación, no abre padre |
| Compra individual legacy | Cuenta recibe soldTo/purchaseId | Owner vendido conserva acceso directo; recovery admite purchaseId ausente en cuenta histórica si resto coincide |
| Compra bulk | `purchases` ya guarda profiles/credentials inline | Sin recovery adicional; reglas privadas de purchases sin cambios |
| `MisServicios.tsx` → `getPurchases` | Recuperaba credential leyendo cuenta padre, incluso compartida todavía disponible | Recovery privado por purchaseId |
| `PurchaseResult.tsx` al recargar | Sólo leía purchase sin credential de compra individual | Recovery privado si no hay credential inline |
| `VerCuenta.tsx` | API getPublicAccount por token, sin accounts cliente | Sin cambios; nuevo stock no retorna tokens ni enlaces |
| `inventoryService.js:createPublicLinks` y `firestore.rules:public_links` | Links existentes guardan credential y permiten get público por token | Fuera de este cierre de accounts; persiste exposición por bearer-link y debe auditarse aparte |

Hallazgo clave: dar acceso al padre a cualquier comprador de perfil expondría
campos ajenos de la cuenta; no se agregó esa excepción a las reglas. El endpoint
privado sólo devuelve email/password de la asignación de una compra propia.

## Contratos API (Express/Vercel existente)

### `POST /api/getStockAvailability` — público (`auth: none`)

Request exacto: `{ "data": { "tenantId": "tenant", "serviceId": "service" } }`.
Response: `{ "result": { "available": 6 } }`.

- Una pareja por solicitud. Campos adicionales, arrays, ids vacíos, con `/`,
  whitespace exterior, `.`/`..` o longitud mayor a 1500: `invalid-argument` (400).
- Lee tenant real y servicio; exige `service.tenantId === tenantId`. Tenant
  inexistente, servicio inexistente y mismatch devuelven el mismo `not-found`
  (404), antes de consultar inventario. No es un endpoint de inventario privado:
  cualquier visitante puede consultar metadatos/stock de un tenant real.
- Diamante: `failed-precondition` (409), no cero ficticio.
- Queries a accounts sólo seleccionan `availableProfiles`. El handler retorna
  una allowlist literal de **un único entero no negativo**. No devuelve ids de
  cuentas, credenciales, PIN, nombres de perfil, tokens ni datos de ventas.
- Cuenta legacy sin counter = 1; con counter positivo entero = counter,
  independientemente del status padre como el selector actual de compra. Counter
  cero = 0; counter inválido observado o error DB = `unavailable` (503), sin
  detalles internos. Documentos con counter inválido fuera de ambas queries no
  son contados; esto no constituye auditoría de integridad de toda la base.
- No añade límite global anónimo que bloquee a todos los visitantes. No se probó
  carga/rate limit/costo en producción. No requiere nuevo índice compuesto.

### `POST /api/getPurchaseCredentials` — privado (`auth: bearer`)

Request: `{ "data": { "purchaseId": "purchase" } }`.
Response: `{ "result": { "credential": { "email": "…", "password": "…" } } }`.

- Sin auth: `unauthenticated` (401). Input inválido: 400.
- Compra server-only existente con `customerId === uid`. No acepta accountId,
  serviceId ni tenantId elegidos por el caller; los deriva de la compra.
- Servicio debe pertenecer al tenant grabado en compra. La cuenta debe existir.
  Con perfil: perfil debe estar sold, soldTo debe ser caller y purchaseId debe
  coincidir exactamente. Sin perfil: cuenta sold del caller; purchaseId, si
  existe, también debe coincidir (tolerancia a legacy sin ese campo).
- Mismatch, reasignación, perfil/cuenta faltante o compra ajena: mismo 404.
  Errores DB: 503 genérico. No se conceden excepciones por claims admin.
- El endpoint no entrega otros perfiles, PIN ni extras de la cuenta. Metadatos
  del perfil ya provienen de la compra privada. No escribe ni cobra nada.

## Política del candidato

- Accounts: anónimo/clientes sin venta no pueden get/list available. `soldTo`
  viejo en documento available no autoriza. Owner puede leer cuenta sold;
  admin sólo por tenant del servicio padre; superadmin conserva acceso global.
- Profiles: misma autorización admin scoped; dueño sólo lee perfil sold propio,
  nunca los hermanos ni la cuenta padre por ser dueño de perfil. Owner puede
  editar name/pin; no puede cambiar status/soldTo/purchaseId ni otros campos.
  Admin scoped puede seguir importando/editando perfiles vendidos o disponibles.
- Secrets de cuenta mantienen su política admin scoped. No se agregó lectura
  cliente. Metadata pública de services sigue pública. Purchases sin cambios.

## Orden obligatorio para futura activación (no ejecutado)

1. **EXPAND API**: habilitar ambas rutas en el runtime Express/Vercel que usa
   `VITE_API_URL` / `/api`. Verificar contrato público, errores y auth privada en
   entorno autorizado. Mantener reglas existentes durante este paso.
2. **Frontend**: publicar los consumidores nuevos y recovery. Verificar navegación
   y recarga de compra single legacy, single por perfil y bulk; stock Home,
   Product y catálogo reseller; importación/edición/soporte admin de cada tenant.
3. **Gate de compatibilidad**: confirmar correspondencia del código publicado,
   todos los dominios/tenants y API base. Revisar, con autorización aparte,
   integridad histórica compra→tenant→service→account→profile y asignaciones.
   Compras sin tenantId, con referencias inconsistentes o perfiles sin purchaseId
   no se pueden autorizar de forma segura por adivinación; bloquear CONTRACT si
   existen y necesitan compatibilidad. No se consultó ni migró información real.
4. **Clientes viejos/tabs**: servir frontend nuevo no actualiza JS ya abierto.
   Considerar caches, pestañas persistentes y clientes externos. Hace falta una
   estrategia verificada de actualización/retirada o aceptar explícitamente su
   indisponibilidad. No se puede hacer compatibles lecturas antiguas completas de
   accounts sin reabrir la fuga. Esta unidad no implementó version gate remoto.
5. **Legacy Functions coexistentes**: no asumir que registrar rutas Express
   actualiza las 37 Functions referidas por la auditoría anterior. El conteo no
   fue revalidado remotamente. Inventariar callers/runtime de las versiones
   viejas y validar asignaciones que generen; el cambio local no las modifica ni
   publica nuevos callables Firebase. Eliminar dependencias antiguas es otro gate.
6. **CONTRACT**: sólo después de 1–5, promover explícitamente la política probada
   a reglas activas en una etapa autorizada, revisando diff/correspondencia y
   repitiendo regresiones. **No desplegar restricciones junto con el primer
   frontend ni usar `candidate.mjs` como archivo de reglas de Firebase.**

Rollback seguro: antes de CONTRACT se puede retener el frontend/API compatible
anterior durante el diagnóstico, sabiendo que el baseline sigue vulnerable.
Después de CONTRACT, conservar denegaciones y las dos rutas compatibles; volver
a una versión del frontend que ya use el agregado/recovery o deshabilitar
temporalmente la compra afectada. **Nunca restaurar lectura pública de accounts
como rollback.** Secretos ya descargados/cacheados no se revocan con reglas;
esta unidad no rota credenciales ni modifica datos.

## Validación local ejecutada (2026-11-24)

| Suite | Comando | Resultado final |
| --- | --- | --- |
| Candidato reglas, SDK cliente real / emulador | `npm test --prefix tests/security-rules` | 24/24 pass, 0 skip |
| Baseline histórico, reglas reales originales | `npm run test:baseline --prefix tests/security-rules` | 18/18 pass, reproduce leak histórico |
| Handlers reales con Firestore sintético + wiring registry real | `npm run test:handlers --prefix tests/security-rules` | 12/12 pass, 0 skip |
| Frontend renderizado + servicio real con boundaries mock | `npm test --prefix tests/security-frontend` | 31/31 pass, 4 archivos, 0 skip |

Reglas: dos tenants, anon, cliente mismo/otro tenant, admin mismo/otro, superadmin,
get/list/query, owner sold, stale soldTo, perfiles, anti-reasignación, secrets,
metadata y purchases. Handlers: shape/proyección, suma legacy/perfiles/partial,
cero real vs error, input malicioso, cross-tenant, recovery owner y denegaciones.
Frontend: suite marketplace existente adaptada al contrato nuevo, suite
DiamondAvailability existente (sólo expectativas tenant actualizadas), nuevas
StockAvailability y PurchaseCredentialRecovery para errores/zero y recarga bulk
o single; historial usa recovery sin accounts query.

Dos problemas detectados y corregidos por el harness/frontend: Vite aislado
necesitó `server.fs.allow` del workspace; luego un fallo real detectó CTA de
diamante deshabilitado por stock null, corregido para sólo aplicar a suscripciones.
Warnings de Router v7 y console.error del caso negativo reseller son esperados.
Los PERMISSION_DENIED de escrituras negativas del emulador son esperados.

No se ejecutó la suite completa del repo, typecheck global, build ni E2E real.
Los tests de handlers usan fake DB, NO sustituyen tests de reglas. El wiring se
verifica sobre registry real con imports aislados, no mediante HTTP/Bearer real
ni Admin SDK. Los renders frontend no prueban un browser desplegado ni Firebase
Auth real. No se afirma un flujo financiero end-to-end ni validación productiva.

## Instalación aislada y preservación

Reglas reutilizan firebase 11.10.0/rules-unit-testing 4.0.1 y lock de etapa 1.
Frontend tiene paquete/lock propios en `tests/security-frontend/`: 127 paquetes
instalados con `--ignore-scripts --no-audit --no-fund`; sólo runner/render y sus
dependencias necesarias (no las dependencias de la aplicación completa).
Vitest 3.2.4 y jsdom 26.1.0 se usan en este runner Node 20.19; no se cambió la
versión del proyecto (Vitest 4/jsdom 29). El config reutiliza setup existente y
mocks de bootstrap/Auth/telemetría/recharge ajenos al cambio. La suite nueva no
depende de node_modules raíz. Guard loopback activo durante las pruebas; SDK real
sólo en emulador demo, sin llamadas Firebase remotas. Las instalaciones npm sí
consultan registry de paquetes, no infraestructura Firebase.

`firestore.rules` conserva SHA-256
`c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.
Baseline.mjs, accounts.test.mjs y RESULTS.md históricos intactos.
No se editaron firebase.json, índices, config prod, locks raíz/functions ni el
índice Git. No hubo deploy/commit/push/build ni operaciones de datos reales.

Archivos propios de implementación: `functions/availability.js`,
`functions/services/stockAvailability.js`, `functions/services/purchaseCredentials.js`;
edición acotada a `api/src/registry.js`, `src/services/marketplace.ts`, Home,
Product, CatalogoMayorista, ServiceCard y PurchaseResult. Tests/documentación:
marketplace.test.ts, expectativas de DiamondAvailability.test.tsx,
StockAvailability.test.tsx, PurchaseCredentialRecovery.test.tsx,
`tests/security-rules/{candidate.mjs,candidate.test.mjs,availability.test.cjs,run.mjs,package.json,README.md,STAGE2.md}`
y `tests/security-frontend/{package.json,package-lock.json,setup.ts,vitest.config.mjs}`.

Se revisó diff de los archivos tocados y `git status --short`. Los diffs contra
HEAD incluyen mucho trabajo anterior y no representan sólo esta unidad.
`git diff --check` global reporta whitespace preexistente en firestore.rules,
functions/purchases.js, functions/telegram.js y stores; no se corrigió trabajo
ajeno. Check acotado de archivos tracked tocados pasa. El único tracked que pasó
de limpio a modificado en esta unidad es marketplace.test.ts; el resto ya tenía
trabajo previo o era untracked, conservado con patches puntuales.

## Próxima unidad

Revisión de este paquete y aprobación separada de rollout/compatibilidad; activar
CONTRACT sólo al cumplir sus gates. Auditar public_links/Functions legacy y
datos históricos en un alcance autorizado aparte. No presentar este EXPAND
local como cierre de la exposición activa ni como auditoría integral del repo.
