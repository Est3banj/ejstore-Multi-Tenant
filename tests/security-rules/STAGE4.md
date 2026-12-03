# Contención Wompi corregida — cierre local

Causa reproducida: inversión entre los documentos retenidos por un lector y los
que necesita un commit competidor. Checkout original leía request antes del lock;
liquidación, recibo antes del beneficiario. Fallos trazados en recharge_locks y
customers, respectivamente; código 3 del SDK era el síntoma posterior al timeout.
No era cleanup temprano. Control SDK sin handlers reprodujo el patrón inverso
5/10 y pasó 10/10 cambiando sólo el orden. Checkout real original: 8/10; nueva
regresión con intercalación lectura/commit: 4/10. Liquidación original: 9/10.

Fix en functions/wompi.js y recharges.js: lock del dueño antes del request;
beneficiario antes del recibo. El hint de orden se valida contra el intent leído
DENTRO de la transacción: no reemplaza autoridad de crédito. Prueba nueva rechaza
un hint ajeno sin crédito/ledger/consumo. Precios, comisiones, idempotencia y
guardia manual Wompi conservan sus invariantes. Sin retry nuevo ni cambios de
SDK, paralelismo o timeouts. Scheduler sólo de tests: promesas y commit real;
sin sleeps, errores sintéticos ni serializar operaciones. Trazas exploratorias
retiradas de la selección; fuentes preservadas en finance-investigation-sources.json.

Node 22/Java 21, emuladores aislados 8088/9098: **100/100** carreras, cero fallos,
cancel/skip/todo: 20 checkout natural, 20 checkout intercalado, 20 claves distintas,
20 webhook/manual y 20 webhook/reconciliación. Ledger/consumo únicos, crédito base,
estado y lock consistentes; teardown con cero transacciones activas. P0 completo
**78/78**; handlers 26, HTTP 19, workflow y readiness local PASS. Frontend 216,
tipos 0 errores y candidato 31 se heredan de la selección anterior: fuentes y
harness correspondientes verificados por hash, sin repetir gates ajenos al fix.

Evidencia en el temporal habitual: finance-review/, finance-reviewed.patch,
finance-manifest.json, finance-patch-proof/ y finance-*.log. Selección previa
7955a737… intacta. Snapshot seleccionado y árbol unificado se contrastan por
archivo; no son equivalentes. Fuente financiera propia sí coincide byte a byte.
Engram no disponible: este apartado persiste hallazgos, decisión y cierre.
Resuelto el bloqueo LOCAL por intermitencia; revisión/integración siguiente,
sin CI remoto, build/deploy/commit/push/provider calls ni datos personales/demo.
Apartados inferiores: evidencia histórica, incluidos intentos fallidos anteriores.

# Seguimiento privacidad SPA / carreras — 2026-11-27

**Privacidad implementada; intermitencia financiera ABIERTA, no habilitar CI.**
`analyticsPrivacy.ts` instala la guarda antes de Analytics: desactiva colección
sincrónicamente antes de push/replace (también wrappers posteriores), popstate,
hashchange y clicks a capacidades. Latch hasta terminar el documento para no
reenviar el referrer sensible al salir. `gtagName` propio observa el ID remoto
antes de config; descarta comandos/params sensibles. no-referrer desde bootstrap.
Tradeoff: se pierde tracking posterior a una capacidad en ese documento.
Pruebas offline: entrada directa/codificada/query/hash, referrer, navegación,
back/forward, eventos explícitos e inicialización diferida. Chrome 158: 4/4;
colector automático SIMULADO según ga-disable, no captura de GA remoto.

Carreras: allSettled también en checkout, guard de transacciones vivas en teardown,
diagnóstico de rechazo y nueva carrera webhook/reconciliación con comisión.
Se exige crédito base único, ledger/consumo únicos, estados y lock consistentes,
incluido chequeo atómico antes de las aserciones de éxito. Handlers intactos.
Reproduce lock timeout → ID cerrado (gRPC 3); SDK sólo reintenta ese código si
el mensaje dice transaction has expired. Origen último de contención no aislado;
cleanup prematuro NO explica el fallo reproducido con allSettled. Experimentos
de config RPC, normalización y transporte no resolvieron y fueron retirados.
Primer stress: 19 pass/3 fail/1 cancel; diagnóstico: 15/4/1. Ventana final de
20 carreras: checkout 9/10, webhook/manual 10/10, sin cancelaciones. P0 ampliado:
75/76 primero, 76/76 tras añadir diagnóstico atómico y 76/76 con runner final;
NO prueba estabilidad. No se aumentaron timeouts ni se relajaron aserciones.

Selección limpia: candidato 31, handlers 26, HTTP 19, frontend **216/216** (10
archivos, 0 skip/todo), tipos 0 errores (46 sources/206 imports), baseline 20
(caracterización), workflow/readiness PASS. Evidencia en el mismo temporal:
`links-followup-{review/,reviewed.patch,manifest.json,patch-proof/}` y logs
`links-followup-*.log`; manifiesto conserva todos los intentos y hashes. Original
`links-reviewed.patch` b1702db… permanece intacto. Árbol unificado no equivale a
selección: Auth/harness dual se conservan allí; fuentes propias se contrastan.
Sin Engram disponible: estas notas registran decisión, hallazgos y cierre.
Pendiente: aislar/resolver protocolo de contención y exigir stress sin fallos
antes de CI. Sin build/deploy/commit/push/provider/datos demo personales.

# Revisión en copia limpia — 2026-11-27

Base `d0644bc7a6e44b792d728b50e2cadfef5ff47e26`. Evidencia bajo
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/`:
`links-clean-review/`, `links-reviewed.patch`, `links-manifest.json` y logs
`links-{backend,frontend,candidate,baseline,p0,p0-retry,workflow}.log`.
El patch se reconstruye sobre otro export HEAD y verifica hashes; no usa índice.
La selección conserva Auth dual y cobertura histórica de HEAD. Las adaptaciones
de harness/Auth quedan sólo en copia limpia; no describen la UI/HMR del árbol
unificado. No se seleccionan reglas/config activas ni viejos artefactos A1.

Correcciones: servicio oculto no revoca compra activa; reseller redundante se
compara con purchase.resellerId; writer automático usa referencias de la
transacción sin nuevas lecturas post-débito; single retorna profileId. VerCuenta
tolera la respuesta preexistente sin credential. Añade no-referrer al montar;
entradas directas con capacidad no inicializan Analytics y el wrapper omite sus
eventos. Tracking automático de GA ya inicializado en SPA requiere verificación
staging si se habilita enhanced measurement; no se presenta como cubierto.

Node 22.23.5 / Java 21.0.8: candidato **31**, handlers **26** (12 links), HTTP
**19**, frontend COMPLETO **200** (0 skip/todo), tipos focalizados **0 errores**,
baseline histórico **20** (reproduce leaks; no gate seguro), workflow/readiness
PASS. P0 fue 75/75 inicialmente; tras último ajuste writer, 74/75 por carrera
webhook/aprobación manual (`wompi.test.cjs:273`, fulfilled/rejected), y **75/75**
en una única repetición limpia. Causa no demostrada; prueba y liquidación intactas.
El primer typecheck mostró SweetAlert2 faltante en el harness: dependencia/tipos
reales 11.26.25 agregados al lock aislado y gate completo repetido exitosamente.

Compatibilidad: nuevos single cuenta/perfil y bulk cuenta/perfiles compartidos
resuelven con asignación exacta. Históricos single con referencias correctas y
expiry finito admiten ausencia de redundantes/index 0. accountId=profileId/vacío,
bulk sin padre/assignment y expiry ausente NO son compatibles sin clasificación
y reparación autorizada. No inferir por email/arrays deduplicados; no inventar
referencias o expiraciones. Conteos reales desconocidos; no se hizo inventario.
Matriz detallada en STAGE4 de la copia limpia. **NO-GO rollout/CONTRACT** hasta
históricos, clientes y staging compatibles; gates de source no equivalen a prod.

Preservación: fingerprint inicial de **497 paths**; sólo nueve paths propios
cambian en esta revisión (detalle/hashes en manifiesto), resto verificado.
HEAD e índice vacío preservados; firestore.rules/firebase.json sin cambios.
Sin commit/push/build/deploy/subagentes/provider requests/datos reales. Registry
leído; sin skill pertinente forzada. Engram no disponible: éste es el registro
de decisiones, bugs y cierre. Próximo paso: revisión del patch y nueva instrucción
explícita antes de commit/push. Los apartados inferiores son evidencia anterior.

# Etapa 4 — entrega EXPAND: CORS/runtime y readiness (2026-11-24)

## Actualización local de seguridad — 2026-11-27

**Código implementado sobre HEAD `d0644bc7a6e44b792d728b50e2cadfef5ff47e26`
con working tree preexistente preservado. NO-GO deploy/CONTRACT: producción
sigue pendiente. Esta sección actualiza la evidencia histórica de abajo.**

- `functions/services/publicLinks.js`: resolver de capacidades públicas con
  selector acotado (20–128 caracteres URL-safe), vencimiento obligatorio
  Date/Admin Timestamp/ISO y rechazo en el instante exacto del vencimiento.
  Revocados, inexistentes, malformados y recursos inválidos devuelven el mismo
  404. Fallos de DB: 503 genérico. Lookup no escribe estado ni registra tokens.
- Cada consulta prueba compra activa, tenant existente/no deshabilitado,
  servicio del tenant, cuenta y perfil exactos, `soldTo` y recibo de asignación
  `purchaseId`. No busca por email ni acepta credenciales del cliente. Se
  comprueban también tenant/perfil/assignment/reseller redundantes del link.
- `accounts.js` ejecuta esta guarda ANTES de generar la respuesta existente de
  `getPublicAccount`. El consumidor `VerCuenta` ya usaba API; conserva acceso
  anónimo por capacidad. Su respuesta actual es metadata + `lastEmail` generado
  por plantillas/código aleatorio, NO extracción IMAP ni entrega de password.
  Ese comportamiento funcional preexistente no se presenta como corregido.
- `createPublicLink` agrega una ruta Bearer (registry: **52**). Sólo el dueño
  de la compra puede crearla, sin excepción por rol/claim. Recibe únicamente
  purchaseId/accountIndex; persiste token e índice en una transacción. Tokens
  nuevos: `randomBytes(32)` hex (256 bits); duración conservada: 30 días.
  `MisClientes` ahora usa `customAdminCallable`, compatible con sesión de panel
  y la migración Auth del working tree. No escribe `public_links` desde SDK.
- `inventoryService` deja de duplicar passwords/PIN/token dentro del documento
  y genera un link por perfil comprado, sin deduplicar por email. El writer
  bulk guarda accountId + assignmentId por perfil y el recibo de asignación
  legacy. Precios, débitos, notificaciones y lógica Wompi no se cambiaron.
- API público y creación privada llevan `Cache-Control: private, no-store`
  desde antes de CORS/JSON/auth, incluidos errores y preflight; `Vary: Origin`
  se conserva. Límite público: 60 POST/min por IP de conexión, máximo 2048
  ventanas en memoria, sin confiar en X-Forwarded-For. Es por proceso, NO
  distribuido; detrás de proxy/NAT puede compartir cuota. Verificar topología
  y protección de borde antes de rollout, sin habilitar trust proxy genérico.
- `candidate.mjs` ahora deniega TODO read/write cliente a public_links,
  incluidos owner/admin/superadmin. Admin SDK sigue siendo el camino servidor.
  Conserva el cierre previo de available accounts y admins por tenant.
  `firestore.rules` y `firebase.json` no fueron editados en esta unidad.
  Baseline sigue `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`;
  candidato en memoria `3af387950b7d082256084f046cc6595d8fb1810f76b5d18f41c4a31b9e722569`.

### Compatibilidad y orden de publicación pendiente

1. Preparar/publicar EXPAND backend + consumidor de generación de links y
   consumidores stock/recovery ya migrados; comprobar origins main/admin y
   dominios explícitos de tenant. No activar reglas candidatas primero.
2. Validar clientes/tabs antiguos. El generador SDK viejo dejará de funcionar
   bajo CONTRACT; actualizar esos clientes. Stock viejo también requiere el
   agregado y recovery por compra, como se documentó en etapas anteriores.
3. Antes de publicar el resolver estricto, clasificar históricos con un proceso
   autorizado aparte: contar sólo cohortes sin expiry, purchase/tenant/service,
   accountId padre, profileId y assignmentId verificables; nunca reportar
   tokens, emails, passwords ni PIN. **Conteos reales desconocidos: no se
   consultaron datos.** Single con referencias correctas, índice y expiry válido
   conserva token aunque falten tenant/assignment redundantes. Links con
   accountId=profileId/vacío, bulk sin padre/recibo o expiry ausente se rechazan:
   completar sólo desde relaciones autoritativas demostrables; si son ambiguos,
   revocar/reemitir con vencimiento finito. No inferir por email/orden de arrays
   deduplicados ni inventar expiración inmortal. La resolución privada histórica
   de compras conserva su contrato anterior, distinto del link público estricto.
4. Tras prueba de históricos en staging y clientes compatibles, promover
   CONTRACT por separado. Rollback posterior: sólo versión compatible con
   reglas cerradas; nunca reabrir available/public_links para recuperar UI vieja.

### Evidencia ejecutada en esta unidad

| Verificación local | Resultado |
| --- | --- |
| Candidato, SDK real + emulator `demo-ejstore-rules-stage1:8089` | **31/31** |
| Baseline histórico, mismo emulator aislado | **20/20**; reproduce leaks de available y public_links revocados/expirados; NO gate seguro |
| `test:links` | **10/10**; resolver, creación, writers reales single/bulk; DB sintética y efectos externos sustituidos |
| `test:handlers` | **24/24**; stock/recovery/registry (14) + links (10), también conectado al gate manual existente |
| `test:runtime` | **19/19**; wrapper/registry/Express/handlers reales, HTTP loopback, SDK DB/Auth sustituidos |
| Frontend aislado | **148/148**, 7 archivos; incluye 2 tests consumidores links y suites stock/recovery/Wompi/QR |
| TypeScript focalizado noEmit/import closure | 0 diagnósticos, 44 sources, 191 imports locales |
| CONTRACT dry-run | Exit 0; manifiesto ahora incluye los writers/resolver/consumidores de links |
| P0 + Wompi/QR, Admin SDK + Firestore/Auth emulators 8088/9098 | **75/75 en repetición**, 0 skip; primer intento 74/75 por `Transaction is invalid or closed` en creación concurrente Wompi. No se modificó/relajó la prueba ni código financiero; causa definitiva del fallo intermitente no demostrada |
| Contrato workflow manual YAML/Bash/locks | PASS; conteos actualizados por pruebas nuevas, sin tocar selecciones históricas |

Reglas emulator con Node 24.14.0 + Java 21; P0 con Node 22.23.5 + Java 21.
Handlers/HTTP/frontend inicialmente con Node 20.19.0; handlers/HTTP también
verificados con Node 22.23.5 del caché local (sin instalación). La fixture P0
de compras ahora crea explícitamente su tenant sintético para probar liveness.
No builds, deploys, commits, pushes,
subagentes, operaciones sobre provider/pagos/datos reales ni limpieza del demo
personal en 8080/9099/9199. No se sirvió una UI nueva: cambio local de source.
Registry de skills leído; ninguna skill pertinente a esta unidad backend/contrato.
Engram no disponible: decisiones, descubrimientos y cierre persistidos aquí.
No se regeneraron selecciones/patches históricos A1/A2 ni se los tomó como prueba
del árbol actual. Falta publicar/migrar/activar en el orden anterior; no está
corregida la exposición en producción por haber pasado el candidato local.

## Resultado para el coordinador

**Avance local verificable: dos ajustes de headers y 15 pruebas HTTP nuevas.
NO-GO publicación API y frontend: los artefactos presentes son anteriores al
EXPAND; reemplazarlos requiere un artefacto confiable externo o un build, que
está prohibido. NO-GO CONTRACT. No hubo rollout.**

Se leyeron primero README, RESULTS, STAGE2, STAGE3 y status. No hay AGENTS local;
registry no tiene skills aplicables a esta unidad. Sin subdelegación. Engram no
está disponible: este reporte persiste descubrimientos, decisiones y cierre.

## Diagnóstico de CORS y precedencia

- Cadena real: `api.cjs` → `api/index.js` → `api/src/app.js`. `index` inicializa
  Admin y crea la app; `registry` requiere estáticamente todos los handlers.
- `api/src/config.js:1–19`: origins fijos + CSV `process.env.ALLOWED_ORIGINS`
  trim/filter/dedup + localhost sólo si `NODE_ENV !== production`. Env es
  **aditivo**; vacío o incompleto NO elimina admin del código actual. No hay
  dotenv en esta cadena ni consulta DB de dominios para autorizar CORS.
- Origins fijos comprobados: `https://ejstore-web.web.app`,
  `https://ejstore-web.firebaseapp.com`, `https://admin.ejstreaming.shop`.
  No se reeditó la allowlist porque ya estaba correcta.
- Custom domains: CSV explícito, comparación exacta, sin regex ni wildcard.
  Testea un dominio sintético y rechaza hermanos/sufijos. `tenant.ts:117–152`
  detecta tenant por query/subdominio; esa detección NO agrega origins a CORS.
  El inventario completo de dominios reales de tenants no está demostrado y
  sigue siendo gate externo; no se leyeron tenants remotos para completarlo.
- Auditoría local sin imprimir valores: `.env`, `.env.local`, `functions/.env`
  y `.vercel/.env.production.local` no definen `ALLOWED_ORIGINS` ni `NODE_ENV`.
  No existen `.env.production` ni `api/.env`. Shell tampoco define
  `ALLOWED_ORIGINS`, `NODE_ENV`, `NODE_OPTIONS`, `VERCEL` ni
  `FIREBASE_SERVICE_ACCOUNT`. Se inspeccionó sólo presencia de claves y, para
  el CSV cacheado, conteos/flags; no se imprimieron secretos. El archivo Vercel
  local es cache, **no evidencia de env remoto actual**. Scripts de dev pueden
  tener bootstrap distinto; no se usaron para inferir runtime productivo.

Revalidación remota exclusivamente GET/OPTIONS de `/api/health`:

| Origin | GET | OPTIONS con POST/authorization,content-type | ACAO |
| --- | ---: | ---: | --- |
| Ausente | 200 | 404 | Ausente |
| Firebase web.app | 200 | 204 | Origin exacto |
| Admin legítimo | **403** | 204 | **Ausente** |
| Ajeno sintético | 403 | 204 | Ausente |

Sin credentials. Web.app permite `Content-Type, Authorization` y `POST, OPTIONS`.
Prod sólo devuelve Vary en el caso permitido; cache observado en health:
`public, max-age=0, must-revalidate`. OPTIONS 204 sin ACAO sigue siendo rechazo
de browser: no demuestra aceptación ni existencia de un POST.

**Evidencia nueva que explica una versión vieja plausible:** el bundle local
`.vercel/output/functions/api.cjs.func/api/src/config.js:1–4` sólo contiene los
dos origins Firebase: no incluye admin. Su middleware conserva el código previo.
Esto reproduce una causa consistente con el 403 remoto; NO prueba que ese bundle
sea exactamente el deployment remoto. Metadata remota/bytes/env actuales no
quedaron vinculados. No se atribuye la causa definitiva a una variable desconocida.

## Correcciones acotadas

1. `api/src/middleware.js:6–9`: `res.vary('Origin')` antes de decidir CORS,
   incluyendo origin ausente/rechazado; mergea Vary existente en lugar de pisarlo.
   Evita que caches seleccionen respuestas de distintos origins como equivalentes.
2. `api/src/app.js:11–18`: `Cache-Control: private, no-store` para recovery,
   antes de CORS, parser JSON y auth. Incluye 200/400/401/403/404/503 y OPTIONS.
   Usa parámetro de ruta Express decodificado: `/api/%67etPurchaseCredentials`
   y slash final también quedan protegidos. No añade no-store al agregado público.

Origin ajeno: POST 403 sin reflejarlo en headers/body; OPTIONS conserva 204 sin
ACAO, no llega a auth/DB. Origin ausente mantiene política server-to-server.
No se agregaron `Access-Control-Allow-Credentials`, endpoints, fetches dinámicos
ni excepciones de autorización. No se editaron handlers financieros.

## Pruebas nuevas y regresiones

`runtime.test.cjs` ejecuta bytes reales de wrapper/index/app/middleware/config/
registry, Express **5.3.0** (igual al lock API), Bearer middleware y ambos handlers
EXPAND. Sirve HTTP en puerto efímero **127.0.0.1** con guard loopback. Env del
loader acotado; no carga `.env` ni Admin SDK. Sólo Admin/Auth/DB sintéticos y
handlers legacy reemplazados por stubs que fallan si se invocan.

Cubre 46 rutas, env aditivo, los tres preflights, custom origin exacto, spoofing,
opaque null, http/localhost denegados en production, ausencia de Origin,
Bearer ausente/inválido/válido, envelope, stock cero, 503 genérico sin detalle,
recovery allowlisted y headers en errores/aliases. No prueba Firebase Auth real,
Admin real, el resto de los handlers ni un bundle Node22.

| Comando ejecutado | Resultado |
| --- | --- |
| `npm run test:runtime --prefix tests/security-rules` | **15/15 pass**, sin skip |
| `npm run test:handlers --prefix tests/security-rules` | **14/14 pass**, sin skip |
| `npm test --prefix tests/security-frontend` | **35/35 pass**, 4 archivos |
| `node tests/security-rules/expand-readiness.mjs --dry-run` | Exit 0; manifiesto y diagnóstico, NO-GO publicación |
| `node tests/security-rules/contract-dry-run.mjs --dry-run` | Exit 0; baseline/candidato intactos |

