# Wompi: rechazo seguido de otro intento — investigación y corrección local

2026-12-03 (registro 14:19 UTC): **VALIDACIÓN FUNCIONAL REPORTADA POR USUARIO**: informa éxito de la prueba Wompi y de la recarga anterior, sin problemas; no verificada independientemente en esta sesión ni repetida con nuevos pagos.

## Actualización de alcance — 2026-12-02

El usuario informa que el hotfix API ya está en producción, aún sin commit. Esta
sesión no hizo consultas remotas para recertificarlo. Las menciones posteriores de
publicación pendiente describen el estado histórico de la investigación del01/12.
Fuente del hotfix21 y copy20 se conservan e integran con routing30 en unión60;
autoridad próxima `delivery-selection-review.json:integrationClosure.exactDelta`.
Gate integral local final PASS (backend588/API75/P096/contratos240/frontend581).
Las rutas nuevas/SEO siguen LOCALES, sin build ni deploy de esta integración;
GO solicitar commit selectivo60, release nuevo NO-GO. Ver cierre vigente en
`delivery-closure.md`. No se repitieron conciliaciones, pagos ni operaciones reales.

## Estado del incidente

### Cierre de la conciliación puntual autorizada — 20:29 UTC

**CONCILIADA y comprobada con lecturas nuevas.** Esto resuelve esta operación;
**el defecto de producción sigue pendiente de publicación del parche local.**

Referencia exacta: `wompi_d076e67eef0b06fe0ae2ed59a8dfdc616c9e7161b454ba37`.
Tenant `ej`. No se incluye identidad personal ni credenciales en este reporte.

| Evidencia revalidada antes de escribir | Resultado |
| --- | --- |
| ID anterior | `1614888-1796154436-45827`, `DECLINED`, finalizado 19:47:53.491 UTC |
| ID conciliado | `1614888-1796154639-13249`, `APPROVED`, finalizado 19:51:27.638 UTC |
| Ambos GET privados oficiales | Referencia exacta, 189.300 centavos COP, producción, comercio y versión original coincidentes |
| Autoridad local | Auth actual habilitado y rol compatible; membresía servidor/cliente/tenant consistentes; beneficiario `customers` original |
| Base / total congelados | 1.000 / 1.893 COP; se acredita sólo la base |
| Precondiciones financieras | Rechazo vinculado al primer ID, sin asiento por referencia ni consumo del segundo ID; rechazo legacy conservado |

Se invocó **una sola vez** `settleRechargeTransaction` del source local, directamente,
sin handler de webhook, retorno ni notificaciones. Su `runTransaction` quedó
limitado a cinco rutas exactas: intento, recibo `recharges`, consumo global del ID
aprobado, asiento determinista `balanceTransactions/{reference}` y cliente titular.
Se comprobó que se encolaran exactamente esas cinco escrituras distintas. No había
lock que limpiar. `authorize` releyó membresía, tenant, versión original, importes,
estados, consumos y búsqueda inversa de asientos dentro de la transacción.
La operación usa el incremento atómico del servicio; no fuerza un saldo final.

| Prueba independiente posterior al commit de Firestore | Resultado |
| --- | --- |
| Saldo leído dentro de la transacción → saldo posterior | **1.200 → 2.200 COP**, incremento **1.000 COP** |
| Intento / recibo app | Ambos `approved`, vinculados al segundo ID |
| Ledger por referencia | **1** asiento determinista, base 1.000, titular/tenant correctos |
| Consumo global del ID aprobado | **1**, `status: APPROVED`, `credited: true` |
| Primer intento | Consumo de rechazo **sin cambios**; ID, estado previo y `DECLINED` preservados en `previousPaymentAttempts` de intento y recibo |
| Procedencia | `reconciliation.source: administrative_provider_verification`, `method: provider_get`, ambos IDs y fecha de verificación; no se inventó un webhook firmado |
| Segunda comprobación de idempotencia | Lecturas nuevas, `NOOP_CONFIRMED`; sin otra llamada de liquidación ni escrituras adicionales |

