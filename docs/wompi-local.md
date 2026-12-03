# Wompi Colombia opcional por tenant — implementación local

## Punta a punta SANDBOX ejecutado — 2026-11-27

**Evidencia nueva contra Wompi, no un fixture de checkout.** Fecha UTC comprobada
con el reloj local. HEAD sigue en `2e36444`; se probó el source dirty servido por
Vite y la API existentes, proyecto `demo-ejstore`. Configuración consultada mediante
el endpoint admin autorizado y proyectada a enabled/configured/environment/prefijo:
habilitada, configurada, `test`, `pub_test_`. clientA demo no tenía pendientes.
Chrome de Playwright usó un contexto aislado; sin routes, interceptación ni
sustituciones HTTP del proveedor, Firebase o aplicación. Pagador sintético y Nequi
de prueba oficial; exactamente **un aprobado y un rechazado**, sin dinero real.

| Caso | Referencia / transacción (sufijos) | Evidencia y estado final |
| --- | --- | --- |
| Aprobado | `…af6ff6ec` / `…47-66487` | Enviado 16:34:07 UTC; servidor liquidó 16:34:12 UTC como `sandbox_approved`, `providerStatus=APPROVED`. GET real posterior a `api-sandbox.wompi.co/v1/transactions/{id}`: 200, APPROVED, referencia exacta, COP y 1.118.600 centavos. |
| Rechazado | `…3bf487eb` / `…59-92826` | Enviado 16:35:59 UTC; HTTP del Widget observado: POST 201/PENDING, GET 200/PENDING y GET 200/DECLINED, misma referencia/COP/1.118.600 centavos. Servidor liquidó 16:36:06 UTC como `rejected`, `providerStatus=DECLINED`. |

- Ambos: base **10.000**, cargo **1.186**, total **11.186 COP**. El backend
  mantuvo su verificación privada en `sandbox.wompi.co`; el Widget usa
  `api-sandbox.wompi.co`. No se amplió el guard de salida del launcher.
- El log API registra recepción y verificación de eventos `test` de ambos
  casos (líneas 320–321 y 332–333 del log temporal actual). La liquidación viene
  de la ruta firmada, con GET privado y comparación contra el intento congelado;
  no se enviaron eventos inventados ni estados financieros desde el navegador.
- En ambos finales el SDK quedó `hidden=true`, `visibility=hidden`; sólo quedó
  visible el diálogo `Cargar saldo`, con el resultado QR compartido y foco en
  **Cerrar**. Aprobado: «Prueba aprobada / Sin saldo real»; rechazado: «Pago
  rechazado». El `display:block` residual del SDK no significa que siga visible.
  No hubo superposición de resultados ni cambios de componentes/paleta en esta unidad.
- **Callback ausente:** para rechazo se envolvió únicamente `open` de la instancia
  real del SDK en el navegador de QA. Una apertura observada, **cero invocaciones
  del callback** hasta el resultado/autocierre. Webhook + polling autenticado
  resolvieron sin callback. No se afirma haber suprimido una invocación efectiva:
  nunca llegó. El primer gate sobre prototype no alcanzaba al método propio de
  la instancia y fue descartado como evidencia. No se simuló APPROVED/DECLINED.
  El caso distinto «webhook ausente + locator en una pendiente» sigue cubierto
  por fixtures backend, no fue ejercitado contra un pago vivo en esta unidad.
- Antes de confirmar: volver de preview a QR y Wompi conservó snapshots de
  intentos/requests/locks/ledger sin escrituras, cero create. Se cerró el SDK
  antes de pagar y se retomó **la misma referencia**; sólo un create para ese
  aprobado. Dos creates totales para los dos casos; cero pendientes al cierre.
- Proyecciones finales: saldo demo **50.000 → 50.000 COP**, ledger sin cambios,
  exactamente un consumo por cada transacción, intentos anteriores intactos.
  Dos conciliaciones autenticadas por cada terminal: mismo estado,
  `providerChecked=false`, snapshots sin escrituras. Esto prueba idempotencia
  terminal; no es una nueva consulta privada al proveedor.
- Evidencia externa al repo en el directorio temporal de OpenCode:
  `wompi-live-session.cjs`, `wompi-live-rejected.png` (revisada),
  `wompi-live-form.png` (sólo datos sintéticos). Sin dump de proveedor, tokens,
  llaves privadas ni PII. Validación desktop; no certifica teléfono físico.

### Revisión source y preparación local de CI

- Corregidos dos contratos obsoletos, sin cambiar código de aplicación:
  runtime fallaba `51 != 50`; ahora exige 51 rutas y comprueba los seis handlers
  Wompi como funciones Bearer. El wrapper frontend esperaba 77, pero la selección
  actual tiene **146**; mantiene validación estricta y cero skipped/todo.
  Summary del workflow manual actualizado a P0 **75** / frontend **146**.
- El runner aislado importaba stores con Zustand, pero su descriptor/lock no lo
  incluían y dependía accidentalmente del node_modules raíz. Se fijó
  `zustand@5.0.12` con alias al runner; npm agregó sólo un paquete, ignore-scripts.
  No se incluyeron instalaciones raíz/API/functions ni cambios visuales.
- Corridas actuales: **75/75** P0 + Wompi, emuladores aislados
  `demo-ejstore-p0` en `8088/9098`; **146/146** frontend configurado en seis archivos
  (incluye **111 Wompi**); **15/15 QR** con el harness temporal que desmonta el
  mock global e importa RechargeModal real; **14/14** registry API;
  **14/14** handlers; **15/15** runtime HTTP después del arreglo.
  `npm run typecheck` y checker de imports reales: cero diagnósticos,
  **42 fuentes / 186 imports**. Wrapper frontend/runtime, checker offline de
  workflow y diff check de archivos ajustados: correctos.
- Selección provisional para revisión de hunks: `functions/wompi.js`,
  `functions/services/{wompiProtocol,wompiFees}.js`, `functions/recharges.js`,
  registry API y sus tests; `WompiPaymentOption`, `wompiWidget`, `wompiReturn`,
  tipos Wompi, `RechargeModal`, `RechargeResultContent`, `WompiPaymentResult`,
  amounts/settings/historial y suites Wompi. Sus imports también requieren los
  cambios mezclados de `apiClient`, auth/Firebase/stores y contexto actuales:
  **no es seguro stagear esos archivos completos sólo por su nombre**.
  La corrección de CI de esta unidad está en workflow, wrapper, runtime test y
  descriptor/lock/config del runner frontend; esta nota conserva la evidencia.
- **Preparación local, no certificación de CI remoto ni de todo el dirty.**
  Candidate/readiness/histórico completo no se recertificaron. El workflow actual
  tampoco ejecuta el checker noEmit de imports ni el harness QR temporal; no
  atribuirle esas corridas locales. Antes de publicar, revisar la selección de
  source/dependencias y la coexistencia de workflows preexistentes.
- Engram disponible por CLI/API: hallazgo real y corrección de CI guardados sin
  PII. Emuladores, configuración financiera y túnel existentes conservados.
  Sin build, deploy, stage, commit, push, producción ni subdelegación.

## Corrección vigente: autocierre y resultado QR — 2026-11-27

- **Preferencia del usuario:** reutilizar exactamente componentes, clases,
  iconos y paleta QR existentes. Esta decisión reemplaza la espera de cierre
  manual descripta en la sección anterior: confirmado el estado terminal por el
  servidor, debe cerrarse Wompi automáticamente.
- SDK público `https://checkout.wompi.co/widget.js` inspeccionado: no expone
  `close()`/`destroy()`. Su handler `keydown` acepta Escape (`keyCode: 27`) y
  ejecuta `closeModal`: retira listeners, oculta modal/backdrop después de 1 s,
  restaura `aria-hidden`, altura de body y foco. El adaptador dispara ese Escape
  sin bubbling sobre el nodo capturado al crear/abrir ESTE widget, una sola vez.
  No elimina iframes, no altera sandbox ni fabrica mensajes o estados Wompi.
- Sólo `approved`, `sandbox_approved` o `rejected` del historial autenticado y
  validado por dueño/tenant disparan el cierre. Pending/error y callback aprobado
  no autorizan cierre ni acreditación. El controlador puede recuperarse sólo por
  coincidencia exacta de configuración congelada; observa el cierre efectivo.
- `RechargeResultContent` extrae el markup QR existente y lo comparte con
  Wompi. En `RechargeModal`, el resultado reemplaza el formulario en el mismo
  paso `result`, DESPUÉS del cierre real del proveedor; no hay un segundo modal.
  El foco pasa entonces a Cerrar. Sandbox conserva «Sin saldo real» y producción
  muestra únicamente el monto base. El pendiente manual conserva su referencia
  y usa el icono/estructura pendiente QR; no cancela ni crea otro pago.
- Verificación local: **111/111** pruebas Wompi y **15/15** regresiones QR;
  TypeScript `--noEmit` correcto. Chrome con SDK oficial descargado y TODO
  checkout/auth/HTTP interceptado: **102 aserciones**, aprobación Sandbox y
  rechazo en 320/375/1280 px, sin callback, con autocierre, un solo diálogo,
  restauración de página/foco e iconos QR. Lint de los componentes/adaptador:
  cero errores; dos warnings preexistentes de `WompiPaymentOption`.
- Engram no está expuesto en esta sesión: decisión, bugfix y resumen guardados
  aquí sin datos personales. Archivos: `wompiWidget.ts`, `WompiPaymentOption`,
  `RechargeModal`, `RechargeResultContent`, `WompiPaymentResult` y pruebas
  `WompiReturn`. Sin build/deploy/commit/push ni consultas de transacciones,
  nuevos pagos o cambios de datos/configuraciones. Próximo paso: validar el
  flujo con la próxima operación iniciada por el usuario; no repetir pagos.

## Corrección visual: resultado debajo de Wompi — 2026-11-27

- El usuario confirmó que los estados funcionan. La captura muestra el aviso
  de la app tapando el comprobante del proveedor. Esta nota sustituye la decisión
  anterior de colocar siempre el resultado en la capa nativa superior.
- Causa: `showModal()` supera cualquier z-index. El SDK público usa backdrop
  `2147483646` y modal `2147483647`; aumentar o bajar sólo z-index no resolvía eso.