Instalación limitada a Express en el paquete aislado con `--ignore-scripts
--no-audit --no-fund`; primero 5.1.0, alineado a **5.3.0** tras leer lock API y
repetir runtime. Los tests ahora verifican igualdad de versión con ese lock.
No se reinstaló raíz/functions/frontend. Warnings Router y errores negativos de
frontend esperados. Node activo **20.19.0**; Node22 no se ejecutó ni se instaló.
TypeScript raíz ausente: no se declara typecheck global. Las suites de emulador
no se repitieron: no se editaron reglas/candidato; 28 candidato/18 baseline son
resultados de STAGE3, no pruebas nuevas de esta unidad.

## Manifiesto API y aislamiento de la entrega

`expand-readiness.mjs --dry-run` imprime **48 entradas** y SHA256 por archivo:
44 JS/CJS de la clausura de require literal desde `api.cjs`, más los package
boundaries, lock API y `vercel.json`. Rechaza require no literal/import dinámico
y salida del workspace; no ejecuta handlers. Es inspección estática, no NFT ni
artefacto compilado. Digest del manifiesto:
`a6bf2ad499858002de67e2527ec32bd78c84dfbdf3e552a1189e4957296a13a1`.

Para ensamblar una futura entrega API en un directorio limpio:

- Mantener paths de las entradas `sources`, incluidos `functions/services` y
  `functions/utils`. No copiar el repo completo, env, node_modules, tests, reglas,
  Firebase configs, workflows, frontend ni `dist`.
- **Mapear `api/package.json` y `api/package-lock.json` también a la raíz** del
  directorio aislado. Retener los boundaries originales API/functions. El wrapper
  raíz hace que el builder use el package más cercano: el root actual incluye
  frontend y `file:src/dataconnect-generated`, y no fija engine Node22.
- El descriptor API sí fija Node22 y su lock coincide con dependencies/devDeps.
  Deps runtime: secret-manager, axios, express, firebase-admin, imapflow,
  nodemailer, pino, pino-pretty, uuid. No basta copiar availability.js aislado:
  el registry importa el resto del backend al arrancar.
- Única dependencia externa observada fuera del descriptor:
  `@google-cloud/monitoring`, require perezoso del módulo existente; `VERCEL`
  truthy desactiva esa rama. Esto es gate de runtime/tracing pendiente, no una
  garantía de empaquetado. No se agregó dependencia ni se tocó monitoring.
- La clausura incluye trabajo previo modificado en compras/recargas/etc. El
  manifiesto lo identifica, **no lo aprueba como diff EXPAND-only**. Sin baseline
  desplegado verificable no puede prometerse que publicar ese árbol sólo cambie
  estas dos rutas. Preservar y revisar esa procedencia antes de ensamblar release.

Se preparó la especificación reproducible de contenido y mapeo. No se fabricó un
tar/árbol release con procedencia ficticia ni un bundle desplegable. El bloqueo
de publicación también impide declarar el paquete binario listo.

## Auditoría de artefactos existentes: bloqueo demostrado

**Corrección a STAGE3:** sí existen `dist/` y `.vercel/output/` ignorados por las
búsquedas habituales. Se inspeccionaron explícitamente; no se generaron en esta
unidad ni se modificaron. Existencia no equivale a compatibilidad.

- Frontend local: mismo HTML SHA256 `80f3ac1e5808d628066baf198f33bd033ab45a6e8353ea8e037b922313a2865f`
  que el GET remoto revalidado; main `/assets/index-DnFdMKO1.js`, SHA256
  `d137dfa8ed4108041d978b48bbb0d084bafc0bba4f38536d3d1943a913c17fff`.
  Ninguno de los dos nombres de endpoints está en main. Es el frontend viejo
  caracterizado en STAGE3, no publicable como SWITCH nuevo. No se afirma igualdad
  de todos los assets sólo por coincidencia de main/HTML.
- API prebuilt: `.vc-config` declara `nodejs22.x`, handler `api.cjs`.
  Comparación de 44 JS/CJS: **18 iguales, 17 diferentes, 9 ausentes**. Faltan
  availability.js, stockAvailability.js y purchaseCredentials.js, entre otros.
  Config de output enruta a `/api`, pero carpeta es `api.cjs.func`; esa ruta
  tampoco está validada. Declarar runtime22 en JSON no es ejecutarlo.
- No se puede parchear archivos sueltos dentro del bundle viejo y llamarlo
  artefacto confiable: tracing, dependencias y correspondencia seguirían sin prueba.

## GO / NO-GO y comandos de publicación condicionados

| Unidad | Decisión actual | Desbloqueo concreto |
| --- | --- | --- |
| Sources API / CORS local | GO verificación local | Manifiesto/hash y pruebas anteriores |
| API publicada | **NO-GO** | Prebuilt trazable de contenido aprobado, deps/rutas verificadas y ejecución Node22; luego probes staging |
| Frontend publicado | **NO-GO** | Dist compatible trazable, API base correcta y dominio/tenant matrix verificada |
| CONTRACT | **NO-GO** | Todos los gates STAGE3, incluidos históricos, legacy y clientes viejos |

Comandos futuros **NO ejecutados y NO válidos con los artefactos actuales**:

```sh
# Sólo desde release aislada verificada; upload prebuilt, sin build de sources.
vercel deploy --prebuilt --prod --cwd /ruta/release-api-verificada
# Sólo con dist compatible verificado y config revisada sin hooks build.
firebase deploy --only hosting --project ejstore-web --config /ruta/release-web-verificada/firebase.json
```

La config Firebase actual no tiene predeploy de hosting, pero se debe verificar
la config efectiva del futuro paquete. No ejecutar `vercel deploy` desde sources,
`vercel build`, build Vite ni push/Git triggers. Ningún comando anterior resuelve
la falta de artefacto compatible. No hubo mutaciones de infraestructura, POST
remotos, acceso a accounts/public_links/PII ni renovación de sesiones Firebase.
La metadata remota Vercel/Firebase no se reconsultó; queda con límites de STAGE3.

## Preservación y cierre

Cambios de esta unidad: `api/src/app.js`, `api/src/middleware.js`,
`tests/security-rules/{package.json,package-lock.json,README.md}`; nuevos
`runtime.test.cjs`, `expand-readiness.mjs`, este STAGE4. Patches puntuales;
baseline.mjs/accounts.test.mjs/RESULTS/STAGE2/STAGE3 intactos.
Diff tracked global conserva hash inicial
`389e5081803785644620740d07ad6d2575e0f92f42e8bb04db554d16b873bda6`;
archivos API/tests de esta unidad ya eran untracked o nuevos. Índice vacío.
Reglas activas conservan `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`;
candidato `ad8ba4f6f946ecce5918d8a0c5da73653457e8f3772efe3f55c528a392154ec6`.
Fingerprint subset actualizado: `76a854672e829e2bfdbfca8174a30c30b73df1b846044439f86537cfb07c1e5e`.

**Próximo paso del coordinador:** obtener artefactos compatibles trazables sin
provocar build bajo esta restricción, y baseline/versionado aprobado de la
clausura backend. Después verificar Node22 y matriz staging/domains; sólo entonces
publicar API y evaluar SWITCH. El laburo local nuevo está comprobado; no equivale
a haber corregido producción ni a cerrar la exposición de reglas activas.

## Integración autorizada y CI remoto — 2026-11-28

Selección aprobada integrada en un único commit
`6dd1d1afb3c1115403686707e5b12fc2073f7067`:
`fix(security): proteger enlaces y evitar contencion en recargas`.
Base `d0644bc7a6e44b792d728b50e2cadfef5ff47e26`; patch SHA256
`58d0d50ef11b4a05bc306217e6decfe0ac2cefa28bf5149ef37f9f08e8cae8c5`.
36 archivos/87 hunks, aplicados exclusivamente con `git apply --cached` sobre
índice inicialmente vacío. Índice y commit contrastados por archivo contra el
manifiesto aprobado; tree `50ca784c6a86f7b87afbcb0c819f376ef04489e7`.
Sin hooks activos; commit convencional sin atribución AI. Push fast-forward sólo
a `origin/feature/landing-page`; `main` permanece en `69c4ecd41c1830f5942fd0e75c032ea2cce89428`.

CI manual, primer intento, **SUCCESS**, sobre exactamente ese commit:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46153793520

- Candidato 31/31; handlers/registry (52 rutas) 26/26; P0 78/78;
  frontend 216/216; HTTP 19/19. Cero fail/cancel/skip/todo.
- TypeScript focalizado: 0 diagnósticos, 46 sources/206 imports locales.
- Readiness dry-runs PASS, publicación/CONTRACT siguen NO-GO.
- Baseline histórico no ejecutado como gate de seguridad. Stress 100/100 y
  Chrome 4 escenarios corresponden a evidencia local previa verificada por hash,
  no a una nueva ejecución remota de esas ventanas.
- El texto final del workflow conserva conteos viejos 75/200; los gates efectivos
  exigen 78/216. Conteos confirmados en logs completos, no inferidos del resumen.
  `gh run view --log` truncó su salida ante el JSON largo del frontend; se leyó
  el ZIP oficial de logs para comprobar también frontend/HTTP/readiness.

**Incidencia de integración externa:** pese a la premisa recibida de autodeploy
deshabilitado, el push disparó automáticamente un build y deployment de preview
Vercel para el mismo SHA. No se ejecutó un comando de build/deploy, pero la
restricción de no provocar build/deploy NO se cumplió por ese efecto del push.
Debió verificarse Vercel antes de publicar; comprobar triggers de GitHub no bastó.
Metadata GET/inspect: `dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B`, READY, source git,
target preview, creado 2026-11-28T14:16:15.397Z, ref feature/landing-page y SHA
del commit anterior. Producción consultada después sigue apuntando a
`dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`, SHA `69c4ecd41c1830f5942fd0e75c032ea2cce89428`,
ref main; no apunta al candidato. Sin rollback, cambios de configuración ni
probes HTTP del preview. Antes de otro push bajo esta restricción se requiere
resolver/verificar el autodeploy externo con autorización separada.

Preservación: 500 fingerprints previos, incluidos hashes de env privados sin
leer sus valores en logs, intactos después de commit/push/CI. Índice vacío.
Este apéndice es el único cambio posterior deliberado, sin reemplazar texto
preexistente y sin incluirlo en el commit aprobado. Reglas/config activas fuera
de selección. Sin PR, cambios de main, force, amend, reset, stash, migraciones,
provider calls ni acceso a datos productivos. Históricos sin referencias/expiry
demostrables y compatibilidad staging siguen bloqueando rollout/CONTRACT;
IMAP From no se presenta como autenticación resuelta.

Engram no disponible: hallazgos, decisión y resumen de sesión quedan aquí.
Evidencia temporal adicional: `finance-integration-before.json`,
`finance-integration-ci.log`, `finance-integration-ci-verification.json`.
Objetivo de commit/push/CI cumplido; incidente de preview automático documentado.
Próximos pasos separados: corregir/verificar integración Git Vercel antes de
futuros pushes restringidos, después históricos/staging/artefactos antes de rollout.

## Contención remota autorizada del preview — 2026-11-28

Verificación final: 2026-11-28T14:30:20Z. Alcance exclusivo: proyecto Vercel
**ejstore-api**, conectado por GitHub a `Est3banj/ejstore-Multi-Tenant`.
El GET del deployment `dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B` confirma ese proyecto,
`source=git`, preview READY, rama `feature/landing-page` y SHA
`6dd1d1afb3c1115403686707e5b12fc2073f7067`. No se infirió el proyecto sólo del
enlace local ni se consultaron/modificaron proyectos ajenos.

**Corrección de interpretación:** `gitProviderOptions.createDeployments=disabled`
controla la creación automática de deployments en GitHub; NO desactiva los
deployments de Vercel. Ese campo y las demás opciones Git permanecen intactos.
El esquema oficial de PATCH de proyecto no ofrece filtro por rama: tampoco
`deploymentPolicy` (fuentes/repositorios/entornos) ni `previewDeploymentsDisabled`
(todos los previews) permiten excluir únicamente esta rama. La alternativa nativa
`git.deploymentEnabled` requiere configuración versionada en el repo y no se
activó localmente como si ya tuviera efecto remoto.

**Decisión y cambio efectivo:** un único PATCH `/v9/projects/{id}` cambió
`commandForIgnoringBuildStep` de ausente/null al siguiente guard remoto:

```sh
if [ "$VERCEL_ENV" = preview ] && [ "$VERCEL_GIT_COMMIT_REF" = feature/landing-page ]; then exit 0; else exit 1; fi
```

No había comando anterior que componer. `autoExposeSystemEnvs=true` ya estaba
habilitado; el `vercel.json` del SHA consultado y el local no contienen
`ignoreCommand` que lo sobrescriba. El guard devuelve 0 únicamente para esa rama
en preview y 1 en los demás casos, preservando el comportamiento anterior de
continuar el build para producción y otras ramas. Se verificaron seis casos
locales de la condición shell, sin ejecutar builds ni scripts del proyecto.

**Límite importante:** esto cancela futuros intentos de preview antes del build
de la aplicación; NO impide crear el registro del deployment ni arrancar el
chequeo de Ignored Build Step. Vercel lo ejecuta al entrar en BUILDING y marca
CANCELED si devuelve 0; cuenta para cuotas y slots. Por tanto, NO se declara
seguro un futuro push bajo una restricción de cero inicios de pipeline/build.
No se realizó un push ni deployment de prueba. Un futuro `ignoreCommand` en el
repo o un cambio de esta configuración requiere revisar nuevamente el control.

**Evidencia read-after-write:** GET independiente confirmó el comando persistido.
Relectura previa al PATCH comprobó que el proyecto no había cambiado durante la
preparación. Comparación completa del objeto proyecto antes/después: sólo
`commandForIgnoringBuildStep` y `updatedAt` difieren; incluye preservación de la
configuración restante sin imprimir env, secretos, credenciales ni hooks.
Producción, routing y lista de deployments comparados antes/después:

- Rama productiva: `main`, intacta.
- Alias `ejstore-api.vercel.app` sigue en `dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`,
  READY/production, SHA `69c4ecd41c1830f5942fd0e75c032ea2cce89428`.
- Lista completa: 18 deployments antes/después, mismos IDs/fechas/estados/targets;
  cero nuevos. El preview del incidente sigue siendo el último y no se eliminó.
- Dominios, destino del alias y metadata productiva comparada permanecen iguales.
  SHA256 del conjunto saneado de evidencia comparada:
  `ee5828635298b141d481981092eefe79e4e5c1d9d601769e30cd306984ab1ddc`.

Fuentes oficiales consultadas:
- https://vercel.com/docs/rest-api/projects/update-an-existing-project
- https://openapi.vercel.sh (esquema PATCH, incluida estructura de deploymentPolicy)
- https://vercel.com/docs/project-configuration/git-configuration
- https://vercel.com/docs/project-configuration/project-settings#ignored-build-step

**Resumen de sesión / persistencia local (Engram no disponible):** se identificó
la integración exacta del incidente, se corrigió la interpretación del flag y se
persistió contención remota selectiva con sus límites explícitos. Ningún
build/deploy/push/commit/PR ejecutado ni cambio de main, dominios, variables,
secretos, hooks o proyectos ajenos. HEAD continúa en `6dd1d1a`, índice vacío.
Diff binario, status e índice antes/después del cambio remoto fueron idénticos;
este apéndice agregado con apply_patch es el único cambio local deliberado de
la sesión. Código y configuración local Vercel preservados. Pendiente: si se
requiere cero inicios de pipeline en futuros pushes, acordar activar la regla
nativa versionada por rama; esta contención no sustituye esa garantía.

## Exclusión nativa versionada de la rama — 2026-11-28

Autorizado completar la exclusión con un commit/push específico. Proyecto remoto
`ejstore-api`, repositorio `Est3banj/ejstore-Multi-Tenant`, `rootDirectory=null`:
la configuración efectiva es `vercel.json` en la raíz. Archivo local idéntico
a HEAD antes de editar. Se agregaron únicamente cinco líneas:
`git.deploymentEnabled = { "feature/landing-page": false }`.
La documentación y el esquema oficiales confirman que las ramas no especificadas
permanecen habilitadas; no se agregó comodín porque una regla coincidente `true`
prevalece sobre `false`. Builds, rutas y región conservados semánticamente.

Commit `2aec04aa3a9a3fb6fc88be0742802440c4a872df`,
`ci(vercel): desactivar previews de feature/landing-page`, un archivo/cinco líneas,
publicado exclusivamente en `origin/feature/landing-page`. HEAD y tracking remoto
coinciden; lectura independiente vía GitHub Contents confirmó el filtro remoto.
Validación JSON, igualdad del resto de configuración y `git diff --cached --check`
PASS. Hooks activos inexistentes; sin bypass. Diff binario local preexistente y
lista de untracked idénticos antes/después del commit; índice vacío. SHA256 del
diff local preservado antes de este apéndice:
`7f873c1b743bbc9814fdb5d0972df9007f1a5478efb6c73f95cfc1b6f8d37470`.

Verificación remota a las **15:07:12Z y 15:09:31Z**: lista completa sin paginación,
18 deployments, mismos 18 IDs anteriores; cero registros para el nuevo SHA.
GitHub: cero check runs y cero commit statuses en ambas consultas; el agregado
`state=pending` con lista vacía NO significa que exista un check pendiente.
Resultado observado compatible con exclusión nativa antes de crear deployment,
no una cancelación por Ignored Build Step. La ventana observada es acotada;
no se ejecutó deployment ni build manual para probarla.

El guard remoto `commandForIgnoringBuildStep` se conserva como defensa adicional,
sin PATCH de settings en esta sesión (`updatedAt=1795876215278` intacto).
Producción continúa en `main`, SHA `69c4ecd41c1830f5942fd0e75c032ea2cce89428`,
deployment READY `dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`, mismos aliases incluido
`ejstore-api.vercel.app`. El preview anterior de `6dd1d1a` permanece existente.

**Resumen de sesión (Engram no disponible):** objetivo cumplido: filtro nativo
versionado y publicado sólo para la rama autorizada, efecto observado sin nuevos
deployments/checks. Sin PR, push de main, build/deploy manual, subdelegación,
cambios de secretos, datos, reglas o pagos. Este apéndice es local, agregado
después del commit; no se incorporó trabajo previo al commit. Próximo paso:
conservar la regla en futuros commits de esta rama; históricos/staging/rollout
continúan siendo tareas separadas con sus bloqueos previos.

## Históricos: herramienta local y preparación CONTRACT — 2026-11-28

**GO unidad offline; NO-GO lectura/migración productiva, rollout y CONTRACT.**
HEAD verificado `2aec04aa3a9a3fb6fc88be0742802440c4a872df`; reglas activas
conservan hash `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`,
firebase.json `e4ea492e6854e11bcb53980063a2b8490acefa9243b3c234adabaf8ff23ac8ba`.
No se reconsultó Vercel ni producción: estado remoto anterior es evidencia
histórica, no una nueva comprobación de esta sesión.

Se agregan seis archivos bajo tests/security-rules: `legacy-link-plan.cjs`,
`legacy-link-metadata.cjs`, `legacy-link-fixture.cjs`, `legacy-links-dry-run.cjs`,
`legacy-link-plan.test.cjs`, `LEGACY_LINKS_READINESS.md`; más este apéndice.
CLI exacta `node tests/security-rules/legacy-links-dry-run.cjs --dry-run --synthetic`.
Plan puro, sin SDK/red/config/env/ADC, referencias y provenance sólo en memoria;
reporte allowlisted con hashes, razones y agregados por tenant pseudonimizado.
Seis clases; fixture de seis enlaces, uno por clase, **no conteos reales**.
No hay apply, lectura de archivos arbitrarios ni endpoint administrativo nuevo.

Hallazgos verificados contra HEAD y código anterior d0644bc7: writer automático
legacy deduplicaba email y almacenaba profileId como accountId; cliente anterior
usaba accountIds[idx]. Bulk actual usa recibos distintos del ID de compra. Sólo
identidad/recibo/owner únicos y parent path verificables permiten reparación.
Índices deduplicados, coincidencias de email o primer registro no prueban identidad.
Expiry existente nunca se extiende. Ausente: únicamente createdAt certificado de
servidor + TTL30d; vencido/revocado/reasignado no produce patch. Plaintext queda
`not-inspected`, incluso en already-safe; limpieza futura requiere fase propia.

Decisión: proyector sólo offline en vez de lector SDK prematuro. `profiles[]` de
compras contiene credential/PIN junto con refs: leerlo y sanitizar después NO
cumple la restricción de adquisición metadata-only. Falta demostrar una fuente
autorizada de referencias sin secretos antes de implementar/autorizar ese lector.
El documento readiness fija STOP/GO, completitud/provenance, convivencia con
resolver estricto, todos los writers Vercel/Functions legacy compatibles antes
de CONTRACT, SWITCH/old-client cut y rollback que preserve deny.

Pruebas nuevas ejecutadas Node22.23.5: **21/21** planificador/CLI/privacidad y
compatibilidad real del resolver/handler con DB sintética. Handlers **26/26** y
HTTP **19/19**: total **66/66**, cero fail/cancel/skip/todo. Candidato **31/31** en
emulador aislado de suite 8089, Java21/CLI15.15.0; apagado al terminar. Dry-runs
sintético/CONTRACT/EXPAND exit0, estos últimos conservan NO-GO publicación.
Baseline 20 es caracterización de leaks, no gate seguro; no repetido. P0 78,
stress100, frontend216 y tipos46/206 conservan la evidencia previa; no reejecutados.
Helpers/writers y suites relevantes cotejados contra HEAD, sin diferencias;
manifiestos readiness del working tree NO se confunden con selección limpia.

**Resumen de sesión / Engram no disponible:** objetivo local completado con
herramienta ejecutable, pruebas y secuencia operativa. Registry leído; fases de
skill ejecutadas sin subagentes ni nuevos artefactos SDD. Sólo seis archivos
nuevos y apéndice aditivo; trabajo dirty preexistente preservado, sin staging.
Sin build/deploy/commit/push/CI remoto, datos ni credenciales reales, pagos,
provider calls, cambios de reglas/config activas, rotación/borrado de enlaces
ni acceso al demo personal. Próximo paso separado: diagnóstico de metadatos del
entorno objetivo con acceso autorizado y fuente metadata-only demostrada; luego
plan de reparación/compatibilidad aprobado, nunca aplicar este dry-run a producción.

