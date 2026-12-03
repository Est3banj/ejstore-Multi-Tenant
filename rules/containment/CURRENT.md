# Selección explícita de fuente de contención

`manifest.json` es evidencia histórica del snapshot `20da1f05…`, conservada
byte a byte en el commit `e5afe3c7e47dfb1c031739e6785fb701b246bf04`.
Su SHA-256 es
`2d6fed0263945305105bf1ebb308bb83703984b52a0f8e096e2360db8627007e`.
El campo `head` del snapshot NO significa que el manifiesto ya existía en ese
commit. La referencia Git que custodia sus bytes se identifica por separado.

`manifest.current.json` deriva de esa evidencia, sin sustituirla. Declara:

- Los tres cambios de tooling Sonar (`revalidate.cjs`, `verify.mjs` y
  `run-containment.mjs`), más la integración explícita del selector en
  `containment.test.mjs`. El cuerpo de los 512 casos y las reglas no cambian.
- SHA de fuente base, SHA/tamaño actuales y SHA de cada patch Git contra
  `e5afe3c7…`, con formato determinista declarado, más digest del conjunto.
- Exactamente tres nuevas fuentes: selector, regresiones offline y este documento.
- Sin nueva certificación de frescura remota ni autorización de publicación.

## Comandos directos sobre el clon actual

Usar Node 22 y dependencias previamente instaladas por lockfile. Crear un directorio
de evidencia externo vacío. `REVIEWED_SHA256` debe ser el digest aprobado y registrado
en el reporte de revisión de esta entrega; **no calcularlo automáticamente desde un
manifiesto que se pretende validar**. Eso convertiría la comprobación en autoaprobación.
No se incorpora ese digest a este documento porque forma parte del propio cierre
hasheado del manifiesto (evita una autorreferencia).

```sh
npm exec --offline --package=node@22 -- node scripts/containment-source.test.mjs
npm exec --offline --package=node@22 -- node tests/security-rules/run-containment.mjs \
  --source-mode current --manifest-sha256 "$REVIEWED_SHA256" --evidence-dir "$EVIDENCE_DIR"
npm exec --offline --package=node@22 -- node rules/containment/verify.mjs \
  --source-mode current --manifest-sha256 "$REVIEWED_SHA256" --evidence-dir "$EVIDENCE_DIR"
```

El runner verifica el manifiesto ANTES de iniciar Firebase, pasa modo/digest al test,
exige exactamente 512 éxitos y vuelve a validar fuente antes de guardar evidencia.
Invoca `process.execPath` con el entry local de Firebase15.15.0, nunca `firebase` de PATH.
El verificador exige que la evidencia provenga del mismo modo, manifiesto y paquete,
comprueba el hash del transcript, el guard de las once cláusulas y todos los bytes
fuera del inventario revisado, y ejecuta disponibilidad14/14. Los outputs se crean
exclusivamente en el directorio externo, sin sobrescribir archivos existentes.

El selector usa `/usr/bin/git` del sistema en macOS/Linux. Las lecturas/diffs son
locales, sin hooks, red, extensiones de diff ni textconv. Los patches siguen siendo
reproducibles tras un commit porque su base es fija, nunca HEAD ni el índice.

## Modo histórico y fallos

`--source-mode historical` selecciona sólo el manifiesto original y exige su digest
histórico. Requiere las fuentes históricas exactas; sobre el clon modificado actual
**debe rechazar drift**. No hay fallback de modo ni actualización automática de hashes.
Un candidato desconocido, un patch distinto, una fuente nueva no enumerada, una
mutación de reglas/config o un registro de evidencia de otro manifiesto falla cerrado.
Los tests negativos usan copias aisladas de fuentes/Git y no modifican el clon.

Los comandos históricos sin selectores del README original describen la ejecución
anterior. Para esta entrega usar los comandos explícitos de este documento.
El README/manifiesto históricos y todos los golden hashes permanecen intactos.