- El resultado permanece montado en portal, con z-index local `60`, `inert` y
  `aria-hidden`, sin autofocus, captura de Tab/Escape ni backdrop propio mientras
  el diálogo del SDK está abierto. Al ocultarse o retirarse ese diálogo, el
  observador existente activa el resultado modal y su foco, aun sin callback.
  El seguimiento del estado sigue independiente; no cambia la lógica backend.
- Verificación: **108/108** pruebas Wompi, TypeScript noEmit correcto; Chrome
  **135 aserciones**, SDK público y checkout/auth/HTTP sintéticos, en 320/375/1280
  px. Capturas revisadas antes/después del cierre. Sin prueba en teléfono físico.
- Engram no está expuesto en esta sesión; continuidad anonimizada en esta nota.
  Lint detecta `any` previos del archivo de pruebas y dos warnings previos del
  componente. El diff global contiene whitespace previo fuera de este cambio.

## Integración: verificación bloqueada y recuperación — 2026-11-27

- **Bloqueo demostrado:** el proceso API activo usaba el launcher temporal
  `ejstore-local-api.cjs`, cuyo guard TCP rechazaba toda conexión externa.
  Esto impedía el GET privado obligatorio del webhook a Wompi. No hay evidencia
  histórica suficiente para afirmar que el evento de esta pendiente llegó:
  el relay anterior no registraba recepciones y health 200 no las demuestra.
- Launcher corregido: permite Sandbox HTTPS y únicamente GET a un ID existente
  en `/v1/transactions/{id}` mediante el Axios del backend; no habilita cargos,
  producción ni notificaciones externas. API local recargada, emuladores y
  dataset conservados. Este launcher es temporal y está fuera del repositorio.
- `reconcileWompiPayment`, Bearer obligatorio, verifica dueño/tenant antes de
  secretos o HTTP. Usa la versión congelada y compara ID, referencia, TOTAL,
  moneda y comercio. Sin firma de evento exige la llave pública de comercio en
  la respuesta privada del proveedor; si falta, falla cerrado. Lease persistente
  de 15 segundos por intento; terminales no consultan nuevamente al proveedor.
- Callback/retorno aportan sólo un ID no confiable. Actualizar/foco/poll invocan
  conciliación y releen historial autenticado. Sólo un ID verificado se conserva
  en el intento privado. Webhook y conciliación comparten verificación y
  liquidación `settleRechargeTransaction`; Sandbox no modifica saldo ni ledger.
- Diagnóstico del webhook: recepción/verificación/rechazo y error de transporte
  con ambiente, código y hash corto de referencia; nunca payload, PII o errores
  Axios. Interfaz: icono de resultado reducido y texto pendiente más breve.
- **Estado real al cierre:** lectura proyectada del intento Sandbox más reciente
  coincide con horario y total de la captura; continúa `pending`, sin ID del
  proveedor. No se hizo GET privado a Wompi ni se liquidó ese pago. Hace falta
  su ID existente o una entrega auténtica del webhook; no se inventó lookup por
  referencia, firma ni aprobación. NO certificar punta a punta hasta comprobarlo.
- Verificación: P0/backend **75/75**, frontend Wompi **107/107**, registry API
  **14/14**, TypeScript noEmit y diff check correctos. Chrome **132 aserciones**
  en 320/375/1280 px con checkout y HTTP sintéticos; capturas revisadas. Esto
  verifica código/UI, no el pago Sandbox existente ni interacción física móvil.
- API real: health 200; endpoint nuevo sin Bearer 401 y private/no-store.
  Sin build/deploy/commit/push, nuevos pagos, cancelaciones o consultas a prod.
  Engram disponible vía CLI/MCP stdio: hallazgo y continuidad guardados sin PII.

## Bugfix: SDK sin callback y resultado tapado — 2026-11-27

Esta sección corrige el cierre anterior de estados. Engram no está disponible;
se conserva aquí el resultado anonimizado, sin credenciales ni datos personales.

### Objetivo y hallazgos

- Se leyó primero la captura reportada: mostraba espera de confirmación, retorno
  al mismo checkout y actualización manual, sin resultado final.
- **Causa frontend verificada:** `continueCheckout` abría el SDK sin iniciar
  `readStatus`. El efecto de restauración no dependía del nuevo `payment`; por
  eso un intento nuevo necesitaba callback, cierre, foco o actualización manual
  para empezar a reconciliar. Un error interno del iframe podía dejarlo sin poll.
- **Segundo bloqueo verificado:** el resultado exigía `!widgetOpen`. Un diálogo
  del SDK todavía visible ocultaba un resultado incluso confirmado por servidor.
- El SDK público inspeccionado conserva únicamente apertura como control público;
  el cierre interno oculta su modal y restaura foco. No se agregó un listener de
  postMessage propio ni se alteró su iframe, sandbox, CSP o código del proveedor.
- Los avisos de Pixel, sandbox y blacklist reportados NO tienen causalidad
  demostrada con estos bloqueos. La excepción del bundle del proveedor sigue
  siendo un problema externo; esta corrección tolera que no entregue callback.

### Implementación

- `WompiPaymentOption` inicia la reconciliación al entregar el intento confirmado
  al SDK, antes de su carga/apertura. Mantiene historia autenticada, pertenencia
  uid/tenant/proveedor/referencia, consultas seriales y guard por contexto/sesión.
- Hasta seis reintentos y un límite de pared de **75 segundos** por ciclo de
  observación. Si ya se leyó pendiente, informa **Pago pendiente**; si nunca se
  obtuvo estado o la consulta falla, informa consulta no disponible. Un timeout
  nunca aprueba ni rechaza. Un terminal recibido tarde sigue siendo aceptable
  si pertenece al contexto vigente. Un terminal confirmado no regresa a pendiente
  por callbacks repetidos. Los timers propios se limpian al desmontar/cambiar scope.
- El cierre del SDK también puede mostrar pendiente. Cerrar ese aviso conserva
  la pista del mismo pago para restaurarlo; no ofrece crear un reemplazo.
- `WompiPaymentResult` usa portal a `document.body` y `showModal()` en la capa
  superior nativa: el proveedor queda inerte mientras se lee el resultado, aunque
  siga montado y haya aplicado `aria-hidden` a los hermanos anteriores. El SDK
  conserva su iframe y su mecanismo de cierre. El botón **Cerrar** cierra nuestro
  aviso, no el checkout; si éste sigue abierto, el usuario puede cerrarlo desde
  Wompi. Retry de rechazo espera el cierre del proveedor para no crear un intento
  nuevo con otro checkout todavía abierto.
- Al mover foco desde un iframe al resultado, Chrome puede emitir `window.focus`.
  Se ignora ese evento mientras nuestro resultado está abierto; un retorno real
  de visibilidad sigue reconciliando. El poll conserva la vista pendiente durante
  consultas de fondo, evitando desmontar/reabrir el aviso en bucle.
- Callback `undefined`, `null` o `{ transaction: null }` no se interpreta como
  resultado financiero. El tipo de `transaction` admite explícitamente null.
  No hay cambios en webhook, liquidación, locks ni configuración congelada.

### Verificación y estado observado

- Node **22.23.5**: runner aislado existente **140/140, 6 archivos**, incluidos
  **105 Wompi** (9 casos nuevos), y regresiones QR **15/15, 3 archivos** con el
  harness temporal existente que monta `RechargeModal` real. TypeScript
  `tsc --noEmit`: correcto. Detector mecánico de las dos vistas: sin hallazgos.
- Chrome real, SDK público oficial y **todo checkout/HTTP/auth interceptado**:
  **132 aserciones**, estados prueba aprobada/rechazo/pendiente en **320, 375 y
  1280 px**. Cada iframe sintético lanza una excepción, no emite callback y sigue
  montado. El resultado queda visible en la capa nativa; verificados foco,
  Tab, Escape, centrado, ningún segundo create y cierre por el propio SDK.
  Se revisaron capturas. La primera pasada de ese fixture descubrió el bucle de
  foco descrito arriba; los tests jsdom anteriores no lo detectaban.
  Esto reproduce el modo de falla, no certifica un pago Sandbox real.
- Runtime existente: frontend, `/api/health` y `/health` del túnel configurado
  respondieron **200**; no se reinició ni reemplazó ningún proceso/túnel.
- Lecturas REST **sólo contra el emulador demo en loopback**, con proyecciones
  explícitas: la recarga Wompi más reciente y su intento permanecían pendientes
  en test, sin `providerStatus` registrado y sin movimiento de saldo para esa
  referencia. El rechazo anterior es otra recarga. Salud del túnel no demuestra
  recepción del evento de la pendiente. No se consultaron transacciones privadas
  del proveedor ni secretos, ni se escribió estado del usuario.
- Siguiente paso operativo: para la pendiente actual, cerrar el checkout del
  proveedor y consultar **Actualizar estado / historial**, sin repetir el pago.
  Un resultado aprobado/rechazado exige que el webhook automático existente
  persista primero ese terminal. Sigue sin demostrarse el origen de la excepción
  interna del proveedor o por qué no hay confirmación de esa pendiente.
- Archivos de esta corrección: `src/components/WompiPaymentOption.tsx`,
  `src/components/WompiPaymentResult.tsx`, `src/types/wompi.ts`,
  `src/test/WompiReturn.test.tsx` y estas notas. Reproductor fuera del repo:
  `$TMPDIR/opencode/wompi-stalled-sdk-check.mjs`; capturas
  `wompi-stalled-{estado}-{ancho}.png`. Se preservó el dirty preexistente.
  Sin build, deploy, commit, push, nuevas recargas, cancelaciones ni subagentes.

## Estados de pago y recuperación — 2026-11-27

Engram no está disponible; este cierre registra los cambios de esta sesión sobre
el working tree previo, sin datos personales ni credenciales.

- `WompiPaymentOption` usa estados explícitos de vista: inicial, verificando,
  pendiente, consulta no disponible, aprobado, prueba aprobada y rechazado.
  Verificando muestra **Estamos verificando tu pago…**, `role="status"`,
  `aria-live="polite"`, `aria-busy` y un indicador CSS pequeño. La preferencia
  de movimiento reducido deja el indicador estático; el texto comunica el estado.
- El callback del SDK nunca autoriza un resultado. Se exige una fila del
  historial autenticado con referencia, proveedor, titular y tenant coincidentes.
  Una fila ausente/ajena o un fallo de consulta no se convierten en rechazo ni
  habilitan otro pago. Sandbox nunca anuncia saldo real, incluso ante una
  proyección antigua inconsistente con el ambiente firmado del checkout.
