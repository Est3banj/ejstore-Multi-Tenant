# Revisión de selección antes de versionar — 2026-11-30

## Dictamen vigente conjunto — 2026-12-02

**GO solicitar autorización de commit LOCAL selectivo60,49 modify/11 add/0 delete**
contra `220a854c012c7f902959ec6393c4f8a8a4663320`. La lista autoritativa es
`delivery-selection-review.json:integrationClosure.exactDelta.paths`, con hashes de
bytes y patches HEAD; review/inventario omiten hashes internos para evitar ciclos.
Las selecciones Wompi21, overlay20 y routing30 siguientes quedan como unidades de
procedencia; su unión deduplicada60 es la próxima entrega. No se selecciona la lista
global histórica de `delivery-selection.json:proposedCommit` contra b463d89.

Revisión de archivos/hunks completos: routing/SEO, backend Wompi, consumidores y
copy/tests se integran sin perder overlays. Corregidos canonical transitorio de root
con subdominio (tres casos) y router legacy en fixture Product/PurchaseResult. No se
relajaron aserciones financieras/autoridad ni criterios de runners. Gate integral
final exit0: backend588/API75/P096/contratos240/frontend581 (58 archivos), reglas
20/31/14, handlers29/runtime23/events5, histórico14+32, lint global0/0, tipos,
boundary51, inventario2093/negativos y YAML PASS. Fallo intermedio contrato239/240
con causa/solución/logs registrado en closure. Gate posterior completo, no sólo rerun
filtrado, PASS. Snapshot HEAD+60 sin overlays ajenos: lint/tipos/inventario/boundary y
frontend581 PASS;381 módulos fuente iguales. Imports AST184 archivos/661 referencias,
sin dependencia excluida/cambiada fuera de selección; evidencia hash-only en scratch.

Marketing independiente:1.498 rutas explícitas excluidas por grupos con hashes en
`integrationClosure.independentMaterial`, preservadas. Harness consume source SPA,
no hay import inverso ni root script/workflow que lo requiera. No se inspeccionan
capturas ni se aprueba video/publicación. Se quita únicamente import React sin uso
del harness, preservando semántica; ese archivo continúa fuera del commit propuesto.
Sin ignores ESLint nuevos ni modificación del checker/ancla. Negativo unknown-src
ejecutado en snapshot: check y regeneración rechazan una nueva fuente bajo src.

Hotfix API en producción según el usuario, sin nueva verificación remota; copy20
publicado según custodia previa. Rutas/SEO siguen LOCALES, sin URL nueva publicada.
Release integración NO-GO separado; próximo pedido es autorización de commit60,
sin build/deploy implícitos. Evidencia completa y continuidad: encabezado de closure.

## Selección vigente Wompi sobre220a854 — 2026-12-01

Autoridad nueva: `delivery-selection-review.json:wompiIncidentFollowup.exactDelta.paths`.
**21 rutas completas (18 modify/3 add/0 delete)**. Las once iniciales no son autónomas:
se agregan RechargeConditions (prop sandbox), RechargeModal (callback de error seguro),
ProductionRechargeSupport (hunk compartido de historial/contacto) y WompiAvailabilityHttp
(recuperación por foco con cliente HTTP real), contrato reseller/runner y cuatro docs
de cierre/inventario. El contrato/runner se suman por fallo real del gate: expectativa
de reapertura obsolete y contador221→240 (197 focalizadas+43 contratos), sin relajar
asserts de token/owner/tenant, payload, cero skips/todo. Contratos dirigidos240/240 PASS.
No se selecciona el resto del copy20 publicado; se conservan sus bytes y hashes de
custodia, sin inferir que el parche de API esté publicado. Ver closure e incidente.

Revisión de source/tests contra HEAD y overlay público: consumo global, ledger y
saldo atómicos, aprobación protegida, segunda aprobación sin crédito extra, historial
del primer rechazo, autoridad original y verificación fresca del proveedor conservados.
Retomar/replay sólo consulta; clave de operación estable tras respuesta perdida;
lease/timeout nunca certifica rechazo. No hay ampliación de trust, fees ni IDs de
incidente hardcodeados en código/fixtures. gRPC3 exacto reproducido en concurrencia,
sin doble crédito: wrapper emulator-only existente ahora cubre settlement; regresiones
RED94/96 comprueban fallo previo y controles no-emulador/unrelated/exhaustion.
**Final GO source/solicitar commit selectivo21, release NO-GO**: integral Node22 exit0,
backend588/API75/P096/contratos240/frontend541; global lint0/0, tipos, negativos,
inventario589, rules20/31/14/histórico14+32 PASS. P0 dirigido96 + stress settlement20
PASS. Source HEAD+21 sin copy12 restante: typecheck/frontend534/contratos240 PASS.
No se ocultan intermedios: contrato obsolete; webhook gRPC3 corregido; fixture nueva
ID estático corregida; customerMembership gRPC3 fuera del parche, no declarado resuelto.
Log final SHA256 `c3b6389609010fede1f498403e67d29d655324807c490fa19a0bb96172a2997a`.
RED original HEAD220a854 revalidado; no se promete ausencia universal de intermitencia.

Se incorpora sólo autoridad explícita `additionalReviewedPaths`; checker y ancla,
negativos, expectativas históricas y exclusiones no se cambian. Lista global histórica
del inventario NO es la selección próxima. No stage/commit/build/deploy autorizados.
Release NO-GO; cierre finito y límites operativos detallados en closure vigente.

## Cierre conjunto vigente contra20da1f0

La selección autoritativa del próximo commit es
`delivery-selection-review.json:containmentClosure.exactDelta.paths`, NO las listas
históricas de abajo ni la propuesta global contra b463d89. Integra corrección de
importer, prueba nueva y paquete de contención sin versionar. La revisión del hermano
`updateTicketCredentials` confirmó ausencia de prueba del padre/asignación y commits
parciales: se corrige en el mismo archivo, con regresión específica de tickets.
Se preservan admin/root, reventa inline y asignación de perfil con padre compartido.

Ocho archivos recipe ya en20da1f0 se declaran como rutas revisadas del inventario
histórico, pero NO como altas del delta actual ni evidencia de build nuevo. El guard
conserva ancla966d00d/base b463d89, negativos de rutas desconocidas y tombstones.
Las nuevas rutas tienen disposición explícita; los reportes generados y TAP quedan
excluidos en disco. Manifiesto, baseline remoto compacto y compatibilidad estática
son inputs reproducibles; no acreditan metadata remota reciente ni UX live.

Ver cierre vigente en delivery-closure para resultados finales y preservación.
Sin autorización Git/build/publicación. Release NO-GO independiente.

**Dictamen final: GO solicitar commit local de21 rutas (5 modify/16 add/0 delete).**
Gate integral completo exit0: backend588, API75, frontend510, P080, reglas20/31/14,
contratos221, lint/tipos/checkers PASS; contención512 y guard/disponibilidad14 PASS.
Tickets18 comprueban parent foreign/missing/invalid, vínculo/dueño/asignación,
tenant hijo/índice, reventa bulk, single perfil, Auth revocado, retry y rollback.
El importer24 HTTP/Auth/Firestore queda integrado por el selector existente
case-insensitive `admin`; el test ticketInventoryAdmin usa el mismo selector, sin
modificar runner ni agregar pruebas fuera del gate. La ausencia de proof single
es defecto corregido, no deuda descartada para terminar antes.

Las21 rutas son4 docs, accounts.js,2 tests de integración,12 inputs de contención
y2 tests/runner de reglas. Seis reportes/TAP generados se excluyen y preservan;
cuatro se regeneran sólo como evidencia local. Los otros excluidos previos,
events/cache,8 recipefiles y manifest/locks activos se comparan por hash.
No hay inputs ejecutables nuevos con rutas de máquina; las referencias de máquina
en docs históricos se conservan como evidencia previa, no prerrequisitos nuevos.
La metadata compacta remota/compatibilidad se revisó como hashes/IDs de reglas y
assets públicos, sin datos de clientes ni tokens. No se consultó cloud.

## Revisión financiera durable sobre b3f32ca — GO técnico local / release NO-GO

Unidad nueva exacta:24 rutas modify,0 add/delete en
`delivery-selection-review.json:financialFollowup.exactDeltaPaths`. El bloque
technicalFollowup de18 rutas contra966d00d queda como historia, no selección actual.
Hashes completos/patches en el inventario; no autoriza Git ni publicación.

