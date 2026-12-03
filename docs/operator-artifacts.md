# HISTÓRICA — receta de artefactos ca87f97 (NO EJECUTAR como receta vigente)

Esta receta y sus comandos se conservan como evidencia congelada; sus SHA, run,
manifiestos y supuestos Firebase NO describen la entrega actual. En particular,
`firebase.json` actual no declara Functions. Ningún PASS de reconstrucción acredita
los artefactos presentes ni la fuente actual. No reemplazar hashes para simularlo.

La referencia vigente de entrega Vercel es [delivery-closure.md](delivery-closure.md):
gate fuente `npm run validate:vercel`, límites de artefactos/E2E/preflight y orden
API → SPA → rules con autorización de publicación separada. Generar una receta de
artefactos del nuevo ref sigue pendiente de revisión; aquí no se ejecuta build/deploy.

**Receta para un OPERADOR externo. No ejecutada por el asistente.** Generación y
publicación son etapas separadas. Estado actual: API/frontend sin artefactos
acreditados; release/CONTRACT NO-GO. Esta receta local todavía no tiene commit ni
CI propios. El CI de source no certifica esta receta ni un futuro build.

## 1. Entradas y aislamiento

Usar un host descartable Linux x64, Node 22, npm y Vercel CLI de versiones
aprobadas y registradas. La documentación oficial advierte que dependencias
nativas compiladas en macOS pueden no servir en Vercel. No ejecutar desde el
árbol de trabajo del usuario ni copiar su `dist`, `.vercel`, `.env` o node_modules.

Entradas obligatorias: `source_sha` completo (40 hex), `ci_evidence_run_id` del
CI SUCCESS de ESE SHA y `recipe_sha` completo del futuro commit revisado que
contenga este documento. No reemplazar source por HEAD de una rama móvil. No
usar el SHA de source como SHA de la receta si ésta aún no existía allí.
La revisión/integración futura de la receta es externa a esta sesión; no implica
push a main. Si falta un recipe_sha revisado, detener la generación trazable.

Los bloques siguientes son pasos manuales consecutivos, en una misma sesión
Bash del operador, con las variables exportadas. Ninguno fue ejecutado aquí.

```bash
set -euo pipefail
umask 077
export REPOSITORY=Est3banj/ejstore-Multi-Tenant
export source_sha=ca87f97ed8b3047374f929b103c565f4d24803e2
export ci_evidence_run_id=46211804904
export recipe_sha=REEMPLAZAR_POR_COMMIT_REVISADO_DE_ESTA_RECETA
[[ "$source_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$recipe_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$ci_evidence_run_id" =~ ^[0-9]+$ ]]
test "$(node -p 'process.versions.node.split(".")[0]')" = 22
export WORK="$(mktemp -d)"
export SOURCE="$WORK/source" FRONTEND="$WORK/frontend" EVIDENCE="$WORK/evidence"
mkdir "$EVIDENCE"
gh api "repos/$REPOSITORY/actions/runs/$ci_evidence_run_id" \
  --jq '{id,head_sha,status,conclusion,event,path,html_url,run_attempt,head_repository:.head_repository.full_name}' \
  > "$EVIDENCE/source-ci.json"
node - <<'NODE'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const r = JSON.parse(fs.readFileSync(`${process.env.EVIDENCE}/source-ci.json`));
assert.equal(String(r.id), process.env.ci_evidence_run_id);
assert.equal(r.head_sha, process.env.source_sha);
assert.equal(r.head_repository, process.env.REPOSITORY);
assert.equal(r.status, 'completed'); assert.equal(r.conclusion, 'success');
assert.equal(r.event, 'workflow_dispatch');
assert.equal(r.path, '.github/workflows/security-compatibility.yml');
NODE
git clone --no-checkout "https://github.com/$REPOSITORY.git" "$SOURCE"
git -C "$SOURCE" checkout --detach "$source_sha"
test "$(git -C "$SOURCE" rev-parse HEAD)" = "$source_sha"
test -z "$(git -C "$SOURCE" status --porcelain)"
git -C "$SOURCE" fetch origin "$recipe_sha"
git -C "$SOURCE" show "$recipe_sha:docs/operator-artifacts.md" > "$EVIDENCE/recipe.md"
git clone --no-local --no-checkout "$SOURCE" "$FRONTEND"
git -C "$FRONTEND" checkout --detach "$source_sha"
```

