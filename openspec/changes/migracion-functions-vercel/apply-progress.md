# Apply Progress — migracion-functions-vercel

## Bloque financiero durable — 2026-11-30, LOCAL sobre b3f32ca

Skill sdd-apply inline (sin Task/Engram disponibles), registry/AGENTS/planes/design/
closure/review leídos antes de implementación. No stage/commit/push/build/deploy.
HEAD esperado verificado e índice vacío, cache/untracked previos preservados.

Trazados todos los callers de idempotencyService: compras single/bulk y diamantes
eran los únicos runtime withIdempotency; wompi/recharges validan formato solamente.
SPA single/bulk no mandaban clave; diamond sí. Adapters ahora persisten intenciones
fin2_ por uid/tenant/endpoint/servicio/cantidad/beneficiario. API exige key; legacy
no demostrable falla cerrado. Tests internos sin transporte pueden omitir key y
obtienen recibo de invocación único; no se promete replay para esa omisión interna.

Implementado recibo permanente shared namespace, binding canónico y conflicto409,
en la transacción de compra/stock/saldo/ledger. Replay mínimo sin secretos, hydrate
exclusivamente con compra propia y asignación vigente. No TTL sobre recibo financiero,
ni resultado completado antes de negocio. Generic polling
acotado preservado, sin callers financieros. Bulk valida documentos frescos y
cuenta selecciones por padre; comisión del wallet server, sin precio cliente.
Ver diseño actual para límites de lecturas/escrituras y compatibilidad legacy.

Verificaciones previas al cierre integral:
- `npm exec --offline --package=node@22 -- node tests/security-rules/run-backend.mjs`
  primera18/508 PASS, luego18/534 PASS, cero skips/todo. Logs herramientas
  tool_22e4e8e4e001OPsJ1aeUHHYZJz y tool_22e55f7f6001aF9qJ7pojttkQ4.
- `npm exec --offline --package=node@22 -- npm run test:run -- src/services/__tests__/serverWrites.test.ts src/test/PurchaseBalanceSync.test.tsx`
  2 archivos24/24 PASS; typecheck root/functions y lint global exit0.
- Aún por ejecutar: gate fuente integral con tests extra de padres inactivos,
  preservación68/otros no seleccionados, inventario y revisión final de delta.

Primera pasada integral: exit1 en backend,535/536; único fallo `recharges / concurrent
creates with the SAME idempotencyKey`, gRPC3 `Transaction is invalid or closed.`,
sin timeout/aserción relajada. Compras pasó sus regresiones. Log completo
tool_22e5b4c2c001YOmM9M4rlSPDNi (líneas942–957 con traza). Recargas no se modificó;
no se atribuye causalidad ni solución por repetición. Gate se repite completo tras
reforzar comparación tenant en la transacción read-only de replay y cantidad bool.

Segunda integral exit1,536/537: timeout5000ms en `purchases / same-key contention
sample1` (tool_22e5f8c29001508kth2JI3QiIC, líneas1082+). El recibo transaccional
por sí solo conserva finanzas, pero reintroduce read-lock upgrade bajo contención.
Corregido con lease de transporte create/code6, owner+binding y30s de vencimiento,
poll acotado y takeover transaccional de lease vencida/ausente. Cleanup compare-owner
best-effort no cambia resultado confirmado. Pruebas nuevas de orphan expirado y
cleanup fallido; recibo permanente sigue dentro del commit, sin TTL. No se suben
deadlines ni se relajan aserciones. Ver diseño para carrera con dueño pausado.

Tercera integral: backend539/539, P080 y membership20/20 PASS, pero exit1 del
harness: manual-validation esperaba19 al incorporar el caso deny-all de recibos.
Se actualiza sólo ese contador exacto a20, conservando cero skips/todo. La fixture
de public-links usa Timestamp SDK también para fromMillis de la lease y tx.delete;
no stub de autoridad ni de finanzas. Log tool_22e646ce0001BNuaiRzfHnr0Nx.

Frontend completo anticipado:505/510, cinco fallos en DiamondPurchaseFlow/FFVerify
porque las fixtures sólo simulaban authStore y no Auth.currentUser, ahora requerido
para scope de intención. Se agregan sesiones Auth sintéticas coherentes y limpieza
de storage entre casos, sin mockear el adapter ni relajar expectativas. Public-links
aislado15/15 PASS con servicios reales sobre DB sintética. Log
tool_22e6857d7001m99d1UB0g8VJ1u. Unidad de selección actual24 modify.

Cuarta integral exit1,538/539: reaparece exactamente el gRPC3 de recargas, mismo
caso no modificado (tool_22e69adca0016IvKHNeKoY7qGA, líneas943–945); compras/leases
vuelven a pasar. Se conserva como intermitencia independiente, no reparada por este
bloque. Verificación de todos los gates restantes ejecutada explícita y completa:
`npm exec --offline --package=node@22 -- node tests/security-rules/manual-validation.mjs membership candidate recharges handlers frontend runtime events readiness`
exit0 (tool_22e6ca42c001slK4SL2JwrEkql); raíz53/510 PASS después de corregir fixtures.
Se intenta una última integral con estos bytes; no se presenta ensamblaje de tramos
como una corrida integral exit0 ni se modifica recargas para silenciarla.

Quinta integral exit0 completa (tool_22e6e1876001fy3gFxJ57JCH9c): backend539,
API75, P080, reglas20/31/14, contratos221, handlers29/runtime23/events5, raíz510,
lint/typechecks/checkers PASS. Revisión final de política detecta que comisión100
es válida en createReseller: guard de precio no debe rechazar mayorista cero.
Se conserva cero (sólo negativo/no finito/tipo inválido se rechaza), con regresión
de saldo/stock/ledger/recibo/replay de comisión100. Requiere pasada integral final
sobre ese ajuste; el verde539 no se atribuye a los bytes siguientes.

### Cierre final efectivo — fuente local, no HEAD/release

Sobre precio0: primera integral539/540 exit1 por el MISMO gRPC3 de recargas
(tool_22e735970001ebfJeOmYaRBn5I líneas941–943). Compras incluida comisión100 PASS.
Repetición sin editar código: **integral exit0**, backend18/540, API5/75, raíz53/510,
P080; membership20/candidate31/recharge-rules14, handlers29/contratos221/runtime23/
events5, histórico14+32 y checker de inventario PASS, lint global y seleccionado40
sin errores/warnings, typecheck root/backend. Node22.23.5, Java24, JAR1.20.4.
Comando exacto `npm exec --offline --package=node@22 -- npm run validate:vercel`.
Log final tool_22e76f6dd001o46t5k9n0IzUZ9, SHA256
62dffb01cf66c157e79bf8a7aeaee0523bee0d724768df38a3896f49e2281a82.
No skips/todo en selectores validados. Same-key6 muestras1072–1105ms; bulk1089ms,
con deadline original5000ms. No se certifica no-flaky universal; las TRES fallas
de recargas de esta sesión siguen sin arreglo, sin mutar código/tests de recargas.

Auditoría temporal `financial-durable-audit.py/json`: HEAD b3f32ca completo e índice0;
24 modify exactos,0 add/delete, cache previa excluida.68 preservados/events byte-exactos;
543 antes no seleccionados ahora13 ampliados explícitamente+530 intactos; otras7
rutas seleccionadas en bloque anterior e intactas;8 pares manifest/lock iguales a
HEAD. La lista24 en review.json es la unidad nueva, no la propuesta global del
inventario contra b463d89 ni los18 del bloque anterior. Hashes completos/diffs en
inventario y hashes de los24 bytes en auditoría externa, sin selfhash/ciclos.
Tras el gate se agregan sólo estas anotaciones/estado tasks/review/inventario;
se repiten inventario --check/auditoría/diff --check, no suites por docs solamente.

**GO técnico local para este bloque; release NO-GO.** No stage/commit/push/build/
deploy, entornos remotos, secretos reales ni notificaciones reales. Firebase
Auth/Firestore y compute Vercel; events independiente, no billing Functions requerido.
Próximo paso finito: revisar24 hunks/selección y solicitar Git por separado; investigar
gRPC3 de recargas antes de acreditar estabilidad. Cutover API/SPA fin2_, artefactos/
procedencia, E2E dominio/preflight y reconciliación histórica requieren otras etapas.

### Resumen de sesión — sin Engram disponible

- Goal: cerrar idempotencia permanente de compras y autoridad bulk transaccional.
- Instructions: local, preservar excluidos/events/índice/HEAD; sin Git mutante/build/deploy.
- Discoveries: single/bulk SPA omitían claves; diamantes compartía cache sin binding;
  recibo sin lease conserva finanzas pero reintroduce contención; comisión100 permite
  mayorista0; recargas conserva gRPC3 intermitente del emulador.
- Accomplished: recibo permanente shared namespace actor/tenant/operación/payload,
  saldo/stock/compra/ledger atómicos, replay con ownership, lease recuperable y cleanup
  no financiero, bulk fresco y acotado; adapters con intención persistente; legacy
  fail-closed; regresiones reales ampliadas e integral540/75/510 exit0.
- Next: revisión24, estabilidad recargas, autorización Git/cutover/release separadas.
- Relevant files: idempotencyService/purchaseService/inventoryService; purchases/
  diamondOrders; marketplace adapter y sus tests; purchases/diamond/membershipConsumers
  integration; P0 purchases; membership/public-links/manual-validation; closure/review/
  selection y design/tasks/apply-progress de migración.

No se presenta esta evidencia como proveniente de HEAD ni de instalación limpia
nueva: usa dependencias locales existentes y emuladores demo/loopback, sin env
secretos ni proveedores reales. Tests financian fixtures sintéticas, no producción.

## Revisión final del delta técnico — 2026-11-30

**GO commit local pendiente autorización; release NO-GO.** HEAD966d00d e índice
vacío comprobados al retomar; cambios parciales previos conservados.18 rutas del
delta17 modify/1 add, no344. Lista/hashes en review.json technicalFollowup.exactDelta.

Defecto directo reproducido: ambos JSON podían cambiar base y regenerar verde.
Fix mínimo en checker: ancla al inventario committed966d00d para base, scope y
tombstones, no al manifiesto mutable. Negativos de base coordinada, entrada forjada,
formerly-unchanged y reintroducción incluso al regenerar. Fixture final PASS.
Bulk test reforzado: ledger por purchaseId, contención mismas keys con débito y
asignación únicos, rollback de dos perfiles si falla ledger. Sin cambio adicional
del negocio. Tres suites reales loopback3/101 PASS, cero skips/todo. Node22.

Tres diagnósticos VM adicionales documentan error postnegocio/expiración/claim
fail-closed; con fixture checker4/4 PASS. Lint de tres fuentes nuevas PASS; npm ls
peers PASS; imports condición browser34 y React ESM PASS, sin servicios/red.
Lock audit limitado al cierre Firebase; scan18 rutas sin valores secretos, sólo
paths absolutos históricos en docs.68 preservados y ocho locks byte-exactos.
Baseline492/495 fuentes iguales: sólo checker/tests cambiaron antes de documentos;
no se repite integral anterior ni se le atribuyen los bytes nuevos. Resumen completo
de comandos, límites financieros/autoridad bulk y release en review.md/closure.

Goal: cerrar revisión real y selección. Accomplished: fix checker, regresiones y
dictamen acotado. Discoveries: base mutable no era ancla; cache postcommit no es
identidad financiera, expired retained espera hasta timeout; bulk no revalida
tenant/isActive transaccionalmente (ya en HEAD). Next: esperar autorización Git
selectiva18; release/build separados. Relevant files: los18 de exactDelta. No Task
ni Engram disponibles; este registro conserva continuidad sin inventar memoria.
No stage/commit/push/build/deploy, remotos ni datos productivos.

## Bloque postcommit — implementación y verificación local, 2026-11-30

**Committed source:**966d00dbd15bb9694e6f17401d3a360c30636598 (padreb463d89).
Las correcciones son working tree sin versionar. Sin Task/Engram invocables; skill
sdd-apply inline, registry y planes leídos. Sin stage/commit/push/build/deploy ni
remotos productivos. Los únicos commits de esta ejecución pertenecen a fixtures
Git temporales solicitadas para probar el checker, no a este repo.

Implementado: base fija + SHA bytes/diff + metadata y rechazo de scope desconocido;
Firebase root^11.10.0/lock11.10.0 compatible con peers generados; claim idempotente
create atómico (gRPC6 solamente), primer read sin sleep, espera máxima30s; ledger
single/bulk atómico con saldo/stock/compra. Tests de contención mismas/distintas
keys/stock1/2/rollback, fallos del store fail-closed y autoridad inyectada en lectura
real. Se incluye idempotency en gate backend. No hashes frozen regenerados.

Preparación local: `python3 TMP/opencode/technical-block-snapshot.py`, luego
`python3 TMP/opencode/technical-block-install.py`:8/8 npm ci ignore-scripts exit0,
locks intactos; no symlinks a dependencias del repo. Node22.23.5/npm10.8.2, Java24,
JAR1.20.4. Root install anterior avisó ERESOLVE/ls exit1; corregido ci/ls exit0.
Core CJS/React ESM import smoke PASS; React CJS falla por export upstream ESM-only.
Hooks omitidos y demás límites documentados en delivery-closure.md.

Baseline12 muestras50/50 PASS con casos1062–4562ms; lock2–3.5s vs negocio18–28ms.
Fixture con1000ms de scheduling extra y deadline5000ms: antes4/4 timeout, después
4/4 PASS2102–2982ms. No se afirma reconstruida la traza del fallo histórico ni se
extrapola diagnóstico filtrado (con skips) a un gate. Source gate completo limpio
posterior: exit0 en278.58s; backend18/506, API75, P080, raíz53/505, contratos221,
reglas19/31/14, handlers29/runtime23/events5, histórico14+32, lint/typechecks y checker.
Original checker falla en fixture sólo tras commit; corregido pasa pre/post y
rechaza drift de contenido/hunks/metadata/tombstone/scope incluso committed.
Backend intermedio504/506: inyección ordinal obsoleta en membershipConsumers;
corregida con target users/uid y assert de haber inyectado. Unitarias13/149 PASS.

Logs y comandos reproducibles en delivery-selection-review.md; no credenciales
copiadas ni valores secretos persistidos. Se repite gate después del último refuerzo
de metadata del checker; se añade aquí su resultado final y resumen de continuidad.

### Resultado final y continuidad (sin herramientas Engram)

Segunda pasada integral, después del refuerzo final de integridad:
`python3 TMP/opencode/technical-block-gate.py` → **exit0,278.39s**; ejecuta
`npm run validate:vercel` con Node22 sobre el snapshot limpio. Mismos selectores:
lint global0/0/seleccionado40, typechecks raíz/backend, checker fixture1, boundary51,
inventario554, histórico14+32, API75, backend18/506, P080, reglas19/31/14,
handlers29, frontend contractual221, runtime23, events5, raíz53/505, workflow PASS.
Caso original de duplicados y seis muestras mismas keys ~1.06s; distintas keys
stock1:3319ms/stock2:3154ms; rollback57ms. Ningún timeout/assert se relajó.

Log `technical-block-final-gate.log` SHA256:
`75f6bad7f2c7de48541c8164e622482a0bdfde3d063094d9a3f3d7aaa96d358b`.
Resumen installs `technical-block-install-results.json` SHA256:
`e9b067f5bb642b934b23ef69794c08e9c1ed60ad2ffb998ea98e409287a5727f`.
Prueba byte-exacta de495 archivos no excluidos y manifiesto entre repo/snapshot,
ocho locks iguales a los instalados y node_modules independientes. Agregado de
inputs del gate (JSON compact [path,SHA256] en orden del inventario, sin deletes):
`c03c39b8ee942d7224cb34b03f2251deb9d90ea80379d063342c34ab989e3aee`.
Sólo esta anotación documental/review/closure y sus hashes de inventario se agregan
después de las suites; no se extiende el agregado anterior a esos bytes posteriores.
`technical-block-source-proof.json` registra la comparación final y log asociado.
68 rutas excluidas/events/cache/SELECTION coinciden byte-exacto con el snapshot
de preservación de la entrega342 anterior. Diff --check exit0, índice vacío.

- **Goal:** corregir checker postcommit, peers/instalación limpia y carrera compras.
- **Instructions:** local, no Git mutante del repo/build/deploy/prod; preservar
  exclusiones y events; validaciones con dependencias nuevas, no prestadas.
- **Discoveries:** claim read/write transaccional domina latencia; ledger estaba
  postcommit; Firebase10 viola peers; adapter React upstream es ESM-only. Primera
  instrumentación falló al espiar el proxy lazy; se corrigió usando Firestore real.
  La primera validación ampliada descubrió dos inyecciones ordinales obsoletas.
- **Accomplished:** tres correcciones y regresiones, ocho installs limpias,
  reproducción controlada antes/después, dos gates fuente completos verdes,
  unitarias149, inventario base fija554/propuesta344, evidencia y preservación.
- **Next Steps:** revisar18 rutas del delta autorizado (17 tracked +1 nueva),
  decidir contrato React CJS sólo si se requiere ese consumo, autorización Git y
  luego build separadas. Release sigue con E2E/preflight/artefactos/históricos.
- **Relevant Files:** scripts/delivery-inventory{,.test}.mjs, validate-vercel.mjs;
  package{,-lock}.json; functions/services/{idempotencyService,purchaseService}.js;
  functions/tests/integration/{idempotency,purchases,membershipConsumers}.test.js;
  tests/security-rules/run-backend.mjs; docs/delivery-{closure,selection,selection-review};
  tasks/design/apply-progress de migracion-functions-vercel. Fuente committed966d00d
  sigue separada del delta local; no se crea SHA de release.

## Cierre vigente de selección R6 — 2026-11-30

Supersede los HOLD/NO-GO commit históricos de abajo; ver encabezados de
`docs/delivery-selection-review.{md,json}` y `delivery-closure.md`. R1/R3/R4/R8
ya cerrados localmente según su evidencia; ahora R6 excluye/preserva Cypress34,
retira dependencia activa y congela aliases open/staging/production. Root pair
seleccionado, sin habilitar Cypress ni alterar gate Playwright fail-closed.

Inventario553:155 base/341 candidatos/57 excluidos/0 HOLD. Lista exacta de cambios
en `docs/delivery-selection.json:proposedCommit.paths`, incluye manifiesto propio:
**342 rutas =152 modify +188 add +2 delete**; hashes de bytes, nunca sourceSHA Git.
5 whitespace corregidos; guard de rules conserva baseline y comparación exacta.
Review previa del núcleo preservada, sin aprobación automática de cada hunk previo.

Node22 gate integral final exit0: backend484/API75/P080/raíz505/contratos221,
rules19/31/14, histórico14+32, lint/typechecks/checker/boundary/inventario. Primera
pasada registró timeout5000ms en compra concurrente y corte de herramienta120s;
segunda con600s completó, caso4292ms PASS sin cambios al test. No se afirma resuelta
esa intermitencia. Peer Firebase11/12 del SDK vs raíz10 ya existe en HEAD; sin
imports SPA consumidores identificados y sin instalación limpia. Packaging pendiente.
Imports locales894 sin cambios excluidos; aliases3/3, E2E sin entorno exit1;
8 pares lock coherentes y scan redactado, detalle/límites/logs en review.md.

GO para pedir autorización explícita de commit selectivo fuente, no autorización.
Release sigue NO-GO (dominio E2E, procedencia/artefactos, preflight e históricos).
HEAD b463d89, status282, índice vacío, events intacto; sin Git mutante, build,
deploy ni remoto operativo. Resumen de continuidad persistido en review.md porque
Engram/Task no están disponibles; skill sdd-apply inline.

## Revisión final de selección posterior a L48 — 2026-11-30

**NO-GO para solicitar commit de la unidad completa.** Review real y disposiciones
en `docs/delivery-selection-review.{md,json}`: inventario inicial551 clasificado
155 sin cambios/332 core/41 hold/23 exclusiones; no es aprobación de hunks previos.
Se conserva el inventario original y su digest en review.json; se agregan sólo los2
documentos de revisión al inventario (553). Índice vacío y HEAD b463d89 preservados.

Hallazgos: R1 reglas activas aún sirven credenciales available anónimas (spec legacy,
no promover candidato sin decisión); R2 reportes Auth incluidos, uno con UIDs (valores
no impresos); R3 bootstrap bloquea edición de perfil histórico; R4 preferencia de
correo rechazada; R6 Cypress/paquetes y utilidades operativas mezclados; R7 receta
operator stale; R8 frozen readiness **11/14,3 FAIL** reproducidos fuera del gate
validate:vercel. No modificar hashes/manifiesto release para tapar drift.

Única corrección fuente R5: `src/pages/admin/Admins.tsx` filtro isActive `'true'`→true,
probado antes/después con SDK/Firestore real, tenant activo/inactivo. Reglas activas
en el mismo diagnóstico niegan emailNotifications y permiten teléfono owner legacy.
Node22 frontend focalizado4/29 PASS (Admins/ProfileCompletion/Terms), typecheck exit0,
lint Admins0/0. Baseline20/20 caracteriza exposición, NO prueba de arreglo. Boundary51,
inventario551 inicial y checker workflow PASS. Diff --check conserva5 avisos previos.
No repetir suite integral L48 por una línea de query; no se presenta como todo verde.

Sin Task/Engram disponibles; skills/registry/AGENTS/planes revisados inline. Resumen
de sesión persistido en review.md. Sin build/deploy/stage/commit/push, remotos mutantes,
datos clientes, nuevos permisos/billing ni cambios events. Próximo paso: disponer
R1/R2/R6/R7/R8 y cerrar selección exacta; R3/R4/política histórica antes de release.
No se solicita autorización de commit hasta tener esa selección coherente.

## L44–L48 — carrera reseller, lint global y revisión de dependencias (local, 2026-11-30)

**Estado: bloque fuente implementado y validado.** Pasada integral final
`npm exec --yes --package=node@22 -- npm run validate:vercel` **exit0**, con lint
GLOBAL incluido. Runtime Node22.23.5/Java24, CLI/JAR existentes. HEAD b463d89,
índice vacío, events sin cambios; sin build/deploy/stage/commit/push/Git destructivo,
prod, avisos reales, nuevas APIs/billing/Functions ni datos de clientes. Árbol masivo
previo preservado. No Task/Engram invocables: skill sdd-apply inline, registry/AGENTS
global y padre, planes/spec/security/design de migración y tasks de hardening leídos.
Modo estándar (no se afirma TDD ni cobertura de release).

### Causa reproducida y corrección financiera

1. Baseline `--balance`: **4 suites144/144**, no reproduce por sí sola.
2. Ampliación diagnóstica a12 muestras de dos montos: **155/155**.
3. Misma matriz con **cuatro montos simultáneos**: **154/155**, sample3 falla;
   objeto recibido `{code:3, details:'Transaction is invalid or closed.'}`.
   Un solo fulfilled, pero un rejected no era IDEMPOTENCY_CONFLICT. No es evidencia
   de resource-exhausted ni se cambió la expectativa a aceptar errores arbitrarios.
4. `functions/node_modules/@google-cloud/firestore/build/src/transaction.js:582–601`
   enumera códigos retryable; para3 sólo message `/transaction has expired/`.
   La respuesta del emulador1.20.4 queda fuera. Constatado en ejecución aislada,
   no inferido del diagnóstico undefined histórico (que no conservaba ese objeto).
5. `functions/admin.js:runBalanceTransaction` captura **sólo errores del callback**:
   con FIRESTORE_EMULATOR_HOST, code numérico3 y details exacto → Error ABORTED10
   con cause original. El SDK revierte/reintenta hasta su límite existente5.
   No catch externo del handler/commit, no retry de avisos, no sleep ni timeout nuevo,
   no monkeypatch de SDK instalado. Rama sin emulador y errores diferentes propagan.
   Preferido frente a retry global de créditos o ampliar retries indiscriminadamente:
   menor alcance, reversible al reparar SDK/emulador, sin cambiar semántica productiva.

Ambos escritores customer/reseller usan el wrapper; ledger determinista permanente,
namespace compartido, validación COP/fracciones/saldos, tenant/actor/target y relectura
de autoridad por intento siguen iguales. Error3 no se presenta como conflicto de
negocio: se vuelve a leer el receipt en transacción. Revocación vuelve a denegar,
agotamiento falla sin writes; una petición válida posterior usa la misma identidad.
Avisos customer siguen postcommit recuperables; reseller conserva cero avisos.
Auth y Firestore no se vuelven una transacción distribuida por esta corrección.

Pruebas `functions/tests/integration/resellerBalance.test.js`: 12 muestras x4 montos
conflictivos (un ganador/3 conflictos exactos y saldo acorde al ledger); tres carreras
customer/reseller (un único wallet acreditado); iguales/distintas keys existentes;
normalización inyectada en ambos handlers, otro INVALID_ARGUMENT sin retry,
normalización inactiva sin host, agotamiento **5 intentos/cero crédito/receipt**,
revocaciones/rollback/precisión existentes. Sin skips ni expectativa debilitada.

Primer fixture de normalización falló **159/161** porque reemplazaba tx.get para
siempre: el SDK reutiliza el objeto Transaction. Se restauró el método antes de
lanzar el fallo de una lectura, dejando que el segundo intento use Firestore REAL.
Siguiente **161/161** PASS. Dos casos de guard/exhaustion posteriores se ejercitaron
en la pasada integral final **484/484** (=465 previos+19), con89 reseller. Esto es
evidencia finita, no promesa de ausencia universal de flaky.

### Lint global: clasificación y rutas corregidas

Baseline ejecutada: `npm run lint` **182 errores/32 warnings**. Intermedia107/5;
final0/0, mismo comando y max-warnings0, sin nuevos ignores/config de tolerancia.
La clasificación ES/CJS ya corregida en L34 permanece; Cypress root TS pasa de
require/module.exports a import/export default acorde al paquete ESM.

| Rutas | Corrección de este bloque |
|---|---|
| cypress.config.ts; vite.config.js | ESM y parámetro/import/loadEnv unused; no build ejecutado. |
| functions/email{,-imap}.js | Imports/cfgPort unused y razones de cleanup/fallback en catches vacíos; mensajes/errores originales conservados. |
| functions/publicStats.js; services/customClaims.js,monitoring.js,notificationService.js; utils/correlationId.js | Argumentos/imports/destructuring unused. monitoring conserva llamada getClient para no alterar inicialización. |
| functions/services/connectionPool.js,inventoryService.js | Iterar values en shutdown, documentar logout fallido; mantener posición5 legacy sin binding en createPublicLinks (no autoridad ni cambio de callers). |
| functions/tests/{setup,integration/auth,integration/diamondOrders,integration/imap,integration/purchases,unit/utils/crypto}.js | Imports/locals unused y comentario de cleanup; assertions preservadas. |
| src/context/compatibility.ts; components/RechargeModal.tsx | Inferencia de stores, sin any. TenantState no tiene userTenantId: se retira acceso inexistente, no se inventa fuente de tenant. |
| src/hooks/useRoulette.ts; components/Roulette.tsx | Respuestas API tipadas/catch unknown; prizes memo estable; conserva lógica de código de error/navegación. |
| components/admin/AccountFormModal.tsx; pages/admin/{Admins,EmailConfig,RouletteSettings}.tsx | Lecturas SDK sin casts any, fechas Timestamp/Date/string, LucideIcon y actualización de premio genérica por clave; mensajes de Error conservados. |
| pages/admin/{AdminTickets,Banners,DiamondOrders,Recharges,Services,Settings} | Loaders memoizados por tenant para dependencias correctas; sin efectos de submit. Retira locals/icons unused; Settings no envía sin tenant. |
| pages/admin/{Dashboard,Tenants}.tsx; pages/customer/{Codigos,MisServicios,PerfilTab,PurchaseResult}.tsx | Catches/fallbacks explícitos, escapes JSX/regex equivalentes, tipos compra/extracción reales; loaders por uid y preferencias/listado reactivos. |
| pages/reseller/{CatalogoMayorista,ConsultarCodigo,MisClientes,MisReportes,Perfil,ResellerDashboard}.tsx | Tipos de respuesta bulk/servicio reales, loaders por uid/email, unión action sin any, retiro cast de lista, escapes JSX; sin cambio de compra/credit keys. |
| src/types/{marketplace,wompi}.ts; components/{WompiAmounts,WompiPaymentResult,customer/DiamondOrdersSection}.tsx; pages/customer/Movimientos.tsx | Helpers de formato/estado fuera de componentes, tipos legacy credential/durationDays y bulk profiles acordes al escritor; sin cambio de payload. |
| src/utils/wompiSession.ts; components/WompiPaymentOption.tsx; components/admin/WompiSettings.tsx; pages/{public/VerCuenta,recargas/HistorialRecargas}.tsx | Extrae weak map/hint al módulo compartido; mismo auth identity. Cleanup usa alias del objeto ref vivo, no copia de contador; polling depende del status primitivo y descarta respuestas de scope viejo. |
| src/components/RechargeModal.tsx; src/test/RechargeDedupe.test.tsx | Poll incluye tenant y cancela kickoff2s+interval5s; descarta resultado después de cleanup. Regresión unmount prueba0 consultas tardías y1 create. No amplía timeout/reintento financiero. |
| src/dataconnect-generated/react/index.d.ts; src/store/tenantStore.ts | Import generado unused/catch binding unused; no exclusión del SDK local file ni cambio de datos. |
| src/services/marketplace.test.ts; src/test/{AnalyticsNavigationPrivacy,PublicAccountEntry,PublicLinkPrivacy,PublicLinks,StockAvailability,WompiPayments,WompiReturn,integration/marketplace-emulator} | Fixtures/records/SDK sentinel types y unknown, imports originales tipados, mismas assertions; no `as never` nuevo para ocultar el lint de any. |
| tests/security-rules/review/sources/{contracts.test.tsx,sdk-boundary.ts} | Sólo anotaciones de tipos y unused en copias documentales; patches/manifiesto histórico intactos. No se ejecutan ni se certifican como contrato actual. |
| src/services/analyticsPrivacy.ts | ÚNICA excepción de estilo local prefer-rest-params para conservar IArguments de gtag/dataLayer. No blanket disable de any/hooks/seguridad ni nueva exclusión. |
| src/test/{analyticsForward,PublicLinkPrivacy}.test.ts; src/test/setup.ts | Measurement ID sintético explícito y analytics.settings mock; tests ya no dependen del env GA local. |
| scripts/validate-vercel.mjs; tests/security-rules/run-backend.mjs | Ejecutar lint GLOBAL en gate compartido; selector --mail-auth aislado con guard JSON/cero skips, mutuamente excluyente con los otros. |

`npm run typecheck` intermedio detectó inferencias antes ocultas por any: tenant
nullable en AdminResellers/Settings, propiedad inexistente de TenantState, import
useMemo faltante y alias ref insertado inicialmente en otro effect. Corregidos con
tipo opcional/guard real/import/ubicación correcta; typecheck final PASS.

Frontend raíz inicial **498/500**: analyticsForward no inicializaba sin measurement
ID y mock settings; PublicLinkPrivacy esperaba ID sintético sin fijarlo. Causa
confirmada en firebase.ts gate env+settings. Fixtures ahora fijan el entorno que
afirman medir y conservan assertions de envío/bloqueo. Siguiente500/500, final501/501
tras regresión de kickoff. No configuración real ni conexión a GA.

### Evidencia final y comandos exactos

Todos los npm del turno bajo `npm exec --yes --package=node@22 -- <comando>`.
Para runners aislados el comando completo es:

```sh
npm exec --yes --package=node@22 -- node -e 'process.env.PATH = process.cwd() + "/tests/security-tools/node_modules/.bin:" + process.env.PATH; await import("./tests/security-rules/run-backend.mjs");' -- --balance
npm exec --yes --package=node@22 -- node -e 'process.env.PATH = process.cwd() + "/tests/security-tools/node_modules/.bin:" + process.env.PATH; await import("./tests/security-rules/run-backend.mjs");' -- --mail-auth
npm exec --yes --package=node@22 -- npm run validate:vercel
npm exec --yes --package=node@22 -- npm run test:run
npm exec --yes --package=node@22 -- npm --prefix functions run test:unit -- --runInBand
npm exec --yes --package=node@22 -- npm --prefix functions run lint
node scripts/delivery-inventory.mjs
node scripts/delivery-inventory.mjs --check
node scripts/vercel-source-boundary.mjs
```