## Metadatos productivos autorizados: lector seguro y diagnóstico REAL — 2026-11-28

**Estado actual: GO adquisición metadata-only y diagnóstico; NO-GO migración,
rollout y CONTRACT.** Este apéndice supera el STOP de lectura del apartado
anterior mediante autorización explícita posterior. Engram no está disponible;
resumen persistido aquí y detalle en `LEGACY_LINKS_READINESS.md`.

### Objetivo e implementación

Se implementaron `legacy-link-reader.cjs`, `legacy-links-read-only.cjs` y
`legacy-link-reader.test.cjs`; ajuste pequeño en el planner puro, que conserva
su entrada offline demo-only y añade entrada proyectada exacta `ejstore-web`.
Sin imports nuevos de herramientas en aplicación/Functions.

Fuente segura verificada en writers: compras single con accountId/profileId y
scope escalares; cuenta/perfil con soldTo/purchaseId/status. Recibos bulk son
escalares, pero NO prueban por sí solos la fila/índice histórico. `profiles[]`
mezcla credential/PIN y **no se descargó**, tampoco hijos del array. No matching
por email. Sin prueba suficiente: revisión manual, nunca inferencia de recibos.

Firestore REST con `select.fields`/`mask.fieldPaths` literales antes de red,
query public_links paginada por __name__, joins exactos por batchGet, mismo
readTime de servidor, tope global 1000 incluyendo joins. Cap produce reporte
parcial y deja links sin joins como unclassified, no orphan. Transporte aplica
allowlist de método/URL/body/máscara antes de credenciales; sólo GET metadata de
proyecto y POST runQuery/batchGet, ambos de lectura. Sin SDK/ADC/env secrets.
CLI requiere exactamente `--project ejstore-web --read-only-audit`.

### Resultado real (no fixture)

Comando ejecutado:
`node tests/security-rules/legacy-links-read-only.cjs --project ejstore-web --read-only-audit`.
Proyecto confirmado por metadata HTTP200: **ejstore-web**.

- Snapshot final: **2026-11-28T16:11:25.931269Z**; observado 16:11:27.562Z.
- `partial=false`: **2 public_links reales**, 2 clasificados, 0 unclassified.
- **expired=2**, razón `LINK_EXPIRED=2`; already-safe=0, repairable=0,
  revoked-or-invalidated=0, manual-review=0, orphan=0.
- Bucket tenant `unknown`: 2 vencidos. No atribución de tenant sin scope probado.
- Missing expiry=0, missing purchase ref=0; 2 enlaces referencian compras bulk,
  0 recibos escalares corroborados; 2 createdAt sin procedencia certificada.
- 1 GET metadata proyecto, 1 runQuery, 4 batchGet: 6 HTTP200; 6 documentos
  solicitados incluidos joins/faltantes, **0 escrituras de aplicación**.

Expiry tiene precedencia: estos ceros NO certifican integridad de filas bulk ni
ausencia de ambigüedad o secretos. No se inspeccionó plaintext; no se propusieron
patches para capacidades vencidas, no se extendió TTL. Completitud sólo de
public_links y sus joins solicitados, no inventario global de la base.

Acceso: primer scan exitoso a **16:09:53.253317Z** con los mismos conteos;
HTTP401 inicial resuelto por refresh silencioso oficial de sesión CLI almacenada
(1 refresh, luego 6 HTTP200). No nuevo login interactivo, ADC ni credenciales de
aplicación. Último scan con validación de transporte reforzada: 0 refresh.
Una invocación anterior falló localmente antes de red al resolver el package root
de CLI; corregido con test de regresión. Sin tokens/rutas bearer/raw snapshots
en consola, archivos ni reporte. No se consultaron otros proyectos/proveedores.

### Validación, preservación y siguiente paso

Comando offline:
`node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/legacy-link-plan.test.cjs tests/security-rules/legacy-link-reader.test.cjs`.
**39/39**, Node20.19.0: 21 planner existentes + 18 lector/transporte/sesión,
cero fallos/omitidos/cancelados. Fixtures prueban proyecciones cerradas antes de
red, sentinels, tipos/fechas, namespaces, caps/paginación/readTime, bulk sin
arrays, auth/retries y rechazo del fallback refresh-token-as-access-token de CLI.
No se repitieron las suites de app/P0/HTTP/reglas; sus números siguen históricos.

HEAD continúa `2aec04a`, sin staging; cambios dirty ajenos preservados. Sin
build/deploy/commit/push/aplicar migraciones, cambios financieros/frontend,
provider/Wompi o demo. La renovación OAuth es sólo mantenimiento normal de la
sesión autorizada. Reglas/config activas no fueron editadas en esta unidad.

**Próximo paso:** preparar compatibilidad EXPAND de writers/consumidores y futura
limpieza de payload legacy con autorización separada y revalidación. Conservar
los vencimientos existentes. Este diagnóstico no prueba cierre de exposición ni
versión remota de reglas/servidores y no habilita CONTRACT ni migración.

## Continuación: consumidores efectivos, limpieza sintética y CI — 2026-11-28

**GO preparación local; NO-GO cleanup real/rollout/CONTRACT.** Evidencia detallada
en el apéndice final de `LEGACY_LINKS_READINESS.md`. No nuevo scan de documentos:
último inventario real sigue en 16:11:25Z, dos vencidos, plaintext no inspeccionado.

GET público demuestra frontend viejo alcanzable: MisClientes escribe public_links
con credential por SDK; VerCuenta aún requiere account.credential; Home/Catálogo
invocan helper que lee accounts available; MisServicios alcanza fallback getDoc de
cuenta. Imports/exports/callsites/rutas y hashes cotejados, no sólo grep de strings.
API literal del bundle `https://ejstore-api.vercel.app/api/{name}`: health GET ahora
404 `x-vercel-error: NOT_FOUND`, incluso sin Origin; no trasladar health200 histórico
al estado actual. Sin llamadas a capacidades reales ni lectura de datos de negocio.

Functions metadata GET v1/v2 lista 37 mismos nombres, no 74: compras single/bulk,
getPublicAccount, creación inventario y updates de tickets siguen ACTIVE/nodejs22,
versiones de agosto. Detalle de versiones en readiness. Sin source comparison,
comportamiento desconocido; no archivos desplegados/env/secretos descargados.
Backend relevante y VerCuenta son HEAD; frontend dirty Auth unificado no equivale
a la selección dual Auth aprobada. No se modificaron esas fuentes.

Preparados seis archivos `legacy-link-cleanup*`, `legacy-links-cleanup.cjs` y
`legacy-link-ci.mjs`: borrado incondicional de cuatro campos legacy demostrados,
sólo expiry explícito consumido y currentDocument.updateTime. Fixture por defecto;
apply únicamente demo-ejstore-legacy-cleanup, 127.0.0.1:8091 fijo. Sin transporte
productivo ni opciones para habilitarlo. Lectura productiva previa intacta.
Recibo exacto de commit en memoria permite no-op de sesión y detectar reescritura.
Primer emulador 0/2 reveló REQUEST_TIME != updateTime; corregido y prueba real final
2/2. Reinicio limpia conservadoramente otra vez; no prometer checkpoint durable.

Gate local final Node22.23.5/Java21/JAR1.20.4: **44 offline + 2 emulador**, todos
PASS sin omitidos/cancelados. Workflow manual agrega gate con conteos estrictos;
checker YAML/Bash/locks PASS, sin ejecutar GitHub Actions. `git diff --check` global
detecta whitespace ajeno preexistente en rules/store/constants; no se corrigió.
Check del diff propio tracked PASS. Hashes de rules/firebase.json conservados.
510 fingerprints contrastados: sólo seis archivos nuevos, workflow/checker y los
dos documentos cambiaron; HEAD/índice intactos. Puerto8091 liberado al terminar.

**Resumen de sesión / Engram no disponible:** se verificaron consumidores públicos
y metadata de writers, se implementó y probó limpieza aislada y se preparó CI.
Próximo: artefactos/API saludable, productores/clientes compatibles y revalidación
reciente antes de cualquier limpieza real; staging antes de CONTRACT. Pendientes
funcionales explícitos: resolver actual devuelve metadata/lastEmail sintético,
no prueba entrega legítima de credenciales/códigos. Sin build/deploy/commit/push,
subdelegación, datos demo personal, pagos/provider ni mutaciones productivas.

## API publicada: causa real y preparación de recuperación — 2026-11-28

**Incidente confirmado, no recuperado.** Detalle HTTP+metadata+Git y comandos futuros
en apéndice final de `LEGACY_LINKS_READINESS.md`. A19:08Z API health GET/OPTIONS404
Vercel NOT_FOUND; raíz HTML200; único POST getUserRole sin auth también404 de borde.
Alias independiente apunta a `dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`, main69c4ecd,
source=git/production/READY. **Push del workflow a main sí disparó build/deploy
productivo:** commit2026-11-24T20:04:06Z → creado09.506Z → building10.374Z → alias23.473Z.
Tree sin api.cjs/api/vercel.json, sólo workflow agregado sobre main viejo. Se
corrige la afirmación previa de «sin build/deploy». main local atrasada; se usó
SHA exacto+GitHub ref remoto sin fetch. No atribuir este404 a Wompi/CORS.

Anterior `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc` health200, no certifica auth/CORS/P0;
Git SHA metadata no reconstruye upload CLI. Rollback exacto preparado/no ejecutado.
Preview6dd1d1a health500 FUNCTION_INVOCATION_FAILED: no promover, causa no determinada.
Fix CORS local independiente: añade origin exacto https://ejstreaming.shop;
regresión17/20 antes,20/20 después. Preflight Gitref/rootDirectory nuevo: main FAIL,
6dd/HEAD PASS48 JS/CJS, siempre release NO-GO. Workflow manual-only incorpora gate;
runtime count20. Final Node22.23.5: **7 nuevos +20 HTTP PASS**, wrapper runtime y
checker YAML/Bash/locks PASS. P0/handlers/frontend/rules no repetidos.

**Efecto no previsto:** dos `vercel curl` generaron tokens bypass automáticamente,
sin valores impresos. GET confirmó dos entradas/updatedAt1795892985760. Se detuvo
ese mecanismo; no revocación/rotación por cuenta propia. No afirmar cero mutaciones
remotas. Alias/guard/ramas intactos,18 deployments antes/después, cero nuevos.
Sin build/deploy/rollback/commit/push/dispatch ejecutados en esta sesión, DB writes,
provider/pagos/sourceZip, subagentes ni demo personal. Backend financiero/resolver
y contrato público sin modificaciones; no nuevo scan de documentos reales.

**Resumen de sesión / Engram no disponible:** causa de target incorrecto confirmada,
bug CORS corregido, preflight probado, opciones A disponibilidad/B release coordinada
con tradeoffs/bloqueos persistidas. Frontend viejo revalidado por hashes; Functions37
sin comparar source. Actualizar consumidores/writers y revalidar metadata antes de
cleanup/CONTRACT. HEAD2aec04a e índice vacío. Patches puntuales/aditivos preservan
dirty previo. Cambios propios: config CORS, runtime, preflight+test nuevos, conteo
manual/workflow/checker y apéndices de estos dos docs. No artefacto fabricado.

## Recuperación ejecutada: instant rollback autorizado — 2026-11-28 21:00 UTC

Esta entrada actualiza el estado operativo de los registros anteriores: **API
recuperada por rollback de disponibilidad**, sin certificar seguridad legacy ni
release de funcionalidades nuevas. Sin subdelegación. Engram no disponible;
resumen de sesión persistido aquí.

Antes (20:59:27Z): alias `ejstore-api.vercel.app` del proyecto
`prj_jvI9gtROT69vHWRL1szzwYb5ZKUf`, equipo
`team_vUinIS86mBjwkJTcx0iN9VgF`, apuntaba a
`dpl_CHwbuDmnrRAay2LdosgNR8LZetc9`, SHA main `69c4ecd41c1830f5942fd0e75c032ea2cce89428`;
GET `/api/health` devolvía 404 Vercel NOT_FOUND. Target autorizado exacto
`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc` confirmado READY/production/source=cli,
mismo proyecto/equipo. Metadata Git del upload: feature/landing-page,
`7c0d85e02d05e3884b9dff2ff44a9f8c3e428086`; no se infiere equivalencia con
su contenido subido. URL directa protegida redirigió a HTML de Vercel, por lo que
esa lectura no se contó como health JSON ni se generó bypass.

CLI oficial existente, ayuda verificada, única escritura remota ejecutada:

```sh
vercel rollback dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc --scope team_vUinIS86mBjwkJTcx0iN9VgF --yes --timeout 2m
```

Resultado CLI: Success, completado en 3s. Read-after a20:59:56Z confirma alias y
target production del proyecto apuntando al ID autorizado, todavía READY.
Sus aliases son `ejstore-api.vercel.app` y
`ejstore-api-estebanjurado2005-3239s-projects.vercel.app`, ambos del proyecto.
Dominio del proyecto conservado; productionBranch=`main` e Ignored Build Step
idénticos antes/después. Los **18 IDs de deployments son idénticos**, incluido
latest `dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B`, created1795875375397: cero nuevos
deployments de aplicación, sin build/redeploy/push.

Verificaciones HTTP sin Bearer, cookies ni bypass (20:59:56–21:00:22Z):

| Prueba | Resultado |
| --- | --- |
| GET API `/api/health` | 200 application/json, `{"status":"ok"}` |
| POST API `/api/getUserRole`, `{}`, sin auth/Origin | 401 JSON unauthenticated / UNAUTHENTICATED, «Debe iniciar sesión» |
| OPTIONS `/api/getUserRole`, Origin `https://ejstreaming.shop` | 204; ACAO exacto, methods POST/OPTIONS, headers Content-Type/Authorization |
| GET `/api/health`, mismo Origin principal | 200 JSON y ACAO exacto |
| OPTIONS, Origin `https://admin.ejstreaming.shop` | 204 SIN ACAO: navegador no habilitado |
| GET health, Origin admin | 403 JSON permission-denied, «Origin no permitido» |
| OPTIONS, Origin `https://invalid.example` | 204 SIN ACAO |
| GET health, Origin inválido | 403 JSON permission-denied |
| GET `https://ejstreaming.shop/` | 200 HTML; hosting no modificado |

El POST autorizado se limitó al rechazo sin autenticación, sin invocar operaciones
de negocio. No se probaron usuarios reales, pagos, saldos ni entrega de credenciales.
CORS admin histórico sigue bloqueado; rollback no incorpora fixes P0/reglas ni
certifica Wompi. Sin cambios de DB/datos, env/secrets/configuración productiva,
reglas, otros proyectos, credenciales CLI, commits ni PR. No se usó `vercel curl`.
Cambios locales previos preservados; única edición propia: esta nota aditiva.

Próximo paso pendiente, fuera de esta autorización: release API trazable y validada;
no volver a publicar main actual (carece del backend). Preview6dd1d1a con health500
no promovido. Incidente de bypass previo permanece separado, sin revocaciones.

## Diagnóstico de cold start del preview y cierre local — 2026-11-28

**Fallo de dependencias reproducido y corrección local verificada con paquetes
reales. No certifica el runtime remoto ni habilita promover el preview existente.**
Engram no está disponible en esta sesión; esta sección persiste hallazgo, decisión,
evidencia y pendientes. No se usaron subagentes ni skills ajenas a esta tarea backend.

### Evidencia remota de sólo lectura y límite de logs

- `vercel inspect` y GET `/v13/deployments/dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B`:
  preview READY, SHA `6dd1d1afb3c1115403686707e5b12fc2073f7067`, builder
  `@vercel/node`, entry `api.cjs`, Node `22.x`; inspect muestra función de 103.73 KB.
  GET del proyecto confirma `rootDirectory=null` (raíz), framework null.
- `vercel logs <deployment> --no-follow --no-branch --json --limit 20 --since 24h`,
  con y sin filtro error: exit 0, cero registros. GET de metadata del equipo:
  plan **hobby**. Retención real documentada: **1 hora**, no 24 horas ni indefinida:
  https://vercel.com/docs/logs/runtime#limits (consultado en esta sesión).
  La invocación fallida histórica de 19:09:47Z supera esa ventana a las 21:17Z.
  `--since 24h` no extiende la retención. No se recuperó una traza remota.
- Un GET ordinario, sin cookies/tokens, al URL exacto del preview `/api/health`
  a las 21:17:05Z devolvió **302**, no un nuevo 500 ni una prueba de recuperación.
  No se siguió la redirección ni se generaron/reutilizaron bypass tokens.
- GET del árbol de archivos del deployment: **404 File tree not found**.
  No se afirma haber inspeccionado contenido empaquetado ni archivos secretos.
- `vercel env ls preview`, salida filtrada en memoria: existen los NOMBRES
  `FIREBASE_SERVICE_ACCOUNT` y `GOOGLE_CLOUD_PROJECT`. No se leyeron valores;
  presencia actual no prueba validez ni el snapshot de env del deployment viejo.

### Causa reproducible y corrección

`api.cjs` está en la raíz y su comentario documenta que el builder instala el
`package.json` más cercano. El commit del preview declara las dependencias del
backend sólo en descriptores anidados, pero su manifiesto raíz no declara
`express`, `firebase-admin`, `axios`, `imapflow`, `nodemailer`, `pino`, `uuid`
ni `@google-cloud/secret-manager`. La revisión estática previa comprobaba
erróneamente `api/package.json` y daba PASS sin comprobar el instalador real.

Control negativo: copiar exclusivamente fuentes del grafo y límites de paquete
desde objetos Git de `6dd1d1a`, instalar su lock raíz con
`npm ci --omit=dev --ignore-scripts --no-audit --no-fund`, e importar realmente
`api.cjs` con Node **22.23.5**. Instalación exit 0; import exit 1:
**MODULE_NOT_FOUND: express**, `api/src/app.js:1:17`, antes de inicializar Admin.
Esto demuestra un defecto suficiente de arranque en ese source/install contract;
sin la traza remota no se adjudica como única excepción del deployment histórico.

Las dependencias necesarias y su lock ya estaban en los cambios locales ajenos
de `package.json`/`package-lock.json` al comenzar esta unidad. Se conservaron sin
reescritura, regeneración ni selección global. Control causal: MISMAS fuentes de
`6dd1d1a`, sustituyendo SÓLO esos dos archivos raíz por sus versiones locales:
instalación exit 0, import y pruebas HTTP exit 0. No hizo falta cambiar handlers,
credenciales ni la inicialización de Firebase para resolver el defecto reproducido.

Cambios propios:
- `api-source-preflight.cjs`: comprueba manifiesto/lock RAÍZ y dependencias
  externas reales; conserva límites CommonJS de api/functions. El HEAD publicado
  ahora falla correctamente por las ocho dependencias ausentes.
- `api-source-preflight.test.cjs`: conserva el fallo de main sin API y exige
  detectar el defecto en `6dd1d1a`/HEAD; ya no vende su antiguo PASS como readiness.
- `api-boot.cjs` + `api-boot-child.cjs`: fixture temporal sin node_modules heredados,
  instalación de lock sin lifecycle scripts, import normal de todos los handlers,
  Firebase Admin real, proyecto sintético `demo-ejstore-boot`, env de emulador
  local y SIN secretos/.env/ADC heredados. El guard de sockets permite únicamente
  HTTP al servidor efímero propio; cualquier otra conexión falla la prueba.
- Workflow manual local: nuevo gate `node tests/security-rules/api-boot.cjs --ref
  "$GITHUB_SHA"`; su validador exige ese comando. No se ejecutó CI remoto.

### Resultados finales y evidencia retenida

Directorio base: `/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/`.
Cada fixture guarda `source-hashes.json`, `install.log`, `boot.log` y fuentes sin
secretos. Los temporales no tienen retención garantizada; esta nota conserva el
resultado duradero. Intentos intermedios de harness se conservaron: config npm
duplicada `/dev/null`, normalización de argumentos net y aserción OPTIONS errada
(el contrato real devuelve 204 sin ACAO; POST externo devuelve 403). Se corrigió
el harness sin modificar el middleware ni relajar el rechazo al Origin externo.

| Verificación | Resultado final | Fixture |
| --- | --- | --- |
| Source/lock exactos `6dd1d1a` | install 0, boot 1, `MODULE_NOT_FOUND: express` | `ejstore-api-boot-va5yxI` |
| Mismas fuentes + sólo manifiestos raíz locales | install 0, boot 0, 52 handlers válidos | `ejstore-api-boot-fvzWzU` |
| Grafo del working tree, instalación aislada | install 0, boot 0, 52 handlers válidos; también apex CORS | `ejstore-api-boot-II8Lpl` |
| Ambos arranques positivos | health 200 JSON, getUserRole sin auth 401, preflight permitido 204 + ACAO exacto, POST Origin externo 403 sin ACAO, ruta desconocida 404 | Admin real: 1 app; conexiones externas intentadas: 0 |
| Regresiones de preflight | **7/7**, cero skip/cancel/todo | Node 22.23.5 |
| Contrato workflow YAML/Bash/locks | PASS | `check-workflow.py` |

La inicialización real se verificó en modo emulador sin servidor DB/Auth y sin
invocaciones autenticadas; no prueba credencial de preview ni llamadas a Firebase,
pagos, mail o handlers de negocio. No se hicieron builds de ningún tipo.

### Estado final / próximo paso

A las **21:21:36Z**, alias de producción sigue apuntando a
`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`; GET `/api/health` **200 JSON**.
Listado sigue con **18 deployments**, último `dpl_An3KkhD5m5VzbmVzKg7UcAzjpa3B`:
cero nuevos. HEAD sigue `2aec04aa3a9a3fb6fc88be0742802440c4a872df`, índice vacío.
No se cambiaron producción, main, env, datos, pagos, secretos, aliases ni políticas
remotas. Sin build/deploy/promote/rollback/commit/push/PR. Dirty previo preservado.

