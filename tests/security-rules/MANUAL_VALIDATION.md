# Validación manual de seguridad y compatibilidad — sin entrega

**Estado vigente:** actualización L44–L48 al final de este documento y en
`docs/delivery-closure.md`: lint global0/0, integral backend484 y frontend raíz501.
Las secciones L34–L38 siguientes conservan evidencia histórica, no el bloqueo actual.

## Consolidación local L34–L38 (2026-11-30) — fuente Vercel

Esta sección conserva el alcance de L34–L38; L44–L48 lo actualiza al final.
Con Node **22** en PATH, Java compatible, Python3 + PyYAML, los siete installs/locks ya disponibles
(raíz, api, functions y tests/security-{tools,rules,frontend,p0}), CLI **15.15.0**
y JAR Firestore **1.20.4** cacheado:

```sh
npm run lint:vercel
npm run validate:vercel
```

El segundo comando no instala, descarga, compila, empaqueta ni publica. Ante un
fallo se detiene y retorna error. Usa el Node invocante y la CLI del lock local;
no contiene rutas de usuario, NODE_PATH global ni fixtures en TMP preexistentes.
Los runners de emuladores crean y limpian sus propios directorios temporales,
usan proyectos demo/loopback, HOME sin credenciales y rechazan puertos ocupados.

Orden: lint seleccionado → tsc --noEmit → node --check backend → API75 →
selector backend completo17 suites/465 casos → P0/Wompi80 → membership17 →
manual-validation (candidate31, recharges14, handlers29, frontend221,
runtime23, eventos sintéticos5, dos inspecciones readiness) → checker workflow.
Los conteos son los comprobados en este cierre; backend exige inventario exacto
de suites/casos passed, sin skip/todo. No es todo Jest ni todo Vitest del repo.
Frontend conserva 43 contratos de SDK/HTTP reales dentro de sus 221 casos.
`manual-validation.mjs membership` es un selector explícito adicional; el default
histórico conserva sus siete gates. Detalle de fallos y validación por tramos:
`openspec/changes/migracion-functions-vercel/apply-progress.md`, L34–L38.

**Lint:** selección explícita en `scripts/validate-vercel.mjs`, actualmente **37
archivos**: API runtime/config/tests; ocho handlers financieros/auth/tickets;
cuatro servicios membership/notificación/compra; Clientes/AdminResellers;
marketplace/apiClient/tipos; LegacyAdapters; runner y wrappers; tres contratos
links/runtime/eventos. Cero errores Y warnings, sin presupuesto/suppression de
baseline. No cambia según staging o un SHA supuesto del working tree. No afirma
lint de todos los archivos modificados en bloques anteriores.

TypeScript recommended sólo en ts/tsx. CommonJS real usa sourceType script en
functions, API runtime/config y cjs; los tests API con import siguen ESM. JS usa
eslint:recommended/no-unused-vars; TS usa su regla equivalente. No nuevos ignores
ni desactivaciones globales. Global (`npm run lint`, ext ts/tsx/js/jsx) sigue rojo:
baseline **550 errores/70 warnings**, final **182/32**, 294 archivos; backend
functions+API **378/31 → 25/0**. La reducción incluye clasificación correcta de
lenguaje y duplicados, no 368 bugs corregidos. Deuda fuera de selección: any/hooks
en otras pantallas/tests, no-empty/unused en email/IMAP/pools/inventario, review
sources históricos; permanece visible y bloquea cualquier criterio global-clean.

El workflow **security-compatibility.yml** sigue exclusivamente manual/read-only;
instala siete locks con --ignore-scripts y reutiliza validate:vercel después de
sus preflights/cold-start/legacy existentes. Éstos son adicionales a la selección
local y no se afirman reejecutados en este bloque; no hubo corrida de GitHub.
Los workflows CI/CD históricos no son sustituidos por este gate ni ejecutados.