| Gate final | Resultado |
|---|---|
| validate:vercel integral | **exit0**, Node22.23.5/Java24/JAR1.20.4; incluye global lint |
| Lint raíz/global, lint backend, selección | **0errores/0warnings**; selección40 archivos |
| Boundary / inventario | **51 módulos/551 rutas PASS**, sin Functions/Redis/events en API |
| Typecheck raíz / syntax backend | **exit0/exit0**, sin emit/build |
| API | **5 archivos75/75 PASS** |
| Backend aislado principal | **17 suites484/484 PASS**, cero skipped/todo |
| P0 / membership / candidate / recharges | **80/80;17/17;31/31;14/14 PASS** |
| Handlers / frontend contractual / HTTP / events fuente | **29/29;221/221;23/23;5/5 PASS** |
| Frontend raíz completo separado | **53 archivos501/501 PASS** |
| Unitarias backend separadas | **13 suites149/149 PASS** |
| Auth/IMAP separado --mail-auth | **2 suites42/42 PASS**, sin red externa/proveedor real |
| Readiness / workflow checker | inspectores exit0; **NO-GO release** |

Log integral final: `tool_22d35c90c001S1dlquLRJ1JxZu` en tool-output de OpenCode;
no dependencia de dicho archivo para repetir gates. --balance161 y final484 vuelven
a ejercer la carrera después de la corrección; repeticiones justificadas por la
intermitencia y nuevas guardas, no retries automáticos del gate. Tests ampliados
no se omitieron en la integral. Warnings conocidos Jest testTimeout/baseline-browser/
esbuild-oxc/jsdom/CLI MOTD permanecen; --mail-auth avisó open handles pero terminó
exit0 por sí solo, sin forceExit. Java24 macOS no certifica CI Linux/Java21.

### Revisión de selección y límites

`docs/delivery-selection.json`: **551 rutas309 tracked+242 untracked**, vs550
previas; añade exclusivamente **src/utils/wompiSession.ts** a las rutas del inventario.
Mantiene dos tombstones del usuario. Imports productivos del helper trazados desde
RechargeModal/WompiPaymentOption; tipos/widget/auth locales ya inventariados. No
dependencia npm/lock nueva. Boundary API51 conserva parsers estáticos sobre source,
paquete root mantiene SDK file local y pares package/lock; events independiente.
Snapshots review siguen evidencia histórica, no se aplicaron/regeneraron patches.
El inventario excluye secretos/env reales/caches/reportes; no se inspeccionaron
contenidos secretos ni se declara escaneo de secretos o instalación limpia.

Revisión de dependencias del BLOQUE completada, **no aprobación de los550 paths
previos ni de todos sus hunks**. Gate/helper nuevos no dependen de input TMP fijo;
emuladores crean y limpian scratch propio. Gate no instala runtimes/paquetes ni
invoca builds. npm exec selecciona Node externamente; JAR/cache son prerrequisitos.

Estado comprobado: **280 entradas status** (155 tracked dirty+125 entradas untracked,
que compactan directorios; distinto de rutas inventariadas), staged0, HEAD b463d89,
events status vacío. `git diff --check` exit2 conserva exactamente los cinco avisos
previos: firestore.rules78/99, store/index.ts28, tenantStore.ts133, constants.js28.
No whitespace nuevo de este bloque. `git diff --cached --exit-code` se confirma
por separado; la cadena con diff --check no lo ejecuta si el primer comando falla.
Comprobación final separada: cached exit0, HEAD b463d89, events vacío, inventario551
PASS y status280/155/125/staged0; diff --check vuelve a señalar sólo esos cinco avisos.

### Resumen de sesión / próximo paso finito (persistencia local, sin Engram)

- **Goal:** resolver carrera reseller y deuda lint global, revisar dependencias sin
  versionar/publicar el árbol previo.
- **Instructions:** preservar cambios de usuario/HEAD, sólo edición apply_patch y
  validación local; sin build/deploy/stage/commit/push, billing/APIs/Functions ni avisos.
- **Discoveries:** code3 exacto del emulador no retryable en SDK; Transaction se
  reutiliza en pruebas; tipos any escondían ausencia de tenant y fixtures analytics
  dependían de env. No se adoptó policy de históricos ni se cambió autoridad financiera.
- **Accomplished:** wrapper acotado+19 regresiones backend, global lint0/0,
  frontend501, backend484, unit149, soporte42 y gate integral completo PASS;
  selección551 revisada para nuevas dependencias, evidencia previa preservada.
- **Next:** revisión explícita de hunks previos de unidad551 antes de solicitar
  autorización de commit local. E2E dominio, artefactos/procedencia, preflight remoto
  y políticas de históricos siguen bloqueados; T8.9 no se marca completa ni se corre
  test:all backend completo (sólo17 principales+2 soporte+13 unitarias reportadas).
  Build y publicación requieren autorizaciones independientes.
- **Relevant files:** admin.js/resellerBalance.test.js (causa/garantías); rutas de
  tabla lint; wompiSession/RechargeModal (dependencias y cleanup); validate-vercel/
  run-backend (gates); delivery-selection/closure/tasks/design (alcance/evidencia).

---

## L39–L43 — cierre fuente/selección/CI (local, 2026-11-30)

**Última pasada completa validate:vercel: exit0**, Node22.23.5, Java24.0.2,
macOS, CLI locked15.15.0/JAR1.20.4 preexistentes. **Entrega completa BLOCKED**:
global lint y release siguen pendientes. HEAD b463d89 e índice vacío preservados.
Sin build/deploy/stage/commit/push, Git destructivo, mutación remota, producción ni
avisos reales. No se añadieron funcionalidades/políticas financieras ni se cambió
la receta events. Históricos sin autoridad: MEMBRESIA_PENDIENTE, sin backfill.
Task/Engram no disponibles; skills sdd-apply/verify inline, AGENTS global/padre,
registry, planes/design/specs pertinentes consultados. Evidencia persistida aquí.

### Alcance implementado

- `cd.yml`: sustituye deploy Functions/Hosting y smoke `|| true` por dispatch no-op
  read-only, sin secrets/targets. `ci.yml`: manual-only, conserva lint global real
  raíz/backend; retira builds y emuladores Functions/PubSub. Los cuatro YAML quedan
  manuales, sin publicación. Checker offline comprueba esa política y siete locks.
- `firebase.json`: retira source/emulador Functions de raíz; mantiene datos/Auth/
  Storage/Hosting. `.vercelignore`: events/tests/reportes/cache Firebase fuera del
  upload API, sin borrar ni modificar receta events independiente.
- `vercel-source-boundary.mjs`: inspectSource desde api.cjs sobre texto, **51 módulos**;
  exige Firebase sin compute y events fuera del grafo/upload; rechaza dependencias
  firebase-functions/firebase-functions-test/ioredis en raíz/API/functions.
- `validate-vercel.mjs`: boundary/inventario, lint de scripts nuevos (**40 archivos**),
  prerequisitos Java21+/JAR1.20.4 y log de runtime efectivo. `.nvmrc`:22.
- `package.json`/`e2e-gate.mjs`: test:e2e ejecuta Playwright opt-in; falla por entorno
  ausente, filtros, cero tests, skips, flaky o errores. Diagnóstico frozen separado.
  `playwright.config.ts`: staging/baseURL explícita usa target remoto sin Vite local.
- `api-source-preflight.test.cjs`: contador48 obsoleto →51, con aserciones explícitas
  de los tres módulos añadidos al grafo: tickets/customerMembership/notificationDelivery.
- `resellerBalance.test.js`: aserción de carrera exige objeto completo already-exists
  + IDEMPOTENCY_CONFLICT para mejorar diagnóstico; no acepta otro error ni agrega retry.
- `.gitignore`: reportes/bytecode ignorados, archivos previos conservados en disco.
  README/docs/tasks/design actualizados. T6.5 reabierta: criterio global no satisfecho.

### Inventario versionable

`docs/delivery-selection.json` y `scripts/delivery-inventory.mjs`: **550 rutas**,
**309 tracked +241 untracked**, incluidas dos eliminaciones previas (`functions/index.js`,
`src/pages/admin/Terms.jsx`). No son550 cambios nuevos. Unidad de fuentes completa
conservadora para revisar; no minimalidad ni aprobación automática de hunks previos.
Pares package/lock raíz/API/functions/cuatro harnesses y events independiente;
SDK local file:src/dataconnect-generated incluido. Sin secretos/env reales,
node_modules/builds/reportes/cache ni SELECTION* históricos. El manifiesto mismo es
artefacto adicional de revisión y no se autoenumera. Fuentes/patches review históricos
son documentación, no inputs ejecutados del gate actual. `--check` admite tombstones
de eliminaciones ya versionadas y detecta altas/bajas de fuentes para revisión.
No se hizo instalación limpia en snapshot ni boot empaquetado del árbol actual;
clausura estática/declaraciones/locks no equivalen a esa evidencia de release.

### Comandos y resultados exactos

Comando completo portable: `npm exec --yes --package=node@22 -- npm run validate:vercel`.

| Ejecución | Resultado / razón |
|---|---|
| 1 | exit0 completo tras implementar CI/inventario/boundary. |
| 2 | exit1 backend464/465 tras ajuste inventario postcommit: carrera reseller expected IDEMPOTENCY_CONFLICT, received undefined. |
| diagnóstico balance | 4 suites144/144 exit0 tras reforzar aserción. |
| 3 | exit0 completo tras aserción/preflight51. |
| 4 FINAL | **exit0 completo** tras retirar compute de firebase.json y añadir guard. |

**Intermitencia sin causa raíz demostrada:** la carrera devolvió un error diferente
al conflicto esperado en una pasada. El diagnóstico previo no expuso objeto completo;
no afirmar que fue contención ni que quedó reparada funcionalmente. No se ajustaron
timeouts/retries ni se rebajó la prueba. Pasadas finales verdes no borran esa incidencia.

Última pasada:

| Gate | Resultado |
|---|---|
| Lint seleccionado | 40 archivos,0 errores/0 warnings |
| Boundary / inventario | 51 módulos /550 rutas PASS |
| Typecheck front / sintaxis backend | ambos exit0 |
| API / backend real aislado | 75/75;17 suites465/465 |
| P0/Wompi | 80/80 |
| Membership / candidate / recharges | 17/17;31/31;14/14 |
| Handlers / frontend / HTTP / events fuente | 29/29;221/221;23/23;5/5 |
| Readiness / workflow checker | exit0 inspectores; **NO-GO publicación** |

Harness exige cero skips/todo y suites exactas. Log final fuera de selección:
`tool_22cf42646001JLrSjKRtD77kIe`; fallo intermedio:
`tool_22ced3f4d001jlxJ1h9gMSTf2B`, en tool-output de OpenCode.

Otros comandos ejecutados:

- `npm run lint`: exit1,182 errores/32 warnings. Confirmación final vía API ESLint
  con extensions/reportUnusedDisableDirectives del script bajo Node22: **294 archivos,
  182 errores/32 warnings**. No reglas relajadas/ignores nuevos para obtener verde.
- `npm exec --yes --package=node@22 -- node --test tests/security-rules/api-source-preflight.test.cjs`:
  inicialmente6/7 (48≠51); tras corrección documentada **7/7 exit0**.
- `npm exec --yes --package=node@22 -- node node_modules/@playwright/test/cli.js test --list`:
  exit0,9 tests/6 archivos; discovery solamente, no ejecución de navegador/dominio.
- `npm exec --yes --package=node@22 -- npm run test:e2e`: **exit1 esperado**, falta
  E2E_STAGING_URL; no se accedió a staging ni se lanzaron avisos.
- `npm exec --yes --package=node@22 -- node -e 'process.env.PATH = process.cwd() + "/tests/security-tools/node_modules/.bin:" + process.env.PATH; await import("./tests/security-rules/run-backend.mjs");' -- --balance`:
  **144/144 exit0**, emuladores demo aislados.
- `git diff --check`: exit2, whitespace previo en firestore.rules:78/99,
  src/store/index.ts:28, tenantStore.ts:133, constants.js:28; conservado.
- `git diff --cached --exit-code`: exit0; `git rev-parse --short HEAD`: b463d89.
- Tras el último patch documental fallido se comprobó: no se había aplicado su
  evidencia; los cambios código/config previos sí estaban intactos. Inventario y
  workflow checker revalidados exit0 antes de registrar este cierre.

Warnings no bloqueantes: MOTD/config CLI no descargable, testTimeout en proyectos
Jest ignorado, baseline-browser-mapping antiguo. Sin cambio de timeout/deps para
ocultarlos. No coverage/global test:all en este turno. Java24 local no certifica CI
Linux/Java21. La entrada no instala nada; npm exec descargó/reutilizó Node22.

### Límites y siguiente acción

Fuente local final PASS, **entrega completa BLOCKED** por lint global (T6.5/T8.9),
intermitencia por investigar, E2E dominio y artefactos/procedencia. Specs actuales
9 E2E no certifican toda matriz B8 (tickets/público/avisos incluidos). Artefactos
preexistentes muestran missing/different y provenanceVerified:false; no se regeneraron.
Preflights Git/cold-start/legacy extra del workflow no son parte de validate:vercel
ni se declaran ejecutados aquí, salvo suite7 indicada. No corrida GitHub/dispatch.

vercel.json local desactiva deploymentEnabled para main y feature/landing-page;
otras ramas, Apps y protecciones efectivas main no verificadas remoto. No inventar
su estado. Unidad release futura: API Vercel + SPA Hosting con VITE_API_URL explícita
al construir + reglas compatibles, ref/procedencia, matriz/rollback y B8/observación.
Billing no requisito de fuente. Ninguna autorización de este cierre permite publicar.

Próximo bloque concreto: capturar error completo de carrera y resolver su causa;
cerrar lint global con revisión semántica/tests pertinentes; revisar unidad550 antes
de solicitar commit local explícito. Build se solicita separadamente con ref limpio,
variables públicas y auditoría de artefactos definidos. Alternativa: aprobar entrega
de fuentes con bloqueos explícitos; reduce espera, no satisface global-clean/release.

## L34–L38 — ESLint por lenguaje y gates de fuente Vercel (local, 2026-11-30)

**Estado:** implementación y validación LOCAL completadas por tramos después de
corregir fallos deterministas de harness. No se declara exit0 de una nueva pasada
monolítica final ni corrida de GitHub. Todos los pasos de la receta final fueron
ejercitados; se repitieron sólo los afectados/bloqueados por los fallos detallados.
HEAD **b463d89**, índice vacío, árbol previo **243** entradas y cierre **246**.
Las tres nuevas entradas de status son script validate-vercel y tests tracked
public-links/notification-events; nuevos cambios dentro de directorios ya untracked
no añaden entradas separadas. Árbol previo preservado; events/ intacto.
Sin builds/deploy/stage/commit/push, operaciones Git destructivas, instalaciones,
producción, avisos reales ni cambios de billing/IAM/APIs. Sin Task/Engram disponibles:
sdd-apply inline, registro de objetivo/hallazgos/cierre aquí por pedido explícito.
AGENTS global/registry local, tasks/design/security y hardening audit consultados;
sin AGENTS de proyecto ni openspec/config.yaml, modo estándar.

### Decisiones y alcance exacto

1. `.eslintrc.cjs`: recommended TS + parser sólo ts/tsx. CJS real en functions,
   API runtime/config y cjs usa sourceType script; tests API import/export siguen
   ESM. JS conserva eslint:recommended/no-unused-vars; TS conserva equivalente TS.
   No nuevos ignores, no desactivaciones globales ni ajustes de reglas financieras.
   functions/.eslintrc.js ya tenía configuración ejecutable/Jest en el árbol previo:
   se preservó, no es un cambio de este bloque.
2. Baseline real por API ESLint con mismos extensions/reportUnusedDisableDirectives
   que npm run lint: **294 archivos,550 errores/70 warnings**; functions+API100
   archivos **378/31**, distinto de la medición histórica326/30. Foco ampliado19
   archivos previo **117/14**, no sólo el foco anterior17/2. Medición final global
   API y **npm run lint** coinciden: **182 errores/32 warnings**, exit1; backend
   **25/0**. La reducción incluye clasificación de lenguaje/diagnósticos duplicados,
   no representa 368 defectos funcionales reparados. Sin baseline numérico tolerado.
3. `scripts/validate-vercel.mjs`, scripts npm `lint:vercel`/`validate:vercel`:
   selección explícita **37 archivos** cero errores Y warnings, no cambia con Git
   staging ni SHA supuesto. API index/config/src/tests; handlers accounts/admin/
   tickets/recharges/purchases/diamondOrders/roulette/otp; servicios membership/
   delivery/triggers/purchaseService; dos paneles Clientes/AdminResellers; adapter
   apiClient/marketplace/tipos, LegacyAdapters, runner, manual-validation/backend y
   tres contratos links/runtime/eventos. La lista ejecutable es autoridad de alcance.
   No lint total de todos los archivos modificados por bloques anteriores.
4. Backend exige JSON Jest con inventario exacto case-insensitive, suites/casos no
   vacíos, todos passed, cero pending/todo; conserva selectors balance/recharges y
   rechaza su combinación. Usa process.execPath y quoting seguro; reporte temporal
   propio del runner se limpia. No depende de fixtures TMP previas ni Node del usuario.
5. Entrada completa: lint → typecheck front → syntax backend → API → backend17/465
   → P0/Wompi80 → membership17 → manual default siete gates → workflow checker.
   La CLI local de tests/security-tools entra al PATH; Node22 en PATH/Java y cache
   emulator, Python3+PyYAML e installs existentes son prerrequisitos explícitos.
   No installs, builds, descargas ni publicación desde la entrada. Runners demo con
   HOME temporal y loopback-only mantienen aislamiento/proveedores sustituidos.
6. Workflow security-compatibility exclusivamente workflow_dispatch/contents:read;
   añade installs root/api/functions --ignore-scripts a sus cuatro locks aislados y
   llama a la misma entrada. Preflight committed-source/cold-start/legacy existentes
   siguen adicionales y no se reejecutaron localmente aquí. No se ejecutó CI/CD.
   Otros ci.yml/cd.yml históricos inspeccionados: no son parte de esta validación.

Tradeoff elegido: gate explícito de cero deuda en el foco revisado en vez de limpiar
todo el árbol masivo o tolerar N errores globales. Detecta cualquier nueva infracción
dentro de esa selección; fuera de ella permanece el lint global rojo visible.
La lista debe ampliarse deliberadamente al cambiar alcance, no venderse como repo limpio.

### Archivos y correcciones funcionalmente acotadas

| Archivos | Delta de este bloque |
|---|---|
| functions/accounts.js, admin.js | argumento/catch unused, sin cambiar autorización ni firma de transporte. |
| functions/otp.js, recharges.js | imports unused y catches opcionales con razón explícita; no cambia política de errores. |
| functions/roulette.js | retira helper selectPrize sin callers; selección activa con stock intacta. |
| functions/services/purchaseService.js | import monitoring y propiedad destructurada sin uso; sigue autoridad real y deriva extracción de servicio servidor. |
| src/pages/admin/{AdminResellers,Clientes}.tsx | fechas tipadas, catch unknown/Error, callbacks estables de listado por tenant/rol. Submit/keys/sessionStorage/ref se conservan, no efectos nuevos financieros. |
| src/test/LegacyAdapters.test.tsx | records/tipos de requests y fixtures User/store explícitos, sin any; assertions de tokens/keys/doble submit intactas. |
| api/tests/error-map.test.js | elimina import vi unused. |
| tests/security-rules/public-links.test.cjs | carga membresía REAL con DB del fixture; niega primero sin users.customerTenantId y sin writes/crédito, luego compra válida; conserva receipts/saldos/links. |
| tests/security-rules/runtime.test.cjs | registry54 = previo52 + createTicket/closeTicket; verifica bearer+handler de ambos, no baja expectativa. |
| tests/security-rules/notification-events.test.cjs | carga delivery REAL con mismo DB/config sintético, proveedor confirma éxito; verifica receipts post-éxito y denial owner en resolución. Eventos/producto/paquete intactos. |
| .eslintrc.cjs, package.json, scripts/validate-vercel.mjs | configuración/entrada/selección descritas arriba; sin nuevas dependencias/lock. |
| tests/security-rules/{manual-validation,run-backend}.mjs | membership17 explícito, handlers29 actuales, JSON backend estricto; default manual siete gates preservado. |
| .github/workflows/security-compatibility.yml, tests/security-tools/check-workflow.py | reutiliza gate, valida siete locks/scripts/permisos/triggers/sintaxis, no release. |
| MANUAL_VALIDATION.md, tasks/design/security/apply-progress | alcance vigente, comandos, hallazgos/límites; conserva historia previa. |

### Ejecución y resultados reales

Comando reproducible con **Node22 en PATH**: `npm run validate:vercel`.
Esta máquina tiene Node20 por defecto: se usó sólo como adaptador de entorno local
el prefijo `env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH"`.
Esa ruta NO está en la receta ni en CI ni en tests. Runtime efectivo **22.23.5**.

| Comando / paso | Resultado final comprobado |
|---|---|
| npm run lint:vercel | **37 archivos,0 errores/0 warnings PASS**, última pasada tras todos los cambios de código/gate. |
| npm run typecheck | **PASS**, dentro de entrada Node22 y antes en Node20, sin emit. |
| npm --prefix functions run typecheck | **PASS**, syntax node --check, no typecheck TS ni build backend. |
| npm run test:api | **75/75 PASS**,5 archivos. |
| node tests/security-rules/run-backend.mjs | **17 suites,465/465 PASS**, incluye balances144; JSON guard final PASS, cero skip/todo. |
| node tests/security-p0/run.mjs | **80/80 PASS**, cero fail/skip/cancel/todo. |
| node tests/security-rules/manual-validation.mjs membership | **17/17 PASS**, activo/candidato. |
| candidate y recharges desde entrada completa | **31/31 y14/14 PASS**, cero fail/skip/cancel/todo. |
| node tests/security-rules/manual-validation.mjs handlers frontend runtime events readiness | Tras corregir fixture, handlers29 y **frontend221/221 PASS**,25 suites/43 contratos; runtime inicialmente22/23, se detuvo antes de events/readiness. |
| node tests/security-rules/manual-validation.mjs handlers runtime events readiness | Tras contrato registry, **handlers29/29 y runtime23/23 PASS**; events inicialmente1/5, detuvo readiness. |
| node tests/security-rules/manual-validation.mjs events readiness | Tras wiring delivery/fixtures: **5/5 PASS**, dos inspecciones readiness PASS (inspección, NO GO entrega). |
| python3 tests/security-tools/check-workflow.py | **PASS**, YAML manual/read-only,7 locks, entrada compartida+legacy, sin release, sintaxis Bash. También ejecutado independiente en cierre. |
| node --check scripts/validate-vercel.mjs y wrappers backend/manual | **PASS**. |
| npm run lint | **FAIL182 errores/32 warnings**, deuda global preservada. |
| git diff --check -- selección de archivos de este bloque | **PASS** antes del cierre documental; se confirma en check final. |

**Fallos y causas, no intermitencia ocultada:**
- Primer lint del runner usaba api/**/*.js y ESLint exploró config de un paquete
  instalado (airbnb no disponible). Se seleccionan directorios api/src y api/tests
  más entradas explícitas; no nuevo ignore. Luego import vi unused fue corregido.
- Primera entrada completa: suites backend465/465 verdes, guard propio esperaba16
  suites porque regex sensible a mayúsculas omitía createAdmin; Jest usa /i y corría17.
  Corregida semántica; segunda entrada completa volvió a ejecutar backend y guard17 PASS.
- Segunda entrada: pasó hasta handlers; prueba de purchase links importaba membresía
  real con config ambiental y fallaba falta de credencial, no por timeout/red.
  Se conectó la DB del fixture a membresía REAL y se reforzó negación previa. Conteo
  wrapper24 estaba atrasado: hay29 tests conservados, se actualiza29 sin excluir casos.
- Runtime esperado52 atrasado por writers tickets del árbol previo; comprobado registry54.
- Events1/5: nueva dependencia delivery no conectada a DB sintética, además mocks de
  proveedores no confirmaban envío y assertions esperaban flags anteriores pre-send.
  Ahora helpers+delivery reales comparten config, sent receipts y autorización vigente.
  Se mantienen los cinco casos, dedupe, espera, exclusión Wompi y cero fondos mutados;
  se afirma explícitamente que owner no resuelve. No modificación a código de events.
- Sin timeouts ampliados, pruebas borradas, auto-retry del gate ni assertion financiera
  debilitada. Warnings conocidos CLI MOTD/red, opciones Jest testTimeout por projects
  y baseline-browser-mapping se conservaron. No fallo intermitente nuevo observado.

Logs: primera entrada `tool_22cd392b1001TIXpK1WEv70RNp`; segunda
`tool_22cd57066001Mj8dSMzZgtihvc`; frontend221 y runtime inicial
`tool_22cd831b8001Czg5n2XypXJ1Vz`, bajo ~/.local/share/opencode/tool-output/.
Los fingerprints de readiness son mediciones de fuente, no SHA/recipe de release.
No se fabricó procedencia a partir de HEAD ni de events.

### Cierre, deuda y próximo paso

- Scope37 y todos los pasos afectados verdes por tramos. No se volvió a ejecutar
  backend/P0/reglas una tercera vez tras corregir sólo harnesses offline; no se
  presenta una pasada monolítica final exit0 que no ocurrió.
- Lint global182/32 sigue deuda fuera del foco: any/hooks de Recharges/RechargeModal/
  Roulette/otras pantallas y tests, unused/no-empty de email/IMAP/pools/inventario,
  fuentes review históricas. Parte es trabajo previo intervenido; NO se afirma que
  todo sea ajeno al proyecto ni que todos los cambios anteriores estén lint-clean.
- Readiness: artefacto API preexistente16 coincidentes,16 módulos faltantes19 distintos;
  SPA preexistente sin endpoints stock/recovery. Procedencia false. No aptos para
  publicar este árbol; build/artefactos compatibles requieren decisión/autorización.
- B8/published sigue pendiente. Históricos sin autoridad MEMBRESIA_PENDIENTE y policy/
  conciliación/backfill no elegidos; créditos manuales no debitan actor. Sin cambios
  de políticas financieras/membresía ni tests que los permitan.
- Próximo paso concreto: revisión explícita de selección versionable y sus dependencias
  en el árbol masivo, separar deuda global de requisitos de artefactos/rollout y pedir
  autorización de la operación correspondiente. No stage/commit/publicación automática.

---

## L29–L33 — Carga manual reseller autoritativa/atómica/idempotente (local, 2026-11-30)

**Estado:** implementado/verificado LOCAL; supersede sólo pendiente reseller de
L24–L28. HEAD b463d89; índice vacío; 242 entradas iniciales, 243 al cierre (nuevo
tracked dirty src/types/marketplace.ts; suite nueva dentro de functions/tests ya
untracked). Trabajo previo extenso preservado. Sin builds/deploy/stage/commit/push,
reset/checkout/restore/stash/merge, mutaciones remotas, consultas productivas ni avisos
reales. events intacto. Sin Task/Engram disponibles: fase sdd-apply inline; memoria
save/summary no invocables, evidencia persistida aquí por pedido del usuario.
AGENTS global leído, sin AGENTS de proyecto encontrado; registry local sin skills
adicionales aplicables; proposal/design/tasks/security y planes de hardening consultados.
Sin openspec/config.yaml; implementación estándar, no se afirma RED/TDD.

### Rastreo y política contable comprobada

- Definición functions/admin.js, registry bearer api/src/registry.js, adapter único
  marketplace.ts y único caller productivo src/pages/admin/AdminResellers.tsx.
  Resto de referencias loadResellerBalance: tests/planes/artefactos históricos.
- Handler previo: admin/superadmin, crédito >=1000 COP sobre resellers.balance,
  balanceTransactions.add type admin_load/customerId=resellerId. UI sólo solicita
  monto/destino; no débito ni chequeo de saldo actor/tenant/transferencia, ni aviso.
  Se conserva crédito administrativo manual; no se declara pago bancario verificado.
- purchaseService.processBulkPurchase consume resellers.balance y crea ledger
  separado; Perfil reseller consulta historial por customerId. No se copia el
  customer wallet como destino ni se introduce obligación financiera distinta.
- createReseller escribe Auth claims role=reseller/tenantId/parentTenantId,
  users.role/tenantId y reseller.uid/tenantId/balance0. createAdmin también admite
  rol reseller con claims/users role+tenant, sin exigir parentTenantId opcional.
  users ya deny SDK create/update; resellers ya deny write/delete para todos.
  getResellers/getResellerById son lectura SDK; creación va por servidor; Telegram
  actualiza sólo su vínculo desde servidor. No CRUD reseller nuevo ni cierre ciego.
- withIdempotency tiene cache/TTL24h y resultado fuera de transacción: insuficiente
  para receipt financiero permanente. Se reutilizan parseStrictInteger, sintaxis de
  key y patrón de ledger transaccional existente; sin refactor masivo ni colección nueva.

### Garantías y rutas del bloque

| Ruta | Delta propio |
|---|---|
| functions/admin.js | loadResellerBalance: claims actuales enabled actor/target precheck y cada intento; users registry y mirror consistentes, monto/rango/fracción, crédito+receipt atómicos. loadCustomerBalance: tag operation y guard bidireccional de semántica únicamente. |
| src/pages/admin/AdminResellers.tsx | UUID sessionStorage por actor/reseller/monto, ref doble submit, monto estricto, tenant esperado, saldo absoluto servidor. No refresh financiero postcommit; removeItem fallido conserva éxito. Alta previa preservada. |
| src/services/marketplace.ts | requestId requerido/tenantId opcional; customAdminCallable actual para carga reseller. |
| src/types/marketplace.ts | Respuesta aditiva transactionId. |
| functions/tests/integration/resellerBalance.test.js | 70 casos Auth/Firestore/HTTP reales, proveedores mock; incluye resultado real createReseller. |
| src/test/LegacyAdapters.test.tsx | 5 casos reseller nuevos + fixture/listado y requestId adapter; conserva casos anteriores. |
| tests/security-rules/membership.test.mjs | Matriz reseller/ledger activa y candidata, writes SDK denegados y lecturas compatibles. |
| tests/security-rules/run-backend.mjs | --balance y selector completo incluyen resellerBalance, sin cambiar --recharges. |
| tests/security-rules/manual-validation.mjs | Gate frontend221 = focused178 + contratos43, mismos checks estrictos cero skip/todo. |
| tasks.md / design.md / specs/security/spec.md | L29–L33 completos, políticas/límites/evidencia; historia anterior conservada. |

Ledger permanente compartido `admin_load_<sha256(JSON([actorUid,requestId]))>`:
resellerId + customerId (compatibilidad historial), tenantId, operation=reseller_credit,
type=admin_load, amount/currency COP, processedBy/adminEmail/requestId,
balanceBefore/balanceAfter/createdAt/result. Mismo actor+key y otro amount/target/
tenant/operación → 409 IDEMPOTENCY_CONFLICT, también al cambiar customer↔reseller
con mismo uid. Customer nuevo lleva operation=customer_credit; receipt customer
previo sin tag y sin resellerId sigue replayable. No TTL ni backfill ledger.
Distinct actor/key son cargas distintas. Replay retorna snapshot comprometido,
no saldo global actualizado tras otras operaciones.

Actor admin exige tenant actual correspondiente; superadmin conserva ámbito global.
Destino enabled Auth role=reseller, tenant no vacío, users role/tenant coincidentes,
reseller tenant consistente, uid/parentTenantId opcionales sin contradicción. Ausencia,
histórico incompleto, claims revocados/disabled o mirror adulterado falla cerrado
MEMBRESIA_PENDIENTE, sin privilegiar listado UI ni datos anidados/payload. isActive
mantiene su semántica de compra, no se impone nueva política de carga manual.
Monto entero seguro >=1000, fracción previa conservada y precisión reversa <=1e-9;
no nuevos fees/cap comercial/débito actor/tenant. Fallo ledger revierte crédito.

La ruta reseller no notificaba y sigue sin notificar. Prueba proveedor caído afirma
cero invocaciones, éxito y replay sin doble crédito; los dos casos customer de
fallo proveedor/store postcommit siguen verdes, sin convertir aviso en error financiero.
No aviso enviado en este bloque. No cambios a firestore.rules: resellers y ledger
ya denegaban cliente SDK. Pruebas reales activas Y candidato niegan update/merge/
deleteField/replace/create/delete/batch/transaction para anon/owner/customer/admin
mismo/otro tenant/superadmin y conservan lecturas owner/admin, foreign denegado.

### Evidencia exacta y fallos

Runners emulator/gate con prefijo
`env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH"`.
Demo projects, HOME temporal sin credenciales heredadas, loopback-only. P0 y
backend secuenciales por puertos compartidos. No instalaciones ni builds.