Revisar el documento exportado y usar precisamente esa versión. Revisar también
la definición del workflow y los jobs/logs del run indicado: SUCCESS debe
corresponder a los gates completos, sin skips ni sustituciones. Para el par
ca87f97 / 46211804904, la evidencia histórica está en STAGE4: frontend 238,
handlers 29, HTTP 23, eventos 5, P0 78, candidato 31, cold start 52 handlers,
validador 14 y TypeScript 387 imports. No inferir esos resultados para otro SHA.

## 2. Reusar los gates existentes sobre el snapshot

No usar `release-candidate.json` dirty. El siguiente bloque usa el manifiesto y
tooling versionados en source. `api-source-preflight` requiere cwd del repositorio.

```bash
(
  cd "$SOURCE"
  node tests/security-rules/api-source-preflight.cjs --ref "$source_sha" --root-directory . \
    > "$EVIDENCE/api-source.json"
  node tests/security-rules/release-readiness.cjs --emit-manifest \
    > "$EVIDENCE/source-manifest.json"
  node tests/security-rules/api-boot.cjs --ref "$source_sha" \
    > "$EVIDENCE/source-coldstart.json"
)
```

Estos gates no son el bundler ni el arranque del paquete final. Readiness debe
mantener `releaseReady=false`; no editar sus flags para aceptar los archivos que
se produzcan. El CI completo existente sigue siendo la evidencia de compatibilidad.

## 3. Frontend Vite: sólo configuración pública aprobada

El operador obtiene de la configuración pública aprobada los seis
`VITE_FIREBASE_*` obligatorios listados abajo y `VITE_API_URL` explícito del API
autorizado. El nombre real es **VITE_API_URL**, no VITE_API_BASE_URL. Debe resolver
las rutas `/api/<handler>` según el cliente de source; no apuntar a un Hosting que
devuelve index.html para `/api`. Verificar projectId/appId/authDomain como conjunto.
`VITE_FIREBASE_MEASUREMENT_ID` es opcional; decidirlo explícitamente conforme a la
política de Analytics existente, sin inventar un ID ni habilitar colección por azar.

Definir estas variables públicas en la sesión del operador antes del bloque.
Nunca usar credenciales Admin, Wompi/SMTP, tokens Vercel o valores de servidor como
variables VITE. No guardar valores privados en GitHub Secrets para esta receta.
Vite carga archivos `.env` desde cwd: los clones deben seguir sin esos archivos.

```bash
: "${VITE_FIREBASE_API_KEY:?}" "${VITE_FIREBASE_AUTH_DOMAIN:?}"
: "${VITE_FIREBASE_PROJECT_ID:?}" "${VITE_FIREBASE_STORAGE_BUCKET:?}"
: "${VITE_FIREBASE_MESSAGING_SENDER_ID:?}" "${VITE_FIREBASE_APP_ID:?}" "${VITE_API_URL:?}"
mkdir "$WORK/frontend-home"
env -i PATH="$PATH" HOME="$WORK/frontend-home" CI=true \
  npm --prefix "$FRONTEND" ci --ignore-scripts --no-audit --no-fund
env -i PATH="$PATH" HOME="$WORK/frontend-home" CI=true \
  VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  VITE_FIREBASE_MEASUREMENT_ID="${VITE_FIREBASE_MEASUREMENT_ID:-}" \
  VITE_API_URL="$VITE_API_URL" \
  npm --prefix "$FRONTEND" run build > "$WORK/frontend-build.log" 2>&1
test -f "$FRONTEND/dist/index.html"
test "$(git -C "$FRONTEND" rev-parse HEAD)" = "$source_sha"
git -C "$FRONTEND" diff --exit-code "$source_sha" --
tar -czf "$EVIDENCE/frontend-dist.tar.gz" -C "$FRONTEND" dist
```

