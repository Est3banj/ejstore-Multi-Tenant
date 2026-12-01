# Contención de inventario por tenant — LOCAL, NO publicada

## Selección conjunta vigente sobre20da1f0

Este bloque supersede el residual de tickets y el bloqueo de inventario registrados
abajo. El importer conserva su corrección; `updateTicketCredentials` ahora relee Auth,
ticket, compra, servicio y asignación vigente dentro de una transacción. Exige el
vínculo persistido ticket→compra, dueño customer/reseller y tenant coincidentes;
single exige servicio válido y asignación sold vigente (perfil o cuenta). Admin
local y superadmin mantienen autoridad; bulk conserva corrección inline sin tocar
inventario. Cuenta, compra y respuesta del ticket se confirman o revierten juntas.
No cambia `adminUpdateTicket` ni agrega notificaciones. Auth no se serializa con
Firestore. No se certifica toda la API ni los permisos de otras colecciones.

Selección exacta y hashes: `docs/delivery-selection-review.json:containmentClosure`.
Los ocho archivos de `scripts/artifact-recipe/` ya están committed en20da1f0 y no
integran este delta. El inventario conserva su base histórica b463d89 y ancla966d00d;
las ampliaciones son rutas explícitas, no un cambio del guard ni de hashes frozen.

Se incluyen source, helpers, config separada, patch, tests/runner y manifiesto de
preparación. `remote-baseline.json` es la metadata compacta del baseline documentado;
`compatibility.json` conserva evidencia estática histórica e inputs de reproducción
local, sin acreditar Hosting actual. Se excluyen y preservan los dos TAP y los
reportes generados test-results/preservation/verification/api-import-authorization.
`verify.mjs` hashea sólo el cierre explícito del manifiesto (incluye tests externos),
y registra hashes de evidencia por separado: ningún log incidental entra como fuente.
La preservación de esta revisión se comprueba contra snapshot hash-only nuevo;
`preservation.mjs` y su reporte anterior conservan su alcance histórico, no son
un checker de la nueva selección con cambios API/documentales autorizados.

No stage/commit/push/build/deploy. Fuente/API actualizada y candidato rules requieren
artefactos/procedencia y autorizaciones independientes; Linux/E2E/preflight/históricos
siguen pendientes. Ver dictamen y resultados finales en delivery-closure.

## Ajuste API posterior autorizado — fuente UPDATED_UNCOMMITTED

`createAccountWithProfiles` fue corregido localmente sobre HEAD20da1f0. La fuente
`functions/accounts.js` SHA256
`171229fcb232d5356bf876038cfce2cda09b118aea2674898d2a0d13a0166e49`
usa Auth actual (admin del servicio o superadmin global, no customer ni token
obsoleto), rechaza actor disabled y exige tenant padre string no vacío y payload
coincidente. Precheck falla cerrado incluso con todas las líneas inválidas. Cada
línea válida relee Auth y servicio en la transacción antes de escribir cuenta y
perfiles; retries vuelven a autorizar. Contadores sólo suman commits. El contrato
legacy de credenciales, label, nombres/PIN, stock available y resultados por línea
se conserva; errores SDK se reemplazan por un mensaje sin datos de credenciales.
Límite explícito: 499 perfiles + 1 cuenta por transacción, sin fragmentar la línea.

Evidencia nueva: `api-import-authorization.json` y `docs/delivery-closure.md`.
HTTP real + emuladores Auth/Firestore: **24/24**, dentro de **19 suites/570 tests**
backend PASS; API75 y frontend510 PASS. Gate integral `validate:vercel` **exit1**
por inventario no revisado para el test nuevo; restantes checks ejecutados por
separado, sin presentar ese gate como verde ni ampliar el inventario histórico.
La selección acotada de esta corrección es de **12 rutas**, listada en la evidencia;
no es la selección previa de19 archivos nuevos de contención. Incluye8 revisiones
de documentación/evidencia de ese paquete. Source de reglas, helpers, tests de reglas
y runners no cambian. Se repiten512 reglas al cambiar el script de compatibilidad;
la primera tentativa detectó manifiesto desactualizado antes de ejecutar casos;
se regenera localmente el manifiesto y se ejecuta la suite completa final.

