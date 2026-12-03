# Cierre de entrega local — 2026-11-30

## Seguimiento vigente — 2026-12-03, LOCAL sobre c4089a2

Wompi: **VALIDACIÓN FUNCIONAL REPORTADA POR USUARIO** (registro14:19UTC):
prueba Wompi y recarga anterior sin problemas, sin verificación independiente
ni nuevos pagos en esta sesión. Se conserva la evidencia histórica posterior
de build/deploy en `spa-seo-new-build` y `spa-live-c4089a2` del scratch aprobado;
los NO-GO antiguos de este documento describen sus momentos históricos.

Corrección local de tenant: error SDK no equivale a ausencia, recuperación manual
sin loops e invalidación de cargas pendientes al salir a landing. Causas reproducidas,
alcance y103 tests PASS en `tenant-routing-and-seo.md`; disparador exacto del episodio
productivo no determinado. Tipo/lint/boundary51/diff-check PASS; Chromium sintético
390/1280 PASS, sin tráfico externo. Fuente nueva aún no publicada.

GitHub consultado sólo lectura: HEAD local `c4089a2`, rama `feature/landing-page`
sin upstream. `ls-remote` confirma main `3be887850b553c80eaf5410e9f7976afc647081d`
y rama remota `273d9ab844cc2669f3e3504c30c2fb46db54201a`. Coincide main remoto
con origin/main local: divergencia main↔HEAD28/8, rama remota↔HEAD4/8,
merge-base con rama `ca87f97ed8b3047374f929b103c565f4d24803e2`. No PR encontrado
para esa rama (all states). Main: security success, API manual skipped, SonarCloud
failure; rama remota: API manual success, security skipped. GitHub no conoce HEAD
(checks API422), así que no se afirman checks remotos verdes del source local.

No corresponde push directo sobre la rama divergente. Próxima unidad Git propuesta,
pendiente de autorización: reconciliar diferencias con main y publicar una rama de
revisión nueva, luego PR; evaluar rango `origin/main..HEAD` (8 commits existentes)
y delta local explícito11. El merge-base produce393 paths/87024 inserciones/5320
eliminaciones para la historia comprometida: no es un PR de sólo este bugfix.
Versión/commit selectivo, build SPA y deploy requieren sus autorizaciones separadas.
No cambios de refs remotas/locales, stage/commit/push/build/deploy ni configuración.
Marketing1498/cache/events/excluidos quedan bajo comparación hash-only de2100 slots.
Resultado: sólo11 paths de este delta cambian,2089 preservados; HEAD e índice
byte-exactos. Inventario2093 y prueba negativa PASS tras registro explícito de la
omisión Product.jsx de c4089a2, sin cambiar ese source ni ancla/checker/exclusiones.
Autoridad de este delta: `delivery-selection-review.json#tenantLoadFollowup`.

## Cierre conjunto vigente — 2026-12-02, fuente LOCAL sobre220a854

**GO técnico para solicitar autorización de commit selectivo de60 archivos completos:
49 modify/11 add/0 delete.** Autoridad única próxima:
`delivery-selection-review.json:integrationClosure.exactDelta.paths`. Incluye rutas30,
Wompi21 y copy publicado20, deduplicados; NO usar `proposedCommit` histórico contra
b463d89 como selección próxima. El índice sigue vacío y HEAD220a854 intacto.

Revisados los hunks completos contra HEAD de runtime/backend, callers, tests y copy;
se retienen merchant/GET/firma, ownership/membresía, montos y versión congelados,
saldo+ledger+consumo atómicos y recuperación sin segundo checkout. Los cambios de
copy publicados quedan seleccionados explícitamente: no se pierden en un snapshot
futuro. Parser, redirects, login, enlaces y canonical comparten helpers sin nueva
infraestructura. Canonical de `/` con fallback de subdominio corregido: no anuncia
landing apex antes del replace; tres regresiones loading/missing/resolved.

**Gate integral final exit0**, Node22.23.5/Java24, dependencias existentes:
`npm exec --offline --package=node@22 -- npm run validate:vercel`.
Lint global/seleccionado40 cero errores/warnings, inventario2093 y negativos,
boundary51, tipos raíz/backend, API75, backend20/588, P096, reglas20/31/14,
contratos240 (197+43), handlers29/runtime23/events5, histórico14+32,
frontend58/581 y YAML PASS. Primer intento falló239/240 contratos: el router de
fixture de Product aún esperaba compra-exitosa legacy. Corregidas sólo rutas de
fixture, sin reducir asserts de credencial/saldo/token ni conteos financieros.
Log fallido SHA256 `91e9aab81ad171823f51d556a976b6fb4ee68c32d446c23bbae06bc0b2d183da`.
Log final SHA256 `765ab1cb8856440ec23ecad05f02fab307398c3cdd39263c3a7c75084db7bd84`.

Snapshot temporal HEAD+exact60, sin material operativo/marketing:381 módulos fuente
idénticos; lint global/tipos/inventario/boundary/frontend58/581 PASS. No instalación
limpia: node_modules existentes enlazados sólo en scratch. El backend/API idéntico
está cubierto por el gate integral; no se atribuye otra corrida backend al snapshot.
Auditoría AST de imports literales:184 archivos/661 referencias locales,0 faltantes,
0 dependencias cambiadas fuera de60,0 dependencias de marketing. Agregado de pares
ordenados path/SHA256: `822f3af7ffc5c45684345bffa2feb5cce127d9811be107afc04e65844e168474`.
No cubre expresiones dinámicas no literales. Negativo adicional EN SNAPSHOT: fuente
desconocida `src/__unreviewed_integration_negative.ts` bloqueada en check y regeneración;
fixture retirada sólo del scratch. Checker/ancla/criterios permanecen intactos.

### Material independiente preservado y excluido

1.498 rutas exactas registradas con hash/grupo en `integrationClosure.independentMaterial`:
composiciones/assets/config HyperFrames; harness Vite loopback de captura; renders,
capturas/caches/evidencia; editorial/tooling Python. Root package/scripts, Vite,
workflows y consumidores SPA no los requieren. Capture importa la SPA en una sola
dirección, con fixtures; no es entry de producción ni prueba funcional de la app.
No se ejecutaron servidores/captura/render/publish ni se mostraron imágenes/reportes.
Capturas y binarios sólo se inspeccionaron por nombre/hash; no se certifica su contenido.