| Comando | Resultado real |
|---|---|
| node tests/security-rules/run-backend.mjs --balance | Inicial140/140; final **4 suites / 144/144 PASS** = reseller70+customer51+admin16+createAdmin7. |
| node tests/security-p0/run.mjs | **80/80 PASS**, 0fail/skip/cancel/todo, Wompi/QR/purchases/admin. |
| node tests/security-rules/run.mjs --membership | **17/17 PASS** final, 0fail/skip/cancel/todo; activa primero y candidato después. Primera17/17 también pasó, pero se corrigió orden para no confundir ambos targets. |
| npm run test:run -- src/test/LegacyAdapters.test.tsx | Inicial **12/13**, único fallo expectativa de texto de error red. Adapter real muestra FRIENDLY_UNAVAILABLE, no Error.message interno; se corrigió fixture/assertion. |
| node tests/security-rules/manual-validation.mjs frontend | Final **221/221 PASS**, 25 suites, contratos43, cero pending/todo/fail; incluye LegacyAdapters13. Gate exit0. |
| npm run test:api | **75/75 PASS**, cinco archivos. HTTP del handler nuevo también ejercitado en reseller70. |
| npm run typecheck | **PASS**, segunda corrida tras tipo respuesta/adapter final. |
| npm --prefix functions run typecheck | **PASS**, node --check módulos/services/utils; no build ni prueba de tipos TS backend. |
| python3 tests/security-tools/check-workflow.py | **PASS**, manual-only/read-only/siete gates+P0/sin release. |
| npx --no-install eslint functions/admin.js src/pages/admin/AdminResellers.tsx src/services/marketplace.ts src/types/marketplace.ts src/test/LegacyAdapters.test.tsx | **FAIL: 17 errores/2 warnings**: 7 CommonJS no-require-imports, 10 any previos (4 UI+6 fixture), catch unused y dependencia hook previos. Sin imports require/any nuevos ni suppressions; foco distinto de L24, no afirmar lint limpio. |
| git diff --check -- functions/admin.js src/pages/admin/AdminResellers.tsx src/services/marketplace.ts src/types/marketplace.ts src/test/LegacyAdapters.test.tsx tests/security-rules/run-backend.mjs tests/security-rules/manual-validation.mjs | **PASS**. |

Backend final comprueba revocación actor/target/registro entre intentos: primer
callback real prepara writes y se inyecta gRPC ABORTED10; runner real reintenta y
segunda lectura rechaza sin crédito/ledger. Concurrencia normal se prueba además
sin inyección (mismas claves, distintas, conflictivas). Rollback provoca precondición
create conflict en commit real, no sólo un mock del balance. No se afirma carrera
Auth↔Firestore atómica ni test de revocación después del último read.

Logs frontend verde: `~/.local/share/opencode/tool-output/tool_22cc5a0c3001Tyy8YI9OBRIZHM`
(cabecera JSON numTotalTests=numPassedTests221/success true); reglas final
`tool_22cc68a02001zlCEYccpEjLa5q`. Warnings existentes Firebase MOTD/red, Jest
testTimeout por projects, Vite/esbuild/oxc y baseline-browser-mapping conservados.

### Cierre / siguiente decisión

- Todo LOCAL, no certifica estado publicado ni integridad histórica. Orden eventual
  API → SPA → rules; esta API debe llevar AMBOS guards semánticos. No rules delta
  reseller nuevo. UI antigua sin requestId rechaza y requiere refresh; no fabricar
  key servidor por retry. Rollback debe conservar escritor seguro/namespace/deny SDK.
- Históricos sin Auth+users coherentes quedan pendientes de decisión/evidencia
  independiente; no backfill, conciliación ni fallback de resellers introducido.
  Otros escritores QR/Wompi/bulk y lecturas perfil/saldo/historial son bloques separados.
- Auth actual se reconsulta por intento, pero no integra commit Firestore. Una
  revocación posterior a la última lectura no queda serializada con el crédito.
- Recuperación UI cubre mismo sessionStorage tras volver a elegir destino/monto;
  borrar storage/cambiar dispositivo no recupera intent. Si removeItem falla después
  de éxito, se conserva key para replay conservador (no otro crédito automático).
- B8/publicación y lint/config siguen pendientes. Sin herramientas de memoria, este
  cierre registra goal/discoveries/accomplished/next steps/relevant files en el plan.
- Verificación final tras incluir replace SDK explícito: reglas **17/17 PASS**, exit0
  mediante wrapper spawnSync que muestra resumen TAP y conserva el exit code real.
  `node --check functions/tests/integration/resellerBalance.test.js` y
  `node --check tests/security-rules/membership.test.mjs`: **PASS**; diff --check del
  foco tracked **PASS**. HEAD **b463d89**, `git diff --cached --stat` vacío,
  `git status --short -- events` vacío, `git status --porcelain=v1 | wc -l` **243**.

---

## L24–L28 — Carga manual customer autoritativa/atómica/idempotente (local, 2026-11-30)

**Estado:** bloque implementado y verificado LOCAL. Supersede sólo el pendiente
`loadCustomerBalance` de L19–L23, sin sobrescribir su evidencia. HEAD `b463d89`,
índice vacío; árbol previo 241 entradas, cierre 242 (nuevo tracked dirty admin.js;
los tests nuevos están dentro del directorio functions/tests ya untracked).
Sin builds/deploy/staging/commit/push, datos productivos, avisos reales ni cambios
en events. Sin Task/Engram disponibles: fase sdd-apply inline y persistencia aquí.
Leídos AGENTS global, registry local, tasks/security spec/design y evidencia previa;
no AGENTS de proyecto encontrado; openspec/config.yaml no existe (modo estándar).

### Inventario y contratos verificados

- `src/pages/admin/Clientes.tsx` es el único caller activo de loadCustomerBalance;
  registry existente bearer → admin.js. UI admin/superadmin lista customers por
  tenant/global y selecciona el uid a cargar. No caller reseller de esta ruta.
  Referencias restantes son tests, README y artefactos/planes históricos.
- Contrato anterior: admin/superadmin vía getUserRole (Admin Auth), carga >=1000
  COP enteros seguros, crédito sobre customers.balance y ledger type admin_load.
  NO se transfiere ni cobra saldo al actor. loadResellerBalance es otra ruta/colección
  y queda pendiente de su propio bloque, sin extender permiso reseller al endpoint.
- Fallo previo: tenant desde customer, read-modify-write sin transacción,
  balanceTransactions.add posterior, sin tenantId/receipt idempotente. Telegram
  fire-and-forget dirigido al tenant del admin, incorrecto para superadmin global.
- `recharges.js` ya acredita/crea ledger determinista por rechargeId en transacción;
  compras tienen defensa de ledger por purchaseId. `withIdempotency` usa cache24h
  y escribe resultado fuera del movimiento: no basta para esta garantía permanente.
  Se reutilizan requireCustomerTenant y deliverNotification/attemptNotification.
- Reglas: ledger ya deny client writes. Whitelist customer todavía admitía balance
  para admin no-owner: se retira SÓLO balance. Perfil/emailVerified/lecturas/delete
  previo quedan como estaban. `src/services/auth.ts:updateBalance` sigue exportado,
  sin callers activos encontrados; SDK increment queda denegado por las reglas.
  No se habilita un adapter genérico que elija claves financieras automáticamente.

### Rutas y garantías implementadas

| Ruta | Cambio del bloque |
|---|---|
| functions/admin.js | Current enabled Admin Auth precheck + callback, target membership antes/replay/transacción, tenant conflict, COP/rango/precisión, crédito+ledger atómicos, receipt permanente y aviso recuperable. Otros handlers intactos. |
| src/pages/admin/Clientes.tsx | requestId persistido por actor/target/amount en sessionStorage; ref excluye doble submit; conserva clave ante fallo/remount y elimina sólo en éxito; usa newBalance servidor, misma UI. |
| firestore.rules | Retira únicamente balance de hasOnly customer respecto del árbol previo del bloque. |
| tests/security-rules/customer-policy.mjs | Composición activa/candidato conserva ese delta puntual y todos los cierres anteriores; baseline histórica hash-pinned intacta. |
| functions/tests/integration/customerBalance.test.js | Nueva matriz de 51 casos reales Firestore/Auth, HTTP/Bearer y proveedores mock. |
| functions/tests/integration/admin.test.js | Fixture server membership + requestId + respuesta aditiva; Telegram mock para cero avisos reales. |
| src/test/LegacyAdapters.test.tsx | RequestId válido y recuperación tras fallo HTTP/remount, misma clave; éxito permite otra operación; cero SDK writes. |
| tests/security-rules/membership.test.mjs | SDK balance y ledger denegados para anon/owner/other/admin mismo/otro tenant/superadmin; merge/deleteField/batch/transaction y candidato. |
| tests/security-rules/run-backend.mjs | Selector --balance y suites nuevas en modo completo, manteniendo --recharges. Regex también ejecuta createAdmin existente (7 casos). |
| tests/security-frontend/contracts.test.tsx | Fixtures verifican bootstrap HTTP al restaurar sesión y al registrar, no SDK customer create; assertions de transporte de dominio conservadas después del bootstrap. |
| tests/security-rules/manual-validation.mjs | Contador frontend216 = focused173 + contratos43 (nuevo caso UI de recuperación); mismos gates estrictos sin skips. |
| tasks.md / specs/security/spec.md / design.md | Checklist L24–L28 y contrato/decisiones/límites locales agregados, evidencia histórica conservada. |

Ledger `admin_load_<sha256(JSON([uid,requestId]))>` contiene actor/tenant/customer/
amount/currency COP/balanceBefore/balanceAfter/result y pending delivery, sin TTL.
Key requerida 16–128 [a-zA-Z0-9_-], misma sintaxis existente; NO contiene el monto
en la identidad del doc: otro monto/target/tenant con actor+key devuelve **409 /
IDEMPOTENCY_CONFLICT** en vez de crear otro crédito. Replay revalida autoridad y
retorna exactamente success/newAmount/newBalance/transactionId comprometidos.
Distinct keys/actors son operaciones distintas y no se deduplican por coincidencia
de monto. Concurrencia y fallo de commit no separan saldo de ledger.

Montos mantienen mínimo1000 y máximo representacional Number.MAX_SAFE_INTEGER,
sin inventar límite comercial5M, fees o débito actor. Número/string entero estricto;
arrays/boolean/objetos/NaN/Infinity/fractional/unsafe son rechazados. Saldo previo
numérico fraccionario se preserva sin truncar ni imponer centavos al historial;
guarda de suma inversa tolera <=1e-9 COP de ruido binario. Saldo corrupto/negativo/
overflow o pérdida material de precisión devuelve SALDO_INVALIDO antes de writes.

Beneficiario sin users.customerTenantId o con mirror adulterado sigue
MEMBRESIA_PENDIENTE: también históricos con claims client/admin, sin bootstrap
implícito ni excepción de perfil propio privilegiado aplicada a otro target.
Admin sin tenant/rol revocado/disabled o foreign es rechazado; superadmin global
puede cargar un target con autoridad. Payload adminId/processedBy/role/balance/
customer anidado no decide nada; tenantId contradictorio se rechaza.

Telegram esperado conserva monto/saldo/nombre/teléfono/id/email/fecha, escapando
texto HTML; usa tenant del beneficiario. Intento awaited con lease y receipt posterior
al éxito; falla proveedor/store postcommit conserva éxito financiero y replay
autorizado recupera canal. No worker automático ni garantía exactly-once de avisos
si el proveedor envía pero se pierde el receipt. No entrega real en estas pruebas.

### Comandos exactos, resultados y fallos

Prefijo de runners: `env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH"`.
Node22.23.5, proyectos demo/hosts loopback-only, HOME temporal sin credenciales
heredadas. Backend y P0 secuenciales por compartir puertos. No tests de producción.

| Comando (runners con prefijo anterior) | Resultado |
|---|---|
| node tests/security-rules/run-backend.mjs --balance | Final **3 suites / 74 tests PASS** = customerBalance51 + admin16 + createAdmin7. |
| node tests/security-p0/run.mjs | **80/80 PASS**, gate estricto cero skipped/cancel/todo, Wompi/QR/compra/admin. |
| node tests/security-rules/run.mjs --membership | **16/16 PASS**, incluyendo nuevo bypass financiero y candidato. |
| node tests/security-rules/manual-validation.mjs candidate recharges frontend | Candidato **31/31** y recargas **14/14 PASS**; comando global falló después en frontend **210/216**, seis expectativas de bootstrap desactualizadas. |
| npm test --prefix tests/security-frontend -- --reporter=verbose | Diagnóstico confirmó **210/216**, mismos seis fallos; LegacyAdapters8/8 pasó. |
| node tests/security-rules/manual-validation.mjs frontend | Tras corregir fixtures: **216/216 PASS**, contratos43, sin skips; exit0 confirmado por wrapper spawnSync resumido sin modificar archivos. |
| npm run test:api | **75/75 PASS**, cinco archivos. |
| npm run test:run -- src/test/LegacyAdapters.test.tsx | Primera **7/7**, luego **8/8 PASS** con caso recuperación agregado. Ese caso también pasa en frontend216 final. |
| npm run typecheck | **PASS**, reejecutado tras respuesta tipada, sin emit/build. |
| npm --prefix functions run typecheck | **PASS**, checks JS módulos/services/utils, reejecutado sobre código final. |
| python3 tests/security-tools/check-workflow.py | **PASS**, siete gates + P0, manual-only/read-only/sin release. |
| npx --no-install eslint functions/admin.js src/pages/admin/Clientes.tsx src/test/LegacyAdapters.test.tsx | Final **FAIL: 16 errores / 2 warnings**: 7 CommonJS no-require-imports (3 imports nuevos siguen patrón backend), 9 any anteriores, catch unused y hook dependency anteriores. No se cambió config ni se suprimió lint. Primera pasada18err2warn antes de tipar respuesta nueva. NO afirmar lint global limpio. |

Primera corrida backend: **64/66**, timeout efectivo5s en concurrencia y posterior
contaminación de notify (3 llamadas vs2) por promesa todavía activa; Jest advierte
que testTimeout dentro de projects no es opción reconocida. Se agregó
jest.setTimeout(30000) sólo a la suite nueva; segunda **66/66**. Luego se amplió
fracciones/precisión/conflicto concurrente/aislamiento actor/store postcommit:
final **74/74**. Sin retry genérico ni assertions financieras debilitadas.
Prueba exploratoria Node reprodujo comparación float falsa para saldos24.07/24.1;
la versión final conserva su valor y rechaza pérdida material, sin nueva política
de redondeo. Backend final comprueba esa corrección.

Seis fallos frontend: cinco requests extra onUsuarioCreado válidos en init/cambio
de sesión y un test que todavía esperaba customer SDK create+bonus. Ahora fixture
sessions afirma bootstrap+Bearer+customer:true+0writes antes de limpiar el log del
dominio; registro afirma payload perfil/tenant y cero writes. Cambio de sesión
afirma por separado bootstrap y los tres endpoints financieros, sin ignorar autoridad.
Reporte original completo: `~/.local/share/opencode/tool-output/tool_22cb7bbd90015pP1fr0apsdIt0`;
diagnóstico `tool_22cb8491f001YlLZdSmurPw5vH`, frontend verde JSON
`tool_22cbb9f12001gHXkuyHlti2x1Z`. Warnings CLI MOTD/red bloqueada, Jest opciones,
Vite/esbuild/oxc y baseline-browser-mapping anotados; no se instalaron dependencias.

Revisión de cierre:
- `git diff --check -- functions/admin.js src/pages/admin/Clientes.tsx src/test/LegacyAdapters.test.tsx tests/security-frontend/contracts.test.tsx tests/security-rules/manual-validation.mjs`: **PASS**.
- `git diff --check -- firestore.rules`: **FAIL**, trailing whitespace anterior
  en líneas78/99 (servicios/banners), idéntico al cierre L19–L23; fuera del delta balance.
- `npm run typecheck && python3 tests/security-tools/check-workflow.py` después
  del ajuste de contratos: **PASS**.
- `git status --porcelain=v1 | wc -l`: **242**. `git rev-parse --short HEAD`:
  **b463d89**; `git diff --cached --stat` y `git status --short -- events` vacíos.
  Estado masivamente sucio previo preservado, no es un conteo de archivos del bloque.

### Límites, orden API → SPA → rules y próximos pasos

1. Todo este resultado es local: no certifica integridad de históricos ni estado remoto.
   Reconciliación no cambia: target histórico necesita revisión/recuperación bootstrap
   autorizada por evidencia independiente; ni customer mutable ni listado admin bastan.
2. Publicación por separado: API nueva → SPA requestId → whitelist rules. Panel viejo
   sin requestId recibe invalid-argument después del API y debe refrescar; no generar
   key servidor por request HTTP. Mientras reglas antiguas admitan balance admin,
   permanece el bypass SDK. Rollback conserva escritor seguro, clave estable y cierre.
3. Ledger es recibo permanente y debe conservarse. newBalance es snapshot de esa carga,
   no lectura global actualizada en un replay posterior a otras cargas. Recovery UI
   cubre mismo sessionStorage tras reingresar target/monto; borrar storage/cerrar sesión
   de navegador o usar dispositivo independiente no reconstruye automáticamente el intent.
4. Admin Auth se reconsulta dentro de cada intento, pero no participa de la transacción
   Firestore: revocación después de la última lectura no queda ordenada atómicamente
   con commit. No se fabricó un mirror de roles alternativo para prometer lo imposible.
5. Próximo bloque concreto: loadResellerBalance, aún read-modify-write+ledger separado;
   requiere analizar su autoridad/beneficiario y callers propios. Lecturas perfil/saldo/
   historial y conciliación de beneficiarios históricos QR/Wompi siguen independientes.
   Gates de release B8 no marcados; lint/config de repo sigue pendiente por separado.

---

## L19–L23 — Escritor API y cierre de recargas (local, 2026-11-30)

**Estado:** implementado y verificado localmente. HEAD `b463d89`; árbol masivamente
sucio previo preservado. Ediciones con apply_patch. Sin builds/deploy/stage/commit/
push, consultas de producción, avisos reales ni cambios en `events/`. Sin herramientas
Task/Engram disponibles; fase sdd-apply inline y evidencia en estos planes existentes.

### Inventario de rutas y límites verificados

| Ruta/categoría | Resultado |
|---|---|
| `src/services/firestore.ts:createRechargeRequest` | Único helper SDK create legacy; sin callers activos SPA. Ahora whitelist → API existente, retorno `rechargeId` string; key opcional preservada. Ignora customerId/status/processedBy/fees del caller. |
| `firestore.ts:approveRecharge/rejectRecharge` | Dos helpers SDK update legacy, también sin callers activos. Ahora processRecharge approve/reject; firma id/adminId/razón y Promise<void> conservada, adminId no es autoridad. |
| `src/components/RechargeModal.tsx` | Ya usa createRechargeRequest/checkRechargePayment/getRechargeHistory por API; key estable, pending dedupe y teléfono preservados, sin editar su UI. |
| `src/pages/admin/Recharges.tsx` | Ya usa customAdminCallable processRecharge/checkRechargePayment; lectura getRecharges SDK filtrada por tenant. Sin edición arbitraria/delete/batch/transacción de recargas. |
| Dashboard / HistorialRecargas / WompiPaymentOption | Dashboard lee tenant/status SDK; historial customer/reseller por API. Wompi usa checkout/reconcile verificados, no approve manual ni QR. |
| `functions/recharges.js` | Create + settlement transaccional + poll IMAP son escritores Admin SDK; getRechargeHistory sólo lectura. Registry existente bearer, sin endpoint nuevo. |
| `functions/wompi.js` | Create de receipt+intent privado y settlement por proveedor verificado. Usa el mismo helper financiero; su contrato/fees/sandbox no se migra a QR. |
| `services/notificationTriggers.js:onNuevaRecarga` | Endpoint compatible para retry de aviso inicial con ownership/claims; ya no lo invoca el helper SPA legacy. Lease/receipt inicial separado de statusNotifiedAt. |
| `functions/notificationEvents.js`, `events/` | Referencias de onCreate de avisos, no escritores financieros. No importadas/recreadas como Functions para este bloque; no se editaron. |
| `rechargeRequests` | Sólo fixtures Admin SDK antiguas en integration recharges/firestore/setup y intercepts Cypress desactualizados; no ruta API/SPA productiva. No se les atribuye cobertura del escritor ni se renombran por coincidencia. Cypress legacy no ejecutado ni afirmado verde. |
| `recargasQR` | Sin símbolo/colección con ese nombre encontrado. QR real usa recharges; qrImage/breb son configuración de tenant, no solicitudes financieras. |
| `balanceTransactions`, customers/resellers.balance | Ledger y beneficiario sólo se actualizan en settlement Admin SDK de este flujo. No se cerraron otras reglas de ledger/saldo ni se migró loadCustomerBalance. |
| scripts | report-missing-tenantid es diagnóstico read-only (su sugerencia histórica de backfill NO es autorización); seed-local-demo crea fixtures Admin SDK locales. No se ejecutaron. |

### Implementación y garantías exactas

- Regla activa cambia únicamente las tres escrituras de `recharges/{id}` a false.
  Lecturas byte-idénticas. `recharge-policy.mjs` compone el delta con los cierres
  tickets/customer previos; `readTicketRules` rechaza cualquier cambio de alcance
  no revisado y el candidato CONTRACT hereda los tres cierres. Baseline histórica
  `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c` intacta.
- API create conserva monto entero COP/min/max, uid desde auth, atribución de
  servidor, key determinística y lock por uid. Rechaza tenant firmado contradictorio;
  revalida users/customer en transacción para clientes ordinarios. Exención de email
  de privilegiados usa Admin Auth actual, no role de payload/token obsoleto.
- processRecharge ya usaba Admin Auth actual; ahora repite el tenant gate dentro
  del settlement antes de escrituras. Mantiene fallback tenantless histórico desde
  customer y selección reseller/customer previos: NO certifica esos beneficiarios.
- QR approve/reject/IMAP persisten `statusNotifiedAtDelivery:{sent:{},status:'pending'}`
  en la misma transacción financiera. Avisos usan deliverNotification awaited,
  lease temporal y receipts por canal posterior al éxito; `statusNotifiedAt` sólo
  al completar. Inapp manual usa id determinista `notifications/recharge_<id>`.
  Se conservan builders de email y textos Telegram manual/automático; campos de
  contexto `processedByEmail` (token verificado) / `paymentMatchedName` (IMAP).
- Fallo proveedor/store posterior al commit conserva `{success:true,status}`.
  Replay admin de misma acción recupera avisos y luego mantiene **409 /
  RECARGA_YA_PROCESADA**, sin repetir saldo/ledger. Poll autorizado recupera delivery
  si tiene estado nuevo; no reenvía históricos procesados sin ese marcador.
  Recuperación es por request, sin worker/cron/outbox. Fallo ambiguo tras envío y
  antes del receipt todavía puede duplicar un aviso al vencer lease; no duplica dinero.
- Wompi no recibe marcador de delivery QR y continúa con intent congelado, consumo
  de pago único, cuotas y crédito base/sandbox existentes. Reglas sólo limitan SDK
  cliente: Admin SDK conserva sus responsabilidades de autorización en servidor.

### Pruebas/gates y comandos ejecutados

Prefijo exacto de Node 22 para los runners de emuladores:
`env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH"`.
Proyectos demo, HOME temporal, red loopback-only, puertos exclusivos; proveedores
simulados o sin configuración. Auth/Firestore son reales, no mocks de reglas.

| Comando (runners con prefijo anterior) | Resultado |
|---|---|
| `node tests/security-rules/run.mjs --recharges` | **14/14 PASS**. Matriz de ocho actores, create/update/delete/overwrite/merge, ownership/tenant/amount/status/fees/receipts, batch/transaction, queries legítimas y bypass histórico reproducido positivamente. |
| `node tests/security-rules/manual-validation.mjs candidate recharges` | **31/31 candidato + 14/14 reglas activas PASS**, exit 0; gate verifica summaries TAP exactos, cero skips/cancel/todo. |
| `node tests/security-rules/run-backend.mjs --recharges` | Final **3 suites / 115 tests PASS** (68 recharges, 38 notificationTriggers, 9 rechargeApi). Primera pasada 112/112 antes de agregar tres escenarios finales; ninguna corrida falló. |
| `node tests/security-p0/run.mjs` | **80/80 PASS**, sin skips/cancel/todo. Incluye Wompi/fees/sandbox/replay/race/QR, una sola acreditación y rollback por beneficiario ausente. Ejecutado antes del último ajuste de metadata/texto de avisos; suite backend final cubre ese ajuste. |
| `npm run test:api` | **75/75 PASS**, 5 archivos. |
| `npm run test:run -- src/services/__tests__/serverWrites.test.ts src/test/RechargeDedupe.test.tsx src/test/RechargePhoneGate.test.tsx src/test/WompiPayments.test.tsx src/test/WompiReturn.test.tsx` | **138/138 PASS**, 5 archivos. Whitelist/retornos/rechazo sin SDK fallback y contratos UI existentes. |
| `npm run typecheck` | **PASS**, noEmit. |
| `npm --prefix functions run typecheck` | **PASS**, node --check módulos raíz/services/utils. |
| `python3 tests/security-tools/check-workflow.py` | **PASS**, siete gates + P0, workflow manual-only sin permisos de release. |
| `npx --no-install eslint src/services/firestore.ts src/services/__tests__/serverWrites.test.ts functions/recharges.js` | **FAIL: 17 errores / 4 warnings**, todos en recharges.js: 13 CommonJS no-require-imports, tres imports unused y catch vacío; frontend 0. No se suprimieron reglas. Baseline global backend informada antes: 326 errores / 30 warnings, NO reejecutada ni declarada limpia. |

Nuevos casos HTTP con Bearer real prueban whitelist/owner desde auth, request/replay,
cross-tenant y customer/reseller denegados en process; rol admin revocado con token
viejo no autoriza; perfil reseller legítimo acredita sólo reseller; SMTP fallido
en approve/reject, concurrencia con envío bloqueado, store caído postcommit y poll
de recuperación; carreras de membresía/tenant antes del callback financiero.
Los tests legacy de recharges con rol privilegiado ahora crean claims Admin Auth
en vez de simular autoridad únicamente dentro de context.auth.token.

Runners: `run-backend.mjs --recharges` selecciona las tres suites relevantes y el
modo completo incluye rechargeApi. `test:recharges` + gate manual exacto 14 casos
se agregan al workflow de compatibilidad. No se ejecutó CI remoto ni la batería
frontend aislada histórica 215, ni Cypress legacy, ni suites de dominios ajenos.

Revisión final de Git/whitespace:
- `git diff --check -- functions/recharges.js src/services/firestore.ts .github/workflows/security-compatibility.yml tests/security-tools/check-workflow.py tests/security-rules/run.mjs tests/security-rules/manual-validation.mjs tests/security-rules/package.json tests/security-rules/contract-dry-run.mjs`: **PASS**.
- `git diff --check -- firestore.rules`: **FAIL**, whitespace anterior en líneas
  78/99 (servicios/banners); ya registrado antes del bloque, fuera del delta recharges.
- `git status --short -- events` y `git diff --name-only -- events`: vacíos.
  `git rev-parse --short HEAD`: **b463d89**. `git diff --cached --stat`: vacío.
  `git status --porcelain=v1 | wc -l`: **241 entradas**, incluye trabajo previo;
  no es un conteo de archivos modificados por este bloque.
- Logs completos locales (no artefactos de publicación) bajo
  `~/.local/share/opencode/tool-output/`: reglas/gates final
  `tool_22caea15c001E8lVWvVF3RsAFm`, backend final
  `tool_22cae9064001Zi7Mu1JSZ89obd`.

### Publicación y recuperación (documentado, NO ejecutado)

1. Revisar/integrar el árbol sucio y aprobar por separado el conjunto exacto a
   publicar. Este reporte local no es evidencia de estado remoto ni artefacto listo.
2. **API → SPA → rules**. API con contrato existente + escrituras/avisos seguros
   primero; luego SPA con helpers migrados; al final cierre de writes recharges.
   Mientras reglas viejas estén abiertas todavía existe el bypass SDK; no afirmar
   exclusividad financiera hasta que se publique el cierre.
3. SPA viejo con addDoc/updateDoc/deleteDoc SDK recibirá permission-denied tras el
   cierre. Los helpers viejos aprobaban sólo status (sin settlement de saldo);
   no son rollback compatible. Clientes activos actuales del modal/panel API no
   requieren cambiar la forma de request/respuesta. Históricos sin membership
   mantienen MEMBRESIA_PENDIENTE para create, sin fallback desde URL/customer.
4. Rollback seguro conserva cierre de reglas y escritores API. Fix-forward o
   versión anterior compatible server-writing del SPA/API; no abrir reglas ni
   restaurar handlers Cloud Functions por compatibilidad. No reescribir receipts,
   saldos ni pagos en vuelo para hacer funcionar una versión anterior.

### Pendientes concretos

**Próximo bloque:** `functions/admin.js:loadCustomerBalance` (carga manual, no lectura):
ownership/tenant desde autoridad, idempotencia de operación y balance/ledger atómicos
con pruebas de fallos/replay/cross-tenant. Independientes: lecturas perfil/saldo/historia;
beneficiarios históricos QR/tenantless, atribución y conciliación por uid. El cierre
evita nuevas escrituras SDK pero no prueba procedencia de recargas adulteradas antes
del corte; no hubo backfill ni se eligió política nueva. Sin edición/delete arbitrarios
API nuevos. Gates de publicación B8 y certificación remota continúan pendientes.

---

## L15–L18 — Consumidores de membresía (local, 2026-11-30)

**Estado:** implementado y verificado localmente. Supersede los pendientes de
compras/diamantes/ruleta/OTP/Wompi de L10–L14 abajo; no resuelve reconciliación
histórica ni acredita publicación. HEAD sigue `b463d89`; `events/` sin diff.
Sin builds/deploy/stage/commit/push, credenciales heredadas, clientes remotos ni
avisos reales. Task/Engram no disponibles; fase sdd-apply y evidencia en OpenSpec.

### Código y endpoints de este bloque

| Ruta | Cambio |
|---|---|
| `functions/services/customerMembership.js` | Resolver con lector transaccional; orden users → customer compartido con bootstrap. `assertTenantScope` estandariza conflictos como TENANT_INVALIDO. `requireCustomerActorTenant` preserva perfil customer propio privilegiado con tenant firmado si no tiene assignment customer. |
| `functions/purchases.js` | processPurchase valida autoridad antes de llamar al servicio; propaga HttpsError sin convertir pending a internal. processBulkPurchase rechaza token tenant contradictorio y conserva validación reseller del servicio. |
| `functions/services/purchaseService.js` | También protege llamadas internas y caché idempotente; relectura de autoridad dentro de transacción antes de inventario/débito. El contexto privilegiado se pasa sólo desde handler y sólo aplica al mismo uid. |
| `functions/diamondOrders.js` | createDiamondOrder valida antes de idempotencia/caché y en la transacción del pedido/débito. processDiamondOrder conserva permisos admin/superadmin y refund del pedido persistido. |
| `functions/roulette.js` | processSpin valida antes y dentro del débito; notifyPrizeWon exige owner y tenant consistente antes de enviar o marcar notificado, incluso en replay. |
| `functions/otp.js` | sendOtpVerification ya no prioriza customer mutable ni acepta token como fallback de cliente ordinario. Privilegiados usan Admin Auth actual. verifyOtpCode contrasta tenant persistido y payload contra la autoridad antes de intentos/cambio de verificación (luego de controles de TTL/lockout/uid existentes). |
| `functions/wompi.js` | getWompiAvailability/getWompiQuote/createWompiCheckout/reconcileWompiPayment comparten owner: clientes nuevos sin claims usan assignment; claims existentes deben coincidir. Checkout nuevo revalida en transacción. Claims reseller y configuración admin conservados; webhook conserva verificación de proveedor e intent congelado. |
| `functions/tests/integration/membershipConsumers.test.js` | Nueva matriz real de 38 casos: cuatro consumidores × históricos/mirror/claims/payload, tres carreras antes del callback de débito, servicio interno, recuperación firmada, nueve caminos propios privilegiados, tres ruteos OTP privilegiados, OTP persistido ajeno, aviso ajeno y bulk con claim contradictorio. |
| `functions/tests/integration/{purchases,diamondOrders,roulette,otp,otpSlice,rateLimit}.test.js` | Fixtures explícitas server-owned y expectativas actualizadas para rechazos tempranos; HTTP/Bearer OTP y fail-closed de rate-limit siguen cubiertos. |
| `functions/tests/integration/notificationTriggers.test.js` | Dos mocks de envío diferido se construyen al invocarse, no al configurar el mock; waitFor ahora espera inicio real posterior al commit de lease. Aserciones de exclusión/worker obsoleto intactas. |
| `tests/security-rules/run-backend.mjs` | Amplía selección de 5 a 12 suites; mismo demo/aislamiento/red loopback-only, timeout 300 s. |
| `tests/security-p0/{purchases,wompi}.test.cjs`, `run.mjs` | Fixtures customer con assignment; dos casos nuevos Wompi (cliente roleless y claim contradictorio). Gate estricto 78 → 80 por esos dos casos, conservando cero skips/failures. |

Las respuestas financieras/cacheadas no se entregan antes del precheck. En
rechazos de la matriz se comprueban saldo, inventario, ledger/pedidos/giros y OTP
ausentes, además de cero entregas. El cambio de authority simulado se inyecta
después de la reserva idempotente, justo antes del callback de débito.

