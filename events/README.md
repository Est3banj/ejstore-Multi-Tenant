# Paquete selectivo de notificaciones — preparación local

Este directorio contiene la **receta fuente**, no un release ensamblado. No ejecutar
Firebase desde aquí ni desde la raíz del repositorio. `events/package.json` declara
`main: functions/notificationEvents.js`; esas fuentes se seleccionan explícitamente
por el inspector y sólo se copian a una fixture temporal al probar el arranque.

## Contenido y aislamiento

`tests/security-rules/events-source.cjs` reutiliza el inspector CommonJS existente.
Su adaptación en memoria del entry no se entrega ni modifica la configuración API.
Recorre 15 módulos desde `functions/notificationEvents.js`, conservando sus rutas y
bytes. Incluye auth/config y transportes porque son dependencias reales; sólo los
tres exports del entry quedan registrados como CloudFunctions:

| Export | Tipo gen1 | Documento |
| --- | --- | --- |
| onNewRecharge | create | recharges/{rechargeId} |
| onTicketCreated | create | tickets/{ticketId} |
| onTicketUpdated | update | tickets/{ticketId} |

Mapeo explícito para una futura selección revisada:

| Receta | Destino aislado |
| --- | --- |
| events/package.json | package.json |
| events/package-lock.json | package-lock.json |
| events/functions.package.json | functions/package.json |
| events/firebase.template.json | firebase.json |
| Cada `inputs[].path` del inspector | La misma ruta relativa |

El boundary CommonJS mínimo evita arrastrar el main legacy ausente y las
dependencias/scripts de `functions/package.json`. No se copia index.js, API,
frontend, env, secretos, reglas, índices, Hosting ni node_modules del workspace.
La plantilla Firebase no tiene hooks ni configura otros productos. No selecciona
otro codebase remoto. La publicación futura deberá limitarse explícitamente a los
tres nombres; una selección global podría afectar otras Functions y no está
autorizada por esta preparación. No usar la fixture de tests como entrega.

Dependencias directas exactas: firebase-functions **4.9.0** (del lock Functions
congelado), firebase-admin **12.7.0**, secret-manager **5.6.0**, axios **1.21.0**,
imapflow **1.7.8**, nodemailer **9.1.1**, pino **8.21.0**, uuid **9.0.1** (del lock
raíz de ca87f97). No se actualizaron SDKs. El lock propio v3 fija transitivas con
URLs del registro público e integridad; el inspector rechaza dependencias locales,
versiones directas flotantes, desajustes y scripts del descriptor.

## Verificaciones permitidas, sin build

Desde la raíz, con Node22 y npm en PATH:

```sh
node tests/security-rules/events-source.cjs --ref ca87f97ed8b3047374f929b103c565f4d24803e2
node tests/security-rules/events-source.cjs --working-tree .
node --test tests/security-rules/events-source.test.cjs tests/security-rules/notification-events.test.cjs
node tests/security-rules/events-boot.cjs --ref ca87f97ed8b3047374f929b103c565f4d24803e2
node tests/security-rules/events-boot.cjs --working-tree .
```

`events-boot` sólo crea una fixture bajo TMPDIR/opencode, instala con
`npm ci --omit=dev --ignore-scripts --no-audit --no-fund` y ejecuta Node. La descarga
de dependencias públicas es la única red necesaria; el proceso hijo de arranque
bloquea sockets, TLS, HTTP y fetch. Su entorno no hereda credenciales, NODE_OPTIONS,
ADC, .env ni configuración npm del usuario. No levanta emuladores ni llama al CLI
Firebase. Verifica SDKs instalados contra lock, carga normal desde `main`, metadata
real `__trigger`/`__endpoint`, tipos/rutas/exports exactos y Admin real mediante el
inicializador lazy existente con proyecto demo y emulator host sintéticos.

El proceso termina naturalmente y tiene timeout de20s; no usa process.exit para
ocultar handles pendientes. No invoca callbacks ni transportes de notificación.
Los cinco contratos sintéticos existentes verifican por separado deduplicación,
exclusión Wompi y espera de transportes; no se los presenta como integración remota.

Cada fixture conserva install.log, boot.log y local-evidence.json con SHA fuente,
hashes de inputs/receta/tooling, versiones, plataforma y resultados. Se contrastan
los hashes de archivos copiados después de instalar y arrancar. Un fallo de boot
produce exit1 y evidencia de fallo. Un fallo previo de inspección/install aborta;
no produce evidencia de éxito ni reutiliza fixtures anteriores.

## Procedencia y pendiente concreto

`--ref` acepta **sólo** ca87f97ed8b3047374f929b103c565f4d24803e2: fuente congelada.
`--working-tree` informa su identidad propia y comparación por archivo con ese
commit. El inspector conserva el marcador literal `working-tree-uncommitted`:
no calcula la identidad Git de la receta, incluso al ejecutarlo desde un commit.
El CI histórico 46211804904 no certifica esta receta. Los checksums locales no
autentican un productor externo ni acreditan custodia.

La integración Git selectiva de esta unidad fue autorizada por separado. Después
del commit, obtener su `recipe_sha` real mediante
`git log -1 --format=%H -- events/README.md`; contrastar el contenido de los nueve
archivos contra ese commit antes de atribuirle una ejecución. Conservar
source_sha/CI de ca87f97 como identidades distintas; no usar el marcador literal
del inspector como SHA. Luego autorizar generación de entrega y validar en entorno
target el paquete exacto, IAM/credenciales, servicios y selección remota. No hace
falta compilar JavaScript para estas pruebas; no se ejecutó empaquetado de release.
No está autorizada ninguna de esas etapas remotas por los comandos anteriores.

Se mantienen `artifact: NOT_GENERATED`, `releaseReady:false`, `contractReady:false`
y `EVENTS_ARTIFACT_MISSING`. No se cierra runtime productivo, entrega real de
eventos, correo/Telegram, freeze de17 HTTPS, Auth remoto ni cleanup/CONTRACT.

## Evidencia local previa a integración

Con Node **22.23.5** / macOS arm64: **10/10 tests PASS**, cinco de aislamiento y
cinco contratos de notificaciones. Cold starts separados `--ref ca87f97…` y
`--working-tree .`: install0/boot0, **15 módulos**, tres registros gen1 exactos,
firebase-functions **4.9.0**, firebase-admin **12.7.0**, Admin real inicializado
una vez con configuración demo; **cero intentos de red durante el arranque** y
cero callbacks invocados. Las instalaciones npm públicas usan `--ignore-scripts`.
Estos resultados acreditan arranque local, no entrega remota de notificaciones.

El inspector `api-source-preflight.cjs`, `notification-events.test.cjs` y todos
los módulos fuente ya existen en ca87f97; no requieren integrar suites ni gates
adicionales del árbol local. La unidad comprende sólo los cinco archivos de
`events/` y los cuatro `tests/security-rules/events-*.cjs`.