Única corrección local de ese material: quitar `import React from 'react'` sin uso en
`brag-output-v2/capture/main.jsx`; runtime JSX automático configurado por plugin React.
Se conserva el resto byte-exacto y el archivo entero sigue EXCLUIDO del commit60.
No se agregó ignore de ESLint ni se ocultó fuente de aplicación. Disposiciones por
grupo sólo clasifican las rutas enumeradas; nuevas rutas siguen exigiendo revisión.
Inventario2093 incluye evidencia de exclusiones, no2093 fuentes aprobadas para commit.

### Publicación y próximo paso

El usuario informa que el hotfix API Wompi ya fue publicado, aún sin commit; copy20
tiene custodia histórica de publicación. No se consultó producción para recertificar
ese estado: las afirmaciones antiguas de API sin parche quedan como historia previa.
**Las rutas nuevas `/tienda/{id}` y SEO de esta unidad NO están publicadas por este
trabajo.** No hay URL productiva nueva verificada ni garantía de indexación.

Release de la integración nueva: **NO-GO**, sin build/artefactos/procedencia ni E2E
de dominio/preflight nuevo. Próximo paso finito: autorización explícita de stage+commit
SOLAMENTE exact60. Build y deploy requieren autorizaciones propias posteriores.
No hubo stage/commit/push/build/deploy, hooks, pagos/OTP/avisos reales ni cambios cloud.

Continuidad sin Engram disponible: objetivo cerrar unión y disposición marketing;
logrado gate integral/snapshot verde, exclusión explícita y correcciones metadata/fixture.
Auditoría hash-only de2100 archivos (tomada después de metadata y limpieza React):
2040 fuera de selección intactos desde ese snapshot; React original retenido por hash
reconstruido con su única línea retirada. Cache, events, locks/config y demás excluidos
sin cambios. Auditoría final externa en scratch registra hashes completos de60 y
patches HEAD; review omite selfhash e inventario para evitar ciclo. Después del gate
sólo docs/hashes/inventario se cierran y se repiten checks de integridad/diff.

## Wompi incidente — selección vigente sobre220a854, 2026-12-01

La selección vigente es `delivery-selection-review.json:wompiIncidentFollowup.exactDelta`,
no las listas históricas siguientes ni `delivery-selection.json:proposedCommit` relativo
a b463d89. Base exacta `220a854c012c7f902959ec6393c4f8a8a4663320`.
Son **21 rutas completas:18 modify +3 add,0 delete**: diez source/tests del incidente,
cuatro dependencias/regresiones SPA, contrato reseller y runner de validación, y cinco
documentos/inventario. No hay stage.

Revisión financiera: firma+GET privado oficial para eventos; merchant requerido para
locator de navegador; versión original, referencia, COP y total congelados. Crédito
único de base y ledger determinista atómicos con consumo global environment:ID.
Rechazo anterior no veta aprobación atribuible; una aprobación no se degrada y otro
ID aprobado queda consumido sin crédito extra, con revisión requerida. La procedencia
administrativa es provider_get, no webhook inventado. Cálculo de comisiones intacto.
Auth/membresía y ownership conservados, incluidos cliente sin claims y tenant contrario.

Dependencias revisadas explícitamente: RechargeConditions agrega prop sandbox usado por
WompiPaymentOption; RechargeModal recibe detalle seguro de disponibilidad. Se incluyen
sus hunks completos de soporte y las regresiones ProductionRechargeSupport y
WompiAvailabilityHttp. Los otros cambios de copy del overlay público quedan preservados
fuera de la selección. La SPA publicada contiene20 inputs de overlay sobre220a854;
los hashes originales y comparación con bytes locales están en review.json. La API
publicada sobre220a854 sigue sin este arreglo. No se consultó producción nuevamente.

El primer gate detectó contrato reseller obsolete (esperaba reabrir checkout) y
contador221 frente a240 casos reales: contrato corregido, preservando token/payload,
con afirmación de consulta sin script Widget ni segundo create. Guard exacto240 conserva
43 contratos y197 focalizadas, cero skips/todo. Prueba dirigida240/240 PASS.
Otra corrida detectó gRPC3 exacto en webhook concurrente, con saldo/ledger únicos
preservados. Cuatro regresiones inyectadas: RED94/96, fallan recuperación/agotamiento;
unrelated y sin-emulador propagan. Se reutiliza wrapper transaccional existente de
recargas para liquidación: normaliza sólo code3/details exacto con host de emulador a
ABORTED10 dentro del callback, retry SDK máximo5, sin repetir handler/notificaciones.
El guard P0 pasa a96 casos. No se aumenta timeout ni se permite fallo de concurrencia.
**Gate integral final PASS, exit0**, Node22.23.5/Java24:
`npm exec --offline --package=node@22 -- npm run validate:vercel`.
Backend20/588, API5/75, P0/Wompi96, contratos240 (197+43), frontend57/541,
reglas20/31/14, handlers29/runtime23/events5, histórico14+32, lint global0/0,
tipos raíz/backend, frontera51, inventario589 y negativos/YAML PASS. P0 incluye las
cuatro regresiones nuevas; no hay necesidad de ejecutar un selector omitido.
Dirigido P0 final96/96 y stress settlement20/20, cero fail/skip/cancelled/todo.
El reporte conserva RED original y92/130 previos; no se los presenta como pasada nueva.
RED original reejecutado con source HEAD220a854 y caso sintético base1000/total1893:
segundo ID approved falla con «La recarga ya fue procesada»; helper y prueba intactos.

Candidato temporal **HEAD+selección21**, sin los otros12 inputs de copy del overlay:
typecheck PASS, frontend55/534 y contratos240/240 PASS, con frontend source idéntico al
final. Después sólo cambió backend/P0 por el fix descrito arriba, cubierto por integral.
Dependencias existentes reutilizadas por symlink sólo en scratch; no instalación/build
ni índice temporal/real. Esto verifica independencia funcional del candidato, no un
artefacto publicado ni autoriza perder los12 cambios de copy ya desplegados en un build
futuro: su retención/versionado requiere selección explícita separada, preservada aquí.

Log final `wompi-followup-gate-complete.log` SHA256
`c3b6389609010fede1f498403e67d29d655324807c490fa19a0bb96172a2997a`.
Stress/P0 `wompi-followup-settlement-final.log` SHA256
`6cd58e762f31f1770cbec69278f2c6fa32be62376fcb9db216a8ef560409b484`.
Intermedios conservados: contrato239/240; webhook gRPC3; fixture de consumo estático
colisionaba con otro modo (corregida a ID sintético único); otra corrida backend587/588
por gRPC3 en customerMembership concurrent enrollment. Este último está fuera del delta
y NO se declara corregido: final588/588 sin cambiarlo no certifica no-flaky universal.
No se bajan criterios ni se esconden los intentos fallidos para dar GO de source.
La revisión permite extender el inventario explícitamente, sin modificar checker,
ancla966d00d/base b463d89, negativos ni expected frozen. Hashes completos y patches
contra HEAD en auditoría externa `wompi-followup-final-audit.json` en scratch aprobado;
review omite selfhash/ciclo, inventario hashea review y no se hashea a sí mismo.
Tras el gate sólo se cierran docs/hashes y se repite check de inventario/diff, sin
atribuir nueva corrida de suites a esos cambios exclusivamente documentales.