- Las consultas de estado concurrentes comparten una promesa por generación de
  vista. Se mantienen seis reintentos seriales (66 segundos de esperas, más la
  latencia de las respuestas); la petición usa el timeout existente del cliente
  HTTP de 70 segundos. Agotar el poll deja el pago pendiente. Actualizar, volver
  a tener foco o volver a una pestaña visible permiten consultar nuevamente.
  Desmontar/cambiar contexto invalida resultados y limpia el timer del poll y
  listeners; no cancela el pago en servidor.
  Un cambio de contexto oculta inmediatamente la vista anterior antes de sus
  efectos de reset, incluso si ya mostraba un resultado aprobado.
- **Volver a Wompi** refresca el estado ANTES de abrir el mismo checkout
  congelado. El fallback externo también consulta primero y sólo navega si sigue
  pendiente. Tras recargar la página, **Retomar pago Wompi** consulta el historial
  antes de solicitar la configuración existente; si ya es terminal muestra el
  resultado sin pedir otro checkout. No recalcula cargos ni crea otra referencia.
- Un `WeakMap` por objeto de sesión Firebase, con scope uid/rol/tenant/panel,
  conserva sólo una pista efímera del último checkout y su resumen congelado.
  Permite consultar la referencia al reabrir el modal aunque el webhook ya la
  haya sacado de pendientes. No usa localStorage y nunca es autoridad de estado.
  Cerrar un resultado consume la pista para evitar repetir el popup al reabrir.
- `WompiPaymentResult` usa `dialog.showModal()` nativo, título/descripción
  accesibles, Tab/Shift+Tab contenidos, Escape y restauración de foco. Se monta
  únicamente cuando el diálogo del proveedor dejó de estar visible. `!m-auto`
  evita que `space-y-3` del contenedor desplace el modal fuera del centro.
  Aprobado informa la base acreditada, no el total con cargo; prueba dice
  **Prueba aprobada / Sin saldo real**. Rechazado ofrece **Volver a intentar**:
  reinicia la revisión local y requiere otra confirmación explícita para crear.
- `RechargeModal` conserva el método Wompi al reabrir si existe una pista de la
  sesión actual; la vista pendiente recibe el resultado verificado para no
  seguir etiquetándolo pendiente después del cierre del popup. En esa vista se
  mantiene un solo resumen de importes. La reconciliación de Wompi no desmonta
  su propio flujo al retornar a la pestaña. QR conserva su comportamiento.

### Validación de esta sesión

- `npm run typecheck`: correcto (`tsc --noEmit`, sin build).
- Runner aislado existente:
  `node tests/security-frontend/node_modules/vitest/vitest.mjs run --config tests/security-frontend/vitest.config.mjs`:
  **131 pruebas / 6 archivos**, de las cuales **96 son Wompi** (20 nuevas).
- Regresiones adicionales `RechargeDedupe`, `RechargePhoneGate` y
  `RechargeCopyFeedback`: **15 pruebas / 3 archivos**, correctas. Se ejecutaron
  con una configuración temporal derivada del runner aislado y un setup que
  desactiva su mock global de `RechargeModal`; los tests usan el componente real.
  El primer intento con ese mock activo sólo montaba `null`, por lo que no era
  una validación útil; se corrigió el harness temporal, no el código de QR.
- Chrome instalado, perfil aislado, componentes reales servidos por Vite,
  auth/contexto/HTTP y SDK sintéticos interceptados: **45 aserciones** en anchos
  **320, 375 y 1280 px**. Verificados carga, pendiente, prueba aprobada, rechazo,
  reducción de movimiento, centrado, foco contenido/restaurado, Escape y retry
  sin otro create. Capturas revisadas en el directorio temporal de OpenCode
  (`wompi-{checking,pending,approved,rejected}-{ancho}.png`). El fixture bloquea
  requests fuera del servidor local; no ejecuta pagos ni crea recargas reales.
  El HMR del fixture 127.0.0.1 muestra un aviso de WebSocket localhost bloqueado
  por Chrome; no hubo excepciones de página en las pasadas finales.
- Se levantó sólo Vite local en `http://127.0.0.1:3000` para esta inspección.
  No se arrancaron API, emuladores ni túneles, ni se tocaron datos existentes.
  Sin build, deploy, commit, push ni cambios en configuración financiera.

**Pendiente manual:** comprobar en un teléfono físico la interacción con el SDK
oficial y, sólo en una sesión expresamente autorizada, el retorno de un checkout
Sandbox real. Esta validación sintética no acredita una prueba bancaria real.

## Widget oficial integrado — cierre local 2026-11-26

Esta sección reemplaza la integración de navegación externa descrita en las
notas históricas siguientes. Implementación sobre el working tree existente,
sin restaurar archivos a HEAD ni modificar configuraciones o pendientes del usuario.
Engram no está disponible en esta sesión; estas notas registran arquitectura,
hallazgos, validación y continuidad sin datos personales ni credenciales.

### Arquitectura implementada

- **SDK oficial:** carga única, diferida al pago aceptado, de
  `https://checkout.wompi.co/widget.js`; usa
  `new window.WidgetCheckout(config).open(callback)`. Sin iframe propio,
  formularios de tarjetas ni listeners propios de postMessage del proveedor.
  Carga con timeout de 15 segundos y reintento después de error. No carga el
  script ni crea una recarga al consultar el total.
- **Contrato exacto:** backend devuelve `widgetConfig` con `publicKey`,
  `currency`, `amountInCents`, `reference` y `signature: { integrity }`.
  La firma SHA256 se genera exclusivamente en servidor usando el intento y
  la versión privada congelada. Se conserva `checkoutUrl` para compatibilidad.
  No devuelve secretos privados/de integridad/de eventos. Importe firmado =
  **total con cargo**, nunca sólo la base a acreditar.
- **Versiones:** crear, retomar e idempotencia retornan la misma configuración
  pública congelada. Se comprueba que ambiente, llave pública y moneda del
  intento coincidan con su versión privada. Retomar legacy no recotiza ni migra
  documentos. El frontend contrasta los campos tipados con los del enlace
  firmado, el ambiente y las referencias devueltas; al retomar exige además la
  referencia solicitada. Si falta el campo nuevo en una API anterior, deriva
  únicamente los cinco campos públicos del enlace validado.
- **Invariante quote-only:** `getWompiQuote` conserva su implementación de sólo
  lectura y sin requests al proveedor. Sólo el botón final crea el intento
  mediante el lock e idempotencia existentes. No se alteró QR, ledger, webhook,
  verificación privada del proveedor ni la política de cargos por ambiente.
- **UI:** conserva método → monto → resumen único → condiciones plegadas y
  el badge Prueba. El botón final abre el modal del SDK en la misma app.
  Cargar/abrir bloquea doble clic; cambiar monto, tenant, sesión Firebase,
  rol, panel, método o desmontar invalida respuestas tardías. Un fallo HTTP
  incierto conserva la misma clave idempotente. Después del commit, reabrir
  usa el pago congelado en memoria, sin otro create ni nueva cotización.
- **Cierre:** el SDK público inspeccionado no expone `close`, `destroy` ni
  callback de dismiss. La integración observa sólo `hidden`/remoción del
  diálogo `.waybox-modal` creado por el SDK para liberar su guard de apertura
  y consultar el estado. No cancela recargas ni elimina/modifica el iframe.
  Reutiliza la instancia del mismo pago: reconstruirla en cada reapertura
  deja diálogos ocultos adicionales porque el SDK no tiene destroy público.
  Escape, foco, overlay y experiencia del checkout pertenecen al SDK oficial.
  La observación de visibilidad depende de su markup; reverificar ante cambios
  del proveedor. No hay API pública para forzar su cierre al cambiar de sesión;
  sí se descartan callbacks/consultas de la sesión anterior.
- **Autoridad:** `callback.transaction.id/status` se ignoran para liquidación.
  Callback/dismiss consultan `getRechargeHistory` autenticado, sin reenviar ID
  ni estado a endpoints que liquiden. Si está pendiente, hasta seis reintentos
  seriales acotados; también Actualizar estado e historial same-origin.
  Respuestas fuera de sesión o superadas por otra consulta se descartan.
  Sólo un resultado final del historial oculta el botón de pago. Sandbox
  muestra **Prueba aprobada sin saldo real**; no modifica saldo desde cliente.
- **Retorno/fallback:** se reutiliza `checkoutWithReturn`; nunca se pasa un
  retorno localhost al Widget. En HTTPS público, `redirectUrl` es el historial
  same-origin con tenant/referencia, sin tomar destinos del callback. Si falla
  cargar/abrir el SDK, se ofrece el enlace **Abrir checkout externo** por elección
  explícita, sin navegación automática; conserva el helper/aviso DEV existente.
  Nequi, PSE o 3DS pueden requerir autorizaciones externas: no se promete que
  todos los métodos se completen inline. No se activó postmessage bootstrap:
  no hay campos JWE extensos; la guía oficial lo considera opcional.

### Fuentes verificadas en esta sesión