Runtime: idempotencyService/purchaseService/inventoryService/purchases/diamondOrders;
SPA: marketplace adapter; regresiones purchases/diamondOrders/membershipConsumers,
serverWrites/PurchaseBalanceSync/DiamondPurchaseFlow/DiamondFFVerify, P0 purchases, rules membership/public-links y su
contador explícito membership20 en manual-validation;
evidencia: closure/review.json/md/selection y design/tasks/apply-progress existentes.
No paquetes/locks/rules productivas/events modificados por este bloque.

Contratos rastreados: Product y CatalogoMayorista omitían clave en suscripciones/bulk;
diamantes sí la enviaba, pero compartía cache no ligada a actor. Los tres adapters
persisten fin2_ por intención/uid/tenant/payload. HTTP rechaza ausencia y legacy
no demostrable; conflicto exacto usa already-exists/IDEMPOTENCY_CONFLICT, HTTP409.
Recibos permanentes no incorporan credenciales/PINs ni vencimiento. Bulk conserva
fórmulas de precio y wallet reseller, toma comisión fresca server-side y revalida
autoridad/tenant/activo/stock transaccionales. Las cargas admin no cambian.

Evidencia FINAL Node22: integral `npm exec --offline --package=node@22 -- npm run validate:vercel`
exit0; backend18/540, API75, raíz53/510, P080, reglas20/31/14, contratos221,
handlers29/runtime23/events5, histórico14+32, lint0/typechecks/checkers PASS.
Log tool_22e76f6dd001o46t5k9n0IzUZ9 SHA256
62dffb01cf66c157e79bf8a7aeaee0523bee0d724768df38a3896f49e2281a82.
No instalación limpia nueva, snapshot/build ni test remoto: fuente working tree.

Preservación68 PASS;543 previas no seleccionadas =13 ampliadas explícitamente+
530 intactas, además7 rutas del bloque previo sin cambios. Events/8 pares locks
intactos, índice0, HEAD b3f32ca preservado. Inventario original mantiene base b463d89;
no se rebasan hashes frozen ni se confunde la propuesta global con este delta24.
Auditoría temporal financial-durable-audit.json hashea los24 bytes exactos, incluidos
JSON/inventario sin introducir ciclos internos. Diff --check PASS.

Tres fallos intermedios de recargas gRPC3 permanecen como deuda independiente;
no se proclama resuelta la intermitencia por una repetición verde. Timeout compras
sin lease llevó al create/poll/takeover acotado y pruebas de orphan/cleanup. Recibo
siempre dentro del commit; no depende del cleanup ni de la vida de la lease.
Se conserva el caso comisión100/precio mayorista0 válido (admin.js), probado con
saldo/stock/ledger/recibo/replay exactos; no se cambia política financiera.

GO acotado al bloque implementado y gate local; release NO-GO por cutover fin2_,
E2E dominio, artefactos/procedencia, preflight y reconciliación legacy. Próximo paso
finito: revisión selectiva de estos24 hunks y decisión explícita de autorización
Git; investigar la intermitencia de recargas con su traza antes de certificar
estabilidad del gate. No autorización Git/build/publicación implícita.

## Dictamen final del delta sobre966d00d — GO local / release NO-GO

Este encabezado supersede el paso pendiente de revisión del bloque de abajo.
HEAD verificado `966d00dbd15bb9694e6f17401d3a360c30636598`; índice vacío.
**Próxima selección:18 rutas,17 modify +1 add, sin deletes.** No confundir con
las344 rutas del inventario relativo a b463d89. No se autoriza Git por este dictamen.
La cache tracked previa y todos los untracked operativos/Cypress siguen fuera.

### Selección cerrada por grupo

- Financiero/idempotencia (2): `functions/services/idempotencyService.js`,
  `functions/services/purchaseService.js`.
- Regresiones reales (3): `functions/tests/integration/idempotency.test.js`,
  `functions/tests/integration/membershipConsumers.test.js`,
  `functions/tests/integration/purchases.test.js`.
- Checker/gates (4): `scripts/delivery-inventory.mjs`,
  `scripts/delivery-inventory.test.mjs` (**única alta**),
  `scripts/validate-vercel.mjs`, `tests/security-rules/run-backend.mjs`.
- Dependencias (2): `package.json`, `package-lock.json`.
- Evidencia/selección (4): `docs/delivery-closure.md`,
  `docs/delivery-selection-review.md`, `docs/delivery-selection-review.json`,
  `docs/delivery-selection.json`.
- Planes (3): `openspec/changes/migracion-functions-vercel/apply-progress.md`,
  `openspec/changes/migracion-functions-vercel/design.md`,
  `openspec/changes/migracion-functions-vercel/tasks.md`.

SHA256 de16 rutas en review.json → technicalFollowup.exactDelta. Ese JSON y el
inventario se listan sin selfhash/ciclo: inventario hashea review.json; el hash
final del inventario se entrega fuera de sí mismo. No se cambian hashes frozen.

### Hallazgos y disposición

1. **Corregido en esta revisión:** el checker anterior permitía una base cambiada
   en ambos JSON y regeneración exitosa (fixture RED: exit1 del test porque el
   checker devolvía0). Ahora usa el inventario committed966d00d como ancla de base,
   alcance anterior y tombstones; rechaza también entradas forjadas para rutas
   desconocidas, promoción de formerly-unchanged y reintroducción vía regenerar.
   Extensiones explícitas de review.json siguen siendo decisiones humanas, no
   autorización automática. El código del checker y su ancla deben revisarse.
2. **Atomicidad confirmada:** single/bulk escriben saldo, asignación/contadores,
   compra y ledger dentro de la misma transacción; ledger usa purchaseId como ID.
   Lecturas de stock anteceden escrituras. Ahora bulk comprueba ledger positivo,
   mismas keys (una asignación/débito/ledger) y rollback completo de quantity2.
   No se movieron links/notificaciones a esa transacción.
3. **Claims/membresía:** sólo cambia la inyección de pruebas, no las decisiones
   de autoridad. Se intercepta users/uid antes de su lectura en la transacción;
   se exige que haya ocurrido. Purchase/diamond/spin niegan revocación sin efectos.
   Bulk sólo tiene prechecks de tenant/activo; el callback fresco revalida saldo,
   no tenant/isActive ni tenant del servicio. Ese TOCTOU ya existe en HEAD; requiere
   decisión/pruebas separadas si se exige revocación bulk concurrente.
4. **Idempotencia limitada, no exactly-once:** sólo gRPC numérico6 pierde claim;
   14/3/string already-exists y demás errores propagan sin ejecutar negocio.
   Resultado se guarda DESPUÉS de negocio/links/notificaciones. Un fallo posterior
   al débito o al persistir resultado borra el claim y permite repetir operación.
   Expirado retenido: lectura devuelve null, create pierde y termina en timeout;
   eliminado: la misma key puede ejecutar de nuevo.30 sleeps no son deadline30s
   estricto porque cada read agrega I/O. Key tenant:key sin binding actor/payload,
   límite preexistente: no certifica reuso entre actores/operaciones del tenant.
   Cambiar ese contrato exige identidad financiera persistente; queda separado.
5. **Dependencias:** Firebase11.10.0 satisface SDK^11.3/12 y adapter2.1.1. Diff de
   lock revisado: versiones modificadas Firebase/@firebase y @grpc/grpc-js usado
   por Firestore; altas bajo Firebase, web-vitals anidado; bajas vertexai-preview y
   undici del cierre anterior. Sin cambios de versiones ajenos a ese cierre.
   Browser-condition imports34 exports PASS; no es ejecución en navegador ni E2E.
   Core CJS/React ESM válidos; React CJS conserva incompatibilidad upstream ya
   documentada. No hay consumidor SPA del SDK fuera de los generados.
6. **Scan sin valores:**18 rutas seleccionadas, patrones de claves privadas,
   Google/GitHub/AWS y asignaciones de secretos sin hallazgos. Paths absolutos
   aparecen sólo en historia documental previa de design/apply-progress (no son
   inputs ejecutables nuevos); no se reescribe esa evidencia. No equivale a escáner
   universal de secretos.68 rutas excluidas/events/cache/históricos preservadas.

### Evidencia nueva y reutilizada

