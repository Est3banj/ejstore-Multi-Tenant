# Cierre de entrega local — 2026-11-30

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