- [Widget & Checkout Web](https://docs.wompi.co/docs/colombia/widget-checkout-web/):
  Botón personalizado, `signature.integrity` (no `integritySignature`),
  `redirectUrl` opcional, callback informativo y webhook autoritativo.
- [Transporte postMessage](https://docs.wompi.co/docs/colombia/transporte-postmessage-widget/):
  transporte opcional gestionado por el SDK, sin necesidad de un iframe propio.
- Script público oficial `widget.js`: API pública open, diálogo SDK, ocultación
  al cerrar y fuente del mensaje vinculada al iframe actual. Sólo consultas GET
  de documentación/script, sin consultas de transacciones al proveedor.

### Verificación final y runtime

| Alcance | Resultado |
|---|---|
| P0 + Wompi, handlers reales, emuladores aislados demo `8088/9098` | **70/70**, cero skipped/cancelled/todo |
| Frontend Wompi (15 fixtures UI + 61 contratos/grafo real/helper) | **76/76** |
| TypeScript noEmit + imports reales focalizados | **0 diagnósticos**, 40 fuentes / 173 imports |
| Chrome aislado con SDK oficial, checkout reemplazado por fixture | **320 / 375 / 1280 px**, dos aperturas/cierres y un callback por ancho, sin overflow horizontal |
| Sintaxis Node y diff check focalizado | PASS |

Casos ampliados: contrato público y firma por total con cargo, freeze tras rotación
y disable, legacy y replay sin escrituras, error de SDK con fallback explícito,
script singleton/error/retry y cambio de sesión durante carga, callback APPROVED
falso con historial pendiente, resultado sandbox sin saldo, polling acotado,
cierre/reapertura del mismo intento y descarte tardío después de cambio de monto,
tenant, método, sesión, rol o desmontaje. Los tests de backend bloquean salida
externa y usan fixtures del proveedor. El smoke de navegador descarga sólo el
SDK público; intercepta **todas** las cargas `/p/` con HTML sintético y no usa
cuentas, credenciales ni sesiones personales. No demuestra un pago Wompi real.
La primera versión del smoke apuntaba al iframe anterior al reabrir; se corrigió
para seleccionar exclusivamente el diálogo visible. No se relajó la validación
del SDK. Falta validación táctil/teclado/notch en un teléfono físico.

Se recargó únicamente API local con el helper/entorno demo existentes
(`ejstore-local-start.py api`), PID `29209` → `57114`, para servir el contrato nuevo.
Frontend `3000`, API `3001`, relay `3011` y `/health` del túnel existente responden
**200**. No se reiniciaron
emuladores, Vite, relay ni túnel; no se modificó su configuración, localhost ni
la URL registrada del webhook. No se inspeccionaron secretos ni pendientes
actuales, ni se hicieron escrituras al dataset demo del usuario. Sin build,
deploy, stage, commit, push, subdelegación, pagos reales ni transacciones nuevas
del proveedor.

**Archivos:** `functions/services/wompiProtocol.js`, `functions/wompi.js`,
`src/types/wompi.ts`, `src/utils/wompiWidget.ts`,
`src/components/WompiPaymentOption.tsx`, suites
`src/test/WompiPayments.test.tsx`, `src/test/WompiReturn.test.tsx` y
`tests/security-p0/wompi.test.cjs`. `wompiReturn.ts`, recargas, reglas, registry,
configuraciones y el resto del dirty anterior se conservaron. Smoke reproducible
fuera del repo: `$TMPDIR/opencode/wompi-widget-smoke.cjs` (directorio temporal
autorizado de esta sesión).

**Próximo paso:** recargar la app local. Si existe una pendiente propia, retomarla
desde el historial; el Widget usa sus importes/comercio/ambiente originales.
Cualquier prueba contra Sandbox real queda para una acción posterior del usuario;
los tests aquí no crearon ni cancelaron transacciones de su comercio.

## Bugfix: consultar el total no bloquea otros métodos — 2026-11-26

- **Causa:** «Ver total con Wompi» llamaba al create y tomaba el lock antes de
  mostrar el resumen. Ahora usa `getWompiQuote`, autenticado y de sólo lectura:
  no crea recargas, intentos, requests, locks, consumos ni ledger; no llama al proveedor.
- **Contrato:** responde únicamente `feeQuote`, `environment` y `quoteHash`.
  El digest vincula titular, tenant, base, COP, ambiente, versión y política.
  No es una firma ni una autorización: el servidor recalcula todo desde la
  configuración privada dentro de la transacción final. Todo NUEVO intento exige
  `expectedQuoteHash`; clientes anteriores sin aceptación fallan sin escribir.
  Retomar e idempotencia ya comprometida mantienen la cotización congelada,
  incluso legacy, rotación o deshabilitación; no exigen una cotización actual.
- **UI:** vista previa → resumen → «Continuar a Wompi por $… COP». Sólo ese
  último botón crea el intento y ejecuta `window.location.assign` con el enlace
  validado. Un ref bloquea doble clic antes del primer await. Reintentos inciertos
  conservan la clave; cambiar monto, método o cerrar descarta respuestas tardías.
  Una tarifa modificada pide revisar el total. Volver a QR desde el resumen no
  crea una pendiente. No se agregaron animaciones ni texto promocional.
- **Límite físico:** commit servidor y navegación del navegador no son atómicos.
  Si falla la navegación, se conserva el enlace para retomar y se informa la
  pendiente. No hay cancelaciones automáticas por cierre/visibilidad, ni se
  liberan los guards de pendientes reales. No se cancelaron pendientes anteriores.
- **Validación:** P0 + Wompi **70/70**, Auth/Firestore sintéticos aislados en
  `9098/8088`; snapshots completos sin cambios durante previews repetidos,
  QR posterior, digest/base/titular adulterados, cambio de tarifa/ambiente,
  concurrencia y replay/retomar sin escrituras. Frontend **64/64** (15 fixtures UI
  + 49 casos de grafo real/helper), incluyendo doble clic diferido, fallo de
  navegación, retry HTTP, sesión reseller y descarte tardío. Registry **14/14**
  con 50 rutas; Express **15/15**. TypeScript noEmit: **0 diagnósticos**, 39 fuentes
  y 163 imports locales. Sintaxis Node y diff check focalizado: PASS.
- **Runtime:** se reinició sólo API demo, PID `85623` → `29209`, con el helper
  y entorno existentes. Frontend y `/api/health`: **200**; POST sin Bearer a
  `/api/getWompiQuote`: **401**, `private, no-store`. Vite sirve el módulo nuevo.
  Emuladores demo y relay PID `1128` siguen activos. No se usó una cuenta del
  usuario para reproducir ni se escribió en su dataset; las creaciones de prueba
  fueron exclusivamente aisladas. Sin provider calls, pagos, build, deploy,
  stage, commit ni push. Engram no disponible: esta sección registra el cierre.
- **Archivos:** `functions/wompi.js`, `api/src/registry.js`,
  `src/components/WompiPaymentOption.tsx`, `src/components/RechargeModal.tsx`;
  suites Wompi P0/frontend, conteo P0 y contratos de registry/runtime.
  Próximo uso local: consultar total y volver a QR libremente antes del botón
  final; cualquier pendiente real anterior conserva su flujo de historial.

## Cargo de procesamiento opt-in — cierre local 2026-11-26

### Presentación de la recarga

El modal permite elegir QR/BRE-B o Wompi antes del monto, con selección por teclado y detalle de un solo método visible. QR/BRE-B identifica «Sin cargo de la tienda» y presenta saldo, cargo cero y total; Wompi informa que los cargos se consultan antes de pagar y muestra únicamente la cotización del servidor al pulsar «Ver total con Wompi». Cambiar de método conserva el monto y una cotización ya recibida sin crear solicitudes; una respuesta todavía en vuelo se descarta. Las condiciones de la recarga se pueden desplegar junto al botón de continuación, con un recordatorio visible sobre verificación y revisión del total. No se enlaza una política general inexistente.

**Implementado y validado sobre el working tree actual, HEAD `2e36444`.** Se
inspeccionaron primero status, diff y estas notas: había implementación parcial
de cargos. Se completó ese avance preservando el dirty ajeno, el diagnóstico de
credenciales, la sesión unificada y el helper de retorno sandbox. Engram no está
expuesto en las herramientas de esta sesión; este registro conserva la decisión,
las correcciones y el resumen de continuidad.

### Comportamiento y datos

- Política privada por tenant y ambiente en `feePolicies.test` / `.prod`:
  `payer: merchant|customer` (tienda/cliente), `rateBps`, `fixedFee`, `vatBps`.
  **Default: tienda**, incluso si no existe ese campo. No se activó la política
  ni se guardaron configuraciones/llaves en tenants del usuario.
- Referencia editable: 265 puntos básicos (2,65%), 700 COP y 1900 puntos básicos
  (19% de IVA de la comisión). No prueba el plan activo del comercio. Un texto
  «cambiar a este plan» no demuestra contratación o activación.
- El servidor valida enteros seguros, COP, base de 1.000 a 5.000.000 COP,
  porcentajes/fijo no negativos, fijo máximo 5.000.000 COP, IVA máximo 100% y
  comisión porcentual efectiva menor al 100%. Rechaza denominador cero/negativo
  y total en centavos inseguro. El formulario convierte texto decimal exactamente
  a unidades enteras; no redondea silenciosamente un porcentaje con tres decimales
  ni un fijo fraccionario. Cero en porcentaje, fijo o IVA es válido.
- Si paga el cliente: `T = ceil((B + F × (1 + IVA)) / (1 - r × (1 + IVA)))`.
  Se usa **BigInt**, con un único redondeo hacia arriba al peso. El porcentaje
  se aplica al total cobrado. Ejemplo: saldo **20.000**, cargo **1.512**, total
  **21.512 COP**; checkout firmado por **2.151.200 centavos**, terminados en `00`.
  Si paga la tienda: total = base y cargo al cliente = 0.
- `createWompiCheckout` calcula y congela `feeQuote` (versión de cálculo 1,
  moneda, base, cargo y total) y `feePolicy`. `configVersion` vincula la versión
  inmutable de comercio y política. El navegador no fija tarifas ni total.
  Retomar y replay de idempotencia usan el importe original aunque cambie la
  política, se rote el ambiente o se deshabilite Wompi. Cambiar el monto no
  transforma una pendiente: siguen aplicando el lock y las reglas originales.
- Un intento legacy sin cotización mantiene su importe y cargo cero. Retomar
  no lo migra ni escribe una cotización retroactiva. Al liquidar, el recibo puede
  registrar el desglose equivalente original. No hubo migración de pendientes.
- Flujo corregido de dos acciones: **Ver total con Wompi** sólo consulta el
  desglose del servidor; **Continuar a Wompi por $… COP** crea la pendiente y
  navega con aceptación explícita del total. Se identifica como cargo definido por la tienda.
  El frontend comprueba que URL firmada, total y base seleccionada coincidan.
- El webhook compara firma y total COP contra el proveedor y el intento privado;
  la transacción contable acredita **sólo la base**, una vez. Recibo y ledger
  conservan el desglose privado original, aun ante metadata pública alterada.
  Sandbox registra el resultado **sin saldo ni ledger monetario**. Continúan
  los guards de aprobación manual/IMAP y de ID de transacción único.
- Modal pendiente, historial cliente y listado/detalle admin distinguen saldo,
  cargo y total sólo para Wompi; legacy muestra cargo cero. QR/BRE-B mantiene
  sus importes, flujo y acreditación sin cargo.
- La configuración de cargos sólo vuelve al admin autorizado; disponibilidad
  cliente no publica políticas ni secretos, y checkout devuelve su cotización.
  Se mantienen secretos vacíos, prefijos y autorización server-side por tenant.
  También se corrigió una respuesta tardía de guardado de A que podía limpiar
  los campos de B o mostrar éxito en B después de cambiar de tienda.

### Fuentes y supuesto financiero

Consultadas públicamente el **2026-11-26**, sin API privada ni pagos:

- [Tarifa pública Plan Avanzado Agregador](https://wompi.com/es/co/planes-tarifas/plan-avanzado-agregador):
  **2,65% + 700 COP + IVA**, y tarifa especial Código QR **1%**.
- [IVA cobrado por Wompi](https://soporte.wompi.co/hc/es-419/articles/1500009288841):
  en el Modelo Agregador, **19% sobre la comisión** de cada transacción.
  No respalda inferir exención de ese IVA por ser persona natural o por no ser
  responsable del IVA de sus propias ventas. No se formula una conclusión fiscal
  general ni se agregan retenciones supuestas.

El cargo modela costos con la tarifa configurada; **no promete coincidir con la
comisión real de cada medio** del checkout alojado. No filtra medios ni distingue
crédito/débito a partir de `CARD`. La app no recibe datos de tarjeta. La autorización
contractual del traslado online no está confirmada: implementación local preparada
para Sandbox, sin afirmar permiso universal ni activación de producción.

### Activación manual posterior en la UI

1. Con el runtime recuperado y el admin de la tienda correcta, abrir
   **Configuración → Wompi opcional para esta tienda** y elegir **Sandbox**.
2. En **Quién asume el cargo**, elegir **El cliente**; revisar comisión porcentual,
   fijo COP e IVA sobre la comisión según el plan contratado. La referencia pública
   es editable. Producción conserva su propia política, inicialmente tienda.
3. Guardar Wompi. Si las llaves del mismo ambiente ya existen, dejarlas vacías
   las conserva; no ingresar llaves ficticias sobre configuraciones del usuario.
   Wompi debe estar habilitado y configurado para crear nuevos intentos.
4. La política se aplica **sólo a nuevas recargas**. En las ya iniciadas, usar
   **Retomar pago Wompi**: conserva el importe original. Para nuevas recargas,
   el primer botón sólo cotiza y el segundo crea la pendiente y lleva al checkout
   por el total visible. Estas acciones quedan para una prueba Sandbox iniciada por el usuario.

### Validación de esta continuación (sin build)

| Alcance ejecutado | Resultado |
|---|---|
| P0 + Wompi, handlers reales + Auth/Firestore demo aislados `9098/8088` | **64/64**, 55 anteriores + 9 de cargos |
| Frontend Wompi | **49/49**: 11 fixtures UI legacy + 38 casos con grafo real/helper y boundaries SDK/HTTP |
| API registry/handlers (Vitest de API) | **14/14** |
| Runtime Express existente (Node test) | **15/15** |
| TypeScript noEmit + imports locales reales | **0 diagnósticos**, 38 fuentes / 160 imports comprobados |
| Diff check focalizado y sintaxis del cálculo | PASS |

Casos: gross-up mínimo, ceros, unidades/overflow inválidos, total vs ledger base,
sandbox sin crédito, freeze/retomar/replay tras cambio de configuración, legacy,
duplicados, payload adulterado, aislamiento entre tenants/ambientes, QR intacto,
desglose antes de navegación, historial admin real y respuesta tardía de guardado.
El transporte externo Wompi se reemplaza por fixtures; no se consultó al proveedor.

Comandos reproducibles desde root (Node 22 y Java 21):

```sh
PATH="/usr/local/bin:$PATH" JAVA_HOME="/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home" /usr/local/bin/node tests/security-p0/run.mjs
/usr/local/bin/node tests/security-frontend/node_modules/vitest/vitest.mjs run --config tests/security-frontend/vitest.config.mjs src/test/WompiPayments.test.tsx src/test/WompiReturn.test.tsx
/usr/local/bin/node tests/security-frontend/check-contracts.mjs
NODE_PATH="$PWD/tests/security-rules/node_modules" /usr/local/bin/node --test tests/security-rules/runtime.test.cjs
# Desde api/, usando su runner Vitest:
/usr/local/bin/node node_modules/vitest/vitest.mjs run tests/registry.test.js --config vitest.config.js
```

La primera invocación del registry con `node --test` fue incorrecta: ese archivo
usa Vitest. Se ejecutó con el runner correcto, 14/14. El nuevo caso de admin
también requirió su QueryClientProvider real y fixture SDK de settings; se corrigió
el harness y la corrida final pasa sin esos errores. No se omitieron casos fallidos.
**No se ejecutó ni se afirma el gate histórico completo de 196 casos**: el filtro
frontend actual excluye los contratos antiguos de doble sesión, incompatibles con
el dirty previo de sesión unificada. Ningún workflow se modificó en esta sesión.

### Runtime y cierre de continuidad

- Ya al inicio no había listeners en `3000`, `3001`, `3011`, `8080`, `9099` ni
  `9199`. HTTP frontend/API/relay: conexión rechazada; el hostname guardado
  `undergraduate-briefing-warcraft-thanksgiving.trycloudflare.com` no resuelve DNS.
  Las configs temporales `ejstore-local-firebase.json` / `ejstore-local-vite.mjs`
  registradas en notas anteriores ya no existen en el directorio temporal.
  No puede certificarse runtime vivo ni recuperar su dataset en memoria desde
  esas notas. No se levantó un emulador vacío sobre el puerto del usuario ni se
  resembró, sustituyó el túnel o cambió el webhook registrado.
- Los tests sólo levantaron/cerraron sus propios procesos aislados. No se tocaron
  recargas, saldo, configuración ni credenciales de tenants del usuario; no hubo
  build, deploy, commit, push ni llamadas de pago.
- SHA256 finales preservados: `firestore.rules` **c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c**;
  `firebase.json` **e4ea492e6854e11bcb53980063a2b8490acefa9243b3c234adabaf8ff23ac8ba**.
- **Archivos relevantes:** `functions/services/wompiFees.js`, `functions/wompi.js`,
  `functions/recharges.js`, `src/types/wompi.ts`, `src/components/WompiAmounts.tsx`,
  `src/components/WompiPaymentOption.tsx`, `src/components/admin/WompiSettings.tsx`,
  modal/historial/admin recargas y sus tipos; pruebas en
  `tests/security-p0/wompi.test.cjs`, runner P0 (conteo estricto 64),
  `src/test/WompiPayments.test.tsx` y `src/test/WompiReturn.test.tsx`.
- **Siguiente paso:** recuperar el entorno demo anterior y su dataset/configuración
  por separado; luego opt-in manual y prueba Sandbox propia. Para release siguen
  pendientes revisión del dirty, plan/contrato verificados y prueba autorizada
  con proveedor. Esta validación local no demuestra un despliegue.

## Diagnóstico del 403 del checkout — 2026-11-25

- **Actualización con HTTP real, 22:52–22:54 UTC:** 12 GET al checkout público,
  sin submit ni API de pagos. La captura confirma CloudFront 403, pero su barra
  truncada no permite leer el retorno completo. No había Chrome con CDP activo;
  no se inspeccionaron sesiones personales ni se extrajo el enlace pendiente.
- Se mantuvieron iguales los cinco parámetros del checkout al variar sólo el
  retorno. Primer grupo: valores de ejemplo de la documentación oficial (no se
  presupone que constituyan una transacción válida). Segundo grupo: generador
  backend real con credenciales exclusivamente sintéticas y helper servido por
  Vite, ejecutado en Chrome instalado con contexto invitado aislado.

  | Comparación en `https://checkout.wompi.co/p/` | HTTP observado |
  |---|---|
  | Sin query / ejemplo sin retorno | 200 / 200 |
  | Ejemplo + retorno HTTP a 127.0.0.1 / localhost | 403 / 403 |
  | Ejemplo + retorno HTTPS externo | 200 |
  | Ejemplo sin retorno, nombre `signature:integrity` literal | 200 |
  | Ejemplo + retorno HTTP externo | 200 |
  | Ejemplo + retorno HTTPS a localhost / 127.0.0.1 | 403 / 403 |
  | Generador + helper corregido local / mismo enlace con retorno HTTPS externo | 200 / 200 |
  | Mismo enlace del generador + retorno HTTP loopback anterior | 403 |

- Los 403 devolvieron `Server: CloudFront`, `X-Cache: Error from cloudfront`,
  `Request blocked` y Request ID presente (omitido); los 200 devolvieron
  `Server: AmazonS3`, `X-Cache: Hit from cloudfront` y HTML con scripts. POP:
  `BOG51-P1`. **Disparador demostrado: destino loopback en `redirect-url`, incluso
  HTTPS.** HTTP por sí solo y el `%3A` del nombre de firma no lo dispararon.
  No se conoce el ID de regla WAF ni se validó el enlace completo del usuario.
- **Corrección:** `checkoutWithReturn` omite el retorno opcional únicamente en
  DEV + origin loopback + llave pública sandbox. Conserva todos los parámetros
  firmados y elimina cualquier retorno previo. Loopback fuera de DEV o con llave
  de producción/ausente se rechaza. Los dominios HTTPS externos conservan el
  retorno same-origin al historial. La UI explica cómo volver manualmente.
- **Verificación:** 35/35 pruebas focalizadas (25 retorno + 10 UI), TypeScript
  estricto noEmit con imports reales: cero diagnósticos. Chrome confirmó helper
  actual, parámetros firmados intactos y módulo UI 200 con aviso servido. Un HTTP
  200 sólo demuestra acceso al HTML; no valida comercio, firma ni pago.
- **Reintento:** volver a la tienda local, recargar y abrir Historial de recargas;
  en la misma pendiente elegir Retomar y luego Continuar. El enlace ya abierto
  que contiene retorno loopback seguirá bloqueado. Al terminar sandbox, volver
  con Atrás y Actualizar el historial. Retorno automático local requeriría un
  frontend público autorizado; el túnel POST-only del webhook no sirve para eso.
- **Continuidad:** sin escrituras de pagos/configuración, nuevas recargas,
  cancelaciones, lecturas de secretos, reinicios, túneles nuevos, build, deploy,
  commit ni push. Cambios previos preservados. Engram no disponible; esta nota
  registra causa reproducida, solución, evidencia y siguiente paso del usuario.

## Retorno del checkout al historial — 2026-11-25

- **Implementado localmente:** `WompiPaymentOption` agrega `redirect-url` al
  checkout firmado, sin cambiar referencia, importe, moneda ni firma. Se navega
  en la **misma pestaña**. El helper `src/utils/wompiReturn.ts` toma exclusivamente
   `window.location.origin` desde el componente; construye la ruta cerrada
  `/historial-recargas?v=<tenant>&wompi_ref=<reference>` sin aceptar destinos de
  querystring ni callbacks. Exige HTTPS; HTTP loopback sólo con `DEV`. No hay
  fallback de tenant ni una nueva configuración obligatoria del backend.
- La ruta canónica también existe para reseller en `App.tsx`. Una sesión
  vencida muestra login mediante el modal existente del Header, **en la misma
  ruta**, conservando tenant y referencia. No modifica el login administrativo.
- El historial espera auth y consulta el endpoint privado existente. Filtra la
  tienda resuelta y sólo asocia el aviso de retorno a una recarga Wompi propia.
  `id`/`status` del proveedor se ignoran: no consultan Wompi desde el navegador,
  no aprueban ni escriben saldo. Referencia desconocida da un aviso genérico.
  Cambiar cuenta/tienda oculta datos previos y descarta respuestas tardías.
- Si sigue pendiente, realiza hasta seis reintentos seriales (3, 6, 12, 15, 15,
  15 segundos), con cleanup, más el botón Actualizar y el refetch al volver a
  la pestaña. Distingue fallo de consulta, rechazo, aprobación y sandbox sin
  saldo real. Los reintentos cesan ante un estado final.
- **Documentación oficial revisada:** [Checkout, pasos 4–7](https://docs.wompi.co/docs/colombia/widget-checkout-web/).
  `redirect-url` es opcional; Wompi agrega `id`. El retorno es informativo, el
  webhook valida el pago. No se promete un salto automático inmediato para todos
  los métodos: seguir la opción de finalizar/volver del checkout si se presenta.
- **Pruebas de esta continuación:** 21 casos nuevos de helper/componentes reales
  con SDK/HTTP sintéticos + 10 Wompi UI + 26 API client = **57/57** focalizados.
  El runner aislado incluye `WompiReturn.test.tsx` y transforma Zustand para
  usar la misma copia de React. Ejecución reproducible de las dos suites Wompi:
  `node tests/security-frontend/node_modules/vitest/vitest.mjs run --config tests/security-frontend/vitest.config.mjs src/test/WompiReturn.test.tsx src/test/WompiPayments.test.tsx`
  (**31/31**). TypeScript estricto `noEmit` sobre checkout/helper/historial y
  sus imports reales: **0 diagnósticos**. No es validación de todo el dirty.
- **Runtime:** módulos actuales servidos 200; frontend, `/api/health`, relay y
  túnel health 200. Chrome headless, contexto invitado aislado, confirmó historial
  local de tenant demo y apertura del login conservando URL, sin errores JS.
  La primera URL de comprobación usaba por error el ID del proyecto como tenant;
  se corrigió usando la tienda demo documentada. No se usaron sesiones del usuario.
- **Próxima prueba manual:** preparar un enlace nuevo desde la web local. Si ya
  hay una recarga propia pendiente, usar Retomar; si no, crear una nueva prueba
  sandbox. El checkout previamente abierto sin `redirect-url` no se actualiza.
  Probar en el mismo navegador/equipo: localhost en otro dispositivo apunta a
  ese dispositivo. Producción usará el origin HTTPS desde donde se abra la web.
- **Continuidad:** Engram no está disponible. Se preservaron cambios previos;
  no se modificó backend, credenciales, configuración temporal ni URL registrada
  del webhook. No hizo falta reiniciar API/relay/túnel. No hubo build, deploy,
  commit, push, nuevos pagos ni simulaciones de aprobación. El retorno con Wompi
  real queda para la próxima prueba sandbox iniciada por el usuario.

## Continuidad: bloqueo frontend local corregido (2026-11-25)

- Se verificó el working tree actual: `firebase.ts`, `auth.ts` y `authStore.ts`
  usan autenticación unificada. `apiClient.ts` carecía del export requerido por
  `WompiPaymentOption`; al verificar runtime, Vite ya lo inyectaba como alias
  temporal sin validación de rol. Este hallazgo reemplaza la observación previa
  de que el módulo servido tampoco lo exportaba.
- Se agregó `customAdminCallable` explícito, esperando `authStateReady()` y
  usando únicamente el token y claims de la sesión actual para roles `admin`,
  `superadmin` o `reseller`. Rechaza ausencia/cambio de sesión, token vacío y rol
  ajeno al panel; no hay fallback de identidad. El backend conserva la autoridad
  sobre roles permitidos por endpoint y pertenencia al tenant. La ruta genérica
  de cliente conserva su comportamiento del working tree.
- Se quitó solamente la inyección del alias de
  `/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/ejstore-local-vite.mjs`;
  se preservaron las conexiones locales a emuladores. Vite recargó su config.
- Verificación sobre fuentes actuales: **36/36** tests focalizados
  (`apiClient.test.ts`, `apiClient.contract.test.ts`, `WompiPayments.test.tsx`).
  El contrato nuevo importa `apiClient.ts` y `firebase.ts` reales, reemplazando
  sólo SDK/HTTP; cubre roles, restauración/cambio de sesión, fallos de token y
  HTTP 401 sin reintento/fallback. Los mocks legacy de UI no son prueba de export.
  TypeScript estricto `noEmit`: **0 diagnósticos** para API client, opción Wompi
  y settings con sus imports reales, sin transformación ni alias en memoria.
- HTTP/module graph: API client, opción Wompi, settings y modal sirven **200**;
  ambos exports están presentes y el alias inseguro está ausente. Frontend y
  API health **200**; relay `/health` y túnel `/health` **200**. GET al webhook
  sandbox público devuelve **405**, esperado para la ruta POST-only.
- No se ejecutaron pagos, checkouts, nuevas recargas, escrituras de configuración,
  cambios de sesión del navegador, llamadas a Wompi, build/deploy/commit/push.
  No se modificaron reglas ni configuración de producción. API/relay/túnel no
  se reiniciaron. Engram no está disponible; esta nota conserva el resultado.
- Próximo paso del usuario: con **clientA**, abrir su recarga Wompi pendiente y
  elegir **Retomar pago Wompi**; no crear otra. El checkout extremo a extremo no
  fue ejecutado en esta corrección.

Fecha: **2026-11-25**. Rama `feature/landing-page`, HEAD al inicio
`45c2ba19599d6dca361e1d27ecc5257f3c367f20`.

Estado: **selección Wompi sobre HEAD verificada, GO para revisión de ese patch;
working tree completo todavía NO-GO** por dirty previo incompatible. **Sin activar Wompi,
sin credenciales reales, sin llamadas al API de Wompi, sin webhook registrado,
sin build/deploy/commit/push y sin cambios de infraestructura.** La consulta web
se limitó a documentación pública. Engram no estaba disponible; este documento
deja decisiones y resumen de continuidad en la convención existente `docs/`.
Se revisaron el registry de skills y los artefactos existentes de API, auth y
secretos; no había un cambio SDD específico de Wompi y no se inventaron artefactos.

## Decisiones y contrato

- **Un comercio propio por tenant.** No hay cuenta de plataforma, credenciales
  globales de fallback, reparto de fondos ni supuesto de subcomercios. Ausencia,
  deshabilitación o configuración incompleta oculta la nueva opción. QR/BRE-B
  continúa disponible, con sus recargas legacy sin campo `provider`.
- **Autorización:** los cuatro callables nuevos requieren Firebase Bearer.
  `saveWompiConfig` y `getWompiConfig` resuelven el tenant del claim de admin;
  superadmin debe indicar explícitamente el tenant seleccionado. No hay lectura
  de secretos desde el navegador. El GET de configuración devuelve sólo
  `enabled`, `configured`, `environment` y `publicKey`.
- **Titular:** `getUserRole` consulta claims de Auth en el servidor. Wompi exige
  un claim `tenantId` válido y un perfil propio coincidente; acepta roles
  `client`/`customer` y `reseller`. No toma la tienda del payload ni de la URL
  como autoridad. Los customers con tenant sólo en su documento mutable o sin
  claims continúan usando QR: no se hace backfill ni migración automática.
- **Almacenamiento privado:** `tenants/{tenantId}/secrets/wompi`, más versiones
  inmutables `secrets/wompi_{uuid}`. Guarda `publicKey`, `privateKey`,
  `integritySecret` y `eventsSecret`, con prefijos y ambiente coherentes. Las
  cuatro credenciales deben pertenecer al MISMO comercio; los prefijos validan
  ambiente, no prueban por sí solos la identidad del comercio. La verificación
  efectiva con credenciales reales queda para una etapa autorizada.
- **Rotación:** cada guardado crea una versión; el intento referencia la versión
  con la que se creó. Deshabilitar bloquea nuevos intentos, pero permite liquidar
  y retomar pagos ya iniciados, sólo por su dueño. La disponibilidad de un intento
  usa su versión congelada, aunque el comercio cambie de ambiente o se deshabilite.
  No elimina versiones ni registros financieros.
- **Intento autoritativo:** `wompi_intents/{reference}` conserva tenant, titular,
  colección beneficiaria, COP, importe en centavos, ambiente, llave pública y
  versión de configuración. Referencia aleatoria de 192 bits generada en server.
  `recharges/{reference}` es el registro visible, con `provider: 'wompi'`.
  Ningún secreto se copia a ese registro ni al documento público del tenant.
- **Creación/idempotencia:** `createWompiCheckout` reutiliza los límites exactos
  de recargas (`RECHARGE_MIN`/`RECHARGE_MAX`), valida enteros seguros y multiplica
  por 100 para COP. Requiere idempotency key; `wompi_requests/{sha256(uid:key)}`
  y el lock existente `recharge_locks/{uid}` serializan el alta. QR pendiente
  bloquea Wompi y viceversa. La consulta legacy se hace fuera de la transacción,
  como QR; hacerla dentro produjo un conflicto real de locks en el emulador y
  se corrigió. Retomar acepta sólo un intento pendiente propio por ID, sin
  importe ni beneficiario del navegador. Replay de una clave con otro importe
  o de un intento finalizado falla.
- **Checkout:** enlace a `https://checkout.wompi.co/p/` con los cinco parámetros
  oficiales y firma SHA256 server-side. Es Web Checkout sin SDK, widget, script,
  iframe ni nueva dependencia. Ahora usa la misma pestaña y retorno al historial;
  la URL se valida también en frontend. No cambia CSP. Una política de navegación
  impuesta fuera del repo deberá verificarse en la futura prueba de dominio;
  no requiere agregar permisos `script-src`/`frame-src` de Widget.
- **Browser:** ni retorno, querystring, callback ni botón de admin acredita saldo.
  El historial y el modal permiten retomar; al volver a la pestaña se conserva
  el refetch existente. Cambios de tenant/importe descartan respuestas tardías.
  En la selección limpia el modal de HEAD ofrece el checkout nuevo y el historial
  permite retomar/refetch; la vista adicional de pending del modal pertenece al
  dirty anterior y no se incorporó completa al patch.
- **Dos sesiones:** configuración Wompi usa `customAdminCallable`; checkout usa
  cliente o panel explícito para reseller, sin fallback de una sesión a otra.
  Los wrappers de historial/verificación aceptan `panel` booleano (default cliente).
  Un fallo de disponibilidad muestra un error aislado y persistente al editar
  importe; no presenta el fallo como configuración deshabilitada ni bloquea QR.

## Webhook y acreditación

Rutas públicas explícitas, fuera del dispatcher autenticado:

```text
POST /api/wompi/events/test
POST /api/wompi/events/prod
```

1. El cuerpo es el evento oficial, **sin** envelope `{data: ...}` de callable.
   La referencia sirve para buscar el intento privado; nunca se acepta un
   tenant del evento, URL o querystring para seleccionar credenciales.
2. Verifica evento `transaction.updated`, ambiente esperado y checksum sobre
   valores de `signature.properties`, en su orden, más `timestamp` y secreto
   de eventos. Extracción mediante propiedades propias, sin claves de prototipo,
   sólo paths acotados de `transaction` y valores escalares. Exige cobertura de
   ID, estado e importe; permite propiedades adicionales y orden dinámico.
   Compara hex normalizado con `timingSafeEqual`. No necesita raw body.
3. La firma oficial de ejemplo **no cubre referencia ni moneda**. Por eso SIEMPRE
   consulta la transacción desde backend con la llave privada de esa versión:
   `https://sandbox.wompi.co/v1/transactions/{id}` o
   `https://production.wompi.co/v1/transactions/{id}`. Hosts fijos, ID restringido,
   timeout 10 s, límite de respuesta, sin redirects ni proxy. Errores de Axios
   no se propagan ni se registran porque contienen Authorization.
4. Compara ID, referencia, importe exacto, COP y estado entre evento, respuesta
   privada e intento. Si hay llave pública en `merchant.public_key` o en
   `merchant.id` con prefijo `pub_`, exige coincidencia. No inventa un campo de
   comercio obligatorio ausente del ejemplo oficial de consulta. La consulta
   privada y la firma del comercio son ambas obligatorias.
5. `PENDING` no acredita. `DECLINED`/`ERROR`/`VOIDED` finalizan rechazadas sin saldo.
   Sólo `APPROVED` puede aprobar. Sandbox finaliza como `sandbox_approved`:
   **sin saldo real y sin ledger monetario**. UI cliente/admin lo identifica.
6. Usa `settleRechargeTransaction`: guard pending, estado privado y público,
   saldo, ledger determinista `balanceTransactions/{rechargeId}`, consumo
   `wompi_payment_consumptions/{sha256(environment:transactionId)}` y liberación
   de lock en UNA transacción, con todas las lecturas antes de escribir.
   El ID de transacción no puede pagar otra recarga en el mismo ambiente.
   Beneficiario fijado al crear: customer o reseller propio, tenant coincidente.
7. La misma función impide aprobar/rechazar manualmente Wompi sin confirmación,
   incluso si alguien altera/elimina el campo público `provider`. IMAP no se
   ejecuta para estas recargas. QR conserva aprobación manual/IMAP anteriores.
8. Retries duplicados verificados son 200 sin nuevo crédito. Timestamp entero
   firmado, sin ventana de reloj estrecha: el proveedor documenta reintentos
   hasta 24 h; la protección de replay es consumo+estado+ledger persistentes.
   Los eventos inválidos usan respuesta genérica 400 y los fallos del API de
   consulta 503. La notificación determinista se escribe fuera de la transacción;
   su fallo no vuelve a ejecutar una acreditación.

No implementa devoluciones/chargebacks ni reversión de créditos finales. Esas
operaciones necesitan un flujo financiero separado; no se infieren del retorno
del checkout ni se inventan a partir de un evento tardío.

## Documentación oficial verificada

Consultada por HTTPS el **2026-11-25**, sin usar APIs privadas:

- [Widget & Checkout Web](https://docs.wompi.co/docs/colombia/widget-checkout-web/):
  Web Checkout `/p/`, cinco parámetros, firma
  `SHA256(reference + amountInCents + currency + integritySecret)` sin expiration,
  checkout definido por llave pública y retorno sólo informativo.
- [Eventos](https://docs.wompi.co/docs/colombia/eventos/): formato del payload,
  `environment: test|prod`, checksum de propiedades+timestamp+eventsSecret,
  propiedades variables y 3 reintentos (30 min, 3 h y 24 h).
  **Errata comprobada del ejemplo:** la cadena publicada
  `1234-1610641025-49201APPROVED44900001530291411prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z`
  produce `5a18ec5e8fdb7df463e9f94774cba8f583ba21bd04a09ceff2ea68a4bc0aefbe`
  tanto en Node crypto como en Python hashlib, no el `3476DDA...` impreso.
  El test rechaza la firma inconsistente y acepta el digest calculado de forma
  independiente. No hay excepción para ejemplos ni relajación de SHA256.
- [Ambientes y llaves](https://docs.wompi.co/docs/colombia/ambientes-y-llaves/):
  bases sandbox/production y prefijos `pub_`, `prv_`, `events`, `integrity`.
- [Seguimiento de transacciones](https://docs.wompi.co/docs/colombia/seguimiento-de-transacciones/):
  estados y consulta por ID exclusivamente con llave privada desde backend.
- [Transacciones](https://docs.wompi.co/docs/colombia/transacciones/):
  GET por ID con Bearer privado y campos de respuesta. La sección específica
  de autenticación/GET prevalece sobre snippets auxiliares inconsistentes de
  esa página que aún mencionan una llave pública.

## Verificación ejecutada (offline, sin build)

Node **22.16.0** (`/usr/local/bin/node`), npm **10.9.2**, Java **21**.
La nueva verificación se ejecutó en `wompi-clean-head` (ruta completa abajo),
extraído con `git archive HEAD`, sin symlinks a fuentes del working tree.
Se instalaron los CUATRO paquetes aislados con `npm ci --ignore-scripts
--no-audit --no-fund`, usando sus locks de HEAD sin modificaciones. No se instaló
root, API ni functions. Firebase CLI **15.15.0**, emulador **1.20.4** existente.
P0 resuelve Express desde el paquete aislado de rules mediante `NODE_PATH`;
no depende de un `api/node_modules` accidental.

```sh
export PATH="/usr/local/bin:$PWD/tests/security-tools/node_modules/.bin:$PATH"
export JAVA_HOME="/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home"
node tests/security-p0/run.mjs
node tests/security-rules/manual-validation.mjs
python3 tests/security-tools/check-workflow.py
```

| Gate | Resultado observado |
|---|---|
| P0 + Wompi | **55/55**: 25 regresiones previas y 30 nuevas; Auth/Firestore reales de emulador demo |
| Rules candidato | **29/29**: 28 existentes y matriz server-only Wompi para anónimo, cliente, reseller, admin y superadmin; matriz repetida también con reglas auditadas pre-CONTRACT SHA `c24b7c5...` |
| Frontend | **83/83**: **65 históricos intactos + 10 Wompi legacy + 8 Wompi de contratos reales** |
| Handlers/registry | **14/14**, tabla exacta de 49 rutas callable; webhook separado |
| Runtime existente | **15/15**, Express real con boundaries sintéticas |
| HTTP Wompi | Incluido en 55/55: Express+middleware+handler real, sin Bearer en webhook, Bearer/no-store en callables, firma inválida, duplicado y ambiente incorrecto |
| Readiness | Inspección read-only completada; artefactos existentes obsoletos, publicación NO-GO |
| TypeScript | **0 diagnósticos**, `noEmit`, 36 fuentes y **155 imports locales**; cierre ampliado a modal, configuración e historiales Wompi |
| YAML offline | PASS: sólo dispatch, contents read, cuatro locks exactos, cinco gates + P0, sintaxis Bash válida |

**Total: 196 casos = 147 históricos + 49 nuevos.** Parsers exigen conteo exacto,
cero fallos y cero skipped/cancelled/todo. El checker noEmit vuelve a ser
obligatorio en el wrapper seleccionado. Los ocho contratos Wompi usan módulos
reales de API client, Firebase init, stores, marketplace, modal e historial;
sólo simulan SDK externo y HTTP. Los diez tests originales con mocks internos
quedan identificados explícitamente como fixtures legacy, no evidencia de imports.

Todos los casos ejecutados terminaron con **0 skipped/cancelled/todo**. Las
pruebas no contactan Wompi: reemplazan únicamente su transporte de salida con
fixtures sintéticas basadas en docs. Se comprobaron firma inválida, alteración
de campos firmados/no firmados, tenant/ambiente/comercio incorrectos, concurrencia,
replay, carrera manual/webhook, beneficiarios y rollback, config por tenant,
sandbox sin saldo, QR sin proveedor, retomar checkout y UI sin scripts externos.

**Alcance frente a dirty previo:** la primera corrida de esta integración fue
45 casos (35 del working tree + 10 Wompi), sin los 30 contratos de HEAD. Esa
corrida NO justificaba compatibilidad histórica. La continuación reconstruyó
ambos proyectos desde HEAD en el snapshot y repitió los 147 históricos completos.
El archivo de los 30 contratos históricos sólo tiene inserciones: ningún caso
anterior fue eliminado/reemplazado. Locks, setup SDK, fuentes dual-session y
todos los archivos de HEAD no seleccionados son byte-idénticos en el snapshot.

El árbol local sigue mezclado: su `firebase.ts`/`apiClient.ts` previos eliminan
las identidades/exports duales (`adminAuth`, `customAdminCallable`) que Wompi
ahora usa correctamente sobre HEAD. No se restauraron esos archivos ajenos.
Tampoco se reemplazó wholesale la configuración dirty de tests. **No ejecutar
`git add` de archivos completos ni interpretar estos verdes como validación
del working tree completo.** La unidad revisable es el patch seleccionado.

El cierre ampliado detectó tres argumentos SMTP obsoletos en Settings de HEAD;
la selección elimina sólo esos argumentos (wrappers ya usan sesión admin),
conservando `adminDb`, QR y el resto de Settings. No agrega cambios SMTP del dirty.

El workflow `security-compatibility.yml` sigue siendo **sólo workflow_dispatch**;
usa los mismos runners, ahora con Wompi. No se inició ninguna corrida remota.
Los manifiestos históricos/selección no se regeneraron ni se usaron como prueba
de fuentes nuevas; readiness calcula hashes actuales sin escribir bundles.

## Archivos de la selección revisable (28)

```text
functions/services/wompiProtocol.js                 nuevo
functions/wompi.js                                  nuevo
functions/recharges.js
api/src/app.js
api/src/registry.js
api/tests/registry.test.js
src/components/WompiPaymentOption.tsx               nuevo
src/components/admin/WompiSettings.tsx              nuevo
src/components/RechargeModal.tsx
src/pages/admin/Settings.tsx
src/pages/admin/Recharges.tsx
src/pages/recargas/HistorialRecargas.tsx
src/types/index.ts
src/types/marketplace.ts
src/services/marketplace.ts                         sólo wrappers de recargas
src/test/WompiPayments.test.tsx                     nuevo
tests/security-p0/boundaries.cjs
tests/security-p0/wompi.test.cjs                    nuevo
tests/security-p0/run.mjs
tests/security-rules/candidate.test.mjs
tests/security-rules/runtime.test.cjs
tests/security-rules/manual-validation.mjs
tests/security-frontend/vitest.config.mjs
tests/security-frontend/check-contracts.mjs          cierre Wompi noEmit
tests/security-frontend/contracts.test.tsx           +8; 30 previos intactos
tests/security-tools/check-workflow.py              reconoce P0 estricto
.github/workflows/security-compatibility.yml
docs/wompi-local.md                                nuevo
```

Parches localizados mediante `apply_patch`, sin limpiar/restaurar el working tree
ajeno ni recrear archivos previamente eliminados. No hay nueva dependencia.

Revisión: el patch se aplica sin errores/whitespace sobre un SEGUNDO git archive
limpio; sus 28 archivos coinciden byte a byte con el snapshot probado. El índice
continúa vacío. Los siguientes SHA256 del working tree coinciden con el inicio:

```text
firestore.rules              c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c
firebase.json                e4ea492e6854e11bcb53980063a2b8490acefa9243b3c234adabaf8ff23ac8ba
firebase.security-rules.json  969272fc6806669f0d742f8a9eaca9bc2641034b9360a2d306034637d27cac7d
```

Readiness de la corrida anterior en working tree: manifiesto de 50 entradas
`30a783f30773671b94f7f4d10d598b54ad5ec378685d701b77a1a8238e2c1cb1`.
El fingerprint de subconjunto de CONTRACT no incluye Wompi; no se lo presenta
como evidencia de la integración. Ninguno de estos hashes prueba un despliegue.

### Evidencia temporal de esta continuación

Base aprobada: `/var/folders/zq/6h6qz_616b371m8v3q93wklh0000gn/T/opencode/`.

- `wompi-clean-head/`: snapshot probado de HEAD + selección.
- `wompi-reviewed.patch`: patch mínimo aplicable sobre HEAD, incluidos archivos nuevos.
- `wompi-manifest.json`: los 28 paths con SHA256 seleccionado y SHA256 del working
  tree, para distinguir fuentes mixtas de las probadas.
- `wompi-selection.py`: reconstruye sólo esa selección; no escribe el repo/índice.
- `wompi-proof.py`: segundo archive, apply/reverse check, igualdad de archivos
  seleccionados/no seleccionados, contratos históricos sin remociones e índice vacío.
- `wompi-gate.py`: captura la salida completa y comprueba el exit code.
- `wompi-full.log`: gate completo, SHA256
  `c83157f518ace9beff22e700c17457b786fc688db294b697c39eeab0ecc79a08`.
- `wompi-frontend.log`: repetición tras ajuste de error persistente/refetch,
  SHA256 `75ed7980096ea2eef2e32d220e890e82e5fc59cde589403691925a84594ef489`.
- `wompi-p0.log`: P0 final, SHA256
  `df063ad5b1e72bb3b18c68fd0e1dc075ac465afc5e73937564b346cf268e7d23`.
- `wompi-workflow.log`: checker offline, SHA256
  `d152b128654595360d53f94ddd0de59b03d6f80d1502e5798190a8f44e8b7911`.

Fingerprint de las 27 entradas seleccionadas excluyendo este documento (JSON
de path+sha256 ordenado, serialización documentada en `wompi-proof.py`):
`13f4c8df86a78efd08503a2a2b3d6f4f416269d71423fc867ae38da0dbab78f1`.
Los archivos temporales son evidencia local recuperable mientras exista ese
directorio, no artefactos publicables ni nuevos documentos en el proyecto.

## Próximos pasos autorizables (no ejecutados)

1. Revisión humana del patch limpio ya reconstruido; incorporar únicamente esa
   selección mediante una operación futura explícitamente autorizada. El dirty
   completo no está listo para commit. Resolver artefactos bajo NEVER BUILD.
2. En una futura publicación autorizada: API primero; frontend después, conservando
   opt-in ausente/deshabilitado por defecto. Frontend con API anterior simplemente
   conserva QR y muestra error aislado si la disponibilidad Wompi falla.
3. Configurar únicamente el tenant cuyo comercio fue aprobado. Verificar los
   claims autoritativos de sus titulares sin migrar/bloquear al resto de usuarios QR.
4. Sandbox con credenciales propias y URL de eventos `/test`, comprobando el
   comercio, respuesta real del GET privado y que las pruebas no acreditan saldo.
   Esto aún **no se probó contra Wompi** por falta de credenciales/autorización.
5. Sólo tras validación y autorización posteriores, configurar el comercio de
   producción y webhook `/prod`; no existe activación automática.

## Resumen de continuidad

- **Goal:** integrar Wompi opcional por tenant sin reemplazar QR ni debilitar crédito.
- **Instructions:** sin subdelegación, build, publicación, commits, dinero real,
  secretos reales, cambios de infraestructura ni lectura de datos de producción.
- **Discoveries:** firma de ejemplo no cubre referencia/moneda; GET privado es
  obligatorio; checksum impreso del ejemplo oficial inconsistente (Node/Python);
  configuración admin usaba sesión cliente; UI no permitía retomar tras disable;
  dirty anterior había quitado 30 contratos y exports duales. Se preservó ese dirty.
- **Accomplished:** selección de 28 archivos sobre HEAD, 196/196 (147 históricos
  intactos), noEmit/import graph real, secretos denegados también pre-CONTRACT,
  aislamiento Express sin root installs, rotación+disable+resume verificados,
  error Wompi persistente sin bloquear QR y patch comprobado en segundo archive.
- **Next Steps:** GO revisión del patch; working tree completo y producción NO-GO.
  Integrar selección de forma autorizada y futura prueba sandbox; no activar todavía.
- **Relevant Files:** listado exacto anterior.

Los pendientes de seguridad previos siguen pendientes: no se desplegó CONTRACT,
la exposición previa de reglas en producción no quedó resuelta por Wompi, y una
allowlist de `From` IMAP no autentica por sí sola al remitente. No se afirma que
producción sea segura ni que Wompi esté en vivo.

## Diagnóstico local del guardado — 2026-11-25

- **Goal:** resolver el rechazo genérico de `saveWompiConfig` sin inspeccionar
  credenciales reales ni modificar configuraciones de usuarios.
- **Discoveries:** la documentación oficial de Ambientes y llaves confirma
  `pub_test_`, `prv_test_`, `test_integrity_`, `test_events_` y sus equivalentes
  `prod`. No corresponde invertir los prefijos. El error anterior agrupaba
  campos faltantes, formato y ambiente incorrectos; además, contaba `prod` como
  una credencial y rechazaba una configuración vacía deshabilitada en ese ambiente.
  No se determinó cuál era el campo del intento original: no se leyó su payload.
- **Accomplished:** diagnóstico por campo y ambiente, sin incluir valores recibidos;
  rechazo explícito de tipos incorrectos; preservación de secretos vacíos y trim
  exterior; corrección del guardado vacío deshabilitado en ambos ambientes.
  El formulario muestra prefijos esperados según el ambiente. Se mantienen
  las cuatro credenciales obligatorias para la primera configuración completa,
  incluso deshabilitada; cambiar de ambiente requiere reemplazarlas todas.
- **Tests:** P0 + Wompi **55/55**, incluidos escenarios ampliados de configuración
  y respuestas HTTP 400/200; emuladores aislados 8088/9098, proyecto demo-ejstore-p0,
  transporte del proveedor reemplazado y red externa bloqueada. UI **10/10**,
  payload exacto, mensaje accesible y secretos conservados tras fallo/limpiados tras
  éxito. TypeScript noEmit enfocado: cero diagnósticos, aplicando en memoria el
  alias de API client que ya usa el Vite local temporal (el dirty no exporta
  `customAdminCallable`; no se modificó ese archivo).
- **Runtime:** se recargó sólo API PID 78854, nuevo PID 71339. Health 3000/3001 OK.
  Un tenant y un usuario Auth sintéticos temporales confirmaron por Vite 3000
  un HTTP 400 con `Falta Llave pública`, sin escrituras de configuración; ambos
  fueron eliminados individualmente. No se consultaron secretos de usuarios.
  Relay 63323 y cloudflared 63473 continuaron activos y no se cambió hostname.
- **Next Steps:** reintentar el guardado desde el formulario con las cuatro
  credenciales del ambiente elegido; si falla, usar el nuevo diagnóstico por campo.
  No se afirma validación ni guardado de credenciales reales. Sin build, deploy,
  commit, push, pagos ni llamadas al proveedor. Engram no disponible.
- **Relevant Files:** `functions/services/wompiProtocol.js`, `functions/wompi.js`,
  `src/components/admin/WompiSettings.tsx`, `src/test/WompiPayments.test.tsx`,
  `tests/security-p0/wompi.test.cjs`. Scripts de diagnóstico, noEmit y recarga
  quedan fuera del repo bajo el directorio temporal autorizado de OpenCode.