Diagnóstico y arranque local cerrados. Pendiente fuera de esta autorización:
integrar selectivamente los manifiestos raíz compatibles y gates nuevos; obtener
un artefacto autorizado y comprobar cold start remoto con su env real. El preview
existente sigue sin validación remota y NO se promueve. No confundir los resultados
de source/boot local con una reparación de ese deployment inmutable.

## Integración selectiva del contrato de arranque — 2026-11-28

Autorización: manifiestos runtime API + preflight/cold start + workflow manual,
commit/push sólo a feature/landing-page y ejecución de CI. Engram no disponible.
Base revisada: 2aec04aa3a9a3fb6fc88be0742802440c4a872df, igual a origin al comenzar.

Se agregan al manifiesto RAÍZ únicamente ocho imports directos del grafo backend:
@google-cloud/secret-manager 5.6.0, axios 1.21.0, express 5.3.0,
firebase-admin 12.7.0, imapflow 1.7.8, nodemailer 9.1.1, pino 8.21.0, uuid 9.0.1.
Versiones exactas del lock local previamente probado; lock candidato regenerado
desde HEAD en copia temporal, npm 10.8.2/Node 22.23.5, sin lifecycle scripts.
Scripts, dependencias frontend y devDependencies directas de HEAD conservados.
La resolución backend agrega 181 entradas y actualiza transitivas compartidas;
no se seleccionan las adiciones frontend/scripts del manifiesto local ajeno.

Control negativo repetido: fuentes/lock exactos 2aec04a, npm ci producción exit 0,
import real exit 1/MODULE_NOT_FOUND express (fixture ejstore-api-boot-pHuTq6).
Snapshot positivo limpio: 48 fuentes, instalación raíz --omit=dev --ignore-scripts,
52 handlers reales, Admin SDK real/una app, health200, sin auth401, CORS204,
Origin externo403, desconocida404, cero conexiones externas intentadas.
Proyecto demo y loopback efímero; sin credenciales, ADC, .env ni DB real.
Preflight 7/7; candidate31, handlers26, P0 emuladores78, frontend216,
TypeScript/import closure, HTTP runtime19 y checker YAML/Bash PASS.

Workflow sólo workflow_dispatch/contents:read, checkout con historial para los
controles negativos; instala paquetes raíz en fixture por lock sin scripts.
Los gates anteriores conservan sus fuentes; no se incluye legacy cleanup/planner.
El readiness histórico aún muestra su mapping anidado antiguo: no es el instalador
usado por el gate nuevo y no prueba el contrato raíz ni un artefacto.

Antes del push: Vercel rootDirectory=null, Node22.x, exclusión nativa de la rama
false e Ignored Build Step limitado a preview/feature/landing-page verificados.
18 deployments; producción sigue dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc READY.
CI remoto y comparación posterior se registrarán al completar la ejecución.
NO-GO release: prueba fuentes/instalación/arranque aislado, no artefacto Vercel ni
env remoto. El preview viejo no fue reparado ni redesplegado. Sin build/deploy,
promote/rollback, cambios de main/env remotas, pagos/datos reales ni subagentes.

### Cierre de integración / resumen de sesión — 2026-11-28 22:38:59Z

**Goal:** integrar sólo dependencias runtime raíz y gates de arranque/preflight;
commit/push feature/landing-page + CI manual, sin release.
**Instructions:** preservar dirty previo; sin build, deploy, main, PR, env/datos
remotos ni subdelegación. Engram ausente: resultados persistidos aquí.

**Accomplished:** commit convencional a92aff75d1fd58b07bf89d909b0d0ecfa39ca74d,
9 archivos seleccionados por patch al índice desde snapshot limpio. Push normal
a origin/feature/landing-page; HEAD, origin y ls-remote coinciden; índice vacío.
Los manifiestos locales originales conservan sus bytes y sus cambios más amplios.
Fingerprint de 520 paths: sin alteraciones ajenas; sólo gates propios y esta nota
aditiva. Workflow/checker locales mantienen el gate legacy ajeno no seleccionado.

CI manual **SUCCESS**, SHA exacto del commit, workflow_dispatch:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46197391418
Logs oficiales descargados por API (el primer cache de gh --log estaba incompleto):
Node22.23.5, npm ci producción exit0; cold start exit0, 52 handlers, Admin real1,
health200/unauth401/CORS204/externo403/desconocida404, conexiones externas0.
Preflight7, candidate31, handlers26, P0 emuladores78, frontend216, HTTP19: todos
pasaron; TypeScript/import closure y readiness también. Sin build de proyecto.

**Discovery:** GitHub creó además el run push 46197385540 para el workflow viejo
.github/workflows/ci-cd.yml y lo rechazó por problema de archivo; jobs=[] y cero
jobs ejecutados. Archivo idéntico a 2aec04a (diff vacío); no es fallo del gate manual:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46197385540
Su estructura preexistente ubica e2e fuera de jobs; corrección fuera de este alcance.

**Remote final:** metadata GET antes/después idéntica: mismos 18 IDs/timestamps,
sin deployment nuevo ni registro para nuestro SHA. Exclusión nativa y defensa
Ignored Build Step preservadas; producción dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc READY,
GET público normal /api/health 200 {"status":"ok"} a las 22:38:59Z.
No se usó vercel curl ni se generaron bypass tokens en esta unidad.

**Next steps / limits:** integración completada; release permanece NO-GO hasta
autorización y verificación de artefacto/runtime/env remoto compatible. No se
reparó ni redesplegó el preview viejo. ci-cd.yml requiere revisión separada.
**Relevant files:** package.json + package-lock.json (selección runtime raíz),
api-source-preflight.cjs/.test.cjs + api-boot.cjs/api-boot-child.cjs (gates reales),
security-compatibility.yml + check-workflow.py (manual-only), STAGE4.md (evidencia).
Esta subsección posterior al CI queda local/aditiva, sin un segundo commit.

## Evidencia remota histórica retenida en reconciliación — 2026-12-03

Las dos secciones siguientes se conservan desde main `3be8878` como evidencia
del 2026-11-29, sin recertificar artefactos ni describir la entrega actual.
La reconstrucción congelada local continúa anclada en `a92aff75` más sus cuatro
overlays; no se sustituye por el contrato remoto ni por la receta Linux `ca87`.

Siguiente fase finita: artefactos API/frontend/eventos con procedencia verificable,
entorno/permisos target y plan de corte existente. SOURCE PASS no habilita release.
Sin build/deploy/rollback/promote, cambios main/env/IAM, datos/pagos productivos,
PR, force/amend/reset/stash, bypass Vercel ni subdelegación.

## Artefacto API Linux x64 verificado — 2026-11-29

Autorización explícita: generar y verificar API en runner GitHub Actions Linux
aislado, sin publicación automática. Fuente exacta e inalterada:
`ca87f97ed8b3047374f929b103c565f4d24803e2`, árbol
`465fc84231a08d0cd4b16d468f47e10e6e45ba6c`. Prueba previa de fuente:
run `46211804904`, workflow manual, conclusión success y gates comprobados por API
GitHub de sólo lectura. Engram no disponible: esta nota y SESSION.md temporal
conservan los resultados.

Se amplía el workflow manual ya registrado, con `generate_linux_api` booleano
false por defecto y fuente limitada al SHA autorizado. Validación conserva sus
gates originales; el job de artefacto requiere opt-in y `workflow_dispatch`.
Checkout de receta y fuente en directorios separados sin credenciales persistidas.
El token GitHub read-only sólo se proporciona al paso de consulta de CI previa;
instaladores, CLI y aplicación reciben un entorno allowlisted sin ese token ni
credenciales Vercel/Firebase. HOME aislado y settings locales no secretos evitan
link/pull. Herramientas separadas por lock; npm ci --ignore-scripts, sin hooks
de aplicación. No se instala tooling global.

Receta inicial `202128f`; el primer run `46216057917` compiló pero rechazó el
artefacto por ejemplos `/Users/stephen` en comentarios del SDK oficial Storage.
La corrección `be336f505f96aa31d2b482b402bd8e014067d3a0` distingue esos comentarios
de referencias al workspace original. Cinco regresiones offline y checker
YAML/Bash PASS; se conserva el aislamiento efectivo de módulos del smoke.

Run final: https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46216176930
(attempt 1, success). Ubuntu 24.04 Linux x64, Node v22.23.5, npm 10.9.9,
Vercel CLI 53.3.2, builder @vercel/node 5.7.17 observado en builds.json y su
descriptor instalado. Receta distinta de la fuente, registrada en manifest.
Comando local al runner: `vercel build --prod --standalone --non-interactive`.
Frontend no recompilado; su archivo estático previo permanece como evidencia
independiente. No se afirma reproducibilidad binaria entre npm/plataformas.

Output API v3 relocalizado, fuente original ocultada antes del arranque: runtime
nodejs22.x y architecture x86_64; dependencias cargadas exclusivamente desde el
artefacto, SDK Admin real, 52 handlers reales. Health 200, sin sesión 401,
CORS apex/admin/Hosting 204, origen ajeno 403, ruta inexistente 404,
recuperación privada 401 y capability malformada 404 con private/no-store.
Cero intentos de conexión externa. Configuración SDK demo sintética, sin lectura
o escritura de datos ni ejecución financiera.

Artifact GitHub `15292061273`, nombre `linux-api-ca87-46216176930-1`, ZIP
3536152 bytes, digest verificado tras descarga:
`sha256:78f12957ef67234d59d5782a1844beb372fb9d449794781ca5849ee0f91381b9`.
Retención GitHub: 14 días. Archivo interno `api-build-output.tar.gz`, 3456081
bytes, SHA256 `865c7840f453247e8bd4319ac520d4fb3c6e531f4d772a24c311719b8f6fdf9a`.
1645 archivos cotejados con inventario SHA256; los 48 módulos fuente coinciden
byte por byte con los objetos Git ca87. Cero binarios nativos, enlaces externos,
archivos privados de entorno o payloads PEM privados completos detectados.

Evidencia descargada y verificación independiente:
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/linux-api-evidence/`.
Incluye ZIP original, manifest, source-ci-proof, preflight, packaged-smoke,
inventario de archivos y download-verification.json.

Se trabajó en worktree limpio temporal y se publicaron commits únicamente a
feature/landing-page: el árbol original conserva HEAD ca87 y sus 2256 rutas,
incluidos cambios dirty y archivos ignorados del snapshot anterior, sin cambios
de bytes/modos. main remoto conserva 69c4ecd41c1830f5942fd0e75c032ea2cce89428.
Comparación read-only antes/después: mismos 18 deployments, alias productivo
en dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc, health 200; cero deployments nuevos.

Resultado: API empaquetada calificada en Linux x64. `releaseReady=false`:
IAM remoto, matriz de dominios, eventos y corte/migración siguen fuera de esta
calificación. Sin deploy/promote/rollback, PR, modificación de main, secretos,
entornos remotos, pagos o datos productivos; sin subdelegación.

## Alineación Git main y control de publicación — 2026-11-29

Esta sección actualiza el estado histórico anterior. La aplicación publicada
usa exactamente `ca87f97ed8b3047374f929b103c565f4d24803e2`; la integración
conserva además las recetas operativas revisadas hasta `273d9ab`.

Observación read-only de las 18:20 UTC: API productiva
`dpl_2jGEzyninHJJoBZJjxfEXuavstkw`; Hosting release `1795965113095000`,
versión `sites/ejstore-web/versions/9e392a4a1aa1c31d`. Apex/admin responden
200 con `index-AggkkfJx.js`; health 200 con CORS exacto para ambos origins.
RootDirectory null, Node22, productionBranch main y
`autoAssignCustomDomains=false`. Esta tarea sólo integra Git y valida source.

Guardas incluidas junto con la alineación, antes del push:

- `vercel.json`: `git.deploymentEnabled.main=false`, preservando el bloqueo
  existente de feature/landing-page y el comportamiento de las demás ramas.
- CI/CD legacy reemplazado por un stub válido, exclusivamente manual, que
  imprime la deprecación. Sin checkout, secretos, build ni publicación.
- Security/compatibility conserva su ejecución exclusivamente manual y
  `generate_linux_api=false` por defecto. La receta Linux queda disponible,
  pero no se ejecuta en esta tarea.
- El validador YAML verifica ambos workflows y las guardas nativas de Git.

Los conflictos con main viejo se resuelven contra el árbol Git revisado,
nunca contra el working tree dirty. Todos los archivos de aplicación y sus
configuraciones coinciden con ca87; la única diferencia en configuración
Vercel es la guarda Git de main. El manifiesto de validación source reconstruye
ese overlay exacto y conserva por separado la huella API publicada anterior;
no modifica la procedencia de ningún artefacto ni habilita `releaseReady`.

La CI manual valida source sin construir ni publicar. `releaseReady=false`
es el bloqueo de publicación de esa CI, no una declaración sobre la salud del
servicio ya publicado. El freeze de writers legacy, limpieza histórica,
restricción de reglas y autenticidad IMAP continúan como trabajo separado.

## Seguimiento local retenido en reconciliación — 2026-12-03

Las notas siguientes provienen de la historia local hasta `d3c8d39`. Sus fechas
y autorizaciones describen cada operación original, no una autorización nueva.

## Release congelada compatible — 2026-11-28

**Preparación local operable; NO-GO release/CONTRACT.** Base exacta
`a92aff75d1fd58b07bf89d909b0d0ecfa39ca74d`. Engram no disponible; esta sección
persiste decisiones, hallazgos, evidencia y próximos pasos. Registry revisado,
fase sdd-apply usada inline, sin subdelegación ni diseño frontend forzado.

### Entrega y alcance verificable

- `release-candidate.json`: contrato machine-readable con SHA base, hashes
  esperados y cuatro reemplazos con contexto único en **tres paths**:
  config CORS, respuesta pública y expectativas HTTP. Es un **draft no cometido**;
  el commit base NO contiene esas correcciones. No selecciona Auth unificado,
  dependencias/scripts frontend locales ni `.vercelignore` dirty.
- `release-readiness.cjs`: valida objetos Git, grafo CommonJS literal, descriptor/
  lock raíz, ocho imports backend con versiones exactas, orden de ruta API,
  exclusión nativa de rama, CORS y hashes. Emite manifiesto expandido con hashes
  individuales de **48 módulos API** + descriptores, **142 inputs frontend** y
  tooling local identificado como no cometido. Registry: **52 rutas**; el arranque
  real de los 52 handlers/Admin queda probado por el CI previo, no por el conteo
  estático del nuevo validador.
- Root lock SHA256:
  `70a76b5afe7f66cf82a75cd3451e63d90f1899df264adc7ad85580dda8f3fa18`.
  API seleccionada+descriptores:
  `46ca530a1575619bee4324bea6fbafe56841d4e288ad3fa6ca0109f9d34f12b1`.
  Inputs frontend:
  `333ad7cc18843b7d045cff5e311541934b8b16f046551e7f804141db1df2eafe`.
- `--emit-review-patch` produce patch revisable de esos tres paths desde Git,
  independientemente del diff global dirty. La suite verifica reversibilidad
  con `git apply --reverse --check` en su snapshot temporal; no aplica el patch.
  Las fuentes temporales son archivos regulares, no symlinks al working tree.
- La prueba escribe `release-manifest.json`, `release-compat-reviewed.patch` y
  `tests.log` en `T/opencode/release-compat-*`; imprime ubicación y SHA256.
  Son evidencia de source, **no artefactos ejecutables de entrega**.

### Compatibilidad corregida y límites

El apex faltaba en HEAD; el patch selecciona exactamente `https://ejstreaming.shop`
y conserva admin, Firebase Hosting y CSV aditivo para tenants. Sin wildcard.
El fix CORS local preexistente no se reescribe. `accounts.js` ahora retorna
`account.credential: {}` DESPUÉS de la prueba de capacidad/asignación: el cliente
viejo documentado ejecuta `Object.keys(result.account.credential)` y la omisión
le producía una excepción. La prueba usa esa expresión del componente histórico
y la respuesta del handler seleccionado real. **No restaura passwords/PIN ni
promete entrega de credenciales en la vista pública**; conserva metadata/code.
El `lastEmail` sintético preexistente tampoco se presenta como extracción real.
Revocados, vencidos y cross-tenant siguen denegados; cero escrituras de lookup.

El generador SDK viejo todavía puede crear referencias ambiguas y plaintext.
El parche de respuesta NO lo vuelve compatible con el resolver estricto. Los
37 Functions del inventario anterior tienen comportamiento desplegado desconocido.
No se certifica API nueva + frontend viejo como combinación completa. Frontend
nuevo + backend viejo tampoco: faltan endpoints EXPAND. El frontend debe conservar
su Auth dual de Git; el working tree unificado no es el candidato.

### Entorno: observación nueva de nombres, no secretos válidos

`--source-only --remote-metadata`, **23:31:29Z**: proyecto ejstore-api, raíz null
(raíz del repo), Node22.x, system envs expuestos, producción sigue
`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`. Defensa Ignored Build Step y createDeployments
disabled coinciden. No se infiere que esta exclusión Git bloquee publicación manual.
`FIREBASE_SERVICE_ACCOUNT` existe para production: **PRESENT_NOT_VALIDATED**.
Es el único nombre de credencial admitido por `adminInit.js`; FIREBASE_CONFIG no
es alias. Formato JSON, project_id y permisos siguen sin validar. Variables de
emulador en production bloquean el gate; preview/branch-only no cuenta como prod.

Telegram/FF/monitoring son condicionales; ALLOWED_ORIGINS es aditivo. Wompi/SMTP
por tenant no se convierten en requisitos globales ni se consultan. Los seis
inputs VITE_FIREBASE_* y VITE_API_URL están enumerados en el manifiesto, no
inspeccionados remotamente. El nombre real es **VITE_API_URL**, no API_BASE_URL.
Su default es `/api` relativo: el hosting de HEAD reescribe todo a index.html,
sin proxy API; por eso este hosting necesita base explícita en el input frontend.
La identidad privada del Admin y su coincidencia con ejstore-web quedan UNKNOWN.

Incidente de inspección: el primer GET crudo de metadata del proyecto devolvió
campos de bypass y ciphertext ajenos al objetivo; aparecieron en la salida de
herramienta. No fueron descifrados ni copiados a los archivos de release. El nuevo
wrapper captura en memoria y emite sólo proyección permitida; nunca registra
respuestas/errores crudos. No se crearon/revocaron tokens. Cualquier tratamiento
de los bypass existentes requiere su autorización separada; no se los repite aquí.

### Comandos SAFE reproducibles (Node 22)

Desde la raíz, con `node` apuntando a Node22; sin instalación ni lifecycle scripts:

```sh
node tests/security-rules/release-readiness.cjs --source-only
node tests/security-rules/release-readiness.cjs --source-only --remote-metadata
node tests/security-rules/release-readiness.cjs --emit-manifest
node tests/security-rules/release-readiness.cjs --emit-review-patch
node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/release-readiness.test.cjs
node tests/security-rules/release-readiness.cjs --require-release-ready
```

Los cuatro primeros comandos sólo emiten stdout; remoto hace lecturas metadata
con CLI opaca, sin env pull ni helper curl. La suite sólo crea fixtures locales
y HTTP loopback. `--source-only` exit0 significa fuente válida, mantiene
`releaseReady:false`; sin consulta remota muestra NOT_CHECKED, no MISSING.
`--require-release-ready` **exit1 esperado**: siete blockers con metadata vigente,
o además LIVE_ENV_METADATA_NOT_CHECKED en modo offline. Este validador de
preparación no contiene un override para fabricar GO ni un modo de deploy.

### Procedimiento del futuro operador (no ejecutado)

1. Integrar selectivamente el patch revisado y tooling, revisar el SHA definitivo
   y regenerar/revisar hashes desde ESE commit. No tomar el árbol dirty completo.
2. Resolver primero convivencia: actualizar/rutear/congelar todos los writers
   viejos, incluidos Functions y pestañas antiguas. Revalidar en fase autorizada
   el inventario metadata-only; el snapshot de dos vencidos a 16:11:25Z es viejo.
   No inferir asignaciones por emails ni resucitar enlaces para evitar un rechazo.
3. Obtener API/frontend con procedencia verificable del mismo SHA y contrato de
   inputs. Hoy faltan ambos; dist/.vercel/output viejos y preview 6dd1d1a no sirven.
   No se propone ni ejecuta build local/remoto bajo la restricción vigente. Un
   artefacto confiable ya existente externo sólo es opción si se prueba su
   procedencia; no sustituye la validación de entorno/compatibilidad.
4. Validar por proceso autorizado el runtime del candidato con su entorno real:
   credencial/proyecto/permisos, health, rechazo sin auth, main/admin/tenants,
   ownership single/bulk, no-store y respuesta del consumidor viejo/nuevo. El
   health del rollback no certifica el candidato. Revisar inputs frontend y base.
5. Publicación futura **por componente**, backend EXPAND antes del frontend sólo
   después de resolver writers/convivencia. Frontend: hosting ejstore-web con
   configuración del commit revisado, scope hosting únicamente. Nunca deploy
   Firebase global que arrastre Functions, Storage, rules o índices.
6. SWITCH con recarga/retiro de clientes viejos y seguimiento de writers. CONTRACT
   separado requiere evidencia fresca, staging y aprobación propia. Hasta entonces
   las reglas activas siguen con la exposición baseline; no se declara cerrada.
7. Rollback recuperado sólo es referencia histórica pre-CONTRACT; **no elegible**
   después del deny. Para CONTRACT hace falta rollback API/frontend compatible con
   reglas cerradas. Nunca promover preview roto ni reabrir secretos por rollback.

### Resumen de sesión

