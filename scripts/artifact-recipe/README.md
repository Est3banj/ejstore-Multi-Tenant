# Receta local API/SPA (candidatos, sin publicación)

Fuente mantenible de la receta revisada después del build `b203392`. No reemplaza
la evidencia histórica de `docs/operator-artifacts.md`, no despliega y no ejecuta
los productos `functions` ni `events`. La API se empaqueta con NFT + contrato público
Build Output API v3; **no es salida del builder `@vercel/node` ni `vercel build`**.

## Entradas y ejecución

Requiere Python 3.12+, Git, un ejecutable Node22 y `npm-cli.js` de una versión
aprobada. Se registran versiones REALES, sin inferir Linux desde flags. El directorio
padre de `--work` debe existir; el destino debe ser nuevo y externo al repositorio.
No toma `.env`, `node_modules`, dist, cache, HOME/npmrc ni credenciales del workspace.
`npm ci --ignore-scripts --no-audit --no-fund` usa un HOME/cache aislado; necesita
acceso al registry npm, sin lifecycle hooks ni `force`/`legacy-peer-deps`.

```sh
python3 scripts/artifact-recipe/build.py \
  --repo "$REPOSITORY" --source-sha "$SOURCE_SHA" --work "$NEW_SCRATCH" \
  --node "$APPROVED_NODE22" --npm-cli "$APPROVED_NPM_CLI_JS" --products api,spa
```

`--products api` permite revisar/reconstruir sólo la API manteniendo el tar SPA
anterior y su manifiesto original como evidencia independiente. No certifica
automáticamente la SPA con el hash de esta receta nueva. Source SHA debe tener40
hex y resolver a ese commit. Snapshot se exporta con `git archive`; omite únicamente
`.firebase/`. Las fuentes y todos sus manifest/locks se verifican byte a byte al
final. La API instala sólo el lock raíz: installs anidados de validación alterarían
la resolución del entry raíz. No copia todos los node_modules: incluye el cierre
NFT, los3 package.json delimitadores CJS/ESM y el entry byte-exacto.

El lock de tooling fija NFT1.10.0 con sus transitivas/integrity; su contenido JSON
es equivalente al lock del build inicial (formato compacto). El nombre del paquete
conserva `b203392` por esa procedencia, pero NO fija el source SHA del CLI. El lock
no se genera ni actualiza durante el build. El builder flotante de `vercel.json`
no queda fijado por este lock: es otra vía de construcción y requiere otra revisión.

## Configuración pública y procedencia

`public-build-config.json` tiene una allowlist exacta de8 nombres VITE públicos;
no se heredan variables VITE del operador. Firebase API key de cliente no es una
credencial Admin. Fuente: `.firebaserc`, `firebase.json`, consumidor `src/services/firebase.ts`
y metadata pública `https://ejstore-web.web.app/__/firebase/init.json`, observada
2026-11-30 en la sesión de build inicial. API origin: evidencia committed en
`openspec/changes/migracion-functions-vercel/apply-progress.md:2042` y
`tasks.md:466,487`, corroborada entonces con health público. Esto no acredita
propiedad, settings, source remoto, IAM ni permisos de producción. Revisar y registrar
cualquier cambio de config pública antes de reconstruir; nunca sustituir por secretos.

Cada corrida emite en scratch: fuente/tree/archive y hashes por archivo, source
manifest/locks, tooling lock hash, config pública hash, recipeSHA256, runtime real,
comandos/exit/logs, tar determinista normalizado y verificación de bytes serializados,
smoke API extraída y SHA256SUMS. `recipeSHA256` = SHA256 de JSON compacto UTF-8 del
array ordenado `[nombreRelativo, SHA256DelArchivo]` de los8 archivos de fuente
enumerados explícitamente en `RECIPE_FILES` (sin subdirectorios, caches o node_modules).
README y locks están incluidos. Un archivo regular adicional o un symlink detiene
la receta: no archivar automáticamente un `.env`, reporte o entrada no revisada.
Ejecutar sin `python -O`; las comprobaciones de integridad deben estar habilitadas.
`recipeGitCommit` queda **null** y `recipeVersioned=false`: no inventar un commit ni
atribuir esta receta al SHA de aplicación. Un operador posterior debe acreditar el
commit real de receta revisado, además del hash de bytes, antes de promoción.