**GO técnico para solicitar commit local selectivo21; release NO-GO.** Autorización
no concedida por el dictamen; exactDelta y hashes son la única lista próxima vigente.

Release NO-GO hasta secuencia finita: fuente GO → commit selectivo autorizado →
build API+SPA del mismo commit autorizado → publicación del par autorizada → prueba
controlada autorizada. No exige modernización ajena para cerrar este delta. Recuperación
ambigua sin locator puede requerir soporte; retry tras rechazo definitivo es acción
explícita con nueva cotización/referencia. No se revoca un checkout externo ya abierto.
La página rota del proveedor no se atribuye al CSS propio. Sin lecturas productivas,
pagos, fondos, Auth/config, instalaciones, builds ni publicación en esta integración.

Continuidad sin Task/Engram invocables: skill sdd-apply inline; objetivo integrar11 rutas,
revisar dependencias y gate. Alcance ajustado a21 por cuatro dependencias/tests, dos
contrato/runner y cuatro docs de cierre. Preservación de596 hashes iniciales: durante
integración cambian cinco docs, contrato/runner y recharges/P0 test/runner por corrección
reproducida. Todo otro byte previo se compara. Saldo conciliado2200: no se vuelve a operar.

## Cierre conjunto sobre20da1f0 — revisión vigente

Supersede la selección12 y el residual single del bloque siguiente. Integra importer,
regresiones y paquete de contención previamente sin versionar en una selección
exacta contra `20da1f05c899daae8f1af2eb389a763e3c313ce7`, con hashes en
`delivery-selection-review.json:containmentClosure`. La propuesta histórica amplia
del inventario NO es la lista del próximo commit. Los8 recipefiles ya están en HEAD.

Hallazgo de tickets confirmado por código: antes autorizaba tenant de ticket/compra,
pero no servicio/asignación ni vínculo persistido, y escribía en commits separados.
Corrección acotada: Auth fresco por intento, ticket→compra y dueño customer/reseller,
tenant del padre y asignación sold vigente dentro de la transacción; rollback conjunto
cuenta+compra+ticket. Bulk conserva escrituras inline y permisos admin/superadmin;
no modifica inventario bulk, otros handlers, notificaciones ni arquitectura global.

Source manifest/config/helpers/tests y evidencia compacta necesaria se seleccionan
explícitamente. Reportes locales generados y TAP se excluyen/preservan; el digest de
paquete ya no incorpora archivos incidentales y sí incluye tests/runner externos.
No se altera base/ancla del checker, criterios globales ni hashes frozen.

**GO técnico para solicitar commit local selectivo de21 rutas:5 modify +16 add,
0 delete.** No autoriza stage/commit. Gates ejecutados sobre fuentes actuales:

- `npm exec --offline --package=node@22 -- npm run validate:vercel`: **exit0**;
  lint global/seleccionado40, checker con negativos, boundary51, inventario584,
  tipos frontend/backend; backend20/588 (importer24 + tickets18), API5/75,
  frontend53/510, P080, reglas20/31/14, contratos221, handlers29/runtime23/events5,
  histórico14+32 y YAML PASS. Sin skips/todo en selectores validados.
- `PATH="$PWD/tests/security-tools/node_modules/.bin:$PATH" node tests/security-rules/run-containment.mjs`:
  **exit0,512/512**, Node20.19.0/emulador1.20.4; sin omitidos/cancelados.
- `node rules/containment/verify.mjs`: **exit0**, disponibilidad14/14 y guard de
  2 lecturas/9 escrituras/4 helpers; resto de bytes de reglas idénticos al baseline.
- `git diff --check` e índice vacío: **exit0**. Gate completo incluye negativos de
  base coordinada, fuente desconocida aun committed, promoción fuera de alcance,
  tombstone, bytes/patch y metadata. No se cambia código/ancla del checker.

Log integral local `selection-close-gate.log` en scratch aprobado; SHA256
`f21aed091d0333f1b230a7de86bb29b0f3e257acf0428bda161e703047039d53`.
Después del gate sólo se finalizan docs/review/inventario y manifiesto documental;
se reejecuta guard/inventario, sin atribuir a ello una nueva corrida de suites.
Hashes completos de21 y agregado externo en `selection-close-final-audit.json`;
review omite selfhash/ciclo con inventario, que sí hashea review. Los reportes
anteriores excluidos quedan como historia, con sus hashes/source previos intactos.
Cache/excluidos/events/locks/configs activos preservados mediante snapshot hash-only
de590 archivos; sólo4 evidencias generadas excluidas se regeneran por sus runners.
Sin stage/commit/push/build/deploy ni operaciones cloud. Release NO-GO: artefactos de
nueva API/candidato rules y procedencia, Linux/E2E, preflight y política histórica
siguen separados. Auth y Firestore no forman una transacción; importer atómico por
línea, no por archivo, sin idempotencia nueva. No se certifica aislamiento global.

Resumen de continuidad (sin Task/Engram invocables): objetivo integrar selección y
cerrar guard; logrado inventario explícito, corrección tickets y suites verdes.
Hallazgos:19 altas previas incluían evidencia generada; recipe8 ya committed;
ticket single carecía de prueba del padre/assignment. Próximo paso: autorización
local selectiva de21 rutas, luego artefactos/publicación por decisión separada.
Rutas relevantes: accounts.js, importer/ticketInventoryAdmin tests, containment,
tests/security-rules/{containment.test,run-containment}.mjs y estos4 docs de cierre.

## Ajuste createAccountWithProfiles — UPDATED_UNCOMMITTED, validación local

Sobre HEAD conservado `20da1f05c899daae8f1af2eb389a763e3c313ce7`:
`functions/accounts.js` SHA256
`171229fcb232d5356bf876038cfce2cda09b118aea2674898d2a0d13a0166e49`.
Admin SDK omite rules: comparar token tenant contra payload no autoriza el path
del servicio. Ahora consulta Auth actual, rechaza disabled/roles distintos de
admin o superadmin, toma autoridad del servicio y valida payload coincidente.
Revalida Auth y padre antes de escrituras en cada intento transaccional. Admin
same-tenant y superadmin global legítimos conservados; no autoridad de customers.
Cuenta+perfiles atómicos por línea (máximo499 perfiles), counts postcommit y error
genérico sin secretos. Legacy/importación/credenciales/tipos stock conservados.

