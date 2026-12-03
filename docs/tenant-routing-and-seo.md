# Tiendas por ruta — unidad local

## Intermitencia de tenant — corrección LOCAL sobre c4089a2, 2026-12-03

Base: `c4089a2a5185b8b441e280941bda5602ae3fb377`. La SPA publicada previamente
es release `1796305193318000`, versión `0ce9d05ac7709f6b`, entry
`index-CDPR01eX.js`; custodia previa `spa-live-c4089a2/SESSION-SUMMARY.md` y
`spa-seo-new-build/SESSION-SUMMARY.md` en el scratch aprobado. Esta corrección
no está publicada y no recertifica los 309 probes/70 payload SHA históricos.

**Defectos demostrados por reproducción sintética antes/después:**

- `getTenantById` capturaba cualquier excepción SDK y devolvía `null`; el store
  y App la presentaban como «Tienda no encontrada». Ahora el error se propaga
  al estado recuperable existente, sin datos técnicos en pantalla. Un documento
  ausente sólo en caché tampoco confirma inexistencia; un tenant existente en
  caché sigue siendo utilizable. No se fuerza una segunda lectura de servidor.
- En `TenantUrlSync`, `desired === current === null` también ocurría mientras
  había una carga pendiente. Salir a `/` retornaba sin `clearTenant`, permitiendo
  que éxito/error tardío restaurara el tenant/error en la landing. Ahora invalida
  esa lectura usando la secuencia existente. Cambios A→B ya tenían guard de secuencia.
- Error de lectura: copy «No pudimos cargar la tienda» y botón `Reintentar`,
  una carga por acción, deduplicada mientras está pendiente. Ausente o explícitamente
  deshabilitada: conserva pantalla no encontrada, sin retry automático. Error,
  ausencia y deshabilitada quedan noindex/sin canonical; éxito restaura metadata.

El store SEO de producto es separado y no escribe tenant/loading/error. No se
encontró caché TTL/null persistente en este resolver. Las reglas fuente permiten
lectura pública de `tenants/{id}`; no dependen de inicialización Auth ni de isActive.
El reporte histórico `browser-live.json` confirma la pantalla no encontrada pero
`errors: []` no aporta código SDK/telemetría de red: **el disparador de aquel
episodio productivo sigue sin determinarse**. No se atribuye a caché, permisos,
StrictMode ni bytes viejos sin evidencia. No hubo nuevas solicitudes productivas.

Pruebas: RED inicial 8 fallos (5 servicio/3 integración); RED adicional carrera
2/2 fallos. GREEN final **103/103 en 7 archivos**, incluyendo valid/absent/disabled,
unavailable/permission-denied/deadline/cancelled, cache miss offline, recuperación
manual, fallo persistente sin loop, respuestas tardías, landing/back-forward,
deduplicación y replay de efectos StrictMode. Rutas legacy/nuevas, login y SEO
de producto quedan cubiertos en los tests existentes. No pagos reales ni nuevas
corridas financieras. `npm run typecheck`, `npm run lint`, boundary51 y diff-check PASS.

Comando focalizado: `npm run test:run -- src/services/tenant.test.ts
src/test/tenantRouting.test.tsx src/utils/storePaths.test.ts
src/test/routeOrdering.test.tsx src/test/pageViewTracking.test.tsx
src/test/ProductionErrorCopy.test.tsx src/test/ProductionContactCopy.test.tsx`.
Chromium aislado sobre Vite development y SDK sintético: PASS a390/1280px,
error noindex/sin canonical, recuperación por Enter con1→2 lecturas, sin overflow
y respuesta tardía descartada en landing. Servicio/store/router/metadata reales;
0 solicitudes externas transmitidas. No es aceptación de artefacto productivo.
Evidencia: `tenant-followup-{red,race-red,final-tests}.log`,
`tenant-followup-browser.{mjs,json}` y capturas en scratch aprobado.

Selección explícita: `delivery-selection-review.json#tenantLoadFollowup`,11 archivos
existentes incluyendo cierre/Wompi/review/inventario; sin nuevas fuentes. El gate
de inventario detectó además una omisión anterior: Product.jsx de c4089a2 no estaba
registrado en additionalReviewedPaths; se revisa ese delta y registra exclusivamente
ese path previo, sin editar Product ni cambiar ancla/checker/exclusiones. Inventario
2093 y su prueba negativa PASS. Comparación final: sólo los11 paths seleccionados
cambian;2089/2100 slots preservados, incluidos marketing1498/cache/events/excluidos,
HEAD e índice byte-exactos.
No stage/commit/push/build/deploy. Engram/Task no disponibles; continuidad en estos
documentos y `tenant-followup-SESSION-SUMMARY.md` fuera del repo.