La única mutación productiva de esta sesión fue esa transacción Firestore.
Wompi recibió exclusivamente GETs. Sin cobros, refunds, mensajes, OTP, cambios de
Auth/roles/membresía/configuración ni otras conciliaciones. La herramienta puntual
está fuera del repo, en el directorio temporal autorizado, como
`wompi-authorized-single.cjs`; por defecto sólo lee y restringe su selector de
escritura a esta operación. No forma parte del source a publicar.

### Investigación inicial histórica, anterior a identificar el segundo ID

Investigación del 2026-12-01. **La corrección es local; no está publicada.**
HEAD local comprobado: `220a854`. Baseline operativo informado por el usuario:
SPA `index-EritPsLC.js`, release `1796153943188000`, Hosting
`5aa747e6a98dbde3`; API `dpl_4D7sSqsCcZGSz3HkULvXBcXDXWcH` sobre
`220a854`. No se reconstruyó ni se publicó ningún artefacto en esta sesión.

### Evidencia de la investigación inicial, exclusivamente de lectura

Se resolvió sólo la identidad autorizada mediante búsqueda administrativa exacta,
sin listar usuarios. Se consultaron como máximo ocho intentos de su titular,
tenant `ej` y base 1.000 COP, proyectados a metadata financiera; se filtró la
ventana del incidente del 1 de diciembre. La consulta inicial con rango temporal
no pudo ejecutarse por índice ausente; se usaron igualdades acotadas y filtro
temporal en memoria. No se creó un índice ni se amplió la búsqueda a otras cuentas.

| Evidencia | Resultado comprobado |
| --- | --- |
| Referencia, sólo sufijo | `…61b454ba37` |
| Creación del intento | 19:45:51.953 UTC |
| Base / total congelado | 1.000 / 1.893 COP |
| Transacción conocida, sólo sufijo | `…154436-45827` |
| GET privado de esa transacción | `DECLINED`; ID, referencia, importe, COP, ambiente y comercio coinciden |
| Finalización en Wompi | 19:47:53.491 UTC |
| Recibo e intento de la app | `rejected`, persistido 19:49:54.832 UTC |
| Asiento contable de esa referencia | No existe |
| Saldo leído | 1.200 COP, igual al valor previo informado |

No se consultaron tarjetas, teléfonos ni datos personales del pagador. Las
credenciales administrativas y la versión original de credenciales Wompi se
mantuvieron en memoria; no se imprimieron ni persistieron. El único método
financiero remoto utilizado fue **GET de la transacción ya identificada**. No se
invocaron handlers de conciliación de producción ni se hicieron escrituras.

**En esta primera lectura el segundo pago todavía no estaba correlacionado.** No apareció
un segundo intento de la app en la consulta acotada ni quedó su ID en el intento
conocido. Esto NO prueba que el proveedor no haya recibido dinero y tampoco
permite declarar `PAID_UNCREDITED` confirmado. Hace falta únicamente el ID
existente de esa segunda transacción para hacer otro GET de lectura y comparar
su referencia, total, ambiente, comercio y asiento.

Logs de la API, filtrados a `/api/wompi/events/prod` y 19:45–19:56 UTC, máximo
40 resultados: un request `200` con `wompi_webhook_verified` a las
19:49:54.406 UTC y otro `400` con `wompi_webhook_rejected/invalid_event` a las
19:51:28.405 UTC. Los diagnósticos disponibles no incluyen el ID de transacción
ni una causa más precisa. No atribuir el 400 a la segunda aprobación sin prueba.
No se guardaron headers, payloads ni mensajes completos de los logs.

La pantalla rota del proveedor reportada en la captura es un problema visual
distinto. Su causa interna no está determinada; no hay evidencia para atribuirla
al CSS de la tienda.

## Defectos de código reproducidos

1. `settleRechargeTransaction` trataba el primer resultado como final del checkout:
   ante un ID distinto después del rechazo devolvía «La recarga ya fue procesada».
2. `reconcileWompiPayment` retornaba inmediatamente para cualquier estado terminal
   y prefería un locator anterior al ID nuevo del retorno. No podía recuperar
   una aprobación legítima posterior de la misma referencia.