Comandos exactos bajo Node22.23.5 salvo contención Node20.19.0:

```sh
npm exec --offline --package=node@22 -- npm run validate:vercel
npm exec --offline --package=node@22 -- node tests/security-rules/run-backend.mjs
npm exec --offline --package=node@22 -- npm run typecheck
npm exec --offline --package=node@22 -- npm --prefix functions run typecheck
npm exec --offline --package=node@22 -- npm run test:api
npm exec --offline --package=node@22 -- npm run test:run
npm exec --offline --package=node@22 -- node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/release-readiness.test.cjs
npm exec --offline --package=node@22 -- node tests/security-p0/run.mjs
npm exec --offline --package=node@22 -- node tests/security-rules/manual-validation.mjs membership
npm exec --offline --package=node@22 -- node tests/security-rules/manual-validation.mjs
python3 tests/security-tools/check-workflow.py
node rules/containment/compatibility.mjs --local-inventory
node rules/containment/prepare.mjs
node tests/security-rules/run-containment.mjs
node rules/containment/verify.mjs
git diff --check
```

**Gate integral exit1**, no se lo declara PASS: lint seleccionado40/global,
checker1 y frontera51 PASS; inventario falla `Unreviewed source path:
functions/tests/integration/accountImportAdmin.test.js`. No se regeneró el
inventario masivo ni se incorporaron automáticamente19 archivos de contención.
Checks restantes ejecutados independientemente: backend19/570 (**importer24**),
API5/75, raíz53/510, typechecks, histórico14+32, P080, membership20,
reglas31/availability14, contratos frontend, handlers29/runtime23/events5 y YAML
PASS. Evidencia detallada en `rules/containment/api-import-authorization.json`.

Pruebas nuevas: ataque admin foreign con payload propio frente a padre ajeno sin
writes; admin local/superglobal válidos; padre inexistente/tenant inválido;
payload contradictorio; roles actuales revocados/client/reseller/tenantless,
disabled, anónimo; traslado de padre tras precheck; retry SDK real con abort
inyectado y padre cambiado; rollback tras staging de cuenta+perfiles sin huérfanos
ni contadores falsos; frontera499 y rechazo500 sin partir atomicidad. Primera
corrida182 tuvo5 expectativas HTTP erróneas (400 vs409 y403 vs401), corregidas
contra mapa existente/Auth real, sin relajar denegaciones. P0 inicial no arrancó
por8088 ocupado al paralelizar runners; ejecución secuencial final PASS. Primer
intento de512 rechazó hash de compatibilidad previo; manifiesto regenerado antes
de suite final. No se ocultan esos intentos ni se acreditan como PASS.

Callers y hermano residual documentados en README: sólo modal vía API; rama
single de updateTicketCredentials sigue sin validar padre de inventario, fuera
del importer. Atomicidad por línea, no archivo; reintentar puede duplicar imports.
Auth no es atómico con Firestore aunque se reconsulta en cada intento. Rules
contienen acceso directo; API local corregida contiene ESTE writer Admin SDK.
Ninguno acredita aislamiento global o handler productivo actualizado.

Selección nueva **12 rutas** (10 revisiones +2 altas), lista exacta en evidencia;
8 revisiones corresponden a docs/evidencia del paquete previo de19, sin mezclar
sus19 altas como selección nueva. Cache/excluidos/events, locks/configs activos,
source de reglas13542bytes SHA2bd7e819… y bytes fuera de scope preservados.
Fuente es UPDATED_UNCOMMITTED, no appb203392 ni receta20da1f0 ni bundle anterior.
No build/empaquetado nuevo, stage/commit/push/deploy ni consultas productivas.
Sin Task/Engram disponibles: este cierre conserva goal, decisiones, resultados y
próximo paso. Revisar selección acotada y resolver inventario antes de versionar;
build posterior requiere autorización propia y ref revisado. Publicación rules
requiere autorización separada y revalidación remota reciente. NO-GO release.

## BLOQUE1 — fuente congelada, GO solicitar commit / release NO-GO

Delta vigente26 modify,0 add/delete contra b3f32ca; lista autoritativa en review.json
financialFollowup.exactDeltaPaths. Revisión24 iniciales + recargas/test por defecto
reproducido. P1 emulator-only invalidation corregido y P2 guard de tenant del perfil
en replay corregido con red/green. Dirigidos recargas119/119 + financieras171/171,
cero skip/todo, log tool_22e87b843001FpK20c7NKI14Jx. No timeout aumentado.

El agotamiento inyectado inicialmente excedió5s por backoff aleatorio del SDK; sólo
ese fixture pone demora de backoff0, conservando runner real/cinco intentos y deadline5s.
Concurrencia natural usa SDK/backoff normales; no se ofrece garantía universal no-flaky.
Release NO-GO: históricos/cutover fin2_, artefactos/procedencia, E2E dominio/preflight.
Build futuro exige autorización propia, fuente congelada, entorno público y receta
verificados; deploy requiere autorización separada. Sin Git ni producción.

Gate integral final exit0, una corrida tras las correcciones:
`npm exec --offline --package=node@22 -- npm run validate:vercel`.
Backend18/546, API5/75, raíz53/510, P080, reglas20/31/14, contratos221,
handlers29/runtime23/events5, histórico14+32, lint global/seleccionado40, tipos y
checker PASS. Log tool_22e8b1f46001y0dZMw9OwIePcZ, SHA256
38089a1cc56e15eae8a1a19e102e8ed8a0e961f5809ef3c9dfc28994cccff20e.
68 preservados y events intactos,528 restantes byte-exactos de543 previos (15
explícitamente ampliados),8 pares manifest/lock iguales. Auditoría final externa
block1-final-audit.json hashes26 completos/patches HEAD y agregado sin ciclo;
inventario hashes25 más su entrada sin selfhash. Selección26 es independiente de
la propuesta histórica amplia del inventario. Runtime/tests no cambiaron después
del gate; sólo cierre documental/inventario. HEAD b3f32ca e índice vacío.
**BLOQUE1 listo para autorización Git selectiva de26 rutas; no ejecutada.**

## Bloque financiero durable — GO técnico LOCAL sobre b3f32ca / release NO-GO