## Corrección local posterior a d5266e6 — SEO de error de producto

Base preservada: `d5266e6d23ac615f9234b84355400538a3056d93`. Delta de
**5 archivos existentes**: este documento, `src/components/PublicMetadata.tsx`,
`src/pages/Product.jsx`, `src/store/tenantStore.ts` y
`src/test/tenantRouting.test.tsx`. No hay paths nuevos que registrar en inventario;
la selección/ancla histórica inferior no se reemplaza con esta corrección.

Causa: el dueño del head sólo conocía tenant/ruta y anunciaba como indexable
un producto cuyo SDK había fallado o devuelto ausencia. Product también confundía
fallo de carga con inexistencia. Ahora comunica exclusivamente estado público
loading/ready/missing/error mediante un store efímero separado del estado de tenant,
en el módulo existente: identidad de navegación + pathname + tenant y token de
solicitud. Cleanup y respuestas tardías sólo afectan a su propio token.
`PublicMetadata` sigue siendo el único escritor SEO. Sólo un producto confirmado
publica canonical/index; existencia desconocida, ausencia y error quedan
`noindex, follow`, sin canonical ni título que afirme un servicio válido.
El servicio válido conserva título/description neutrales previos. El error de
carga muestra copy recuperable sin mensaje técnico; ausencia conserva su copy.
No se añaden datos del SDK, cliente, credenciales o pagos al head/store SEO.

Regresiones en el test existente montan App/las rutas reales y Product, con
Firestore SDK falso (sin inyectar estado SEO): timeout, ausencia, ownership de
otro tenant, error A→B pendiente→B válido, rutas privadas, cambio de tienda,
landing, respuesta vieja, desmontaje y revisita al mismo URL. Se asertan los nodos
DOM robots/canonical, unicidad y restauración. RED antes del patch: 4 fallos/1 PASS
en los primeros 5 casos (index/canonical incorrectos y copy de timeout); GREEN:
6 regresiones nuevas, 75 tests focalizados PASS y suite completa 587/58 PASS.
`npm run typecheck`, `npm run lint` y `git diff --check`: PASS.

Comandos focalizados: `npm run test:run -- src/test/tenantRouting.test.tsx
src/utils/storePaths.test.ts src/test/ProductTerms.test.tsx
src/test/StockAvailability.test.tsx src/test/DiamondPurchaseFlow.test.tsx`.
RED aislado: `npm run test:run -- src/test/tenantRouting.test.tsx -t 'Product fetch controls'`.
Suite completa: `npm run test:run`.

Chromium local sobre Vite **development**, con fixtures públicos sintéticos y
todas las solicitudes externas interceptadas: PASS en carga/error SDK sin
canonical/noindex, recuperación de catálogo y landing, y login noindex.
Evidencia fuera del repo: `/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/seo-service-dev-result.json`
(runner hermano `seo-service-dev.mjs`). No es validación de bytes de producción.
El artefacto anterior SHA256
`1de2e98477303caa4ee2f319eb34f8735a83e92e0b9436658ac44444b0ebbe7d`
conserva `BUILD_COMPLETE_SEO_ACCEPTANCE_FAILED`: no contiene este delta y no es
promovible por este PASS. Se requiere versionar y autorizar un nuevo build para
validar un artefacto corregido; deploy requiere autorización separada.
La SPA sigue sin status HTTP 404 real ni redirect HTTP 301.
GO técnico para revisión de commit selectivo; no staging/commit/push/build/deploy
en esta corrección. Engram no disponible: este bloque registra el cierre local.

## Cierre de integración — 2026-12-02

La unidad routing30 se integra con Wompi21 y copy20 en **60 archivos completos**
(49 modify/11 add), autoridad `delivery-selection-review.json:integrationClosure`.
GO técnico para solicitar commit local selectivo; no autorización Git ni release.
El bloque de resultados siguiente conserva la evidencia anterior al cierre.

Corregido canonical de raíz con tenant por subdominio: antes del replace de cliente,
no publica canonical apex ni index de landing (tres regresiones loading/missing/resolved).
Contrato Product/PurchaseResult ahora monta las rutas de tienda reales en su fixture;
conserva credenciales/saldo/token exactos, sin bajar conteos ni tocar cálculo financiero.
Gate integral FINAL PASS: backend588/API75/P096/contratos240/frontend581 en58 archivos,
lint global/seleccionado40, tipos, inventory2093/negativos/boundary51/YAML y suites
de reglas/HTTP/events/histórico PASS. Snapshot HEAD+60 sin material independiente:
lint/tipos/inventario/boundary/frontend581 PASS. Detalles y hashes de logs en closure.

