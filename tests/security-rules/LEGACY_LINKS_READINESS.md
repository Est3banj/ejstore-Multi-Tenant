# Enlaces históricos: planificación local y secuencia CONTRACT

> **Estado vigente: “Matriz operativa única de corte”, al final.**
> Esa matriz supera los estados históricos de disponibilidad y compatibilidad de
> los apartados anteriores. El inventario de datos conserva su hora de snapshot:
> dos enlaces vencidos; no se volvió a consultar la base en este cierre.
> **Continuación vigente: delta source implementado y verificado**, al cierre de
> esa misma matriz. El paso1 está cerrado; release/CONTRACT sigue NO-GO.

## Estado de esta unidad — 2026-11-28

**GO herramienta offline sintética. STOP lectura/migración productiva y CONTRACT.**
Base verificada: `2aec04aa3a9a3fb6fc88be0742802440c4a872df`.
No se consultaron datos, sesiones ni configuración remotos. La evidencia previa
de Vercel/prod está en STAGE4; no se presenta como una nueva observación remota.

Ejecutar desde la raíz, sin instalar dependencias ni cargar configuración:

```sh
node tests/security-rules/legacy-links-dry-run.cjs --dry-run --synthetic
node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/legacy-link-plan.test.cjs
node tests/security-rules/contract-dry-run.mjs --dry-run
node tests/security-rules/expand-readiness.mjs --dry-run
```

La CLI acepta **solamente** `--dry-run --synthetic`. No acepta archivos externos,
proyecto, host, export, apply ni flags adicionales. Ignora env de proyecto/ADC;
no importa Admin, config, dotenv ni SDK de red. No hay código de escritura ni
endpoint de migración. No conecta al demo personal ni necesita otro emulador.
La fixture fija tiene **6 enlaces ficticios: uno de cada clase**. No son conteos
de producción. El tiempo `asOf` es fijo para reproducibilidad, no la hora actual.

## Contrato del planificador

`legacy-link-plan.cjs` recibe `{project, now, links, documents}`. Admite sólo
proyectos `demo-*`, tiempo explícito, hasta 10.000 links/100.000 documentos por
invocación. Esos límites no prueban capacidad/completitud de un inventario real.
`documents` es una lista `{path,data}` de metadatos; duplicados no se sobrescriben
silenciosamente para decidir una reparación. Sólo se consultan claves exactas.
No hay búsquedas globales, por email/nombre, ni normalización de IDs a otra ruta.
El namespace soportado es exclusivamente `purchases/{purchaseId}`; un recibo
`purchaseId_i` o de otro tipo NO se interpreta como ID del documento de compra.

| Clase | Interpretación y acción de esta unidad |
| --- | --- |
| `already-safe` | Referencias canónicas, estado, expiry y asignación verificados; patch de metadatos vacío. NO certifica ausencia de plaintext. |
| `repairable` | Un único vínculo autoritativo compra/fila/asignación permite completar referencias o expiry derivado autorizado; patch sólo en memoria. |
| `expired` | Expiry en/pasado `asOf`, estado expired o TTL canónico ya consumido. No patch. |
| `revoked-or-invalidated` | Link revocado, compra inactiva, tenant deshabilitado, cuenta invalidada, asignación cambiada o padre explícitamente vencido. No patch. |
| `manual-review` | Falta prueba, ambigüedad, tipo/fecha inválida o contradicción. No patch. |
| `orphan` | Compra/recurso referenciado ausente del snapshot suministrado. NO prueba borrado real si el snapshot es incompleto. No patch. |

La prueba de cada campo reparado conserva ruta/fila fuente y ruta de asignación
en `provenance`, **sólo en memoria**. El plan no lleva ID bearer crudo ni permite
aplicar cambios: una futura fase necesitaría un mapeo privado autorizado y
revalidación transaccional de la prueba, estados y precondiciones antes del write.
No serializar el objeto interno: contiene IDs de referencias. Sólo
`auditSummary(plan)` es apto para reporte: hashes SHA256 con namespace de proyecto
para link/tenant, códigos constantes, conteos y nombres de campos del diff.
Los buckets de tenant usan el tenant declarado del link hasta verificar la compra;
`unknown` señala ausencia. No atribuir esos buckets preliminares a un tenant real.
Los hashes son pseudónimos, no una garantía de anonimato para IDs de baja entropía.

### Formatos reales examinados

- HEAD y working tree: `publicLinks.js`, `inventoryService.js`, `purchaseService.js`
  idénticos. Single usa compra como recibo; bulk guarda `profiles[].accountId`,
  `profileId`, `assignmentId`, y el perfil actual guarda ese **recibo**, no el ID
  del documento padre. `soldTo` debe coincidir exactamente con customerId.
- Writer automático anterior a la corrección (`d0644bc7`): deduplicaba por email,
  guardaba `accountId=profile.profileId || ''` e índice del array deduplicado.
  Por eso un índice legacy no es prueba de identidad de perfil bulk.
- Cliente anterior `MisClientes`: guardaba `accountIds[idx]` y serverTimestamp;
  no prueba que ese índice señale el mismo perfil comprado.
- El alias `accountId=profileId` sólo se admite si el proveedor de evidencia
  certifica `provenance.format='legacy-auto-v1'`, coincide con una fila única y
  compra/padre/perfil/owner/recibo actuales cierran. Nunca inferir ese formato
  por fecha, email o sólo porque falla el selector canónico.
- Filas bulk sin padre/recibo suficiente quedan para revisión. Esta versión no
  reconstruye compras desde escaneos de inventario ni inventa assignmentId.
- Servicio oculto/inactivo en catálogo no revoca una compra vendida activa.
  El tenant, servicio, cuenta, perfil y reseller deben pertenecer al scope probado.

### Tiempo y no resurrección

Expiry explícito válido se conserva literalmente, sin sumar días ni sustituirlo
por `now+30d`. Date, SDK Timestamp y cadenas ISO UTC estrictas son soportados;
fechas normalizadas inválidas, números, errores de conversión y fechas sin hora
fallan cerradas. El instante exacto de expiry ya está vencido.

Sólo si expiry falta/null y el origen certifica externamente
`provenance.createdAt='verified-server-timestamp'`, puede proponerse
`createdAt + 30 días` (política `verified-creation-plus-30d-v1`). No basta con
que el valor parezca Timestamp: hay que probar su procedencia. Si createdAt no
es verificable, está en el futuro o el TTL canónico ya venció: no reparación.
No se aplica la duración del plan de compra como TTL del link. Expiry explícito
de compra/cuenta/asignación se chequea independientemente. Sin expiry de compra
no se inventa uno. Revocación/inactividad/reasignación jamás produce patch.

Presencia de secretos es `not-inspected` en todas las referencias verificadas.
El plan enumera borrados **futuros** incondicionales de campos legacy conocidos,
incluyendo token duplicado y credential/PIN. No supone que no existan ni lee sus
valores. El borrado requerirá autorización propia y publicación compatible;
esta unidad no modifica, elimina, rota ni reemite ningún enlace.

## Adquisición de metadatos: gate pendiente, no implementado

`legacy-link-metadata.cjs` es un proyector de objetos **ya locales**, NO una
protección de lectura Firestore. Su test con getters que arrojan verifica que
no evalúa credential/email/PIN/token/names; no demuestra una proyección remota.
No existe adaptador SDK ni se afirma haber probado fieldMask con emulador.

Un futuro adaptador, autorizado por separado, deberá probar antes de cualquier
lectura: target explícito, permisos, límites/paginación, snapshot completo,
allowlist de campos en la solicitud SDK y joins por rutas exactas. Nunca descargar
documentos privados completos para sanitizarlos después. Cuentas/perfiles sólo
necesitan tenantId/status/soldTo/purchaseId/assignedAt/expiresAt, no credenciales.
No consultar Wompi, IMAP ni proveedores.

**Bloqueo identificado:** los writers actuales guardan `profiles[]` con
referencias **y credential/profilePin**. Seleccionar `profiles` completo en una
compra obtiene secretos. Este proyector offline no vuelve segura esa consulta.
No se implementó una lectura remota de ese array ni se prometió una máscara
SDK para proyectar sus elementos. Hasta demostrar una fuente autorizada sólo
de referencias y su procedencia, esas cohortes NO están listas para diagnóstico
productivo bajo la restricción vigente. No crear metadata pública como atajo.

## Readiness y orden obligatorio de publicación (sin ejecutar)

1. **Diagnóstico autorizado de metadatos del entorno objetivo.** Resolver la
   adquisición anterior; probar completitud, tipos/namespace, procedencia y
   cohortes. Publicar únicamente agregados saneados. Hoy: **STOP**, sin conteos
   reales ni autorización de lectura productiva en esta unidad.
2. **EXPAND compatible y trazable.** Preparar artefactos API/frontend verificables
   y plan de convivencia para el resolver estricto. Antes de activarlo, reparar
   históricos probables por un servidor autorizado en fase separada o contar con
   un puente temporal compatible revisado que mantenga las mismas invariantes.
   No publicar el resolver estricto sobre enlaces todavía incompatibles.