**Gate integral FINAL exit0**, Node22.23.5/Java24/emulador1.20.4:
`npm exec --offline --package=node@22 -- npm run validate:vercel`.
Backend18/540, API5/75, raíz53/510, P080; reglas20/31/14, contratos221,
handlers29/runtime23/events5, histórico14+32, checker y lint global/seleccionado40
sin errores/warnings, typechecks PASS. Log `tool_22e76f6dd001o46t5k9n0IzUZ9`, SHA256
`62dffb01cf66c157e79bf8a7aeaee0523bee0d724768df38a3896f49e2281a82`.
Es working tree con dependencias locales, NO nueva instalación limpia ni HEAD.

Selección24 modify,0 add/delete en review.json financialFollowup. Auditoría local
SHA256:68 preservados intactos; de las543 rutas antes no seleccionadas,13 pasan
explícitamente al alcance y530 siguen byte-exactas; otras7 del bloque previo que
no se modifican también intactas. Events y8 pares manifest/lock sin cambios.
Índice vacío, HEAD preservado; no stage/commit/push/build/deploy. Evidencia final
en apply-progress y auditoría temporal financial-durable-audit.json, sin copiar
contenido de excluidos. Tras el gate sólo se actualizan docs/inventario/evidencia.

**Límite de verificación conservado:** hubo tres fallos gRPC3 en la prueba concurrente
de recargas no modificada; el verde final NO los repara. También hubo timeout de
compras sin lease (corregido, seis muestras finales1072–1105ms y bulk1089ms), contador
membership19→20 y fixtures Auth de diamantes corregidos. Fallos/logs completos en
apply-progress. No se subieron timeouts ni se aceptaron skips/todo.

HEAD de partida `b3f32ca0a847ae1de40d1618cd77a0e130d27ead`; índice vacío.
Este bloque supersede las limitaciones de cache financiera/bulk de los encabezados
históricos siguientes para solicitudes nuevas `fin2_`. Diseño detallado en
`openspec/changes/migracion-functions-vercel/design.md` → Financial durability.

Recibo permanente backend-only, binding actor/tenant/operación/payload y resultado
financiero mínimo, SIN secretos/TTL. Commit único con saldo/stock/compra/ledger.
Replay valida ownership/asignación antes de entregar credenciales. Cache24h deja
de ser autoridad financiera; compras/diamantes ya no usan withIdempotency genérico.
Bulk revalida tenant/activo/servicio/autoridad/contadores dentro de transacción.
Claves pendientes estables en adapters SPA; API requiere clave. Legacy sin prueba
del binding/resultado falla cerrado, sin convertir historial ni elegir backfill.

Evidencia parcial ejecutada Node22: backend inicial508/508; ampliado534/534,
18 suites sin skips/todo; frontend focal24/24, typecheck frontend/backend y lint
global PASS. Pruebas HTTP/Auth/Firestore reales con externos sustituidos incluyen
409 exacto, cache TTL/deletion, precio cambiado, UID/operación/servicio/beneficiario,
postcommit links/avisos/respuesta perdida, rollback recibo y revocación bulk.
Este historial parcial queda supersedido por el gate final540 del encabezado.

Release sigue NO-GO: cutover API/SPA debe contemplar clientes viejos que serán
rechazados; E2E dominio, artefactos/procedencia, preflight y política histórica
siguen separados. Sin stage/commit/push/build/deploy ni producción. Firebase
Auth/Firestore + compute Vercel; sin requisito de billing Functions.

## Revisión final del delta técnico — GO commit local, pendiente autorización

Revisión contra `966d00dbd15bb9694e6f17401d3a360c30636598`: **18 rutas exactas,
17 modify + 1 add**, ninguna eliminación. Selección y SHA256 versionables en
`delivery-selection-review.json` → `technicalFollowup.exactDelta`. El inventario
de base original sigue proponiendo344; NO es la lista del próximo commit.

La revisión encontró y corrigió una brecha reproducida del checker: dos JSON
editables podían acordar una base nueva y regenerar verde. Ahora base, alcance
previo y tombstones se anclan al inventario committed966d00d. Una entrada forjada
en el manifiesto no amplía scope; una ampliación exige additionalReviewedPaths
explícito. El checker es integridad local, no firma de aprobación humana: cambiar
su código o el documento de revisión sigue requiriendo revisión selectiva.

Verificación adicional Node22: fixture del checker y tres diagnósticos aislados
de idempotencia4/4; emuladores compras/idempotencia/membresía3 suites101/101, cero
skips/todo, incluyendo ledger bulk, contención y rollback de dos perfiles; lint
de las tres fuentes modificadas en esta revisión PASS; exports SDK bajo condición
browser34 y React ESM PASS, sin inicializar servicios. Gate integral anterior y
ocho locks comprobados; sólo checker/tests y evidencia cambian desde ese snapshot,
sin repetir todo el gate. Detalles y límites en el encabezado de review.md.

Límites preexistentes verificados: cache postnegocio puede perder el resultado y
permitir otro débito; documento vencido retenido produce timeout hasta30 sleeps
de1s (más I/O), borrado permite reutilizar clave. No hay identidad permanente ni
binding actor/payload. Bulk conserva prechecks de tenant/activo del reseller y
tenant del servicio fuera de la transacción; su lectura transaccional del reseller
revalida saldo, no esos campos. No se certifica revocación bulk concurrente.
Son riesgos de diseño ya presentes en HEAD, separados del traslado atómico del
ledger. Fuente local GO bajo ese alcance; release sigue NO-GO por los bloqueos
de artefactos/procedencia, E2E dominio, preflight y reconciliación histórica.
Índice vacío;68 rutas preservadas comprobadas; sin stage/commit/push/build/deploy.

## Bloque técnico postcommit — fuente local, 2026-11-30

Fuente committed de partida: `966d00dbd15bb9694e6f17401d3a360c30636598`,
padre `b463d89a5c5f4be8d268f1e3d4ae7805282fbf13`. Las correcciones siguientes
son **modificaciones locales sin versionar**, no evidencia de que ese SHA ya las
contenga. Supersede las limitaciones de checker/instalación/carrera de R6; preserva
la selección original y toda la historia de abajo. Índice vacío, events intacto.

- **Checker:** reproduce fallo postcommit `.env.example`; ahora usa la base
  inmutable registrada y contrastada con review.json, no HEAD. Conserva origin,
  dispositions y tombstones relativos a esa base. Verifica SHA256 de bytes y de
  diff binario/hunks para rutas existentes en base, además del manifiesto completo.
  Mantiene la convención original: el manifiesto se lista SIN selfhash. No genera
  una nueva base ni re-hashea candidatos históricos de release. Altas desconocidas
  y cambios de rutas antes sin cambios requieren disposición explícita; regenerar
  no los incorpora automáticamente. Las exclusiones pueden faltar en un snapshot
  limpio: se preserva su evidencia de rutas, sin leer ni copiar sus contenidos.