| Comando/verificación | Resultado |
|---|---|
| `node --test scripts/delivery-inventory.test.mjs` antes de ampliar negativos | PASS, pero no cubría alteración coordinada |
| Mismo test con negativo coordinado antes del fix | RED esperado, checker regeneraba con base alterada |
| `npm exec --offline --package=node@22 -- node --test scripts/delivery-inventory.test.mjs TMP/opencode/technical-review-idempotency.test.mjs` final |4/4 PASS,0 skips/todo; tres diagnósticos VM no son emulador |
| `python3 TMP/opencode/technical-review-backend.py` | exit0,3 suites101/101,0 skips/todo, emuladores loopback/demo; reutiliza dependencias instaladas del snapshot limpio, fuentes actuales |
| eslint Node22 sobre checker, fixture y purchases.test.js | exit0, sin errores/warnings |
| `npm ls firebase @tanstack-query-firebase/react @dataconnect/generated` en snapshot | exit0, Firebase11.10.0 deduped |
| Node22 `--conditions=browser` imports app/auth/firestore/storage/analytics/data-connect + React ESM |34 exports PASS, sin inicializar Firebase |
| `python3 TMP/opencode/technical-review-audit.py` |18 rutas; preservación68; ocho locks intactos; log integral SHA coincide |

Baseline integral verificado por bytes:492 de495 fuentes iguales antes de esta
anotación; diferencias exclusivamente checker, fixture y purchases.test.js. Se
añade luego evidencia documental y hashes. Por eso se ejecutan regresiones/lint
específicos y no se repite backend506/API75/P080/frontend505/unit149 ni reglas/
contratos del gate anterior. El gate previo NO se atribuye a los bytes nuevos.
Log integral original SHA25675f6bad7f2c7de48541c8164e622482a0bdfde3d063094d9a3f3d7aaa96d358b.
Log nuevo: TMP/opencode/technical-review-backend.log; helpers de revisión quedan
fuera del repo. Check final inventario y diff --check se ejecutan tras cerrar hashes.

**GO para solicitar autorización stage+commit SOLO de estas18 rutas.** Release
NO-GO independiente: E2E dominio, artefactos/procedencia, preflight remoto y
política/reconciliación histórica pendientes; hooks nativos no ejecutados y React
CJS no certificados. No se ejecutó build ni operación Git mutante en este repo.

## Verificación postcommit y correcciones locales — 2026-11-30

HEAD permanece `966d00dbd15bb9694e6f17401d3a360c30636598`; padre/base de selección
`b463d89a5c5f4be8d268f1e3d4ae7805282fbf13`. No confundir ese commit342 con las
correcciones locales de este bloque. R6 y sus hashes originales siguen recuperables
en ese commit; no se alteran patches/sources ni hashes de release históricos.
La base del inventario sigue b463d89; `already_in_base` y el texto legacy
“Already in HEAD” conservado en reasons se refieren a ESA base elegida.

### Evidencia ejecutada con dependencias limpias

Scratch aprobado: directorio `technical-block-clean` dentro de TMP/opencode.
Preparado desde archivo Git de HEAD y overlay de las rutas locales revisadas, sin
env reales/reportes/excluidos ni node_modules heredados. Cada paquete se instaló
con `npm ci --ignore-scripts --no-audit --no-fund`, Node22.23.5: **8/8 exit0**, hashes
de todos los locks iguales antes/después. Incluye events sólo en el snapshot;
su fuente/lock en el repo siguen intactos. No se ejecutó lifecycle/build alguno.

| Verificación | Resultado |
|---|---|
| Checker original `node scripts/delivery-inventory.mjs --check` en repo postcommit | exit1, disposition drift `.env.example` |
| Fixture Git `node --test scripts/delivery-inventory.test.mjs` con checker original | exit1 esperado, pasa precommit y falla tras commit de fixture |
| Misma fixture con corrección | exit0; antes/después commit; negativos de bytes/hunks, tombstone, metadata, ruta desconocida incluso committed y cambio fuera de scope |
| Instalación root anterior + `npm ls firebase @tanstack-query-firebase/react @dataconnect/generated` | ci exit0 con ERESOLVE; ls exit1, Firebase10.14.1 invalid |
| Root corregido y mismos ls/imports | ci/ls exit0, Firebase11.10.0, SDK file local, adapter2.1.1; core CJS y React ESM cargan sin red |
| Baseline carrera natural,12 muestras |50/50 total PASS; duplicados1062–4562ms; lock2–3.5s, negocio18–28ms |
| Fixture con scheduling controlado1000ms, deadline original5000ms | antes4/4 timeout; después4/4 PASS2102–2982ms; ejecución filtrada, no gate |
| Primer backend ampliado |504/506; dos inyecciones de autoridad dependían de ordinal del lock; corregidas para interceptar users/uid dentro de la transacción real |
| Gate fuente limpio `npm run validate:vercel` | exit0; incluye lint global0/0, seleccionado40, boundary51, inventory554, typechecks, API75, backend18/506, P080, reglas19/31/14, handlers29, contratos221, runtime23, events5, frontend53/505, histórico14+32 y checker workflow |
| `npm --prefix functions run test:unit -- --runInBand` en snapshot limpio |13 suites149/149, exit0 |

El backend final incluye idempotency y no acepta skips/todos. Compras comprueban
saldo, ledger por purchaseId, asignación única, contadores y claves iguales/distintas
con stock escaso. Rollback inyectado antes del ledger deja cero compras/débitos/sold.
Los límites de hooks nativos, React CJS y cache24h/postbusiness están en closure;
no se convierten estos resultados en garantía universal de noflaky/exactly-once.

Logs locales preservados bajo TMP/opencode: `technical-block-install-results.json`,
`technical-block-install-{root,api,functions,tests-security-*,events}.log`,
`technical-block-checker-red.log`, `technical-block-race-before{,-stress,-scheduled}.log`,
`technical-block-race-after-scheduled.log`, `technical-block-final-gate.log`.
Preparación/instalación/diagnóstico: `technical-block-{snapshot,install,race,scheduled,gate}.py`.
Son evidencia local, no inputs de release ni dependencia del repo. El gate completo
se repite tras el último refuerzo de integridad del checker; resultado exacto en
apply-progress. Los documentos posteriores sólo actualizan evidencia/inventario.

**Pasada final efectiva:** exit0 en278.39s, mismos contadores; duplicado original y
seis muestras mismas keys ~1.06s, distintas keys stock1/2:3319/3154ms. Log final
SHA256 `75f6bad7f2c7de48541c8164e622482a0bdfde3d063094d9a3f3d7aaa96d358b`.
Se comprobó igualdad de495 fuentes no excluidas + manifiesto repo/snapshot y de los
ocho locks instalados;68 rutas preservadas coinciden con hashes de la entrega342.
El delta de este bloque es17 tracked +1 nueva; cache previa no es parte del delta.
Esta anotación y resumen se agregan después del gate, con regeneración/check de
inventario y diff --check; no se repiten suites por metadata documental solamente.

Selección actual respecto de base original:554 entradas (154 sin cambios,343
candidatas,57 excluidas), propuesta344 =153 modify/189 add/2 delete, SIN autorización
de Git. Incremento de2: prueba del checker y servicio idempotency antes sin cambios.
`additionalReviewedPaths` identifica estas ampliaciones del bloque explícito; no
habilita rutas desconocidas ni aprueba reportes/monitoring/seeds/Cypress del usuario.
El manifiesto conserva la convención sin selfhash y agrega patchSha256 determinista
para contenido existente en base; su metadata también se compara íntegramente.

## Cierre vigente R6 — selección exacta de cambios

Este bloque supersede las menciones de HOLD/condicional Cypress de los registros
anteriores, que se conservan abajo. **R6 resuelto:** las34 rutas Cypress se excluyen
del commit y se preservan intactas en disco como archivo histórico incompleto.
Root package/lock se incluyen juntos; se retira la dependencia Cypress y los tres
aliases open/staging/production sólo imprimen el aviso frozen. No crean usuarios,
no abren navegador ni derivan un destino remoto desde FIREBASE_PROJECT_ID.
`test:e2e` mantiene Playwright fail-closed; `diagnostic:e2e:frozen` es informativo.