Objetivo: preparar fuente compatible y validador operable, sin publicación.
Decisión: manifiesto congelado + overlay explícito, gate de release fail-closed.
Ejecución nueva: preflight **7/7**; pruebas nuevas y suites congeladas, resultado
final/ubicación/hash se agregan debajo. CI anterior SUCCESS de a92aff7 conserva
31 reglas/26 handlers/78 P0/216 frontend/cold start Admin real; no se repitió ni se
adjudica al draft nuevo. GET público normal health respondió `{"status":"ok"}`.
Sin consulta nueva de datos Firestore, pagos, providers, env values descifrados,
ADC/.env, builds, deploys, rollback/promote, commits/push/main/PR ni subagentes.
HEAD e índice permanecen. `runtime.test.cjs` tiene dirty previo ajeno; sólo se
agregó la expectativa credential vacío, sin seleccionar su diff entero.
Siguiente paso: revisión/integración selectiva del draft y resolución de los siete
bloqueos explícitos; la preparación NO habilita publicación ni CONTRACT.

### Evidencia final de esta preparación

Node **22.23.5**: validador **14/14**, cero fail/skip/cancel/todo. Incluye ejecución
independiente de **32/32** pruebas congeladas (**20 HTTP + 12 links**), también
sin omitidos/cancelados. Preflight **7/7** ejecutado aparte. La prueba negativa
del gate final confirmó exit1 con source PASS; modo source confirmó exit0 con
releaseReady=false. Env production requerido presente/no validado, sin nombres
de emuladores. Última metadata nueva: 23:31:29Z; no se atribuye a esa lectura un
nuevo listado de los 18 deployments ni una revisión de los documentos históricos.

Fixture final:
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/release-compat-0Q4kcb/`.
Patch SHA256:
`396e6f176eee388c11728e21c44b92c7a23e7ceb7a7ce590c73f6fba6e74bc35`.
Manifiesto expandido SHA256:
`ba5a9a80d70e544f081fb5b418fd7f081f3139f5b147035c0895de5189bc960b`.
Incluye hashes del tooling local y de cada input; no secretos ni valores de env.
`tests.log` conserva la ejecución HTTP/links. Los intentos preliminares quedaron
en otros temporales: expectativa antigua sin credential, lock API faltante en
fixture y comparación equivocada con harness dirty; se corrigió la selección/
fixture sin descartar el dirty ajeno ni debilitar guardas de autorización.

`git diff --check` acotado PASS; HEAD a92aff7 e índice vacío verificados al cierre.
Archivos propios: release-candidate.json, release-readiness.cjs/.test.cjs,
accounts.js (dos líneas), runtime.test.cjs (sólo expectativa credential), esta
nota. Config CORS ya dirty coincide con el overlay, sin escritura adicional.

## Integración selectiva y CI sobre commit exacto — 2026-11-28

Autorización ejecutada: integrar candidato/validador y correr CI manual sin
publicar. Baseline local y remoto comprobado antes de integrar:
`a92aff75d1fd58b07bf89d909b0d0ecfa39ca74d`. Índice inicialmente vacío.
Se verificaron los hashes reales del patch y manifiesto expandido indicados en
la sección anterior; el artefacto temporal existía y coincidía.

### Selección y referencias

- `6ea51355a1d8b5556c9a9dcca5fc7605bc1dd49d`:
  `ci(release): validar candidato compatible sin publicar`.
- `5d2009595032398303ed92de7c6842bdf210afc9`:
  `fix(ci): aislar temporales del validador compatible`.
  Corrige el runner propio: conservar TMPDIR y crear el padre de fixtures antes
  de mkdtemp. El primer ensayo falló explícitamente; no se ocultó ni se omitió.
- Push únicamente a `feature/landing-page`, sin force/amend. HEAD y ref remoto
  comprobados iguales al segundo commit. Main permanece en
  `69c4ecd41c1830f5942fd0e75c032ea2cce89428`; no se modificó.

Selección total: 11 archivos. Fuente: CORS apex exacto, credential vacío después
de validar el token y dos expectativas puntuales del harness HTTP. Tooling:
manifiesto, validador, sus 14 tests, runner CI y `RELEASE_CANDIDATE.md`.
CI: paso manual nuevo, contador HTTP 19→20 por el origen adicional y contrato
offline del workflow. No se incluyeron herramientas legacy locales ni cambios
auth/unified, reglas, env, configuraciones Firebase o dependencias dirty.

El manifiesto conserva base+overlays y SHA256 del patch revisado. El CLI ahora
inspecciona el HEAD efectivo y exige GITHUB_SHA coincidente en CI; compara sus
inputs con los hashes congelados, sin reemplazarlos por hashes nuevos de HEAD.
El manifiesto/tooling/evidencia quedan fuera del hash de sus propios inputs.
Las pruebas comparan además los archivos del checkout limpio con la selección.
No se depende de rutas temporales locales en CI. Grafo: 48 módulos API,
52 handlers y 142 inputs frontend. Metadata histórica no acredita entorno live.

### Evidencia nueva

CI manual **SUCCESS**, evento `workflow_dispatch`, SHA exacto del segundo commit:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46202973578

Logs verificados, todos sin fail/skip/cancel/todo:

| Gate | Resultado |
| --- | --- |
| Preflight | 7/7 |
| Arranque frío con paquetes reales | PASS; 52 handlers, una app Admin real, cero conexiones externas intentadas |
| Reglas candidate | 31/31 |
| Handlers/registry/enlaces | 26/26 |
| P0 y Wompi con fixtures de emulador | 78/78 |
| Frontend, tres proyectos | 216/216 |
| TypeScript/import closure | 0 diagnósticos; 46 fuentes, 206 imports |
| HTTP runtime | 20/20 |
| Validador nuevo | 14/14; incluye 20 HTTP + 12 enlaces reconstruidos |
| Gate source/release | source PASS, releaseReady=false; exit final 1 comprobado expresamente |

El CI histórico `.github/workflows/ci-cd.yml` produjo una ejecución de push
fallida con **cero jobs**, separada del CI manual exitoso:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46202972396
Su YAML preexistente sigue fuera de esta selección; no se ejecutaron sus builds.

### Producción y preservación

Metadata oficial GET antes/después: mismos **18 IDs**, cero deployments para el
SHA nuevo, raíz null, Node 22.x, productionBranch main, Ignored Build Step
preservado. Exclusión nativa `vercel.json` de feature/landing-page=false vigente.
Alias público y target production siguen en `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`.
GET público `/api/health`: 200, `{"status":"ok"}`. Con Origin admin: GET health
403; OPTIONS 204 sin ACAO. No confundir el preflight 204 con habilitación CORS.
El fix integrado todavía no está publicado.

Preservación: hashes capturados de **523 paths preexistentes**. Sólo cambiaron
los tres archivos propios del validador y esta nota aditiva. Todo el resto del
working tree conserva sus bytes, incluidos los diffs ajenos de archivos con
selección parcial. Snapshot aislado coincide con los **298 archivos** del HEAD.
Índice vacío después de los commits. Sin builds, despliegues, promociones,
rollback, PR, cambios remotos de entorno, datos reales, pagos o subdelegación.

Engram no está disponible entre las herramientas de esta sesión. Esta nota
sanitizada conserva decisiones, commits, evidencia y cierre para recuperación.
Evidencia local auxiliar: `release-ci-evidence.json`, `release-preservation.json`
y `release-remote-before/after.json` bajo el temporal autorizado de OpenCode;
sin valores de env, claves o respuestas crudas de proveedores.

**Resultado: Source PASS / release NO-GO.** Pendientes: procedencia de artefactos
API/frontend, entorno/permisos runtime, matriz remota y writers/consumidores
históricos. No se habilita publicación, SWITCH ni CONTRACT con este CI verde.

## Cierre aditivo: integración compatible aprobada — 2026-11-29

**SOURCE PASS; RELEASE/CONTRACT NO-GO.** Engram no disponible en esta sesión.
Commit: `ca87f97ed8b3047374f929b103c565f4d24803e2`,
`fix(security): cerrar compatibilidad de enlaces y eventos legacy`.
HEAD y origin/feature/landing-page coinciden. Índice vacío después del commit.
Base inicial y remota: `5d2009595032398303ed92de7c6842bdf210afc9`.

Selección aprobada recuperada de `compat-source-unit`: 24 archivos, 60 hunks,
+600/-190, SHA256 exacto
`07ece3bcabb940bf887eaf2c928131ba8dcf209ddc5ae93dfdd85d86ffece3ec`.
Integración de 30 archivos: esos24 + workflow manual/runner/manifiesto/validador/
test del validador + sección acotada de STAGE4 tomada desde HEAD, sin seleccionar
el resto de este documento dirty. Sólo `git apply --cached` sobre el índice real.
La nota presente se agrega después del CI y queda local, sin segundo commit.

Integrado: adapters HTTP con sesión correcta, entrada por capacidad anterior a
tenant/Auth en las tres formas existentes, entrega de credencial/PIN del perfil
asignado mediante allowlist y comprobación de vigencia, creación transaccional,
ausencia explícita de código/email generado y entry selectivo de tres eventos gen1
con deduplicación, exclusión Wompi del flujo QR y espera de transportes. Auth dual
de HEAD preservado; migración unificada local y otros features siguen locales.
Los scripts de inventario/cleanup y sus cambios de workflow permanecen locales.

CI manual **SUCCESS** sobre el SHA exacto:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46211804904
Todos sus pasos success; logs contrastados, cero fail/skip/cancel/todo:

| Gate | Evidencia remota nueva |
| --- | --- |
| Preflight | 7/7 |
| Cold start real Node22.23.5 | 52 handlers, una app Admin real, cero conexiones externas |
| Candidate | 31/31 |
| Handlers/registry/enlaces | 29/29 |
| P0/Wompi sintético en emuladores | 78/78 |
| Frontend, tres proyectos completos | 238/238 =216 previos +22 |
| App/TypeScript noEmit | 0 diagnósticos, 93 fuentes, 387 imports locales |
| HTTP real | 23/23 |
| Entry de eventos/transporte sintético | 5/5 |
| Validador congelado | 14/14, incluye 23 HTTP +15 enlaces reconstruidos |
| Source/release | PASS, releaseReady=false, exit release1 comprobado |

Manifiesto actualizado legítimamente: base5d20095 +60 overlays de paths explícitos,
48 módulos API, 52 rutas, 145 inputs frontend (tres nuevos) y hashes de entry/tests
de eventos. Prueba de igualdad del checkout y reconstrucción preservada. Durante
esa prueba se detectó que String.replace interpretaba `$$` de snippets como
metacaracteres: corregido con callback literal y regresión específica, sin cambiar
los24 archivos aprobados. Primer intento del validador falló; el final14/14 pasó.

El workflow histórico `.github/workflows/ci-cd.yml` volvió a fallar por push con
**cero jobs**; no ejecutó builds y permanece fuera del alcance:
https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46211804452

GET metadata oficial antes/después del CI: mismos18 IDs, cero deployments del
SHA nuevo, rootDirectory=null, Node22.x, createDeployments=disabled, exclusión
nativa feature=false e Ignored Build Step preservados. Alias/target productivo
siguen en `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`; health público200/JSON ok.
main remoto intacto: `69c4ecd41c1830f5942fd0e75c032ea2cce89428`.
Sin env pull, bypass Vercel ni valores de configuración/credenciales impresos.

Preservación comprobada ANTES de esta nota: **530 paths originales byte por byte**,
cero cambios de contenido, incluso en archivos parcialmente seleccionados. Reglas,
firebase configs y .env.example intactos. El único cambio local posterior es este
append documental; el índice sigue vacío. Snapshot probado y commit tienen árbol
idéntico `465fc84231a08d0cd4b16d468f47e10e6e45ba6c`.

Evidencia auxiliar sanitizada en el temporal OpenCode: `compat-approved.patch`,
`compat-final.patch`, `compat-proof.json`, `compat-integration-preservation.json`,
`compat-ci-evidence.json`, `compat-remote-before.json`, `compat-remote-after.json`.

### Resumen de sesión sin Engram

- **Goal:** integrar selección source ya aprobada, commit/push feature y CI manual.
- **Instructions:** sin build/deploy/rollback/promote/main/PR/force/amend/reset/stash,
  secretos, datos productivos, pagos ni subdelegación; preservar el working tree.
- **Discoveries:** selección/digest originales recuperados; reconstrucción literal
  requiere callback replace; el workflow histórico falla sin ejecutar jobs.
- **Accomplished:** selección integrada en30 archivos, push exacto y CI SUCCESS,
  source PASS/release false, producción/guardas/main e integridad local verificados.
- **Next Steps:** artefactos API/frontend/eventos con procedencia, entorno/permisos
  target verificados y plan de corte existente; no repetir auditoría de37 funciones.
- **Relevant Files:** App/PublicAccountEntry/VerCuenta, adapters panel/ruleta,
  accounts/publicLinks/notificationTriggers/notificationEvents, sus tests,
  security-compatibility.yml, manual-validation y release-candidate/readiness.

## Verificación real de entorno y artefactos — 2026-11-29

**SOURCE PASS heredado del CI exacto / ENTORNO BLOQUEADO / ARTEFACTOS
TRAZABLES NO LOCALIZADOS / RELEASE Y CONTRACT NO-GO.** No se confunde presencia
de variables con validación de credenciales. HEAD observado:
`ca87f97ed8b3047374f929b103c565f4d24803e2`. Engram no está disponible entre las
herramientas de esta sesión; esta nota conserva evidencia desensibilizada.

### Entorno: intento efectivo y límite de la plataforma

Observaciones UTC: `2026-11-29T01:43:38.987Z` y `01:43:59.576Z`.
Sesión Vercel existente, proyecto enlazado `ejstore-api`; sólo GET oficiales.
Listado de metadata con `GET /v10/projects/{project}/env?decrypt=false`:
la entrada única no específica de rama `FIREBASE_SERVICE_ACCOUNT` de
**production** es `type=sensitive`. Preview tiene una entrada distinta de tipo
encrypted; no se leyó su valor ni se la usó para acreditar production.

Se consultó el OpenAPI público oficial para verificar el endpoint individual:
`GET /v1/projects/{project}/env/{id}`. Se ejecutó ese GET sobre la entrada exacta
de production, con scope del equipo enlazado. El CLI finalizó correctamente y
su JSON se parseó en memoria, pero **no devolvió un value string no vacío**.
Esto no fue un fallo 403 de IAM Google ni una prueba de credencial inválida.
La documentación oficial de Vercel confirma que las variables Sensitive legacy
son Secrets write-only después de guardarse:
https://vercel.com/docs/environment-variables/sensitive-environment-variables
El esquema OpenAPI admite una respuesta sin value:
https://vercel.com/openapi.json

**Bloqueo inequívoco:** esta vía autorizada de lectura no entrega una credencial
utilizable. No se puede probar aquí JSON/clave privada, coincidencia de proyecto
con `ejstore-web`, identidad, OAuth vigente, visibilidad de `(default)` ni permisos
IAM de Firestore/Auth. Todos permanecen **NOT_VERIFIED**, no PASS ni DENIED.
No se emitió token Google ni se consultó DB con una identidad alternativa.
No se intentó eludir el límite de secretos de la plataforma.
Node22.x, raíz null y exposición de variables de sistema sí se comprobaron por
metadata de proyecto; eso no acredita el runtime del candidato ni su frontend.
El entorno frontend de construcción sigue NOT_VERIFIED.

### Artefactos: existencia y procedencia son gates distintos

Observación UTC: `2026-11-29T01:45:12.316Z`.

| Ubicación inspeccionada | Existe | ¿Entregable trazable a ca87f97? |
| --- | --- | --- |
| `dist/index.html` y assets locales | Sí | No acreditado; HTML apunta a index-DnFdMKO1.js; mtime 2026-11-05 no prueba procedencia |
| `.firebase/hosting.ZGlzdA.cache` | Sí | No; caché de Hosting, no paquete con procedencia del candidato |
| `.vercel/output` Build Output API v3, función nodejs22.x | Sí | No; config.js/accounts.js difieren del HEAD congelado y faltan publicLinks.js/notificationEvents.js en el paquete inspeccionado |
| Actions run 46211804904, SUCCESS, SHA exacto | Sí, ejecución | Cero artifacts publicados según API oficial |
| Actions run 46211804452, failure, mismo SHA | Sí, ejecución | Cero artifacts publicados según API oficial |
| Vercel, listado completo sin página siguiente | 18 deployments | Cero deployments con SHA ca87f97; sigue listado el deployment recuperado conocido |

No se localizó un entregable API/frontend/eventos verificable en estos lugares.
No es una afirmación de inexistencia global. El workflow manual congelado dice
explícitamente que verifica source y no produce un release artifact. Se consultó
el manifiesto de **git HEAD**: el manifiesto local dirty conserva una selección
anterior y no se sobrescribió ni se tomó como candidato nuevo.

### Cierre y siguiente bloqueo

- Para cerrar entorno hace falta evidencia externa de ejecución protegida con
  **la misma credencial production**: proyecto coincidente, OAuth y permisos/
  lecturas de metadata verificadas, sin entregar valores del secreto al chat.
  Esta sesión no puede producirla mediante la API de secretos de Vercel.
- Para cerrar artefactos hace falta recibir entregables externos API/frontend/
  eventos con SHA de source exacto, hashes del paquete, runtime y procedencia
  verificables. No sustituirlos por el dist/output viejo ni por el árbol dirty.
- No se ejecutó build local/remoto, deploy, rollback, promote, commit, push, PR,
  cambios de main/env/config, escrituras DB, provider/pagos ni subdelegación.
  No se imprimieron ni persistieron valores de env, claves, tokens o JSON privado.
- Único cambio en el repo: este append documental. Índice vacío. Fingerprint
  de los 530 paths registrados, excluyendo sólo STAGE4.md para este append:
  `c33760c4bdaa4fa307d8bc27aca43fa0fd4d00f935cb3fc51b6e47de419fea70`.
  Scripts puntuales de diagnóstico fuera del repo, en el temporal OpenCode:
  `target-env-readonly.cjs` y `target-artifacts-readonly.cjs`, sin secretos ni
  snapshots de respuestas. No se agregó un nuevo validador al proyecto.

## Continuación: entrega controlada por operador externo

Decisión: generación manual externa, sin autorelease. Receta en
[`docs/operator-artifacts.md`](../../docs/operator-artifacts.md): clones limpios
del source_sha completo con CI SUCCESS del mismo SHA; receta revisada en commit
distinto y procedencia explícita; frontend Vite con configuración pública aprobada
y API mediante builder Vercel oficial, condicionado a metadata/settings aprobados
y herramientas del operador. Sin metadata suficiente, API sigue MISSING; fuentes
de transporte no cuentan como prebuilt. No hay nuevo workflow ni inputs ficticios,
registro en main, env pull, deploy o cambio de los gates existentes. El manifiesto
dirty previo se conserva: se usa el del objeto Git del source. Los secretos
Sensitive siguen write-only y el runtime/IAM production NOT_VERIFIED.

Engram no disponible: este párrafo y la receta persisten la decisión y el cierre.
En esta continuación sólo se escribió documentación; no se ejecutó generación,
build local/remoto, tests que lancen builders, workflow, commit/push/PR, deploy,
mutación remota, datos/pagos ni subdelegación. La receta no tiene aún commit ni
CI propios; el CI histórico ca87f97/46211804904 sigue siendo sólo evidencia de
source. Artefactos API/frontend y empaquetado/corte de eventos continúan pendientes;
release y CONTRACT NO-GO. Próximo paso externo: revisar/versionar la receta y
ejecutarla en entorno del operador, luego revisar paquetes y runtime protegido.

## Preview API Linux: bloqueo previo al envío por target incompatible

Autorización de esta sesión: un único deployment PREVIEW del artefacto Linux
aprobado, sin nuevo build, mutaciones de entorno ni operaciones de producción.
Engram no disponible; evidencia adicional en `linux-api-evidence/SESSION.md`
del temporal OpenCode. Esta nota agrega evidencia sin reemplazar apartados previos.

- Se verificó directamente el archivo `api-build-output.tar.gz`: 3456081 bytes,
  SHA256 `865c7840f453247e8bd4319ac520d4fb3c6e531f4d772a24c311719b8f6fdf9a`.
  Coincide con el aprobado y con el manifiesto del run 46216176930, source
  `ca87f97ed8b3047374f929b103c565f4d24803e2`, receta
  `be336f505f96aa31d2b482b402bd8e014067d3a0`.
- Inspección del TAR en memoria: 2176 entradas, ninguna absoluta, con segmentos
  `..`, symlink o hardlink. No se extrajo ni modificó el output.
- Descriptor real: `runtime=nodejs22.x`, `architecture=x86_64`, handler `api.cjs`.
  Config de salida: Build Output API v3, ruta `^/api/(.*)$` a `/api.cjs`.
- **Bloqueo confirmado:** `.vercel/output/builds.json` declara
  `"target": "production"` y registra `build --prod --standalone --non-interactive`.
  El código oficial del tag `vercel@53.3.2`,
  `packages/cli/src/util/deploy/get-prebuilt-json.ts`, lee ese mismo `builds.json`.
  En `packages/cli/src/commands/deploy/index.ts`, `handleDefaultDeploy` compara
  `prebuiltBuild.target` con `target || 'preview'`; si difieren retorna 1 antes
  de `createDeploy`. `--force` no participa de esa comprobación.
  Fuentes: https://github.com/vercel/vercel/tree/vercel%4053.3.2/packages/cli/src
  y https://vercel.com/docs/cli/deploy#prebuilt.
- Resultado: **BLOCKED_PREBUILT_TARGET_MISMATCH**. No se ejecutó deploy ni se creó
  URL/ID de preview. No hubo llamadas a la API autenticada de Vercel, lectura de
  secretos, builds, commits, pushes, PRs, pagos, datos DB ni subdelegación.
  No se revalidó remotamente el estado actual de producción; esta sesión no
  realizó ninguna operación que lo mutara. Credenciales/IAM/runtime remoto del
  candidato siguen NOT_VERIFIED.
- No se cambió/eliminó `builds.json`, no se usó `--prod`/`--skip-domain` ni una
  ruta alternativa para eludir el target. El archivo aprobado permanece intacto.
- Próximo paso requiere autorización separada: generar desde el mismo source
  congelado un artefacto Linux de target preview, verificar su procedencia y
  aprobar su NUEVO hash antes del deployment. No se presume que el workflow
  existente acepte un parámetro de target ni se modificó para incorporarlo.

## Continuación autorizada: Linux preview generado y API desplegada — 2026-11-29

**PREVIEW READY / runtime remoto bloqueado por SSO / IAM NOT_VERIFIED.** El
usuario autorizó explícitamente superar la restricción anterior de no-build:
generar otro artefacto Linux con target preview desde el mismo source inmutable,
ajustar mínimamente la receta en feature y crear un solo preview API prebuilt.
La conclusión anterior por target production es histórica; el paquete anterior
no se modificó ni se desplegó. Engram no disponible; cierre seguro adicional en
`linux-api-preview-evidence/SESSION.md` del temporal OpenCode.

### Receta y build ejecutados

- Remote feature inicial `9e83791c334e83dfa31fafaa0392ae83d8f54ea1`. Desde su
  worktree temporal aislado se creó y publicó únicamente la receta/config y sus
  pruebas/documentación: `273d9ab844cc2669f3e3504c30c2fb46db54201a`,
  `fix(ci): generar artefacto API con target preview explicito`.
- Input manual `artifact_target` con opciones preview/production y default
  preview; `generate_linux_api` sigue false por defecto. Sin eventos automáticos,
  permisos de escritura, secretos del proyecto ni comandos de deployment en CI.
  Preview usa el default oficial de `vercel build`, sin `--prod`; se comprueba el
  target generado, sin editar `builds.json` ni `.vc-config.json`.
- Contrato offline de workflow PASS y **8/8** tests de receta PASS.
- Run **46261843839 SUCCESS**:
  https://github.com/Est3banj/ejstore-Multi-Tenant/actions/runs/46261843839
  Source exacto `ca87f97ed8b3047374f929b103c565f4d24803e2`; recipe SHA distinto
  `273d9ab844cc2669f3e3504c30c2fb46db54201a`. Sólo corrió el job de artefacto API;
  el gate source aprobado se acredita con el run previo 46211804904.
- Ubuntu 24.04 Linux x64, Node **22.23.5**, CLI **53.3.2**, builder **5.7.17**.
  Output API v3, target **preview**, runtime `nodejs22.x`, arquitectura `x86_64`.
- Artifact Actions **15310462380**. ZIP oficial SHA256
  `cbcd910bb2bf1bc3cd05f3b8003f03e9ea56ba11c0d244194eb1657b8926332a`.
  Archivo interno `api-build-output.tar.gz`: **3456776 bytes**, SHA256
  `7f6944c9798c6ec8fd40af00f6d88d6736a782465585d206141a60a3c0f77c40`.
- Descarga contrastada con digest oficial de GitHub; **1645** hashes/tamaños y
  **48** módulos byte-idénticos al objeto Git source exacto. Sin enlaces especiales,
  traversal, envs, llaves privadas o binarios de otra plataforma en el paquete.
  Cold start Linux real con output reubicado y source oculto: **52** handlers,
  SDK Admin real, health 200, sin auth 401, CORS 204, origin ajeno 403 y no-store
  correctos; **cero intentos externos**. Esas pruebas son locales al runner con
  configuración demo sintética: NO acreditan credenciales/IAM remotos.

### Único deployment preview real

- Proyecto existente **ejstore-api**; binding no secreto sólo fuera del output,
  sin copiar envs del workspace, sin link/pull ni creación de otro proyecto.
- Comando CLI oficial: `vercel deploy --prebuilt --target preview --archive=tgz
  --yes`, con metadata del source ca87, receta 273d9ab y hash nuevo. No `--prod`.
- Deployment **dpl_H4uVV5G7dR7b1cdTQwYWAPHi1QHX**, estado **READY**, target
  **preview** confirmado por `vercel inspect`; REST representa ese target como
  null, no production. Metadata fuente/receta/hash coincide con el manifiesto.
- URL: https://ejstore-ibr726ze6-estebanjurado2005-3239s-projects.vercel.app
  Inspector:
  https://vercel.com/estebanjurado2005-3239s-projects/ejstore-api/H4uVV5G7dR7b1cdTQwYWAPHi1QHX
- Logs de deployment confirman `Extracted 1645 deployment files`,
  `Using prebuilt build artifacts from .vercel/output` y `Deploying outputs`.
  Sin marcadores de npm install/compilación nueva. La etapa BUILDING de Vercel
  procesó el paquete prebuilt. Los 1645 archivos originales siguen idénticos
  después del deployment; el TAR production-target anterior conserva su hash.

### Límite real de las pruebas remotas

- GET `/api/health`, sin cookies ni bypass, a **12:23 UTC**: **HTTP 302**,
  redirección al host `vercel.com` por SSO. No se siguió ni guardó su URL/token.
  **No es health 200 ni error 500 de la función.** No se atribuyen al preview los
  resultados del smoke del runner o del health de producción.
- Protection existente `all_except_custom_domains` conservada. No se creó token
  de bypass, no se usó `vercel curl`, no se extrajeron cookies ni se desprotegió.
  El smoke HTTP restante se detuvo en esa barrera. Logs runtime consultados por
  CLI autenticado con `--no-follow`: cero filas JSON; no acreditan cold start.
- Metadata de env confirma entrada `FIREBASE_SERVICE_ACCOUNT` de preview y
  `GOOGLE_CLOUD_PROJECT`, no específicas de rama. Sólo nombres/targets/tipos,
  nunca valores descifrados, copia de secretos production ni cambios de env.
  Su presencia NO valida identidad, proyecto, OAuth ni permisos.
- Pendiente: abrir la URL `/api/health` con una sesión Vercel de propietario
  autorizada mediante SSO y registrar el resultado real; después verificar CORS,
  auth/no-store y credenciales/IAM por un mecanismo autorizado no mutante.
  **Runtime remoto y credenciales/IAM permanecen NOT_VERIFIED; no habilita rollout.**

### Producción y workspace preservados

- Observaciones actuales antes **14** deployments, después **15**: diferencia
  exacta de un ID, el preview anterior; ningún deployment retirado ni creado por
  el push de receta. Los 18 históricos no se reutilizan como conteo actual.
- Alias `ejstore-api.vercel.app` y target production siguen en
  **dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc**. GET production `/api/health` **200**
  `{status: ok}` antes y después. Node22/root, protección, ignored-build-step y
  metadata de env sin cambios. Native Git feature deploymentEnabled=false
  conservado en el commit de receta.
- Main remoto sigue `69c4ecd41c1830f5942fd0e75c032ea2cce89428`; HEAD local
  original sigue **ca87**, índice vacío. Remote feature ahora **273d9ab**, sin
  pull/reset/rebase/force sobre el árbol del usuario.
- Fingerprint de **2256 paths** preservado antes de este append; después sólo
  se autoriza el cambio documental propio de este archivo. Sin cambios de app,
  reglas, datos, frontend publicado, dominios productivos, promociones, rollback,
  PRs, operaciones DB/pagos ni subdelegación.
- Evidencia: `linux-api-preview-evidence/{download-verification,deployment,
  runtime-probes,log-summary,final-verification,workspace-preservation}.json`,
  snapshots allowlisted de plataforma y ZIP/TAR originales en el temporal.

## Verificación remota READ acotada — 2026-11-29 12:59 UTC

**Firestore READ PASS para el caso de IDs ficticios; no califica escrituras ni
Firebase Auth.** Este resultado actualiza el bloqueo SSO de la sección anterior
para esta invocación autorizada. Engram no está disponible en esta sesión.

- Metadata GET autenticada confirmó el deployment
  `dpl_H4uVV5G7dR7b1cdTQwYWAPHi1QHX`, proyecto Vercel esperado, host exacto,
  READY y no production. Procedencia previamente registrada: source
  `ca87f97ed8b3047374f929b103c565f4d24803e2`, run `46261843839`, TAR SHA256
  `7f6944c9798c6ec8fd40af00f6d88d6736a782465585d206141a60a3c0f77c40`.
- Se reutilizó un bypass automation existente del mismo proyecto, obtenido por
  GET de metadata y mantenido sólo en memoria. Cero tokens creados en esta
  sesión; no se ejecutó `vercel curl` ni PATCH/POST de configuración Vercel.
  No se imprimieron/persistieron secretos ni se leyeron credenciales Firebase.
- Una sola invocación POST al preview `/api/getStockAvailability`, envelope
  `{data: {tenantId, serviceId}}`, dos IDs independientes con prefijo
  `audit-readonly-none-` y UUID criptográfico; sin Origin ni Firebase JWT.
  Inicio `2026-11-29T12:59:49.789Z`, fin `12:59:51.876Z`: HTTP **404**, JSON
  `error.code=not-found`, `error.status=NOT_FOUND`, mensaje exacto
  `Servicio no disponible`; sin redirección SSO.
- Request Vercel `iad1::iad1::266d8-1795957190201-dc8806cd3f15`. Logs frescos
  correlacionados por timestamp `1795957190201` confirman mismo deployment y
  proyecto, environment preview, source serverless, POST, path exacto y 404.
  No es un 404 del borde ni el mensaje de ruta inexistente.
- Source del objeto Git ca87 inspeccionado: en
  `functions/services/stockAvailability.js:16–21`, ambos `.get()` de tenant y
  servicio finalizan antes de emitir este error. La guarda precede las queries
  de accounts; errores SDK se convierten en 503, no en este 404. Evidencia de
  dos lecturas puntuales exitosas para este caso, sin inventario consultado,
  recuperación de documentos existentes ni escrituras de aplicación.
- Firebase esperado por el repo: `ejstore-web`. El proyecto efectivo de la
  credencial privada NO se inspeccionó independientemente. No se infieren IAM
  de escritura, transacciones, administración Auth ni permisos sobre otras
  colecciones a partir de estas dos lecturas. Health 200 conserva la evidencia
  SSO previa aportada por el propietario; no se volvió a solicitar en esta sesión.
- Sin build/deploy/commit/push, cambios remotos, pagos, consultas a producción,
  cambios de source/reglas o subdelegación. HEAD local sigue ca87; el único
  cambio propio de esta sesión es esta nota. Pendientes fuera del alcance:
  identidad efectiva de credencial y capacidades no READ indicadas arriba.

## Aceptación integral cerrada A–G — 2026-11-29

**Decisión: FUNCTIONAL PASS aislado; rollout BLOCKED por identidad/IAM remoto
de escritura y Auth sin verificar. La lista funcional queda cerrada.** No se
agregan validadores, auditorías ni una nueva batería como condición de esta unidad.

| Caso | Resultado | Ejecución y evidencia de negocio |
| --- | --- | --- |
| A — sesiones/tenant/roles | PASS | UI compilada: customer, admin y reseller con Auth SDK real contra emulador. JWT real del emulador validado por API empaquetada. Cliente contra creación de admin y compra de B: 403. |
| B — compra minorista | PASS | UI → HTTP → transacción Firestore: saldo 100.000 → 90.000, una compra, un ledger de débito, stock 5 → 4. Recuperación propia 200, otro usuario 404; bearer legítimo 200 sin campos secretos adicionales. |
| C — mayorista | PASS HTTP | Compra bulk de dos perfiles, débito 16.000 según wholesalePrice 8.000, saldo reseller 84.000; replay sin otro débito. No se afirma recorrido bulk UI. |
| D — recarga QR | PASS HTTP | Pending sin crédito. Admin B y cliente: 403, sin efectos. Admin A acredita 20.000 una vez; segundo approve 409, un ledger y lock eliminado. |
| E — Wompi opcional/preview | PASS UI + HTTP | Sin configuración: enabled=false, quote 409 y QR disponible. Configuración FALSA sólo en emulador: «Ver total» real devuelve base 10.000/cargo 1.186/total 11.186; volver a QR no crea recarga ni intent. Fixture privado retirado. Cero pagos nuevos o llamadas al proveedor. |
| F — capacidades/privacidad | PASS UI + SDK + HTTP | Entrada `/?token=…` sin `?v`, usuario diferente ya logueado, botón Consultar: resuelve y conserva esa sesión. SDK cliente real rechaza get de public_links, cuenta compartida y perfil disponible bajo reglas candidatas. Expiración/revocación: mismo 404 genérico. |
| G — resultado QR | PASS UI integral | Selección y formulario → solicitud real → UI «Verificando pago», pending sin saldo → aprobación admin por HTTP → polling real → UI «Pago confirmado», crédito 10.000. Cero intentos de red externa en la ejecución funcional final. |

### Identidad de lo ejecutado y límites

- Source de aplicación **ca87f97ed8b3047374f929b103c565f4d24803e2**, exportado por
  `git archive`, sin parches de aplicación. API: TAR Linux preview del run
  **46261843839**, SHA256
  `7f6944c9798c6ec8fd40af00f6d88d6736a782465585d206141a60a3c0f77c40`,
  extraído en raíz independiente; handler y dependencias del propio artefacto.
  Ejecución funcional actual **Node 22.23.5/macOS arm64**, no Linux. La prueba
  Linux previa conserva su alcance; no se presenta esta corrida como Linux.
- Frontend Vite **5.4.21**, build QA nuevo, Chrome **158.0.8127.38**. Source ca87
  no conecta SDKs a emuladores: bootstrap EXTERNO del harness conecta ambas apps
  Auth/Firestore antes de importar main; inputs públicos QA y ALLOWED_ORIGINS
  loopback sólo en el proceso temporal. **No es el dist productivo ni demuestra
  equivalencia de inputs productivos.** Dist/TAR productivos anteriores intactos.
- Proyecto **demo-ejstore-acceptance**, puertos propios Auth **9198**, Firestore
  **8180**, API/SPA **9298**, sin credenciales privadas. Admin SDK y cliente SDK
  reales, sin mocks de handlers/Firestore/Auth ni sustituciones HTTP de negocio.
  Reglas candidatas generadas por `readCandidate()` desde fixture histórico;
  reglas activas productivas sin cambios. Todos los datos de aceptación sintéticos.
- Intentos iniciales fallaron por bootstrap Vite tardío, selectores/rutas del
  harness, origen local no autorizado e import de SDK cliente. Se corrigió sólo
  el harness; la evidencia conserva esos intentos y distingue cierres focales E/F.
  Un intento E intermedio se interrumpió por selector de radio/acción «Ver total»;
  fixture falso eliminado antes del cierre correcto. No son bugs de app corregidos.
  Métricas best-effort locales registraron dependencia opcional ausente porque el
  harness omitió VERCEL; source desactiva esa rama en Vercel (`monitoring.js:5`).
- Wompi Sandbox real se HEREDA exclusivamente de `docs/wompi-local.md:3–47`,
  **2026-11-27**, source dirty de aquella sesión: un APPROVED y un DECLINED,
  Widget/proveedor reales, saldo y ledger sin cambios. No son pagos nuevos ni una
  ejecución de ese proveedor sobre ca87. Webhook ausente + recuperación por ID
  sigue con cobertura sintética; no se amplía esa afirmación.
- Inventario read-only de metadata: `ejstore-web` tiene etiqueta production;
  `ejstore-stream` no acredita staging. No apareció un staging identificado y
  utilizable. No se inspeccionó el project_id del certificado remoto. Por tanto,
  **IAM remoto de escritura/Auth NOT_VERIFIED**, aunque el READ remoto anterior
  haya pasado. Los emuladores no certifican ese permiso.

### Cierre / persistencia de sesión

- Objetivo cumplido: aceptación de negocio A–G ejecutada, con niveles UI/HTTP/SDK
  explícitos; sin reemplazarla por conteos unitarios. Próximo paso único fuera de
  esta unidad: autorización específica para disponer de Firebase staging aislado
  y credencial acotada, y comprobar allí identidad/transacciones/Auth del runtime.
  No se creó proyecto, cuenta de servicio, llave ni billing. Si se requiere Storage,
  se debe explicitar Blaze/billing antes de habilitarlo; no se promete gasto cero.
- No deploy/promote/rollback, cambios de plataforma, commit/push/main/PR ni
  pagos productivos. HEAD local ca87 y trabajo dirty del usuario preservados;
  la única edición propia del repo es esta entrada. Emuladores/API propios
  detenidos por sus PID/grupos registrados; demo 8080 ajeno no fue modificado.
- Engram no disponible. Resultado y resumen persistidos en esta entrada única y
  en el temporal de OpenCode: **`acceptance-ca87/acceptance-report.json`** y
  **`acceptance-ca87/SESSION.md`**. Harness finito de tres archivos externos:
  `acceptance-setup.py`, `acceptance-build.mjs`, `acceptance.cjs`. Sin framework
  nuevo ni harness agregado al árbol del usuario.

## IAM remoto read-only en preview diagnóstica temporal — 2026-11-29

**PASS de identidad y metadata IAM de PREVIEW: 10/10 permisos consultados.
Unidad autorizada completada y preview diagnóstica eliminada.** La aceptación
funcional A–G anterior permanece cerrada; no se repitieron pruebas de negocio,
pagos ni lecturas de documentos/usuarios/inventario.

- Autorización explícita: crear una sola preview diagnóstica protegida, usar su
  credencial efectiva para una consulta IAM de metadata y retirarla al finalizar.
  Engram no disponible en las herramientas de esta sesión; persistencia aquí y
  en `iam-diag-20261129/SESSION.md` bajo el temporal habitual de OpenCode.
- Proyecto Vercel `ejstore-api`, binding local confirmado por GET de metadata.
  Protección heredada `all_except_custom_domains`, comprobada antes y después
  de crear la preview. HEAD anónimo a la ruta diagnóstica: **302 SSO**; no ejecuta
  OAuth (handler sólo POST). La respuesta de metadata del deployment no incluye
  un objeto propio de protección; la protección heredada se corroboró en el borde.
- Artefacto diagnóstico INDEPENDIENTE de la aplicación ca87: Build Output API v3
  manual, formato oficial, una función Node 22 x86_64 con launcher Nodejs,
  `maxDuration=30`, sólo `node:crypto` + fetch nativo, cero dependencias externas
  o binarios nativos. `builds.json` propio declara target preview y empaquetado
  manual; no se hizo pasar por output compilado de la app ni se alteró su metadata.
  SHA256 del source diagnóstico:
  `de7eea69bb8baea589224e798bd5dcc2af200f20d39cdb1edd9ebd15ba5fec14`.
- Única creación: **`dpl_DDPB8gPvp3KsRdDdSdC1cbjUJHRu`**, READY, target preview,
  metadata `diagnosticPurpose=iam-readonly` y hash propio verificados. La ruta
  `/api/qualification` estuvo en host inmutable de esa preview. No se promovió
  ni se asignó alias productivo. La configuración global del proyecto no cambió.
- Reutilización de bypass automation preexistente del mismo proyecto mediante
  GET oficial, sólo en memoria y enviado sólo al host diagnóstico verificado.
  No `vercel curl`, creación/rotación de bypass ni lectura de archivos de auth.
  Credencial Firebase heredada normalmente por Vercel, sin decrypt/export local,
  copia a archivos, override de env ni impresión de identidad/llaves/tokens.
- Guarda `VERCEL_ENV === preview` antes de acceso al secreto/red. Parse JSON
  como adminInit de la app; requiere service_account y clave RSA válida. Compara
  `project_id` con constante `ejstore-web` antes de OAuth. Sin ADC/credencial CLI,
  sin selectores suministrados por usuario. URLs Google fijas, TLS normal,
  redirects rechazados, timeout 8 s por llamada, sin retries y resultado memoizado.
- Única invocación autenticada POST, **HTTP 200**, `Cache-Control: private, no-store`.
  Inicio **2026-11-29T13:34:20.208Z**, fin **13:34:20.497Z**.
  `credentialFormatValid=true`, `projectIdMatch=true`, `oauthAuthenticated=true`.
  JWT RS256 estándar enviado a OAuth oficial; una sola consulta a
  `POST https://cloudresourcemanager.googleapis.com/v1/projects/ejstore-web:testIamPermissions`,
  **HTTP 200**, `iamQueryStatus=SUCCESS`, `outcome=PASS`, `missingPermissions=[]`.