3. El historial sólo verificaba IDs de retorno cuando la fila decía `pending`.
   La UI podía tomar un rechazo anterior como respuesta para otro intento.
4. Reabrir la configuración congelada conserva referencia/firma, pero no prueba
   que Wompi vaya a reutilizar una transacción. Por eso recuperar estado y volver
   a enviar un checkout son acciones distintas.

**Reproducción roja:** las seis regresiones iniciales fallaron con el backend
anterior; las 80 pruebas existentes pasaron. Es evidencia del defecto de código,
no una certificación de la secuencia exacta de las dos operaciones reales.

## Corrección implementada

- Cada ID verificado queda identificado por el consumo global existente
  `hash(environment:transactionId)`, ahora con estado y marca de acreditación.
  No se relajan referencia, total congelado, moneda, comercio, tenant, titular,
  firma ni versión original de credenciales.
- Un rechazo pertenece a un intento del proveedor. Una aprobación atribuible,
  verificada servidor a servidor, puede resolver una referencia previamente
  rechazada/fallida/vencida. Se conserva un máximo de **un asiento y una
  acreditación de la base por referencia**, atómicos con el consumo.
- Una aprobación registrada nunca se degrada por rechazo atrasado. Se toleran
  recibos legacy de rechazo sin el nuevo campo de estado del consumo.
- Otra transacción realmente aprobada para una referencia ya acreditada queda
  registrada con `credited: false` y `reconciliationRequired: true`. El historial
  y la vista de pago piden revisión de soporte: no se afirma que ambos cobros
  estén entregados. No hay crédito extra ni reembolso automático.
- Una liquidación tardía sólo libera el lock si todavía pertenece a su propia
  referencia; no borra la protección de una recarga nueva pendiente.
- Un ID explícito del retorno se verifica incluso si la fila anterior estaba
  rechazada. El lease conserva el límite entre pestañas; una consulta pendiente
  por lease, timeout o fallo de proveedor nunca certifica el rechazo de ese ID.
- «Retomar» y «Consultar estado del pago» observan el pago existente; no vuelven
  a abrir el Widget ni navegan a otro formulario de cobro. El backend marca
  `resumeOnly` los replays idempotentes y las recuperaciones por referencia.
  Sólo la primera creación confirmada entrega el checkout al proveedor.
- Un error HTTP incierto conserva el ID de operación en `sessionStorage`, por
  scope y monto, incluso al volver/recargar. No guarda credenciales ni resultados
  financieros. Una aprobación confirmada libera ese ID para una futura recarga
  intencional por el mismo monto. El retry explícito tras rechazo rota la clave
  y requiere nueva cotización/confirmación, con referencia nueva del servidor.
- El callback del Widget y los parámetros del navegador continúan siendo sólo
  locators, nunca autoridad para aprobar. IDs nuevos durante una consulta en
  curso esperan su finalización y luego se verifican, sin heredar su resultado.

### Decisión y costo de recuperación conservadora

La opción implementada prioriza no enviar un segundo pago cuando es incierto si
el checkout anterior llegó a ejecutarse. Si se perdió la primera respuesta HTTP
o el Widget nunca abrió, la recuperación puede requerir soporte aunque todavía
no exista una transacción del proveedor. No se libera automáticamente la
pendiente para permitir otro cobro.

Una futura reanudación editable necesitaría prueba inequívoca de que no hubo
envío o un protocolo de intentos nuevos con referencias y vínculo de reintento
explícitos. Un enlace firmado ya abierto fuera de la app no queda revocado por
este parche; la protección contable de aprobaciones adicionales sigue siendo
necesaria. No se agregó infraestructura ni un outbox en esta corrección.

## Verificación