Motivo verificado:7 specs,26 fixtures y config sin supportFile; faltan fixtures de
login/register/admin/public-account y el comando attachFile/plugin. Intercepts viejos
no garantizan interceptar Firebase Auth/API actuales. Incluir34 como diagnóstico
ejecutable exigiría reparar ese contrato y mantener Cypress13.17.0 y su instalación
binaria. Excluirlos y retirar tooling activo es menor alcance y reversible. No se
sanitizan ni borran fixtures del usuario; tampoco se los aprueba para publicación.

### Unidad propuesta

- Inventario553:155 ya en base,341 cambios candidatos,57 excluidos,**0 HOLD**.
- **342 rutas de commit propuestas:**341 candidatas + el propio
  `docs/delivery-selection.json`, antes omitido por su filtro autorreferencial.
- Lista exacta: `delivery-selection.json` → **`proposedCommit.paths`** (path,
  add/modify/delete y SHA256 de bytes para archivos no eliminados). `entries`
  conserva motivo por ruta, exclusiones y presencia en base. El propio manifiesto
  no lleva hash interno. Ningún hash de bytes se presenta como sourceSHA Git.
- Las57 exclusiones son las23 previas + Cypress34. Cache Hosting y SELECTION*,
  env reales, dependencias instaladas y artefactos permanecen fuera del inventario.
- Events ya en HEAD, sin cambios, **0 rutas de commit**. Las155 rutas sin cambios
  tampoco son entradas de commit. Las dos eliminaciones previas siguen explícitas.

Revisión de este bloque: diff íntegro root package/lock contra HEAD, scripts e
install hooks declarados (sin lifecycle root), referencias Cypress en workflows/
planes/config, acoplamiento de otros manifests/locks y grafo fuente API. Se conserva
la revisión previa de núcleo descrita en Base/método; no se atribuye una nueva
revisión funcional de cada hunk de las339 candidatas anteriores. Los checks de
contenido/secretos/rutas locales y dependencias son evidencia acotada, no aprobación
automática por cantidad de tests.

Lock-only offline con `--ignore-scripts --no-audit --no-fund` exit0. No instala
node_modules ni binarios Cypress. El diff final también conserva Sentry11.2.0,
pino-pretty10.3.1 y cambios transitivos/deduplicación frente a HEAD; no se afirma que
todo ese diff sea sólo remover Cypress. Resoluciones registry/integrity y pares se
verifican. Rangos ^ previos se conservan; npm ci se rige por el lock.

Aviso npm real: SDK local generado declara peer Firebase11/12, mientras raíz usa
Firebase10.14.1. Ambos contratos ya están en HEAD (verificados con git show); no hay
imports de ese SDK en src fuera de sus propios generados. Se conserva la dependencia
local por alcance, sin inventar compatibilidad ni subir Firebase mayor para callar
el aviso. No hubo instalación limpia; la reproducibilidad de instalación y ese peer
quedan como limitación de packaging antes de build/release, no deuda nueva de R6.

Se corrigen los5 avisos whitespace: rules2, store/index, tenantStore y constants.
El guard de rules aplica sólo esos2 anchors únicos al esperado; fixture congelada
intacta y comparación completa byte-exacta, sin normalizador general que oculte drift.
El inventario ahora detecta también drift de lista de cambios y bytes propuestos.

**Dictamen:** selección de fuente cerrada para solicitar autorización de commit local
selectivo, sujeto al gate final registrado debajo. No autoriza Git. No equivale a
release ni a revisión universal de hunks previos. Release sigue NO-GO por E2E dominio,
artefactos/procedencia, preflight y política/reconciliación histórica pendientes.

### Evidencia final R6

- Node22.23.5: `npm exec --yes --package=node@22 -- npm run validate:vercel`
  **exit0** en la pasada completa (límite de herramienta600s). Global lint0/0,
  seleccionado40, boundary51, inventario553, typecheck raíz/backend; API75,
  backend17/484, P080, reglas19/31/14, handlers29, contratos221, runtime23, events5,
  raíz53/505, histórico14 con32 internos, checker workflow PASS.
  Log local: `tool_22d801195001wsuuTT1Kvq18HN`.
- Primera pasada: test `purchases / detects duplicate purchase attempts within
  transaction` excedió5000ms; luego el límite120s de herramienta cortó la corrida
  y faltó el reporte Jest. Log `tool_22d7e1f2c001y6CnPStgVs8uLC`. Segunda pasada
  sin cambios al test/backend: ese test4292ms PASS. **Intermitencia no resuelta**,
  no se atribuye causa ni se relajan aserciones/timeouts. Jest también advierte
  testTimeout desconocido en sus proyectos; no se corrige ampliando este alcance.
- Checker offline: pares de8 paquetes (incluido events) coinciden con sus locks;
  root868 entradas, sin Cypress, resoluciones npm con integrity o link SDK relativo.
  No lifecycle root nuevo. Scripts congelados open/staging/production:3/3 exit0
  con aviso; `test:e2e` sin variables autorizadas:exit1 antes de lanzar navegador.
- Auditoría estática de361 módulos/894 imports locales resueltos: ninguno apunta
  a un cambio excluido. No cubre expresiones dinámicas ni comandos operativos.
  `purchaseCredentials.js` es fuente legítima ya en HEAD sin cambios, aunque el
  filtro conservador de inventario omite su nombre; el cierre API sí lo incluye.
- Scan redactado de bytes candidatos: matches de clave privada son placeholder
  incompleto de api/.env.example; tokens de fixtures son sintéticos; credential URL
  es una prueba de rechazo con dominio invalid; metadata histórica enumera nombres
  de env, no valores. Paths de máquina quedan en historia documental; el match de
  checker es su regex de prohibición. Ningún secreto real confirmado por el scan;
  no se cargaron contenidos de reportes/Auth/env reales excluidos. No se presenta
  una garantía universal de ausencia de secretos.
- Propuesta342 = **152 modify +188 add +2 delete**; las188 altas incluyen el
  manifiesto. Ninguna de las155 rutas sin cambios se cuenta como commit.
- `git diff --check` exit0. HEAD b463d89 completo preservado; status282,
  índice vacío, events intacto. Sólo docs/evidencia/manifiesto se actualizan después
  del gate; se regeneran y vuelven a comprobar hashes/lista sin repetir suites.

### Resumen de continuidad R6 (sin herramientas Engram disponibles)

- Goal: disponer36 HOLD y cerrar selección exacta antes de autorización Git.
- Instructions: sólo local; conservar Cypress/untracked/trabajo previo; no stage,
  commit, push, build, deploy, E2E remoto, usuarios ni notificaciones reales.
- Discoveries: Cypress incompleto; scripts legacy remotos; peer Firebase ya en HEAD;
  manifiesto se excluía a sí mismo; test concurrente tiene timeout intermitente.
- Accomplished: excluir/preservar34, retirar dependencia y congelar3 aliases,
  seleccionar root pair; lista342 con hashes de bytes,57 exclusiones,0 HOLD;
  whitespace5 corregidos, guard exacto, gate completo exit0 y checks focalizados.
- Next: autorización explícita de commit local de proposedCommit.paths, con estos
  límites conocidos; instalación limpia/packaging y release son etapa separada.
- Relevant: package{,-lock}.json; delivery-inventory; check-workflow; ticket-policy;
  firestore.rules/store/constants (whitespace); docs review/closure/selection;
  migracion-functions-vercel/apply-progress. Históricos frozen sin re-hashear.

## Cierre local autorizado posterior (supersede el dictamen histórico de abajo)

R1/R3/R4/R8 implementados localmente; R2 excluido con disposición verificable y
R7 rotulado histórico. El cuerpo original queda como evidencia de ANTES, no como
estado vigente. R5 ya estaba corregido. No se re-hasheó `release-candidate.json`.

- **R1:** `firestore.rules` activo ya no permite accounts available anónimos ni a
  cualquier autenticado; accounts y profiles requieren dueño asignado sold o admin
  del tenant/superadmin. `firebase.json` sigue apuntando a ese archivo, probado real.
  `customer-policy` + `ticket-policy` fijan exactamente el delta autorizado; candidato
  conserva únicamente los cambios CONTRACT restantes (writes profiles/public_links).