- **Instalación limpia:** ocho `npm ci --ignore-scripts --no-audit --no-fund`
  exit0 bajo Node22.23.5 en snapshot independiente, locks SHA256 intactos. Sin
  node_modules prestados/symlinks externos; sólo el link file del SDK dentro del
  snapshot. Peer incompatible reproducido con Firebase10.14.1 (`npm ls` exit1),
  corregido con rango `^11.10.0`, lock11.10.0: satisface SDK11/12 y adapter2.1.1.
  No se amplía peer generado ni se usa force/legacy-peer-deps. Cambios del lock
  limitados a Firebase y su cierre/deduplicación transitiva, sin update masivo.
- **Compras:** read-lock→write-lock del claim transaccional demoró2–3.5s, frente a
  débito18–28ms, más polling1s. `DocumentReference.create` usa la precondición atómica
  exists:false: sólo gRPC6 significa claim perdido; errores ambiguos propagan sin
  operación. Lee resultado antes del primer sleep, conserva espera máxima30s.
  Saldo/inventario/compra/ledger se escriben en la misma transacción (single/bulk),
  no después de crear links. Pruebas de claves iguales/distintas, stock1/2 y error
  de ledger comprueban cantidades, IDs, saldo exacto y rollback. No se sube timeout.

**Reproducción acotada:**12 muestras naturales anteriores pasaron (1062–4562ms);
no se atribuye retrospectivamente el fallo histórico exacto sin su traza. Con
1000ms de scheduling controlado en fixture, mismo deadline5000ms: antes4/4 timeout,
después4/4 PASS (2102–2982ms). Es diagnóstico filtrado, NO un gate sin skips.
El gate completo ejecuta todos sus selectores sin skips y valida con dependencias
recién instaladas. Comandos, logs, resultados finales y límites: encabezado de
`delivery-selection-review.md` y apply-progress del bloque postcommit.
Pasada final efectiva **exit0,278.39s**: backend506/API75/P080/raíz505, lint global
y typechecks, reglas/contratos/histórico/checkers PASS. Unitarias adicionales149.
495 fuentes + manifiesto iguales al snapshot;68 exclusiones/events/cache/históricos
coinciden con los hashes preservados de entrega342. Después sólo se actualiza esta
evidencia documental y el inventario. **Correcciones locales verificadas; release
NO-GO separado.**

**Límites conservados:** hooks de instalación no ejecutados: esbuild (selección de
binario, funciona con optional precompilado en estos tests), protobufjs (aviso de
versiones), Firebase util (autoconfig ambiental), fsevents/re2 nativos. Ninguna
compilación nativa fue necesaria para este gate; no se certifica su uso futuro ni
Linux/Java21. SDK core CJS y React ESM cargan sin red; React CJS falla porque el
adapter upstream sólo exporta import/types. No hay consumidor SPA de ese SDK fuera
de los generados; no se cambia la API generada para ocultarlo. Persisten avisos
deprecated de npm y testTimeout ignorado de Jest, sin silenciamiento. La cache
genérica de idempotencia sigue24h y su resultado se guarda postbusiness: no ofrece
exactly-once permanente ante errores postcommit/expiración. No se agrega outbox.

**Fuente != release:** no build, artefactos, E2E remoto ni publicación. Siguiente
paso finito: revisar el delta local exacto sobre966d00d y su evidencia, decidir el
contrato React CJS si se pretende consumirlo y solicitar autorización Git/build
por separado, con procedencia y variables públicas verificadas. Los bloqueos de
release/E2E/preflight/históricos descritos abajo siguen vigentes.

## Estado vigente R6 — selección cerrada, pendiente autorización Git

Supersede HOLD Cypress/paquetes en los registros anteriores. Cypress34 excluido y
preservado como archivo histórico incompleto; root package/lock seleccionados sin
dependencia activa Cypress. Los aliases legacy open/staging/production imprimen
frozen, sin navegador ni destinos remotos. Playwright sigue fail-closed.

Inventario553:155 sin cambios,341 candidatos,57 excluidos,0 HOLD. Propuesta exacta
de **342 cambios versionables** en `delivery-selection.json:proposedCommit.paths`:
incluye el propio manifiesto, omite las155 rutas sin cambios y todos los excluidos.
Hashes son bytes locales, no Git sourceSHA ni certificado de artefactos. La revisión
actual y sus límites están al inicio de delivery-selection-review.md. No hay stage,
commit ni push autorizado. Events independiente intacto.

Lock-only offline/ignore-scripts exit0; aviso peer Firebase del SDK generado ya existe
en HEAD y no tiene consumidor runtime SPA identificado. No se actualiza Firebase
mayor ni se afirma instalación limpia. Packaging/build y release mantienen sus gates.
Los cinco avisos whitespace se corrigen sin modificar semántica de reglas; guard
conserva fixture histórica y comparación exacta con dos deltas whitespace explícitos.

Gate final Node22 `npm run validate:vercel` exit0: backend484, API75, P080,
frontend505, contratos221, reglas19/31/14, histórico14+32, lint/typechecks/checker.
Primera pasada falló un timeout5000ms de compra concurrente y fue interrumpida por
la herramienta120s; segunda completa pasó sin cambiar tests (caso4292ms).
No se declara resuelta esa intermitencia. Ver evidencia/logs y límites en review.md.
Imports locales894 sin dependencias de cambios excluidos;8 locks consistentes;
aliases frozen3/3 y E2E sin entorno exit1 antes de browser. Diff --check exit0.
342 rutas =152 modify/188 add/2 delete. HEAD b463d89, índice vacío, status282,
events intacto. **GO para solicitar commit selectivo de fuente con estos límites;
NO-GO release**, sin autorización implícita de Git/build/publicación.

## Estado vigente — cierre de hallazgos autorizado

Gate integral local exit0: backend484, API75, P080, raíz505, contratos221,
reglas19/31/14, handlers29, runtime23, events5; lint/typecheck/checker PASS.
Procedencia: la receta ca87f97 no satisface los expected del candidato; sólo la
reconstrucción a92aff75+overlays pasa. Se conserva rechazo negativo de ambos drifts
(ca87f97 y fuente actual), sin regenerar golden hashes ni acreditar artefactos.

Ver el encabezado actualizado de delivery-selection-review.md/json para los cambios
R1/R3/R4/R8 y evidencia nueva; las secciones siguientes preservan historia. Las reglas
activas cierran lecturas públicas accounts/perfiles, sin promover CONTRACT completo.
Perfil histórico permite contacto ante pending tipado; finanzas conservan autoridad.
Preferencia email sólo booleano dueño. Inspector frozen tiene modo histórico explícito,
hashes anteriores intactos y prueba negativa de drift dentro del gate actual.