| Permisos solicitados y devueltos por Google IAM | Resultado |
| --- | --- |
| `datastore.entities.get`, `datastore.entities.list` | 2/2 |
| `datastore.entities.create`, `datastore.entities.update`, `datastore.entities.delete` | 3/3 |
| `datastore.databases.get` — permiso de begin/rollback de transacciones | 1/1 |
| `firebaseauth.users.get`, `firebaseauth.users.create`, `firebaseauth.users.update`, `firebaseauth.users.delete` | 4/4 |

- Alcance exacto: permisos devueltos para la identidad efectiva de PREVIEW sobre
  el proyecto en ese instante. `testIamPermissions` inspecciona metadata; NO
  ejecuta las acciones consultadas. No se hicieron escrituras/transacciones de
  prueba, lecturas de datos ni llamadas a APIs de datos Firestore/Auth. Políticas
  condicionales por recurso/contexto no quedan certificadas por este test global.
- Metadata Vercel confirma **dos entradas distintas** para
  `FIREBASE_SERVICE_ACCOUNT`: preview encrypted y production sensitive, IDs
  diferentes, ambas sin selector de branch. No se compararon valores y no se
  infiere igualdad ni diferencia del principal entre ellas. Este PASS NO acredita
  la identidad/IAM de producción. Ninguna credencial staging nueva fue creada.
- Retiro completado por DELETE oficial al ID diagnóstico exacto a
  **2026-11-29T13:34:48.953Z**, después de verificar proyecto, target, propósito y
  hash. Primer intento CLI no completó la eliminación; se usó luego la opción
  documentada de confirmación no interactiva, acotada a este ID ya autorizado.
  Lista paginada: **15 antes, 16 tras la única creación, 15 después**, mismos IDs
  finales que al inicio. No se eliminó ningún deployment preexistente.