- **Lectores rastreados:** Home/Product/CatalogoMayorista → getAvailableServiceStock
  → API `getStockAvailability` (proyección de contadores, respuesta `{available}`);
  MisServicios/getPurchases y PurchaseResult → compra propia/getPurchaseCredentials;
  VerCuenta → getPublicAccount con token y asignación vigente. Admin Services →
  getAccounts/getServiceStock; AdminTickets → cuenta/consulta por email; AccountFormModal
  → profiles, todos cubiertos por tenant admin. getAccountById no tiene caller runtime;
  marketplaceStore.loadAccounts no tiene consumidor UI y queda administrativo.
  Backend accounts/inventory/purchases/publicLinks usa Admin SDK y revalida su propio
  contrato; no depende de permisos SDK públicos. Tests/fixtures no son consumidores
  publicados. No se cambia un lector público a lectura de credential.
- **R3:** se conserva el bootstrap para altas/recuperación firmada. Sólo el error
  estructurado `functions/failed-precondition` + `MEMBRESIA_PENDIENTE`, sobre un customer
  existente, deja cargar y actualizar contacto. El adapter conserva `details` (antes
  los perdía). Estado `membershipPending` es UX, no autoridad; se conserva frente a
  snapshots de saldo. Perfil/modal explican revisión de soporte. No hay backfill ni
  modificación de saldo/tenant/rol, y los guards financieros server siguen vigentes.
- **R4:** emailNotifications es booleana y sólo dueño. No admite borrado/nonbool,
  campos arbitrarios ni mutaciones combinadas de saldo/tenant; edición admin previa
  de contacto sigue permitida. Error de preferencia tiene feedback visible.
- **R8:** CLI requiere `--historical-frozen` para reconstruir el candidato histórico;
  salida declara scope e inspectedCommit separados de HEAD. Default conserva rechazo
  de drift contra el contrato antiguo. Tests históricos14/14 y suites congeladas32/32
  pasan; prueba negativa de drift de fuente actual permanece. validate:vercel incorpora
  esta regresión junto al boundary/inventario/readiness ACTUAL y frontend raíz.
- **R6:** decisión conservadora: mantener HOLD las34 rutas Cypress y root package/lock
  acoplados (36). Evita borrar trabajo o modificar dependencias sin decisión de alcance.
  Los scripts Cypress existentes son diagnósticos históricos, nunca gate release.
  Alternativa para otra autorización: incluir36 explícitamente (más alcance/dependencias)
  o retirar referencias/dependency y revisar lock (menor entrega, cambia tooling).
- **R7:** encabezado inequívoco histórico y enlace a delivery-closure; comandos antiguos
  no son receta vigente ni se ejecutaron.

Disposición sobre las551 originales:155 sin cambios,337 candidatas condicionadas,
36 HOLD,23 excluidas; más2 documentos de revisión =553. `action` en inventario describe
presencia, no aprobación: `disposition/reason` ahora se verifican contra review.json.
Reportes Auth con IDs, monitoring10, seeds/sesión8 y helpers TMP2 siguen fuera y en disco.
No se aprueban hunks previos por pasar suites.

**Commit selectivo: condicionado** a decisión Cypress/paquetes y aprobación exacta
del alcance previo. **Release: NO-GO separado** por E2E dominio, artefactos/procedencia,
preflight y reconciliación histórica; T8.9 no cambia. La secuencia futura API → SPA →
rules no autoriza una ventana de exposición: si reglas publicadas exponen credenciales,
el release debe usar cuarentena de acceso previamente verificada y autorizada hasta
activar el cierre; jamás mantener lectura pública como fallback ni revertir a ella.
Sin esa contención o un corte compatible sin exposición, no iniciar publicación.

### Evidencia y fallos de esta implementación

- Node22.23.5 ya cacheado, Java24.0.2; no instalación ni descarga de runtime.
- Foco frontend4 archivos46/46 PASS (perfil, authStore, serverWrites, adapter).
- Primera corrida rules falló19/19 por un espacio en el guard textual, antes de
  evaluar políticas. Se corrigió el template, sin relajar guard: segunda19/19 PASS.
- Primer typecheck falló por narrowing `typeof parsed` a null; corregido con tipo
  ErrorEnvelope explícito. Segundo typecheck y lint global exit0, cero warnings.
- Frozen14/14 PASS, incluye32 suites HTTP/links congeladas y rechazo drift actual.
- Gate integral Node22 `npm run validate:vercel` exit0: lint global0/0 y seleccionado40,
  boundary51, inventario553, typecheck front/backend; API5/75, backend17/484, P080,
  rules membership19/candidate31/recharges14, handlers29, contratos frontend221,
  runtime23, events5; raíz53/505 y checker workflow PASS. Sin skip/todo en los
  selectores validados. Log local de herramienta `tool_22d68854e001C3keTjyJlRGxGP`.
- Verificación adicional de procedencia: `reader(ca87f97...)` + inspectCandidate +
  sourceInputs/evaluate devuelve FAIL: LEGACY_RESPONSE_INCOMPATIBLE y mismatch de
  apiSources/frontendInputs/releaseTests. Los hashes preservados certifican sólo
  `a92aff75... + overlays`, NO el ca87f97 de operator-artifacts. Se agrega esa
  prueba negativa y la de CLI default (HEAD falla, no sustituye draft silenciosamente).
  Sólo metadata status/sourcePolicy se rotula histórica en JSON; expected/overlays/
  selectedPatchSha256 intactos. Se repitió TODO el gate integral después de esa
  corrección: exit0, mismos contadores, log `tool_22d6eaf5a001KENODdA2oLF0s5`.
  Readiness declara CURRENT_WORKING_TREE_NOT_PUBLISHED, releaseReady:false y
  contractReady:false. Artefacto API presente:13 fuentes coinciden,16 faltan y22
  difieren; bundle SPA antiguo no tiene stock/recovery endpoints. No son entregables
  certificados. Sólo estas anotaciones documentales se agregan tras el gate final.
- `git diff --check` exit2 conserva los mismos5 avisos previos (2 rules, store/index,
  tenantStore y constants); ningún aviso nuevo del bloque. Detector UI mecánico
  reporta5 advertencias estéticas en pantallas previas ajenas al cierre. No hubo
  navegador/capturas ni E2E de dominio: UI cubierta con Testing Library.
- Git final: HEAD b463d89 completo; status282 (155 tracked dirty,127 untracked
  compactadas), índice0 y events sin cambios. Inventario553:155 ya en base,
  339 candidatas condicionadas incluidas2 reviewdocs,36 hold,23 exclude.

### Resumen de sesión (Engram no disponible)

- Goal: implementar cuatro hallazgos y alinear verificación/selección real.
- Instructions: conservar árbol/índice/HEAD/events y exclusiones; sólo local.
- Discoveries: adapter perdía details; carga perfil descartaba históricos; frozen
  reconstruido no equivale a ca87f97; artefactos presentes no corresponden a fuente.
- Accomplished: rules lecturas, preferencia bool owner, contacto histórico con
  estado soporte, inspector histórico aislado y drift negativo, gate integral
  verde, dispositions verificables y receta histórica rotulada.
- Next: decidir alcance Cypress36 y aprobar selección exacta antes de autorización
  Git; etapa separada de artefactos/E2E/preflight/históricos/release.
- Relevant: firestore.rules, customer/ticket-policy, membership.test, auth/apiClient,
  ProfileCompletionModal/PerfilTab/authStore, release-readiness/candidate JSON,
  validate-vercel/delivery-inventory y docs review/closure/operator.

---

## Dictamen

**NO-GO para solicitar el commit de la unidad completa.** Hay una selección de
fuentes candidata identificada, exclusiones concretas y archivos en espera. No
corresponde convertir el inventario551 en una instrucción de stage. El gate fuente
verde L44–L48 sigue siendo evidencia de sus selectores; no cubre las tres fallas
del verificador congelado reproducidas en esta revisión ni certifica las lecturas
legacy, la UX de históricos o un release.

`delivery-selection-review.json` contiene las disposiciones ordenadas y los hashes
del inventario inicial. No es un artefacto de release ni autoriza Git. Las entradas
originales de `delivery-selection.json` se conservan; sólo se agregan estos dos
documentos de revisión. Descartar algo de la selección **no significa borrarlo**.

## Base, método y límites

- HEAD inicial `b463d89a5c5f4be8d268f1e3d4ae7805282fbf13`; índice vacío.
- Inicio:155 tracked dirty,125 entradas untracked compactadas en status280.
  Inventario551:309 tracked (155 sin cambios,154 dirty inventariados) +242 nuevos.
  El dirty adicional es `.firebase/hosting.ZGlzdA.cache`, excluido.