1.498 rutas marketing preservadas/excluidas explícitamente por grupo: video editable,
captura aislada, outputs/evidencia y editorial/tooling. React default import sin uso
retirado solamente de `brag-output-v2/capture/main.jsx`, todavía excluido de commit.
No ignores ESLint nuevos ni cambio del checker/ancla. Unknown src continúa bloqueado
en check y regeneración, probado en snapshot. Imports AST184 archivos/661 referencias,
sin dependencia de marketing ni cambio requerido fuera de60.

Las rutas nuevas y SEO son LOCALES. API hotfix ya publicado según el usuario, sin
recertificación remota de esta sesión; copy20 conserva su custodia histórica. No se
construyó ni publicó esta integración. Release NO-GO hasta autorización y evidencia
de artefactos/entorno/E2E correspondiente; no se promete indexación por estos cambios.

Base de esta unidad: `220a854`. Diseño aprobado: landing en `/`, tienda en
`/tienda/{id}` (ID real, no lookup por el campo subdomain), con las subrutas
`servicio/:id`, `compra-exitosa/:purchaseId`, `mis-servicios`, `historial-recargas`.
No se implementan suscripciones ni onboarding.

## Diseño mínimo y límites de seguridad

- Precedencia: ruta de tienda válida > `v` > `tenant` > subdominio existente.
  Un prefijo `/tienda` malformado no permite fallback a otra tienda. Slug ASCII
  alfanumérico con guiones/underscore, máximo 128; decodificación única, sin `/`,
  puntos, controles ni doble encoding. Se verifica existencia por ID existente.
- La raíz sin contexto URL es landing con cualquier rol. El fallback de sesión
  queda limitado a paneles y login; no decide la tienda pública de la raíz.
- Redirect legacy sólo en rutas storefront conocidas: replace de cliente,
  conservando todos los parámetros ajenos al selector de tienda y el hash.
  `/admin`, `/r`, links públicos de cuenta y APIs mantienen su contrato.
- Helpers puros para paths/URLs; nunca destinos absolutos provenientes de query.
  El path sólo selecciona contexto público, no concede membresía ni autorización.
  Merchant, referencias, ownership, idempotencia y acreditación Wompi no cambian.
- Un único dueño del head: landing, tienda/producto y estados no indexables.
  Canonical sobre APP_ORIGIN ya conocido, nunca Host/query del visitante.
  Metadatos sólo usan nombre público y slug; no credenciales ni datos de cliente.
- Sitemap estático deliberado: landing y tienda pública conocida `ej`.
  No se consulta ni publica el inventario privado de tenants.

## Infraestructura y SEO pendiente

El redirect de React Router NO es HTTP 301. Hosting conserva el rewrite SPA.
Una futura redirección HTTP que interprete query requiere decisión explícita
de edge/router e infraestructura. No se agrega catchall API ni Functions.
El head es de cliente: HTML inicial compartido, sin SSR/prerender. Lista dinámica
del sitemap y prerender requieren otra unidad; no se afirma SEO técnico completo.
No hay cambios DNS, dominios, compras, migración Firebase ni publicación.

## Verificación y selección

Implementado en `storePaths.ts` (parser, validación, paths, legacy replace y retorno
de login), `tenantUrl.ts` (adaptador de todos los consumidores existentes),
`services/tenant.ts`, `tenantStore.ts` y `App.tsx`. El slug es el ID; el campo
subdomain no se reinterpretó ni se agregó otra consulta. `PublicMetadata.tsx`
controla title/description/canonical/robots, limpiando cambios entre tiendas.
Producto usa título neutral `Servicio | {nombre de tienda}`. Historial, login,
compras y errores son noindex; un tenant desconocido muestra NoTenantPage sin
conservar datos del tenant anterior. Esto no proporciona status HTTP 404.

### Auditoría de enlaces y contratos

- Header, DesktopNav, MobileNav, Footer: logo/inicio/anclas usan el adaptador;
  active state y scroll reconocen ahora la raíz de tienda.
- ServiceCard → `/tienda/{id}/servicio/{serviceId}`; Product → compra-exitosa,
  mis-servicios y vuelta al catálogo; PurchaseResult/UserMenu también usan el helper.
- Home/Roulette: filtros/anclas/`recarga=1` preservados. RechargeModal mantiene
  rutas independientes de panel reseller y emite rutas nuevas para cliente.
- Landing y Tenants admin: enlaces explícitos por ID, origin público conocido
  para abrir desde el panel admin. No se reescribieron URLs API ni links de cuenta.
- Register/Google toman contexto URL antes del store; OTP/perfil/modal permanecen
  en el contexto actual. `/tienda/{id}/login?returnTo=...` valida retorno interno
  a la MISMA tienda. Roles admin/reseller conservan sus destinos de panel.