Inventario553 conserva rutas y verifica disposition/reason;337 candidatas originales,
155 ya en HEAD,23 excluidas,36 HOLD (Cypress34 + root package/lock). No seleccionar
root package sin resolver ese acoplamiento. Selección sigue condicionada, no autoriza Git.

Referencia Vercel vigente: gate fuente `npm run validate:vercel` con lint/typecheck,
API/backend/P0/reglas/contratos y frontend raíz, boundary/inventario/readiness actuales,
más regresión del inspector histórico. PASS inspector no significa releaseReady.
`operator-artifacts.md` es HISTÓRICO, no receta de artefactos del árbol actual.

Publicación futura: API → SPA → rules/índices revisados, todos ligados al mismo ref y
con rollback seguro; E2E/preflight/artefactos y autorización separados. Si el remoto
expone credentials, cuarentena verificada previamente para toda esa ventana: no
iniciar el orden sin contención y no reabrir permisos públicos para clientes viejos.
No se verificó ni cambió el remoto. Reconciliación histórica permanece pendiente,
sin backfill elegido. T8.9 y release NO-GO siguen separados del cierre local.

## Revisión de selección posterior a L48 — NO-GO commit completo

Ver [revisión de selección](delivery-selection-review.md) y su
[manifiesto de disposiciones](delivery-selection-review.json). Sobre las551 rutas
iniciales:155 ya en HEAD sin cambios,332 candidatas core,41 hold,23 excluidas;
no hay aprobación automática. Reportes Auth/operativos quedan fuera del commit
propuesto aunque el inventario conservador aún los enumere. Dos documentos nuevos
de revisión elevan el inventario a553; se preservan todas las entradas previas.

Revisión reprodujo3/14 fallos en release-readiness congelado (fuera de validate:vercel),
lecturas legacy inseguras, preferencia emailNotifications denegada por reglas activas
y bloqueo UX de históricos por bootstrap. Corregido sólo filtro isActive string→bool
en Admins con SDK real antes/después,29 tests focalizados PASS y typecheck/lint local
PASS. No se repite ni se extiende el verde L48 a verificadores que no ejecutó.
NO-GO para pedir commit completo hasta disponer los hold y cerrar selección;
release mantiene sus propios bloqueos. Sin stage/commit/push/build/deploy.

## Actualización L44–L48 — carrera reseller y lint global

**Fuente local PASS:** `npm exec --yes --package=node@22 -- npm run validate:vercel`
completo exit0, ahora incluye `npm run lint` global sin errores/warnings. Frontend
completo separado **53 archivos/501 tests**, unitarias backend **13/149**, soporte
Auth/IMAP aislado **2/42**. Backend del gate **17/484**, API75, P080, frontend
contractual221, reglas17/31/14, handlers29, HTTP23 y events5. Detalle y fallos previos
conservados en apply-progress L44–L48. Esto supersede sólo el estado vigente de
lint/carrera de L39–L43, cuya evidencia histórica permanece abajo.

Carrera reproducida con cuatro montos simultáneos: gRPC **3**, details exacto
`Transaction is invalid or closed.`. SDK Firestore instalado sólo considera code3
retryable si message contiene `transaction has expired`; no es el conflicto de
negocio esperado. `functions/admin.js` normaliza únicamente esa respuesta exacta
con host de emulador, **dentro del callback**, a ABORTED10 para el retry acotado
existente del SDK (cinco intentos). No reinicia handlers ni avisos postcommit.
Ambos escritores revalidan autoridad/membresía en cada intento y mantienen ledger
permanente/crédito atómicos. Fallos distintos y rama sin emulador propagan; agotamiento
no acredita. Pruebas conservan IDEMPOTENCY_CONFLICT exacto, no aceptan cualquier error.
12 muestras x4 montos y tres carreras customer/reseller pasan en la pasada final;
no se promete ausencia universal de intermitencia ni se atribuye un error completo
al fallo histórico cuyo diagnóstico sólo mostraba undefined.

Lint: se corrigieron unused/catches/tipos/fixtures y dependencias estables de lectura,
sin nuevos ignores ni relajación global de reglas. Una excepción **puntual**
`prefer-rest-params` documenta `gtag` en analyticsPrivacy: conserva el protocolo
IArguments del queue existente, en vez de cambiarlo para satisfacer estilo. No
suprime reglas de seguridad/hooks/tipos ni cambia max-warnings0. Se retiró un disable
unused en MisServicios. Extraer helpers no-componentes conserva weak ownership de
Wompi; limpieza de refs conserva contadores vivos, no snapshots que permitan respuestas
tardías. Poll QR cancela kickoff/interval y descarta resultados tras cleanup, con
regresión específica. Tests analytics fijan measurement ID sintético y settings mock;
no dependen de env local real ni contactan GA.

Selección actual: **551 rutas =309 tracked +242 untracked**, mismas dos eliminaciones
previas. Única ruta añadida a la selección por este bloque: `src/utils/wompiSession.ts`,
importada por RechargeModal/WompiPaymentOption, depende de auth y tipos/widget locales;
sin dependencia npm nueva. Revisados alcance de helpers/tipos/callers afectados,
tests y gates, cierre API51 y pares package/lock; SDK file local y events independiente
se conservan. El inventario sigue conservador: **no aprueba automáticamente las otras
550 rutas ni sus hunks previos**. Snapshots review/sources reciben sólo anotaciones
de tipos/unused para lint; patches/manifiesto histórico no se regeneraron ni se
presentan como evidencia del working tree actual. Gate activo no ejecuta esas copias.
No snapshot limpio instalado/paquete construido en este bloque.

**Siguiente paso finito:** revisar explícitamente los hunks previos de la unidad551
y decidir alcance de un eventual commit local; su ejecución necesita autorización.
Release sigue bloqueado por E2E dominio, artefactos/procedencia, preflight remoto y
política de históricos. T6.5 cierra sus checks fuente; T8.9 no se completa por esto.
HEAD b463d89, índice vacío, events intacto. Sin build/deploy/stage/commit/push.

## Contrato de validación

HEAD inicial `b463d89`, índice vacío. El árbol masivo previo es trabajo del usuario.
Este cierre no autoriza build, deploy, stage, commit, push ni ejecución remota.
No se dispone de Task/Engram: se ejecuta skill sdd-apply inline y se registra aquí
y en apply-progress. Los resultados finales se anotan en apply-progress, no se
infieren de ejecuciones históricas ni de los contadores del workflow.

## Entorno reproducible (sin rutas de usuario)