- Leídos AGENTS global/padre, registry y planes de migración/hardening/diamantes;
  skill sdd-verify inline. No hay Task ni Engram invocables.
- Comparación real de diffs contra HEAD en runtime, reglas, manifests/configs/
  workflows, auth/stores/adapter, pantallas financieras y resto de superficies SPA;
  lectura de nuevas dependencias y contratos relevantes. Scan de bytes de todos los
  archivos no eliminados del inventario para secretos/rutas locales/pares lock.
  Los fixtures y reportes se distinguen de la fuente ejecutada. No se atribuyen los
  cambios preexistentes a este turno ni se aprueba cada hunk por pasar un contador.
- Esta es revisión de selección con reproducciones focalizadas, no auditoría de
  seguridad universal ni recertificación funcional de cada pantalla/test nuevo.
  No hubo instalación limpia, build, navegador de dominio, ejecución operativa,
  producción ni revisión remota de protecciones. Las zonas no cerradas quedan
  retenidas, no aprobadas por omisión.

## Selección por grupos

Clasificación de las **551 entradas iniciales**:155 ya presentes sin cambios,
**332 candidatas core**, **41 hold**, **23 excluidas**. Es una reducción explícita
de alcance, no una aprobación de las332. Las dos altas documentales de esta revisión
son candidatas adicionales; inventario actualizado553, sin cambiar esas disposiciones.

| Grupo | Selección y razón |
|---|---|
| API + backend | Registry y tests nuevos + `functions/tickets.js`, `services/customerMembership.js`, `services/notificationDelivery.js`; handlers financieros/OTP/tickets y servicios modificados con sus pruebas/config Jest. Son una unidad con callers SPA y cierres de escrituras SDK; no alcanza agregar dos rutas al registry. El resto del grafo API51 ya está en HEAD y no necesita nuevo commit. |
| SPA | Cambios de sesión única, guards de origen/rutas/tenant, Google/OTP, perfil/saldo realtime, diamantes, recargas/Wompi, términos por servicio, CTA y fallback con sus helpers/tipos/tests. Son trabajo previo real, más amplio que un swap HTTP. Separar sólo hunks de migración requiere reconstruir y validar otro candidato; no tomar imports o componentes nuevos por separado. |
| Paquetes | `functions/package.json` + lock son inseparables. Root package/lock quedan HOLD por Cypress y amplitud del alcance, no por secretos/TMP. `@sentry/react` no es prescindible del root actual: RouteFallback importa sentry.ts. No hay llamada a initSentry en src: no se habilitó Replay/telemetría como parte de la revisión. SDK `file:src/dataconnect-generated` queda disponible desde HEAD, incluido su pequeño diff de tipos. |
| Seguridad/gates | Harnesses API/frontend/P0/rules, políticas customer/recharge/ticket, runners, locks, source boundary, inventory, CI manual/read-only. Retener la distinción activo/candidato/baseline. Dos diffs lint-only en `review/sources` conservan lint global; esas copias históricas no son fuente contractual ejecutada ni se re-hashean para fingir vigencia. |
| Config | Firebase sin compute root, índices diamond, `.nvmrc`, `.vercelignore`, ESLint, Vite, Playwright, cuatro workflows y cuarentena de Git deploys. `storage-cors.json` añade origin admin exacto, conserva métodos: CORS no concede permisos Storage. Su aplicación remota requiere validación/autorización de release. `firestore.rules` queda HOLD R1/R4. |
| Docs/planes | Closure y planes conservan secuencia y evidencia histórica con supersesión explícita. La receta operator-artifacts queda HOLD R7; reportes de migración no son docs fuente. Los históricos A1/SELECTION no acreditan el working tree actual. |
| Diagnósticos | Cypress/config34 rutas y root package/lock2 quedan HOLD acoplados. Playwright5 specs nuevas + config/gate pertenecen al candidato fuente, sin presentarlas como E2E integrado aprobado. |
| Eliminaciones | `functions/index.js`: prevista por migración T4.5, API importa módulos directamente y firebase.json ya no declara Functions. `functions/package.json.main` residual no convierte ese directorio en paquete Firebase válido; no consumirlo como entry npm. `Terms.jsx`: intención documentada en hardening/apply-progress §Términos dedup (2026-11-02), retirada consistente de rutas/nav/hooks/persistencia; términos por servicio permanecen y sus pruebas pasan. |

### Exclusiones concretas, preservadas

Del inventario inicial se excluyen23 nuevos:10 archivos `monitoring/`,3 reportes
`openspec/changes/compra-diamantes-freefire/mark-users-verified-report.{apply,dry-run,recount}.json`,
8 utilidades/sesión demo y2 helpers de snapshot. Las8 rutas son:

```text
functions/seed-services.cjs
scripts/mark-users-verified.mjs
scripts/report-missing-tenantid.cjs
scripts/seed-services.cjs
scripts/seed-services.sh
scripts/seed-local-demo.cjs
docs/local-demo.md
public/demo-local.svg
```

Los2 helpers: `tests/security-tools/{prepare,verify}-selection.py`, con TMP de
máquina fijo; no son dependencia del gate activo. Monitoring despliega recursos
GCP ajenos al compute Vercel; no se incorpora por existir en el árbol. El seed demo
es aislado, pero requiere transforms/launchers externos y no forma parte del contrato
mínimo. Los otros seeds son redundantes, usan proyecto default legacy y no prueban
reproducibilidad actual. El script mark-users puede cambiar masivamente Auth con
`--apply`; conservarlo fuera de esta entrega evita confundirlo con una migración
aprobada. Ninguno fue ejecutado.

Además, fuera del inventario original: cache Hosting tracked, env reales, credenciales,
node_modules, dist, `.vercel`, reportes/bytecode y `tests/security-rules/SELECTION*`.
`monitoring/dashboards/active-tenants-users.json` también queda fuera: el filtro
genérico users.json lo omitía por nombre; eso no prueba que contenga datos privados.
Todo `events/` está sin cambios y ya en HEAD: **cero entradas nuevas de commit**,
receta independiente, sin imponer CloudFunctions/billing a Vercel.

## Hallazgos y disposición

### R1 — P0 release / HOLD del hunk de permisos: lecturas legacy activas

`firebase.json` referencia `firestore.rules`. Sus líneas185–194 permiten leer el
documento completo de accounts available sin sesión; `marketplace.ts:113–124` guarda
`credential` en ese mismo doc. Respecto de HEAD, la rama anónima **es ampliación de
capacidad**, no limpieza lint. Además persisten perfiles cross-tenant (`rules:219–227`)
y `public_links get:true` (`294–306`). El candidato en memoria cierra esos accesos,
pero **no es el archivo activo/publicable**.

Evidencia dinámica nueva: baseline congelada20/20 PASS reproduce expresamente
lecturas de credenciales anónimas/cross-tenant y links revocados en tenants sintéticos.
`ticket-policy.mjs:9–24` exige que las lecturas activas sean idénticas a esa baseline;
las diferencias autorizadas son escrituras tickets/customer/recharges. No se infiere
el estado remoto ni se confunde un PASS de caracterización con un arreglo.

La spec hardening security-fixes B2b exige conservar la lectura anónima legacy;
promover CONTRACT contradice esa compatibilidad y exige gates de consumidores. Por
eso no se aplica un cambio unilateral de política durante la revisión.

- **Commit**: no aprobar automáticamente el hunk anónimo junto con cierres financieros.
  Puede conservarse en un commit explícitamente de fuente compatible/no publicable
  con aceptación de alcance, o separarse sobre una base revisada; no se decide aquí.
- **Deploy**: NO-GO hasta cierre de lectores/writers legacy y gates CONTRACT. Sólo
  API→SPA→rules no vuelve segura esta lectura por sí solo.

### R2 — P1 commit: el inventario incluye reportes privados/operativos

`delivery-inventory.mjs:11–15` excluye nombres comunes, no todos los reportes. Los3
reportes Auth sí estaban marcados include. Inspección estructural sin imprimir
valores: el reporte apply tiene identificadores de usuarios en migratedUids; los
otros2 no tienen muestras no vacías, pero siguen siendo ejecución operativa, no
fixtures. No persistirlos en el commit propuesto. Rutas excluidas en review.json;
no se borran ni se regeneran. La frase anterior “sin reportes” no era una garantía
efectiva del inventario. No hay selección automática segura basada sólo en él.

