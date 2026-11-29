# Contención Wompi corregida — cierre local

Inversión de locks reproducida: checkout leía request antes del lock y liquidación
recibo antes de beneficiario; trazas fallaban en recharge_locks/customers. El SDK
code 3 era el síntoma tras timeout, no cleanup temprano. Control SDK sin handlers:
orden inverso 5/10, lock primero 10/10. Handler original 8/10 checkout y 9/10
liquidación; regresión de checkout intercalado 4/10 antes del fix.

wompi.js/recharges.js ordenan las lecturas del lock y beneficiario primero. Hint
de beneficiario validado contra intent transaccional, no autoridad nueva. Test
rechaza hint ajeno sin crédito/ledger/consumo. Scheduler de tests con promesas y
commit real, sin sleeps/errores falsos/serialización. Sin retries nuevos ni tocar
SDK o timeouts. Instrumentación exploratoria fuera de selección; source congelado
en finance-investigation-sources.json junto a logs de todos los intentos.

Ventana final **100/100**, sin fallos/cancel/skip/todo: 20 checkout natural, 20
intercalado, 20 claves distintas, 20 webhook/manual, 20 webhook/reconciliación.
Crédito base y ledger/consumo únicos, estado/lock consistentes; cero transacciones
vivas al cerrar. **P0 78/78**, handlers 26, HTTP 19, workflow/readiness PASS.
Frontend 216/tipos 0/candidato 31: heredados, no repetidos; fuentes/harness de esos
gates intactos por hash respecto a 7955a737… (selección anterior preservada).
Node22/Java21, proyecto demo aislado en 8088/9098; sin provider/datos personales.

Evidencia nueva en el temporal habitual: finance-review/, finance-reviewed.patch,
finance-manifest.json y finance-patch-proof/, logs finance-*.log. Selección y árbol
unificado contrastados por archivo, no equivalentes; fuentes propias financieras
coinciden byte a byte. Sin Engram: registro aquí. Bloqueo local de intermitencia
resuelto; listo para revisión/integración siguiente, sin ejecutar CI remoto,
build/deploy/commit/push. Texto inferior: evidencia histórica supersedida.

# Seguimiento privacidad SPA / carreras — 2026-11-27

**Privacidad implementada; intermitencia financiera ABIERTA, no habilitar CI.**
Guarda previa al SDK en analyticsPrivacy.ts: latch de colección antes de History
(incluidos wrappers posteriores), popstate/hashchange/click, entrada y referrer.
gtag propio reconoce ID remoto antes de config; bloquea comandos/params sensibles.
no-referrer desde bootstrap. Tradeoff: sin tracking posterior a una capacidad
durante ese documento. Chrome 158, 4/4 escenarios con colector SIMULADO según
ga-disable; no se cargó GA remoto ni se afirma captura de tráfico del proveedor.

Checkout espera allSettled; teardown exige cero transacciones activas. Nueva
carrera webhook/reconciliación y checks atómicos de saldo base, ledger/consumo,
estado y lock antes de exigir éxito. Handlers financieros sin cambios. Reproduce
lock timeout → ID cerrado gRPC 3, que el SDK sólo reintenta si dice transaction
has expired. Contención última no aislada; cleanup temprano no explica allSettled.
Experimentos RPC/normalización/transporte fallidos fueron retirados, no seleccionados.
Stress inicial 19 pass/3 fail/1 cancel; diagnóstico 15/4/1; ventana final checkout
9/10 + webhook/manual 10/10, sin cancelaciones. P0 75/76 inicial, luego 76/76 con
checks atómicos y 76/76 con runner final. No demuestra estabilidad. Sin elevar
timeouts, relajar aserciones ni agregar retries financieros.

Esta selección: candidato 31, handlers 26, HTTP 19, frontend 216/216 (10 archivos,
sin skip/todo), tipos 0 errores/46 sources/206 imports; baseline histórico 20;
workflow/readiness PASS. Temporal original: links-followup-review/, patch y
manifest links-followup-reviewed.patch / links-followup-manifest.json; proof en
links-followup-patch-proof/. Logs links-followup-*.log registran todos los intentos.
Original b1702db… intacto. Fuentes/hashes del árbol unificado se contrastan por
archivo; no equivale a esta selección dual. Sin Engram: registro aquí. Pendiente
resolver contención y stress sin fallos antes de CI. Sin build/deploy/commit/push,
datos personales/demo/provider requests. Notas inferiores: evidencia anterior.

# Revisión aislada de enlaces públicos — 2026-11-27