- WompiReturn/Widget generan historial bajo tienda en el MISMO origin del
  checkout. `wompi_ref`, `id` y el resto del query sobreviven al replace legacy.
  El callback sólo aporta localizadores: se mantiene validación de ownership y
  confirmación server-side. Las suites de recuperación/checkout activo/fin2_
  existentes corrieron sin cambiar claves, referencias ni lógica financiera.

### Resultados locales

| Comando | Resultado |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run test:run` | PASS: 58 archivos, 578 tests, 0 fallos |
| `npm run test:run -- src/test/tenantRouting.test.tsx src/utils/storePaths.test.ts src/test/WompiReturn.test.tsx src/test/HomeCta.test.tsx` | PASS 181 antes de la última aserción de precedencia; cubierta también por full suite final |
| ESLint de los 25 TS/TSX de esta unidad, `--max-warnings 0` | PASS |
| `npm run lint` | FAIL ajeno: `brag-output-v2/capture/main.jsx:1:8`, `React` sin usar (`no-unused-vars`) |
| `node scripts/delivery-inventory.mjs --check` | FAIL: `Unreviewed source path: brag-output-v2/README.md` |
| `git diff --check` | PASS |

Comando exacto de lint afectado:

```sh
npm exec -- eslint src/App.tsx src/components/DesktopNav.tsx src/components/Header.tsx src/components/MobileNav.tsx src/components/PublicMetadata.tsx src/hooks/useAuth.ts src/layouts/MainLayout.tsx src/pages/LandingPage.tsx src/pages/admin/Login.tsx src/pages/admin/Tenants.tsx src/services/tenant.ts src/services/tenant.test.ts src/store/tenantStore.ts src/test/HomeCta.test.tsx src/test/TenantsCreateForm.test.tsx src/test/UserMenuLogout.test.tsx src/test/WompiReturn.test.tsx src/test/pageViewTracking.test.tsx src/test/tenantRouting.test.tsx src/test/useInactivityLogout.test.tsx src/utils/storePaths.ts src/utils/storePaths.test.ts src/utils/tenantUrl.ts src/utils/wompiReturn.ts src/utils/wompiWidget.ts --max-warnings 0
```

La full suite incluye `WompiReturn`, `WompiPayments`, `serverWrites`, marketplace,
routing, origin guards y auth. Los primeros fallos locales fueron expectativas
legacy de tests y un fixture con `..` que el navegador normalizaba antes del
parser: se corrigieron expectativas y se prueba el rechazo del path crudo.
No se usaron pagos reales, emuladores ni cambios server-auth. El detector UI
mecánico marcó gradientes preexistentes y material de video ajeno; no hubo
rediseño ni prueba visual autenticada. Warnings del runner sobre Vite/esbuild,
baseline-browser-mapping y APIs no implementadas por jsdom no son fallos de tests.

### Inventario exacto y preservación

`docs/delivery-selection-review.json#tenantRoutingFollowup` registra **30 paths**
de esta unidad (24 modificados, 6 nuevos), los seis nuevos explícitamente en
`additionalReviewedPaths`, base `220a854c012c7f902959ec6393c4f8a8a4663320` y
dependencias por referencia exacta a Wompi21 + overlay publicado20. La unión
deduplicada es **60 paths**: route30 + anteriores33 − 3 compartidos.
No es el inventario completo del repo ni autorización de staging/commit.

No se regeneró a ciegas `delivery-selection.json`: el checker actual rechaza
material de video no revisado y se conserva ese FAIL. Los PASS y hashes históricos
de documentos previos no certifican este árbol nuevo. No se debilitaron checkers,
goldens, conteos financieros ni el ancla original del inventario.

Una verificación local de manifiesto confirmó los 30 paths, 6 nuevos, unión60,
registro explícito y HEAD/índice. Los hashes de **29 archivos previos** (26 de
Wompi/copy/backend + 3 documentos) no editados por esta unidad coinciden con el
review anterior. Sólo `LandingPage.tsx` y el test
`WompiReturn.test.tsx` superponen cambios de rutas a source previamente dirty;
sus deltas anteriores se conservaron. HEAD sigue en `220a854`, índice vacío.
Excluidos, cache y events se preservaron sin comandos de modificación.

Siguiente unidad finita: revisar la unión60 y resolver la disposición del material
de video ajeno que bloquea lint/inventario; recién después solicitar autorización
explícita de versión/commit/build. El deploy requiere autorización separada.
Engram no está disponible en esta sesión; este documento y el review son el
registro local de decisiones, resultados y pendientes.