### R3 — P1 compatibilidad/UX histórica: perfil bloqueado por membresía

`ProfileCompletionModal.tsx:54` llama siempre `ensureUserRecord`, que envía customer
bootstrap; `customerMembership.js:63–68` rechaza un customer existente sin autoridad
server. No hay catch específico antes del update de teléfono. Un Google histórico
sin teléfono tiene modal no descartable (`ProfileCompletionHost` + gated), mientras
el test `ProfileCompletion.test.tsx` sólo prueba bootstrap genérico exitoso/fallido.
La reproducción con reglas activas confirma que el propio histórico puede editar
teléfono directamente; la barrera es el acoplamiento UX/API, no esa regla de perfil.

No se asignó tenant ni se omitió el bootstrap a ciegas: la spec de perfil exige
users bootstrap antes de editar por compatibilidad de reglas desplegadas. Opciones:
(a) separar bootstrap de identidad y alta de membresía, manteniendo escrituras de
perfil limitadas, sin backfill (más trabajo/tests de compatibilidad); (b) estado de
revisión/soporte explícito con salida segura del modal, manteniendo bloqueo financiero
(decisión UX/producto). La reconciliación masiva es otra decisión y no está elegida.

**Commit**: la fuente fail-closed puede versionarse con deuda explícita tras aceptar
su alcance, pero no certificar “perfil histórico funcional”. **Release**: bloquear
hasta resolver UX/compatibilidad y la política de históricos o un plan aprobado.

### R4 — P2 funcional: preferencia de correo denegada por reglas nuevas

`PerfilTab.tsx:57–65` escribe `emailNotifications`; `firestore.rules:129–130` no
incluye esa key. Reproducido con SDK real/reglas activas: PERMISSION_DENIED; teléfono
del mismo owner sí se guarda. El catch sólo registra consola, sin feedback de UI.
No se relajó la whitelist para dar verde. Opciones acotadas: permitir únicamente
esa preferencia booleana sin tocar autoridad/finanzas y ampliar su policy/test, o
retirar/deshabilitar la acción con copy claro. Elegir antes del deploy de rules.
No exige conceder balance/tenant/emailVerified ni backfill.

### R5 — P2 funcional, CORREGIDO: selector de tiendas activas

`Admins.tsx:114` consultaba string `'true'`, mientras el modelo/fixtures/creador usan
booleano. Con Firestore real aislado,0 resultados string frente a1 booleano, con
tenant inactivo también sembrado. Corrección mínima de **una línea** a boolean true.
Reproducción posterior: devuelve sólo el activo. No se cambian roles, API ni datos.
Las14 pruebas de Admins usan getDocs mock sin semántica de query: su verde previo
no detectaba este defecto. Por eso se agregó evidencia de SDK real, no sólo conteos.

### R6 — P2 alcance/portabilidad: diagnósticos y utilidades mezclados

Root package conserva Cypress dep y scripts open/staging/production aunque el gate
real es Playwright. Omitir los34 archivos de diagnóstico sin revisar esas referencias
produce una selección incoherente. Opción mínima: retirar scripts/dependency Cypress
y revisar lock en un bloque acotado; alternativa: incluir34 como diagnóstico congelado
explícitamente, aceptando mayor alcance/dependencias, nunca como gate release.
Los helpers de snapshot con TMP fijo quedan excluidos; no se los “porta” como parte
de esta tarea. Los runners activos usan scratch propio; paths locales en docs son
historia, no prerrequisitos de validate:vercel. No se verificó instalación limpia.

### R7 — P2 documental: receta de operador no vigente

`docs/operator-artifacts.md:210–219` dice que firebase.json todavía declara Functions;
ya no es cierto. Sus SHA/run/source ca87f97 y manifiesto congelado no corresponden al
working tree. Conservar sólo como historia inequívoca o revisar receta/procedencia
en otra etapa. HOLD de ese documento para no entregar instrucciones operativas
actuales contradictorias. No se genera ni actualiza artefacto release.

### R8 — P1 coherencia de entrega: verificador congelado falla 3/14

Ejecutado por preocupación concreta de alcance, **exit1,11 pass/3 fail**:

- `checked-out candidate inputs exactly match the reviewed reconstruction` falla
  primero en `api/src/registry.js`: el hash actual no es el de su selección congelada.
- `CLI distinguishes source exit zero from final release exit one` obtiene1 donde
  esperaba0 para source-only.
- `existing HTTP and link suites execute against a selected frozen source copy`
  obtiene1 donde esperaba0. No se atribuye esta última a una causa no diagnosticada.

Los14 están en `release-readiness.test.cjs`; no los ejecuta `validate:vercel` actual
(`manual-validation` readiness sólo corre expand/contract dry-run). No son fallos
introducidos por el booleano Admins. Quedan HOLD ambos cjs modificados y JSON candidato.
No actualizar hashes/base para tapar el drift ni borrar tests. Opciones: aislar y
rotular la suite realmente histórica con contrato reproducible del ref congelado,
o revisar un nuevo candidato de FUENTE con sus tests/procedencia en etapa propia.
**Bloquea afirmar entrega completa/selección cerrada**, aunque no invalida los
484 tests backend del selector fuente anterior. No hace falta build para resolver
la clasificación de esta suite.

### Observaciones menores

- Global lint ya pasó L48, pero el summary del workflow security-compatibility aún
  dice known-red debt. El gate validate sí ejecuta lint global; es copy desactualizado,
  no tolerancia de errores. Corregir en próxima edición de documentación del gate.
- `RouteFallback` afirma notificación/reporte exitoso, pero src no llama initSentry;
  captureException retorna vacío si no inicializado. No habilitar telemetría para
  hacer verdadera la frase: ajustar copy/contrato antes de presentar esa función.
- Diff --check mantiene los5 avisos previos de whitespace, sin nuevos en la corrección.

## Secretos, dependencias y autoridad

Scan local redactado de todas las rutas no eliminadas del inventario: patrones de
private keys, tokens GitHub/Google/Telegram/AWS/JWT, URLs con credenciales y literales
de password/secret; salida sólo path/línea/tipo, nunca valor. No se cargan env reales
ni credenciales excluidas. No se confirmó secreto real en la fuente candidata con
esas heurísticas. Key de env.example es placeholder incompleto, otros matches son
fixtures/nombres/plantillas. Esto no certifica ausencia de secretos arbitrarios.

9 pares package/lock inspeccionados (8 unidades contando events +1 copia histórica):
dependencias/dev/optional del owner coinciden. Resoluciones externas sólo npm registry
y el link relativo local dataconnect; sin dependencia file:/TMP/usuario. Matches
`/tmp/` en2 locks son URLs del paquete npm tmp, no entradas locales. El checker activo
también exige integrity para paquetes instalables. Los rangos runtime root fueron
ampliados de exactos a ^ en el diff: npm ci conserva versiones locked, no equivale
a aprobar upgrades futuros. Sin instalación limpia ni garantía hermética del builder.

Finanzas revisadas: loadCustomer/loadReseller revalidan actor Admin Auth por intento,
target/membership, COP estricto, precisión y namespace permanente actor/requestId;
saldo y receipt se escriben juntos, sin retry de handler/avisos. La normalización
code3 exacta permanece emulator-only. No se agregó retry productivo. Bootstrap no
adopta mirror histórico como autoridad. Recharges/tickets migran writers a API y
rules cierran bypass SDK. Las lecturas legacy y claims/registry no están unificadas
globalmente: rules usan users.role/tenant; cargas manuales usan Auth fresco + users/
mirror. No extrapolar su garantía a cada escritor histórico QR/Wompi/bulk.

## Evidencia ejecutada en esta revisión

| Comando/prueba | Resultado |
|---|---|
| `node scripts/vercel-source-boundary.mjs` | PASS51 módulos; events independiente; sin Functions/Redis |
| `node scripts/delivery-inventory.mjs --check` | PASS551 inicial; se repite tras altas documentales |
| `python3 tests/security-tools/check-workflow.py` | PASS4 manual/read-only;7 locks activos; sin build/deploy |
| Node22 `run.mjs --baseline` vía runner aislado |20/20 PASS caracterización de exposición, NO security gate |
| Diagnóstico temporal SDK real, reglas activas | query0/string vs1/bool ANTES;1 activo DESPUÉS; preferencia denied/phone allowed |
| Node22 `npm run test:run -- src/test/{AdminsCreateForm,ProfileCompletion,GeneralTermsRemoval,ProductTerms}.test.tsx` |4 archivos29/29 PASS |
| `npm run typecheck`; ESLint Admins max-warnings0 | ambos exit0, sin emit/build |
| Node22 `node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/release-readiness.test.cjs` | **exit1,11/14;3 fallos R8** |
| `git diff --check` | exit2, mismos5 avisos previos |

