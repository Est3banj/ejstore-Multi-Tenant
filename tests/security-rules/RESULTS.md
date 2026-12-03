# Resultado de la primera etapa de seguridad

## Estado

**Completada contra emulador local. Exposición confirmada; reglas sin corregir.**

SDK cliente Firebase real y reglas reales, proyecto
`demo-ejstore-rules-stage1`, Firestore `127.0.0.1:8089`.
Datos exclusivamente ficticios. No se usaron credenciales disponibles ni se
ejecutaron operaciones SDK contra producción.

## Evidencia y alcance

`firestore.rules:187–195` permite `read` anónimo cuando `status == 'available'`.
Las pruebas verifican igualdad de **ambos** campos `credential.email` y
`credential.password`, sin imprimir sus valores. Cubren dos servicios/tenants.

| Comportamiento observado | Pruebas | Resultado |
| --- | ---: | --- |
| Get anónimo `available`, incluyendo email/password | 2 | Permitido: exposición |
| Query anónima `where(status == available)`, incluyendo email/password | 2 | Permitido: exposición |
| Get anónimo de `sold` | 2 | Denegado |
| List anónimo sin filtro (incluye cuentas `sold`) | 2 | Denegado; reglas no son filtros |
| Owner por `soldTo == uid` lee `sold` y credencial | 2 | Permitido |
| Cliente ajeno intenta leer `sold` | 2 | Denegado |
| Admin del tenant del servicio lee `sold` | 2 | Permitido |
| Admin del otro tenant intenta leer `sold` | 2 | Denegado |
| Cliente del otro tenant lee `available` y credencial | 2 | Permitido: exposición |

Roles y tenant de admins se cargan en `users/{uid}`, como requieren los helpers
de reglas (`getUserRole`, `getUserTenantId`). Se usan identidades A/B con claims
básicos ficticios de email verificado; no se presume que claims custom otorguen
permisos. La autorización admin de accounts usa el tenant del **servicio padre**.

Los casos negativos se limitan a `sold` y listados sin filtro, no afirman cubrir
todos los estados, campos ausentes, subcolecciones, escrituras ni superadmin.
La suite tampoco comprueba APIs, Functions, Auth real o el frontend desplegado.

## Comandos ejecutados y resultados

Desde `/Users/esteban/ejstore-Multi-Tenant` (los `--prefix` absolutos usados en la
ejecución se conservan aquí):

```sh
npm view @firebase/rules-unit-testing@4.0.1 peerDependencies engines --json
npm view firebase@11.10.0 engines --json
npm install --prefix "/Users/esteban/ejstore-Multi-Tenant/tests/security-rules" --ignore-scripts --no-audit --no-fund --package-lock-only
npm ci --prefix "/Users/esteban/ejstore-Multi-Tenant/tests/security-rules" --ignore-scripts --no-audit --no-fund
npm test --prefix "/Users/esteban/ejstore-Multi-Tenant/tests/security-rules"
npm run diagnostic:denial --prefix "/Users/esteban/ejstore-Multi-Tenant/tests/security-rules"
npm ls --prefix "/Users/esteban/ejstore-Multi-Tenant/tests/security-rules" --depth=0
```

- Peer verificado: rules-unit-testing 4.0.1 acepta `firebase ^11.0.0`, Node >=18.
- Instalación: **86 paquetes** en el paquete aislado, sin lifecycle scripts.
- Primer intento de `npm test`: bloqueado por CLI antes de ejecutar tests:
  `../../firestore.rules is outside of project directory`. Se ubicó la config
  dedicada en la raíz apuntando al mismo archivo real; no se copiaron reglas.
- Caracterización con config definitiva: **18/18 pass**, 0 fail, 0 skipped,
  0 cancelled, exit **0**. Duración reportada por Node: **1710.187875 ms**.
- Diagnóstico opt-in: **19 tests, 18 pass, 1 fail**, 0 skipped, 0 cancelled,
  exit **1**. Único fallo: `DIAGNOSTIC TARGET (expected failure): anonymous
  available read must be denied`, mensaje `Expected request to fail, but it
  succeeded.` Duración reportada por Node: **1743.821875 ms**.
- Ambas ejecuciones definitivas arrancaron y apagaron Firestore/hub/logging.
  UI deshabilitada. Advertencia de MOTD/remote config esperada por bloqueo de red.
- Chequeos directos sin inicializar SDK: target válido aceptado; rechazadas
  5 variantes (proyecto incorrecto, host remoto, puerto incorrecto, host ausente,
  variable de credenciales presente). Guard de sockets rechazó antes de conectar
  3 destinos remotos: hostname ficticio, IP de documentación y hostname metadata.
- `npm ls --depth=0`: sólo `@firebase/rules-unit-testing@4.0.1` y `firebase@11.10.0`.

## Preservación del trabajo previo

Inicio: rama `feature/landing-page`, HEAD
`7c0d85e02d05e3884b9dff2ff44a9f8c3e428086`, **91 archivos tracked con cambios** y
**230 archivos untracked** (`git ls-files --others --exclude-standard`).

SHA-256 verificados antes/después:

| Objeto | SHA-256 |
| --- | --- |
| `firestore.rules` local | `c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c` |
| `git diff --binary` (tracked) | `5fed2a8a9b0fdbb1ceedb511b0cd236004ec56fc1be58ce7f5311485bda6a978` |
| `git diff --cached --binary` (índice vacío) | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

Comandos de verificación:

```sh
git diff --binary | shasum -a 256
git diff --cached --binary | shasum -a 256
shasum -a 256 firestore.rules
git diff --name-only | wc -l
git ls-files --others --exclude-standard | wc -l
git status --short
```

Agregados: config raíz `firebase.security-rules.json` y ocho archivos en
`tests/security-rules/` (package, lock, runner, baseline, guard de red, tests,
README y este reporte). No se editaron archivos existentes ni se tocó el índice.
Estado final verificado: **91 tracked con cambios previos, 239 untracked**
(230 previos + 9 agregados), misma rama y HEAD. Se revisó el diff de los archivos
propios con `git diff --no-index` contra `/dev/null`; el lockfile fue validado por
`npm ci` y `npm ls`.
`node_modules` propio está ignorado. No se ejecutaron build, commit, deploy,
push, stash ni reset. Los logs de ejecución se crearon en temporales propios
y se limpiaron; no se tocó ningún log preexistente del repositorio.

## Pendientes y persistencia

El comportamiento inseguro continúa en este baseline. El resultado verde sólo
protege la reproducibilidad de la caracterización; no es un gate de seguridad.
Revisar el contrato público/privado de inventario, consumidores y migración antes
de proponer reglas restrictivas y ampliar regresiones. Falta vincular el código
desplegado a un commit; esta prueba no establece esa correspondencia ni vuelve
a verificar reglas remotas.

Engram (`mem_save` / `mem_session_summary`) no está disponible en esta sesión.
Estos archivos conservan los descubrimientos, comandos y resultados localmente.