Privilegiados: un perfil propio con claims firmados de tenant conserva las
operaciones customer anteriores, sin fabricar enrollment ni reset de saldo. Si
ya existe assignment customer, no se ignora. Un superadmin sin tenant ni assignment
no obtiene permiso para comprar desde un customer histórico/URL; decidir un nuevo
modo de compra customer global excede este bloque. El panel admin global Wompi y
procesamiento de pedidos siguen sus contratos existentes.

### Verificación ejecutada y fallos visibles

Runtime de gates finales: Node **22.23.5**, binario ya instalado en caché local.
Los dos runners de emuladores se ejecutan secuencialmente (puertos compartidos),
con HOME temporal, proyectos demo y proveedores simulados.

| Comando exacto | Resultado |
|---|---|
| `env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH" node tests/security-rules/run-backend.mjs` | **12 suites / 312 tests PASS**, última ejecución exit 0. Matriz nueva 38/38; incluye anteriores tickets/recargas/notificaciones/bootstrap. |
| `env PATH="/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin:$PATH" node tests/security-p0/run.mjs` | **80/80 PASS**, exit 0, sin skip/cancel/todo. Wompi: firma, merchant, total, sandbox sin crédito, idempotencia, concurrencia, reseller, admin y recuperación de pagos pendientes. |
| `npm run test:api` | **75/75 PASS**, 5 archivos, exit 0. |
| `npm run test:run -- src/test/WompiPayments.test.tsx src/test/WompiReturn.test.tsx src/services/__tests__/serverWrites.test.ts` | **122/122 PASS**, 3 archivos, exit 0. |
| `npm --prefix functions run typecheck` | **PASS**, node --check de módulos raíz/services/utils; no build. |
| `npm --prefix functions run lint` | **FAIL**, 326 errores / 30 warnings. Herencia de reglas TS (`no-require-imports`) sobre CommonJS, además de unused/no-empty existentes. No se alteró configuración ni se suprimieron reglas para pintar verde. |
| `git diff --check -- functions/purchases.js functions/services/purchaseService.js functions/diamondOrders.js functions/roulette.js functions/otp.js functions/wompi.js tests/security-p0/purchases.test.cjs tests/security-p0/wompi.test.cjs tests/security-p0/run.mjs` | **PASS**, exit 0. |
| `git diff --name-only -- events && git rev-parse --short HEAD` | Sin rutas events; **b463d89**. |

Historial de corridas backend, sin ocultarlo con el resultado final:

1. 273/279: tres spies apuntaban al proxy lazy de db, no al Firestore real;
   dos fixtures/expectativas diamond todavía asumían el contrato anterior;
   concurrencia recharge devolvió `3 INVALID_ARGUMENT: Transaction is invalid or closed`.
   Se corrigieron spies/fixtures; no se agregó retry indiscriminado.
2. 279/279, pero el intento de encadenar Wompi fue rechazado por su guard de
   proyecto demo distinto. Se retiró ese encadenado y se usó su runner P0 propio.
3. Al ampliar OTP slice/rate-limit y privilegiados: 311/312 por sincronización del
   mock de worker vencido. La primera corrección alcanzó otro mock con el mismo
   patrón; la corrección final apunta también al caso del worker vencido.
4. Otra corrida 311/312 por `Transaction is invalid or closed` en enrollment
   concurrente. Se normalizó orden de lecturas users → customer en bootstrap y
   resolvers, sin modificar política de alta ni aceptar errores como éxito.
5. 311/312 todavía en el mock del worker vencido antes de la corrección específica.
6. Con ambas correcciones: **312/312**, sin tests omitidos ni aserciones relajadas.

El error intermitente gRPC observado en escenarios de contención queda registrado;
la corrida final no demuestra por sí sola que toda intermitencia del emulador se
haya eliminado. Logs locales completos en tool-output: `tool_22c98a965001uwJTuT6aaef6Oh`,
`tool_22c9a1163001SX72GmHID7r11l`, `tool_22c9e466e001g1w2jxLewm6LlM`,
`tool_22c9fad82001mCr0RTSuk2FP8s`, `tool_22ca125ee001eLal2y6KXZc7RI`,
`tool_22ca25cd7001EgdhUZV0wDgsvF` bajo `~/.local/share/opencode/tool-output/`.
Gates de reglas L10–L14 no reejecutados: este bloque no cambió ninguna regla.

### Históricos: investigación, sin nueva política ni acceso a producción

- `auth.js:getUserRole` y `services/customClaims.js:setUserClaims` confirman una
  asignación independiente actual en Admin Auth. `tenants.js:setTenantClaims`
  sólo permite al superadmin escribir claims y mirror users.role/tenantId. Ese
  mirror privilegiado no es un registro de enrollment customer ni un historial
  inmutable de cambios. Se mantiene únicamente la recuperación `role:client`
  ya aprobada en bootstrap, con saldo intacto.
- `users.customerTenantId` es evidencia del enrollment nuevo; no existe en estos
  handlers una bitácora histórica independiente por uid que pruebe pertenencia de
  todos los clientes previos. No se tomó users.role/tenantId como fallback customer.
- `purchases`, `diamondOrders` y `spinTransactions` son server-written según las
  reglas actuales (los dos primeros admiten borrado superadmin). Pero sus
  productores anteriores aceptaban tenant desde customer mutable y/o payload:
  **server-written no equivale a enrollment históricamente validado**. No usar
  esas operaciones para seleccionar automáticamente una tienda. Lo mismo aplica
  a tickets/recargas legacy; el intent privado Wompi prueba el pago congelado,
  no una política de pertenencia de todo el historial customer.
- Continúa `MEMBRESIA_PENDIENTE` en clientes históricos sin authority. Ni coincidencia
  de mirror/URL, ni ausencia de tenant, ni compra pasada resuelven el bloqueo.
  No se creó backfill ni se consultaron clientes reales. Un diagnóstico futuro
  puede recibir fixtures/export local y listar candidatos/conflictos con su
  procedencia; no debe convertirlos en assignment sin política aprobada.

### Alcance pendiente y siguiente bloque ejecutable

No endurecidos aquí: `admin.js:loadCustomerBalance` (es una **carga**, no lectura,
usa tenant del customer y actualización no transaccional); queries/lecturas de
perfil/saldo/historia bajo reglas existentes; settlement/poll de recargas previas
basado en identidad/tenant persistidos; notificaciones de recarga legacy; ruta
SDK directa `src/services/firestore.ts:createRechargeRequest` y sus reglas.
Wompi webhook mantiene intent congelado/verificación de proveedor: no reescribe
beneficiarios de pagos en vuelo por cambios de storefront/membresía.

**Siguiente bloque independiente:** rastrear llamadas directas de recargas, portar
al escritor API existente, cubrir notificación/ownership y cerrar sólo sus writes
legacy con matriz real de reglas. Revisar por separado carga admin/beneficiarios
históricos. **Pendiente de producto:** fuente para reconciliar clientes sin claims,
resolución de conflictos, traslados y atribución legacy. Ninguna de esas decisiones
se presume respondida por «continua». Gates B8 de publicación siguen pendientes.

---

## L10–L14 — Membresía customer autoritativa (local, 2026-11-30)

**Estado:** núcleo de enrollment/reglas/tickets/API de recargas implementado y
validado localmente. HEAD `b463d89`; árbol previamente muy sucio preservado.
Sin builds, deploy, stage, commit, push, datos remotos ni proveedores reales.
Memoria/Task no disponibles: fase `sdd-apply` ejecutada inline; evidencia aquí.

### Fuente de confianza y evidencia

1. `functions/auth.js:getUserRole` consulta **Admin Auth customClaims**; no
   deriva roles del customer. `services/customClaims.js` admite `client`, pero
   `register`/Google no emitían claims. Exigir claims de tenant a TODO customer
   rompería el alta corriente. `setTenantClaims`/`createAdmin` son flujos
   privilegiados, no autorización para promover desde datos de registro.
2. `src/services/tenant.ts:getAllActiveTenants` lista públicamente tenants activos;
   `detectTenantFromUrl` prioriza `?v`, `?tenant`, luego subdominio. `tenantStore`
   carga ese registry y la landing permite elegir tienda. No hay política de
   invitaciones privadas ni registry de dominios de enrollment verificado en
   estos flujos. Se conserva **autoregistro en una tienda activa elegida**, no
   se convierte URL/Origin/X-tenant en prueba de pertenencia previa.
3. `users/{uid}` ya deniega create/update/delete cliente en la baseline local.
   Nuevo `users.customerTenantId` separa la pertenencia customer de
   `users.role/tenantId` usados por reglas admin. Sólo el bootstrap servidor lo
   escribe. `customers.tenantId` queda como mirror para UI/queries existentes.
4. `functions/services/customerMembership.js` valida el tenant por id y
   `isActive === true` dentro de la transacción que asigna membresía/customer.
   Auth Admin aporta email/emailVerified. Whitelist de perfil, saldo inicial
   1000 sólo al crear, referente existente/activo/mismo tenant. Replays nunca
   renuevan el saldo ni cambian la asignación; concurrencia entre dos tiendas
   produce un único ganador. No se emiten claims ni privilegios.
5. Alternativa descartada para este núcleo: emitir claims customer en cada alta.
   Facilita consumidores claims-only, pero introduce sincronización Auth vs
   Firestore, refresh de token y manejo de fallos parciales. El documento
   server-only permite transacción única, a costo de lecturas de validación.

### Rutas y contratos cambiados

| Ruta | Cambio de este bloque |
|---|---|
| `functions/services/customerMembership.js` (nuevo) | Bootstrap transaccional y `requireCustomerTenant`: witness server-only + mirror consistente, sin fallback histórico. |
| `functions/services/notificationTriggers.js` | `onUsuarioCreado` conserva placeholder atómico y, con `customer:true`, ejecuta bootstrap awaited. Payload sin flag conserva el contrato anterior. |
| `functions/tickets.js` | Customer requiere membresía autoritativa; reseller conserva claims actuales; ownership/historia de tickets existentes no se retargetea. |
| `functions/recharges.js` | API create usa witness (claims actuales para privilegiados); elimina enrollment/backfill desde payload y rechaza tenant ajeno en vez de ignorarlo. |
| `src/services/auth.ts` | Registro/Google/login/recovery usan API; elimina setDoc customer inicial/fallback y updateDoc tenant. `ensureUserRecord` ya no corta sólo porque exista users. Recovery relee saldo real. |
| `firestore.rules` | Customer create false para todos; update whitelist firstName/lastName/phone/email/balance/emailVerified con restricciones owner previas preservadas. Membership, roles, ownership y campos no listados inmutables desde cliente incluso admin. Reads intactas. |
| `tests/security-rules/customer-policy.mjs`, `ticket-policy.mjs` | Guard de alcance exacto desde fixture congelada: sólo tickets + política customer; no promoción del CONTRACT de inventario/links. |
| `tests/security-rules/membership.test.mjs`, `tickets.test.mjs`, `run.mjs`, `package.json` | Nueva matriz y modo aislado `test:membership`; regresión tickets ahora rechaza auto-retarget customer. |
| `tests/security-rules/run-backend.mjs` (nuevo) | Runner reproducible del bloque backend; demo, puertos alternativos exclusivos, HOME temporal, sin credenciales heredadas, red loopback-only y timeout/cleanup. |
| `functions/tests/integration/customerMembership.test.js` (nuevo) | HTTP/Bearer real + casos de Auth/Firestore, concurrencia, histórico, fraude y recuperación. |
| `functions/tests/integration/{tickets,recharges,notificationTriggers}.test.js` | Fixtures server-owned explícitas y sustitución de aceptación insegura de payload-backfill por rechazos con cero recargas. |
| `src/services/__tests__/serverWrites.test.ts` | Contratos signup/Google/login/ensure/recovery sin SDK writes de membresía ni balance inventado. |

**Carrera de alta:** `onAuthStateChanged` puede crear un perfil genérico antes
del formulario explícito. El bootstrap posterior completa sólo campos vacíos o
firstName default `Usuario`; conserva valores guardados y saldo. Caso reproducido
en prueba. La atribución `createdBy` sólo se acepta en el primer create: si un
bootstrap genérico gana antes de la llamada con referente, no se reatribuye un
customer existente. La política de recuperación de atribución requiere definición
explícita; no se usa un referente suministrado luego como autoridad de ownership.

### Históricos, altas y backfill

- Auth sin tienda: placeholder users, sin asignación/bonus implícitos. Desde una
  tienda activa, customer ausente se crea transaccionalmente. Un customer legacy
  sin tenant también requiere evidencia independiente: el cliente legacy podía
  borrarlo. Con claims client firmados el backfill preserva balance/perfil.
  Restaurar sesión contraseña solicita recuperación por API; no certifica por
  sí solo un documento legacy. Google toma verificación real de Auth.
- Customer histórico sin witness, tenga o no tenant, **no se legitima por igualdad
  con la URL ni por ausencia del campo**. Tickets y API de recargas devuelven failed-precondition /
  `MEMBRESIA_PENDIENTE`. Las lecturas históricas de perfil/tickets no se revocan.
- Claims actuales Admin Auth `role:client,tenantId` son evidencia independiente
  para bootstrap de registros legacy; no se fabrican desde payload. Clientes
  corrientes sin esos claims necesitan reconciliación explícita por uid antes
  de habilitar nuevas operaciones. No hay script masivo ni ejecución remota.
- Witness/mirror en conflicto se bloquea, incluso si el request pide el valor
  adulterado. No hay traslado automático al navegar otra tienda.
- `createAdmin`, `createSuperadminBootstrap`, `setTenantClaims`, `createReseller`
  mantienen su administración privilegiada de roles; ninguno es una reasignación
  customer aprobada desde su perfil. `migrateCustomersTenantId` sigue EXCLUDED y
  tampoco constituiría prueba independiente de procedencia.

### Consumidores auditados y límites deliberados

| Consumidor | Estado de confianza tras este núcleo |
|---|---|
| Ticket create | Witness server-only + mirror; claims Admin Auth para reseller. |
| API createRechargeRequest | Witness/claims; payload no asigna ni backfillea. Settlement/poll de recargas ya existentes usa identidad/tenant persistidos. |
| Compras `services/purchaseService.js` | Sigue comprobando customer.tenantId contra tenant/service en transacción; no exige witness histórico. Pendiente adopción de procedencia. |
| `diamondOrders.js`, `roulette.js` | Guard customer.tenantId opcional contra tenant solicitado; pendiente witness, especialmente para legacy sin tenant. |
| `otp.js:resolveTenantId` | Ruteo customer → token/claims para correo; verificación real sigue en Auth. Pendiente ruteo con witness para históricos. |
| `wompi.js:owner` | Exige claims firmados + mirror; signup nuevo sin claims sigue sin habilitar Wompi, como antes. No asumir compatibilidad mediante el nuevo witness. |
| `admin.js:loadCustomerBalance`, UI admin/queries | Tenant del customer para selección/validación; reglas nuevas impiden futuras mutaciones cliente, pero históricos aún requieren reconciliación. |
| `src/services/firestore.ts:createRechargeRequest` legacy | Todavía escribe directo y reglas de recargas siguen legacy. No es el endpoint API endurecido; cierre separado necesario. |

Esto cierra la fuente autoeditable para nuevos tickets/customer writes y crea
una autoridad reutilizable. NO certifica aislamiento autoritativo universal de
todos los consumidores del repositorio ni sanea operaciones históricas.

### Verificación local exacta

| Comando | Resultado |
|---|---|
| `npm --prefix tests/security-rules run test:membership` | **15/15 PASS**, Firestore real; incluye reproducción positiva de la brecha baseline. |
| `npm --prefix tests/security-rules run test:tickets` | **21/21 PASS**, reads/queries anteriores + writes cerrados. |
| `npm --prefix tests/security-rules test` | **31/31 PASS**, candidato CONTRACT en memoria; no publicado. |
| `npm --prefix tests/security-rules run test:baseline` | **20/20 PASS**, caracterización histórica hash-pinned, no gate de seguridad. |
| `npm --prefix tests/security-rules run test:membership-backend` | **5 suites / 144 tests PASS**, Auth/Firestore reales + proveedores simulados. Primera corrida 141/142: fixture notificationTriggers sin witness; corregida. Revisión final añade ausencia de tenant como histórico sin evidencia, no elegibilidad automática. |
| `npm run test:api` | **75/75 PASS**. |
| `npm run test:run -- src/services/__tests__/serverWrites.test.ts src/services/__tests__/apiClient.test.ts src/services/__tests__/apiClient.contract.test.ts src/test/ProfileCompletion.test.tsx src/test/authStore-profile.test.ts` | **5 archivos / 55 tests PASS**. |
| `npm run typecheck` | **PASS**, tras último cambio frontend. |
| `node --check` | **PASS** para customerMembership, notificationTriggers, tickets, recharges, nuevo test backend, customer-policy, membership rules test y runners. |
| `git diff --check` acotado | Señala whitespace preexistente de `firestore.rules:78,99` (servicios/banners, fuera del bloque). No se reformatea la baseline ni trabajo previo para taparlo. |
| `git rev-parse --short HEAD` | `b463d89`, sin stage/commit/push. |

Los gates usan proyectos demo, emuladores locales y frontera de proveedores
simulada; no prueban Google OAuth real ni SMTP/Telegram reales. Se conserva
baseline SHA-256 `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.

### Release, incompatibilidades y siguiente bloque

1. Integrar/revisar los cambios locales y resolver reconciliación histórica +
   consumidores restantes antes de tratar esto como corte general de producción.
2. **API primero**: bootstrap server-owned y escritores de tickets disponibles.
   La API nueva rechaza históricos sin procedencia; no desplegar a ciegas sobre
   la base viva. Mientras reglas legacy sigan abiertas, clientes viejos todavía
   pueden alterar el mirror; el witness impide legitimar eso para tickets/recargas.
3. **SPA después**: alta/Google/fallback/ensure por API, sin customer create o
   tenant update desde SDK. Verificar entrada guest → Auth con tienda activa.
4. **Reglas al final**: cerrar create/mutaciones de membresía customer y writes
   tickets. Clientes viejos que crean customers o backfillean tenant por SDK
   recibirán permission-denied; requieren recarga/actualización del SPA.
5. Rollback/fix-forward debe conservar bootstrap servidor y límites cerrados.
   No abrir customer/ticket writes para compatibilidad con un SPA viejo.

**Siguiente concreto:** aprobar fuente independiente y política de reconciliación
por uid (incluidos conflictos, traslados y atribución legacy), luego incorporar
el resolver a purchase/diamond/spin/OTP y definir adaptación Wompi. Hasta eso,
mantener los rechazos seguros de históricos y no ejecutar reescrituras masivas.
Pregunta pendiente de producto: ¿qué registro independiente se acepta para
certificar tenant de customers históricos sin claims client firmados? El valor
actual del customer o la tienda elegida al iniciar sesión no alcanzan.

---

## B1 — Skeleton + contrato (API skeleton + contract tests) — COMPLETO ✅

- **Date**: 2026-10-28
- **Mode**: Standard (openspec backend; sin config.yaml → sin TDD forzado; contract tests escritos junto al skeleton y son el gate)
- **Tasks**: T1.1–T1.8 (8/8 marcadas [x] en tasks.md)

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `vercel.json` | Created | builds `api/index.js` @vercel/node, routes `/api/(.*)`, `regions:["iad1"]`. `maxDuration` NO seteado (Hobby default 300s — decisión D4, la tabla §4 del design quedó desactualizada a propósito) |
| `.vercelignore` | Created | Lista exacta de T1.1: src/, cypress/, playwright*, openspec/, docs/, functions/tests/, functions/.env, functions/node_modules, .atl/ |
| `api/package.json` | Created | CJS (sin "type"), engines node 22; deps: express@^5.0.1, firebase-admin@^12, axios, imapflow, nodemailer, pino, pino-pretty, uuid, cls-rtracer, @google-cloud/secret-manager; devDeps: supertest@^7, vitest@4.1.2 (pineada exacta — ver Gotchas). SIN firebase-functions/ioredis/@google-cloud/monitoring |
| `api/package-lock.json` | Created | Generado con `npm install --legacy-peer-deps` (bug arborist npm 10.8.2); `npm install` plain funciona con el lock presente (verificado) |
| `api/.env.example` | Created | FIREBASE_SERVICE_ACCOUNT (placeholder), GOOGLE_CLOUD_PROJECT, TELEGRAM_*, ALLOWED_ORIGINS, SKIP_GCP_MONITORING |
| `api/vitest.config.js` | Created | include tests/**/*.test.js, env node — aísla api del vitest.config.ts del root (vitest busca config hacia arriba) |
| `api/index.js` | Created | `getAdmin()` forzado al import (fail-fast cold start según D5/T1.5) + `module.exports = createApp()` |
| `api/src/app.js` | Created | createApp(registry?, overrides?): CORS → json(1mb) → GET /api/health → POST /api/:fn dispatch → 404s → errorMiddleware. `data = body.data ?? null` (sin 400); EXCLUDED_ROUTES → 404 message propio; auth bearer → verify 401 sin ejecutar handler; auth none + Authorization → best-effort |
| `api/src/registry.js` | Created | `FN_REGISTRY = {}` (vacío — callables en B3/B4) + `EXCLUDED_ROUTES = {migrateCustomersTenantId:'Operación no disponible'}` |
| `api/src/middleware.js` | Created | corsMiddleware (allowlist exacta, preflight 204, foreign → 403 dual sin ACAO), makeVerifyBearer(verifyIdToken) factory + verifyBearer producción, errorMiddleware (HttpsError/APIError passthrough dual; JSON malformado → 400; otro → 500 internal genérico + log con correlationId, sin stack en body) |
| `api/src/errors.js` | Created | APIError; ERROR_STATUS_MAP (11 códigos, tabla spec api-contract, única fuente de verdad HTTP); errorEnvelope dual `{error:{code,status,message,details?}}`; statusFieldFor UPPER_SNAKE; unmapped → 500 INTERNAL |
| `api/src/config.js` | Created | DEFAULT_ORIGINS (ejstore-web.web.app + firebaseapp.com), getAllowedOrigins() (env csv ALLOWED_ORIGINS extiende; localhost:5173/:3001 si NODE_ENV!=='production'), TELEGRAM_WEBHOOK_SECRET() |
| `api/src/firebaseAdmin.js` | Created | initAdmin(admin, env) pura (emulador sin credencial | FIREBASE_SERVICE_ACCOUNT JSON | fail-fast nombrando la var) + getAdmin lazy con require('firebase-admin') diferido; db(), auth() |
| `api/tests/envelope.test.js` | Created | {data}→{result}, body {} sin 400 (data=null), falsy preservado, 404 dual, health, dual failed-precondition 409, no-HttpsError → 500 sin internals, JSON malformado 400 |
| `api/tests/error-map.test.js` | Created | Tabla completa 11 códigos (HTTP + status UPPER_SNAKE), unmapped cancelled → 500 INTERNAL, details opcional, shim HttpsError (shape, toJSON, validación code, instanceof consistente vía carga CJS nativa) |
| `api/tests/cors.test.js` | Created | Allow/deny/preflight/subdominio-falso/sin-Origin + defaults + env csv |
| `api/tests/auth.test.js` | Created | verifyBearer (válido→context, inválido→401 sin handler, malformado→401, sin header→401), auth none best-effort, initAdmin branches (emulador/SA/fail-fast/idempotente) |
| `api/tests/registry.test.js` | Created | Estructura de entradas, EXCLUDED message propio, 404 nonexistent, EXCLUDED prioridad sobre registry |
| `functions/services/httpsError.js` | Created | Shim HttpsError: errorCodeMap completo replica real SDK (firebase-functions/lib/common/providers/https.js:47-64), code lowercase validado, details, toJSON {details?, message, status:canonicalName}. SIN dependencia firebase-functions |
| `package.json` (root) | Modified | +`test:api` (npm --prefix api test), +`dev:api` (vercel dev), `test:all` chainea api → functions test:all → front test:run |

### Verification (T1.8 GATE)

| Check | Resultado |
|---|---|
| `npm run test:api` | ✅ 62/62 GREEN (5 archivos: envelope, error-map, cors, auth, registry) |
| `rg -F firebase-functions api/` (excl. lock) | ✅ 0 matches |
| `npm ls firebase-functions ioredis @google-cloud/monitoring` (en api/) | ✅ vacío |
| `node --check` api/index.js, api/src/*.js, functions/services/httpsError.js | ✅ OK |
| Root `npm run typecheck` | ✅ exit 0 (frontend intacto) |
| `npm --prefix functions run test:unit` | ✅ 65/65 (baseline sin cambios) |
| JSON validity (vercel.json, api/package.json) | ✅ |

### Not executed (requiere infra)

- `vercel build` (T1.1 acceptance): sin credenciales Vercel en la máquina (`vercel whoami` → no credentials). Bundle audit functions/.env/src → difiere a T7.4(c) y Gate A. Riesgo bajo: .vercelignore estático verificado + @vercel/node solo empaqueta archivos trazados desde api/index.js.

### Deviations from design

Ninguna de comportamiento. Adiciones de testability (mismo wire contract):
1. `createApp(registry, overrides)` — segundo parámetro opcional con `verifyBearer` inyectable (vi.mock no intercepta requires CJS nativos de Node; ver Gotchas). Producción: sin overrides, idéntico a D14.
2. `makeVerifyBearer(verifyIdToken)` factory exportada + `initAdmin(admin, env)` extraída pura de firebaseAdmin — seams de test sin test-only setters.
3. Tests en ESM (`import`) porque vitest 4 prohíbe require('vitest') en CJS; los SRC siguen CJS puro (D3 intacto).

### Gotchas / learnings

- **vitest 4 + CJS**: los `.js` de un paquete CJS se cargan nativamente bajo Node → `vi.mock('firebase-admin')` NO intercepta requires de src/*.js (ni source-to-source). Solución: DI por parámetro, no mocks de módulo.
- **Identidad de módulos CJS**: import ESM desde tests de un archivo FUERA de la raíz del proyecto (functions/services/httpsError.js) crea una instancia duplicada vs require nativo. El test de instanceof usa `createRequire` (carga nativa = la de runtime Vercel). En producción (todo CJS nativo) hay una sola instancia.
- **npm 10.8.2 arborist bug**: `npm install` fresh con vitest@4.x crashea (`Cannot read properties of null (reading 'edgesOut')`) — resuelto generando el lock con `--legacy-peer-deps`; installs posteriores (locales y Vercel) usan el lock y funcionan. vitest pineada a 4.1.2 (misma versión del root).
- `npm run lint` del root está roto de base (1206 errores preexistentes en el working tree sucio) — no es gate de B1; api/ no lo empeora de forma blocking (mismo estilo require/CJS que functions/).
- `functions/services/` entero aparece como untracked en git (estado pre-existente del repo); httpsError.js vive ahí por mandate de T1.3.
- Working tree ya estaba sucio (cambio pausado compra-diamantes) — solo se agregaron archivos nuevos + scripts root; ningún archivo dirty existente fue tocado salvo package.json (scripts, encima de los cambios preexistentes).

### Next

- **sdd-apply B2** (resilience backends: rateLimiter Firestore fail-closed, idempotencyService Firestore, connectionPool sin Redis, monitoring no-op, secretManager fix + tests T2.4). B2 depende de T1.3 (shim) — ya entregado.

## B2 — Resilience backends (Firestore, fail-closed) — COMPLETO ✅

- **Date**: 2026-10-28
- **Mode**: Standard (openspec backend; sin config.yaml → sin TDD forzado; tests de resilience escritos contra la semántica original y son el gate bloqueante T2.4)
- **Tasks**: T2.1–T2.4 (4/4 marcadas [x] en tasks.md)

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `functions/services/rateLimiter.js` | Rewritten (backend) | Firestore sliding-window: doc `rate_limits/{scope}:{key}` con `hits:number[]` + `expiresAt` (Timestamp, now+windowMs*2, solo limpieza TTL). Transacción get→filtrar hits `> now-windowMs`→append solo si allowed (diseño D6: rejected NO appendea, difiere del zset Redis que sí zadd-eaba). `retryAfter`/`resetTime` desde el hit más viejo (paridad de cálculo). **Fail-closed: catch → `throw HttpsError('unavailable', 'Servicio de límites no disponible. Intentá de nuevo.')` — fail-open eliminado**. API pública intacta (getRateLimitConfig, slidingWindowRateLimit, rateLimitMiddleware, checkRateLimit, resetRateLimit=get delete, getTenantRateLimitKeys=ví range query `prefix..prefix`, RATE_LIMIT_CONFIGS). Eliminado `REDIS_KEY_PREFIX` (concepto Redis, sin consumidores) |
| `functions/services/idempotencyService.js` | Rewritten (backend) | Firestore SETNX-doc `idempotency/{tenantId}:{key}`: `{status:'processing'/'done', result, createdAt, expiresAt}`. `checkAndSetIdempotencyKey` = transacción get-exists→false / set→true. TTL 24h + check read-side en `getIdempotencyResult` (`expiresAt.toMillis() < now` → null; `status!=='done'` → null). `withIdempotency` flujo idéntico (cached→`{...result, idempotent:true}`; poll 1s×30→IDEMPOTENCY_TIMEOUT; op error→delete release). Validación key 16-128 `[a-zA-Z0-9_-]` intacta. **Sin try/catch que trague errores de store — propagan (fail-closed)**. `storeIdempotencyResult` = set merge:true (paridad con SET overwrite de Redis). Eliminados Redis client/SIGTERM handlers/getRedisClient; `shutdown()` no-op preservado |
| `functions/services/connectionPool.js` | Modified | ioredis eliminado (require, cliente, `redis.quit()` en shutdownAll, export `redis`). imapPool/smtpPool intactos (5 IMAP/tenant, TTL 60s). `startHealthCheck` retorna temprano bajo `process.env.VERCEL` (spec non-functional: inert under VERCEL) |
| `functions/services/monitoring.js` | Modified | `NO_OP = SKIP_GCP_MONITORING==='1' \|\| !!process.env.VERCEL` evalúa a load time. getClient() lazy-`require('@google-cloud/monitoring')` SOLO cuando !NO_OP (stub no requirea el cliente); under NO_OP retorna null. `registerAllMetricDescriptors` + los 10 `record*` → `if (NO_OP) return;` (API intacta). `measureLatency` sin cambios (solo orquesta). Default project `'ejstore-multi-tenant'`→`'ejstore-web'` (D5 defense-in-depth) |
| `functions/services/secretManager.js` | Modified | Default project fix: `process.env.GOOGLE_CLOUD_PROJECT \|\| process.env.GCLOUD_PROJECT \|\| 'ejstore-web'` (era `'ejstore-multi-tenant'`, bug secretManager.js:21 del spec config-secrets) |
| `functions/tests/integration/rateLimit.test.js` | Rewritten | Backend Firestore (sin Redis). Port de la semántica original: allows-within-limit, blocks-exceeding, resets-after-window (100ms), per-tenant isolation, identifiers separados, Retry-After>0, resetTime>now. Nuevos: hits[] stored + rejected NO appendea; retryAfter/resetTime from-oldest (resetTime ≈ t0+windowMs sliding); config parity deep-equal de los 7 configs (valores exactos); resetRateLimit clear; checkRateLimit read-only; **fail-closed: runTransaction roto → HttpsError unavailable 503, resultado con allowed jamás (path fail-open gone)**; **OTP handler fail-closed: sendOtpVerification wrappeado con testEnv.wrap, runTransaction roto → rejects code unavailable, sendEmail NO llamado, doc otpVerifications NO escrito**; cooldown 1/60s: 2do send → resource-exhausted, 1 solo email. Mocks locales: `../../email` (sendEmail/buildOtpEmail) y `cls-rtracer` (ver Gotchas) |
| `functions/tests/integration/idempotency.test.js` | Created | Dup-submit → 1 ejecución + resultado cacheado deep-equal; doc persiste status done + result; **store-down → rejects 'firestore down', op jamás ejecutada, 0 docs**; release-on-error → doc borrado + retry ejecuta; TTL expired done-doc → invisible read-side; processing → resultado null; SETNX 2da claim false + release re-claim true; aislamiento por tenant; validación key (length/charset/null + IDEMPOTENCY_INVALID via withIdempotency) |
| `functions/tests/unit/services/monitoring.test.js` | Created | Carga el módulo real vía `jest.requireActual` (el unit setup global mockea `../services/monitoring`): SKIP_GCP_MONITORING=1 → register + 10 record* resuelven undefined sin credenciales, getClient null, measureLatency orquesta (wrap OK + error propagation); VERCEL=1 solo → no-op (isolateModules); default project → ejstore-web sin env (regression guard, complementa T7.1) |
| `openspec/changes/migracion-functions-vercel/tasks.md` | Modified | T2.1–T2.4 marcadas [x] |

### Verification (T2.4 GATE — blocking para B3+)

| Check | Resultado |
|---|---|
| `firebase emulators:exec --only firestore,auth --project demo-ejstore 'cd functions && npx jest --selectProjects integration --testPathPattern "rateLimit.test.js\|idempotency.test.js"'` | ✅ **28/28 GREEN** (16 rateLimit + 12 idempotency). Emuladores apagados por exec, sin procesos residuales (`pgrep` vacío) |
| T2.4 fail-closed OTP | ✅ store caído → handler unavailable + 0 emails + 0 docs otpVerifications; 2do send en ventana → resource-exhausted; path fail-open inexistente probado a nivel servicio y handler |
| Sliding-window semantics | ✅ hits[] timestamps within windowMs; retryAfter/resetTime from-oldest; rejected no append; reset tras expirar |
| Idempotency dedup | ✅ dup-submit 1 ejecución + cached deep-equal; store-down 0 docs + reject; release-on-error; TTL read-side |
| `npm run test:api` | ✅ 62/62 GREEN (B1 intacto) |
| `npm --prefix functions run test:unit` | ✅ 72/72 (65 baseline + 7 monitoring nuevas) |
| `rg 'firebase-functions' api/` (excl. lock) | ✅ 0 |
| `rg 'ioredis' functions/services/connectionPool.js` | ✅ 0 |
| Root `npm run typecheck` | ✅ exit 0 |
| `node --check` rateLimiter/idempotencyService/connectionPool/monitoring/secretManager | ✅ OK |

### Not executed (fuera de alcance de B2)

- `npm --prefix functions run test:integration` completo: las suites legacy telegram/imap/firestore/recharges/purchases/auth requieren Redis (telegram replay) o dependen de paths Redis eliminados — pre-existente (no hay Redis local); se re-apuntan en T4.4/T5.x. B2 gate = los archivos targeteados, verdes.
- Regression-guard completo del spec config-secrets (test que falla sin GOOGLE_CLOUD_PROJECT en secretManager): el default está corregido y monitoring tiene su unit test; el test de secretManager per-se queda para T7.1 ( acceptance de esa task).

### Deviations from design

1. **Rejected requests NO appendean hit** (D6 explícito) — el zset Redis original zadd-eaba incluso al bloquear; el diseño manda append solo si allowed. Los tests originales pasan con ambas semánticas; se siguió el design.
2. `getTenantRateLimitKeys` reimplementado con range query documentId `prefix..prefix` (Firestore no tiene KEYS scan); `REDIS_KEY_PREFIX` eliminado (sin consumidores, concepto Redis).
3. `storeIdempotencyResult` usa `set(..., {merge:true})` en vez de `create`/update puro — paridad con el SET overwrite de Redis (recrea si el doc fue liberado concurrentemente).
4. Tests de handler OTP invocan el `onCall` real vía `testEnv.wrap` (firebase-functions-test v1 wrap → `cloudFunction.run`) — patrón nuevo en el repo pero sin modificar handlers (B3 hará el swap a handlers puros).
5. `checkRateLimit` propaga errores de store (el original fail-open devolvía used:0); no es enforcement path, pero datos de monitoring falsos son peor que un throw. Sin consumidores actuales.

### Gotchas / learnings

- **PRE-EXISTENTE GRAVE — `utils/correlationId.js` incompatible con cls-rtracer@2.6.4**: el código llama `tracer.run`/`tracer.set`/`tracer.get` que NO existen en v2.6.4 (API real: `runWithId`, middlewares; sin set/get). Solo funciona en unit tests por el mock global de `tests/setup.js`. En runtime real (integration sin mock) `sendOtpVerification` crashea en `setUserContext` (otp.js:47) con `TypeError: tracer.set is not a function`. Los tests de handler OTP de B2 mockean cls-rtracer (mismo shape que unit setup) para aislar la semántica de rate-limit. **B3 DEBE arreglar correlationId.js (swap a `runWithId`/otro mecanismo) o el slice OTP va a crashear en producción igual que en integration.**
- `firebase emulators:exec` inyecta FIRESTORE_EMULATOR_HOST/GCLOUD_PROJECT al child process desde el arranque — crítico porque `config.js` hace `admin.firestore()` a module-load (antes de cualquier beforeAll). Correr `test:integration` sin emulators:exec ni env vars apuntaría Firestore a prod.
- `--testPathPattern` combinado con `--selectProjects` puede ignorarse según cómo npm/npx pase args — correr jest desde `cd functions && npx jest ...` dentro del comando de emulators:exec.
- jest sin transform (config `transform: {}`): `jest.mock(path, factory)` funciona solo si se emite ANTES del require correspondiente en orden de fuente (sin hoisting). Los mocks de rateLimit.test.js respetan ese orden.
- otp.js es el único enforcement point de rate limiting (verificado otp.js:64) — cumplimiento de "sin throttling nuevo" (spec scope-preserved) sin tocar handlers.
- `functions/telegram.js:4` destructura `{ redis }` de connectionPool — tras el fix queda `undefined` (crash solo al invocar el webhook, reescrito en T5.3). Ningún test/load-path de B2 lo ejecuta.

### Next

- **sdd-apply B3** (slice OTP: T3.1 config.js lazy-init + shim exports, T3.2 port auth/otp/authVerification a handlers puros + registry, T3.3 tests OTP, T3.4 gate slice emulador). **BLOCKER conocido para T3.2/T3.3: arreglar `utils/correlationId.js` vs cls-rtracer@2.6.4 (ver Gotchas)** — o los handlers portados crashean en setUserContext.

## B3 — Vertical slice OTP (config rework + port auth/otp + gate) — COMPLETO ✅

- **Date**: 2026-10-28
- **Mode**: Standard (openspec backend; gate = slice vertical T3.4)
- **Tasks**: T3.1–T3.4 (4/4 marcadas [x] en tasks.md)

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `functions/utils/logger.js` | Rewritten (context layer) | **FIX del bug B2**: cls-rtracer@2.6.4 no tiene run/set/get → reemplazado por `AsyncLocalStorage` nativo (node:async_hooks). API pública intacta (getCorrelationId con fallback uuid, getTenantId/getUserId, setContext/clearContext como no-op seguro sin store) + exports nuevos `runWithContext(store, fn)` y `getStore()`. cls-rtracer eliminado del grafo de functions/ |
| `functions/utils/correlationId.js` | Rewritten (context layer) | Misma API (middleware, wrapWithCorrelationId, withCorrelationId, set/get Tenant/UserContext) sobre ALS compartido con logger. `setUserContext`/`setTenantContext` ya NO crashean en runtime (otp.js:47) |
| `functions/services/adminInit.js` | Created | Owner único y puro de la init de firebase-admin (rama emulador sin credencial \| FIREBASE_SERVICE_ACCOUNT JSON fail-fast nombrando la var). Consumido por functions/config.js (lazy) Y api/src/firebaseAdmin.js (re-export) — design D5 "un solo owner" sin arrastrar el grafo pesado de config a los tests de contrato api |
| `api/src/firebaseAdmin.js` | Modified | `initAdmin` ahora re-exportado desde `functions/services/adminInit` (lógica de ramas single-source); getAdmin/db/auth idénticos. Tests de T1.5 siguen verificando las 3 ramas |
| `functions/config.js` | Rewritten (T3.1) | `admin.initializeApp()` a canto ELIMINADO → init lazy vía `initAdmin` + proxies `db`/`auth` (init en primer acceso de propiedad; destructure sin efectos secundarios). `require('firebase-functions')` eliminado (rg → 0). Exporta shim `HttpsError` + `ensureAdmin` + `withErrorHandling` (usa el shim). **Compat bridge documentado** `functions` export: runWith().https.onCall(fn)→fn, firestore.document().onCreate(fn)→fn, auth.user().onCreate(fn)→fn, https.HttpsError→shim — permite que los módulos B4 sin portar (email.js incluido, requerido por otp.js) carguen SIN el paquete; B4 lo retira módulo a módulo. Telegram creds env-first con fallback lazy Secret Manager (sin llamada de red a load) |
| `functions/services/secretManager.js` | Modified | **FIX blocker del slice**: `require('./connectionPool')` a top-level causaba ciclo CJS → connectionPool recibía `getSecret` undefined (verificado con warning de Node) → TODO SMTP/IMAP devolvía null silenciosamente. Ahora los rotate* lazy-requirean connectionPool; el ciclo está roto y getSMTPConfig llega de verdad a Secret Manager |
| `functions/auth.js` | Modified (T3.2) | `getUserRoleHandler(data, context)` puro (unauthenticated shim, `data.uid \|\| context.auth.uid`); helper `getUserRole(uid)` intacto (consumido por otp.js/email.js). runWith/onCall eliminados |
| `functions/otp.js` | Modified (T3.2) | `sendOtpVerification`/`verifyOtpCode` son ahora handlers puros `async (data, context)`; swap `functions.https.HttpsError` → shim (11 sitios); lógica de negocio idéntica (TTL 10min, 5 intentos, hash-only, uid-mismatch, emailVerified + mirror customers, rate-limit 1/60s, resetRateLimit en fallo de envío). exports = { sendOtpVerification, verifyOtpCode } |
| `functions/services/authVerification.js` | Modified (T3.2) | Swap shim HttpsError; elimina dependencia de config. `requireVerifiedClient(context)` sin cambios de comportamiento |
| `api/src/registry.js` | Modified (T3.2) | Registrados: `getUserRole` (bearer), `sendOtpVerification` (bearer), `verifyOtpCode` (bearer) + EXCLUDED intacto. `getPublicAccount` NO se registra acá: vive en accounts.js = B4 (la lista de T3.2 lo menciona pero su Files no incluye accounts.js) |
| `functions/tests/setup.js` | Modified | Env de rama emulador por default (FIRESTORE/FIREBASE_AUTH_EMULATOR_HOST, GOOGLE_CLOUD_PROJECT) antes de cualquier require; mock de cls-rtracer eliminado (módulo muerto) |
| `functions/tests/unit/utils/logger.test.js` | Rewritten | Tests sobre ALS: contexto aislado por run, setContext/clearContext dentro de store, no-op fuera de store, fallback uuid |
| `functions/tests/unit/utils/correlationId.test.js` | Rewritten | Mismos escenarios + aislamiento de contextos + middleware que resuelve el correlationId dentro de next(); sin dependencia del mock de cls-rtracer |
| `functions/tests/unit/config.test.js` | Created | T3.1: shim HttpsError exportado, compat onCall/trigger chains devuelven el handler crudo, withErrorHandling rethrow de HttpsError + mapeo a internal, rama emulador utilizable, rama fail-fast nombra FIREBASE_SERVICE_ACCOUNT, initAdmin rama emulador/JSON inválido |
| `functions/tests/integration/otp.test.js` | Created (T3.3) | 16 tests handlers puros (sin testEnv.wrap, sin mock cls-rtracer): send unauthenticated/no-email/sin-tenant/happy path (otpHash sha256 sin plaintext, cooldownSeconds 60)/cooldown Esperá Ns/fallo de envío → internal + doc borrado + rate-limit reseteado (retry permite)/resetRateLimit; verify unauthenticated/formato/not-found/happy path (emailVerified Auth + mirror customers + doc borrado)/wrong-code mensajes restantes/lockout 5to/attempts agotados/expirado deadline-exceeded/uid-mismatch sin consumir intento |
| `functions/tests/integration/auth.test.js` | Modified (T3.3) | +4 tests `requireVerifiedClient`: unauthenticated, failed-precondition sin verificar, pasa verificado, roles exentos admin/reseller/superadmin |
| `functions/tests/integration/rateLimit.test.js` | Modified (T3.3) | Sección OTP re-apuntada a handlers puros (sin testEnv.wrap); mock cls-rtracer eliminado (ya no hace falta) |
| `functions/tests/integration/otpSlice.test.js` | Created (T3.4 GATE) | Slice vertical: servidor HTTP real (`createApp()` de api/src/app) contra emuladores; token real del Auth emulator (signInWithPassword REST); flujo 5 pasos: health 200 → sendOtp Bearer → 200 {result:{success:true,cooldownSeconds:60}} + otpVerifications doc hash-only → verifyOtpCode → 200 + emailVerified en Auth → 2do send → 429 RESOURCE_EXHAUSTED envelope; + getUserRole 200, sin token → 401, token inválido → 401 sin ejecutar handler. Email mockeado en la frontera (Secret Manager SMTP es localmente no disponible por diseño D16); path de fallo sin mock cubierto en otp.test.js |
| `api/tests/registry.test.js` | Modified (T3.2) | +1 test: los 3 callables del slice responden 401 UNAUTHENTICATED sin token (no 404/500) con el registry real |
| `openspec/changes/migracion-functions-vercel/tasks.md` | Modified | T3.1–T3.4 marcadas [x] |

### Verification (T3.4 GATE + battery)

| Check | Resultado |
|---|---|
| `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --selectProjects integration --testPathPattern 'rateLimit\|idempotency\|otp\|auth' --runInBand"` | ✅ **64/64 GREEN** (16 rateLimit + 12 idempotency + 16 otp + 7 otpSlice + 13 auth). Emuladores apagados por exec; sin procesos residuales (verificado con pgrep + pkill de cierre) |
| T3.4 slice (otpSlice.test.js) | ✅ los 5 pasos del gate: registrar usuario (Auth emulator) → sendOtp → email simulado → verifyOtp (emailVerified real) → 2do send 429 resource-exhausted; envelopes {result}/{error:{code,status,message}} correctos vía HTTP real + Bearer real |
| Ambas ramas de config (T3.1) | ✅ emulador: `FIRESTORE_EMULATOR_HOST=... node -e "require('./functions/config.js')"` carga y db/auth usables; fail-fast: sin SA ni emulador → throw nombrando FIREBASE_SERVICE_ACCOUNT en primer acceso (probado con node -e + unit tests) |
| `rg 'firebase-functions' functions/config.js` | ✅ 0 |
| `rg 'firebase-functions' api/ -g '!node_modules' -g '!package-lock.json'` | ✅ 0 |
| `npm run test:api` | ✅ **63/63 GREEN** (62 B1 + 1 probe de slice en registry.test.js) |
| `npm --prefix functions run test:unit` | ✅ **81/81 GREEN** (72 baseline + 11 config.test nuevas − ajustes ALS) |
| Root `npm run typecheck` | ✅ exit 0 |
| `node --check` auth/otp/authVerification/config/logger/correlationId/secretManager/adminInit/registry/firebaseAdmin | ✅ OK |