La fuente/receta/artefactos previos NO acreditan este código nuevo. No se construyó
ni empaquetó API actualizada. Admin SDK sigue omitiendo rules; publicar rules no
publica ni protege por sí solo el handler desplegado. Auth y Firestore no forman
una única transacción: la revocación posterior a la última consulta de Auth no
queda serializada con el commit. El padre sí se lee transaccionalmente; una
transferencia posterior a un commit ya autorizado no deshace ese commit.
Atomicidad por cuenta+perfiles, NO por archivo: líneas ya confirmadas permanecen
si una línea posterior falla o pierde autorización. Una repetición de importación
no es idempotente. No se certifica aislamiento global ni prod-ready.

Callers completos encontrados: `Services.jsx` → `BatchImportModal.tsx:162` →
`apiClient.ts:customAdminCallable` → POST `/api/createAccountWithProfiles` →
`api/src/registry.js:81` → export de `functions/accounts.js`. Tests de adapters,
registry y exports son referencias de prueba, no callers adicionales.
Hermano revisado: `updateTicketCredentials`, mismo archivo, autoriza ticket/compra
con getUserRole pero su rama single actualiza cuenta por serviceId/accountId de
compra sin revalidar tenant de servicio. Queda fuera de esta corrección del
importer: requiere revisión acotada del vínculo ticket→compra→inventario y su
atomicidad, antes de certificar ese flujo. `adminUpdateTicket` no escribe inventario;
public links sólo se revisó como frontera independiente. No se amplió auditoría.

Resumen: corrección mínima implementada y validada localmente; preservación por
hash de588 archivos iniciales, HEAD e índice comprobados en evidencia. Sin Task ni
Engram disponibles. Próximo paso finito: revisar/versionar la corrección y su
selección junto al bloqueo del inventario, antes de solicitar build independiente;
publicación de rules exige otra autorización y baseline remoto fresco.

## Dictamen y alcance autorizado

**GO técnico para solicitar publicación futura SÓLO de estas reglas**, aceptando
la compatibilidad y límites detallados aquí. **NO-GO para certificar aislamiento
integral, UX live sin degradación o cutover fin2.** No se publicó ni se ejecutó
build, stage, commit, push, compilación remota ni `rulesets.create`.

Esta ampliación autorizada sustituye la preparación anterior de sólo lecturas:
cierra también escrituras de inventario entre tenants y modificaciones de la
asignación por el comprador. Los permisos de customers, tickets, recargas y todas
las demás colecciones quedan byte-idénticos al baseline.

Requisitos: instrucción del titular de esta sesión; antecedentes
`docs/delivery-closure.md`,
`openspec/changes/migracion-functions-vercel/pre-flight.md` y evidencia temporal
`FIREBASE-CLOSURE-READONLY.md` / `PLATFORM-PREFLIGHT-READONLY.md`.
Se leyeron el AGENTS del directorio padre, las instrucciones globales y este README
previo. No Task ni Engram disponibles; se usó la fase `sdd-apply` en línea y este
documento conserva decisiones y resumen.

## Baseline exacto y procedencia

- HEAD conservado: `20da1f05c899daae8f1af2eb389a763e3c313ce7`.
- Release documentado: `projects/ejstore-web/releases/cloud.firestore`.
- Ruleset: `projects/ejstore-web/rulesets/a6c1de22-ebfa-47ca-9e84-4b8f1f2000a4`.
- Release updateTime: `2026-10-31T13:00:43.651156Z`.
- Ruleset createTime: `2026-10-31T13:00:41.464975Z`.
- Fixture: `tests/security-rules/fixtures/audited-original.rules`, 12623 bytes.
- SHA256: `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c`.

`remote-baseline.json` conserva la revalidación anterior GET release → GET ruleset
→ GET release, estable entre **2026-12-01 03:51:18.128–03:51:19.328 UTC**. Esa
preparación comparó source remoto y fixture BYTE A BYTE en memoria. En esta
ampliación no se consultó el remoto, credenciales ni datos de clientes.