3. **Todos los writers activos compatibles/ruteados/congelados.** Verificar
   versión efectiva de Vercel **y** Functions legacy, callers, triggers y cualquier
   writer externo. Admin SDK omite reglas: un writer viejo puede reintroducir
   secretos o referencias inválidas aun después de CONTRACT. No borrar Functions.
   El inventario previo de 37 Functions es histórico; no se revalidó su estado.
4. **Migración autorizada aparte, antes del deny cliente.** Preservar tokens y
   expiry existentes; revalidar referencias/estado actuales antes de cada cambio.
   Casos ambiguos: resolución manual o reemisión por servidor dueño cuando exista
   asignación verificable. No envío externo automático ni revocación masiva.
   Limpieza de payload duplicado sólo después del consumidor servidor compatible.
5. **SWITCH y retirada de clientes viejos.** `apiClient` usa HTTP
   `${VITE_API_URL}/api/{name}` (relativo si vacío); registry local registra
   `getPublicAccount` anónimo y `createPublicLink` Bearer. VerCuenta usa el primero;
   MisClientes el segundo. Eso NO demuestra la versión de rutas desplegada.
   Stock viejo que consulta accounts necesita agregado y recovery por compra;
   SDK viejo que crea public_links no sobrevivirá el deny. Exigir evidencia por
   dominio/tenant, pestañas antiguas, reload, compras single/bulk, soporte e import.
6. **Staging y aprobación CONTRACT separada.** GO sólo con históricos resueltos,
   writers y consumidores efectivos compatibles, artefactos trazables, auth/
   ownership/headers validados y candidato aprobado. Reglas activas intactas hoy:
   `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.
   Candidato en memoria: `3af387950b7d082256084f046cc6595d8fb1810f76b5d18f41c4a31b9e722569`.
7. **Rollback compatible con deny.** Revertir únicamente API/frontend compatibles
   con reglas cerradas; nunca reabrir secretos públicos para recuperar una UI
   vieja. Ninguna fase habilita main/config/deploy implícitamente.

## Evidencia ejecutada

- Node **22.23.5**: **21/21** tests nuevos + **26/26** handlers + **19/19** HTTP;
  total **66/66**, cero fail/cancel/skip/todo. DB sintética, HTTP loopback;
  reparación en memoria alimenta resolver real y handler público real con reloj
  controlado. Respuesta allowlisted, sin perfil hermano ni secreto sintético;
  segundo preview ya canónico tiene patch vacío. CLI rechaza apply/targets/inputs.
- Candidato: **31/31**, Node22/Java21/CLI15.15.0, emulator aislado existente de
  suite `demo-ejstore-rules-stage1:8089`, lifecycle temporal propio, cerrado al
  terminar. Prueba deny get/query/write public_links y available accounts. Es
  distinto de la fixture offline `demo-ejstore-links-review`; no se tocó 8080.
- Dry-run sintético: exit 0, seis clases. CONTRACT y EXPAND: exit 0; reportan
  **NO-GO**. Manifiestos del working tree, no equivalencia con selección limpia
  ni artefacto desplegable. EXPAND se ejecutó con Node20; su campo Node22=false
  describe esa invocación, no invalida la ejecución Node22 de tests anterior.
- Archivos de las suites/handlers/registry/candidato y de los tres helpers/writers
  cotejados con HEAD: diff vacío. Baseline/harness local preexistente conserva su
  propia procedencia; baseline activo verificado por hash. Baseline histórico
  **20** caracteriza exposición, NO es gate seguro; no se repitió aquí.
- P0 **78**, stress **100**, frontend **216** y tipos **46/206** son evidencia
  previa de STAGE4/CI, no nuevas ejecuciones. No hay imports del planificador en
  producción ni cambios financieros/frontend que justifiquen repetirlos.

La exposición productiva no se declara corregida. No build/deploy/commit/push,
CI dispatch, credenciales reales, lecturas productivas ni escrituras al demo.

## Lectura productiva autorizada — resultado real — 2026-11-28

**GO lector metadata-only y diagnóstico real acotado. NO-GO migración, rollout y
CONTRACT.** Esta autorización posterior permite metadatos privados sólo de
`ejstore-web`; supera el STOP de adquisición de las secciones históricas, sin
autorizar aplicación de cambios. Engram no disponible: evidencia persistida aquí
y en STAGE4. No se guardaron snapshots crudos, tokens ni datos personales.

### Fuente segura y límites de la prueba

- `.firebaserc` declara `ejstore-web`. El GET de metadata de proyecto confirmó
  exactamente ese `projectId` con HTTP200 antes de consultar Firestore.
- `purchaseService.js:98-134` guarda referencias **escalares** single y escribe
  `soldTo/customerId`, `purchaseId` y `status` de la asignación. El bulk escribe
  recibos escalares en cuenta/perfil (`:313-352`), pero `profiles[]` de la compra
  contiene credential/profilePin (`:393-425`): **NO fue seleccionado/descargado**.
- `balanceTransactions` sólo aporta el purchaseId ya conocido (`:457-466`);
  no aporta identidad de fila bulk. `inventoryService.js:127-131` y
  `publicLinks.js:50-54` acreditan las referencias escalares del writer actual.
  Estos tres helpers siguen idénticos a HEAD; esto no acredita su versión remota.
- Queries sólo de `public_links`: `select.fields` literal antes de red, orden
  `__name__`, cursor exclusivo en memoria, páginas de 50 (máximo permitido 100).
  Joins por rutas exactas con `POST :batchGet` y `mask.fieldPaths` literal para
  compra, tenant, servicio, cuenta y perfil. No scans de inventario/usuarios,
  perfiles collection-group, emails, arrays ni proyecciones de hijos de arrays.
- Allowlist cerrada también en el transporte: rechaza máscaras ausentes,
  wildcards, campos extra, otras colecciones, hosts y métodos de escritura antes
  de obtener credenciales. No Admin/SDK/ADC/dotenv ni fallback de secretos.
- El primer `runQuery` fija `readTime` de servidor; siguientes queries/joins
  reutilizan ese snapshot. Sin transacciones, locks ni cambios de claims.
  Timestamp REST micro/nanosegundos se normaliza a ms sólo para el clasificador;
  fechas de calendario inválidas se rechazan. No fallback de fechas a `now`.
- Límite global predeterminado **1000 documentos solicitados**, incluidos joins
  y faltantes; límite soportado 10000 mediante la API local del helper, sin flag
  CLI para ampliarlo. Al alcanzar el límite: `partial=true`, enlaces sin joins
  completos quedan `unclassified`, nunca falsos huérfanos. Timeout CLI 120s,
  requests 15s, retries de lectura acotados para 429/5xx.
- El planner offline sigue aceptando sólo `demo-*`; una entrada pura separada
  acepta exclusivamente `ejstore-web` para metadatos proyectados. Bulk sin fila
  proyectada queda `BULK_ASSIGNMENT_NOT_PROJECTED` si alcanza esa validación.
  Recibo escalar coincidente es corroboración, no prueba del índice de una fila.
  CreatedAt no recibe certificación de procedencia sólo por ser Timestamp.
- El reporte productivo exporta únicamente agregados, razones constantes y
  buckets de tenant pseudonimizados/`unknown`. No exporta records por enlace,
  patches, rutas, IDs internos ni el document.name bearer. Los hashes usan el
  namespace público del proyecto y no son garantía de anonimato de baja entropía.

### Ejecución real y evidencia agregada

```sh
node tests/security-rules/legacy-links-read-only.cjs --project ejstore-web --read-only-audit
```

Snapshot final **2026-11-28T16:11:25.931269Z**, observado
**2026-11-28T16:11:27.562Z**, exit0, `partial=false`, 2 leídos/2 clasificados,
0 sin clasificar. Inventario completo de **public_links**, no de toda la base.

| Clase real | Cantidad |
| --- | ---: |
| already-safe | 0 |
| repairable | 0 |
| expired | **2** |
| revoked-or-invalidated | 0 |
| manual-review | 0 |
| orphan | 0 |

Razón: `LINK_EXPIRED=2`. Bucket tenant `unknown`: 2 vencidos; no se atribuye un
tenant sin prueba de scope. Ambos tienen expiry y referencia de compra presentes;
2 enlaces apuntan a compras marcadas bulk (métrica por enlace, no conteo de compras
distintas), 0 coincidencias corroboradas de recibo escalar, 2 createdAt de
procedencia no certificada. No se inventa TTL ni se resucita ningún enlace.

**Precedencia:** expiry detiene la clasificación antes de probar la fila bulk,
ownership completo o reparación. Los ceros en revisión/huérfanos NO demuestran
ausencia de ambigüedad histórica ni integridad de las asignaciones. No hay patches
para estas dos capacidades vencidas. Plaintext legacy sigue `not-inspected`.

Invocación final: 1 lectura metadata de proyecto + 1 runQuery + 4 batchGet,
6 respuestas HTTP200; 6 documentos solicitados (2 enlaces + 4 lookups, incluidos
posibles faltantes), **0 escrituras de aplicación**. No equivale a facturación
medida. La primera lectura real exitosa, a 16:09:53.253317Z, dio los mismos
agregados después de 1 HTTP401 y 1 refresh silencioso oficial exitoso. El refresh
sólo actualizó la sesión OAuth normal; no hubo nuevo login ni fallback ADC.
La última invocación reutilizó esa sesión (0 refresh). Previamente, una primera
invocación falló localmente antes de red por resolución del root de firebase-tools;
se corrigió y agregó regresión. No se presentó ese fallo como evidencia de prod.

### Verificación y cierre de sesión

```sh
node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/legacy-link-plan.test.cjs tests/security-rules/legacy-link-reader.test.cjs
```

**39/39** con Node **20.19.0**, 0 fail/skip/cancel: 21 tests previos del planner
+ 18 del lector/transporte/sesión. Transporte fixture con shapes REST oficiales:
selección literal, sentinels privados nunca seleccionados, tipos anidados
rechazados, sin secretos en salida, límites, paginación, snapshot común, vacíos,
missing explícito, fechas inválidas, bulk conservador, auth401/403, retry429 y
fallback refreshToken-as-accessToken rechazado. No se afirma nueva prueba de
emulador; las dos ejecuciones remotas usaron la proyección REST real. No se
repitieron P0/handlers/runtime/frontend/candidato: conservan evidencia anterior.

Archivos propios: `legacy-link-reader.cjs`, `legacy-links-read-only.cjs`,
`legacy-link-reader.test.cjs`, ajuste de entrada pura en `legacy-link-plan.cjs`,
este documento y STAGE4. Sin build/deploy/commit/push/staging, migraciones,
provider/Wompi, llamadas al resolver público ni escrituras al demo/producción.

**Siguiente paso:** usar este inventario real vencido para preparar la secuencia
EXPAND/writers/consumidores compatibles y una futura limpieza incondicional de
payloads legacy, con autorización separada y revalidación reciente. No extender
expiry, reparar/reemitir automáticamente ni tratar 0 repairable como permiso de
CONTRACT. El cierre de exposición y la versión efectiva de reglas/consumidores
no se verificaron ni se modificaron en esta unidad.

## Consumidores efectivos y limpieza preparada — 2026-11-28

**GO preparación/CI local; NO-GO limpieza real, publicación y CONTRACT.** El
inventario real sigue siendo el snapshot de 16:11:25.931269Z: dos vencidos y cero
capacidades vigentes que necesiten relink **en ese instante**. No se repitió el
scan ni se verificó presencia de secretos. No inferir salud de filas bulk/tenant.

### Trazabilidad source → rutas → bytes servidos

Backend `accounts.js`, `publicLinks.js`, `inventoryService.js`, `purchaseService.js`,
registry y `VerCuenta.tsx`: diff contra HEAD vacío. Frontend restante tiene trabajo
Auth unificado ajeno; NO equivale a la selección dual Auth aprobada/CI de 6dd1d1a.

| Camino alcanzable en source | Contrato actual | Producción observada por GET público |
| --- | --- | --- |
| `/r/:token` → `VerCuenta` → apiClient | `getPublicAccount`, anónimo por capacidad; no SDK public_links | `VerCuenta-LgfvVpLk.js` llama ese endpoint, pero aún evalúa `Object.keys(account.credential)` sin fallback; incompatible con respuesta mínima actual |
| `/r/mis-clientes` → `MisClientes.handleGenerateTicket` | `customAdminCallable(createPublicLink)`, sólo purchaseId/accountIndex | `MisClientes-Cyilp55I.js` conserva callback SDK `setDoc(public_links, token)` con credential/expiry; writer cliente todavía publicado |
| Home/Product/Catálogo → getAvailableServiceStock | API pública `getStockAvailability(serviceId,tenantId)` | Main exporta helper b6 como aJ: query SDK `services/{id}/accounts`, status available, descarga data(); Home importa como ke y lo llama en carga; Catálogo como de y lo llama en carga; Product importa como Pe |
| MisServicios → getPurchases; PurchaseResult recovery | `getPurchaseCredentials(purchaseId)`, Bearer + compra/asignación del dueño | Main y6/aT hace fallback getDoc de cuenta completa; MisServicios lo importa como _e y llama al cargar. No contiene el endpoint recovery nuevo |
| Admin Services → getAccounts/getServiceStock y profiles | SDK privado de inventario, administración | No se interpreta como dependencia pública sólo por contener accounts |

`useMarketplaceStore.loadAccounts` sigue definido; no se encontraron callers en
src. `getServiceStock` tiene caller en Admin Services. No convertir helpers sin
callers o rutas administrativas en falsos consumidores públicos. `createAccountWithProfiles`,
imports SDK de marketplace y updates de tickets escriben inventario/perfiles;
no son writers directos de public_links en source. Los dos writers servidor de
links son `createPublicLink` y `createPublicLinks`, este último alcanzado desde
compras single/bulk. Guardan sólo referencias/metadata; scope público se revalida
en resolver. No se cambió lógica de compras/credenciales/UI en esta unidad.

GET raíz y chunks entre 16:20–17:01Z, sin navegador/login ni llamadas de negocio:
HTML `80f3ac1e…2865f`, main `/assets/index-DnFdMKO1.js`
`d137dfa8…17fff`, iguales a evidencia histórica. SHA256 completos de chunks clave:

- MisClientes: `1243fb98858fb65ad34403279ac2bb0c58252740a274ba3f28afe2002375b78c`.
- VerCuenta: `313dde0c0e5074d40893a083b1e063b30b40476565ee2ea19cb9aa59faccb3e4`.
- Home: `cf8b3d6149447af5f4ca25959d407efab1847d143e1114f38def9f88bfc4797e`.
- Catálogo: `a3b4f6fef9f4268b08dc5891a3302241683cc378314c0888e3a4db8fa6ec99db`.

Router main conecta los chunks a `/r/:token` y `mis-clientes` dentro de `/r`;
se siguieron imports/exports y callsites, no sólo presencia de strings. Esto prueba
código publicado alcanzable, no uso por todos los tenants/sesiones/tabs existentes.
API base compilada literal: `https://ejstore-api.vercel.app`; template efectivo
`${base}/api/${name}`. GET **ese dominio** `/api/health`: **404**, header
`x-vercel-error: NOT_FOUND`, sin ACAO/Vary, cache public/max-age=0/must-revalidate,
tanto sin Origin como con apex/admin. Repetido sin Origin a 16:21:55Z: mismo
404. Supera el health200 histórico como observación actual; no demuestra causa,
versión de código ni estado de otras rutas. No se llamó ningún resolver real.