Base: `d0644bc7a6e44b792d728b50e2cadfef5ff47e26`. Selección de sources
para revisión previa a GitHub. NO-GO publicación/CONTRACT.

## Selección y procedencia

Directorio de evidencia:
`/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/`.
Snapshot: `links-clean-review/`; patch completo, incluidos nuevos archivos:
`links-reviewed.patch`; manifiesto: `links-manifest.json`.
El manifiesto registra archivos, hunks, SHA256 y verificación de reconstrucción
aplicando el patch a otro export HEAD. No se usa el índice del usuario.

Se seleccionaron los cambios de seguridad de accounts, registry, middleware,
writers, resolver y consumidores. `MisClientes` conserva adminDb/adminUser y el
apiClient dual de HEAD. firebase.ts incluye sólo las guardas nuevas de privacidad;
no la migración Auth del working tree. El harness conserva los tres proyectos
frontend de HEAD y agrega consumidores/privacidad. SweetAlert2 11.26.25 y sus
tipos reales se agregaron al lock aislado; no se simulan tipos faltantes.
Baseline/config de emulador provienen de HEAD y apuntan a
`fixtures/audited-original.rules`, SHA256
`c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.
No se seleccionan firestore.rules, firebase.json, cambios financieros Wompi,
env, artefactos, dependencias de aplicación ni selecciones históricas A1.

## Defectos corregidos durante la revisión

- Desactivar visibilidad de un servicio no revoca una compra activa asignada.
  Tenant deshabilitado, servicio eliminado/cross-tenant, compra cancelada,
  reembolsada/expirada y reasignación siguen rechazados.
- Generación automática usa referencias devueltas por la transacción financiera,
  sin nuevas relecturas de tenant/catálogo después del débito. Single retorna su
  profileId; bulk persiste parent accountId y recibo assignmentId por perfil.
  El riesgo preexistente de escrituras post-commit no se rediseñó.
- El reseller redundante se compara con purchase.resellerId, no con customerId.
- VerCuenta ya recibía metadata + lastEmail sintético, sin credential. Se evita
  el crash de Object.keys(undefined) y se prueba la respuesta exitosa real.
  No se agrega extracción IMAP ni entrega pública de passwords/PIN.
- La página aplica no-referrer durante su montaje. Entradas directas por
  /r/:token y ?token= no inicializan Analytics; el wrapper también omite eventos
  en esas URLs. No se afirma haber probado el tracking automático de un SDK GA
  previamente inicializado durante navegación SPA: verificar configuración de
  enhanced measurement en staging antes de rollout con Analytics habilitado.

## Compatibilidad sintética / migración pendiente

| Cohorte | Resolución / acción previa al rollout |
| --- | --- |
| Nuevo single cuenta / perfil; bulk cuenta / perfiles con email compartido | Resoluble; links independientes por perfil, sin secretos copiados |
| Histórico single con purchase/account/profile autoritativos y expiry finito | Resoluble aun sin tenant/assignment redundantes; accountIndex ausente admite single 0 |
| Histórico con inline credential pero accountId=profileId/vacío | Rechazado; rebind sólo con padre/asignación demostrables |
| Bulk viejo sin parent accountId o assignmentId | Revisión manual; no inferir por email ni posición de credenciales deduplicadas |
| Expiry faltante/inválido, expirado, revocado o asignación ajena | 404 genérico; no renovar silenciosamente |

No se inventan referencias ni expiraciones. Una futura reparación debe operar
desde relaciones autoritativas, retirar campos credential/PIN duplicados y ser
idempotente. No se ejecutó migración ni inventario real: conteos desconocidos.
EXPAND/consumidores compatibles e históricos deben validarse antes de CONTRACT;
no activar primero las reglas cerradas.

## Validación local de la selección

Node 22.23.5 + Java 21.0.8. Cuatro paquetes de pruebas aislados instalados con
npm ci --ignore-scripts; fuentes sin symlinks hacia el working tree.

| Gate | Resultado |
| --- | --- |
| Candidato Firestore / SDK real, demo aislado 8089 | 31/31 |
| Handlers/registry/writers/resolver | 26/26 (incluye 12 links) |
| Express HTTP/runtime real; DB/Auth sintéticos | 19/19 |
| Frontend completo histórico + nuevos casos | 200/200; 0 skip/todo |
| TypeScript focalizado noEmit + imports locales | 0 diagnósticos; detalle en manifiesto |
| P0 + Wompi, Admin SDK y emuladores 8088/9098 | 75/75 en repetición única; 0 skip |
| Baseline histórico | 20/20; reproduce leaks, NO demuestra seguridad |
| Workflow YAML/Bash/locks y readiness dry-runs | PASS; publicación sigue NO-GO |

Primera ejecución P0 previa al último ajuste del writer: 75/75. Tras ese ajuste:
74/75 por aserción fulfilled/rejected en carrera webhook/aprobación manual,
`wompi.test.cjs:273`; repetición única 75/75. Causa no demostrada; no se relajó la
prueba ni se cambió liquidación. Logs del fallo y repetición conservados.
El primer typecheck detectó SweetAlert2 ausente en el harness; se agregó la
dependencia real y se repitió el gate completo exitosamente.

## Preservación y cierre

Fingerprint inicial: 497 paths tracked/untracked, sin imprimir contenidos.
Cambios de esta revisión acotados a los nueve paths listados en el manifiesto;
resto verificado por hash. HEAD e índice vacío preservados; reglas/config activas
conservan sus bytes iniciales. La selección adapta Auth y harness sólo en copia
limpia; no representa la UI servida por el working tree unificado/HMR.
Sin commit, push, build, deploy, subagentes, provider requests ni datos reales.
Registry leído; sin skill pertinente forzada. Engram no disponible: decisiones,
bugs, evidencia y próximos pasos quedan aquí. Próximo paso: revisar el patch;
commit/push requieren nueva instrucción. Rollout requiere históricos/staging y
artefactos compatibles trazables por separado.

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

## Integración del cierre source compatible — 2026-11-29

Autorización explícita: integrar la selección aprobada, commit/push solamente a
feature/landing-page y CI manual. Base: 5d2009595032398303ed92de7c6842bdf210afc9,
igual a origin al comenzar. Engram no disponible; esta sección es el cierre fuente.

Selección recuperada de compat-source-unit: 24 archivos, 60 hunks, +600/-190,
cinco archivos nuevos. Su patch coincide byte por byte con la evidencia aprobada:
SHA256 07ece3bcabb940bf887eaf2c928131ba8dcf209ddc5ae93dfdd85d86ffece3ec.
Se aplica exclusivamente al índice; los archivos locales compartidos mantienen
sus bytes, incluida la migración Auth unificada ajena. La fuente integrada conserva
el modelo dual de HEAD. No se selecciona el árbol dirty completo.

Cierre funcional: adapters HTTP con sesión panel/customer correcta; entrada pública
anterior a tenant/Auth en /?token=, /r/:token y /cuenta/:token; autoridad del resolver
por asignación vigente y tenant server-side; credencial/PIN allowlisted del perfil
asignado sin SMTP, perfiles hermanos ni payload legacy; creación transaccional;
respuesta honesta sin emails/códigos inventados. Entry selectivo gen1 de tres eventos
con deduplicación compartida, exclusión Wompi del flujo QR y espera de transportes.
El SDK firebase-functions pertenece al paquete Functions existente: no se agrega
como dependencia raíz ni se monta el entry de eventos en Express.

Además de esos 24 archivos, se ajustan cinco archivos existentes imprescindibles:
workflow manual, runner de conteos, manifiesto congelado y sus dos validadores/tests;
esta nota es el archivo número30. No se incluyen herramientas de inventario/cleanup
ni su workflow dirty. El manifiesto reconstruye los 24 paths explícitos desde5d20095,
incluye los tres inputs frontend nuevos y hashea también entry/tests de eventos.
No hay exclusiones genéricas nuevas ni hashes autorreferenciales.

Snapshot fresco: archive HEAD + patch aprobado, instalaciones aisladas por lock con
--ignore-scripts. Verificados Node22.23.5/Java21: preflight7, cold start real52 handlers,
candidate31, handlers29, HTTP23, eventos5, P078, frontend238 (216 previos +22),
TypeScript noEmit/App e imports sin diagnósticos. Reglas candidate y P0 en emuladores
demo aislados, cerrados al finalizar. Gate congelado mantiene releaseReady=false y
contractReady=false; el fallo final de release es esperado y debe ser comprobado.

Vercel antes: rootDirectory=null, Node22.x, gitProviderOptions.createDeployments
disabled, exclusión nativa feature=false e Ignored Build Step preview verificados;
18 IDs de deployments, alias productivo en dpl_GWKcp2qDRvAN5yKPY9iNqoLAazWc,
/api/health200. main remoto69c4ecd41c1830f5942fd0e75c032ea2cce89428.
La evidencia posterior de SHA/CI y preservación se agrega localmente al concluir.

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