`prepare.mjs` ahora permite preparación LOCAL reproducible contra ese baseline
documentado, con SHA e ID fijados explícitamente; ya no exige metadata menor a una
hora para generar archivos locales. **Eso no valida el release actual.** Antes de
cualquier publicación futura se exige revalidación remota reciente sin drift.
`revalidate.cjs` se conserva sin cambios: sólo GET de metadata/código de reglas,
sesión cacheada existente, sin refresh, auth listings ni salida de tokens/source.

## Cambio exacto de autorización

`firestore.containment.rules`: **13542 bytes**, SHA256
`2bd7e8199e06c6484bc6de3cdec756805ec702448dcd39a709b5b144fe81e171`.

`baseline-to-containment.patch`: **3 hunks**, 6448 bytes, SHA256
`615fbdbdbc944006a2f5b150d92d86cdc203bc8702c94c28d904d5e5009d3576`.
El patch se calcula contra la fixture remota documentada, no contra
`firestore.rules` moderno ni sólo contra la contención anterior.

Se modifican exactamente **2 cláusulas de lectura + 9 de escritura**, en:

| Ruta | Lectura | Escritura |
| --- | --- | --- |
| `services/{serviceId}` | Pública, sin cambios | Create: tenant válido y admin correspondiente o root. Update: admin del tenant previo, sin transferir/quitar/corromper tenant; root puede transferir a otro tenant válido o reparar uno inválido. Delete: admin del tenant válido o root. Validaciones name/price/serviceType/diamond conservadas. |
| `services/{serviceId}/accounts/{accountId}` | Admin del tenant, root o dueño con `sold` + `soldTo == uid`; tenant padre válido para todos | Create/update: sólo admin del servicio o root. Delete: misma autoridad, manteniendo prohibición de borrar cuenta `sold` para admin; root conserva esa facultad. |
| `services/{serviceId}/accounts/{accountId}/profiles/{profileId}` | Admin del tenant, root o dueño con `sold` + `soldTo == uid`; tenant padre válido para todos | Create/update/delete: sólo admin del servicio o root, incluso si el perfil está vendido. Se elimina la escritura arbitraria del dueño y el admin cross-tenant. |

Cuatro helpers nuevos, de uso exclusivo en esos permisos:
`validInventoryTenant`, `managesInventoryTenant`, `managesInventory`,
`validInventoryChild`. Tenant válido significa string no vacío. La autoridad de
inventario usa `users/{uid}` como antes, no claims inventados ni customers mutables.

Para cada escritura hija se autoriza el servicio **antes y después** de la
operación atómica (`get`/`exists` y `getAfter`). Un servicio nuevo puede crearse en
el mismo batch/transacción con sus cuentas/perfiles; debe quedar autorizado. Un
padre eliminado o inválido falla cerrado, incluso para root. Root puede reparar
un tenant inválido en el servicio en una operación previa y luego operar sus hijos.

`tenantId` redundante de account/profile sigue siendo **opcional**: los callers
legacy no lo envían. Si está en el documento resultante, debe coincidir con el
servicio padre; no puede ser otro tenant, null, vacío ni número. Puede omitirse o
eliminarse: NO es una autoridad alternativa y no mueve el path ni el inventario.
No se valida membresía del `soldTo` en otro tenant: se conserva el contrato legacy
de asignación; quien decide la asignación es el admin autorizado del servicio.

El generador reconstruye el baseline revirtiendo sustituciones exactas. El guard
independiente compara índices de las 11 cláusulas revisadas, fija el hash de los
helpers y normaliza esas cláusulas para verificar **todos los demás bytes**.
Incluye secrets, customers, tickets, recharges y demás permisos sin modificación.
No se cambió `firestore.rules` moderno (SHA
`90bb6bbc9481ca45a9e963179a7b5c871617e198caa59551600417ec31397f98`)
ni `firebase.json` activo (SHA
`3ffc7b8aa4a79cc07a90cd7a8ff12b8d679e986527968f3b7c1cdc6092e7f311`).
`firebase.containment.json` sigue separado y apunta sólo al source contenido.

## Pruebas reales locales y reproducción

Desde raíz, con dependencias/emulador ya existentes, sin instalar ni build:

```sh
node rules/containment/compatibility.mjs --local-inventory
node rules/containment/prepare.mjs
node tests/security-rules/run-containment.mjs
node rules/containment/preservation.mjs "$RECIPE_BASELINE" "$INVENTORY_SESSION_BASELINE"
node rules/containment/verify.mjs
```

- Emulador Firestore **real 1.20.4**, CLI **15.15.0**, Node **20.19.0**,
  proyecto `demo-ejstore-containment`; **512/512 PASS**, cero fallos, omitidos o
  cancelados, incluyendo contenedores de suite. Baseline vulnerable y candidato
  corren en el mismo emulador con fixtures exclusivamente sintéticas.
- Se conserva la caracterización anterior de lecturas: anónimo disponible
  baseline expone credencial ficticia; candidato deniega. Comprador/reseller
  asignados `sold`, queries filtradas, admin local y root conservan lecturas;
  `soldTo` obsoleto, claims inventados, tenant inválido y secretos se prueban.
- CRUD, asignación y campos de vencimiento se prueban con admin local, admin de
  otra tienda, root, comprador, reseller, extraño, anónimo y claims falsos.
- Perfil vendido: admin local/root pueden reasignar y mantener vencimiento;
  comprador no puede editar nombre, soldTo, status ni tenant. El ataque
  cross-tenant write→owner-read queda denegado; baseline lo reproduce.
- Campos tenant en servicio/cuentas/perfiles: valores válidos, ajenos, null,
  vacíos, numéricos y borrado; servicio inexistente y tenant ausente.
- Batch y transacción: crear servicio+cuenta+perfil, importar bajo servicio
  existente sin tenant redundante, actualizar cuenta+perfil, asignar y renovar
  campos, intentar traslado del padre, spoof de tenant hijo y padre eliminado.
  Transacciones leen el servicio público para que el caso cross-tenant pruebe la
  denegación de ESCRITURA, no sólo una lectura privada denegada. Batch mixto
  entre tenants verifica también ausencia de modificación parcial con lectura
  del fixture sintético bajo reglas desactivadas.
- Entorno aislado: HOME temporal, env allowlisted sin credenciales, puertos
  loopback y guard de sockets. Consultas auxiliares remotas del CLI bloqueadas.
  Los PERMISSION_DENIED de pruebas negativas son esperados.
- `verify.mjs` ejecuta también
  `node --test tests/security-rules/availability.test.cjs`: **14/14 PASS**,
  handlers con frontera sintética, sin ejecutar APIs productivas.

Evidencia: `manifest.json`, `test-results.json`, `emulator.tap`,
`api-availability.tap`, `preservation.json`, `verification.json`.
Este último incluye hashes del cierre explícito del manifiesto y **packageSHA256**:
SHA256 de `JSON.stringify(packageFilesSHA256)`, rutas del repositorio ordenadas,
incluyendo `manifest.json` sin autorreferencia. Tests/runner externos están en el
agregado; hashes de logs/reportes generados se registran aparte. Regenerar
evidencia/timestamps cambia el hash del paquete, no necesariamente el source.

## Compatibilidad y límites

`compatibility.json` conserva la evidencia estática histórica de Hosting y agrega
`localInventory`, reproducido **sin red** contra working tree y source
`ca87f97ed8b3047374f929b103c565f4d24803e2`, con hashes por archivo.
La evidencia anterior de assets NO fue revalidada ahora, ni atribuye el bundle a
ese commit por inferencia. No hubo ejecución autenticada live.

- `marketplace.ts`: CRUD directo, importación legacy por líneas y batch
  cuenta+perfiles conservados para admin del servicio/root, sin nuevo campo
  obligatorio. `firestore.ts` actualiza servicios sin trasladar su tenant.
  `Services.jsx` usa esos helpers; listados admin sin filtros conservados.
- No se encontró caller dedicado de renovación en `src`, `functions` o `api`.
  `renewedAt` aparece como tipo/lectura de compra; los tests de campos expiresAt
  y updatedAt prueban autorización de mantenimiento, NO renovación funcional live.
- No se identificó caller cliente legítimo que actualice directamente perfiles
  de inventario como comprador. Clientes antiguos que lo hagan ahora reciben
  permission-denied. Tampoco pueden seguir escribiendo admins de otra tienda ni
  trasladar el tenant del servicio. Cuenta sold mantiene su restricción de borrado.
