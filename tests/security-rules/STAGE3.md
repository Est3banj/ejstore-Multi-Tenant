# Etapa 3 — compatibilidad verificada y go/no-go (2026-11-24)

## Decisión

**Etapa local completada. GO para preparar una publicación EXPAND separadamente
autorizada; NO-GO para activar CONTRACT hoy. Producción no está corregida.**
Las brechas locales identificadas se resolvieron sin relajar el candidato. El
bloqueo restante exige publicación y evidencia de runtime/históricos fuera de
esta autorización. No equivale a un fracaso de la verificación.

Se leyeron primero README, RESULTS, STAGE2 y git status; luego registry de skills
y convenciones. Registry sólo activa Go/creación de skills: ninguna aplica. No
se forzó SDD ni hubo subagentes. Engram no está disponible; éste es el registro
local de decisiones y cierre. No hubo build, deploy, commit, push, cambios de
infraestructura, rotación ni operaciones sobre datos reales.

## Evidencia remota selectiva

GET públicos del 24/11; cuerpos JS sólo en memoria. No se consultaron documentos,
usuarios, inventario, compras, tokens de links, logs, secretos/env remotos ni
sources del backend. No se invocaron compras, recargas, emails ni POST de negocio.

Hosting `https://ejstore-web.web.app/`: **200**, HTML `Cache-Control: no-cache`,
script efectivo `/assets/index-DnFdMKO1.js`. Cada JS siguiente respondió **200**,
`text/javascript`, `public, max-age=31536000, immutable`. SHA-256 del cuerpo
decodificado por fetch, no del wire comprimido:

| Archivo efectivo | SHA-256 |
| --- | --- |
| HTML `/` | `80f3ac1e5808d628066baf198f33bd033ab45a6e8353ea8e037b922313a2865f` |
| index-DnFdMKO1.js | `d137dfa8ed4108041d978b48bbb0d084bafc0bba4f38536d3d1943a913c17fff` |
| Home-BXdfVmht.js | `cf8b3d6149447af5f4ca25959d407efab1847d143e1114f38def9f88bfc4797e` |
| Product-4XonY7Rm.js | `32bf9338343a11921471404fd1c1e51eeb9c1c0e892f462215b5ff49e81d44c6` |
| CatalogoMayorista-CwUe3t1F.js | `a3b4f6fef9f4268b08dc5891a3302241683cc378314c0888e3a4db8fa6ec99db` |
| MisServicios-BFf6tT__.js | `e68790e6c157e2161c2e6b475ff98cb57e8d662a50eaf3edc88dd2db227b7ef5` |
| PurchaseResult-Dgw1RO4x.js | `7755d1f732ea5850793d4a8fdef254e91a3b62d1ffab90dc8c5c03d0297607e2` |
| Services-BphgivkD.js | `b3ace9f666c1b211f2110608fa0b42695cb24ad3cee43547f66980f2e5e35baa` |
| AdminTickets-CWDL-jfE.js | `5112d7c12970557dd53ba941c9f232af578f74a5fde41414f7258ff05f054b01` |
| VerCuenta-LgfvVpLk.js | `313dde0c0e5074d40893a083b1e063b30b40476565ee2ea19cb9aa59faccb3e4` |

`.firebase/hosting.ZGlzdA.cache:42–69` conserva estos filenames y timestamps del
5/11. Sus hashes no coinciden con los SHA de cuerpos HTTP anteriores: no se usan
como prueba de igualdad de bytes ni como commit. No hay dist local encontrado;
no se generó uno. La release Hosting 5/11 es evidencia heredada del contexto,
no metadata revalidada en esta sesión.

Vercel metadata GET con sesión existente: alias `ejstore-api.vercel.app` apunta a
**dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc**, READY/production, createdAt
`1793729429709` (3/11). URL de versión:
`ejstore-gsz81qk58-estebanjurado2005-3239s-projects.vercel.app`.
`meta.githubCommitRef=feature/landing-page`,
`meta.githubCommitSha=7c0d85e02d05e3884b9dff2ff44a9f8c3e428086`.
Es un ref declarado en metadata, **no prueba de checkout limpio ni de los bytes
del árbol actual**, que tiene trabajo sin commit. No se eligió HEAD como prod.

Metadata de archivos Vercel: `src/api/src/registry.js`, `src/api.cjs`,
`out/api.cjs`; no aparecen los filenames nuevos availability/stockAvailability/
purchaseCredentials. Detalle de deployment no expuso tabla de rutas ni functions.
No se descargaron sources: **publicación de los dos POST no demostrada**. No se
interpretó un GET 404 ni un OPTIONS genérico como prueba de ausencia del POST.
El router local (`api/src/app.js:18–51`) despacha por nombre sólo en POST y CORS
responde OPTIONS antes del lookup (`middleware.js:14–28`).