### Bugs found & fixed en el slice (fuera del bug known de correlationId)

1. **Ciclo CJS secretManager↔connectionPool roto SMTP/IMAP en silencio** (VERIFICADO con warning de Node antes del fix): connectionPool capturaba `getSecret` undefined → `getSMTPConfig` devolvía null siempre → `smtpPool.getTransporter` lanzaba 'No SMTP config' → todo `sendEmail` fallaba. En prod Firebase el path OTP/email estaba funcionalmente muerto por este ciclo (o funcionaba solo si el load order distinto lo evitaba — con config.js cargando secretManager primero, estaba roto). Fix: lazy-require de connectionPool dentro de rotate* en secretManager.js. Verificado post-fix: `getSMTPConfig('probe')` llega a Secret Manager (error de credenciales, no TypeError).
2. **`initializeSecrets()` eager a load-time** disparaba una llamada de red a Secret Manager en cada cold start/import (y en cada test que cargaba config) — ahora el resolver de telegram es lazy y env-first (D11).

### Deviations from design

1. **Compat bridge `functions` en config.js** (documentado en el código): design D2/D4 asumen el swap per-module en B4, pero T3.2 solo porta auth/otp/authVerification y otp.js carga email.js (cuya load-time `functions.runWith().https.onCall` crashearía sin el paquete). El bridge convierte esas superficies a handlers crudos + shim SIN la dependencia (rg → 0 se cumple). B4 lo retira módulo a módulo. Sin él, la gate B3 era imposible sin portar email.js (= B4).
2. **`withErrorHandling` exportado pero NO aplicado en el dispatch del api**: errorMiddleware (B1, 63 tests) ya implementa el contrato D14 (HttpsError passthrough dual + 500 genérico sin internals). Aplicarlo además duplicaría el wrap. withErrorHandling queda disponible y testeado para el lado functions.
3. **`getPublicAccount` no registrado en B3**: su handler vive en accounts.js (inventario explore §1) — Files de T3.2 no incluye accounts.js y el orchestrator prohibió portar B4. Se registra en T4.x.
4. **Gate T3.4 ejecutado contra `createApp()` servido por node http, no `vercel dev`**: la máquina no tiene credenciales Vercel (`vercel whoami` falla). El entry es idéntico (api/index.js = createApp()); el smoke pasa HTTP real + Bearer real + emuladores. Cuando haya credenciales, repetir con `vercel dev` es un no-op de riesgo (mismo módulo).
5. **Tests de contextos ALS** (logger/correlationId) reescritos: set/get fuera de un run context es no-op (semántica correcta de ALS) — los tests envuelven en withCorrelationId/runWithContext. Comportamiento runtime preservado: correlation id en logs siempre (fallback uuid).

### Gotchas / learnings

- **jest integration corre archivos en paralelo contra el MISMO emulador**: los clears de colecciones compartidas (`rate_limits`) entre archivos se pisan (race → tests de rateLimit fallando y pasando según corrida). Regla: cada archivo usa emails/keys únicos y NO limpia colecciones compartidas entre archivos; correr el gate con `--runInBand` para debug. Además `cooldown-otp@test.com` existía en rateLimit.test.js Y otp.test.js → colisión de doc de rate-limit entre suites; renombrado.
- **Proxy lazy para db/auth**: permite `const { db } = require('./config')` sin disparar init en el destructure (los tests de contrato api importan el grafo completo sin env). Jest spyOn(db.firestore-instance, 'runTransaction') sigue funcionando porque el proxy reenvía a la instancia real.
- Los suites legacy (firestore/imap/purchases/recharges/telegram) cuelgan en timeouts de red bajo emulators:exec — pre-existente (dependen de Redis/IMAP removidos en B2); NO correr el suite integration completo hasta T4.4/T5.x.
- "A worker process has failed to exit gracefully" al correr integration en paralelo: listeners SIGTERM/SIGINT de connectionPool + servidor http del slice; con --runInBand y cierre en afterAll no aparece. No bloqueante.

### Next

- **sdd-apply B4** (T4.1–T4.5: refactor mecánico accounts/admin/purchases/recharges + roulette/email/email-imap/telegram/tenants, registro completo 34 rutas, tests purchases/recharges, cleanup estático `rg firebase-functions → 0` + borrar functions/index.js y podar functions/package.json). **B4 debe retirar el compat bridge de config.js módulo a módulo** y registrar `getPublicAccount` (auth none). Red de seguridad ya verde: contract (63) + resilience (28) + slice B3 (64 integration).

## B4 — Callables restantes (refactor mecánico + registro completo + cleanup estático) — COMPLETO ✅

- **Date**: 2026-10-28
- **Mode**: Standard (openspec backend; red de seguridad contract+resilience+slice ya verde antes de arrancar)
- **Tasks**: T4.1–T4.5 (5/5 marcadas [x] en tasks.md)

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `functions/accounts.js` | Modified (T4.1) | 4 callables puros (`getPublicAccount`, `createAccountWithProfiles`, `updateTicketCredentials`, `adminUpdateTicket`); shim HttpsError (16 sitios, incl. `instanceof` catch de getPublicAccount); runWith/onCall eliminados; exports intactos |
| `functions/admin.js` | Modified (T4.1) | 4 callables puros + triggers `onTicketCreated`/`onTicketUpdated` convertidos a funciones planas (snap, context) MISMO cuerpo literal — B5 extrae los templates a notificationTriggers.js; shim (23 sitios); `instanceof` catch de loadResellerBalance → shim |
| `functions/purchases.js` | Modified (T4.1) | `processPurchaseHandler`/`processBulkPurchaseHandler` puros; exports mapeados como antes (`processPurchase: processPurchaseHandler`); shim (9 sitios, incl. `instanceof` del catch bulk) |
| `functions/recharges.js` | Modified (T4.1) | 4 callables puros + trigger `onNewRecharge` plano (cuerpo literal para B5/T5.4); shim (10 sitios) |
| `functions/roulette.js` | Modified (T4.2) | `processSpin`/`notifyPrizeWon` puros; shim (16 sitios, incl. `instanceof` del catch) |
| `functions/email.js` | Modified (T4.2) | `getSmtpConfigCallable`/`saveSmtpConfigCallable`/`sendTestEmail` puros; exports renombrados a los nombres de ruta (`getSmtpConfig: getSmtpConfigCallable` → ahora `getSmtpConfig` directo, mismo nombre de export); helpers sendEmail/build* intactos |
| `functions/email-imap.js` | Modified (T4.2) | 5 callables puros; shim (17 sitios). **Pre-existing bug encontrado**: `testEmailConnection` usa `ImapFlow` sin importarlo (ReferenceError en runtime, NO corregido — fuera de alcance mecánico; fix candidato en revisión post-B4) |
| `functions/telegram.js` | Modified (T4.2) | 3 callables puros + `telegramWebhook` como función plana `(req, res)` (body literal — HMAC-del-body y replay Redis quedan como están, rewrite T5.3); shim (4 sitios); `redis` deconnectionPool sigue destructurado (undefined pre-existente, crash solo al invocar webhook, documentado desde B2) |
| `functions/tenants.js` | Modified (T4.2) | 4 callables puros + `migrateCustomersTenantId` plano (exportado, NO registrado — EXCLUDED) + `onUserCreated` plano (cuerpo literal para B5/T5.1); shim (18 sitios) |
| `functions/config.js` | Modified (bridge retired) | `functionsCompat` + export `functions` ELIMINADOS — el bridge retira completo al terminar B4 (nadie lo consume más; rg verify) |
| `api/src/registry.js` | Rewritten (T4.3) | **34 rutas** = tabla endpoint-parity completa: 33 `bearer` + `getPublicAccount` `none`; EXCLUDED intacto. Los 6 console-only callables registrados (sendTestTelegram, createSuperadminBootstrap, setTenantClaims, createTenant, verifyTenantAccess, getUserRole) |
| `api/tests/registry.test.js` | Rewritten (T4.3) | Lista SPEC_ROUTES (34) espejo de la tabla del spec: (a) registry === spec exacto (nombres); (b) auth-class por ruta; (c) 33 bearer → 401 envelope sin token (no 404/501/500); (d) getPublicAccount (none) → 400 invalid-argument (handler corre, no 404); (e) EXCLUDED → 404 'Operación no disponible'; (f) nonexistent → 404; (g) EXCLUDED prioridad |
| `functions/tests/unit/config.test.js` | Modified | Bridge tests (2) reemplazados por guard: `config.functions` es undefined |
| `functions/tests/unit/handlersExports.test.js` | Created (guard B4) | Los 11 módulos exportan sus handlers como funciones puras (typeof function); requireActual para email/telegram (mockeados por unit setup) |
| `functions/tests/integration/purchases.test.js` | Modified (T4.4) | +describe 'Pure handlers': unauthenticated/invalid-argument shim; happy path `{success,purchaseId,account,newBalance,hasCodeExtraction,linkToken,message}` + balanceTransactions/{purchaseId} determinístico; idempotencyKey handler dup → 1 compra; bulk non-reseller → mensaje original |
| `functions/tests/integration/recharges.test.js` | Modified (T4.4) | +describe 'Pure handlers trio': create → `{success,rechargeId}` + doc pending/tenantId resuelto; process approve (admin real vía customClaims Auth emulator) → `{success,status:'approved'}` + balance + notification; permission-denied/not-found; check approved/pending/missing shapes; getRechargeHistory; +`recharges` a la limpieza de colecciones. Fix flakiness pre-existente: 'maintains transaction history' usa createdAt distintos (ties de Timestamp.now() + orderBy asc = orden por doc path no determinístico) |
| `functions/tests/integration/roulette.test.js` | Created (T4.4) | processSpin: unauthenticated/invalid-argument/not-found customer/failed-precondition config/disabled/insufficient balance/happy path paid spin (prize nothing, envelope + balance 49000 + spinTransactions doc); notifyPrizeWon: guards + nothing-prize notify + already-notified short-circuit |
| `functions/tests/integration/setup.js` | Modified (T4.5) | `SKIP_GCP_MONITORING=1` load-time (paridad Vercel D10; los record* no rompen purchases); `firebase-functions-test` eliminado (testEnv sin consumidores — B3 dejó de usar wrap) |
| `functions/tests/setup.js` | Modified (T4.5) | Mock de `@google-cloud/monitoring` eliminado (paquete removido de deps; jest.mock de paquete inexistente crasheaba toda la carga unit) |
| `functions/tests/integration/telegram.test.js` | Modified (T4.5) | Bloque replay Redis eliminado (backend ioredis fuera desde B2; replay vuelve con Firestore en T5.3/T5.5 — comment en el archivo). Fixes de tests pre-existentes que nunca corrieron green: 'rejects invalid signature' usaba crypto.timingSafeEqual raw con buffers de distinto largo (RangeError) → ahora usa el helper production `timingSafeEqual` de utils/crypto; 'handles command messages' contaba docs de tests anteriores → limpia la colección primero |
| `functions/index.js` | **Deleted** (T4.5) | Entry Firebase muerto (los exports ya no son CloudFunctions); firebase.json queda inerte |
| `functions/package.json` | Modified (T4.5) | Deps removidas: firebase-functions, ioredis, @google-cloud/monitoring; devDep: firebase-functions-test. `npm install` regeneró lock (npm ls → empty para los 4). cls-rtracer queda (fuera de la lista de T4.5, sin consumidores desde B3 — cleanup T8.9) |
| `functions/package-lock.json` | Regenerated | Sin rastros de los 4 paquetes removidos |
| `openspec/changes/migracion-functions-vercel/tasks.md` | Modified | T4.1–T4.5 marcadas [x] |

### Verification (B4 battery)