Events conserva código/config/paquete intactos: sólo se actualizó su harness
sintético para usar delivery real con DB/proveedores sustituidos y receipts
post-éxito. Sus cinco contratos son compatibilidad de fuente, NUNCA release actual.
Readiness sólo inspecciona: artefactos locales incompatibles y procedencia no
verificada siguen NO-GO. Fuente verde no completa B8, políticas históricas,
versionado, artefactos ni autorización de publicación.

## Alcance y estado (2026-11-24)

Implementado localmente `.github/workflows/security-compatibility.yml`, nombre
**Manual security and compatibility (no release)**. Único evento:
`workflow_dispatch`; no inputs, push, PR, workflow_call ni encadenamiento de CD.
No se publicó ni ejecutó en GitHub durante esta unidad.

Lee [STAGE2.md](STAGE2.md), [STAGE3.md](STAGE3.md) y [STAGE4.md](STAGE4.md)
desde **tests/security-rules/**, no desde docs/tests. Sus gates de entrega siguen
vigentes. **NO-GO API, frontend, SWITCH y CONTRACT** hasta contar con artefactos
compatibles y trazables y completar la evidencia externa. Producción no está
corregida por esta implementación ni por una futura corrida verde.

## Ejecución y límites

- Un job Ubuntu 24.04, timeout 20 minutos, pasos secuenciales y concurrencia por
  ref sin cancelar una corrida en curso. Emulador gestionado por `emulators:exec`
  dentro del gate, sin procesos compartidos entre jobs.
- Node **22**, Java Temurin **21**. Se registra versión efectiva Node/npm/Java,
  commit checkout, workflow ref, run ID y attempt; checkout debe coincidir con
  `GITHUB_SHA`. Las majors Node/Java y los tags v4 de Actions permiten parches:
  no se promete identidad bit a bit del runner ni de esas acciones.
- Permiso explícito único `contents: read`; checkout sin persistir credenciales.
  Sin secretos productivos, OIDC, service account, environment de producción ni
  tokens Firebase/Vercel. GitHub sigue proveyendo el token técnico de checkout.
- Sólo `npm ci --prefix tests/security-{tools,rules,frontend} --ignore-scripts
  --no-audit --no-fund`. No se instalan dependencias raíz/API/functions; no se
  ejecutan lifecycle scripts, builds, empaquetado ni comandos de publicación.
- CLI **firebase-tools 15.15.0** fijada con lock propio en `tests/security-tools`.
  Su `.bin` entra al PATH antes de los gates, sin global latest ni npx remoto.
  El harness existente verifica exactamente la versión y no necesitó cambios.
- En runner limpio se descarga el runtime oficial Firestore **1.20.4** mediante
  `setup:emulators:firestore` (sólo descarga, no build). El harness exige su JAR
  cacheado. Si CLI/runtime/puertos faltan, falla; no hay fallback a otra versión.
- La instalación necesita npm oficial; CI también necesita Actions/setup runtimes
  y la descarga oficial del emulador. Las pruebas conservan guard loopback,
  proyecto fijo `demo-ejstore-rules-stage1`, config
  `firebase.security-rules.json`, HOME temporal sin tokens/ADC y fixtures sintéticas.
  No se usa config Firebase productiva. Esto no es un sandbox de red del proceso
  Java ni una demostración de ausencia de exposición en producción.

## Gates y significado de verde

| Paso separado | Verificación esperada | Límite |
| --- | --- | --- |
| Candidate | 28 tests, SDK real contra emulador demo; candidato en memoria | No activa reglas ni valida Admin SDK |
| Handlers/registry | 14 tests, handlers reales y tabla exacta de 46 rutas | DB sintética |
| Frontend | 35 tests en 4 archivos, servicios/componentes reales con boundaries mock | No browser desplegado ni Auth real |
| Runtime HTTP | 15 tests, wrapper/Express real, CORS y no-store | Admin/Auth/DB sintéticos, no bundle de entrega |
| Readiness | Los dos dry-runs; fingerprint subset y manifiesto API de 48 archivos | Exit 0 es inspección completada, nunca GO release |

`manual-validation.mjs` propaga errores/timeout y exige conteos completos,
0 fail/cancelled/skipped/todo en TAP; en frontend valida JSON y estado passed de
cada caso. Ausencia de reporte, suite vacía o skips bloquean el gate. Los conteos
son intencionalmente explícitos: cambios legítimos de matriz requieren revisión
y actualización conjunta de wrapper/documentación, no bajar expectativas para
obtener verde. Un fallo detiene los pasos siguientes; skipped por dependencia
fallida NO constituye aprobación del conjunto. No hay `continue-on-error`.

**Baseline 18** es caracterización histórica que reproduce exposición, separado
del workflow seguro. No se ejecuta como gate ni se presenta verde como seguridad.
`diagnostic:denial` es opt-in con fallo esperado y tampoco se ejecuta aquí.
No hay actualización de hashes baseline para acomodar el resultado.

Sólo se usan logs de pruebas sintéticas, fingerprints y summary de GitHub;
no hay upload de dumps, logs crudos de base, dist, bundles ni artefactos ejecutables.
El summary final de éxito se escribe sólo si todos los pasos pasaron. Para auditar
la ejecución conservar el enlace/ID/attempt, SHA completo, workflow ref y los dos
manifiestos de los logs. No confundir esa evidencia con procedencia de una release.

## Repetición local

Con dependencias aisladas ya existentes, CLI 15.15.0 en PATH, JAR 1.20.4 cacheado,
Java compatible y puertos 8089/4409/4509/9159 libres, desde la raíz:

```sh
node tests/security-rules/manual-validation.mjs
```

El comando no instala ni descarga. También acepta un gate: `candidate`, `handlers`,
`frontend`, `runtime`, `events` o `readiness`. Para reproducir la matriz CI se requiere Node22
y Java21; la corrida local de esta unidad usó Node20.19.0/Java24.0.2 existentes,
sin instalar runtimes. No equivale a una corrida Node22/Linux.

Chequeo offline adicional con Python/PyYAML ya disponibles:

```sh
python3 tests/security-tools/check-workflow.py
```

Verifica YAML preservando la clave literal `on`, eventos/permisos, comandos,
versiones/locks/rutas y sintaxis Bash. No ejecuta scripts de shell ni sustituye
al parser/validador de expresiones de GitHub o a actionlint.

## Adición local: gate selectivo de eventos

`node tests/security-rules/manual-validation.mjs events` exige los cinco contratos
de `notification-events.test.cjs`, con guard loopback y cero fail/skip/todo.
También está incluido en la ejecución sin argumentos y en el workflow manual.
Comprueba los tres exports/rutas Firestore, exclusión Wompi, deduplicación y espera
del transporte. El registro Firebase SDK es sintético: no valida dependencias
instaladas, discovery Firebase ni arranque de un artefacto. El empaquetado sigue
pendiente según [operator-artifacts.md](../../docs/operator-artifacts.md#5-eventos-firestore-paquete-separado-pendiente).
Esta adición local no es evidencia de una corrida nueva de GitHub.
El gate HTTP local exige ahora 23 casos: los 23 pasan y el conteo previo de 20
rechazaba incorrectamente la suite completa. El summary del workflow refleja
también los 215 casos frontend configurados por el bloque de auth anterior;
esa suite frontend no se repitió en esta unidad de eventos.

## Coexistencia con workflows anteriores

- `ci-cd.yml` previo: YAML inválido comprobado localmente; `e2e` está fuera de
  `jobs` y el parser falla en `deploy` (línea 67). Además contiene push/PR,
  builds y deploy de Hosting. Se preserva byte a byte. Arreglar sólo indentación
  sería peligroso: podría devolver actividad al pipeline automático anterior.
- `ci.yml` y `cd.yml` previos eran untracked al iniciar. Se preservan byte a byte;
  CI declara push/PR/build y CD manual declara build/deploy/secrets. No son parte
  de esta validación ni una vía aprobada para entregar el cambio.
- El nuevo workflow es un documento independiente y no referencia esos jobs ni
  sus resultados. El chequeo offline valida su propio YAML; no vuelve válido el
  workflow viejo. No se consultó GitHub ni se verificó ingestión/dispatch remoto:
  no se promete que el botón ya exista o que todo Actions del repo esté sano.
  Un error del workflow viejo sigue pendiente y debe revisarse por su archivo/run,
  sin arreglarlo automáticamente para hacer desaparecer checks rojos.
- Antes de **cualquier futuro push**, revisar por separado la cuarentena y alcance
  de los workflows anteriores con autorización explícita. Este workflow manual
  no neutraliza otros triggers, integraciones Git/Vercel o hooks existentes.
  No cambiar aquí reglas de branches, Actions, environments ni configuración remota.

## Pasos GitHub UI — sólo después de publicación explícitamente autorizada

1. En una etapa posterior autorizada, revisar y versionar el conjunto aprobado:
   workflow, wrapper, paquetes/locks, suites, config demo y sources referenciados.
   El árbol sucio actual no es una versión remota disponible. Asegurar primero
   que esa publicación respete la restricción de no build y la coexistencia anterior.
2. El archivo con `workflow_dispatch` debe existir en la **default branch** para
   habilitar dispatch. No se habilitó ni se modificó la configuración de Actions.
3. GitHub → repositorio → **Actions** → **Manual security and compatibility
   (no release)** → **Run workflow**. Seleccionar deliberadamente la branch/ref
   aprobada que incluya workflow y todas sus dependencias. No elegir CI/CD ni CD.
4. Tras iniciar manualmente, abrir la corrida y verificar `GITHUB_SHA`/checkout,
   workflow ref, run ID/attempt y versiones. Una branch se puede mover: registrar
   el SHA completo efectivo, no asumir que el nombre identifica los bytes.
5. Exigir los cinco gates completos, sin cancelación/fallo/skip de pruebas, revisar
   los manifiestos y el summary **NO-GO release**. Un run verde de otro SHA no
   aprueba este árbol. Si GitHub rechaza el archivo o no ofrece dispatch, detener
   el procedimiento y diagnosticar; no habilitar workflows ajenos como fallback.

Estos pasos no fueron ejecutados ni autorizan commit/push/dispatch ahora.

## Entrega separada: condición de desbloqueo

No existe job de entrega ni `workflow_run` conectado. No hay build remoto
implícito como forma de obtener los artefactos que faltan.

1. Obtener prebuilt API y dist frontend **compatibles**, con productor autorizado,
   revisión de sources exactos, SHA/ref y digest de bytes, locks/dependencias y
   mapeo/tracing/rutas/runtime Node22 verificados (STAGE4). Ejecutar Node22 en CI
   sobre sources no prueba un bundle Node22.
2. Los artefactos locales viejos siguen bloqueados: API 18 JS/CJS iguales,
   17 diferentes y 9 ausentes; frontend sin los endpoints nuevos. No parchear ese
   bundle ni generar otro bajo la prohibición de build. En checkout limpio puede
   no existir ningún dist/output: dry-run puede pasar y mantener NO-GO igualmente.
3. Completar gates STAGE3: staging autorizado, todos los dominios/API bases,
   correspondencia de artefactos, históricos/legacy y retirada de clientes viejos.
   No derivar evidencia de datos reales de fixtures sintéticas.
4. Sólo una nueva autorización explícita permite preparar/ejecutar entrega API y
   frontend verificada. CONTRACT exige su aprobación y promoción aparte después
   de compatibilidad; nunca habilitarlo por este verde ni restaurar acceso público
   como rollback. Las reglas activas/exposición no se cambiaron aquí.

## Registro de verificación y cierre

- Cwd real verificado antes de leer sources: `/Users/esteban/ejstore-Multi-Tenant`.
  Se leyeron AGENTS global y STAGE2/3/4. Lecturas directas confirmaron ausencia de
  AGENTS en raíz y ancestros de los archivos tocados. El glob no encontró el
  registry, pero la lectura directa sí: `.atl/skill-registry.md` existe y sólo
  registra Go testing y creación de skills, ninguna aplicable a esta tarea de CI.
  No inferir ausencia sólo de glob. Sin SDD forzado ni subdelegación. Engram no
  disponible: este documento persiste decisiones, hallazgos y cierre.
- Wrapper completo local: **28 candidato +14 handlers +35 frontend +15 runtime**,
  todos pass, 0 skip/todo/cancelled; ambos dry-runs exit 0, 48 entradas API.
  Warning CLI de MOTD bloqueado por guard y PERMISSION_DENIED negativos esperados.
- Chequeo Python/PyYAML **6.0.3** PASS: YAML literal `on`, manual-only, permisos,
  instalaciones aisladas/locks oficiales, cinco gates y `bash -n` para cada run.
  `node --check` del wrapper PASS. Actionlint no está instalado; no se descargó.
- Estado/diff revisados al cierre: índice sin cambios; SHA256 del diff tracked
  global idéntico al inicio:
  `389e5081803785644620740d07ad6d2575e0f92f42e8bb04db554d16b873bda6`.
  Las modificaciones propias son archivos nuevos y patch puntual del README ya
  untracked. Hashes anteriores/finales de los workflows previos idénticos:
  `ci-cd.yml` `ccabd692ffe83fdf7e054866879a0128fd71318f8adde9d4fa5b009b471da93b`,
  `ci.yml` `29b98718595628d6962375696b515ba155982e80d4c356a7968b788dd25791d1`,
  `cd.yml` `b19f5519aefddd5d8087dcd963425957c816dc133212e4288f9b38a0a963bd58`.
  `firestore.rules`, `baseline.mjs` y `candidate.mjs` también conservaron sus hashes.
- Lock CLI generado únicamente con `npm install --package-lock-only --ignore-scripts
  --no-audit --no-fund --registry=https://registry.npmjs.org`; sin instalación CLI
  local. npm advirtió engine del paquete tooling Node22 frente a Node20 local.
  No se ignoró ese límite para afirmar ejecución Node22.
- Pendiente remoto: instalación limpia Linux/Node22/Java21 y dispatch real. No se
  ejecutaron builds, deploys, commit/push, fetch/pull, branch changes ni operaciones
  sobre producción/secrets/datos. No se actualizaron hashes de baseline ni reglas.
- Próximo paso: revisión local de estos archivos y de la coexistencia anterior;
  publicación/ejecución manual sólo en etapa autorizada. Entrega continúa NO-GO.
# Actualización local L44–L48 — 2026-11-30

`npm run validate:vercel` ahora ejecuta también `npm run lint` global sin tolerar
warnings. Última pasada completa exit0: API75/backend484/P080/frontend contractual221,
reglas17/31/14, handlers29/HTTP23/events5. Frontend raíz aparte53/501 y unitarias
backend13/149 PASS. `node tests/security-rules/run-backend.mjs --mail-auth` añade
diagnóstico aislado Auth/IMAP2/42, mismos controles demo/loopback/JSON sin skips.
No se combina con --balance/--recharges. Inventario551 y boundary51 PASS.
La deuda global182/32 descrita en la evidencia histórica de abajo está cerrada0/0;
release sigue NO-GO. Comandos portables, causa/emulator retry y límites vigentes:
`docs/delivery-closure.md` y apply-progress L44–L48. No builds ni publicación.