GET `/api/health` con Origin:

| Origin | HTTP | Access-Control-Allow-Origin |
| --- | ---: | --- |
| https://ejstore-web.web.app | 200 | mismo origin |
| https://ejstore-web.firebaseapp.com | 200 | mismo origin |
| https://admin.ejstreaming.shop | **403** | ausente |

Se comprobó además un origin no configurado (`admin.ejstore.com.co`): 403; no se
lo toma como dominio real del sistema. El origin admin correcto proviene de
`api/src/config.js:7`, ya permitido localmente. El bloqueo desplegado no se
resuelve editando otra vez esa lista local.

Firebase Hosting/Functions metadata GET devolvió **401** con access token cacheado.
No se refrescaron credenciales. El inventario previo de 37 Functions ACTIVE de
agosto y la igualdad de reglas remotas se conservan como evidencia heredada; no
se revalidaron ni se descargaron sources/config. Reglas locales originales:
`c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.

## Consumidores y matriz de compatibilidad

En JS main efectivo, offsets de texto UTF-16: `b6` (query accounts en **758957**)
consulta `where(status == available)` y suma `availableProfiles ?? 1`;
se exporta `b6 as aJ`. Home lo importa como `ke`, Product `Pe`, catálogo `de`:
llamadas observadas `ke(T.id)`, `Pe(m)`, `de(g.id)`; los tres convierten error a
cero. `y6` (historial, export `aT`) intenta leer padre en offset **754844** cuando
no hay credential/profiles. No contiene nombres getStockAvailability ni
getPurchaseCredentials. Evidencia de dependencia estática, no conteo de uso.

| Consumidor / actor | Local con candidato | JS viejo bajo CONTRACT |
| --- | --- | --- |
| Home, Product, reseller stock | Agregado tenant+service; error distinto de cero (`Home:78`, `Product:93`, `CatalogoMayorista:80`) | Lectura SDK available denegada; muestra cero/encargo o pierde stock |
| Historial single por perfil | Recovery privado por compra (`marketplace.ts:244–251`); no padre | Padre available denegado; credencial puede quedar vacía |
| Historial single legacy sold del owner | Recovery admite ausencia histórica de purchaseId en cuenta, exige tenant/servicio/owner | Get sold aún permitido si status/soldTo válidos; no garantiza otros formatos históricos |
| PurchaseResult recargado | Privado si single sin inline (`PurchaseResult:77–86`) | Sólo purchase inline; single sin credential no obtiene entrega |
| Bulk reseller | Compra privada con profiles inline, sin lectura padre | Se conserva si inline completo; vacíos/incompletos necesitan verificación histórica |
| Admin tenant / superadmin | Full inventory y profiles, import batch, soporte; sold perfil editable por admin scoped | Mismo acceso autorizado por tenant, salvo admin extranjero que antes leía perfiles |
| Owner de perfil | Perfil sold propio y query filtrada status+soldTo; no hermanos, secrets ni padre available | Cualquier dependencia de padre completo requiere actualización |
| Anon / cliente / reseller sin asignación | Sin get/list available; metadata de service pública | SDK antiguo denegado por diseño |
| VerCuenta / legacy account links | API getPublicAccount por token (`VerCuenta.tsx:48`), no accounts SDK | Endpoint/token independiente de este CONTRACT |

`getAccounts/getServiceStock` sólo tienen callers de producción en Services admin
(`Services.jsx:75–77`); `marketplaceStore.loadAccounts` conserva helper, pero no
se encontró caller UI. `getAccountById` no tiene caller UI. Lecturas directas
restantes: AccountFormModal profiles (`:56–57`) y AdminTickets padre/query
(`:110,130`), todos admin scoped. MisServicios construye filas desde compras
(`:145–166`). No se eliminó código ni se afirmó que lo no observado esté sin uso.

### Functions legacy y efectos que rules NO bloquean

El agregado/recovery se registra en Express (`registry.js:67–68`), no publica
callables Firebase. El JS efectivo usa `ejstore-api.vercel.app`; no se observó
`cloudfunctions.net` en main. Eso no prueba ausencia de tabs externos/viejos.

HEAD histórico, **no identidad del deployed**: `functions/index.js` exportaba auth,
telegram, purchases, recharges, admin, roulette, tenants, email-imap, accounts,
email. `git grep HEAD` confirma single con purchaseId en asignación y tenant en
compra (`purchases.js:170–201`), bulk con ids sufijados `purchaseId_i` (`:439`).
No adaptar recovery single para aceptar esos sufijos: bulk entrega inline.

Los antiguos onUserCreated (Auth), onNewRecharge (Firestore), onTicketCreated y
onTicketUpdated son riesgos de coexistencia documentados en
`openspec/changes/migracion-functions-vercel/explore.md:106–134,202`. El código
local reemplaza esos caminos con notificationTriggers (`:8–18,50–88,121–140`):
Admin SDK, escrituras y notificaciones. PurchaseService también usa Admin SDK
(`:1,88–124`); CONTRACT no limita sus reads/writes ni sus emails/Telegram.
Tampoco garantiza deduplicación entre trigger antiguo y endpoint nuevo: flags
locales no prueban que el handler legacy los respete. No se invocó ni eliminó
ninguno. Inventario de entrypoints/event triggers y versión real sigue siendo
gate externo; no se puede declarar resuelto por tests cliente.

Public_links conserva secretos por bearer token (`inventoryService.js:129–142`)
y política separada. `getPublicAccount` incluso puede marcar expirado un link
(`accounts.js:26–28`): no se invocó. No se amplió esta fase a reparar esos links.

## Cambios y validación local

1. Historial con `profiles: []` ahora intenta recovery privado, consistente con
   PurchaseResult y MisServicios. Antes el array truthy lo omitía.
2. Respuesta privada malformada se rechaza explícitamente en el helper; sólo se
   devuelve email/password. Historial conserva metadata ante error, sin fallback
   SDK. No se flexibilizó autorización histórica ni se inventaron tenant/ids.
3. Tabla exacta de `api/tests/registry.test.js` actualizada de 44 a **46** rutas:
   incluía un bloqueo de regresión local por omitir las dos rutas EXPAND.
4. Matriz de emulator ampliada: reseller bulk privado, deny parent/profiles,
   admin y root batch parent+profile, foreign admin batch denegado, owner query
   propia y padre denegado. Handlers: tenant ausente/perfil sin purchaseId deny,
   aliases correo/clave legacy allowlisted y DB unavailable.

| Verificación ejecutada | Resultado |
| --- | --- |
| `npm test --prefix tests/security-rules` | **28/28**, 0 skip, SDK real demo loopback |
| `npm run test:baseline --prefix tests/security-rules` | **18/18**, reproduce leak; no gate seguro |
| `npm run test:handlers --prefix tests/security-rules` | **14/14**, 0 skip; fake DB + registry real aislado y tabla API exacta |
| `npm test --prefix tests/security-frontend` | **35/35**, 4 archivos, 0 skip |
| `node tests/security-rules/contract-dry-run.mjs --dry-run` | Exit 0, sólo hashes, sin escritura/red |

Handlers se repitió únicamente tras agregar comprobación de la tabla API. No
hubo instalaciones nuevas. No se ejecutó la suite HTTP completa de API (faltan
sus deps Express/Supertest), full tests, typecheck global, build ni E2E/browser.
La tabla se validó desde el harness aislado: no se declara equivalente a HTTP
real, verificación Bearer real o autorización Admin SDK. Warnings Router y
errores de casos negativos son esperados.

Dry-run sólo acepta `--dry-run`, nunca aplica/despliega/exporta reglas ni cambia
firebase.json. Candidate SHA **ad8ba4f6f946ecce5918d8a0c5da73653457e8f3772efe3f55c528a392154ec6**;
source subset manifest SHA **07863869987db757d52c51a08f82dc5c06ddcd24496ddce04b2f4a5247b2b786**.
El manifiesto se imprime con hashes por archivo. No es un build ni un archivo
deployable. Candidato intacto de etapa2; hash baseline validado en cada suite.

## Gates EXPAND → SWITCH → CONTRACT (todos pendientes remotos)

| Paso y responsable | Evidencia requerida para GO | NO-GO / acción |
| --- | --- | --- |
| EXPAND — operador autorizado | Deployment API id+timestamp+ref declarado y digest de artifact realmente publicado; registry contiene ambos POST; CORS de TODOS los origins soportados (incluido admin) | Hoy no hay evidencia de rutas y admin devuelve 403: no SWITCH |
| API live — QA autorizado después de deploy | Con fixtures de staging aprobadas: POST stock tenant/service válido, cero real, mismatch 404, error DB 503 sin convertirse en cero; recovery 401 sin bearer, owner correcto, ajeno 404, perfil reasignado deny; respuesta allowlist sin campos extra | GET health 200/OPTIONS 204 no alcanzan; ningún POST de negocio real en esta etapa |
| Históricos — dueño de datos, autorización aparte | Reporte agregado sin PII por población: single legacy sold, single perfil, bulk inline; compras sin tenant/service/account, tenant mismatch, profileId/purchaseId ausentes, reasignación, counter inválido; probar cohortes problemáticas en staging sintético | Existencia/necesidad de históricos incompatibles no determinada: no CONTRACT; diseñar solución verificable, no migración irreversible obligatoria |
| Legacy — operador/QA | Metadata entrypoints/eventType/updateTime y callers/versión de Functions; confirmar qué productores generan asignaciones compatibles; coexistencia de Auth/notification triggers probada con fixtures sin envíos | El 401 actual y docs históricas no prueban estado real; no eliminar ni invocar legacy para averiguarlo |
| SWITCH — operador/QA | Por cada dominio/tenant soportado: HTML efectivo, API base, nombres y SHA256 de main+chunks realmente servidos, release id; browser con agregado/recovery, reload single legacy/perfil/bulk y admin import/soporte | No usar HEAD o cache manifest como identidad del artifact; si dominio/API distinto queda sin validar, no CONTRACT |
| Corte de clientes viejos — producto/operador | Comunicar actualización requerida, recarga completa/cerrar y reabrir tabs; verificar carga de filenames nuevos en browser y offline→online; acordar ventana de corte e indisponibilidad de clientes no actualizados | Esperar un TTL no actualiza una tab abierta. No hay mecanismo remoto ya instalado que garantice recarga de JS viejo |
| CONTRACT — operador, aprobación nueva | Gates anteriores aceptados, fingerprint dry-run revisado, diff candidato exacto, regresiones locales; promoción explícita en etapa aparte y metadata/digest del ruleset aplicado | No ejecutar candidate.mjs como archivo Firebase ni modificar firebase.json para apuntarlo; abortar ante drift del baseline |

El corte controlado evita prometer transparencia imposible: **no existe modo de
que el SDK viejo siga leyendo documentos available completos con secretos sin
reabrir la fuga**. HTML no-cache y filenames inmutables permiten actualización
en navegación/recarga, pero no reemplazan JS en memoria ni borran IndexedDB/cache
anterior. No se verificó persistencia offline en browser ni se afirma que esos
clientes estén sin uso. Si no se puede demostrar retirada total, hace falta
aceptación explícita del corte para el remanente. Un flag nuevo no actualiza al
cliente viejo y no agrega una garantía útil aquí.

Observación propuesta, a habilitar sólo en rollout aprobado: contadores por
release/ruta/clase HTTP y código canónico, latencia p95 y tasa de fallo CORS;
agregados frontend de disponibilidad desconocida/recovery fallido/permission-denied
por release. Sin bodies, credenciales, tokens, emails, account/purchase/user ids
ni logs crudos. Una tasa de error **no debe confundirse con stock cero** ni se
exige cero 401/404 esperables. Gate: 100% de la matriz controlada correcta; durante
ventana acordada de 30 min, alerta si 5xx/timeouts >1% con >=100 requests por ruta,
o cualquier fallo del probe controlado/CORS soportado. Menor tráfico no aprueba
por silencio: completar probes autorizados. Umbrales propuestos, no medidos ni
telemetría implementada. Ante fallo: detener siguiente paso y diagnosticar.

Rollback: antes de CONTRACT, detener SWITCH y conservar la API compatible;
baseline aún expone. Después de CONTRACT, mantener DENY y API agregado/recovery,
volver sólo a un frontend compatible o suspender temporalmente el camino
afectado. Nunca restaurar lectura pública de accounts. No remover rutas EXPAND
mientras existan clientes compatibles que las necesitan. Secrets descargados
previamente no quedan revocados por reglas; esta fase no rota ni migra datos.

## Preservación y cierre de sesión

Inicio heredado: 91 tracked +230 untracked antes de etapas propias. Inicio de esta
unidad incluye etapa2, marketplace.test.ts ya modificado y muchos directorios
untracked. Se aplicaron patches puntuales a marketplace.ts/test, recovery.test,
candidate.test, availability.test, tabla API y README; agregados propios:
contract-dry-run.mjs y STAGE3.md. No se revirtió trabajo ajeno ni se tocó el índice.
Los diffs contra HEAD incluyen trabajo anterior: no representan sólo etapa3.
`git diff --check` acotado a marketplace.ts/test pasa; reglas activas y baseline
histórico conservan su hash. Se revisaron patches propios, tabla API y estado.
Estado final: **92 tracked con cambios, 254 untracked**, índice sin diff. Los dos
archivos nuevos de etapa3 son STAGE3.md y contract-dry-run.mjs; los demás patches
se aplicaron sobre archivos ya presentes al inicio. No se atribuyen los cambios
históricos del árbol a esta fase.

**Siguiente paso:** revisión/aprobación de EXPAND y de las verificaciones staging
de la tabla; resolver evidencia histórica/legacy y CORS antes de SWITCH/CONTRACT.
Esta autorización no habilita ninguno de esos despliegues.