## Contrato de ejecución y límites

`.vc-config.json`: Node22, `handler=api.cjs`, `launcherType=Nodejs`, helpers habilitados,
región iad1. `api.cjs` es un CJS explícito que exporta la app Express; importarlo desde
ESM da `namespace.default` callable. **No necesita un launcher propio** dentro de la
función según el contrato público y ejemplo oficial. La plataforma agrega su launcher;
el adaptador de desarrollo de `@vercel/node` no es ese launcher alojado.
La ruta `/api/(.*) -> /api` selecciona `api.func`; conserva `/api/...` original.
El cwd esperado de traza es la raíz de función; smoke corre también desde un cwd
ajeno para detectar dependencia accidental del árbol fuente.

Los warnings NFT permitidos son monitoring opcional, encoding opcional y parse de
LICENSE gRPC conservadas. NO se borran assets JSON/proto/WASM. Fallar ante warning
nuevo, escape de snapshot, mapas o binario `.node/.so/.dylib`; un grafo sin esos binarios
es evidencia estática, no ejecución Linux. El scan de patrones no es una garantía
universal de ausencia de secretos. `spa-audit.py` revisa referencias, patrones y probes
HTTP loopback de bytes/fallback después del build; no ejecuta JavaScript ni acredita E2E.

**Requisito runtime pendiente de preflight:** `VERCEL=1` sólo se expone cuando el
proyecto habilita acceso a variables de sistema. Confirmar ese setting; no declararlo
observado por haberlo inyectado en smoke. El smoke omite `SKIP_GCP_MONITORING` para
ejercitar específicamente la rama VERCEL. El preflight original también pide
`SKIP_GCP_MONITORING=1`. Sin ambas, el grafo reducido carece de monitoring para las
llamadas diferidas a métricas; no se afirma que el import inicial falle.
La receta no modifica settings ni suplanta variables de plataforma.
Fuera de emuladores la aplicación exige FIREBASE_SERVICE_ACCOUNT; este build no la
carga. IAM, GOOGLE_CLOUD_PROJECT, orígenes, proveedores y contención remota no se
certifican con un perfil `demo-*`.

Smoke usa sólo loopback, credenciales ausentes, emuladores deliberadamente
inalcanzables y clientes SDK offline. Prueba12 contratos HTTP (incluye URLs con query,
HEAD, auth, CORS, no-store y JSON inválido), carga CJS vía import ESM, Firestore,
SecretManager fallback/gRPC y WASM. Con argumento4 opcional a `smoke.cjs` se prueba el
`dist/dev-server.mjs` publicado SDK verificado por el operador, sin modificarlo ni
incorporarlo al paquete. Se ejecuta como hijo IPC efímero, guard loopback precargado,
cwd raíz de función, sin Vercel CLI/link/pull ni servidor persistente.
No importa source para resolver dependencias runtime. No son E2E ni mediciones Vercel.
Las12 sondas usan Content-Length explícito cuando hay body. Una sonda adicional
registra por separado transferencia chunked, sin convertir su resultado en PASS
de compatibilidad: el dev-server puede reenviar Transfer-Encoding a undici y dar500.
Esa limitación del adaptador local no demuestra el comportamiento del proxy alojado.

## Gate de promoción

GO para solicitar commit selectivo requiere revisión de estos archivos y evidencia
exacta. Stage/commit/push tienen autorización propia. Release sigue NO-GO hasta:
receta versionada/custodia, Linux22 real y preflight Vercel, IAM/env/origins/automatismos
y cuarentena verificados, E2E dominio autorizado, política históricos/membresía,
cutover conjunto `fin2_` API → SPA → rules y rollback que conserve fail-closed.
Los eventos siguen como producto independiente. Ningún PASS local habilita deploy.

Referencias oficiales revisadas:
- https://vercel.com/docs/build-output-api/primitives (Node.js config)
- https://github.com/vercel/examples/tree/main/build-output-api/serverless-functions
- https://vercel.com/docs/environment-variables/system-environment-variables
- https://github.com/vercel/vercel/blob/main/packages/node/src/serverless-functions/serverless-handler.mts
- https://github.com/vercel/nft#readme