| Validación | Resultado |
| --- | --- |
| Gate P0 final de esta sesión, Auth/Firestore demo aislados, sin salida externa | **92/92**, 0 fallos/skipped/cancelled/todo |
| Wompi frontend, incluidas pruebas por `Response({result})` y cliente HTTP real | **130/130** en dos archivos |
| TypeScript `npm run typecheck` | PASS, sin build |
| Backend `npm --prefix functions run typecheck` | PASS (`node --check`), sin build |
| ESLint de los seis archivos de source afectados, `--max-warnings 0` | PASS |
| ESLint global, ejecutado por `validate:vercel` | PASS, cero warnings |
| `git diff --check` focalizado | PASS |
| Reproducción exacta RED actual | HEAD `220a854`: dos IDs sintéticos, misma referencia, base 1.000 / total 1.893; falla con `La recarga ya fue procesada` al aprobar el segundo |
| GREEN correspondiente | Misma prueba con servicio local: PASS, un crédito, historial y duplicados/rechazo atrasado protegidos |
| Liquidación administrativa / rollback | PASS: fallo inyectado al encolar ledger revierte estado/consumo/saldo; ejecución válida conserva rechazo legacy y procedencia; replay sin cambios |
| Namespace de consumo | PASS: tenant/ambiente/ID contradictorios bloquean aun si `rechargeId` coincide |
| `validate:vercel` integral | **BLOCKED** en `delivery-inventory.mjs --check`: `Unreviewed source path: docs/wompi-incident-20261201.md`; no se afirma PASS integral |
| Chrome, wrappers HTTP y componentes reales, auth/SDK/proveedor sintéticos | **320/390/1280 px**: pendiente → consulta incierta → revisión; un create y una apertura por caso, 0 page errors y 0 overflow |

Cobertura financiera nueva: rechazo → aprobado en otro ID/misma referencia;
locator nuevo sobre rechazo; rechazo atrasado; duplicados; dos aprobaciones
distintas concurrentes con un solo crédito; aprobación tardía y lock nuevo;
Sandbox sin saldo; recibo legacy; estados fallido/vencido; timeout y aislamiento
de titular/tenant/total/comercio/ambiente. Cobertura frontend: retorno rechazado
con otro ID, lease/timeout sin falso rechazo, soporte para aprobación adicional,
replay de otra pestaña sin nueva apertura, remount con misma operación y próxima
recarga intencional con clave nueva.

Capturas sintéticas revisadas: `wompi-incident-unknown-320.png` y
`wompi-incident-review-390.png`, en el directorio temporal autorizado de OpenCode.
El harness de navegador está allí como `wompi-incident-browser.mjs`; bloquea
salidas externas y usa el cliente HTTP real. Viewport/touch emulados, no prueba
en teléfono físico ni pago real de Wompi. El detector visual sólo señaló gradientes
preexistentes fuera de alcance, en `LandingPage.tsx`.

Preservación: hashes iniciales de **595 archivos** tracked/untracked no ignorados;
cero cambios inesperados fuera de los diez archivos de código/pruebas previstos.
Se conservaron los parches dirty previos, copy SPA, caché de Hosting y reglas.

## Selección acotada de source para revisión

### Integración posterior autorizada — 2026-12-01

La selección inicial de once rutas de abajo se amplía explícitamente a21 archivos
completos en `delivery-selection-review.json:wompiIncidentFollowup.exactDelta` contra
`220a854c012c7f902959ec6393c4f8a8a4663320`: agrega RechargeConditions, RechargeModal,
ProductionRechargeSupport y WompiAvailabilityHttp por dependencias/hunks compartidos,
y contrato reseller/runner y los cuatro docs de cierre/revisión/inventario. El resto del copy SPA publicado se
preserva fuera del candidato financiero. Los hashes de veinte inputs del overlay ya
publicado se registran sin alterar esa evidencia. API220a854 no contiene este fix.