Registrar las versiones reales de Node/npm y un SHA256 del JSON canónico con
los valores públicos usados (no un hash de credenciales privadas). Guardar ese
JSON público con la evidencia del operador para permitir revisión del entorno.
Si falla install/build, no producir un manifiesto de éxito ni usar un dist anterior.

## 4. API Node: Build Output API real, condicionado al entorno del operador

`vercel.json` de source declara `api.cjs` con `@vercel/node`; esto NO construye la
SPA. La API requiere raíz completa: lock/package raíz, límites CommonJS de api y
functions, paquete local dataconnect y cierre de módulos. No basta tar de api/ ni
copiar JS nuevo a `.vercel/output` viejo. Los tres eventos Firestore tampoco se
convierten en eventos desplegados por empaquetar el Express API.

**Precondición de este bloque:** operador con CLI aprobado y sesión Vercel ya
autenticada, más `.vercel/project.json` de metadata/settings del proyecto correcto
`ejstore-api`, obtenido por un canal aprobado. Revisar rootDirectory=null, Node22,
settings de build y sus comandos antes de usarlos. Un JSON sólo con orgId/projectId
NO acredita que estén disponibles los settings requeridos. No fabricar metadata.
No copiar todo `.vercel`, caches/output ni ficheros de entorno del árbol dirty.
Registrar hash y fecha UTC de la metadata aprobada, sin publicar la respuesta cruda.

La documentación recomienda `vercel pull` para preparar settings **y variables**;
esta receta no lo automatiza ni incluye env pull/decrypt. Si el CLI necesita pull,
link, crear proyecto, settings adicionales o credenciales de build no disponibles,
DETENER este bloque y registrar API_ARTIFACT_MISSING. No resolverlo con `--yes`,
una clave pegada, un nuevo secret ni una credencial Preview. Con sólo configuración
pública esta vía no garantiza producir la API.

`APPROVED_VERCEL_PROJECT_JSON` es una ruta absoluta al fichero aprobado anterior.
Ejecutar en sesión de build sin variables privadas de aplicación y sin emuladores;
la sesión CLI es sólo para herramientas. No inyectar FIREBASE_SERVICE_ACCOUNT.
La importación/traza de source no acredita permisos de producción. Si el builder
necesita esa credencial, registrar bloqueo y terminar; no hacer fallback.

```bash
: "${APPROVED_VERCEL_PROJECT_JSON:?}"
test ! -e "$SOURCE/.vercel"
mkdir "$SOURCE/.vercel"
cp "$APPROVED_VERCEL_PROJECT_JSON" "$SOURCE/.vercel/project.json"
vercel --version > "$EVIDENCE/vercel-version.txt" 2>&1
vercel --cwd "$SOURCE" build --prod --standalone > "$WORK/api-build.log" 2>&1
test -f "$SOURCE/.vercel/output/config.json"
test "$(git -C "$SOURCE" rev-parse HEAD)" = "$source_sha"
git -C "$SOURCE" diff --exit-code "$source_sha" --
```

Ante prompts de setup/pull/link, cancelar. El operador debe confirmar que el
comando terminó con éxito y revisar el output antes de empaquetarlo: config
Build Output API v3, rutas API correctas, función Node `nodejs22.x`, entrypoint,
límites CommonJS y dependencias completas incluidas por `--standalone`. Contrastar
el cierre de módulos con `api-source.json`, en particular publicLinks y helpers de
notificaciones; si el builder transforma/bundlea fuentes, conservar evidencia de
esa transformación, no exigir falsamente bytes idénticos de los JS originales.
No incluir claves, archivos `.env`, configuración privada ni logs crudos en el tar.