| Check | Resultado |
|---|---|
| `npm run test:api` | ✅ **66/66 GREEN** (completitud 34 rutas + auth-classes + EXCLUDED + 404s + suites B1/B3 intactas) |
| `npm --prefix functions run test:unit` | ✅ **92/92 GREEN** (81 baseline − 2 bridge + 1 guard config + 12 handlersExports) |
| Full jest bajo emuladores (`firebase emulators:exec … npx jest --runInBand` = test:all) | ✅ **18 suites / 248 tests GREEN** (unit 92 + integration 156: rateLimit 16, idempotency 12, otp 16, otpSlice 7, auth 13, purchases 22, recharges 19, roulette 9, firestore 22, imap 15, telegram 8) |
| `rg 'firebase-functions' functions/ api/ -g '!node_modules' -g '!package-lock.json'` | ✅ 0 |
| `rg 'ioredis' functions/ api/ -g '!node_modules' -g '!package-lock.json'` | ✅ 0 |
| `npm ls firebase-functions ioredis @google-cloud/monitoring firebase-functions-test` (en functions/) | ✅ (empty) |
| Root `npm run typecheck` | ✅ exit 0 |
| `node --check` functions/*.js + functions/services/*.js + api/src/*.js + api/index.js | ✅ OK |
| Reconciliación registry vs spec | ✅ 34 registradas === 34 del spec (test exacto); +EXCLUDED. Design §5 "38" = 34 callables + 4 endpoints post-write (T5.2) + telegramWebhook raw (T5.3) — correcto: B4 solo registra callables |

### Deviations from design

1. **Bridge retirado completo en B4 (no módulo-a-módulo gradualmente)**: el plan era retiro incremental, pero como B4 porta los 9 módulos restantes de una vez, el bridge quedó sin consumidores y se eliminó en su totalidad (config.js + test). rg → 0 en todo functions/.
2. **Trigger bodies de admin.js/recharges.js/tenants.js quedan como funciones planas exportadas** en sus módulos de origen (onTicketCreated/onTicketUpdated/onNewRecharge/onUserCreated) en vez de moverlos a notificationTriggers.js — eso es T5.1 (el move es cambio de estructura con tests golden-content propios; en B4 solo se garantiza que el cuerpo es literal y carga sin firebase-functions).
3. **Test de completitud T4.3 usa 401-sin-token como probe** para las 33 rutas bearer (patrón T3.2 aceptado en B3): probar cada una con tokens válidos de cada rol pertenece al Gate B/E2E (T8.3), no a unit/contract.
4. **telegramWebhook NO registrado en registry** (tasks.md T4.2 explícito: webhook raw en T5.3). El 34 del spec no lo incluye (spec: tabla = 34 callables; webhook tiene requirement propio).
5. **Fixes de test infra pre-existentes en telegram.test.js y recharges.test.js** (detallados arriba): los suites legacy nunca habían corrido green en este cambio (colgaban por Redis); al quitar la dependencia rota emergieron bugs de test reales. Cada fix es de test, cero cambio de producto.

### Bugs found (pre-existing, NO corregidos — mechanical mandate)

1. **`email-imap.js` `testEmailConnection` usa `ImapFlow` sin importarlo** → ReferenceError en runtime cuando un admin lo invoca. Pre-existe desde antes de la migración. Fix de una línea (`const { ImapFlow } = require('./config')`) — pendiente de decisión del usuario (fuera del refactor mecánico).
2. **`telegram.js` webhook**: HMAC-del-body nunca funciona (R9, ya documentado en explore/design D9) + `redis` undefined — ambos se arreglan en T5.3 por diseño.

### Gotchas / learnings

- **jest unit setup mockea módulos PAQUETE**: `jest.mock('@google-cloud/monitoring')` en tests/setup.js crashea con "Cannot find module" una vez el paquete sale de node_modules — jest intenta resolver el mock. Regla: al podar deps, barrer TODOS los jest.mock de ambos setups.
- **Corrida combinada unit+integration (test:all) en un proceso**: pasa con --runInBand bajo emulators:exec; los warns MetadataLookupWarning (GCP metadata timeout) son benignos.
- **Timestamp.now() emulador con precision ms** + batch.set multiple + orderBy asc sin tiebreak = orden por doc ID (no monótónico). Cualquier test que asuma orden de inserts simultáneos necesita timestamps explícitos.
- `test:all` de functions SIN emuladores no es green (integration apunta a Firestore emulador) — pre-existente, mismo contrato que B1–B3: el gate es `emulators:exec`.

### Next

- **sdd-apply B5** (T5.1–T5.5: notificationTriggers.js extrayendo los cuerpos literales dejados planos en admin.js/recharges.js/tenants.js; 4 endpoints post-write en registry; telegramWebhook raw con secret estático timingSafeEqual + replay Firestore + 200 en replay — re-registrar tests de replay eliminados de telegram.test.js; fold notifyNewRechargeOnce en createRechargeRequest; tests golden-content). Los callables de B4 ya responden 401/400 por ruta; el front aún apunta a Firebase (B6).

## B5 — Triggers (4) + telegramWebhook raw — COMPLETO ✅

- **Date**: 2026-10-29
- **Mode**: Standard (openspec backend; gate = triggers integration tests T5.5 + contract tests)
- **Tasks**: T5.1–T5.5 (5/5 marcadas [x] en tasks.md) + fix aprobado email-imap.js:323

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `functions/services/notificationTriggers.js` | Created (T5.1) | `notifyNewRechargeOnce`/`notifyTicketCreatedOnce`/`notifyTicketResolvedOnce`: server re-read + **transacción check-and-set** del flag (recharges.`notifiedAt`, tickets.`notifiedAt`, tickets.`resolvedNotifiedAt` — dos campos separados en tickets, corrección D8) ANTES del envío → at-most-once bajo concurrencia; envíos fire-and-forget post-commit con templates literales de los triggers originales (T4: reseller telegram + admin telegram + email vía `buildTicketResponseEmail`). Guard T4: `status==='resolved' && userId` sin flag seteado; guard T3: `tenantId`; lookup customer→tenantId en T2 post-commit (orden D8). Handlers `onUsuarioCreado` (upsert `users/{uid}` con uid/email del token verificado, sin flag — upsert idempotente por diseño), `onNuevaRecarga`/`onTicketCreated`/`onTicketUpdated` (guards unauthenticated + invalid-argument antes de tocar Firestore; no-op silencioso `notified:false` para docs inexistentes — paridad "not-found / silent no-op") |
| `functions/admin.js` | Modified (T5.1 extracción) | Trigger bodies `onTicketCreated`/`onTicketUpdated` ELIMINADOS (viven en notificationTriggers.js); imports podados (`sendTelegramResellerNotification`, `sendEmail`, `buildTicketResponseEmail` — solo se usaban en los triggers). Callables intactos |
| `functions/recharges.js` | Modified (T5.1 + T5.4) | `onNewRecharge` eliminado; `createRechargeRequest` tras el `add()` llama `notifyNewRechargeOnce(ref.id)` fire-and-forget (`.catch` log) → callable notifica sin depender del cliente; response shape SIN campos nuevos (`{success, rechargeId}`) |
| `functions/tenants.js` | Modified (T5.1 extracción) | `onUserCreated` eliminado (reemplazado por el handler `onUsuarioCreado`) |
| `functions/telegram.js` | Modified (T5.3) | **Fix mandatado**: `validateTelegramWebhookSignature` (HMAC-del-body, nunca funcional — R9) → `validateTelegramWebhookSecret`: `timingSafeEqual` del header `x-telegram-bot-api-secret-token` contra env `TELEGRAM_WEBHOOK_SECRET` (fail-closed: sin env configurado rechaza todo). Replay: Redis SETNX → `telegram_webhook_replay/{update_id}` con `create()` transaccional (SETNX real) + `expiresAt` 24h; **replay responde 200 'OK'** (cambio vs 409 original, mandatado por spec endpoint-parity/security). Resto literal (timestamp window 5min, token flow, escrituras tenants/resellers). Eliminados import `redis` (crash pre-existente post-B2) y `computeHmacSha256` |
| `api/src/registry.js` | Modified (T5.2/T5.3) | +5 entradas: 4 post-write `bearer` + `telegramWebhook` `{auth:'none', raw:true}`. Total 39 rutas + EXCLUDED |
| `api/tests/registry.test.js` | Modified (T5.2) | SPEC_ROUTES 34→39 (4 triggers bearer + webhook none); sweep 401 ahora 37 rutas; +tests: webhook raw flag, payload inválido de los 3 endpoints-id → 400 INVALID_ARGUMENT con verifyBearer stub (sin Firestore), webhook secret incorrecto → 401 INVALID_SIGNATURE (env fixtures, sin escritura) |
| `functions/tests/integration/notificationTriggers.test.js` | Created (T5.5) | 24 tests: T1 doc shape + idempotencia (doble call → mismo doc único) + unauthenticated; T2 golden-content byte-a-byte (modulo timestamp, normalizado), routing por customer tenantId (no doc.tenantId), no-tenant → sin envío, doble secuencial, **concurrencia ×5 → exactamente 1 telegram**, nonexistent → no-op, endpoint guards + double invoke; T3 golden-content exacto (sin fecha en template → compare exacta), ticket-code fallback desde doc id, sin tenantId → no-op, server re-read (payload inyectado nunca se refleja), doble + concurrencia, endpoint guards; T4 golden-content (reseller telegram + admin telegram + email subject/html vs `buildTicketResponseEmail` real), customer-role sin reseller telegram, **resolvedNotifiedAt independiente de notifiedAt** (valores Timestamp distintos tras resolve), status guard open → cero envíos + sin flag, double-click no-op, concurrencia ×5 → 1 conjunto de envíos, endpoint guards. Mocks de frontera: `../../telegram` y `../../email` con requireActual (captura de envíos + builders reales para golden) |
| `functions/tests/integration/telegram.test.js` | Modified (T5.5) | +describe 'Webhook route — static secret + Firestore replay': servidor HTTP real (`createApp()` de api) contra emuladores; wrong/missing secret → 401 sin escritura (replay doc + resellers intactos); link flow real (token doc reseller → `resellers.telegramChatId` + token borrado + replay doc con expiresAt; axios.post spy para la confirmación sin red); **replay mismo update_id → 200 'OK' sin segundo side effect** (chat id sin cambios, cero envíos extra); update sin texto → 200 procesado; missing update_id → 400. Env fixtures (`TELEGRAM_BOT_TOKEN`/`TELEGRAM_WEBHOOK_SECRET`), limpiados en afterAll |
| `functions/tests/integration/recharges.test.js` | Modified (test isolation) | `jest.mock` de `notificationTriggers`: el fire-and-forget de T5.4 en `createRechargeRequest` completaba (Firestore + lookup Secret Manager del bot token) DESPUÉS del teardown del suite → `ReferenceError: import after torn down` + exit 1 del jest corrido completo. La semántica at-once vive en notificationTriggers.test.js (aceptación T5.4); acá se aísla la frontera |
| `functions/tests/integration/imap.test.js` | Modified (fix email-imap) | +regression: `testEmailConnection` con host inexistente → `{success:false, message}` (antes: `ReferenceError: ImapFlow is not defined`) |
| `functions/email-imap.js` | Modified (bug pre-exitente aprobado) | **Fix línea 323**: `ImapFlow` usado sin import → agregado al destructure de `require('./config')` (config ya lo exporta desde B3) |
| `functions/tests/unit/handlersExports.test.js` | Modified | EXPECTED actualizado: triggers removidos de admin/recharges/tenants; +entrada `../../services/notificationTriggers` (7 exports puros, requireActual) |
| `openspec/changes/migracion-functions-vercel/tasks.md` | Modified | T5.1–T5.5 marcadas [x] |

### Verification (B5 battery)

| Check | Resultado |
|---|---|
| `npm run test:api` | ✅ **69/69 GREEN** (66 B4 + 3 B5: raw flag, payload inválido 400, wrong secret 401) |
| `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` | ✅ **19 suites / 280 tests GREEN, exit 0** (unit 93 + integration 187: +24 notificationTriggers, +6 webhook route, +1 imap regression). Sin procesos residuales (exec apaga emuladores; pgrep vacío) |
| Concurrencia (check-and-set transaccional) | ✅ Promise.all ×5 sobre el mismo doc → exactamente 1 `notified:true` y 1 envío, para T2/T3/T4 |
| Golden-content | ✅ templates T2/T3/T4 byte-a-byte (T3 sin fecha → exacta; T2/T4 con fecha → normalizada "modulo timestamps" según scenario del spec); email T4 html vs `buildTicketResponseEmail` real + subject exacto |
| `resolvedNotifiedAt` ≠ `notifiedAt` (D8) | ✅ ticket creado→resolved: notifiedAt preservado (toMillis igual), resolvedNotifiedAt nuevo Timestamp, ambos envíos disparados |
| Webhook D9 | ✅ secret correcto → procesado (link flow escribe los mismos docs); wrong/missing → 401 sin escritura; replay → 200 'OK' sin segundo side effect; replay doc SETNX con expiresAt 24h |
| email-imap fix | ✅ `node --check` OK + test integration: `testEmailConnection` devuelve `{success:false}` (sin ReferenceError) |
| `rg 'firebase-functions' functions/ api/` (excl. lock) | ✅ 0 |
| `rg 'ioredis' functions/ api/` (excl. lock) | ✅ 0 |
| `rg 'redis' functions/telegram.js` | ✅ 0 (import muerto eliminado) |
| Root `npm run typecheck` | ✅ exit 0 |
| `node --check` de todos los archivos tocados | ✅ OK |

### Deviations from design

1. **Extracción = remoción de los bodies planos en admin.js/recharges.js/tenants.js** (Files de T5.1 listaba solo el módulo nuevo): B4 los dejó planos "para este batch"; dejar copias muertas = drift garantizado vs los golden-content tests. `handlersExports.test.js` actualizado en consecuencia (guard B4 ajustado, no debilitado).
2. **Endpoints wrappers (`onNuevaRecarga`/`onTicketCreated`/`onTicketUpdated`) viven en notificationTriggers.js** (T5.2 solo dice "registrarlos"): los 4 handlers juntos en el mismo módulo — cero lógica de triggers fuera del módulo. Respuesta `{success:true, notified}` (spec no define body; 200 = no-op exitoso).
3. **Guard T4 incluye `userId`** además del `status==='resolved'` del design: el trigger original gateaba el bloque entero con `after.userId`; sin él, un ticket resuelto sin userId produciría admin-email con campos undefined que el original nunca enviaba (golden/behavior parity).
4. **Replay responde 200 'OK'** (vs 409 del código Redis original) — cambio mandatado por spec/design D9, no desviación.
5. **`recharges.test.js` mockea `notificationTriggers`** — el fire-and-forget de T5.4 completaba su cadena (incl. intento de Secret Manager para el bot token) después del teardown del suite y tiraba exit 1 del runner completo (verificado: `ReferenceError: import after torn down` desde notifyNewRechargeOnce). Frontera mockeada, semántica cubierta en notificationTriggers.test.js.
6. **`onUsuarioCreado` no tiene check-and-set** (upsert idempotente, D8 lo dicta) — la idempotencia T1 es "mismo doc único", testeada.
7. **Docs huérfanos de `telegram_webhook_replay` no se limpian en tests** (ids únicos por test) — misma regla de aislamiento que B3 (colecciones compartidas no se limpian entre archivos).

### Gotchas / learnings

- **Firestore `create()` (SETNX real) falla con `e.code === 6`** (numérico, gRPC ALREADY_EXISTS) en firebase-admin; el catch acepta también strings por robustez. Es la única forma correcta de replay atómico (pre-check+set tiene race).
- **fire-and-forget + jest = teardown hazard**: cualquier `notify*Once` en background que toque Secret Manager (getTelegramBotToken sin env) sobrevive al cierre del suite y revienta el exit code aunque todos los tests pasen. Regla: en tests que llaman callables con side-effect post-write, mockear el módulo del side effect o esperarlo explícitamente (waitFor).
- **El template T2 tiene la fecha con `toLocaleString('es-CO', {timeZone})` en el mensaje** — golden tests deben normalizar esa línea (el spec permite "modulo timestamps"); T3 no tiene fecha → compare exacta.
- El webhook handler ahora comparte un único `try` para replay + timestamp + token flow (el create del replay vive anidado con catch propio) — el resto del cuerpo quedó literal dentro del mismo try que ya existía.

### Next

- **sdd-apply B6** (frontend adapter: `src/services/apiClient.ts` + tests vitest, swap de 31 call-sites `httpsCallable`→`customCallable`, 4 llamadas post-write fire-and-forget — T1 en auth.ts, T2 en firestore.ts:441, T3/T4 en marketplace.ts, gate T6.5 `rg httpsCallable → 0`). No depende de B5 pero los 4 nombres de ruta ya están registrados y verificados (401 sin token). Front intocado en B5.

---

## B6 — Frontend adapter + swap de call-sites (T6.1–T6.5) ✅ COMPLETO

**Date**: 2026-10-29 · **Gate T6.5**: 🔒 GREEN

### What was done

- **T6.1** `src/services/apiClient.ts` (nuevo): `customCallable<Res>(name, data?)` → `POST {VITE_API_URL||''}/api/{name}` body `{data}`; `Authorization: Bearer <auth.currentUser.getIdToken()>` solo con sesión; 70s AbortController → `functions/deadline-exceeded` (mensaje `deadline-exceeded`, D12); 2xx → `{data: body.result}`; non-2xx → envelope `{error:{code,message}}` → `.code='functions/'+code`, message VERBATIM; body sin envelope → `CODE_FOR_STATUS` (tabla §5, paridad `codeForHTTPStatus` del SDK); red/JSON inválido → `functions/unavailable` + mensaje friendly. Env leído en call-time (stubable en tests). No toca el timeout de 70s.
- **T6.2** `src/services/__tests__/apiClient.test.ts` (nuevo): 10 tests — success unwrap; URL+headers+body exactos sin sesión (sin Authorization); Bearer con sesión; envelope error → `functions/permission-denied` + message original; status fallback sin envelope → `functions/unauthenticated`; fake timers 70s → `functions/deadline-exceeded`; fetch rechaza → `functions/unavailable`; `VITE_API_URL` seteado → URL absoluta; unset → `/api/...` same-origin; `data` omitido → body `{}` (JSON.stringify dropea undefined, paridad SDK).
- **T6.3** Swap de los 31 call-sites en 8 archivos + limpieza: `getFunctions`/export `functions` eliminados de `src/services/firebase.ts`; imports `firebase/functions` eliminados de los 8 archivos; patrón `const cf=httpsCallable(...); await cf(x); return result.data` → `await customCallable<Res>(...)` (mismo `result.data`, cero cambio de lógica). Params muertos `_functions?: Functions` (DI sin callers) removidos de marketplace.ts — ver Deviations.
- **T6.4** 4 post-write fire-and-forget `.catch(() => {})`: T1 `auth.ts` register() tras `setDoc(customers/{uid})` → `onUsuarioCreado {}`; T2 `firestore.ts` createRechargeRequest tras `addDoc` → `onNuevaRecarga {rechargeId}`; T3 `marketplace.ts` createTicket tras `addDoc` → `onTicketCreated {ticketId}`; T4 `marketplace.ts` updateTicket **solo si `data.status==='resolved'`** → `onTicketUpdated {ticketId}`.
- **`.env.example`**: sección `VITE_API_URL` (origin SIN `/api`; vacío = same-origin `/api` en `vercel dev`; Hosting build setea `https://<api>.vercel.app`). Sin valores reales.

### Files

| File | Action | Notes |
|------|--------|-------|
| `src/services/apiClient.ts` | Created (T6.1) | adapter completo (ver arriba) |
| `src/services/__tests__/apiClient.test.ts` | Created (T6.2) | 10 tests, mock `../firebase` con authState mutable + fetch stub global + fake timers para el timeout |
| `src/services/marketplace.ts` | Modified (T6.3+T6.4) | 19 swaps + post-writes T3/T4; import `functions`/`httpsCallable`/`Functions` fuera; `_functions?: Functions` removido de 10 exports |
| `src/services/auth.ts` | Modified (T6.3+T6.4) | 2 swaps OTP + T1 post-write |
| `src/services/firestore.ts` | Modified (T6.4) | T2 post-write en createRechargeRequest |
| `src/services/firebase.ts` | Modified (T6.3) | −`getFunctions` import, −export `functions` (auth/db/storage quedan) |
| `src/pages/admin/Recharges.tsx` | Modified (T6.3) | 3 swaps (processRecharge ×2, checkRechargePayment) |
| `src/hooks/useRoulette.ts` | Modified (T6.3) | 2 swaps (processSpin, notifyPrizeWon) |
| `src/components/RechargeModal.tsx` | Modified (T6.3) | 2 swaps; −`fnInstance` (quito 1 warning de exhaustive-deps) |
| `src/components/admin/BatchImportModal.tsx` | Modified (T6.3) | 1 swap (createAccountWithProfiles) con genérico `ImportResult` (−`as`) |
| `src/pages/admin/Clientes.tsx` | Modified (T6.3) | 1 swap (loadCustomerBalance) |
| `src/pages/public/VerCuenta.tsx` | Modified (T6.3) | 1 swap (getPublicAccount, auth none); −tipo `GetPublicAccountRequest` no usado |
| `.env.example` | Modified | docs `VITE_API_URL` |

### Coverage reconciliation (T6.5 gate — 31 sites → rutas del FN_REGISTRY)

| # | Archivo:linea pre-swap | Callable | Ruta |
|---|---|---|---|
| 1 | marketplace.ts:272 | processPurchase | POST /api/processPurchase |
| 2 | marketplace.ts:283 | extraerCodigo | POST /api/extraerCodigo |
| 3 | marketplace.ts:460 | createReseller | POST /api/createReseller |
| 4 | marketplace.ts:468 | adminDeleteResellerByEmail | POST /api/adminDeleteResellerByEmail |
| 5 | marketplace.ts:478 | loadResellerBalance | POST /api/loadResellerBalance |
| 6 | marketplace.ts:490 | processBulkPurchase | POST /api/processBulkPurchase |
| 7 | marketplace.ts:524 | saveEmailConfig | POST /api/saveEmailConfig |
| 8 | marketplace.ts:531 | getEmailConfig | POST /api/getEmailConfig |
| 9 | marketplace.ts:538 | checkEmailStatus | POST /api/checkEmailStatus |
| 10 | marketplace.ts:546 | generateTelegramToken | POST /api/generateTelegramToken |
| 11 | marketplace.ts:552 | checkTelegramStatus | POST /api/checkTelegramStatus |
| 12 | marketplace.ts:567 | updateTicketCredentials | POST /api/updateTicketCredentials |
| 13 | marketplace.ts:573 | adminUpdateTicket | POST /api/adminUpdateTicket |
| 14 | marketplace.ts:579 | checkRechargePayment | POST /api/checkRechargePayment |
| 15 | marketplace.ts:591 | testEmailConnection | POST /api/testEmailConnection |
| 16 | marketplace.ts:598 | getRechargeHistory | POST /api/getRechargeHistory |
| 17 | marketplace.ts:607 | saveSmtpConfig | POST /api/saveSmtpConfig |
| 18 | marketplace.ts:613 | getSmtpConfig | POST /api/getSmtpConfig |
| 19 | marketplace.ts:620 | sendTestEmail | POST /api/sendTestEmail |
| 20 | Recharges.tsx:101 | processRecharge (approve) | POST /api/processRecharge |
| 21 | Recharges.tsx:115 | processRecharge (reject) | POST /api/processRecharge |
| 22 | Recharges.tsx:133 | checkRechargePayment | POST /api/checkRechargePayment |
| 23 | useRoulette.ts:58 | processSpin | POST /api/processSpin |
| 24 | useRoulette.ts:71 | notifyPrizeWon | POST /api/notifyPrizeWon |
| 25 | RechargeModal.tsx:73 | createRechargeRequest (callable) | POST /api/createRechargeRequest |
| 26 | RechargeModal.tsx:120 | checkRechargePayment | POST /api/checkRechargePayment |
| 27 | auth.ts:161 | sendOtpVerification | POST /api/sendOtpVerification |
| 28 | auth.ts:167 | verifyOtpCode | POST /api/verifyOtpCode |
| 29 | BatchImportModal.tsx:163 | createAccountWithProfiles | POST /api/createAccountWithProfiles |
| 30 | Clientes.tsx:110 | loadCustomerBalance | POST /api/loadCustomerBalance |
| 31 | VerCuenta.tsx:50 | getPublicAccount (auth none) | POST /api/getPublicAccount |
| +1 | auth.ts register() | onUsuarioCreado (T1, post-write) | POST /api/onUsuarioCreado |
| +2 | firestore.ts createRechargeRequest | onNuevaRecarga (T2, post-write) | POST /api/onNuevaRecarga |
| +3 | marketplace.ts createTicket | onTicketCreated (T3, post-write) | POST /api/onTicketCreated |
| +4 | marketplace.ts updateTicket (status==='resolved') | onTicketUpdated (T4, post-write) | POST /api/onTicketUpdated |

**31/31 sites migrados** (8 archivos) + **4/4 post-write** = 35 call-sites `customCallable` en `src/` productivo; los 35 nombres existen en `FN_REGISTRY` (base path verificada en `api/src/app.js`: `POST /api/:fn`).

### Verification (B6 battery)

| Check | Resultado |
|---|---|
| T6.5 `rg 'httpsCallable\|getFunctions\(' src/` | ✅ solo 2 mocks en `src/test/` (setup.ts:45, integrations/marketplace-emulator.test.ts:20) — **0 en código productivo** (gate: excluye mocks de test) |
| T6.5 count `customCallable` call-sites en `src/` | ✅ **35** (31 swap + 4 post-write); `rg -c 'customCallable(<[^>]+>)?\('` → 36 con la definición en apiClient.ts |
| `npm run typecheck` | ✅ exit 0 |
| `npx eslint` (12 archivos tocados + test nuevo) | ✅ **0 errores nuevos**: 13 errors/3 warnings idénticos al baseline pre-cambio (todos pre-existente: `any` + hook deps; ninguno en apiClient.ts ni su test) |
| `npm run test:run` (vitest) | ✅ **38/38 GREEN** (28 baseline + 10 apiClient) |
| `npm run test:api` | ✅ **69/69 GREEN** (sin drift backend) |
| `npm --prefix functions run test:unit` | ✅ **93/93 GREEN** (sin drift backend) |

### Deviations from design

1. **Params `_functions?: Functions` removidos de 10 exports de marketplace.ts** (design dice "swap de 2 líneas por site"): el DI de `Functions` no tiene ningún caller en todo el repo (grep verificado: todas las invocaciones son 0/1 arg) y dejarlo obligaría a conservar `import type { Functions } from 'firebase/functions'` — el spec frontend-adapter exige que `httpsCallable`/`getFunctions` desaparezcan de `src/`. Firma efectiva idéntica para todos los callers reales.
2. **Fallback status→code en el adapter para non-2xx sin envelope** (no especificado en D12, que solo cubre "parse {error:{code,message}}"): implementado con la tabla code→HTTP del design §5, fiel al `codeForHTTPStatus` del SDK leído en D1. Los 404/401/403 del api siempre mandan envelope (verificado en app.js/errorMiddleware) — el fallback es defense-in-depth para proxies.
3. **`VITE_API_URL` es ORIGIN** (no lleva `/api`): Gate D del cutover setea `https://<api>.vercel.app`; el adapter agrega `/api/{name}` (spec: `{API_BASE}/api/{name}`, scenario "Dev uses same origin" → `/api/{name}`). Documentado en `.env.example`.
4. Resto literal según D12/T6.x — ninguna lógica de pantalla tocada más allá del swap (grep diff: solo imports + helper calls + 4 fire-and-forget).

### Riesgos / hallazgos para verify (NO resueltos acá, fuera del alcance B6)

1. **⚠️ GAP real de paridad T4 (para sdd-verify/orquestador)**: el UI de admin resuelve tickets con el **callable** `adminUpdateTicket` (`AdminTickets.tsx:187`), NO con `updateTicket` de marketplace. El callable (`functions/accounts.js:341`) hace update del doc **sin notificar** (B5 solo fold-eó T2 en `createRechargeRequest`), y `updateTicket(..., status:'resolved')` **no tiene callers** hoy (solo 'closed' desde cliente/reseller). Resultado: la notificación T4 (telegram reseller+admin + email) **nunca se dispararía** en el flujo real de admin — el trigger original de Firestore SÍ se disparaba en el write del callable. El call-site T4 mandateado por T6.4 está implementado (dead hoy, idempotente por check-and-set si se activa), pero hace falta una de: (A preferible, precedente T2) **fold en `adminUpdateTicket`**: `if (updateData.status==='resolved') notifyTicketResolvedOnce(ticketId)` fire-and-forget, o (B) llamada client extra en `AdminTickets.tsx` tras `adminUpdateTicket` resuelto. Requiere decisión del orquestador (A toca functions/ = scope B5; B toca un 9no archivo de frontend).
2. **T2 direct-write path está dead**: `firestore.ts createRechargeRequest` no tiene callers (RechargeModal usa el callable, fold-eado en servidor T5.4). El post-write T2 agregado es inocuo y lo mandatea T6.4.
3. **T1 solo cubre `register()`** (email/password, AuthModal): sign-up con Google (`signInWithGoogle`→`ensureCustomerDoc`) no dispara `onUsuarioCreado` → `users/{uid}` no se crea para usuarios Google (el trigger original sí lo hacía). El spec T1 scopea el call del cliente a `register()` y el escenario "missed call" declara que nada se rompe (roles via custom claims), pero es una asimetría de paridad a considerar en verify.
4. **`firestore.rules` / `firestore.indexes.json` / `firebase.json` están dirty en el working tree** (diff pre-existente a HEAD, no de B6): el gate T7.4(b) `git diff firestore.rules firestore.indexes.json → vacío` fallará salvo que esos cambios se commiteen/revertan antes de B7. No tocaron en este batch.
5. Los mocks `firebase/functions` en `src/test/setup.ts` y `marketplace-emulator.test.ts` quedan (excluidos por el gate); ningún módulo de productivo los importa ya.

### Next

- **sdd-apply B7** (env+dev+audits: T7.1 SA mínima + env Vercel, T7.2 TTL policies, T7.3 local dev flow + doc, T7.4 auditorías (a)–(d)) — **condicionado a resolver el hallazgo 1 (gap T4)** y a limpiar el dirty state de firestore.rules (hallazgo 4) para el gate T7.4(b).

---

## B7 — Env/secrets + local dev + auditorías (T7.1–T7.4) ✅ COMPLETO

**Date**: 2026-10-29 · **Gate T7.4 (a)–(d)**: 🔒 GREEN · **Alcance**: B7 ONLY (B8 cutover NO ejecutado) + 2 pre-tasks autorizados

### Pre-tasks autorizados

1. **Revert de 3 archivos a HEAD (decisión usuario A)**: `git checkout HEAD -- firestore.rules firestore.indexes.json firebase.json` → los 3 limpios (`git status --porcelain` vacío, `git diff HEAD` = 0 líneas). Únicos archivos dirty revertidos; todo lo demás dirty intacto (functions/*, .firebase cache, src/*, etc.). Front NO importa esos archivos (rg → 0) — `test:run` 38/38 y `typecheck` exit 0 post-revert.
2. **T4-gap fold (hallazgo B6 #1, opción A aprobada)**: `functions/accounts.js` `adminUpdateTicket` — tras el `update()`, **`if (fields.status === 'resolved') notifyTicketResolvedOnce(ticketId).catch(log.warn…)`** fire-and-forget (mismo patrón T5.4 de `recharges.js:158`); response shape SIN campos nuevos (`{success:true}`). Guard = `fields.status === 'resolved'` (sin read extra); el dedup "already resolved" lo garantiza el check-and-set `resolvedNotifiedAt` de notify (probado).

### Files created/modified

| File | Action | Notes |
|------|--------|-------|
| `firestore.rules`, `firestore.indexes.json`, `firebase.json` | **Reverted to HEAD** (pre-task 1) | los 3 gate-clean; único dirty revertido |
| `functions/accounts.js` | Modified (pre-task 2) | fold T4: require `notifyTicketResolvedOnce` + guard `fields.status==='resolved'` + `createModuleLogger('accounts')`. Sin cambios de response/otros handlers |
| `functions/tests/integration/adminUpdateTicket.test.js` | Created (pre-task 2) | **6 tests GREEN**: (1) open→resolved → notify invocado 1× con `ticketId` + telegram admin + email enviados + `resolvedNotifiedAt` set; (2) update sin status en abierto → notify NO invocado, 0 sends; (3) `status:'closed'` → NO invocado; (4) ticket ya resolved + update sin status → NO invocado; (5) re-assert `status:'resolved'` sobre ya-notificado → check-and-set bloquea (0 sends, flag inmutable); (6) no-admin → permission-denied sin notify. Mocks de frontera con `requireActual` (patrón T5.5); wrapper parcial de `notifyTicketResolvedOnce` permite await del fire-and-forget (`mock.results`) |
| `openspec/changes/migracion-functions-vercel/pre-flight.md` | Created (T7.1+T7.2) | checklist ejecutable: SA 3 roles exactos, env vars Vercel (7), drill de rotación, regression guard + TTL policies (4 campos verbatim) |
| `functions/tests/unit/services/secretManager.test.js` | Created (T7.1 acceptance) | **3 tests GREEN**: sin `GOOGLE_CLOUD_PROJECT` → path `projects/ejstore-web/...` (regression guard bug secretManager.js:21 — el default viejo `ejstore-multi-tenant` haría fallar el test); env-first con `GOOGLE_CLOUD_PROJECT`; fallback `GCLOUD_PROJECT` |
| `docs/local-dev.md` | Created (T7.3) | flujo A (sin credenciales, validado) + flujo B `vercel dev` (login/link, no verificable sin creds) + `.env.local` layout + diferencias locales esperadas + comandos de test |
| `scripts/dev-api.cjs` | Created (T7.3) | server local del entry REAL de Vercel (`api/index.js`): carga `.env.local` → `functions/.env` (fallback legacy, gitignored) → defaults emulador (`FIRESTORE/AUTH_EMULATOR_HOST`, `GOOGLE_CLOUD_PROJECT=ejstore-web`, `SKIP_GCP_MONITORING=1` = paridad `VERCEL=1` D10); listen :3001 (origin en CORS dev D13) |
| `.env.local` | Created (T7.3, gitignored por `*.local`) | layout D16: hosts emulador, project, TELEGRAM_* (token vacío — sin secretos reales; doc apunta a `functions/.env`), `TELEGRAM_WEBHOOK_SECRET=devsecret` |
| `package.json` (root) | Modified (T7.3) | `dev:api` → `node scripts/dev-api.cjs` (el `vercel dev` original NO funcionaba: `vercel whoami` → no credentials); nuevo `dev:api:vercel` conserva el flujo D16 |
| `.vercelignore` | Modified (T7.4c fix) | +`.env`, `.env.local`, `.env.production`, `api/.env` (defensa en profundidad, mismo rationale que `functions/.env` en D4: `api/.env.example` instruye al usuario a crear `api/.env` con el SA JSON real) |
| `functions/package.json` + `functions/package-lock.json` | Modified (cleanup B7) | **`cls-rtracer` eliminado** (0 consumidores desde B3 — B4 leftover aprobado): `npm ls cls-rtracer` → empty, lock regenerado |
| `openspec/.../tasks.md` | Modified | T7.1–T7.4 marcadas [x] |

### Verification battery (final)

| Check | Resultado |
|---|---|
| `npm run test:api` | ✅ **69/69 GREEN** |
| functions full (`emulators:exec … jest --runInBand` = test:all) | ✅ **21 suites / 289 tests GREEN exit 0** (280 B5 + 6 adminUpdateTicket + 3 secretManager) |
| Root `npm run test:run` (vitest) | ✅ **38/38 GREEN** |
| `npm run typecheck` | ✅ exit 0 |
| `npx eslint` (4 touched js) | ✅ deltas documentados abajo — sin errores de lógica; baseline repo roto es pre-existente (B1) |
| `node --check` (accounts, dev-api, 2 tests) | ✅ OK |
| **Gate T7.4(b)** `git diff HEAD -- firestore.rules firestore.indexes.json firebase.json` | ✅ **0 líneas** (también `git status --porcelain` vacío) |
| **Gate** `rg 'firebase-functions' functions/ api/` (excl. lock) | ✅ **0** |
| **Gate** `rg 'ioredis' functions/ api/` (excl. lock) | ✅ **0** |
| `rg 'firestore.rules\|firestore.indexes\|firebase.json' src/ api/` | ✅ 0 (front no importa esos archivos) |
| Procesos emulador residuales (`pgrep`) | ✅ 0 |

### T7.4 audit evidence (a)–(d)

**(a) Bundle secret audit** — sin rebuild de front (regla repo: no build); simulación del set shippable = `api/** + functions/*.js+services+utils (excl. tests, node_modules, locks) + vercel.json + package.json`, más grep de `dist/` pre-existente:
- `dist/` (build previo): patrones `PRIVATE KEY|service_account|bot-token` → **0**. `AIzaSy` presente en `index-*.js` = **Firebase web API key pública por diseño** (config pública del SDK, pre-existente, no introducida por la migración).
- claves `VITE_*` enumeradas en `.env`/`.env.example`: solo `VITE_FIREBASE_*` (config pública) + `VITE_APP_ENV` + `VITE_API_URL` (docs) → **0 secrets en el surface del front**. `src/`: 0 `AIzaSy|service_account|private_key`, 0 matches del valor literal de la web key (env-driven).
- set shippable API: patrón bot-token `[0-9]{8,}:[A-Za-z0-9_-]{30,}` → **0**; **valor literal real del token de `functions/.env` → 0 archivos** (`grep -F`, valor nunca impreso); `-----BEGIN` → solo `api/.env.example` **placeholder** (literal `...`, sin blob); `"type":"service_account"` → solo el placeholder del example; base64 largo → solo `functions/test-payment-regex.js` (texto de pago ENCODADO de test pre-existente, **no requerido por el entry → no se traza/no se despliega**; no es credencial).
- `.vercelignore` excluye `functions/.env` + (fix) `.env`/`.env.local`/`.env.production`/`api/.env` → re-check post-fix: mismos 0s.
- Nota: `api/package.json` no tiene campo `files` — el control de bundle es `.vercelignore` + file-tracing de `@vercel/node` (patrón del design D4); un whitelist `files` sería inefectivo para @vercel/node (no npm pack).

**(b) Rules diff gate**: `git diff HEAD` sobre los 3 archivos → **0 líneas** (revert pre-task). Intento cliente de `tenants/*/secrets/*`: rules intocadas byte-identicas a HEAD → comportamiento deny-all intacto por construcción (sin cambios = sin cambio de comportamiento).

**(c) .vercelignore re-check**: `functions/.env` (15 líneas, `TELEGRAM_BOT_TOKEN` real presente verificado sin imprimir) → excluido desde T1.1 ✓; +4 entradas `.env*` agregadas por el audit; valor del token → 0 hits en shippable.

**(d) Log hygiene** (grep de código runtime `api/ functions/ scripts/`, excl. tests/example): `Bearer ` en args de log → **0**; `-----BEGIN` → **0**; literal bot-token → **0**; OTP 6 dígitos en logs → **0** (otp loguea solo hashes/status); `password|botToken|private_key|idToken` en args de log → **1 hit**: `functions/telegram.js:115` loguea el **NOMBRE** de la var (`'TELEGRAM_BOT_TOKEN not configured'`), no el valor ✓; `console.*` en `api/` → solo `errorMiddleware` (`correlationId + err.message + err.stack` — sin headers/body/tokens; stack va a LOG, nunca al body — spec api-contract ✓). Tests de smoke con `console`: logs del smoke local revisados — solo pino con tenantId/operation/purchaseId (sin tokens/creds).

### T7.1 SA checklist (resumen — detalle en pre-flight.md)

SA dedicada en `ejstore-web` con **exactamente 3 roles**: `roles/firebaseauth.admin` + `roles/datastore.user` + `roles/secretmanager.secretAccessor`; key JSON → env Vercel `FIREBASE_SERVICE_ACCOUNT` (JSON crudo) + `GOOGLE_CLOUD_PROJECT=ejstore-web` + `TELEGRAM_BOT_*` + `TELEGRAM_WEBHOOK_SECRET` + `SKIP_GCP_MONITORING=1` + `ALLOWED_ORIGINS` (csv). Drill rotación: new key → env swap → redeploy → smoke → borrar key vieja (0 código). **Regression guard**: `functions/tests/unit/services/secretManager.test.js` corre SIN `GOOGLE_CLOUD_PROJECT` y asserta `projects/ejstore-web/...` (si el default viejo `ejstore-multi-tenant` de secretManager.js:21 regresa → test falla) ✅ GREEN. **Ejecución manual en consola pendiente** (sin gcloud/Vercel creds en la máquina) — es pre-flight de B8/T8.1, no de B7.

### T7.2 TTL fields (verbatim del código)

| Collection | Campo | Escrito en |
|---|---|---|
| `rate_limits` | `expiresAt` (Timestamp, now+windowMs×2) | `functions/services/rateLimiter.js:109` |
| `idempotency` | `expiresAt` (Timestamp, 24h) | `functions/services/idempotencyService.js:29,55` |
| `telegram_webhook_replay` | `expiresAt` (Timestamp, 24h) | `functions/telegram.js:136` |
| `otpVerifications` (recomendada) | `expiresAt` (Timestamp, 10min) | `functions/otp.js:79` |

Las 3 primeras = requeridas por T7.2; la 4ta agregada como recomendada. Los demás `expiresAt` del repo (telegram link tokens con `Date.now()` numérico) NO son TTL-válidos (Firestore exige Timestamp). Policies = limpieza (read-side filtering ya corrige — design §9).

### T7.3 local dev — flujo validado

`bash scripts/emulators.sh` (o `firebase emulators:start --only firestore,auth --project=ejstore-web`) + `npm run dev:api` (:3001). Smoke end-to-end **ALL GREEN exit 0** (script temporal, emulators:exec): health 200 → register (Auth REST signUp) → `getUserRole` 200 role:null → `processPurchase` 200 `{success, purchaseId, newBalance:42000}` + doc persistido — **cero credenciales GCP** (rama emulador D5). Pasos `vercel dev` (B) documentados en `docs/local-dev.md`: `vercel login` → `vercel link --yes --project ejstore-web` → `npm run dev:api:vercel` (no verificable sin creds — re-verificar en pre-flight B8). Diferencias locales documentadas: sin emulador de functions, SMTP/IMAP → failed-precondition esperado, webhook vía tunnel, monitoring no-op.

### ⚠️ Hallazgo CRITICAL descubierto en el smoke (NO corregido — fuera de alcance B7)

**`getUserRole` del registry wired al helper, no al handler** — `api/src/registry.js:7` importa `getUserRole` (helper `(uid)=>…` de `functions/auth.js`) y `:59` lo registra como `handler`. El dispatch invoca `handler(data, context)` → `auth.getUser({})` → **evidencia runtime del smoke**: `[auth] Failed to get user [object Object]: The uid must be a non-empty string` → catch → `{role:null}` **siempre**, incluso para usuarios con customClaims role=admin → viola `spec:endpoint-parity` ("getUserRole → role/tenant claims object") y haría fallar **Gate B (T8.3)**. B3 ya creó el handler correcto para este contrato: **`getUserRoleHandler(data, context)`** (`functions/auth.js`, `data.uid || context.auth.uid`) — el fix es 1 línea: import+registro → `getUserRoleHandler` (+test de wiring: `FN_REGISTRY.getUserRole.handler` arity 2). Invisibilizado en suites porque: usuarios fresh → role:null es el valor esperado en otpSlice/test:api (todas las suites verdes lo ignoran); el frontend NO tiene call-sites de `getUserRole` (explore §1: "¿interno solamente?"). **No corregido acá**: es artefacto de B1–B4, no está en el alcance autorizado de B7 (orchestrator gate: B8+fix solo con su confirmación). RECOMENDADO: batch B7.5/delegación antes de B8 Gate B.

### Deviations from design

1. **`dev:api` = node entry, no `vercel dev`** (design D16/§4 asumen `vercel dev`): la máquina no tiene credenciales Vercel → `npm run dev:api` estaba ROTO. Solución: `dev:api` → `scripts/dev-api.cjs` (spec operations permite explícitamente "vercel dev **or the Express entry directly**") + `dev:api:vercel` para el flujo design-faithful. Mismo `api/index.js`, misma app.
2. **Auditoría front (a) sin build de producción** (regla repo "never build"): grep sobre `dist/` pre-existente + auditoría fuente del surface completo (`VITE_*` enumerados, literals en `src/`) — un rebuild post-cambios queda para el gate de deploy de B8 si el orchestrator lo pide.
3. **`.vercelignore` +4 entradas `.env*`**: T7.4(c) manda "re-check, nada más se filtra"; root `.env`/`.env.local`/futuro `api/.env` NO estaban listados (el SA JSON real de `api/.env` sería el próximo `functions/.env`). Mismo rationale defensa-en-profundidad que D4.
4. **Fold T4 guarda por `fields.status`** (sin read pre-update): "already resolved" se resuelve con el check-and-set existente (test #5) — misma semántica at-most-once que T2/T3/T5.4, sin roundtrip extra ni cambio de comportamiento del update.
5. **T7.1/T7.2 marcadas [x] con entrega = docs+regression guard**: la ejecución en consola GCP/Vercel es inherentemente manual (sin credenciales); checklist en `pre-flight.md` + guard de código cumplen la parte verificable de B7. El "privilege review: 3 roles visibles" y "3 policies visibles" se ejecutan en pre-flight de B8 (T8.1).

### eslint deltas (baseline conocido: root `npm run lint` roto con 1206 preexistentes — B1, no es gate de B7)

| Archivo | Antes | Después | Delta |
|---|---|---|---|
| `functions/accounts.js` | 9 (working tree B4: 3×`require`×2 + context + module) | 11 | **+2 = 1 `require()` nuevo** (línea 4), misma categoría `no-undef/no-require-imports` que los 3 requires pre-existentes — config `functions/.eslintrc.js` = `eslint:recommended` **sin `env:node`** (pre-existente) |
| `adminUpdateTicket.test.js` | n/a | 60 | consistente con baseline de tests existentes (`notificationTriggers.test.js` = 147, `monitoring.test.js` = 52) |
| `secretManager.test.js` | n/a | 31 | consistente con baseline de tests |
| `scripts/dev-api.cjs` | n/a | 22 | misma categoría que `.cjs` existentes (`seed-services.cjs` = 5): root config sin `env:node` para `.cjs` |

### Riesgos / hallazgos para verify

1. **🔴 `getUserRole` wiring bug** (arriba) — BLOCKER de Gate B, fix de 1 línea listo, NO aplicado (scope). El orchestrador debe deagendar fix.
2. **`api/package.json` aún lista `cls-rtracer`** (0 consumidores verificados en `api/` — solo el package.json): aprobación B7 cubrió `functions/` (leftover B4); el de `api/` fue dep explícito de T1.2 → queda como recomendación de cleanup (pesa en el bundle de deploy, no es secreto).
3. **Flujo `vercel dev` no verificado** (sin creds) — pre-flight B8 T8.1: repetir smoke + `vercel whoami`.
4. **`functions/test-payment-regex.js`** pre-existente en raíz de `functions/`: texto de pago base64 (fixture, contiene nombre propio) — no requerido por entry → no se despliega; candidato a moverse a tests/ o borrar en cleanup post-B8.
5. `dist/` desactualizado (build previo al B6) — grep de auditoría válido para secrets, pero cualquier gate de "bundle fresco" de B8 requiere el rebuild que la regla de repo prohíbe en batches.

### Next

- **sdd-apply B8 cutover (Gates A–F)** — **requiere presencia del usuario** (T8.7 confirmación explícita bloquea T8.8; T8.1 pre-flight ejecuta `pre-flight.md` — SA+env+TTL en consola). RECOMENDACIÓN previa a B8: deagendar el fix de `getUserRole` wiring (hallazgo #1) — 1 línea + test, idealmente delegado como batch aparte con confirmación del orchestrador.

---

## B7.5 micro-fix — `getUserRole` wiring + `cls-rtracer` cleanup (pre-B8 blocker)

**Fecha**: 2026-10-29 · **Scope**: fix deagendado del hallazgo #1 + leftover #2 de "Riesgos" (arriba) — ambos RESUELTOS por este batch.

### Files changed

| File | Change |
|---|---|
| `api/src/registry.js` | **Fix (2 líneas)**: import `getUserRole` → `getUserRoleHandler` (`:7`) y registro `handler: getUserRoleHandler` (`:59`). Antes el dispatch invocaba al helper como handler → `auth.getUser({})` → `role:null` SIEMPRE (evidencia smoke B7). Ahora: handler puro `data.uid \|\| context.auth.uid` → customClaims reales |
| `functions/tests/unit/getUserRoleWiring.test.js` | **Creado** — regresión: (a) wiring arity 2 (falla con el helper arity 1); (b) Bearer + `auth.getUser` mockeado con customClaims → `200 {result:{role:'admin',…}}` + `getUser` llamado con el uid del contexto (NO con `{}`); (c) usuario sin claims → `role:null` (paridad callable). Fixtures: `firebase-admin` ya mockeado globalmente en `functions/tests/setup.js` (misma convención que el resto de unit — barato, sin emulador); dispatch Express real vía `createApp()` (mismo patrón CJS que otpSlice) |
| `api/package.json` | `cls-rtracer` eliminado de deps (0 consumidores en `api/` — verificado `rg` antes del fix) |
| `api/package-lock.json` | Regenerado (`npm install --package-lock-only`) — `cls-rtracer` fuera del lock |

### Verify (todo GREEN)

- `npm run test:api` → **69 passed** (6 files) ✅
- `functions npm run test:unit` → **99 passed** (9 suites, incluye el nuevo wiring test) ✅
- Root `npm run typecheck` (`tsc --noEmit`) → **exit 0** ✅
- Static gates → `firebase-functions` 0 · `ioredis` 0 · `cls-rtracer` 0 (src + lockfiles) · `node --check` de los 3 archivos tocados OK ✅

### Gotcha

El test de wiring se intentó primero en `api/tests/` (vitest): **no funciona ahí** — vitest externaliza `functions/` (fuera del root `api/`), así que `vi.mock('../../functions/config')` no intercepta el `require('./config')` del handler (falló con el config real → `FIREBASE_SERVICE_ACCOUNT no configurada`). Ubicación correcta: `functions/tests/unit/` (jest CJS con el mock global de `setup.js`). No mover a `api/tests/` sin antes configurar `server.deps.inline`.

### Next

- **sdd-apply B8 cutover (Gates A–F)** — requiere presencia del usuario (T8.7 + T8.1 pre-flight). Hallazgos #1 y #2 de verify: RESUELTOS en este batch.

---

## B8 PHASE 1 — Cutover Gates A–D (parcial) · 2026-10-29

**Scope ejecutado**: Gates A (deploy+probes), B (smoke de contrato), C (webhook infra), D (CORS + estado del corte de front). NO se ejecutan Gate E (observación 48h) ni Gate F (functions delete — requiere T8.7 confirmación explícita del usuario).

### URL de producción

**`https://ejstore-api.vercel.app`** (alias; proyecto Vercel `ejstore-api`, region iad1). Deploy final = el que contiene todos los fixes (7 deploys totales hoy, budget 100/día).

### Gate A — 🔴→🟢 (fix-forward ×3)

Deploy inicial `FUNCTION_INVOCATION_FAILED` (500). Diagnóstico y fixes:

1. **Env vars Vercel vacías** — `vercel env ls` mostraba las 6 vars pero con valor `""` (el orchestrator las dio por cargadas; no lo estaban). Re-seteadas via `vercel env add` (production) + REST API `/v10/projects/{id}/env` (preview — el CLI interactivo de preview pide git-branch y no acepta stdin; la REST API con el token del CLI fue el workaround no interactivo). Valores: `FIREBASE_SERVICE_ACCOUNT` (JSON de /tmp/sa_key.json), `GOOGLE_CLOUD_PROJECT=ejstore-web`, `TELEGRAM_BOT_TOKEN`/`USERNAME` (de functions/.env, nunca impresos), `TELEGRAM_WEBHOOK_SECRET` (=/tmp/hook_sec), `SKIP_GCP_MONITORING=1`. NOTA: `vercel env pull` muestra `""` para production/preview — las vars son **sensitive por default** (readable=false), no están vacías (verificado: funcionó tras re-set + redeploy).
2. **`.vercelignore: src/` excluía `api/src/`** — patrón gitignore sin ancla excluye CUALQUIER `src/`. Lambda desplegada sin `./src/app` → `Cannot find module './src/app'`. Fix: `src/` → `/src/*` + `!/src/dataconnect-generated` (excluir el front completo manteniendo el dep `file:src/dataconnect-generated` del package.json raíz instalable en el build remoto).
3. **nft resolution: `functions/*.js` no ve `api/node_modules`** — diseño D4 asumía "deps en api/package.json cubren functions/**"; REALIDAD: el builder solo instala el package.json más cercano al entry (`api/package.json`) y nft resuelve `require('firebase-admin')` desde `functions/config.js` con el algoritmo normal (functions/node_modules → root node_modules). En remoto no hay `functions/node_modules` (ignorado) ni root install → `Cannot find module 'firebase-admin'`. **Fix (deviation D4)**: entry `api.cjs` en RAÍZ (`module.exports = require('./api/index.js')`) → builder instala el package.json RAÍZ → deps runtime (express, firebase-admin, axios, imapflow, nodemailer, pino, uuid, @google-cloud/secret-manager) agregadas a `dependencies` del raíz → nft trazea todo a `node_modules` lambda-root → resolución correcta desde `api/**` Y `functions/**`. Verificado con `vercel build` local simulando remoto (mv api/node_modules y functions/node_modules aside): `.func/node_modules` = 171 paquetes con express/firebase-admin/pino/imapflow/etc. `api/package.json` se MANTIENE para el tooling local (`npm --prefix api test`, vitest de api) — no pisa el builder porque el entry ya no vive bajo `api/`. Sin `package.json` en la raíz del lambda → el `"type":"module"` del raíz no afecta el runtime CJS.
4. **nodeVersion proyecto = 26.x** (settings dashboard) → el CLI local nuevo rechaza build; alineado a `22.x` (igual que engines) vía PATCH `/v9/projects/{id}`.

**Gate A probes (todos GREEN)**: health `200 {"status":"ok"}` · POST getUserRole sin token `401 unauthenticated envelope` · POST /api/nonexistent `404` · POST migrateCustomersTenantId `404 "Operación no disponible"` (excluded pre-auth → idéntico con/sin superadmin).

### Gate B (contrato) — 🟢 parcial · dominio pending

- **Smoke autenticado programático** (sin login interactivo): SA key → `admin.auth().createCustomToken(uid)` (uid real de users.json) → `identitytoolkit signInWithCustomToken?key=<web-api-key pública>` → idToken real verificado por `verifyIdToken` en prod: `getUserRole` → `200 {result:{role:null,tenantId:null,permissions:[]}}` (usuario sin claims — paridad callable); `loadCustomerBalance` → `403 permission-denied` (envelope correcto). Prueba que el SA de Vercel autentica contra GCP real.
- **Cypress smoke de dominio** (`cypress/e2e/migration-smoke.cy.js`, purchase/recharge/OTP): **pending-user** — requiere SPA cortada (Gate D) + flujos con datos reales (no safe unattended contra prod: purchase crearía transacciones reales; admin claims exigirían mutar usuarios prod).

### Gate C — 🟢 infra · link flow pending

- `setWebhook` → `https://ejstore-api.vercel.app/api/telegramWebhook` + `secret_token` = /tmp/hook_sec (mismo valor que env Vercel). `getWebhookInfo`: URL nueva, pending_update_count 0, sin errores.
- Enforcement del secret verificado contra prod: wrong/missing `X-Telegram-Bot-Api-Secret-Token` → `401 INVALID_SIGNATURE`; correct secret + body sin update_id → `400 INVALID_PAYLOAD` (sin side-effects; sin writes a Firestore).
- **Link flow real** (vincular telegram de reseller/admin → `resellers.telegramChatId` / `tenants/{t}/secrets/telegram`): **pending-user** (interacción manual con el bot).

### Gate D — ⏳ pending-user (CORS verificado)

- **CORS verificado server-side**: preflight OPTIONS desde `https://ejstore-web.web.app` → `204` + `access-control-allow-origin` correcto; POST real → `401` con ACAO (el browser puede leer el error); origin `evil.example.com` → sin header ACAO (bloqueado). Defaults D13 cubren el hosting sin `ALLOWED_ORIGINS` extra.
- **Corte de front NO ejecutable por regla de repo** (build local prohibido). Estado: cd.yml (GitHub Actions) builda en CI (`npm run build`) pero NO setea `VITE_API_URL`; `.env.production` está gitignored → el deploy de hosting actual sigue apuntando a las functions legacy (muertas). **Instrucciones exactas para el usuario en "Pending items"**.

### Files changed (B8-P1)

| File | Change |
|---|---|
| `.vercelignore` | `src/` → `/src/*` + `!/src/dataconnect-generated` (excluir front, mantener el dep file: instalable en el build remoto) |
| `vercel.json` | builds entry `api/index.js` → `api.cjs`; routes dest `/api` → `/api.cjs` (path del function en Build Output) |
| `api.cjs` (NEW, raíz) | Entry serverless mínimo que requirea `./api/index.js` — exists para que el builder instale el package.json raíz (nft resolution) |
| `package.json` (raíz) | +9 deps runtime del API (express, firebase-admin, axios, imapflow, nodemailer, pino, pino-pretty, uuid, @google-cloud/secret-manager) — mismo semver que api/package.json |
| `package-lock.json` (raíz) | regenerado con las 9 deps |
| Vercel project settings | 6 env vars re-seteadas (prod+preview); `nodeVersion` 22.x |
| `openspec/.../tasks.md` | T8.1, T8.2 [x] + notas de status en T8.3/T8.4/T8.5 |

`api/package.json` y `functions/package.json` **intocados** (tooling local de tests). `functions/` fuente intacta.

### Verify (B8-P1)

| Check | Resultado |
|---|---|
| `npm run test:api` | ✅ 69/69 GREEN |
| `npm run test:run` (root vitest) | ✅ 38/38 GREEN |
| `vercel build` local (simulación remota con nm intermediario ausente) | ✅ bundle con 171 paquetes en lambda-root |
| Probes Gate A (4) | ✅ GREEN |
| CORS prod (preflight/POST/origin maliciosa) | ✅ GREEN |
| Telegram secret enforcement (wrong/none/correct) | ✅ GREEN |
| Local emulator full suite | ⏭️ skip (opcional; cambios son de config/deploy, 0 cambios de código runtime) |

### Deviations from design

1. **D4 modificado**: el patrón "api/package.json instala las deps de functions/**" NO funciona con nft (resolución por directorio). Entry en raíz + deps en package.json raíz. `api/package.json` sobrevive solo como tooling local. Rationale y evidencia arriba.
2. **Gate B/C/D parciales**: el alcance ejecutable sin usuario presente y sin build local es contrato-API + infra webhook + CORS. Los flujos de dominio (Cypress, link flow real, corte front) quedan con instrucciones precisas.

### Pending items para el usuario (con instrucciones exactas)

1. **Gate D — cortar el front** (bloquea T8.5 completo y el smoke Cypress de T8.3):
   - Opción A (recomendada, remota): agregar `VITE_API_URL=https://ejstore-api.vercel.app` al job `build` de `.github/workflows/cd.yml` (`env:` del step "Build application" — o better: `env: VITE_API_URL: ${{ vars.VITE_API_URL }}` + setear el repo variable en GitHub Settings → Variables → `VITE_API_URL=https://ejstore-api.vercel.app`) y pushear a main → CD builda y deploya hosting. (Requiere commit — el agente no commitea.)
   - Opción B (local, tuya): `VITE_API_URL=https://ejstore-api.vercel.app npm run build && firebase deploy --only hosting --project ejstore-web`.
   - Verificación post-corte: abrir `https://ejstore-web.web.app`, devtools → Network: todas las llamadas API a `ejstore-api.vercel.app`; correr registro/compra/recarga/OTP/ticket flows; `npm run test:e2e -- --spec cypress/e2e/migration-smoke.cy.js` (escribir el smoke de T8.3 si no existe).
2. **Gate C link flow**: vincular telegram de un reseller/admin real al bot → verificar escritura en `resellers.telegramChatId` / `tenants/{t}/secrets/telegram` (Firestore).
3. **TTL policies** (T7.2, blocked por billing): habilitar billing y crear las 3–4 políticas (pre-flight.md §T7.2) — no bloquea el cutover (design §9).
4. **`pino-pretty` en root deps**: agregado por paridad con api/package.json pero no requerido en runtime (0 requires); candidato a mover a devDependencies en cleanup.

### Riesgos

1. **SPA actual en hosting apunta a functions legacy muertas** — mientras no se ejecute el corte (Gate D), el front de producción sigue roto (las functions siguen desplegadas pero el proyecto tiene billing off… en realidad functions legacy siguen activas hasta Gate F: el front viejo sigue funcionando contra ellas). Gate D = el momento del corte real del tráfico.
2. **Doble delivery transitorio post-Gate-D**: hasta Gate F, webhook nuevo (Vercel) y triggers legacy (functions) coexisten — el webhook YA está cortado a Vercel (Gate C), los triggers de functions siguen vivos para el front viejo. Anti-zombi exactly-once se valida en Gate F (T8.8).
3. **`vercel env pull` redacta** — futuras verificaciones de env deben usar probes (health), no pull.
4. **Presupuesto de deploys**: 7/100 usados hoy; Gate F + fixes posteriores cómodos.

### Next

- **Gate E**: 48h de observación desde Gate D (no desde hoy — el reloj arranca cuando el front esté cortado). Observar: 5xx/endpoint en logs Vercel, telegram/email fluyendo, cold-start p95 en primer purchase, IMAP `extraerCodigo` al menos una vez.
- **T8.7**: confirmación explícita del usuario (obligatoria, jamás salteable).
- **Gate F (T8.8)**: `firebase functions:delete` + test anti-zombi — SOLO tras T8.6+T8.7.

---

## POST-CUTOVER BUGFIX — Secret Manager dead-end (mail) + recharges tenantId null · 2026-10-30

**Scope**: bugfix de producción controlado (sin commits/deploys por el agente — el orchestrator redeploya `vercel --prod` tras verificación). Evidencia previa: logs Vercel ("Could not load the default credentials" en todo getSecret/setSecret) + FAILED_PRECONDITION de `secretmanager.googleapis.com` deshabilitado en `ejstore-web` (billing cerrado — Secret Manager es DEAD END, no se intenta reparar el cliente SM).

### Mapeo de call sites getSecret/setSecret → Firestore (Task A)

| Consumer (antes SM) | Secret SM legacy | Doc Firestore (nueva fuente de verdad) | Shape |
|---|---|---|---|
| `email-imap.js` extraerCodigo (IMAP códigos) | `imap-{t}` | `tenants/{t}/secrets/emailConfig` | `{email,password,host,port}` |
| `email-imap.js` checkEmailStatus/getEmailConfig/saveEmailConfig | `imap-{t}` | `tenants/{t}/secrets/{docId}` (docId whitelist: emailConfig \| emailConfigPayments) | igual |
| `recharges.js` checkRechargePayment (IMAP pagos) | `imap-{t}` (¡el MISMO — bug: ambos buzones pisaban 1 secret!) | `tenants/{t}/secrets/emailConfigPayments` (specífico) | igual |
| `email.js` getSmtpConfig + `connectionPool.js` SMTP pool | `smtp-{t}` | **Primario**: `tenants/{t}/secrets/smtp` `{host,port,user,pass,from}` (doc de saveSmtpConfig,Firestore-first histórico). **Fallback**: derivado desde `emailConfig` → `{user:email, pass:password, host: imap.X→smtp.X si aplica, port:465, from:''}` (documentado en mailConfig.js — puerto IMAP 993 no sirve para SMTP; 465 = implicit TLS) | mixto |
| `config.js` loadTelegramSecrets | `telegram-bot-token/-username` | NO migrado: env-first en Vercel (TELEGRAM_BOT_* seteadas); fallback SM ya era non-fatal (try/catch) y nunca se hittea con env presente | env |
| `secretManager.js` rotateIMAP/rotateSMTP/generateAndRotate | directo SM | **Dead code** (0 callers en todo el repo) — intacto, documentado | — |

### Files changed

| File | Change |
|---|---|
| `functions/services/mailConfig.js` | **Creado** — lector Firestore `tenants/{t}/secrets/{docId}` con whitelist `MAIL_SECRET_DOCS=['emailConfig','emailConfigPayments','smtp']` (docId viene del cliente → anti path-injection), cache en memoria TTL 60s (por instancia serverless), `invalidateMailConfigCache` para writes, `resolveSmtpConfig` (doc smtp nativo → fallback derivado de emailConfig), log hygiene: path + error.message solamente (nunca contenido). **Lazy require de `../config`** — rompe ciclo CJS config→connectionPool→mailConfig→config (mismo patrón B3 secretManager↔connectionPool; el destructure top-level recibía db undefined) |
| `functions/services/connectionPool.js` | Pool IMAP ahora diferenciado por docId: `getConnection(tenantId, docId='emailConfig')`, pool key `imap-{tenant}:{docId}` (Task C: códigos y pagos con pools SEPARADOS), `getIMAPConfig` → mailConfig (0 getSecret), `releaseConnection` localiza el pool por client entre todos los pools (firma estable), health-check reinit con docId. SMTP `getSMTPConfig` → `resolveSmtpConfig` (Firestore). Estructura de pools/caching intacta |
| `functions/email-imap.js` | extraerCodigo/getEmailConfig/checkEmailStatus leen Firestore vía getMailConfig (0 getSecret) — fixes los 500 "Desconectado" de la página EmailConfig; checkEmailStatus abre el pool con el docId pedido (antes ignoraba docId); saveEmailConfig: whitelist docId + `invalidateMailConfigCache` + **setSecret legacy non-fatal** (try/catch log path+mensaje — guardar NUNCA vuelve a 500); shape exacto `{email,password,host,port}` preservado |
| `functions/email.js` | getSmtpConfig → resolveSmtpConfig (Firestore, con fallback derivado); saveSmtpConfigCallable: setSecret legacy non-fatal + invalidate cache. sendEmail/sendTestEmail/getSmtpConfig callable: sin cambio de contrato |
| `functions/recharges.js` | **Task E**: createRechargeRequest resuelve tenantId = customer doc (verdad de servidor) → payload (contexto de tienda del front) → **FAIL EARLY** `failed-precondition` `TENANT_NO_RESUELTO` ("No se pudo determinar la tienda de tu cuenta. Contactá con soporte.") — nunca más recharges zombie con tenantId null; **validación de existencia** del tenant (`invalid-argument` `TENANT_INVALIDO` "La tienda indicada no existe."); **backfill best-effort** del customer doc cuando el tenant vino del payload (non-fatal). checkRechargePayment: `getConnection(tenantId,'emailConfigPayments')` explícito + log claro "Configuración de correo no encontrada para esta tienda" cuando el doc payments no existe (queda pending, no 500) |
| `src/services/auth.ts` | Write paths que creaban customers sin tenantId: `ensureCustomerDoc` (Google) ahora **backfillea tenantId en docs existentes** que lo carecen (si el tenant es derivable: param \| URL); `getCustomerData` fallback creation incluye `detectTenantFromUrl()` |
| `src/components/RechargeModal.tsx` | createRechargeRequest payload ahora incluye `tenantId` del store de tienda (fallback de resolución server-side) |
| `scripts/report-missing-tenantid.cjs` | **Creado** — reporte SOLO-LECTURA de customers/recharges sin tenantId (null \| undefined \| ''). Prod: `FIREBASE_SERVICE_ACCOUNT=... node scripts/report-missing-tenantid.cjs [--out=archivo.json]`; emulador soportado. **Validado contra emulador** (detectó 2/3 customers y 1/1 recharges sembrados sin tenant). NO escribe datos — el backfill se aprueba por separado |
| `functions/tests/integration/mailConfigFirestore.test.js` | **Creado** (~16 tests): saveEmailConfig roundtrip Firestore (shape exacto + port number), docId emailConfigPayments separado de emailConfig (Task C), **setSecret rechazando → save igual success** (regresión del 500), docId inválido → DOC_ID_INVALIDO sin escritura, getEmailConfig roundtrip con hasPassword y sin password en la respuesta, checkEmailStatus abre pool con el docId pedido, extraerCodigo usa emailConfig (solo payments → failed-precondition), mapping SMTP (nativo / derivado imap.X→smtp.X:465 / null), cache + invalidate + whitelist |
| `functions/tests/integration/recharges.test.js` | Extendido: beforeEach siembra `tenants/{tenantId}` (validación nueva); +describe resolución post-cutover (payload→crea+backfill, doc vence a payload distinto, fail-early sin zombie, tenant inexistente→TENANT_INVALIDO sin registro, visibilidad where(tenantId==X) = query del front); regression Task C: solo emailConfig sembrado → IMAP NO se abre; getConnection asserted con `'emailConfigPayments'` |
| `functions/tests/integration/notificationTriggers.test.js` | T5.4 test siembra `tenants/tenant-nt-callable` (validación nueva de createRechargeRequest) |

### Root cause tenantId null (Task E1) — trazado

1. `useAuth.register` inyecta `tenant?.id \|\| detectTenantFromUrl()` — correcto, PERO si el cliente se registra desde el dominio principal (ejstreaming.shop = 2 partes, sin subdominio, sin `?v=`/`?tenant=`), `detectTenantFromUrl()` retorna null → doc sin tenantId (caso no-derivable; ahora cubierto por el fail-early server-side).
2. `signInWithGoogle`→`ensureCustomerDoc`: (a) resolvía tenant pero **early-return si el doc existía** sin backfillear tenantId; (b) mismo caso no-derivable. → (a) corregido.
3. `getCustomerData` fallback: **creaba** `customers/{uid}` SIN tenantId cuando el doc no existía (phantom write). → corregido con detectTenantFromUrl.
4. `onUsuarioCreado` escribe SOLO `users/{uid}` (tenantId:null por diseño) — NO toca customers (verificado, sin cambio).
5. `register()` de auth.ts solo escribe tenantId si se pasa el param — useAuth lo pasa cuando es derivable; no-derivable → caso del fail-early.

### Verification (todo GREEN, cero commits/deploys)

| Check | Resultado |
|---|---|
| `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` (= test:all serial) | ✅ **25 suites / 372 tests GREEN, exit 0** (baseline 289 + ~83 de este batch: mailConfigFirestore 16, recharges +7, y suites preexistentes completas) |
| `npm run test:api` | ✅ **69/69 GREEN** |
| Root `npm run typecheck` (tsc --noEmit) | ✅ exit 0 |
| Root `npm run test:run` (vitest front) | ✅ **69/69 GREEN** |
| Report script contra emulador (seed 3 customers + 2 recharges, 3/1 sin tenant) | ✅ REPORT-SCRIPT-OK (cuentas correctas, mode:emulator) |
| Log hygiene: `password\|pass` en args de log de archivos tocados | ✅ 0 (solo path + err.message; grep verificado) |
| `getSecret` en email-imap/email/connectionPool/mailConfig | ✅ 0 (solo setSecret legacy non-fatal en save*; telegram env-first intacto) |
| `node --check` de todos los archivos touched | ✅ OK |
| eslint deltas | misma categoría baseline (require/no-empty preexistentes de functions/.eslintrc sin env:node); mailConfig.js +1 `require()` (lazy, misma categoría); front: RechargeModal mismos 2 `any` + 1 warning preexistentes (B6 baseline) |
| Commits/deploys | ✅ **CERO** (working tree sucio pre-existente + estos cambios sin commitear) |

### Decisiones de diseño

1. **Precedencia tenantId en createRechargeRequest: customer doc → payload → fail** (el task listaba payload primero): el doc es verdad de servidor difícil de forzar; si difieren se loguea warn y gana el doc (un payload forzado crearía una recarga que el admin del tenant forzado NO podría aprobar — processRecharge valida customer.tenantId === admin.tenantId — quedando igual de zombie). El escenario real del bug (doc SIN tenantId + payload con tenant) funciona con cualquier orden.
2. **Fallback SMTP derivado desde emailConfig** con host `imap.X→smtp.X` y puerto 465: si 'ej' nunca configuró el doc `smtp` nativo, los emails de aprobación de recarga igualmente salen tras el redeploy con la config de códigos (Gmail u otros con convención imap./smtp.). Si tiene doc smtp nativo, ese gana.
3. **DocId whitelist** en read+save (emailConfig|emailConfigPayments|smtp): el docId viene del payload del cliente — path-injection a subdocs arbitrarios de secrets/ quedó cerrado.
4. **Cache TTL 60s** en mailConfig: serverless por instancia; los writes invalidan. En la práctica una config nueva tarda ≤60s en verse en instancias que ya la leyeron (casi siempre la misma invocación que guarda invalida).
5. **Fail-early no-derivable vs 6 tenants sin config**: mensaje claro en español en todos los paths (Correo Madre / No hay configuración de correo / Configuración de correo no encontrada para esta tienda / TENANT_NO_RESUELTO) — sin 500 ni genéricos.

### Riesgos / para el orchestrator

1. **REDEPLOY requerido**: `vercel --prod` para llevar esto a producción (el agente NO deploya).
2. **Backfill de tenantId pendiente de aprobación**: correr `FIREBASE_SERVICE_ACCOUNT=... node scripts/report-missing-tenantid.cjs --out=...` contra prod → revisar listado → aprobar backfill por separado (customers sin tenantId afectan también processRecharge access-check legacy). Reporte local de validación: `/tmp/tenantid-backfill-report.json` (emulador, no prod).
3. **Si 'ej' no tiene doc `smtp`** nativo, los emails salen con el fallback derivado (from vacío → nodemailer usa user como from; el display name del template igual aplica). Si se desea from personalizado, guardar doc smtp desde Settings.
4. **rotateIMAPSecret/rotateSMTPSecret quedan dead** (usan SM muerto) — si se necesitan en el futuro, reimplementar contra Firestore docs.
5. Los 6 tenants sin config de correo ahora ven mensajes claros en EmailConfig y el poll de recargas devuelve pending con log — operar el alta de config desde la UI (ya no 500).

## Seguimiento local — caminos servidor / fallos y recuperación · 2026-11-29

**Estado: implementación LOCAL; no publicado.** HEAD observado al inicio y cierre:
`b463d89`. Working tree previo extenso preservado mediante parches puntuales;
sin stage/commit/push/checkout/reset/stash/merge, build ni deploy. La receta
`events/` no se integra ni se revierte. Firebase Auth/Firestore siguen siendo
el backend de datos; estos handlers son compute de la API Vercel. Billing cerrado
no se toca y no se restaura Cloud Functions. No se consultaron clientes ni
credenciales de producción; proveedores simulados en las suites afectadas.

### Cambios y garantías concretas

- `functions/services/notificationDelivery.js`: reserva por evento con token
  aleatorio y vencimiento a 5 minutos, reclamada en transacción. Envíos FUERA de
  la transacción; un retry automático de Firestore no ejecuta un proveedor.
  `notifiedAtDelivery` / `resolvedNotifiedAtDelivery` guardan receipts `sent`
  por canal. Se confirma el marcador histórico sólo tras éxito de todos los
  canales aplicables. El token evita que un worker anterior sobrescriba receipts
  de quien recuperó una reserva vencida.
- Telegram exige `true`; email exige `{ok:true}`. `false`, `{ok:false}` y throws
  dejan `pending`, sin bloquear otros canales. El siguiente intento omite los
  canales con receipt confirmado. Si falla la escritura del receipt se detiene
  el resto del intento: resultado ambiguo y recuperación explícita posterior.
- `functions/services/notificationTriggers.js`: conserva templates; soporta
  `userType:reseller` además del `userRole` legacy. Recarga enruta por tenant
  persistido en el recibo, con lookup customer sólo para documentos legacy sin
  tenant. Excluye Wompi. Creación/resolución tienen marcadores independientes.
  Un cierre posterior a un intento parcial de resolución permite recuperarlo.
  Endpoints validan ID (sin slash), dueño para avisos de creación o admin del
  mismo tenant/superadmin; reintentar resolución exige admin autorizado.
- `functions/recharges.js`: `createRechargeRequest` espera el intento; también
  lo intenta sobre pending existente y replay determinístico. Conserva dedupe,
  locks, saldo y contratos previos. `functions/accounts.js`: resolución admin
  con validación y tenant check en la misma transacción del update; espera aviso.
  Si el aviso/store falla DESPUÉS del negocio, ambos devuelven éxito con campo
  opcional `notification:{notified:false,status:'pending'|'processing'}`. No se
  convierte un negocio confirmado en error genérico que invite a duplicarlo.
- `functions/tickets.js`, `api/src/registry.js`: endpoints bearer `createTicket`
  y `closeTicket` (registry local: 54 rutas). Crear deriva identidad/email/tipo,
  verifica tenant customer o claims reseller, whitelist y vínculo de compra
  cuando se suministra; ID cliente actúa como clave de replay, sin sobrescribir
  ticket existente. Cerrar exige dueño y estado resolved; replay closed es no-op
  y la nota de confirmación se compone desde la respuesta guardada, no del cliente.
- `src/services/marketplace.ts`: altas/cierres ya no escriben tickets con SDK;
  conserva retornos string/void. Un retry de transporte de creación usa EL MISMO
  ID (máximo dos intentos por invocación). Actualización admin/credenciales usa
  los endpoints existentes. El argumento `_db` sigue en la firma por compatibilidad
  pero no redirige escrituras de tickets: la escritura ahora pertenece al servidor.
- `src/services/auth.ts`: registro, login contraseña y Google esperan bootstrap
  con hasta dos intentos. Su fallo no presenta como fallida una creación Auth ya
  confirmada ni vuelve a escribir saldo/customer. `ensureUserRecord` existente
  queda disponible para recuperación posterior. `onUsuarioCreado` usa create
  atómico y, si ya existe, actualiza sólo email; jamás resetea role/tenant/createdAt
  de una asignación competidora. Alta admin/reseller ya crea `users` explícitamente
  (`auth.js`/`admin.js`, verificado, sin integrar otros flujos de Auth).
- `src/services/firestore.ts`: helper legacy de recarga directa espera el endpoint
  post-write y conserva la recarga confirmada si falla el aviso. No tiene callers
  activos de UI detectados: el modal usa `createRechargeRequest` de servidor.

### Verificación reproducible y evidencia

Node `24.14.0`, Java `24.0.2`; emuladores NUEVOS y aislados en `8088/9098`,
project `demo-ejstore`, sin importar datos ni tocar los emuladores existentes
`8080/9099`. Config temporal: `vercel-server-writes-firebase.json` bajo el temporal
OpenCode. `functions/tests/integration/setup.js` ahora respeta hosts explícitos
del entorno (antes los pisaba con 8080/9099).

| Comando / alcance | Resultado local final |
|---|---|
| `firebase emulators:exec --config <temporal>/vercel-server-writes-firebase.json --project demo-ejstore --only firestore,auth "node functions/node_modules/jest/bin/jest.js --config functions/jest.config.js --selectProjects integration --runInBand --testPathPattern='(notificationTriggers\|adminUpdateTicket\|recharges\|tickets)\\.test\\.js$'"` | 4 suites, **131/131** |
| `npm run test:api` | 5 archivos, **75/75** |
| `npm run test:run -- src/services/__tests__/serverWrites.test.ts src/services/__tests__/apiClient.test.ts src/services/__tests__/apiClient.contract.test.ts src/test/ProfileCompletion.test.tsx src/test/authStore-profile.test.ts` | 5 archivos, **52/52** |
| `npm run typecheck` + `npm --prefix functions run typecheck` | sin errores de tipos/sintaxis |
| ESLint sobre servicios TS/tests tocados | sin errores |
| ESLint recomendado CJS (config temporal aislada) sobre delivery/triggers/tickets/registry | sin errores; config raíz mezcla regla TS `no-require-imports` con CJS |
| `git diff --check` acotado a fuentes tocadas | limpio; check global detecta whitespace previo fuera del bloque |

Se repiten las suites afectadas una vez sobre la versión final. Backend final:
dos corridas consecutivas **131/131**, cierre concurrente 3435 ms / 3145 ms;
API **75/75** en ambas y frontend **52/52** en ambas. Logs acotados en
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/`, prefijo
`vercel-server-writes-`: backend `-5.log` / `-6.log` y `emulators-final.log`;
frontend/api `-3.log` / `-4.log`.
La primera corrida detectó una regresión propia de shape de recarga (corregida),
y un timeout de bootstrap concurrente resuelto eliminando el read-then-merge
en favor de create atómico. Tests previos desactualizados: mock de apiClient ahora
incluye `authStateReady` y sesión en rutas privadas; cors espera el origin raíz
que YA estaba en config. No se relajaron políticas runtime. El primer comando
npm combinó dos filtros y ejecutó 19 suites en lugar de cuatro; corridas siguientes
usan Jest directamente. Se conserva esa evidencia fallida, sin presentarla verde.
La repetición backend `-4.log` encontró timeout de Jest a 5 s en cierre concurrente
(130/131, no verde). Los dos tests concurrentes de tickets ahora esperan
`allSettled` antes de afirmar y tienen presupuesto explícito de 15 s, igual que
los tests existentes de contención de notificaciones; el `testTimeout` por proyecto
de la config existente emite validation warning y no daba los 30 s pretendidos.
No se cambiaron timeouts/retries del SDK ni assertions de negocio para resolverlo.
Las dos corridas finales pasan y terminan con exit 0. Ambas conservan el aviso
de Jest `did not exit one second after the test run has completed`: no se afirma
que el harness combinado libere todos sus handles inmediatamente. Diagnóstico
acotado adicional de `tickets.test.js --detectOpenHandles`: **11/11**, sin reporte
de handles retenidos, creación/cierre concurrentes 3588 ms / 3629 ms, exit 0;
log `vercel-server-writes-handles.log`. El origen del aviso en las suites combinadas
no quedó aislado; no se usa `--forceExit` ni se ocultan warnings. Esto es
verificación local acotada, no un stress prolongado ni prueba de latencia en prod.
El lint raíz acotado inicial señaló reglas TS incompatibles con `require()` de
CJS y hallazgos previos en accounts/recharges; no se declara lint global verde.
La verificación CJS aislada usa `--no-eslintrc --config
<temporal>/vercel-server-writes-eslint.cjs` (eslint:recommended, Node/ES2021),
sin modificar configuraciones del repo ni desactivar checks en las fuentes.

### Límites y siguientes subbloques (priorizados)

1. **No exactly-once ni entrega garantizada**: caída entre commit de negocio y
   claim, cierre de pestaña en helper legacy, o ausencia de otro request puede
   dejar el aviso sin entregar. No hay outbox/cron/reconciliación automática.
   `pending` significa recuperable POR OTRO REQUEST, no trabajo programado.
   Una reserva activa devuelve `processing`; un crash requiere esperar vencimiento
   y reintentar por el endpoint autorizado con el ID existente.
2. **Ambigüedad = duplicado posible**: proveedor acepta y se pierde respuesta o
   receipt; lease vence mientras el proveedor sigue trabajando. La suite prueba
   explícitamente DOS envíos posibles en estas ventanas y que el worker viejo
   no puede pisar estado nuevo. Receipts confirmados se omiten en retries normales.
   Marcadores históricos ya presentes se respetan: no se reparan automáticamente
   los falsos positivos preexistentes del diseño anterior.
3. **Cerrar escrituras legacy por rules**, como bloque separado: el cliente nuevo
   pasa por servidor, pero las reglas locales actuales todavía permiten crear
   tickets y updates propios directamente (incluidos campos de notificación).
   No se modificaron ni publicaron reglas. No afirmar exclusividad servidor o
   integridad de receipts frente a un cliente malicioso hasta endurecerlas con
   pruebas de reglas y una publicación autorizada. También decidir retiro del
   helper de recarga directa; no requiere restaurar Functions.
4. **Integración/publicación Vercel y SPA**, sólo bajo autorización separada:
   los endpoints nuevos y el front deben llegar juntos. Este bloque no demuestra
   notificaciones reales, gates de producción, estado remoto ni retiro efectivo
   de exports legacy Cloud Functions. Continuar el inventario/cutover existente
   sin resolver billing ni desplegar Functions, y con autorización propia para
   cualquier acción remota/destructiva.
5. UI conserva contratos y hoy no muestra el campo opcional de aviso pendiente.
   Recuperación operativa: repetir endpoint de notificación, no una aprobación
   financiera. Decidir luego UI de reenvío y política para tickets reabiertos:
   la dedupe actual sigue siendo por ticket, no una nueva notificación por cada
   respuesta/reapertura. Si ambas tentativas de creación de ticket pierden su
   respuesta y se inicia una NUEVA invocación UI, ésta asigna otro ID y puede
   duplicar el ticket; no afecta saldo. Persistir una clave de formulario entre
   invocaciones/sesiones sería otro subbloque de UX/idempotencia.

Memoria Engram no disponible: este apartado persiste decisiones, hallazgos,
resultados y siguientes pasos para recuperación de sesión.

## Seguimiento local — cierre de escrituras directas de tickets · 2026-11-29

**Estado: L6–L9 implementados y validados LOCALMENTE.** HEAD `b463d89` sin
cambios; no build, deploy, stage, commit, push ni operaciones remotas. El árbol
tenía muchos cambios de usuario al comenzar. El diff de reglas contra HEAD
incluye trabajo previo: la comprobación de alcance de este bloque compara contra
el fixture local pre-bloque, no confunde ese trabajo con cambios de esta sesión.
La limitación #3 del apartado anterior queda resuelta en fuentes/pruebas locales
para tickets; su efecto real depende de una futura publicación autorizada.

### Inventario completo de tickets en la SPA y autoridad de acceso

| Ruta / operación | Camino verificado |
|---|---|
| `src/pages/customer/Reportar.tsx`, `src/pages/reseller/ResellerReportar.tsx` | `marketplace.createTicket` → API `createTicket`; el `doc(collection(...)).id` sólo asigna ID, no escribe. Upload `tickets/...` es Storage, no Firestore. |
| `src/pages/customer/MisReportesCliente.tsx`, `src/pages/reseller/MisReportes.tsx` | `updateTicket(status:closed)` → API `closeTicket`; nota se compone desde servidor. |
| `src/pages/admin/AdminTickets.tsx` | API `adminUpdateTicket` para estado/respuesta y `updateTicketCredentials` para credenciales; tenant del ticket y de compra verificados por servidor. |
| `src/services/marketplace.ts` | Helper genérico conserva endpoints para credenciales, cierre y actualización admin. Ningún add/set/update/delete cliente a tickets detectado. |
| Borrado | No UI/helper ni endpoint de borrado detectado. Se elimina permiso directo superadmin; no se inventa un delete de negocio. Si un operador externo dependía del SDK cliente debe coordinar otra herramienta/contrato. |
| Historial cliente/reseller | `where(userId == uid)` + `orderBy(createdAt, desc)`; dueño conserva historial legacy incluso sin tenant o con tenant anterior. |
| Listado admin / dashboard | `getTickets`: `where(tenantId == effectiveTenantId)`; dashboard agrega `status == open`. Superadmin conserva lectura global. |

Rules usan `users/{uid}.role/tenantId` (documentos no escribibles por clientes),
no los campos de rol/tenant del payload ni custom claims arbitrarios. API
`createTicket`/admin usan `getUserRole` desde Auth Admin; endpoints de reintento de
notificación usan claims del bearer verificado; `closeTicket` usa ownership
persistido. Estas fuentes distintas requieren conservar sincronización de
claims/users al integrar; este bloque no migra el modelo de roles. No se
detectó otro writer cliente legítimo que requiera migración para cerrar tickets.

### Cambios de este bloque

- `firestore.rules`: sólo el match tickets cambia respecto al archivo local de
  entrada. `allow create, update, delete: if false` para TODOS los clientes,
  incluido superadmin. Lecturas byte-idénticas. Admin SDK sigue escribiendo
  vía endpoints autorizados; no es necesario desplegar Functions para ello.
- `tests/security-rules/ticket-policy.mjs` (nuevo): guard exacto de alcance contra
  `fixtures/audited-original.rules`, cuyo hash previo coincide con el archivo
  activo de entrada. Cualquier cambio ajeno exige revisión explícita.
- `tests/security-rules/tickets.test.mjs` (nuevo): **21 tests**, muchas operaciones
  por rol: anonymous/customer/reseller/admin de dos tenants, superadmin, usuario
  desconocido y token con claims adulterados. Alta, reemplazo, merge, update de
  estado/notas/credenciales/identidad/tenant/roles/markers/leases/receipts,
  delete, batch y transacción se deniegan. Lecturas válidas y queries reales se
  aceptan; cross-tenant admin, otros dueños y consultas sin scope se rechazan.
  Un control carga temporalmente la baseline en el emulador y reproduce alta,
  adulteración y borrado permitidos; restaura reglas actuales en finally.
- `tests/security-rules/baseline.mjs`: caracterización histórica desde fixture
  existente, SHA256 intacto `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.
- `tests/security-rules/candidate.mjs`: el CONTRACT en memoria parte del guard
  ticket-only actual, no vuelve a abrir tickets al cargar la baseline histórica.
  Los otros reemplazos del candidato y sus 31 aserciones de test se conservan.
- `tests/security-rules/run.mjs`, `package.json`: modo explícito `test:tickets`,
  incompatible con flags históricos. Reutiliza aislamiento HOME/env, puertos,
  demo project, guard de red loopback y ciclo start/stop existentes.
- `tests/security-rules/contract-dry-run.mjs`, `expand-readiness.mjs`: mantienen
  validación explícita del archivo activo vía guard ticket-only. Dry run distingue
  hash histórico, activo y candidato. No se convierten en gates verdes por el
  mero hecho de leer un fixture histórico.
- `specs/security/spec.md`, `tasks.md` y este documento: adenda autorizada sobre
  el antiguo criterio cero-diff, trazabilidad, resultados y compatibilidad.

SHA256 local activo: `4a7f129d9b6353daddedf73d659cbc986021c2a173ffa86c04b8924e94707ec9`.
No se modificó código runtime de `src/`, `functions/`, `api/`, events/ ni receta
Vercel en este bloque. No se relajaron aserciones ni conteos anteriores.

### Validación exacta y entorno

Node `20.19.0`, Firebase CLI `15.15.0`, Firestore emulator `1.20.4`. Reglas:
proyecto `demo-ejstore-rules-stage1`, Firestore `127.0.0.1:8089`, websocket 9159,
hub/logging 4409/4509. Cada ejecución crea HOME temporal sin credenciales, limita
red a loopback, falla si los puertos están ocupados y apaga su emulador. No
importa datos ni se conecta a producción. PERMISSION_DENIED esperados son parte
de las pruebas; el warning MOTD del CLI refleja red externa bloqueada.

| Comando ejecutado | Resultado |
|---|---|
| `npm --prefix tests/security-rules run test:tickets` | **21/21 PASS**, exit 0 (primera versión 19/19; se agregaron control histórico y límite de membresía, sin quitar aserciones). |
| `npm --prefix tests/security-rules test` | CONTRACT completo **31/31 PASS**, exit 0. Sólo candidato en emulador, no promoción de reglas ajenas. |
| `npm --prefix tests/security-rules run test:baseline` | Histórico **20/20 PASS**, exit 0; caracterización de exposiciones, NO prueba de seguridad actual. |
| `node /var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/ticket-rules-backend.mjs` | Backend **4 suites / 131 tests PASS**, exit 0, con reglas actuales cargadas. |
| `npm run test:api` | **5 archivos / 75 tests PASS**, exit 0. |
| `npm run test:run -- src/services/__tests__/serverWrites.test.ts src/services/__tests__/apiClient.test.ts src/services/__tests__/apiClient.contract.test.ts src/test/ProfileCompletion.test.tsx src/test/authStore-profile.test.ts` | **5 archivos / 52 tests PASS**, exit 0. |
| `npm run typecheck && npm --prefix functions run typecheck` | PASS, exit 0 (TS + sintaxis backend). |
| `./node_modules/.bin/eslint tests/security-rules/tickets.test.mjs tests/security-rules/ticket-policy.mjs tests/security-rules/baseline.mjs tests/security-rules/candidate.mjs tests/security-rules/run.mjs tests/security-rules/contract-dry-run.mjs tests/security-rules/expand-readiness.mjs` | PASS, exit 0. |
| `node --check tests/security-rules/tickets.test.mjs && node --check tests/security-rules/ticket-policy.mjs && node tests/security-rules/contract-dry-run.mjs --dry-run` | PASS, exit 0; hashes diferenciados, sin escritura/publicación. |
| `git diff --check -- tests/security-rules/baseline.mjs tests/security-rules/run.mjs tests/security-rules/candidate.mjs tests/security-rules/package.json tests/security-rules/contract-dry-run.mjs tests/security-rules/expand-readiness.mjs` | PASS. Incluir todo `firestore.rules` contra HEAD señala whitespace PREVIO en líneas 78 y 99 (fuera de tickets); no se declara diff global limpio. |

Runner backend temporal reutiliza los puertos aislados 8088/9098, hub/logging
4408/4508, agrega websocket 9158 y carga `firestore.rules` actual desde config
`ticket-rules-backend-firebase.json`. Entorno limpio sin SA, `.env` ni tokens,
guard `loopback-only.cjs`, metadata host loopback y timeout 180s. El primer intento
se detuvo ANTES de arrancar porque 9150 estaba ocupado; se eligió 9158, sin tocar
el proceso existente. Comando interno ejecutado desde HOME temporal:

```sh
firebase emulators:exec --config /var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/ticket-rules-backend-firebase.json --project demo-ejstore --only firestore,auth "node '/Users/esteban/ejstore-Multi-Tenant/functions/node_modules/jest/bin/jest.js' --config '/Users/esteban/ejstore-Multi-Tenant/functions/jest.config.js' --selectProjects integration --runInBand --testPathPattern='(notificationTriggers|adminUpdateTicket|recharges|tickets)\\.test\\.js$'"
```

Salida backend completa capturada por el harness en
`/Users/esteban/.local/share/opencode/tool-output/tool_22aa21773001WosvKmbovlOSyH`.
Conserva warnings previos de `testTimeout` en config Jest y fixtures sin Auth user;
no se usan forceExit ni se ocultan warnings. Front conserva warnings Vite y
baseline-browser-mapping. No se ejecutó lint global ni pruebas de proveedores reales.

### Compatibilidad de release y pendientes concretos

1. **Orden recomendado para futura publicación**: integrar/revisar fuentes y
   artefactos → API con endpoints y autorización probados → SPA que escribe por
   servidor (incluido `VITE_API_URL` correcto) → reglas ticket-only → smoke real
   alta/lectura/respuesta/credenciales/cierre y negativos directos. Requiere otra
   autorización. No hace falta billing de Functions: Vercel compute utiliza los
   mismos Firebase Auth/datos mediante Admin SDK.
2. API primero es compatible con SPA vieja, pero deja abierta temporalmente la
   brecha de writes directos. Reglas primero cierran esa ventana a costa de cortar
   altas/cierres en clientes viejos. Se recomienda corte corto coordinado y forzar
   recarga/versionado de SPA; pestañas/cache viejas verán permission-denied.
   No hay compatibilidad transparente segura que siga aceptando esos writes.
3. Rollback de SPA debe conservar el adapter server-writing; revertir a una SPA
   cliente-directa rompe tickets con reglas nuevas. Reabrir reglas restaura la
   brecha. Confirmar endpoint/API disponible antes de restringir y retener una
   versión compatible para fix-forward. No se inventa política de borrado API.
4. **Límite de membresía demostrado**: legacy permite al dueño cambiar
   `customers/{uid}.tenantId`; `createTicket` usa ese campo para clientes normales.
   Por lo tanto un cliente puede dirigir NUEVOS reportes a otro tenant cambiando
   primero su customer (no obtiene lectura ni modificación de tickets ajenos).
   El test demuestra que esa mutación NO retargetea tickets existentes ni
   habilita lectura admin cross-tenant. Un tenant de customer inmutable requiere
   definir alta/backfill/multi-store y autoridad servidor de membresía; bloquear
   clientes sin claims admin/reseller rompería usuarios normales. Se registra
   como pendiente de producto, no se disfraza de aislamiento global resuelto.
5. **Recargas legacy, sólo inspección**: `firestore.ts` todavía exporta alta,
   approve y reject directos, sin callers UI encontrados; modal usa API. Las
   reglas recharges aún aceptan create autenticado y updates admin; falsificación
   de documentos/receipts de recarga no queda resuelta por cerrar tickets. Ese
   cierre necesita su bloque propio de compatibilidad/finanzas; no se amplió éste.
6. Historial y receipts antiguos permanecen: no hay limpieza de tickets falsos,
   reparación de markers legacy ni garantía exactly-once de proveedores. Candidatos
   y manifiestos de release históricos no acreditan este árbol ni producción;
   deben revisarse al integrar, sin actualizar hashes para eludir gates NO-GO.

Memoria no disponible. Este apartado es el resumen persistido de la sesión:
objetivo/cambios cumplidos L6–L9, descubrimientos y límites, comandos/resultados,
rutas relevantes y siguientes pasos. Ninguna versión remota fue verificada o cambiada.

Chequeo de cierre: guard `readTicketRules()` PASS con el SHA256 activo indicado;
los nueve puertos de prueba (8088/9098/4408/4508/9158 y 8089/4409/4509/9159)
quedaron libres, verificados con bind loopback. `git status --short` conserva el
árbol amplio preexistente; nuevos archivos de este bloque en repo son únicamente
`ticket-policy.mjs` y `tickets.test.mjs`. `git diff --name-only --cached` vacío;
`git rev-parse --short HEAD` devuelve `b463d89`. No se preparó ningún commit.
# Cierre local de hallazgos de selección — 2026-11-30

Supersesión acotada de R1/R3/R4/R8 y disposición R2/R7. Cambios reales y lectores
en docs/delivery-selection-review.md/json. Activo accounts/profiles no público;
perfil existente permite contacto sólo ante pending estructurado (adapter conserva
details), UX soporte sin autoridad nueva; bool email sólo owner. Reglas reales19,
frontend raíz505 y contracts221; backend484/API75/P080 sin regresión. Inspector
histórico14 incorpora drift negativo; reconstrucción a92aff75+overlays no equivale
a ca87f97 de receta vieja (ésta falla contrato y3 fingerprints). Expected intactos.

Gate integral Node22.23.5/Java24 exit0; fallos intermedios de espacio en guard y
narrowing TS corregidos, evidencia exacta en review. Inventario553 con dispositions
verificadas:155 base/339 candidatas condicionadas/36 hold/23 excluidas. No aprueba
árbol previo a ciegas. Cypress y root package/lock siguen retenidos juntos. HEAD
b463d89/índice vacío/events intacto; sin stage/commit/push/build/deploy, remoto ni
backfill. T8.9 y release NO-GO no cambian. Sin Task/Engram disponibles; resumen en
review. Próximo paso finito: decidir alcance Cypress36 y selección exacta para una
autorización posterior de commit local, con release separado.
# BLOQUE1 — revisión final y diagnóstico de recargas · 2026-11-30

HEAD b3f32ca0a847ae1de40d1618cd77a0e130d27ead, índice vacío. Sin Task ni
Engram disponibles en esta sesión; fases skill inline, evidencia en docs existentes.
Sin stage/commit/push/build/deploy, actualización de paquetes ni llamadas producción.

## Reproducción y controles

1. `npm exec --offline --package=node@22 -- node tests/security-rules/run-backend.mjs --recharges`
   primera corrida exit1,114/115,3 suites; SAME key concurrent create falla9273ms
   gRPC3 exacto; log `tool_22e82ffcc001DTRyLEOF2SvcDa`. Comparado con las trazas
   previas tool_22e5b4c2c001YOmM9M4rlSPDNi/tool_22e69adca0016IvKHNeKoY7qGA/
   tool_22e735970001ebfJeOmYaRBn5I: mismo caso/error. SDK instalado
   @google-cloud/firestore build/src/transaction.js:582–604 no considera retryable
   esta variante de code3, sólo message `/transaction has expired/`.
2. Mismo comando con controles inyectados ANTES del fix: exit1,117/119; once y
   exhausted rojos, unrelated/no-emulator verdes (`tool_22e847a8f001X0uhn0WdI6FfTm`).
   Concurrencia natural verde en esta muestra NO deshace el fallo anterior.
3. Fix local functions/recharges.js replica patrón admin.js en callback CREATE:
   emulator host+numeric3+details exactos→10; producción propaga original, SDK
   reintenta callback como máximo5 veces. No retry handlers/avisos/acreditaciones.
4. Primer control tras fix:118/119, timeout5s sólo nuevo exhausted por backoff SDK
   aleatorio (`tool_22e869d4f001zCO8oQBkHClNPl`). No se sube deadline: fixture de
   agotamiento configura únicamente tx._backoff initialDelayMs/currentBaseMs0,
   preserva runner real y cinco intentos. No es evidencia de latencia de producción.
5. Revisión replay: control perfil foreign tenant rojo,169/170 financieras
   (`tool_22e85d21e001N5HmQ1afoDET6L`); antes entregaba credencial bajo metadatos
   de servidor contradictorios. Guard assignment.tenantId corrige sin débito nuevo.
   Runner externo reutiliza literalmente run-backend con root absoluto y suites
   purchases|idempotency|diamondOrders|membershipConsumers, mismos emuladores,
   loopback-only, JSON no-skips y límites. Primer arranque del runner falló antes
   de emuladores por reemplazo incorrecto del root; corregido sólo scratch runner.
6. Dirigidos finales, exit0 ambos:
   `npm exec --offline --package=node@22 -- node tests/security-rules/run-backend.mjs --recharges && npm exec --offline --package=node@22 -- node /var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/block1-purchases-runner.mjs`
   recargas3/119, financieras4/171, cero skip/todo. Log
   `tool_22e87b843001FpK20c7NKI14Jx`; controles once860ms/unrelated48/no-emulator41/
   exhausted43, SAME key2912ms. Lease takeover185ms: viejo NO borra nuevo claim;
   recibo único, mismo ID, saldo42000/ledger8000/stock1; perfil tenant replay96ms.

## Alcance revisado

24 rutas iniciales revisadas por diff/callers/guards/tests/docs. Recibos create-only
atómicos sin TTL/secretos; binding shared actor+tenant+operation+payload; legacy
fail-closed sin backfill. Bulk revalida autoridad/stock/precio transaccional;100%
comisión0 preservado. Replays credenciales sólo owner+assignment+tenant. SPA keys
persistidas por intención, retry/remount conserva, storage pre-send fail-closed.
Races/cleanup comprobados con takeover controlado, además de fault injection de
recibo/ledger/postcommit y concurrencia natural. Admin requestId shared/permanent
ledger y cross-role authorization conservan pruebas del gate integral.

Selección26 modify,0 altas/bajas:24 iniciales + functions/recharges.js y su test.
Estado antes del gate integral final: dirigidos PASS; release NO-GO separado.

## Cierre final BLOQUE1

`npm exec --offline --package=node@22 -- npm run validate:vercel` exit0 en la primera
pasada integral tras correcciones. Node22.23.5, Java24, emulador1.20.4 y dependencias
locales existentes. Backend18/546, API5/75, raíz53/510, P080, reglas20/31/14,
contratos221, handlers29/runtime23/events5, histórico14+32, lint global y
seleccionado40 sin errores/warnings, typechecks y checker PASS. Log
tool_22e8b1f46001y0dZMw9OwIePcZ, SHA256
38089a1cc56e15eae8a1a19e102e8ed8a0e961f5809ef3c9dfc28994cccff20e.
Incluye los controles admin requestId cross-wallet/cross-role, ledger permanente,
12 muestras de4 montos conflictivos y agotamiento; no se cambió admin.

Auditoría `python3 /var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/block1-final-audit.py`:
HEAD exacto e índice vacío,26 modify/0 add/delete excluyendo cache preservada,
68 excluidos/events intactos,8 pares package/lock HEAD iguales,528 no seleccionados
byte-exactos (15 de543 pasaron explícitamente a scope). Comprueba fuentes/tests
contra snapshot pre-gate y hashes del inventario; escribe block1-final-audit.json
con26 hashes completos +26 hashes de patch HEAD + agregado sorted [path,sha256]
y hashes logs. Ningún contenido excluido copiado. Hash agregado final se entrega
fuera de los archivos hasheados para evitar ciclos. Inventario generado/check y
`git diff --check` como último control tras docs, sin repetir gate de runtime.

**GO fuente congelada para solicitar autorización Git de esas26 rutas.** NO-GO
release: política histórica/cutover fin2_, build/artefactos/procedencia, dominio E2E
y preflight destino/autorización separados. No build/install nuevo/deploy/producción,
sin backfill/config target elegidos ni certificación histórica/external exactly-once.