Esto supersede sólo el paso pendiente de integración del inventario de abajo; no
reescribe resultados históricos. Se preservó el SHA inicial de este documento
`393a608b8414a197400e67e8d91c9a3f445e5da656a89b67bb46182d372521c5`.
Primer gate detectó contrato de retomar obsolete y contador221 frente240; corregidos
sin permitir reapertura ni relajar autoridad. Segundo gate detectó invalidación exacta
gRPC3 del emulador en webhook concurrente; saldo/ledger únicos permanecieron. Cuatro
controles nuevos reproducen RED94/96; se extiende wrapper existente emulator-only a
settlement para retry SDK acotado5, sin retry del handler ni cambio productivo. P0 ahora96.
Hashes históricos de recharges/P0 abajo son ANTERIORES a ese fix; hashes vigentes en
review.json:exactDelta. **Gate integral final Node22 exit0**: backend588/API75/P096,
contratos240/frontend541, lint/tipos/checkers PASS. Dirigido96 y stress settlement20
PASS. Candidato HEAD+21 con frontend sin copy12 restante: tipos/frontend534/contratos240
PASS. RED original reejecutado y confirmado con HEAD220a854. Resultados/logs y fallos
intermedios (incluido customerMembership gRPC3 fuera del parche, no resuelto aquí) en
closure/review vigente. GO solicitar commit selectivo21; release NO-GO. No nuevas lecturas
ni mutaciones productivas. Conciliación2200 cerrada; no repetirla. Fuente GO no es
release GO: commit autorizado → build API/SPA mismo commit → deploy del par aprobado
→ prueba controlada aprobada. Ambigüedad sin transacción sigue requiriendo soporte.

Diez rutas de código/pruebas del parche existente más este documento. Los hashes
identifican bytes locales completos, incluidos hunks dirty previos que comparten
archivo (disponibilidad, copy y soporte); no autorizan staging ni publicación.
La ampliación en esta sesión afecta únicamente `functions/recharges.js`,
`tests/security-p0/wompi.test.cjs`, `tests/security-p0/run.mjs` y este reporte.
No se modifica el inventario global ni su autoridad de revisión para forzar un PASS.
El propio documento se hashea por separado al cerrar, evitando autorreferencia.

| Ruta | SHA-256 |
| --- | --- |
| `functions/recharges.js` | `d26dcbbbf5c0f97dc532db0034269e6f31a0f330002d4855b7e525338d5b17a9` |
| `functions/wompi.js` | `7ca3416155c6bb8882793ad85b583ad7050a97fed204b7f545bf28be09533642` |
| `tests/security-p0/wompi.test.cjs` | `caf021a57bace33af6a33704f704ad25b84c8539b326444c8b408dc0c7b280ae` |
| `tests/security-p0/run.mjs` | `9cda6680520a2def1bf919dcfa06e9dd0b122aabf6300334630935e8ef564c1c` |
| `src/components/WompiPaymentOption.tsx` | `a7b41e1a66c4e90169e03f3574315e772734acb9b56c2adffbf0efccae0b71cc` |
| `src/pages/recargas/HistorialRecargas.tsx` | `f18d9865eed233169475aac68605cc9a7f63935c748854a8a9a4030248d47c88` |
| `src/test/WompiPayments.test.tsx` | `a8271922b18a6ead11692516e3b2220d6a4520063dede1f0144f645a3a15b71a` |
| `src/test/WompiReturn.test.tsx` | `652e0f4425e49bbc85c7e5f058e466fc15825a1fefb3209a3ee6348917ca3504` |
| `src/utils/wompiSession.ts` | `a915adf349736f630f32a9aba7b2cf8598417692f42287d366d2382806df217a` |
| `src/types/wompi.ts` | `200c02fe3c93e851ca16e2677030618098707a596e57022ad9b9568c0f493240` |

## Continuación operativa

**GO para revisión del parche focalizado; gate integral bloqueado por inventario.**
La revisión del inventario debe incorporar este documento y los hashes nuevos
antes de poder certificar `validate:vercel` completo. No equivale a GO de release.

La conciliación de esta referencia ya terminó: no repetirla ni volver a cobrar.
El release SPA/API anterior **no contiene el arreglo**; otra secuencia de rechazo
seguido de aprobación puede repetir el incidente hasta publicar backend y frontend.
Recomendación operativa inmediata: evitar nuevos pagos Wompi de clientes reales
hasta revisar y publicar el parche; usar QR/transferencia por el flujo existente.
No se cambió automáticamente la disponibilidad de Wompi.

Build, stage/commit/push y deploy requieren autorizaciones explícitas separadas.
No se ejecutaron en esta sesión. HEAD sigue `220a854`; copy, eventos y excluidos
dirty anteriores se preservan. Hallazgo inicial en Engram `#1032`; conciliación
puntual y comprobación posterior en `#1036`.