Registrar versión **resuelta** de `@vercel/node` desde la evidencia del builder;
source usa `@vercel/node` sin versión fija: el lock raíz no fija ese builder.
Conservar privadamente log/metadatos necesarios para revisar dependencias y
resolución, y compartir únicamente evidencia sanitizada. No declarar build
reproducible hermético por tener sólo el hash del lock de aplicación.

Sólo después de esta revisión del output:

```bash
tar -czf "$EVIDENCE/api-build-output.tar.gz" -C "$SOURCE" .vercel/output
```

El paquete conserva `.vercel/output`, no credenciales/settings del proyecto.
Esto es un **prebuilt candidato**, todavía sin certificar cold start del output,
identidad/entorno/IAM target ni comportamiento en la plataforma. El cold start
de source del paso 2 no cierra esos gates. Un source.tar de transporte no sustituye
este paquete ni cierra API_ARTIFACT_PROVENANCE_MISSING.

## 5. Eventos Firestore: receta aislada preparada, entrega pendiente

El source tiene dos superficies distintas: `api/src/registry.js` importa handlers
HTTP por archivo; `functions/notificationEvents.js` registra exclusivamente
`onNewRecharge`, `onTicketCreated` y `onTicketUpdated` en Firebase gen1. Los
handlers HTTP homónimos no registran triggers. `onUsuarioCreado` HTTP tampoco
sustituye el trigger Auth remoto `onUserCreated`, que el plan conserva.

La eliminación local de `functions/index.js` está prevista por T4.5 de la
migración Vercel. Restaurar su agregador histórico exportaría handlers puros, no
restauraría CloudFunctions. El `firebase.json` local todavía apunta a `functions/`
y su `package.json` a `index.js`: esa configuración NO es un paquete Firebase
utilizable ni queda inerte sólo porque no exista su entry. Los scripts locales
de desarrollo arrancan únicamente Auth/Firestore y la API se inicia aparte.

Además, el manifiesto/lock **locales** retiraron `firebase-functions`, requerido
por `notificationEvents.js` mediante `firebase-functions/v1`. El manifiesto de
source ca87f97 sí declara ese SDK, pero su `main` sigue siendo el agregador, no el
entry selectivo. Ninguna variante certifica por sí sola un entregable de eventos.

La preparación local está en `events/README.md`: descriptor Node22 con main
`functions/notificationEvents.js`, lock propio y plantilla de selección aislada.
El inspector `tests/security-rules/events-source.cjs` emite el cierre de15 módulos
y los cuatro mapeos explícitos, con hashes y comparación contra ca87f97. El runner
`events-boot.cjs` instala ese lock sin lifecycle scripts en una fixture y verifica
metadata de los tres exports con SDK **real**, sin red durante el arranque. Los
cinco contratos sintéticos de callbacks siguen siendo evidencia separada.

La receta nueva todavía es working-tree-uncommitted: no atribuirle el CI histórico
ni un recipe_sha inventado. La fixture no es un entregable. No cambiar main global
ni ejecutar Firebase discovery/deploy desde este árbol como atajo. Registrar
`EVENTS_ARTIFACT_MISSING` hasta recibir entrega con procedencia, custodia y evidencia
del paquete exacto; el arranque local no valida IAM ni eventos/transportes remotos.
Generación de entrega y publicación selectiva requieren su etapa aprobada; no
habilitan freeze de los17 HTTPS ni actualización/borrado de Auth u otras Functions.

## 6. Entrega y procedencia

Entregar los dos tar y un manifiesto separado de `release-candidate.json`. Calcular
SHA256 de cada tar **final**, del documento de receta exportado, del workflow de
source (`git show "$source_sha:.github/workflows/security-compatibility.yml"`),
de la metadata aprobada y de cada lock versionado usado (raíz y cualquier lock
adicional realmente instalado). No usar mtime como procedencia. Incluir:

```json
{
  "schemaVersion": 1,
  "status": "OPERATOR_GENERATED_CANDIDATES_NOT_RUNTIME_CERTIFIED",
  "source_sha": "<40 hex verificado en ambos clones>",
  "ci_evidence_run_id": "<run de source-ci.json>",
  "ci_evidence_run_attempt": "<intento exacto revisado>",
  "recipe_sha": "<commit revisado que contiene esta receta>",
  "recipe_document_sha256": "<digest de evidence/recipe.md>",
  "source_validation_workflow_sha": "<source_sha; no hubo workflow de generación>",
  "source_validation_workflow_sha256": "<digest de la definición en source>",
  "generated_at_utc": "<ISO8601 UTC real>",
  "platform": "linux-x64",
  "tools": {"node": "<real>", "npm": "<real>", "vercel": "<real>", "vercel_node_builder": "<resuelta>"},
  "locks_sha256": {"package-lock.json": "<digest desde source>"},
  "public_frontend_config_sha256": "<digest del JSON público aprobado>",
  "api_project_metadata_sha256": "<digest; metadata no incluida>",
  "artifacts": {
    "frontend-dist.tar.gz": {"sha256": "<digest final>", "bytes": 0},
    "api-build-output.tar.gz": {"sha256": "<digest final>", "bytes": 0}
  },
  "runtime_target_identity_permissions": "NOT_VERIFIED",
  "packaged_api_coldstart": "NOT_VERIFIED",
  "firestore_events_packaging_cutover": "NOT_VERIFIED",
  "releaseReady": false,
  "contractReady": false
}
```

Es una plantilla, NO evidencia: reemplazar TODOS los placeholders y tamaños cero
por valores medidos. Si falta API, omitir su entrada, indicar API_ARTIFACT_MISSING
y entregar frontend como parcial; jamás declarar la pareja completa. Conservar
source-ci.json, source-manifest.json, api-source.json, source-coldstart.json y la
receta exportada junto al manifiesto. Identificar al operador y canal de custodia
de la entrega; un JSON autoafirmado y checksums solos no autentican al productor.

La revisión posterior del paquete y validación protegida del runtime con la MISMA
configuración production siguen pendientes. Registrar sólo resultados sanitizados
de proyecto/identidad/permisos, sin claves, tokens ni endpoint público permanente
que revele identidad IAM. Secret/Sensitive es write-only; nombres presentes no
prueban contenido ni autorización. No agregar una sonda con acceso público a DB.

## Workflow manual existente y referencias

Se elige operación externa: no se agrega workflow ni modo de generación remoto.
El workflow ya registrado `security-compatibility.yml` continúa sólo validando
source; no acepta hoy `generate_artifacts`/`source_sha`. No enviar inputs inventados.
No hace falta registrar nada en main, activar Git deploys ni añadir hooks.

Si se prepara en otra tarea un modo manual de generación en ESE workflow, debe
estar separado, default false, sin reducir los gates actuales, con checkout del
source_sha inmutable y manifest que distinga source de `github.workflow_sha`.
GitHub exige que el archivo esté registrado en default; `gh workflow run --ref`
selecciona la versión del archivo en esa rama/tag. Verificar allí la definición
real de inputs mediante `gh workflow view security-compatibility.yml --ref
feature/landing-page --yaml` antes de un eventual dispatch del operador. La UI
puede presentar la definición default: no asumir que muestra inputs nuevos.
No se incluye un dispatch ejecutable de generación que el workflow actual no tiene.

Fuentes oficiales consultadas para esta receta:
- [GitHub: ejecución manual y registro en default](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- [gh workflow run: --ref selecciona versión del workflow](https://cli.github.com/manual/gh_workflow_run)
- [Vercel build: output, --prod, --standalone y --yes auto-pull](https://vercel.com/docs/cli/build)
- [Vercel pull: cachea settings y variables](https://vercel.com/docs/cli/pull)
- [Build Output API y limitación de dependencias nativas](https://vercel.com/docs/build-output-api)
- [Secret/Sensitive write-only](https://vercel.com/docs/environment-variables/sensitive-environment-variables)