Node **22** (`.nvmrc`), npm, Java **21+**, Python3 con PyYAML. En CI se usa Java21;
Java24 local no demuestra compatibilidad de ejecución Linux/Java21.
Siete pares package/lock: raíz, api, functions, tests/security-tools,
tests/security-rules, tests/security-frontend, tests/security-p0.
Instalación preparatoria, si faltan dependencias:

```sh
nvm install
nvm use
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix api --ignore-scripts --no-audit --no-fund
npm ci --prefix functions --ignore-scripts --no-audit --no-fund
npm ci --prefix tests/security-tools --ignore-scripts --no-audit --no-fund
npm ci --prefix tests/security-rules --ignore-scripts --no-audit --no-fund
npm ci --prefix tests/security-frontend --ignore-scripts --no-audit --no-fund
npm ci --prefix tests/security-p0 --ignore-scripts --no-audit --no-fund
PATH="$PWD/tests/security-tools/node_modules/.bin:$PATH" firebase setup:emulators:firestore --project demo-ejstore-rules-stage1 --config firebase.security-rules.json --non-interactive
npm run validate:vercel
```

Alternativa portable cuando nvm no está cargado: `npm exec --yes --package=node@22
-- npm run validate:vercel`. Descarga/reutiliza Node desde npm y lo pone en PATH;
el gate no instala runtimes ni dependencias. El JAR oficial 1.20.4 debe existir en
`$HOME/.cache/firebase/emulators/`. Puertos loopback libres: runners comprueban
sus puertos; backend usa 8088/9098/4408/4508/9158. Proyectos demo, HOME temporal,
loopback-only y proveedores sustituidos; sin credenciales ni notificaciones reales.

## Inventario versionable y autonomía

`docs/delivery-selection.json` lista exhaustivamente la unidad **conservadora de
fuentes completa**, con origen tracked/untracked y eliminaciones. No pretende
separar automáticamente hunks previos ni atribuirlos a este cierre. Incluye tipos,
assets, configs, locks, tests y planes necesarios; los locks raíz/api/functions
son parte inseparable de la migración. El SDK local `src/dataconnect-generated`
es dependencia file del root y se conserva. `events` tiene su propio par y receta;
su inclusión documental no lo convierte en dependencia de compute Vercel.

```sh
node scripts/delivery-inventory.mjs          # regenerar después de revisar alcance
node scripts/delivery-inventory.mjs --check  # detecta altas/bajas y locks faltantes
node scripts/vercel-source-boundary.mjs     # clausura real desde api.cjs
```

El manifiesto excluye env reales/credenciales, node_modules, dist, caches Firebase,
reportes, bytecode y snapshots SELECTION históricos. No lee sus contenidos. Es un
inventario de rutas, no un escaneo de secretos ni una prueba de instalación limpia.
SELECTION* antiguos preservan su evidencia congelada y no son autoridad actual.
Los patches/sources de review históricos permanecen como documentación de revisión,
no como fuentes ejecutadas del gate actual. No se regeneran ni aplican al índice.

## CI/CD y protecciones

Los cuatro workflows son `workflow_dispatch`, `contents:read`; CI conserva lint
global raíz y backend con fallo real. security-compatibility usa el gate fuente
compartido, más sus preflights de objetos Git/cold-start/legacy existentes. CD y
legacy CI/CD son no-op explicativos, sin secrets, targets, builds ni publicación.
El checker offline valida todos los YAML y esta cuarentena. No se ejecutó dispatch.
La raíz firebase.json ya no declara compute/emulador Functions; un guard lo exige.
.vercelignore excluye la receta events del upload sin modificar sus archivos.

Resultado histórico L39–L43: validate:vercel completo exit0 con Node22.23.5/Java24;
40 archivos lint limpio, API75, backend465, P080, frontend221 y gates de reglas/
handlers/HTTP/events verdes. Detalles y comandos: apply-progress L39–L43.
Se registró una falla intermitente de carrera reseller en una pasada intermedia,
sin causa raíz demostrada; las pasadas finales verdes no la dan por reparada.

Protecciones efectivas de main, required checks, environments y Git integration
de Vercel **no verificadas remotamente**. YAML local no demuestra que main esté
protegida ni que una Git App no genere previews. Antes de solicitar push, revisar
estas configuraciones con acceso remoto de lectura autorizado; deshabilitar
automatismos requiere aprobación independiente. No se inventa su estado.

## Fuente vs release

`validate:vercel`: lint global y seleccionado sin warnings, boundary/inventario, typecheck,
API, backend real aislado, P0/Wompi, membership/rules/handlers/frontend/HTTP/events
fuente y readiness. Readiness puede pasar como inspector y concluir NO-GO release.
No ejecuta build, artefactos, staging ni navegador de dominio.

**Bloqueos de release:** lint global182/32 era la baseline L39–L43, cerrada en
L44–L48 con cero errores/warnings. T8.9 conserva requisitos post-cutover pendientes.
E2E dominio pendiente: `test:e2e`
ahora ejecuta Playwright y falla ante entorno ausente, cero tests, skips o flaky.
Requiere E2E_STAGING_URL y E2E_DOMAIN_AUTHORIZED=1 con autorización separada para
datos/avisos staging, fixtures/OTP y credenciales de prueba. Las specs actuales
tienen skips opt-in: no certifican integración completa. `e2e` es diagnóstico local;
`diagnostic:e2e:frozen` sólo describe Cypress congelado. No usarlo como gate.

Unidad release futura: API Vercel + SPA Firebase Hosting construida con
`VITE_API_URL=https://<API verificada>` (no derivar de projectId ni asumir same-origin
en Hosting) + reglas/índices compatibles, procedencia y hashes ligados al mismo ref.
Primero API, luego SPA, luego rules revisadas; matriz de compatibilidad/rollback,
gates B8 y observación siguen obligatorios. No hay receta nueva ejecutable de deploy.
`events/` es independiente. Firebase billing no es requisito del cierre fuente.
Históricos sin autoridad siguen `MEMBRESIA_PENDIENTE`, sin backfill ni exclusión.

## Criterio finito para la próxima autorización

1. Revisar y aprobar la unidad de fuentes listada (incluidos cambios previos),
   actualizar inventario ante cambios y verificar índice vacío/HEAD.
2. Conservar lint global y suites fuente verdes; L44–L48 documenta su cierre local.
3. Solicitar **commit local** explícito sólo con alcance aprobado y evidencia exacta.
4. Solicitar **build** por separado con ref limpio/procedencia, variables públicas
   verificadas y plan de auditoría de artefactos/secretos. E2E dominio, preflight
   remoto y deploy necesitan otras autorizaciones; build no las concede.