### Functions todavía activas: metadata no es comparación de source

GET metadata v1 completo a 16:21:55Z: **37**, sin paginación restante. Consulta v2
a 16:59:22Z enumera 37; comparación de nombres a 17:02:02Z confirmó igualdad exacta
v1/v2 sin paginación (digest `a3c697a8…58950`); NO sumar como 74. Sólo máscara
name/status/updateTime/runtime/versionId/entryPoint/trigger (v2: runtime/entryPoint
en buildConfig); sin env/config secretos, archives/sourceZip, ni ejecución.
Primer intento v1 con máscara de label no soportada dio HTTP400; retirarla permitió
HTTP200. Ningún cuerpo de error privado se imprimió.

| Función relevante | Versión v1 | Estado/runtime | UpdateTime UTC 2026-08-18 |
| --- | ---: | --- | --- |
| getPublicAccount | 11 | ACTIVE/nodejs22 | 16:41:35.856629659Z |
| processPurchase | 18 | ACTIVE/nodejs22 | 16:41:36.427781038Z |
| processBulkPurchase | 19 | ACTIVE/nodejs22 | 16:41:36.295160686Z |
| createAccountWithProfiles | 11 | ACTIVE/nodejs22 | 16:41:36.466041420Z |
| updateTicketCredentials | 23 | ACTIVE/nodejs22 | 16:41:36.272715361Z |
| adminUpdateTicket | 3 | ACTIVE/nodejs22 | 16:41:35.921384096Z |
| extraerCodigo | 12 | ACTIVE/nodejs22 | 16:41:35.581936834Z |
| onTicketCreated / onTicketUpdated | 7 / 11 | ACTIVE/nodejs22 | 16:41:35.598829759Z / 16:41:36.154031516Z |

No figuran createPublicLink/getStockAvailability/getPurchaseCredentials en esas
listas. Compras/getPublicAccount/inventario/tickets son HTTPS salvo los dos triggers
de tickets. **NO source comparison: comportamiento remoto desconocido**; las fechas
no prueban qué writer ejecutan. El source local de compras alcanza el helper de
links, por lo que Functions no puede darse por compatible por cambiar Vercel:
Admin SDK evita reglas. La búsqueda source no reveló otros writers de links;
no certifica ausencia de productores externos.

### Limpieza ejecutable preparada, transporte exclusivamente sintético