- Preservación verificada: preview de app
  `dpl_H4uVV5G7dR7b1cdTQwYWAPHi1QHX` sigue READY; alias y target production siguen
  `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`. Metadata de env, protección, guard de build,
  Git autodeploy disabled, Node y rootDirectory sin cambios. HEAD local ca87 e
  índice preservados; fingerprint de **2256 paths** sólo admite esta nota propia.
  GET de refs remotas conserva main `69c4ecd41c1830f5942fd0e75c032ea2cce89428`
  y feature `273d9ab844cc2669f3e3504c30c2fb46db54201a`. Sin commit/push/PR/rules,
  modificaciones de source app, roles IAM, habilitación de APIs, proyectos/keys
  nuevos, cambios de datos/config productiva ni subdelegación.

### Evidencia y cierre de sesión

Temporal: `iam-diag-20261129/` contiene `before.json`, `deployment.json`,
`deployment-protection.json`, `edge-protection.json`, `invocation-started.json`,
`result.json`, `retired.json`, `after.json`, `preservation.json`, snapshots hash-only,
`SESSION.md`, helper operativo y artefacto diagnóstico propio bajo `deploy/`.
Sólo metadata y resultado allowlisted; sin secretos ni respuestas/logs crudos.
Documentación oficial consultada: Vercel Build Output API primitives y OpenAPI
Delete Deployment; Google OAuth service-account HTTP, Resource Manager
projects.testIamPermissions, Firestore IAM y Identity Platform access-control.

Objetivo completado: IAM de preview verificado sin datos de negocio y recurso
temporal retirado. A–G continúa PASS con su alcance documentado. Producción no se
publicó ni se calificó por extrapolación; cualquier operación posterior necesita
su alcance/autorización correspondiente, sin reabrir la batería funcional cerrada.

## Preparación productiva dark: STOP previo a creación — 2026-11-29

**HARD BLOCK: no quedó garantizada la exclusión del alias canónico `.vercel.app`
mediante el mecanismo oficial revisado. Cero deployments creados/eliminados.**
Se aplicó la condición explícita de frenar antes de cualquier creación si la
garantía no cubría TODOS los aliases productivos, incluidos los de sistema.

- CLI instalada verificada: **53.3.2**. En `dist/commands/deploy/index.js:1603`,
  `--skip-domain` establece únicamente `autoAssignCustomDomains=false`; target y
  ese campo se pasan a createArgs por separado (`1625`, `1629`). En
  `dist/chunks/chunk-ADLCFLGH.js:4629–4643` llegan al cuerpo de creación del
  deployment. No se encontró en esa ruta un control adicional de exclusión del
  alias canónico/de sistema.
- Las guías oficiales de CLI describen staging sin tráfico en términos generales;
  la referencia REST **Create a new deployment**, propiedad de respuesta
  `autoAssignCustomDomains`, dice literalmente **“applies to custom domains only,
  defaults to `true`”** y enumera `automaticAliases` por separado. La evidencia
  no resuelve expresamente la cobertura del canónico `ejstore-api.vercel.app`.
  Esto NO demuestra que el flag necesariamente lo reasigne; demuestra que no se
  obtuvo la garantía estricta exigida. No se probó creando recursos productivos.
- GETs oficiales de metadata: proyecto/binding confirmados, **15 deployments**;
  alias canónico y alias de proyecto/equipo apuntan al LIVE
  **`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`**. Snapshot de los cuatro aliases del
  proyecto, dominios, target productivo, latestDeployments, protección/guardas,
  rama productiva, Node/root y metadata de env; sólo allowlist, sin persistir
  valores/ciphertext de env ni claves de bypass. No se recuperaron secretos en
  claro ni se usó `vercel curl`.
- Archivo productivo Linux local reconfirmado por bytes: **3456081**, SHA256
  **`865c7840f453247e8bd4319ac520d4fb3c6e531f4d772a24c311719b8f6fdf9a`**,
  fuente **`ca87f97ed8b3047374f929b103c565f4d24803e2`**, run **46216176930**.
  No se extrajo/modificó ni se hizo nuevo build.
- Diagnóstico production: **NOT_CREATED**; identidad/OAuth/IAM production:
  **NOT_VERIFIED**, no DENIED. API dark production: **NOT_CREATED**. El PASS IAM
  preview 10/10 y la aceptación funcional A–G permanecen con su alcance anterior.
- Sin consultas Firestore/Auth de datos, escrituras de negocio, pagos, cambios de
  roles/APIs/env/protección, aliases/tráfico, frontend/rules/writers, source app,
  commits/push/PR o subdelegación. Baseline de **2256 paths**, HEAD e índice
  registrado para comparación final; única edición propia permitida: este append.
- Comparación final **2026-11-29T13:47:59.398Z**: los cuatro bindings de aliases,
  dominios, target productivo, latestDeployments, LIVE/preview, configuración,
  metadata env y conjunto de **15 deployments** permanecen idénticos. Health
  canónico **HTTP 200 JSON** a **13:47:58.999Z**. HEAD e índice iguales; los
  **2256 paths** sólo presentan diferencia en este archivo de notas autorizado.

Evidencia: temporal OpenCode `production-dark-20261129/`, con
`flag-evidence.json`, `artifact-verification.json`, `before.json`, `after.json`,
`preservation.json`, fingerprints hash-only, controlador exclusivamente read-only
y `SESSION.md`. Engram no disponible en esta sesión.

Referencias oficiales consultadas:
- https://vercel.com/docs/cli/deploy#skip-domain
- https://vercel.com/docs/cli/deploying-from-cli#deploying-a-staged-production-build
- https://vercel.com/docs/deployments/promoting-a-deployment
- https://vercel.com/docs/rest-api/deployments/create-a-new-deployment

Siguiente paso operativo: resolver con evidencia oficial inequívoca la cobertura
de aliases canónicos/de sistema antes de retomar las dos creaciones autorizadas.
No corresponde inventar flags, cambiar configuración global ni promover para
sortear este bloqueo.

### Continuación READONLY: clasificación real y bloqueo acotado — 2026-11-29

**Corrección de alcance del bloqueo anterior:** `ejstore-api.vercel.app` SÍ es
un **dominio productivo configurado del proyecto**, no sólo una URL generada.
GET oficial de dominios y el mismo endpoint con `production=true` devuelven ese
único nombre: `apexName=vercel.app`, `verified=true`, branch/customEnvironmentId
nulos. El LIVE lo incluye en `alias` pero NO en `automaticAliases`. Por tanto,
la objeción genérica basada sólo en el sufijo `.vercel.app` era demasiado amplia:
su clasificación lo sitúa en el flujo de dominios productivos del proyecto de
la guía oficial de staging. No se mantiene esa clasificación como desconocida.

La condición de conservar **los cuatro bindings existentes** mantiene un bloqueo
MÁS ACOTADO: `ejstore-api-estebanjurado2005-3239s-projects.vercel.app` NO aparece
como dominio del proyecto y SÍ figura explícitamente en `automaticAliases` del
LIVE. Hoy también apunta a `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc`. La documentación
oficial de URLs generadas distingue el formato `<project>-<scope>.vercel.app`
como URL de producción. No se obtuvo una garantía explícita de que
`--skip-domain` preserve ESTE binding automático bajo el contrato de cuatro
bindings inmutables. No se afirma que necesariamente lo cambie.

- Clasificación metadata observada **2026-11-29T13:51:03.252Z**. Los endpoints
  de alias no devuelven un campo `system`; ausencia no se interpretó como false.
  Sólo campos allowlisted, sin creator/PII, env values ni protectionBypass crudo.
- OpenAPI oficial leído en memoria **13:51:46.385Z**, SHA256
  `862ba335218751fb7ea0bf3696c8cb2de9ace9ab3655d9b530ead4cf04a9a9fa`:
  el request `POST /v13/deployments` NO declara `alias`, `autoAssignAliases` ni
  `autoAssignSystemDomains`. Aunque la descripción de target menciona alias,
  no constituye un contrato soportado para inventar `alias:[]`. El response
  sigue distinguiendo `automaticAliases` de `autoAssignCustomDomains`.
- Se revisaron implementación original oficial Vercel PR **9836** y corrección
  **10110**: reenvían el booleano, sin probar preservación de este alias de
  sistema. El test del PR9836 es mock de API, no prueba del comportamiento real
  del servidor. Ocho deployments production históricos retenidos están PROMOTED;
  ninguno devuelve un valor explícito de autoAssignCustomDomains. No acreditan
  un precedente staged ni permiten inferir el comportamiento futuro.
- Resultado: **HARD_BLOCK_NARROWED /
  EXISTING_AUTOMATIC_PRODUCTION_ALIAS_PRESERVATION_NOT_PROVEN**. Cero creaciones,
  eliminaciones o mutaciones cloud. Diagnóstico/API dark NOT_CREATED; IAM
  production NOT_VERIFIED. No se ejecutó ningún experimento productivo.

Opciones operativas concretas:
1. **Conservar no-tráfico y los cuatro bindings:** obtener de Vercel confirmación
   autoritativa de que `deploy --prebuilt --prod --skip-domain` preserva tanto
   `ejstore-api.vercel.app` como el alias automático project/scope mencionado.
   Resuelto ese punto, se retoma la preparación YA autorizada sin microaprobación
   adicional del mismo alcance. Tradeoff: espera de respuesta de plataforma.
2. **Publicación coordinada API+frontend:** requiere NUEVA autorización explícita
   de activación/tráfico y frontend, ventana y rollback al LIVE conocido. Nunca
   usar el código diagnóstico como API activa. Si no hay mecanismo seguro de
   diagnóstico, IAM production 10/10 sigue NOT_VERIFIED y no se declara PASS.
   Tradeoff: avance a release real con cambio de alcance y corte monitorizado.

Evidencia adicional preservada en el mismo temporal: `classification.json`,
`classification-decision.json`, `official-create-schema.json`,
`after-classification.json`, `preservation-classification.json` y append SESSION.
No se sobreescribieron los snapshots/cierre anteriores.

Cierre READONLY **2026-11-29T13:53:03.513Z**: cuatro bindings, dominios, target y
latestDeployments, LIVE/preview, configuración/env metadata y 15 deployments
idénticos al baseline; health canónico **200 JSON** a **13:53:03.074Z**. HEAD,
índice y fingerprints de 2256 paths conservados salvo este append autorizado.

## Rollout productivo autorizado: STOP por incompatibilidad IMAP real — 2026-11-29

Nueva autorización explícita recibida para publicar API+frontend y mover tráfico
con rollback; se da por resuelto el antiguo bloqueo de alcance de aliases. No se
repitió la investigación de `--skip-domain`. Source congelado: `ca87f97ed8b3047374f929b103c565f4d24803e2`.

Preflight remoto ejecutado **2026-11-29T14:42Z**. Enumeración completa de **8**
paths tenant, sólo nombres (`showMissing=true`, máscara `__name__`, sin página
pendiente). GETs de config con máscaras aplicadas por Firestore antes de recibir
datos: IMAP únicamente `host/allowedSenders/enabled`; Wompi únicamente
`enabled/environment`. Sin email, password, claves privadas, usuarios o compras.

**Bloqueo concreto: 1 configuración IMAP de pagos existe, tiene host y cero
allowedSenders; enabled ausente.** Source ca87 `functions/recharges.js:691-707`
comprueba existencia del documento y lista no vacía; no usa `enabled` para esa
guarda. Devuelve recarga pendiente antes de conectar al buzón si falta la lista.
No se comprobó uso reciente del buzón ni se afirma que haya aprobaciones reales
en curso. Coincide con el STOP-before-traffic expresamente indicado por el usuario:
no publicar silenciosamente un cambio que deshabilite la vía automática configurada.
**0 configuraciones Wompi enabled** encontradas en los paths enumerados.

Frontend **PASS**: seis campos públicos Firebase del artefacto coinciden con
`webApps/.../config` oficial por Firebase Management API; valores presentes en JS,
project/app coinciden también con Hosting init público. API origin correcto
`https://ejstore-api.vercel.app`. No hizo falta rebuild. Archives API Linux
SHA256 `865c7840f453247e8bd4319ac520d4fb3c6e531f4d772a24c311719b8f6fdf9a`
y frontend `226673ae2a147f005b0479d5d45bd660ddbef446ddd8786d9b835744d7138910`
verificados contra bytes locales; no se usó API preview/macOS como producción.

Rollback capturado: API `dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc` **READY**;
Hosting release `sites/ejstore-web/releases/1793890843539000`, versión
`sites/ejstore-web/versions/26e197268f7eec4b` **FINALIZED**, con config
headers/rewrites y ambos custom domains `ejstreaming.shop` / `admin.ejstreaming.shop`.

**Resultado: STOP ANTES DE TRÁFICO.** No companion creado, no deploy API, no nueva
release Hosting, no alias movido, no rollback necesario. IAM productivo continúa
**NOT_VERIFIED**. Sin writes Firestore, transacciones, usuarios de prueba, cambios
IAM/reglas/credenciales, commit/push/PR/build ni subdelegación. La autorización de
rollout no se interpreta como permiso de agregar remitentes o aceptar la pérdida
de aprobación automática sin decisión del usuario.

Decisión pendiente: configurar remitentes confiables verificados mediante write
separadamente autorizado, o aceptar explícitamente que esa configuración quede
sin aprobación IMAP automática al publicar ca87. No inventar remitentes ni relajar
la guarda. Después se retoma el orden ya autorizado API/IAM → API limpia → frontend.
Reglas, históricos y freeze legacy siguen en fase separada; no push main por el
riesgo de auto-deploy del source incorrecto existente.

Engram no disponible. Evidencia sanitizada y cierre en temporal OpenCode
`rollout-ca87/{preflight-result.json,config-compatibility.json,artifact-verification.json,
frontend-config-verification.json,vercel-before.json,hosting-before.json,
rollout-report.json,SESSION.md}`. `close.cjs` registra HTTP finales, preservación
remota y fingerprints de 2256 paths/HEAD/índice; sólo este append es cambio de repo.

## Publicación coordinada API+frontend completada — 2026-11-29

El usuario autorizó una única excepción de escritura productiva: agregar
`alertasynotificaciones@ayn.notificacionesbancolombia.com` a `allowedSenders` de
la tienda identificada con IMAP, preservando todo lo demás, y retomar publicación.
Se releyó metadata con máscaras server-side `host/allowedSenders` y updateTime;
target único coincide con hash anonimizado anterior. **Un write** Firestore REST
`documentTransform.appendMissingElements`, sólo ese campo, con precondición
`currentDocument.updateTime`, commit **2026-11-29T14:55:09.828352Z**. Readback:
**1 remitente**, mismo hash host, otras configuraciones en los 8 paths tenant
sin cambios de metadata; **0 Wompi enabled**. No se leyeron passwords/usuario
IMAP ni se tocaron buzón, credenciales, saldos o políticas de comisión.
El filtro From NO acredita por sí solo autenticidad completa del correo.

### LIVE final y calificación real

- Source exacto **ca87f97ed8b3047374f929b103c565f4d24803e2**.
- API limpia **`dpl_2jGEzyninHJJoBZJjxfEXuavstkw`** en
  `https://ejstore-api.vercel.app` y alias automático project/scope. Original
  prebuilt Linux x64 Node22 **865c7840f453247e8bd4319ac520d4fb3c6e531f4d772a24c311719b8f6fdf9a**,
  1645 archivos, **48 sources idénticos byte a byte a ca87** y registry 52.
  Logs oficiales confirman uso prebuilt sin compilación nueva. No source patch.
- **IAM PRODUCTIVO PASS 10/10**, **15:00:38Z**: formato certificado válido,
  `project_id == ejstore-web`, OAuth autenticado y Google
  `projects/ejstore-web:testIamPermissions` SUCCESS. Derechos datastore entities
  get/list/create/update/delete, databases.get y firebaseauth users get/create/
  update/delete. Sólo metadata de permisos; no se ejecutó CRUD de prueba.
  Credencial privada permaneció dentro del runtime Vercel, nunca en filesystem
  del agente/respuesta/log persistido.
- Companion temporal = app completa original + una función adicional, guardia
  production-only y nonce aleatorio de 256 bits sólo RAM, hash embebido y
  comparación constante antes de leer env. Sin nonce **401**, con nonce IAM PASS.
  Retirado **`dpl_2GzJeqLuYFLG2hBsR8Xkv2XRPAy5`**, después de API limpia LIVE.
  También retirado el primer intento STAGED sin tráfico
  **`dpl_9mvxWP25cJitLCNoPgRjKkeryLXB`**. Sin diagnóstico en API LIVE final.
- Hosting **`sites/ejstore-web/releases/1795965113095000`**, versión
  **`sites/ejstore-web/versions/9e392a4a1aa1c31d`**, sirviendo
  `https://ejstreaming.shop` y `https://admin.ejstreaming.shop`.
  Archive frontend **226673ae2a147f005b0479d5d45bd660ddbef446ddd8786d9b835744d7138910**;
  **73/73** archivos HTTP con SHA coincidente. Índice ambos dominios
  **3893d261a100bee28922008a014ab16d55f16492a1e728619c5eaf62347acb68**,
  entry **`/assets/index-AggkkfJx.js`**, HTML no-cache y JS immutable.
  Seis campos públicos Firebase coinciden con Web App oficial; API origin correcto.
  Sin rebuild. Upload oficial Firebase CLI aislado `--only hosting`; activación
  final reutiliza esa versión FINALIZED ya verificada vía REST oficial.
- HTTP API final: health **200 JSON**, sin sesión role **401**, preflight privado
  apex/admin **204 con ACAO exacto**, origen ajeno **403**, error privado
  **401 private,no-store**. SDK real productivo: dos GETs a IDs aleatorios ausentes
  de tenant/servicio → **404 NOT_FOUND**, sin consulta de inventario ni write.
- Chromium158 aislado: ambas raíces y login renderizados; token inexistente
  → HTTP **404** real + mensaje genérico **Link no disponible**, no-referrer.
  **0 excepciones de página**, sin login enviado, usuarios creados, pagos ni
  llamadas a proveedor financiero. Se registraron 3 mensajes console.error
  separados, incluido resource404 esperado; no se declara consola sin errores.
- Alias automático conserva SSO existente: sin autorización **302** a Vercel,
  con bypass existente autorizado **200 health**. Mismo comportamiento acreditado
  contra OLD antes de activación final. No se creó/persistió bypass ni se cambió
  Deployment Protection. Canonical público se verificó sin bypass.

### Incidencias del controlador, rollbacks y correcciones

`autoAssignCustomDomains=false` deja `deploy --prebuilt --prod` en **STAGED**:
el primer smoke llegó por error al canonical viejo y observó CORS admin anterior.
Aliases nunca cambiaron en ese intento; retirado. Se corrigió usando **promote
explícito** del deployment READY, verificando aliases antes de los probes, sin
cambiar el setting. Los dos aliases de ramas conservaron sus bindings anteriores.

Se realizaron **3 rollbacks coordinados intermedios** a API+Hosting anteriores:
espera browser no completada, aserción que esperaba texto sintético en lugar del
contrato real, y health automático sin autorización frente al SSO preexistente.
Las raíces/login ya renderizaban sin excepciones y el token recibía 404 correcto;
se corrigieron sólo controles temporales, no app source. Publicación final PASS
**15:12:06Z**, con el mismo source y artefactos originales.

Correcciones operativas verificadas: Hosting REST `releases.create` recibe
`versionName` en **query**, body Release vacío; la release vigente puede ser de
tipo **ROLLBACK**, no seleccionar sólo el DEPLOY más nuevo. El primer intento
de rollback Hosting con parámetro en body fue rechazado sin efecto; el siguiente
correcto restauró la versión anterior y ambos HTML, aunque la lectura filtrada
por DEPLOY reportó falsamente fallo hasta corregirse. Reutilizar la versión nueva
ya FINALIZED también figura como ROLLBACK en metadata del proveedor; la versión
y SHA finales acreditan que el contenido activo es NUEVO, no el histórico.

Recuperación retenida: API **`dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc` READY** y Hosting
**`sites/ejstore-web/versions/26e197268f7eec4b` FINALIZED**. Los rollbacks no
restauraron ni revirtieron datos de negocio; el único write del agente fue el
ajuste de configuración autorizado.

### Límites, preservación y continuidad

Esto es publicación **EXPAND**: reglas/CONTRACT, históricos, freeze de las 17
Functions legacy y autenticidad completa de correo/IMAP P1 siguen separados.
Wompi código publicado, **sin activar merchants**, tocar tarifas ni probar pago
real. No afirmación de seguridad productiva completa ni E2E financiero real.
Main remoto **69c4ecd…** sigue incorrecto con riesgo auto-Git: **no push main**
hasta tarea separada de alineación. Feature remoto **273d9ab…** se conserva.
Sin commit/push/PR, cambios de app source, IAM policies, reglas, otras configs,
credenciales, usuarios o datos financieros, ni subdelegación.

Engram no disponible. Evidencia y SESSION en temporal OpenCode
`rollout-ca87/activate/`; intentos preservados en subdirectorios. Reporte final
`rollout-ca87/{activate/,}rollout-report.json`, STOP anterior preservado en
`rollout-report.preflight-stop.json`. `finalize.cjs` valida LIVE, rollback READY,
config/env/project settings, eliminación de diagnósticos, refs remotos y
fingerprints de **2256 paths/HEAD/índice físico**; sólo STAGE4 append autorizado.

Corrección del cierre de configuración **15:16:25Z**: auditoría detectó que
`autoAssignCustomDomains` terminó en **true** tras las promociones, frente al
baseline probado **false** de antes de promover. Los otros campos de proyecto
coincidían. Se restauró **únicamente ese flag a false** por PATCH oficial de
proyecto, con readback false, target nuevo/aliases intactos y health200. La
afirmación anterior de que promote no cambiaba ese setting no era correcta;
el estado FINAL sí conserva el comportamiento de staging previo. Sin patch de
auto-Git, rama productiva, protección, Node/root, env ni credenciales. Evidencia
`configuration-observation.json` y `staging-setting-restored.json` en activate/.

### Precisión de incidentes y reconfirmación sólo lectura — 15:20 UTC

