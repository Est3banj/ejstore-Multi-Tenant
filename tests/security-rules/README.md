# Seguridad local de accounts: candidato y baseline histórico

## Validación manual GitHub Actions (actual)

Workflow manual sin publicación, gates separados y bloqueo de entrega:
[MANUAL_VALIDATION.md](MANUAL_VALIDATION.md). Comando único con dependencias y
runtime ya preparados: `node tests/security-rules/manual-validation.mjs`.
Una corrida verde valida sources; **no habilita EXPAND, SWITCH ni CONTRACT**.

## Etapa 4

CORS HTTP desde el wrapper real, protección de cache del recovery, manifiesto
API aislable y auditoría de artefactos: [STAGE4.md](STAGE4.md).
**Preparación local verificada; publicación API/frontend bloqueada por artefactos
obsoletos y NEVER BUILD. CONTRACT continúa NO-GO.**

```sh
npm run test:runtime --prefix tests/security-rules
node tests/security-rules/expand-readiness.mjs --dry-run
```

El segundo comando imprime hashes, dependencias, mapeo del paquete API y diferencias
del bundle existente. Exit 0 significa inspección completada, no autorización de
publicación. No escribe archivos, instala, compila ni despliega.

## Etapa 3

Compatibilidad local, evidencia pública de versiones y decisión operativa:
[STAGE3.md](STAGE3.md). **Verificación local completada; NO-GO para CONTRACT en
producción hasta cumplir los gates.** Las reglas activas siguen intactas.

Fingerprint local sin escribir reglas ni conectarse a servicios:

```sh
node tests/security-rules/contract-dry-run.mjs --dry-run
```

## Etapa 2 (implementación de referencia)

`npm test --prefix tests/security-rules` ahora ejecuta **28 pruebas de
prohibición/regresión contra el candidato CONTRACT**, generado en memoria por
`candidate.mjs`. No modifica ni despliega `firestore.rules`.

```sh
npm test --prefix tests/security-rules
npm run test:handlers --prefix tests/security-rules
npm run test:baseline --prefix tests/security-rules
npm ci --prefix tests/security-frontend --ignore-scripts --no-audit --no-fund
npm test --prefix tests/security-frontend
```

Contratos, trazado, resultados, límites y **gates obligatorios antes de activar
reglas**: [STAGE2.md](STAGE2.md). La vulnerabilidad del archivo activo permanece
hasta ejecutar CONTRACT en una etapa autorizada. El default ya no espera leaks.

## Etapa 1 (referencia histórica)

La caracterización histórica usa el SDK cliente real contra **Firestore Emulator**, sin mocks, Auth
real, Admin SDK ni Functions. Confirma el comportamiento del snapshot local de
reglas; **verde significa exposición reproducida, NO seguridad aprobada**.

## Ejecutar desde la raíz del repositorio

```sh
npm ci --prefix tests/security-rules --ignore-scripts --no-audit --no-fund && npm run test:baseline --prefix tests/security-rules
```

Prerrequisitos verificados en esta fase:

- Node **20.19.0**, npm **10.8.2**; no necesita las dependencias del monorepo.
- `firebase` **15.15.0** disponible en `PATH` (el runner verifica la versión).
- Java **24.0.2** disponible en `PATH` o mediante `JAVA_HOME`.
- Runtime oficial ya cacheado en
  `~/.cache/firebase/emulators/cloud-firestore-emulator-v1.20.4.jar`.
  El runner falla si falta: no instala CLI ni descarga runtimes automáticamente.
- Puertos loopback libres: **8089**, **4409**, **4509**, **9159**.

Dependencias propias fijadas y con lockfile: `firebase@11.10.0` y
`@firebase/rules-unit-testing@4.0.1` (peer compatible con Firebase 11).

## Ámbito y aislamiento

- Proyecto explícito y fijo: `demo-ejstore-rules-stage1`.
- Config exclusiva: `../../firebase.security-rules.json`. Está en la raíz porque
  CLI 15.15.0 rechaza archivos de reglas fuera del directorio de la config.
  Referencia el **archivo local real** `firestore.rules`; no usa `firebase.json`.
- Sólo Firestore y sus procesos auxiliares hub/logging; UI deshabilitada.
  El websocket del propio emulador también queda en loopback.
- El runner construye un entorno de variables acotado, con HOME/config temporales
  vacíos: no hereda tokens, ADC, archivos `.env` ni configuración de Auth.
- Proyecto, host y puerto se comprueban antes de crear contexts. La conexión del
  SDK se configura explícitamente mediante `initializeTestEnvironment`.
- Un guard de transporte impide sockets Node fuera de loopback (también bloquea
  MOTD/remote config de CLI; su advertencia de red es esperada). No simula respuestas.
- Seed sólo mediante `withSecurityRulesDisabled` en ese emulador; correos
  `example.invalid` y contraseñas rotuladas como ficticias.
- Timeouts: setup 30 s, cleanup 15 s, runner de tests 45 s, ejecución global 180 s.
  Se limpian datos/contextos; CLI cierra los emuladores y el runner elimina su
  directorio temporal de logs/config. No se exporta la base.

## Baseline de auditoría LOCAL

SHA-256 de los bytes de `firestore.rules`, validado antes y durante la suite:

```text
c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c
```

Referencia de checkout: `feature/landing-page`, HEAD
`7c0d85e02d05e3884b9dff2ff44a9f8c3e428086`, con cambios de trabajo previos.
El archivo de reglas ya estaba modificado respecto de HEAD. No es un baseline
desplegable ni prueba de correspondencia entre commit y producción. La igualdad
con reglas desplegadas informada en la auditoría previa no se revalidó aquí:
esta fase no consultó producción. Un cambio de hash bloquea la suite y exige
revisión explícita, no una actualización automática.

## Diagnóstico del objetivo de denegación

```sh
npm run diagnostic:denial --prefix tests/security-rules
```

Agrega una aserción real de denegación anónima que **debe fallar con este baseline**:
18 pruebas pasan y 1 falla con `Expected request to fail, but it succeeded.`
Exit 1 intencional; no hay tests omitidos ni un gate seguro simulado.

Resultados y evidencia: [RESULTS.md](RESULTS.md).

Los pendientes originales de esta primera etapa se conservan en RESULTS.md.
El avance local de endpoint, consumidores, entrega y candidato está documentado
en STAGE2.md; activar CONTRACT sigue requiriendo los gates de compatibilidad.