`legacy-links-cleanup.cjs` sin argumentos o `--dry-run`: fixture offline, 0 writes.
`--dry-run-emulator`/`--apply-emulator`: únicamente IP literal **127.0.0.1:8091**,
proyecto fijo **demo-ejstore-legacy-cleanup**. No acepta project/host/puerto/input,
--prod/--yes/--apply, ni lee ADC/env/config/credenciales. El lector productivo previo
no cambió y NO adquirió verbos de escritura. No hay apply real implementado.

Query sintética selecciona sólo expiresAt/status/legacyPayloadCleanupVersion/
legacyPayloadCleanupAt y conserva updateTime del protocolo.
Tope100; al llenarlo falla parcial sin aplicar, no presupone inventario completo.
Expiry explícito válido <= readTime servidor, precisión nanosegundos; status expired
solo no autoriza. Cada commit usa currentDocument.updateTime y updateMask exacta:
borra **si existen** token, credential, profilePin, profileName, demostrados en el
writer d0644bc7 y el bundle viejo. Fija versión y timestamp de limpieza. Nunca lee
esos cuatro valores para decidir. No borra documento, otros campos, inventario,
compra, referencias, tenant, status, createdAt ni expiresAt. Campos desconocidos
fuera de esa lista no están certificados como saneados; no hay wildcard.

Conflicto: se omite y reporta, sin retry automático. No-op usa recibo de commit
exacto en memoria + updateTime; **sólo dentro del mismo proceso/transporte**. Se
probó que REQUEST_TIME tiene milisegundos y NO es updateTime (primer intento de
emulador falló 2/2 por esa hipótesis, corregida sin relajar la prueba). Marker solo
no permite saltar: si reinicia el proceso, vuelve a limpiar conservadoramente;
si un writer reintroduce secretos, updateTime cambia y limpia de nuevo. Decisión:
evitar checkpoint persistente/otra colección ahora; tradeoff: writes redundantes
al reiniciar, nunca falsa certificación por marcador. No se promete idempotencia
durable de cero writes ni “dos credenciales eliminadas” en producción.

### Verificación, CI y secuencia operativa pendiente

`legacy-link-ci.mjs` exige Node22 y conteos exactos: **44/44 offline + 2/2 emulador**,
cero fail/skip/cancel/todo. Ejecutado con Node22.23.5, Java21, JAR oficial1.20.4.
Prueba borrado real de sentinels inventados, delete ausente, read mask, conservación
de campos, conflicto por extensión concurrente, no-op sesión, reintroducción,
handler/resolver reales: vencido sigue not-found genérico, bearer nuevo sin auth
resuelve metadata y no se modifica. NO prueba entrega de password/PIN ni códigos
legítimos: getPublicAccount todavía genera lastEmail sintético en source.

Workflow manual existente incorpora ese gate, sin auth remoto ni dispatch. Checker
YAML/Bash/locks PASS. Es preparación local sobre working tree, no un nuevo CI remoto
ni aprobación de sus cambios Auth ajenos. Suites app/P0/frontend/candidato no se
repitieron: sus resultados anteriores no se atribuyen a esta unidad.

Orden de operador, **no ejecutado**: obtener artefactos trazables de la selección
aprobada (preservar exclusión nativa de rama) → restablecer/verificar API base/rutas,
origins y contrato público/privado → actualizar o congelar únicamente productores
legacy relevantes y retirar clientes SDK viejos, incluidas tabs → nueva lectura
metadata-only, revalidación de expiry/updateTime y limpieza real autorizada con
adaptador revisado aún inexistente → verificar staging/tenants/stock/recovery y
capacidades fresh/expired → CONTRACT separado. No borrar las 37 Functions como
atajo. Rollback sólo compatible con deny, sin reabrir secretos ni extender TTL.
La limpieza de links vencidos no cierra la exposición independiente de available
accounts. Reglas/config activas siguen intactas; release/CONTRACT permanece NO-GO.
Comparación final con 510 fingerprints iniciales: HEAD e índice intactos; sólo
los seis archivos nuevos de cleanup/gate, workflow/checker y los dos documentos
cambiaron. Puerto8091 liberado; demo personal no utilizado.

## API publicada: incidente confirmado y recuperación preparada — 2026-11-28

**GO diagnóstico/fix local; NO-GO rollout/CONTRACT.** Engram no disponible;
evidencia nueva a19:08–19:10Z. Registry leído, sin skill pertinente/subdelegación.

| Target y método | Resultado nuevo |
| --- | --- |
| API productiva GET `/api/health`, sin Origin/apex/admin | 404 text/plain, `x-vercel-error: NOT_FOUND`, sin ACAO/Vary |
| API productiva OPTIONS `/api/health`, apex/admin, POST + authorization/content-type | mismo 404 de borde |
| API productiva GET `/health`, `/favicon.ico`, ruta API inexistente | mismo 404 de borde |
| API productiva GET `/` | **200 HTML frontend**, no API |
| API productiva **único POST**, `/api/getUserRole`, `{}`, sin auth/Origin | **404 de borde**, no 401/envelope Express |
| Anterior `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`, GET `/api/health` | **200 JSON `{"status":"ok"}`**, 19:09:48Z |
| Preview `dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B` (`6dd1d1a`), mismo GET | **500 `FUNCTION_INVOCATION_FAILED`**, 19:09:47Z |

El POST se revisó en app/registry/auth: Bearer antes del handler, rechazo sin auth
antes de lecturas; handler sólo consulta rol. No otros POST remotos ni capacidades.
Cache observado: public/max-age=0/must-revalidate. No requests de compra/proveedor.

### Causa confirmada: push manual-CI a main disparó producción incorrecta

GET independiente `/v4/aliases/ejstore-api.vercel.app`: destino actual
`dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`, alias actualizado **2026-11-24T20:04:23.473Z**.
Metadata deployment: source=git, target=production, READY, ref main, SHA
**69c4ecd41c1830f5942fd0e75c032ea2cce89428**; creado20:04:09.506Z,
building20:04:10.374Z, ready20:04:23.344Z. `builds=[]`, routes/functions=null.
Project rootDirectory/framework/buildCommand/outputDirectory=null, productionBranch=main.
GitHub main coincide. **main local está atrasada en20f6a03**: se usó SHA exacto.