Lecturas puntuales **15:20:20–15:20:31Z**: API limpia `dpl_2jGEzyninHJJoBZJjxfEXuavstkw`
READY/PROMOTED, target y ambos aliases productivos correctos; OLD retenido sin
binding productivo. Hosting release `1795965113095000`, versión `9e392a4a1aa1c31d`;
ambos GET200 con index-AggkkfJx.js e índice SHA correcto. Health200 con ACAO exacto
y OPTIONS204 con ACAO exacto para apex/admin. Archive865c intacto; env metadata,
Node/root/producción main/guards Git/SSO sin diferencias; autoAssignCustomDomains=false.
Sin creación/refresco de token, bypass, reejecución IAM, lectura de datos app ni
mutación remota. Única escritura de esta revisión: esta nota autorizada.

Límite probatorio del primer rollback: `browser-failure.json` sólo conserva
`BROWSER_RENDER_OR_TIMEOUT_FAILURE`, sin etapa/stack. El controlador original
usaba networkidle, pero atribuir con certeza el fallo a una conexión persistente
excede lo guardado. Segundo: TimeoutError esperando texto sintético, con raíces/
login renderizados y API404 real; tercero: check esperaba200 sin autorización
en alias cuyo SSO preexistente devolvía302. Los tres registros API rollback
muestran cliExit1; el helper incluye fallback de promoción al OLD y se verificó
alias OLD+health200, no éxito del comando rollback inicial. Primer rollback
Hosting tuvo solicitud mal formada y lector que omitía tipo ROLLBACK; metadata
posterior confirma restauración real. Handoffs API/Hosting no atómicos: los
rollbacks restauraron baseline ante checks fallidos, no prueban ausencia de
intervalos con versiones mezcladas. No hay 5xx en probes conservados, pero no
telemetría continua ni garantía de cero downtime. El cambio false→true del flag
se observó después de promociones; no hay traza interna de Vercel que identifique
la llamada exacta que lo cambió. Sí consta PATCH exclusivo de restauración a false.

## Revisión local: eliminación del agregador y superficie de eventos

Bloque completado sin builds/deploys ni acceso remoto. HEAD `ca87f97`, ref local
`origin/main` `3be8878`; no se refrescaron refs. Engram no disponible. Esta nota
describe el árbol local y no modifica la evidencia histórica de EXPAND publicado.

**Hallazgo:** eliminar `functions/index.js` es intencional (migración Vercel T4.5).
Era un agregador de módulos que ahora exportan handlers puros. La API importa por
archivo desde `api/src/registry.js`: cierre estático local PASS de 48 módulos,
52 rutas contrastadas con registry real; no importa index ni notificationEvents.
Restaurar el agregador no restablecería los antiguos triggers.

**Límite Firebase:** `firebase.json` conserva source `functions`; el descriptor
local conserva main `index.js`, ausente. Descriptor y lock locales coinciden,
pero ambos carecen de `firebase-functions`, requerido por notificationEvents.
El recorrido estático exclusivo del entry selectivo (16 módulos contando el entry
sintético de inspección) encuentra esa dependencia no declarada y ningún otro
error de su grafo literal. Source ca87f97 sí declara SDK, pero no selecciona ese
entry en main. No existe aquí prueba de paquete Firebase arrancable. Los helpers
HTTP homónimos no registran eventos y `onUsuarioCreado` no sustituye onUserCreated.

**Cambios acotados:** functions/package.json chequea sintaxis de JS de raíz,
services y utils sin resolver main; serve/emulator:data arrancan sólo Auth y
Firestore. scripts/emulators.sh usa la misma selección y anuncia API separada.
manual-validation incorpora gate events de cinco casos, también en workflow
manual y contrato offline. Se reprodujo además el fallo del gate runtime por
conteo20 frente a23 PASS; ahora exige23 sin relajar fail/skip/todo. Summary refleja
HTTP23 y frontend215 del bloque anterior. MANUAL_VALIDATION y operator-artifacts
precisan límites source/SDK sintético y paquete aislado pendiente.

### Comandos y resultados

Node efectivo para validaciones JS: **22.23.5**, binario existente
`/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin/node` (N22).
Se antepuso su directorio al PATH para los comandos npm y el runner HTTP.

- `node --check functions` antes del fix (Node20.19.0 por defecto): exit1,
  MODULE_NOT_FOUND de functions/index.js. Prueba del defecto del script anterior.
- `npm --prefix functions run typecheck` con N22: exit0, sólo chequeos sintácticos;
  no certifica tipos, resolución de dependencias ni arranque de aplicación.
- `npm --prefix api test -- tests/registry.test.js` con N22: **14/14 PASS**;
  tabla exacta de52 rutas, handlers function, auth-class y dispatch.
- `N22 tests/security-rules/manual-validation.mjs runtime` antes de ajustar el
  conteo: suite23/23 PASS pero wrapper exit1 por esperar20. No se omite ese fallo.
- `N22 tests/security-rules/manual-validation.mjs runtime events` final:
  **23/23 HTTP +5/5 eventos PASS**, cero fail/cancel/skip/todo; exit0.
- `N22 /var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/local-event-source-check.cjs`:
  exit0, API graph PASS, lock coherente y bloqueo de empaquetado confirmado;
  inspección estática reutilizando preflight existente, sin imports de aplicación.
- `python3 tests/security-tools/check-workflow.py`: PASS, seis gates+P0,
  manual-only/read-only, locks aislados y sintaxis Bash.
- `bash -n scripts/emulators.sh`: PASS. No se arrancaron emuladores ni seed.
- `git diff --check` acotado a los archivos tracked editados y
  `git diff --no-index --check /dev/null` para los dos documentos untracked: PASS.

**Pendiente:** preparación revisada de paquete aislado de eventos con descriptor,
lock, entry explícito, SDK real y evidencia de cold start/procedencia. Cambiar
main global seleccionaría otra superficie Firebase; restaurar legacy tampoco es
equivalente. Se mantiene la vía selectiva del plan y se detiene esa parte en el
límite autorizado. Sin freeze de17 HTTPS, borrado/actualización de Auth remoto,
cleanup histórico ni cambios automáticos de publicación. Esta unidad no certifica
repo completo, runtime empaquetado ni producción; frontend215 no se repitió.

Resumen sin Engram: **Goal** revisar eliminación/empaquetado; **Instructions**
preservar dirty, sin build/deploy/Git writes; **Discoveries** API independiente,
main ausente/SDK local retirado y conteo HTTP obsoleto; **Accomplished** scripts y
gates corregidos, contratos locales verificados; **Next Steps** paquete aislado y
validación operativa bajo autorización específica; **Relevant Files** los ocho
archivos de scripts/workflow/documentación modificados en este bloque.

## Paquete de eventos aislado: implementación y arranque SDK real

**Bloque local completado; entrega/publicación de eventos pendientes.** Evidencia
nueva medida en UTC `2026-11-30T01:45:32Z` y `01:46:35Z` (sesión iniciada con fecha
local 2026-11-29). HEAD `ca87f97ed8b3047374f929b103c565f4d24803e2`, rama
feature/landing-page. Sin herramientas Engram ni Task; fase sdd-apply ejecutada en
sesión tras leer registry, instrucciones y planes. Esta sección no invalida el
EXPAND API/frontend publicado documentado arriba; trata sólo eventos locales.

### Fuente, dependencias y herramientas

- Nuevos `events/{package.json,package-lock.json,functions.package.json,
  firebase.template.json,README.md}`: descriptor Node22/main explícito
  `functions/notificationEvents.js`, lock v3 independiente, boundary CommonJS
  mínimo y configuración Firebase **plantilla**, sin hooks ni activación global.
- Nuevos `tests/security-rules/events-source.cjs`, `events-source.test.cjs`,
  `events-boot.cjs`, `events-boot-child.cjs`. Inspector reutiliza el grafo literal
  fail-closed existente mediante adaptación en memoria, sin modificarlo. Emite
  los15 módulos reales y cuatro mapeos con hashes; el entry auxiliar de inspección
  no se copia. No importa registry HTTP ni index legacy. Los módulos comunes que
  exportan helpers HTTP se conservan por dependencia, no como triggers adicionales.
- Versiones directas: firebase-functions4.9.0 del lock Functions de ca87f97;
  firebase-admin12.7.0, secret-manager5.6.0, axios1.21.0, imapflow1.7.8,
  nodemailer9.1.1, pino8.21.0, uuid9.0.1 del lock raíz de ese commit. Lock nuevo
  generado con npm10.8.2/Node22.23.5, `--package-lock-only --ignore-scripts
  --no-audit --no-fund`. No reinstalación del workspace ni scripts de build.
- SHA256 lock aislado:
  `5953b3631aa038e5904c9d681373d640ca0159c2745a658e7d9400d0289ff8e4`.
  No se alteran manifiestos/locks raíz/functions, firebase.json, entry/helpers,
  workflow ni gates congelados de release existentes.

### Comandos y resultados exactos

`N22=/Users/esteban/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin/node`.

| Comando | Resultado |
| --- | --- |
| `$N22 tests/security-rules/events-source.cjs --working-tree .` | PASS;15 módulos, todos byte-idénticos a ca87f97; receta local sin commit |
| `$N22 --test tests/security-rules/events-source.test.cjs tests/security-rules/notification-events.test.cjs` | **10/10 PASS**, cero fail/cancel/skip/todo: cinco nuevos +cinco contratos existentes |
| `$N22 tests/security-rules/events-boot.cjs --ref ca87f97ed8b3047374f929b103c565f4d24803e2` | install0/boot0; SDKs reales,15 módulos, tres registros exactos, Admin real1, intentos de red0 |
| `$N22 tests/security-rules/events-boot.cjs --working-tree .` | install0/boot0, misma superficie/SDKs y comparación congelada true |

Cada boot crea una fixture nueva e instala con `npm ci --omit=dev --ignore-scripts
--no-audit --no-fund`. La descarga npm es red pública de herramientas; el hijo de
arranque bloquea red antes de cargar SDK/aplicación. Entorno mínimo con proyecto
demo y FIRESTORE_EMULATOR_HOST sintético, sin emulador levantado ni credenciales.
Los tres registros `__trigger` reales son create recharges/{rechargeId}, create
tickets/{ticketId}, update tickets/{ticketId}; `__endpoint.platform=gcfv1` y ningún
export HTTPS adicional. Se exige terminación natural con timeout y se cotejan
hashes de fuentes/descriptor/lock tras install/boot. No callbacks invocados.

Primer intento frozen: install0/boot1 por ERR_PACKAGE_PATH_NOT_EXPORTED al pedir
firebase-admin/package.json mediante require. Corrección exclusivamente del
harness: leer el descriptor instalado por ruta física. Intento conservado en
`T/opencode/ejstore-events-boot-xorROr`. Ensayos finales:
`T/opencode/ejstore-events-boot-w9KMSB` (frozen) y
`T/opencode/ejstore-events-boot-ZB4svd` (working tree), cada uno con install.log,
boot.log y local-evidence.json. Los JSON incluyen hashes fuente/receta/tooling,
versiones resueltas y plataforma darwin-arm64. No tar, bundle ni release generado.

Los tests nuevos rechazan deriva de lock, SDK ausente, main incorrecto, scripts,
dependencias dinámicas/escapadas/faltantes y falta de integridad. Una prueba
identifica correctamente deriva de working tree sin atribuirla al SHA congelado.
No se repitieron frontend, HTTP, P0 ni reglas porque sus fuentes no cambiaron.

### Límites, estado y resumen de sesión (Engram no disponible)

**Goal:** preparar e implementar paquete fuente aislado y verificar SDK/cold start
local sin builds ni remoto. **Instructions:** preservar dirty y selección ca87f97;
sin Git writes, deploy, freeze/delete ni cambios semánticos de notificaciones.
**Discoveries:** cierre real15 módulos; SDK real4.9.0 registra gen1 en Node22;
descriptor Admin no admite require público de package.json. **Accomplished:** nueve
archivos nuevos, actualización de operator-artifacts y este apéndice; lock/inspector,
tests y dos arranques aislados PASS. HEAD e índice preservados.

**Next Steps:** revisión/integración selectiva autorizada de la receta para tener
recipe_sha verificable, luego generación autorizada de entrega y validación del
paquete exacto en target. No es necesario compilar para las pruebas completadas.
La receta sigue working-tree-uncommitted y NO hereda CI46211804904; las fuentes sí
se seleccionaron de su SHA exacto. Se mantiene EVENTS_ARTIFACT_MISSING,
artifact=NOT_GENERATED, releaseReady=false y contractReady=false. No se certifican
IAM/credenciales, entrega remota de eventos ni transportes correo/Telegram por
importar SDKs. Freeze17 HTTPS, Auth remoto y cleanup siguen en sus etapas separadas.
**Relevant Files:** events/README.md documenta contenido/mapeos/comandos/procedencia;
events/package-lock.json fija instalación; events-source/boot/test implementan
inspección y evidencia; docs/operator-artifacts.md enlaza la preparación actual.

## Entrega local de eventos autorizada — 2026-11-30 02:16 UTC

Actualización posterior a la evidencia histórica anterior: el usuario autorizó
generación y validación LOCAL del paquete exacto. Receta inmutable
`b463d89a5c5f4be8d268f1e3d4ae7805282fbf13`, fuente congelada
`ca87f97ed8b3047374f929b103c565f4d24803e2`. Se leyeron las instrucciones
aplicables, events/README.md versionado, operator-artifacts y preflight existentes.
Los nueve blobs de receta se obtuvieron por Git y se conservaron con hashes;
los15 módulos fuente se obtuvieron de ca87f97. No se usó el árbol dirty como
receta/fuente. No hubo modificación de la receta ni de sus SDKs.

### Entregable y procedencia medida

Directorio absoluto (temporal local, sin transferencia de custodia):
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/events-delivery-b463d89-6o6s8iqh`

- Archivo: `events-ca87f97-recipe-b463d89.tar.gz`, **51.333 bytes**.
- SHA256: `a84d6d8deb6b5cd511bf1b643ce164ed31f01f2d433dcc67c9af697329490d7a`.
- `manifest.json` SHA256:
  `485ece1c52ae5ad058916646e270a86d958978267fac4500b3ac468e5bf39ad6`.
- Lock SHA256: `5953b3631aa038e5904c9d681373d640ca0159c2745a658e7d9400d0289ff8e4`.
- README de receta SHA256:
  `221edc1b08ad7722569d6ae3ca041b52ce261d328e3d193a1e4db284f9f68736`.
- `SHA256SUMS` verifica tar, manifiesto e índice de integridad de evidencia.
  El manifiesto registra hashes por archivo de fuente/receta/paquete, workflow
  histórico, runtime, herramientas, comandos y límites. Logs e inventarios en
  `evidence/`; copia exacta de la receta en `evidence/versioned-recipe/`.

Es una entrega Firebase de JavaScript **sin compilar**:15 módulos y cuatro mapeos
exactos de la receta, main `functions/notificationEvents.js`, runtime `nodejs22`.
No es la fixture de events-boot renombrada. No incluye node_modules, agregador
legacy, API/frontend, hooks de descriptor/Firebase, archivos de credenciales,
`.env`, configuración de proyecto, logs o herramientas de prueba. La selección
cerrada de19 archivos se contrastó antes y después de extraer e instalar.
El archivo Firebase incluido es únicamente la plantilla neutral de la receta.

No existía empaquetador de entrega: se agregó únicamente en TMP un operador local
`generate-events-local.py` (copia y hash en evidencia) para aplicar esos mapeos,
normalizar tar/gzip y ejecutar verificaciones. Ese operador **no está versionado**
en b463d89; su procedencia se identifica separadamente, sin atribuirlo a ese SHA.
No fue necesario corregir la receta. No se atribuye CI46211804904 al operador,
receta o archivo: es referencia histórica de source, no revalidada en esta sesión.
Los marcadores literales del inspector (`working-tree-uncommitted`, NOT_GENERATED)
se conservaron en sus salidas crudas; la generación se acredita por separado.

### Comandos y resultados

Node **22.23.5**, npm **10.8.2**, Python **3.12.0**, macOS/Darwin arm64.
SDKs reales: firebase-functions **4.9.0**, firebase-admin **12.7.0**.

| Operación local | Resultado |
| --- | --- |
| `node tests/security-rules/events-source.cjs --ref ca87f97ed8b3047374f929b103c565f4d24803e2` desde snapshot aislado con acceso sólo de lectura a objetos Git | PASS;15 módulos byte-idénticos |
| `node tests/security-rules/events-source.cjs --working-tree .` sobre ESE snapshot, no el working tree del usuario | PASS |
| `node --require ./tests/security-rules/loopback-only.cjs --test tests/security-rules/events-source.test.cjs tests/security-rules/notification-events.test.cjs` | **10/10 PASS**, cero fail/skip/todo/cancel |
| Serialización tar/gzip normalizada repetida | Bytes idénticos, checksum final contrastado |
| Dos extracciones nuevas del tar final + `npm ci --omit=dev --ignore-scripts --no-audit --no-fund` en cada una | exit0 ambas; fuentes/lock sin cambios;6719 archivos/enlaces de dependencias idénticos |
| `node -e <bytes exactos de events-boot-child.cjs de b463d89>` en cada extracción instalada | Dos cold starts PASS; exit natural0, timeout20s;15 módulos, Admin real1, cero red, callbacks no invocados |

Los arranques verificaron exclusivamente `onNewRecharge` (create,
`recharges/{rechargeId}`), `onTicketCreated` (create, `tickets/{ticketId}`) y
`onTicketUpdated` (update, `tickets/{ticketId}`), gen1, sin HTTPS ni agregador.
Instalación y arranque usaron HOME/config npm aislados y entorno allowlist sin
credenciales heredadas; la instalación sólo descargó dependencias públicas con
scripts desactivados. Proyecto demo y emulator host sintéticos sólo en el proceso
de arranque, sin levantar emuladores ni contactar sus endpoints. Reproducibilidad
local comprobada en esta plataforma; no certifica dependencias/runtime Linux.

### Estado y resumen de sesión (herramientas Engram no disponibles)

**Goal:** generar y validar entrega exacta LOCAL autorizada.
**Instructions:** sin deploy/push/commits ni otros Git writes, preservar dirty.
**Discoveries:** Node por defecto20; se usó explícitamente22.23.5. Receta9 blobs
idénticos al commit. Instalaciones independientes producen dependencias idénticas.
**Accomplished:** entrega neutral y manifiesto con integridad, dos instalaciones,
dos arranques del paquete final y10 tests PASS. HEAD, índice y todos los archivos
tracked/untracked preservados durante generación, comprobados con inventarios.
La única edición posterior en el repositorio es ESTE apéndice propio en STAGE4.

`artifactReadyLocal:true`, `releaseReady:false`, `contractReady:false`.
La ausencia física de un artefacto local queda resuelta para este tar; no se
reescribieron release-candidate ni gates globales de procedencia/readiness.
Checksums no autentican productor externo ni acreditan custodia independiente.
**Next Steps:** revisión de procedencia/custodia y validación del paquete exacto
en target/proyecto explícitamente aprobado; IAM/credenciales y eventos/transportes
reales pendientes. Deploy selectivo requiere autorización separada. CONTRACT,
freeze legacy17 HTTPS, Auth remoto y cleanup siguen pendientes y no autorizados.
**Relevant Files:** este apéndice; tar, manifest.json, SHA256SUMS y evidence/ bajo
el directorio temporal absoluto indicado. Sin cambios al firebase.json activo,
workflows, fuente de aplicación o receta versionada.

## Reconciliación aislada de entrega — 2026-12-03

Autorización: rama `ops/reconcile-delivery-d3c8d39`, merge local con primer padre
main `3be887850b553c80eaf5410e9f7976afc647081d` y segundo padre source
`d3c8d391142eef535187c7095c6e578404414472`. Clon independiente bajo scratch
aprobado; el workspace original conserva HEAD, índice vacío, refs y cambios dirty.
Sin push, PR, build, deploy, dispatch ni operaciones productivas.

Conflictos resueltos: esta cronología conserva ambos historiales con sus fechas;
manifiesto e inspector mantienen exactamente el contrato local `a92aff75` más
cuatro overlays, sin cambiar hashes esperados. El manifiesto remoto histórico
permanece en la historia del primer padre. La receta Linux de seis archivos
permanece byte-exacta de main, opt-in manual y fijada a `ca87`, separada de los
gates actuales. El checker admite exactamente ambos jobs, preserva gates actuales,
valida los cuatro workflows y bloquea publicación Git de la rama nueva en Vercel.

Verificación local con Node22.23.5, Java24 y Firestore1.20.4:
`npm run validate:vercel` PASS (lint global/seleccionado, tipos raíz/backend,
API75, backend588, P0/Wompi96, membership20, candidate31, recharges14,
handlers29, frontend compatibility240, runtime23, events5, readiness dry-run,
frontend raíz608 en58 suites, inventario y negativos). Inspector histórico14
más32 HTTP/links PASS y rechazo explícito del drift actual. Checker YAML/Bash
y14 mutaciones negativas PASS; receta histórica8 pruebas offline PASS.

Checks adicionales: preflight7 + eventos-source5 PASS; cold-start real de fuente
con instalación locked PASS,54 handlers, cero conexiones externas. Legacy44
offline +2 emulador PASS. Se corrigieron únicamente fixtures de dos pruebas
legacy para el contrato actual de credencial asignada, conservando negativos de
secretos extra, ausencia de credencial, expiración, scope y no-mutación. Fallaban
contra el source actual por fixture sin email/password; ningún handler o política
histórica fue cambiado. El test preflight amplía buffer a64MiB para comparar el
diff staged completo del merge (antes ENOBUFS), sin omitir comparación alguna.

Inventario extendido sólo por paths explícitamente revisados; ancla `966d00d` y
base histórica preservadas, incluidos negativos de base falsa y fuente desconocida.
Validación de fuente no certifica artefactos ni sustituye procedencia productiva;
`releaseReady=false` y los resultados remotos anteriores conservan su fecha/alcance.