- Catálogo fuente ya usa `getStockAvailability`; compradores conservan lectura
  de su subdocumento asignado y recovery `getPurchaseCredentials`, sin acceso al
  padre compartido available. Bundles cacheados que lean available directamente
  siguen recibiendo permission-denied. No se garantiza actualización de cachés/UX.
- Tenant padre inválido bloquea hijos. Datos legacy con tenant redundante ajeno
  no pueden actualizarse hasta corregirlo u omitirlo. No se conoce cantidad de
  documentos productivos afectados: NO se consultaron clientes ni inventario.
- **Hallazgo histórico de backend (supersedido LOCALMENTE por el ajuste de arriba):** `BatchImportModal.tsx` llama
  `createAccountWithProfiles`; `functions/accounts.js` usa **Admin SDK**, que
  omite reglas. Tanto la fuente local como ca87 comparan claim tenant con tenant
  enviado, pero el importer no lee el servicio para comparar su tenant. Este
  paquete original NO cerraba esa vía server-side. La autorización posterior
  corrige el importer local; no acredita una API desplegada ni modifica tickets.
- Customers mutable-tenant, recargas, tickets y public_links mantienen exactamente
  los permisos del baseline. No se certifica contención global de secretos ni
  documentos inline ni otros handlers Admin SDK.
- No hay validación nueva de existencia de account padre ni membresía fin2.
  El servicio actual es la autoridad, no un historial de propiedad; borrar y
  recrear servicios con subcolecciones huérfanas requiere control operativo/API.
  Batches grandes siguen sujetos a límites Firestore de accesos de reglas
  (10 por operación, 20 en batch/transacción); no se certifica tamaño arbitrario.

## Publicación futura — requiere autorización SEPARADA

Se puede solicitar autorización acotada al source SHA
`2bd7e8199e06c6484bc6de3cdec756805ec702448dcd39a709b5b144fe81e171`,
aceptando las denegaciones legacy y los límites Admin SDK antes descritos.
**No solicitar/interpretar esa autorización como garantía de aislamiento global.**

Antes de publicar: revalidar release/hash remoto contra baseline, hashes de este
paquete y preservación. Si hay drift remoto, revisar baseline nuevo; no pisarlo.
Comando documentado, **NO EJECUTADO**, ni siquiera dry-run:

```sh
firebase deploy --project ejstore-web --config rules/containment/firebase.containment.json --only firestore:rules
```

Después de una futura publicación autorizada: GET release/ruleset, verificar hash
exacto y registrar nuevo ID. No se autorizan API/SPA/índices/TTL/proveedores.
Rollback: mantener/reaplicar este mismo source contenido; baseline a6c1de22 y
la contención previa de sólo lecturas NO son rollback seguro para esta falla.
No se acredita otro ruleset ya publicado como seguro. Ante degradación, mantener
contención y corregir cliente/API hacia adelante.

## Preservación y resumen de sesión

El verificador existente comprueba **561 archivos previos por hash**, **63 entradas
status previas**, cache/excluidos/events registrados, índice vacío y mismo HEAD.
Se agregó comparación contra un snapshot hash-only tomado antes de esta ampliación
de **580 archivos**, con status completo byte-idéntico y allowlist exacta de los
archivos de contención/tests autorizados. Ver detalle en `preservation.json`.
En esa ampliación previa no se modificó fuente cliente/backend ni configuración
activa; el ajuste API posterior se identifica y valida separadamente arriba.

**Goal:** ampliar preparación local para autorización de inventario por servicio.
**Accomplished:** reglas mínimas, patch/manifiesto/guard ampliados, pruebas reales
de lectura/escritura/tenant/batch/transacción, compatibilidad y preservación.
**Discoveries:** dueño tenía escritura arbitraria; admin vendido no podía mantener
perfil ajeno en baseline; padre mutable abría traslados; importer Admin SDK conserva
un límite independiente de rules; no se encontró caller de renovación dedicado.
**Next:** decisión/autorización separada de publicación sólo de estas rules;
alcance backend adicional si se requiere aislamiento también de APIs. No Engram.