Git tree69c4ecd carece de **vercel.json, api.cjs, api/** y backend modular de feature;
functions/ sólo index/package/seed. Commit20:04:06Z agregó únicamente workflow91
líneas al padre4b9296d1. Source+metadata+HTTP prueban sustitución de API por árbol
web sin Express. **La afirmación previa de «sin build/deploy» para ese push fue
incorrecta por su efecto automático.** No es causa Wompi ni sólo CORS. No se
establece el primer instante de impacto a usuarios. Consulta de árbol remoto
`/v6/deployments/{id}/files` dio404 `File tree not found`; no inventar outputs.
Lista antes/después:18 mismos deployments, next=null, cero nuevos. Exclusión nativa
de feature en HEAD y guard preview remoto intactos; otras ramas siguen habilitadas.

**Efecto remoto del diagnóstico:** `vercel curl`53.3.2 generó automáticamente un
token de bypass por cada GET a deployments. Valores nunca impresos ni pedidos por
argumentos. GET posterior: updatedAt1795892985760 y dos entradas protectionBypass.
Se detuvo ese mecanismo; no revocar/rotar sin autorización. Esta sesión **no es
cero mutaciones remotas**. Alias, producción, ramas, guard y deployments intactos.

### Fix local y preflight

- `api/src/config.js` agrega únicamente el origin exacto **https://ejstreaming.shop**.
  Antes, sin ALLOWED_ORIGINS aditivo, storefront recibía POST403 y preflight sin
  ACAO: test rojo17/20 (tres fallos); tras fix20/20. No prueba env remoto ausente
  ni corrige el404 productivo. Auth/Vary/no-store/rechazo ajeno conservados.
- `api-source-preflight.cjs`: objetos Git con ref/rootDirectory explícitos; entry/
  routing, require literal transitivo, sintaxis CJS sin ejecutar, confinamiento
  root, boundaries, descriptor API22, lock/deps; monitoring condicionado a VERCEL.
  No env/Admin/red/build. **69c4ecd FAIL**, **6dd1d1a/HEAD PASS:48 JS/CJS**.
  PASS siempre release NO-GO: no certifica artefacto/env/runtime. Lee commits,
  no incorpora el fix CORS dirty hasta integración futura.
- Workflow sigue manual-only; preflight del `$GITHUB_SHA` antes de instalar.
  Runtime count20 y checker actualizado; no dispatch/triggers/release nuevos.
- Final **Node22.23.5:7/7 preflight +20/20 HTTP**, cero fail/skip/cancel/todo;
  wrapper manual runtime y checker YAML/Bash/locks PASS. Node20 también pasó27.
  P0/handlers/frontend/rules conservan evidencia anterior, no se repitieron.
  Infraestructura HTTP sintética: no prueba startup Admin ni explica el500 preview.

```sh
node tests/security-rules/api-source-preflight.cjs --ref 69c4ecd41c1830f5942fd0e75c032ea2cce89428 --root-directory .
# exit1 esperado: faltan inputs API
node tests/security-rules/api-source-preflight.cjs --ref HEAD --root-directory .
# exit0 source; release NO-GO
node --test tests/security-rules/api-source-preflight.test.cjs
node tests/security-rules/manual-validation.mjs runtime
python3 tests/security-tools/check-workflow.py
```

### Recuperación A / release B: preparadas, ninguna ejecutada

**A: disponibilidad sin nuevo build, aprobación separada.** Anterior exacto
`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`, READY/production/source=cli, creado
**2026-11-03T18:10:29.709Z**, builds api.cjs/@vercel/node, health200 probado.
Comando futuro, **NO ejecutado**, desde este repo vinculado a ejstore-api:

```sh
vercel rollback dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc
```

No se presenta como rollback seguro: auth401 y CORS apex/admin no probados aquí;
admin403 histórico sigue riesgo a verificar. No certifica fixes P0/links. Metadata
Git declara7c0d85e0..., pero ese tree tampoco tiene vercel.json/api.cjs: upload CLI
con contenido adicional, **no reconstruible sólo desde ese SHA**. No sourceZip ni
archivos privados descargados. Antes: verificar target/protecciones/auth/CORS y
aceptar riesgo legacy explícitamente. Después: alias/health/preflight/rechazo auth,
sin transacciones de negocio. No reabrir reglas/extender capacidades/activar CONTRACT.

**B: release coordinada revisada, bloqueada por artefacto/runtime.** Preparar futura
release branch con selección aprobada+fix CORS, manifiesto y mapping package/lock
API a raíz aislada. No push de main para habilitar gates. Necesita artefacto externo
trazable, runtime/env productivos y staging verificados; builds siguen prohibidos.
**No promover preview6dd1d1a:500** y env desconocido. Causa startup no determinada;
no logs globales, valores de env ni secretos consultados para adivinarla.

Frontend público revalidado: hashes HTML/main/VerCuenta iguales al apartado anterior,
misma API base y `Object.keys(y.account.credential)` presente. Contrato HEAD sigue
metadata/lastEmail sintético: no se añadió credential vacío ni secretos para
aparentar compatibilidad. VerCuenta compatible debe preceder/coincidir con resolver
mínimo; entrega legítima de credenciales/códigos sigue pendiente. MisClientes SDK,
stock SDK y recovery viejo conservan incompatibilidades documentadas previamente.

Orden preparado: API EXPAND saludable stock/recovery/createPublicLink → consumidores
VerCuenta/stock/recovery/generación compatibles y retirada de tabs viejas → actualizar
o congelar writers legacy de compra/links en Functions/clientes → nueva lectura
metadata-only → limpieza real separada/revisada → staging/CONTRACT separado.
Functions37 conservan evidencia metadata previa, **sin source comparison**, no se
eliminan ni certifican compatibles. Dos links vencidos a16:11Z no autorizan limpiar
ni prueban ausencia de nuevos links posteriores. No DB writes/proveedores/pagos.

## Matriz operativa única de corte — cierre 2026-11-29T00:00Z

**Inventario de compatibilidad y decisión operativa cerrados; ejecución pendiente.**
**Actualización local posterior: brechas source implementadas; ver evidencia de
cierre source debajo.** Las observaciones live de esta matriz conservan su fecha.
HEAD examinado: `5d2009595032398303ed92de7c6842bdf210afc9`. No confundir el
working tree Auth unificado con este source. La selección base `a92aff75` más
overlays ya integrados tiene CI manual SUCCESS `46202973578` (STAGE4, cierre de
integración), pero no incluye automáticamente las correcciones locales ajenas.
No se creó otro validador, manifiesto ni workflow. Engram no está disponible.

### Evidencia nueva y límites

- GET metadata Google v1 **2026-11-28T23:59:29.508Z**: **37 ACTIVE/nodejs22**, sin
  página pendiente: **33 HTTPS + 4 eventos**. Máscara solicitada antes de red:
  `functions(name,status,updateTime,runtime,entryPoint,versionId,httpsTrigger(url),eventTrigger(eventType,resource)),nextPageToken`.
  Sin env, source archives, secretos ni invocación de Functions. Versiones y
  updateTime de las funciones citadas antes siguen iguales. Metadata demuestra
  exposición registrada y disparadores; **no uso efectivo ni equivalencia de source**.
  GET posterior **00:03:57.399Z**, máscara exclusiva `functions(name,timeout),nextPageToken`:
  los 17 HTTPS elegidos para FREEZE declaran `timeout=60s`; lista completa.
- GET storefront: HTML/main y seis chunks clave conservan los SHA256 anteriores;
  entrada `/assets/index-DnFdMKO1.js`. HTML `Cache-Control: no-cache`; JS
  `public, max-age=31536000, immutable`. Imports/callsites seguidos abajo, no sólo
  búsqueda de nombres. Sin requests con tokens válidos, usuarios o credenciales.
- GET/OPTIONS API **2026-11-29T00:00:08Z**: apex GET `/api/health` **200**, ACAO
  exacto y `Vary: Origin`; OPTIONS `/api/getPurchaseCredentials` **204**, ACAO
  apex. Admin GET health **403**; OPTIONS **204 sin ACAO**. El 204 NO habilita
  admin ni acredita existencia del handler. Se supera aquí el antiguo incidente
  404; no se atribuyen los handlers nuevos al backend restaurado. Alias exacto
  `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc` es evidencia anterior de STAGE4, no nuevo
  GET de metadata Vercel en esta unidad. No nuevos POST de aplicación.
- El main contiene utilidades Service Worker del SDK Auth; no se encontró llamada
  de registro en esa entrada ni en `src` de HEAD, y Vite HEAD sólo usa React.
  Esto **no demuestra** ausencia de workers previamente instalados en dispositivos.
  Ninguna de esas observaciones permite actualizar JS ya ejecutándose en una tab.

### Matriz consolidada: superficie, disposición y prueba de salida

R = lector; W = escritor. Los caminos SDK son Firestore salvo indicación Callable.
Las acciones **remotas** son futuras, para operador de release; no autorizaciones.
Las correcciones source marcadas CERRADO se implementaron localmente en la continuación.
Los números de línea se refieren al source Git HEAD, salvo el bundle (línea 1).

| Componente / camino publicado o registrado | R/W, sesión y dependencia efectiva | Reemplazo / disposición elegida | Orden y salida verificable |
| --- | --- | --- | --- |
| `/`, `/servicio/:id`, `/r/catalogo`; `Home-BXdfVmht.js`, `Product-4XonY7Rm.js`, `CatalogoMayorista-CwUe3t1F.js` | R catálogo; main `b6` exportado `aJ`, importado `ke`/`Pe`/`de` y llamado en carga. Query `services/{id}/accounts`, `status == available`, `.data()` completo; no requiere ser comprador | HEAD `marketplace.ts:503`, Home:28, Product:93, Catálogo:81 → HTTP `getStockAvailability(serviceId,tenantId)` público, agregado con scope tenant; retirar SDK público de accounts | API antes de frontend; después del deny, catálogo nuevo conserva agregado y JS viejo pierde esta consulta. Fixture de otro tenant no accede a inventario |
| `/mis-servicios`; `MisServicios-BFf6tT__.js` | R autenticado; `_e` importa main `y6/aT`, query `purchases customerId == uid`; si falta inline credential/profiles hace `getDoc` de **cuenta completa** | HEAD `marketplace.ts:228-248,513` → `getPurchaseCredentials(purchaseId)` Bearer, dueño/asignación; conservar lectura de compras propias | API → frontend → deny accounts; recovery de compra sintética single sin inline funciona y otro dueño falla. No borrar credenciales privadas de compras como parte de esta limpieza |
| `/compra-exitosa/:purchaseId`; `PurchaseResult-Dgw1RO4x.js` | R comprador, respuesta/navegación de compra y recuperación; no confundir con lector público | HEAD `PurchaseResult.tsx:86` usa recovery por compra; mantener perfil/PIN sólo del alcance comprado | Mismo orden que MisServicios; refresh de resultado sin state funciona en entorno de prueba, sin fallback de cuenta completa |
| `/r/mis-clientes`; `MisClientes-Cyilp55I.js` callback `G` | R compras del reseller + **W SDK `setDoc(public_links,token)`** con credential y refs de índices; alcanzable con sesión reseller | HEAD `MisClientes.tsx:296` → `customAdminCallable(createPublicLink,{purchaseId,accountIndex})`; servidor deriva referencias y verifica `customerId == uid`. No basta con rol admin sobre compras ajenas | Frontend nuevo antes de cierre de ventana; guard de writes SDK antes del snapshot final. Tab vieja debe recibir deny; dueño nuevo puede generar link canónico en fixture |
| `/?token=…`, `/r/:token` y alias histórico `/cuenta/:token`; `VerCuenta-LgfvVpLk.js` live | R anónimo por capacidad → HTTP `getPublicAccount`; viewer viejo enumera credential sin fallback | **SOURCE CERRADO:** resolver entrega únicamente email/password de la cuenta autorizada y nombre/PIN del perfil asignado, con tenant/compra/recibo/liveness verificados. Nunca payload de public_links, perfil hermano, SMTP o documento completo. `lastEmail:null`, `codeAvailability:unavailable`; se eliminó generación ficticia. Viewer admite metadata anterior sin credential y descarta códigos legacy no verificados | API nueva antes de frontend. Fixture HTTP prueba credencial legítima, PIN propio, expirado404 genérico, falta de credential503 y otro usuario sin acceso por recovery privado. IMAP real sigue P1 separado; no se presenta como entregado |
| URLs generadas y resolución tenant | Generadores conservan `window.location.origin` + `?token`; bookmarks path históricos permanecen válidos por forma | **SOURCE CERRADO:** `PublicAccountEntry` encima de StoreProvider resuelve sólo entradas públicas antes de bootstrap, sin leer/escribir tenant ni sesión. `/r` estáticos y páginas privadas no se convierten en tokens. Capacidad resuelta por servidor; `?v`/tenant no autoriza ni cambia marca de otra tienda | Tests montan App real sin tenant/auth, con sesión A + link B + query errónea y cambio de token en vuelo. Conservan balance/sesión, no leen Firestore privado y mantienen guard admin. Analytics bloquea también `/cuenta` antes de inicializar SDK |
| `/admin/services`, `Services-BphgivkD.js`; import por lote | W cuentas/perfiles y R inventario admin. Publicado ya usa HTTP; HEAD congelado usaba Callable default | **SOURCE CERRADO:** `customAdminCallable(createAccountWithProfiles)` con sesión admin aislada; sin adoptar Auth unificado | Test de componente y apiClient reales verifica token admin y cero writes SDK; sin panel no cae a customer. Conservar inventario SDK admin legítimo |
| `/admin/clientes`, `Clientes-BR_3Eug7.js` | W saldo; publicado HTTP; HEAD congelado Callable | **SOURCE CERRADO:** `customAdminCallable(loadCustomerBalance)` | Acción real del componente con dos sesiones verifica token panel y payload de negocio; sin cambio de lógica monetaria |
| `/admin/recargas`, `Recharges-B1OZyvVv.js` | W decisión QR / R comprobación | **SOURCE CERRADO:** `customAdminCallable(processRecharge/checkRechargePayment)`; separación manual/Wompi conservada | Test de componente mantiene acciones QR y ningún botón manual Wompi; sesión panel real en HTTP. Guard monetario servidor no se modificó |
| Ruleta Home / `useRoulette.ts` | W premios/saldo; HEAD congelado Callable | **SOURCE CERRADO:** `customCallable(processSpin/notifyPrizeWon)` customer. Este hunk ya existía en dirty y se seleccionó sin reescribir el archivo | Test de helpers/apiClient reales con sesiones simultáneas verifica ambas rutas y token customer; cero giro real |
| Consumidores admin secundarios de helpers HTTP | App completo expuso ocho argumentos Functions obsoletos en AdminResellers, AdminTickets y EmailConfig | **SOURCE CERRADO:** seleccionar sólo retiro de esos argumentos/imports; handlers HTTP ya eligen adminAuth. Esas correcciones existían en dirty: sus archivos se conservaron sin nuevas escrituras ni migración de SDK Db/Auth | TypeScript de App completo y 387 imports locales: cero diagnósticos. Test de siete helpers confirma token panel; no IMAP/SMTP real |
| Helpers sin consumidor público | `marketplaceStore.loadAccounts` definido sin caller encontrado; `getServiceStock` sí tiene caller Admin Services | KEEP alcance administrativo. No migrar módulos muertos ni tratar inventario admin como stock público | No bloquea el corte público |
| Vercel anterior y URLs inmutables de deployments | W/R del backend restaurado fuera de reglas; mover alias no invalida su URL directa ni otras URLs antiguas | Ventana: regla WAF del proyecto API niega POST de negocio mientras se cambia alias; después, deny de hosts distintos del dominio API productivo aprobado. Así las URLs antiguas no ejecutan handlers, incluso si Deployment Protection admite bypass. No cambiar source viejo ni generar bypass tokens | Antes de snapshot: alias apunta sólo al artefacto compatible, hosts antiguos rechazados por borde y drenaje del runtime anterior según su maxDuration efectivo. No afirmar que los 60s de Functions aplican a Vercel. Si no se acredita esta contención, no declarar writers congelados |
| **Functions HTTPS legacy — FREEZE inventario/asignación (5)**: `processPurchase`, `processBulkPurchase`, `createAccountWithProfiles`, `updateTicketCredentials`, `adminUpdateTicket` | W potencial Admin SDK fuera de reglas; HEAD compras usa `createPublicLinks` en `inventoryService.js:116` desde single/bulk; tickets modifican compras/cuentas. Source remoto no probado | Rutar clientes nuevos a Vercel; **restringir invocación legacy**, sin borrar funciones. No desplegar módulos Express de HEAD como si fueran wrappers Firebase | Freeze antes de snapshot/limpieza y CONTRACT; IAM efectivo sin acceso público ni principal externo habilitado para estas rutas, sin operaciones en vuelo. No basta con quitar enlaces UI o CORS |
| **Functions HTTPS legacy — FREEZE financiero (7)**: `createRechargeRequest`, `processRecharge`, `checkRechargePayment`, `loadCustomerBalance`, `loadResellerBalance`, `processSpin`, `notifyPrizeWon` | W fondos/premios o posibilidad de procesamiento; el nombre check no demuestra read-only | Usar handlers Vercel con guards Wompi/QR. Restringir sólo endpoints legacy enumerados, sin quitar triggers Auth/notificación | API/consumidores preparados → freeze; fixture Wompi rechazada por manual, QR válido. Rechazo de invocación debe probarse con metadata IAM efectiva; no ejecutar handlers reales para comprobarlo |
| **Functions HTTPS legacy — FREEZE lectores sensibles (2)**: `getPublicAccount`, `extraerCodigo` | R con Admin SDK fuera de deny; no existe prueba de resolver remoto estricto | Resolver humano permanece en frontend → Vercel; restringir URLs Cloud Functions antiguas. No prometer que bookmarks directos de Callable siguen sirviendo | Después de API/frontend compatibles, antes de CONTRACT. Preservar token/expiry; soporte entrega URL frontend con el **mismo** token sólo cuando su dueño/capacidad esté probado en fase autorizada |
| **Functions HTTPS legacy — FREEZE retiradas/bootstrap (3)**: `migrateCustomersTenantId`, `adminDeleteResellerByEmail`, `createSuperadminBootstrap` | W mantenimiento/identidad; primeras dos excluidas del registry; bootstrap no debe quedar como acceso alternativo durante corte | Restringir invocación legacy; no ejecutar bootstrap/migración ni activar sus equivalentes para validar disponibilidad | Antes de abrir ventana; comprobación metadata IAM, cero llamadas de negocio |
| **Functions HTTPS — KEEP / REVIEW acotado (16)**: `getRechargeHistory`, `setTenantClaims`, `saveSmtpConfig`, `saveEmailConfig`, `getSmtpConfig`, `generateTelegramToken`, `createTenant`, `checkTelegramStatus`, `createReseller`, `testEmailConnection`, `telegramWebhook`, `verifyTenantAccess`, `getEmailConfig`, `sendTestTelegram`, `checkEmailStatus`, `sendTestEmail` | Integraciones/identidad/configuración/lecturas registradas; no se encontró otro writer de public_links en source revisado. Metadata no certifica implementación remota | KEEP operación existente en esta unidad; REVIEW sólo si se pretende usarlas como dependencia nueva o cambiarlas. No incluir las 16 en una reconstrucción/borrado masivo | No son un requisito de auditar las 37 otra vez. No afirmar que todo legacy quedó seguro ni que se certificó cada permiso; el corte acredita las superficies enumeradas, no un pentest global |
| **Evento `onNewRecharge` — UPDATE antes de habilitar Wompi** | Metadata exacta: create `recharges/{rechargeId}`, versión13; activo aunque escriba Vercel. Source remoto desconocido | **SOURCE CERRADO:** entry v1 `notificationEvents.js` conecta a helper compartido. Provider wompi o ID wompi_ no reclama marker ni pide aprobación QR. QR conserva dedupe HTTP/evento; el callback espera transporte. No llama settlement, IMAP ni proveedor | Cinco pruebas de eventos/helpers verifican registro, no writes de dinero, Wompi sin aviso manual, dedupe QR/soporte y espera asíncrona. Publicación selectiva pendiente; no se reemplazó index ni Auth remoto |
| **Evento `onUserCreated` — KEEP** | Auth `user.create`, recurso proyecto `ejstore-web`, versión33; automático, no lo retira IAM de HTTPS | Conservar alta de identidad. Histórico `69c4ecd:functions/index.js:792-805` crea users, pero source remoto desconocido; no sustituirlo por `onUsuarioCreado` HTTP esperando equivalencia de trigger | Mantener trigger/identidad existentes. No crea condición para inspeccionar usuarios reales ni auditar pagos |
| **Eventos `onTicketCreated`, `onTicketUpdated` — KEEP con actualización selectiva** | Firestore tickets create/update, versiones7/11. Distintos de handlers HTTP homónimos | **SOURCE CERRADO:** mismo entry v1 llama `notifyTicketCreatedOnce` / `notifyTicketResolvedOnce`, compartiendo markers con HTTP y esperando transportes; no forwarding de auth/secretos | Fixture conserva una notificación intentada por creación/resolución ante coexistencia. Publicación pendiente; markers deduplican intentos, no certifican entrega durable si falla proveedor |
| Firestore `public_links` SDK, pestañas abiertas y otros clientes SDK | W inline viejo sigue autorizado mientras reglas activas lo permitan; negar IAM Functions **no** congela SDK | Ventana controlada: deny temporal de writes cliente a `public_links` en **todas** las rutas allow aplicables, manteniendo reads necesarios hasta CONTRACT. Admin nuevo sólo por API. Pausar soporte/import/decisiones financieras hasta levantar ventana | Contención antes de snapshot final. Probar deny get/query/write con candidato existente al cierre; no confiar en una regla hija si un wildcard padre permite por OR. Guard temporal requiere cambio autorizado aparte, no está aplicado |
| Reglas finales / limpieza / recuperación | Dos links vencidos al snapshot16:11Z; ninguna prueba de referencias bulk por precedencia. Reglas activas siguen baseline, no candidate | Revalidar metadata bajo freeze; vencidos no se reactivan. Limpieza sólo campos legacy allowlisted con precondición updateTime; conservar docs/token de ruta/refs/TTL. CONTRACT niega clientes public_links y cuentas available; Admin SDK sigue sujeto a guards de API | Nueva cohorte vigente incompatible se resuelve por referencias probadas o permanece cerrada para soporte; no extiende TTL. Si no hay adaptador real autorizado, no afirmar limpieza ejecutable en prod: hoy sólo hay transporte sintético |
| Artefactos, config y rollback | API restaurada y frontend viejo no son artefactos nuevos; preview6dd1d1a falla500. `FIREBASE_SERVICE_ACCOUNT` **PRESENT_NOT_VALIDATED**; identidad/proyecto/permisos runtime y env de build frontend no comprobados | Crear después dos artefactos trazables, API y frontend, con ref exacto y digest; paquete selectivo de wrappers sólo para triggers necesarios. Node22/raíz API y `VITE_API_URL=https://ejstore-api.vercel.app` explícitos para Hosting; no leer valores de secrets para aprobar | Artefactos/arranque runtime preceden ventana. No merge/push main para producirlos: main dispara producción incorrecta. Rollback posterior a deny sólo a pareja compatible probada; backend restaurado actual **no elegible** después de CONTRACT |

Las cinco filas de clasificación HTTPS cubren **5+7+2+3+16 = 33** nombres;
las tres filas de eventos cubren **1+1+2 = 4**. FREEZE significa cortar capacidad
de invocar, **no borrar las 37 Functions**. Para gen1, quitar `allUsers` y cualquier
binding público/invocador no autorizado es una acción IAM futura; Firebase ID
token del cliente **no sustituye** IAM Google. Se acepta que el Callable viejo
quede inaccesible después de migrar el caller. También revisar grants heredados y
principales de integración para que un IAM local sin `allUsers` no sea falsa prueba
de bloqueo. Nada de esto detiene eventos: sus wrappers requieren tratamiento aparte.

Control Vercel propuesto, **no aplicado**: Settings → Firewall → regla custom de
acción **Deny**, primero mantenimiento de POST y luego condición host distinto de
`ejstore-api.vercel.app` (agregar únicamente otros aliases productivos aprobados si
se incorporan). Mantener GET health público; no confiar en CORS para bloquear otros
clientes. La [documentación oficial de protección](https://vercel.com/docs/deployment-protection#all-deployments)
confirma que WAF Deny se evalúa después de acceso Vercel y que sus reglas se publican
sin redeploy. Esto cierra la URL inmutable sin borrar el target de recuperación ni
depender de credenciales de usuarios. Permisos/configuración efectiva del WAF se
acreditan al ejecutar ese paso, no están certificados por las lecturas de hoy.

### Orden de operador, finito y sin rondas nuevas de inventario

1. **SOURCE CERRADO — implementado y verificado localmente.** Selección exacta
   HEAD `5d200959` + hunks acotados de adapters, entrada pública, entrega permitida
   y eventos. Ocho argumentos SDK obsoletos corregidos en la selección para tipar
   App completo. Sin copiar Auth unificado ni archivos dirty completos. Evidencia
   y localización del source probado debajo. El manifiesto congelado anterior no
   acredita este nuevo delta: registrar ref/digest al integrarlo, sin reescribir
   hashes para fingir equivalencia. No queda implementar cuatro adapters/routing.
2. **Obtener la pareja API/frontend y wrappers trazables**, fuera de esta unidad,
   sólo tras autorización de preparación de artefactos. Acreditar origen/digest,
   runtime real y target `ejstore-web` sin revelar secretos. Entorno de prueba:
   apex/admin CORS, stock, recovery owner, createPublicLink y rechazo tenant ajeno.
   CI ya verde es evidencia source, no reemplazo de ese arranque de artefacto.
3. **Abrir ventana anunciada y contener writers.** Pausar acciones operativas
   indicadas, restringir los **17 HTTPS FREEZE**, esperar al menos **60s desde la
   efectividad del bloqueo** para solicitudes iniciadas (timeout actual; no prueba
   de ausencia de tareas externas encoladas), y
   aplicar guard SDK de writes public_links. Verificar IAM/guard efectivos; sólo
   declarar Functions/SDK congelados al acreditarlo. Contener también POST de
   Vercel mediante WAF durante el cambio y drenar su runtime anterior; el conjunto
   de writers queda congelado recién después de ese cambio. Mantener Auth y soporte;
   actualizar notificaciones selectivas antes de que nuevos writes las disparen.
4. **EXPAND API → frontend nuevo → reload comunicado.** Habilitar primero API
   saludable; publicar frontend que usa esa API y verificar los entry/chunks del
   artefacto por dominio objetivo. Retirar el deny temporal de POST sólo del host
   productivo con API nueva; mantener deny de hosts de artefactos viejos. Las tabs
   viejas quedan bajo el guard; no abrir
   writes SDK mientras se propaga HTML. Comunicar: “Actualizamos el sistema.
   Guardá lo pendiente y recargá la página antes de comprar o generar enlaces”.
   No se promete reload remoto: HTML no-cache ni assets con hash reemplazan código
   en memoria. API viejo extrae mensajes HTTP, pero errores SDK viejos son genéricos;
   no existe mecanismo demostrado que reciba `CLIENT_UPDATE_REQUIRED` y recargue.
5. **Snapshot final metadata-only y tratamiento de históricos bajo freeze.**
   Ejecutar el lector existente, no otro scanner. Revalidar expiración/updateTime
   al aplicar limpieza autorizada con adaptador productivo aún pendiente; no usar
   `--apply-emulator` contra prod. Si aparecen vigentes ambiguos, conservar datos
   y resolver sólo esos casos por dueño/asignación; nunca volver al payload inline
   ni inventar reparación de arrays privados. Dos vencidos anteriores no autorizan
   una limpieza a ciegas del estado actual. Si no se puede resolver una capacidad,
   queda fail-closed con recuperación atendida; no se vende continuidad transparente.
6. **CONTRACT y salida de ventana.** Aplicar sólo las reglas candidate revisadas
   una vez satisfechas las filas anteriores y con autorización separada. Confirmar
   deny de public_links/available accounts y funcionamiento del frontend nuevo en
   entorno controlado; levantar pausa únicamente para writers Vercel compatibles.
   Mantener congelados los endpoints legacy enumerados. Conservar artefactos
   compatibles para recuperación; jamás reabrir reglas o plaintext por una tab vieja.

**Tradeoff elegido:** corte coordinado con recarga explícita y conservación de
datos, en lugar de compatibilidad insegura del SDK viejo. Actualizar selectivamente
los HTTPS legacy para conservar cada URL sería otra opción, pero obliga a preparar
wrappers/runtime y probar dos backends; no se elige para este corte. La continuidad
de soporte/Auth se mantiene sin presentar como auditado el código remoto desconocido.

### Cierre y próximo paso exacto

Inventario y brechas source cerrados. **No queda “auditar las 37” ni implementar
los adapters/routing como gate abierto.** Próximo bloqueo: artefactos trazables y
entorno/permisos runtime del target. Después se ejecuta la contención/corte de los
pasos3–6. **release/CONTRACT NO-GO** hasta entonces. IMAP/códigos reales es P1
separado y explícitamente unavailable; la entrega de credenciales por capacidad
sí quedó implementada y verificada localmente.

La unidad de inventario anterior sólo actualizó este documento. Sin cambios API/UI, nuevos tests,
builds, deploy/rollback/promote, commit/push/PR, env/config remota, escrituras DB,
proveedores/pagos ni subdelegación. Las lecturas remotas se limitaron a metadata
enmascarada de Functions, contenido/headers públicos y documentación del proveedor.
No se repitió el inventario
de datos ni se leyeron credenciales de usuarios. No se declara cerrada la exposición.

Verificación documental: `git diff --no-index --check -- /dev/null` sobre este
archivo no produjo diagnósticos (exit1 de comparación con archivo nuevo). El
`git diff --check` global sí reporta whitespace preexistente en firestore.rules,
src/store/index.ts, src/store/tenantStore.ts y src/utils/constants.js; no se corrigió
trabajo ajeno. HEAD permanece `5d200959…`, índice vacío. No se ejecutaron suites:
el único cambio realizado por esta unidad es documental.

Resumen histórico de la unidad anterior para recuperación sin Engram: objetivo cumplido = inventario y
orden operativo consolidado; restricciones = lectura remota metadata/público,
sin secretos ni mutaciones de aplicación y sin validadores adicionales; hallazgos
= 33 HTTPS + 4 eventos, timeout60s en 17 seleccionados, adapters/routing pendientes
en HEAD y compatibilidad pública sólo parcial; entrega = esta matriz; próxima
unidad = delta source acotado del paso1 y artefactos del paso2, bajo autorización;
archivo relevante = `tests/security-rules/LEGACY_LINKS_READINESS.md`, evidencia
previa de selección/CI = `tests/security-rules/STAGE4.md`.

### Cierre source implementado y verificado — 2026-11-29

**SOURCE COMPATIBILIDAD CERRADO para el delta aprobado. RELEASE/CONTRACT FALSE.**
Esta continuación supera el resumen histórico de la unidad documental anterior.
Se implementó el paso1; el siguiente trabajo es preparar artefactos/entorno del
paso2, seguido por ejecución operativa de los pasos3–6. No otra ronda de inventario.

Source probado: archive limpio del HEAD `5d2009595032398303ed92de7c6842bdf210afc9`
más únicamente la selección acotada, en el temporal autorizado
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/compat-source-unit`.
No es dist, build, deployment ni fuente obtenida copiando todo el working tree.
Las dependencias de prueba son instalaciones locales existentes, sin instalar ni
actualizar paquetes. Auth dual de HEAD permanece en esa selección; los cambios
Auth unificados ajenos se conservan en el workspace y no forman parte de la prueba.

Selección source/tests respecto de HEAD: **24 archivos, 60 hunks, +600/-190**;
incluye 5 archivos nuevos (entrada pública, entry eventos y tres archivos de tests).
SHA256 del diff binario de tracked seguido de nuevos en orden entrada/eventos/
test-entrada/test-adapters/test-eventos, generado en memoria:
`07ece3bcabb940bf887eaf2c928131ba8dcf209ddc5ae93dfdd85d86ffece3ec`.
El documento queda fuera de ese digest. No se alteraron hashes del manifiesto
congelado anterior para hacerlo pasar por esta selección nueva.

Hunks existentes seleccionados sin reescritura de sus archivos dirty:
`useRoulette.ts` (adapter HTTP) y sólo retiro de argumentos/imports Functions en
`AdminResellers.tsx`, `AdminTickets.tsx`, `EmailConfig.tsx`. La compilación de App
mostró ocho TS2554 por esos argumentos: el delta de selección los corrige sin
incorporar validaciones de formularios ni cambio de Db/Auth de esos archivos.
En archivos compartidos App/adapters/harness se editaron hunks, no copias enteras.
`apiClient.ts` dirty sólo recibió la exclusión explícita de auth para los tres
public calls ya allowlisted por HEAD; su migración unificada no se seleccionó.

| Verificación ejecutada sobre la selección limpia | Resultado |
| --- | --- |
| Frontend completo, tres proyectos existentes + casos nuevos | **238/238** = 216 anteriores +22 nuevos; 12 archivos, 0 fail/pending/todo |
| Handlers, aggregate, recovery y enlaces | **29/29** =26 anteriores +3 nuevas; propietario, tenant, asignación, expiry e invariantes single/bulk |
| Express real, wrapper, registry y middleware HTTP | **23/23** =20 anteriores +3 nuevas; público por capacidad, campos permitidos y rol privado401 sin DB |
| Entry de eventos + helpers/notificaciones reales, boundaries SDK/transporte sintéticos | **5/5**; sólo tres eventos v1, Wompi sin solicitud QR, QR/soporte deduplicados, transporte esperado |
| TypeScript6.0.2 noEmit con App y todos sus imports | **0 diagnósticos**, **387** imports locales con exports comprobados |
| Reglas candidate existentes, Node22/Java21/CLI15.15.0 | **31/31**, emulador aislado8089, proyecto demo-ejstore-rules-stage1; cerrado al finalizar |

Backend agregado **57/57**, cero fail/cancel/skip/todo. Node **22.23.5** en todas
esas ejecuciones; Vitest **3.2.4**. La primera expectativa HTTP asumía cero
verificaciones opcionales de Bearer: se corrigió el test al contrato existente
(Bearer opcional se verifica pero no cambia autoridad del token), sin relajar
middleware. La primera prueba frontend detectó falta local de sweetalert2 en un
node_modules dirty; se reutilizó el caché aislado existente que coincide con la
dependencia declarada, sin mockearla ni instalar otra versión. Los fallos no se
presentan como ejecución exitosa; los conteos de la tabla son los finales.
Una regresión adicional demostró que Date.parse normalizaba un expiry imposible
(30 de febrero) y aceptaba fecha sin zona: test rojo antes del fix. El resolver
ahora exige ISO UTC de calendario válido o Date/Timestamp válidos, sin inventar
TTL. Se repitió la suite backend afectada:57/57, cero fail/skip/cancel/todo.

Pruebas nuevas montan **App, componentes, stores, apiClient y helpers reales**;
únicamente Firebase SDK/transporte/HTTP externos usan fixtures. Cubren las tres
formas de entrada pública, query de otro tenant ignorada, sesión A preservada con
link B, respuesta anterior descartada al cambiar token, private routes sin bypass,
analytics sin inicialización en /cuenta y query-token, credencial/PIN propios sin
SMTP/perfil hermano/payload legacy, inválido/vencido404 genérico y ausencia de datos
503 sin código ficticio. Ningún test consultó capacidades/credenciales reales.

Los 17 HTTPS FREEZE mantienen esa disposición: **no necesitan adapter de forwarding
ni se actualizaron remotamente**. Auth `onUserCreated` se conserva remoto, sin
inventar equivalencia con callable HTTP. `notificationEvents.js` es entry selectivo
gen1 (SDK v1 ya declarado en manifest Functions de HEAD), no un reemplazo automático
de `functions/index.js`. Al armar el artefacto de eventos se debe seleccionar ese
entry, incluir sus dependencias runtime y publicar sólo sus tres exports, sin
activar/borrar otros endpoints. Su empaquetado/arranque real pertenece al gate de
artefactos. Los markers de notificación deduplican **intentos**, no prueban entrega
durable ante fallo de proveedor; no se añadió outbox ni lógica monetaria.

Preservación: fingerprint de **508 paths preexistentes fuera del conjunto inicial
de edición**, cotejado con el inicial y contabilizando aparte los hunks propios
en analyticsPrivacy/PublicLinkPrivacy, dio el mismo SHA256
`ebba0443d887555d37bc5b031c305cdd3fb1a16aa304c97ad32f4b6f29fb52ca`.
Para comparar apiClient se revirtieron temporalmente sólo sus dos hunks propios
y se reaplicaron después; el resto de su contenido unificado se conservó.
Hashes Git de firestore.rules/firebase.json/.env.example idénticos antes/después:
`bd5fdd1d…`, `890909d7…`, `8bf4536c…`. No se leyeron valores de .env ni secretos.
El diff de la selección pasó `git diff --check`. HEAD sigue5d200959; índice vacío.

Sin build/deploy/rollback/promote/commit/push/PR, cambios IAM/alias/env remotos,
escrituras productivas, pagos/proveedores ni subdelegación. Sin nuevos validadores,
gates o workflows. No se modificó la política monetaria ni se repitió la suite78
financiera: las pruebas HTTP/frontend y eventos cubren el delta real de transporte,
capacidad y notificaciones. No se usó ni limpió el emulador personal8080.

Resumen de sesión sin Engram: **Goal** cerrar brechas source aprobadas;
**Instructions** cambios mínimos, preservar dirty, sólo tests locales sin build;
**Discoveries** ocho argumentos SDK obsoletos al cerrar App y necesidad de esperar
transportes desde eventos gen1; **Accomplished** adapters/routing/credenciales
allowlisted/eventos implementados y pruebas anteriores verdes; **Next Steps**
artefactos trazables + entorno/permisos target, luego corte remoto ya determinado;
**Relevant Files** los archivos de implementación enumerados en la matriz y tests
PublicAccountEntry/LegacyAdapters/public-links/runtime/notification-events.