Diagnóstico temporal usa proyecto demo-selection-review, hosts loopback, HOME
descartable, reglas reales y proveedores externos bloqueados. Scripts de auditoría
fuera del repo en scratch aprobado; no son dependencia de entrega ni artefacto de
release. CLI imprime su aviso conocido de MOTD sin conexión; no hubo acceso a datos
remotos. Pruebas frontend avisaron de esbuild/oxc/baseline-browser, sin fallos.

El bloque completo L44–L48 **no se repitió**: una línea de filtro de lectura no
justifica repetir finanzas/OTP/IMAP/rules completos. Sus resultados anteriores están
en apply-progress; no se presentan como nuevos resultados de esta revisión.

Comprobación final: inventario553 PASS (309 tracked +244 untracked), boundary51 y
checker workflows PASS. Status282 entradas:155 tracked dirty +127 untracked
compactadas; staged0, cached diff exit0, HEAD b463d89 completo preservado, events
status vacío. Diff --check mantiene únicamente los5 avisos previos. Las2 nuevas
rutas son estos documentos; la corrección Admins no cambia el número de rutas dirty.

## Commit vs release y próximo paso finito

1. **Commit fuente completo: NO-GO** hasta disponer R1/R2/R6/R7/R8 y aceptar alcance
   SPA previo. R2 se resuelve excluyendo esos archivos, no tocando datos. R3/R4 pueden
   conservarse sólo como pendientes explícitos en un commit source-only; no reclamar
   entrega funcional cerrada ni que test:all haya pasado.
2. Cerrar la selección por rutas/hunks después de esas disposiciones y comprobarla
   sobre una unidad coherente, no sobre todo el working tree. Las332 core son punto
   de partida dependiente de paquetes/rules hold, NO un commit autónomo ya verificado.
3. Sólo entonces pedir autorización explícita para stage/commit local selectivo.
   Esta revisión **no solicita ni concede** esa autorización.
4. **Deploy/release sigue NO-GO**, separado del commit: política histórica/UX,
   consumidores legacy y reglas, API→SPA→rules/índices compatibles y rollback,
   E2E dominio fail-closed, artefactos/API-SPA con procedencia del mismo ref, entorno
   target/IAM, preflight remoto/integraciones/protecciones, observación post-cutover.
   Sin presumir Firebase billing/CloudFunctions como requisito del compute Vercel.

## Resumen de sesión (sin Engram disponible)

- **Goal:** revisión real de selección antes de pedir commit, preservando árbol.
- **Instructions:** sólo review/corrección mínima probada; índice intacto, sin build,
  deploy, stage, commit, push, Git destructivo, remotos mutantes ni datos de clientes.
- **Discoveries:** inventario incluye reportes Auth; suite frozen falla3/14 fuera
  del gate fuente; query string no encuentra tenants boolean; preferencia SDK denegada;
  bootstrap de perfil bloquea históricos sin autoridad; receta operator stale.
- **Accomplished:** clasificación551 con23 exclusiones/41 hold/332 core/155 sin cambios;
  corrección Admins de1 línea, reproducciones focalizadas y29 frontend verdes,
  revisión/redacción de selección sin aprobar masivamente fuentes preexistentes.
- **Next:** disposiciones finitas R1/R2/R6/R7/R8; UX/policy R3/R4 antes de release;
  cerrar selección exacta y recién después pedir autorización de commit.
- **Relevant files:** review.json/md (disposición/evidencia), Admins.tsx (boolean),
  closure/apply-progress (continuidad), delivery-selection.json (inventario, no stage).
# BLOQUE1 — congelamiento de fuente sobre b3f32ca (2026-11-30)

**GO para solicitar commit selectivo de fuente; release NO-GO.** Revisión de las24
rutas iniciales completada; correcciones dirigidas y gate integral final PASS.
Lista vigente: review.json `financialFollowup.exactDeltaPaths`,
**26 modify,0 add/delete**. Se agregan explícitamente recharges.js y su test por el
defecto reproducido. Ninguna autorización Git/build/deploy implícita.

- **P1 corregido — recargas/emulador:** primera corrida dirigida114/115, mismo
  caso concurrent creates SAME key,9273ms, gRPC3 exacto. SDK instalado sólo reintenta
  code3 si message contiene `transaction has expired`; esta respuesta no coincide.
  Normalización mínima dentro del callback de create, sólo con emulator host y
  code3/details exactos, a ABORTED10. SDK controla rollback/backoff/cinco intentos;
  no retry de handler, acreditación ni avisos. No se atribuye un defecto de producción.
- **P2 corregido — replay:** tenant contradictorio del perfil no se comprobaba,
  aunque sí cuenta/owner/assignment/purchase/service/membership. Test red reproduce
  entrega; guard adicional niega con finanzas intactas. Es defensa ante datos de
  servidor inconsistentes; no prueba escritura cliente en perfiles protegidos.
- **Atomicidad/binding:** recibo create-only con saldo/stock/compra/ledger; namespace
  tenant+key compartido, payload arrays canónicos. Recibos sin claves/credenciales/PIN
  ni TTL; reglas deniegan todo acceso cliente. Replay revalida pertenencia/asignación.
- **Lease/races:** prueba controlada pausa dueño antes del tx, vence lease, toma
  nuevo dueño y pausa segundo tx; viejo confirma y su cleanup NO borra lease nuevo.
  Segundo relee recibo: mismo purchaseId, saldo42000, ledger/compra/recibo1, stock1.
- **Legacy/UI:** fin2_ obligatorio API; cache sin binding u orden sin recibo falla
  cerrado. SPA persiste intención por uid/operación/tenant/servicio/beneficiario;
  rechazo conserva clave, éxito limpia, fallo de storage antes de enviar aborta.
  Sin backfill ni garantía para storage borrado/nueva pestaña/proveedores externos.

Pruebas dirigidas: recargas3/119 y financieras4/171, cero skip/todo, log
`tool_22e87b843001FpK20c7NKI14Jx`. Comandos/fallos y alcance de pruebas controladas
en apply-progress, sección BLOQUE1. El historial siguiente se conserva como evidencia
anterior; sus24 rutas y540 tests no describen el cierre nuevo.

Gate integral final: `npm exec --offline --package=node@22 -- npm run validate:vercel`
exit0, Node22.23.5/Java24/emulador1.20.4. Backend18/546, API5/75, frontend53/510,
P080, reglas20/31/14, contratos221, handlers29/runtime23/events5, histórico14+32,
checker, lint global/seleccionado40 y ambos typechecks PASS. Log
`tool_22e8b1f46001y0dZMw9OwIePcZ`, SHA256
`38089a1cc56e15eae8a1a19e102e8ed8a0e961f5809ef3c9dfc28994cccff20e`.
No segunda corrida integral para reemplazar un rojo: esta pasada fue exit0.

Auditoría final externa `block1-final-audit.json` en scratch opencode:26 hashes de
bytes completos +26 patches binarios contra HEAD, agregado sorted [path,sha256].
Inventario versionable hashes25 (incluye review.json), omite su selfhash; lista
histórica amplia del inventario NO es selección del próximo commit.68 preservados,
528 antes no seleccionados intactos;15 ampliados explícitos de543 anteriores;
8 pares manifest/lock y events intactos. Runtime/tests byte-exactos al snapshot
pre-gate; después sólo docs/inventario/evidencia. HEAD b3f32ca e índice vacío.

Prerrequisitos para build futuro: autorización propia, commit/ref aprobado de estas
26 rutas, revisión de receta/entorno público Node22 y pares lock, procedencia de
artefactos API/SPA ligados a ese ref y auditoría de contenidos. Release sigue
bloqueado por históricos/cutover fin2_ con clientes viejos, artefactos, E2E dominio y
preflight de destino, con publicación autorizada separadamente. No se decidió
backfill ni target/config. BLOQUE1 cerrado; Git pendiente de autorización específica.
