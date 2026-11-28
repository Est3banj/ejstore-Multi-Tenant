# Candidato compatible: fuente integrada, publicación bloqueada

La selección autorizada parte de `a92aff75d1fd58b07bf89d909b0d0ecfa39ca74d`.
`release-candidate.json` conserva ese `baseCommit`, los reemplazos exactos y el
SHA256 del patch revisado. Se reconstruye con
`node tests/security-rules/release-readiness.cjs --emit-review-patch`.

Cambios de aplicación: origen CORS exacto `https://ejstreaming.shop` y
`account.credential: {}` después de validar el enlace público. El objeto vacío
mantiene la enumeración del consumidor histórico sin devolver password/PIN.
No resuelve los writers históricos ni autoriza CONTRACT.

## Verificación reproducible

En un checkout limpio con Node 22 y las dependencias aisladas instaladas mediante
`npm ci --prefix tests/security-rules --ignore-scripts --no-audit --no-fund`:

```sh
node tests/security-rules/release-source-ci.cjs
```

El gate exige 14 pruebas del validador, incluyendo 20 HTTP + 12 enlaces sobre
fuentes reconstruidas; valida además las fuentes del HEAD real contra los hashes
congelados. El CI registra `GITHUB_SHA` y exige que coincida con ese HEAD.
Cambiar cualquier input crítico exige revisar y actualizar explícitamente el
manifiesto; avanzar HEAD por sí solo no actualiza los hashes esperados.

Los hashes cubren el grafo API/descriptores/lock raíz, los inputs frontend y las
dos suites HTTP/enlaces. El manifiesto, las herramientas de validación, este
documento y la evidencia generada no se incluyen en su propio hash: no hay una
dependencia circular del SHA del commit. La referencia del commit probado se
deriva al ejecutar, nunca de una ruta temporal o una rama móvil como baseline.

`--source-only` debe devolver exit 0, `sourceGate: PASS`, `releaseReady: false`.
`--require-release-ready` debe devolver exactamente exit 1 con source PASS; el
runner lo comprueba expresamente. Un fallo de fuente nunca queda enmascarado.
La metadata remota histórica en el manifiesto no acredita el entorno actual;
el CI no consulta proveedores, secretos, datos reales ni variables de producción.

## CI manual y estado de release

`security-compatibility.yml` conserva exclusivamente `workflow_dispatch` y
`contents: read`. Ejecuta los gates existentes y el nuevo validador source-only.
El arranque frío instala paquetes reales con lifecycle scripts deshabilitados;
los tests usan fixtures y emuladores demo. No genera artefactos de publicación.

Siguen bloqueados la procedencia de artefactos API/frontend, el entorno y los
permisos runtime reales, la matriz remota y los writers/consumidores históricos.
CI verde significa **Source PASS / release NO-GO**. La defensa nativa de Vercel
para `feature/landing-page` debe permanecer deshabilitando deployments.
